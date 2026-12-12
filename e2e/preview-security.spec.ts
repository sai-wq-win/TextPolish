import { expect, test } from '@playwright/test';

import { sanitizePreviewHtml } from '../src/utils/sanitize-preview-html';

// Origin is the default full-viewport shell; these specs exercise the classic workspace.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('origin-shell-mode', 'legacy'); } catch { /* ignore */ }
  });
});

test('sanitizes preview HTML and preserves safe formatting', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://attacker.invalid/')) {
      externalRequests.push(request.url());
    }
  });
  await page.goto('app/');

  const maliciousPreview = `
    <div class="studio-sheet attacker" onclick="document.documentElement.dataset.previewPwned='yes'">
      <p class="studio-disclaimer" style="color:red">A <strong>formatted</strong> preview</p>
      <script>document.documentElement.dataset.previewPwned='yes'</script>
      <img src="https://attacker.invalid/pixel" onerror="document.documentElement.dataset.previewPwned='yes'">
      <iframe srcdoc="<script>document.documentElement.dataset.previewPwned='yes'</script>"></iframe>
      <table class="studio-table" onmouseover="document.documentElement.dataset.previewPwned='yes'">
        <tbody><tr><td>Safe cell</td></tr></tbody>
      </table>
    </div>
  `;
  const sanitizedHtml = await page.evaluate(sanitizePreviewHtml, maliciousPreview);
  const result = await page.evaluate(html => {
    document.documentElement.dataset.previewPwned = 'no';
    const root = document.createElement('div');
    root.id = 'sanitized-preview';
    root.innerHTML = html;
    document.body.append(root);
    root.querySelector('p')?.click();
    return {
      html: root.innerHTML,
      activeElements: root.querySelectorAll('script, img, iframe, svg, math').length,
      unsafeAttributes: root.querySelectorAll(
        '[onclick], [onerror], [onmouseover], [style], [src], [srcdoc]'
      ).length,
      pwned: document.documentElement.dataset.previewPwned
    };
  }, sanitizedHtml);

  expect(result.html).toContain('class="studio-sheet"');
  expect(result.html).toContain('<strong>formatted</strong>');
  expect(result.html).toContain('class="studio-table"');
  expect(result.html).toContain('<td>Safe cell</td>');
  expect(result.html).not.toContain('attacker');
  expect(result.activeElements).toBe(0);
  expect(result.unsafeAttributes).toBe(0);
  expect(result.pwned).toBe('no');
  expect(externalRequests).toEqual([]);
});
