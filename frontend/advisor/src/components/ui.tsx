import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useTranslation } from "@have/shared/i18n";
import { InfoHelp } from "./InfoHelp";
import { ApiError } from "@have/shared/api";

export function Input({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  const { t } = useTranslation("advisor");
  const generatedId = useId();
  const id = props.id ?? generatedId;
  return <div className="advisor-field">
    <div className="advisor-field-label"><label htmlFor={id}>{t(label)}</label><InfoHelp field={label} /></div>
    <input {...props} id={id} />
  </div>;
}

export function NumberInput({ label, value, change, min = 0, max = 10000, step = 1, inputStep, disabled = false, required = true, increaseLabel, decreaseLabel }: {
  label: string; value: number | string; change: (value: string) => void; min?: number; max?: number; step?: number;
  inputStep?: number | 'any'; disabled?: boolean; required?: boolean; increaseLabel?: string; decreaseLabel?: string;
}) {
  const {t} = useTranslation('advisor');
  const id = useId();
  const current = value === '' ? 0 : Number(value);
  const nextValue = (direction: number) => Math.round((current + direction * step) * 1000) / 1000;
  const adjust = (direction: number) => {
    const next = nextValue(direction);
    if (Number.isFinite(next) && next >= min && next <= max) change(String(next));
  };
  return <div className="advisor-field">
    <div className="advisor-field-label"><label htmlFor={id}>{t(label)}</label><InfoHelp field={label}/></div>
    <div className="advisor-number-control">
      <button type="button" aria-label={decreaseLabel ?? t('decreaseField',{label:t(label)})} disabled={disabled || nextValue(-1) < min} onClick={() => adjust(-1)}>−</button>
      <input id={id} type="number" inputMode={step < 1 || inputStep === 'any' ? 'decimal' : 'numeric'} value={value} min={min} max={max} step={inputStep ?? step} required={required} disabled={disabled}
        onChange={event => change(event.target.value)}
        onBlur={event => { if(event.target.value !== '' && event.currentTarget.validity.valid) change(String(Number(event.target.value))); }}
        onKeyDown={event => { if(event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); adjust(event.key === 'ArrowUp' ? 1 : -1); } }}/>
      <button type="button" aria-label={increaseLabel ?? t('increaseField',{label:t(label)})} disabled={disabled || nextValue(1) > max} onClick={() => adjust(1)}>+</button>
    </div>
  </div>;
}
export function ErrorNotice({ message }: { message: string }) {
  return message ? (
    <p className="advisor-error" role="alert">
      {message}
    </p>
  ) : null;
}
function localizedFailure(failure: unknown, t: (key: string, values?: Record<string, unknown>) => string, arabic: boolean) {
  if (failure instanceof ApiError) {
    if (!arabic) return [failure.message, ...Object.values(failure.fields)].join(' ');
    if (failure.status === 0) return t('errors.network');
    if (failure.status === 429) return t('errors.limited', {seconds:failure.retryAfter ?? 60});
    if (failure.status === 409) return t('errors.conflict');
    if (failure.status === 400 || failure.status === 422) return t('errors.validation');
  }
  return t('errors.request');
}
export function useOperation() {
  const {t,i18n} = useTranslation("advisor");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const active = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function run<T>(work: () => Promise<T>, success?: (value: T) => void, failed?: (failure: unknown) => void) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await work();
      if (mounted.current) success?.(value);
      return value;
    } catch (failure) {
      if (
        mounted.current &&
        !(failure instanceof DOMException && failure.name === "AbortError")
      ) {
        setError(localizedFailure(failure, t, i18n.language === 'ar'));
        failed?.(failure);
      }
    } finally {
      active.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation("advisor");
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      previous?.isConnected && previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="advisor-dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label={t("close")} onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
export async function downloadBlob(work: Promise<Blob>, name: string) {
  const blob = await work,
    url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Searches may overlap. Only the latest request may publish a result or error.
export function useSearchOperation() {
  const {t,i18n} = useTranslation("advisor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const invalidate = () => { generation.current++; setBusy(false); setError(''); };
  useEffect(() => () => { generation.current++; }, []);
  async function run<T>(work: () => Promise<T>, success?: (value: T) => void) {
    const request = ++generation.current;
    setBusy(true); setError('');
    try {
      const value = await work();
      if (request === generation.current) success?.(value);
    } catch (failure) {
      if (request === generation.current) setError(localizedFailure(failure,t,i18n.language === 'ar'));
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }
  return {busy, error, run, invalidate};
}
