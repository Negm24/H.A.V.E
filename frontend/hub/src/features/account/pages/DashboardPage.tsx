import { Link } from "react-router-dom";
import { useState } from "react";
import { useTranslation } from "@have/shared/i18n";
import { ClockIcon, UserRoundIcon, PrescriptionClipboardIcon, PillIcon, ShieldCheckIcon, ScanQrCodeIcon } from "@have/shared/ui/icons";
import { Button } from "@have/shared/ui/controls";
import { useSession } from "../../../app/providers";
import { useCollectionSummary } from "../../orders/hooks/use-collection-summary";
import "../styles/order-attention.css";

export function DashboardPage() {
  const { t } = useTranslation("hub"),
    { t: purchase } = useTranslation("hubPurchase"),
    { customer } = useSession();
  const { summary, unavailable, refresh } = useCollectionSummary(),
    count = summary?.awaiting_collection_count ?? 0;
  const unpaid = summary?.awaiting_payment_count ?? 0;
  const [retrying, setRetrying] = useState(false);
  const readyOrder = count === 1 ? summary?.ready_order_id : null;
  return (
    <div className="hub-dashboard">
      <div className="hub-page-heading">
        <span className="hub-eyebrow">H.A.V.E HUB</span>
        <h1>
          {t("greeting")} <bdi>{customer?.first_name}</bdi>
        </h1>
        <p>{t("dashboardDescription")}</p>
      </div>
      {unavailable && <div className="hub-dashboard-order-error">
        <span role="status">{purchase("collectionUnknown")}</span>
        <Button pending={retrying} onClick={async () => {
          setRetrying(true);
          try { await refresh(); } finally { setRetrying(false); }
        }}>{purchase("refresh")}</Button>
      </div>}
      {(count > 0 || unpaid > 0) && <div className="hub-dashboard-order-actions">
        {count > 0 && <Link className="hub-dashboard-order-action hub-dashboard-order-action--ready"
          to={readyOrder ? `/orders/${readyOrder}` : "/orders?view=ready"} state={{ fromDashboard: true }}>
          <ScanQrCodeIcon />
          <span><strong>{purchase("collectOrder")}{count > 1 && <> · {count}</>}</strong>
            {summary?.collection_terminals.length === 1 && <small>{summary.collection_terminals[0].display_name}</small>}
          </span>
        </Link>}
        {unpaid > 0 && <Link className="hub-dashboard-order-action" to="/orders?view=unpaid">
          <ClockIcon /><strong>{purchase("paymentCue", { count: unpaid })}</strong>
        </Link>}
      </div>}
      <div className="hub-dashboard-grid">
        <Link className="hub-service hub-service--active" to="/profile">
          <span className="hub-service-icon" aria-hidden="true">
            <UserRoundIcon />
          </span>
          <h2>{t("myProfile")}</h2>
          <p>{t("profileDescription")}</p>
          <span className="hub-service-arrow" aria-hidden="true">
            →
          </span>
        </Link>
        <Link className="hub-service hub-service--active" to="/prescriptions">
          <span className="hub-service-icon" aria-hidden="true">
            <PrescriptionClipboardIcon/>
          </span>
          <h2>{t("prescriptions")}</h2>
          <span className="hub-service-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="hub-service hub-service--active" to="/browse">
          <span className="hub-service-icon" aria-hidden="true">
            <PillIcon/>
          </span>
          <h2>{t("medicines")}</h2>
          <span className="hub-service-arrow" aria-hidden="true">
            →
          </span>
        </Link>
        <button className="hub-service" disabled>
          <span className="hub-service-icon" aria-hidden="true">
            <ShieldCheckIcon/>
          </span>
          <h2>{t("insurance")}</h2>
          <span className="hub-pill">{t("comingLater")}</span>
        </button>
      </div>
      <Link className="hub-qr-action" to="/terminal-login">
        <span className="hub-qr-symbol" aria-hidden="true"><ScanQrCodeIcon/></span>
        <div>
          <strong>{t("terminalLogin")}</strong>
          <p>{t("terminalLoginDescription")}</p>
        </div>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
