import { AppBrand, BrandLoading, ErrorPage } from "@have/shared/brand";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@have/shared/i18n";
import { useScreenReady } from "@have/shared/telemetry/react";
import type { Prescription } from "@have/shared/api/advisor";
import { AdvisorSessionProvider, useAdvisorSession } from "./session";
import { AuthPage } from "../features/auth/AuthPage";
import { NewPrescription } from "../features/prescriptions/NewPrescription";
import { History } from "../features/prescriptions/History";
import { Letterhead } from "../features/letterhead/Letterhead";
import "./advisor.css";
import { AppearanceControl } from "../components/Appearance";
import { LanguageFlag } from "../components/LanguageFlag";

function AdvisorApp() {
  const { t, i18n } = useTranslation("advisor"),
    { status, customer: doctor, session } = useAdvisorSession();
  const [tab, setTab] = useState("newPrescription"),
    [dirty, setDirty] = useState(false),
    [replacement, setReplacement] = useState<Prescription | null>(null),
    [selected, setSelected] = useState<Prescription | null>(null),
    [editorKey, setEditorKey] = useState(0);
  const [controlsOpen, setControlsOpen] = useState(false);
  const controls = useRef<HTMLElement>(null);
  const controlsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!controlsOpen) return;
    if (matchMedia('(max-width: 760px)').matches) controls.current?.querySelector<HTMLButtonElement>('button[aria-checked=true]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!controls.current?.contains(event.target as Node) && !controlsButton.current?.contains(event.target as Node)) setControlsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setControlsOpen(false); controlsButton.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [controlsOpen]);
  const markDirty = useCallback((value: boolean) => setDirty(value), []);
  useEffect(() => {
    if (status !== 'authenticated') {
      setControlsOpen(false);
      setDirty(false);
      setSelected(null);
      setReplacement(null);
      setTab('newPrescription');
      setEditorKey(value => value + 1);
    }
  }, [status]);
  useScreenReady(status !== "loading");
  const navigate = (next: string) => {
    setControlsOpen(false);
    if (next === tab) return;
    if (dirty && !window.confirm(t("discard"))) return;
    setDirty(false);
    setSelected(null);
    setReplacement(null);
    setTab(next);
    setEditorKey((value) => value + 1);
  };
  const language = (
    <button
      className="advisor-language"
      lang={i18n.language === "ar" ? "en" : "ar"}
      onClick={() =>
        void i18n.changeLanguage(i18n.language === "ar" ? "en" : "ar")
      }
    >
      <LanguageFlag country={i18n.language === 'ar' ? 'US' : 'EG'}/>{i18n.language === "ar" ? "English" : "العربية"}
    </button>
  );
  if (status === "loading")
    return (
      <div className="advisor-loading">
        <BrandLoading>{t("loading")}</BrandLoading>
      </div>
    );
  if (status !== "authenticated")
    return (
      <div key="anonymous">
        <div className="advisor-auth-language"><AppearanceControl />{language}</div>
        <AuthPage />
      </div>
    );
  return (
    <div className="advisor-shell" key="authenticated">
      <a className="advisor-skip" href="#advisor-content">
        {t("continue")}
      </a>
      <aside className="advisor-sidebar">
        <div className="advisor-brand">
          <AppBrand name={t("advisor")} />
          <button ref={controlsButton} type="button" className="advisor-mobile-account" aria-label={t('workspaceControls')} aria-expanded={controlsOpen} aria-controls="advisor-workspace-controls" onClick={() => setControlsOpen(value => !value)}>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>
          </button>
        </div>
        <nav aria-label={t("workspace")}>
          {["newPrescription", "history", "letterhead"].map((value, index) => (
            <button
              key={value}
              aria-current={tab === value ? "page" : undefined}
              onClick={() => navigate(value)}
            >
              <span aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{index===0?<><path d="M14 3H5v18h14V9M14 3v6h5M8 13h7M8 17h4"/><path d="m16 16 4-4 2 2-4 4-3 1z"/></>:index===1?<><path d="M7 3h14v15H7zM3 7v15h14M10 7h8M10 11h8M10 15h5"/></>:<><path d="M4 3h16v18H4zM7 7h10M7 12h10M7 16h7"/><path d="M9 5h6"/></>}</svg></span>
              {t(value)}
            </button>
          ))}
        </nav>
        <div className="advisor-clinic">
          <span>{doctor?.clinic_name}</span>
          <small>{doctor?.specialty}</small>
        </div>
      </aside>
      <div className="advisor-main">
        <header ref={controls} id="advisor-workspace-controls" className="advisor-topbar" data-mobile-open={controlsOpen}>
          <span>{t("workspace")}</span>
          <div>
            <AppearanceControl />{language}
            <button type="button" className="advisor-mobile-close" aria-label={t("close")} onClick={() => {setControlsOpen(false);controlsButton.current?.focus();}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
            <span className="advisor-doctor-name">
              {doctor?.first_name} {doctor?.last_name}
            </span>
            <button
              onClick={() => {
                if (!dirty || window.confirm(t("discard"))) {
                  setDirty(false);
                  setSelected(null);
                  setReplacement(null);
                  void session.logout().catch(() => {});
                }
              }}
            >
              {t("signOut")}
            </button>
          </div>
        </header>
        <main id="advisor-content" className="advisor-content">
          <div className="advisor-route-stage" key={tab}><div className="advisor-page-heading">
            <h1>{t(tab)}</h1>
          </div>
          {tab === "newPrescription" && (
            <NewPrescription
              key={editorKey}
              replacement={replacement}
              dirty={markDirty}
              view={(record) => {
                setSelected(record);
                setTab("history");
              }}
            />
          )}
          {tab === "history" && (
            <History
              selected={selected}
              select={setSelected}
              replace={(record) => {
                setReplacement(record);
                setSelected(null);
                setEditorKey((value) => value + 1);
                setTab("newPrescription");
              }}
            />
          )}
          {tab === "letterhead" && <Letterhead dirty={markDirty} />}
          </div>
        </main>
        <footer className="advisor-footer">
          H.A.V.E · Health Access & Vending Everywhere
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  if (!['/advisor', '/advisor/'].includes(window.location.pathname)) {
    return <ErrorPage app="advisor" kind="missing" recover={() => window.location.replace(import.meta.env.BASE_URL)} />;
  }
  return (
    <AdvisorSessionProvider>
      <AdvisorApp />
    </AdvisorSessionProvider>
  );
}
