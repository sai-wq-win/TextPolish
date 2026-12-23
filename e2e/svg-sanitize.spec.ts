import { expect, test, type Page } from '@playwright/test';

/**
 * Intercept URL.createObjectURL in the test page to capture the exact sanitized
 * image/svg+xml Blob produced by svg-raster -> sanitizeSvgMarkup() in production.
 */
async function openSvgRaster(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as { __capturedSvgBlobs?: Blob[] };
    win.__capturedSvgBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      if (obj instanceof Blob && obj.type.startsWith('image/svg+xml')) {
        win.__capturedSvgBlobs!.push(obj);
      }
      return orig(obj);
    };
  });
  await page.goto('app/');
  await page.locator('[data-origin-search]').fill('SVG to PNG');
  await page.getByRole('button', { name: /^SVG to PNG/i }).and(page.locator('button.row')).click();
  await expect(page.locator('#panel')).toBeVisible();
}

async function runSvgThroughTool(page: Page, name: string, markup: string): Promise<string | null> {
  await page.evaluate(() => {
    (window as unknown as { __capturedSvgBlobs: Blob[] }).__capturedSvgBlobs = [];
  });
  await page.locator('[data-panel-file-input]').setInputFiles({
    name,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(markup, 'utf8')
  });
  await page.waitForTimeout(300);
  return page.evaluate(async () => {
    const blobs = (window as unknown as { __capturedSvgBlobs: Blob[] }).__capturedSvgBlobs;
    if (!blobs || blobs.length === 0) return null;
    return await blobs[blobs.length - 1].text();
  });
}

test.describe('SVG allowlist sanitizer (production svg-raster + browser DOMParser)', () => {
  test('preserves valid basic SVG, shapes, paths, gradients, defs, text, and local fragment refs', async ({ page }) => {
    await openSvgRaster(page);

    const validSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">
      <defs>
        <linearGradient id="bg-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2d5932" />
          <stop offset="100%" stop-color="#d6ef83" />
        </linearGradient>
        <clipPath id="clip-box"><rect x="0" y="0" width="120" height="80" rx="8" /></clipPath>
      </defs>
      <g clip-path="url(#clip-box)">
        <rect width="120" height="80" fill="url(#bg-grad)" />
        <path d="M10 40 L60 10 L110 40 Z" stroke="#1d211c" stroke-width="2" fill="none" />
        <circle cx="60" cy="50" r="10" style="fill:#1d211c;opacity:0.9" />
        <text x="60" y="72" text-anchor="middle" font-size="12">Origin</text>
        <use href="#clip-box" x="0" y="0" />
      </g>
    </svg>`;

    const sanitized = await runSvgThroughTool(page, 'valid.svg', validSvg);
    expect(sanitized).not.toBeNull();
    expect(sanitized!).toContain('<svg');
    expect(sanitized!).toContain('<linearGradient id="bg-grad"');
    expect(sanitized!).toContain('fill="url(#bg-grad)"');
    expect(sanitized!).toContain('clip-path="url(#clip-box)"');
    expect(sanitized!).toContain('<path');
    expect(sanitized!).toContain('<circle');
    expect(sanitized!).toContain('style="fill:#1d211c;opacity:0.9"');
    expect(sanitized!).toContain('<text');
    expect(sanitized!).toContain('Origin');
    expect(sanitized!).toContain('<use href="#clip-box"');
    await expect(page.locator('#panel-summary')).toContainText('240×160 px PNG');
  });

  test('strips scripts, namespaced scripts, foreignObject, event handlers, external images, unsafe hrefs, and unsafe CSS urls', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', req => {
      if (req.url().startsWith('https://evil.invalid/')) externalRequests.push(req.url());
    });
    await openSvgRaster(page);

    const adversarial = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="http://www.w3.org/2000/svg" xmlns:custom="https://evil.invalid/ns" width="120" height="80" onload="alert(1)" custom:data="x">
      <script>alert(1)</script>
      <svg:script>alert(2)</svg:script>
      <foreignObject width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml"><img src="https://evil.invalid/a" onerror="alert(3)"/></div></foreignObject>
      <image href="https://evil.invalid/ext.png" width="10" height="10" />
      <style>@import url('https://evil.invalid/x.css');</style>
      <a href="javascript:alert(4)"><rect width="10" height="10" onclick="evil()"/></a>
      <use href="  javascript:alert(5)" />
      <use xlink:href="https://evil.invalid/sprite.svg#icon" />
      <use href="data:text/html,&lt;script&gt;alert(6)&lt;/script&gt;" />
      <rect x="4" y="4" width="20" height="20" fill="url(https://evil.invalid/p)" style="fill:url(https://evil.invalid/s);background:url(javascript:alert(7));opacity:0.8" />
    </svg>`;

    const sanitized = await runSvgThroughTool(page, 'adversarial.svg', adversarial);
    expect(sanitized).not.toBeNull();
    expect(sanitized!).toContain('<rect x="4" y="4" width="20" height="20"');
    // Tainted style attribute containing javascript: is dropped completely (fail-closed)
    expect(sanitized!).not.toMatch(/style=/i);
    expect(sanitized!).not.toMatch(/<script/i);
    expect(sanitized!).not.toMatch(/foreignObject/i);
    expect(sanitized!).not.toMatch(/<image/i);
    expect(sanitized!).not.toMatch(/<style/i);
    expect(sanitized!).not.toMatch(/<a[\s>]/i);
    expect(sanitized!).not.toMatch(/onload|onclick|onerror/i);
    expect(sanitized!).not.toMatch(/javascript:/i);
    expect(sanitized!).not.toMatch(/data:text\/html/i);
    expect(sanitized!).not.toMatch(/evil\.invalid/i);
    expect(sanitized!).not.toMatch(/custom:/i);
    expect(externalRequests).toEqual([]);
  });

  test('rejects malformed XML, DOCTYPE/ENTITY, non-SVG root, and oversized input safely', async ({ page }) => {
    await openSvgRaster(page);

    const cases: Array<[string, string, RegExp]> = [
      ['bad.svg', '<svg><rect></svg>', /malformed|parsed/i],
      ['dtd.svg', '<!DOCTYPE svg [<!ENTITY x "boom">]><svg>&x;</svg>', /DOCTYPE|ENTITY/i],
      ['html.svg', '<html><body>hi</body></html>', /<svg> root/i],
      ['huge.svg', '<svg>' + ' '.repeat(10 * 1024 * 1024 + 64) + '</svg>', /10 MB/i]
    ];

    for (const [filename, content, pattern] of cases) {
      // Clear file via fresh open to ensure each rejection is independent
      await page.locator('#panel-close').click();
      await expect(page.locator('#panel')).toBeHidden();
      await page.getByRole('button', { name: /^SVG to PNG/i }).and(page.locator('button.row')).click();
      await expect(page.locator('#panel')).toBeVisible();
      const sanitized = await runSvgThroughTool(page, filename, content);
      expect(sanitized).toBeNull();
      await expect(page.locator('#panel-error')).toBeVisible();
      await expect(page.locator('#panel-error')).toContainText(pattern);
    }
  });
});
