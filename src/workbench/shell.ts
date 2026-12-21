import { t } from '../i18n';
import { getCategoryForToolId } from '../tools/categories';

export interface WorkbenchHeaderOptions {
  toolId: string;
  toolName: string;
  toolIconSvg?: string;
  breadcrumbCategory?: string;
  onHomeClick: () => void;
  onShortcutsClick?: () => void;
  onCloseClick: () => void;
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
  breadcrumb.setAttribute('aria-label', 'Breadcrumb');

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

  const privacyBadge = document.createElement('span');
  privacyBadge.className = 'wb-privacy-badge';
  privacyBadge.textContent = t('wb.localBadge');

  start.append(catTile, breadcrumb, privacyBadge);

  const end = document.createElement('div');
  end.className = 'wb-header-end';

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
