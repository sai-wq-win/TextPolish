import { t } from '../i18n';
import { escapeHtml } from '../utils/format';
import { trapModalFocus } from './focus-trap';

export interface PaletteCommand {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

export interface PaletteController {
  open(): void;
  close(): void;
  isOpen(): boolean;
}

export function initPalette(getCommands: () => PaletteCommand[]): PaletteController {
  const backdrop = document.getElementById('palette-backdrop') as HTMLElement;
  const dialog = document.getElementById('palette') as HTMLElement;
  const input = document.getElementById('palette-input') as HTMLInputElement;
  const list = document.getElementById('palette-list') as HTMLUListElement;

  let filtered: PaletteCommand[] = [];
  let activeIndex = 0;
  let openRaf = 0;
  let closeTimer: number | undefined;
  let lastFocused: HTMLElement | null = null;

  function updateActiveClass(): void {
    const buttons = list.querySelectorAll<HTMLButtonElement>('.palette-item');
    buttons.forEach((btn, idx) => {
      const isActive = idx === activeIndex;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
      if (isActive) btn.scrollIntoView({ block: 'nearest' });
    });
  }

  function render(): void {
    list.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'palette-empty';
      empty.textContent = t('palette.empty');
      list.appendChild(empty);
      return;
    }

    filtered.forEach((cmd, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'option';
      btn.className = idx === activeIndex ? 'palette-item active' : 'palette-item';
      btn.setAttribute('aria-selected', String(idx === activeIndex));
      btn.innerHTML = `<span>${escapeHtml(cmd.label)}</span><small>${escapeHtml(cmd.hint)}</small>`;

      btn.addEventListener('mouseenter', () => {
        activeIndex = idx;
        updateActiveClass();
      });

      btn.addEventListener('click', () => {
        close();
        cmd.run();
      });

      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  function filterCommands(query: string): void {
    const q = query.trim().toLowerCase();
    const all = getCommands();
    filtered = q
      ? all.filter(c => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q))
      : all;
    activeIndex = 0;
    render();
  }

  function open(): void {
    window.cancelAnimationFrame(openRaf);
    window.clearTimeout(closeTimer);
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    input.value = '';
    filterCommands('');
    backdrop.hidden = false;
    openRaf = window.requestAnimationFrame(() => {
      openRaf = 0;
      backdrop.classList.add('open');
      input.focus();
    });
  }

  function close(): void {
    window.cancelAnimationFrame(openRaf);
    openRaf = 0;
    if (backdrop.hidden && !backdrop.classList.contains('open')) return;
    backdrop.classList.remove('open');
    if (dialog.contains(document.activeElement)) {
      input.blur();
      if (lastFocused?.isConnected) {
        lastFocused.focus();
      }
    }
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      backdrop.hidden = true;
    }, 170);
  }

  input.addEventListener('input', () => filterCommands(input.value));

  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIndex = (activeIndex + 1) % filtered.length;
        updateActiveClass();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        activeIndex = (activeIndex - 1 + filtered.length) % filtered.length;
        updateActiveClass();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = filtered[activeIndex];
      if (selected) {
        close();
        selected.run();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) close();
  });
  dialog.addEventListener('keydown', e => {
    if (!backdrop.hidden) trapModalFocus(dialog, e);
  });

  return {
    open,
    close,
    isOpen: () => !backdrop.hidden && backdrop.classList.contains('open')
  };
}
