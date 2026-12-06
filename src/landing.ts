import './site';
import {
  TOOL_CATEGORIES,
  TOOL_FORMATS_BY_ID,
  getCategoryForToolId,
  type ToolCategoryId
} from './tools/categories';
import { TOOL_METADATA, type ToolAudience, type ToolMeta } from './tools/metadata';

type CategoryFilter = 'all' | ToolCategoryId;
type AudienceFilter = 'all' | ToolAudience;

const AUDIENCE_LABELS: Record<ToolAudience, string> = {
  students: 'Students',
  teachers: 'Teachers',
  researchers: 'Researchers'
};

const root = document.getElementById('landing-tools-root');
if (root) {
  let activeCategory: CategoryFilter = 'all';
  let activeAudience: AudienceFilter = 'all';
  let searchQuery = '';

  const controls = document.createElement('div');
  controls.className = 'directory-controls';

  const catBar = document.createElement('div');
  catBar.className = 'directory-tabs';
  catBar.setAttribute('role', 'group');
  catBar.setAttribute('aria-label', 'Filter tools by category');

  const categoryButtons: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: `All (${TOOL_METADATA.length})` },
    ...TOOL_CATEGORIES.map(c => ({
      id: c.id as CategoryFilter,
      label: `${c.shortLabel} (${c.toolIds.length})`
    }))
  ];

  const catBtnMap = new Map<CategoryFilter, HTMLButtonElement>();
  for (const item of categoryButtons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = item.id === 'all' ? 'dir-tab active' : 'dir-tab';
    btn.textContent = item.label;
    btn.setAttribute('aria-pressed', String(item.id === 'all'));
    btn.addEventListener('click', () => {
      activeCategory = item.id;
      syncFilters();
    });
    catBtnMap.set(item.id, btn);
    catBar.appendChild(btn);
  }

  const filterRight = document.createElement('div');
  filterRight.className = 'directory-right';

  const audienceSelect = document.createElement('select');
  audienceSelect.className = 'dir-select';
  audienceSelect.setAttribute('aria-label', 'Filter by audience');
  for (const [val, label] of [
    ['all', 'All roles'],
    ['students', 'For Students'],
    ['teachers', 'For Teachers'],
    ['researchers', 'For Researchers']
  ]) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    audienceSelect.appendChild(opt);
  }
  audienceSelect.addEventListener('change', () => {
    activeAudience = audienceSelect.value as AudienceFilter;
    renderDirectory();
  });

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'dir-search';
  searchInput.placeholder = 'Filter by task or format (e.g. pdf, apa, docx)…';
  searchInput.setAttribute('aria-label', 'Search 18 tools');
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    renderDirectory();
  });

  filterRight.append(audienceSelect, searchInput);
  controls.append(catBar, filterRight);

  const listWrap = document.createElement('div');
  listWrap.className = 'directory-groups';

  root.innerHTML = '';
  root.append(controls, listWrap);

  function syncFilters(): void {
    for (const [id, btn] of catBtnMap) {
      const isActive = id === activeCategory;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
    renderDirectory();
  }

  function matchesTool(tool: ToolMeta, indexNumber: number): boolean {
    if (activeCategory !== 'all' && getCategoryForToolId(tool.id).id !== activeCategory) {
      return false;
    }
    if (activeAudience !== 'all' && tool.audience !== activeAudience) {
      return false;
    }
    if (!searchQuery) return true;
    const formats = (TOOL_FORMATS_BY_ID[tool.id] ?? []).join(' ').toLowerCase();
    const haystack = [
      String(indexNumber),
      tool.name,
      tool.shortDesc,
      tool.audience,
      formats,
      getCategoryForToolId(tool.id).label
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(searchQuery);
  }

  function renderDirectory(): void {
    listWrap.innerHTML = '';

    const indexed = TOOL_METADATA.map((tool, idx) => ({ tool, num: idx + 1 }));
    const visible = indexed.filter(({ tool, num }) => matchesTool(tool, num));

    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'directory-empty';
      empty.textContent = 'No matching tools. Clear the filter or browse all 18 instruments.';
      listWrap.appendChild(empty);
      return;
    }

    const categoriesToRender =
      activeCategory === 'all'
        ? TOOL_CATEGORIES
        : TOOL_CATEGORIES.filter(c => c.id === activeCategory);

    for (const cat of categoriesToRender) {
      const items = visible.filter(({ tool }) => getCategoryForToolId(tool.id).id === cat.id);
      if (items.length === 0) continue;

      const group = document.createElement('section');
      group.className = 'audience-group';

      const groupHead = document.createElement('div');
      groupHead.className = 'dir-group-head';

      const heading = document.createElement('h3');
      heading.textContent = cat.label;

      const sub = document.createElement('span');
      sub.className = 'dir-group-desc';
      sub.textContent = cat.description;

      groupHead.append(heading, sub);

      const grid = document.createElement('div');
      grid.className = 'tool-link-grid';

      for (const { tool, num } of items) {
        const card = document.createElement('div');
        card.className = 'tool-link-card';

        const top = document.createElement('div');
        top.className = 'tool-card-top';

        const numEl = document.createElement('span');
        numEl.className = 'tool-index';
        numEl.textContent = String(num).padStart(2, '0');

        const audienceTag = document.createElement('span');
        audienceTag.className = 'tool-audience';
        audienceTag.textContent = AUDIENCE_LABELS[tool.audience];

        top.append(numEl, audienceTag);

        const titleLink = document.createElement('a');
        titleLink.className = 'tool-card-title';
        titleLink.href = `${import.meta.env.BASE_URL}tools/${tool.slug}/`;
        titleLink.textContent = tool.name;

        const desc = document.createElement('p');
        desc.textContent = tool.shortDesc;

        const foot = document.createElement('div');
        foot.className = 'tool-card-foot';

        const formatsWrap = document.createElement('div');
        formatsWrap.className = 'tool-formats';
        for (const fmt of TOOL_FORMATS_BY_ID[tool.id] ?? []) {
          const pill = document.createElement('span');
          pill.className = 'format-pill';
          pill.textContent = fmt;
          formatsWrap.appendChild(pill);
        }

        const launchLink = document.createElement('a');
        launchLink.className = 'tool-launch';
        launchLink.href = `${import.meta.env.BASE_URL}app/#tool=${tool.id}`;
        launchLink.textContent = 'Launch →';
        launchLink.setAttribute('aria-label', `Launch ${tool.name} in workspace`);

        foot.append(formatsWrap, launchLink);
        card.append(top, titleLink, desc, foot);
        grid.appendChild(card);
      }

      group.append(groupHead, grid);
      listWrap.appendChild(group);
    }
  }

  renderDirectory();
}
