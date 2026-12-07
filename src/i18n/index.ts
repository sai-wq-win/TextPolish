import { ar } from './ar';
import { en, type MessageKey, type TranslationDict } from './en';
import { es } from './es';
import { fr } from './fr';
import { ja } from './ja';
import { ko } from './ko';
import { SUPPORTED_LOCALES, type LocaleCode, type LocaleInfo } from './types';
import { zhCN } from './zh-CN';

export { SUPPORTED_LOCALES, type LocaleCode, type LocaleInfo, type MessageKey, type TranslationDict };

const LANG_KEY = 'textpolish-lang';

export const DICTIONARIES: Record<LocaleCode, TranslationDict> = {
  en,
  ja,
  ko,
  'zh-CN': zhCN,
  ar,
  fr,
  es
};

const listeners = new Set<(locale: LocaleCode) => void>();
let activeLocale: LocaleCode | null = null;

function readStorageLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (isSupportedLocale(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function isSupportedLocale(value: string | null | undefined): value is LocaleCode {
  return Boolean(value && SUPPORTED_LOCALES.some(l => l.code === value));
}

export function getLocaleInfo(code: LocaleCode): LocaleInfo {
  return SUPPORTED_LOCALES.find(l => l.code === code) ?? SUPPORTED_LOCALES[0];
}

export function readLocale(): LocaleCode {
  if (activeLocale !== null) return activeLocale;
  activeLocale = readStorageLocale();
  return activeLocale;
}

export function applyLocaleToDocument(locale: LocaleCode): void {
  if (typeof document === 'undefined') return;
  const info = getLocaleInfo(locale);
  document.documentElement.lang = info.code;
  document.documentElement.dir = info.dir;
}

export function setLocale(locale: LocaleCode): void {
  const next: LocaleCode = isSupportedLocale(locale) ? locale : 'en';
  activeLocale = next;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // Ignore storage errors
  }
  applyLocaleToDocument(next);
  for (const listener of listeners) {
    listener(next);
  }
}

export function onLocaleChange(listener: (locale: LocaleCode) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function t(
  key: MessageKey,
  vars?: Record<string, string | number>,
  locale: LocaleCode = readLocale()
): string {
  const dict = DICTIONARIES[locale] ?? en;
  let text: string = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export function formatLocaleNumber(
  value: number,
  locale: LocaleCode = readLocale()
): string {
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return value.toLocaleString();
  }
}

export function formatLocaleDate(
  dateInput: Date | number | string,
  locale: LocaleCode = readLocale()
): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function formatRelativeTime(timestamp: number, locale: LocaleCode = readLocale()): string {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return t('recent.justNow', undefined, locale);
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('recent.minutesAgo', { n: minutes }, locale);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('recent.hoursAgo', { n: hours }, locale);
  const days = Math.floor(hours / 24);
  return t('recent.daysAgo', { n: days }, locale);
}

/**
 * Applies translations to DOM elements annotated with `data-i18n`, `data-i18n-placeholder`,
 * or `data-i18n-aria-label` in static/editorial HTML pages and workspace shells.
 */
export function translateDocument(root: ParentNode = document, locale: LocaleCode = readLocale()): void {
  applyLocaleToDocument(locale);

  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n as MessageKey | undefined;
    if (!key) return;
    const countAttr = el.dataset.i18nCount;
    const vars = countAttr !== undefined ? { count: countAttr } : undefined;
    el.textContent = t(key, vars, locale);
  });

  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-i18n-placeholder]').forEach(el => {
    const key = el.dataset.i18nPlaceholder as MessageKey | undefined;
    if (key) el.placeholder = t(key, undefined, locale);
  });

  root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]').forEach(el => {
    const key = el.dataset.i18nAriaLabel as MessageKey | undefined;
    if (key) el.setAttribute('aria-label', t(key, undefined, locale));
  });

  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => {
    const key = el.dataset.i18nTitle as MessageKey | undefined;
    if (key) el.setAttribute('title', t(key, undefined, locale));
  });
}

/**
 * Populates a <select data-lang-select> element with all 7 supported languages and wires persistence.
 */
export function initLanguageSwitcher(root: ParentNode = document): void {
  const selects = Array.from(root.querySelectorAll<HTMLSelectElement>('select[data-lang-select]'));
  const current = readLocale();
  applyLocaleToDocument(current);

  for (const select of selects) {
    select.innerHTML = '';
    for (const loc of SUPPORTED_LOCALES) {
      const opt = document.createElement('option');
      opt.value = loc.code;
      opt.textContent = loc.nativeName;
      if (loc.code === current) opt.selected = true;
      select.appendChild(opt);
    }
    select.setAttribute('aria-label', t('app.language', undefined, current));

    select.addEventListener('change', () => {
      if (isSupportedLocale(select.value)) {
        setLocale(select.value);
      }
    });
  }

  onLocaleChange(newLocale => {
    for (const select of selects) {
      select.value = newLocale;
      select.setAttribute('aria-label', t('app.language', undefined, newLocale));
    }
  });
}
