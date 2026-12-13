/** Top bar: active project · project switcher · central Stripe connector · Owlditor plan status. */
export function TopBar({
  docName,
  accountName,
  planActive,
  projectCount = 0,
  onClickProjects,
  onClickStripe,
}: {
  docName?: string;
  accountName?: string;
  planActive: boolean;
  projectCount?: number;
  onClickProjects?: () => void;
  onClickStripe?: () => void;
}) {
  return (
    <header className="top">
      <span className="top-left">
        <span className="doc">{docName ?? "No contract loaded"}</span>
        {onClickProjects && (
          <button type="button" className="top-btn" onClick={onClickProjects}>
            Projects{projectCount > 0 ? ` (${projectCount})` : ""}
          </button>
        )}
      </span>
      <span className="top-right">
        {onClickStripe ? (
          <button type="button" className={`acct top-btn${accountName ? " on" : ""}`} onClick={onClickStripe} title="Manage central Stripe connector">
            Stripe: {accountName ?? "not connected"}
          </button>
        ) : (
          <span className="acct">Stripe: {accountName ?? "not connected"}</span>
        )}
        <span className={`pill${planActive ? " on" : ""}`}>{planActive ? "Plan: Growth · active" : "Plan: not started"}</span>
      </span>
    </header>
  );
}
