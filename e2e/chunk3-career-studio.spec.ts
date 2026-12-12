import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

import { PDFDocument, StandardFonts } from 'pdf-lib';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

async function buildResumePdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  const lines = [
    'Jordan Rivera',
    'jordan@example.edu | github.com/jrivera',
    'Experience',
    '- Engineered TypeScript offline apps cutting bundle latency by 35%',
    'Education',
    'M.S. Computer Science',
    'Skills',
    'TypeScript, Playwright, Accessibility'
  ];
  let y = 730;
  for (const line of lines) {
    page.drawText(line, { x: 54, y, size: 11, font });
    y -= 20;
  }
  return Buffer.from(await doc.save());
}

test.describe('Chunk 3 Career Studio Suite', () => {
  test('ATS Resume Analyzer audits an uploaded PDF resume with JD keywords and exports a report offline', async ({
    page
  }) => {
    const externalRequests: string[] = [];
    page.on('request', req => {
      const url = req.url();
      if (
        url.startsWith('http://127.0.0.1:4173') ||
        url.startsWith('http://localhost:4173') ||
        url.startsWith('blob:') ||
        url.startsWith('data:')
      ) {
        return;
      }
      externalRequests.push(url);
    });

    await page.goto('app/');
    await page.locator('#file-input').setInputFiles({
      name: 'jordan-resume.pdf',
      mimeType: 'application/pdf',
      buffer: await buildResumePdfBuffer()
    });

    await page.locator('button[data-tool-id="ats-analyzer"]').click();
    await expect(page.locator('#panel')).toBeVisible();

    await page.locator('#opt-jobDescription').fill('Seeking TypeScript Engineer with Playwright and Accessibility experience.');
    await expect(page.locator('#panel-summary')).toContainText('JD term match');
    await expect(page.locator('#panel-preview')).toContainText('typescript');

    const dlPromise = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toContain('-ats-audit.md');
    expect(externalRequests).toEqual([]);
  });

  test('Resume Studio and Cover Letter Studio export valid PDF files and Application Tracker persists safely', async ({
    page
  }) => {
    await page.goto('app/#tool=resume-studio');
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-fullName').fill('Jordan Rivera');

    const resumeDl = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const rDownload = await resumeDl;
    expect(rDownload.suggestedFilename()).toBe('jordan-rivera-resume.pdf');
    const rPath = await rDownload.path();
    const resumeDoc = await PDFDocument.load(await readFile(rPath!));
    expect(resumeDoc.getPageCount()).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#panel')).toBeHidden();

    await page.goto('app/#tool=cover-letter-studio');
    await expect(page.locator('#panel')).toBeVisible();
    const clDl = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const clDownload = await clDl;
    expect(clDownload.suggestedFilename()).toMatch(/^cover-letter-.*\.pdf$/);
    await expect(page.locator('#panel')).toBeHidden();

    await page.goto('app/#tool=application-tracker');
    await expect(page.locator('#panel')).toBeVisible();
    await page.locator('#opt-action').selectOption('add');
    await page.locator('#opt-company').fill('Horizon Lab');
    await page.locator('#opt-role').fill('Research Engineer');
    await page.locator('#opt-notes').fill('=CMD("calc")');
    await expect(page.locator('#panel-summary')).toContainText('1 saved application(s)');

    const csvDl = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    const csvDownload = await csvDl;
    const csvContent = await readFile((await csvDownload.path())!, 'utf8');
    expect(csvContent).toContain('Horizon Lab');
    expect(csvContent).toContain("'=CMD");

    // Persistence across full page reload
    await page.reload();
    await page.goto('app/#tool=application-tracker');
    await expect(page.locator('#panel-preview')).toContainText('Horizon Lab');
  });
});
