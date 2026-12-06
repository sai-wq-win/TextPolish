import { onLocaleChange, t, type MessageKey } from '../i18n';

export type ThemePref = 'system' | 'light' | 'dark' | 'paper' | 'midnight' | 'high-contrast';

const THEME_KEY = 'textpolish-theme';
export const THEME_PREFS: ThemePref[] = [
  'system',
  'light',
  'dark',
  'paper',
  'midnight',
  'high-contrast'
];

const THEME_LABEL_KEYS: Record<ThemePref, MessageKey> = {
  system: 'theme.system',
  light: 'theme.light',
  dark: 'theme.dark',
  paper: 'theme.paper',
  midnight: 'theme.midnight',
  'high-contrast': 'theme.highContrast'
};

export function readThemePref(): ThemePref {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && (THEME_PREFS as string[]).includes(saved)) {
      return saved as ThemePref;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function saveThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Ignore storage access errors
  }
}

export function resolveTheme(pref: ThemePref): Exclude<ThemePref, 'system'> {
  if (pref !== 'system') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applySavedTheme(): Exclude<ThemePref, 'system'> {
  const resolved = resolveTheme(readThemePref());
  document.documentElement.dataset.theme = resolved;
  return resolved;
}

export function initThemeToggle(
  toggleBtn: HTMLButtonElement | null,
  segmentedWrap: HTMLElement | null
): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  function apply(pref: ThemePref): void {
    const resolved = resolveTheme(pref);
    document.documentElement.dataset.theme = resolved;

    const prefLabel = t(THEME_LABEL_KEYS[pref]);
    const resolvedLabel = t(THEME_LABEL_KEYS[resolved]);

    if (toggleBtn) {
      toggleBtn.setAttribute(
        'aria-label',
        pref === 'system'
          ? t('theme.labelSystem', { resolved: resolvedLabel })
          : t('theme.label', { name: prefLabel })
      );
      toggleBtn.title = t('theme.title', { name: prefLabel });
    }

    if (segmentedWrap) {
      segmentedWrap.querySelectorAll<HTMLButtonElement>('button[data-pref]').forEach(btn => {
        const isActive = btn.dataset.pref === pref;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }
  }

  toggleBtn?.addEventListener('click', () => {
    const current = readThemePref();
    const next = THEME_PREFS[(THEME_PREFS.indexOf(current) + 1) % THEME_PREFS.length];
    saveThemePref(next);
    apply(next);
  });

  segmentedWrap?.querySelectorAll<HTMLButtonElement>('button[data-pref]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pref = btn.dataset.pref as ThemePref;
      if (THEME_PREFS.includes(pref)) {
        saveThemePref(pref);
        apply(pref);
      }
    });
  });

  media.addEventListener('change', () => apply(readThemePref()));
  onLocaleChange(() => apply(readThemePref()));
  apply(readThemePref());
}
