import { GITHUB_ISSUES_URL } from '../config/support';
import { t } from '../i18n';
import { getOptionChoiceLabel, getOptionLabel, getOptionPlaceholder, getToolName } from '../i18n/tool-i18n';
import { createPreviewWorkspace } from '../preview/viewers';
import { TOOL_FORMATS_BY_ID } from '../tools/categories';
import type { Tool, ToolResult } from '../tools/types';
import { downloadBlob, escapeHtml, extOf } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import { createWorkspaceOnboarding } from '../workbench/onboarding';
import { trapModalFocus } from './focus-trap';

export interface PanelController {
  openForTool(tool: Tool, files: File[], opts?: { incompatibleFiles?: File[] }): Promise<void>;
  close(): void;
  isOpen(): boolean;
}

const STAGEABLE_EXTS = new Set(['.pdf', '.txt', '.md', '.docx', '.bib']);

function buildReportUrl(toolName: string): string {
  const title = encodeURIComponent(`[Tool issue] ${toolName}`);
  return `${GITHUB_ISSUES_URL}/new?title=${title}`;
}

export function initResultPanel(
  onExported: (tool: Tool, files: File[]) => void,
  onStageOutput?: (file: File, tool: Tool) => void
): PanelController {
  const backdrop = document.getElementById('panel-backdrop') as HTMLElement;
  const panel = document.getElementById('panel') as HTMLElement;
  const titleEl = document.getElementById('panel-title') as HTMLElement;
  const closeBtn = document.getElementById('panel-close') as HTMLButtonElement;
  const summaryEl = document.getElementById('panel-summary') as HTMLElement;
  const errorEl = document.getElementById('panel-error') as HTMLElement;
  const optionsWrap = document.getElementById('panel-options-wrap') as HTMLElement;
  const optionsBody = document.getElementById('panel-options-body') as HTMLElement;
  const previewStageEl = document.getElementById('panel-preview-stage') as HTMLElement;
  const previewEl = document.getElementById('panel-preview') as HTMLElement;
  const copyItemsEl = document.getElementById('panel-copy-items') as HTMLElement | null;
  const previewWorkspace = createPreviewWorkspace(previewStageEl, previewEl);
  const exportBtn = document.getElementById('export-btn') as HTMLButtonElement;
  const copyBtn = document.getElementById('panel-copy-btn') as HTMLButtonElement | null;
  const regenerateBtn = document.getElementById('panel-regenerate-btn') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('panel-clear-btn') as HTMLButtonElement | null;
  const stageBtn = document.getElementById('stage-output-btn') as HTMLButtonElement | null;
  const reportBtn = document.getElementById('report-problem-btn') as HTMLAnchorElement | null;

  let activeTool: Tool | null = null;
  let activeFiles: File[] = [];
  let activeResult: ToolResult | null = null;
  let optionValues: Record<string, string | boolean> = {};
  let closeTimer: number | undefined;
  let debounceTimer: number | undefined;
  let openRaf = 0;
  let activeController: AbortController | null = null;
  let rejectPendingAbort: (() => void) | null = null;
  let lastFocused: HTMLElement | null = null;
  let runSeq = 0;

  function renderCopyItems(items?: string[]): void {
    if (!copyItemsEl) return;
    copyItemsEl.innerHTML = '';
    if (!items || items.length === 0) {
      copyItemsEl.hidden = true;
      return;
    }
    copyItemsEl.hidden = false;
    const list = document.createElement('ul');
    list.className = 'copy-items-list';
    items.forEach((value, idx) => {
      const li = document.createElement('li');
      li.className = 'copy-item-row';
      const code = document.createElement('code');
      code.className = 'copy-item-value';
      code.textContent = value;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-secondary btn-sm';
      btn.dataset.copyItemIndex = String(idx);
      btn.textContent = t('panel.copyItem');
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(value);
          btn.textContent = t('panel.copied');
          window.setTimeout(() => {
            if (btn.isConnected) btn.textContent = t('panel.copyItem');
          }, 1200);
        } catch {
          summaryEl.textContent = t('panel.copyFailed');
        }
      });
      li.append(code, btn);
      list.appendChild(li);
    });
    copyItemsEl.appendChild(list);
  }

  function updateActionButtons(): void {
    const hasOutputs = Boolean(activeResult && activeResult.outputs.length > 0);
    const hasCopyable = Boolean(
      activeResult && ((activeResult.copyableItems?.length ?? 0) > 0 || activeResult.previewText.length > 0)
    );
    if (copyBtn) {
      copyBtn.hidden = !hasCopyable && !hasOutputs;
      copyBtn.disabled = !hasCopyable && !hasOutputs;
    }
    if (regenerateBtn) {
      regenerateBtn.hidden = !activeTool?.allowRegenerate;
      regenerateBtn.disabled = !activeTool?.allowRegenerate;
    }
    if (clearBtn) {
      clearBtn.hidden = !activeTool?.allowClear;
      clearBtn.disabled = !activeTool?.allowClear;
    }
  }

  function clearFieldErrors(): void {
    optionsBody.querySelectorAll<HTMLElement>('.field-error').forEach(el => {
      el.hidden = true;
      el.textContent = '';
    });
    optionsBody.querySelectorAll<HTMLElement>('.is-invalid').forEach(el => {
      el.classList.remove('is-invalid');
      el.removeAttribute('aria-invalid');
    });
  }

  function showFieldError(fieldKey: string, message: string): boolean {
    const errNode = optionsBody.querySelector<HTMLElement>(`[data-error-for="${fieldKey}"]`);
    const inputNode = optionsBody.querySelector<HTMLElement>(`[data-field-key="${fieldKey}"]`);
    if (!errNode) return false;

    errNode.textContent = message;
    errNode.hidden = false;
    if (inputNode) {
      inputNode.classList.add('is-invalid');
      inputNode.setAttribute('aria-invalid', 'true');
    }
    return true;
  }

  function scheduleRun(): void {
    window.clearTimeout(debounceTimer);
    runSeq++;
    activeController?.abort();
    activeController = null;
    activeResult = null;
    summaryEl.textContent = t('panel.processing');
    errorEl.hidden = true;
    errorEl.textContent = '';
    previewWorkspace.showLoading();
    exportBtn.disabled = true;
    if (stageBtn) {
      stageBtn.hidden = true;
      stageBtn.disabled = true;
    }
    debounceTimer = window.setTimeout(() => {
      void executeTool();
    }, 220);
  }

  function updateStageButton(): void {
    if (!stageBtn) return;
    const canStage =
      Boolean(onStageOutput) &&
      Boolean(activeResult) &&
      activeResult!.outputs.length === 1 &&
      STAGEABLE_EXTS.has(extOf(activeResult!.outputs[0].name));
    stageBtn.hidden = !canStage;
    stageBtn.disabled = !canStage;
  }

  function renderReorderList(): void {
    const list = optionsBody.querySelector<HTMLUListElement>('.reorder-list');
    if (!list) return;
    list.innerHTML = '';

    activeFiles.forEach((file, idx) => {
      const li = document.createElement('li');
      li.className = 'reorder-item';

      const name = document.createElement('span');
      name.className = 'reorder-name';
      name.textContent = `${idx + 1}. ${file.name}`;
      name.title = file.name;

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'reorder-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = idx === 0;
      upBtn.setAttribute('aria-label', t('panel.moveUp', { name: file.name }));
      upBtn.addEventListener('click', () => {
        if (idx === 0) return;
        const copy = [...activeFiles];
        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
        activeFiles = copy;
        renderReorderList();
        void executeTool();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'reorder-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = idx === activeFiles.length - 1;
      downBtn.setAttribute('aria-label', t('panel.moveDown', { name: file.name }));
      downBtn.addEventListener('click', () => {
        if (idx >= activeFiles.length - 1) return;
        const copy = [...activeFiles];
        [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
        activeFiles = copy;
        renderReorderList();
        void executeTool();
      });

      li.append(name, upBtn, downBtn);
      list.appendChild(li);
    });
  }

  function buildOptionsUI(tool: Tool): HTMLElement | null {
    optionsBody.innerHTML = '';
    optionValues = {};
    let firstInput: HTMLElement | null = null;

    const fields = tool.optionFields ?? [];
    const showReorder = Boolean(tool.allowReorder && activeFiles.length > 1);
    optionsWrap.hidden = fields.length === 0 && !showReorder;

    for (const field of fields) {
      optionValues[field.key] = field.defaultValue;
      const fieldLabel = getOptionLabel(field.key, field.label);

      if (field.type === 'checkbox') {
        const label = document.createElement('label');
        label.className = 'check-field';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = field.defaultValue;
        cb.dataset.fieldKey = field.key;
        cb.addEventListener('change', () => {
          optionValues[field.key] = cb.checked;
          scheduleRun();
        });
        const span = document.createElement('span');
        span.textContent = fieldLabel;
        label.append(cb, span);
        optionsBody.appendChild(label);
        continue;
      }

      const wrap = document.createElement('div');
      wrap.className = 'field';
      const id = `opt-${field.key}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = fieldLabel;

      let control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

      if (field.type === 'select') {
        const select = document.createElement('select');
        select.id = id;
        select.className = 'input';
        select.dataset.fieldKey = field.key;
        for (const choice of field.choices) {
          const opt = document.createElement('option');
          opt.value = choice.value;
          opt.textContent = getOptionChoiceLabel(field.key, choice.value, choice.label);
          if (choice.value === field.defaultValue) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener('change', () => {
          optionValues[field.key] = select.value;
          scheduleRun();
        });
        control = select;
      } else if (field.type === 'textarea') {
        const ta = document.createElement('textarea');
        ta.id = id;
        ta.className = 'textarea';
        ta.value = field.defaultValue;
        ta.dataset.fieldKey = field.key;
        const ph = getOptionPlaceholder(field.key, field.placeholder);
        if (ph) ta.placeholder = ph;
        const syncTextarea = () => {
          if (optionValues[field.key] === ta.value) return;
          optionValues[field.key] = ta.value;
          scheduleRun();
        };
        ta.addEventListener('input', syncTextarea);
        ta.addEventListener('change', syncTextarea);
        control = ta;
        if (!firstInput) firstInput = ta;
      } else {
        const input = document.createElement('input');
        input.id = id;
        input.className = 'input';
        input.type = field.type;
        input.value = field.defaultValue;
        input.dataset.fieldKey = field.key;
        const ph = getOptionPlaceholder(field.key, field.placeholder);
        if (ph) input.placeholder = ph;
        if (field.type === 'number' && typeof field.min === 'number') {
          input.min = String(field.min);
        }
        const syncInput = () => {
          if (optionValues[field.key] === input.value) return;
          optionValues[field.key] = input.value;
          scheduleRun();
        };
        input.addEventListener('input', syncInput);
        input.addEventListener('change', syncInput);
        control = input;
        if (!firstInput) firstInput = input;
      }

      const errNode = document.createElement('div');
      errNode.className = 'field-error';
      errNode.setAttribute('role', 'alert');
      errNode.dataset.errorFor = field.key;
      errNode.hidden = true;

      wrap.append(label, control, errNode);
      optionsBody.appendChild(wrap);
    }

    if (showReorder) {
      const reorderWrap = document.createElement('div');
      reorderWrap.className = 'field';
      const orderHeading =
        tool.id === 'images-to-pdf'
          ? t('panel.imageOrder', { count: activeFiles.length })
          : t('panel.fileOrder', { count: activeFiles.length });
      reorderWrap.innerHTML = `<label>${escapeHtml(orderHeading)}</label><ul class="reorder-list"></ul>`;
      optionsBody.appendChild(reorderWrap);
      renderReorderList();
    }

    return firstInput;
  }

  async function executeTool(): Promise<void> {
    if (!activeTool) return;
    if (activeTool.needs > 0 && !activeTool.allowEmptyFiles && activeFiles.length < activeTool.needs) {
      return;
    }
    const mySeq = ++runSeq;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    clearFieldErrors();
    errorEl.hidden = true;
    errorEl.textContent = '';
    summaryEl.textContent = t('panel.processing');
    previewWorkspace.showLoading();
    renderCopyItems(undefined);
    exportBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;
    if (stageBtn) stageBtn.hidden = true;
    activeResult = null;

    try {
      const result = await activeTool.run(activeFiles, {
        values: { ...optionValues },
        signal: controller.signal,
        onProgress(message) {
          if (mySeq === runSeq && !controller.signal.aborted) {
            summaryEl.textContent = message;
          }
        }
      });

      if (mySeq !== runSeq || controller.signal.aborted) return;
      activeResult = result;
      summaryEl.textContent = result.summary;
      await previewWorkspace.update({
        toolId: activeTool.id,
        files: activeFiles,
        optionValues: { ...optionValues },
        result
      });
      if (mySeq !== runSeq || controller.signal.aborted) return;
      exportBtn.disabled = result.outputs.length === 0;
      renderCopyItems(result.copyableItems && result.copyableItems.length > 1 ? result.copyableItems : undefined);
      updateActionButtons();
      updateStageButton();
    } catch (err) {
      if (mySeq !== runSeq || controller.signal.aborted) return;
      activeResult = null;
      renderCopyItems(undefined);
      exportBtn.disabled = true;
      updateActionButtons();
      updateStageButton();

      if (err instanceof FieldValidationError) {
        const displayedInline = showFieldError(err.fieldKey, err.message);
        summaryEl.textContent = t('panel.validationPrompt');
        if (!displayedInline) {
          errorEl.textContent = err.message;
          errorEl.hidden = false;
        }
        previewWorkspace.showError(t('panel.validationErrorPrefix', { message: err.message }));
      } else {
        const message = err instanceof Error ? err.message : t('panel.failed');
        summaryEl.textContent = t('panel.failed');
        errorEl.textContent = message;
        errorEl.hidden = false;
        previewWorkspace.showError(message);
      }
    } finally {
      if (mySeq === runSeq && activeResult) {
        exportBtn.disabled = activeResult.outputs.length === 0;
        updateActionButtons();
        updateStageButton();
      }
    }
  }

  exportBtn.addEventListener('click', () => {
    if (!activeTool || !activeResult || activeResult.outputs.length === 0) return;
    for (const out of activeResult.outputs) {
      downloadBlob(out.name, out.blob);
    }
    onExported(activeTool, activeFiles);
    close();
  });

  copyBtn?.addEventListener('click', async () => {
    if (!activeResult) return;
    let textToCopy = '';
    if (activeResult.copyableItems && activeResult.copyableItems.length > 0) {
      textToCopy = activeResult.copyableItems.join('\n');
    } else if (activeResult.outputs.length > 0 && activeResult.outputs[0].blob.type.startsWith('text/')) {
      textToCopy = await activeResult.outputs[0].blob.text();
    } else {
      textToCopy = activeResult.previewText;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      const prev = summaryEl.textContent;
      summaryEl.textContent = t('panel.copied');
      window.setTimeout(() => {
        if (summaryEl.textContent === t('panel.copied') && prev) summaryEl.textContent = prev;
      }, 1500);
    } catch {
      summaryEl.textContent = t('panel.copyFailed');
    }
  });

  regenerateBtn?.addEventListener('click', () => {
    if (!activeTool?.allowRegenerate) return;
    void executeTool();
  });

  clearBtn?.addEventListener('click', () => {
    if (!activeTool?.allowClear) return;
    activeController?.abort();
    runSeq++;
    activeResult = null;
    activeFiles = [];
    renderCopyItems(undefined);
    optionsBody.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"]').forEach(input => {
      if (input.dataset.fieldKey && input.dataset.fieldKey !== 'customSymbols') {
        input.value = '';
        optionValues[input.dataset.fieldKey] = '';
      }
    });
    previewWorkspace.reset();
    clearFieldErrors();
    errorEl.hidden = true;
    errorEl.textContent = '';
    summaryEl.textContent = t('panel.cleared');
    exportBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;
  });

  stageBtn?.addEventListener('click', () => {
    if (!activeTool || !activeResult || activeResult.outputs.length !== 1 || !onStageOutput) return;
    const out = activeResult.outputs[0];
    const file = new File([out.blob], out.name, { type: out.blob.type || 'application/octet-stream' });
    onStageOutput(file, activeTool);
    close();
  });

  function close(): void {
    window.cancelAnimationFrame(openRaf);
    openRaf = 0;
    activeController?.abort();
    activeController = null;
    rejectPendingAbort?.();
    rejectPendingAbort = null;
    if (panel.hidden && !panel.classList.contains('open')) return;
    runSeq++;
    window.clearTimeout(debounceTimer);
    panel.classList.remove('open');
    backdrop.classList.remove('open');
    if (panel.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (lastFocused?.isConnected) {
      lastFocused.focus();
    }
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      previewWorkspace.reset();
      renderCopyItems(undefined);
      panel.hidden = true;
      backdrop.hidden = true;
      activeTool = null;
      activeFiles = [];
      activeResult = null;
      optionValues = {};
    }, 170);
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  panel.addEventListener('keydown', e => {
    if (!panel.hidden) trapModalFocus(panel, e);
  });

  function renderPanelOnboarding(tool: Tool, incompatibleFiles: File[] = []): void {
    activeResult = null;
    exportBtn.disabled = true;
    optionsWrap.hidden = true;
    renderCopyItems(undefined);
    if (copyBtn) {
      copyBtn.disabled = true;
      copyBtn.hidden = true;
    }
    if (regenerateBtn) regenerateBtn.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    if (stageBtn) stageBtn.hidden = true;
    errorEl.hidden = true;
    errorEl.textContent = '';

    const fmtText =
      (TOOL_FORMATS_BY_ID[tool.id] ?? tool.accepts.map(e => e.replace(/^\./, '').toUpperCase())).join(', ') ||
      t('wb.onboarding.supportedFileFallback');
    const localizedName = getToolName(tool.id, tool.name);

    const initialStatus =
      activeFiles.length > 0 && activeFiles.length < tool.needs
        ? t('wb.onboarding.progressCount', {
            current: activeFiles.length,
            total: tool.needs,
            remaining: tool.needs - activeFiles.length
          })
        : undefined;
    const initialError =
      incompatibleFiles.length > 0
        ? t('wb.onboarding.stagedIncompatible', {
            tool: localizedName,
            files: incompatibleFiles.map(f => f.name).join(', '),
            formats: fmtText
          })
        : undefined;

    summaryEl.textContent =
      initialStatus ??
      (tool.needs > 1
        ? t('wb.onboarding.needMinFiles', { count: tool.needs })
        : t('wb.onboarding.chooseToStart'));
    previewWorkspace.reset();
    previewEl.innerHTML = '';

    const onboarding = createWorkspaceOnboarding({
      tool,
      multiple: tool.needs !== 1,
      rootDataAttr: 'data-panel-onboarding',
      chooseBtnDataAttr: 'data-panel-choose-files',
      fileInputDataAttr: 'data-panel-file-input',
      initialStatus,
      initialError,
      onFilesSelected: picked => {
        if (!activeTool || activeTool.id !== tool.id) return;
        if (tool.needs === 1) {
          activeFiles = [picked[0]];
        } else {
          const merged = [...activeFiles, ...picked];
          const seen = new Set<string>();
          activeFiles = merged.filter(f => {
            const key = `${f.name}:${f.size}:${f.lastModified}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
        if (activeFiles.length < tool.needs) {
          const remaining = tool.needs - activeFiles.length;
          summaryEl.textContent = t('wb.onboarding.progressCount', {
            current: activeFiles.length,
            total: tool.needs,
            remaining
          });
          onboarding.showStatus(
            t('wb.onboarding.addedNeedMore', {
              files: picked.map(f => f.name).join(', '),
              total: tool.needs
            })
          );
          return;
        }
        if (copyBtn) copyBtn.hidden = false;
        if (regenerateBtn) regenerateBtn.hidden = !tool.allowRegenerate;
        if (clearBtn) clearBtn.hidden = !tool.allowClear;
        buildOptionsUI(tool);
        void executeTool();
      }
    });
    previewEl.appendChild(onboarding.root);
    window.requestAnimationFrame(() => onboarding.focusPrimary());
  }

  return {
    async openForTool(tool: Tool, files: File[], opts?: { incompatibleFiles?: File[] }): Promise<void> {
      window.cancelAnimationFrame(openRaf);
      window.clearTimeout(closeTimer);
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      activeTool = tool;
      activeFiles = [...files];
      const localizedName = getToolName(tool.id, tool.name);
      titleEl.textContent = localizedName;
      if (reportBtn) {
        reportBtn.href = buildReportUrl(tool.name);
        reportBtn.target = '_blank';
        reportBtn.rel = 'noopener noreferrer';
      }

      if (copyBtn) copyBtn.hidden = false;
      if (regenerateBtn) regenerateBtn.hidden = !tool.allowRegenerate;
      if (clearBtn) clearBtn.hidden = !tool.allowClear;
      const firstInput = buildOptionsUI(tool);
      const needsFilesFirst = tool.needs > 0 && !tool.allowEmptyFiles && activeFiles.length < tool.needs;

      backdrop.hidden = false;
      panel.hidden = false;
      openRaf = window.requestAnimationFrame(() => {
        openRaf = 0;
        backdrop.classList.add('open');
        panel.classList.add('open');
        if (!needsFilesFirst) {
          if (firstInput) firstInput.focus();
          else closeBtn.focus();
        }
      });

      if (needsFilesFirst) {
        renderPanelOnboarding(tool, opts?.incompatibleFiles ?? []);
        return;
      }

      await new Promise<void>(resolve => {
        let settled = false;
        const done = () => {
          if (!settled) {
            settled = true;
            rejectPendingAbort = null;
            resolve();
          }
        };
        rejectPendingAbort = done;
        void executeTool().finally(done);
      });
    },

    close,

    isOpen(): boolean {
      return !panel.hidden && panel.classList.contains('open');
    }
  };
}
