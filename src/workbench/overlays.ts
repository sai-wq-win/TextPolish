import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import { TOOL_FORMATS_BY_ID } from '../tools/categories';
import type { Tool } from '../tools/types';
import { trapModalFocus } from '../ui/focus-trap';
import { extOf } from '../utils/format';

let activePopoverCloser: (() => void) | null = null;

function prefersReducedMotion(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/** Close whichever anchored popover is currently open (mutual exclusion). */
export function closeActivePopover(): void {
  const closer = activePopoverCloser;
  activePopoverCloser = null;
  closer?.();
}

export interface AnchoredPopoverOptions {
  id?: string;
  trigger: HTMLElement;
  content: HTMLElement;
  role?: 'dialog' | 'alertdialog' | 'menu';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  align?: 'start' | 'end' | 'center';
  placement?: 'bottom' | 'top';
  gap?: number;
  className?: string;
  /** Optional custom anchor rect (e.g., floating PDF page action bar above a specific card). */
  getAnchorRect?: () => DOMRect | null;
  /** Optional bounding container rect to prevent overlapping toolbars. */
  getBoundsRect?: () => DOMRect | null;
  onOpen?: () => void;
  onClose?: () => void;
  /** Keep trigger click handler managed externally when false. */
  bindTrigger?: boolean;
}

export interface AnchoredPopoverHandle {
  el: HTMLElement;
  isOpen: () => boolean;
  open: () => void;
  close: (restoreFocus?: boolean) => void;
  toggle: () => void;
  reposition: () => void;
  destroy: () => void;
}

export function clampRectToViewport(
  preferredLeft: number,
  preferredTop: number,
  width: number,
  height: number,
  viewportW: number,
  viewportH: number,
  pad = 12
): { left: number; top: number } {
  const maxLeft = Math.max(pad, viewportW - width - pad);
  const maxTop = Math.max(pad, viewportH - height - pad);
  return {
    left: Math.round(Math.max(pad, Math.min(preferredLeft, maxLeft))),
    top: Math.round(Math.max(pad, Math.min(preferredTop, maxTop)))
  };
}

export function createAnchoredPopover(opts: AnchoredPopoverOptions): AnchoredPopoverHandle {
  const pop = document.createElement('div');
  pop.className = `ed-popover${opts.className ? ` ${opts.className}` : ''}`;
  if (opts.id) pop.id = opts.id;
  pop.setAttribute('role', opts.role ?? 'dialog');
  pop.setAttribute('aria-modal', 'false');
  if (opts.ariaLabel) pop.setAttribute('aria-label', opts.ariaLabel);
  if (opts.ariaLabelledBy) pop.setAttribute('aria-labelledby', opts.ariaLabelledBy);
  pop.hidden = true;
  pop.appendChild(opts.content);

  if (opts.id) opts.trigger.setAttribute('aria-controls', opts.id);
  opts.trigger.setAttribute('aria-haspopup', opts.role === 'menu' ? 'menu' : 'dialog');
  opts.trigger.setAttribute('aria-expanded', 'false');

  let openState = false;
  let closeTimer: number | undefined;
  let rafId = 0;

  const isRtl = (): boolean => document.documentElement.dir === 'rtl';

  function reposition(): void {
    if (!openState || !pop.isConnected) return;
    const anchor = opts.getAnchorRect ? opts.getAnchorRect() : opts.trigger.getBoundingClientRect();
    if (!anchor) return;
    const gap = opts.gap ?? 8;
    const popRect = pop.getBoundingClientRect();
    const w = popRect.width || pop.offsetWidth || 260;
    const h = popRect.height || pop.offsetHeight || 120;

    const align = opts.align ?? 'end';
    const effectiveAlign = isRtl()
      ? align === 'start'
        ? 'end'
        : align === 'end'
          ? 'start'
          : 'center'
      : align;

    let left = anchor.left;
    if (effectiveAlign === 'end') left = anchor.right - w;
    else if (effectiveAlign === 'center') left = anchor.left + anchor.width / 2 - w / 2;

    const bounds = opts.getBoundsRect?.();
    const minTop = bounds ? Math.max(12, bounds.top + 8) : 12;
    const maxBottom = bounds ? Math.min(window.innerHeight - 12, bounds.bottom - 8) : window.innerHeight - 12;

    const placement = opts.placement ?? 'bottom';
    let top = placement === 'top' ? anchor.top - h - gap : anchor.bottom + gap;
    if (placement === 'bottom' && top + h > maxBottom && anchor.top - h - gap >= minTop) {
      top = anchor.top - h - gap;
    } else if (placement === 'top' && top < minTop && anchor.bottom + gap + h <= maxBottom) {
      top = anchor.bottom + gap;
    }
    if (top < minTop) top = minTop;

    const clamped = clampRectToViewport(left, top, w, h, window.innerWidth, window.innerHeight, 12);
    pop.style.left = `${clamped.left}px`;
    pop.style.top = `${Math.max(Math.round(minTop), clamped.top)}px`;
  }

  function close(restoreFocus = false): void {
    if (!openState) return;
    openState = false;
    if (activePopoverCloser === selfClose) activePopoverCloser = null;
    window.cancelAnimationFrame(rafId);
    rafId = 0;
    window.clearTimeout(closeTimer);
    document.removeEventListener('pointerdown', onOutsidePointer, true);
    document.removeEventListener('keydown', onEscapeKey, true);
    window.removeEventListener('resize', reposition);
    window.removeEventListener('scroll', onScroll, true);

    pop.classList.remove('is-open');
    opts.trigger.setAttribute('aria-expanded', 'false');

    const finish = () => {
      if (!openState) {
        pop.hidden = true;
        pop.remove();
      }
    };

    if (prefersReducedMotion()) {
      finish();
    } else {
      closeTimer = window.setTimeout(finish, 140);
    }

    if (restoreFocus && opts.trigger.isConnected) {
      opts.trigger.focus({ preventScroll: true });
    }
    opts.onClose?.();
  }

  const selfClose = () => close(false);

  function onOutsidePointer(e: PointerEvent): void {
    if (!openState) return;
    const target = e.target as Node;
    if (!pop.contains(target) && !opts.trigger.contains(target)) {
      close(false);
    }
  }

  function onEscapeKey(e: KeyboardEvent): void {
    if (!openState || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  }

  function onScroll(e: Event): void {
    if (!openState) return;
    if (e.target instanceof Node && pop.contains(e.target)) return;
    reposition();
  }

  function open(): void {
    if (openState) {
      reposition();
      return;
    }
    closeActivePopover();
    window.clearTimeout(closeTimer);
    window.cancelAnimationFrame(rafId);

    openState = true;
    activePopoverCloser = selfClose;
    if (!pop.isConnected) document.body.appendChild(pop);
    pop.hidden = false;
    opts.trigger.setAttribute('aria-expanded', 'true');
    reposition();

    if (prefersReducedMotion()) {
      pop.classList.add('is-open');
    } else {
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (!openState) return;
        pop.classList.add('is-open');
        reposition();
      });
    }

    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('keydown', onEscapeKey, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', onScroll, true);
    opts.onOpen?.();
  }

  function toggle(): void {
    if (openState) close(true);
    else open();
  }

  const onTriggerClick = (e: Event) => {
    e.stopPropagation();
    toggle();
  };
  if (opts.bindTrigger !== false) {
    opts.trigger.addEventListener('click', onTriggerClick);
  }

  function destroy(): void {
    close(false);
    window.clearTimeout(closeTimer);
    if (opts.bindTrigger !== false) {
      opts.trigger.removeEventListener('click', onTriggerClick);
    }
    pop.remove();
  }

  return {
    el: pop,
    isOpen: () => openState,
    open,
    close,
    toggle,
    reposition,
    destroy
  };
}

export interface WorkbenchModalOptions {
  title: string;
  eyebrow?: string;
  body: HTMLElement;
  footer?: HTMLElement;
  role?: 'dialog' | 'alertdialog';
  size?: 'sm' | 'md' | 'lg';
  onClose?: () => void;
}

export interface WorkbenchModalHandle {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  destroy: () => void;
}

export function createWorkbenchModal(opts: WorkbenchModalOptions): WorkbenchModalHandle {
  const backdrop = document.createElement('div');
  backdrop.className = 'ed-modal-backdrop';
  backdrop.hidden = true;

  const card = document.createElement('section');
  card.className = `ed-modal-card ed-modal-${opts.size ?? 'md'}`;
  card.setAttribute('role', opts.role ?? 'dialog');
  card.setAttribute('aria-modal', 'true');
  const titleId = `ed-modal-title-${Math.random().toString(36).slice(2, 9)}`;
  card.setAttribute('aria-labelledby', titleId);

  const head = document.createElement('div');
  head.className = 'ed-modal-head';

  const headText = document.createElement('div');
  if (opts.eyebrow) {
    const eb = document.createElement('div');
    eb.className = 'ed-modal-eyebrow';
    eb.textContent = opts.eyebrow;
    headText.appendChild(eb);
  }
  const title = document.createElement('h2');
  title.id = titleId;
  title.className = 'ed-modal-title';
  title.textContent = opts.title;
  headText.appendChild(title);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ed-icon-btn';
  closeBtn.setAttribute('aria-label', t('wb.close'));
  closeBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  head.append(headText, closeBtn);

  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'ed-modal-body';
  bodyWrap.appendChild(opts.body);

  card.append(head, bodyWrap);
  if (opts.footer) {
    const footWrap = document.createElement('div');
    footWrap.className = 'ed-modal-foot';
    footWrap.appendChild(opts.footer);
    card.appendChild(footWrap);
  }
  backdrop.appendChild(card);

  let openState = false;
  let lastFocused: HTMLElement | null = null;
  let closeTimer: number | undefined;

  function close(): void {
    if (!openState) return;
    openState = false;
    backdrop.classList.remove('is-open');
    backdrop.removeEventListener('keydown', onKeyDown);
    const finish = () => {
      if (!openState) {
        backdrop.hidden = true;
        backdrop.remove();
      }
    };
    if (prefersReducedMotion()) finish();
    else closeTimer = window.setTimeout(finish, 160);
    if (lastFocused?.isConnected) lastFocused.focus({ preventScroll: true });
    opts.onClose?.();
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    trapModalFocus(card, e);
  }

  function open(): void {
    if (openState) return;
    closeActivePopover();
    window.clearTimeout(closeTimer);
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openState = true;
    document.body.appendChild(backdrop);
    backdrop.hidden = false;
    if (prefersReducedMotion()) {
      backdrop.classList.add('is-open');
    } else {
      window.requestAnimationFrame(() => {
        if (openState) backdrop.classList.add('is-open');
      });
    }
    backdrop.addEventListener('keydown', onKeyDown);
    closeBtn.focus({ preventScroll: true });
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) close();
  });

  return {
    open,
    close,
    isOpen: () => openState,
    destroy: () => {
      close();
      window.clearTimeout(closeTimer);
      backdrop.remove();
    }
  };
}

export interface InWorkspaceDropOverlayOptions {
  target: HTMLElement;
  getTool: () => Tool | null;
  hasActiveFiles: () => boolean;
  onAddFiles: (files: File[]) => void;
  onReplaceFiles: (files: File[]) => void;
  getCompatibleTools: (files: File[]) => Tool[];
  onJumpToTool: (tool: Tool, files: File[]) => void;
}

export interface InWorkspaceDropOverlayHandle {
  destroy: () => void;
}

export function createInWorkspaceDropOverlay(
  opts: InWorkspaceDropOverlayOptions
): InWorkspaceDropOverlayHandle {
  const dropHint = document.createElement('div');
  dropHint.className = 'ed-ws-drop-hint';
  dropHint.hidden = true;
  dropHint.setAttribute('aria-hidden', 'true');
  const dropHintInner = document.createElement('div');
  dropHintInner.className = 'ed-ws-drop-hint-card';
  const dropHintTitle = document.createElement('strong');
  const dropHintSub = document.createElement('span');
  dropHintInner.append(dropHintTitle, dropHintSub);
  dropHint.appendChild(dropHintInner);

  const choiceBar = document.createElement('div');
  choiceBar.className = 'ed-ws-drop-choice';
  choiceBar.setAttribute('role', 'alertdialog');
  choiceBar.setAttribute('aria-modal', 'false');
  choiceBar.hidden = true;

  let dragDepth = 0;

  function dismissChoice(): void {
    choiceBar.hidden = true;
    choiceBar.innerHTML = '';
  }

  function showChoiceDialog(compatible: File[], rejected: File[], tool: Tool): void {
    choiceBar.innerHTML = '';
    const msg = document.createElement('p');
    msg.className = 'ed-ws-drop-choice-msg';

    const btnRow = document.createElement('div');
    btnRow.className = 'ed-ws-drop-choice-actions';

    if (compatible.length === 0) {
      const fmtText = (
        TOOL_FORMATS_BY_ID[tool.id] ?? tool.accepts.map(e => e.replace(/^\./, '').toUpperCase())
      ).join(', ');
      msg.textContent = t('wb.drop.incompatible', {
        files: rejected.map(f => f.name).join(', '),
        tool: getToolName(tool.id, tool.name),
        formats: fmtText || t('wb.onboarding.supportedFileFallback')
      });
      const suggestions = opts.getCompatibleTools(rejected).slice(0, 2);
      for (const nextTool of suggestions) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'wb-btn wb-btn-primary';
        jumpBtn.textContent = t('wb.drop.openInTool', {
          tool: getToolName(nextTool.id, nextTool.name)
        });
        jumpBtn.addEventListener('click', () => {
          dismissChoice();
          opts.onJumpToTool(nextTool, rejected);
        });
        btnRow.appendChild(jumpBtn);
      }
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'wb-btn';
      cancelBtn.textContent = t('origin.recent.cancel');
      cancelBtn.addEventListener('click', dismissChoice);
      btnRow.appendChild(cancelBtn);
    } else {
      msg.textContent = t('wb.drop.choiceTitle', { count: compatible.length });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'wb-btn wb-btn-primary';
      addBtn.dataset.edDropAdd = '';
      addBtn.textContent = t('wb.drop.addToCurrent');
      addBtn.addEventListener('click', () => {
        dismissChoice();
        opts.onAddFiles(compatible);
      });

      const replaceBtn = document.createElement('button');
      replaceBtn.type = 'button';
      replaceBtn.className = 'wb-btn';
      replaceBtn.dataset.edDropReplace = '';
      replaceBtn.textContent = t('wb.drop.replaceExisting');
      replaceBtn.addEventListener('click', () => {
        dismissChoice();
        opts.onReplaceFiles(compatible);
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'wb-btn';
      cancelBtn.textContent = t('origin.recent.cancel');
      cancelBtn.addEventListener('click', dismissChoice);

      btnRow.append(addBtn, replaceBtn, cancelBtn);
    }

    choiceBar.append(msg, btnRow);
    choiceBar.hidden = false;
    choiceBar.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }

  const onDragEnter = (e: DragEvent) => {
    const tool = opts.getTool();
    if (!tool || !opts.hasActiveFiles()) return;
    if (!e.dataTransfer?.types?.includes('Files')) return;
    if (e.target instanceof Element && e.target.closest('.wb-onboarding-dropzone')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth++;
    dropHintTitle.textContent = t('wb.drop.hintTitle', { tool: getToolName(tool.id, tool.name) });
    dropHintSub.textContent =
      tool.needs !== 1 ? t('wb.drop.hintMulti') : t('wb.drop.hintSingle');
    dropHint.hidden = false;
  };

  const onDragOver = (e: DragEvent) => {
    const tool = opts.getTool();
    if (!tool || !opts.hasActiveFiles()) return;
    if (!e.dataTransfer?.types?.includes('Files')) return;
    if (e.target instanceof Element && e.target.closest('.wb-onboarding-dropzone')) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const onDragLeave = (e: DragEvent) => {
    if (!opts.hasActiveFiles()) return;
    if (e.target instanceof Element && e.target.closest('.wb-onboarding-dropzone')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropHint.hidden = true;
  };

  const onDrop = (e: DragEvent) => {
    const tool = opts.getTool();
    if (!tool || !opts.hasActiveFiles()) return;
    if (e.target instanceof Element && e.target.closest('.wb-onboarding-dropzone')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    dropHint.hidden = true;

    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;

    const acceptsLower = tool.accepts.map(a => a.toLowerCase());
    const compatible =
      acceptsLower.length === 0
        ? files
        : files.filter(f => acceptsLower.includes(extOf(f.name).toLowerCase()));
    const rejected =
      acceptsLower.length === 0
        ? []
        : files.filter(f => !acceptsLower.includes(extOf(f.name).toLowerCase()));

    if (compatible.length === 0) {
      showChoiceDialog([], rejected, tool);
      return;
    }

    if (tool.needs !== 1) {
      showChoiceDialog(compatible, rejected, tool);
      return;
    }

    opts.onReplaceFiles([compatible[0]]);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !choiceBar.hidden) {
      e.preventDefault();
      e.stopPropagation();
      dismissChoice();
    }
  };

  opts.target.append(dropHint, choiceBar);
  opts.target.addEventListener('dragenter', onDragEnter);
  opts.target.addEventListener('dragover', onDragOver);
  opts.target.addEventListener('dragleave', onDragLeave);
  opts.target.addEventListener('drop', onDrop);
  opts.target.addEventListener('keydown', onKeyDown);

  return {
    destroy() {
      dismissChoice();
      dropHint.remove();
      choiceBar.remove();
      opts.target.removeEventListener('dragenter', onDragEnter);
      opts.target.removeEventListener('dragover', onDragOver);
      opts.target.removeEventListener('dragleave', onDragLeave);
      opts.target.removeEventListener('drop', onDrop);
      opts.target.removeEventListener('keydown', onKeyDown);
    }
  };
}
