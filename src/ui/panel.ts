import { APP_VERSION, CONTACT_EMAIL, t } from '../i18n/en';
import type { Tool, ToolResult } from '../tools/types';
import { downloadBlob, escapeHtml } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import { trapModalFocus } from './focus-trap';

export interface PanelController {
  openForTool(tool: Tool, files: File[]): Promise<void>;
  close(): void;
  isOpen(): boolean;
}

function buildReportMailto(toolName: string): string {
  const subject = encodeURIComponent(`TextPolish issue: ${toolName}`);
  const body = encodeURIComponent(
    [
      `Tool: ${toolName}`,
      `App version: ${APP_VERSION}`,
      `Browser: ${navigator.userAgent}`,
      '',
      'Describe what happened (please do NOT include private file contents):'
    ].join('\n')
  );
  return `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
}

export function initResultPanel(onExported: (tool: Tool, files: File[]) => void): PanelController {
  const backdrop = document.getElementById('panel-backdrop') as HTMLElement;
  const panel = document.getElementById('panel') as HTMLElement;
  const titleEl = document.getElementById('panel-title') as HTMLElement;
  const closeBtn = document.getElementById('panel-close') as HTMLButtonElement;
  const summaryEl = document.getElementById('panel-summary') as HTMLElement;
  const errorEl = document.getElementById('panel-error') as HTMLElement;
  const optionsWrap = document.getElementById('panel-options-wrap') as HTMLElement;
  const optionsBody = document.getElementById('panel-options-body') as HTMLElement;
  const previewEl = document.getElementById('panel-preview') as HTMLElement;
  const exportBtn = document.getElementById('export-btn') as HTMLButtonElement;
  const reportBtn = document.getElementById('report-problem-btn') as HTMLAnchorElement | null;

  let activeTool: Tool | null = null;
  let activeFiles: File[] = [];
  let activeResult: ToolResult | null = null;
  let optionValues: Record<string, string | boolean> = {};
  let closeTimer: number | undefined;
  let debounceTimer: number | undefined;
  let lastFocused: HTMLElement | null = null;
  let runSeq = 0;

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
    debounceTimer = window.setTimeout(() => {
      void executeTool();
    }, 220);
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
      upBtn.setAttribute('aria-label', `Move ${file.name} up`);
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
      downBtn.setAttribute('aria-label', `Move ${file.name} down`);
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

      if (field.type === 'checkbox') {
        const label = document.createElement('label');
        label.className = 'check-field';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = field.defaultValue;
        cb.dataset.fieldKey = field.key;
        cb.addEventListener('change', () => {
          optionValues[field.key] = cb.checked;
          void executeTool();
        });
        const span = document.createElement('span');
        span.textContent = field.label;
        label.append(cb, span);
        optionsBody.appendChild(label);
        continue;
      }

      const wrap = document.createElement('div');
      wrap.className = 'field';
      const id = `opt-${field.key}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = field.label;

      let control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

      if (field.type === 'select') {
        const select = document.createElement('select');
        select.id = id;
        select.className = 'input';
        select.dataset.fieldKey = field.key;
        for (const choice of field.choices) {
          const opt = document.createElement('option');
          opt.value = choice.value;
          opt.textContent = choice.label;
          if (choice.value === field.defaultValue) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener('change', () => {
          optionValues[field.key] = select.value;
          void executeTool();
        });
        control = select;
      } else if (field.type === 'textarea') {
        const ta = document.createElement('textarea');
        ta.id = id;
        ta.className = 'textarea';
        ta.value = field.defaultValue;
        ta.dataset.fieldKey = field.key;
        if (field.placeholder) ta.placeholder = field.placeholder;
        ta.addEventListener('input', () => {
          optionValues[field.key] = ta.value;
          scheduleRun();
        });
        control = ta;
        if (!firstInput) firstInput = ta;
      } else {
        const input = document.createElement('input');
        input.id = id;
        input.className = 'input';
        input.type = field.type;
        input.value = field.defaultValue;
        input.dataset.fieldKey = field.key;
        if (field.placeholder) input.placeholder = field.placeholder;
        if (field.type === 'number' && typeof field.min === 'number') {
          input.min = String(field.min);
        }
        input.addEventListener('input', () => {
          optionValues[field.key] = input.value;
          scheduleRun();
        });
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
      const orderNoun = tool.id === 'images-to-pdf' ? 'Image order' : 'File order';
      reorderWrap.innerHTML = `<label>${orderNoun} (${escapeHtml(String(activeFiles.length))} files)</label><ul class="reorder-list"></ul>`;
      optionsBody.appendChild(reorderWrap);
      renderReorderList();
    }

    return firstInput;
  }

  async function executeTool(): Promise<void> {
    if (!activeTool) return;
    const mySeq = ++runSeq;

    clearFieldErrors();
    errorEl.hidden = true;
    errorEl.textContent = '';
    summaryEl.textContent = t('panel.processing');
    exportBtn.disabled = true;
    activeResult = null;

    try {
      const result = await activeTool.run(activeFiles, {
        values: { ...optionValues },
        onProgress(message) {
          if (mySeq === runSeq) {
            summaryEl.textContent = message;
          }
        }
      });

      if (mySeq !== runSeq) return;
      activeResult = result;
      summaryEl.textContent = result.summary;
      if (result.previewHtml !== undefined) {
        previewEl.innerHTML = result.previewHtml;
      } else {
        previewEl.textContent = result.previewText;
      }
      exportBtn.disabled = result.outputs.length === 0;
    } catch (err) {
      if (mySeq !== runSeq) return;
      activeResult = null;
      exportBtn.disabled = true;

      if (err instanceof FieldValidationError) {
        const displayedInline = showFieldError(err.fieldKey, err.message);
        summaryEl.textContent = t('panel.validationPrompt');
        if (!displayedInline) {
          errorEl.textContent = err.message;
          errorEl.hidden = false;
        }
        previewEl.textContent = `Validation error: ${err.message}`;
      } else {
        const message = err instanceof Error ? err.message : t('panel.failed');
        summaryEl.textContent = t('panel.failed');
        errorEl.textContent = message;
        errorEl.hidden = false;
        previewEl.textContent = message;
      }
    } finally {
      if (mySeq === runSeq && activeResult) {
        exportBtn.disabled = activeResult.outputs.length === 0;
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

  function close(): void {
    if (panel.hidden && !panel.classList.contains('open')) return;
    runSeq++;
    window.clearTimeout(debounceTimer);
    panel.classList.remove('open');
    backdrop.classList.remove('open');
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      panel.hidden = true;
      backdrop.hidden = true;
      activeTool = null;
      activeFiles = [];
      activeResult = null;
      lastFocused?.focus();
    }, 170);
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  panel.addEventListener('keydown', e => {
    if (!panel.hidden) trapModalFocus(panel, e);
  });

  return {
    async openForTool(tool: Tool, files: File[]): Promise<void> {
      window.clearTimeout(closeTimer);
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      activeTool = tool;
      activeFiles = [...files];
      titleEl.textContent = tool.name;
      if (reportBtn) {
        reportBtn.href = buildReportMailto(tool.name);
      }

      const firstInput = buildOptionsUI(tool);

      backdrop.hidden = false;
      panel.hidden = false;
      requestAnimationFrame(() => {
        backdrop.classList.add('open');
        panel.classList.add('open');
        if (firstInput) firstInput.focus();
        else closeBtn.focus();
      });

      await executeTool();
    },

    close,

    isOpen(): boolean {
      return !panel.hidden;
    }
  };
}
