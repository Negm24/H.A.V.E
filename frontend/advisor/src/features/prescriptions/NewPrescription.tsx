import { BusyButton } from '@have/shared/ui/controls'
import { BrandLoading, SuccessMark } from "@have/shared/brand";
import { useCallback, useEffect, useRef, useState } from "react";
import { latinDigits } from "@have/shared/auth/input";
import { MedicineSearchResults } from "./MedicineSearchResults";
import { PatientFinder } from "./PatientFinder";
import { ApiError } from "@have/shared/api";
import {
  advisorApi,
  type Medicine,
  type Page,
  type Patient,
  type Prescription,
  type PrescriptionLine,
  type RecordData,
} from "@have/shared/api/advisor";
import { useTranslation } from "@have/shared/i18n";
import { useAdvisorSession } from "../../app/session";
import { cairoDayTimestamp } from "../../app/dates";
import {
  Dialog,
  ErrorNotice,
  Input,
  NumberInput,
  downloadBlob,
  useOperation,
  useSearchOperation,
} from "../../components/ui";

import { DosageEditor, instructionsComplete, dosagePayload, instructionPreview, editDosage, type Dosage } from "./DosageEditor";

const blankPatient = (): Patient => ({
  patient_phone_number: "",
  patient_first_name: "",
  patient_last_name: "",
  patient_date_of_birth: "",
});

type Line = Omit<PrescriptionLine, "dosage" | "quantity" | "refills"> & {
  dosage?: Dosage;
  quantity: number | string;
  refills: number | string;
  name_en: string;
  strength: string;
  pack_description: string;
};
export function NewPrescription({
  replacement,
  dirty,
  view,
}: {
  replacement: Prescription | null;
  dirty: (value: boolean) => void;
  view: (value: Prescription) => void;
}) {
  const { t } = useTranslation("advisor"),
    { authorized, customer: doctor } = useAdvisorSession(),
    task = useOperation(), medicineTask = useSearchOperation();
  const finder = useRef<HTMLDivElement>(null);
  const [medicineResultsOpen,setMedicineResultsOpen] = useState(false);
  const [correcting, setCorrecting] = useState(replacement);
  const [patient, setPatient] = useState<Patient>(() =>
    correcting
      ? {
          patient_phone_number: correcting.patient_phone_number,
          patient_first_name: correcting.patient_first_name,
          patient_last_name: correcting.patient_last_name,
          patient_date_of_birth: correcting.patient_date_of_birth,
        }
      : blankPatient(),
  );
  const [patientLookupBusy, setPatientLookupBusy] = useState(false);
  const [patientMessage, setPatientMessage] = useState('');
  const patientPending = useCallback((busy: boolean) => setPatientLookupBusy(busy), []);
  const [confirmed, setConfirmed] = useState(false),
    [query, setQuery] = useState(""),
    [medicines, setMedicines] = useState<Medicine[]>([]),
    [medicineTotal, setMedicineTotal] = useState(0),
    [hasSearched, setHasSearched] = useState(false),
    [medicinePage, setMedicinePage] = useState(1);
  const [lines, setLines] = useState<Line[]>(() =>
    correcting
      ? correcting.lines.map((line) => ({
          ...line,
          dosage: editDosage(line.dosage),
          name_en: line.name_en ?? "",
          strength: line.strength ?? "",
          pack_description: line.pack_description ?? "",
        }))
      : [],
  );
  const [expiry, setExpiry] = useState(
      correcting?.expires_at.slice(0, 10) ?? "",
    ),
    [review, setReview] = useState(false),
    [lookupNotice, setLookupNotice] = useState(""),
    [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState<RecordData | null>(null),
    [actionId, setActionId] = useState(() => crypto.randomUUID()),
    [issued, setIssued] = useState<Prescription | null>(null);
  const phoneDigits = latinDigits(patient.patient_phone_number).replace(/[^0-9]/g, '');
  const localPhone = phoneDigits.replace(/^(?:0020|20)/, '0');
  const birthDate = patient.patient_date_of_birth;
  const parsedBirth = new Date(`${birthDate}T00:00:00Z`);
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Cairo', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
  const validBirth = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && Number.isFinite(parsedBirth.getTime())
    && parsedBirth.toISOString().slice(0, 10) === birthDate && birthDate <= today;
  const validName = (name: string) => /^[A-Za-z][A-Za-z '-]{0,31}$/.test(name.trim().replace(/\s+/g, ' '));
  const canConfirmPatient = /^01[0125]\d{8}$/.test(localPhone) && validBirth
    && validName(patient.patient_first_name) && validName(patient.patient_last_name);
  const isDirty = !issued && (!!patient.patient_phone_number || !!lines.length);
  useEffect(() => {
    dirty(isDirty);
  }, [isDirty, dirty]);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (isDirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [isDirty]);
  const field = (key: keyof Patient, type = "text") => (
    <Input
      key={key}
      label={key}
      type={type}
      required
      value={String(patient[key] ?? "")}
      disabled={!!submitted || task.busy}
      onChange={(event) => {
        setPatient((before) => ({ ...before, [key]: event.target.value }));
        setConfirmed(false);
        setLookupNotice("");
      }}
      dir={type === "tel" || type === "date" ? "ltr" : "auto"}
      maxLength={key.includes("phone") ? 32 : 32}
    />
  );
  const search = (page = 1) =>
    medicineTask.run(
      () =>
        authorized((token) =>
          advisorApi.read<Page<Medicine>>(token, "medicines/search/", {
            method: "POST",
            body: { query, page, page_size: 8 },
          }),
        ),
      (result) => {
        setMedicines(result.items);
        setHasSearched(true);
        setMedicineTotal(result.total);
        setMedicinePage(page);
      },
    );
  useEffect(() => {
    if (submitted || issued) return;
    if (!query.trim()) { setMedicines([]); setMedicineTotal(0); setHasSearched(false); return; }
    const timer = window.setTimeout(() => void search(), 300);
    return () => { clearTimeout(timer); medicineTask.invalidate(); };
  }, [query, submitted, issued]);
  const issue = () => {
    if (!submitted && (patientLookupBusy || !confirmed || !canConfirmPatient)) {
      setReview(false);
      return;
    }
    return task.run(
      async () => {
        const body = submitted ?? {
          patient_phone_number: patient.patient_phone_number,
          patient_first_name: patient.patient_first_name,
          patient_last_name: patient.patient_last_name,
          patient_date_of_birth: patient.patient_date_of_birth,
          action_id: actionId,
          expires_at: cairoDayTimestamp(expiry, true),
          lines: lines.map(
            ({ product_id, instructions, quantity, refills, dosage, dosage_form }) => ({
              product_id,
              instructions,
              ...(dosage ? { dosage: { ...dosagePayload(dosage), ...(dosage.mode === "structured" ? { catalogue_form: dosage_form } : {}) } } : {}),
              quantity: Number(quantity),
              refills: Number(refills),
            }),
          ),
          ...(correcting ? { reason } : {}),
        };
        setSubmitted(body);
        try {
          return await authorized((token) =>
            advisorApi.read<Prescription>(
              token,
              correcting
                ? `prescriptions/${correcting.id}/replace/`
                : "prescriptions/issue/",
              { method: "POST", body },
            ),
          );
        } catch (error) {
          if (
            error instanceof ApiError &&
            [400, 409, 422].includes(error.status)
          ) {
            setSubmitted(null);
            setReview(false);
          }
          throw error;
        }
      },
      (result) => {
        setIssued(result);
        setReview(false);
        dirty(false);
      },
    );
  };
  const reset = () => {
    medicineTask.invalidate(); setQuery('');
    setCorrecting(null);
    setReason("");
    setPatient(blankPatient());
    setLines([]);
    setConfirmed(false);
    setExpiry("");
    setIssued(null);
    setSubmitted(null);
    setActionId(crypto.randomUUID());
    setMedicines([]);
    setHasSearched(false);
    task.setError("");
  };
  const pdf = (record: Prescription) =>
    task.run(() =>
      downloadBlob(
        authorized((token) =>
          advisorApi.pdf(token, `prescriptions/${record.id}/pdf/`),
        ),
        record.reference + ".pdf",
      ),
    );
  if (issued)
    return (
      <section className="advisor-issued">
        <span className="advisor-issued-icon"><SuccessMark size={52} title="" /></span>
        <h2>{t("issued")}</h2>
        <p className="advisor-reference" dir="ltr">
          {issued.reference}
        </p>
        <p>
          {issued.patient_first_name} {issued.patient_last_name}
        </p>
        <div className="advisor-actions">
          <BusyButton
            className="advisor-primary"
            pending={task.busy}
            onClick={() => void pdf(issued)}
          >
            {t("download")}
          </BusyButton>
          <button onClick={() => view(issued)}>{t("view")}</button>
          <button onClick={reset}>{t("another")}</button>
        </div>
        <ErrorNotice message={task.error} />
      </section>
    );
  return (
    <>
      <p className="advisor-subtitle">{t("patientVisit")}</p>
      <ErrorNotice message={task.error || patientMessage} />
      <form
        onInvalidCapture={event => { const details = (event.target as HTMLElement).closest('details'); if (details) details.open = true; }}
        onSubmit={(event) => {
          event.preventDefault();
          const invalidMeals = lines.find(line => line.dosage?.mode === 'structured' && line.dosage.schedule === 'meals' && !(line.dosage.meals as string[] | undefined)?.length);
          if (invalidMeals) {
            setPatientMessage(t('validation.chooseMeal'));
            event.currentTarget.querySelectorAll<HTMLDetailsElement>('.advisor-prescription-line').forEach(details => { details.open = true; });
            return;
          }
          setPatientMessage('');
          if (!patientLookupBusy && confirmed && canConfirmPatient) setReview(true);
        }}
      >
        <section className="advisor-panel" hidden={confirmed}>
          <header className="advisor-panel-heading">
            <h2>{t("patient")}</h2>
          </header>
          <PatientFinder pending={patientPending} phone={patient.patient_phone_number} disabled={!!submitted || task.busy}
            change={phone => { setPatient({...blankPatient(), patient_phone_number: phone}); setConfirmed(false); setReview(false); setLookupNotice(''); }}
            select={result => { setPatient(result.found ? result : {...blankPatient(), patient_phone_number: result.patient_phone_number}); setConfirmed(false); setReview(false); setLookupNotice(result.found ? '' : t('manualPatient')); }} />
          {lookupNotice && <p role="status">{lookupNotice}</p>}
          <div className="advisor-form-grid">
            {field("patient_first_name")}
            {field("patient_last_name")}
            {field("patient_date_of_birth", "date")}
          </div>
          <label className="advisor-check">
            <input
              type="checkbox"
              checked={confirmed}
              required
              disabled={!!submitted || patientLookupBusy || !canConfirmPatient}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            {t("confirmPatient")}
          </label>
          {!canConfirmPatient && patient.patient_phone_number && <p className="advisor-finder-help">{t('validation.patientDetails')}</p>}
        </section>
        {confirmed && (
          <div className="advisor-patient-strip">
            <strong>
              {patient.patient_first_name} {patient.patient_last_name}
            </strong>
            <span dir="ltr">{patient.patient_phone_number}</span>
            <span>{patient.patient_date_of_birth}</span><button type="button" disabled={!!submitted} onClick={() => setConfirmed(false)}>{t("editPatient")}</button>
          </div>
        )}
        <section className={`advisor-panel advisor-prescribing-workspace ${lines.length ? "has-lines" : "is-empty"}`}>
          <div className="advisor-medicine-finder" ref={finder}><header className="advisor-panel-heading">
            <h2 tabIndex={-1}>{t("medicines")}</h2>
          </header>
          <button className="advisor-mobile-search-launch" type="button" disabled={!!submitted} onClick={()=>setMedicineResultsOpen(true)}>{t("searchMedicines")} <span aria-hidden="true">⌕</span></button>
          <div className="advisor-search">
            <Input
              label="searchMedicines"
              value={query}
              onChange={(event) => { medicineTask.invalidate(); setMedicines([]); setMedicineTotal(0); setHasSearched(false); setMedicineResultsOpen(true); setQuery(event.target.value); }}
              disabled={!!submitted}
            />

          </div>
          <MedicineSearchResults anchor={finder} open={medicineResultsOpen} close={() => setMedicineResultsOpen(false)} query={query} change={value=>{medicineTask.invalidate();setMedicines([]);setMedicineTotal(0);setHasSearched(false);setQuery(value);}}>
          <ErrorNotice message={medicineTask.error} />{medicineTask.busy && <BrandLoading compact>{t("loading")}</BrandLoading>}
          <div className="advisor-medicine-results">
            {medicines.map((medicine) => (
              <article key={medicine.id}>
                <div dir="ltr">
                  <strong>{medicine.name_en}</strong>
                  <small>
                    {medicine.strength} · {medicine.dosage_form} ·{" "}
                    {medicine.pack_description}
                  </small>
                  <span>
                    {t(medicine.requires_prescription ? "rx" : "otc")}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={
                    !!submitted ||
                    lines.some((line) => line.product_id === medicine.id)
                  }
                  onClick={() => {
                    medicineTask.invalidate();setQuery("");setMedicines([]);setMedicineTotal(0);setHasSearched(false);setMedicineResultsOpen(false);
                    if(matchMedia("(max-width:700px)").matches) requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector(".advisor-medicine-card:last-child")?.scrollIntoView({block:"start",behavior:"instant"})));
                    setLines((before) => [
                      ...before,
                      {
                        ...medicine,
                        product_id: medicine.id,
                        instructions: "",
                        dosage: { mode: medicine.dose_unit ? "structured" : "custom", schedule: "", food: "unspecified", times: [""] },
                        quantity: 1,
                        refills: 0,
                      },
                    ]);
                  }}
                >
                  {t("add")}
                </button>
              </article>
            ))}
          </div>
          {medicineTotal > 8 && (
            <div className="advisor-pagination">
              <button
                type="button"
                disabled={task.busy || medicinePage <= 1}
                onClick={() => void search(medicinePage - 1)}
              >
                {t("previous")}
              </button>
              <span>
                {medicinePage} / {Math.ceil(medicineTotal / 8)}
              </span>
              <button
                type="button"
                disabled={
                  task.busy || medicinePage >= Math.ceil(medicineTotal / 8)
                }
                onClick={() => void search(medicinePage + 1)}
              >
                {t("next")}
              </button>
            </div>
          )}
          {hasSearched && !medicineTask.busy && !medicines.length && (
            <p className="advisor-empty" role="status">
              {t("noMedicines")}
            </p>
          )}
          </MedicineSearchResults>
          </div><div className="advisor-line-editor">
          {!lines.length && (!hasSearched || medicines.length > 0) && (
            <p className="advisor-empty">{t("selectMedicine")}</p>
          )}
          {lines.map((line, index) => (
            <article className="advisor-medicine-card" key={line.product_id}>
              <button className="advisor-remove-medicine"
                  type="button" aria-label={t("remove")} title={t("remove")}
                  disabled={!!submitted}
                  onClick={() =>
                    setLines((before) =>
                      before.filter((_, position) => position !== index),
                    )
                  }
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
            <details open className="advisor-prescription-line">
              <summary>
                <div dir="ltr">
                  <h3>{line.name_en}<span className="advisor-medicine-strength">{line.strength}</span></h3>
                  <small>
                    {line.pack_description}
                  </small>
                </div>
                {!instructionsComplete(line.dosage,line.instructions) && <span className="advisor-incomplete">⚠ {t('instructionsIncomplete')}</span>}
                <p className="advisor-line-summary">{instructionPreview(line.dosage, line.instructions, line.dose_unit, t)} · {t("quantity")} {line.quantity} · {t("refills")} {line.refills}</p>
              </summary>
              <DosageEditor value={line.dosage ?? { mode: 'custom' }} unit={line.dose_unit} custom={instructionPreview(line.dosage, line.instructions, line.dose_unit, t)} disabled={!!submitted}
                change={dosage => { setPatientMessage(''); setLines(before => before.map((item,position) => position===index ? {...item,dosage} : item)); }}
                customChange={instructions => setLines(before => before.map((item,position) => position===index ? {...item,instructions} : item))}/>
              <div className="advisor-form-grid">
                {(["quantity", "refills"] as const).map((key) => (
                  <NumberInput
                    key={key}
                    label={key}
                    required
                    min={key === "quantity" ? 1 : 0}
                    max={key === "quantity" ? 10000 : 100}
                    disabled={!!submitted}
                    value={line[key]}
                    change={value =>
                      setLines((before) =>
                        before.map((item, position) =>
                          position === index
                            ? { ...item, [key]: value }
                            : item,
                        ),
                      )
                    }
                  />
                ))}
              </div>

            </details></article>
          ))}
          </div>
        </section>
        <section className="advisor-panel advisor-issue-footer">
          <Input
            label="expiry"
            type="date"
            required
            min={new Date().toISOString().slice(0, 10)}
            disabled={!!submitted}
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
          />
          {correcting && (
            <Input
              label="replacementReason"
              required
              maxLength={1000}
              value={reason}
              disabled={!!submitted}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
          <button
            className="advisor-primary"
            disabled={!lines.length || !confirmed || patientLookupBusy || task.busy}
          >
            {t("review")}
          </button>
        </section>
      </form>
      {review && (
        <Dialog
          title={t("review")}
          close={() => {
            if (!task.busy) setReview(false);
          }}
        >
          <div className="advisor-review-patient">
            <h3>
              {patient.patient_first_name} {patient.patient_last_name}
            </h3>
            <p dir="ltr">{patient.patient_phone_number}</p>
            <p>{patient.patient_date_of_birth}</p>
          </div>
          {lines.map((line) => (
            <article className="advisor-review-line" key={line.product_id}>
              <strong dir="ltr">
                {line.name_en} · {line.strength}
              </strong>
              <p className="advisor-preserve-text" dir="auto">
                {instructionPreview(line.dosage, line.instructions, line.dose_unit, t)}
              </p>
              <small>
                {t("quantity")} {line.quantity} · {t("refills")} {line.refills}
              </small>
            </article>
          ))}
          <p>
            {t("expiry")} {expiry}
          </p>
          <p>{doctor?.first_name} {doctor?.last_name} · {doctor?.clinic_name}</p>
          <ErrorNotice message={task.error} />
          {submitted && <p className="advisor-notice">{t("unsure")}</p>}
          <div className="advisor-actions">
            <button disabled={task.busy} onClick={() => setReview(false)}>
              {t("back")}
            </button>
            <BusyButton
              className="advisor-primary"
              pending={task.busy}
              onClick={() => void issue()}
            >
              {t("issue")}
            </BusyButton>
          </div>
        </Dialog>
      )}
    </>
  );
}
