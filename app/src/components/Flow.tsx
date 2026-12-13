"use client";
/**
 * A7 · The Owlditor flow (owner: agent 001). One client component drives the 5 contract steps + the customer's invoice.
 * The contract id lives in the URL (?c=…) so a reload or the return from Stripe Checkout (&checkout=success) resumes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CompiledObject, ConnectionStatus, InvoiceViewResponse, PlanStatus, RunState } from "@/lib/api-types";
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
  const loopToken = useRef(0);

  const go = useCallback((s: StepId) => { setError(null); setStep(s); window.scrollTo(0, 0); }, []);
  const withBusy = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(toErr(e)); toast.show(toErr(e)!.message); } finally { setBusy(false); }
  }, [toast]);

  const setUrl = useCallback((id: string | null) => {
    router.replace(id ? `/?c=${encodeURIComponent(id)}` : "/", { scroll: false });
  }, [router]);

  // Boot: session + resume a contract from the URL (reload / return from Checkout).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await api.session();
        if (cancelled) return;
        setConnection(s.connection); setPlan(s.plan);
        const c = params.get("c");
        if (!c) return;
        const d = await api.contract(c);
        if (cancelled) return;
        setContractId(d.contract.id); setContractName(d.contract.name); setSourceText(d.sourceText);
        setTerms(d.terms); setApproved(["approved", "compiled", "checked", "live"].includes(d.contract.status));
        setObjects(d.objects.length ? d.objects : null); setInjectTypo(d.typoInjected); setRun(d.latestRun);
        if (d.contract.status === "live" && d.terms) setLive({ firstInvoiceDate: d.terms.term.startDate });
        const fromCheckout = params.get("checkout") === "success";
        setStep(fromCheckout || d.latestRun?.status === "passed" ? "live" : d.latestRun ? "check" : d.objects.length ? "compile" : d.terms ? "review" : "upload");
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
    api.invoice(contractId, s.id, idx).then(setInvoice).catch((e) => setError(toErr(e)));
  }, [step, contractId, run]);

  // ---- handlers ----
  const loadContract = async (create: () => ReturnType<typeof api.createContract>) => {
    const { contract, sourceText: text } = await create();
    setContractId(contract.id); setContractName(contract.name); setSourceText(text);
    setTerms(null); setApproved(false); setObjects(null); setRun(null); setLive(null); setInvoice(null); setInjectTypo(false);
    setUrl(contract.id);
    toast.show("Reading the contract…");
    const ex = await api.extract(contract.id);
    setTerms(ex.terms); setUnverified(ex.unverified); setSourceText(ex.sourceText);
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
      toast.show(r.status === "passed" ? "Owl Check complete" : r.status === "failed" ? "Hoot — a scenario doesn't match" : "Owl Check stopped");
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
        <TopBar docName={contractName} accountName={connection?.accountName} planActive={plan.status === "active"} />
        <main>
          {step === "upload" && (
            <UploadScreen
              connection={connection} busy={busy} error={error}
              onConnect={(key) => withBusy(async () => { setConnection(await api.connect(key)); toast.show("Stripe account connected"); })}
              onDisconnect={() => withBusy(async () => { await api.disconnect(); setConnection(null); toast.show("Stripe account disconnected"); })}
              onUseSample={() => withBusy(() => loadContract(() => api.createContract({ source: "sample" })))}
              onPasteText={(text) => withBusy(() => loadContract(() => api.createContract({ source: "text", text })))}
              onUploadPdf={(file) => withBusy(() => loadContract(() => api.uploadPdf(file)))}
            />
          )}
          {step === "review" && terms && (
            <ReviewScreen sourceText={sourceText} terms={terms} unverified={unverified} busy={busy} onChange={setTerms}
              onApprove={() => withBusy(async () => { await api.approve(contractId!, terms); setApproved(true); setObjects(null); setRun(null); toast.show("Terms approved"); go("compile"); })} />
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
            <GoLiveScreen contractName={contractName ?? ""} vendorName={terms.vendorName} customerName={terms.customer.legalName}
              allPass={run?.status === "passed"} scenarioCount={run?.scenarios.length ?? 6} termMonths={terms.term.months}
              plan={plan} live={live} busy={busy} error={error}
              onStartPlan={() => withBusy(async () => {
                const { url } = await api.checkout(contractId!);
                if (url.startsWith("#")) { setPlan({ status: "pending" }); return; } // mock: webhook simulated
                window.location.href = url; // real: Stripe-hosted Checkout, returns with &checkout=success
              })}
              onActivate={() => withBusy(async () => { const r = await api.activate(contractId!); setLive({ firstInvoiceDate: r.firstInvoiceDate }); toast.show("Billing is live"); })} />
          )}
          {step === "invoice" && (
            <InvoiceScreen data={invoice} busy={busy}
              onQuestion={(lineIndex) => withBusy(async () => {
                if (!invoice?.invoice.stripeInvoiceId) return;
                await api.creditNote({ stripeInvoiceId: invoice.invoice.stripeInvoiceId, lineIndex, reason: "Customer questioned this line" });
                toast.show("Credit note requested for this line");
              })} />
          )}
        </main>
      </div>
      {toast.node}
    </div>
  );
}
