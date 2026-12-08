import { formatRelativeTime, t, type MessageKey } from '../i18n';
import { getToolDesc, getToolName } from '../i18n/tool-i18n';
import { BUILTIN_TEMPLATES } from '../templates/builtin';
import { TOOL_FORMATS_BY_ID } from '../tools/categories';
import { TOOL_METADATA, WORKSPACES, type ToolAudience } from '../tools/metadata';
import type { Tool } from '../tools/types';
import { GUIDED_WORKFLOWS } from '../workflows/workflows';
import type { GuidedWorkflow } from '../workflows/workflows';

export interface RecentRunSummary {
  toolId?: string;
  toolName: string;
  fileNames: string[];
  time: number;
}

export interface CatalogMatch {
  kind: 'tool' | 'workflow' | 'template';
  id: string;
  title: string;
  subtitle: string;
  badgeText: string;
  formats?: string[];
}

export const QUILL_MARK_SVG =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
  '<path d="M20.4 3.2c-4.7.2-9.6 2.8-12.5 7.4L4 19.6c-.2.5.3 1 .8.8l3.7-1.6c4.2-1.8 7.5-5.6 9.1-10.1l2.8-5.5ZM7.3 17.5l2.6-5.2c1.1 1.1 2.5 1.8 4.1 2l-6.7 3.2Z"/>' +
  '</svg>';

export const HERO_ILLUSTRATION_SVG =
  '<svg viewBox="0 0 420 260" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">' +
  '<ellipse cx="268" cy="126" rx="134" ry="102" fill="var(--hero-wash-2)" />' +
  '<path d="M98 186c16-42 68-66 130-60 66 6 124-24 152 18 22 33-8 82-72 90-64 8-140-4-184-16-24-7-32-17-26-32Z" fill="var(--hero-wash-1)" />' +
  '<rect x="132" y="28" width="160" height="202" rx="14" fill="var(--hero-sheet-bg)" stroke="var(--hero-sheet-border)" stroke-width="1.5" />' +
  '<rect x="156" y="58" width="84" height="9" rx="4.5" fill="var(--hero-sheet-line)" />' +
  '<rect x="156" y="80" width="112" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.82" />' +
  '<rect x="156" y="97" width="98" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.72" />' +
  '<rect x="156" y="114" width="108" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.65" />' +
  '<rect x="156" y="131" width="76" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.58" />' +
  '<rect x="156" y="156" width="96" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.48" />' +
  '<rect x="156" y="173" width="64" height="7" rx="3.5" fill="var(--hero-sheet-line)" opacity="0.4" />' +
  '<path d="M242 222h112" stroke="var(--hero-sheet-border)" stroke-width="2" stroke-linecap="round" />' +
  '<path d="M362 34c-34 8-67 42-81 84-6 19-9 41-10 59l23-12c26-18 48-51 60-90l8-41Z" fill="var(--hero-quill-body)" />' +
  '<path d="M273 177l-7 33 17-22-10-11Z" fill="var(--hero-quill-body)" />' +
  '<path d="M266 210l53-112" stroke="var(--hero-quill-rib)" stroke-width="2" stroke-linecap="round" />' +
  '<circle cx="287" cy="166" r="2.5" fill="var(--hero-sheet-bg)" />' +
  '</svg>';

const WORKSPACE_ICON_SVGS: Record<ToolAudience, string> = {
  writers:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>',
  researchers:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  students:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/></svg>',
  professionals:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><path d="M2 13h20"/></svg>',
  analysts:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>',
  business:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01M9 13v.01M9 17v.01"/></svg>'
};

const ARROW_RIGHT_SVG =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9"/><path d="M9 4.5 12.5 8 9 11.5"/></svg>';

const DOC_BADGE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>';

const CLOCK_INLINE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

const CHEVRON_RIGHT_SVG =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>';

export function getWorkspaceLabel(id: ToolAudience): string {
  return t(`audience.${id}` as MessageKey);
}

export function createSidebarWorkspaceList(onSelect: (workspaceId: ToolAudience) => void): HTMLElement {
  const list = document.createElement('div');
  list.className = 'side-group';

  for (const workspace of WORKSPACES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-item sidebar-workspace-item';
    button.dataset.workspaceId = workspace.id;
    button.title = t(workspace.titleKey as MessageKey);
    button.setAttribute('aria-label', button.title);

    const icon = document.createElement('span');
    icon.className = `sidebar-workspace-icon tone-${workspace.accentTone}`;
    icon.innerHTML = WORKSPACE_ICON_SVGS[workspace.id];

    const label = document.createElement('span');
    label.className = 'nav-label';
    label.textContent = t(workspace.titleKey as MessageKey);

    button.append(icon, label);
    button.addEventListener('click', () => onSelect(workspace.id));
    list.appendChild(button);
  }

  return list;
}

function createDashboardSection(title: string, className: string): HTMLElement {
  const section = document.createElement('section');
  section.className = `dashboard-action-section ${className}`;
  const heading = document.createElement('h2');
  heading.className = 'dashboard-action-heading';
  heading.textContent = title;
  section.appendChild(heading);
  return section;
}

function appendToolAction(
  container: HTMLElement,
  tool: Tool,
  onOpenTool: (toolId: string) => void
): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dashboard-action-card';
  button.dataset.dashboardToolId = tool.id;
  const title = document.createElement('strong');
  title.textContent = getToolName(tool.id, tool.name);
  const description = document.createElement('span');
  description.textContent = getToolDesc(tool.id, tool.desc);
  button.append(title, description);
  button.addEventListener('click', () => onOpenTool(tool.id));
  container.appendChild(button);
}

export function buildContinueSection(
  recentRuns: RecentRunSummary[],
  onOpenTool: (toolId: string) => void
): HTMLElement | null {
  const eligibleRuns = recentRuns
    .filter((run): run is RecentRunSummary & { toolId: string } => Boolean(run.toolId))
    .slice(0, 3);
  if (eligibleRuns.length === 0) return null;

  const section = createDashboardSection(t('dash.continue.heading'), 'continue-section');
  section.id = 'continue-section';
  const list = document.createElement('div');
  list.className = 'continue-list';

  const needsReselection = eligibleRuns.some(
    run => run.fileNames.some(name => name !== t('recent.pastedText'))
  );
  if (needsReselection) {
    const note = document.createElement('p');
    note.className = 'continue-file-note';
    note.textContent = t('dash.continue.fileNote');
    section.appendChild(note);
  }

  for (const run of eligibleRuns) {
    const item = document.createElement('article');
    item.className = 'continue-item';
    const copy = document.createElement('div');
    copy.className = 'continue-item-copy';
    const title = document.createElement('strong');
    title.textContent = getToolName(run.toolId, run.toolName);
    const details = document.createElement('span');
    const fileNames = run.fileNames.filter(name => name !== t('recent.pastedText'));
    details.textContent = [
      fileNames.join(', '),
      formatRelativeTime(run.time)
    ].filter(Boolean).join(' — ');
    copy.append(title, details);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary btn-sm';
    button.dataset.dashboardToolId = run.toolId;
    button.textContent = t('dash.continue.openTool');
    button.addEventListener('click', () => onOpenTool(run.toolId));
    item.append(copy, button);
    list.appendChild(item);
  }

  section.appendChild(list);
  return section;
}

export function buildPopularToolsSection(
  roleLabel: string,
  tools: Tool[],
  onOpenTool: (toolId: string) => void
): HTMLElement | null {
  if (tools.length === 0) return null;
  const section = createDashboardSection(
    t('dash.popular.heading', { role: roleLabel }),
    'popular-tools-section'
  );
  const list = document.createElement('div');
  list.className = 'dashboard-action-list';
  for (const tool of tools) appendToolAction(list, tool, onOpenTool);
  section.appendChild(list);
  return section;
}

export function buildQuickTasksSection(
  workflows: GuidedWorkflow[],
  onSelectWorkflow: (workflowId: string) => void
): HTMLElement | null {
  if (workflows.length === 0) return null;
  const section = createDashboardSection(t('dash.quickTasks.heading'), 'quick-tasks-section');
  const list = document.createElement('div');
  list.className = 'dashboard-action-list';

  for (const workflow of workflows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dashboard-action-card';
    button.dataset.workflowId = workflow.id;
    const title = document.createElement('strong');
    title.textContent = t(workflow.titleKey);
    const description = document.createElement('span');
    description.textContent = t(workflow.descKey);
    button.append(title, description);
    button.addEventListener('click', () => onSelectWorkflow(workflow.id));
    list.appendChild(button);
  }

  section.appendChild(list);
  return section;
}

export function buildCompatibleToolsSection(
  tools: Tool[],
  onOpenTool: (toolId: string) => void
): HTMLElement | null {
  if (tools.length === 0) return null;
  const section = createDashboardSection(
    t('dash.compatible.heading'),
    'compatible-tools-section'
  );
  const list = document.createElement('div');
  list.className = 'dashboard-action-list';
  for (const tool of tools) appendToolAction(list, tool, onOpenTool);
  section.appendChild(list);
  return section;
}

export function createWorkspaceGrid(onSelect: (workspaceId: ToolAudience) => void): HTMLElement {
  const section = document.createElement('section');
  section.className = 'dash-workspaces';
  section.setAttribute('aria-labelledby', 'choose-workspace-heading');

  const heading = document.createElement('h2');
  heading.id = 'choose-workspace-heading';
  heading.className = 'dash-section-title';
  heading.textContent = t('dash.workspaces.heading');

  const grid = document.createElement('div');
  grid.className = 'workspace-grid';

  for (const ws of WORKSPACES) {
    const card = document.createElement('article');
    card.className = 'workspace-card';
    card.dataset.workspaceId = ws.id;

    const iconWrap = document.createElement('div');
    iconWrap.className = `workspace-icon-tile tone-${ws.accentTone}`;
    iconWrap.innerHTML = WORKSPACE_ICON_SVGS[ws.id];

    const body = document.createElement('div');
    body.className = 'workspace-card-body';

    const title = document.createElement('h3');
    title.className = 'workspace-card-title';
    title.textContent = t(ws.titleKey as MessageKey);

    const desc = document.createElement('p');
    desc.className = 'workspace-card-desc';
    desc.textContent = t(ws.descKey as MessageKey);

    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'workspace-card-link';
    action.dataset.workspaceSelect = ws.id;
    action.innerHTML = `<span></span>${ARROW_RIGHT_SVG}`;
    const labelSpan = action.querySelector('span');
    if (labelSpan) labelSpan.textContent = t('dash.workspaces.explore');

    action.addEventListener('click', () => onSelect(ws.id));

    body.append(title, desc, action);
    card.append(iconWrap, body);
    grid.appendChild(card);
  }

  section.append(heading, grid);
  return section;
}

export function searchDashboardCatalog(query: string): CatalogMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: CatalogMatch[] = [];

  for (const tool of TOOL_METADATA) {
    const title = getToolName(tool.id, tool.name);
    const subtitle = getToolDesc(tool.id, tool.shortDesc);
    const formats = TOOL_FORMATS_BY_ID[tool.id] ?? [];
    const haystack = `${title} ${subtitle} ${tool.id} ${formats.join(' ')}`.toLowerCase();
    if (haystack.includes(q)) {
      matches.push({
        kind: 'tool',
        id: tool.id,
        title,
        subtitle,
        badgeText: t('dash.badge.tool'),
        formats: formats.slice(0, 3)
      });
    }
  }

  for (const wf of GUIDED_WORKFLOWS) {
    const title = t(wf.titleKey);
    const subtitle = t(wf.descKey);
    if (`${title} ${subtitle} ${wf.id}`.toLowerCase().includes(q)) {
      matches.push({
        kind: 'workflow',
        id: wf.id,
        title,
        subtitle,
        badgeText: t('dash.badge.workflow')
      });
    }
  }

  for (const tpl of BUILTIN_TEMPLATES) {
    const haystack = `${tpl.title} ${tpl.summary} ${tpl.category} ${tpl.id}`.toLowerCase();
    if (haystack.includes(q)) {
      matches.push({
        kind: 'template',
        id: tpl.id,
        title: tpl.title,
        subtitle: tpl.summary,
        badgeText: t('dash.badge.template')
      });
    }
  }

  return matches.slice(0, 10);
}

export function renderCatalogSearchDropdown(
  resultsEl: HTMLElement,
  query: string,
  onPick: (match: CatalogMatch) => void
): void {
  const trimmed = query.trim();
  if (!trimmed) {
    resultsEl.hidden = true;
    resultsEl.innerHTML = '';
    return;
  }

  const matches = searchDashboardCatalog(trimmed);
  resultsEl.innerHTML = '';
  resultsEl.hidden = false;

  if (matches.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'hero-search-empty';
    empty.textContent = t('dash.search.empty');
    resultsEl.appendChild(empty);
    return;
  }

  const head = document.createElement('div');
  head.className = 'hero-search-head';
  head.textContent = t('dash.search.resultsHeading');
  resultsEl.appendChild(head);

  const list = document.createElement('ul');
  list.className = 'hero-search-list';
  for (const item of matches) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hero-search-item';

    const copy = document.createElement('span');
    copy.className = 'hero-search-item-copy';
    const title = document.createElement('strong');
    title.textContent = item.title;
    const sub = document.createElement('small');
    sub.textContent = item.subtitle;
    copy.append(title, sub);

    const kindBadge = document.createElement('span');
    kindBadge.className = 'hero-search-badge';
    kindBadge.textContent = item.badgeText;

    btn.append(copy, kindBadge);
    btn.addEventListener('click', () => onPick(item));
    li.appendChild(btn);
    list.appendChild(li);
  }

  resultsEl.appendChild(list);
}

export function buildRecentlyUsedStrip(options: {
  recentToolIds: string[];
  recentRuns: RecentRunSummary[];
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectTool: (toolId: string) => void;
  onOpenRecentView: () => void;
}): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'recent-strip-card';
  wrapper.setAttribute('aria-labelledby', 'recently-used-heading');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'recent-strip-trigger';
  trigger.setAttribute('aria-expanded', String(options.expanded));

  const left = document.createElement('span');
  left.className = 'recent-strip-left';

  const iconBox = document.createElement('span');
  iconBox.className = 'recent-strip-icon';
  iconBox.innerHTML = DOC_BADGE_SVG;

  const textWrap = document.createElement('span');
  textWrap.className = 'recent-strip-copy';

  const titleRow = document.createElement('span');
  titleRow.className = 'recent-strip-title-row';
  const heading = document.createElement('span');
  heading.id = 'recently-used-heading';
  heading.className = 'recent-strip-title';
  heading.textContent = t('dash.recent.heading');
  const clockIcon = document.createElement('span');
  clockIcon.className = 'recent-strip-clock';
  clockIcon.innerHTML = CLOCK_INLINE_SVG;
  titleRow.append(heading, clockIcon);

  const sub = document.createElement('span');
  sub.className = 'recent-strip-sub';
  sub.textContent = t('dash.recent.sub');

  textWrap.append(titleRow, sub);
  left.append(iconBox, textWrap);

  const chevron = document.createElement('span');
  chevron.className = options.expanded ? 'recent-strip-chevron is-open' : 'recent-strip-chevron';
  chevron.innerHTML = CHEVRON_RIGHT_SVG;

  trigger.append(left, chevron);
  trigger.addEventListener('click', options.onToggleExpand);
  wrapper.appendChild(trigger);

  const drawer = document.createElement('div');
  drawer.className = 'recent-strip-drawer';
  drawer.hidden = !options.expanded;

  if (options.recentToolIds.length === 0 && options.recentRuns.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'recent-strip-empty';
    empty.textContent = t('recent.empty');
    drawer.appendChild(empty);
  } else {
    const chips = document.createElement('div');
    chips.className = 'recent-strip-chips';
    const seen = new Set<string>();

    for (const id of options.recentToolIds.slice(0, 6)) {
      const meta = TOOL_METADATA.find(m => m.id === id);
      if (!meta || seen.has(id)) continue;
      seen.add(id);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'saved-chip';
      chip.textContent = getToolName(meta.id, meta.name);
      chip.addEventListener('click', () => options.onSelectTool(meta.id));
      chips.appendChild(chip);
    }

    for (const run of options.recentRuns.slice(0, 4)) {
      if (!run.toolId || seen.has(run.toolId)) continue;
      seen.add(run.toolId);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'saved-chip';
      chip.textContent = `${getToolName(run.toolId, run.toolName)}${run.fileNames.length ? ` · ${run.fileNames[0]}` : ''}`;
      chip.addEventListener('click', () => options.onSelectTool(run.toolId!));
      chips.appendChild(chip);
    }

    const viewAllBtn = document.createElement('button');
    viewAllBtn.type = 'button';
    viewAllBtn.className = 'recent-strip-all-link';
    viewAllBtn.textContent = t('nav.recent');
    viewAllBtn.addEventListener('click', options.onOpenRecentView);

    drawer.append(chips, viewAllBtn);
  }

  wrapper.appendChild(drawer);
  return wrapper;
}

export function initWorkspacesDropdown(
  triggerBtn: HTMLButtonElement | null,
  menuEl: HTMLElement | null,
  onSelect: (id: ToolAudience) => void
): () => void {
  if (!triggerBtn || !menuEl) return () => undefined;

  function populate(): void {
    if (!menuEl) return;
    menuEl.innerHTML = '';
    for (const ws of WORKSPACES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'header-dropdown-item';
      btn.setAttribute('role', 'menuitem');

      const dot = document.createElement('span');
      dot.className = `workspace-dot tone-${ws.accentTone}`;
      dot.setAttribute('aria-hidden', 'true');

      const label = document.createElement('span');
      label.textContent = t(ws.titleKey as MessageKey);

      btn.append(dot, label);
      btn.addEventListener('click', () => {
        close();
        onSelect(ws.id);
      });
      menuEl.appendChild(btn);
    }
  }

  function close(): void {
    if (!menuEl || !triggerBtn) return;
    menuEl.hidden = true;
    triggerBtn.setAttribute('aria-expanded', 'false');
  }

  function toggle(): void {
    if (!menuEl || !triggerBtn) return;
    const nextOpen = menuEl.hidden;
    if (nextOpen) {
      populate();
      menuEl.hidden = false;
      triggerBtn.setAttribute('aria-expanded', 'true');
    } else {
      close();
    }
  }

  triggerBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggle();
  });

  document.addEventListener('click', e => {
    if (!menuEl.hidden && !menuEl.contains(e.target as Node) && e.target !== triggerBtn) {
      close();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menuEl.hidden) {
      close();
      triggerBtn.focus();
    }
  });

  populate();
  return populate;
}
