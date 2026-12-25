import { GITHUB_ISSUES_URL } from '../config/support';
import { t } from '../i18n';
import { getOptionChoiceLabel, getOptionLabel, getOptionPlaceholder, getToolName } from '../i18n/tool-i18n';
import { createPreviewWorkspace } from '../preview/viewers';
import { getCategoryForToolId, TOOL_FORMATS_BY_ID } from '../tools/categories';
import { TOOLS } from '../tools/registry';
import type { Tool, ToolResult } from '../tools/types';
import { downloadBlob, escapeHtml, extOf, formatBytes } from '../utils/format';
import { FieldValidationError, isExpectedToolError } from '../utils/pdf-utils';
import { isFavouriteTool, toggleFavouriteTool } from '../utils/storage';
import { createWorkspaceOnboarding } from '../workbench/onboarding';
import {
  closeActivePopover,
  createAnchoredPopover,
  createInWorkspaceDropOverlay,
  type AnchoredPopoverHandle
} from '../workbench/overlays';
import { trapModalFocus } from './focus-trap';

export interface PanelController {
  openForTool(tool: Tool, files: File[], opts?: { incompatibleFiles?: File[] }): Promise<void>;
  close(): void;
  isOpen(): boolean;
}

export interface PanelCallbacks {
  onSwitchTool?: (tool: Tool, files: File[]) => void;
  onFavouriteChanged?: () => void;
  /** Fired only for genuine, non-validation, non-cancelled runtime tool errors. */
  onError?: (tool: Tool, message: string) => void;
  /** Fired synchronously when the panel starts closing (after removing .open). */
  onClosed?: () => void;
}

const STAGEABLE_EXTS = new Set(['.pdf', '.txt', '.md', '.docx', '.bib']);

function buildReportUrl(toolName: string): string {
  const title = encodeURIComponent(`[Tool issue] ${toolName}`);
  return `${GITHUB_ISSUES_URL}/new?title=${title}`;
}

export function initResultPanel(
  onExported: (tool: Tool, files: File[]) => void,
  onStageOutput?: (file: File, tool: Tool) => void,
  callbacks: PanelCallbacks = {}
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
  let activePopoverHandles: AnchoredPopoverHandle[] = [];

  // Editorial panel header controls (created dynamically to keep index.html DOM contracts intact)
  const panelHead = panel.querySelector<HTMLElement>('.panel-head');
  const panelHeadTitle = panel.querySelector<HTMLElement>('.panel-head-title');
  const panelFoot = panel.querySelector<HTMLElement>('.panel-foot');

  const headerActions = document.createElement('div');
  headerActions.className = 'ed-panel-head-actions';

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'wb-btn wb-btn-icon ed-panel-fav-btn';
  favBtn.dataset.panelFav = '';
  favBtn.textContent = '☆';

  const relatedBtn = document.createElement('button');
  relatedBtn.type = 'button';
  relatedBtn.className = 'wb-btn ed-panel-pill-btn';
  relatedBtn.dataset.panelRelated = '';
  relatedBtn.textContent = t('wb.related.button');

  const fileMgrBtn = document.createElement('button');
  fileMgrBtn.type = 'button';
  fileMgrBtn.className = 'wb-btn ed-panel-file-pill';
  fileMgrBtn.dataset.panelFileMgr = '';
  fileMgrBtn.hidden = true;

  const fileMgrInput = document.createElement('input');
  fileMgrInput.type = 'file';
  fileMgrInput.hidden = true;
  let fileMgrMode: 'add' | 'replace' = 'add';
  panel.appendChild(fileMgrInput);

  if (panelHead && panelHeadTitle) {
    headerActions.append(relatedBtn, fileMgrBtn, favBtn);
    panelHead.insertBefore(headerActions, closeBtn);
  }

  // Split Export caret button (keeps #export-btn behavior 100% unchanged for existing E2E specs)
  const exportMenuBtn = document.createElement('button');
  exportMenuBtn.type = 'button';
  exportMenuBtn.className = 'btn-secondary ed-export-caret';
  exportMenuBtn.dataset.panelExportOptions = '';
  exportMenuBtn.setAttribute('aria-label', t('wb.export.options'));
  exportMenuBtn.textContent = '▾';
  exportMenuBtn.disabled = true;
  if (panelFoot && exportBtn.nextSibling) {
    panelFoot.insertBefore(exportMenuBtn, exportBtn.nextSibling);
  } else if (panelFoot) {
    panelFoot.appendChild(exportMenuBtn);
  }

  // Post-export "Continue with..." chaining bar (shown when user exports via "Export & keep open")
  const continueBar = document.createElement('div');
  continueBar.className = 'ed-continue-bar';
  continueBar.dataset.panelContinueBar = '';
  continueBar.hidden = true;
  if (panelFoot?.parentElement) {
    panelFoot.parentElement.insertBefore(continueBar, panelFoot);
  }

  function syncFavButton(): void {
    if (!activeTool) return;
    const isFav = isFavouriteTool(activeTool.id);
    const localized = getToolName(activeTool.id, activeTool.name);
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.classList.toggle('is-fav', isFav);
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.setAttribute(
      'aria-label',
      isFav ? t('origin.fav.remove', { tool: localized }) : t('origin.fav.add', { tool: localized })
    );
  }

  function syncFileMgrPill(): void {
    if (!activeTool || activeTool.needs === 0) {
      fileMgrBtn.hidden = true;
      return;
    }
    fileMgrBtn.hidden = false;
    fileMgrBtn.textContent =
      activeFiles.length === 0
        ? t('wb.files.manage', { count: 0 })
        : activeFiles.length === 1
          ? `${activeFiles[0].name} ▾`
          : `${activeFiles[0].name} +${activeFiles.length - 1} ▾`;
  }

  function getCompatibleToolsForFiles(files: File[]): Tool[] {
    if (files.length === 0) return [];
    const exts = new Set(files.map(f => extOf(f.name).toLowerCase()));
    return TOOLS.filter(candidate => {
      if (activeTool && candidate.id === activeTool.id) return false;
      if (candidate.accepts.length === 0) return false;
      return candidate.accepts.some(a => exts.has(a.toLowerCase()));
    }).slice(0, 6);
  }

  function getRelatedTools(tool: Tool): Tool[] {
    const cat = getCategoryForToolId(tool.id).id;
    const acc = new Set(tool.accepts.map(a => a.toLowerCase()));
    return TOOLS.filter(c => c.id !== tool.id)
      .map(c => ({
        c,
        score:
          (getCategoryForToolId(c.id).id === cat ? 3 : 0) +
          c.accepts.filter(a => acc.has(a.toLowerCase())).length * 2
      }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(x => x.c);
  }

  function showContinueBar(output: { name: string; blob: Blob }, tool: Tool): void {
    const outExt = extOf(output.name).toLowerCase();
    const nextTools = TOOLS.filter(c => {
      if (c.id === tool.id || c.accepts.length === 0) return false;
      return c.accepts.some(a => a.toLowerCase() === outExt);
    }).slice(0, 3);
    if (nextTools.length === 0) {
      continueBar.hidden = true;
      return;
    }
    const stagedFile = new File([output.blob], output.name, {
      type: output.blob.type || 'application/octet-stream'
    });
    continueBar.innerHTML = '';
    const lbl = document.createElement('span');
    lbl.className = 'ed-continue-label';
    lbl.textContent = t('wb.continue.label');
    continueBar.appendChild(lbl);
    for (const nextTool of nextTools) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ed-continue-chip';
      btn.textContent = `${getToolName(nextTool.id, nextTool.name)} →`;
      btn.addEventListener('click', () => {
        continueBar.hidden = true;
        if (callbacks.onSwitchTool) {
          callbacks.onSwitchTool(nextTool, [stagedFile]);
        } else {
          onStageOutput?.(stagedFile, tool);
          close();
        }
      });
      continueBar.appendChild(btn);
    }
    continueBar.hidden = false;
  }

  favBtn.addEventListener('click', () => {
    if (!activeTool) return;
    toggleFavouriteTool(activeTool.id);
    syncFavButton();
    callbacks.onFavouriteChanged?.();
  });

  // Related Tools popover
  const relatedContent = document.createElement('div');
  relatedContent.className = 'ed-popover-list';
  const relatedPopover = createAnchoredPopover({
    id: 'panel-related-popover',
    trigger: relatedBtn,
    content: relatedContent,
    align: 'end',
    onOpen: () => {
      relatedContent.innerHTML = '';
      const heading = document.createElement('div');
      heading.className = 'ed-popover-title';
      heading.textContent = t('wb.related.title');
      relatedContent.appendChild(heading);
      if (!activeTool) return;
      const list = getRelatedTools(activeTool);
      if (list.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'ed-popover-empty';
        empty.textContent = t('wb.related.empty');
        relatedContent.appendChild(empty);
        return;
      }
      for (const nextTool of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ed-popover-item';
        const b = document.createElement('b');
        b.textContent = getToolName(nextTool.id, nextTool.name);
        const s = document.createElement('small');
        s.textContent = (TOOL_FORMATS_BY_ID[nextTool.id] ?? []).slice(0, 3).join(' · ');
        btn.append(b, s);
        btn.addEventListener('click', () => {
          relatedPopover.close(false);
          const acceptsLower = nextTool.accepts.map(a => a.toLowerCase());
          const compat =
            acceptsLower.length === 0
              ? activeFiles
              : activeFiles.filter(f => acceptsLower.includes(extOf(f.name).toLowerCase()));
          if (callbacks.onSwitchTool) callbacks.onSwitchTool(nextTool, compat);
        });
        relatedContent.appendChild(btn);
      }
    }
  });
  activePopoverHandles.push(relatedPopover);

  // Active File Manager popover
  const fileMgrContent = document.createElement('div');
  fileMgrContent.className = 'ed-popover-list ed-file-mgr';
  const renderFileMgrContent = () => {
    fileMgrContent.innerHTML = '';
    const heading = document.createElement('div');
    heading.className = 'ed-popover-title';
    heading.textContent = t('wb.files.title');
    fileMgrContent.appendChild(heading);

    if (activeFiles.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'ed-popover-empty';
      empty.textContent = t('wb.files.empty');
      fileMgrContent.appendChild(empty);
    } else {
      activeFiles.forEach((f, idx) => {
        const row = document.createElement('div');
        row.className = 'ed-file-mgr-row';
        const meta = document.createElement('span');
        meta.className = 'ed-file-mgr-name';
        meta.textContent = `${f.name}`;
        meta.title = `${f.name} (${formatBytes(f.size)})`;
        const btns = document.createElement('span');
        btns.className = 'ed-file-mgr-btns';
        if (activeTool?.allowReorder && activeFiles.length > 1) {
          const up = document.createElement('button');
          up.type = 'button';
          up.className = 'ed-mini-btn';
          up.textContent = '↑';
          up.disabled = idx === 0;
          up.setAttribute('aria-label', t('panel.moveUp', { name: f.name }));
          up.addEventListener('click', () => {
            if (idx === 0) return;
            const copy = [...activeFiles];
            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
            activeFiles = copy;
            renderReorderList();
            syncFileMgrPill();
            renderFileMgrContent();
            void executeTool();
          });
          const dn = document.createElement('button');
          dn.type = 'button';
          dn.className = 'ed-mini-btn';
          dn.textContent = '↓';
          dn.disabled = idx === activeFiles.length - 1;
          dn.setAttribute('aria-label', t('panel.moveDown', { name: f.name }));
          dn.addEventListener('click', () => {
            if (idx >= activeFiles.length - 1) return;
            const copy = [...activeFiles];
            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
            activeFiles = copy;
            renderReorderList();
            syncFileMgrPill();
            renderFileMgrContent();
            void executeTool();
          });
          btns.append(up, dn);
        }
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'ed-mini-btn ed-mini-danger';
        rm.textContent = '×';
        rm.setAttribute('aria-label', t('wb.files.remove', { name: f.name }));
        rm.addEventListener('click', () => {
          activeFiles = activeFiles.filter((_, i) => i !== idx);
          syncFileMgrPill();
          renderFileMgrContent();
          if (activeTool && activeTool.needs > 0 && !activeTool.allowEmptyFiles && activeFiles.length < activeTool.needs) {
            fileMgrPopover.close(false);
            renderPanelOnboarding(activeTool);
          } else if (activeTool) {
            buildOptionsUI(activeTool);
            void executeTool();
          }
        });
        btns.appendChild(rm);
        row.append(meta, btns);
        fileMgrContent.appendChild(row);
      });
    }

    const actions = document.createElement('div');
    actions.className = 'ed-file-mgr-actions';
    if (activeTool && activeTool.needs !== 1) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'wb-btn wb-btn-primary';
      addBtn.textContent = t('wb.files.add');
      addBtn.addEventListener('click', () => {
        fileMgrMode = 'add';
        fileMgrInput.multiple = true;
        fileMgrInput.accept = activeTool?.accepts.length && !activeTool.accepts.includes('*') ? activeTool.accepts.join(',') : '';
        fileMgrInput.click();
      });
      actions.appendChild(addBtn);
    }
    const replaceBtn = document.createElement('button');
    replaceBtn.type = 'button';
    replaceBtn.className = 'wb-btn';
    replaceBtn.textContent = t('wb.files.replace');
    replaceBtn.addEventListener('click', () => {
      fileMgrMode = 'replace';
      fileMgrInput.multiple = Boolean(activeTool && activeTool.needs !== 1);
      fileMgrInput.accept = activeTool?.accepts.length && !activeTool.accepts.includes('*') ? activeTool.accepts.join(',') : '';
      fileMgrInput.click();
    });
    actions.appendChild(replaceBtn);
    if (activeFiles.length > 0) {
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'wb-btn ed-btn-danger-ghost';
      clr.textContent = t('wb.files.clearAll');
      clr.addEventListener('click', () => {
        activeFiles = [];
        syncFileMgrPill();
        fileMgrPopover.close(false);
        if (activeTool && activeTool.needs > 0 && !activeTool.allowEmptyFiles) {
          renderPanelOnboarding(activeTool);
        } else if (activeTool) {
          buildOptionsUI(activeTool);
          void executeTool();
        }
      });
      actions.appendChild(clr);
    }
    fileMgrContent.appendChild(actions);
  };

  const fileMgrPopover = createAnchoredPopover({
    id: 'panel-file-mgr-popover',
    trigger: fileMgrBtn,
    content: fileMgrContent,
    align: 'end',
    onOpen: renderFileMgrContent
  });
  activePopoverHandles.push(fileMgrPopover);

  fileMgrInput.addEventListener('change', () => {
    if (!activeTool) return;
    const picked = Array.from(fileMgrInput.files ?? []);
    fileMgrInput.value = '';
    if (picked.length === 0) return;
    const acceptsLower = activeTool.accepts.map(a => a.toLowerCase());
    const valid =
      acceptsLower.length === 0 || acceptsLower.includes('*')
        ? picked
        : picked.filter(f => acceptsLower.includes(extOf(f.name).toLowerCase()));
    if (valid.length === 0) return;
    if (fileMgrMode === 'replace' || activeTool.needs === 1) {
      activeFiles = activeTool.needs === 1 ? [valid[0]] : valid;
    } else {
      const merged = [...activeFiles, ...valid];
      const seen = new Set<string>();
      activeFiles = merged.filter(f => {
        const key = `${f.name}:${f.size}:${f.lastModified}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    syncFileMgrPill();
    fileMgrPopover.close(false);
    buildOptionsUI(activeTool);
    void executeTool();
  });

  // Smart Export popover
  const exportPopContent = document.createElement('div');
  exportPopContent.className = 'ed-export-pop';
  const exportPop = createAnchoredPopover({
    id: 'panel-export-popover',
    trigger: exportMenuBtn,
    content: exportPopContent,
    placement: 'top',
    align: 'start',
    onOpen: () => {
      exportPopContent.innerHTML = '';
      if (!activeTool || !activeResult || activeResult.outputs.length === 0) return;
      const out = activeResult.outputs[0];
      const lbl = document.createElement('label');
      lbl.className = 'ed-export-label';
      lbl.textContent = t('wb.export.filename');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'input';
      nameInput.value = out.name;
      lbl.appendChild(nameInput);

      const sizeLine = document.createElement('div');
      sizeLine.className = 'ed-export-meta';
      sizeLine.textContent = `${t('wb.export.size')}: ${formatBytes(out.blob.size)}`;

      const row = document.createElement('div');
      row.className = 'ed-export-actions';
      const keepBtn = document.createElement('button');
      keepBtn.type = 'button';
      keepBtn.className = 'wb-btn wb-btn-primary';
      keepBtn.textContent = t('wb.export.keepOpen');
      keepBtn.addEventListener('click', () => {
        if (!activeTool || !activeResult) return;
        const customName = nameInput.value.trim() || out.name;
        activeResult.outputs.forEach((o, i) => {
          downloadBlob(i === 0 ? customName : o.name, o.blob);
        });
        onExported(activeTool, activeFiles);
        exportPop.close(false);
        exportPop.el.hidden = true;
        showContinueBar({ name: customName, blob: out.blob }, activeTool);
      });

      const copySum = document.createElement('button');
      copySum.type = 'button';
      copySum.className = 'wb-btn';
      copySum.textContent = t('wb.export.copySummary');
      copySum.addEventListener('click', async () => {
        if (!activeResult) return;
        try {
          await navigator.clipboard.writeText(activeResult.summary);
          copySum.textContent = t('panel.copied');
        } catch {
          summaryEl.textContent = t('panel.copyFailed');
        }
      });

      row.append(keepBtn, copySum);
      exportPopContent.append(lbl, sizeLine, row);
    }
  });
  activePopoverHandles.push(exportPop);

  // Scoped in-workspace drag-and-drop overlay inside #panel
  const panelDropOverlay = createInWorkspaceDropOverlay({
    target: panel,
    getTool: () => activeTool,
    hasActiveFiles: () =>
      Boolean(
        activeTool &&
          !panel.hidden &&
          !(activeTool.needs > 0 && !activeTool.allowEmptyFiles && activeFiles.length < activeTool.needs)
      ),
    onAddFiles: files => {
      if (!activeTool) return;
      const merged = [...activeFiles, ...files];
      const seen = new Set<string>();
      activeFiles = merged.filter(f => {
        const key = `${f.name}:${f.size}:${f.lastModified}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      syncFileMgrPill();
      buildOptionsUI(activeTool);
      void executeTool();
    },
    onReplaceFiles: files => {
      if (!activeTool) return;
      activeFiles = activeTool.needs === 1 ? [files[0]] : files;
      syncFileMgrPill();
      buildOptionsUI(activeTool);
      void executeTool();
    },
    getCompatibleTools: getCompatibleToolsForFiles,
    onJumpToTool: (nextTool, files) => {
      callbacks.onSwitchTool?.(nextTool, files);
    }
  });
  void panelDropOverlay;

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
    exportMenuBtn.disabled = true;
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
      const fieldLabel = getOptionLabel(field.key, field.label, undefined, tool.id);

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
          opt.textContent = getOptionChoiceLabel(field.key, choice.value, choice.label, undefined, tool.id);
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
        const ph = getOptionPlaceholder(field.key, field.placeholder, undefined, tool.id);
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
        const ph = getOptionPlaceholder(field.key, field.placeholder, undefined, tool.id);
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

  function syncOptionValuesFromDom(): void {
    optionsBody
      .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-field-key]')
      .forEach(el => {
        const key = el.dataset.fieldKey;
        if (!key) return;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') {
          optionValues[key] = el.checked;
        } else {
          optionValues[key] = el.value;
        }
      });
  }

  async function executeTool(): Promise<void> {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
    if (!activeTool) return;
    if (activeTool.needs > 0 && !activeTool.allowEmptyFiles && activeFiles.length < activeTool.needs) {
      return;
    }
    syncOptionValuesFromDom();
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
    exportMenuBtn.disabled = true;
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
      exportMenuBtn.disabled = result.outputs.length === 0;
      renderCopyItems(result.copyableItems && result.copyableItems.length > 1 ? result.copyableItems : undefined);
      updateActionButtons();
      updateStageButton();
    } catch (err) {
      if (mySeq !== runSeq || controller.signal.aborted) return;
      activeResult = null;
      renderCopyItems(undefined);
      exportBtn.disabled = true;
      exportMenuBtn.disabled = true;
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
      } else if (err instanceof Error && err.name === 'AbortError') {
        summaryEl.textContent = t('err.cancelled');
      } else {
        const message = err instanceof Error ? err.message : t('panel.failed');
        summaryEl.textContent = t('panel.failed');
        errorEl.textContent = message;
        errorEl.hidden = false;
        previewWorkspace.showError(message);
        if (!isExpectedToolError(err)) {
          callbacks.onError?.(activeTool, message);
        }
      }
    } finally {
      if (mySeq === runSeq && activeResult) {
        exportBtn.disabled = activeResult.outputs.length === 0;
        exportMenuBtn.disabled = activeResult.outputs.length === 0;
        updateActionButtons();
        updateStageButton();
      }
    }
  }

  exportBtn.addEventListener('click', () => {
    if (!activeTool || !activeResult || activeResult.outputs.length === 0) return;
    const exportedTool = activeTool;
    const exportedFiles = activeFiles;
    for (const out of activeResult.outputs) {
      downloadBlob(out.name, out.blob);
    }
    close(false);
    onExported(exportedTool, exportedFiles);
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
    exportMenuBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;
  });

  stageBtn?.addEventListener('click', () => {
    if (!activeTool || !activeResult || activeResult.outputs.length !== 1 || !onStageOutput) return;
    const out = activeResult.outputs[0];
    const file = new File([out.blob], out.name, { type: out.blob.type || 'application/octet-stream' });
    onStageOutput(file, activeTool);
    close();
  });

  function close(notifyClosed = true): void {
    closeActivePopover();
    continueBar.hidden = true;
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
    if (notifyClosed) callbacks.onClosed?.();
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

  closeBtn.addEventListener('click', () => close());
  backdrop.addEventListener('click', () => close());
  panel.addEventListener('keydown', e => {
    if (!panel.hidden) trapModalFocus(panel, e);
  });

  function renderPanelOnboarding(tool: Tool, incompatibleFiles: File[] = []): void {
    activeResult = null;
    continueBar.hidden = true;
    exportBtn.disabled = true;
    exportMenuBtn.disabled = true;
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
        syncFileMgrPill();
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
      window.clearTimeout(debounceTimer);
      debounceTimer = undefined;
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      activeTool = tool;
      activeFiles = [...files];
      continueBar.hidden = true;
      const localizedName = getToolName(tool.id, tool.name);
      titleEl.textContent = localizedName;
      syncFavButton();
      syncFileMgrPill();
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
