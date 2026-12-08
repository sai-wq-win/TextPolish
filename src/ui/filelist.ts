import { t } from '../i18n';
import { categoryOf, escapeHtml, extOf, formatBytes } from '../utils/format';
import type { SniffedFileFormat } from '../utils/file-sniff';

export interface FileEntry {
  id: number;
  file: File;
  contentFormatMismatch?: SniffedFileFormat;
}

export interface FileListCallbacks {
  onToggle: (id: number, selected: boolean) => void;
  onRemove: (id: number) => void;
}

const REMOVE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

export function syncFileSelectionInPlace(
  listEl: HTMLUListElement,
  countEl: HTMLElement,
  clearBtn: HTMLButtonElement,
  removeBtn: HTMLButtonElement,
  selectedIds: Set<number>
): void {
  listEl.querySelectorAll<HTMLLIElement>('li[data-file-id]').forEach(li => {
    const id = Number(li.dataset.fileId);
    const isSelected = selectedIds.has(id);
    li.classList.toggle('selected', isSelected);
    const cb = li.querySelector<HTMLInputElement>('input.file-check');
    if (cb && cb.checked !== isSelected) {
      cb.checked = isSelected;
    }
  });

  countEl.textContent = t('files.selectedCount', { count: selectedIds.size });
  clearBtn.disabled = selectedIds.size === 0;
  removeBtn.disabled = selectedIds.size === 0;
}

export function renderFileList(
  listEl: HTMLUListElement,
  countEl: HTMLElement,
  clearBtn: HTMLButtonElement,
  removeBtn: HTMLButtonElement,
  entries: FileEntry[],
  selectedIds: Set<number>,
  callbacks: FileListCallbacks
): void {
  // Remember focused checkbox ID so keyboard users never lose their place
  const active = document.activeElement;
  const focusedFileId =
    active instanceof HTMLInputElement && active.classList.contains('file-check')
      ? Number(active.dataset.fileId)
      : null;

  listEl.innerHTML = '';

  if (entries.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-note';
    empty.textContent = t('files.empty');
    listEl.appendChild(empty);
  } else {
    for (const entry of entries) {
      const isSelected = selectedIds.has(entry.id);
      const ext = extOf(entry.file.name);
      const badgeLabel = ext ? ext.slice(1).toUpperCase() : 'FILE';
      const cat = categoryOf(entry.file.name);

      const li = document.createElement('li');
      li.className = isSelected ? 'file-row selected' : 'file-row';
      li.dataset.fileId = String(entry.id);

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'file-check';
      checkbox.dataset.fileId = String(entry.id);
      checkbox.checked = isSelected;
      checkbox.setAttribute('aria-label', t('files.selectLabel', { name: entry.file.name }));
      checkbox.addEventListener('change', () => {
        callbacks.onToggle(entry.id, checkbox.checked);
      });

      const badge = document.createElement('span');
      badge.className = `file-badge is-${cat}`;
      badge.textContent = badgeLabel;

      const info = document.createElement('div');
      info.className = 'file-info';
      info.innerHTML = `
        <div class="file-name" title="${escapeHtml(entry.file.name)}">${escapeHtml(entry.file.name)}</div>
        <div class="file-meta">${escapeHtml(badgeLabel)}, ${escapeHtml(formatBytes(entry.file.size))}</div>
      `;
      if (entry.contentFormatMismatch) {
        const warning = document.createElement('div');
        warning.className = 'file-format-warning';
        warning.textContent = t('files.formatMismatch', {
          extension: ext.replace(/^\./, '').toUpperCase() || 'FILE',
          detected: entry.contentFormatMismatch.toUpperCase()
        });
        info.appendChild(warning);
      }

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'file-remove';
      removeButton.innerHTML = REMOVE_ICON;
      removeButton.setAttribute('aria-label', t('files.removeLabel', { name: entry.file.name }));
      removeButton.addEventListener('click', () => callbacks.onRemove(entry.id));

      li.append(checkbox, badge, info, removeButton);
      listEl.appendChild(li);
    }
  }

  countEl.textContent = t('files.selectedCount', { count: selectedIds.size });
  clearBtn.disabled = selectedIds.size === 0;
  removeBtn.disabled = selectedIds.size === 0;

  if (focusedFileId !== null) {
    const restore = listEl.querySelector<HTMLInputElement>(
      `input.file-check[data-file-id="${focusedFileId}"]`
    );
    restore?.focus();
  }
}
