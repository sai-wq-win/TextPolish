import { t } from '../i18n';

const FIFTY_MB = 50 * 1024 * 1024;
const TWO_HUNDRED_MB = 200 * 1024 * 1024;

export interface DropzoneOptions {
  dropzoneEls: HTMLElement[];
  inputEl: HTMLInputElement;
  onFilesAdded: (files: File[], warning?: string) => void;
  onWarn: (message: string) => void;
}

export interface SizedFiles {
  accepted: File[];
  warning?: string;
}

/** Shared size safeguards: warn above 50 MB, refuse above 200 MB. */
export function validateFileSizes(incoming: File[]): SizedFiles {
  const accepted: File[] = [];
  const refused: File[] = [];
  const large: File[] = [];

  for (const file of incoming) {
    if (file.size > TWO_HUNDRED_MB) {
      refused.push(file);
      continue;
    }
    if (file.size > FIFTY_MB) {
      large.push(file);
    }
    accepted.push(file);
  }

  const warnings: string[] = [];
  if (refused.length > 0) {
    warnings.push(
      t('dropzone.refusedLarge', {
        count: refused.length,
        unit: refused.length === 1 ? t('files.unitOne') : t('files.unitMany')
      })
    );
  }
  if (large.length > 0) {
    warnings.push(
      t('dropzone.warnLarge', {
        count: large.length,
        unit: large.length === 1 ? t('files.unitOne') : t('files.unitMany')
      })
    );
  }

  return { accepted, warning: warnings.length > 0 ? warnings.join(' ') : undefined };
}

export function initDropzone(opts: DropzoneOptions): void {
  const { dropzoneEls, inputEl, onFilesAdded, onWarn } = opts;

  function handleFiles(fileList: FileList | null): void {
    if (!fileList || fileList.length === 0) return;

    const { accepted, warning } = validateFileSizes(Array.from(fileList));
    if (accepted.length > 0) {
      onFilesAdded(accepted, warning);
    } else if (warning) {
      onWarn(warning);
    }
  }

  for (const dropzoneEl of dropzoneEls) {
    let dragDepth = 0;

    dropzoneEl.addEventListener('click', e => {
      if (e.target instanceof HTMLElement && e.target.closest('button, label, a, input')) return;
      inputEl.click();
    });

    dropzoneEl.querySelectorAll<HTMLButtonElement>('[data-choose-files]').forEach(chooseBtn => {
      chooseBtn.addEventListener('click', () => inputEl.click());
    });

    dropzoneEl.addEventListener('dragenter', e => {
      e.preventDefault();
      dragDepth += 1;
      dropzoneEl.classList.add('is-dragging');
    });

    dropzoneEl.addEventListener('dragover', e => {
      e.preventDefault();
    });

    dropzoneEl.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        dropzoneEl.classList.remove('is-dragging');
      }
    });

    dropzoneEl.addEventListener('drop', e => {
      e.preventDefault();
      dragDepth = 0;
      dropzoneEl.classList.remove('is-dragging');
      handleFiles(e.dataTransfer?.files ?? null);
    });
  }

  inputEl.addEventListener('change', () => {
    handleFiles(inputEl.files);
    inputEl.value = '';
  });
}
