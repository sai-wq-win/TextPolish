import './workbench.css';
import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import { getCategoryForToolId } from '../tools/categories';
import type { Tool, ToolOutput, WorkbenchHostContext, WorkbenchSession } from '../tools/types';
import { trapModalFocus } from '../ui/focus-trap';
import { closeActivePopover } from './overlays';

export interface OpenWorkbenchOptions {
  tool: Tool;
  files: File[];
  onExport: (output: ToolOutput) => void;
  onStageOutput?: (file: File) => void;
  onSwitchTool?: (tool: Tool, files: File[]) => void;
  onFavouriteChanged?: () => void;
  onClose?: () => void;
}

export async function openWorkbenchHost(options: OpenWorkbenchOptions): Promise<{ close: () => void }> {
  const { tool, files, onExport, onStageOutput, onSwitchTool, onFavouriteChanged, onClose } = options;
  if (!tool.mountWorkbench) {
    throw new Error(`Tool "${tool.id}" does not implement mountWorkbench.`);
  }

  const lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const prevBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.className = 'wb-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', getToolName(tool.id, tool.name));
  overlay.dataset.workbenchTool = tool.id;
  overlay.dataset.cat = getCategoryForToolId(tool.id).id;

  const liveRegion = document.createElement('div');
  liveRegion.className = 'sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const mountRoot = document.createElement('div');
  mountRoot.style.cssText = 'display:flex;flex-direction:column;flex:1 1 auto;min-height:0;';

  overlay.append(mountRoot, liveRegion);
  document.body.appendChild(overlay);

  let isDirty = false;
  let isBusy = false;
  let confirmDialog: HTMLElement | null = null;
  let session: WorkbenchSession | null = null;
  let closed = false;
  let pendingSwitch: (() => void) | null = null;

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!isDirty) return;
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  function forceClose(): void {
    if (closed) return;
    closed = true;
    closeActivePopover();
    window.removeEventListener('beforeunload', onBeforeUnload);
    overlay.removeEventListener('keydown', onKeyDown);
    confirmDialog?.remove();
    confirmDialog = null;
    try {
      session?.destroy();
    } finally {
      session = null;
      overlay.remove();
      document.body.style.overflow = prevBodyOverflow;
      if (lastFocused?.isConnected) {
        lastFocused.focus({ preventScroll: true });
      }
      onClose?.();
      const next = pendingSwitch;
      pendingSwitch = null;
      next?.();
    }
  }

  function showConfirmCloseDialog(): void {
    if (confirmDialog) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const backdrop = document.createElement('div');
    backdrop.className = 'wb-subdialog-backdrop';
    backdrop.setAttribute('role', 'alertdialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'wb-confirm-title');

    const dialog = document.createElement('div');
    dialog.className = 'wb-subdialog';

    const title = document.createElement('h3');
    title.id = 'wb-confirm-title';
    title.textContent = t('wb.unsavedTitle');

    const msg = document.createElement('p');
    msg.style.margin = '0';
    msg.textContent = t('wb.unsavedBody');

    const actions = document.createElement('div');
    actions.className = 'wb-subdialog-actions';

    const keepBtn = document.createElement('button');
    keepBtn.type = 'button';
    keepBtn.className = 'wb-btn';
    keepBtn.textContent = t('wb.unsavedKeep');
    keepBtn.dataset.wbKeep = '';

    const discardBtn = document.createElement('button');
    discardBtn.type = 'button';
    discardBtn.className = 'wb-btn wb-btn-danger';
    discardBtn.textContent = t('wb.unsavedDiscard');
    discardBtn.dataset.wbDiscard = '';

    const dismissConfirm = () => {
      backdrop.remove();
      confirmDialog = null;
      if (prevFocus?.isConnected) prevFocus.focus();
    };

    keepBtn.addEventListener('click', () => {
      pendingSwitch = null;
      dismissConfirm();
    });
    discardBtn.addEventListener('click', () => {
      dismissConfirm();
      forceClose();
    });
    backdrop.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        pendingSwitch = null;
        dismissConfirm();
        return;
      }
      trapModalFocus(dialog, e);
    });

    actions.append(keepBtn, discardBtn);
    dialog.append(title, msg, actions);
    backdrop.appendChild(dialog);
    overlay.appendChild(backdrop);
    confirmDialog = backdrop;
    keepBtn.focus();
  }

  function requestClose(): void {
    if (isDirty || isBusy) {
      showConfirmCloseDialog();
      return;
    }
    forceClose();
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (confirmDialog) return;
    if (e.key === 'Escape') {
      const subdialog = overlay.querySelector('.wb-subdialog-backdrop');
      if (subdialog) return; // Let subdialog handle Escape first
      e.preventDefault();
      requestClose();
      return;
    }
    trapModalFocus(overlay, e);
  };
  overlay.addEventListener('keydown', onKeyDown);

  const ctx: WorkbenchHostContext = {
    tool,
    initialFiles: files,
    container: mountRoot,
    setDirty(dirty: boolean) {
      isDirty = dirty;
    },
    setDialogBusy(busy: boolean) {
      isBusy = busy;
    },
    announce(message: string) {
      liveRegion.textContent = '';
      window.requestAnimationFrame(() => {
        if (!closed) liveRegion.textContent = message;
      });
    },
    onExport(output: ToolOutput) {
      onExport(output);
    },
    onStageOutput: onStageOutput
      ? (file: File) => {
          onStageOutput(file);
        }
      : undefined,
    onSwitchTool: onSwitchTool
      ? (nextTool: Tool, nextFiles: File[]) => {
          if (!closed && confirmDialog) {
            pendingSwitch = () => onSwitchTool(nextTool, nextFiles);
            return;
          }
          onSwitchTool(nextTool, nextFiles);
        }
      : undefined,
    onFavouriteChanged,
    requestClose
  };

  session = await tool.mountWorkbench(ctx);
  return { close: forceClose };
}
