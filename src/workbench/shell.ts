import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import { getCategoryForToolId, TOOL_FORMATS_BY_ID } from '../tools/categories';
import { getToolById, TOOLS } from '../tools/registry';
import type { Tool } from '../tools/types';
import { extOf } from '../utils/format';
import { isFavouriteTool, toggleFavouriteTool } from '../utils/storage';
import { createAnchoredPopover, type AnchoredPopoverHandle } from './overlays';

export interface WorkbenchHeaderOptions {
  toolId: string;
  toolName: string;
  toolIconSvg?: string;
  breadcrumbCategory?: string;
  onHomeClick: () => void;
  onShortcutsClick?: () => void;
  onCloseClick: () => void;
  onSwitchTool?: (tool: Tool, files: File[]) => void;
  onFavouriteChanged?: () => void;
  getCurrentFiles?: () => File[];
  primaryAction?: {
    label: string;
    datasetAttr?: string;
    onClick: () => void;
  };
  extraActions?: HTMLElement[];
}

export interface WorkbenchHeaderHandle {
  root: HTMLElement;
  primaryBtn: HTMLButtonElement | null;
  setDocBadge: (text: string | null) => void;
  destroy: () => void;
}

export interface ContinueWithBarOptions {
  currentToolId: string;
  outputFile: File;
  onSelectTool: (tool: Tool, file: File) => void;
}

/** Shared post-export chaining bar recommending compatible next tools from canonical TOOLS. */
export function createContinueWithBar(opts: ContinueWithBarOptions): HTMLElement | null {
  const outExt = extOf(opts.outputFile.name).toLowerCase();
  const nextTools = TOOLS.filter(
    candidate =>
      candidate.id !== opts.currentToolId &&
      candidate.accepts.length > 0 &&
      candidate.accepts.some(a => a.toLowerCase() === outExt)
  ).slice(0, 3);
  if (nextTools.length === 0) return null;

  const bar = document.createElement('div');
  bar.className = 'ed-continue-bar wb-continue-bar';
  bar.dataset.wbContinueBar = '';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', t('wb.continue.label'));

  const lbl = document.createElement('span');
  lbl.className = 'ed-continue-label';
  lbl.textContent = t('wb.continue.label');
  bar.appendChild(lbl);

  const arrow = document.documentElement.dir === 'rtl' ? '←' : '→';
  for (const nextTool of nextTools) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ed-continue-chip';
    btn.textContent = `${getToolName(nextTool.id, nextTool.name)} ${arrow}`;
    btn.addEventListener('click', () => {
      opts.onSelectTool(nextTool, opts.outputFile);
    });
    bar.appendChild(btn);
  }
  return bar;
}

export function createWorkbenchHeader(opts: WorkbenchHeaderOptions): WorkbenchHeaderHandle {
  const catMeta = getCategoryForToolId(opts.toolId);
  const header = document.createElement('header');
  header.className = 'wb-header';

  const start = document.createElement('div');
  start.className = 'wb-header-start';

  const catTile = document.createElement('span');
  catTile.className = 'wb-cat-tile';
  catTile.setAttribute('aria-hidden', 'true');
  const tileSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  tileSvg.setAttribute('viewBox', '0 0 24 24');
  tileSvg.setAttribute('width', '18');
  tileSvg.setAttribute('height', '18');
  tileSvg.setAttribute('fill', 'none');
  tileSvg.setAttribute('stroke', 'currentColor');
  tileSvg.setAttribute('stroke-width', '1.9');
  tileSvg.setAttribute('stroke-linecap', 'round');
  tileSvg.setAttribute('stroke-linejoin', 'round');
  tileSvg.innerHTML =
    opts.toolIconSvg ??
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>';
  catTile.appendChild(tileSvg);

  const breadcrumb = document.createElement('nav');
  breadcrumb.className = 'wb-breadcrumb';
  breadcrumb.setAttribute('aria-label', t('wb.common.breadcrumb'));

  const homeCrumb = document.createElement('button');
  homeCrumb.type = 'button';
  homeCrumb.className = 'wb-breadcrumb-link';
  homeCrumb.textContent = 'Origin';
  homeCrumb.addEventListener('click', opts.onHomeClick);

  const sep1 = document.createElement('span');
  sep1.className = 'wb-breadcrumb-sep';
  sep1.setAttribute('aria-hidden', 'true');
  sep1.textContent = '/';

  const catCrumb = document.createElement('span');
  catCrumb.className = 'wb-breadcrumb-doc';
  catCrumb.textContent = opts.breadcrumbCategory ?? t(catMeta.labelKey);

  const sep2 = document.createElement('span');
  sep2.className = 'wb-breadcrumb-sep wb-breadcrumb-doc';
  sep2.setAttribute('aria-hidden', 'true');
  sep2.textContent = '/';

  const titleEl = document.createElement('h2');
  titleEl.className = 'wb-title';
  titleEl.textContent = opts.toolName;

  breadcrumb.append(homeCrumb, sep1, catCrumb, sep2, titleEl);

  const popovers: AnchoredPopoverHandle[] = [];

  const privacyBadge = document.createElement('button');
  privacyBadge.type = 'button';
  privacyBadge.className = 'wb-privacy-badge wb-privacy-btn';
  privacyBadge.dataset.wbLocalBadge = '';
  privacyBadge.textContent = t('wb.localBadge');

  const proofBody = document.createElement('div');
  proofBody.className = 'ed-local-proof';
  const proofTitle = document.createElement('strong');
  const proofList = document.createElement('ul');
  proofBody.append(proofTitle, proofList);
  popovers.push(
    createAnchoredPopover({
      id: `wb-local-proof-${opts.toolId}`,
      trigger: privacyBadge,
      content: proofBody,
      align: 'start',
      onOpen: () => {
        proofTitle.textContent = t('origin.local.title');
        proofList.innerHTML = '';
        const offlineReady = Boolean('serviceWorker' in navigator && navigator.serviceWorker.controller);
        for (const text of [
          t('origin.local.bytes'),
          t('origin.local.csp'),
          offlineReady ? t('origin.local.offlineReady') : t('origin.local.offlineChecking')
        ]) {
          const li = document.createElement('li');
          li.textContent = text;
          proofList.appendChild(li);
        }
      }
    })
  );

  start.append(catTile, breadcrumb, privacyBadge);

  const end = document.createElement('div');
  end.className = 'wb-header-end';

  if (opts.onSwitchTool) {
    const relatedBtn = document.createElement('button');
    relatedBtn.type = 'button';
    relatedBtn.className = 'wb-btn wb-related-btn';
    relatedBtn.dataset.wbRelated = '';
    relatedBtn.textContent = t('wb.related.button');

    const relatedBody = document.createElement('div');
    relatedBody.className = 'ed-popover-list';
    const relatedPop = createAnchoredPopover({
      id: `wb-related-${opts.toolId}`,
      trigger: relatedBtn,
      content: relatedBody,
      align: 'end',
      onOpen: () => {
        relatedBody.innerHTML = '';
        const h = document.createElement('div');
        h.className = 'ed-popover-title';
        h.textContent = t('wb.related.title');
        relatedBody.appendChild(h);
        const curTool = getToolById(opts.toolId);
        const curAcc = new Set((curTool?.accepts ?? []).map(a => a.toLowerCase()));
        const curCat = catMeta.id;
        const related = TOOLS.filter(c => c.id !== opts.toolId)
          .map(c => ({
            c,
            score:
              (getCategoryForToolId(c.id).id === curCat ? 3 : 0) +
              c.accepts.filter(a => curAcc.has(a.toLowerCase())).length * 2
          }))
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map(x => x.c);

        if (related.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'ed-popover-empty';
          empty.textContent = t('wb.related.empty');
          relatedBody.appendChild(empty);
          return;
        }
        const curFiles = opts.getCurrentFiles?.() ?? [];
        for (const nextTool of related) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'ed-popover-item';
          const b = document.createElement('b');
          b.textContent = getToolName(nextTool.id, nextTool.name);
          const s = document.createElement('small');
          s.textContent = (TOOL_FORMATS_BY_ID[nextTool.id] ?? []).slice(0, 3).join(' · ');
          item.append(b, s);
          item.addEventListener('click', () => {
            relatedPop.close(false);
            const acc = nextTool.accepts.map(a => a.toLowerCase());
            const compat = acc.length === 0 ? curFiles : curFiles.filter(f => acc.includes(extOf(f.name).toLowerCase()));
            opts.onSwitchTool?.(nextTool, compat);
          });
          relatedBody.appendChild(item);
        }
      }
    });
    popovers.push(relatedPop);
    end.appendChild(relatedBtn);
  }

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'wb-btn wb-btn-icon ed-panel-fav-btn';
  favBtn.dataset.wbFav = '';
  const syncFav = () => {
    const isFav = isFavouriteTool(opts.toolId);
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.classList.toggle('is-fav', isFav);
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.setAttribute(
      'aria-label',
      isFav ? t('origin.fav.remove', { tool: opts.toolName }) : t('origin.fav.add', { tool: opts.toolName })
    );
  };
  syncFav();
  favBtn.addEventListener('click', () => {
    toggleFavouriteTool(opts.toolId);
    syncFav();
    opts.onFavouriteChanged?.();
  });
  end.appendChild(favBtn);

  if (opts.extraActions) {
    for (const el of opts.extraActions) {
      end.appendChild(el);
    }
  }

  if (opts.onShortcutsClick) {
    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'wb-btn wb-btn-icon';
    helpBtn.textContent = '?';
    helpBtn.title = t('wb.shortcuts');
    helpBtn.setAttribute('aria-label', t('wb.shortcuts'));
    helpBtn.dataset.wbShortcuts = '';
    helpBtn.addEventListener('click', opts.onShortcutsClick);
    end.appendChild(helpBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'wb-btn';
  closeBtn.textContent = t('wb.close');
  closeBtn.dataset.wbClose = '';
  closeBtn.addEventListener('click', opts.onCloseClick);
  end.appendChild(closeBtn);

  let primaryBtn: HTMLButtonElement | null = null;
  if (opts.primaryAction) {
    primaryBtn = document.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'wb-btn wb-btn-primary';
    primaryBtn.textContent = opts.primaryAction.label;
    if (opts.primaryAction.datasetAttr) {
      primaryBtn.setAttribute(opts.primaryAction.datasetAttr, '');
    }
    primaryBtn.addEventListener('click', opts.primaryAction.onClick);
    end.appendChild(primaryBtn);
  }

  header.append(start, end);

  return {
    root: header,
    primaryBtn,
    setDocBadge(text: string | null) {
      privacyBadge.textContent = text ? `${text} · ${t('wb.status.local')}` : t('wb.localBadge');
    },
    destroy() {
      for (const pop of popovers) pop.destroy();
    }
  };
}

export interface IconButtonOptions {
  label: string;
  svgPath?: string;
  textLabel?: string;
  dataAttr?: string;
  pressed?: boolean;
  danger?: boolean;
  onClick?: () => void;
}

export function createIconButton(opts: IconButtonOptions): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = opts.textLabel ? 'wb-tool-btn wb-tool-btn-labeled' : 'wb-tool-btn';
  if (opts.danger) btn.classList.add('wb-tool-btn-danger');
  btn.setAttribute('aria-label', opts.label);
  btn.title = opts.label;
  if (opts.pressed !== undefined) {
    btn.setAttribute('aria-pressed', opts.pressed ? 'true' : 'false');
  }
  if (opts.dataAttr) {
    btn.setAttribute(opts.dataAttr, '');
  }
  if (opts.svgPath) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.85');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('wb-icon-svg');
    svg.innerHTML = opts.svgPath;
    btn.appendChild(svg);
  }
  if (opts.textLabel) {
    const span = document.createElement('span');
    span.className = 'wb-tool-btn-text';
    span.textContent = opts.textLabel;
    btn.appendChild(span);
  }
  if (opts.onClick) {
    btn.addEventListener('click', opts.onClick);
  }
  return btn;
}

export interface PanelSectionOptions {
  title: string;
  body?: HTMLElement;
}

export interface PanelSectionHandle {
  root: HTMLElement;
  body: HTMLElement;
}

export function createPanelSection(opts: PanelSectionOptions): PanelSectionHandle {
  const section = document.createElement('section');
  section.className = 'wb-prop-section';

  const heading = document.createElement('h4');
  heading.className = 'wb-prop-heading';
  heading.textContent = opts.title;

  const body = opts.body ?? document.createElement('div');
  body.classList.add('wb-prop-body');

  section.append(heading, body);
  return { root: section, body };
}

export interface SwitchOptions {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  dataAttr?: string;
  onChange: (checked: boolean) => void;
}

export interface SwitchHandle {
  root: HTMLElement;
  button: HTMLButtonElement;
  isChecked: () => boolean;
  setChecked: (checked: boolean) => void;
}

export function createSwitch(opts: SwitchOptions): SwitchHandle {
  let checked = opts.checked;
  const row = document.createElement('div');
  row.className = 'wb-switch-row';

  const textCol = document.createElement('div');
  textCol.className = 'wb-switch-text';

  const labelEl = document.createElement('label');
  labelEl.className = 'wb-switch-label';
  labelEl.textContent = opts.label;
  const switchId = opts.id ?? `wb-sw-${Math.random().toString(36).slice(2, 8)}`;
  labelEl.htmlFor = switchId;
  textCol.appendChild(labelEl);

  if (opts.description) {
    const desc = document.createElement('span');
    desc.className = 'wb-switch-desc';
    desc.textContent = opts.description;
    textCol.appendChild(desc);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.id = switchId;
  button.className = 'wb-switch';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', checked ? 'true' : 'false');
  if (opts.dataAttr) button.setAttribute(opts.dataAttr, '');

  const thumb = document.createElement('span');
  thumb.className = 'wb-switch-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  button.appendChild(thumb);

  const toggle = () => {
    checked = !checked;
    button.setAttribute('aria-checked', checked ? 'true' : 'false');
    opts.onChange(checked);
  };
  button.addEventListener('click', toggle);

  row.append(textCol, button);
  return {
    root: row,
    button,
    isChecked: () => checked,
    setChecked(next: boolean) {
      checked = next;
      button.setAttribute('aria-checked', checked ? 'true' : 'false');
    }
  };
}

export interface StatusBarHandle {
  root: HTMLElement;
  changesEl: HTMLSpanElement;
  selectionEl: HTMLSpanElement;
  pagesEl: HTMLSpanElement;
  zoomEl: HTMLSpanElement;
}

export function createStatusBar(initial: {
  changes?: string;
  selection?: string;
  pages?: string;
  zoom?: string;
}): StatusBarHandle {
  const wrap = document.createElement('footer');
  wrap.className = 'wb-status-wrap';

  const strip = document.createElement('div');
  strip.className = 'wb-status-bar';

  const left = document.createElement('div');
  left.className = 'wb-status-group';
  const changesEl = document.createElement('span');
  changesEl.dataset.wbStatusChanges = '';
  changesEl.textContent = initial.changes ?? t('wb.noChanges');
  const selectionEl = document.createElement('span');
  selectionEl.dataset.wbStatusSelection = '';
  selectionEl.textContent = initial.selection ?? '';
  left.append(changesEl, selectionEl);

  const center = document.createElement('div');
  center.className = 'wb-status-group';
  const pagesEl = document.createElement('span');
  pagesEl.dataset.wbStatusPages = '';
  pagesEl.textContent = initial.pages ?? '';
  const zoomEl = document.createElement('span');
  zoomEl.dataset.wbStatusZoom = '';
  zoomEl.textContent = initial.zoom ?? '';
  center.append(pagesEl, zoomEl);

  strip.append(left, center);

  const footer = document.createElement('div');
  footer.className = 'wb-status-footer';
  const dot = document.createElement('span');
  dot.className = 'wb-status-dot';
  dot.setAttribute('aria-hidden', 'true');
  const privacyText = document.createElement('span');
  privacyText.textContent = `${t('wb.status.local')} · ${t('wb.localBadge')}`;
  footer.append(dot, privacyText);

  wrap.append(strip, footer);

  return { root: wrap, changesEl, selectionEl, pagesEl, zoomEl };
}

export interface MenuItemSpec {
  label: string;
  shortcut?: string;
  disabled?: () => boolean;
  action: () => void;
}

export interface MenuDef {
  name: string;
  label: string;
  entries: Array<MenuItemSpec | 'sep'>;
}

export function createMenuBar(menuDefs: MenuDef[]): { root: HTMLElement; closeAll: () => void } {
  const menubar = document.createElement('div');
  menubar.className = 'wb-menubar';
  menubar.setAttribute('role', 'menubar');
  menubar.setAttribute('aria-label', t('wb.toolbarLabel'));

  let openMenuName: string | null = null;
  const menuItemsRefreshers: Array<() => void> = [];

  function closeAll(): void {
    openMenuName = null;
    menubar.querySelectorAll<HTMLButtonElement>('.wb-menu-trigger').forEach(btn => {
      btn.setAttribute('aria-expanded', 'false');
    });
    menubar.querySelectorAll<HTMLElement>('.wb-menu-dropdown').forEach(dd => {
      dd.hidden = true;
    });
  }

  for (const def of menuDefs) {
    const wrap = document.createElement('div');
    wrap.className = 'wb-menu-wrap';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'wb-menu-trigger';
    trigger.setAttribute('role', 'menuitem');
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.dataset.wbMenu = def.name;
    trigger.textContent = def.label;

    const dropdown = document.createElement('div');
    dropdown.className = 'wb-menu-dropdown';
    dropdown.setAttribute('role', 'menu');
    dropdown.hidden = true;

    const items: Array<{ el: HTMLButtonElement; spec: MenuItemSpec }> = [];
    for (const entry of def.entries) {
      if (entry === 'sep') {
        const sep = document.createElement('div');
        sep.className = 'wb-menu-sep';
        sep.setAttribute('role', 'separator');
        dropdown.appendChild(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-menu-item';
      btn.setAttribute('role', 'menuitem');
      const lbl = document.createElement('span');
      lbl.textContent = entry.label;
      btn.appendChild(lbl);
      if (entry.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'wb-menu-shortcut';
        sc.textContent = entry.shortcut;
        btn.appendChild(sc);
      }
      btn.addEventListener('click', () => {
        closeAll();
        entry.action();
      });
      dropdown.appendChild(btn);
      items.push({ el: btn, spec: entry });
    }

    menuItemsRefreshers.push(() => {
      for (const item of items) {
        item.el.disabled = item.spec.disabled ? item.spec.disabled() : false;
      }
    });

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = openMenuName !== def.name;
      closeAll();
      if (willOpen) {
        for (const fn of menuItemsRefreshers) fn();
        openMenuName = def.name;
        trigger.setAttribute('aria-expanded', 'true');
        dropdown.hidden = false;
      }
    });

    wrap.append(trigger, dropdown);
    menubar.appendChild(wrap);
  }

  return { root: menubar, closeAll };
}
