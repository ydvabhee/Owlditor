/** Top bar: contract name · connected Stripe account · Owlditor plan status (DESIGN §4). */
export function TopBar({ docName, accountName, planActive }: { docName?: string; accountName?: string; planActive: boolean }) {
  return (
    <header className="top">
      <span className="doc">{docName ?? "No contract loaded"}</span>
      <span>
        <span className="acct">Stripe: {accountName ?? "not connected"}</span>
        <span className={`pill${planActive ? " on" : ""}`}>{planActive ? "Plan: Growth · active" : "Plan: not started"}</span>
      </span>
    </header>
  );
}
