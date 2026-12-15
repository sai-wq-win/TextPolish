import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_TEMPLATES } from '../templates/builtin';
import { readCustomTemplates, saveCustomTemplates } from '../templates/schema';
import {
  applicationTrackerTool,
  readStoredApplications,
  saveStoredApplications,
  type JobApplicationRecord
} from './application-tracker';
import { bibtexCleanerTool } from './bibtex-cleaner';
import { citationFormatterTool } from './citation-formatter';
import { mergePdfsTool } from './merge-pdfs';
import { referenceAuditTool } from './reference-audit';
import { TOOLS } from './registry';
import { templateStudioTool } from './template-studio';

describe('registered tool cancellation contract', () => {
  it.each(TOOLS.map(tool => [tool.id, tool] as const))(
    '%s rejects before starting when already aborted',
    async (_id, tool) => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        tool.run([], { values: {}, signal: controller.signal })
      ).rejects.toMatchObject({ name: 'AbortError', message: 'Cancelled' });
    }
  );
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('cancellation before persistent imports commit', () => {
  it('does not save application records when cancelled during file reading', async () => {
    const previous: JobApplicationRecord[] = [
      {
        id: 'existing-record',
        company: 'Existing Lab',
        role: 'Researcher',
        status: 'Saved',
        deadline: '',
        notes: '',
        updatedAt: '2026-01-01'
      }
    ];
    const readStarted = deferred<void>();
    const readResult = deferred<string>();
    const file = new File([''], 'applications.json');
    Object.defineProperty(file, 'text', {
      value: () => {
        readStarted.resolve();
        return readResult.promise;
      }
    });

    const controller = new AbortController();

    saveStoredApplications(previous);
    try {
      const run = applicationTrackerTool.run([file], {
        values: { action: 'import', importPayload: '' },
        signal: controller.signal
      });
      await readStarted.promise;
      controller.abort();
      readResult.resolve(
        JSON.stringify([{ company: 'New Lab', role: 'Engineer', status: 'Applied' }])
      );

      await expect(run).rejects.toMatchObject({ name: 'AbortError' });
      expect(readStoredApplications()).toEqual(previous);
    } finally {
      saveStoredApplications(previous);
    }
  });

  it('does not save custom templates when cancelled during file reading', async () => {
    const previous = readCustomTemplates();
    const readStarted = deferred<void>();
    const readResult = deferred<string>();
    const candidate = { ...BUILTIN_TEMPLATES[0], id: 'cancelled-import-template' };
    const file = new File([''], 'template.json');
    Object.defineProperty(file, 'text', {
      value: () => {
        readStarted.resolve();
        return readResult.promise;
      }
    });
    const controller = new AbortController();

    saveCustomTemplates(previous);
    try {
      const run = templateStudioTool.run([file], {
        values: { action: 'import-blueprint', customJson: '' },
        signal: controller.signal
      });
      await readStarted.promise;
      controller.abort();
      readResult.resolve(JSON.stringify(candidate));

      await expect(run).rejects.toMatchObject({ name: 'AbortError' });
      expect(readCustomTemplates()).toEqual(previous);
    } finally {
      saveCustomTemplates(previous);
    }
  });
});

describe('text-file tools honor pre-aborted reads', () => {
  it.each([
    ['bibtex-cleaner', bibtexCleanerTool],
    ['citation-formatter', citationFormatterTool],
    ['reference-audit', referenceAuditTool]
  ])('%s does not start reading a selected file', async (_id, tool) => {
    const file = new File(['content'], 'references.bib');
    const read = vi.fn();
    Object.defineProperty(file, 'text', { value: read });
    const controller = new AbortController();
    controller.abort();

    await expect(
      tool.run([file], { values: {}, signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).not.toHaveBeenCalled();
  });
});

describe('cooperative cancellation at a processing boundary', () => {
  it('does not read the next PDF when cancellation arrives during the first PDF read', async () => {
    const source = await PDFDocument.create();
    source.addPage();
    const savedBytes = await source.save();
    const pdfBytes = new ArrayBuffer(savedBytes.byteLength);
    new Uint8Array(pdfBytes).set(savedBytes);
    let firstReads = 0;
    let secondReads = 0;
    const first = new File([pdfBytes], 'first.pdf');
    const second = new File([pdfBytes], 'second.pdf');
    Object.defineProperty(first, 'arrayBuffer', {
      value: async () => {
        firstReads++;
        const bytes = await Blob.prototype.arrayBuffer.call(first);
        controller.abort();
        return bytes;
      }
    });
    Object.defineProperty(second, 'arrayBuffer', {
      value: async () => {
        secondReads++;
        return Blob.prototype.arrayBuffer.call(second);
      }
    });
    const controller = new AbortController();

    await expect(
      mergePdfsTool.run([first, second], {
        values: {},
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError', message: 'Cancelled' });
    expect(firstReads).toBe(1);
    expect(secondReads).toBe(0);
  });
});

