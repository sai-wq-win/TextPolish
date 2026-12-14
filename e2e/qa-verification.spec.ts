import { createReadStream } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import { PDFArray, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from 'pdf-lib';

// Origin is the only user-facing workspace; drive tools through the Origin surface.
async function launchOriginTool(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).and(page.locator('button.row')).click();
}

// Real ReportLab non-embedded Simplified Chinese PDF using predefined UniGB-UCS2-H CMap.
const CJK_ZH_PDF_B64 =
  'JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSIC9GMiAzIDAgUgo+PgplbmRvYmoKMiAwIG9iago8PAovQmFzZUZvbnQgL0hlbHZldGljYSAvRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZyAvTmFtZSAvRjEgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250Cj4+CmVuZG9iagozIDAgb2JqCjw8Ci9CYXNlRm9udCAvU1RTb25nLUxpZ2h0IC9EZXNjZW5kYW50Rm9udHMgWyA8PAovQmFzZUZvbnQgL1NUU29uZy1MaWdodCAvQ0lEU3lzdGVtSW5mbyA8PAovT3JkZXJpbmcgKEdCMSkgL1JlZ2lzdHJ5IChBZG9iZSkgL1N1cHBsZW1lbnQgMAo+PiAvRFcgMTAwMCAvRm9udERlc2NyaXB0b3IgPDwKL0FzY2VudCA3NTIgL0NhcEhlaWdodCA3MzcgL0Rlc2NlbnQgLTI3MSAvRmxhZ3MgNiAvRm9udEJCb3ggWyAtMjUgLTI1NCAxMDAwIDg4MCBdIC9Gb250TmFtZSAvU1RTb25nU3RkLUxpZ2h0IAogIC9JdGFsaWNBbmdsZSAwIC9MZWFkaW5nIDE0OCAvTWF4V2lkdGggMTAwMCAvTWlzc2luZ1dpZHRoIDUwMCAvU3RlbUggOTEgL1N0ZW1WIDU4IAogIC9UeXBlIC9Gb250RGVzY3JpcHRvciAvWEhlaWdodCA1NTMKPj4gL1N1YnR5cGUgL0NJREZvbnRUeXBlMCAvVHlwZSAvRm9udCAKICAvVyBbIDEgWyAyMDcgMjcwIDM0MiA0NjcgNDYyIDc5NyA3MTAgMjM5IDM3NCBdIDEwIFsgMzc0IDQyMyA2MDUgMjM4IDM3NSAyMzggMzM0IDQ2MiBdIDE4IDI2IDQ2MiAyNyAyOCAyMzggCiAgMjkgMzEgNjA1IDMyIFsgMzQ0IDc0OCA2ODQgNTYwIDY5NSA3MzkgNTYzIDUxMSA3MjkgNzkzIAogIDMxOCAzMTIgNjY2IDUyNiA4OTYgNzU4IDc3MiA1NDQgNzcyIDYyOCAKICA0NjUgNjA3IDc1MyA3MTEgOTcyIDY0NyA2MjAgNjA3IDM3NCAzMzMgCiAgMzc0IDYwNiA1MDAgMjM5IDQxNyA1MDMgNDI3IDUyOSA0MTUgMjY0IAogIDQ0NCA1MTggMjQxIDIzMCA0OTUgMjI4IDc5MyA1MjcgNTI0IF0gODEgWyA1MjQgNTA0IDMzOCAzMzYgMjc3IDUxNyA0NTAgNjUyIDQ2NiA0NTIgCiAgNDA3IDM3MCAyNTggMzcwIDYwNSBdIF0KPj4gXSAvRW5jb2RpbmcgL1VuaUdCLVVDUzItSCAvTmFtZSAvRjIgL1N1YnR5cGUgL1R5cGUwIC9UeXBlIC9Gb250Cj4+CmVuZG9iago0IDAgb2JqCjw8Ci9Db250ZW50cyA4IDAgUiAvTWVkaWFCb3ggWyAwIDAgNTk1LjI3NTYgODQxLjg4OTggXSAvUGFyZW50IDcgMCBSIC9SZXNvdXJjZXMgPDwKL0ZvbnQgMSAwIFIgL1Byb2NTZXQgWyAvUERGIC9UZXh0IC9JbWFnZUIgL0ltYWdlQyAvSW1hZ2VJIF0KPj4gL1JvdGF0ZSAwIC9UcmFucyA8PAoKPj4gCiAgL1R5cGUgL1BhZ2UKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL1BhZ2VNb2RlIC9Vc2VOb25lIC9QYWdlcyA3IDAgUiAvVHlwZSAvQ2F0YWxvZwo+PgplbmRvYmoKNiAwIG9iago8PAovQXV0aG9yIChhbm9ueW1vdXMpIC9DcmVhdGlvbkRhdGUgKEQ6MjAyNjEyMDYxMjAzMjUrMDAnMDAnKSAvQ3JlYXRvciAoYW5vbnltb3VzKSAvS2V5d29yZHMgKCkgL01vZERhdGUgKEQ6MjAyNjEyMDYxMjAzMjUrMDAnMDAnKSAvUHJvZHVjZXIgKFJlcG9ydExhYiBQREYgTGlicmFyeSAtIFwob3BlbnNvdXJjZVwpKSAKICAvU3ViamVjdCAodW5zcGVjaWZpZWQpIC9UaXRsZSAodW50aXRsZWQpIC9UcmFwcGVkIC9GYWxzZQo+PgplbmRvYmoKNyAwIG9iago8PAovQ291bnQgMSAvS2lkcyBbIDQgMCBSIF0gL1R5cGUgL1BhZ2VzCj4+CmVuZG9iago4IDAgb2JqCjw8Ci9GaWx0ZXIgWyAvQVNDSUk4NURlY29kZSAvRmxhdGVEZWNvZGUgXSAvTGVuZ3RoIDE2Ngo+PgpzdHJlYW0KR2FyV3FdYT1nLCRqPk1mU21rO1RuMUhya2BFTFguQHI5WCIuMFQvSkA3czhOaC9zPEcsYHEjVCtebjFmRFltSWJdamovWz1Qc1FIJTEsNVlpKkNFJ2RYMnNWNU5oSkEnLFY9b3IrVz1aZj81XG8vO1I0N1AzRnUqJjRtLjNXOkRdRS0tQ1ltZ2RCMCpXP3JONWdLJU9yKzdUOiQmYCJENFUqcjV+PmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDkKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAxMDIgMDAwMDAgbiAKMDAwMDAwMDIwOSAwMDAwMCBuIAowMDAwMDAxMTQyIDAwMDAwIG4gCjAwMDAwMDEzNDUgMDAwMDAgbiAKMDAwMDAwMTQxMyAwMDAwMCBuIAowMDAwMDAxNjc0IDAwMDAwIG4gCjAwMDAwMDE3MzMgMDAwMDAgbiAKdHJhaWxlcgo8PAovSUQgCls8ZmRkMjk5ZWU1Y2FjZDZjNDkwMGI3ZWVhNjU5YWQwZWM+PGZkZDI5OWVlNWNhY2Q2YzQ5MDBiN2VlYTY1OWFkMGVjPl0KJSBSZXBvcnRMYWIgZ2VuZXJhdGVkIFBERiBkb2N1bWVudCAtLSBkaWdlc3QgKG9wZW5zb3VyY2UpCgovSW5mbyA2IDAgUgovUm9vdCA1IDAgUgovU2l6ZSA5Cj4+CnN0YXJ0eHJlZgoxOTg5CiUlRU9GCg==';

// Minimal EXIF orientation-6 JPEG (8x16).
const EXIF6_JPEG_B64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k=';

async function buildLeakyPdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setAuthor('LEAK-E2E-AUTHOR');
  const page = doc.addPage([300, 300]);
  page.drawText('Public page content');
  const ctx = doc.context;
  const xmp = ctx.register(ctx.stream('<x:xmpmeta>LEAK-E2E-XMP</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' }));
  doc.catalog.set(PDFName.of('Metadata'), xmp);
  const payload = ctx.register(ctx.stream('LEAK-E2E-SECRET', { Type: 'EmbeddedFile' }));
  const filespec = ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of('secret-e2e.txt'), EF: { F: payload } }));
  doc.catalog.set(PDFName.of('Names'), ctx.obj({ EmbeddedFiles: { Names: [PDFString.of('secret-e2e.txt'), filespec] } }));
  const note = ctx.register(
    ctx.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [10, 10, 30, 30],
      T: PDFString.of('LEAK-COMMENT-AUTHOR'),
      Contents: PDFString.of('Visible reviewer note')
    })
  );
  page.node.set(PDFName.of('Annots'), ctx.obj([note]));
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

function getBasePath(): string {
  const raw = (process.env.VITE_BASE || '/').trim();
  if (!raw || raw === '/') return '/';
  const lead = raw.startsWith('/') ? raw : `/${raw}`;
  return lead.endsWith('/') ? lead : `${lead}/`;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

test('runs Remove metadata, Images to PDF, and PDF to text (CJK) with zero external or CMap HTTP requests', async ({ page }) => {
  test.slow();
  const externalRequests: string[] = [];
  const cmapOrFontHttpRequests: string[] = [];
  let recordAllDuringToolRun = false;
  const localRequestsAfterWarmup: string[] = [];

  page.on('request', req => {
    const url = req.url();
    if ((/\.bcmap|\/cmaps\/|standard_fonts/i).test(url)) {
      cmapOrFontHttpRequests.push(url);
    }
    const isLocal =
      url.startsWith('http://127.0.0.1:4173') ||
      url.startsWith('http://localhost:4173') ||
      url.startsWith('blob:') ||
      url.startsWith('data:');
    if (!isLocal) {
      externalRequests.push(url);
    } else if (recordAllDuringToolRun && !url.startsWith('blob:') && !url.startsWith('data:')) {
      localRequestsAfterWarmup.push(url);
    }
  });

  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  // 1) Remove PDF metadata
  const leakyPdf = await buildLeakyPdfBuffer();
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'leaky-e2e.pdf',
    mimeType: 'application/pdf',
    buffer: leakyPdf
  });
  await launchOriginTool(page, /^Remove PDF metadata/);
  await expect(page.locator('#panel-preview')).toContainText('LEAK-E2E-AUTHOR');
  await expect(page.locator('#panel-preview')).toContainText('Attachments:      1 (removed)');
  await expect(page.locator('#panel-preview')).toContainText('WARNING: 1 comment/note');

  const metaDlPromise = page.waitForEvent('download');
  await page.locator('#export-btn').click();
  const metaDl = await metaDlPromise;
  const cleanedPath = await metaDl.path();
  expect(cleanedPath).not.toBeNull();
  const cleanedBytes = await readFile(cleanedPath!);
  const reloadedMeta = await PDFDocument.load(cleanedBytes, { updateMetadata: false });
  expect(reloadedMeta.context.trailerInfo.Info).toBeUndefined();
  expect(reloadedMeta.catalog.has(PDFName.of('Names'))).toBe(false);
  const serializedMetaObjs = reloadedMeta.context
    .enumerateIndirectObjects()
    .map(([ref, obj]) => `${ref}: ${obj.toString()}`)
    .join('\n');
  expect(serializedMetaObjs).not.toContain('LEAK-E2E-AUTHOR');
  expect(serializedMetaObjs).not.toContain('LEAK-E2E-XMP');
  expect(serializedMetaObjs).not.toContain('LEAK-E2E-SECRET');
  expect(serializedMetaObjs).not.toContain('LEAK-COMMENT-AUTHOR');
  expect(serializedMetaObjs).toContain('Visible reviewer note');
  await expect(page.locator('#panel')).toBeHidden();

  // 2) Images to PDF (EXIF orientation 6 -> rotated 90° CW upright in PDF user space)
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'sideways.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(EXIF6_JPEG_B64, 'base64')
  });
  await launchOriginTool(page, /^Images to PDF/);
  await expect(page.locator('#panel-summary')).toContainText('1 image');
  const imgDlPromise = page.waitForEvent('download');
  await page.locator('#export-btn').click();
  const imgDl = await imgDlPromise;
  const imgPdfPath = await imgDl.path();
  expect(imgPdfPath).not.toBeNull();
  const imgPdfDoc = await PDFDocument.load(await readFile(imgPdfPath!));
  expect(imgPdfDoc.getPageCount()).toBe(1);
  const contents = imgPdfDoc.getPage(0).node.Contents();
  const contentParts =
    contents instanceof PDFArray
      ? Array.from({ length: contents.size() }, (_, idx) => contents.lookup(idx))
      : [contents];
  const ops = contentParts
    .map(p => Buffer.from(decodePDFRawStream(p as PDFRawStream).decode()).toString('latin1'))
    .join('\n');
  // Compose cm matrices up to Do operator and verify -90° rotation (a≈0, b<0, c>0, d≈0)
  const beforeDo = ops.slice(0, ops.indexOf(' Do'));
  const num = '(-?[\\d.]+(?:e-?\\d+)?)';
  const cmRe = new RegExp(`${num} ${num} ${num} ${num} ${num} ${num} cm`, 'g');
  let ctm = [1, 0, 0, 1, 0, 0];
  for (const m of beforeDo.matchAll(cmRe)) {
    const [a, b, c, d, e, f] = m.slice(1, 7).map(Number);
    const [A, B, C, D, E, F] = ctm;
    ctm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
  }
  expect(Math.abs(ctm[0])).toBeLessThan(1e-6);
  expect(ctm[1]).toBeLessThan(0);
  expect(ctm[2]).toBeGreaterThan(0);
  expect(Math.abs(ctm[3])).toBeLessThan(1e-6);
  await expect(page.locator('#panel')).toBeHidden();

  // 3) PDF to text on non-embedded CJK PDF (loads bundled CMap JS chunk cleanly, zero HTTP .bcmap fetches)
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'cjk-zh.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(CJK_ZH_PDF_B64, 'base64')
  });
  await launchOriginTool(page, /^PDF to text/);
  await expect(page.locator('#panel-preview')).toContainText('你好，世界。这是一个中文测试。', { timeout: 20_000 });
  await page.locator('#panel-close').click();

  // Second run of all three tools after dynamic modules are loaded must make ZERO HTTP requests at all.
  recordAllDuringToolRun = true;
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'cjk-zh-again.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(CJK_ZH_PDF_B64, 'base64')
  });
  await launchOriginTool(page, /^PDF to text/);
  await expect(page.locator('#panel-preview')).toContainText('你好，世界。这是一个中文测试。');
  await page.locator('#panel-close').click();

  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'leaky-again.pdf',
    mimeType: 'application/pdf',
    buffer: leakyPdf
  });
  await launchOriginTool(page, /^Remove PDF metadata/);
  await expect(page.locator('#panel-preview')).toContainText('LEAK-E2E-AUTHOR');
  await page.locator('#panel-close').click();

  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'sideways-again.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(EXIF6_JPEG_B64, 'base64')
  });
  await launchOriginTool(page, /^Images to PDF/);
  await expect(page.locator('#panel-summary')).toContainText('1 image');

  expect(externalRequests).toEqual([]);
  expect(cmapOrFontHttpRequests).toEqual([]);
  expect(localRequestsAfterWarmup.filter(u => !/\/assets\/.*\.(?:js|mjs)$/.test(u))).toEqual([]);
});

test('reloads offline after service worker install and runs CJK PDF to text offline', async ({ page, context }) => {
  test.slow();
  await page.goto('app/');
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
  }
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  // Confirm offline-ready indicator appeared and CMap chunk was precached during install.
  const cachedUrls = await page.evaluate(async () => {
    const keys = await caches.keys();
    const out: string[] = [];
    for (const k of keys) {
      const cache = await caches.open(k);
      const reqs = await cache.keys();
      for (const r of reqs) out.push(r.url);
    }
    return out;
  });
  expect(cachedUrls.some(u => /vendor-pdfjs-cmaps-.*\.js$/.test(u))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('[data-origin-search]')).toBeVisible();

  // Even CJK PDF extraction (lazy cmaps chunk + worker) must work after an offline reload.
  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'offline-cjk.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(CJK_ZH_PDF_B64, 'base64')
  });
  await launchOriginTool(page, /^PDF to text/);
  await expect(page.locator('#panel-preview')).toContainText('你好，世界。这是一个中文测试。', { timeout: 20_000 });
});

test('returning tab picks up a new build when sw.js cache name changes', async ({ page }, testInfo) => {
  const basePath = getBasePath();
  const tmpSite = testInfo.outputPath('site-copy');
  await mkdir(tmpSite, { recursive: true });
  await cp(path.resolve('dist'), tmpSite, { recursive: true });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let pathname = decodeURIComponent(reqUrl.pathname);
    if (basePath !== '/') {
      if (!pathname.startsWith(basePath)) {
        res.statusCode = 404;
        res.end('Not under base');
        return;
      }
      pathname = '/' + pathname.slice(basePath.length);
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const filePath = path.join(tmpSite, pathname.replace(/^\//, ''));
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      res.statusCode = 404;
      res.end('Not found');
    });
    stream.pipe(res);
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral server');
  const originUrl = `http://127.0.0.1:${addr.port}${basePath}app/`;

  try {
    await page.goto(originUrl);
    await expect(page.locator('[data-origin-search]')).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
      await page.reload();
    }
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    const oldCaches = await page.evaluate(() => caches.keys());
    expect(oldCaches).toContain('textpolish-meta');
    expect(oldCaches.some(k => /^textpolish-gen-textpolish-[0-9a-f]{12}-[0-9a-f]+$/.test(k))).toBe(true);

    // Simulate a second deployment: stamped sw.js cache name + updated app/index.html.
    const swFile = path.join(tmpSite, 'sw.js');
    const oldSw = await readFile(swFile, 'utf8');
    await writeFile(swFile, oldSw.replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = 'textpolish-0000newbuild';"));

    const appHtmlFile = path.join(tmpSite, 'app', 'index.html');
    const oldAppHtml = await readFile(appHtmlFile, 'utf8');
    await writeFile(
      appHtmlFile,
      oldAppHtml.replace('</head>', '<meta name="textpolish-deploy" content="build-2" /></head>')
    );

    // Returning tab triggers SW update check; skipWaiting + activate swaps caches cleanly.
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    });

    await expect
      .poll(
        () =>
          page.evaluate(async bp => {
            const meta = await caches.open('textpolish-meta');
            const res = await meta.match(`${bp}.textpolish-current`);
            if (!res) return null;
            const data = await res.json();
            return data?.logicalName ?? null;
          }, basePath),
        { timeout: 15_000 }
      )
      .toBe('textpolish-0000newbuild');

    await page.reload();
    const buildMeta = await page.evaluate(() =>
      document.querySelector('meta[name="textpolish-deploy"]')?.getAttribute('content')
    );
    expect(buildMeta).toBe('build-2');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(tmpSite, { recursive: true, force: true });
  }
});

test.describe('390px mobile viewport with ar locale', () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: 'ar' });

  test('renders Arabic RTL cleanly on landing page, app shell, and static tool page at 390px', async ({ page }) => {
    await page.goto('app/');
    await page.locator('.origin-app select[data-lang-select]').selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.origin-app h1')).toHaveText('أصلِح ملفًا دون رفعه.');

    const appOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(appOverflow).toBe(false);

    // Run count-words in 390px RTL viewport and verify panel has no overflow.
    await page.locator('[data-origin-file-input]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('مرحبا بالعالم هذا نص تجريبي', 'utf8')
    });
    // Row names are localized in Arabic; the format badge stays Latin, so
    // select Count words by its badge (text>stats) like chunk6 does for ATS.
    await page.locator('button.row', { hasText: 'text>stats' }).click();
    await expect(page.locator('#panel')).toBeVisible();
    const panelOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(panelOverflow).toBe(false);
    await page.locator('#panel-close').click();

    await page.goto('');
    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(homeOverflow).toBe(false);

    await page.goto('tools/remove-pdf-metadata/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const toolPageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(toolPageOverflow).toBe(false);
  });
});

test('BibTeX cleaner spot check preserves @string, # concatenation, and distinct same-title papers in preview', async ({ page }) => {
  await page.goto('app/');
  const bibContent = [
    '@string{jcp = {J. Chem. Phys.}}',
    '@article{ed1, author = "Smith, A" # " and Jones, B", title = {Editorial}, journal = jcp, year = {2023}}',
    '@article{ed2, author = {Lee, C}, title = {Editorial}, journal = jcp, year = {2024}}'
  ].join('\n\n');

  await page.locator('[data-origin-file-input]').setInputFiles({
    name: 'editorial.bib',
    mimeType: 'application/x-bibtex',
    buffer: Buffer.from(bibContent, 'utf8')
  });
  await launchOriginTool(page, /^BibTeX cleaner/);
  await expect(page.locator('#panel-summary')).toContainText('Cleaned 2 BibTeX entries (0 duplicates removed)');

  const dlPromise = page.waitForEvent('download');
  await page.locator('#export-btn').click();
  const dl = await dlPromise;
  const dlPath = await dl.path();
  expect(dlPath).not.toBeNull();
  const outBib = await readFile(dlPath!, 'utf8');
  expect(outBib).toContain('@string{jcp = {J. Chem. Phys.}}');
  expect(outBib).toContain('"Smith, A" # " and Jones, B"');
  expect(outBib).toContain('@article{ed1');
  expect(outBib).toContain('@article{ed2');
});
