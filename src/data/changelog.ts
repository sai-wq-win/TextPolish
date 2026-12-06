export interface ChangelogEntry {
  version: string;
  date: string;
  summary: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.1.0',
    date: '2026-12-06',
    summary: 'Audience and task discovery, guided workflows, 7 interface languages with Arabic RTL, and tool audit fixes.',
    items: [
      'Added audience entry points (Academic, Researchers, Scholars, Writers) and five task categories with progressive tool disclosure.',
      'Added four guided workflows combining existing tools with one-click staging of exported files.',
      'Added complete interface translations for English, Japanese, Korean, Simplified Chinese, Arabic (RTL), French, and Spanish.',
      'Added locally stored favourites and recent tools.',
      'Fixed PDF XMP metadata removal, pdf-to-text line breaks, BibTeX Unicode normalisation and escaped braces, reference-sorter .bib and CJK handling, and Safari regex compatibility.'
    ]
  },
  {
    version: '2.0.0',
    date: '2026-12-06',
    summary: 'Coursework suite, public landing & static tool pages, and 5-theme design handoff system.',
    items: [
      'Added offline Citation formatter (APA 7, MLA 9, Harvard, IEEE, Chicago author-date) with .txt, .md, and .docx export.',
      'Added Reference list sorter & duplicate finder, Word & page limit checker, Text diff, Readability (English), Redact helper, and Submission pack.',
      'Added public landing page, static indexable pages for every tool, sitemap.xml, robots.txt, and info pages (Privacy, Terms, About, Changelog, Contact, 404).',
      'Added 5 theme slots (light, dark, paper, midnight, high-contrast) and a strict design handoff contract.',
      'Added keyboard shortcuts help dialog (?), dismissible first-run guide, and privacy-safe "Report a problem" mailto link.'
    ]
  },
  {
    version: '1.1.0',
    date: '2026-11-15',
    summary: 'Lazy-loaded engines, offline PWA caching, filter chips, and 6 new student/teacher/researcher tools.',
    items: [
      'Split pdf-lib, mammoth, fflate, and pdfjs-dist into on-demand chunks loaded only when needed.',
      'Added offline Service Worker, Web App Manifest, Install app prompt, and Offline ready indicator.',
      'Added Images to PDF, PDF to text, Rotate & delete pages, Reorder pages, Remove PDF metadata, and BibTeX cleaner.',
      'Added 50 MB warnings, 200 MB safety refusal, inline field validation errors, and focus-preserving file selection.'
    ]
  },
  {
    version: '1.0.0',
    date: '2026-10-01',
    summary: 'Initial privacy-first release.',
    items: [
      'Launched core browser-only tools: Count words, Clean text, Merge PDFs, Extract pages, and Split PDF.',
      'Enforced strict Content-Security-Policy with connect-src none.'
    ]
  }
];
