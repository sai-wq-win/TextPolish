import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import { openPdfPreviewDoc, type PdfPreviewHandle } from '../preview/pdf-renderer';
import type { WorkbenchHostContext, WorkbenchSession } from '../tools/types';
import { trapModalFocus } from '../ui/focus-trap';
import { formatBytes } from '../utils/format';
import {
  OrganizerHistory,
  createInitialOrganizerState,
  deleteSelectedPages,
  duplicateSelectedPages,
  effectiveRotation,
  exportOrganizedPdf,
  insertBlankPageAfter,
  insertDocPagesAfter,
  loadPdfDocumentIntoModel,
  movePageByStep,
  reorderPageByIndex,
  rotateSelectedPages,
  type OrganizerPage,
  type OrganizerSourceDoc,
  type OrganizerState
} from './pdf-page-model';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface MenuItemSpec {
  label: string;
  shortcut?: string;
  disabled?: () => boolean;
  action: () => void;
}

export async function mountPdfOrganizerWorkbench(host: WorkbenchHostContext): Promise<WorkbenchSession> {
  const { container } = host;
  container.innerHTML = '';

  const docs = new Map<string, OrganizerSourceDoc>();
  const previewHandles = new Map<string, PdfPreviewHandle>();
  const history = new OrganizerHistory(createInitialOrganizerState([]));

  let selectedIds = new Set<string>();
  let currentId: string | null = null;
  let lastClickedIndex = 0;
  let zoom = 1;
  let fitMode: 'custom' | 'width' | 'page' = 'page';
  let pagesCollapsed = typeof window !== 'undefined' && window.innerWidth <= 820;
  let inspectorCollapsed = typeof window !== 'undefined' && window.innerWidth <= 1080;
  let savedChangeCount = 0;
  let docSeq = 1;
  let destroyed = false;
  let errorMessage: string | null = null;
  let lastExportedBlob: Blob | null = null;
  let showExportNote = false;
  let activeRenderAbort = new AbortController();
  let mainObserver: IntersectionObserver | null = null;
  let thumbObserver: IntersectionObserver | null = null;
  let shortcutsDialog: HTMLElement | null = null;
  let openMenuName: string | null = null;

  // 1. Application Header
  const header = document.createElement('header');
  header.className = 'wb-header';

  const headerStart = document.createElement('div');
  headerStart.className = 'wb-header-start';

  const breadcrumb = document.createElement('nav');
  breadcrumb.className = 'wb-breadcrumb';
  breadcrumb.setAttribute('aria-label', 'Breadcrumb');

  const homeCrumb = document.createElement('button');
  homeCrumb.type = 'button';
  homeCrumb.className = 'wb-breadcrumb-link';
  homeCrumb.textContent = 'Origin';
  homeCrumb.addEventListener('click', () => host.requestClose());

  const sep1 = document.createElement('span');
  sep1.className = 'wb-breadcrumb-sep';
  sep1.setAttribute('aria-hidden', 'true');
  sep1.textContent = '/';

  const docCrumb = document.createElement('span');
  docCrumb.className = 'wb-breadcrumb-doc';
  docCrumb.textContent = t('wb.breadcrumbDoc');

  const sep2 = document.createElement('span');
  sep2.className = 'wb-breadcrumb-sep wb-breadcrumb-doc';
  sep2.setAttribute('aria-hidden', 'true');
  sep2.textContent = '/';

  const titleEl = document.createElement('h2');
  titleEl.className = 'wb-title';
  titleEl.textContent = getToolName(host.tool.id, host.tool.name);

  breadcrumb.append(homeCrumb, sep1, docCrumb, sep2, titleEl);

  const privacyBadge = document.createElement('span');
  privacyBadge.className = 'wb-privacy-badge';
  privacyBadge.textContent = t('wb.localBadge');
  headerStart.append(breadcrumb, privacyBadge);

  const headerEnd = document.createElement('div');
  headerEnd.className = 'wb-header-end';

  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'wb-btn';
  helpBtn.textContent = '?';
  helpBtn.setAttribute('aria-label', t('wb.shortcuts'));
  helpBtn.title = t('wb.shortcuts');
  helpBtn.dataset.wbShortcuts = '';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'wb-btn';
  closeBtn.textContent = t('wb.close');
  closeBtn.dataset.wbClose = '';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'wb-btn wb-btn-primary';
  exportBtn.textContent = t('wb.export');
  exportBtn.dataset.wbExport = '';

  headerEnd.append(helpBtn, closeBtn, exportBtn);
  header.append(headerStart, headerEnd);

  // 2. Conventional Menu Bar (File, Edit, View, Page, Help)
  const menubar = document.createElement('div');
  menubar.className = 'wb-menubar';
  menubar.setAttribute('role', 'menubar');
  menubar.setAttribute('aria-label', t('wb.toolbarLabel'));

  const menuRefs: Array<{ name: string; trigger: HTMLButtonElement; dropdown: HTMLDivElement; items: Array<{ el: HTMLButtonElement; spec: MenuItemSpec }> }> = [];

  function closeAllMenus(): void {
    openMenuName = null;
    for (const m of menuRefs) {
      m.trigger.setAttribute('aria-expanded', 'false');
      m.dropdown.hidden = true;
    }
  }

  function refreshMenuDisabledStates(): void {
    for (const m of menuRefs) {
      for (const item of m.items) {
        item.el.disabled = item.spec.disabled ? item.spec.disabled() : false;
      }
    }
  }

  const menuDefs: Array<{ name: string; label: string; entries: Array<MenuItemSpec | 'sep'> }> = [
    {
      name: 'file',
      label: t('wb.menu.file'),
      entries: [
        { label: t('wb.menu.openPdf'), action: () => openFilePicker('open') },
        { label: t('wb.insertPdf'), action: () => openFilePicker('insert') },
        'sep',
        { label: t('wb.export'), disabled: () => history.current.pages.length === 0, action: () => exportBtn.click() },
        { label: t('wb.close'), shortcut: 'Esc', action: () => host.requestClose() }
      ]
    },
    {
      name: 'edit',
      label: t('wb.menu.edit'),
      entries: [
        { label: t('wb.undo'), shortcut: 'Ctrl+Z', disabled: () => !history.canUndo, action: () => undoBtn.click() },
        { label: t('wb.redo'), shortcut: 'Ctrl+Shift+Z', disabled: () => !history.canRedo, action: () => redoBtn.click() },
        'sep',
        { label: t('wb.menu.selectAll'), disabled: () => history.current.pages.length === 0, action: () => selectAllPages() },
        { label: t('wb.menu.deselect'), disabled: () => selectedIds.size === 0, action: () => clearSelection() }
      ]
    },
    {
      name: 'view',
      label: t('wb.menu.view'),
      entries: [
        { label: t('wb.zoomIn'), disabled: () => history.current.pages.length === 0, action: () => zoomInBtn.click() },
        { label: t('wb.zoomOut'), disabled: () => history.current.pages.length === 0, action: () => zoomOutBtn.click() },
        { label: t('wb.fitWidth'), disabled: () => history.current.pages.length === 0, action: () => fitWidthBtn.click() },
        { label: t('wb.fitPage'), disabled: () => history.current.pages.length === 0, action: () => fitPageBtn.click() },
        'sep',
        { label: t('wb.pagesPanel'), action: () => togglePanelBtn.click() },
        { label: t('wb.prop.title'), action: () => toggleInspectorBtn.click() }
      ]
    },
    {
      name: 'page',
      label: t('wb.menu.page'),
      entries: [
        { label: t('wb.rotateLeft'), disabled: () => selectedIds.size === 0, action: () => rotLeftBtn.click() },
        { label: t('wb.rotateRight'), disabled: () => selectedIds.size === 0, action: () => rotRightBtn.click() },
        { label: t('wb.duplicate'), disabled: () => selectedIds.size === 0, action: () => dupBtn.click() },
        { label: t('wb.insertBlank'), action: () => blankBtn.click() },
        'sep',
        { label: t('wb.delete'), shortcut: 'Del', disabled: () => deleteBtn.disabled, action: () => handleDeleteSelection() }
      ]
    },
    {
      name: 'help',
      label: t('wb.menu.help'),
      entries: [
        { label: t('wb.shortcuts'), shortcut: '?', action: () => showShortcutsDialog() },
        { label: t('wb.menu.exportNotes'), action: () => showShortcutsDialog() }
      ]
    }
  ];

  for (const def of menuDefs) {
    const wrap = document.createElement('div');
    wrap.className = 'wb-menu-wrap';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'wb-menu-trigger';
    trigger.setAttribute('role', 'menuitem');
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.dataset.wbMenu = def.name;
    trigger.textContent = def.label;

    const dropdown = document.createElement('div');
    dropdown.className = 'wb-menu-dropdown';
    dropdown.setAttribute('role', 'menu');
    dropdown.hidden = true;

    const items: Array<{ el: HTMLButtonElement; spec: MenuItemSpec }> = [];
    for (const entry of def.entries) {
      if (entry === 'sep') {
        const sep = document.createElement('div');
        sep.className = 'wb-menu-sep';
        sep.setAttribute('role', 'separator');
        dropdown.appendChild(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-menu-item';
      btn.setAttribute('role', 'menuitem');
      const lbl = document.createElement('span');
      lbl.textContent = entry.label;
      btn.appendChild(lbl);
      if (entry.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'wb-menu-shortcut';
        sc.textContent = entry.shortcut;
        btn.appendChild(sc);
      }
      btn.addEventListener('click', () => {
        closeAllMenus();
        entry.action();
      });
      dropdown.appendChild(btn);
      items.push({ el: btn, spec: entry });
    }

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = openMenuName !== def.name;
      closeAllMenus();
      if (willOpen) {
        refreshMenuDisabledStates();
        openMenuName = def.name;
        trigger.setAttribute('aria-expanded', 'true');
        dropdown.hidden = false;
      }
    });

    wrap.append(trigger, dropdown);
    menubar.appendChild(wrap);
    menuRefs.push({ name: def.name, trigger, dropdown, items });
  }

  // 3. Compact Editor Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'wb-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', t('wb.toolbarLabel'));

  const makeToolBtn = (label: string, attr: string, extraClass = ''): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `wb-btn ${extraClass}`.trim();
    b.textContent = label;
    b.setAttribute(attr, '');
    return b;
  };
  const makeSep = () => {
    const s = document.createElement('span');
    s.className = 'wb-toolbar-sep';
    s.setAttribute('aria-hidden', 'true');
    return s;
  };

  const togglePanelBtn = makeToolBtn(t('wb.pagesPanel'), 'data-wb-toggle-panel');
  const toggleInspectorBtn = makeToolBtn(t('wb.prop.title'), 'data-wb-toggle-inspector');
  const undoBtn = makeToolBtn(t('wb.undo'), 'data-wb-undo');
  const redoBtn = makeToolBtn(t('wb.redo'), 'data-wb-redo');
  const zoomOutBtn = makeToolBtn('−', 'data-wb-zoom-out');
  zoomOutBtn.setAttribute('aria-label', t('wb.zoomOut'));
  const zoomInBtn = makeToolBtn('+', 'data-wb-zoom-in');
  zoomInBtn.setAttribute('aria-label', t('wb.zoomIn'));
  const fitWidthBtn = makeToolBtn(t('wb.fitWidth'), 'data-wb-fit-width');
  const fitPageBtn = makeToolBtn(t('wb.fitPage'), 'data-wb-fit-page');
  const rotLeftBtn = makeToolBtn(t('wb.rotateLeft'), 'data-wb-rotate-left');
  const rotRightBtn = makeToolBtn(t('wb.rotateRight'), 'data-wb-rotate-right');
  const dupBtn = makeToolBtn(t('wb.duplicate'), 'data-wb-duplicate');
  const blankBtn = makeToolBtn(t('wb.insertBlank'), 'data-wb-insert-blank');
  const insertPdfBtn = makeToolBtn(t('wb.insertPdf'), 'data-wb-insert-pdf');
  const deleteBtn = makeToolBtn(t('wb.delete'), 'data-wb-delete', 'wb-btn-danger');
  const toolbarSpacer = document.createElement('span');
  toolbarSpacer.className = 'wb-toolbar-spacer';

  toolbar.append(
    undoBtn,
    redoBtn,
    makeSep(),
    zoomOutBtn,
    zoomInBtn,
    fitWidthBtn,
    fitPageBtn,
    makeSep(),
    rotLeftBtn,
    rotRightBtn,
    dupBtn,
    blankBtn,
    insertPdfBtn,
    deleteBtn,
    toolbarSpacer,
    togglePanelBtn,
    toggleInspectorBtn
  );

  // 4. Three-Column Workspace (Left Pages | Center Canvas | Right Properties)
  const body = document.createElement('div');
  body.className = 'wb-body';

  const drawerScrim = document.createElement('div');
  drawerScrim.className = 'wb-drawer-scrim';

  // Left: Pages panel (~190px)
  const pagesPanel = document.createElement('aside');
  pagesPanel.className = `wb-pages-panel${pagesCollapsed ? ' is-collapsed' : ''}`;
  pagesPanel.setAttribute('aria-label', t('wb.pagesPanel'));

  const pagesHead = document.createElement('div');
  pagesHead.className = 'wb-panel-head';
  const pagesHeadTitle = document.createElement('span');
  pagesHeadTitle.textContent = t('wb.pagesPanel');
  const pagesHeadEnd = document.createElement('div');
  pagesHeadEnd.className = 'wb-panel-head-end';
  const pagesCountBadge = document.createElement('span');
  const pagesDrawerClose = document.createElement('button');
  pagesDrawerClose.type = 'button';
  pagesDrawerClose.className = 'wb-icon-btn wb-drawer-close';
  pagesDrawerClose.textContent = '×';
  pagesDrawerClose.setAttribute('aria-label', t('wb.close'));
  pagesDrawerClose.addEventListener('click', () => {
    pagesCollapsed = true;
    updateToolbarAndStatus();
  });
  pagesHeadEnd.append(pagesCountBadge, pagesDrawerClose);
  pagesHead.append(pagesHeadTitle, pagesHeadEnd);

  const pagesList = document.createElement('div');
  pagesList.className = 'wb-pages-list';
  pagesList.setAttribute('role', 'listbox');
  pagesList.setAttribute('aria-multiselectable', 'true');
  pagesList.setAttribute('aria-label', t('wb.pagesPanel'));
  pagesPanel.append(pagesHead, pagesList);

  // Center: Dominant Canvas
  const canvasArea = document.createElement('div');
  canvasArea.className = 'wb-canvas-area';
  canvasArea.setAttribute('tabindex', '0');
  canvasArea.setAttribute('aria-label', t('wb.canvasLabel'));

  // Right: Properties / Inspector Panel (~300px)
  const inspectorPanel = document.createElement('aside');
  inspectorPanel.className = `wb-inspector-panel${inspectorCollapsed ? ' is-collapsed' : ''}`;
  inspectorPanel.setAttribute('aria-label', t('wb.prop.title'));
  inspectorPanel.dataset.wbInspector = '';

  const inspHead = document.createElement('div');
  inspHead.className = 'wb-panel-head';
  const inspTitle = document.createElement('span');
  inspTitle.textContent = t('wb.prop.title');
  const inspClose = document.createElement('button');
  inspClose.type = 'button';
  inspClose.className = 'wb-icon-btn wb-drawer-close';
  inspClose.textContent = '×';
  inspClose.setAttribute('aria-label', t('wb.close'));
  inspClose.addEventListener('click', () => {
    inspectorCollapsed = true;
    updateToolbarAndStatus();
  });
  inspHead.append(inspTitle, inspClose);

  const inspectorBody = document.createElement('div');
  inspectorBody.className = 'wb-inspector-body';
  inspectorPanel.append(inspHead, inspectorBody);

  body.append(drawerScrim, pagesPanel, canvasArea, inspectorPanel);

  // Export notice bar
  const exportNoteBar = document.createElement('div');
  exportNoteBar.className = 'wb-export-note';
  exportNoteBar.hidden = true;

  // 5. Bottom Status Bar
  const statusBar = document.createElement('footer');
  statusBar.className = 'wb-status-bar';
  const statusLeft = document.createElement('div');
  statusLeft.className = 'wb-status-group';
  const statusChanges = document.createElement('span');
  statusChanges.dataset.wbStatusChanges = '';
  const statusSelection = document.createElement('span');
  statusSelection.dataset.wbStatusSelection = '';
  statusLeft.append(statusChanges, statusSelection);

  const statusCenter = document.createElement('div');
  statusCenter.className = 'wb-status-group';
  const statusPages = document.createElement('span');
  statusPages.dataset.wbStatusPages = '';
  const statusZoom = document.createElement('span');
  statusZoom.dataset.wbStatusZoom = '';
  statusCenter.append(statusPages, statusZoom);

  const statusRight = document.createElement('span');
  statusRight.textContent = t('wb.status.local');

  statusBar.append(statusLeft, statusCenter, statusRight);

  // Hidden file input
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.pdf,application/pdf';
  fileInput.multiple = true;
  fileInput.hidden = true;
  fileInput.dataset.wbFileInput = '';
  let fileInputMode: 'open' | 'insert' = 'open';

  container.append(header, menubar, toolbar, body, exportNoteBar, statusBar, fileInput);

  function openFilePicker(mode: 'open' | 'insert'): void {
    fileInputMode = mode;
    fileInput.click();
  }

  function syncDirty(): void {
    host.setDirty(history.current.changeCount !== savedChangeCount);
  }

  function resetObservers(): void {
    activeRenderAbort.abort();
    activeRenderAbort = new AbortController();
    mainObserver?.disconnect();
    thumbObserver?.disconnect();
    mainObserver = null;
    thumbObserver = null;
  }

  function computeEffectiveScale(page: OrganizerPage): number {
    const rot = effectiveRotation(page);
    const quarter = rot === 90 || rot === 270;
    const baseW = quarter ? page.heightPt : page.widthPt;
    const baseH = quarter ? page.widthPt : page.heightPt;
    if (fitMode === 'width') {
      const availW = Math.max(240, canvasArea.clientWidth - 64);
      return Math.max(0.25, Math.min(2.0, availW / baseW));
    }
    if (fitMode === 'page') {
      const availW = Math.max(220, canvasArea.clientWidth - 64);
      const availH = Math.max(240, canvasArea.clientHeight - 72);
      return Math.max(0.25, Math.min(2.0, Math.min(availW / baseW, availH / baseH)));
    }
    return zoom;
  }

  async function ensurePreviewHandle(docId: string): Promise<PdfPreviewHandle | null> {
    const existing = previewHandles.get(docId);
    if (existing) return existing;
    const src = docs.get(docId);
    if (!src) return null;
    // Copy bytes so pdf.js worker transfer cannot detach src.bytes needed for export
    const handle = await openPdfPreviewDoc(new Uint8Array(src.bytes), src.name);
    if (destroyed) {
      await handle.destroy();
      return null;
    }
    previewHandles.set(docId, handle);
    return handle;
  }

  async function renderPageIntoFrame(
    page: OrganizerPage,
    frame: HTMLElement,
    targetWidthPx: number,
    isThumb: boolean,
    signal: AbortSignal
  ): Promise<void> {
    if (destroyed || signal.aborted) return;
    if (page.isBlank) return;

    const handle = await ensurePreviewHandle(page.docId);
    if (!handle || destroyed || signal.aborted) return;

    let canvas = frame.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      frame.innerHTML = '';
      frame.appendChild(canvas);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, isThumb ? 1.5 : 2);
    const quarter = effectiveRotation(page) === 90 || effectiveRotation(page) === 270;
    const pdfBaseW = quarter ? page.heightPt : page.widthPt;
    const scale = Math.max(0.15, (targetWidthPx / pdfBaseW) * dpr);

    await handle.renderPage(page.sourcePageIndex + 1, canvas, {
      scale,
      rotationDelta: page.extraRotation,
      signal
    });
    if (!signal.aborted && canvas) {
      canvas.style.width = `${Math.round(targetWidthPx)}px`;
      canvas.style.height = 'auto';
    }
  }

  function renderInspector(): void {
    inspectorBody.innerHTML = '';
    const pages = history.current.pages;
    const count = pages.length;

    if (count === 0) {
      const p = document.createElement('p');
      p.className = 'wb-prop-note';
      p.textContent = t('wb.emptyPrompt');
      inspectorBody.appendChild(p);
      return;
    }

    const activeIdx = currentId ? pages.findIndex(p => p.id === currentId) : 0;
    const activePage = pages[Math.max(0, activeIdx)];
    const effRot = activePage ? effectiveRotation(activePage) : 0;
    const quarter = effRot === 90 || effRot === 270;
    const dispW = activePage ? (quarter ? activePage.heightPt : activePage.widthPt) : 0;
    const dispH = activePage ? (quarter ? activePage.widthPt : activePage.heightPt) : 0;

    // Section 1: Selected Page Metadata
    const secPage = document.createElement('section');
    secPage.className = 'wb-prop-section';
    const h1 = document.createElement('h3');
    h1.className = 'wb-prop-heading';
    h1.textContent = t('wb.prop.selection');

    const dl = document.createElement('dl');
    dl.className = 'wb-prop-grid';
    const addRow = (k: string, v: string) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      dl.append(dt, dd);
    };

    addRow(
      t('wb.prop.selection'),
      selectedIds.size > 1
        ? t('wb.prop.selectedCount', { count: selectedIds.size })
        : t('wb.prop.pageOf', { current: Math.max(1, activeIdx + 1), total: count })
    );
    if (activePage) {
      addRow(
        t('wb.prop.source'),
        activePage.isBlank
          ? t('wb.blankPage')
          : `${activePage.docName} (#${activePage.sourcePageIndex + 1})`
      );
      const mmW = ((dispW * 25.4) / 72).toFixed(0);
      const mmH = ((dispH * 25.4) / 72).toFixed(0);
      addRow(t('wb.prop.dimensions'), `${Math.round(dispW)}×${Math.round(dispH)} pt (${mmW}×${mmH} mm)`);
      addRow(t('wb.prop.orientation'), dispW > dispH ? t('wb.prop.landscape') : t('wb.prop.portrait'));
      addRow(t('wb.prop.rotation'), `${effRot}°`);
    }
    secPage.append(h1, dl);

    // Section 2: Quick Page Actions
    const secAct = document.createElement('section');
    secAct.className = 'wb-prop-section';
    const h2 = document.createElement('h3');
    h2.className = 'wb-prop-heading';
    h2.textContent = t('wb.prop.actions');

    const actGrid = document.createElement('div');
    actGrid.className = 'wb-prop-actions-grid';

    const makeInspBtn = (label: string, disabled: boolean, onClick: () => void, extra = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `wb-btn ${extra}`.trim();
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };

    const hasSel = selectedIds.size > 0;
    const canDel = hasSel && count > 1 && selectedIds.size < count;
    const canMoveUp = Boolean(activePage && activeIdx > 0);
    const canMoveDown = Boolean(activePage && activeIdx >= 0 && activeIdx < count - 1);

    actGrid.append(
      makeInspBtn(t('wb.rotateLeft'), !hasSel, () => rotLeftBtn.click()),
      makeInspBtn(t('wb.rotateRight'), !hasSel, () => rotRightBtn.click()),
      makeInspBtn('↑ ' + t('wb.reorderPages').split(' ')[0], !canMoveUp, () => {
        if (activePage) {
          applyState(
            movePageByStep(history.current, activePage.id, -1),
            t('wb.movedPage', { from: activeIdx + 1, to: activeIdx })
          );
        }
      }),
      makeInspBtn('↓ ' + t('wb.reorderPages').split(' ')[0], !canMoveDown, () => {
        if (activePage) {
          applyState(
            movePageByStep(history.current, activePage.id, 1),
            t('wb.movedPage', { from: activeIdx + 1, to: activeIdx + 2 })
          );
        }
      }),
      makeInspBtn(t('wb.duplicate'), !hasSel, () => dupBtn.click()),
      makeInspBtn(t('wb.insertBlank'), false, () => blankBtn.click()),
      makeInspBtn(t('wb.delete'), !canDel, handleDeleteSelection, 'wb-btn-danger')
    );
    secAct.append(h2, actGrid);

    // Section 3: Document Summary & Export Note
    const secDoc = document.createElement('section');
    secDoc.className = 'wb-prop-section';
    const h3 = document.createElement('h3');
    h3.className = 'wb-prop-heading';
    h3.textContent = t('wb.prop.docSummary');

    const docDl = document.createElement('dl');
    docDl.className = 'wb-prop-grid';
    const addDocRow = (k: string, v: string) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      docDl.append(dt, dd);
    };
    addDocRow(t('wb.pagesPanel'), String(count));
    addDocRow(t('wb.prop.source'), String(docs.size));
    const note = document.createElement('p');
    note.className = 'wb-prop-note';
    note.textContent = t('wb.exportLimitations');

    secDoc.append(h3, docDl, note);
    inspectorBody.append(secPage, secAct, secDoc);
  }

  function updateToolbarAndStatus(): void {
    const state = history.current;
    const count = state.pages.length;
    const hasPages = count > 0;
    const hasSel = selectedIds.size > 0;

    undoBtn.disabled = !history.canUndo;
    redoBtn.disabled = !history.canRedo;
    exportBtn.disabled = !hasPages;
    rotLeftBtn.disabled = !hasSel;
    rotRightBtn.disabled = !hasSel;
    dupBtn.disabled = !hasSel;
    deleteBtn.disabled = !hasSel || count <= 1 || selectedIds.size >= count;
    blankBtn.disabled = false;
    zoomOutBtn.disabled = !hasPages;
    zoomInBtn.disabled = !hasPages;
    fitWidthBtn.disabled = !hasPages;
    fitPageBtn.disabled = !hasPages;

    fitWidthBtn.setAttribute('aria-pressed', String(fitMode === 'width'));
    fitPageBtn.setAttribute('aria-pressed', String(fitMode === 'page'));
    togglePanelBtn.setAttribute('aria-pressed', String(!pagesCollapsed));
    togglePanelBtn.setAttribute('aria-expanded', String(!pagesCollapsed));
    toggleInspectorBtn.setAttribute('aria-pressed', String(!inspectorCollapsed));
    toggleInspectorBtn.setAttribute('aria-expanded', String(!inspectorCollapsed));

    pagesPanel.classList.toggle('is-collapsed', pagesCollapsed);
    inspectorPanel.classList.toggle('is-collapsed', inspectorCollapsed);

    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const anyDrawerOpen = (w <= 820 && !pagesCollapsed) || (w <= 1080 && !inspectorCollapsed);
    drawerScrim.classList.toggle('is-open', anyDrawerOpen);

    pagesCountBadge.textContent = String(count);

    const diffCount = Math.abs(state.changeCount - savedChangeCount);
    statusChanges.textContent =
      diffCount === 0 ? t('wb.noChanges') : t('wb.changesCount', { count: diffCount });

    const activeIdx = currentId ? state.pages.findIndex(p => p.id === currentId) : -1;
    statusSelection.textContent =
      count > 0 && activeIdx >= 0
        ? `${t('wb.prop.pageOf', { current: activeIdx + 1, total: count })} · ${t('wb.prop.selectedCount', { count: selectedIds.size })}`
        : '';

    statusPages.textContent = t('wb.pagesCount', { count });
    statusZoom.textContent =
      fitMode === 'width'
        ? t('wb.fitWidth')
        : fitMode === 'page'
          ? t('wb.fitPage')
          : `${Math.round(zoom * 100)}%`;

    if (showExportNote && lastExportedBlob) {
      exportNoteBar.hidden = false;
      exportNoteBar.innerHTML = '';
      const noteText = document.createElement('span');
      noteText.textContent = `${t('wb.exportVerified', { count })} (${formatBytes(lastExportedBlob.size)}). ${t('wb.exportLimitations')}`;
      const noteActions = document.createElement('div');
      noteActions.className = 'wb-export-note-actions';
      if (host.onStageOutput) {
        const stageBtn = document.createElement('button');
        stageBtn.type = 'button';
        stageBtn.className = 'wb-btn';
        stageBtn.textContent = t('panel.useInWorkspace');
        stageBtn.dataset.wbStageOutput = '';
        stageBtn.addEventListener('click', () => {
          if (!lastExportedBlob) return;
          const file = new File([lastExportedBlob], 'organized.pdf', { type: 'application/pdf' });
          host.onStageOutput?.(file);
          host.announce(t('wb.stagedAnnounce'));
        });
        noteActions.appendChild(stageBtn);
      }
      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'wb-btn';
      dismissBtn.textContent = t('wb.dismiss');
      dismissBtn.addEventListener('click', () => {
        showExportNote = false;
        updateToolbarAndStatus();
      });
      noteActions.appendChild(dismissBtn);
      exportNoteBar.append(noteText, noteActions);
    } else {
      exportNoteBar.hidden = true;
    }

    renderInspector();
  }

  function applyState(next: OrganizerState | null, announceMsg?: string, focusPageId?: string): void {
    if (!next) return;
    history.push(next);
    const validIds = new Set(next.pages.map(p => p.id));
    selectedIds = new Set([...selectedIds].filter(id => validIds.has(id)));
    if (selectedIds.size === 0 && next.pages.length > 0) {
      const fallback = next.pages[Math.min(lastClickedIndex, next.pages.length - 1)];
      selectedIds.add(fallback.id);
      currentId = fallback.id;
    } else if (currentId && !validIds.has(currentId)) {
      currentId = [...selectedIds][0] ?? next.pages[0]?.id ?? null;
    }
    syncDirty();
    renderWorkspace();
    if (announceMsg) host.announce(announceMsg);
    if (focusPageId) {
      const target = pagesList.querySelector<HTMLElement>(`[data-page-id="${focusPageId}"]`);
      target?.focus();
    }
  }

  function selectAllPages(): void {
    const pages = history.current.pages;
    if (pages.length === 0) return;
    selectedIds = new Set(pages.map(p => p.id));
    currentId = pages[0].id;
    updateSelectionClasses();
    updateToolbarAndStatus();
  }

  function clearSelection(): void {
    selectedIds.clear();
    updateSelectionClasses();
    updateToolbarAndStatus();
  }

  function selectSingleOrRange(index: number, event?: MouseEvent | KeyboardEvent): void {
    const pages = history.current.pages;
    const page = pages[index];
    if (!page) return;
    const isMeta = Boolean(event && ('ctrlKey' in event ? event.ctrlKey || event.metaKey : false));
    const isShift = Boolean(event && event.shiftKey);

    if (isShift && pages.length > 0) {
      const start = Math.min(lastClickedIndex, index);
      const end = Math.max(lastClickedIndex, index);
      selectedIds = new Set(pages.slice(start, end + 1).map(p => p.id));
    } else if (isMeta) {
      if (selectedIds.has(page.id) && selectedIds.size > 1) {
        selectedIds.delete(page.id);
      } else {
        selectedIds.add(page.id);
      }
      lastClickedIndex = index;
    } else {
      selectedIds = new Set([page.id]);
      lastClickedIndex = index;
    }
    currentId = page.id;
    updateSelectionClasses();
    updateToolbarAndStatus();
  }

  function updateSelectionClasses(): void {
    pagesList.querySelectorAll<HTMLElement>('.wb-page-card').forEach(card => {
      const id = card.dataset.pageId || '';
      const sel = selectedIds.has(id);
      card.classList.toggle('is-selected', sel);
      card.classList.toggle('is-current', id === currentId);
      card.setAttribute('aria-selected', String(sel));
      card.tabIndex = id === currentId ? 0 : -1;
    });
    canvasArea.querySelectorAll<HTMLElement>('.wb-canvas-frame').forEach(frame => {
      const id = frame.dataset.pageId || '';
      frame.classList.toggle('is-selected', selectedIds.has(id));
    });
  }

  function renderWorkspace(): void {
    resetObservers();
    const pages = history.current.pages;
    pagesList.innerHTML = '';
    canvasArea.innerHTML = '';

    if (errorMessage) {
      const banner = document.createElement('div');
      banner.className = 'wb-error-banner';
      banner.setAttribute('role', 'alert');
      banner.dataset.wbError = '';
      const p = document.createElement('p');
      p.style.margin = '0';
      p.textContent = errorMessage;
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'wb-btn wb-btn-primary';
      retryBtn.textContent = t('wb.choosePdf');
      retryBtn.addEventListener('click', () => openFilePicker('open'));
      banner.append(p, retryBtn);
      canvasArea.appendChild(banner);
      updateToolbarAndStatus();
      return;
    }

    if (pages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'wb-empty-state';
      empty.dataset.wbEmpty = '';
      const msg = document.createElement('p');
      msg.style.margin = '0';
      msg.textContent = t('wb.emptyPrompt');
      const chooseBtn = document.createElement('button');
      chooseBtn.type = 'button';
      chooseBtn.className = 'wb-btn wb-btn-primary';
      chooseBtn.textContent = t('wb.choosePdf');
      chooseBtn.dataset.wbChoosePdf = '';
      chooseBtn.addEventListener('click', () => openFilePicker('open'));
      const blankStartBtn = document.createElement('button');
      blankStartBtn.type = 'button';
      blankStartBtn.className = 'wb-btn';
      blankStartBtn.textContent = t('wb.insertBlank');
      blankStartBtn.addEventListener('click', () => {
        const res = insertBlankPageAfter(history.current, -1);
        if (res.next && res.newPage) {
          selectedIds = new Set([res.newPage.id]);
          currentId = res.newPage.id;
          applyState(res.next, t('wb.insertedBlank'));
        }
      });
      empty.append(msg, chooseBtn, blankStartBtn);
      canvasArea.appendChild(empty);
      updateToolbarAndStatus();
      return;
    }

    if (!currentId || !pages.some(p => p.id === currentId)) {
      currentId = pages[0].id;
      if (selectedIds.size === 0) selectedIds.add(currentId);
    }

    let dragSrcIndex: number | null = null;
    const signal = activeRenderAbort.signal;

    const hasIO = typeof IntersectionObserver !== 'undefined';
    thumbObserver = hasIO
      ? new IntersectionObserver(
          entries => {
            for (const entry of entries) {
              const box = entry.target as HTMLElement;
              const page = pages.find(p => p.id === box.dataset.pageId);
              if (!page) continue;
              if (entry.isIntersecting) {
                void renderPageIntoFrame(page, box, 148, true, signal);
              }
            }
          },
          { root: pagesList, rootMargin: '150px' }
        )
      : null;

    mainObserver = hasIO
      ? new IntersectionObserver(
          entries => {
            for (const entry of entries) {
              const frame = entry.target as HTMLElement;
              const page = pages.find(p => p.id === frame.dataset.pageId);
              if (!page) continue;
              if (entry.isIntersecting) {
                const sc = computeEffectiveScale(page);
                const quarter = effectiveRotation(page) === 90 || effectiveRotation(page) === 270;
                const w = (quarter ? page.heightPt : page.widthPt) * sc;
                void renderPageIntoFrame(page, frame, w, false, signal);
              } else {
                const c = frame.querySelector('canvas');
                if (c) {
                  c.width = 0;
                  c.height = 0;
                  c.remove();
                }
              }
            }
          },
          { root: canvasArea, rootMargin: '300px' }
        )
      : null;

    pages.forEach((page, idx) => {
      // 1. Thumbnail Card
      const card = document.createElement('div');
      card.className = 'wb-page-card';
      card.setAttribute('role', 'option');
      card.dataset.pageId = page.id;
      card.dataset.pageIndex = String(idx);
      card.draggable = true;
      const isSel = selectedIds.has(page.id);
      card.classList.toggle('is-selected', isSel);
      card.classList.toggle('is-current', page.id === currentId);
      card.setAttribute('aria-selected', String(isSel));
      card.tabIndex = page.id === currentId ? 0 : -1;

      const thumbBox = document.createElement('div');
      thumbBox.className = 'wb-thumb-box';
      thumbBox.dataset.pageId = page.id;
      if (page.isBlank) {
        const lbl = document.createElement('span');
        lbl.className = 'wb-blank-label';
        lbl.textContent = t('wb.blankPage');
        thumbBox.appendChild(lbl);
      } else {
        thumbBox.textContent = t('wb.rendering');
      }

      const meta = document.createElement('div');
      meta.className = 'wb-card-meta';
      const label = document.createElement('span');
      const effRot = effectiveRotation(page);
      label.textContent = `${t('wb.pageLabel', { num: idx + 1 })}${effRot ? ` · ${effRot}°` : ''}`;
      meta.appendChild(label);

      const actions = document.createElement('div');
      actions.className = 'wb-card-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'wb-icon-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = idx === 0;
      upBtn.setAttribute('aria-label', t('wb.moveUp', { num: idx + 1 }));
      upBtn.dataset.wbMoveUp = '';
      upBtn.addEventListener('click', e => {
        e.stopPropagation();
        applyState(
          movePageByStep(history.current, page.id, -1),
          t('wb.movedPage', { from: idx + 1, to: idx }),
          page.id
        );
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'wb-icon-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = idx === pages.length - 1;
      downBtn.setAttribute('aria-label', t('wb.moveDown', { num: idx + 1 }));
      downBtn.dataset.wbMoveDown = '';
      downBtn.addEventListener('click', e => {
        e.stopPropagation();
        applyState(
          movePageByStep(history.current, page.id, 1),
          t('wb.movedPage', { from: idx + 1, to: idx + 2 }),
          page.id
        );
      });

      const cardRotBtn = document.createElement('button');
      cardRotBtn.type = 'button';
      cardRotBtn.className = 'wb-icon-btn';
      cardRotBtn.textContent = '↻';
      cardRotBtn.setAttribute('aria-label', t('wb.rotatePage', { num: idx + 1 }));
      cardRotBtn.addEventListener('click', e => {
        e.stopPropagation();
        applyState(
          rotateSelectedPages(history.current, new Set([page.id]), 90),
          t('wb.rotatedPages', { count: 1 }),
          page.id
        );
      });

      const cardDelBtn = document.createElement('button');
      cardDelBtn.type = 'button';
      cardDelBtn.className = 'wb-icon-btn';
      cardDelBtn.textContent = '×';
      cardDelBtn.disabled = pages.length <= 1;
      cardDelBtn.setAttribute('aria-label', t('wb.deletePage', { num: idx + 1 }));
      cardDelBtn.addEventListener('click', e => {
        e.stopPropagation();
        const res = deleteSelectedPages(history.current, new Set([page.id]));
        if (res.blockedDeleteAll) {
          host.announce(t('wb.cannotDeleteAll'));
          return;
        }
        applyState(res.next, t('wb.deletedPages', { count: 1 }));
      });

      actions.append(upBtn, downBtn, cardRotBtn, cardDelBtn);
      card.append(thumbBox, meta, actions);
      pagesList.appendChild(card);

      card.addEventListener('click', e => {
        selectSingleOrRange(idx, e);
        const canvasFrame = canvasArea.querySelector<HTMLElement>(`[data-canvas-page-id="${page.id}"]`);
        canvasFrame?.scrollIntoView({ block: 'nearest' });
      });

      card.addEventListener('keydown', e => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          const delta = e.key === 'ArrowUp' ? -1 : 1;
          const targetNum = idx + 1 + delta;
          if (targetNum >= 1 && targetNum <= pages.length) {
            applyState(
              movePageByStep(history.current, page.id, delta),
              t('wb.movedPage', { from: idx + 1, to: targetNum }),
              page.id
            );
          }
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          let nextIdx = idx;
          if (e.key === 'ArrowDown') nextIdx = Math.min(pages.length - 1, idx + 1);
          else if (e.key === 'ArrowUp') nextIdx = Math.max(0, idx - 1);
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = pages.length - 1;
          selectSingleOrRange(nextIdx, e);
          const nextEl = pagesList.querySelector<HTMLElement>(`[data-page-id="${pages[nextIdx].id}"]`);
          nextEl?.focus();
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          handleDeleteSelection();
        }
      });

      card.addEventListener('dragstart', e => {
        dragSrcIndex = idx;
        card.classList.add('is-dragging');
        e.dataTransfer?.setData('text/plain', String(idx));
      });
      card.addEventListener('dragend', () => {
        dragSrcIndex = null;
        card.classList.remove('is-dragging');
      });
      card.addEventListener('dragover', e => e.preventDefault());
      card.addEventListener('drop', e => {
        e.preventDefault();
        const from = dragSrcIndex ?? Number(e.dataTransfer?.getData('text/plain'));
        if (Number.isFinite(from) && from !== idx) {
          applyState(
            reorderPageByIndex(history.current, from, idx),
            t('wb.movedPage', { from: from + 1, to: idx + 1 }),
            pages[from]?.id
          );
        }
      });

      if (!page.isBlank) {
        if (thumbObserver) thumbObserver.observe(thumbBox);
        else void renderPageIntoFrame(page, thumbBox, 148, true, signal);
      }

      // 2. Main Canvas Page
      const sc = computeEffectiveScale(page);
      const quarter = effRot === 90 || effRot === 270;
      const frameW = Math.round((quarter ? page.heightPt : page.widthPt) * sc);
      const frameH = Math.round((quarter ? page.widthPt : page.heightPt) * sc);

      const pageWrap = document.createElement('div');
      pageWrap.className = 'wb-canvas-page';
      pageWrap.dataset.canvasPageId = page.id;

      const frame = document.createElement('div');
      frame.className = `wb-canvas-frame${isSel ? ' is-selected' : ''}`;
      frame.dataset.pageId = page.id;
      frame.style.width = `${frameW}px`;
      frame.style.minHeight = `${frameH}px`;

      if (page.isBlank) {
        const blankTxt = document.createElement('span');
        blankTxt.className = 'wb-blank-label';
        blankTxt.textContent = t('wb.blankPage');
        frame.appendChild(blankTxt);
      } else {
        frame.textContent = t('wb.rendering');
      }

      frame.addEventListener('click', e => {
        selectSingleOrRange(idx, e);
      });

      const caption = document.createElement('div');
      caption.className = 'wb-canvas-caption';
      caption.textContent = `${t('wb.pageLabel', { num: idx + 1 })} · ${page.isBlank ? t('wb.blankPage') : page.docName}`;

      pageWrap.append(frame, caption);
      canvasArea.appendChild(pageWrap);

      if (!page.isBlank) {
        if (mainObserver) mainObserver.observe(frame);
        else void renderPageIntoFrame(page, frame, frameW, false, signal);
      }
    });

    updateToolbarAndStatus();
  }

  function handleDeleteSelection(): void {
    const res = deleteSelectedPages(history.current, selectedIds);
    if (res.blockedDeleteAll) {
      host.announce(t('wb.cannotDeleteAll'));
      return;
    }
    if (res.next) {
      applyState(res.next, t('wb.deletedPages', { count: selectedIds.size }));
    }
  }

  async function ingestPdfFiles(incoming: File[], mode: 'open' | 'insert'): Promise<void> {
    if (incoming.length === 0) return;
    errorMessage = null;
    try {
      if (mode === 'open') {
        for (const h of previewHandles.values()) void h.destroy();
        previewHandles.clear();
        docs.clear();
      }
      const addedPages: OrganizerPage[] = [];
      for (const file of incoming) {
        const docId = `doc-${docSeq++}`;
        const loaded = await loadPdfDocumentIntoModel(file, docId);
        if (destroyed) return;
        docs.set(docId, loaded.sourceDoc);
        addedPages.push(...loaded.pages);
      }

      if (mode === 'open') {
        const initial = createInitialOrganizerState(addedPages);
        history.reset(initial);
        savedChangeCount = 0;
        selectedIds = addedPages[0] ? new Set([addedPages[0].id]) : new Set();
        currentId = addedPages[0]?.id ?? null;
        syncDirty();
        renderWorkspace();
        host.announce(t('wb.pagesCount', { count: addedPages.length }));
      } else {
        const afterIdx = currentId
          ? history.current.pages.findIndex(p => p.id === currentId)
          : history.current.pages.length - 1;
        const res = insertDocPagesAfter(history.current, addedPages, afterIdx);
        if (res.hitPageLimit) {
          errorMessage = t('wb.pageLimitExceeded');
          renderWorkspace();
          return;
        }
        if (res.next) {
          applyState(res.next, t('wb.insertedPages', { count: addedPages.length }));
        }
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : t('panel.failed');
      renderWorkspace();
      host.announce(errorMessage);
    }
  }

  function showShortcutsDialog(): void {
    if (shortcutsDialog) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const backdrop = document.createElement('div');
    backdrop.className = 'wb-subdialog-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'wb-shortcuts-title');

    const dlg = document.createElement('div');
    dlg.className = 'wb-subdialog';
    const h = document.createElement('h3');
    h.id = 'wb-shortcuts-title';
    h.textContent = t('wb.shortcuts');

    const ul = document.createElement('ul');
    ul.className = 'wb-shortcuts-list';
    const items: Array<[string, string]> = [
      [t('wb.undo'), 'Ctrl/⌘ + Z'],
      [t('wb.redo'), 'Ctrl/⌘ + Shift + Z'],
      [t('wb.reorderPages'), 'Alt + ↑ / ↓'],
      [t('wb.delete'), 'Delete'],
      [t('wb.close'), 'Esc']
    ];
    for (const [labelText, keys] of items) {
      const li = document.createElement('li');
      const s = document.createElement('span');
      s.textContent = labelText;
      const k = document.createElement('kbd');
      k.textContent = keys;
      li.append(s, k);
      ul.appendChild(li);
    }

    const note = document.createElement('p');
    note.className = 'wb-prop-note';
    note.textContent = `${t('wb.localBadge')}. ${t('wb.exportLimitations')}`;

    const actions = document.createElement('div');
    actions.className = 'wb-subdialog-actions';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'wb-btn wb-btn-primary';
    okBtn.textContent = t('wb.close');

    const dismiss = () => {
      backdrop.remove();
      shortcutsDialog = null;
      if (prev?.isConnected) prev.focus();
    };
    okBtn.addEventListener('click', dismiss);
    backdrop.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      trapModalFocus(dlg, e);
    });

    actions.appendChild(okBtn);
    dlg.append(h, ul, note, actions);
    backdrop.appendChild(dlg);
    container.appendChild(backdrop);
    shortcutsDialog = backdrop;
    okBtn.focus();
  }

  // Event bindings
  const onDocClick = () => closeAllMenus();
  container.addEventListener('click', onDocClick);

  drawerScrim.addEventListener('click', () => {
    const w = window.innerWidth;
    if (w <= 820) pagesCollapsed = true;
    if (w <= 1080) inspectorCollapsed = true;
    updateToolbarAndStatus();
  });

  const onResize = () => {
    if (window.innerWidth <= 820 && !pagesCollapsed) {
      pagesCollapsed = true;
    }
    if (window.innerWidth <= 1080 && !inspectorCollapsed) {
      inspectorCollapsed = true;
    }
    updateToolbarAndStatus();
  };
  window.addEventListener('resize', onResize);

  closeBtn.addEventListener('click', () => host.requestClose());
  helpBtn.addEventListener('click', showShortcutsDialog);
  togglePanelBtn.addEventListener('click', () => {
    pagesCollapsed = !pagesCollapsed;
    updateToolbarAndStatus();
  });
  toggleInspectorBtn.addEventListener('click', () => {
    inspectorCollapsed = !inspectorCollapsed;
    updateToolbarAndStatus();
  });

  undoBtn.addEventListener('click', () => {
    const prev = history.undo();
    if (prev) {
      syncDirty();
      renderWorkspace();
      host.announce(t('wb.undid'));
    }
  });
  redoBtn.addEventListener('click', () => {
    const next = history.redo();
    if (next) {
      syncDirty();
      renderWorkspace();
      host.announce(t('wb.redid'));
    }
  });

  zoomOutBtn.addEventListener('click', () => {
    fitMode = 'custom';
    const lower = [...ZOOM_STEPS].reverse().find(z => z < zoom - 0.01);
    zoom = lower ?? ZOOM_STEPS[0];
    renderWorkspace();
  });
  zoomInBtn.addEventListener('click', () => {
    fitMode = 'custom';
    const higher = ZOOM_STEPS.find(z => z > zoom + 0.01);
    zoom = higher ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    renderWorkspace();
  });
  fitWidthBtn.addEventListener('click', () => {
    fitMode = 'width';
    renderWorkspace();
  });
  fitPageBtn.addEventListener('click', () => {
    fitMode = 'page';
    renderWorkspace();
  });

  rotLeftBtn.addEventListener('click', () => {
    applyState(
      rotateSelectedPages(history.current, selectedIds, -90),
      t('wb.rotatedPages', { count: selectedIds.size })
    );
  });
  rotRightBtn.addEventListener('click', () => {
    applyState(
      rotateSelectedPages(history.current, selectedIds, 90),
      t('wb.rotatedPages', { count: selectedIds.size })
    );
  });
  dupBtn.addEventListener('click', () => {
    const res = duplicateSelectedPages(history.current, selectedIds);
    if (res.hitPageLimit) {
      host.announce(t('wb.pageLimitExceeded'));
      return;
    }
    if (res.next) {
      applyState(res.next, t('wb.duplicatedPages', { count: res.newIds.length }));
    }
  });
  blankBtn.addEventListener('click', () => {
    const idx = currentId
      ? history.current.pages.findIndex(p => p.id === currentId)
      : history.current.pages.length - 1;
    const res = insertBlankPageAfter(history.current, idx);
    if (res.hitPageLimit) {
      host.announce(t('wb.pageLimitExceeded'));
      return;
    }
    if (res.next && res.newPage) {
      selectedIds = new Set([res.newPage.id]);
      currentId = res.newPage.id;
      applyState(res.next, t('wb.insertedBlank'));
    }
  });
  insertPdfBtn.addEventListener('click', () => openFilePicker('insert'));
  deleteBtn.addEventListener('click', handleDeleteSelection);

  fileInput.addEventListener('change', () => {
    const picked = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    if (picked.length > 0) void ingestPdfFiles(picked, fileInputMode);
  });

  exportBtn.addEventListener('click', async () => {
    if (history.current.pages.length === 0) return;
    exportBtn.disabled = true;
    host.setDialogBusy(true);
    try {
      const result = await exportOrganizedPdf(history.current.pages, docs);
      if (destroyed) return;
      lastExportedBlob = result.blob;
      showExportNote = true;
      savedChangeCount = history.current.changeCount;
      syncDirty();
      host.onExport({ name: 'organized.pdf', blob: result.blob });
      updateToolbarAndStatus();
      host.announce(t('wb.exportVerified', { count: result.pageCount }));
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : t('panel.failed');
      renderWorkspace();
      host.announce(errorMessage);
    } finally {
      host.setDialogBusy(false);
      exportBtn.disabled = history.current.pages.length === 0;
    }
  });

  const onWorkbenchKeyDown = (e: KeyboardEvent) => {
    if (openMenuName && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAllMenus();
      return;
    }
    if (shortcutsDialog) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoBtn.click();
    } else if (mod && ((e.shiftKey && e.key.toLowerCase() === 'z') || e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      redoBtn.click();
    }
  };
  container.addEventListener('keydown', onWorkbenchKeyDown);

  // Initial load
  if (host.initialFiles.length > 0) {
    await ingestPdfFiles(host.initialFiles, 'open');
  } else {
    renderWorkspace();
  }

  closeBtn.focus();

  return {
    destroy() {
      destroyed = true;
      resetObservers();
      window.removeEventListener('resize', onResize);
      container.removeEventListener('click', onDocClick);
      container.removeEventListener('keydown', onWorkbenchKeyDown);
      shortcutsDialog?.remove();
      for (const handle of previewHandles.values()) {
        void handle.destroy();
      }
      previewHandles.clear();
      container.querySelectorAll('canvas').forEach(c => {
        c.width = 0;
        c.height = 0;
        c.remove();
      });
      container.innerHTML = '';
    }
  };
}
