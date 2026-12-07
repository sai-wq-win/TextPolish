import './site';
import { onLocaleChange } from './i18n';
import type { ToolAudience } from './tools/metadata';
import {
  HERO_ILLUSTRATION_SVG,
  buildRecentlyUsedStrip,
  createWorkspaceGrid,
  initWorkspacesDropdown,
  renderCatalogSearchDropdown,
  type CatalogMatch
} from './ui/dashboard';
import { readRecentToolIds } from './utils/storage';

function getBasePath(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

function withBase(path: string): string {
  const clean = path.replace(/^\/+/, '');
  return `${getBasePath()}${clean}`;
}

function navigateToWorkspace(id: ToolAudience): void {
  window.location.href = withBase(`app/#workspace=${id}`);
}

function navigateToCatalogItem(match: CatalogMatch): void {
  if (match.kind === 'tool') {
    window.location.href = withBase(`app/#tool=${match.id}`);
  } else if (match.kind === 'workflow') {
    window.location.href = withBase(`app/#workflow=${match.id}`);
  } else {
    window.location.href = withBase(`app/#tool=template-studio`);
  }
}

const heroIllustrationEl = document.getElementById('hero-illustration');
if (heroIllustrationEl) {
  heroIllustrationEl.innerHTML = HERO_ILLUSTRATION_SVG;
}

const workspacesRoot = document.getElementById('dash-workspaces-root');
const recentRoot = document.getElementById('dash-recent-root');
let recentExpanded = false;

function renderDashboardSections(): void {
  if (workspacesRoot) {
    workspacesRoot.innerHTML = '';
    workspacesRoot.appendChild(createWorkspaceGrid(navigateToWorkspace));
  }
  if (recentRoot) {
    recentRoot.innerHTML = '';
    recentRoot.appendChild(
      buildRecentlyUsedStrip({
        recentToolIds: readRecentToolIds(),
        recentRuns: [],
        expanded: recentExpanded,
        onToggleExpand: () => {
          recentExpanded = !recentExpanded;
          renderDashboardSections();
        },
        onSelectTool: toolId => {
          window.location.href = withBase(`app/#tool=${toolId}`);
        },
        onOpenRecentView: () => {
          window.location.href = withBase('app/#view=recent');
        }
      })
    );
  }
}

const refreshDropdown = initWorkspacesDropdown(
  document.getElementById('nav-workspaces-btn') as HTMLButtonElement | null,
  document.getElementById('nav-workspaces-menu'),
  navigateToWorkspace
);

function bindLiveSearch(inputId: string, resultsId: string): void {
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  const results = document.getElementById(resultsId);
  if (!input || !results) return;

  const update = () => renderCatalogSearchDropdown(results, input.value, navigateToCatalogItem);
  input.addEventListener('input', update);
  input.addEventListener('focus', update);

  document.addEventListener('click', e => {
    if (!results.hidden && e.target !== input && !results.contains(e.target as Node)) {
      results.hidden = true;
    }
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      results.hidden = true;
      input.blur();
    }
  });
}

bindLiveSearch('hero-search', 'hero-search-results');
bindLiveSearch('landing-header-search', 'landing-header-search-results');

// Landing Help dialog wiring
const helpBtn = document.getElementById('landing-help-btn') as HTMLButtonElement | null;
const shortcutsBackdrop = document.getElementById('shortcuts-backdrop');
const shortcutsClose = document.getElementById('shortcuts-close') as HTMLButtonElement | null;

function openHelpDialog(): void {
  if (!shortcutsBackdrop) return;
  shortcutsBackdrop.hidden = false;
  window.requestAnimationFrame(() => {
    shortcutsBackdrop.classList.add('open');
    shortcutsClose?.focus();
  });
}

function closeHelpDialog(): void {
  if (!shortcutsBackdrop || shortcutsBackdrop.hidden) return;
  shortcutsBackdrop.classList.remove('open');
  window.setTimeout(() => {
    shortcutsBackdrop.hidden = true;
  }, 150);
  helpBtn?.focus();
}

helpBtn?.addEventListener('click', openHelpDialog);
shortcutsClose?.addEventListener('click', closeHelpDialog);
shortcutsBackdrop?.addEventListener('click', e => {
  if (e.target === shortcutsBackdrop) closeHelpDialog();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && shortcutsBackdrop && !shortcutsBackdrop.hidden) {
    closeHelpDialog();
  }
});

onLocaleChange(() => {
  refreshDropdown();
  renderDashboardSections();
});

renderDashboardSections();
