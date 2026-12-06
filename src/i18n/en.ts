export const APP_VERSION = '2.0.0';
export const CONTACT_EMAIL = 'support@textpolish.example';

export const en = {
  'app.name': 'TextPolish',
  'app.badge.zeroBytes': '0 bytes uploaded',
  'app.search.placeholder': 'Search views or run a tool…',
  'view.home.title': 'Home',
  'view.home.sub': 'Your files. Your device. Nothing uploaded.',
  'view.files.title': 'Files',
  'view.files.sub': 'Files stay only in this browser tab.',
  'view.tools.title': 'Tools',
  'view.tools.sub': 'Tools enable automatically based on your selected files.',
  'view.recent.title': 'Recent',
  'view.recent.sub': 'Last 10 actions stored in IndexedDB on this device only.',
  'view.settings.title': 'Settings',
  'view.settings.sub': 'Theme, privacy, offline status, and local data controls.',
  'onboarding.text': '1. Add files  ·  2. Pick a tool  ·  3. Export locally (0 bytes uploaded).',
  'onboarding.dismiss': 'Dismiss guide',
  'files.empty': 'No files yet. Add files above to get started.',
  'files.selectedCount': '{count} selected',
  'files.added': 'Added {count} {unit} locally{skipNote}.{mixedNote}',
  'files.mixedNote': ' Selected the first file type — use chips to switch.',
  'files.unsupported': 'Unsupported file type. Use PDF, TXT, MD, DOCX, JPG, PNG, or BIB.',
  'files.duplicates': 'Those files are already in your list.',
  'files.removed': 'Removed {count} {unit}.',
  'tools.loadingEngine': 'Loading engine…',
  'tools.selectPrompt': 'Select one or more files to enable matching tools.',
  'tools.readyCount': '{count} {unit} ready for your selected files.',
  'tools.mixedWarning': 'Selected files are different types. Use the filter chips to select one type (or PDF + TXT/MD/DOCX for Submission pack).',
  'tools.noMatch': 'No tools match the current selection count or file type.',
  'tools.preselected': 'Highlighted "{name}" — add matching files or click it to begin.',
  'tools.addFileToStart': 'Add a file to start.',
  'panel.processing': 'Processing locally…',
  'panel.validationPrompt': 'Fix the highlighted field to export.',
  'panel.failed': 'Could not complete this action.',
  'panel.exported': 'Exported result from {name}.',
  'recent.empty': 'No recent actions yet.',
  'recent.cleared': 'Recent history cleared.',
  'recent.clearFailed': 'Could not clear recent history.',
  'goals.wordsSelected': '{count} words selected',
  'goals.passed': 'Deadline passed',
  'goals.oneDay': '1 day left',
  'goals.manyDays': '{days} days left',
  'offline.readySub': 'App shell and tools are cached on this device.',
  'offline.installed': 'TextPolish installed for offline use.'
} as const;

export type MessageKey = keyof typeof en;

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let text: string = en[key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}
