import { t } from '../i18n';
import { getToolDesc, getToolName } from '../i18n/tool-i18n';
import { getCategoryForToolId, TOOL_FORMATS_BY_ID } from '../tools/categories';
import type { Tool } from '../tools/types';
import { extOf } from '../utils/format';

export interface WorkspaceOnboardingOptions {
  tool: Tool;
  accepts?: string[];
  multiple?: boolean;
  title?: string;
  description?: string;
  privacyMessage?: string;
  chooseLabel?: string;
  chooseBtnDataAttr?: string;
  rootDataAttr?: string;
  fileInputDataAttr?: string;
  initialStatus?: string;
  initialError?: string;
  sampleAction?: {
    label: string;
    dataAttr?: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    dataAttr?: string;
    onClick: () => void;
  };
  onFilesSelected: (files: File[]) => void;
  /** Optional external file input element if the host manages its own picker. */
  externalFileInput?: HTMLInputElement;
}

export interface WorkspaceOnboardingHandle {
  root: HTMLElement;
  fileInput: HTMLInputElement;
  chooseBtn: HTMLButtonElement;
  showStatus: (message: string) => void;
  clearStatus: () => void;
  showError: (message: string) => void;
  clearError: () => void;
  validateAndSelect: (files: File[]) => void;
  focusPrimary: () => void;
}

function formatListForTool(tool: Tool, accepts: string[]): string[] {
  const fromMap = TOOL_FORMATS_BY_ID[tool.id];
  if (fromMap && fromMap.length > 0) return fromMap;
  if (accepts.length > 0) return accepts.map(ext => ext.replace(/^\./, '').toUpperCase());
  return [];
}

export function isFileAcceptedByTool(file: File, accepts: string[]): boolean {
  if (!accepts || accepts.length === 0 || accepts.includes('*')) return true;
  const ext = extOf(file.name).toLowerCase();
  return accepts.some(a => a.toLowerCase() === ext);
}

export function createWorkspaceOnboarding(opts: WorkspaceOnboardingOptions): WorkspaceOnboardingHandle {
  const { tool } = opts;
  const accepts = opts.accepts ?? tool.accepts;
  const multiple = opts.multiple ?? tool.needs !== 1;
  const catMeta = getCategoryForToolId(tool.id);
  const formats = formatListForTool(tool, accepts);
  const toolTitle = opts.title ?? getToolName(tool.id, tool.name);
  const toolDesc = opts.description ?? getToolDesc(tool.id, tool.desc);

  const root = document.createElement('div');
  root.className = 'wb-onboarding';
  root.dataset.cat = catMeta.id;
  if (opts.rootDataAttr) root.setAttribute(opts.rootDataAttr, '');

  const dropCard = document.createElement('div');
  dropCard.className = 'wb-onboarding-card';
  dropCard.setAttribute('role', 'region');
  dropCard.setAttribute('aria-label', t('wb.onboarding.regionAria', { tool: toolTitle }));

  // Category-tinted icon header
  const iconWrap = document.createElement('div');
  iconWrap.className = 'wb-onboarding-icon';
  iconWrap.setAttribute('aria-hidden', 'true');
  const iconSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  iconSvg.setAttribute('viewBox', '0 0 24 24');
  iconSvg.setAttribute('width', '26');
  iconSvg.setAttribute('height', '26');
  iconSvg.setAttribute('fill', 'none');
  iconSvg.setAttribute('stroke', 'currentColor');
  iconSvg.setAttribute('stroke-width', '1.75');
  iconSvg.setAttribute('stroke-linecap', 'round');
  iconSvg.setAttribute('stroke-linejoin', 'round');
  iconSvg.innerHTML =
    tool.icon ||
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>';
  iconWrap.appendChild(iconSvg);

  const heading = document.createElement('h3');
  heading.className = 'wb-onboarding-title';
  heading.textContent = toolTitle;

  const desc = document.createElement('p');
  desc.className = 'wb-onboarding-desc';
  desc.textContent = toolDesc;

  // Semantic drop container (no nested role="button" around real <button> children)
  const dropZone = document.createElement('div');
  dropZone.className = 'wb-onboarding-dropzone';

  const dropLabel = document.createElement('p');
  dropLabel.className = 'wb-onboarding-drop-label';
  dropLabel.textContent = multiple
    ? t('wb.onboarding.dropMulti')
    : t('wb.onboarding.dropSingle');

  const actions = document.createElement('div');
  actions.className = 'wb-onboarding-actions';

  const chooseBtn = document.createElement('button');
  chooseBtn.type = 'button';
  chooseBtn.className = 'wb-btn wb-btn-primary wb-onboarding-primary';
  chooseBtn.textContent =
    opts.chooseLabel ?? (multiple ? t('wb.onboarding.chooseFiles') : t('wb.onboarding.chooseFile'));
  if (opts.chooseBtnDataAttr) chooseBtn.setAttribute(opts.chooseBtnDataAttr, '');
  chooseBtn.dataset.wbOnboardingChoose = '';
  actions.appendChild(chooseBtn);

  if (opts.secondaryAction) {
    const secBtn = document.createElement('button');
    secBtn.type = 'button';
    secBtn.className = 'wb-btn';
    secBtn.textContent = opts.secondaryAction.label;
    if (opts.secondaryAction.dataAttr) secBtn.setAttribute(opts.secondaryAction.dataAttr, '');
    secBtn.addEventListener('click', e => {
      e.stopPropagation();
      opts.secondaryAction!.onClick();
    });
    actions.appendChild(secBtn);
  }

  if (opts.sampleAction) {
    const sampleBtn = document.createElement('button');
    sampleBtn.type = 'button';
    sampleBtn.className = 'wb-btn';
    sampleBtn.textContent = opts.sampleAction.label;
    if (opts.sampleAction.dataAttr) sampleBtn.setAttribute(opts.sampleAction.dataAttr, '');
    sampleBtn.addEventListener('click', e => {
      e.stopPropagation();
      opts.sampleAction!.onClick();
    });
    actions.appendChild(sampleBtn);
  }

  dropZone.append(dropLabel, actions);

  const pasteHint = document.createElement('span');
  pasteHint.className = 'wb-onboarding-paste-hint';
  pasteHint.textContent = t('wb.onboarding.pasteHint');
  dropZone.appendChild(pasteHint);

  // Accepted formats pill list
  const formatsRow = document.createElement('div');
  formatsRow.className = 'wb-onboarding-formats';
  if (formats.length > 0) {
    const lbl = document.createElement('span');
    lbl.className = 'wb-onboarding-formats-label';
    lbl.textContent = t('wb.onboarding.supportedFormats');
    formatsRow.appendChild(lbl);
    for (const fmt of formats) {
      const chip = document.createElement('span');
      chip.className = 'wb-onboarding-format-chip';
      chip.textContent = fmt;
      formatsRow.appendChild(chip);
    }
    if (tool.needs > 1) {
      const minNote = document.createElement('span');
      minNote.className = 'wb-onboarding-min-note';
      minNote.textContent = t('wb.onboarding.minFiles', { count: tool.needs });
      formatsRow.appendChild(minNote);
    }
  }

  // Dedicated non-error status/progress element (e.g. "1 of 2 files added")
  const statusEl = document.createElement('p');
  statusEl.className = 'wb-onboarding-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.hidden = !opts.initialStatus;
  if (opts.initialStatus) statusEl.textContent = opts.initialStatus;

  // Inline validation error (separate from progress status so they don't clobber each other)
  const errorEl = document.createElement('p');
  errorEl.className = 'wb-onboarding-error';
  errorEl.setAttribute('role', 'status');
  errorEl.setAttribute('aria-live', 'polite');
  errorEl.hidden = !opts.initialError;
  if (opts.initialError) errorEl.textContent = opts.initialError;

  // Local-only privacy footer
  const privacy = document.createElement('p');
  privacy.className = 'wb-onboarding-privacy';
  const dot = document.createElement('span');
  dot.className = 'wb-status-dot';
  dot.setAttribute('aria-hidden', 'true');
  const pText = document.createElement('span');
  pText.textContent = opts.privacyMessage ?? t('wb.onboarding.privacy');
  privacy.append(dot, pText);

  // File input
  const fileInput = opts.externalFileInput ?? document.createElement('input');
  if (!opts.externalFileInput) {
    fileInput.type = 'file';
    if (accepts.length > 0) fileInput.accept = accepts.join(',');
    fileInput.multiple = multiple;
    fileInput.hidden = true;
    if (opts.fileInputDataAttr) fileInput.setAttribute(opts.fileInputDataAttr, '');
  }

  const showStatus = (message: string) => {
    statusEl.textContent = message;
    statusEl.hidden = false;
  };
  const clearStatus = () => {
    statusEl.textContent = '';
    statusEl.hidden = true;
  };

  const showError = (message: string) => {
    errorEl.textContent = message;
    errorEl.hidden = false;
  };
  const clearError = () => {
    errorEl.textContent = '';
    errorEl.hidden = true;
  };

  const validateAndSelect = (raw: File[]) => {
    if (raw.length === 0) return;
    const valid = raw.filter(f => isFileAcceptedByTool(f, accepts));
    const rejected = raw.filter(f => !isFileAcceptedByTool(f, accepts));
    if (valid.length === 0) {
      const names = rejected.map(f => f.name).join(', ');
      const fmtText = formats.length > 0 ? formats.join(', ') : (accepts.join(', ') || t('wb.onboarding.supportedFileFallback'));
      showError(t('wb.onboarding.unsupportedFile', { files: names, formats: fmtText }));
      return;
    }
    if (rejected.length > 0) {
      showError(t('wb.onboarding.skippedFiles', { files: rejected.map(f => f.name).join(', ') }));
    } else {
      clearError();
    }
    opts.onFilesSelected(valid);
  };

  chooseBtn.addEventListener('click', e => {
    e.stopPropagation();
    fileInput.click();
  });

  dropZone.addEventListener('click', e => {
    if (e.target === dropZone || e.target === dropLabel) {
      fileInput.click();
    }
  });

  let dragDepth = 0;
  dropZone.addEventListener('dragenter', e => {
    e.preventDefault();
    dragDepth++;
    dropZone.classList.add('is-dragover');
  });
  dropZone.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.classList.add('is-dragover');
  });
  dropZone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropZone.classList.remove('is-dragover');
  });
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    dropZone.classList.remove('is-dragover');
    const dropped = Array.from(e.dataTransfer?.files ?? []);
    validateAndSelect(dropped);
  });

  if (!opts.externalFileInput) {
    fileInput.addEventListener('change', () => {
      const picked = Array.from(fileInput.files ?? []);
      fileInput.value = '';
      validateAndSelect(picked);
    });
  }

  dropCard.append(iconWrap, heading, desc, dropZone, formatsRow, statusEl, errorEl, privacy);
  if (!opts.externalFileInput) {
    root.append(dropCard, fileInput);
  } else {
    root.append(dropCard);
  }

  return {
    root,
    fileInput,
    chooseBtn,
    showStatus,
    clearStatus,
    showError,
    clearError,
    validateAndSelect,
    focusPrimary: () => chooseBtn.focus()
  };
}
