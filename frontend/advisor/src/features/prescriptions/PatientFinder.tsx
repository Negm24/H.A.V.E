import { BrandLoading } from '@have/shared/brand'
import { useEffect, useRef, useState } from "react";
import { advisorApi, type Patient } from "@have/shared/api/advisor";
import { latinDigits } from "@have/shared/auth/input";
import { useTranslation } from "@have/shared/i18n";
import { useAdvisorSession } from "../../app/session";
import { InfoHelp } from "../../components/InfoHelp";
import { ErrorNotice, useSearchOperation } from "../../components/ui";

type Suggestion = Pick<Patient, "patient_phone_number" | "patient_first_name" | "patient_last_name">;
export function PatientFinder({ phone, disabled, change, select, pending }: {
  phone: string; disabled: boolean; change: (phone: string) => void; select: (patient: Patient) => void; pending: (busy: boolean) => void;
}) {
  const { t } = useTranslation("advisor");
  const { authorized } = useAdvisorSession();
  const task = useSearchOperation();
  useEffect(() => { pending(task.busy); }, [task.busy, pending]);
  const chosenPhone = useRef("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState(false);
  const [active, setActive] = useState(-1);
  const digits = latinDigits(phone).replace(/\D/g, "");
  const prefix = digits.startsWith('20') ? '+' + digits : digits;
  const canSearch = /^(?:01[0125]\d{3,8}|\+201[0125]\d{3,8}|00201[0125]\d{3,8})$/.test(prefix);
  const search = () => task.run(
    () => authorized(token => advisorApi.read<{ items: Suggestion[] }>(token, "patient-search/", { method: "POST", body: { phone_prefix: prefix } })),
    result => { setItems(result.items); setSearched(true); setOpen(true); setActive(-1); },
  );
  useEffect(() => {
    if (!canSearch || disabled || phone === chosenPhone.current) return;
    const timer = setTimeout(() => void search(), 300);
    return () => { clearTimeout(timer); task.invalidate(); };
  }, [phone, disabled]);
  const choose = (item: Suggestion) => {
    setOpen(false); pending(true);
    void task.run(
      () => authorized(token => advisorApi.read<Patient>(token, "patient-lookup/", { method: "POST", body: { phone_number: item.patient_phone_number } })),
      result => { chosenPhone.current = result.patient_phone_number; select(result); setItems([]); setSearched(false); },
    );
  };
  return <div className="advisor-patient-finder" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <label className="advisor-field"><span className="advisor-field-label">{t("patient_phone_number")}<InfoHelp field="patient_phone_number" /></span>
      <input type="tel" inputMode="numeric" pattern="[0-9]+" dir="ltr" autoComplete="off" required maxLength={32} value={latinDigits(phone).replace(/\D/g, "")} disabled={disabled}
        aria-label={t("patient_phone_number")} role="combobox" aria-autocomplete="list" aria-expanded={open && items.length > 0}
        aria-controls="advisor-patient-matches" aria-activedescendant={active >= 0 && open ? `advisor-patient-option-${active}` : undefined}
        onFocus={() => { if (items.length) setOpen(true); }}
        onChange={event => { task.invalidate(); chosenPhone.current = ""; setItems([]); setSearched(false); setActive(-1); setOpen(false); change(latinDigits(event.target.value).replace(/\D/g, "")); }}
        onKeyDown={event => {
          if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && items.length) {
            event.preventDefault(); setOpen(true);
            setActive(value => (value + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
          }
          if (event.key === "Enter") { event.preventDefault(); if (open && active >= 0) choose(items[active]!); }
        }} />
    </label>
    {!canSearch && !phone && <small className="advisor-finder-help">{t("patientSearchHint")}</small>}
    {task.busy && <BrandLoading compact>{t("loading")}</BrandLoading>}
    <ErrorNotice message={task.error} />
    {task.error && <button type="button" onClick={() => void search()} disabled={task.busy}>{t("retrySearch")}</button>}
    {open && <div className="advisor-patient-popover">
      <div className="advisor-popover-heading"><strong>{t("choosePatient")}</strong><button type="button" onClick={() => setOpen(false)} aria-label={t("close")}>×</button></div>
      <div id="advisor-patient-matches" role="listbox" aria-label={t("choosePatient")}>
        {items.map((item, index) => <button type="button" role="option" aria-selected={active === index} id={`advisor-patient-option-${index}`} key={item.patient_phone_number} tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>
          <span className="advisor-patient-avatar" aria-hidden="true">{item.patient_first_name.slice(0, 1)}</span>
          <span><strong>{item.patient_first_name} {item.patient_last_name}</strong><small dir="ltr">{item.patient_phone_number}</small></span>
          <span aria-hidden="true">↗</span>
        </button>)}
      </div>
      {searched && !items.length && <p role="status">{t("noPatientMatches")}</p>}
      <small>{t("manualPatientHint")}</small>
    </div>}
  </div>;
}
