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
  showError: (message: string) => void;
  clearError: () => void;
  focusPrimary: () => void;
}

function formatListForTool(tool: Tool, accepts: string[]): string[] {
  const fromMap = TOOL_FORMATS_BY_ID[tool.id];
  if (fromMap && fromMap.length > 0) return fromMap;
  if (accepts.length > 0) return accepts.map(ext => ext.replace(/^\./, '').toUpperCase());
  return [];
}

export function isFileAcceptedByTool(file: File, accepts: string[]): boolean {
  if (!accepts || accepts.length === 0) return true;
  const ext = extOf(file.name);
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
  dropCard.setAttribute('aria-label', `${toolTitle} file import`);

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

  // Drop area
  const dropZone = document.createElement('div');
  dropZone.className = 'wb-onboarding-dropzone';
  dropZone.setAttribute('tabindex', '0');
  dropZone.setAttribute('role', 'button');
  dropZone.setAttribute(
    'aria-label',
    multiple ? `Drop files here or press Enter to choose files for ${toolTitle}` : `Drop a file here or press Enter to choose a file for ${toolTitle}`
  );

  const dropLabel = document.createElement('p');
  dropLabel.className = 'wb-onboarding-drop-label';
  dropLabel.textContent = multiple
    ? 'Drag and drop files here, or choose from your device'
    : 'Drag and drop a file here, or choose from your device';

  const actions = document.createElement('div');
  actions.className = 'wb-onboarding-actions';

  const chooseBtn = document.createElement('button');
  chooseBtn.type = 'button';
  chooseBtn.className = 'wb-btn wb-btn-primary wb-onboarding-primary';
  chooseBtn.textContent = opts.chooseLabel ?? (multiple ? 'Choose files' : 'Choose file');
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

  // Accepted formats pill list
  const formatsRow = document.createElement('div');
  formatsRow.className = 'wb-onboarding-formats';
  if (formats.length > 0) {
    const lbl = document.createElement('span');
    lbl.className = 'wb-onboarding-formats-label';
    lbl.textContent = 'Supported formats:';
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
      minNote.textContent = `(select at least ${tool.needs})`;
      formatsRow.appendChild(minNote);
    }
  }

  // Inline validation error
  const errorEl = document.createElement('p');
  errorEl.className = 'wb-onboarding-error';
  errorEl.setAttribute('role', 'status');
  errorEl.setAttribute('aria-live', 'polite');
  errorEl.hidden = true;

  // Local-only privacy footer
  const privacy = document.createElement('p');
  privacy.className = 'wb-onboarding-privacy';
  const dot = document.createElement('span');
  dot.className = 'wb-status-dot';
  dot.setAttribute('aria-hidden', 'true');
  const pText = document.createElement('span');
  pText.textContent = opts.privacyMessage ?? 'Your files stay on this device. Nothing is uploaded.';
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

  const showError = (message: string) => {
    errorEl.textContent = message;
    errorEl.hidden = false;
  };
  const clearError = () => {
    errorEl.textContent = '';
    errorEl.hidden = true;
  };

  const handleFiles = (raw: File[]) => {
    if (raw.length === 0) return;
    const valid = raw.filter(f => isFileAcceptedByTool(f, accepts));
    const rejected = raw.filter(f => !isFileAcceptedByTool(f, accepts));
    if (valid.length === 0) {
      const names = rejected.map(f => f.name).join(', ');
      const fmtText = formats.length > 0 ? formats.join(', ') : accepts.join(', ');
      showError(`Unsupported file: ${names}. Choose ${fmtText || 'a supported file'}.`);
      return;
    }
    if (rejected.length > 0) {
      showError(`Skipped unsupported file(s): ${rejected.map(f => f.name).join(', ')}.`);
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
  dropZone.addEventListener('keydown', e => {
    if (e.target === dropZone && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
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
    handleFiles(dropped);
  });

  if (!opts.externalFileInput) {
    fileInput.addEventListener('change', () => {
      const picked = Array.from(fileInput.files ?? []);
      fileInput.value = '';
      handleFiles(picked);
    });
  }

  dropCard.append(iconWrap, heading, desc, dropZone, formatsRow, errorEl, privacy);
  if (!opts.externalFileInput) {
    root.append(dropCard, fileInput);
  } else {
    root.append(dropCard);
  }

  return {
    root,
    fileInput,
    chooseBtn,
    showError,
    clearError,
    focusPrimary: () => chooseBtn.focus()
  };
}
