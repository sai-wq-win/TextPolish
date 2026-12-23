import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_FORMATS_BY_ID, getCategoryForToolId } from '../src/tools/categories';
import { TOOL_METADATA, type ToolMeta } from '../src/tools/metadata';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SITE_ORIGIN = (process.env.SITE_ORIGIN || 'https://sai-wq-win.github.io/TextPolish').replace(/\/$/, '');

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'none'";

function esc(str: string): string {
  return str.replace(/[&<>"']/g, ch => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function renderToolPage(tool: ToolMeta): string {
  const canonical = `${SITE_ORIGIN}/tools/${tool.slug}/`;
  const category = getCategoryForToolId(tool.id);
  const formats = TOOL_FORMATS_BY_ID[tool.id] ?? [];
  const related = tool.relatedIds
    .map(id => TOOL_METADATA.find(t => t.id === id))
    .filter((t): t is ToolMeta => Boolean(t));

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: tool.faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };

  return `<!DOCTYPE html>
<html lang="en" dir="ltr" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${CSP}" />
  <title>${esc(tool.name)} — Origin (Local &amp; Offline)</title>
  <meta name="description" content="${esc(tool.metaDescription)}" />
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Origin" />
  <meta property="og:title" content="${esc(tool.name)} — Origin" />
  <meta property="og:description" content="${esc(tool.metaDescription)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${esc(`${SITE_ORIGIN}/og-image.png`)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Origin — Your work. Your control. No compromises." />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(tool.name)} — Origin" />
  <meta name="twitter:description" content="${esc(tool.metaDescription)}" />
  <meta name="twitter:image" content="${esc(`${SITE_ORIGIN}/og-image.png`)}" />
  <meta name="twitter:image:alt" content="Origin — Your work. Your control. No compromises." />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <script type="application/ld+json">${safeJsonLd(faqJsonLd)}</script>
</head>
<body class="editorial-page">
  <a class="skip-link" href="#main-content" data-i18n="app.skipToContent">Skip to content</a>
  <noscript>
    <div class="noscript-banner" data-i18n="app.noscript">Origin runs in your browser and requires JavaScript to process files locally.</div>
  </noscript>
  <header class="site-header">
    <div class="site-header-inner">
      <a class="wordmark" href="/" data-i18n-aria-label="nav.homeAria" aria-label="Origin home">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>
        <span>Origin</span>
      </a>
      <nav class="site-nav" data-i18n-aria-label="nav.primaryAria" aria-label="Primary navigation">
        <a href="/" data-i18n="nav.home">Home</a>
        <a href="/app/#view=tools" data-i18n="nav.allTools">All tools</a>
        <select class="lang-select" data-lang-select aria-label="Language"></select>
        <a class="btn-primary" href="/app/#tool=${esc(tool.id)}" data-i18n="tools.openInWorkspace">Open in workspace</a>
        <button id="theme-toggle" class="icon-btn" type="button" data-i18n-aria-label="theme.switch" aria-label="Switch theme">
          <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
        </button>
      </nav>
    </div>
  </header>
  <main id="main-content" class="site-main">
    <nav class="breadcrumb" data-i18n-aria-label="nav.breadcrumbAria" aria-label="Breadcrumb">
      <a href="/" data-i18n="nav.home">Home</a>
      <span aria-hidden="true">/</span>
      <a href="/app/#workspace=${esc(tool.audience)}" data-i18n="${esc(category.labelKey)}">${esc(category.label)}</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page" data-i18n="tool.${esc(tool.id)}.name">${esc(tool.name)}</span>
    </nav>

    <section class="tool-hero-split">
      <div class="tool-hero-copy">
        <h1 data-i18n="tool.${esc(tool.id)}.name">${esc(tool.name)}</h1>
        <p class="hero-lead" data-i18n="tool.${esc(tool.id)}.desc">${esc(tool.shortDesc)}</p>
        <span class="badge" data-i18n="app.badge.zeroBytes">0 bytes uploaded</span>
        <div class="tool-formats">
          ${formats.map(f => `<span class="format-pill">${esc(f)}</span>`).join('')}
        </div>
        <div class="hero-actions" style="justify-content: start;">
          <a class="btn-primary" href="/app/#tool=${esc(tool.id)}" data-i18n="app.openWorkspace">Open workspace</a>
          <a class="btn-secondary" href="/app/#view=tools" data-i18n="nav.allTools">All tools</a>
        </div>
      </div>

      <aside class="ledger-card" data-i18n-aria-label="toolpage.detailsAria" aria-label="Tool details">
        <div class="ledger-head">
          <span data-i18n="toolpage.spec">Specification</span>
          <span class="ledger-status" data-i18n="${esc(category.labelKey)}">${esc(category.shortLabel)}</span>
        </div>
        <dl class="ledger-rows">
          <div class="ledger-row"><dt data-i18n="toolpage.execution">Execution</dt><dd data-i18n="toolpage.executionVal">100% browser-local</dd></div>
          <div class="ledger-row"><dt data-i18n="toolpage.inputs">Inputs</dt><dd>${esc(formats.join(', ') || 'Local files')}</dd></div>
          <div class="ledger-row"><dt data-i18n="toolpage.network">Network policy</dt><dd><code>connect-src 'none'</code></dd></div>
          <div class="ledger-row"><dt data-i18n="toolpage.offline">Offline ready</dt><dd data-i18n="toolpage.offlineVal">Yes (Service Worker)</dd></div>
        </dl>
      </aside>
    </section>

    <section class="prose" aria-labelledby="about-tool-heading">
      <h2 id="about-tool-heading" data-i18n="toolpage.whatItDoes">What it does</h2>
      ${tool.explanation.map(p => `<p>${esc(p)}</p>`).join('\n      ')}
      <h2 data-i18n="toolpage.howToUse">How to use</h2>
      <ol>
        ${tool.steps.map(step => `<li>${esc(step)}</li>`).join('\n        ')}
      </ol>
    </section>

    <section class="detail-section" aria-labelledby="tool-faq-heading">
      <h2 id="tool-faq-heading" class="section-title" data-i18n="toolpage.faqTitle">Frequently asked questions</h2>
      <div class="faq-list">
        ${tool.faqs
          .map(
            f => `<details class="faq-item"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`
          )
          .join('\n        ')}
      </div>
    </section>

    ${
      related.length > 0
        ? `<section class="detail-section" aria-labelledby="related-heading">
      <h2 id="related-heading" class="section-title" data-i18n="toolpage.related">Related tools</h2>
      <div class="tool-link-grid">
        ${related
          .map(
            r => `<div class="tool-link-card"><a class="tool-card-title" href="/tools/${esc(r.slug)}/" data-i18n="tool.${esc(r.id)}.name">${esc(r.name)}</a><p data-i18n="tool.${esc(r.id)}.desc">${esc(r.shortDesc)}</p><div class="tool-card-foot"><span class="tool-audience" data-i18n="${esc(getCategoryForToolId(r.id).labelKey)}">${esc(getCategoryForToolId(r.id).shortLabel)}</span><a class="tool-launch" href="/app/#tool=${esc(r.id)}"><span data-i18n="tools.launch">Launch</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg></a></div></div>`
          )
          .join('\n        ')}
      </div>
    </section>`
        : ''
    }
  </main>
  <footer class="site-footer">
    <div class="site-footer-inner">
      <div class="footer-brand">
        <strong>Origin</strong>
        <span data-i18n="landing.footer.tagline">Local-only academic document workspace · MIT Open Source</span>
      </div>
      <nav class="footer-links" data-i18n-aria-label="nav.footerAria" aria-label="Footer navigation">
        <a href="/app/" data-i18n="nav.workspace">Workspace</a>
        <a href="/privacy.html" data-i18n="nav.privacy">Privacy</a>
        <a href="/terms.html" data-i18n="nav.terms">Terms</a>
        <a href="/about.html" data-i18n="nav.about">About</a>
        <a href="/changelog.html" data-i18n="nav.changelog">Changelog</a>
        <a href="/contact.html" data-i18n="nav.contact">Contact</a>
        <a href="https://github.com/sai-wq-win/TextPolish" target="_blank" rel="noopener noreferrer" data-i18n="nav.github">GitHub</a>
      </nav>
    </div>
  </footer>
  <script type="module" src="/src/site.ts"></script>
</body>
</html>
`;
}

function main(): void {
  const toolsOutDir = path.join(ROOT, 'tools');
  fs.rmSync(toolsOutDir, { recursive: true, force: true });
  fs.mkdirSync(toolsOutDir, { recursive: true });

  const urls: string[] = [
    `${SITE_ORIGIN}/`,
    `${SITE_ORIGIN}/app/`,
    `${SITE_ORIGIN}/privacy.html`,
    `${SITE_ORIGIN}/terms.html`,
    `${SITE_ORIGIN}/about.html`,
    `${SITE_ORIGIN}/changelog.html`,
    `${SITE_ORIGIN}/contact.html`
  ];

  for (const tool of TOOL_METADATA) {
    const dir = path.join(toolsOutDir, tool.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), renderToolPage(tool), 'utf8');
    urls.push(`${SITE_ORIGIN}/tools/${tool.slug}/`);
  }

  const publicDir = path.join(ROOT, 'public');
  fs.mkdirSync(publicDir, { recursive: true });

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(u => `  <url><loc>${esc(u)}</loc></url>`),
    '</urlset>',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemap, 'utf8');
  fs.writeFileSync(
    path.join(publicDir, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`,
    'utf8'
  );

  console.log(`Generated ${TOOL_METADATA.length} tool pages, sitemap.xml, and robots.txt.`);
}

main();
