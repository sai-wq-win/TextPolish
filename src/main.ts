import './styles/tokens.css';
import './styles/fonts.css';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/paper.css';
import './styles/themes/midnight.css';
import './styles/themes/high-contrast.css';
import './styles/layout.css';
import './styles/origin-tokens.css';
import './styles/themes/origin-light.css';
import './styles/themes/origin-dark.css';
import './styles/themes/origin-blueprint.css';
import './styles/origin-layout.css';
import './styles/origin-footer.css';

import {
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
  buildCompatibleToolsSection,
  buildContinueSection,
  buildPopularToolsSection,
  buildQuickTasksSection,
  createSidebarWorkspaceList,
  initWorkspacesDropdown,
} from './ui/dashboard';
import { initDropzone, validateFileSizes } from './ui/dropzone';
import { initOriginDashboard } from './ui/origin-dashboard';
import { renderFileList, syncFileSelectionInPlace, type FileEntry } from './ui/filelist';
import { trapModalFocus } from './ui/focus-trap';
import { initPalette, type PaletteCommand } from './ui/palette';
import { initResultPanel } from './ui/panel';
import { initThemeToggle } from './ui/theme-toggle';
import {
  categoryOf,
  extOf,
  inspectFileFormat,
  type FileCategory
} from './utils/format';
import {
  readFavourites,
  readRecentToolIds,
  recordRecentToolId,
  toggleFavouriteTool
} from './utils/storage';
import { initServiceWorkerLifecycle } from './utils/sw-client';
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
  '.webp',
  '.gif',
  '.bmp',
  '.svg',
  '.bib',
  '.ris',
  '.tex',
  '.tsv',
  '.yaml',
  '.yml',
  '.json',
  '.csv',
  '.css',
  '.html',
  '.htm'
]);
const STARTER_IDS = ['count-words', 'citation-formatter', 'merge-pdfs', 'limit-checker'];
const POPULAR_TOOL_IDS: Record<AudienceFilter, string[]> = {
  all: ['count-words', 'clean-text', 'text-diff'],
  writers: ['clean-text', 'count-words', 'readability'],
  researchers: ['citation-formatter', 'bibtex-cleaner', 'reference-audit'],
  students: ['count-words', 'limit-checker', 'citation-formatter'],
  professionals: ['resume-studio', 'ats-analyzer', 'cover-letter-studio'],
  analysts: ['text-diff', 'redact-helper', 'remove-pdf-metadata'],
  business: ['template-studio', 'submission-pack', 'count-words']
};
const QUICK_WORKFLOW_IDS: Record<AudienceFilter, string[]> = {
  all: ['prepare-paper', 'check-limits', 'clean-references'],
  writers: ['prepare-paper', 'check-limits'],
  researchers: ['clean-references', 'academic-manuscript-prep'],
  students: ['check-limits', 'prepare-paper'],
  professionals: ['career-application'],
  analysts: ['clean-references', 'academic-manuscript-prep'],
  business: ['prepare-pdf-submission', 'career-application']
};
const POPULAR_ROLE_KEYS: Record<AudienceFilter, MessageKey> = {
  all: 'dash.popular.role.all',
  writers: 'dash.popular.role.writers',
  researchers: 'dash.popular.role.researchers',
  students: 'dash.popular.role.students',
  professionals: 'dash.popular.role.professionals',
  analysts: 'dash.popular.role.analysts',
  business: 'dash.popular.role.business'
};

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
const dashCompatibleRootEl = getEl<HTMLElement>('dash-compatible-root');
const dashContinueRootEl = getEl<HTMLElement>('dash-continue-root');
const dashPopularRootEl = getEl<HTMLElement>('dash-popular-root');
const dashQuickTasksRootEl = getEl<HTMLElement>('dash-quick-tasks-root');
const homeImportNoteEl = getEl<HTMLParagraphElement>('home-import-note');
const registeredToolCountEl = getEl<HTMLElement>('registered-tool-count');
const appShellEl = getEl<HTMLElement>('app-shell');
const shellFrameEl = document.querySelector<HTMLElement>('.shell-frame') ?? appShellEl;
const sidebarEl = getEl<HTMLElement>('main-sidebar');
const sidebarWorkspacesRootEl = getEl<HTMLElement>('sidebar-workspaces-root');
const mobileNavToggleEl = getEl<HTMLButtonElement>('mobile-nav-toggle');
const mobileNavCloseEl = getEl<HTMLButtonElement>('mobile-nav-close');
const mobileNavBackdropEl = getEl<HTMLElement>('mobile-nav-backdrop');
const mobileTabbarEl = document.querySelector<HTMLElement>('.tabbar');
const sidebarCollapseToggleEl = getEl<HTMLButtonElement>('sidebar-collapse-toggle');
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
const recentCardEl = getEl<HTMLElement>('recent-card');
const recentListEl = getEl<HTMLUListElement>('recent-list');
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
let runningToolId: string | null = null;
let highlightedToolId: string | null = null;
let currentView: ViewId = 'home';
let activeAudience: AudienceFilter = 'all';
let activeCategory: CategoryFilter = 'all';
let showAllTools = false;
let activeWorkflow: GuidedWorkflow | null = null;
const completedWorkflowSteps = new Set<string>();
let mixedDropIds = new Set<number>();
let offlineReady = false;

function getSelectedFiles(): File[] {
  return entries.filter(e => selectedIds.has(e.id)).map(e => e.file);
}

async function inspectAddedFileFormats(addedEntries: FileEntry[]): Promise<void> {
  const results = await Promise.all(
    addedEntries.map(async entry => {
      try {
        return { entry, inspection: await inspectFileFormat(entry.file) };
      } catch {
        return { entry, failed: true as const };
      }
    })
  );
  let failureCount = 0;
  let changed = false;

  for (const result of results) {
    if (!entries.includes(result.entry)) continue;
    if ('failed' in result) {
      failureCount++;
      continue;
    }

    const mismatch = result.inspection.mismatch ? result.inspection.detected ?? undefined : undefined;
    if (result.entry.contentFormatMismatch !== mismatch) {
      result.entry.contentFormatMismatch = mismatch;
      changed = true;
    }
  }

  if (changed) renderAllFileState();
  if (failureCount > 0) showToast(t('files.sniffFailed', { count: failureCount }));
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

let latestRecentRuns: RecentItem[] = [];

function openWorkspaceView(wsId: ToolAudience): void {
  activeAudience = wsId;
  activeCategory = 'all';
  showAllTools = false;
  highlightedToolId = null;
  renderSidebarWorkspaces();
  setView('tools');
  renderTools();
}

function openToolFromDashboard(toolId: string): void {
  const tool = getToolById(toolId);
  if (!tool) return;
  activeCategory = 'all';
  showAllTools = false;
  highlightedToolId = toolId;
  setView('tools');
  renderTools();
  toolsGridEl.querySelector<HTMLElement>(`[data-tool-id="${toolId}"]`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center'
  });
}

function openWorkflowFromDashboard(workflowId: string): void {
  const workflow = GUIDED_WORKFLOWS.find(item => item.id === workflowId);
  if (!workflow) return;
  activeWorkflow = workflow;
  completedWorkflowSteps.clear();
  setView('home');
  renderWorkflowBar();
  renderTools();
}

function renderSidebarWorkspaces(): void {
  const workspaceList = createSidebarWorkspaceList(openWorkspaceView);
  workspaceList.querySelectorAll<HTMLButtonElement>('[data-workspace-id]').forEach(button => {
    const active = button.dataset.workspaceId === activeAudience;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  sidebarWorkspacesRootEl.replaceChildren(workspaceList);
}

function updateHomeImportNote(): void {
  const hasUnselectedDroppedFiles = [...mixedDropIds].some(
    id => entries.some(entry => entry.id === id) && !selectedIds.has(id)
  );
  homeImportNoteEl.textContent = hasUnselectedDroppedFiles ? t('files.mixedNote') : '';
  homeImportNoteEl.hidden = !hasUnselectedDroppedFiles;
}

function renderDashboardHome(recentRuns: RecentItem[] = latestRecentRuns): void {
  if (document.body.classList.contains('origin-shell-active')) return;
  latestRecentRuns = recentRuns;
  const eligibleRuns = recentRuns
    .filter(item => item.toolId !== undefined && Boolean(getToolById(item.toolId)))
    .slice(0, 3);
  dashContinueRootEl.replaceChildren();
  dashPopularRootEl.replaceChildren();
  dashQuickTasksRootEl.replaceChildren();
  dashCompatibleRootEl.replaceChildren();

  const continueSection = buildContinueSection(eligibleRuns, openToolFromDashboard);
  if (continueSection) dashContinueRootEl.appendChild(continueSection);

  if (eligibleRuns.length === 0) {
    const popularTools = POPULAR_TOOL_IDS[activeAudience]
      .map(id => getToolById(id))
      .filter((tool): tool is Tool => Boolean(tool));
    const popularSection = buildPopularToolsSection(
      t(POPULAR_ROLE_KEYS[activeAudience]),
      popularTools,
      openToolFromDashboard
    );
    if (popularSection) dashPopularRootEl.appendChild(popularSection);
  }

  const quickTasks = QUICK_WORKFLOW_IDS[activeAudience]
    .map(id => GUIDED_WORKFLOWS.find(workflow => workflow.id === id))
    .filter((workflow): workflow is GuidedWorkflow => Boolean(workflow));
  const quickTasksSection = buildQuickTasksSection(quickTasks, openWorkflowFromDashboard);
  if (quickTasksSection) dashQuickTasksRootEl.appendChild(quickTasksSection);

  const selectedFiles = getSelectedFiles();
  updateHomeImportNote();
  const compatibleTools = selectedFiles.length
    ? TOOLS.filter(tool => toolEnabled(tool, selectedFiles))
    : [];
  const compatibleSection = buildCompatibleToolsSection(compatibleTools, openToolFromDashboard);
  if (compatibleSection) dashCompatibleRootEl.appendChild(compatibleSection);

  registeredToolCountEl.textContent = t('dash.registeredToolCount', { count: TOOLS.length });
  renderSidebarWorkspaces();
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

function syncMobileNavInert(): void {
  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  const isOpen = appShellEl.classList.contains('mobile-nav-open');
  if (!isMobile && isOpen) {
    appShellEl.classList.remove('mobile-nav-open');
    mobileNavToggleEl.setAttribute('aria-expanded', 'false');
    mobileNavBackdropEl.hidden = true;
  }
  const isOpenOnMobile = isMobile && appShellEl.classList.contains('mobile-nav-open');
  sidebarEl.inert = isMobile && !isOpenOnMobile;
  mainEl.inert = isOpenOnMobile;
  if (mobileTabbarEl) mobileTabbarEl.inert = isOpenOnMobile;
}

function closeMobileNav(restoreFocus = false): void {
  const wasOpen = appShellEl.classList.contains('mobile-nav-open');
  appShellEl.classList.remove('mobile-nav-open');
  mobileNavToggleEl.setAttribute('aria-expanded', 'false');
  mobileNavBackdropEl.hidden = true;
  syncMobileNavInert();
  if (restoreFocus && wasOpen) mobileNavToggleEl.focus();
}

function openMobileNav(): void {
  appShellEl.classList.add('mobile-nav-open');
  mobileNavToggleEl.setAttribute('aria-expanded', 'true');
  mobileNavBackdropEl.hidden = false;
  syncMobileNavInert();
  mobileNavCloseEl.focus();
}

/* ===== PRIMARY APPLICATION SHELL =====
   Origin is the only user-facing workspace. The legacy DOM remains inert as
   an internal compatibility host for the existing tool-processing pipeline. */
function applyShellMode(_mode: 'origin' = 'origin', opts: { focus?: boolean; persist?: boolean } = {}): void {
  document.body.classList.add('origin-shell-active');
  const skipLink = document.querySelector<HTMLAnchorElement>('.skip-link');
  if (skipLink) skipLink.href = '#origin-root';
  shellFrameEl.inert = true;
  if (mobileTabbarEl) mobileTabbarEl.inert = true;
  const originRootForInert = document.getElementById('origin-root');
  if (originRootForInert) originRootForInert.inert = false;
  const active = document.activeElement;
  if (active instanceof HTMLElement && shellFrameEl.contains(active)) active.blur();
  syncMobileNavInert();
  if (opts.focus) document.querySelector<HTMLElement>('[data-origin-search]')?.focus({ preventScroll: true });
}

window.addEventListener('resize', syncMobileNavInert);
syncMobileNavInert();
mobileNavToggleEl.addEventListener('click', openMobileNav);
mobileNavCloseEl.addEventListener('click', () => closeMobileNav(true));
mobileNavBackdropEl.addEventListener('click', () => closeMobileNav(true));
sidebarEl.addEventListener('keydown', event => {
  if (appShellEl.classList.contains('mobile-nav-open')) trapModalFocus(sidebarEl, event);
});
sidebarCollapseToggleEl.addEventListener('click', () => {
  const isCollapsed = appShellEl.classList.toggle('sidebar-collapsed');
  sidebarCollapseToggleEl.setAttribute('aria-expanded', String(!isCollapsed));
  sidebarCollapseToggleEl.setAttribute(
    'aria-label',
    t(isCollapsed ? 'nav.expandSidebar' : 'nav.collapseSidebar')
  );
});

function setView(view: ViewId): void {
  closeMobileNav(true);
  currentView = view;
  mainEl.dataset.view = view;
  mainEl.classList.remove('view-entering');
  void mainEl.offsetWidth;
  mainEl.classList.add('view-entering');
  refreshViewHeader();
  settingsCardEl.toggleAttribute('hidden', view !== 'settings');
  favoritesCardEl.toggleAttribute('hidden', view !== 'favorites');
  recentCardEl.toggleAttribute('hidden', view !== 'recent');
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
  } else if (view === 'home') {
    renderDashboardHome(latestRecentRuns);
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
/** Set once Origin mounts; staged panel outputs are mirrored into its drop zone. */
let syncStagedFileToOrigin: ((file: File) => void) | null = null;
let originRefresh: (() => void) | null = null;
let originFocusStudio: ((studio: 'documents' | 'images' | 'writing' | 'data' | 'design' | 'security' | 'all') => void) | null = null;
let originOpenTool: ((toolId: string) => void) | null = null;
let originNotifyTaskSuccess: ((toolName: string) => void) | null = null;
let originNotifyTaskError: ((toolName: string) => void) | null = null;
let originNotifyModalClosed: (() => void) | null = null;

const panel = initResultPanel(
  (tool, files) => {
    void addRecentItem(tool, files);
    if (activeWorkflow?.steps.some(s => s.toolId === tool.id)) {
      completedWorkflowSteps.add(tool.id);
      renderWorkflowBar();
    }
    renderTools();
    const name = getToolName(tool.id, tool.name);
    showToast(t('panel.exported', { name }));
    originNotifyTaskSuccess?.(name);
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
    syncStagedFileToOrigin?.(file);
    showToast(t('files.stagedFromExport', { name: file.name }));
  },
  {
    onSwitchTool: (nextTool, files) => {
      if (files.length > 0) {
        selectedIds.clear();
        seedOriginFiles(files);
      }
      panel.close();
      window.setTimeout(() => {
        void runToolById(nextTool.id, { allowWorkspaceOnboarding: true });
      }, 190);
    },
    onFavouriteChanged: () => {
      originRefresh?.();
    },
    onError: tool => {
      originNotifyTaskError?.(getToolName(tool.id, tool.name));
    },
    onClosed: () => {
      originNotifyModalClosed?.();
    }
  }
);

async function runToolById(toolId: string, opts?: { allowWorkspaceOnboarding?: boolean }): Promise<void> {
  if (runningToolId) return;
  const tool = getToolById(toolId);
  const selected = getSelectedFiles();
  if (!tool) return;
  if (!opts?.allowWorkspaceOnboarding && !toolEnabled(tool, selected)) return;

  runningToolId = toolId;
  recordRecentToolId(toolId);
  renderTools();

  if (tool.surface === 'workbench' && tool.mountWorkbench) {
    try {
      const { openWorkbenchHost } = await import('./workbench/host');
      await new Promise<void>(resolve => {
        void openWorkbenchHost({
          tool,
          files: selected.filter(f => tool.accepts.length === 0 || tool.accepts.some(a => a.toLowerCase() === extOf(f.name).toLowerCase())),
          onExport: async output => {
            const { downloadBlob } = await import('./utils/format');
            downloadBlob(output.name, output.blob);
            void addRecentItem(tool, selected);
            renderTools();
            const name = getToolName(tool.id, tool.name);
            showToast(t('panel.exported', { name }));
            originNotifyTaskSuccess?.(name);
          },
          onStageOutput: file => {
            const entry: FileEntry = { id: nextFileId++, file };
            entries.push(entry);
            selectedIds.clear();
            selectedIds.add(entry.id);
            renderAllFileState();
            syncStagedFileToOrigin?.(file);
            showToast(t('files.stagedFromExport', { name: file.name }));
          },
          onSwitchTool: (nextTool, nextFiles) => {
            if (nextFiles.length > 0) {
              selectedIds.clear();
              seedOriginFiles(nextFiles);
            }
            window.setTimeout(() => {
              void runToolById(nextTool.id, { allowWorkspaceOnboarding: true });
            }, 60);
          },
          onFavouriteChanged: () => {
            originRefresh?.();
          },
          onClose: resolve
        }).catch(err => {
          const isAbort = err instanceof Error && err.name === 'AbortError';
          if (!isAbort) {
            const msg = err instanceof Error ? err.message : t('panel.failed');
            showToast(msg);
            originNotifyTaskError?.(getToolName(tool.id, tool.name));
          }
          resolve();
        });
      });
    } finally {
      runningToolId = null;
      renderTools();
    }
    return;
  }

  try {
    const acceptsLower = tool.accepts.map(a => a.toLowerCase());
    const compatibleFiles =
      acceptsLower.length === 0 ? selected : selected.filter(f => acceptsLower.includes(extOf(f.name).toLowerCase()));
    const incompatibleFiles =
      acceptsLower.length === 0 ? [] : selected.filter(f => !acceptsLower.includes(extOf(f.name).toLowerCase()));
    await panel.openForTool(
      tool,
      compatibleFiles,
      compatibleFiles.length === 0 && incompatibleFiles.length > 0 ? { incompatibleFiles } : undefined
    );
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
    renderDashboardHome(latestRecentRuns);
    renderTools();
    renderWorkflowBar();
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
let workbenchTaskSelectEl: HTMLSelectElement | null = null;
let workbenchControlsLang = '';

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
        renderDashboardHome(latestRecentRuns);
        renderToolsResults();
      });
      audStrip.appendChild(b);
    }

    const filterRowRight = document.createElement('div');
    filterRowRight.className = 'workbench-filter-side';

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

    filterRowRight.append(taskSelect);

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
      return true;
    });
    if (highlightedToolId && !visibleReady.some(x => x.id === highlightedToolId)) {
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
    if (favList.length > 0 && activeAudience === 'all' && activeCategory === 'all') {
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
      !showAllTools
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
      if (activeAudience === 'all' && activeCategory === 'all') {
        return STARTER_IDS.includes(tool.id) || tool.id === highlightedToolId;
      }
      return true;
    });

    if (highlightedToolId && !suggested.some(x => x.id === highlightedToolId)) {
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
          return true;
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
  if (document.body.classList.contains('origin-shell-active')) return;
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
        renderDashboardHome(latestRecentRuns);
        renderTools();
        renderWorkflowBar();
      },
      onRemove(id) {
        entries = entries.filter(e => e.id !== id);
        selectedIds.delete(id);
        renderAllFileState();
      }
    }
  );
  updateFilterChips();
  renderOriginalFilePreview();
  renderDashboardHome(latestRecentRuns);
  renderTools();
  renderWorkflowBar();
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
      if (document.body.classList.contains('origin-shell-active') && originFocusStudio) {
        const studioMap: Record<string, 'documents' | 'images' | 'writing' | 'data' | 'design' | 'security' | 'all'> = {
          writers: 'writing',
          researchers: 'data',
          students: 'writing',
          professionals: 'documents',
          analysts: 'data',
          business: 'documents'
        };
        originFocusStudio(studioMap[normalized] ?? 'all');
        return;
      }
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

  if (document.body.classList.contains('origin-shell-active') && originOpenTool) {
    showToast(t('tools.preselected', { name: getToolName(tool.id, tool.name) }));
    originOpenTool(tool.id);
    return;
  }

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

/* ===== HEADER & SIDEBAR NAVIGATION ===== */
const refreshHeaderWorkspaces = initWorkspacesDropdown(
  document.getElementById('nav-workspaces-btn') as HTMLButtonElement | null,
  document.getElementById('nav-workspaces-menu'),
  openWorkspaceView
);

function openAllToolsView(): void {
  activeAudience = 'all';
  activeCategory = 'all';
  showAllTools = true;
  highlightedToolId = null;
  renderSidebarWorkspaces();
  setView('tools');
  renderTools();
}

function openTemplatesView(): void {
  openToolFromDashboard('template-studio');
}

document.getElementById('nav-all-tools-btn')?.addEventListener('click', openAllToolsView);
document.getElementById('nav-templates-btn')?.addEventListener('click', openTemplatesView);
document.getElementById('sidebar-all-tools')?.addEventListener('click', openAllToolsView);
document.getElementById('sidebar-templates')?.addEventListener('click', openTemplatesView);

/* ===== WIRE UP UI MODULES & I18N ===== */
initLanguageSwitcher(document);
translateDocument(document);
initThemeToggle(getEl<HTMLButtonElement>('theme-toggle'), getEl<HTMLElement>('theme-opts'));

onLocaleChange(locale => {
  translateDocument(document, locale);
  sidebarCollapseToggleEl.setAttribute(
    'aria-label',
    t(
      appShellEl.classList.contains('sidebar-collapsed') ? 'nav.expandSidebar' : 'nav.collapseSidebar',
      undefined,
      locale
    )
  );
  refreshViewHeader();
  refreshHeaderWorkspaces();
  renderSidebarWorkspaces();
  renderDashboardHome(latestRecentRuns);
  if (currentView === 'favorites') renderFavoritesView();
  renderAllFileState();
  void renderRecent();
  if (offlineReady) {
    offlineSubEl.textContent = t('offline.readySub', undefined, locale);
  }
});

function addFilesToWorkspace(incoming: File[], fileWarning?: string): void {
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

    const categories = new Set(addedEntries.map(e => categoryOf(e.file.name)));
    mixedDropIds = categories.size > 1 ? new Set(addedEntries.map(entry => entry.id)) : new Set();
    renderAllFileState();

    if (addedEntries.length > 0) {
      void inspectAddedFileFormats(addedEntries);
      const selectedAddedCount = addedEntries.filter(entry => selectedIds.has(entry.id)).length;
      const mixedNote =
        categories.size > 1 && selectedAddedCount < addedEntries.length ? t('files.mixedNote') : '';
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

initDropzone({
  dropzoneEls: [getEl<HTMLElement>('dropzone'), getEl<HTMLElement>('home-dropzone')],
  inputEl: getEl<HTMLInputElement>('file-input'),
  onWarn: showToast,
  onFilesAdded: (incoming, fileWarning) => addFilesToWorkspace(incoming, fileWarning)
});

clearSelBtn.addEventListener('click', () => {
  selectedIds.clear();
  syncFileSelectionInPlace(fileListEl, selectedCountEl, clearSelBtn, removeSelBtn, selectedIds);
  updateFilterChips();
  renderOriginalFilePreview();
  renderDashboardHome(latestRecentRuns);
  renderTools();
  renderWorkflowBar();
});

removeSelBtn.addEventListener('click', () => {
  const count = selectedIds.size;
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

  TOOLS.forEach(tool => {
    commands.push({
      id: `tool:${tool.id}`,
      label: getToolName(tool.id, tool.name),
      hint: t('palette.hintTool'),
      run: () => {
        if (toolEnabled(tool, selected)) {
          void runToolById(tool.id);
        } else {
          openToolFromDashboard(tool.id);
        }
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
    // Origin owns the primary keyboard workflow; never expose the hidden
    // compatibility shell's command palette from the active application.
    if (document.body.classList.contains('origin-shell-active')) {
      document.querySelector<HTMLInputElement>('[data-origin-search]')?.focus({ preventScroll: true });
    } else if (palette.isOpen()) palette.close();
    else palette.open();
  } else if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    if (shortcutsBackdropEl.hidden) openShortcutsDialog();
    else closeShortcutsDialog();
  } else if (e.key === 'Escape') {
    palette.close();
    panel.close();
    closeShortcutsDialog();
    if (appShellEl.classList.contains('mobile-nav-open')) closeMobileNav(true);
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

function isAppIdle(): boolean {
  const panelEl = document.getElementById('panel');
  const panelOpen = Boolean(panelEl && !panelEl.hidden);
  const shortcutsOpen = !shortcutsBackdropEl.hidden;
  const mobileNavOpen = appShellEl.classList.contains('mobile-nav-open');
  return (
    runningToolId === null &&
    getSelectedFiles().length === 0 &&
    !panelOpen &&
    !shortcutsOpen &&
    !mobileNavOpen
  );
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  initServiceWorkerLifecycle({
    entryUrl: import.meta.url,
    baseUrl: import.meta.env.BASE_URL,
    isIdle: isAppIdle,
    onOfflineReady: markOfflineReady,
    onUpdateNotice: () => {
      showToast(t('sw.updateReady'));
    },
    onPreloadBlocked: () => {
      showToast(t('sw.preloadBlocked'));
    }
  });
}

/* ===== ORIGIN REDESIGN SURFACE ===== */
/**
 * Seed Origin-supplied files through the Classic validation path (size
 * safeguards, unsupported skipping, dedupe, selection, toasts) and return
 * the incoming files that are selected afterwards.
 */
function seedOriginFiles(incoming: File[]): File[] {
  if (incoming.length === 0) return [];
  const { accepted, warning } = validateFileSizes(incoming);
  if (accepted.length === 0) {
    if (warning) showToast(warning);
    return [];
  }
  addFilesToWorkspace(accepted, warning);
  return getSelectedFiles().filter(selected =>
    incoming.some(file => file.name === selected.name && file.size === selected.size)
  );
}

const originRootEl = document.getElementById('origin-root');
if (originRootEl) {
  const originController = initOriginDashboard(originRootEl, {
    disableGlobalShortcuts: true,
    onOpenPalette: () => palette.open(),
    onOpenShortcuts: () => openShortcutsDialog(),
    onFileSelected: files => seedOriginFiles(files),
    onFilesCleared: () => {
      selectedIds.clear();
      renderAllFileState();
    },
    isToolCompatible: (toolId, files) => {
      const tool = getToolById(toolId);
      return Boolean(tool && toolEnabled(tool, files));
    },
    onLaunchTool: (toolId, files) => {
      seedOriginFiles(files);
      const tool = getToolById(toolId);
      if (!tool) return;
      void runToolById(toolId, { allowWorkspaceOnboarding: true });
    }
  });
  syncStagedFileToOrigin = file => originController.showStagedFile(file);
  originRefresh = () => originController.refresh();
  originFocusStudio = studio => originController.focusStudio(studio);
  originOpenTool = toolId => {
    void runToolById(toolId, { allowWorkspaceOnboarding: true });
  };
  originNotifyTaskSuccess = toolName => originController.notifyTaskSuccess(toolName);
  originNotifyTaskError = toolName => originController.notifyTaskError(toolName);
  originNotifyModalClosed = () => originController.notifyModalClosed();
  applyShellMode('origin', { persist: false });
}

/* ===== INITIAL RENDER ===== */
renderDashboardHome();
setView('home');
renderAllFileState();
void renderRecent();
applyLocationHash();
