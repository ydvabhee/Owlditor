"use client";
/**
 * A7 · The Owlditor flow (owner: agent 001). One client component drives the 5 contract steps + the customer's invoice.
 * The contract id lives in the URL (?c=…) so a reload or the return from Stripe Checkout (&checkout=success) resumes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CompiledObject, ConnectionStatus, ContractSummary, CreditNoteResponse, InvoiceViewResponse, PlanStatus, RunState } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { api, ApiCallError } from "@/lib/api-client";
import { Rail, type StepId } from "@/components/shell/Rail";
import { TopBar } from "@/components/shell/TopBar";
import { useToast } from "@/components/shell/Toast";
import { UploadScreen } from "@/components/screens/UploadScreen";
import { ReviewScreen } from "@/components/screens/ReviewScreen";
import { CompileScreen } from "@/components/screens/CompileScreen";
import { CheckScreen } from "@/components/screens/CheckScreen";
import { GoLiveScreen } from "@/components/screens/GoLiveScreen";
import { InvoiceScreen } from "@/components/screens/InvoiceScreen";

type Err = { message: string; fix?: string } | null;
const toErr = (e: unknown): Err => (e instanceof ApiCallError ? { message: e.message, fix: e.fix } : { message: e instanceof Error ? e.message : "Something went wrong." });

export function Flow() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [step, setStep] = useState<StepId>("upload");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Err>(null);
  const [connection, setConnection] = useState<ConnectionStatus | null>(null);
  const [plan, setPlan] = useState<PlanStatus>({ status: "none" });
  const [contracts, setContracts] = useState<ContractSummary[]>([]);

  const [contractId, setContractId] = useState<string | null>(null);
  const [contractName, setContractName] = useState<string | undefined>();
  const [sourceText, setSourceText] = useState("");
  const [terms, setTerms] = useState<Terms | null>(null);
  const [unverified, setUnverified] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const [objects, setObjects] = useState<CompiledObject[] | null>(null);
  const [injectTypo, setInjectTypo] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<{ firstInvoiceDate: string } | null>(null);
  const [invoice, setInvoice] = useState<InvoiceViewResponse | null>(null);
  const [creditNotes, setCreditNotes] = useState<Record<number, CreditNoteResponse>>({});
  const loopToken = useRef(0);

  const go = useCallback((s: StepId) => { setError(null); setStep(s); window.scrollTo(0, 0); }, []);
  const withBusy = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(toErr(e)); toast.show(toErr(e)!.message); } finally { setBusy(false); }
  }, [toast]);

  const setUrl = useCallback((id: string | null) => {
    router.replace(id ? `/?c=${encodeURIComponent(id)}` : "/", { scroll: false });
  }, [router]);

  const refreshContracts = useCallback(async () => {
    try {
      const res = await api.listContracts();
      setContracts(res.contracts);
    } catch { /* keep current list on background refresh failure */ }
  }, []);

  const openContract = useCallback(async (id: string, opts?: { fromCheckout?: boolean; preserveUrl?: boolean }) => {
    const d = await api.contract(id);
    setContractId(d.contract.id); setContractName(d.contract.name); setSourceText(d.sourceText);
    setTerms(d.terms); setUnverified([]); setApproved(["approved", "compiled", "checked", "live"].includes(d.contract.status));
    setObjects(d.objects.length ? d.objects : null); setInjectTypo(d.typoInjected); setRun(d.latestRun);
    setLive(d.contract.status === "live" && d.terms ? { firstInvoiceDate: d.terms.term.startDate } : null);
    setInvoice(null); setCreditNotes({});
    if (!opts?.preserveUrl) setUrl(d.contract.id);
    setStep(opts?.fromCheckout || d.latestRun?.status === "passed" ? "live" : d.latestRun ? "check" : d.objects.length ? "compile" : d.terms ? "review" : "upload");
  }, [setUrl]);

  // Boot: session + resume a contract from the URL (reload / return from Checkout).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await api.session();
        if (cancelled) return;
        setConnection(s.connection); setPlan(s.plan);
        setContracts(s.contracts ?? (await api.listContracts()).contracts);
        const c = params.get("c");
        if (!c) return;
        const fromCheckout = params.get("checkout") === "success";
        await openContract(c, { fromCheckout, preserveUrl: true });
        if (cancelled) return;
        if (fromCheckout) setPlan((p) => (p.status === "active" ? p : { status: "pending" }));
      } catch (e) { if (!cancelled) setError(toErr(e)); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the plan while Stripe's webhook is on its way (AC5).
  useEffect(() => {
    if (plan.status !== "pending") return;
    const t = setInterval(async () => {
      try {
        const p = await api.planStatus();
        setPlan(p);
        if (p.status === "active") toast.show("Payment received · plan active");
      } catch { /* keep polling */ }
    }, 2000);
    return () => clearInterval(t);
  }, [plan.status, toast]);

  // Customer's invoice: the burn-through April invoice is the most interesting one (fee + usage − credit).
  useEffect(() => {
    if (step !== "invoice" || !contractId || !run) return;
    const s = run.scenarios.find((x) => x.id === "burn-through") ?? run.scenarios[0];
    const idx = Math.min(3, s.months.length - 1);
    setCreditNotes({});
    api.invoice(contractId, s.id, idx).then(setInvoice).catch((e) => setError(toErr(e)));
  }, [step, contractId, run]);

  // ---- handlers ----
  const loadContract = async (create: () => ReturnType<typeof api.createContract>) => {
    const { contract, sourceText: text } = await create();
    setContractId(contract.id); setContractName(contract.name); setSourceText(text);
    setTerms(null); setApproved(false); setObjects(null); setRun(null); setLive(null); setInvoice(null); setCreditNotes({}); setInjectTypo(false);
    setUrl(contract.id);
    toast.show("Reading the contract…");
    const ex = await api.extract(contract.id);
    setTerms(ex.terms); setUnverified(ex.unverified); setSourceText(ex.sourceText);
    void refreshContracts();
    if (ex.meta) toast.show(`Read ${ex.meta.parser === "local" ? `${ex.meta.pages ?? "?"}-page PDF locally` : ex.meta.parser === "ai" ? "PDF" : "text"} · terms by ${ex.meta.ai.label} (${ex.meta.ai.model})`);
    go("review");
  };

  const runLoop = async (id: string) => {
    const token = ++loopToken.current;
    setRunning(true); setError(null);
    try {
      let r = await api.startRun(id);
      setRun(r);
      while (r.status === "running") {
        if (token !== loopToken.current) return;
        r = await api.stepRun(r.runId);
        setRun(r);
      }
      void refreshContracts();
      toast.show(r.status === "passed" ? "Notary Gate passed — ready to deploy" : r.status === "failed" ? "Notary Gate blocked — discrepancy detected" : "Notary Gate stopped");
    } catch (e) {
      setError(toErr(e)); toast.show(toErr(e)!.message);
      setRun((prev) => (prev ? { ...prev, status: "error" } : prev));
    } finally {
      if (token === loopToken.current) setRunning(false);
    }
  };

  const compile = async (typo: boolean) => {
    const res = await api.compile(contractId!, typo);
    setObjects(res.objects); setInjectTypo(res.typoInjected); setRun(null); setLive(null);
    void refreshContracts();
    toast.show(`Compiled · ${res.objects.filter((o) => o.kind !== "settings").length} objects created`);
  };

  const done = new Set<StepId>();
  if (contractId) done.add("upload");
  if (approved) done.add("review");
  if (objects) done.add("compile");
  if (run?.status === "passed") done.add("check");
  if (live) done.add("live");
  const reachable = (s: StepId) =>
    s === "upload" || (s === "review" && !!terms) || (s === "compile" && approved) || (s === "check" && !!objects) || ((s === "live" || s === "invoice") && !!run);

  return (
    <div className="app">
      <Rail current={step} done={done} reachable={reachable} onGo={go} busy={busy || running} />
      <div>
        <TopBar
          docName={contractName}
          accountName={connection?.accountName}
          planActive={plan.status === "active"}
          projectCount={contracts.length}
          onClickProjects={() => go("upload")}
          onClickStripe={() => go("upload")}
        />
        <main>
          {step === "upload" && (
            <UploadScreen
              connection={connection}
              contracts={contracts}
              activeContractId={contractId}
              onSelectContract={(id) => withBusy(() => openContract(id))}
              busy={busy}
              error={error}
              onConnect={(key) => withBusy(async () => { setConnection(await api.connect(key)); toast.show("Central Stripe connector linked"); })}
              onDisconnect={() => withBusy(async () => { await api.disconnect(); setConnection(null); toast.show("Central Stripe connector unlinked"); })}
              onUseSample={() => withBusy(() => loadContract(() => api.createContract({ source: "sample" })))}
              onPasteText={(text) => withBusy(() => loadContract(() => api.createContract({ source: "text", text })))}
              onUploadPdf={(file) => withBusy(() => loadContract(() => api.uploadPdf(file)))}
            />
          )}
          {step === "review" && terms && (
            <ReviewScreen sourceText={sourceText} terms={terms} unverified={unverified} busy={busy} onChange={setTerms}
              onApprove={() => withBusy(async () => { await api.approve(contractId!, terms); setApproved(true); setObjects(null); setRun(null); void refreshContracts(); toast.show("Terms approved"); go("compile"); })} />
          )}
          {step === "compile" && terms && (
            <CompileScreen terms={terms} compiled={objects} injectTypo={injectTypo} busy={busy}
              onToggleTypo={(v) => { setInjectTypo(v); setObjects(null); setRun(null); }}
              onCompile={() => withBusy(() => compile(injectTypo))}
              onRunCheck={() => { go("check"); void runLoop(contractId!); }} />
          )}
          {step === "check" && (
            <CheckScreen run={run} running={running} typoInjected={injectTypo}
              onRun={() => void runLoop(contractId!)}
              onFixAndRerun={() => withBusy(async () => {
                if (injectTypo) { await compile(false); toast.show(`Overage price set to $${terms!.overage.pricePerUnitSize.toFixed(2)} per ${terms!.overage.unitSize.toLocaleString("en-US")} calls`); }
                void runLoop(contractId!);
              })}
              onContinue={() => go("live")} />
          )}
          {step === "live" && terms && (
            <GoLiveScreen contractId={contractId} contractName={contractName ?? ""} vendorName={terms.vendorName} customerName={terms.customer.legalName}
              allPass={run?.status === "passed"} scenarioCount={run?.scenarios.length ?? 6} termMonths={terms.term.months}
              plan={plan} live={live} busy={busy} error={error}
              onStartPlan={() => withBusy(async () => {
                const { url } = await api.checkout(contractId!);
                if (url.startsWith("#")) { setPlan({ status: "pending" }); return; } // mock: webhook simulated
                window.location.href = url; // real: Stripe-hosted Checkout, returns with &checkout=success
              })}
              onActivate={() => withBusy(async () => { const r = await api.activate(contractId!); setLive({ firstInvoiceDate: r.firstInvoiceDate }); void refreshContracts(); toast.show("Billing is live"); })}
              onOpenPortal={() => go("invoice")} />
          )}
          {step === "invoice" && (
            <InvoiceScreen data={invoice} contractId={contractId} creditNotes={creditNotes} busy={busy}
              onQuestion={(lineIndex, reason) => withBusy(async () => {
                if (!invoice?.invoice.stripeInvoiceId) return;
                const note = await api.creditNote({
                  stripeInvoiceId: invoice.invoice.stripeInvoiceId,
                  lineIndex,
                  reason: reason?.trim() || "Customer questioned this line",
                });
                setCreditNotes((prev) => ({ ...prev, [lineIndex]: note }));
                toast.show(`Credit Note ${note.creditNoteId} issued`);
              })} />
          )}
        </main>
      </div>
      {toast.node}
    </div>
  );
}
