import './site';
import { SUPPORT_DONATION_LABEL, SUPPORT_DONATION_URL } from './config/support';
import { onLocaleChange, t, type MessageKey } from './i18n';
import { getToolDesc, getToolName } from './i18n/tool-i18n';
import {
  TOOL_CATEGORIES,
  TOOL_FORMATS_BY_ID,
  getCategoryForToolId,
  type ToolCategoryId
} from './tools/categories';
import { TOOL_METADATA, getToolMetaById, type ToolAudience } from './tools/metadata';
import { readFavourites, readRecentToolIds, toggleFavouriteTool } from './utils/storage';
import { GUIDED_WORKFLOWS } from './workflows/workflows';

type CategoryFilter = 'all' | ToolCategoryId;
type AudienceFilter = 'all' | ToolAudience;

const STARTER_IDS = ['count-words', 'citation-formatter', 'merge-pdfs', 'limit-checker'];

const AUDIENCES: Array<{ id: AudienceFilter; labelKey: MessageKey; descKey?: MessageKey }> = [
  { id: 'all', labelKey: 'audience.all' },
  { id: 'academic', labelKey: 'audience.academic', descKey: 'audience.academic.desc' },
  { id: 'researchers', labelKey: 'audience.researchers', descKey: 'audience.researchers.desc' },
  { id: 'scholars', labelKey: 'audience.scholars', descKey: 'audience.scholars.desc' },
  { id: 'writers', labelKey: 'audience.writers', descKey: 'audience.writers.desc' },
  { id: 'career', labelKey: 'audience.career', descKey: 'audience.career.desc' },
  { id: 'analysts', labelKey: 'audience.analysts', descKey: 'audience.analysts.desc' },
  { id: 'business', labelKey: 'audience.business', descKey: 'audience.business.desc' }
];

function getBasePath(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

function withBase(path: string): string {
  const clean = path.replace(/^\/+/, '');
  return `${getBasePath()}${clean}`;
}

function createChevronSvg(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  poly.setAttribute('d', 'M6 3.5L10.5 8 6 12.5');
  svg.appendChild(poly);
  return svg;
}

function initSupportLink(): void {
  const link = document.getElementById('support-donate-link') as HTMLAnchorElement | null;
  const note = document.getElementById('support-donate-note');
  if (!link) return;
  if (SUPPORT_DONATION_URL.trim()) {
    link.href = SUPPORT_DONATION_URL.trim();
    link.textContent = SUPPORT_DONATION_LABEL || 'Support this project';
    link.hidden = false;
    if (note) note.hidden = true;
  } else {
    link.hidden = true;
    if (note) note.hidden = false;
  }
}

function renderWorkflowsSection(): void {
  const root = document.getElementById('landing-workflows-root');
  if (!root) return;
  root.innerHTML = '';

  const list = document.createElement('div');
  list.className = 'workflow-list';

  for (const wf of GUIDED_WORKFLOWS) {
    const row = document.createElement('div');
    row.className = 'workflow-item';

    const copy = document.createElement('div');
    copy.className = 'workflow-item-copy';

    const title = document.createElement('div');
    title.className = 'workflow-item-title';
    title.textContent = t(wf.titleKey);

    const desc = document.createElement('p');
    desc.className = 'workflow-item-desc';
    desc.textContent = t(wf.descKey);

    const stepsMeta = document.createElement('div');
    stepsMeta.className = 'workflow-item-steps';
    const stepNames = wf.steps.map(s => getToolName(s.toolId)).join(' → ');
    stepsMeta.textContent = `${t('workflow.stepsCount', { count: wf.steps.length })} · ${stepNames}`;

    copy.append(title, desc, stepsMeta);

    const cta = document.createElement('a');
    cta.className = 'btn-secondary btn-sm';
    cta.href = withBase(`app/#workflow=${wf.id}`);
    cta.textContent = t('landing.workflows.start');

    row.append(copy, cta);
    list.appendChild(row);
  }

  root.appendChild(list);
}

function initLandingDirectory(): void {
  const root = document.getElementById('landing-tools-root');
  if (!root) return;

  let activeAudience: AudienceFilter = 'all';
  let activeCategory: CategoryFilter = 'all';
  let query = '';
  let exploreAll = false;

  function render(): void {
    if (!root) return;
    root.innerHTML = '';

    const favourites = readFavourites();
    const recentIds = readRecentToolIds();

    const shell = document.createElement('div');
    shell.className = 'entry-shell';

    // Saved favourites & recent tools strip (only shown when user has local history)
    if (favourites.length > 0 || recentIds.length > 0) {
      const strip = document.createElement('div');
      strip.className = 'entry-saved-strip';

      if (favourites.length > 0) {
        const favCluster = document.createElement('div');
        favCluster.className = 'saved-cluster';
        const label = document.createElement('span');
        label.className = 'saved-cluster-label';
        label.textContent = t('landing.entry.favouritesTitle');
        favCluster.appendChild(label);
        for (const id of favourites.slice(0, 5)) {
          const meta = getToolMetaById(id);
          if (!meta) continue;
          const a = document.createElement('a');
          a.className = 'saved-chip';
          a.href = withBase(`app/#tool=${meta.id}`);
          a.textContent = getToolName(meta.id, meta.name);
          favCluster.appendChild(a);
        }
        strip.appendChild(favCluster);
      }

      if (recentIds.length > 0) {
        const recCluster = document.createElement('div');
        recCluster.className = 'saved-cluster';
        const label = document.createElement('span');
        label.className = 'saved-cluster-label';
        label.textContent = t('landing.entry.recentTitle');
        recCluster.appendChild(label);
        for (const id of recentIds.slice(0, 4)) {
          const meta = getToolMetaById(id);
          if (!meta) continue;
          const a = document.createElement('a');
          a.className = 'saved-chip';
          a.href = withBase(`app/#tool=${meta.id}`);
          a.textContent = getToolName(meta.id, meta.name);
          recCluster.appendChild(a);
        }
        strip.appendChild(recCluster);
      }

      shell.appendChild(strip);
    }

    // Audience + Task filter rows
    const filtersWrap = document.createElement('div');
    filtersWrap.className = 'entry-filters';

    // Audience row
    const audRow = document.createElement('div');
    audRow.className = 'filter-row';
    const audLabel = document.createElement('span');
    audLabel.className = 'filter-row-label';
    audLabel.textContent = t('landing.entry.byAudience');
    const audStrip = document.createElement('div');
    audStrip.className = 'pill-strip';
    audStrip.setAttribute('role', 'group');
    audStrip.setAttribute('aria-label', t('landing.entry.byAudience'));

    for (const aud of AUDIENCES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = activeAudience === aud.id ? 'pill-btn active' : 'pill-btn';
      btn.textContent = t(aud.labelKey);
      btn.setAttribute('aria-pressed', String(activeAudience === aud.id));
      btn.addEventListener('click', () => {
        activeAudience = aud.id;
        render();
      });
      audStrip.appendChild(btn);
    }
    audRow.append(audLabel, audStrip);

    // Task row
    const taskRow = document.createElement('div');
    taskRow.className = 'filter-row';
    const taskLabel = document.createElement('span');
    taskLabel.className = 'filter-row-label';
    taskLabel.textContent = t('landing.entry.byTask');
    const taskStrip = document.createElement('div');
    taskStrip.className = 'pill-strip';
    taskStrip.setAttribute('role', 'group');
    taskStrip.setAttribute('aria-label', t('landing.entry.byTask'));

    const allTaskBtn = document.createElement('button');
    allTaskBtn.type = 'button';
    allTaskBtn.className = activeCategory === 'all' ? 'pill-btn active' : 'pill-btn';
    allTaskBtn.textContent = t('cat.all', { count: TOOL_METADATA.length });
    allTaskBtn.setAttribute('aria-pressed', String(activeCategory === 'all'));
    allTaskBtn.addEventListener('click', () => {
      activeCategory = 'all';
      render();
    });
    taskStrip.appendChild(allTaskBtn);

    for (const cat of TOOL_CATEGORIES.filter(c => c.toolIds.length > 0)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = activeCategory === cat.id ? 'pill-btn active' : 'pill-btn';
      btn.textContent = t(cat.labelKey);
      btn.setAttribute('aria-pressed', String(activeCategory === cat.id));
      btn.addEventListener('click', () => {
        activeCategory = cat.id;
        render();
      });
      taskStrip.appendChild(btn);
    }
    taskRow.append(taskLabel, taskStrip);

    filtersWrap.append(audRow, taskRow);
    shell.appendChild(filtersWrap);

    // Context description + secondary search input
    const contextBar = document.createElement('div');
    contextBar.className = 'entry-context-bar';

    const contextDesc = document.createElement('p');
    contextDesc.className = 'entry-context-desc';
    if (activeCategory !== 'all') {
      const cat = TOOL_CATEGORIES.find(c => c.id === activeCategory);
      contextDesc.textContent = cat ? t(cat.descKey) : '';
    } else if (activeAudience !== 'all') {
      const aud = AUDIENCES.find(a => a.id === activeAudience);
      contextDesc.textContent = aud?.descKey ? t(aud.descKey) : '';
    } else {
      contextDesc.textContent = t('landing.entry.suggestedTitle');
    }

    const searchWrap = document.createElement('div');
    searchWrap.className = 'entry-search-alt';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'dir-search';
    searchInput.value = query;
    searchInput.placeholder = t('landing.entry.searchPlaceholder');
    searchInput.setAttribute('aria-label', t('landing.entry.searchLabel'));
    searchInput.addEventListener('input', () => {
      query = searchInput.value;
      renderRowsOnly();
    });
    searchWrap.appendChild(searchInput);
    contextBar.append(contextDesc, searchWrap);
    shell.appendChild(contextBar);

    const listContainer = document.createElement('div');
    shell.appendChild(listContainer);

    // Explore all tools toggle
    const footerAction = document.createElement('div');
    footerAction.className = 'entry-footer-action';
    const exploreBtn = document.createElement('button');
    exploreBtn.type = 'button';
    exploreBtn.className = 'btn-secondary btn-sm';
    exploreBtn.textContent = exploreAll
      ? t('landing.entry.collapseAll')
      : t('landing.entry.exploreAll', { count: TOOL_METADATA.length });
    exploreBtn.setAttribute('aria-expanded', String(exploreAll));
    exploreBtn.addEventListener('click', () => {
      exploreAll = !exploreAll;
      if (exploreAll) {
        activeAudience = 'all';
        activeCategory = 'all';
      }
      render();
    });
    footerAction.appendChild(exploreBtn);
    shell.appendChild(footerAction);

    root.appendChild(shell);

    function renderRowsOnly(): void {
      listContainer.innerHTML = '';
      const q = query.trim().toLowerCase();
      const favSet = new Set(readFavourites());

      let matched = TOOL_METADATA.filter(tool => {
        if (activeCategory !== 'all' && getCategoryForToolId(tool.id).id !== activeCategory) {
          return false;
        }
        if (activeAudience !== 'all' && !tool.audiences.includes(activeAudience)) {
          return false;
        }
        if (q) {
          const formats = TOOL_FORMATS_BY_ID[tool.id] ?? [];
          const haystack = [
            getToolName(tool.id, tool.name),
            getToolDesc(tool.id, tool.shortDesc),
            tool.name,
            ...formats
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        }
        return true;
      });

      const isUnfiltered = activeAudience === 'all' && activeCategory === 'all' && !q;
      if (isUnfiltered && !exploreAll) {
        matched = STARTER_IDS.map(id => getToolMetaById(id)).filter(
          (m): m is NonNullable<typeof m> => Boolean(m)
        );
      } else if (!exploreAll && !q && activeCategory === 'all' && matched.length > 5) {
        matched = matched.slice(0, 5);
      }

      if (matched.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'directory-empty';
        const msg = document.createElement('p');
        msg.textContent = t('landing.entry.noMatch');
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn-secondary btn-sm';
        resetBtn.textContent = t('landing.entry.resetFilters');
        resetBtn.addEventListener('click', () => {
          activeAudience = 'all';
          activeCategory = 'all';
          query = '';
          render();
        });
        empty.append(msg, resetBtn);
        listContainer.appendChild(empty);
        return;
      }

      const rows = document.createElement('div');
      rows.className = 'tool-rows';

      for (const tool of matched) {
        const row = document.createElement('article');
        row.className = 'tool-row';

        const mainCol = document.createElement('div');
        mainCol.className = 'tool-row-main';

        const head = document.createElement('div');
        head.className = 'tool-row-head';

        const titleLink = document.createElement('a');
        titleLink.className = 'tool-card-title';
        titleLink.href = withBase(`tools/${tool.slug}/`);
        titleLink.textContent = getToolName(tool.id, tool.name);

        const formatsWrap = document.createElement('div');
        formatsWrap.className = 'tool-formats';
        (TOOL_FORMATS_BY_ID[tool.id] ?? []).slice(0, 4).forEach(fmt => {
          const pill = document.createElement('span');
          pill.className = 'format-pill';
          pill.textContent = fmt;
          formatsWrap.appendChild(pill);
        });

        head.append(titleLink, formatsWrap);

        const desc = document.createElement('p');
        desc.className = 'tool-row-desc';
        desc.textContent = getToolDesc(tool.id, tool.shortDesc);

        mainCol.append(head, desc);

        const actions = document.createElement('div');
        actions.className = 'tool-row-actions';

        const isFav = favSet.has(tool.id);
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'fav-btn';
        favBtn.textContent = isFav ? '★' : '☆';
        favBtn.setAttribute('aria-pressed', String(isFav));
        favBtn.setAttribute(
          'aria-label',
          t(isFav ? 'tools.favouriteRemove' : 'tools.favouriteAdd', {
            name: getToolName(tool.id, tool.name)
          })
        );
        favBtn.addEventListener('click', () => {
          toggleFavouriteTool(tool.id);
          render();
        });

        const launch = document.createElement('a');
        launch.className = 'tool-launch';
        launch.href = withBase(`app/#tool=${tool.id}`);
        const launchTxt = document.createElement('span');
        launchTxt.textContent = t('tools.launch');
        launch.append(launchTxt, createChevronSvg());

        actions.append(favBtn, launch);
        row.append(mainCol, actions);
        rows.appendChild(row);
      }

      listContainer.appendChild(rows);
    }

    renderRowsOnly();
  }

  onLocaleChange(() => render());
  render();
}

initSupportLink();
renderWorkflowsSection();
onLocaleChange(renderWorkflowsSection);
initLandingDirectory();
