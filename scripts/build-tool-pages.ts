import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

function renderToolPage(tool: ToolMeta): string {
  const canonical = `${SITE_ORIGIN}/tools/${tool.slug}/`;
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
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${CSP}" />
  <title>${esc(tool.name)} — TextPolish (Local &amp; Offline)</title>
  <meta name="description" content="${esc(tool.metaDescription)}" />
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(tool.name)} — TextPolish" />
  <meta property="og:description" content="${esc(tool.metaDescription)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${esc(tool.name)} — TextPolish" />
  <meta name="twitter:description" content="${esc(tool.metaDescription)}" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <script type="application/ld+json">${JSON.stringify(faqJsonLd)}</script>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <noscript>
    <div class="noscript-banner">TextPolish tools require JavaScript to run locally in your browser.</div>
  </noscript>
  <header class="site-header">
    <div class="site-header-inner">
      <a class="wordmark" href="/"><span class="logo" aria-hidden="true">T</span><span>TextPolish</span></a>
      <nav class="site-nav" aria-label="Primary navigation">
        <a href="/">Home</a>
        <a href="/#tools">All tools</a>
        <a class="btn-primary" href="/app/#tool=${esc(tool.id)}">Open in workspace</a>
      </nav>
    </div>
  </header>
  <main id="main-content" class="site-main">
    <section class="hero">
      <span class="badge"><span class="dot" aria-hidden="true"></span>0 bytes uploaded</span>
      <h1>${esc(tool.name)}</h1>
      <p>${esc(tool.shortDesc)}</p>
      <div class="hero-actions">
        <a class="btn-primary" href="/app/#tool=${esc(tool.id)}">Open workspace</a>
        <a class="btn-secondary" href="/">Back to all tools</a>
      </div>
    </section>

    <section class="prose" aria-labelledby="about-tool-heading">
      <h2 id="about-tool-heading">What it does</h2>
      ${tool.explanation.map(p => `<p>${esc(p)}</p>`).join('\n      ')}
      <h2>How to use</h2>
      <ol>
        ${tool.steps.map(step => `<li>${esc(step)}</li>`).join('\n        ')}
      </ol>
    </section>

    <section class="section" aria-labelledby="tool-faq-heading">
      <h2 id="tool-faq-heading" class="section-title">Questions about ${esc(tool.name)}</h2>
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
        ? `<section class="section" aria-labelledby="related-heading">
      <h2 id="related-heading" class="section-title">Related tools</h2>
      <div class="tool-link-grid">
        ${related
          .map(
            r => `<a class="tool-link-card" href="/tools/${esc(r.slug)}/"><strong>${esc(r.name)}</strong><p>${esc(r.shortDesc)}</p></a>`
          )
          .join('\n        ')}
      </div>
    </section>`
        : ''
    }
  </main>
  <footer class="site-footer">
    <div class="site-footer-inner">
      <span>TextPolish — Local-only document tools.</span>
      <nav class="footer-links" aria-label="Footer navigation">
        <a href="/privacy.html">Privacy</a>
        <a href="https://github.com/sai-wq-win/TextPolish/blob/main/docs/TOOL-GUIDE.md" rel="noopener noreferrer">Tool guide</a>
        <a href="/terms.html">Terms</a>
        <a href="/about.html">About</a>
        <a href="/changelog.html">Changelog</a>
        <a href="/contact.html">Contact</a>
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
