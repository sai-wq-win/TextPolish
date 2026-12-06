import './styles/tokens.css';
import './styles/fonts.css';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/paper.css';
import './styles/themes/midnight.css';
import './styles/themes/high-contrast.css';
import './styles/layout.css';

import { t } from './i18n/en';
import { TOOL_CATEGORIES, TOOL_FORMATS_BY_ID } from './tools/categories';
import { TOOLS, getToolById, getToolsStatusHint, toolEnabled } from './tools/registry';
import type { Tool } from './tools/types';
import { initDropzone } from './ui/dropzone';
import { renderFileList, syncFileSelectionInPlace, type FileEntry } from './ui/filelist';
import { trapModalFocus } from './ui/focus-trap';
import { initPalette, type PaletteCommand } from './ui/palette';
import { initResultPanel } from './ui/panel';
import { initThemeToggle } from './ui/theme-toggle';
import {
  categoryOf,
  countWordsInString,
  escapeHtml,
  extOf,
  relativeTime,
  type FileCategory
} from './utils/format';

/* ===== TYPES & CONSTANTS ===== */
type ViewId = 'home' | 'files' | 'tools' | 'recent' | 'settings';
type FilterChip = 'all' | 'pdf' | 'text' | 'word' | 'image' | 'bib';

interface RecentItem {
  id?: number;
  toolName: string;
  fileNames: string[];
  time: number;
}

interface GoalsData {
  words: number;
  deadline: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SUPPORTED_EXTS = new Set(['.pdf', '.txt', '.md', '.docx', '.jpg', '.jpeg', '.png', '.bib']);
const GOALS_KEY = 'textpolish-goals';
const ONBOARDING_KEY = 'textpolish-onboarding-dismissed';

const VIEWS: Record<ViewId, { title: string; sub: string }> = {
  home:     { title: t('view.home.title'),     sub: t('view.home.sub') },
  files:    { title: t('view.files.title'),    sub: t('view.files.sub') },
  tools:    { title: t('view.tools.title'),    sub: t('view.tools.sub') },
  recent:   { title: t('view.recent.title'),   sub: t('view.recent.sub') },
  settings: { title: t('view.settings.title'), sub: t('view.settings.sub') }
};

/* ===== DOM REFERENCES ===== */
function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

const mainEl = getEl<HTMLElement>('main');
const viewTitleEl = getEl<HTMLElement>('view-title');
const viewSubEl = getEl<HTMLElement>('view-sub');
const settingsCardEl = getEl<HTMLElement>('settings-card');
const onboardingBannerEl = getEl<HTMLElement>('onboarding-banner');
const onboardingDismissBtn = getEl<HTMLButtonElement>('onboarding-dismiss');
const fileListEl = getEl<HTMLUListElement>('file-list');
const filterChipsEl = getEl<HTMLElement>('filter-chips');
const selectedCountEl = getEl<HTMLElement>('selected-count');
const clearSelBtn = getEl<HTMLButtonElement>('clear-selection');
const removeSelBtn = getEl<HTMLButtonElement>('remove-selected');
const toolsGridEl = getEl<HTMLElement>('tools-grid');
const toolsHintEl = getEl<HTMLElement>('tools-hint');
const toolsNoteEl = getEl<HTMLElement>('tools-note');
const recentListEl = getEl<HTMLUListElement>('recent-list');
const goalWordsInput = getEl<HTMLInputElement>('goal-words');
const goalDeadlineInput = getEl<HTMLInputElement>('goal-deadline');
const goalBarEl = getEl<HTMLElement>('goal-bar');
const goalProgressEl = getEl<HTMLElement>('goal-progress');
const goalCurrentEl = getEl<HTMLElement>('goal-current');
const goalPctEl = getEl<HTMLElement>('goal-pct');
const goalCountdownEl = getEl<HTMLElement>('goal-countdown');
const installBtn = getEl<HTMLButtonElement>('install-btn');
const offlineBadgeEl = getEl<HTMLElement>('offline-badge');
const offlineSubEl = getEl<HTMLElement>('offline-sub');
const shortcutsTriggerBtn = getEl<HTMLButtonElement>('shortcuts-trigger');
const shortcutsBackdropEl = getEl<HTMLElement>('shortcuts-backdrop');
const shortcutsDialogEl = getEl<HTMLElement>('shortcuts-dialog');
const shortcutsCloseBtn = getEl<HTMLButtonElement>('shortcuts-close');
const navFilesCountEl = document.getElementById('nav-files-count');
const navToolsCountEl = document.getElementById('nav-tools-count');
const toastEl = getEl<HTMLElement>('toast');

if (/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)) {
  getEl<HTMLElement>('kbd-hint').textContent = '⌘ K';
}

/* ===== TOAST ===== */
let toastTimer: number | undefined;
function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3200);
}

/* ===== FIRST-RUN ONBOARDING BANNER ===== */
try {
  if (localStorage.getItem(ONBOARDING_KEY) !== '1') {
    onboardingBannerEl.hidden = false;
  }
} catch {
  onboardingBannerEl.hidden = false;
}

onboardingDismissBtn.addEventListener('click', () => {
  onboardingBannerEl.hidden = true;
  try {
    localStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    // Ignore storage errors
  }
});

/* ===== KEYBOARD SHORTCUTS DIALOG (?) ===== */
let lastFocusedBeforeShortcuts: HTMLElement | null = null;

function openShortcutsDialog(): void {
  lastFocusedBeforeShortcuts =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  shortcutsBackdropEl.hidden = false;
  requestAnimationFrame(() => {
    shortcutsBackdropEl.classList.add('open');
    shortcutsCloseBtn.focus();
  });
}

function closeShortcutsDialog(): void {
  if (shortcutsBackdropEl.hidden) return;
  shortcutsBackdropEl.classList.remove('open');
  window.setTimeout(() => {
    shortcutsBackdropEl.hidden = true;
    lastFocusedBeforeShortcuts?.focus();
  }, 150);
}

shortcutsTriggerBtn.addEventListener('click', openShortcutsDialog);
shortcutsCloseBtn.addEventListener('click', closeShortcutsDialog);
shortcutsBackdropEl.addEventListener('click', e => {
  if (e.target === shortcutsBackdropEl) closeShortcutsDialog();
});
shortcutsDialogEl.addEventListener('keydown', e => {
  if (!shortcutsBackdropEl.hidden) trapModalFocus(shortcutsDialogEl, e);
});

/* ===== STATE ===== */
let nextFileId = 1;
let entries: FileEntry[] = [];
const selectedIds = new Set<number>();
let selectedTextWords = 0;
let runningToolId: string | null = null;
let highlightedToolId: string | null = null;

function getSelectedFiles(): File[] {
  return entries.filter(e => selectedIds.has(e.id)).map(e => e.file);
}

/* ===== INDEXEDDB RECENT WORK ===== */
let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open('textpolish-db', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('recent')) {
        db.createObjectStore('recent', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function getRecentItems(): Promise<RecentItem[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('recent', 'readonly');
      const req = tx.objectStore('recent').getAll();
      req.onsuccess = () => {
        const items = (req.result as RecentItem[]).sort((a, b) => b.time - a.time);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function addRecentItem(toolName: string, files: File[]): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction('recent', 'readwrite');
    tx.objectStore('recent').add({
      toolName,
      fileNames: files.length > 0 ? files.map(f => f.name) : ['pasted text'],
      time: Date.now()
    } satisfies RecentItem);
    await new Promise<void>(resolve => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });

    const all = await getRecentItems();
    if (all.length > 10) {
      const trimTx = db.transaction('recent', 'readwrite');
      for (const old of all.slice(10)) {
        if (typeof old.id === 'number') {
          trimTx.objectStore('recent').delete(old.id);
        }
      }
    }
    await renderRecent();
  } catch {
    // Ignore storage failures
  }
}

async function clearRecentItems(): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction('recent', 'readwrite');
    tx.objectStore('recent').clear();
    await new Promise<void>(resolve => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    await renderRecent();
    showToast(t('recent.cleared'));
  } catch {
    showToast(t('recent.clearFailed'));
  }
}

async function renderRecent(): Promise<void> {
  const items = await getRecentItems();
  recentListEl.innerHTML = '';

  if (items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-note';
    empty.textContent = t('recent.empty');
    recentListEl.appendChild(empty);
    return;
  }

  for (const item of items.slice(0, 10)) {
    const li = document.createElement('li');
    li.className = 'recent-item';
    const label = `${item.toolName} · ${item.fileNames.join(', ')}`;

    const textSpan = document.createElement('span');
    textSpan.className = 'recent-text';
    textSpan.textContent = label;
    textSpan.title = label;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'recent-time';
    timeSpan.textContent = relativeTime(item.time);

    li.append(textSpan, timeSpan);
    recentListEl.appendChild(li);
  }
}

/* ===== GOALS (SELECTED .TXT / .MD FILES) ===== */
function readGoals(): GoalsData {
  try {
    const raw = localStorage.getItem(GOALS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GoalsData>;
      return {
        words: Number(parsed.words) || 0,
        deadline: typeof parsed.deadline === 'string' ? parsed.deadline : ''
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { words: 0, deadline: '' };
}

function saveGoals(goals: GoalsData): void {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
  } catch {
    // Ignore storage errors
  }
}

async function recalcSelectedGoalWords(): Promise<void> {
  const selected = getSelectedFiles();
  let total = 0;

  for (const file of selected) {
    const ext = extOf(file.name);
    if (ext === '.txt' || ext === '.md') {
      try {
        const text = await file.text();
        total += countWordsInString(text);
      } catch {
        // Skip unreadable files
      }
    }
  }

  selectedTextWords = total;
  renderGoals();
}

function renderGoals(): void {
  const goals = readGoals();
  const target = Math.max(0, goals.words);
  const pct = target > 0 ? Math.min(100, Math.round((selectedTextWords / target) * 100)) : 0;

  goalProgressEl.style.width = `${pct}%`;
  goalBarEl.setAttribute('aria-valuenow', String(pct));
  goalCurrentEl.textContent = t('goals.wordsSelected', {
    count: selectedTextWords.toLocaleString()
  });
  goalPctEl.textContent = `${pct}%`;

  goalCountdownEl.classList.remove('overdue');
  if (!goals.deadline) {
    goalCountdownEl.textContent = '—';
    return;
  }

  const deadlineDate = new Date(`${goals.deadline}T23:59:59`);
  if (Number.isNaN(deadlineDate.getTime())) {
    goalCountdownEl.textContent = '—';
    return;
  }

  const diffMs = deadlineDate.getTime() - Date.now();
  if (diffMs <= 0) {
    goalCountdownEl.textContent = t('goals.passed');
    goalCountdownEl.classList.add('overdue');
    return;
  }

  const days = Math.ceil(diffMs / 86_400_000);
  goalCountdownEl.textContent = days === 1 ? t('goals.oneDay') : t('goals.manyDays', { days });
}

/* ===== VIEW SWITCHING ===== */
function setView(view: ViewId): void {
  mainEl.dataset.view = view;
  mainEl.classList.remove('view-entering');
  void mainEl.offsetWidth;
  mainEl.classList.add('view-entering');
  viewTitleEl.textContent = VIEWS[view].title;
  viewSubEl.textContent = VIEWS[view].sub;
  settingsCardEl.toggleAttribute('hidden', view !== 'settings');
  if (view !== 'tools') highlightedToolId = null;

  document.querySelectorAll<HTMLButtonElement>('.nav-item, .tabbar button').forEach(btn => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (view === 'recent') {
    void renderRecent();
  }
}

document.querySelectorAll<HTMLButtonElement>('.nav-item, .tabbar button').forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view as ViewId | undefined;
    if (view && view in VIEWS) {
      setView(view);
    }
  });
});

/* ===== RESULT PANEL & TOOL RUNNER ===== */
const panel = initResultPanel((tool, files) => {
  void addRecentItem(tool.name, files);
  showToast(t('panel.exported', { name: tool.name }));
});

async function runToolById(toolId: string): Promise<void> {
  if (runningToolId) return;
  const tool = getToolById(toolId);
  const selected = getSelectedFiles();
  if (!tool || !toolEnabled(tool, selected)) return;

  runningToolId = toolId;
  renderTools();

  try {
    await panel.openForTool(tool, selected);
  } catch (err) {
    const msg = err instanceof Error ? err.message : t('panel.failed');
    showToast(msg);
  } finally {
    runningToolId = null;
    renderTools();
  }
}

/* ===== FILTER CHIPS ===== */
function updateFilterChips(): void {
  const counts: Record<FilterChip, number> = {
    all: entries.length,
    pdf: 0,
    text: 0,
    word: 0,
    image: 0,
    bib: 0
  };

  for (const entry of entries) {
    const cat = categoryOf(entry.file.name);
    if (cat in counts) {
      counts[cat as FilterChip] += 1;
    }
  }

  filterChipsEl.querySelectorAll<HTMLButtonElement>('button[data-filter]').forEach(btn => {
    const key = btn.dataset.filter as FilterChip;
    const count = counts[key] ?? 0;
    btn.disabled = count === 0;

    if (key === 'all') {
      btn.classList.toggle('active', entries.length > 0 && selectedIds.size === entries.length);
    } else {
      const matchingIds = entries
        .filter(e => categoryOf(e.file.name) === (key as FileCategory))
        .map(e => e.id);
      const isExactMatch =
        matchingIds.length > 0 &&
        matchingIds.length === selectedIds.size &&
        matchingIds.every(id => selectedIds.has(id));
      btn.classList.toggle('active', isExactMatch);
    }
  });
}

filterChipsEl.querySelectorAll<HTMLButtonElement>('button[data-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    const filter = btn.dataset.filter as FilterChip;
    selectedIds.clear();

    if (filter === 'all') {
      entries.forEach(e => selectedIds.add(e.id));
    } else {
      entries
        .filter(e => categoryOf(e.file.name) === (filter as FileCategory))
        .forEach(e => selectedIds.add(e.id));
    }

    syncFileSelectionInPlace(fileListEl, selectedCountEl, clearSelBtn, removeSelBtn, selectedIds);
    updateFilterChips();
    renderTools();
    void recalcSelectedGoalWords();
  });
});

/* ===== RENDERING FILES & TOOLS ===== */
function renderTools(): void {
  const selected = getSelectedFiles();
  toolsGridEl.innerHTML = '';

  let readyCount = 0;

  for (const cat of TOOL_CATEGORIES) {
    const categoryTools = cat.toolIds
      .map(id => getToolById(id))
      .filter((tool): tool is Tool => Boolean(tool));
    if (categoryTools.length === 0) continue;

    const groupEl = document.createElement('div');
    groupEl.className = 'tool-group';

    const groupHead = document.createElement('div');
    groupHead.className = 'tool-group-label';
    groupHead.textContent = cat.label;

    const groupGrid = document.createElement('div');
    groupGrid.className = 'tool-group-grid';

    for (const tool of categoryTools) {
      const enabled = toolEnabled(tool, selected);
      if (enabled) readyCount += 1;
      const isRunning = runningToolId === tool.id;
      const isHighlighted = highlightedToolId === tool.id;
      const formats = (TOOL_FORMATS_BY_ID[tool.id] ?? []).slice(0, 3).join(' · ');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.toolId = tool.id;
      btn.className = [
        'tool-btn',
        enabled ? 'is-ready' : '',
        isHighlighted ? 'is-highlighted' : ''
      ]
        .filter(Boolean)
        .join(' ');
      btn.disabled = !enabled || isRunning;
      btn.setAttribute(
        'aria-label',
        `${tool.name} — ${isRunning ? 'loading' : enabled ? 'ready' : 'disabled'}`
      );
      btn.innerHTML = `
        <span class="tool-btn-top">
          <span class="tool-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${tool.icon}</svg>
          </span>
          ${formats ? `<span class="tool-fmt">${escapeHtml(formats)}</span>` : ''}
        </span>
        <span class="tool-name">${escapeHtml(isRunning ? t('tools.loadingEngine') : tool.name)}</span>
        <span class="tool-desc">${escapeHtml(tool.desc)}</span>
      `;
      btn.addEventListener('click', () => {
        highlightedToolId = null;
        void runToolById(tool.id);
      });
      groupGrid.appendChild(btn);
    }

    groupEl.append(groupHead, groupGrid);
    toolsGridEl.appendChild(groupEl);
  }

  if (navFilesCountEl) navFilesCountEl.textContent = String(entries.length);
  if (navToolsCountEl) navToolsCountEl.textContent = String(readyCount);

  toolsHintEl.textContent =
    selected.length > 0 ? t('files.selectedCount', { count: selected.length }) : 'Select files';
  const hint = getToolsStatusHint(selected);
  toolsNoteEl.textContent = hint.text;
  toolsNoteEl.classList.toggle('is-warning', hint.isWarning);
}

function renderAllFileState(): void {
  renderFileList(
    fileListEl,
    selectedCountEl,
    clearSelBtn,
    removeSelBtn,
    entries,
    selectedIds,
    {
      onToggle(id, isSelected) {
        if (isSelected) selectedIds.add(id);
        else selectedIds.delete(id);
        syncFileSelectionInPlace(fileListEl, selectedCountEl, clearSelBtn, removeSelBtn, selectedIds);
        updateFilterChips();
        renderTools();
        void recalcSelectedGoalWords();
      },
      onRemove(id) {
        entries = entries.filter(e => e.id !== id);
        selectedIds.delete(id);
        renderAllFileState();
      }
    }
  );
  updateFilterChips();
  renderTools();
  void recalcSelectedGoalWords();
}

/* ===== HASH DEEP-LINKING (/app/#tool=<id>) ===== */
function applyToolHash(): void {
  const match = window.location.hash.match(/^#tool=([a-z0-9-]+)$/i);
  if (!match) return;
  const tool = getToolById(match[1]);
  if (!tool) return;

  highlightedToolId = tool.id;
  setView('tools');
  renderTools();
  const btn = toolsGridEl.querySelector<HTMLButtonElement>(`button[data-tool-id="${tool.id}"]`);
  btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!toolEnabled(tool, getSelectedFiles())) {
    toolsHintEl.textContent = t('tools.addFileToStart');
  }
  showToast(t('tools.preselected', { name: tool.name }));

  if (tool.allowEmptyFiles) {
    void runToolById(tool.id);
  }
}

window.addEventListener('hashchange', applyToolHash);

/* ===== WIRE UP UI MODULES ===== */
initThemeToggle(getEl<HTMLButtonElement>('theme-toggle'), getEl<HTMLElement>('theme-opts'));

initDropzone({
  dropzoneEl: getEl<HTMLElement>('dropzone'),
  inputEl: getEl<HTMLInputElement>('file-input'),
  onWarn: showToast,
  onFilesAdded(incoming, fileWarning) {
    const addedEntries: FileEntry[] = [];
    let skippedUnsupported = 0;

    for (const file of incoming) {
      if (!SUPPORTED_EXTS.has(extOf(file.name))) {
        skippedUnsupported += 1;
        continue;
      }
      const duplicate = entries.some(
        e => e.file.name === file.name && e.file.size === file.size
      );
      if (duplicate) continue;

      const entry: FileEntry = { id: nextFileId++, file };
      entries.push(entry);
      addedEntries.push(entry);
    }

    if (addedEntries.length > 0) {
      const firstCategory = categoryOf(addedEntries[0].file.name);
      selectedIds.clear();
      for (const entry of addedEntries) {
        if (categoryOf(entry.file.name) === firstCategory) {
          selectedIds.add(entry.id);
        }
      }
    }

    renderAllFileState();

    if (addedEntries.length > 0) {
      const categories = new Set(addedEntries.map(e => categoryOf(e.file.name)));
      const mixedNote = categories.size > 1 ? t('files.mixedNote') : '';
      const skipNote = skippedUnsupported > 0 ? ` (${skippedUnsupported} unsupported skipped)` : '';
      const addedMessage = t('files.added', {
        count: addedEntries.length,
        unit: addedEntries.length === 1 ? 'file' : 'files',
        skipNote,
        mixedNote
      });
      showToast([addedMessage, fileWarning].filter(Boolean).join(' '));
    } else if (skippedUnsupported > 0) {
      showToast([t('files.unsupported'), fileWarning].filter(Boolean).join(' '));
    } else {
      showToast([t('files.duplicates'), fileWarning].filter(Boolean).join(' '));
    }
  }
});

clearSelBtn.addEventListener('click', () => {
  selectedIds.clear();
  syncFileSelectionInPlace(fileListEl, selectedCountEl, clearSelBtn, removeSelBtn, selectedIds);
  updateFilterChips();
  renderTools();
  void recalcSelectedGoalWords();
});

removeSelBtn.addEventListener('click', () => {
  const count = selectedIds.size;
  entries = entries.filter(e => !selectedIds.has(e.id));
  selectedIds.clear();
  renderAllFileState();
  showToast(t('files.removed', { count, unit: count === 1 ? 'file' : 'files' }));
});

getEl<HTMLButtonElement>('clear-recent').addEventListener('click', () => {
  void clearRecentItems();
});

/* Goals inputs */
const initialGoals = readGoals();
goalWordsInput.value = initialGoals.words > 0 ? String(initialGoals.words) : '';
goalDeadlineInput.value = initialGoals.deadline;

goalWordsInput.addEventListener('input', () => {
  const current = readGoals();
  current.words = Math.max(0, parseInt(goalWordsInput.value, 10) || 0);
  saveGoals(current);
  renderGoals();
});

goalDeadlineInput.addEventListener('change', () => {
  const current = readGoals();
  current.deadline = goalDeadlineInput.value;
  saveGoals(current);
  renderGoals();
});

/* Command Palette */
const palette = initPalette(() => {
  const commands: PaletteCommand[] = [];
  const selected = getSelectedFiles();

  (Object.keys(VIEWS) as ViewId[]).forEach(viewId => {
    commands.push({
      id: `view:${viewId}`,
      label: VIEWS[viewId].title,
      hint: 'View',
      run: () => setView(viewId)
    });
  });

  TOOLS.filter((tool: Tool) => toolEnabled(tool, selected)).forEach(tool => {
    commands.push({
      id: `tool:${tool.id}`,
      label: tool.name,
      hint: 'Run tool',
      run: () => {
        void runToolById(tool.id);
      }
    });
  });

  return commands;
});

getEl<HTMLButtonElement>('search-trigger').addEventListener('click', () => palette.open());

document.addEventListener('keydown', e => {
  const target = e.target as HTMLElement | null;
  const typing =
    target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (palette.isOpen()) palette.close();
    else palette.open();
  } else if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    if (shortcutsBackdropEl.hidden) openShortcutsDialog();
    else closeShortcutsDialog();
  } else if (e.key === 'Escape') {
    palette.close();
    panel.close();
    closeShortcutsDialog();
  }
});

/* ===== PWA INSTALL PROMPT & PRODUCTION SERVICE WORKER ===== */
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e as BeforeInstallPromptEvent;
  installBtn.hidden = false;
});

installBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  await deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    showToast(t('offline.installed'));
  }
  deferredInstallPrompt = null;
  installBtn.hidden = true;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  installBtn.hidden = true;
});

function markOfflineReady(): void {
  offlineBadgeEl.hidden = false;
  offlineSubEl.textContent = t('offline.readySub');
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        if (navigator.serviceWorker.controller) {
          markOfflineReady();
        }
      })
      .catch(() => {
        // Ignore service worker registration errors
      });

    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'OFFLINE_READY') {
        markOfflineReady();
      }
    });
  });
}

/* ===== INITIAL RENDER ===== */
setView('home');
renderAllFileState();
void renderRecent();
applyToolHash();
