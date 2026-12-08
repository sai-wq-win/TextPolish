import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { inspectFileFormat } from './format';
import { sniffFileContent } from './file-sniff';

describe('file content sniffing', () => {
  it('detects PDF, PNG, JPEG, ZIP, and DOCX signatures', async () => {
    const cases: Array<[number[], string]> = [
      [[0x25, 0x50, 0x44, 0x46, 0x2d], 'pdf'],
      [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'png'],
      [[0xff, 0xd8, 0xff], 'jpeg']
    ];

    for (const [signature, expected] of cases) {
      await expect(sniffFileContent(new Blob([Uint8Array.from(signature)]))).resolves.toBe(expected);
    }

    const zip = zipSync({ 'notes.txt': strToU8('A plain ZIP archive') });
    await expect(sniffFileContent(new Blob([zip]))).resolves.toBe('zip');

    const docx = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<document/>')
    });
    await expect(sniffFileContent(new Blob([docx]))).resolves.toBe('docx');
  });

  it('warns on a renamed file without changing the extension-based format', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const inspection = await inspectFileFormat(
      new File([png], 'renamed.pdf', { type: 'application/pdf' })
    );

    expect(inspection).toEqual({ expected: 'pdf', detected: 'png', mismatch: true });

    const validJpeg = await inspectFileFormat(
      new File([Uint8Array.from([0xff, 0xd8, 0xff])], 'photo.jpg')
    );
    expect(validJpeg).toEqual({ expected: 'jpeg', detected: 'jpeg', mismatch: false });
  });

  it('does not infer a format from malformed or unrecognized content', async () => {
    await expect(sniffFileContent(new Blob([new Uint8Array([0x50, 0x4b, 0x03])]))).resolves.toBe(
      null
    );
    const inspection = await inspectFileFormat(new File(['not a PDF'], 'notes.pdf'));
    expect(inspection).toEqual({ expected: 'pdf', detected: null, mismatch: false });
  });
});
