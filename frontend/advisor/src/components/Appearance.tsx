import { useEffect, useState } from 'react';
import { useTranslation } from '@have/shared/i18n';
type Appearance = 'light' | 'dark' | 'system';
export function preferredAppearance(): Appearance {
  try {
    const saved = localStorage.getItem('have:advisor:appearance');
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch { return 'system'; }
}
export function resolvedAppearance(choice: Appearance, systemDark: boolean) {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}
export function AppearanceControl() {
  const {t} = useTranslation('advisor');
  const [choice,setChoice] = useState<Appearance>(preferredAppearance);
  useEffect(() => {
    const media=matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const root = document.documentElement;
      const next = resolvedAppearance(choice, media.matches);
      const previous = root.dataset.advisorTheme;
      const update = () => {root.dataset.advisorTheme = next;};
      if (previous && previous !== next && document.startViewTransition && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.startViewTransition(update);
      } else update();
    };
    apply(); media.addEventListener('change',apply);
    try {localStorage.setItem('have:advisor:appearance',choice);} catch { /* Preference storage is optional. */ }
    return ()=>media.removeEventListener('change',apply);
  },[choice]);
  return <div className="advisor-appearance" role="radiogroup" aria-label={t('appearance')} onKeyDown={event => {
    const options: Appearance[] = ['light','dark','system'];
    const direction = document.documentElement.dir === 'rtl' ? -1 : 1;
    let index = options.indexOf(choice);
    if (event.key === 'ArrowRight') index = (index + direction + 3) % 3;
    else if (event.key === 'ArrowLeft') index = (index - direction + 3) % 3;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = 2;
    else return;
    event.preventDefault(); setChoice(options[index]!);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[index]?.focus();
  }}>
    {(['light','dark','system'] as const).map(value => <button type="button" role="radio" aria-checked={choice === value} tabIndex={choice === value ? 0 : -1} aria-label={t(value)} title={t(value)} key={value} onClick={event => {
      const bounds = event.currentTarget.getBoundingClientRect();
      document.documentElement.style.setProperty('--advisor-theme-x', `${bounds.left + bounds.width / 2}px`);
      document.documentElement.style.setProperty('--advisor-theme-y', `${bounds.top + bounds.height / 2}px`);
      setChoice(value);
    }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {value === 'light' ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> : value === 'dark' ? <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/> : <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></>}
      </svg><span>{t(value)}</span>
    </button>)}
  </div>;
}
