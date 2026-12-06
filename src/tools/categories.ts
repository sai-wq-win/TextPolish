export type ToolCategoryId = 'writing' | 'pdf' | 'citations';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  toolIds: string[];
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'writing',
    label: 'Writing & Analysis',
    shortLabel: 'Writing',
    description: 'Word counts, readability, cleaning, diffing, limit checks, and pattern redaction.',
    toolIds: [
      'count-words',
      'clean-text',
      'limit-checker',
      'readability',
      'text-diff',
      'redact-helper'
    ]
  },
  {
    id: 'pdf',
    label: 'PDF Studio',
    shortLabel: 'PDF',
    description: 'Merge, extract, split, rotate, reorder, extract text, and convert scans to PDF.',
    toolIds: [
      'merge-pdfs',
      'extract-pages',
      'split-pdf',
      'rotate-delete-pages',
      'reorder-pages',
      'images-to-pdf',
      'pdf-to-text',
      'remove-pdf-metadata'
    ]
  },
  {
    id: 'citations',
    label: 'Citations & Submission',
    shortLabel: 'Citations',
    description: 'Clean BibTeX, format references in 5 styles, sort lists, and package submissions.',
    toolIds: [
      'bibtex-cleaner',
      'citation-formatter',
      'reference-sorter',
      'submission-pack'
    ]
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
  'citation-formatter': ['BIB', 'TXT', 'MD', 'Paste'],
  'reference-sorter': ['TXT', 'MD', 'DOCX', 'BIB'],
  'submission-pack': ['PDF', 'TXT', 'MD', 'DOCX']
};

export function getCategoryForToolId(toolId: string): ToolCategoryMeta {
  return (
    TOOL_CATEGORIES.find(cat => cat.toolIds.includes(toolId)) ?? TOOL_CATEGORIES[0]
  );
}
