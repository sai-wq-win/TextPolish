import './site';
import {
  TOOL_CATEGORIES,
  TOOL_FORMATS_BY_ID,
  getCategoryForToolId,
  type ToolCategoryId
} from './tools/categories';
import { TOOL_METADATA, type ToolAudience } from './tools/metadata';

type CategoryFilter = 'all' | ToolCategoryId;
type AudienceFilter = 'all' | ToolAudience;
type SpecimenMode = 'writing' | 'pdf' | 'citations';

const AUDIENCE_LABELS: Record<ToolAudience, string> = {
  students: 'Students',
  teachers: 'Teachers',
  researchers: 'Researchers'
};

const SPECIMEN_VIEWS: Record<
  SpecimenMode,
  {
    file: string;
    rows: Array<{ num: string; name: string; status: string }>;
    desc: string;
    primaryLabel: string;
    primaryHref: string;
    guideHref: string;
  }
> = {
  writing: {
    file: 'Sample run: thesis-chapter-3.docx',
    rows: [
      { num: '01', name: 'Word and page limit checker', status: '2,480 / 2,500 words' },
      { num: '02', name: 'Readability and sentence cadence', status: 'Grade 11.4, clear' },
      { num: '03', name: 'Clean whitespace and punctuation', status: '14 fixes ready' }
    ],
    desc: 'Open any instrument directly with local IndexedDB history and zero cloud round-trips.',
    primaryLabel: 'Run limit checker',
    primaryHref: 'app/#tool=limit-checker',
    guideHref: 'tools/count-words/'
  },
  pdf: {
    file: 'Sample bench: lab-packets-merged.pdf',
    rows: [
      { num: '01', name: 'Merge and reorder PDF pages', status: '3 files combined' },
      { num: '02', name: 'Strip embedded PDF metadata', status: 'Author cleared' },
      { num: '03', name: 'Redact sensitive helper scan', status: '0 leaks found' }
    ],
    desc: 'Process multi-page PDFs inside worker chunks loaded locally when you launch a tool.',
    primaryLabel: 'Open PDF merger',
    primaryHref: 'app/#tool=merge-pdfs',
    guideHref: 'tools/merge-pdfs/'
  },
  citations: {
    file: 'Sample bibliography: sources.bib',
    rows: [
      { num: '01', name: 'Format APA 7, MLA 9, Harvard, IEEE', status: '42 entries styled' },
      { num: '02', name: 'Reference list sorter and deduplicator', status: '2 duplicates merged' },
      { num: '03', name: 'Submission ZIP pack export', status: 'Ready for upload' }
    ],
    desc: 'Export clean reference lists to Markdown, plain text, or Word DOCX without leaving the tab.',
    primaryLabel: 'Format citations',
    primaryHref: 'app/#tool=citation-formatter',
    guideHref: 'tools/citation-formatter/'
  }
};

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

function initHeroSpecimen(): void {
  const container = document.getElementById('hero-specimen');
  const content = document.getElementById('specimen-content');
  if (!container || !content) return;

  const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-specimen-tab]'));
  const render = (mode: SpecimenMode) => {
    const view = SPECIMEN_VIEWS[mode];
    tabs.forEach(tab => {
      const selected = tab.dataset.specimenTab === mode;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    });

    content.innerHTML = '';

    const left = document.createElement('div');
    left.className = 'specimen-pane';
    const title = document.createElement('strong');
    title.textContent = view.file;
    const rowsWrap = document.createElement('div');
    rowsWrap.className = 'specimen-rows';

    view.rows.forEach(r => {
      const row = document.createElement('div');
      row.className = 'specimen-row';
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = r.num;
      const name = document.createElement('strong');
      name.textContent = r.name;
      const st = document.createElement('span');
      st.textContent = r.status;
      row.append(n, name, st);
      rowsWrap.appendChild(row);
    });
    left.append(title, rowsWrap);

    const right = document.createElement('div');
    right.className = 'specimen-pane specimen-pane--subtle';
    const rightTitle = document.createElement('strong');
    rightTitle.textContent = 'Direct launch in workspace';
    const rightDesc = document.createElement('p');
    rightDesc.style.fontSize = 'var(--text-sm)';
    rightDesc.style.color = 'var(--text-2)';
    rightDesc.textContent = view.desc;

    const actions = document.createElement('div');
    actions.className = 'hero-actions';
    actions.style.justifyContent = 'start';

    const primary = document.createElement('a');
    primary.className = 'btn-primary btn-sm';
    primary.href = withBase(view.primaryHref);
    primary.textContent = view.primaryLabel;

    const guide = document.createElement('a');
    guide.className = 'btn-secondary btn-sm';
    guide.href = withBase(view.guideHref);
    guide.textContent = 'Read guide';

    actions.append(primary, guide);
    right.append(rightTitle, rightDesc, actions);
    content.append(left, right);
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.specimenTab as SpecimenMode | undefined;
      if (mode && SPECIMEN_VIEWS[mode]) {
        render(mode);
      }
    });
  });
}

function initLandingDirectory(): void {
  const root = document.getElementById('landing-tools-root');
  if (!root) return;

  let activeCategory: CategoryFilter = 'all';
  let activeAudience: AudienceFilter = 'all';
  let query = '';

  const controls = document.createElement('div');
  controls.className = 'directory-controls';

  const catBar = document.createElement('div');
  catBar.className = 'directory-tabs';
  catBar.setAttribute('role', 'tablist');
  catBar.setAttribute('aria-label', 'Filter tools by category');

  const categoryOptions: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: `All ${TOOL_METADATA.length}` },
    ...TOOL_CATEGORIES.map(c => ({ id: c.id as CategoryFilter, label: c.shortLabel }))
  ];

  const tabButtons: HTMLButtonElement[] = [];
  categoryOptions.forEach(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = item.id === 'all' ? 'dir-tab active' : 'dir-tab';
    btn.textContent = item.label;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', item.id === 'all' ? 'true' : 'false');
    btn.addEventListener('click', () => {
      activeCategory = item.id;
      syncControls();
      renderList();
    });
    tabButtons.push(btn);
    catBar.appendChild(btn);
  });

  const filterRight = document.createElement('div');
  filterRight.className = 'directory-right';

  const audienceSelect = document.createElement('select');
  audienceSelect.className = 'dir-select';
  audienceSelect.setAttribute('aria-label', 'Filter by role');
  (
    [
      { value: 'all', label: 'All roles' },
      { value: 'students', label: 'Students' },
      { value: 'researchers', label: 'Researchers' },
      { value: 'teachers', label: 'Teachers' }
    ] as const
  ).forEach(opt => {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    audienceSelect.appendChild(o);
  });
  audienceSelect.addEventListener('change', () => {
    activeAudience = audienceSelect.value as AudienceFilter;
    renderList();
  });

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'dir-search';
  searchInput.placeholder = 'Filter tools or formats';
  searchInput.setAttribute('aria-label', 'Search tools by name or format');
  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim().toLowerCase();
    renderList();
  });

  filterRight.append(audienceSelect, searchInput);
  controls.append(catBar, filterRight);

  const listWrap = document.createElement('div');
  listWrap.className = 'directory-groups';

  root.innerHTML = '';
  root.append(controls, listWrap);

  function syncControls(): void {
    tabButtons.forEach((btn, idx) => {
      const isActive = categoryOptions[idx].id === activeCategory;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }

  function renderList(): void {
    listWrap.innerHTML = '';

    const visibleTools = TOOL_METADATA.filter(tool => {
      if (activeCategory !== 'all' && getCategoryForToolId(tool.id).id !== activeCategory) {
        return false;
      }
      if (activeAudience !== 'all' && tool.audience !== activeAudience) {
        return false;
      }
      if (query) {
        const formats = TOOL_FORMATS_BY_ID[tool.id] ?? [];
        const haystack = [
          tool.name,
          tool.shortDesc,
          AUDIENCE_LABELS[tool.audience],
          ...formats
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      }
      return true;
    });

    if (visibleTools.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'directory-empty';
      const msg = document.createElement('p');
      msg.textContent = 'No instruments match those filters.';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn-secondary btn-sm';
      resetBtn.textContent = 'Reset filters';
      resetBtn.addEventListener('click', () => {
        activeCategory = 'all';
        activeAudience = 'all';
        query = '';
        audienceSelect.value = 'all';
        searchInput.value = '';
        syncControls();
        renderList();
      });
      empty.append(msg, resetBtn);
      listWrap.appendChild(empty);
      return;
    }

    let runningIndex = 0;

    TOOL_CATEGORIES.forEach(category => {
      const groupTools = visibleTools.filter(tool => getCategoryForToolId(tool.id).id === category.id);
      if (groupTools.length === 0) return;

      const group = document.createElement('section');
      group.className = 'audience-group';

      const groupHead = document.createElement('div');
      groupHead.className = 'dir-group-head';
      const title = document.createElement('h3');
      title.textContent = `${category.label} (${groupTools.length})`;
      groupHead.appendChild(title);

      const sub = document.createElement('p');
      sub.className = 'dir-group-desc';
      sub.textContent = category.description;
      groupHead.appendChild(sub);
      group.appendChild(groupHead);

      const grid = document.createElement('div');
      grid.className = 'tool-link-grid';

      groupTools.forEach(tool => {
        runningIndex += 1;
        const card = document.createElement('article');
        card.className = 'tool-link-card';

        const top = document.createElement('div');
        top.className = 'tool-card-top';

        const numEl = document.createElement('span');
        numEl.className = 'tool-index';
        numEl.textContent = String(runningIndex).padStart(2, '0');

        const audienceTag = document.createElement('span');
        audienceTag.className = 'tool-audience';
        audienceTag.textContent = AUDIENCE_LABELS[tool.audience];

        top.append(numEl, audienceTag);

        const titleLink = document.createElement('a');
        titleLink.className = 'tool-card-title';
        titleLink.href = withBase(`tools/${tool.slug}/`);
        titleLink.textContent = tool.name;

        const desc = document.createElement('p');
        desc.textContent = tool.shortDesc;

        const foot = document.createElement('div');
        foot.className = 'tool-card-foot';

        const formatsWrap = document.createElement('div');
        formatsWrap.className = 'tool-formats';
        (TOOL_FORMATS_BY_ID[tool.id] ?? []).slice(0, 4).forEach(fmt => {
          const pill = document.createElement('span');
          pill.className = 'format-pill';
          pill.textContent = fmt;
          formatsWrap.appendChild(pill);
        });

        const launchLink = document.createElement('a');
        launchLink.className = 'tool-launch';
        launchLink.href = withBase(`app/#tool=${tool.id}`);
        launchLink.setAttribute('aria-label', `Launch ${tool.name} in workspace`);
        const launchTxt = document.createElement('span');
        launchTxt.textContent = 'Launch';
        launchLink.append(launchTxt, createChevronSvg());

        foot.append(formatsWrap, launchLink);
        card.append(top, titleLink, desc, foot);
        grid.appendChild(card);
      });

      group.appendChild(grid);
      listWrap.appendChild(group);
    });
  }

  renderList();
}

initHeroSpecimen();
initLandingDirectory();
