import { expect, test } from '@playwright/test';

import { sanitizePreviewHtml } from '../src/utils/sanitize-preview-html';

// Origin is the only user-facing workspace; preview sanitization runs in the real panel pipeline.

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
      <p class="studio-disclaimer" style="color:red">A <strong>formatted</strong> preview <strong class="studio-badge attacker">[#1: 123]</strong></p>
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
  expect(result.html).toContain('class="studio-disclaimer"');
  expect(result.html).toContain('<strong class="studio-badge">[#1: 123]</strong>');
  expect(result.html).toContain('<strong>formatted</strong>');
  expect(result.html).toContain('class="studio-table"');
  expect(result.html).toContain('<td>Safe cell</td>');
  expect(result.html).not.toContain('attacker');
  expect(result.activeElements).toBe(0);
  expect(result.unsafeAttributes).toBe(0);
  expect(result.pwned).toBe('no');
  expect(externalRequests).toEqual([]);
});

test('HTML preview uses dir="auto" for Arabic/mixed prose and dir="ltr" for code/diff tools', async ({ page }) => {
  await page.goto('app/');

  // Arabic-first Markdown preview
  await page.locator('[data-origin-search]').fill('Markdown Preview');
  await page.getByRole('button', { name: /^Markdown Preview/i }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await page.locator('#opt-textInput').fill('مرحبا بالعالم من Origin');
  await expect(page.locator('#panel-preview')).toHaveAttribute('dir', 'auto');
  await expect(page.locator('#panel-preview')).toContainText('مرحبا بالعالم');

  // English-first & mixed Arabic/English preview
  await page.locator('#opt-textInput').fill('Hello world مرحبا بالعالم');
  await expect(page.locator('#panel-preview')).toHaveAttribute('dir', 'auto');
  await expect(page.locator('#panel-preview')).toContainText('Hello world');
  await page.locator('#panel-close').click();
  await expect(page.locator('#panel')).toBeHidden();

  // Explicitly LTR code/regex preview keeps dir="ltr" and preserves studio-badge class
  await page.locator('[data-origin-search]').fill('Regex Tester');
  await page.getByRole('button', { name: /^Regex Tester/i }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
  await page.locator('#opt-pattern').fill('\\d+');
  await page.locator('#opt-textInput').fill('abc 123 def');
  await expect(page.locator('#panel-preview')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('#panel-preview .studio-badge')).toBeVisible();
  await expect(page.locator('#panel-preview .studio-badge')).toContainText('123');
});
