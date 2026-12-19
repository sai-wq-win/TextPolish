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
  let fitMode: 'custom' | 'width' | 'page' = 'width';
  let panelCollapsed = typeof window !== 'undefined' && window.innerWidth <= 820;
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

  // Header
  const header = document.createElement('header');
  header.className = 'wb-header';

  const headerStart = document.createElement('div');
  headerStart.className = 'wb-header-start';
  const titleEl = document.createElement('h2');
  titleEl.className = 'wb-title';
  titleEl.textContent = getToolName(host.tool.id, host.tool.name);
  const privacyBadge = document.createElement('span');
  privacyBadge.className = 'wb-privacy-badge';
  privacyBadge.textContent = t('wb.localBadge');
  headerStart.append(titleEl, privacyBadge);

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

  // Toolbar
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

  toolbar.append(
    togglePanelBtn,
    makeSep(),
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
    deleteBtn
  );

  // Body
  const body = document.createElement('div');
  body.className = 'wb-body';

  const pagesPanel = document.createElement('aside');
  pagesPanel.className = `wb-pages-panel${panelCollapsed ? ' is-collapsed' : ''}`;
  pagesPanel.setAttribute('aria-label', t('wb.pagesPanel'));

  const pagesHead = document.createElement('div');
  pagesHead.className = 'wb-pages-head';
  const pagesHeadTitle = document.createElement('span');
  pagesHeadTitle.textContent = t('wb.pagesPanel');
  const pagesCountBadge = document.createElement('span');
  pagesHead.append(pagesHeadTitle, pagesCountBadge);

  const pagesList = document.createElement('div');
  pagesList.className = 'wb-pages-list';
  pagesList.setAttribute('role', 'listbox');
  pagesList.setAttribute('aria-multiselectable', 'true');
  pagesList.setAttribute('aria-label', t('wb.pagesPanel'));
  pagesPanel.append(pagesHead, pagesList);

  const canvasArea = document.createElement('div');
  canvasArea.className = 'wb-canvas-area';
  canvasArea.setAttribute('tabindex', '0');
  canvasArea.setAttribute('aria-label', t('wb.canvasLabel'));

  body.append(pagesPanel, canvasArea);

  // Export notice / stage output bar
  const exportNoteBar = document.createElement('div');
  exportNoteBar.className = 'wb-export-note';
  exportNoteBar.hidden = true;

  // Status bar
  const statusBar = document.createElement('footer');
  statusBar.className = 'wb-status-bar';
  const statusChanges = document.createElement('span');
  statusChanges.dataset.wbStatusChanges = '';
  const statusPages = document.createElement('span');
  statusPages.dataset.wbStatusPages = '';
  const statusZoom = document.createElement('span');
  statusZoom.dataset.wbStatusZoom = '';
  statusBar.append(statusChanges, statusPages, statusZoom);

  // Hidden file inputs (initial open vs insert)
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.pdf,application/pdf';
  fileInput.multiple = true;
  fileInput.hidden = true;
  fileInput.dataset.wbFileInput = '';
  let fileInputMode: 'open' | 'insert' = 'open';

  container.append(header, toolbar, body, exportNoteBar, statusBar, fileInput);

  // Helpers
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
      const availW = Math.max(240, canvasArea.clientWidth - 48);
      return Math.max(0.25, Math.min(2.2, availW / baseW));
    }
    if (fitMode === 'page') {
      const availW = Math.max(240, canvasArea.clientWidth - 48);
      const availH = Math.max(260, canvasArea.clientHeight - 64);
      return Math.max(0.25, Math.min(2.2, Math.min(availW / baseW, availH / baseH)));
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
    togglePanelBtn.setAttribute('aria-expanded', String(!panelCollapsed));
    pagesPanel.classList.toggle('is-collapsed', panelCollapsed);

    pagesCountBadge.textContent = String(count);

    const diffCount = Math.abs(state.changeCount - savedChangeCount);
    statusChanges.textContent =
      diffCount === 0 ? t('wb.noChanges') : t('wb.changesCount', { count: diffCount });
    statusPages.textContent = t('wb.pagesCount', { count });
    const shownZoom =
      fitMode === 'width'
        ? t('wb.fitWidth')
        : fitMode === 'page'
          ? t('wb.fitPage')
          : `${Math.round(zoom * 100)}%`;
    statusZoom.textContent = shownZoom;

    if (showExportNote && lastExportedBlob) {
      exportNoteBar.hidden = false;
      exportNoteBar.innerHTML = '';
      const noteText = document.createElement('span');
      noteText.textContent = `${t('wb.exportVerified', { count })} (${formatBytes(lastExportedBlob.size)}). ${t('wb.exportLimitations')}`;
      exportNoteBar.appendChild(noteText);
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
        exportNoteBar.appendChild(stageBtn);
      }
    } else {
      exportNoteBar.hidden = true;
    }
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
      retryBtn.addEventListener('click', () => {
        fileInputMode = 'open';
        fileInput.click();
      });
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
      chooseBtn.addEventListener('click', () => {
        fileInputMode = 'open';
        fileInput.click();
      });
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
              const pageId = box.dataset.pageId;
              const page = pages.find(p => p.id === pageId);
              if (!page) continue;
              if (entry.isIntersecting) {
                void renderPageIntoFrame(page, box, 160, true, signal);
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
              const pageId = frame.dataset.pageId;
              const page = pages.find(p => p.id === pageId);
              if (!page) continue;
              if (entry.isIntersecting) {
                const sc = computeEffectiveScale(page);
                const quarter = effectiveRotation(page) === 90 || effectiveRotation(page) === 270;
                const w = (quarter ? page.heightPt : page.widthPt) * sc;
                void renderPageIntoFrame(page, frame, w, false, signal);
              } else {
                // Release offscreen canvas memory for large PDFs (e.g., 200+ pages)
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
      card.addEventListener('dragover', e => {
        e.preventDefault();
      });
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
        else void renderPageIntoFrame(page, thumbBox, 160, true, signal);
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
      const addedPages: OrganizerPage[] = [];
      for (const file of incoming) {
        const docId = `doc-${docSeq++}`;
        const loaded = await loadPdfDocumentIntoModel(file, docId);
        if (destroyed) return;
        docs.set(docId, loaded.sourceDoc);
        addedPages.push(...loaded.pages);
      }

      if (mode === 'open' && history.current.pages.length === 0) {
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
    dlg.append(h, ul, actions);
    backdrop.appendChild(dlg);
    container.appendChild(backdrop);
    shortcutsDialog = backdrop;
    okBtn.focus();
  }

  // Event bindings
  closeBtn.addEventListener('click', () => host.requestClose());
  helpBtn.addEventListener('click', showShortcutsDialog);
  togglePanelBtn.addEventListener('click', () => {
    panelCollapsed = !panelCollapsed;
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
  insertPdfBtn.addEventListener('click', () => {
    fileInputMode = 'insert';
    fileInput.click();
  });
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
