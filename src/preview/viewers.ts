import { t, type MessageKey } from '../i18n';
import type { ToolResult } from '../tools/types';
import { extOf, formatBytes, readTextFromFile } from '../utils/format';
import { ZIP_PREVIEW_LIMITS, type ZipPreviewErrorCode, ZipPreviewError } from '../utils/zip-limits';
import { sanitizePreviewHtml } from '../utils/sanitize-preview-html';
import { getPreviewAdapter, resolveAdapterState } from './adapters';
import { openPdfPreviewDoc, type PdfPreviewHandle } from './pdf-renderer';
import type { OutputArtifactChoice, PreviewMode, PreviewTab } from './types';
import { collectInspectableOutputs } from './zip-inspector';

const LTR_HTML_PREVIEW_TOOLS = new Set([
  'text-diff',
  'regex-lab',
  'latex-escaper',
  'latex-table-generator',
  'code-minify',
  'bibtex-cleaner',
  'bibliography-converter',
  'duplicate-citation-finder',
  'title-case-brace-fixer',
  'page-range-fixer'
]);

/** Resolve text direction for sanitized HTML previews: LTR for code/diff tools, auto for prose. */
export function resolvePreviewHtmlDir(toolId: string): 'ltr' | 'auto' {
  return LTR_HTML_PREVIEW_TOOLS.has(toolId) ? 'ltr' : 'auto';
}

export interface CleanupHandle {
  destroy(): void;
}

export interface PdfNavigatorHandle extends CleanupHandle {
  goToPage(page: number): void;
  getViewState(): PdfNavigatorState;
  setViewState(state: PdfNavigatorState): void;
  getPageCount(): number;
}

export interface PdfNavigatorState {
  page: number;
  scale: number | 'fit';
  rotationDelta: number;
}

const MODE_LABEL_KEY: Record<PreviewMode, MessageKey> = {
  'paginated-pdf': 'preview.mode.paginatedPdf',
  'rich-document': 'preview.mode.richDocument',
  image: 'preview.mode.image',
  'before-after': 'preview.mode.beforeAfter',
  'structured-data': 'preview.mode.structuredData',
  metadata: 'preview.mode.metadata',
  'extracted-text': 'preview.mode.extractedText'
};

export interface PdfNavigatorOptions {
  compact?: boolean;
  onStateChange?: (state: PdfNavigatorState) => void;
  signal?: AbortSignal;
}

/**
 * Interactive multi-page PDF canvas viewer with lazy page rendering, zoom, fit-to-width,
 * viewer rotation, and lazy thumbnail rail.
 */
export function mountPdfNavigator(
  container: HTMLElement,
  source: Blob | Uint8Array,
  label: string,
  options: PdfNavigatorOptions = {}
): PdfNavigatorHandle {
  const abortController = new AbortController();
  let destroyed = false;
  let handle: PdfPreviewHandle | null = null;
  let currentPage = 1;
  let zoom: number | 'fit' = 'fit';
  let rotationDelta = 0;
  let showThumbnails = !options.compact;
  let thumbObserver: IntersectionObserver | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let resizeFrame = 0;
  let lastFitWidth = 0;
  let renderSequence = 0;

  const root = document.createElement('div');
  root.className = options.compact ? 'pdf-nav-shell is-compact' : 'pdf-nav-shell';

  const toolbar = document.createElement('div');
  toolbar.className = 'pdf-nav-toolbar';

  const pageGroup = document.createElement('div');
  pageGroup.className = 'pdf-nav-group';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'preview-tool-btn';
  prevBtn.textContent = '‹';
  prevBtn.setAttribute('aria-label', t('preview.prevPage'));

  const pageBadge = document.createElement('span');
  pageBadge.className = 'pdf-page-indicator';
  pageBadge.textContent = t('preview.loading');

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'preview-tool-btn';
  nextBtn.textContent = '›';
  nextBtn.setAttribute('aria-label', t('preview.nextPage'));

  pageGroup.append(prevBtn, pageBadge, nextBtn);

  const zoomGroup = document.createElement('div');
  zoomGroup.className = 'pdf-nav-group';

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'preview-tool-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.setAttribute('aria-label', t('preview.zoomOut'));

  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.className = 'preview-tool-btn is-active';
  fitBtn.textContent = t('preview.fitWidth');

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'preview-tool-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.setAttribute('aria-label', t('preview.zoomIn'));

  const rotLeftBtn = document.createElement('button');
  rotLeftBtn.type = 'button';
  rotLeftBtn.className = 'preview-tool-btn';
  rotLeftBtn.textContent = '↺';
  rotLeftBtn.setAttribute('aria-label', t('preview.rotateLeft'));
  rotLeftBtn.title = t('preview.rotateLeft');

  const rotRightBtn = document.createElement('button');
  rotRightBtn.type = 'button';
  rotRightBtn.className = 'preview-tool-btn';
  rotRightBtn.textContent = '↻';
  rotRightBtn.setAttribute('aria-label', t('preview.rotateRight'));
  rotRightBtn.title = t('preview.rotateRight');

  const thumbsBtn = document.createElement('button');
  thumbsBtn.type = 'button';
  thumbsBtn.className = showThumbnails ? 'preview-tool-btn is-active' : 'preview-tool-btn';
  thumbsBtn.textContent = t('preview.thumbs');

  zoomGroup.append(zoomOutBtn, fitBtn, zoomInBtn, rotLeftBtn, rotRightBtn);
  if (!options.compact) {
    zoomGroup.appendChild(thumbsBtn);
  }

  toolbar.append(pageGroup, zoomGroup);

  const stageWrap = document.createElement('div');
  stageWrap.className = 'pdf-stage-layout';

  const thumbRail = document.createElement('div');
  thumbRail.className = 'pdf-thumb-rail';
  thumbRail.hidden = !showThumbnails;

  const canvasViewport = document.createElement('div');
  canvasViewport.className = 'pdf-canvas-viewport';

  const statusOverlay = document.createElement('div');
  statusOverlay.className = 'pdf-status-note';
  statusOverlay.textContent = t('preview.loadingPdf');

  const canvas = document.createElement('canvas');
  canvas.className = 'pdf-page-canvas';
  canvas.setAttribute('aria-label', label);

  canvasViewport.append(statusOverlay, canvas);
  stageWrap.append(thumbRail, canvasViewport);
  root.append(toolbar, stageWrap);

  container.innerHTML = '';
  container.appendChild(root);

  function syncToolbar(): void {
    const total = handle?.numPages ?? 0;
    pageBadge.textContent = total > 0 ? t('preview.pageOf', { page: currentPage, total }) : t('preview.loading');
    prevBtn.disabled = total === 0 || currentPage <= 1;
    nextBtn.disabled = total === 0 || currentPage >= total;
    fitBtn.classList.toggle('is-active', zoom === 'fit');
    fitBtn.textContent = zoom === 'fit' ? t('preview.fitWidth') : `${Math.round(zoom * 100)}%`;
    thumbsBtn.classList.toggle('is-active', showThumbnails);
    thumbRail.hidden = !showThumbnails || total <= 1;

    thumbRail.querySelectorAll<HTMLButtonElement>('.pdf-thumb-btn').forEach(btn => {
      const active = Number(btn.dataset.pageNum) === currentPage;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
  }

  async function renderCurrentPage(): Promise<void> {
    if (!handle || destroyed || abortController.signal.aborted) return;
    const renderSequenceForRequest = ++renderSequence;
    syncToolbar();
    statusOverlay.hidden = false;
    statusOverlay.textContent = t('preview.renderingPage', { page: currentPage });

    const fitWidth =
      zoom === 'fit' ? Math.max(220, canvasViewport.clientWidth - 32) : undefined;
    if (fitWidth !== undefined) lastFitWidth = fitWidth;

    try {
      await handle.renderPage(currentPage, canvas, {
        scale: zoom === 'fit' ? undefined : zoom,
        fitWidth,
        rotationDelta,
        signal: abortController.signal
      });
      if (
        renderSequenceForRequest === renderSequence &&
        !destroyed &&
        !abortController.signal.aborted
      ) {
        statusOverlay.hidden = true;
      }
    } catch (err) {
      if (
        renderSequenceForRequest !== renderSequence ||
        destroyed ||
        abortController.signal.aborted
      ) {
        return;
      }
      statusOverlay.hidden = false;
      statusOverlay.textContent = err instanceof Error ? err.message : t('panel.failed');
    }
  }

  function handleResize(): void {
    if (zoom !== 'fit' || destroyed || !handle) return;
    const fitWidth = Math.max(220, canvasViewport.clientWidth - 32);
    if (Math.abs(fitWidth - lastFitWidth) < 1 || resizeFrame) return;
    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = 0;
      if (zoom === 'fit' && !destroyed) void renderCurrentPage();
    });
  }

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvasViewport);
  }
  window.addEventListener('resize', handleResize);

  function buildThumbnails(): void {
    if (!handle || options.compact || handle.numPages <= 1) {
      thumbRail.hidden = true;
      return;
    }

    thumbRail.innerHTML = '';
    thumbObserver?.disconnect();

    const renderedThumbs = new Set<number>();
    const total = handle.numPages;

    const renderThumb = async (pageNum: number, thumbCanvas: HTMLCanvasElement) => {
      if (renderedThumbs.has(pageNum) || destroyed || !handle || abortController.signal.aborted) return;
      renderedThumbs.add(pageNum);
      try {
        await handle.renderPage(pageNum, thumbCanvas, {
          scale: 0.22,
          signal: abortController.signal
        });
      } catch {
        // Ignore cancelled thumbnail render
      }
    };

    if (typeof IntersectionObserver !== 'undefined') {
      thumbObserver = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const btn = entry.target as HTMLButtonElement;
            const pageNum = Number(btn.dataset.pageNum);
            const c = btn.querySelector('canvas');
            if (c) void renderThumb(pageNum, c);
            thumbObserver?.unobserve(btn);
          }
        },
        { root: thumbRail, threshold: 0.05 }
      );
    }

    const cap = Math.min(total, 60);
    for (let p = 1; p <= cap; p++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = p === currentPage ? 'pdf-thumb-btn active' : 'pdf-thumb-btn';
      btn.dataset.pageNum = String(p);
      btn.setAttribute('aria-label', t('preview.goToPage', { page: p }));

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.className = 'pdf-thumb-canvas';
      const num = document.createElement('span');
      num.className = 'pdf-thumb-num';
      num.textContent = String(p);

      btn.append(thumbCanvas, num);
      btn.addEventListener('click', () => {
        currentPage = p;
        options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
        void renderCurrentPage();
      });
      thumbRail.appendChild(btn);

      if (p <= 4 || !thumbObserver) {
        if (p <= 8) void renderThumb(p, thumbCanvas);
      } else {
        thumbObserver.observe(btn);
      }
    }
  }

  prevBtn.addEventListener('click', () => {
    if (currentPage <= 1) return;
    currentPage -= 1;
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  nextBtn.addEventListener('click', () => {
    if (!handle || currentPage >= handle.numPages) return;
    currentPage += 1;
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  zoomOutBtn.addEventListener('click', () => {
    const base = zoom === 'fit' ? 1 : zoom;
    zoom = Math.max(0.4, Math.round((base - 0.1) * 10) / 10);
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  zoomInBtn.addEventListener('click', () => {
    const base = zoom === 'fit' ? 1 : zoom;
    zoom = Math.min(3, Math.round((base + 0.1) * 10) / 10);
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  fitBtn.addEventListener('click', () => {
    zoom = 'fit';
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  rotLeftBtn.addEventListener('click', () => {
    rotationDelta = (rotationDelta + 270) % 360;
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  rotRightBtn.addEventListener('click', () => {
    rotationDelta = (rotationDelta + 90) % 360;
    options.onStateChange?.({ page: currentPage, scale: zoom, rotationDelta });
    void renderCurrentPage();
  });

  thumbsBtn.addEventListener('click', () => {
    showThumbnails = !showThumbnails;
    syncToolbar();
  });

  void openPdfPreviewDoc(source, label)
    .then(docHandle => {
      if (destroyed || abortController.signal.aborted || options.signal?.aborted) {
        void docHandle.destroy();
        return;
      }
      handle = docHandle;
      currentPage = Math.max(1, Math.min(handle.numPages, currentPage));
      buildThumbnails();
      syncToolbar();
      void renderCurrentPage();
    })
    .catch(err => {
      if (destroyed || abortController.signal.aborted) return;
      statusOverlay.hidden = false;
      statusOverlay.classList.add('is-error');
      statusOverlay.textContent = err instanceof Error ? err.message : t('panel.failed');
      syncToolbar();
    });

  return {
    goToPage(page: number) {
      if (!handle) return;
      currentPage = Math.max(1, Math.min(handle.numPages, page));
      void renderCurrentPage();
    },
    getViewState() {
      return { page: currentPage, scale: zoom, rotationDelta };
    },
    setViewState(state) {
      currentPage = handle
        ? Math.max(1, Math.min(handle.numPages, state.page))
        : Math.max(1, state.page);
      zoom = state.scale;
      rotationDelta = state.rotationDelta;
      if (handle) void renderCurrentPage();
    },
    getPageCount() {
      return handle?.numPages ?? 0;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      renderSequence++;
      abortController.abort();
      thumbObserver?.disconnect();
      thumbObserver = null;
      resizeObserver?.disconnect();
      resizeObserver = null;
      window.removeEventListener('resize', handleResize);
      if (resizeFrame) {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = 0;
      }
      if (handle) {
        void handle.destroy();
        handle = null;
      }
    }
  };
}

const RASTER_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

function mountImagePreview(container: HTMLElement, blob: Blob, label: string): CleanupHandle {
  const wrap = document.createElement('div');
  wrap.className = 'image-preview-stage';
  const url = URL.createObjectURL(blob);

  const img = document.createElement('img');
  img.src = url;
  img.alt = label;
  img.className = 'preview-image-el';
  wrap.appendChild(img);
  container.appendChild(wrap);

  let revoked = false;
  return {
    destroy() {
      if (!revoked) {
        revoked = true;
        URL.revokeObjectURL(url);
      }
    }
  };
}

/**
 * Renders an immediate original-document preview for selected PDF, image, or text/DOCX/BibTeX files.
 * Strictly tracks and revokes object URLs and destroys pdfjs documents on teardown.
 */
export function mountOriginalDocumentViewer(
  container: HTMLElement,
  files: File[],
  options: { compact?: boolean } = {}
): CleanupHandle {
  let destroyed = false;
  let activeCleanup: CleanupHandle | null = null;
  const objectUrls: string[] = [];
  let selectedIndex = 0;
  // Guards async text/DOCX rendering so a slow earlier tab cannot overwrite the
  // content of a tab the user selected afterwards.
  let renderToken = 0;

  function revokeUrls(): void {
    while (objectUrls.length > 0) {
      const url = objectUrls.pop();
      if (url) URL.revokeObjectURL(url);
    }
  }

  function cleanupChild(): void {
    activeCleanup?.destroy();
    activeCleanup = null;
    revokeUrls();
  }

  container.innerHTML = '';

  if (files.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'preview-empty-note';
    empty.textContent = t('preview.noOriginalFile');
    container.appendChild(empty);
    return { destroy: () => undefined };
  }

  const shell = document.createElement('div');
  shell.className = 'orig-viewer-shell';

  if (files.length > 1) {
    const pickerBar = document.createElement('div');
    pickerBar.className = 'orig-file-tabs';
    files.forEach((f, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = idx === selectedIndex ? 'pill-btn active' : 'pill-btn';
      btn.textContent = `${idx + 1}. ${f.name}`;
      btn.addEventListener('click', () => {
        selectedIndex = idx;
        pickerBar.querySelectorAll('button').forEach((b, bIdx) => {
          b.classList.toggle('active', bIdx === idx);
        });
        void renderSelectedFile();
      });
      pickerBar.appendChild(btn);
    });
    shell.appendChild(pickerBar);
  }

  const metaLine = document.createElement('div');
  metaLine.className = 'orig-file-meta';
  const body = document.createElement('div');
  body.className = 'orig-viewer-body';

  shell.append(metaLine, body);
  container.appendChild(shell);

  async function renderSelectedFile(): Promise<void> {
    if (destroyed) return;
    const token = ++renderToken;
    cleanupChild();
    body.innerHTML = '';

    const file = files[selectedIndex] ?? files[0];
    const ext = extOf(file.name);
    metaLine.textContent = `${file.name} · ${formatBytes(file.size)}`;

    if (ext === '.pdf') {
      activeCleanup = mountPdfNavigator(body, file, file.name, { compact: options.compact });
      return;
    }

    if (RASTER_IMAGE_EXTS.has(ext)) {
      activeCleanup = mountImagePreview(body, file, file.name);
      return;
    }

    const loading = document.createElement('p');
    loading.className = 'preview-empty-note';
    loading.textContent = t('panel.processing');
    body.appendChild(loading);

    try {
      const text = await readTextFromFile(file);
      if (destroyed || token !== renderToken) return;
      body.innerHTML = '';
      if (ext === '.docx') {
        const note = document.createElement('div');
        note.className = 'preview-limitation-inline';
        note.textContent = t('preview.docxOriginalNote');
        body.appendChild(note);
      }
      const pre = document.createElement('pre');
      pre.className = 'preview-box orig-text-box';
      const maxChars = 40_000;
      pre.textContent =
        text.length > maxChars ? `${text.slice(0, maxChars)}\n\n… (${formatBytes(file.size)})` : text || t('prev.empty');
      body.appendChild(pre);
    } catch (err) {
      if (destroyed || token !== renderToken) return;
      body.innerHTML = '';
      const errBox = document.createElement('div');
      errBox.className = 'panel-error';
      errBox.textContent = err instanceof Error ? err.message : t('panel.failed');
      body.appendChild(errBox);
    }
  }

  void renderSelectedFile();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cleanupChild();
    }
  };
}

export interface PreviewWorkspaceController {
  reset(): void;
  showLoading(): void;
  showError(message: string): void;
  update(params: {
    toolId: string;
    files: File[];
    optionValues: Record<string, string | boolean>;
    result: ToolResult | null;
  }): Promise<void>;
}

/**
 * Manages the universal two-mode/compare Live Preview stage inside the tool result panel while
 * preserving `#panel-preview` compatibility for rich/text reports and existing automated assertions.
 */
export function createPreviewWorkspace(
  stageEl: HTMLElement,
  legacyPreviewEl: HTMLElement
): PreviewWorkspaceController {
  let activeTab: PreviewTab = 'output';
  let activeArtifactIdx = 0;
  let currentToolId = '';
  let currentFiles: File[] = [];
  let currentOptions: Record<string, string | boolean> = {};
  let currentResult: ToolResult | null = null;
  let inspectableOutputs: OutputArtifactChoice[] = [];
  let renderSeq = 0;
  let zipLoadController: AbortController | null = null;
  let zipLoadIndex = -1;
  let zipLoadPromise: Promise<Blob> | null = null;
  let cachedZipIndex = -1;
  let cachedZipBlob: Blob | null = null;

  const cleanups: CleanupHandle[] = [];
  const urlsToRevoke: string[] = [];

  function runCleanup(): void {
    while (cleanups.length > 0) {
      cleanups.pop()?.destroy();
    }
    while (urlsToRevoke.length > 0) {
      const u = urlsToRevoke.pop();
      if (u) URL.revokeObjectURL(u);
    }
  }

  function clearZipArtifactCache(): void {
    zipLoadController?.abort();
    zipLoadController = null;
    zipLoadIndex = -1;
    zipLoadPromise = null;
    cachedZipIndex = -1;
    cachedZipBlob = null;
  }

  async function loadArtifactBlob(
    choice: OutputArtifactChoice,
    index: number
  ): Promise<Blob | undefined> {
    if (choice.output) return choice.output.blob;
    if (!choice.loadBlob) return undefined;
    if (cachedZipIndex === index) return cachedZipBlob ?? undefined;
    if (zipLoadIndex === index && zipLoadPromise) return zipLoadPromise;

    clearZipArtifactCache();
    const controller = new AbortController();
    zipLoadController = controller;
    zipLoadIndex = index;
    const pending = choice.loadBlob(controller.signal);
    zipLoadPromise = pending;

    try {
      const blob = await pending;
      if (zipLoadController === controller && !controller.signal.aborted) {
        cachedZipIndex = index;
        cachedZipBlob = blob;
      }
      return blob;
    } finally {
      if (zipLoadController === controller) {
        zipLoadController = null;
        zipLoadIndex = -1;
        zipLoadPromise = null;
      }
    }
  }

  function zipPreviewErrorMessage(code: ZipPreviewErrorCode): string {
    const keys: Record<ZipPreviewErrorCode, MessageKey> = {
      malformed: 'preview.zipMalformed',
      unsupported: 'preview.zipUnsupported',
      'entry-count': 'preview.zipEntryLimit',
      'total-size': 'preview.zipTotalLimit',
      'entry-size': 'preview.zipEntrySizeLimit',
      'compression-ratio': 'preview.zipRatioLimit',
      worker: 'preview.zipWorkerFailed'
    };
    const values: Partial<Record<ZipPreviewErrorCode, { limit: string }>> = {
      'entry-count': { limit: String(ZIP_PREVIEW_LIMITS.maxEntries) },
      'total-size': { limit: formatBytes(ZIP_PREVIEW_LIMITS.maxTotalUncompressedBytes) },
      'entry-size': { limit: formatBytes(ZIP_PREVIEW_LIMITS.maxEntryUncompressedBytes) },
      'compression-ratio': { limit: String(ZIP_PREVIEW_LIMITS.maxCompressionRatio) }
    };
    return t(keys[code], values[code]);
  }

  // Build persistent shell chrome
  const statusBar = document.createElement('div');
  statusBar.className = 'preview-status-bar';

  const toolbar = document.createElement('div');
  toolbar.className = 'preview-toolbar';

  const tabGroup = document.createElement('div');
  tabGroup.className = 'preview-tabs';
  tabGroup.setAttribute('role', 'tablist');

  const tabOutput = document.createElement('button');
  tabOutput.type = 'button';
  tabOutput.className = 'preview-tab-btn active';
  tabOutput.dataset.previewTab = 'output';
  tabOutput.textContent = t('preview.tab.output');

  const tabOriginal = document.createElement('button');
  tabOriginal.type = 'button';
  tabOriginal.className = 'preview-tab-btn';
  tabOriginal.dataset.previewTab = 'original';
  tabOriginal.textContent = t('preview.tab.original');

  const tabCompare = document.createElement('button');
  tabCompare.type = 'button';
  tabCompare.className = 'preview-tab-btn';
  tabCompare.dataset.previewTab = 'compare';
  tabCompare.textContent = t('preview.tab.compare');

  tabGroup.append(tabOutput, tabOriginal, tabCompare);

  const artifactSelect = document.createElement('select');
  artifactSelect.className = 'lang-select preview-artifact-select';
  artifactSelect.setAttribute('aria-label', t('preview.outputArtifactLabel'));
  artifactSelect.hidden = true;

  toolbar.append(tabGroup, artifactSelect);

  const limitationBanner = document.createElement('div');
  limitationBanner.className = 'preview-limitation-bar';
  limitationBanner.hidden = true;

  const visualMount = document.createElement('div');
  visualMount.className = 'preview-visual-mount';

  const legacyWrap = document.createElement('div');
  legacyWrap.className = 'preview-legacy-wrap';
  legacyWrap.appendChild(legacyPreviewEl);

  stageEl.append(statusBar, toolbar, limitationBanner, visualMount, legacyWrap);

  function syncTabs(hasOriginal: boolean, canCompare: boolean): void {
    tabOriginal.disabled = !hasOriginal;
    tabCompare.disabled = !canCompare;

    if (activeTab === 'original' && !hasOriginal) activeTab = 'output';
    if (activeTab === 'compare' && !canCompare) activeTab = 'output';

    for (const btn of [tabOutput, tabOriginal, tabCompare]) {
      const isSelected = btn.dataset.previewTab === activeTab;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    }
  }

  async function renderActiveTab(): Promise<void> {
    const seq = ++renderSeq;
    runCleanup();
    visualMount.innerHTML = '';

    const adapter = getPreviewAdapter(currentToolId);
    const { mode, fidelity } = resolveAdapterState(adapter, currentResult, currentOptions);

    // Status pills
    statusBar.innerHTML = '';
    const modePill = document.createElement('span');
    modePill.className = 'preview-pill';
    modePill.textContent = t(MODE_LABEL_KEY[mode]);

    const fidelityPill = document.createElement('span');
    fidelityPill.className =
      fidelity === 'exact' ? 'preview-pill is-exact' : 'preview-pill is-approx';
    fidelityPill.textContent =
      fidelity === 'exact' ? t('preview.fidelity.exact') : t('preview.fidelity.approximate');

    const revPill = document.createElement('span');
    revPill.className = 'preview-pill';
    revPill.textContent = adapter.reversible ? t('preview.reversible') : t('preview.irreversible');

    statusBar.append(modePill, fidelityPill, revPill);

    if (adapter.limitations) {
      limitationBanner.textContent = adapter.limitations;
      limitationBanner.hidden = false;
    } else {
      limitationBanner.hidden = true;
    }

    const hasOriginal = adapter.hasOriginalPreview && currentFiles.length > 0;
    const chosenArtifact = inspectableOutputs[activeArtifactIdx] ?? inspectableOutputs[0];
    const hasComparableText =
      mode === 'before-after' ||
      (currentFiles.length > 0 &&
        ['.txt', '.md', '.bib', '.docx'].includes(extOf(currentFiles[0].name)) &&
        Boolean(currentResult?.previewText));
    const hasComparablePdf =
      Boolean(chosenArtifact?.kind === 'pdf') &&
      currentFiles.some(f => extOf(f.name) === '.pdf');
    const hasComparableImgPdf =
      Boolean(chosenArtifact?.kind === 'pdf') &&
      currentFiles.some(f => ['.jpg', '.jpeg', '.png'].includes(extOf(f.name)));
    const hasComparableImage =
      Boolean(chosenArtifact?.kind === 'image') &&
      currentFiles.some(f => RASTER_IMAGE_EXTS.has(extOf(f.name)));
    const canCompare = hasOriginal && (hasComparablePdf || hasComparableImgPdf || hasComparableImage || hasComparableText);

    syncTabs(hasOriginal, canCompare);

    if (activeTab === 'original') {
      legacyWrap.hidden = true;
      visualMount.hidden = false;
      cleanups.push(mountOriginalDocumentViewer(visualMount, currentFiles));
      return;
    }

    let chosenBlob: Blob | undefined;
    if (chosenArtifact?.zipErrorCode) {
      legacyPreviewEl.textContent = zipPreviewErrorMessage(chosenArtifact.zipErrorCode);
      visualMount.hidden = true;
      legacyWrap.hidden = false;
      legacyWrap.classList.remove('is-secondary');
      return;
    }
    if (chosenArtifact) {
      if (chosenArtifact.loadBlob) {
        legacyPreviewEl.textContent = t('preview.zipLoading');
        visualMount.hidden = true;
        legacyWrap.hidden = false;
      }
      try {
        chosenBlob = await loadArtifactBlob(chosenArtifact, activeArtifactIdx);
      } catch (error) {
        if (seq !== renderSeq) return;
        const code = error instanceof ZipPreviewError ? error.code : 'worker';
        legacyPreviewEl.textContent = zipPreviewErrorMessage(code);
        visualMount.hidden = true;
        legacyWrap.hidden = false;
        legacyWrap.classList.remove('is-secondary');
        return;
      }
      if (seq !== renderSeq) return;
    }

    if (activeTab === 'compare' && canCompare) {
      legacyWrap.hidden = true;
      visualMount.hidden = false;
      await renderCompareView(seq, chosenArtifact, chosenBlob);
      return;
    }

    // Output tab
    if (chosenArtifact && chosenArtifact.kind === 'pdf' && mode === 'paginated-pdf') {
      visualMount.hidden = false;
      legacyWrap.hidden = false;
      legacyWrap.classList.add('is-secondary');
      if (chosenBlob) {
        cleanups.push(mountPdfNavigator(visualMount, chosenBlob, chosenArtifact.label));
      }
      return;
    }

    if (chosenArtifact && chosenArtifact.kind === 'image' && chosenBlob) {
      visualMount.hidden = false;
      legacyWrap.hidden = false;
      legacyWrap.classList.add('is-secondary');
      cleanups.push(mountImagePreview(visualMount, chosenBlob, chosenArtifact.label));
      return;
    }

    if (chosenArtifact && chosenArtifact.kind === 'text' && chosenBlob) {
      visualMount.hidden = false;
      legacyWrap.hidden = false;
      legacyWrap.classList.add('is-secondary');
      const pre = document.createElement('pre');
      pre.className = 'preview-box';
      const txt = await chosenBlob.text();
      if (seq !== renderSeq) return;
      pre.textContent = txt.slice(0, 40_000) || t('prev.empty');
      visualMount.appendChild(pre);
      return;
    }

    visualMount.hidden = true;
    legacyWrap.hidden = false;
    legacyWrap.classList.remove('is-secondary');
  }

  async function renderCompareView(
    seq: number,
    chosenArtifact: OutputArtifactChoice | undefined,
    chosenBlob: Blob | undefined
  ): Promise<void> {
    const firstPdf = currentFiles.find(f => extOf(f.name) === '.pdf');
    const hasPdfPair = Boolean(firstPdf && chosenArtifact?.kind === 'pdf');

    let syncZoomInput: HTMLInputElement | null = null;
    if (hasPdfPair) {
      const syncZoomLabel = document.createElement('label');
      syncZoomLabel.className = 'preview-sync-zoom';
      syncZoomInput = document.createElement('input');
      syncZoomInput.type = 'checkbox';
      syncZoomInput.setAttribute('aria-label', t('preview.syncZoom'));
      const syncZoomText = document.createElement('span');
      syncZoomText.textContent = t('preview.syncZoom');
      syncZoomLabel.append(syncZoomInput, syncZoomText);
      visualMount.appendChild(syncZoomLabel);
    }

    const grid = document.createElement('div');
    grid.className = 'compare-split-grid';

    const leftPane = document.createElement('div');
    leftPane.className = 'compare-pane';
    const leftTitle = document.createElement('div');
    leftTitle.className = 'compare-pane-head';
    leftTitle.textContent = t('preview.tab.original');
    const leftBody = document.createElement('div');
    leftBody.className = 'compare-pane-body';
    leftPane.append(leftTitle, leftBody);

    const rightPane = document.createElement('div');
    rightPane.className = 'compare-pane';
    const rightTitle = document.createElement('div');
    rightTitle.className = 'compare-pane-head';
    rightTitle.textContent = t('preview.proposedOutput');
    const rightBody = document.createElement('div');
    rightBody.className = 'compare-pane-body';
    rightPane.append(rightTitle, rightBody);

    grid.append(leftPane, rightPane);
    visualMount.appendChild(grid);

    if (firstPdf && chosenArtifact?.kind === 'pdf') {
      let rightNav: PdfNavigatorHandle | null = null;
      let leftNav: PdfNavigatorHandle | null = null;
      const syncState = (
        target: PdfNavigatorHandle | null,
        state: PdfNavigatorState
      ): void => {
        if (!target) return;
        const targetState = target.getViewState();
        if (syncZoomInput?.checked) {
          if (
            targetState.page !== state.page ||
            targetState.scale !== state.scale ||
            targetState.rotationDelta !== state.rotationDelta
          ) {
            target.setViewState(state);
          }
        } else if (targetState.page !== state.page) {
          target.goToPage(state.page);
        }
      };

      leftNav = mountPdfNavigator(leftBody, firstPdf, firstPdf.name, {
        compact: true,
        onStateChange(st) {
          syncState(rightNav, st);
        }
      });
      cleanups.push(leftNav);
      if (chosenBlob) {
        rightNav = mountPdfNavigator(rightBody, chosenBlob, chosenArtifact.label, {
          compact: true,
          onStateChange(st) {
            syncState(leftNav, st);
          }
        });
        cleanups.push(rightNav);
      }
      syncZoomInput?.addEventListener('change', () => {
        if (syncZoomInput.checked && leftNav && rightNav) {
          syncState(rightNav, leftNav.getViewState());
        }
      });
      return;
    }

    if (chosenArtifact?.kind === 'pdf' && currentFiles.some(f => ['.jpg', '.jpeg', '.png'].includes(extOf(f.name)))) {
      cleanups.push(mountOriginalDocumentViewer(leftBody, currentFiles, { compact: true }));
      if (chosenBlob) {
        cleanups.push(mountPdfNavigator(rightBody, chosenBlob, chosenArtifact.label, { compact: true }));
      }
      return;
    }

    if (chosenArtifact?.kind === 'image' && currentFiles.some(f => RASTER_IMAGE_EXTS.has(extOf(f.name)))) {
      cleanups.push(mountOriginalDocumentViewer(leftBody, currentFiles, { compact: true }));
      if (chosenBlob) {
        cleanups.push(mountImagePreview(rightBody, chosenBlob, chosenArtifact.label));
      }
      return;
    }

    // Text before/after comparison
    const leftPre = document.createElement('pre');
    leftPre.className = 'preview-box compare-text-box';
    leftPre.textContent = t('panel.processing');
    leftBody.appendChild(leftPre);

    const rightPre = document.createElement('pre');
    rightPre.className = 'preview-box compare-text-box';
    if (currentResult?.outputs[0]?.blob && ['.txt', '.md', '.bib', '.csv', '.json'].includes(extOf(currentResult.outputs[0].name))) {
      const outTxt = await currentResult.outputs[0].blob.text();
      if (seq !== renderSeq) return;
      rightPre.textContent = outTxt.slice(0, 30_000) || t('prev.empty');
    } else {
      rightPre.textContent = currentResult?.previewText ?? '';
    }
    rightBody.appendChild(rightPre);

    const firstTextFile = currentFiles[0];
    if (firstTextFile) {
      try {
        const origTxt = await readTextFromFile(firstTextFile);
        if (seq !== renderSeq) return;
        leftPre.textContent = origTxt.slice(0, 30_000) || t('prev.empty');
      } catch {
        if (seq !== renderSeq) return;
        leftPre.textContent = t('panel.failed');
      }
    }
  }

  for (const btn of [tabOutput, tabOriginal, tabCompare]) {
    btn.addEventListener('click', () => {
      const next = btn.dataset.previewTab as PreviewTab;
      if (btn.disabled || next === activeTab) return;
      activeTab = next;
      void renderActiveTab();
    });
  }

  artifactSelect.addEventListener('change', () => {
    activeArtifactIdx = Math.max(0, Number(artifactSelect.value) || 0);
    clearZipArtifactCache();
    void renderActiveTab();
  });

  return {
    reset() {
      renderSeq++;
      clearZipArtifactCache();
      runCleanup();
      activeTab = 'output';
      activeArtifactIdx = 0;
      inspectableOutputs = [];
      currentResult = null;
      artifactSelect.hidden = true;
      statusBar.innerHTML = '';
      limitationBanner.textContent = '';
      limitationBanner.hidden = true;
      visualMount.innerHTML = '';
      visualMount.hidden = true;
      legacyWrap.hidden = false;
      legacyWrap.classList.remove('is-secondary');
    },

    showLoading() {
      renderSeq++;
      clearZipArtifactCache();
      runCleanup();
      visualMount.hidden = true;
      legacyWrap.hidden = false;
      legacyWrap.classList.remove('is-secondary');
      legacyPreviewEl.textContent = t('panel.processing');
    },

    showError(message: string) {
      renderSeq++;
      clearZipArtifactCache();
      runCleanup();
      visualMount.hidden = true;
      legacyWrap.hidden = false;
      legacyWrap.classList.remove('is-secondary');
      legacyPreviewEl.setAttribute('dir', 'auto');
      legacyPreviewEl.textContent = message;
    },

    async update(params) {
      const seq = ++renderSeq;
      clearZipArtifactCache();
      currentToolId = params.toolId;
      currentFiles = params.files;
      currentOptions = params.optionValues;
      currentResult = params.result;

      if (params.result) {
        if (params.result.previewHtml !== undefined) {
          legacyPreviewEl.setAttribute('dir', resolvePreviewHtmlDir(params.toolId));
          legacyPreviewEl.innerHTML = sanitizePreviewHtml(params.result.previewHtml);
        } else {
          legacyPreviewEl.setAttribute('dir', 'auto');
          legacyPreviewEl.textContent = params.result.previewText;
        }
      }

      inspectableOutputs = params.result ? await collectInspectableOutputs(params.result.outputs) : [];
      if (seq !== renderSeq) return;

      artifactSelect.innerHTML = '';
      if (inspectableOutputs.length > 1) {
        inspectableOutputs.forEach((choice, idx) => {
          const opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = choice.label;
          artifactSelect.appendChild(opt);
        });
        activeArtifactIdx = Math.min(activeArtifactIdx, inspectableOutputs.length - 1);
        artifactSelect.value = String(activeArtifactIdx);
        artifactSelect.hidden = false;
      } else {
        activeArtifactIdx = 0;
        artifactSelect.hidden = true;
      }

      await renderActiveTab();
    }
  };
}
