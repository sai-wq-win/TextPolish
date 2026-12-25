import type { ToolResult } from '../tools/types';
import { extOf } from '../utils/format';
import type { PreviewAdapterDescriptor, PreviewFidelity, PreviewMode } from './types';

function resolveDocumentStudioMode(
  result: ToolResult | null,
  optionValues: Record<string, string | boolean>
): { mode: PreviewMode; fidelity: PreviewFidelity } {
  const firstOut = result?.outputs[0]?.name;
  const outExt = firstOut ? extOf(firstOut) : '';
  const fmt = String(
    optionValues.format ?? optionValues.outputFormat ?? optionValues.exportFormat ?? ''
  ).toLowerCase();

  if (outExt === '.pdf' || (!firstOut && fmt === 'pdf')) {
    return { mode: 'paginated-pdf', fidelity: 'exact' };
  }
  if (outExt === '.docx' || fmt === 'docx') {
    return { mode: 'rich-document', fidelity: 'approximate' };
  }
  return { mode: 'rich-document', fidelity: 'exact' };
}

export const PREVIEW_ADAPTERS: PreviewAdapterDescriptor[] = [
  {
    toolId: 'count-words',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'DOCX formatting is stripped to plain text during word and heading counting.'
  },
  {
    toolId: 'clean-text',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Normalizes whitespace, smart quotes, and BOM; DOCX inputs export as plain text or Markdown.'
  },
  {
    toolId: 'limit-checker',
    supportedInputs: ['.txt', '.md', '.docx', '.pdf'],
    mode: 'structured-data',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Checks word limits for TXT/MD/DOCX and page count limits for PDF files.'
  },
  {
    toolId: 'readability',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Calibrated for English prose only; passive-voice counts use local pattern heuristics.'
  },
  {
    toolId: 'text-diff',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Compares extracted plain text line by line; visual styling changes inside DOCX are not tracked.'
  },
  {
    toolId: 'redact-helper',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations:
      'Masks structured email, phone, and ID patterns only. Does not detect names/addresses and cannot redact PDFs.'
  },
  {
    toolId: 'merge-pdfs',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Password-protected or corrupted PDFs cannot be merged.'
  },
  {
    toolId: 'extract-pages',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Copies selected pages cleanly from the original without altering the source file.'
  },
  {
    toolId: 'split-pdf',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Exports single-page PDFs inside a ZIP archive; preview inspects generated pages directly from the ZIP.'
  },
  {
    toolId: 'rotate-delete-pages',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Applies clockwise rotation (0°, 90°, 180°, 270°) and deletes listed ranges in the output PDF.'
  },
  {
    toolId: 'reorder-pages',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Renders the reordered page sequence directly from the generated output PDF.'
  },
  {
    toolId: 'images-to-pdf',
    supportedInputs: ['.jpg', '.jpeg', '.png'],
    mode: 'paginated-pdf',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Supports JPEG and PNG images up to 200 MB per file; renders exact PDF page layout and margins.'
  },
  {
    toolId: 'pdf-to-text',
    supportedInputs: ['.pdf'],
    mode: 'extracted-text',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Extracts embedded text layers only (no OCR on scanned image-only PDFs).'
  },
  {
    toolId: 'remove-pdf-metadata',
    supportedInputs: ['.pdf'],
    mode: 'metadata',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations:
      'Strips Info dictionary, XMP, PieceInfo, attachments, and annotation identity fields; visible page body text remains unchanged.'
  },
  {
    toolId: 'bibtex-cleaner',
    supportedInputs: ['.bib'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Deduplicates by DOI and normalized Unicode title while preserving @string/@preamble/@comment blocks.'
  },
  {
    toolId: 'citation-formatter',
    supportedInputs: ['.bib', '.txt', '.md'],
    mode: 'rich-document',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Uses bundled en-US CSL styles; verify punctuation against your institution style guide.',
    resolveOutputMode: resolveDocumentStudioMode
  },
  {
    toolId: 'reference-sorter',
    supportedInputs: ['.txt', '.md', '.docx', '.bib'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Exact duplicates can be removed automatically; near-duplicates are flagged for manual review.'
  },
  {
    toolId: 'submission-pack',
    supportedInputs: ['.pdf', '.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Inspects manifest and bundled PDF/text artifacts directly inside the generated submission-pack.zip.'
  },
  {
    toolId: 'ats-analyzer',
    supportedInputs: ['.pdf', '.docx', '.md', '.txt'],
    mode: 'structured-data',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Deterministic structural and keyword audit; does not simulate proprietary employer scoring algorithms.'
  },
  {
    toolId: 'resume-studio',
    supportedInputs: ['.pdf', '.docx', '.md', '.txt'],
    mode: 'paginated-pdf',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'PDF preview renders exact paginated output; DOCX styling is approximated in browser preview.',
    resolveOutputMode: resolveDocumentStudioMode
  },
  {
    toolId: 'cover-letter-studio',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'paginated-pdf',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'PDF preview renders exact paginated output; DOCX styling is approximated in browser preview.',
    resolveOutputMode: resolveDocumentStudioMode
  },
  {
    toolId: 'application-tracker',
    supportedInputs: ['.csv', '.json', '.md'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'sync',
    reversible: true,
    limitations: 'Stored locally in browser localStorage; CSV exports neutralize leading formula characters.'
  },
  {
    toolId: 'academic-formatter',
    supportedInputs: ['.pdf', '.docx', '.md', '.txt'],
    mode: 'paginated-pdf',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'PDF output uses WinAnsi serif fonts; DOCX and Markdown preserve full UTF-8 Unicode.',
    resolveOutputMode: resolveDocumentStudioMode
  },
  {
    toolId: 'reference-audit',
    supportedInputs: ['.bib', '.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Checks DOI syntax locally (10.xxxx/...) without making external network requests.'
  },
  {
    toolId: 'research-audit',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Scans IMRaD headings, abstract word limits, and Table/Figure numbering heuristics locally.'
  },
  {
    toolId: 'template-studio',
    supportedInputs: ['.json'],
    mode: 'paginated-pdf',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'PDF preview renders exact paginated blueprint output; DOCX styling is approximated.',
    resolveOutputMode: resolveDocumentStudioMode
  },
  {
    toolId: 'bibliography-converter',
    supportedInputs: ['.bib', '.ris', '.json'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Converts between BibTeX, RIS, and CSL-JSON formats; format-specific fields may not be preserved in all conversions.'
  },
  {
    toolId: 'latex-table-generator',
    supportedInputs: ['.csv', '.tsv', '.txt', '.md'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Generates LaTeX tables from CSV, TSV, or Markdown; auto-detects delimiters and escapes special characters.'
  },
  {
    toolId: 'latex-escaper',
    supportedInputs: ['.txt', '.md', '.tex'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Escapes/unescapes LaTeX reserved characters; unescape only works for common sequences, not full LaTeX parsing.'
  },
  {
    toolId: 'acronym-auditor',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Detects acronyms and definitions via heuristics; filters common false positives; user can add ignore list.'
  },
  {
    toolId: 'pass-forge',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'sync',
    reversible: true,
    limitations: 'Generated locally via crypto.getRandomValues(); passwords are never persisted.'
  },
  {
    toolId: 'hash-gen',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Local Web Crypto digests up to 50 MB; SHA-1 is legacy only; a hash alone does not prove authenticity.'
  },
  {
    toolId: 'uuid-gen',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'sync',
    reversible: true,
    limitations: 'Random UUID v4 (122 random bits) via Web Crypto; statistical uniqueness only.'
  },
  {
    toolId: 'lorem-gen',
    supportedInputs: ['*'],
    mode: 'rich-document',
    originalMode: 'rich-document',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'sync',
    reversible: true,
    limitations: 'Bounded placeholder text generation (max 50 paragraphs, 200 sentences, or 2000 words).'
  },
  {
    toolId: 'case-convert',
    supportedInputs: ['.txt', '.md', '.docx'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Title Case follows English-style minor-word rules and Unicode word boundaries; linguistic rules for every language are not claimed.'
  },
  {
    toolId: 'line-tools',
    supportedInputs: ['.txt', '.md', '.csv', '.tsv', '.docx'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Normalizes CRLF/LF line endings; blank lines are preserved unless removal is enabled.'
  },
  {
    toolId: 'md-preview',
    supportedInputs: ['.md', '.txt'],
    mode: 'rich-document',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Raw HTML is escaped for safety; javascript:/data: links are blocked and remote images are not loaded.'
  },
  {
    toolId: 'md-print',
    supportedInputs: ['.md', '.txt'],
    mode: 'rich-document',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'approximate',
    execution: 'async',
    reversible: true,
    limitations: 'Produces a self-contained print-ready HTML file with @page CSS; final pagination depends on your browser print dialog.'
  },
  {
    toolId: 'pdf-watermark',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Adds translucent diagonal text watermark to PDF pages. Does not modify existing page content.'
  },
  {
    toolId: 'json-format',
    supportedInputs: ['.json', '.txt'],
    mode: 'before-after',
    originalMode: 'structured-data',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Strict JSON.parse validation; malformed JSON is rejected rather than silently repaired.'
  },
  {
    toolId: 'csv-json',
    supportedInputs: ['.csv', '.tsv', '.json', '.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'JSON -> CSV requires an array of objects; nested values are serialized with JSON.stringify().'
  },
  {
    toolId: 'base64-tool',
    supportedInputs: ['.txt', '.b64', '.md', '.json', '.csv'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'UTF-8 text encoding/decoding only; Base64 is an encoding format, not encryption.'
  },
  {
    toolId: 'time-epoch',
    supportedInputs: ['.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'JavaScript Date range (±8.64e15 ms); fractional seconds rounded to nearest millisecond.'
  },
  {
    toolId: 'yaml-json',
    supportedInputs: ['.yaml', '.yml', '.json', '.txt'],
    mode: 'before-after',
    originalMode: 'structured-data',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Safe YAML 1.2 Core-Schema subset; anchors, aliases, merge keys, custom tags, and multi-document streams are rejected.'
  },
  {
    toolId: 'url-parser',
    supportedInputs: ['.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Relative URLs require an explicit Base URL; passwords in userinfo are masked in preview.'
  },
  {
    toolId: 'regex-lab',
    supportedInputs: ['.txt', '.md'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'JavaScript RegExp engine (max 100,000 chars, 5,000 matches); synchronous matching cannot be interrupted by JS timeout.'
  },
  {
    toolId: 'jwt-decode',
    supportedInputs: ['.txt', '.jwt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Decoding only—does not verify signatures or establish token authenticity; transient memory only.'
  },
  {
    toolId: 'duplicate-citation-finder',
    supportedInputs: ['.bib', '.txt', '.md'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Detects duplicate BibTeX entries by DOI or normalized title/author/year; reports key conflicts and page range warnings.'
  },
  {
    toolId: 'title-case-brace-fixer',
    supportedInputs: ['.bib', '.txt', '.md'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Applies sentence case, Title Case, or validates brace balance; preserves LaTeX commands and brace-wrapped terms.'
  },
  {
    toolId: 'page-range-fixer',
    supportedInputs: ['.bib', '.txt', '.md'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Normalizes page ranges in BibTeX; converts hyphens to en-dashes, expands shorthand, flags reversed ranges.'
  },
  {
    toolId: 'credit-author-generator',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'sync',
    reversible: true,
    limitations: 'Generates CRediT author contribution tables (TSV), statements (text), or JSON; bounded to 20 authors and 14 CRediT roles.'
  },
  {
    toolId: 'author-affiliation-formatter',
    supportedInputs: ['.txt', '.md', '.json'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Formats author lists with affiliations, emails, ORCIDs, and contribution markers; supports Standard, Grouped, Numbered, LaTeX, APA, and JSON output styles.'
  },
  {
    toolId: 'double-blind-anonymizer',
    supportedInputs: ['.txt', '.md', '.tex'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Pattern-based anonymization only; cannot detect contextual identifiers like self-citations or unique methodology descriptions. Always manually review output.'
  },
  {
    toolId: 'photo-studio',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'img-resize',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'img-compress',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'img-convert',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'img-crop',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'img-palette',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp'],
    mode: 'structured-data',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'svg-raster',
    supportedInputs: ['.svg'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'color-studio',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'gradient-lab',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'qr-studio',
    supportedInputs: ['.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'shadow-lab',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'type-scale',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'unit-calc',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'code-minify',
    supportedInputs: ['.css', '.html', '.htm', '.txt'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'pdf-organizer',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true,
    limitations: 'Document-level bookmarks, form fields, and structure tags are not carried over on export.'
  },
  {
    toolId: 'password-strength-analyzer',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'html-to-markdown',
    supportedInputs: ['.html', '.htm', '.txt'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'xml-formatter',
    supportedInputs: ['.xml', '.txt'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'sql-formatter',
    supportedInputs: ['.sql', '.txt'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'json-schema-generator',
    supportedInputs: ['.json', '.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'csv-profiler',
    supportedInputs: ['.csv', '.tsv', '.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'css-animation-generator',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'favicon-generator',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
    mode: 'structured-data',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'image-metadata-inspector',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
    mode: 'structured-data',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'sprite-sheet-generator',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'],
    mode: 'structured-data',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'pdf-comparison',
    supportedInputs: ['.pdf'],
    mode: 'structured-data',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'image-upscaler',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
    mode: 'structured-data',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'json-query',
    supportedInputs: ['.json', '.txt'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'totp-generator',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'color-blindness-simulator',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'binary-compare',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'csv-column-extractor',
    supportedInputs: ['.csv', '.tsv', '.txt'],
    mode: 'before-after',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'aes-file-encrypt',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'image-rotate-flip',
    supportedInputs: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
    mode: 'before-after',
    originalMode: 'image',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'md-to-plain-text',
    supportedInputs: ['.md', '.txt'],
    mode: 'before-after',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'jsonl-converter',
    supportedInputs: ['.json', '.jsonl', '.txt'],
    mode: 'before-after',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'json-deep-merge',
    supportedInputs: ['.json', '.txt'],
    mode: 'before-after',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'markdown-link-extractor',
    supportedInputs: ['.md', '.txt'],
    mode: 'structured-data',
    originalMode: 'rich-document',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'pdf-bates-numbering',
    supportedInputs: ['.pdf'],
    mode: 'paginated-pdf',
    originalMode: 'paginated-pdf',
    hasOriginalPreview: true,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  },
  {
    toolId: 'color-converter',
    supportedInputs: ['*'],
    mode: 'structured-data',
    originalMode: 'structured-data',
    hasOriginalPreview: false,
    hasOutputPreview: true,
    fidelity: 'exact',
    execution: 'async',
    reversible: true
  }
];

export function getPreviewAdapter(toolId: string): PreviewAdapterDescriptor {
  return (
    PREVIEW_ADAPTERS.find(a => a.toolId === toolId) ?? {
      toolId,
      supportedInputs: ['*'],
      mode: 'structured-data',
      hasOriginalPreview: false,
      hasOutputPreview: true,
      fidelity: 'exact',
      execution: 'async',
      reversible: true
    }
  );
}

export function resolveAdapterState(
  adapter: PreviewAdapterDescriptor,
  result: ToolResult | null,
  optionValues: Record<string, string | boolean>
): { mode: PreviewMode; fidelity: PreviewFidelity } {
  if (adapter.resolveOutputMode) {
    return adapter.resolveOutputMode(result, optionValues);
  }
  return { mode: adapter.mode, fidelity: adapter.fidelity };
}
