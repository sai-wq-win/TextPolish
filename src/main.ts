import './styles/tokens.css';
import './styles/fonts.css';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/paper.css';
import './styles/themes/midnight.css';
import './styles/themes/high-contrast.css';
import './styles/layout.css';

import {
  formatLocaleNumber,
  formatRelativeTime,
  initLanguageSwitcher,
  onLocaleChange,
  t,
  translateDocument,
  type MessageKey
} from './i18n';
import { getToolDesc, getToolName } from './i18n/tool-i18n';
import { mountOriginalDocumentViewer, type CleanupHandle } from './preview/viewers';
import { TOOL_CATEGORIES, TOOL_FORMATS_BY_ID, type ToolCategoryId } from './tools/categories';
import { getToolMetaById, normalizeAudienceId, type ToolAudience } from './tools/metadata';
import { TOOLS, getToolById, getToolsStatusHint, toolEnabled } from './tools/registry';
import type { Tool } from './tools/types';
import {
  HERO_ILLUSTRATION_SVG,
  buildRecentlyUsedStrip,
  createWorkspaceGrid,
  initWorkspacesDropdown,
  renderCatalogSearchDropdown,
  type CatalogMatch
} from './ui/dashboard';
import { initDropzone } from './ui/dropzone';
import { renderFileList, syncFileSelectionInPlace, type FileEntry } from './ui/filelist';
import { trapModalFocus } from './ui/focus-trap';
import { initPalette, type PaletteCommand } from './ui/palette';
import { initResultPanel } from './ui/panel';
import { initThemeToggle } from './ui/theme-toggle';
import {
  categoryOf,
  countWordsInString,
  extOf,
  type FileCategory
} from './utils/format';
import {
  readFavourites,
  readRecentToolIds,
  recordRecentToolId,
  toggleFavouriteTool
} from './utils/storage';
import { GUIDED_WORKFLOWS, getWorkflowById, type GuidedWorkflow } from './workflows/workflows';

/* ===== TYPES & CONSTANTS ===== */
type ViewId = 'home' | 'files' | 'tools' | 'recent' | 'favorites' | 'settings';
type FilterChip = 'all' | 'pdf' | 'text' | 'word' | 'image' | 'bib';
type AudienceFilter = 'all' | ToolAudience;
type CategoryFilter = 'all' | ToolCategoryId;

interface RecentItem {
  id?: number;
  toolId?: string;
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

const SUPPORTED_EXTS = new Set([
  '.pdf',
  '.txt',
  '.md',
  '.docx',
  '.jpg',
  '.jpeg',
  '.png',
  '.bib',
  '.json',
  '.csv'
]);
const GOALS_KEY = 'textpolish-goals';
const STARTER_IDS = ['count-words', 'citation-formatter', 'merge-pdfs', 'limit-checker'];

const VIEW_KEYS: Record<ViewId, { title: MessageKey; sub: MessageKey }> = {
  home: { title: 'view.home.title', sub: 'view.home.sub' },
  files: { title: 'view.files.title', sub: 'view.files.sub' },
  tools: { title: 'view.tools.title', sub: 'view.tools.sub' },
  recent: { title: 'view.recent.title', sub: 'view.recent.sub' },
  favorites: { title: 'view.favorites.title', sub: 'view.favorites.sub' },
  settings: { title: 'view.settings.title', sub: 'view.settings.sub' }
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
const favoritesCardEl = getEl<HTMLElement>('favorites-card');
const favoritesListEl = getEl<HTMLElement>('favorites-list');
const dashWorkspacesRootEl = document.getElementById('dash-workspaces-root');
const dashRecentRootEl = document.getElementById('dash-recent-root');
const heroIllustrationEl = document.getElementById('hero-illustration');
const heroSearchEl = document.getElementById('hero-search') as HTMLInputElement | null;
const heroSearchResultsEl = document.getElementById('hero-search-results');
const workflowBarEl = getEl<HTMLElement>('workflow-bar');
const fileListEl = getEl<HTMLUListElement>('file-list');
const filterChipsEl = getEl<HTMLElement>('filter-chips');
const selectedCountEl = getEl<HTMLElement>('selected-count');
const clearSelBtn = getEl<HTMLButtonElement>('clear-selection');
const removeSelBtn = getEl<HTMLButtonElement>('remove-selected');
const origPreviewCardEl = document.getElementById('original-preview-card');
const origPreviewMountEl = document.getElementById('original-preview-mount');
const origPreviewTagEl = document.getElementById('orig-preview-tag');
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

/* ===== KEYBOARD SHORTCUTS DIALOG (?) ===== */
let lastFocusedBeforeShortcuts: HTMLElement | null = null;
let shortcutsOpenRaf = 0;

function openShortcutsDialog(fallbackFocus?: HTMLElement): void {
  window.cancelAnimationFrame(shortcutsOpenRaf);
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  lastFocusedBeforeShortcuts =
    active && active !== document.body ? active : (fallbackFocus ?? active);
  shortcutsBackdropEl.hidden = false;
  shortcutsOpenRaf = window.requestAnimationFrame(() => {
    shortcutsOpenRaf = 0;
    shortcutsBackdropEl.classList.add('open');
    shortcutsCloseBtn.focus();
  });
}

function closeShortcutsDialog(): void {
  window.cancelAnimationFrame(shortcutsOpenRaf);
  shortcutsOpenRaf = 0;
  if (shortcutsBackdropEl.hidden) return;
  shortcutsBackdropEl.classList.remove('open');
  if (shortcutsDialogEl.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  if (lastFocusedBeforeShortcuts?.isConnected) {
    lastFocusedBeforeShortcuts.focus();
  }
  window.setTimeout(() => {
    shortcutsBackdropEl.hidden = true;
  }, 150);
}

shortcutsTriggerBtn.addEventListener('click', () => openShortcutsDialog(shortcutsTriggerBtn));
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
let currentView: ViewId = 'home';
let activeAudience: AudienceFilter = 'all';
let activeCategory: CategoryFilter = 'all';
let toolSearchQuery = '';
let showAllTools = false;
let activeWorkflow: GuidedWorkflow | null = null;
const completedWorkflowSteps = new Set<string>();
let offlineReady = false;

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
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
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

async function addRecentItem(tool: Tool, files: File[]): Promise<void> {
  recordRecentToolId(tool.id);
  try {
    const db = await openDB();
    const tx = db.transaction('recent', 'readwrite');
    tx.objectStore('recent').add({
      toolId: tool.id,
      toolName: tool.name,
      fileNames: files.length > 0 ? files.map(f => f.name) : [t('recent.pastedText')],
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
  } else {
    for (const item of items.slice(0, 10)) {
      const li = document.createElement('li');
      li.className = 'recent-item';
      const localizedName = item.toolId ? getToolName(item.toolId, item.toolName) : item.toolName;
      const label = `${localizedName}: ${item.fileNames.join(', ')}`;

      const textSpan = document.createElement('span');
      textSpan.className = 'recent-text';
      textSpan.textContent = label;
      textSpan.title = label;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'recent-time';
      timeSpan.textContent = formatRelativeTime(item.time);

      li.append(textSpan, timeSpan);
      recentListEl.appendChild(li);
    }
  }

  renderDashboardHome(items);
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

const wordCountCache = new Map<number, number>();
let goalCalcSeq = 0;

async function recalcSelectedGoalWords(): Promise<void> {
  const mySeq = ++goalCalcSeq;
  const selectedEntries = entries.filter(e => selectedIds.has(e.id));
  let total = 0;

  for (const entry of selectedEntries) {
    const ext = extOf(entry.file.name);
    if (ext === '.txt' || ext === '.md') {
      const cached = wordCountCache.get(entry.id);
      if (cached !== undefined) {
        total += cached;
        continue;
      }
      try {
        const text = await entry.file.text();
        if (mySeq !== goalCalcSeq) return;
        const words = countWordsInString(text);
        wordCountCache.set(entry.id, words);
        total += words;
      } catch {
        // Skip unreadable files
      }
    }
  }

  if (mySeq !== goalCalcSeq) return;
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
    count: formatLocaleNumber(selectedTextWords)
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

let dashRecentExpanded = false;
let latestRecentRuns: RecentItem[] = [];

function openWorkspaceView(wsId: ToolAudience): void {
  activeAudience = wsId;
  activeCategory = 'all';
  showAllTools = true;
  highlightedToolId = null;
  setView('tools');
  renderTools();
}

function renderDashboardHome(recentRuns: RecentItem[] = latestRecentRuns): void {
  latestRecentRuns = recentRuns;
  if (heroIllustrationEl && !heroIllustrationEl.innerHTML) {
    heroIllustrationEl.innerHTML = HERO_ILLUSTRATION_SVG;
  }
  if (dashWorkspacesRootEl) {
    dashWorkspacesRootEl.innerHTML = '';
    dashWorkspacesRootEl.appendChild(createWorkspaceGrid(openWorkspaceView));
  }
  if (dashRecentRootEl) {
    dashRecentRootEl.innerHTML = '';
    dashRecentRootEl.appendChild(
      buildRecentlyUsedStrip({
        recentToolIds: readRecentToolIds(),
        recentRuns,
        expanded: dashRecentExpanded,
        onToggleExpand: () => {
          dashRecentExpanded = !dashRecentExpanded;
          renderDashboardHome(latestRecentRuns);
        },
        onSelectTool: toolId => {
          const tool = getToolById(toolId);
          if (tool && toolEnabled(tool, getSelectedFiles())) {
            void runToolById(toolId);
          } else {
            highlightedToolId = toolId;
            setView('tools');
            renderTools();
          }
        },
        onOpenRecentView: () => setView('recent')
      })
    );
  }
}

function renderFavoritesView(): void {
  const favIds = readFavourites();
  const favSet = new Set(favIds);
  const selected = getSelectedFiles();
  favoritesListEl.innerHTML = '';

  const tools = favIds.map(id => getToolById(id)).filter((tool): tool is Tool => Boolean(tool));
  if (tools.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'favorites-empty';
    const msg = document.createElement('span');
    msg.textContent = t('dash.favorites.empty');
    const browseBtn = document.createElement('button');
    browseBtn.type = 'button';
    browseBtn.className = 'btn-secondary btn-sm';
    browseBtn.textContent = t('dash.favorites.browse');
    browseBtn.addEventListener('click', () => setView('home'));
    empty.append(msg, browseBtn);
    favoritesListEl.appendChild(empty);
    return;
  }

  for (const tool of tools) {
    favoritesListEl.appendChild(buildToolCard(tool, selected, favSet));
  }
}

/* ===== VIEW SWITCHING ===== */
function refreshViewHeader(): void {
  viewTitleEl.textContent = t(VIEW_KEYS[currentView].title);
  viewSubEl.textContent = t(VIEW_KEYS[currentView].sub);
}

function setView(view: ViewId): void {
  currentView = view;
  mainEl.dataset.view = view;
  mainEl.classList.remove('view-entering');
  void mainEl.offsetWidth;
  mainEl.classList.add('view-entering');
  refreshViewHeader();
  settingsCardEl.toggleAttribute('hidden', view !== 'settings');
  favoritesCardEl.toggleAttribute('hidden', view !== 'favorites');
  if (view !== 'tools') highlightedToolId = null;

  document.querySelectorAll<HTMLButtonElement>('.nav-item[data-view], .tabbar button[data-view]').forEach(btn => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (view === 'recent') {
    void renderRecent();
  } else if (view === 'favorites') {
    renderFavoritesView();
  }
}

document.querySelectorAll<HTMLButtonElement>('.nav-item[data-view], .tabbar button[data-view]').forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view as ViewId | undefined;
    if (view && view in VIEW_KEYS) {
      setView(view);
    }
  });
});

/* ===== GUIDED WORKFLOWS ===== */
function renderWorkflowBar(): void {
  if (!activeWorkflow) {
    workflowBarEl.hidden = true;
    workflowBarEl.innerHTML = '';
    return;
  }

  workflowBarEl.hidden = false;
  workflowBarEl.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'workflow-bar-head';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'workflow-bar-title';
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = t('workflow.label');
  const title = document.createElement('strong');
  title.textContent = t(activeWorkflow.titleKey);
  titleWrap.append(badge, title);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-secondary btn-sm';
  closeBtn.textContent = t('workflow.close');
  closeBtn.addEventListener('click', () => {
    activeWorkflow = null;
    completedWorkflowSteps.clear();
    renderWorkflowBar();
  });
  head.append(titleWrap, closeBtn);

  const grid = document.createElement('div');
  grid.className = 'workflow-steps-grid';

  const selected = getSelectedFiles();

  activeWorkflow.steps.forEach((step, idx) => {
    const tool = getToolById(step.toolId);
    if (!tool) return;
    const isDone = completedWorkflowSteps.has(step.toolId);
    const enabled = toolEnabled(tool, selected);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = isDone ? 'workflow-step-btn is-done' : 'workflow-step-btn';

    const meta = document.createElement('div');
    meta.className = 'workflow-step-meta';
    const stepLabel = document.createElement('span');
    stepLabel.textContent = t('workflow.stepPrefix', { num: idx + 1 });
    const statusLabel = document.createElement('span');
    statusLabel.textContent = isDone
      ? `✓ ${t('workflow.doneMark')}`
      : enabled
        ? t('tools.statusReady')
        : (TOOL_FORMATS_BY_ID[tool.id] ?? []).slice(0, 3).join(', ');
    meta.append(stepLabel, statusLabel);

    const name = document.createElement('strong');
    name.textContent = getToolName(tool.id, tool.name);

    const desc = document.createElement('span');
    desc.className = 'tool-desc';
    desc.textContent = t(step.labelKey);

    btn.append(meta, name, desc);
    btn.addEventListener('click', () => {
      if (toolEnabled(tool, getSelectedFiles())) {
        void runToolById(tool.id);
      } else {
        highlightedToolId = tool.id;
        renderTools();
        toolsHintEl.textContent = t('tools.addFileToStart');
        showToast(t('tools.preselected', { name: getToolName(tool.id, tool.name) }));
      }
    });

    grid.appendChild(btn);
  });

  workflowBarEl.append(head, grid);
}

/* ===== RESULT PANEL & TOOL RUNNER ===== */
const panel = initResultPanel(
  (tool, files) => {
    void addRecentItem(tool, files);
    if (activeWorkflow?.steps.some(s => s.toolId === tool.id)) {
      completedWorkflowSteps.add(tool.id);
      renderWorkflowBar();
    }
    renderTools();
    showToast(t('panel.exported', { name: getToolName(tool.id, tool.name) }));
  },
  (file, tool) => {
    const entry: FileEntry = { id: nextFileId++, file };
    entries.push(entry);
    selectedIds.clear();
    selectedIds.add(entry.id);
    if (activeWorkflow?.steps.some(s => s.toolId === tool.id)) {
      completedWorkflowSteps.add(tool.id);
      renderWorkflowBar();
    }
    renderAllFileState();
    showToast(t('files.stagedFromExport', { name: file.name }));
  }
);

async function runToolById(toolId: string): Promise<void> {
  if (runningToolId) return;
  const tool = getToolById(toolId);
  const selected = getSelectedFiles();
  if (!tool || !toolEnabled(tool, selected)) return;

  runningToolId = toolId;
  recordRecentToolId(toolId);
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
    renderOriginalFilePreview();
    renderTools();
    renderWorkflowBar();
    void recalcSelectedGoalWords();
  });
});

let originalPreviewHandle: CleanupHandle | null = null;
let originalPreviewSignature = '';

function renderOriginalFilePreview(): void {
  if (!origPreviewCardEl || !origPreviewMountEl) return;
  const selected = getSelectedFiles();
  if (selected.length === 0) {
    originalPreviewHandle?.destroy();
    originalPreviewHandle = null;
    originalPreviewSignature = '';
    origPreviewMountEl.innerHTML = '';
    origPreviewCardEl.hidden = true;
    return;
  }

  const sig = selected.map(f => `${f.name}:${f.size}:${f.lastModified}`).join('|');
  if (sig === originalPreviewSignature && originalPreviewHandle) {
    origPreviewCardEl.hidden = false;
    return;
  }

  originalPreviewSignature = sig;
  originalPreviewHandle?.destroy();
  origPreviewCardEl.hidden = false;
  if (origPreviewTagEl) {
    origPreviewTagEl.textContent = selected.length === 1 ? selected[0].name : `${selected.length}`;
  }
  originalPreviewHandle = mountOriginalDocumentViewer(origPreviewMountEl, selected, { compact: false });
}

/* ===== RENDERING TOOLS WITH PROGRESSIVE DISCOVERY ===== */
function buildToolCard(tool: Tool, selected: File[], favSet: Set<string>): HTMLElement {
  const enabled = toolEnabled(tool, selected);
  const isRunning = runningToolId === tool.id;
  const isHighlighted = highlightedToolId === tool.id;
  const formats = (TOOL_FORMATS_BY_ID[tool.id] ?? []).slice(0, 3).join(', ');
  const localizedName = getToolName(tool.id, tool.name);
  const localizedDesc = getToolDesc(tool.id, tool.desc);

  const wrap = document.createElement('div');
  wrap.className = 'tool-btn-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.toolId = tool.id;
  btn.className = [
    'tool-btn',
    enabled ? 'is-ready' : 'locked',
    isHighlighted ? 'is-highlighted' : ''
  ]
    .filter(Boolean)
    .join(' ');
  btn.disabled = !enabled || isRunning;

  const statusText = isRunning
    ? t('tools.statusLoading')
    : enabled
      ? t('tools.statusReady')
      : t('tools.statusDisabled');
  btn.setAttribute('aria-label', `${localizedName} — ${statusText}`);

  const top = document.createElement('span');
  top.className = 'tool-btn-top';

  const iconSpan = document.createElement('span');
  iconSpan.className = 'tool-icon';
  iconSpan.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${tool.icon}</svg>`;

  const rightMeta = document.createElement('span');
  rightMeta.className = 'tool-btn-head-right';
  if (formats) {
    const fmtSpan = document.createElement('span');
    fmtSpan.className = 'tool-fmt';
    fmtSpan.textContent = formats;
    rightMeta.appendChild(fmtSpan);
  }

  top.append(iconSpan, rightMeta);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'tool-name';
  nameSpan.textContent = isRunning ? t('tools.loadingEngine') : localizedName;

  const descSpan = document.createElement('span');
  descSpan.className = 'tool-desc';
  descSpan.textContent = localizedDesc;

  btn.append(top, nameSpan, descSpan);
  btn.addEventListener('click', () => {
    highlightedToolId = null;
    void runToolById(tool.id);
  });

  // Favourite toggle placed cleanly outside the main button so screen readers & clicks never collide
  const isFav = favSet.has(tool.id);
  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'fav-btn';
  favBtn.style.position = 'absolute';
  favBtn.style.top = '10px';
  favBtn.style.insetInlineEnd = '10px';
  favBtn.textContent = isFav ? '★' : '☆';
  favBtn.setAttribute('aria-pressed', String(isFav));
  favBtn.setAttribute(
    'aria-label',
    t(isFav ? 'tools.favouriteRemove' : 'tools.favouriteAdd', { name: localizedName })
  );
  favBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggleFavouriteTool(tool.id);
    renderTools();
    if (currentView === 'favorites') renderFavoritesView();
  });

  wrap.append(btn, favBtn);
  return wrap;
}

const AUDIENCE_CHOICES: Array<{ id: AudienceFilter; key: MessageKey; descKey?: MessageKey }> = [
  { id: 'all', key: 'audience.all' },
  { id: 'writers', key: 'audience.writers', descKey: 'audience.writers.desc' },
  { id: 'researchers', key: 'audience.researchers', descKey: 'audience.researchers.desc' },
  { id: 'students', key: 'audience.students', descKey: 'audience.students.desc' },
  { id: 'professionals', key: 'audience.professionals', descKey: 'audience.professionals.desc' },
  { id: 'analysts', key: 'audience.analysts', descKey: 'audience.analysts.desc' },
  { id: 'business', key: 'audience.business', descKey: 'audience.business.desc' }
];

let workbenchControlsEl: HTMLDivElement | null = null;
let workbenchResultsEl: HTMLDivElement | null = null;
let workbenchAudNoteEl: HTMLParagraphElement | null = null;
let workbenchSearchEl: HTMLInputElement | null = null;
let workbenchTaskSelectEl: HTMLSelectElement | null = null;
let workbenchControlsLang = '';

function toolMatchesSearch(tool: Tool, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const localizedName = getToolName(tool.id, tool.name).toLowerCase();
  const localizedDesc = getToolDesc(tool.id, tool.desc).toLowerCase();
  const formats = (TOOL_FORMATS_BY_ID[tool.id] ?? []).join(' ').toLowerCase();
  return localizedName.includes(q) || localizedDesc.includes(q) || formats.includes(q) || tool.id.includes(q);
}

function syncWorkbenchControls(): void {
  const docLang = document.documentElement.lang || 'en';
  if (!workbenchControlsEl || !workbenchResultsEl || workbenchControlsLang !== docLang) {
    toolsGridEl.innerHTML = '';

    const controls = document.createElement('div');
    controls.className = 'workbench-controls';

    const audStrip = document.createElement('div');
    audStrip.className = 'pill-strip';
    audStrip.setAttribute('role', 'group');
    audStrip.setAttribute('aria-label', t('landing.entry.byAudience'));

    for (const aud of AUDIENCE_CHOICES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.audienceId = aud.id;
      b.className = activeAudience === aud.id ? 'pill-btn active' : 'pill-btn';
      b.textContent = t(aud.key);
      b.setAttribute('aria-pressed', String(activeAudience === aud.id));
      b.addEventListener('click', () => {
        activeAudience = aud.id;
        syncAudienceControlsState();
        renderToolsResults();
      });
      audStrip.appendChild(b);
    }

    const filterRowRight = document.createElement('div');
    filterRowRight.className = 'workbench-filter-side';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'workbench-search';
    searchInput.className = 'dir-search workbench-search';
    searchInput.value = toolSearchQuery;
    searchInput.placeholder = t('landing.entry.searchPlaceholder');
    searchInput.setAttribute('aria-label', t('landing.entry.searchLabel'));
    searchInput.addEventListener('input', () => {
      toolSearchQuery = searchInput.value;
      renderToolsResults();
    });

    const taskSelect = document.createElement('select');
    taskSelect.className = 'lang-select';
    taskSelect.style.maxWidth = '220px';
    taskSelect.setAttribute('aria-label', t('landing.entry.byTask'));
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = t('cat.all', { count: TOOLS.length });
    if (activeCategory === 'all') allOpt.selected = true;
    taskSelect.appendChild(allOpt);
    for (const cat of TOOL_CATEGORIES.filter(c => c.toolIds.length > 0)) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = t(cat.labelKey);
      if (activeCategory === cat.id) opt.selected = true;
      taskSelect.appendChild(opt);
    }
    taskSelect.addEventListener('change', () => {
      activeCategory = taskSelect.value as CategoryFilter;
      renderToolsResults();
    });

    filterRowRight.append(searchInput, taskSelect);

    const audNote = document.createElement('p');
    audNote.className = 'workbench-audience-note';
    audNote.hidden = true;

    controls.append(audStrip, filterRowRight, audNote);

    const results = document.createElement('div');
    results.id = 'workbench-results';
    results.className = 'workbench-results';

    workbenchControlsEl = controls;
    workbenchResultsEl = results;
    workbenchAudNoteEl = audNote;
    workbenchSearchEl = searchInput;
    workbenchTaskSelectEl = taskSelect;
    workbenchControlsLang = docLang;

    toolsGridEl.append(controls, results);
  }

  syncAudienceControlsState();
}

function syncAudienceControlsState(): void {
  if (!workbenchControlsEl) return;
  workbenchControlsEl.querySelectorAll<HTMLButtonElement>('button[data-audience-id]').forEach(btn => {
    const isSelected = btn.dataset.audienceId === activeAudience;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  });
  if (workbenchTaskSelectEl) {
    workbenchTaskSelectEl.value = activeCategory;
  }
  if (workbenchSearchEl && workbenchSearchEl.value !== toolSearchQuery) {
    workbenchSearchEl.value = toolSearchQuery;
  }
  if (workbenchAudNoteEl) {
    const activeAud = AUDIENCE_CHOICES.find(a => a.id === activeAudience);
    if (activeAud?.descKey) {
      workbenchAudNoteEl.textContent = t(activeAud.descKey);
      workbenchAudNoteEl.hidden = false;
    } else {
      workbenchAudNoteEl.textContent = '';
      workbenchAudNoteEl.hidden = true;
    }
  }
}

function renderToolsResults(): void {
  if (!workbenchResultsEl) return;
  const selected = getSelectedFiles();
  const favList = readFavourites();
  const favSet = new Set(favList);
  const recentIds = readRecentToolIds();

  workbenchResultsEl.innerHTML = '';

  const readyTools = TOOLS.filter(tool => toolEnabled(tool, selected));
  const readyCount = readyTools.length;
  const hasSearch = toolSearchQuery.trim().length > 0;
  let renderedCount = 0;

  // 1. If files are selected, surface ready tools immediately (plus any deep-linked tool)
  if (selected.length > 0 && readyTools.length > 0) {
    let visibleReady = readyTools.filter(tool => {
      if (activeCategory !== 'all') {
        const cat = TOOL_CATEGORIES.find(c => c.id === activeCategory);
        if (cat && !cat.toolIds.includes(tool.id)) return false;
      }
      if (activeAudience !== 'all' && !getToolMetaById(tool.id)?.audiences.includes(activeAudience)) {
        return false;
      }
      return toolMatchesSearch(tool, toolSearchQuery);
    });
    if (highlightedToolId && !hasSearch && !visibleReady.some(x => x.id === highlightedToolId)) {
      const hl = getToolById(highlightedToolId);
      if (hl) visibleReady = [hl, ...visibleReady];
    }
    if (visibleReady.length > 0) {
      renderedCount += visibleReady.length;
      const readyGroup = document.createElement('div');
      readyGroup.className = 'tool-group';
      const head = document.createElement('div');
      head.className = 'tool-group-label';
      head.textContent = t('tools.readySection');
      const grid = document.createElement('div');
      grid.className = 'tool-group-grid';
      for (const tool of visibleReady) {
        grid.appendChild(buildToolCard(tool, selected, favSet));
      }
      readyGroup.append(head, grid);
      workbenchResultsEl.appendChild(readyGroup);
    }
  } else {
    // 2. When no files are selected, keep the surface calm: show favourites, recent, and contextual suggestions
    if (favList.length > 0 && activeAudience === 'all' && activeCategory === 'all' && !hasSearch) {
      const favTools = favList
        .map(id => getToolById(id))
        .filter((tool): tool is Tool => Boolean(tool));
      if (favTools.length > 0) {
        renderedCount += favTools.length;
        const grp = document.createElement('div');
        grp.className = 'tool-group';
        const head = document.createElement('div');
        head.className = 'tool-group-label';
        head.textContent = t('tools.favouritesSection');
        const grid = document.createElement('div');
        grid.className = 'tool-group-grid';
        for (const tool of favTools) {
          grid.appendChild(buildToolCard(tool, selected, favSet));
        }
        grp.append(head, grid);
        workbenchResultsEl.appendChild(grp);
      }
    }

    if (
      recentIds.length > 0 &&
      activeAudience === 'all' &&
      activeCategory === 'all' &&
      !showAllTools &&
      !hasSearch
    ) {
      const recTools = recentIds
        .slice(0, 3)
        .map(id => getToolById(id))
        .filter((tool): tool is Tool => Boolean(tool));
      if (recTools.length > 0) {
        renderedCount += recTools.length;
        const grp = document.createElement('div');
        grp.className = 'tool-group';
        const head = document.createElement('div');
        head.className = 'tool-group-label';
        head.textContent = t('tools.recentSection');
        const grid = document.createElement('div');
        grid.className = 'tool-group-grid';
        for (const tool of recTools) {
          grid.appendChild(buildToolCard(tool, selected, favSet));
        }
        grp.append(head, grid);
        workbenchResultsEl.appendChild(grp);
      }
    }

    // Contextual suggestions (plus any highlighted deep-linked tool)
    let suggested = TOOLS.filter(tool => {
      const meta = getToolMetaById(tool.id);
      if (activeCategory !== 'all') {
        const cat = TOOL_CATEGORIES.find(c => c.id === activeCategory);
        if (cat && !cat.toolIds.includes(tool.id)) return false;
      }
      if (activeAudience !== 'all') {
        if (!meta?.audiences.includes(activeAudience)) return false;
      }
      if (hasSearch) {
        return toolMatchesSearch(tool, toolSearchQuery);
      }
      if (activeAudience === 'all' && activeCategory === 'all') {
        return STARTER_IDS.includes(tool.id) || tool.id === highlightedToolId;
      }
      return true;
    });

    if (highlightedToolId && !hasSearch && !suggested.some(x => x.id === highlightedToolId)) {
      const hl = getToolById(highlightedToolId);
      if (hl) suggested = [hl, ...suggested];
    }

    if (!showAllTools && suggested.length > 0) {
      renderedCount += suggested.length;
      const grp = document.createElement('div');
      grp.className = 'tool-group';
      const head = document.createElement('div');
      head.className = 'tool-group-label';
      head.textContent = t('tools.suggestedSection');
      const grid = document.createElement('div');
      grid.className = 'tool-group-grid';
      for (const tool of suggested) {
        grid.appendChild(buildToolCard(tool, selected, favSet));
      }
      grp.append(head, grid);
      workbenchResultsEl.appendChild(grp);
    }
  }

  // 3. Full directory when expanded
  if (showAllTools) {
    for (const cat of TOOL_CATEGORIES.filter(c => c.toolIds.length > 0)) {
      if (activeCategory !== 'all' && cat.id !== activeCategory) continue;
      const categoryTools = cat.toolIds
        .map(id => getToolById(id))
        .filter((tool): tool is Tool => Boolean(tool))
        .filter(tool => {
          if (activeAudience !== 'all' && !getToolMetaById(tool.id)?.audiences.includes(activeAudience)) {
            return false;
          }
          return toolMatchesSearch(tool, toolSearchQuery);
        });
      if (categoryTools.length === 0) continue;

      renderedCount += categoryTools.length;
      const groupEl = document.createElement('div');
      groupEl.className = 'tool-group';

      const groupHead = document.createElement('div');
      groupHead.className = 'tool-group-label';
      groupHead.textContent = t(cat.labelKey);

      const groupGrid = document.createElement('div');
      groupGrid.className = 'tool-group-grid';

      for (const tool of categoryTools) {
        groupGrid.appendChild(buildToolCard(tool, selected, favSet));
      }

      groupEl.append(groupHead, groupGrid);
      workbenchResultsEl.appendChild(groupEl);
    }
  }

  if (renderedCount === 0) {
    const emptyState = document.createElement('div');
    emptyState.className = 'workbench-empty';
    const msg = document.createElement('span');
    msg.textContent = t('landing.entry.noMatch');
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn-secondary btn-sm';
    resetBtn.textContent = t('landing.entry.resetFilters');
    resetBtn.addEventListener('click', () => {
      activeAudience = 'all';
      activeCategory = 'all';
      toolSearchQuery = '';
      syncAudienceControlsState();
      renderToolsResults();
    });
    emptyState.append(msg, resetBtn);
    workbenchResultsEl.appendChild(emptyState);
  }

  // Disclosure toggle for all tools
  const disclosure = document.createElement('div');
  disclosure.className = 'tools-disclosure';
  const toggleAllBtn = document.createElement('button');
  toggleAllBtn.type = 'button';
  toggleAllBtn.id = 'toggle-all-tools';
  toggleAllBtn.className = 'btn-secondary btn-sm';
  toggleAllBtn.textContent = showAllTools
    ? t('tools.hideAll')
    : t('tools.showAll', { count: TOOLS.length });
  toggleAllBtn.setAttribute('aria-expanded', String(showAllTools));
  toggleAllBtn.addEventListener('click', () => {
    showAllTools = !showAllTools;
    renderToolsResults();
  });
  disclosure.appendChild(toggleAllBtn);
  workbenchResultsEl.appendChild(disclosure);

  if (navFilesCountEl) navFilesCountEl.textContent = String(entries.length);
  if (navToolsCountEl) navToolsCountEl.textContent = String(readyCount);

  toolsHintEl.textContent =
    selected.length > 0 ? t('files.selectedCount', { count: selected.length }) : t('tools.selectFiles');
  const hint = getToolsStatusHint(selected);
  toolsNoteEl.textContent = hint.text;
  toolsNoteEl.classList.toggle('is-warning', hint.isWarning);
}

function renderTools(): void {
  syncWorkbenchControls();
  renderToolsResults();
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
        renderOriginalFilePreview();
        renderTools();
        renderWorkflowBar();
        void recalcSelectedGoalWords();
      },
      onRemove(id) {
        entries = entries.filter(e => e.id !== id);
        selectedIds.delete(id);
        wordCountCache.delete(id);
        renderAllFileState();
      }
    }
  );
  updateFilterChips();
  renderOriginalFilePreview();
  renderTools();
  renderWorkflowBar();
  void recalcSelectedGoalWords();
}

/* ===== HASH DEEP-LINKING (/app/#tool=<id>, #workflow=<id>, #workspace=<id>, #view=<id>) ===== */
function applyLocationHash(): void {
  const rawHash = window.location.hash;

  const viewMatch = rawHash.match(/^#view=([a-z0-9-]+)$/i);
  if (viewMatch) {
    const viewName = viewMatch[1] as ViewId;
    if (viewName in VIEW_KEYS) {
      if (viewName === 'tools') showAllTools = true;
      setView(viewName);
      renderTools();
      return;
    }
  }

  const wsMatch = rawHash.match(/^#workspace=([a-z0-9-]+)$/i);
  if (wsMatch) {
    const normalized = normalizeAudienceId(wsMatch[1]);
    if (normalized) {
      openWorkspaceView(normalized);
      return;
    }
  }

  const wfMatch = rawHash.match(/^#workflow=([a-z0-9-]+)$/i);
  if (wfMatch) {
    const wf = getWorkflowById(wfMatch[1]);
    if (wf) {
      activeWorkflow = wf;
      completedWorkflowSteps.clear();
      setView('home');
      renderWorkflowBar();
      renderTools();
      return;
    }
  }

  const match = rawHash.match(/^#tool=([a-z0-9-]+)$/i);
  if (!match) return;
  const tool = getToolById(match[1]);
  if (!tool) return;

  highlightedToolId = tool.id;
  setView('tools');
  renderTools();
  const btn = toolsGridEl.querySelector<HTMLButtonElement>(`button[data-tool-id="${tool.id}"]`);
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  btn?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  if (!toolEnabled(tool, getSelectedFiles())) {
    toolsHintEl.textContent = t('tools.addFileToStart');
  }
  showToast(t('tools.preselected', { name: getToolName(tool.id, tool.name) }));

  if (tool.allowEmptyFiles) {
    void runToolById(tool.id);
  }
}

window.addEventListener('hashchange', applyLocationHash);

/* ===== HEADER NAV & HERO SEARCH WIRING ===== */
const refreshHeaderWorkspaces = initWorkspacesDropdown(
  document.getElementById('nav-workspaces-btn') as HTMLButtonElement | null,
  document.getElementById('nav-workspaces-menu'),
  openWorkspaceView
);

document.getElementById('nav-all-tools-btn')?.addEventListener('click', () => {
  activeAudience = 'all';
  activeCategory = 'all';
  showAllTools = true;
  highlightedToolId = null;
  setView('tools');
  renderTools();
});

document.getElementById('nav-templates-btn')?.addEventListener('click', () => {
  const tplTool = getToolById('template-studio');
  if (tplTool && toolEnabled(tplTool, getSelectedFiles())) {
    void runToolById('template-studio');
  } else {
    highlightedToolId = 'template-studio';
    setView('tools');
    renderTools();
  }
});

function handleHeroCatalogPick(match: CatalogMatch): void {
  if (heroSearchResultsEl) heroSearchResultsEl.hidden = true;
  if (match.kind === 'tool') {
    const tool = getToolById(match.id);
    if (tool && toolEnabled(tool, getSelectedFiles())) {
      void runToolById(match.id);
    } else {
      highlightedToolId = match.id;
      setView('tools');
      renderTools();
      toolsHintEl.textContent = t('tools.addFileToStart');
      showToast(t('tools.preselected', { name: match.title }));
    }
  } else if (match.kind === 'workflow') {
    const wf = getWorkflowById(match.id);
    if (wf) {
      activeWorkflow = wf;
      completedWorkflowSteps.clear();
      setView('home');
      renderWorkflowBar();
    }
  } else {
    void runToolById('template-studio');
  }
}

if (heroSearchEl && heroSearchResultsEl) {
  const updateHeroSearch = () =>
    renderCatalogSearchDropdown(heroSearchResultsEl, heroSearchEl.value, handleHeroCatalogPick);
  heroSearchEl.addEventListener('input', updateHeroSearch);
  heroSearchEl.addEventListener('focus', updateHeroSearch);
  document.addEventListener('click', e => {
    if (
      !heroSearchResultsEl.hidden &&
      e.target !== heroSearchEl &&
      !heroSearchResultsEl.contains(e.target as Node)
    ) {
      heroSearchResultsEl.hidden = true;
    }
  });
  heroSearchEl.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      heroSearchResultsEl.hidden = true;
      heroSearchEl.blur();
    }
  });
}

/* ===== WIRE UP UI MODULES & I18N ===== */
initLanguageSwitcher(document);
translateDocument(document);
initThemeToggle(getEl<HTMLButtonElement>('theme-toggle'), getEl<HTMLElement>('theme-opts'));

onLocaleChange(locale => {
  translateDocument(document, locale);
  refreshViewHeader();
  refreshHeaderWorkspaces();
  renderDashboardHome(latestRecentRuns);
  if (currentView === 'favorites') renderFavoritesView();
  renderAllFileState();
  void renderRecent();
  if (offlineReady) {
    offlineSubEl.textContent = t('offline.readySub', undefined, locale);
  }
});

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
      const skipNote =
        skippedUnsupported > 0 ? t('files.skipNote', { count: skippedUnsupported }) : '';
      const addedMessage = t('files.added', {
        count: addedEntries.length,
        unit: addedEntries.length === 1 ? t('files.unitOne') : t('files.unitMany'),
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
  renderOriginalFilePreview();
  renderTools();
  renderWorkflowBar();
  void recalcSelectedGoalWords();
});

removeSelBtn.addEventListener('click', () => {
  const count = selectedIds.size;
  for (const id of selectedIds) wordCountCache.delete(id);
  entries = entries.filter(e => !selectedIds.has(e.id));
  selectedIds.clear();
  renderAllFileState();
  showToast(
    t('files.removed', {
      count,
      unit: count === 1 ? t('files.unitOne') : t('files.unitMany')
    })
  );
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

  (Object.keys(VIEW_KEYS) as ViewId[]).forEach(viewId => {
    commands.push({
      id: `view:${viewId}`,
      label: t(VIEW_KEYS[viewId].title),
      hint: t('palette.hintView'),
      run: () => setView(viewId)
    });
  });

  GUIDED_WORKFLOWS.forEach(wf => {
    commands.push({
      id: `workflow:${wf.id}`,
      label: t(wf.titleKey),
      hint: t('palette.hintWorkflow'),
      run: () => {
        activeWorkflow = wf;
        completedWorkflowSteps.clear();
        setView('home');
        renderWorkflowBar();
      }
    });
  });

  TOOLS.filter((tool: Tool) => toolEnabled(tool, selected)).forEach(tool => {
    commands.push({
      id: `tool:${tool.id}`,
      label: getToolName(tool.id, tool.name),
      hint: t('palette.hintTool'),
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
  offlineReady = true;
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
renderDashboardHome();
setView('home');
renderAllFileState();
void renderRecent();
applyLocationHash();
