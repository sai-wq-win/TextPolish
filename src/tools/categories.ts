import type { MessageKey } from '../i18n';

export type ToolCategoryId =
  | 'writing'
  | 'research-citations'
  | 'documents-pdfs'
  | 'academic-submission'
  | 'utilities'
  | 'career-applications'
  | 'academic-formatting'
  | 'templates-blueprints'
  | 'latex-manuscript';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  labelKey: MessageKey;
  descKey: MessageKey;
  label: string;
  shortLabel: string;
  description: string;
  toolIds: string[];
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'writing',
    labelKey: 'cat.writing',
    descKey: 'cat.writing.desc',
    label: 'Writing',
    shortLabel: 'Writing',
    description: 'Word counts, text cleanup, draft comparison, placeholder text, and English readability.',
    toolIds: ['count-words', 'clean-text', 'readability', 'text-diff', 'lorem-gen', 'case-convert', 'line-tools', 'md-preview', 'md-print', 'html-to-markdown', 'md-to-plain-text', 'markdown-link-extractor']
  },
  {
    id: 'research-citations',
    labelKey: 'cat.researchCitations',
    descKey: 'cat.researchCitations.desc',
    label: 'Research & Citations',
    shortLabel: 'Research & Citations',
    description: 'BibTeX cleanup, reference formatting in five styles, list sorting, format conversion, duplicate detection, and title/page-range fixing.',
    toolIds: ['bibtex-cleaner', 'bibliography-converter', 'citation-formatter', 'reference-sorter', 'duplicate-citation-finder', 'title-case-brace-fixer', 'page-range-fixer']
  },
  {
    id: 'documents-pdfs',
    labelKey: 'cat.documentsPdfs',
    descKey: 'cat.documentsPdfs.desc',
    label: 'Documents & PDFs',
    shortLabel: 'Documents & PDFs',
    description: 'Merge, split, extract, rotate, reorder, extract embedded PDF text, and add watermarks.',
    toolIds: [
      'merge-pdfs',
      'extract-pages',
      'split-pdf',
      'rotate-delete-pages',
      'reorder-pages',
      'pdf-to-text',
      'pdf-watermark',
      'pdf-organizer',
      'pdf-comparison',
      'pdf-bates-numbering'
    ]
  },
  {
    id: 'academic-submission',
    labelKey: 'cat.academicSubmission',
    descKey: 'cat.academicSubmission.desc',
    label: 'Academic Submission',
    shortLabel: 'Academic Submission',
    description: 'Word and page limit checks, metadata stripping, and ZIP bundles.',
    toolIds: ['limit-checker', 'remove-pdf-metadata', 'submission-pack']
  },
  {
    id: 'utilities',
    labelKey: 'cat.utilities',
    descKey: 'cat.utilities.desc',
    label: 'Utilities',
    shortLabel: 'Utilities',
    description: 'Image-to-PDF bundling, local pattern redaction, password generation, hashing, and UUID v4.',
    toolIds: ['images-to-pdf', 'photo-studio', 'img-resize', 'img-compress', 'img-convert', 'img-crop', 'img-palette', 'svg-raster', 'color-studio', 'gradient-lab', 'qr-studio', 'shadow-lab', 'type-scale', 'unit-calc', 'code-minify', 'redact-helper', 'pass-forge', 'hash-gen', 'uuid-gen', 'json-format', 'csv-json', 'base64-tool', 'time-epoch', 'yaml-json', 'url-parser', 'regex-lab', 'jwt-decode', 'password-strength-analyzer', 'xml-formatter', 'sql-formatter', 'json-schema-generator', 'csv-profiler', 'css-animation-generator', 'favicon-generator', 'image-metadata-inspector', 'image-upscaler', 'binary-compare', 'csv-column-extractor', 'aes-file-encrypt', 'image-rotate-flip', 'jsonl-converter', 'json-deep-merge', 'color-converter', 'sprite-sheet-generator', 'json-query', 'totp-generator', 'color-blindness-simulator']
  },
  {
    id: 'career-applications',
    labelKey: 'cat.careerApplications',
    descKey: 'cat.careerApplications.desc',
    label: 'Career & Applications',
    shortLabel: 'Career',
    description: 'ATS checks, resume/CV preparation, cover letters, and application tracking.',
    toolIds: ['ats-analyzer', 'resume-studio', 'cover-letter-studio', 'application-tracker']
  },
  {
    id: 'academic-formatting',
    labelKey: 'cat.academicFormatting',
    descKey: 'cat.academicFormatting.desc',
    label: 'Academic Formatting',
    shortLabel: 'Academic Formatting',
    description: 'Thesis, dissertation, paper formatting, citation audit, and research checks.',
    toolIds: ['academic-formatter', 'reference-audit', 'research-audit']
  },
  {
    id: 'templates-blueprints',
    labelKey: 'cat.templatesBlueprints',
    descKey: 'cat.templatesBlueprints.desc',
    label: 'Templates',
    shortLabel: 'Templates',
    description: 'Structured document templates with local preview and export.',
    toolIds: ['template-studio']
  },
  {
    id: 'latex-manuscript',
    labelKey: 'cat.latexManuscript',
    descKey: 'cat.latexManuscript.desc',
    label: 'LaTeX & Manuscript',
    shortLabel: 'LaTeX & Manuscript',
    description: 'LaTeX table generation, text escaping, acronym auditing, CRediT author contributions, author affiliations, and double-blind anonymization.',
    toolIds: ['latex-table-generator', 'latex-escaper', 'acronym-auditor', 'credit-author-generator', 'author-affiliation-formatter', 'double-blind-anonymizer']
  }
];

export const TOOL_FORMATS_BY_ID: Record<string, string[]> = {
  'count-words': ['TXT', 'MD', 'DOCX'],
  'clean-text': ['TXT', 'MD', 'DOCX'],
  'limit-checker': ['TXT', 'MD', 'DOCX', 'PDF'],
  'readability': ['TXT', 'MD', 'DOCX'],
  'text-diff': ['TXT', 'MD', 'DOCX'],
  'redact-helper': ['TXT', 'MD', 'DOCX'],
  'merge-pdfs': ['PDF'],
  'extract-pages': ['PDF'],
  'split-pdf': ['PDF'],
  'rotate-delete-pages': ['PDF'],
  'reorder-pages': ['PDF'],
  'images-to-pdf': ['JPG', 'PNG'],
  'pdf-to-text': ['PDF'],
  'remove-pdf-metadata': ['PDF'],
  'bibtex-cleaner': ['BIB'],
  'bibliography-converter': ['BIB', 'RIS', 'JSON'],
  'citation-formatter': ['BIB', 'TXT', 'MD', 'Paste'],
  'reference-sorter': ['TXT', 'MD', 'DOCX', 'BIB'],
  'duplicate-citation-finder': ['BIB', 'TXT', 'MD'],
  'title-case-brace-fixer': ['BIB', 'TXT', 'MD'],
  'page-range-fixer': ['BIB', 'TXT', 'MD'],
  'submission-pack': ['PDF', 'TXT', 'MD', 'DOCX'],
  'ats-analyzer': ['PDF', 'DOCX', 'MD', 'TXT'],
  'resume-studio': ['PDF', 'DOCX', 'MD'],
  'cover-letter-studio': ['PDF', 'DOCX', 'TXT'],
  'application-tracker': ['CSV', 'JSON', 'MD'],
  'academic-formatter': ['PDF', 'DOCX', 'MD'],
  'reference-audit': ['BIB', 'TXT', 'MD', 'DOCX'],
  'research-audit': ['TXT', 'MD', 'DOCX'],
  'template-studio': ['PDF', 'DOCX', 'MD', 'JSON'],
  'latex-table-generator': ['CSV', 'TSV', 'MD', 'TXT'],
  'latex-escaper': ['TXT', 'MD', 'TEX'],
  'acronym-auditor': ['TXT', 'MD', 'DOCX'],
  'credit-author-generator': ['Local', 'JSON', 'TXT'],
  'author-affiliation-formatter': ['TXT', 'MD', 'JSON'],
  'double-blind-anonymizer': ['TXT', 'MD', 'TEX'],
  'pass-forge': ['Local'],
  'hash-gen': ['Text', 'File'],
  'uuid-gen': ['Local'],
  'lorem-gen': ['Local'],
  'case-convert': ['TXT', 'MD', 'DOCX'],
  'line-tools': ['TXT', 'MD', 'CSV', 'TSV', 'DOCX'],
  'md-preview': ['MD', 'TXT'],
  'md-print': ['MD', 'TXT'],
  'pdf-watermark': ['PDF'],
  'pdf-organizer': ['PDF'],
  'json-format': ['JSON', 'TXT'],
  'csv-json': ['CSV', 'TSV', 'JSON', 'TXT'],
  'base64-tool': ['TXT', 'B64', 'MD', 'JSON', 'CSV'],
  'time-epoch': ['Local', 'TXT'],
  'yaml-json': ['YAML', 'YML', 'JSON', 'TXT'],
  'url-parser': ['URL', 'TXT'],
  'regex-lab': ['TXT', 'MD'],
  'jwt-decode': ['JWT', 'TXT'],
  'photo-studio': ['PNG', 'JPG', 'WEBP'],
  'img-resize': ['PNG', 'JPG', 'WEBP'],
  'img-compress': ['PNG', 'JPG', 'WEBP'],
  'img-convert': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP'],
  'img-crop': ['PNG', 'JPG', 'WEBP'],
  'img-palette': ['PNG', 'JPG', 'WEBP'],
  'svg-raster': ['SVG'],
  'color-studio': ['Local'],
  'gradient-lab': ['Local'],
  'qr-studio': ['Local', 'TXT'],
  'shadow-lab': ['Local'],
  'type-scale': ['Local'],
  'unit-calc': ['Local'],
  'code-minify': ['CSS', 'HTML', 'TXT'],
  'password-strength-analyzer': ['Local'],
  'html-to-markdown': ['HTML', 'TXT'],
  'xml-formatter': ['XML', 'TXT'],
  'sql-formatter': ['SQL', 'TXT'],
  'json-schema-generator': ['JSON', 'TXT'],
  'csv-profiler': ['CSV', 'TSV', 'TXT'],
  'css-animation-generator': ['Local'],
  'favicon-generator': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'SVG'],
  'image-metadata-inspector': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'SVG'],
  'image-upscaler': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP'],
  'pdf-comparison': ['PDF'],
  'binary-compare': ['*'],
  'csv-column-extractor': ['CSV', 'TSV', 'TXT'],
  'aes-file-encrypt': ['*'],
  'image-rotate-flip': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP'],
  'md-to-plain-text': ['MD', 'TXT'],
  'jsonl-converter': ['JSON', 'TXT'],
  'json-deep-merge': ['JSON', 'TXT'],
  'markdown-link-extractor': ['MD', 'TXT'],
  'pdf-bates-numbering': ['PDF'],
  'color-converter': ['Local'],
  'sprite-sheet-generator': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'SVG'],
  'json-query': ['JSON', 'TXT'],
  'totp-generator': ['Local'],
  'color-blindness-simulator': ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'SVG']
};

export function getCategoryForToolId(toolId: string): ToolCategoryMeta {
  return TOOL_CATEGORIES.find(cat => cat.toolIds.includes(toolId)) ?? TOOL_CATEGORIES[0];
}
