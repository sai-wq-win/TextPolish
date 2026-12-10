import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  categoryOf,
  cleanPlainText,
  countSentencesInString,
  countWordsInString,
  escapeHtml,
  extOf,
  formatBytes,
  readTextFromFile,
  sanitizeZipEntryName
} from './format';

describe('format utilities', () => {
  it('counts words accurately across extra whitespace, newlines, BOM, and all 7 script families', () => {
    expect(countWordsInString('')).toBe(0);
    expect(countWordsInString('   \n\t  ')).toBe(0);
    expect(countWordsInString('\uFEFFHello   world\nfrom  OriginLocal3.')).toBe(4);
    expect(countWordsInString('Hello — world')).toBe(2);
    expect(countWordsInString('日本語のテスト')).toBe(7);
    expect(countWordsInString('中文测试 123')).toBe(5);
    expect(countWordsInString('한국어 논문 작성 도구')).toBe(4);
    expect(countWordsInString('مرحبا بكم في اختبار النص العربي ، شكراً')).toBe(7);
    expect(countWordsInString("L'analyse scientifique aujourd'hui.")).toBe(3);
    expect(countWordsInString('Revisión rápida del manuscrito.')).toBe(4);
  });

  it('counts sentences for Latin, trailing unpunctuated clauses, CJK, and Arabic punctuation', () => {
    expect(countSentencesInString('')).toBe(0);
    expect(countSentencesInString('First sentence. Second sentence!')).toBe(2);
    expect(countSentencesInString('One. Two')).toBe(2);
    expect(countSentencesInString('最初の文。次の文！')).toBe(2);
    expect(countSentencesInString('هل هذا واضح؟ نعم.')).toBe(2);
  });

  it('strips leading BOM and zero-width spaces when cleaning text', () => {
    expect(cleanPlainText('\uFEFF  \u201CHello\u201D\u200B   world  ')).toBe('"Hello" world');
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('extracts extensions and maps categories', () => {
    expect(extOf('essay.MD')).toBe('.md');
    expect(extOf('README')).toBe('');
    expect(categoryOf('paper.pdf')).toBe('pdf');
    expect(categoryOf('notes.md')).toBe('text');
    expect(categoryOf('draft.docx')).toBe('word');
    expect(categoryOf('scan.jpeg')).toBe('image');
    expect(categoryOf('refs.bib')).toBe('bib');
  });

  it('escapes HTML special characters', () => {
    expect(escapeHtml('<script>"alert&\'1\'"</script>')).toBe(
      '&lt;script&gt;&quot;alert&amp;&#39;1&#39;&quot;&lt;/script&gt;'
    );
  });

  it('extracts DOCX paragraphs and table cells via readTextFromFile and sanitizes ZIP entry names', { timeout: 15_000 }, async () => {
    const docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>Body Paragraph</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>CellOne</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>CellTwo</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '</w:body></w:document>';
    const ctXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const bytes = zipSync({
      '[Content_Types].xml': strToU8(ctXml),
      '_rels/.rels': strToU8(relsXml),
      'word/document.xml': strToU8(docXml)
    });
    const docx = new File([bytes.slice().buffer], 'table.docx');
    const extracted = await readTextFromFile(docx);
    expect(extracted).toContain('Body Paragraph');
    expect(extracted).toContain('CellOne');
    expect(extracted).toContain('CellTwo');

    expect(sanitizeZipEntryName('../../evil\\secret.pdf')).toBe('secret.pdf');
    expect(sanitizeZipEntryName('..')).toBe('file');
  });

  it('extracts DOCX body & XML entities and confirms mammoth omits headers and footnotes', async () => {
    const docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>Body &amp; Entities</w:t><w:footnoteReference w:id="1"/></w:r></w:p>' +
      '</w:body></w:document>';
    const fnXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:footnote w:id="1"><w:p><w:r><w:t>FootnoteTextOnly</w:t></w:r></w:p></w:footnote></w:footnotes>';
    const hdrXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:p><w:r><w:t>HeaderTextOnly</w:t></w:r></w:p></w:hdr>';
    const ctXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' +
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>';
    const relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const docRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>';
    const bytes = zipSync({
      '[Content_Types].xml': strToU8(ctXml),
      '_rels/.rels': strToU8(relsXml),
      'word/_rels/document.xml.rels': strToU8(docRelsXml),
      'word/document.xml': strToU8(docXml),
      'word/footnotes.xml': strToU8(fnXml),
      'word/header1.xml': strToU8(hdrXml)
    });
    const extracted = await readTextFromFile(new File([bytes.slice().buffer], 'notes.docx'));
    expect(extracted).toContain('Body & Entities');
    expect(extracted).not.toContain('HeaderTextOnly');
    expect(extracted).not.toContain('FootnoteTextOnly');
  });
  it('decodes UTF-16 BOM text files instead of producing NUL-filled mojibake', async () => {
    const utf16le = (text: string) => {
      const bytes = new Uint8Array(2 + text.length * 2);
      bytes[0] = 0xff;
      bytes[1] = 0xfe;
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        bytes[2 + i * 2] = code & 0xff;
        bytes[3 + i * 2] = code >> 8;
      }
      return bytes;
    };
    const utf16be = (text: string) => {
      const bytes = new Uint8Array(2 + text.length * 2);
      bytes[0] = 0xfe;
      bytes[1] = 0xff;
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        bytes[2 + i * 2] = code >> 8;
        bytes[3 + i * 2] = code & 0xff;
      }
      return bytes;
    };

    expect(await readTextFromFile(new File([utf16le('Hello 世界')], 'notes.txt'))).toBe('Hello 世界');
    expect(await readTextFromFile(new File([utf16be('Résumé оценки')], 'notes.md'))).toBe('Résumé оценки');
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Hello')]);
    expect(await readTextFromFile(new File([utf8Bom], 'bom.txt'))).toBe('Hello');
  });

  it('does not start reading a text file when the signal is already aborted', async () => {
    const file = new File(['content'], 'notes.txt');
    let reads = 0;
    Object.defineProperty(file, 'text', { value: async () => { reads++; return 'content'; } });
    const controller = new AbortController();
    controller.abort();

    await expect(readTextFromFile(file, undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(0);
  });

  it('rejects with AbortError when cancellation occurs during UTF-16 decoding', async () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00]);
    const file = new File([bytes], 'notes.txt');
    let resolveRead!: (value: ArrayBuffer) => void;
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => new Promise<ArrayBuffer>(resolve => { resolveRead = resolve; })
    });
    const controller = new AbortController();
    const result = readTextFromFile(file, undefined, controller.signal);
    while (!resolveRead) await Promise.resolve();
    controller.abort();
    resolveRead(bytes.buffer.slice(0) as ArrayBuffer);

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects with AbortError after an in-flight text read resolves following cancellation', async () => {
    const file = new File([''], 'notes.txt');
    let resolveRead!: (value: string) => void;
    let reads = 0;
    Object.defineProperty(file, 'text', {
      value: () => {
        reads++;
        return new Promise<string>(resolve => { resolveRead = resolve; });
      }
    });
    const controller = new AbortController();
    const result = readTextFromFile(file, undefined, controller.signal);
    // The BOM probe reads a couple of bytes first; wait until the text read itself is in flight.
    while (reads === 0) await Promise.resolve();
    expect(reads).toBe(1);
    controller.abort();
    resolveRead('late content');

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

});
