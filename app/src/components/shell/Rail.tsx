"use client";
import { OwlMark } from "./OwlMark";

export type StepId = "upload" | "review" | "compile" | "check" | "live" | "invoice";
export const STEPS: { id: StepId; label: string }[] = [
  { id: "upload", label: "Upload" },
  { id: "review", label: "Review terms" },
  { id: "compile", label: "Compile" },
  { id: "check", label: "Owl Check" },
  { id: "live", label: "Go live" },
];

/** Left rail: the 5-step contract process + the customer's invoice view (DESIGN §4). */
export function Rail({ current, done, reachable, onGo, busy }: {
  current: StepId; done: Set<StepId>; reachable: (s: StepId) => boolean; onGo: (s: StepId) => void; busy?: boolean;
}) {
  return (
    <nav className="rail" aria-label="Steps">
      <div className="brand"><OwlMark blink={busy} />Owlditor</div>
      {STEPS.map((s, i) => (
        <button key={s.id} className={`step${done.has(s.id) ? " done" : ""}`} aria-current={current === s.id ? "step" : undefined}
          disabled={!reachable(s.id)} onClick={() => onGo(s.id)}>
          <span className="n">{i + 1}</span>{s.label}
        </button>
      ))}
      <hr />
      <button className="step" aria-current={current === "invoice" ? "step" : undefined} disabled={!reachable("invoice")} onClick={() => onGo("invoice")}>
        <span className="n" aria-hidden>↗</span>Customer&apos;s invoice
      </button>
      <p className="tag">No clause, no charge.</p>
    </nav>
  );
}
