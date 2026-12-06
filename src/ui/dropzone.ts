const FIFTY_MB = 50 * 1024 * 1024;
const TWO_HUNDRED_MB = 200 * 1024 * 1024;

export interface DropzoneOptions {
  dropzoneEl: HTMLElement;
  inputEl: HTMLInputElement;
  onFilesAdded: (files: File[], warning?: string) => void;
  onWarn: (message: string) => void;
}

export function initDropzone(opts: DropzoneOptions): void {
  const { dropzoneEl, inputEl, onFilesAdded, onWarn } = opts;
  let dragDepth = 0;

  function handleFiles(fileList: FileList | null): void {
    if (!fileList || fileList.length === 0) return;

    const accepted: File[] = [];
    const refused: File[] = [];
    const large: File[] = [];

    for (const file of Array.from(fileList)) {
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
        `Refused ${refused.length} file${refused.length === 1 ? '' : 's'} over 200 MB; they cannot be processed safely in the browser.`
      );
    }
    if (large.length > 0) {
      warnings.push(
        `${large.length} file${large.length === 1 ? '' : 's'} over 50 MB may take a few seconds to process.`
      );
    }

    const warning = warnings.join(' ');
    if (accepted.length > 0) {
      onFilesAdded(accepted, warning || undefined);
    } else if (warning) {
      onWarn(warning);
    }
  }

  dropzoneEl.addEventListener('click', e => {
    if (e.target instanceof HTMLElement && e.target.closest('button, label, a, input')) return;
    inputEl.click();
  });

  const chooseBtn = dropzoneEl.querySelector<HTMLButtonElement>('#choose-files-btn');
  chooseBtn?.addEventListener('click', () => {
    inputEl.click();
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

  inputEl.addEventListener('change', () => {
    handleFiles(inputEl.files);
    inputEl.value = '';
  });
}
