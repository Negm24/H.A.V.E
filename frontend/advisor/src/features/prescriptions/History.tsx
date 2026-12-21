import { BusyButton } from '@have/shared/ui/controls'
import { BrandLoading, PageLoadFailure, RefreshFailure, SadMark } from '@have/shared/brand'
import { useEffect, useRef, useState } from "react";
import {
  advisorApi,
  type Page,
  type Prescription,
} from "@have/shared/api/advisor";
import { useTranslation } from "@have/shared/i18n";
import { useAdvisorSession } from "../../app/session";
import { cairoDayTimestamp } from "../../app/dates";
import {
  Dialog,
  ErrorNotice,
  Input,
  downloadBlob,
  useOperation, useSearchOperation,
} from "../../components/ui";

export function PrescriptionDetails({
  record,
  replace,
  close,
  changed,
}: {
  record: Prescription;
  replace: (record: Prescription) => void;
  close: () => void;
  changed: () => void;
}) {
  const { t, i18n } = useTranslation("advisor"),
    { authorized } = useAdvisorSession(),
    task = useOperation(), pdfTask = useOperation();
  const [current, setCurrent] = useState(record),
    [revoking, setRevoking] = useState(false),
    [reason, setReason] = useState(""),
    [actionId] = useState(() => crypto.randomUUID());
  return (
    <Dialog title={current.reference} close={close}>
      <div className="advisor-detail-heading">
        <span
          className={`advisor-badge have-brand-feedback advisor-badge--${current.status.toLowerCase()}`}
        >
          {['EXPIRED', 'REVOKED'].includes(current.status) && <SadMark size={28} title="" />}
          {t(current.status)}
        </span>
        <p>{t("issuedReadOnly")}</p>
      </div>
      <h3>
        {current.patient_first_name} {current.patient_last_name}
      </h3>
      <p dir="ltr">{current.patient_phone_number}</p>
      <p>
        {t("issuedAt")}{" "}
        {new Date(current.issued_at).toLocaleString(i18n.language, {
          timeZone: "Africa/Cairo",
        })}
      </p>
      <p>
        {t("expiryLabel")}{" "}
        {new Date(current.expires_at).toLocaleDateString(i18n.language, {
          timeZone: "Africa/Cairo",
        })}
      </p>
      {current.lines.map((line, index) => (
        <article className="advisor-review-line" key={index}>
          <strong dir="ltr">
            {line.name_en} · {line.strength}
          </strong>
          <p className="advisor-preserve-text" dir="auto">
            {i18n.language === 'ar' ? line.instructions_ar ?? line.instructions : line.instructions}
          </p>
          <small>
            {t("quantity")} {line.quantity} · {t("refills")} {line.refills}
          </small>
        </article>
      ))}
      {current.revocation_reason && (
        <p className="advisor-notice">
          {t("reason")} {current.revocation_reason}
        </p>
      )}
      <ErrorNotice message={task.error || pdfTask.error} />
      <div className="advisor-actions">
        <BusyButton
          className="advisor-primary"
          pending={pdfTask.busy}
          disabled={task.busy}
          onClick={() =>
            void pdfTask.run(() =>
              downloadBlob(
                authorized((token) =>
                  advisorApi.pdf(token, `prescriptions/${current.id}/pdf/`),
                ),
                current.reference + ".pdf",
              ),
            )
          }
        >
          {t("download")}
        </BusyButton>
        {current.status === "ACTIVE" && (
          <>
            <button disabled={task.busy} onClick={() => replace(current)}>
              {t("replace")}
            </button>
            <button
              className="advisor-danger"
              disabled={task.busy}
              onClick={() => setRevoking(true)}
            >
              {t("revoke")}
            </button>
          </>
        )}
      </div>
      {revoking && (
        <form
          className="advisor-revoke-form"
          onSubmit={(event) => {
            event.preventDefault();
            void task.run(
              () =>
                authorized((token) =>
                  advisorApi.read<Prescription>(
                    token,
                    `prescriptions/${current.id}/revoke/`,
                    { method: "POST", body: { reason, action_id: actionId } },
                  ),
                ),
              (result) => {
                setCurrent(result);
                setRevoking(false);
                changed();
              },
            );
          }}
        >
          <Input
            label="reason"
            required
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <BusyButton className="advisor-danger" pending={task.busy}>
            {t("revoke")}
          </BusyButton>
        </form>
      )}
    </Dialog>
  );
}

export function History({
  selected,
  select,
  replace,
}: {
  selected: Prescription | null;
  select: (record: Prescription | null) => void;
  replace: (record: Prescription) => void;
}) {
  const { t, i18n } = useTranslation("advisor"),
    { authorized } = useAdvisorSession(),
    task = useOperation(), searchTask = useSearchOperation();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [data, setData] = useState<Page<Prescription> | null>(null);
  const requestedPage = useRef(1);
  const search = (page = 1) => {
    requestedPage.current = page;
    return searchTask.run(
      () =>
        authorized((token) =>
          advisorApi.read<Page<Prescription>>(token, "prescriptions/search/", {
            method: "POST",
            body: {
              query,
              status,
              ...(start ? { start: cairoDayTimestamp(start) } : {}),
              ...(end ? { end: cairoDayTimestamp(end, true) } : {}),
              page,
              page_size: 15,
            },
          }),
        ),
      setData,
    );
  };
  useEffect(() => {
    if (start && end && start > end) return;
    const timer = setTimeout(() => void search(), 300);
    return () => { clearTimeout(timer); searchTask.invalidate(); };
  }, [query, status, start, end]);
  return (
    <>
      <section className="advisor-panel">
        <form
          className="advisor-history-filters"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <Input
            label="searchRecords"
            value={query}
            onChange={(event) => { searchTask.invalidate(); setQuery(event.target.value); }}
          />
          <label className="advisor-field">
            <span>{t("status")}</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">{t("all")}</option>
              {["ACTIVE", "EXPIRED", "REVOKED"].map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="advisor-filter-toggle" aria-expanded={filtersOpen} aria-controls="advisor-history-date-filters" onClick={() => setFiltersOpen(value => !value)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--advisor-surface)"/><circle cx="15" cy="17" r="3" fill="var(--advisor-surface)"/></svg>
            <span>{t('filters')}</span>{(start || end) && <span className="advisor-filter-indicator" aria-hidden="true"/>}
            <svg className="advisor-filter-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <button className="advisor-primary" disabled={task.busy}>
            {t("search")}
          </button>
          {!filtersOpen && (start || end) && <p className="advisor-filter-summary">
            {start && <span>{t('start')}: <bdi>{start}</bdi></span>}
            {end && <span>{t('end')}: <bdi>{end}</bdi></span>}
          </p>}
          <div id="advisor-history-date-filters" className="advisor-filter-tray" data-open={filtersOpen} inert={!filtersOpen}>
            <div className="advisor-filter-tray-clip"><div className="advisor-date-range">
          <Input
            label="start"
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
          <Input
            label="end"
            type="date"
            value={end}
            min={start || undefined}
            onChange={(event) => setEnd(event.target.value)}
          />
            </div></div>
          </div>
        </form>
        <ErrorNotice message={task.error} />
        {data ? <RefreshFailure area="prescriptions" failed={!!searchTask.error} pending={searchTask.busy} retry={() => void search(requestedPage.current)} />
          : searchTask.error ? <PageLoadFailure app="advisor" /> : null}
        {searchTask.busy && !data && <BrandLoading>{t("loading")}</BrandLoading>}
        {data && !data.items.length && !searchTask.busy && (
          <p className="advisor-empty">{t("noPrescriptions")}</p>
        )}
        <div className="advisor-history-list">
          {data?.items.map((record) => (
            <button
              key={record.id}
              className="advisor-history-row"
              onClick={() =>
                void task.run(
                  () =>
                    authorized(
                      (token) =>
                        advisorApi.read<Prescription>(
                          token,
                          `prescriptions/${record.id}/`,
                        ),
                      true,
                    ),
                  select,
                )
              }
            >
              <span>
                <strong>
                  {record.patient_first_name} {record.patient_last_name}
                </strong>
                <small dir="ltr">{record.reference}</small>
              </span>
              <span
                className={`advisor-badge advisor-badge--${record.status.toLowerCase()}`}
              >
                {t(record.status)}
              </span>
              <time>
                {new Date(record.issued_at).toLocaleDateString(i18n.language, {
                  timeZone: "Africa/Cairo",
                })}
              </time>
              <span aria-hidden="true">↗</span>
            </button>
          ))}
        </div>
        {data && data.total > data.page_size && (
          <div className="advisor-pagination">
            <button
              disabled={task.busy || data.page <= 1}
              onClick={() => void search(data.page - 1)}
            >
              {t("previous")}
            </button>
            <span>
              {data.page} / {Math.ceil(data.total / data.page_size)}
            </span>
            <button
              disabled={
                task.busy || data.page >= Math.ceil(data.total / data.page_size)
              }
              onClick={() => void search(data.page + 1)}
            >
              {t("next")}
            </button>
          </div>
        )}
      </section>
      {selected && (
        <PrescriptionDetails
          key={selected.id}
          record={selected}
          close={() => select(null)}
          replace={replace}
          changed={() => void search(data?.page ?? 1)}
        />
      )}
    </>
  );
}
