import { initLanguageSwitcher, onLocaleChange, t, translateDocument, type MessageKey } from '../i18n';
import { getToolDesc, getToolName } from '../i18n/tool-i18n';
import { TOOL_FORMATS_BY_ID } from '../tools/categories';
import { getToolById } from '../tools/registry';
import type { Tool } from '../tools/types';
import { escapeHtml, extOf, formatBytes } from '../utils/format';
import { readRecentToolIds, recordRecentToolId } from '../utils/storage';

export type OriginStudioId = 'documents' | 'images' | 'writing' | 'data' | 'design' | 'security';
export type OriginTheme = 'light' | 'dark' | 'blueprint';
export type OriginView = 'index' | 'deck';

export interface OriginStudioDef {
  id: OriginStudioId;
  nameKey: string;
  taglineKey: string;
}

export const ORIGIN_STUDIOS: OriginStudioDef[] = [
  { id: 'documents', nameKey: 'origin.studio.documents.name', taglineKey: 'origin.studio.documents.tagline' },
  { id: 'images', nameKey: 'origin.studio.images.name', taglineKey: 'origin.studio.images.tagline' },
  { id: 'writing', nameKey: 'origin.studio.writing.name', taglineKey: 'origin.studio.writing.tagline' },
  { id: 'data', nameKey: 'origin.studio.data.name', taglineKey: 'origin.studio.data.tagline' },
  { id: 'design', nameKey: 'origin.studio.design.name', taglineKey: 'origin.studio.design.tagline' },
  { id: 'security', nameKey: 'origin.studio.security.name', taglineKey: 'origin.studio.security.tagline' }
];

/**
 * Catalogue: 57 entries = 38 Origin demo entries + 19 supplementary real tools.
 * - `tool` entries run a real registered tool (7 mapped demo + 19 supplementary = 26 tools).
 * - `wip` entries are the remaining 31 demo entries: disabled, no run, no fake functionality.
 */
export interface OriginCatalogueEntry {
  kind: 'tool' | 'wip';
  studio: OriginStudioId;
  toolId?: string;
  slug?: string;
  io: string;
  tags: string[];
}

const REAL = (toolId: string, studio: OriginStudioId, io: string, tags: string[]): OriginCatalogueEntry => ({
  kind: 'tool', toolId, studio, io, tags
});

export const ORIGIN_CATALOGUE: OriginCatalogueEntry[] = [
  // Documents — mapped demo tools
  REAL('merge-pdfs', 'documents', 'pdf ×n>pdf', ['pdf', 'combine', 'join']),
  REAL('split-pdf', 'documents', 'pdf>pdf', ['pdf', 'extract', 'pages']),
  REAL('rotate-delete-pages', 'documents', 'pdf>pdf', ['pdf', 'orientation']),
  REAL('images-to-pdf', 'documents', 'png jpg>pdf', ['pdf', 'jpg', 'png']),
  REAL('remove-pdf-metadata', 'documents', 'pdf>pdf', ['pdf', 'info', 'edit']),
  // Documents — supplementary real tools
  REAL('extract-pages', 'documents', 'pdf>pdf', ['pdf', 'extract', 'pages']),
  REAL('reorder-pages', 'documents', 'pdf>pdf', ['pdf', 'order']),
  REAL('pdf-to-text', 'documents', 'pdf>txt', ['pdf', 'text', 'extract']),
  REAL('submission-pack', 'documents', 'pdf txt>zip', ['pdf', 'zip', 'bundle']),
  // Documents — WIP demo entries
  REAL('pdf-watermark', 'documents', 'pdf>pdf', ['pdf', 'stamp', 'draft']),
  REAL('pdf-organizer', 'documents', 'pdf>pdf', ['pdf', 'pages', 'organize', 'rotate', 'reorder']),
  REAL('md-print', 'documents', 'md>print', ['markdown', 'print', 'doc', 'pdf']),
  // Images — Batch 3 tools
  REAL('photo-studio', 'images', 'image>png', ['photo', 'filter', 'edit']),
  REAL('img-resize', 'images', 'image>png', ['image', 'scale', 'dimensions']),
  REAL('img-compress', 'images', 'image>webp', ['image', 'optimize', 'webp']),
  REAL('img-convert', 'images', 'image>png jpg webp', ['image', 'png', 'jpg', 'webp']),
  REAL('img-crop', 'images', 'image>png', ['image', 'ratio', 'crop']),
  REAL('img-palette', 'images', 'image>hex', ['image', 'colors', 'hex']),
  REAL('svg-raster', 'images', 'svg>png', ['svg', 'png', 'vector']),
  // Writing — mapped demo tools
  REAL('count-words', 'writing', 'text>stats', ['text', 'words', 'reading']),
  REAL('text-diff', 'writing', 'text ×2>patch', ['diff', 'compare', 'changes']),
  // Writing — supplementary real tools
  REAL('clean-text', 'writing', 'text>text', ['text', 'clean', 'trim']),
  REAL('limit-checker', 'writing', 'text pdf>check', ['words', 'pages', 'limit']),
  REAL('readability', 'writing', 'text>score', ['text', 'english', 'readability']),
  REAL('citation-formatter', 'writing', 'bib>refs', ['bib', 'citation', 'apa']),
  REAL('reference-sorter', 'writing', 'text>sorted', ['references', 'sort']),
  REAL('ats-analyzer', 'writing', 'resume>audit', ['resume', 'ats']),
  REAL('resume-studio', 'writing', 'text>pdf docx', ['resume', 'cv']),
  REAL('cover-letter-studio', 'writing', 'text>pdf docx', ['cover letter', 'job']),
  REAL('academic-formatter', 'writing', 'text>pdf docx', ['thesis', 'format', 'toc']),
  REAL('reference-audit', 'writing', 'bib txt>audit', ['citations', 'doi', 'audit']),
  REAL('research-audit', 'writing', 'text>audit', ['research', 'structure']),
  REAL('template-studio', 'writing', 'text>pdf docx', ['templates', 'documents']),
  REAL('latex-table-generator', 'writing', 'csv md>tex', ['latex', 'table', 'csv', 'tsv', 'markdown', 'tex']),
  REAL('latex-escaper', 'writing', 'text>tex', ['latex', 'escape', 'unescape', 'tex']),
  REAL('acronym-auditor', 'writing', 'text>audit', ['acronym', 'manuscript', 'audit', 'abbreviations']),
  REAL('lorem-gen', 'writing', 'none>text', ['lorem', 'placeholder', 'dummy', 'copy']),
  REAL('credit-author-generator', 'writing', 'none>credittable', ['credit', 'authors', 'contributions', 'taxonomy']),
  REAL('author-affiliation-formatter', 'writing', 'text>authors', ['authors', 'affiliations', 'orcid', 'latex', 'apa']),
  REAL('double-blind-anonymizer', 'writing', 'text>masked', ['anonymize', 'blind', 'review', 'mask', 'pii']),
  // Writing — Batch 2 tools
  REAL('case-convert', 'writing', 'text>text', ['case', 'camel', 'snake', 'uppercase', 'lowercase', 'title']),
  REAL('md-preview', 'writing', 'md>html', ['markdown', 'md', 'preview', 'write']),
  REAL('line-tools', 'writing', 'text>text', ['lines', 'sort', 'unique', 'dedupe', 'trim']),
  // Data — supplementary real tools
  REAL('bibtex-cleaner', 'data', 'bib>bib', ['bib', 'references', 'clean']),
  REAL('bibliography-converter', 'data', 'bib ris json>bib ris json', ['bib', 'ris', 'json', 'csl', 'references', 'convert']),
  REAL('application-tracker', 'data', 'csv json>log', ['applications', 'tracking']),
  // Data — Batch 3 tools + WIP entries
  REAL('json-format', 'data', 'json>json', ['json', 'lint', 'pretty', 'minify', 'validate']),
  REAL('csv-json', 'data', 'csv<>json', ['csv', 'json', 'table', 'tsv']),
  REAL('yaml-json', 'data', 'yaml<>json', ['yaml', 'yml', 'json', 'config']),
  REAL('base64-tool', 'data', 'any<>base64', ['base64', 'encode', 'decode', 'utf8']),
  REAL('url-parser', 'data', 'url>json', ['url', 'query', 'uri', 'encode', 'decode']),
  REAL('regex-lab', 'data', 'text>matches', ['regex', 'pattern', 'match', 'groups']),
  REAL('jwt-decode', 'data', 'jwt>json', ['jwt', 'token', 'claims']),
  REAL('time-epoch', 'data', 'unix<>iso', ['timestamp', 'unix', 'iso', 'epoch', 'utc']),
  REAL('duplicate-citation-finder', 'data', 'bib txt>audit', ['bib', 'citations', 'duplicates', 'keys']),
  REAL('title-case-brace-fixer', 'data', 'bib>bib', ['bib', 'titlecase', 'braces', 'latex']),
  REAL('page-range-fixer', 'data', 'bib>bib', ['bib', 'pages', 'ranges', 'endash']),
  // Design — Batch 4 tools
  REAL('color-studio', 'design', 'colors>ratio', ['color', 'wcag', 'contrast']),
  REAL('gradient-lab', 'design', 'none>css', ['css', 'gradient']),
  REAL('qr-studio', 'design', 'text>svg', ['qr', 'barcode', 'svg']),
  REAL('shadow-lab', 'design', 'none>css', ['css', 'shadow', 'elevation']),
  REAL('type-scale', 'design', 'none>css', ['typography', 'scale', 'rem']),
  REAL('unit-calc', 'design', 'px>rem', ['units', 'px', 'rem']),
  REAL('code-minify', 'design', 'css html>css html', ['css', 'html', 'minify']),
  // Security — implemented tools
  REAL('redact-helper', 'security', 'text>masked', ['redact', 'privacy', 'mask']),
  REAL('pass-forge', 'security', 'none>password', ['password', 'generate', 'secure']),
  REAL('hash-gen', 'security', 'any>sha', ['hash', 'checksum', 'sha256', 'sha512']),
  REAL('uuid-gen', 'security', 'none>uuid', ['uuid', 'id', 'generate'])
];

function catalogueEntryLabel(entry: OriginCatalogueEntry): { name: string; desc: string } {
  if (entry.kind === 'tool' && entry.toolId) {
    const tool = getToolById(entry.toolId);
    if (tool) return { name: getToolName(tool.id, tool.name), desc: getToolDesc(tool.id, tool.desc) };
    return { name: entry.toolId, desc: '' };
  }
  const slug = entry.slug ?? '';
  return {
    name: tr(`origin.tool.${slug}.name`),
    desc: tr(`origin.tool.${slug}.desc`)
  };
}

const SPECIMEN_TOOL_IDS = [
  'merge-pdfs',
  'split-pdf',
  'rotate-delete-pages',
  'images-to-pdf',
  'remove-pdf-metadata',
  'count-words',
  'text-diff'
] as const;

const RECENT_TOOLS_KEY = 'textpolish-recent-tools';
const ORIGIN_THEME_KEY = 'origin-spatial-theme';

export interface OriginDashboardOptions {
  onLaunchTool?: (toolId: string, files: File[]) => void;
  /** Seed files in the host; returns the incoming files that ended up selected. */
  onFileSelected?: (files: File[]) => File[];
  /** Notify the host when the user clears selected files in Origin. */
  onFilesCleared?: () => void;
  /** Check whether selected files satisfy the target tool's requirements. */
  isToolCompatible?: (toolId: string, files: File[]) => boolean;
  /** When mounted inside the legacy workspace, let the host own Ctrl/Cmd+K and `/`. */
  disableGlobalShortcuts?: boolean;
}

export interface OriginDashboardController {
  openTool: (toolId: string, file?: File | null) => void;
  closeTool: () => void;
  refresh: () => void;
  /** Show a host-staged output file in the drop zone (already seeded by the host). */
  showStagedFile: (file: File) => void;
  /** Show an accessible empty/incompatible-file prompt for a selected tool. */
  showToolPrompt: (tool: Tool, incompatibleFiles?: File[]) => void;
}

function tr(key: string, vars?: Record<string, string | number>): string {
  return t(key as MessageKey, vars);
}

function el<T extends HTMLElement>(root: ParentNode, selector: string): T | null {
  return root.querySelector(selector) as T | null;
}

function els<T extends HTMLElement>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll(selector)) as T[];
}

function iconSvg(inner: string, size = 18): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

function isOriginTheme(value: string | null | undefined): value is OriginTheme {
  return value === 'light' || value === 'dark' || value === 'blueprint';
}

function readOriginTheme(): OriginTheme {
  try {
    const saved = localStorage.getItem(ORIGIN_THEME_KEY);
    if (isOriginTheme(saved)) return saved;
  } catch {
    // Ignore storage errors.
  }
  // First-run fallback only: map the legacy resolved theme onto an Origin theme.
  // Origin theme changes never write the legacy preference (and vice versa).
  const legacy = document.documentElement.dataset.theme;
  if (legacy === 'dark' || legacy === 'midnight' || legacy === 'high-contrast') return 'dark';
  if (legacy === 'blueprint') return 'blueprint';
  if (legacy === 'light' || legacy === 'paper') return 'light';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function optionsForFile(file: File): string[] {
  const ext = extOf(file.name);
  if (ext === '.pdf') {
    return ['merge-pdfs', 'split-pdf', 'extract-pages', 'rotate-delete-pages', 'pdf-to-text', 'remove-pdf-metadata'];
  }
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') return ['images-to-pdf'];
  if (ext === '.bib') return ['bibtex-cleaner', 'bibliography-converter', 'citation-formatter', 'reference-sorter'];
  if (ext === '.ris') return ['bibliography-converter'];
  if (ext === '.tex') return ['latex-escaper'];
  if (ext === '.tsv') return ['latex-table-generator'];
  if (ext === '.json') return ['bibliography-converter', 'application-tracker', 'template-studio'];
  if (ext === '.csv') return ['latex-table-generator', 'application-tracker', 'submission-pack'];
  if (ext === '.txt' || ext === '.md' || ext === '.docx') {
    return ['count-words', 'clean-text', 'limit-checker', 'readability', 'text-diff', 'redact-helper'];
  }
  return ['count-words', 'text-diff', 'redact-helper'];
}

function ioForTool(tool: Tool): string {
  const formats = TOOL_FORMATS_BY_ID[tool.id] ?? tool.accepts.map((ext) => ext.replace('.', '').toUpperCase());
  return formats.join(' · ');
}

export function initOriginDashboard(root: HTMLElement, options: OriginDashboardOptions = {}): OriginDashboardController {
  const state = {
    view: 'index' as OriginView,
    specimen: 0,
    openToolId: null as string | null,
    pendingToolId: null as string | null,
    incompatibleFiles: [] as File[],
    selectedFiles: [] as File[],
    zoom: 1,
    recentCleared: false,
    wipOpen: false
  };

  // Global Origin handlers (drag/drop/paste/keys) must stay inert in Classic mode.
  const originShellActive = (): boolean => document.body.classList.contains('origin-shell-active');

  root.innerHTML = `
    <div class="origin-app">
      <div class="curtain" data-origin-curtain aria-hidden="true"><div><b data-i18n="origin.curtain.title"></b><span data-i18n="origin.curtain.sub"></span></div></div>

      <header class="top">
        <a href="#" class="brand" data-origin-brand><i class="mark" aria-hidden="true"></i><span>Origin</span></a>
        <div class="top-r">
          <div class="theme-switch" role="group" data-i18n-aria-label="origin.theme.group">
            <button type="button" data-set-theme="light" data-i18n="theme.light"></button>
            <button type="button" data-set-theme="dark" data-i18n="theme.dark"></button>
            <button type="button" data-set-theme="blueprint" data-i18n="origin.theme.blueprint"></button>
          </div>
          <select data-lang-select class="net origin-lang-select" data-i18n-aria-label="app.language" aria-label="Language"></select>
        </div>
      </header>

      <main class="origin-main">
        <section class="hero">
          <div class="hero-copy"><h1 data-i18n="origin.hero.title"></h1></div>
          <div class="drop" data-origin-drop>
            <i class="marks a" aria-hidden="true"></i><i class="marks b" aria-hidden="true"></i>
            <div data-origin-drop-in></div>
            <input type="file" data-origin-file-input hidden multiple>
          </div>
        </section>

        <section id="origin-index" data-i18n-aria-label="origin.index.aria" aria-label="Origin tools">
          <div class="find">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input data-origin-search type="search" autocomplete="off" data-i18n-placeholder="origin.search.placeholder" data-i18n-aria-label="origin.search.label">
            <kbd>/</kbd>
          </div>
          <div class="recent" data-origin-recent hidden>
            <span data-i18n="nav.recent"></span>
            <span data-origin-recent-chips style="display:contents"></span>
            <div class="recent-clear-anchor">
              <button type="button" class="linkish recent-clear-trigger" data-origin-clear-recent aria-haspopup="dialog" aria-expanded="false" aria-controls="recent-confirm-popover" data-i18n="origin.recent.clear"></button>
              <div id="recent-confirm-popover" class="recent-confirm-popover" data-origin-clear-popover role="alertdialog" aria-modal="false" aria-labelledby="recent-confirm-title" hidden>
                <div class="recent-confirm-head">
                  <span class="recent-confirm-icon" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  </span>
                  <p id="recent-confirm-title" class="recent-confirm-text" data-i18n="origin.recent.confirmTitle"></p>
                </div>
                <div class="recent-confirm-actions">
                  <button type="button" class="btn-spatial recent-confirm-cancel" data-origin-clear-cancel data-i18n="origin.recent.cancel"></button>
                  <button type="button" class="btn-spatial recent-confirm-danger" data-origin-clear-confirm data-i18n="origin.recent.confirmClear"></button>
                </div>
              </div>
            </div>
          </div>
          <div class="index-toolbar">
            <span class="index-count"><strong data-origin-visible-count>0</strong> <span data-i18n="origin.index.instruments"></span></span>
            <div class="view-switch" role="group" data-i18n-aria-label="origin.view.group">
              <button type="button" data-origin-view="index" class="active" aria-pressed="true" data-i18n="origin.view.index"></button>
              <button type="button" data-origin-view="deck" aria-pressed="false" data-i18n="origin.view.deck"></button>
            </div>
          </div>
          <div data-origin-groups></div>
        </section>
      </main>

      <footer class="site-footer" role="contentinfo">
        <div class="footer-inner">
          <div class="footer-main">
            <div class="footer-brand">
              <a href="#" class="brand" data-origin-brand><i class="mark" aria-hidden="true"></i><span>Origin</span><span class="footer-brand-sub" data-i18n="origin.footer.byTextPolish"></span></a>
              <p data-i18n="origin.footer.tagline"></p>
              <div class="footer-privacy-pill">
                <span class="footer-status-dot" aria-hidden="true"></span>
                <span data-i18n="origin.footer.note"></span>
              </div>
            </div>
            <div class="footer-col">
              <h3 data-i18n="origin.footer.explore"></h3>
              <a href="#origin-index" data-i18n="origin.footer.allInstruments"></a>
              <a href="#origin-index" data-origin-footer-tag="pdf" data-i18n="origin.footer.pdfTools"></a>
              <a href="#origin-index" data-origin-footer-tag="image" data-i18n="origin.footer.imageTools"></a>
              <a href="#origin-index" data-origin-footer-tag="text" data-i18n="origin.footer.writingTools"></a>
            </div>
            <div class="footer-col">
              <h3 data-i18n="origin.footer.resources"></h3>
              <button type="button" data-origin-soon="origin.footer.shortcuts" data-i18n="origin.footer.shortcuts"></button>
              <button type="button" data-origin-soon="origin.footer.offlineGuide" data-i18n="origin.footer.offlineGuide"></button>
              <button type="button" data-origin-soon="origin.footer.privacyNotes" data-i18n="origin.footer.privacyNotes"></button>
              <button type="button" data-origin-soon="origin.footer.releaseNotes" data-i18n="origin.footer.releaseNotes"></button>
            </div>
            <div class="footer-col">
              <h3 data-i18n="origin.footer.contribute"></h3>
              <a href="https://github.com/sai-wq-win/TextPolish" target="_blank" rel="noopener noreferrer" data-i18n="origin.footer.source"></a>
              <a href="https://github.com/sai-wq-win/TextPolish/issues/new" target="_blank" rel="noopener noreferrer" data-i18n="origin.footer.reportBug"></a>
              <button type="button" data-origin-soon="origin.footer.suggest" data-i18n="origin.footer.suggest"></button>
              <span class="footer-version" data-origin-footer-version data-i18n-aria-label="origin.footer.versionAria"></span>
            </div>
          </div>
          <div class="footer-tags">
            <span class="footer-tags-label" data-i18n="origin.footer.browseByTag"></span>
            <div data-origin-footer-tags></div>
          </div>
          <div class="footer-bottom">
            <span data-i18n="origin.footer.bottom"></span>
            <span class="footer-shortcuts"><kbd>/</kbd> <span data-i18n="origin.footer.shortcutSearch"></span> <kbd>Ctrl/⌘ K</kbd> <span data-i18n="origin.footer.shortcutJump"></span> <kbd>Esc</kbd> <span data-i18n="origin.footer.shortcutBack"></span></span>
          </div>
        </div>
      </footer>

      <div class="studio-sheet" data-origin-sheet data-tab="input" aria-hidden="true" role="dialog" data-i18n-aria-label="origin.workspace.aria" aria-label="Tool workspace">
        <header class="ws-top">
          <button type="button" class="btn-spatial" data-origin-back><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5m6 6-6-6 6-6"/></svg><span data-i18n="origin.workspace.allTools"></span></button>
          <div class="ws-title"><h2 data-origin-title></h2><p id="studioDesc" data-origin-desc></p></div>
          <span class="io" data-origin-io></span>
        </header>
        <div class="studio-tabs" role="tablist" data-i18n-aria-label="origin.workspace.tabsAria">
          <button type="button" role="tab" data-origin-tab="input" class="active" aria-selected="true" data-i18n="origin.workspace.controls"></button>
          <button type="button" role="tab" data-origin-tab="preview" aria-selected="false" data-i18n="origin.workspace.result"></button>
        </div>
        <div class="studio-grid" data-origin-grid>
          <section class="pane-input"><div class="space-y-5 max-w-xl" data-origin-controls></div></section>
          <div class="studio-splitter" data-origin-splitter role="separator" aria-orientation="vertical" data-i18n-aria-label="origin.workspace.resizeAria"></div>
          <section class="pane-preview">
            <div class="preview-head">
              <span data-origin-meta>${escapeHtml(tr('origin.workspace.ready'))}</span>
              <div class="preview-tools">
                <button type="button" data-origin-zoom="out" data-i18n-aria-label="origin.preview.zoomOut">−</button>
                <span data-origin-zoom-label>100%</span>
                <button type="button" data-origin-zoom="in" data-i18n-aria-label="origin.preview.zoomIn">+</button>
                <button type="button" data-origin-zoom="fit" data-i18n="origin.preview.reset"></button>
              </div>
            </div>
            <div id="studioPreview" data-origin-preview></div>
          </section>
        </div>
        <footer class="studio-foot">
          <span data-i18n="origin.workspace.runsLocal"></span>
          <span class="truncate" data-origin-file-meta>${escapeHtml(tr('origin.workspace.noFile'))}</span>
        </footer>
      </div>

      <div class="toast" data-origin-toast role="status" aria-live="polite"></div>
    </div>
  `;

  const dropIn = el<HTMLElement>(root, '[data-origin-drop-in]');
  const dropBox = el<HTMLElement>(root, '[data-origin-drop]');
  const fileInput = el<HTMLInputElement>(root, '[data-origin-file-input]');
  const searchInput = el<HTMLInputElement>(root, '[data-origin-search]');
  const groupsEl = el<HTMLElement>(root, '[data-origin-groups]');
  const sheet = el<HTMLElement>(root, '[data-origin-sheet]');
  const previewEl = el<HTMLElement>(root, '[data-origin-preview]');
  const controlsEl = el<HTMLElement>(root, '[data-origin-controls]');
  const gridEl = el<HTMLElement>(root, '[data-origin-grid]');

  let toastTimer: number | undefined;
  function showToast(message: string): void {
    const toast = el<HTMLElement>(root, '[data-origin-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2300);
  }

  function applyTheme(theme: OriginTheme, save = true): void {
    // Scoped to data-origin-theme so the legacy data-theme preference is preserved.
    document.documentElement.dataset.originTheme = theme;
    root.dataset.originTheme = theme;
    if (save) {
      try { localStorage.setItem(ORIGIN_THEME_KEY, theme); } catch { /* ignore */ }
    }
    els<HTMLButtonElement>(root, '[data-set-theme]').forEach((btn) => {
      const on = btn.dataset.setTheme === theme;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#13141b' : theme === 'blueprint' ? '#0b1c34' : '#edece6';
  }

  function scrollToIndex(): void {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el<HTMLElement>(root, '#origin-index')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }

  function renderGroups(): void {
    if (!groupsEl) return;
    const q = (searchInput?.value ?? '').trim().toLocaleLowerCase();
    let visibleCount = 0;

    const matches = (entry: OriginCatalogueEntry): boolean => {
      if (!q) return true;
      const { name, desc } = catalogueEntryLabel(entry);
      const studio = ORIGIN_STUDIOS.find((s) => s.id === entry.studio);
      const haystack = [
        name, desc, entry.io, entry.toolId ?? '', entry.slug ?? '', ...entry.tags,
        studio ? tr(studio.nameKey) : '', studio ? tr(studio.taglineKey) : ''
      ].join(' ').toLocaleLowerCase();
      return q.split(/\s+/).every((part) => haystack.includes(part));
    };

    const entryElement = (entry: OriginCatalogueEntry): HTMLElement => {
      const { name, desc } = catalogueEntryLabel(entry);
      const isWip = entry.kind === 'wip';
      const tool = entry.toolId ? getToolById(entry.toolId) : undefined;
      if (state.view === 'deck') {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'deck-card';
        card.disabled = isWip;
        card.setAttribute('aria-disabled', String(isWip));
        const top = document.createElement('span');
        top.className = 'deck-card-top';
        const icon = document.createElement('span');
        icon.className = 'deck-icon';
        icon.innerHTML = tool ? iconSvg(tool.icon, 20) : iconSvg('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', 20);
        top.appendChild(icon);
        if (isWip) {
          const badge = document.createElement('span');
          badge.className = 'wip-badge';
          badge.textContent = tr('origin.wip.label');
          top.appendChild(badge);
        } else {
          const arrow = document.createElement('span');
          arrow.className = 'deck-arrow';
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '↗';
          top.appendChild(arrow);
        }
        const b = document.createElement('b');
        b.textContent = name;
        const small = document.createElement('small');
        small.textContent = isWip ? `${desc} ${tr('origin.wip.note')}` : desc;
        const tags = document.createElement('span');
        tags.className = 'deck-tags';
        const ioTag = document.createElement('i');
        ioTag.textContent = entry.io;
        tags.appendChild(ioTag);
        if (isWip) {
          const wipTag = document.createElement('i');
          wipTag.textContent = tr('origin.wip.label');
          tags.appendChild(wipTag);
        }
        card.append(top, b, small, tags);
        card.addEventListener('click', () => {
          if (!isWip && entry.toolId) launchTool(entry.toolId, state.selectedFiles);
        });
        return card;
      }
      const li = document.createElement('li');
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'row';
      row.disabled = isWip;
      row.setAttribute('aria-disabled', String(isWip));
      const ico = document.createElement('span');
      ico.className = 'ico';
      ico.innerHTML = tool ? iconSvg(tool.icon, 18) : iconSvg('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', 18);
      const rt = document.createElement('span');
      rt.className = 'rt';
      const b = document.createElement('b');
      b.textContent = name;
      const small = document.createElement('small');
      small.textContent = isWip ? `${desc} ${tr('origin.wip.note')}` : desc;
      rt.append(b, small);
      const io = document.createElement('span');
      io.className = 'io';
      io.textContent = isWip ? `${entry.io} · ${tr('origin.wip.label')}` : entry.io;
      row.append(ico, rt, io);
      row.addEventListener('click', () => {
        if (!isWip && entry.toolId) launchTool(entry.toolId, state.selectedFiles);
      });
      li.appendChild(row);
      return li;
    };

    groupsEl.innerHTML = '';
    ORIGIN_STUDIOS.forEach((studio) => {
      const entries = ORIGIN_CATALOGUE.filter(
        (e) => e.kind === 'tool' && e.studio === studio.id && matches(e)
      );
      if (!entries.length && q) return;
      visibleCount += entries.length;

      const section = document.createElement('section');
      const list = document.createElement(state.view === 'deck' ? 'div' : 'ul');
      if (state.view === 'deck') list.className = 'deck-grid';
      else list.className = 'rows';
      list.dataset.originStudioList = studio.id;
      entries.forEach((entry) => list.appendChild(entryElement(entry)));

      const countLabel =
        entries.length === 0
          ? tr('origin.wip.label')
          : entries.length === 1
            ? tr('origin.studio.toolCountOne')
            : tr('origin.studio.toolCountMany', { count: entries.length });

      if (entries.length === 0) {
        section.dataset.originStudioEmpty = 'true';
      }

      if (state.view === 'deck') {
        section.className = 'deck-group';
        const headNum = String(ORIGIN_STUDIOS.indexOf(studio) + 1).padStart(2, '0');
        section.innerHTML = `<div class="deck-group-head"><h2></h2><span>${headNum} / ${String(ORIGIN_STUDIOS.length).padStart(2, '0')} · ${escapeHtml(countLabel)}</span></div>`;
        const h2 = section.querySelector('h2');
        if (h2) h2.textContent = tr(studio.nameKey);
        if (entries.length) {
          section.appendChild(list);
        } else {
          const note = document.createElement('div');
          note.className = 'studio-empty-note';
          note.innerHTML = `<span class="wip-badge">${escapeHtml(tr('origin.wip.label'))}</span><span>${escapeHtml(tr('origin.studio.comingLater'))}</span>`;
          section.appendChild(note);
        }
      } else {
        section.className = 'grp';
        section.innerHTML = `<div class="grp-h"><h2></h2><p></p><span class="studio-count-badge"></span></div>`;
        const h2 = section.querySelector('h2');
        const p = section.querySelector('p');
        const badge = section.querySelector('.studio-count-badge');
        if (h2) h2.textContent = tr(studio.nameKey);
        if (p) p.textContent = entries.length ? tr(studio.taglineKey) : tr('origin.studio.comingLater');
        if (badge) badge.textContent = countLabel;
        if (entries.length) {
          section.appendChild(list);
        } else {
          const note = document.createElement('div');
          note.className = 'studio-empty-note';
          note.innerHTML = `<span class="wip-badge">${escapeHtml(tr('origin.wip.label'))}</span><span>${escapeHtml(tr('origin.studio.comingLater'))}</span>`;
          section.appendChild(note);
        }
      }
      groupsEl.appendChild(section);
    });

    // Work in Progress: all 31 unfinished demo entries, collapsed by default.
    // Kept in catalogue data (ORIGIN_CATALOGUE), rendered only here, always disabled.
    const wipEntries = ORIGIN_CATALOGUE.filter((e) => e.kind === 'wip');
    const wipSection = document.createElement('section');
    wipSection.className = 'origin-wip';
    wipSection.dataset.originWipSection = '';

    const wipToggle = document.createElement('button');
    wipToggle.type = 'button';
    wipToggle.className = 'wip-toggle';
    wipToggle.dataset.originWipToggle = '';
    wipToggle.setAttribute('aria-expanded', String(state.wipOpen));
    wipToggle.setAttribute('aria-controls', 'origin-wip-list');
    wipToggle.setAttribute('aria-label', tr('origin.wip.sectionAria'));

    const wipTitle = document.createElement('span');
    wipTitle.className = 'wip-toggle-title';
    wipTitle.textContent = tr('origin.wip.sectionTitle');
    const wipCount = document.createElement('span');
    wipCount.className = 'wip-toggle-count';
    wipCount.textContent = tr('origin.wip.countLabel', { count: wipEntries.length });
    const wipAction = document.createElement('span');
    wipAction.className = 'wip-toggle-action';
    wipAction.textContent = state.wipOpen ? tr('origin.wip.hide') : tr('origin.wip.show');
    const wipChevron = document.createElement('span');
    wipChevron.className = 'wip-chevron';
    wipChevron.setAttribute('aria-hidden', 'true');
    wipChevron.textContent = state.wipOpen ? '▾' : '▸';
    wipToggle.append(wipTitle, wipCount, wipAction, wipChevron);
    wipToggle.addEventListener('click', () => {
      state.wipOpen = !state.wipOpen;
      renderGroups();
      el<HTMLButtonElement>(root, '[data-origin-wip-toggle]')?.focus({ preventScroll: true });
    });

    const wipListWrap = document.createElement('div');
    wipListWrap.id = 'origin-wip-list';
    wipListWrap.className = 'origin-wip-list';
    wipListWrap.dataset.originWipList = '';
    wipListWrap.hidden = !state.wipOpen;
    wipListWrap.setAttribute('role', 'region');
    wipListWrap.setAttribute('aria-label', tr('origin.wip.sectionAria'));

    ORIGIN_STUDIOS.forEach((studio) => {
      const studioWip = wipEntries.filter((e) => e.studio === studio.id);
      if (!studioWip.length) return;
      const sub = document.createElement('div');
      sub.className = state.view === 'deck' ? 'deck-group' : 'grp';
      const heading = document.createElement(state.view === 'deck' ? 'h3' : 'h3');
      heading.className = state.view === 'deck' ? 'wip-subhead' : 'wip-subhead';
      heading.textContent = tr(studio.nameKey);
      const list = document.createElement(state.view === 'deck' ? 'div' : 'ul');
      if (state.view === 'deck') list.className = 'deck-grid';
      else list.className = 'rows';
      list.dataset.originWipStudioList = studio.id;
      studioWip.forEach((entry) => list.appendChild(entryElement(entry)));
      sub.append(heading, list);
      wipListWrap.appendChild(sub);
    });

    wipSection.append(wipToggle, wipListWrap);
    groupsEl.appendChild(wipSection);

    if (!visibleCount) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = tr('origin.index.empty', { query: q });
      groupsEl.appendChild(empty);
    }

    const count = el<HTMLElement>(root, '[data-origin-visible-count]');
    if (count) count.textContent = String(visibleCount);
  }

  function renderFooterTags(): void {
    const cloud = el<HTMLElement>(root, '[data-origin-footer-tags]');
    if (!cloud) return;
    const counts = new Map<string, number>();
    ORIGIN_CATALOGUE.filter((e) => e.kind === 'tool').forEach((entry) => {
      entry.tags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1));
    });
    const tags = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 18);
    cloud.innerHTML = '';
    cloud.classList.add('footer-tag-cloud');
    tags.forEach(([tag, n]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.originFooterTagChip = tag;
      btn.textContent = tag;
      const count = document.createElement('span');
      count.textContent = String(n);
      btn.appendChild(count);
      btn.addEventListener('click', () => {
        if (searchInput) searchInput.value = tag;
        renderGroups();
        scrollToIndex();
      });
      cloud.appendChild(btn);
    });
  }

  function renderRecent(): void {
    const ribbon = el<HTMLElement>(root, '[data-origin-recent]');
    const chips = el<HTMLElement>(root, '[data-origin-recent-chips]');
    if (!ribbon || !chips) return;
    const ids = state.recentCleared ? [] : readRecentToolIds().filter((id) => getToolById(id)).slice(0, 4);
    ribbon.hidden = ids.length === 0;
    chips.innerHTML = '';
    ids.forEach((id) => {
      const tool = getToolById(id);
      if (!tool) return;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = getToolName(tool.id, tool.name);
      chip.addEventListener('click', () => launchTool(tool.id, state.selectedFiles));
      chips.appendChild(chip);
    });
  }

  function updateSpecimen(): void {
    if (!dropIn) return;
    const toolId = SPECIMEN_TOOL_IDS[state.specimen % SPECIMEN_TOOL_IDS.length];
    const tool = getToolById(toolId);
    if (!tool) return;

    dropIn.innerHTML = `
      <div class="drop-kicker"><span>${escapeHtml(tr('origin.specimen.kicker'))}</span><span data-origin-specimen-code></span></div>
      <div class="specimen-stage" data-origin-stage role="button" tabindex="0" data-i18n-aria-label="origin.specimen.openAria">
        <div class="specimen-grid"></div><div class="specimen-ring"></div><div class="specimen-shadow"></div>
        <div class="specimen-cube" data-origin-cube>
          <div class="cube-face cube-front" data-origin-specimen-icon></div>
          <div class="cube-face cube-back"></div><div class="cube-face cube-right"></div><div class="cube-face cube-left"></div><div class="cube-face cube-top"></div><div class="cube-face cube-bottom"></div>
        </div>
        <span class="axis-label">${escapeHtml(tr('origin.specimen.axis'))}</span>
      </div>
      <div class="specimen-caption">
        <div><b data-origin-specimen-title></b><small data-origin-specimen-desc></small></div>
        <div class="specimen-actions">
          <button type="button" data-origin-prev aria-label="${escapeHtml(tr('origin.specimen.prevAria'))}">←</button>
          <button type="button" class="btn-spatial btn-spatial-primary" data-origin-launch>${escapeHtml(tr('origin.specimen.launch'))}</button>
          <button type="button" data-origin-next aria-label="${escapeHtml(tr('origin.specimen.nextAria'))}">→</button>
        </div>
      </div>
      <button type="button" class="drop-file-link" data-origin-choose><span>${escapeHtml(tr('origin.drop.chooseFile'))}</span><span aria-hidden="true">＋</span></button>
    `;

    const code = el<HTMLElement>(root, '[data-origin-specimen-code]');
    const title = el<HTMLElement>(root, '[data-origin-specimen-title]');
    const desc = el<HTMLElement>(root, '[data-origin-specimen-desc]');
    const icon = el<HTMLElement>(root, '[data-origin-specimen-icon]');
    const stage = el<HTMLElement>(root, '[data-origin-stage]');
    if (code) code.textContent = `ORG—${String((state.specimen % SPECIMEN_TOOL_IDS.length) + 1).padStart(3, '0')}`;
    if (title) title.textContent = getToolName(tool.id, tool.name);
    if (desc) desc.textContent = getToolDesc(tool.id, tool.desc);
    if (icon) icon.innerHTML = iconSvg(tool.icon, 38);
    translateDocument(stage ?? root);

    el<HTMLButtonElement>(root, '[data-origin-launch]')?.addEventListener('click', () => launchTool(tool.id, state.selectedFiles));
    el<HTMLButtonElement>(root, '[data-origin-prev]')?.addEventListener('click', () => {
      state.specimen = (state.specimen - 1 + SPECIMEN_TOOL_IDS.length) % SPECIMEN_TOOL_IDS.length;
      updateSpecimen();
    });
    el<HTMLButtonElement>(root, '[data-origin-next]')?.addEventListener('click', () => {
      state.specimen = (state.specimen + 1) % SPECIMEN_TOOL_IDS.length;
      updateSpecimen();
    });
    el<HTMLButtonElement>(root, '[data-origin-choose]')?.addEventListener('click', () => fileInput?.click());
    if (stage) {
      stage.addEventListener('click', () => launchTool(tool.id, state.selectedFiles));
      stage.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          launchTool(tool.id, state.selectedFiles);
        }
      });
      stage.addEventListener('pointermove', (event) => {
        const rect = stage.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        stage.style.setProperty('--ry', `${x * 34}deg`);
        stage.style.setProperty('--rx', `${-y * 26}deg`);
      });
      stage.addEventListener('pointerleave', () => {
        stage.style.setProperty('--ry', '-22deg');
        stage.style.setProperty('--rx', '-13deg');
      });
    }
  }

  function renderToolEmptyState(tool: Tool, incompatible: File[] = []): void {
    if (!dropIn) return;
    state.pendingToolId = tool.id;
    state.incompatibleFiles = incompatible;
    const toolName = getToolName(tool.id, tool.name);
    const formats = (TOOL_FORMATS_BY_ID[tool.id] ?? tool.accepts.map((ext) => ext.replace('.', '').toUpperCase())).join(', ');
    const minFilesNote =
      tool.needs > 1 ? ` ${tr('origin.empty.minFiles', { count: tool.needs })}` : '';

    dropIn.innerHTML = '';
    const kicker = document.createElement('div');
    kicker.className = 'drop-kicker';
    const kLeft = document.createElement('span');
    kLeft.textContent = tr('origin.empty.kicker');
    const kRight = document.createElement('span');
    kRight.textContent = ioForTool(tool);
    kicker.append(kLeft, kRight);

    const heading = document.createElement('h2');
    heading.textContent = toolName;

    const prompt = document.createElement('p');
    prompt.textContent = tr('origin.empty.prompt', { name: toolName });

    const formatsEl = document.createElement('p');
    formatsEl.className = 'origin-empty-formats';
    formatsEl.textContent = `${tr('origin.empty.acceptedFormats', { formats })}${minFilesNote}`;

    dropIn.append(kicker, heading, prompt, formatsEl);

    if (incompatible.length > 0) {
      const warn = document.createElement('p');
      warn.className = 'origin-empty-incompatible';
      warn.setAttribute('role', 'status');
      warn.textContent = tr('origin.empty.incompatible', {
        files: incompatible.map((f) => f.name).join(', '),
        name: toolName,
        formats
      });
      dropIn.appendChild(warn);
    }

    const actions = document.createElement('div');
    actions.className = 'origin-empty-actions';
    const chooseBtn = document.createElement('button');
    chooseBtn.type = 'button';
    chooseBtn.className = 'btn-spatial btn-spatial-primary';
    chooseBtn.dataset.originChoose = '';
    chooseBtn.textContent = tr('origin.empty.chooseFile');
    chooseBtn.addEventListener('click', () => fileInput?.click());

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'linkish';
    cancelBtn.dataset.originClearTool = '';
    cancelBtn.textContent = tr('origin.empty.cancel');
    cancelBtn.addEventListener('click', () => {
      state.pendingToolId = null;
      state.incompatibleFiles = [];
      renderDrop(state.selectedFiles.length ? state.selectedFiles : null, { notifyHost: false });
    });

    actions.append(chooseBtn, cancelBtn);
    dropIn.appendChild(actions);

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    chooseBtn.focus({ preventScroll: true });
  }

  function renderDrop(files: File[] | null, opts: { notifyHost?: boolean } = {}): void {
    if (!dropIn) return;
    if (!files || files.length === 0) {
      const hadFiles = state.selectedFiles.length > 0;
      state.selectedFiles = [];
      state.pendingToolId = null;
      state.incompatibleFiles = [];
      if (hadFiles && opts.notifyHost !== false) {
        options.onFilesCleared?.();
      }
      updateSpecimen();
      return;
    }

    const accepted = opts.notifyHost === false ? files : (options.onFileSelected?.(files) ?? files);
    if (accepted.length === 0) {
      // Host validation refused/skipped everything (reason already toasted there).
      state.selectedFiles = [];
      if (state.pendingToolId) {
        const pendingTool = getToolById(state.pendingToolId);
        if (pendingTool) {
          renderToolEmptyState(pendingTool, files);
          return;
        }
      }
      updateSpecimen();
      return;
    }

    if (state.pendingToolId) {
      const pendingTool = getToolById(state.pendingToolId);
      const compatible = pendingTool
        ? (options.isToolCompatible ? options.isToolCompatible(pendingTool.id, accepted) : true)
        : false;
      if (pendingTool && compatible) {
        state.pendingToolId = null;
        state.incompatibleFiles = [];
        state.selectedFiles = accepted;
        launchTool(pendingTool.id, accepted);
        return;
      }
      if (pendingTool) {
        renderToolEmptyState(pendingTool, accepted);
        return;
      }
    }

    state.selectedFiles = accepted;
    const file = accepted[0];
    const totalSize = accepted.reduce((sum, f) => sum + f.size, 0);

    dropIn.innerHTML = '';
    const heading = document.createElement('h2');
    heading.textContent = accepted.length > 1 ? `${file.name} +${accepted.length - 1}` : file.name;
    heading.title = accepted.map(f => f.name).join('\n');

    const sub = document.createElement('p');
    sub.textContent = `${formatBytes(totalSize)} · ${tr('origin.drop.whatToDo')}`;

    const picks = document.createElement('div');
    picks.className = 'picks';
    optionsForFile(file).forEach((toolId) => {
      const tool = getToolById(toolId);
      if (!tool) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pick';
      const left = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = getToolName(tool.id, tool.name);
      const small = document.createElement('small');
      small.textContent = getToolDesc(tool.id, tool.desc);
      left.append(b, small);
      const io = document.createElement('span');
      io.className = 'io';
      io.textContent = ioForTool(tool);
      button.append(left, io);
      button.addEventListener('click', () => launchTool(tool.id, accepted));
      picks.appendChild(button);
    });

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'linkish';
    reset.textContent = tr('origin.drop.chooseDifferent');
    reset.addEventListener('click', () => renderDrop(null));

    dropIn.append(heading, sub, picks, reset);
    picks.querySelector<HTMLButtonElement>('button')?.focus();
  }

  function openStudioShell(tool: Tool, file: File | null): void {
    state.openToolId = tool.id;
    const title = el<HTMLElement>(root, '[data-origin-title]');
    const desc = el<HTMLElement>(root, '[data-origin-desc]');
    const io = el<HTMLElement>(root, '[data-origin-io]');
    const meta = el<HTMLElement>(root, '[data-origin-meta]');
    const fileMeta = el<HTMLElement>(root, '[data-origin-file-meta]');
    if (title) title.textContent = getToolName(tool.id, tool.name);
    if (desc) desc.textContent = getToolDesc(tool.id, tool.desc);
    if (io) io.textContent = ioForTool(tool);
    if (meta) meta.textContent = tr('origin.workspace.waiting');
    if (fileMeta) fileMeta.textContent = file ? `${file.name} (${formatBytes(file.size)})` : tr('origin.workspace.noFile');
    document.title = `${getToolName(tool.id, tool.name)} · Origin`;

    if (previewEl) {
      previewEl.style.zoom = '1';
      const wrap = document.createElement('div');
      wrap.className = 'text-center';
      wrap.style.color = 'var(--muted)';
      wrap.style.maxWidth = '320px';
      const strong = document.createElement('div');
      strong.className = 'font-display';
      strong.style.fontSize = '40px';
      strong.style.lineHeight = '1';
      strong.style.color = 'var(--ink)';
      strong.style.marginBottom = '8px';
      strong.textContent = getToolName(tool.id, tool.name);
      const p = document.createElement('p');
      p.style.fontSize = '14px';
      p.textContent = getToolDesc(tool.id, tool.desc);
      wrap.append(strong, p);
      previewEl.replaceChildren(wrap);
    }
    if (controlsEl) controlsEl.innerHTML = '';

    setZoom(1);
    sheet?.classList.add('open');
    sheet?.setAttribute('aria-hidden', 'false');
    if (sheet) sheet.dataset.tab = 'input';
    els<HTMLButtonElement>(root, '[data-origin-tab]').forEach((btn) => {
      const on = btn.dataset.originTab === 'input';
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    document.body.style.overflow = 'hidden';
    el<HTMLButtonElement>(root, '[data-origin-back]')?.focus({ preventScroll: true });
  }

  function launchTool(toolId: string, files: File[]): void {
    const tool = getToolById(toolId);
    if (!tool) return;
    state.recentCleared = false;
    recordRecentToolId(tool.id);
    renderRecent();
    if (options.onLaunchTool) {
      options.onLaunchTool(tool.id, files);
      return;
    }
    openStudioShell(tool, files[0] ?? null);
  }

  function closeTool(): void {
    sheet?.classList.remove('open');
    sheet?.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.openToolId = null;
    document.title = 'Origin: private file tools';
  }

  function setZoom(value: number): void {
    state.zoom = Math.max(0.5, Math.min(2.5, value));
    if (previewEl) previewEl.style.zoom = String(state.zoom);
    const label = el<HTMLElement>(root, '[data-origin-zoom-label]');
    if (label) label.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function syncFooterVersion(): void {
    const vEl = el<HTMLElement>(root, '[data-origin-footer-version]');
    if (vEl) vEl.textContent = tr('origin.footer.versionLicense', { version: '2.0.0' });
  }

  function refresh(): void {
    translateDocument(root);
    syncFooterVersion();
    applyTheme(readOriginTheme(), false);
    renderGroups();
    renderRecent();
    renderFooterTags();
    if (state.pendingToolId) {
      const pendingTool = getToolById(state.pendingToolId);
      if (pendingTool) renderToolEmptyState(pendingTool, state.incompatibleFiles);
    } else if (!state.selectedFiles.length) {
      updateSpecimen();
    }
    if (state.openToolId) {
      const tool = getToolById(state.openToolId);
      if (tool) openStudioShell(tool, state.selectedFiles[0] ?? null);
    }
    const meta = el<HTMLElement>(root, '[data-origin-meta]');
    if (meta && !state.openToolId) meta.textContent = tr('origin.workspace.ready');
    const fileMeta = el<HTMLElement>(root, '[data-origin-file-meta]');
    if (fileMeta && !state.openToolId) fileMeta.textContent = tr('origin.workspace.noFile');
  }

  // Initial render + locale wiring.
  initLanguageSwitcher(root);
  applyTheme(readOriginTheme());
  translateDocument(root);
  syncFooterVersion();
  renderGroups();
  renderRecent();
  renderFooterTags();
  updateSpecimen();
  onLocaleChange(() => refresh());

  els<HTMLButtonElement>(root, '[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.setTheme;
      if (isOriginTheme(theme)) applyTheme(theme);
    });
  });

  els<HTMLElement>(root, '[data-origin-brand]').forEach((brand) => {
    brand.addEventListener('click', (event) => {
      event.preventDefault();
      closeTool();
      if (searchInput) searchInput.value = '';
      renderDrop(null);
      renderGroups();
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
  });

  fileInput?.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    if (files.length > 0) renderDrop(files);
    fileInput.value = '';
  });

  searchInput?.addEventListener('input', () => renderGroups());
  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      const first = el<HTMLElement>(root, '[data-origin-studio-list] button:not([disabled])');
      (first as HTMLElement | null)?.click();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      el<HTMLElement>(root, '[data-origin-studio-list] button:not([disabled])')?.focus();
    } else if (event.key === 'Escape') {
      searchInput.value = '';
      renderGroups();
    }
  });

  els<HTMLButtonElement>(root, '[data-origin-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.originView === 'deck' ? 'deck' : 'index';
      els<HTMLButtonElement>(root, '[data-origin-view]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderGroups();
    });
  });

  const clearRecentBtn = el<HTMLButtonElement>(root, '[data-origin-clear-recent]');
  const clearPopover = el<HTMLElement>(root, '[data-origin-clear-popover]');
  const clearCancelBtn = el<HTMLButtonElement>(root, '[data-origin-clear-cancel]');
  const clearConfirmBtn = el<HTMLButtonElement>(root, '[data-origin-clear-confirm]');
  let clearPopoverTimer: number | undefined;
  let clearPopoverOpen = false;
  let clearPopoverRaf = 0;

  function prefersReducedMotion(): boolean {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function clampClearPopover(): void {
    if (!clearPopover || clearPopover.hidden) return;
    clearPopover.style.transform = '';
    const rect = clearPopover.getBoundingClientRect();
    const pad = 12;
    let shiftX = 0;
    if (rect.left < pad) {
      shiftX = pad - rect.left;
    } else if (rect.right > window.innerWidth - pad) {
      shiftX = window.innerWidth - pad - rect.right;
    }
    if (shiftX !== 0) {
      clearPopover.style.setProperty('--popover-shift-x', `${Math.round(shiftX)}px`);
    } else {
      clearPopover.style.removeProperty('--popover-shift-x');
    }
  }

  function closeClearPopover(restoreFocus = false): void {
    if (!clearPopover) return;
    clearPopoverOpen = false;
    window.cancelAnimationFrame(clearPopoverRaf);
    clearPopoverRaf = 0;
    window.clearTimeout(clearPopoverTimer);
    if (clearPopover.hidden) return;
    clearPopover.classList.remove('is-open');
    clearRecentBtn?.setAttribute('aria-expanded', 'false');
    if (prefersReducedMotion()) {
      clearPopover.hidden = true;
      clearPopover.style.removeProperty('--popover-shift-x');
    } else {
      clearPopoverTimer = window.setTimeout(() => {
        if (!clearPopoverOpen && clearPopover) {
          clearPopover.hidden = true;
          clearPopover.style.removeProperty('--popover-shift-x');
        }
      }, 170);
    }
    if (restoreFocus && clearRecentBtn && !clearRecentBtn.hidden) {
      clearRecentBtn.focus();
    }
  }

  function openClearPopover(): void {
    if (!clearPopover) return;
    clearPopoverOpen = true;
    window.clearTimeout(clearPopoverTimer);
    window.cancelAnimationFrame(clearPopoverRaf);
    clearPopover.hidden = false;
    clearRecentBtn?.setAttribute('aria-expanded', 'true');
    if (prefersReducedMotion()) {
      clearPopover.classList.add('is-open');
      clampClearPopover();
      clearCancelBtn?.focus();
      return;
    }
    clearPopoverRaf = window.requestAnimationFrame(() => {
      clearPopoverRaf = 0;
      if (!clearPopoverOpen || !clearPopover) return;
      clearPopover.classList.add('is-open');
      clampClearPopover();
      clearCancelBtn?.focus();
    });
  }

  clearRecentBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!clearPopoverOpen || clearPopover?.hidden) openClearPopover();
    else closeClearPopover(false);
  });

  clearCancelBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeClearPopover(true);
  });

  clearConfirmBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.recentCleared = true;
    try { localStorage.removeItem(RECENT_TOOLS_KEY); } catch { /* ignore */ }
    closeClearPopover(false);
    renderRecent();
    showToast(tr('origin.recent.cleared'));
    if (searchInput) searchInput.focus({ preventScroll: true });
  });

  clearPopover?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeClearPopover(true);
      return;
    }
    if (e.key === 'Tab' && clearCancelBtn && clearConfirmBtn) {
      if (e.shiftKey && document.activeElement === clearCancelBtn) {
        e.preventDefault();
        clearConfirmBtn.focus();
      } else if (!e.shiftKey && document.activeElement === clearConfirmBtn) {
        e.preventDefault();
        clearCancelBtn.focus();
      }
    }
  });

  window.addEventListener('resize', () => {
    if (clearPopoverOpen) clampClearPopover();
  });

  document.addEventListener('click', (e) => {
    if (!clearPopoverOpen || !clearPopover || clearPopover.hidden) return;
    const target = e.target as Node;
    if (!clearPopover.contains(target) && target !== clearRecentBtn) {
      closeClearPopover(false);
    }
  });

  el<HTMLButtonElement>(root, '[data-origin-back]')?.addEventListener('click', closeTool);

  els<HTMLButtonElement>(root, '[data-origin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (sheet) sheet.dataset.tab = btn.dataset.originTab === 'preview' ? 'preview' : 'input';
      els<HTMLButtonElement>(root, '[data-origin-tab]').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
    });
  });

  const splitter = el<HTMLElement>(root, '[data-origin-splitter]');
  if (splitter && gridEl) {
    let resizing = false;
    splitter.addEventListener('pointerdown', (event) => {
      resizing = true;
      splitter.classList.add('dragging');
      splitter.setPointerCapture(event.pointerId);
      document.body.style.cursor = 'col-resize';
    });
    splitter.addEventListener('pointermove', (event) => {
      if (!resizing) return;
      const rect = gridEl.getBoundingClientRect();
      const left = Math.max(300, Math.min(rect.width - 360, event.clientX - rect.left));
      const ratio = left / rect.width;
      gridEl.style.setProperty('--studio-left', `${ratio}fr`);
      gridEl.style.setProperty('--studio-right', `${1 - ratio}fr`);
    });
    const stop = () => {
      resizing = false;
      splitter.classList.remove('dragging');
      document.body.style.cursor = '';
    };
    splitter.addEventListener('pointerup', stop);
    splitter.addEventListener('pointercancel', stop);
  }

  els<HTMLButtonElement>(root, '[data-origin-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.originZoom;
      if (action === 'fit') setZoom(1);
      else if (action === 'in') setZoom(state.zoom + 0.15);
      else if (action === 'out') setZoom(state.zoom - 0.15);
    });
  });

  els<HTMLElement>(root, '[data-origin-soon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = (btn as HTMLElement).dataset.originSoon;
      showToast(`${key ? tr(key) : ''} — ${tr('origin.footer.comingSoon')}`);
    });
  });

  els<HTMLElement>(root, '[data-origin-footer-tag]').forEach((link) => {
    link.addEventListener('click', () => {
      const tag = (link as HTMLElement).dataset.originFooterTag;
      if (tag && searchInput) {
        searchInput.value = tag;
        renderGroups();
      }
    });
  });

  function externalWorkspaceOpen(): boolean {
    const panel = document.getElementById('panel');
    if (panel && !panel.hidden) return true;
    if (document.querySelector('.wb-overlay')) return true;
    return false;
  }

  let dragDepth = 0;
  const curtain = el<HTMLElement>(root, '[data-origin-curtain]');
  window.addEventListener('dragenter', (event) => {
    if (!originShellActive() || state.openToolId || externalWorkspaceOpen() || !event.dataTransfer?.types?.includes('Files')) return;
    dragDepth++;
    curtain?.classList.add('show');
  });
  window.addEventListener('dragover', (event) => {
    if (!originShellActive() || externalWorkspaceOpen()) return;
    if (!state.openToolId) event.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    if (!originShellActive() || state.openToolId || externalWorkspaceOpen()) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) curtain?.classList.remove('show');
  });
  window.addEventListener('drop', (event) => {
    if (!originShellActive() || state.openToolId || externalWorkspaceOpen()) return;
    event.preventDefault();
    dragDepth = 0;
    curtain?.classList.remove('show');
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) {
      renderDrop(files);
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
  });
  dropBox?.addEventListener('pointerenter', () => dropBox.classList.add('over'));
  dropBox?.addEventListener('pointerleave', () => dropBox.classList.remove('over'));

  // Paste a file or text anywhere that is not a text field (reference behaviour).
  window.addEventListener('paste', (event) => {
    if (!originShellActive() || state.openToolId || externalWorkspaceOpen()) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length > 0) {
      event.preventDefault();
      renderDrop(files);
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    const text = event.clipboardData?.getData('text') ?? '';
    if (text.trim()) {
      event.preventDefault();
      const pasted = new File([text], 'pasted.txt', { type: 'text/plain;charset=utf-8' });
      renderDrop([pasted]);
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
  });

  // Arrow-key navigation through catalogue rows/cards (reference behaviour).
  groupsEl?.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const focusable = els<HTMLElement>(groupsEl, '[data-origin-studio-list] button:not([disabled])');
    const index = focusable.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    const next = focusable[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) next.focus();
    else if (event.key === 'ArrowUp') searchInput?.focus();
  });

  window.addEventListener('keydown', (event) => {
    if (!originShellActive() || externalWorkspaceOpen()) return;
    if (event.key === 'Escape' && clearPopoverOpen && clearPopover && !clearPopover.hidden) {
      event.preventDefault();
      event.stopPropagation();
      closeClearPopover(true);
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const typing = Boolean(active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
    if (options.disableGlobalShortcuts && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (state.openToolId) closeTool();
      scrollToIndex();
      window.setTimeout(() => searchInput?.focus(), 30);
    } else if (event.key === '/' && !typing && !state.openToolId) {
      event.preventDefault();
      scrollToIndex();
      window.setTimeout(() => searchInput?.focus(), 30);
    } else if (event.key === 'Escape') {
      if (state.openToolId) closeTool();
      else if (state.pendingToolId) {
        state.pendingToolId = null;
        state.incompatibleFiles = [];
        renderDrop(state.selectedFiles.length ? state.selectedFiles : null, { notifyHost: false });
      }
      else if (state.selectedFiles.length) renderDrop(null);
    }
  });

  return {
    openTool: (toolId, file = null) => launchTool(toolId, file ? [file] : state.selectedFiles),
    closeTool,
    refresh,
    showStagedFile: (file: File) => renderDrop([file], { notifyHost: false }),
    showToolPrompt: (tool: Tool, incompatibleFiles: File[] = []) => renderToolEmptyState(tool, incompatibleFiles)
  };
}
