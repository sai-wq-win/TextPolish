export type ToolAudience =
  | 'writers'
  | 'researchers'
  | 'students'
  | 'professionals'
  | 'analysts'
  | 'business';

export interface WorkspaceDefinition {
  id: ToolAudience;
  titleKey: string;
  descKey: string;
  accentTone: 'writers' | 'researchers' | 'students' | 'professionals' | 'analysts' | 'business';
}

export const WORKSPACES: WorkspaceDefinition[] = [
  {
    id: 'writers',
    titleKey: 'audience.writers',
    descKey: 'audience.writers.desc',
    accentTone: 'writers'
  },
  {
    id: 'researchers',
    titleKey: 'audience.researchers',
    descKey: 'audience.researchers.desc',
    accentTone: 'researchers'
  },
  {
    id: 'students',
    titleKey: 'audience.students',
    descKey: 'audience.students.desc',
    accentTone: 'students'
  },
  {
    id: 'professionals',
    titleKey: 'audience.professionals',
    descKey: 'audience.professionals.desc',
    accentTone: 'professionals'
  },
  {
    id: 'analysts',
    titleKey: 'audience.analysts',
    descKey: 'audience.analysts.desc',
    accentTone: 'analysts'
  },
  {
    id: 'business',
    titleKey: 'audience.business',
    descKey: 'audience.business.desc',
    accentTone: 'business'
  }
];

export function normalizeAudienceId(raw: string | null | undefined): ToolAudience | null {
  switch (raw) {
    case 'writers':
    case 'researchers':
    case 'students':
    case 'professionals':
    case 'analysts':
    case 'business':
      return raw;
    case 'academic':
    case 'scholars':
      return 'students';
    case 'career':
      return 'professionals';
    default:
      return null;
  }
}

export interface ToolFaq {
  q: string;
  a: string;
}

export interface ToolMeta {
  id: string;
  slug: string;
  name: string;
  audience: ToolAudience;
  audiences: ToolAudience[];
  shortDesc: string;
  metaDescription: string;
  explanation: string[];
  steps: string[];
  faqs: ToolFaq[];
  relatedIds: string[];
}

export const TOOL_METADATA: ToolMeta[] = [
  {
    id: 'count-words',
    slug: 'count-words',
    name: 'Count words',
    audience: 'writers',
    audiences: ['writers', 'students', 'researchers', 'professionals', 'analysts', 'business'],
    shortDesc: 'Words, characters, sentences, Markdown sections, and limit checks.',
    metaDescription: 'Count words, characters, sentences, reading time, and Markdown sections locally in your browser with zero uploads.',
    explanation: [
      'Count words analyses plain text (.txt), Markdown (.md), and Word (.docx) files directly inside your browser.',
      'It calculates total words, characters with and without spaces, sentence counts, and estimated reading time, with CJK character counting support.',
      'For Markdown documents, it also breaks down word counts under every # heading so you can balance sections easily.'
    ],
    steps: [
      'Open the workspace and add one or more .txt, .md, or .docx files.',
      'Select Count words and optionally enter a word limit.',
      'Review the breakdown and export the report as a .txt file.'
    ],
    faqs: [
      { q: 'Does it work on Word (.docx) files?', a: 'Yes. Origin reads .docx files locally using a bundled browser parser.' },
      { q: 'Are my files uploaded anywhere?', a: 'No. Everything runs in your browser tab with connect-src set to none.' }
    ],
    relatedIds: ['limit-checker', 'readability', 'clean-text']
  },
  {
    id: 'clean-text',
    slug: 'clean-text',
    name: 'Clean text',
    audience: 'writers',
    audiences: ['writers', 'students', 'professionals', 'analysts', 'business'],
    shortDesc: 'Trim lines, collapse extra spaces, and convert smart quotes.',
    metaDescription: 'Clean messy pasted text by removing extra spaces, blank lines, and smart quotes locally in your browser.',
    explanation: [
      'Clean text fixes formatting issues that happen when copying from PDFs, web pages, or word processors.',
      'It trims leading and trailing spaces, strips byte-order marks, collapses repeated spaces and blank lines, and converts curly smart quotes to straight quotes.',
      'You see a before-and-after excerpt before exporting a clean .txt or .md copy.'
    ],
    steps: [
      'Add one or more .txt, .md, or .docx files in the workspace.',
      'Click Clean text and choose .txt or .md as your output format.',
      'Check the before/after preview and click Export.'
    ],
    faqs: [
      { q: 'Does Clean text overwrite my original file?', a: 'No. Your browser always downloads a new cleaned copy.' },
      { q: 'Can I clean multiple files at once?', a: 'Yes. Selected files are cleaned and combined in order.' }
    ],
    relatedIds: ['count-words', 'text-diff', 'redact-helper']
  },
  {
    id: 'images-to-pdf',
    slug: 'images-to-pdf',
    name: 'Images to PDF',
    audience: 'students',
    audiences: ['students', 'writers', 'professionals', 'business'],
    shortDesc: 'Combine JPG and PNG scans or photos into one PDF.',
    metaDescription: 'Convert JPG and PNG images into a single PDF locally in your browser with A4, Letter, or fit-to-image sizing.',
    explanation: [
      'Images to PDF bundles handwritten notes, lab photos, or scanned pages into a single PDF.',
      'You can reorder images with up/down buttons, choose A4, US Letter, or Fit to image, and pick a page margin.',
      'All image embedding happens on your device with no upload size queues.'
    ],
    steps: [
      'Add one or more .jpg, .jpeg, or .png files.',
      'Open Images to PDF, adjust the order, page size, and margin.',
      'Click Export to save images.pdf to your device.'
    ],
    faqs: [
      { q: 'Which image formats are supported?', a: 'JPEG (.jpg, .jpeg) and PNG (.png).' },
      { q: 'What is the maximum file size?', a: 'Files over 50 MB show a warning; files over 200 MB are refused to keep your browser stable.' }
    ],
    relatedIds: ['merge-pdfs', 'submission-pack', 'remove-pdf-metadata']
  },
  {
    id: 'pdf-to-text',
    slug: 'pdf-to-text',
    name: 'PDF to text',
    audience: 'students',
    audiences: ['students', 'researchers', 'analysts', 'business'],
    shortDesc: 'Extract selectable text from a PDF page by page (no OCR).',
    metaDescription: 'Extract plain text or Markdown from text-based PDFs page by page inside your browser, fully offline.',
    explanation: [
      'PDF to text reads the embedded text layer of a PDF and formats it page by page as plain text or Markdown.',
      'It is helpful for pulling quotes, lecture slides, or reading notes without uploading confidential course packets or manuscripts.',
      'If a PDF contains only scanned images with no text layer, Origin tells you clearly rather than running hidden OCR or producing gibberish.'
    ],
    steps: [
      'Add a single PDF file to the workspace.',
      'Click PDF to text and choose .txt or .md output.',
      'Review the extracted text and click Export.'
    ],
    faqs: [
      { q: 'Does PDF to text perform OCR on scanned PDFs?', a: 'No. It extracts embedded text only and warns you if a PDF appears to be scanned.' },
      { q: 'Does it work offline?', a: 'Yes. The PDF text engine and worker are bundled locally.' }
    ],
    relatedIds: ['extract-pages', 'count-words', 'readability']
  },
  {
    id: 'limit-checker',
    slug: 'word-and-page-limit-checker',
    name: 'Word & page limit checker',
    audience: 'students',
    audiences: ['students', 'researchers', 'writers', 'professionals', 'business'],
    shortDesc: 'Check over/under word limits (TXT/MD/DOCX) or page limits (PDF).',
    metaDescription: 'Check whether your paper or PDF meets a word limit or page limit locally in your browser.',
    explanation: [
      'Word & page limit checker helps you verify coursework or journal submission limits right before submitting.',
      'Enter a maximum word count for .txt, .md, and .docx files, or a maximum page count for .pdf files.',
      'You see immediately whether each file is under, over, or right on the limit, and can export a summary report.'
    ],
    steps: [
      'Select one or more text, Word, or PDF files.',
      'Open Word & page limit checker and enter your word or page limit.',
      'Review the over/under status and optionally export the report.'
    ],
    faqs: [
      { q: 'Can it count words inside a PDF?', a: 'For PDFs it checks page counts. To count words in a PDF, run PDF to text first.' },
      { q: 'Can I check multiple files together?', a: 'Yes. It reports both per-file counts and the combined total.' }
    ],
    relatedIds: ['count-words', 'readability', 'submission-pack']
  },
  {
    id: 'readability',
    slug: 'readability-checker',
    name: 'Readability (English only)',
    audience: 'writers',
    audiences: ['writers', 'students', 'researchers', 'professionals', 'business'],
    shortDesc: 'Flesch Reading Ease, Flesch-Kincaid grade, sentence length, and passive voice for English text.',
    metaDescription: 'Measure Flesch Reading Ease, Flesch-Kincaid grade level, sentence length, and passive voice in English text locally.',
    explanation: [
      'Readability analyses English .txt, .md, and .docx drafts to help review sentence length and clarity.',
      'It computes Flesch Reading Ease, Flesch-Kincaid Grade Level, average sentence length, and an estimate of passive-voice clauses.',
      'This tool is designed for English text only; scores for other languages are not valid.'
    ],
    steps: [
      'Select one or more English .txt, .md, or .docx files.',
      'Click Readability (English only) to view the scores.',
      'Export the full readability report as a .txt file.'
    ],
    faqs: [
      { q: 'Why is it labelled English only?', a: 'Syllable counting and Flesch formulas are calibrated specifically for English words.' },
      { q: 'Is passive voice detection exact?', a: 'It uses a local pattern matcher to flag likely passive constructions for you to review.' }
    ],
    relatedIds: ['count-words', 'clean-text', 'text-diff']
  },
  {
    id: 'merge-pdfs',
    slug: 'merge-pdfs',
    name: 'Merge PDFs',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'analysts', 'business'],
    shortDesc: 'Combine two or more PDFs into one document in chosen order.',
    metaDescription: 'Merge multiple PDF files into a single document locally in your browser without uploading.',
    explanation: [
      'Merge PDFs combines handouts, cover sheets, manuscripts, and appendices into a single PDF file.',
      'You can adjust the merge order in the tool panel, and all pages keep their original resolution and layout.',
      'Password-protected or corrupted PDFs are detected safely with a clear message.'
    ],
    steps: [
      'Add 2 or more PDF files and make sure they are selected.',
      'Click Merge PDFs and adjust file order if needed.',
      'Verify the page count and click Export to save merged.pdf.'
    ],
    faqs: [
      { q: 'How many PDFs can I merge?', a: 'Any number that fits comfortably in your browser memory (individual files up to 200 MB).' },
      { q: 'Do links or text stay intact?', a: 'Yes. Pages are copied directly using pdf-lib.' }
    ],
    relatedIds: ['split-pdf', 'extract-pages', 'submission-pack']
  },
  {
    id: 'extract-pages',
    slug: 'extract-pdf-pages',
    name: 'Extract pages',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'analysts', 'business'],
    shortDesc: 'Pull out specific pages or ranges like 1-3, 5, 8-10.',
    metaDescription: 'Extract specific pages from a PDF using ranges like 1-3, 5, 8-10 locally in your browser.',
    explanation: [
      'Extract pages lets you pull a single chapter, article, or reading excerpt out of a larger PDF.',
      'Type any combination of single pages and ranges such as 1-3, 5, 8-10.',
      'Invalid or out-of-bounds page numbers are flagged immediately under the input box before you export.'
    ],
    steps: [
      'Select 1 PDF file in the workspace.',
      'Open Extract pages and enter the page range you want to keep.',
      'Click Export to download the new PDF.'
    ],
    faqs: [
      { q: 'Can I extract non-consecutive pages?', a: 'Yes. Separate individual pages and ranges with commas, like 1, 4-6, 9.' },
      { q: 'Will my original PDF be changed?', a: 'No. Origin always creates a new extracted PDF.' }
    ],
    relatedIds: ['split-pdf', 'rotate-delete-pages', 'reorder-pages']
  },
  {
    id: 'split-pdf',
    slug: 'split-pdf',
    name: 'Split PDF',
    audience: 'students',
    audiences: ['students', 'analysts', 'business'],
    shortDesc: 'Split every page of a PDF into its own file inside a ZIP archive.',
    metaDescription: 'Split every page of a PDF into separate single-page PDFs bundled in a ZIP archive locally.',
    explanation: [
      'Split PDF separates a multi-page PDF into individual single-page PDF files.',
      'All resulting pages are numbered and packaged into a single .zip archive for one download.',
      'The browser yields between pages so larger documents stay responsive.'
    ],
    steps: [
      'Select 1 PDF file.',
      'Click Split PDF and wait for the local progress counter to finish.',
      'Click Export to download the .zip archive.'
    ],
    faqs: [
      { q: 'Why does Split PDF export a ZIP?', a: 'Bundling all pages into one ZIP avoids triggering dozens of browser download prompts.' },
      { q: 'Does it work offline?', a: 'Yes. Both the PDF engine and ZIP engine run locally.' }
    ],
    relatedIds: ['extract-pages', 'merge-pdfs', 'rotate-delete-pages']
  },
  {
    id: 'rotate-delete-pages',
    slug: 'rotate-and-delete-pdf-pages',
    name: 'Rotate & delete pages',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'business'],
    shortDesc: 'Rotate pages 90°/180°/270° and delete unwanted pages.',
    metaDescription: 'Rotate PDF pages by 90, 180, or 270 degrees and delete specific page ranges locally in your browser.',
    explanation: [
      'Rotate & delete pages fixes sideways scans and removes blank or cover pages in one step.',
      'Pick a clockwise rotation angle (0°, 90°, 180°, or 270°) and optionally enter pages to delete using the standard range format.',
      'Inline validation ensures you never accidentally delete every page.'
    ],
    steps: [
      'Select 1 PDF file.',
      'Open Rotate & delete pages, choose a rotation, and optionally list pages to remove.',
      'Check the preview summary and click Export.'
    ],
    faqs: [
      { q: 'Can I delete pages without rotating?', a: 'Yes. Choose No rotation (0°) and enter the pages to delete.' },
      { q: 'Does it work on password-protected PDFs?', a: 'No. Unlock password-protected PDFs before editing.' }
    ],
    relatedIds: ['reorder-pages', 'extract-pages', 'remove-pdf-metadata']
  },
  {
    id: 'reorder-pages',
    slug: 'reorder-pdf-pages',
    name: 'Reorder pages',
    audience: 'students',
    audiences: ['students', 'professionals', 'business'],
    shortDesc: 'Rearrange PDF pages with a list like 3, 1, 2, 4-6.',
    metaDescription: 'Reorder PDF pages in any sequence locally in your browser without uploading files.',
    explanation: [
      'Reorder pages lets you fix out-of-order scans or rearrange slides by typing the desired page sequence.',
      'By default, Origin checks that every page appears once so no pages are dropped.',
      'You can also check "Keep only listed pages" if you want to reorder and trim at the same time.'
    ],
    steps: [
      'Select 1 PDF file.',
      'Open Reorder pages and type the new order (for example: 3, 1, 2, 4-6).',
      'Click Export to save the reordered PDF.'
    ],
    faqs: [
      { q: 'What happens if I miss a page number?', a: 'An inline error tells you which page numbers are missing unless you enable "Keep only listed pages".' },
      { q: 'Can I use ranges in the order?', a: 'Yes. Ranges like 4-6 expand automatically in order.' }
    ],
    relatedIds: ['rotate-delete-pages', 'extract-pages', 'merge-pdfs']
  },
  {
    id: 'text-diff',
    slug: 'text-diff',
    name: 'Text diff',
    audience: 'writers',
    audiences: ['writers', 'researchers', 'students', 'professionals', 'analysts', 'business'],
    shortDesc: 'Compare two TXT, MD, or DOCX drafts and export a Markdown diff.',
    metaDescription: 'Compare two text, Markdown, or Word drafts side by side locally in your browser and export a Markdown diff.',
    explanation: [
      'Text diff compares two versions of a draft (.txt, .md, or .docx) and highlights added and removed words inline.',
      'It is useful for checking revisions, comparing manuscript versions, or reviewing edits offline.',
      'Export the full comparison as a Markdown (.md) report.'
    ],
    steps: [
      'Select 2 .txt, .md, or .docx files.',
      'Click Text diff to compare file 1 (original) against file 2 (revised).',
      'Inspect the inline changes and export the .md report.'
    ],
    faqs: [
      { q: 'Can I compare a .docx file with a .txt file?', a: 'Yes. Origin extracts plain text from both before comparing.' },
      { q: 'Does it track formatting changes like bold text?', a: 'No. It compares text content line by line.' }
    ],
    relatedIds: ['clean-text', 'count-words', 'redact-helper']
  },
  {
    id: 'redact-helper',
    slug: 'redact-helper',
    name: 'Redact helper',
    audience: 'analysts',
    audiences: ['analysts', 'researchers', 'students', 'writers', 'professionals', 'business'],
    shortDesc: 'Find emails, phone numbers, and ID-like patterns and export a masked copy.',
    metaDescription: 'Detect and mask emails, phone numbers, and ID-like patterns in text files locally in your browser.',
    explanation: [
      'Redact helper scans .txt, .md, and .docx files for common personal identifiers such as email addresses, phone numbers, and numeric ID patterns.',
      'It lists sample matches found in the preview and exports a masked plain-text copy with those patterns replaced.',
      'Always read the exported file manually—pattern matching does not catch names, addresses, or unusual IDs.'
    ],
    steps: [
      'Select one or more .txt, .md, or .docx files.',
      'Click Redact helper and choose which pattern categories to mask.',
      'Review the matches and export the masked text file.'
    ],
    faqs: [
      { q: 'Does Redact helper catch everything?', a: 'No. It catches common email, phone, and ID patterns only, and it will miss names, addresses and other identifiers. It is a convenience for masking obvious patterns, not secure redaction. Always read the exported file before sharing.' },
      { q: 'Does it redact PDFs?', a: 'No. This tool only masks patterns in text files. It cannot redact PDFs or images. Drawing a black box over PDF text does not remove the text underneath, so use a PDF editor with true redaction (which deletes the text and flattens the page) and then check by selecting or extracting the text. Remove PDF metadata clears file properties only.' }
    ],
    relatedIds: ['remove-pdf-metadata', 'clean-text', 'text-diff']
  },
  {
    id: 'remove-pdf-metadata',
    slug: 'remove-pdf-metadata',
    name: 'Remove PDF metadata',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'professionals', 'analysts', 'business'],
    shortDesc: 'Inspect and strip Info and XMP metadata fields for blind review.',
    metaDescription: 'View and remove identifying PDF Info and XMP metadata fields locally in your browser for double-blind peer review.',
    explanation: [
      'Remove PDF metadata inspects your PDF properties—including title, author, subject, keywords, creator, producer, timestamps, and any embedded XMP metadata stream.',
      'It writes a clean copy with text metadata blanked, timestamps reset, and the XMP /Metadata stream removed.',
      'Useful for blind peer review, though you should still check the manuscript body and figures for author names.'
    ],
    steps: [
      'Select one or more PDF files.',
      'Click Remove PDF metadata to inspect the properties found.',
      'Click Export to download the cleaned PDF (or a ZIP for multiple PDFs).'
    ],
    faqs: [
      { q: 'Does this remove my name from the paper text?', a: 'No. It clears PDF file metadata only; check the manuscript body separately.' },
      { q: 'Can I clean several PDFs at once?', a: 'Yes. Multiple cleaned PDFs are downloaded together in one ZIP.' }
    ],
    relatedIds: ['submission-pack', 'redact-helper', 'merge-pdfs']
  },
  {
    id: 'bibtex-cleaner',
    slug: 'bibtex-cleaner',
    name: 'BibTeX cleaner',
    audience: 'researchers',
    audiences: ['researchers', 'students'],
    shortDesc: 'Tidy, sort, and deduplicate .bib reference files.',
    metaDescription: 'Clean, sort, and deduplicate BibTeX (.bib) files locally in your browser with zero uploads.',
    explanation: [
      'BibTeX cleaner parses your .bib files locally, normalises whitespace and lowercase entry types, and orders fields consistently.',
      'It removes duplicate entries that share the same DOI or normalised Unicode title, then sorts all citation keys alphabetically.',
      'The preview reports entries found, duplicates removed, and any entries missing author, title, or year.'
    ],
    steps: [
      'Add one or more .bib files in the workspace.',
      'Click BibTeX cleaner to review counts and missing-field warnings.',
      'Click Export to download the cleaned .bib file.'
    ],
    faqs: [
      { q: 'How are duplicates detected?', a: 'Entries with the same DOI or the same normalised title are treated as duplicates; the first entry is kept.' },
      { q: 'Does it require an internet connection?', a: 'No. Parsing and formatting happen locally.' }
    ],
    relatedIds: ['citation-formatter', 'reference-sorter', 'remove-pdf-metadata']
  },
  {
    id: 'citation-formatter',
    slug: 'citation-formatter',
    name: 'Citation formatter',
    audience: 'researchers',
    audiences: ['researchers', 'students'],
    shortDesc: 'Format .bib or pasted references in APA 7, MLA 9, Harvard, IEEE, and Chicago (en-US CSL).',
    metaDescription: 'Format BibTeX or pasted references into APA 7, MLA 9, Harvard, IEEE, or Chicago author-date locally offline.',
    explanation: [
      'Citation formatter converts a .bib file or pasted list of references into formatted bibliographies using locally bundled CSL styles.',
      'Supported styles include APA 7, MLA 9, Harvard, IEEE, and Chicago (author-date), rendered offline via citeproc-js with the bundled en-US CSL locale.',
      'Export your formatted list as .txt, .md, or .docx, and check punctuation against your institution style guide.'
    ],
    steps: [
      'Select a .bib file (or open Citation formatter directly and paste references).',
      'Pick your citation style (APA 7, MLA 9, Harvard, IEEE, or Chicago) and output format.',
      'Review the formatted references and click Export.'
    ],
    faqs: [
      { q: 'Should I double-check the citations?', a: 'Yes. Automated formatters can miss edge cases—always check against your institution style guide.' },
      { q: 'Can I export to Word (.docx)?', a: 'Yes. Origin generates a .docx file locally in your browser.' }
    ],
    relatedIds: ['bibtex-cleaner', 'reference-sorter', 'count-words']
  },
  {
    id: 'reference-sorter',
    slug: 'reference-list-sorter',
    name: 'Reference list sorter',
    audience: 'students',
    audiences: ['students', 'researchers'],
    shortDesc: 'Sort reference lists alphabetically and flag near-duplicates.',
    metaDescription: 'Sort a reference list alphabetically and detect near-duplicate citations locally in your browser.',
    explanation: [
      'Reference list sorter takes a plain-text bibliography, Markdown list, Word document, or .bib file and sorts every entry alphabetically.',
      'It compares normalised tokens (including Unicode and CJK character bigrams) to flag exact and near-duplicate references.',
      'Export the sorted list as .txt or .md.'
    ],
    steps: [
      'Select a .txt, .md, .docx, or .bib file containing your references.',
      'Open Reference list sorter to view the sorted list and duplicate flags.',
      'Click Export to save the sorted bibliography.'
    ],
    faqs: [
      { q: 'How are near-duplicates detected?', a: 'It compares normalised words and CJK character bigrams between entries and flags high-overlap pairs for review.' },
      { q: 'Does it delete near-duplicates automatically?', a: 'Exact duplicates can be removed automatically; near-duplicates are flagged so you decide which to keep.' }
    ],
    relatedIds: ['citation-formatter', 'bibtex-cleaner', 'clean-text']
  },
  {
    id: 'submission-pack',
    slug: 'submission-pack',
    name: 'Submission pack',
    audience: 'students',
    audiences: ['students', 'researchers', 'business'],
    shortDesc: 'Clean text, merge PDFs, and strip metadata into one ZIP.',
    metaDescription: 'Prepare a coursework or journal submission pack by chaining text cleaning, PDF merging, and metadata removal locally.',
    explanation: [
      'Submission pack combines multiple preparation steps in a single panel so you can bundle files for grading or peer review.',
      'Choose which steps to run with checkboxes: clean selected text/Word files, merge selected PDFs, and strip identifying PDF metadata.',
      'Everything is packaged locally into one submission-pack.zip file.'
    ],
    steps: [
      'Select any mix of PDF, TXT, MD, or DOCX files.',
      'Open Submission pack and tick the steps you want to include.',
      'Click Export to download submission-pack.zip.'
    ],
    faqs: [
      { q: 'Can I select both PDFs and text files at once?', a: 'Yes. Submission pack accepts mixed file types and applies each step to its matching files.' },
      { q: 'What is inside the ZIP?', a: 'Cleaned text files, your merged or metadata-stripped PDFs, and a short manifest.txt summary.' }
    ],
    relatedIds: ['remove-pdf-metadata', 'merge-pdfs', 'clean-text']
  },
  {
    id: 'ats-analyzer',
    slug: 'ats-resume-analyzer',
    name: 'ATS resume analyzer',
    audience: 'professionals',
    audiences: ['professionals', 'students', 'business'],
    shortDesc: 'Rule-based resume structure, parseability, and keyword audit.',
    metaDescription: 'Audit resumes for extractable text, contact info, quantified impact, and job-description keyword overlap locally in your browser.',
    explanation: [
      'ATS resume analyzer runs deterministic local checks on plain text, Word (.docx), or PDF resumes without predicting proprietary employer scores.',
      'It verifies extractable text layers, standard section headings, measurable bullet points, and single-column text ordering.',
      'Optionally paste a job description to see matched and missing terms.'
    ],
    steps: [
      'Select a resume (.pdf, .docx, .md, or .txt) or paste resume text directly.',
      'Optionally paste a job description to inspect exact keyword overlap.',
      'Review the checklist and export a Markdown or plain-text audit report.'
    ],
    faqs: [
      { q: 'Does this simulate a specific company ATS?', a: 'No. It performs transparent rule-based structural and keyword checks rather than fabricating vendor scores.' },
      { q: 'Are resumes uploaded to any server?', a: 'No. All parsing and comparison happen locally in your browser tab.' }
    ],
    relatedIds: ['resume-studio', 'cover-letter-studio', 'application-tracker']
  },
  {
    id: 'resume-studio',
    slug: 'resume-cv-studio',
    name: 'Resume / CV studio',
    audience: 'professionals',
    audiences: ['professionals', 'students', 'researchers'],
    shortDesc: 'Build a clean single-column resume or academic CV and export PDF or DOCX.',
    metaDescription: 'Create clean single-column industry resumes and academic CVs with live preview and local PDF or DOCX export.',
    explanation: [
      'Resume / CV studio helps you draft a crisp single-column industry resume or academic CV inside your browser.',
      'Switch between Chronological Resume and Academic CV headings, US Letter or A4 page size, and inspect the live structured sheet.',
      'Export directly as PDF, Word (.docx), or Markdown without external templates or accounts.'
    ],
    steps: [
      'Open Resume / CV studio (with or without a starter file) and fill in your sections.',
      'Select Chronological resume or Academic CV layout and page size.',
      'Review the formatted preview and export as PDF, DOCX, or Markdown.'
    ],
    faqs: [
      { q: 'Which page sizes are supported?', a: 'US Letter and A4 are both supported for PDF and DOCX exports.' },
      { q: 'Why single-column layout?', a: 'Clean single-column documents remain readable for both human reviewers and automated text extractors.' }
    ],
    relatedIds: ['ats-analyzer', 'cover-letter-studio', 'application-tracker']
  },
  {
    id: 'cover-letter-studio',
    slug: 'cover-letter-studio',
    name: 'Cover letter studio',
    audience: 'professionals',
    audiences: ['professionals', 'students', 'business'],
    shortDesc: 'Compose structured cover letters and export clean PDF, DOCX, or TXT.',
    metaDescription: 'Draft concise, academic, or executive cover letters locally and export PDF, DOCX, or plain text.',
    explanation: [
      'Cover letter studio frames your contact header, recipient details, tone, and concrete evidence lines into a structured letter.',
      'Switch cleanly between concise industry, scholarly academic, and executive framing.',
      'Export directly as PDF, DOCX, or plain text.'
    ],
    steps: [
      'Open Cover letter studio and fill in applicant, organization, and role details.',
      'List measurable achievements or evidence lines one per line.',
      'Choose PDF, DOCX, or TXT output and click Export.'
    ],
    faqs: [
      { q: 'Can I load draft bullet points from a file?', a: 'Yes. Select a .txt, .md, or .docx file and clear the Highlights box to import up to 1,200 characters automatically.' },
      { q: 'Is my cover letter saved externally?', a: 'No. Everything executes locally in your browser.' }
    ],
    relatedIds: ['resume-studio', 'ats-analyzer', 'application-tracker']
  },
  {
    id: 'application-tracker',
    slug: 'application-tracker',
    name: 'Application tracker',
    audience: 'professionals',
    audiences: ['professionals', 'students', 'business'],
    shortDesc: 'Track applications locally with status, deadlines, and CSV/JSON export.',
    metaDescription: 'Organize job, fellowship, and grant applications locally in your browser with CSV formula protection and JSON backup.',
    explanation: [
      'Application tracker stores your role pipeline in local browser storage with status tags, deadlines, and notes.',
      'Import existing CSV or JSON lists, update individual statuses, and export spreadsheets safely.',
      'CSV exports neutralize leading formula characters (=, +, -, @) to protect spreadsheet users.'
    ],
    steps: [
      'Open Application tracker and choose Save / update application or Import.',
      'Update organization, role title, status, deadline, and notes.',
      'Export a CSV spreadsheet, JSON backup, or Markdown summary anytime.'
    ],
    faqs: [
      { q: 'Where are tracked applications stored?', a: 'In your browser localStorage on this device only.' },
      { q: 'Can I back up and restore the list?', a: 'Yes. Export JSON or CSV anytime and re-import it later on any device.' }
    ],
    relatedIds: ['ats-analyzer', 'resume-studio', 'cover-letter-studio']
  },
  {
    id: 'academic-formatter',
    slug: 'academic-formatting-studio',
    name: 'Academic formatting studio',
    audience: 'students',
    audiences: ['students', 'researchers', 'writers'],
    shortDesc: 'Format theses, papers & essays with margins, TOC, and page numbering.',
    metaDescription: 'Format theses, dissertations, journal manuscripts, and coursework with configurable margins, Table of Contents, and page numbering locally.',
    explanation: [
      'Academic formatting studio compiles Markdown manuscripts, plain text drafts, or uploaded Word files into structured thesis, journal, or essay layouts.',
      'Choose US Letter or A4 page geometry, thesis-binding (1.5 in left) or standard margins, automatic Table of Contents extraction, and footer page numbering.',
      'Export directly as a paginated PDF, Word (.docx), or clean Markdown file inside your browser.'
    ],
    steps: [
      'Select a manuscript file or paste Markdown text with # headings.',
      'Pick Thesis, Journal, or Essay preset, margins, and line spacing.',
      'Check the compiled outline and export as PDF, DOCX, or Markdown.'
    ],
    faqs: [
      { q: 'How are Table of Contents headings built?', a: 'All #, ##, and ### Markdown headings are numbered sequentially and listed at the front of the document.' },
      { q: 'Are non-Latin scripts supported in DOCX?', a: 'Yes. DOCX and Markdown outputs preserve full UTF-8 Unicode; PDF export uses built-in WinAnsi serif fonts.' }
    ],
    relatedIds: ['research-audit', 'reference-audit', 'submission-pack']
  },
  {
    id: 'reference-audit',
    slug: 'reference-citation-auditor',
    name: 'Citation & reference auditor',
    audience: 'researchers',
    audiences: ['researchers', 'students'],
    shortDesc: 'Cross-check manuscript citations against .bib entries and validate DOIs.',
    metaDescription: 'Find missing citations, uncited bibliography entries, malformed DOIs, and missing BibTeX fields locally in your browser.',
    explanation: [
      'Citation & reference auditor parses inline Markdown (@key) and LaTeX (\\cite{key}) references alongside your .bib bibliography.',
      'It immediately identifies citation keys missing from the bibliography, uncited entries, malformed DOI strings, and missing required BibTeX fields.',
      'Export the full audit summary as Markdown or plain text.'
    ],
    steps: [
      'Select your manuscript and/or .bib file (or paste them into the fields).',
      'Review the pass/check cards for missing keys, uncited entries, and DOI validation.',
      'Download the reference audit report.'
    ],
    faqs: [
      { q: 'Which citation syntaxes are scanned?', a: 'Both Pandoc/Markdown @key citations and LaTeX \\cite{...}, \\citep{...}, and \\citet{...} commands.' },
      { q: 'Does DOI validation contact doi.org?', a: 'No. Strict CSP blocks all network calls; DOI validation checks structural 10.xxxx syntax locally.' }
    ],
    relatedIds: ['bibtex-cleaner', 'citation-formatter', 'research-audit']
  },
  {
    id: 'research-audit',
    slug: 'research-structure-checker',
    name: 'Research structure checker',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'analysts'],
    shortDesc: 'Check abstract length, IMRaD sections, figure/table numbering, and headings.',
    metaDescription: 'Verify manuscript abstract word limits, IMRaD section coverage, Figure/Table numbering continuity, and heading depth locally.',
    explanation: [
      'Research structure checker inspects draft manuscripts (.txt, .md, .docx) for core academic organization prior to peer review.',
      'It measures Abstract word length against a configurable limit, detects IMRaD sections, spots missing numbers in Table/Figure sequences, and flags skipped heading levels.',
      'Export a concise Markdown or text checklist report.'
    ],
    steps: [
      'Select a manuscript file or paste draft text.',
      'Set your target Abstract maximum word limit.',
      'Inspect IMRaD, numbering, and heading continuity cards and export the report.'
    ],
    faqs: [
      { q: 'Does it check Table and Figure numbering order?', a: 'Yes. It scans Table N and Figure/Fig. N references to detect skipped sequence numbers like Table 1 followed by Table 3.' },
      { q: 'Does it modify my manuscript?', a: 'No. Your draft is inspected read-only inside your browser tab.' }
    ],
    relatedIds: ['academic-formatter', 'reference-audit', 'limit-checker']
  },
  {
    id: 'template-studio',
    slug: 'document-template-studio',
    name: 'Template studio',
    audience: 'writers',
    audiences: ['writers', 'researchers', 'students', 'professionals', 'analysts', 'business'],
    shortDesc: 'Generate academic, career, analysis & business docs from versioned blueprints.',
    metaDescription: 'Use versioned, community-extensible document blueprints with schema validation, attribution, and local PDF/DOCX/Markdown/JSON export.',
    explanation: [
      'Template studio compiles versioned document blueprints covering academic manuscripts, peer-review rebuttals, career onboarding briefs, data analysis memos, and executive briefs.',
      'Override any field locally, inspect attribution and license metadata, or import custom .template.json blueprints into local browser storage.',
      'Export finished outputs directly as PDF, Word (.docx), Markdown, or portable .template.json blueprints.'
    ],
    steps: [
      'Choose a built-in blueprint (or import a custom .template.json blueprint).',
      'Customize title, author, summary, or body overrides cleanly.',
      'Review the formatted document sheet and export PDF, DOCX, MD, or JSON.'
    ],
    faqs: [
      { q: 'Can contributors share custom blueprints?', a: 'Yes. Every blueprint follows versioned JSON schema v1.0.0 with author and license attribution and validates safely on import.' },
      { q: 'Are custom templates saved across sessions?', a: 'Yes. Imported blueprints persist in browser localStorage on your device only.' }
    ],
    relatedIds: ['academic-formatter', 'resume-studio', 'cover-letter-studio']
  },
  {
    id: 'bibliography-converter',
    slug: 'bibliography-converter',
    name: 'Bibliography format converter',
    audience: 'researchers',
    audiences: ['researchers', 'students'],
    shortDesc: 'Convert between BibTeX, RIS, and CSL-JSON formats locally.',
    metaDescription: 'Convert bibliography files between BibTeX, RIS, and CSL-JSON formats with metadata preservation and loss reporting.',
    explanation: [
      'Bibliography format converter transforms reference lists between BibTeX (.bib), RIS (.ris), and CSL-JSON (.json) formats.',
      'All parsing and conversion happens locally in your browser with no network requests.',
      'The tool reports which fields cannot be represented in the target format so you can review potential metadata loss.',
      'Supports batch conversion of multiple records and handles Unicode, accented names, and non-English titles.'
    ],
    steps: [
      'Select a .bib, .ris, or .json file (or paste bibliography data directly).',
      'Choose the input format and desired output format.',
      'Enable conversion loss reporting to see which fields may not transfer.',
      'Review the preview and click Export to download the converted file.'
    ],
    faqs: [
      { q: 'Which conversion directions are supported?', a: 'All six: BibTeX→RIS, BibTeX→CSL-JSON, RIS→BibTeX, RIS→CSL-JSON, CSL-JSON→BibTeX, CSL-JSON→RIS.' },
      { q: 'Is metadata preserved during conversion?', a: 'Common fields (authors, title, journal, year, DOI, etc.) are preserved. Format-specific fields are reported as conversion warnings.' },
      { q: 'Does it require an internet connection?', a: 'No. All parsing and conversion happen locally in your browser.' }
    ],
    relatedIds: ['bibtex-cleaner', 'citation-formatter', 'reference-sorter']
  },
  {
    id: 'latex-table-generator',
    slug: 'latex-table-generator',
    name: 'LaTeX Table Generator',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers', 'analysts'],
    shortDesc: 'Generate LaTeX tables from CSV, TSV, or Markdown',
    metaDescription: 'Create LaTeX tables from CSV, TSV, or Markdown input with configurable alignment, captions, and booktabs support.',
    explanation: [
      'LaTeX Table Generator converts tabular data from CSV, TSV, or Markdown into publication-ready LaTeX code.',
      'It auto-detects delimiters (comma, tab, semicolon, pipe) or lets you specify one manually.',
      'Headers are detected from the first row, and LaTeX special characters are escaped automatically.',
      'Optional features include captions, labels for cross-references, custom column alignment, and booktabs-style output.'
    ],
    steps: [
      'Paste tabular data or select a CSV/TSV/Markdown file.',
      'Choose input format and delimiter (or auto-detect).',
      'Configure headers, alignment, caption, and label as needed.',
      'Enable booktabs style for professional output (requires \\usepackage{booktabs}).',
      'Copy or download the generated .tex file.'
    ],
    faqs: [
      { q: 'Which input formats are supported?', a: 'CSV, TSV, and Markdown pipe tables. Delimiter detection works automatically for CSV/TSV.' },
      { q: 'Does it handle quoted fields and commas inside cells?', a: 'Yes. Standard CSV quoting with double quotes is supported.' },
      { q: 'What if my table has uneven row lengths?', a: 'Columns are padded automatically to match the widest row.' },
      { q: 'Does it require the booktabs package?', a: 'Only if you enable booktabs style. Standard LaTeX output works without extra packages.' },
      { q: 'Are files uploaded anywhere?', a: 'No. All processing happens locally in your browser.' }
    ],
    relatedIds: ['latex-escaper', 'academic-formatter', 'citation-formatter']
  },
  {
    id: 'latex-escaper',
    slug: 'latex-escaper',
    name: 'LaTeX Escaper',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers', 'analysts'],
    shortDesc: 'Escape or unescape text for LaTeX',
    metaDescription: 'Convert plain text to LaTeX-safe text by escaping reserved characters, or reverse LaTeX escapes where safe.',
    explanation: [
      'LaTeX Escaper protects your text from being interpreted as LaTeX commands by escaping reserved characters.',
      'It handles all 11 standard LaTeX special characters: backslash, tilde, caret, underscore, ampersand, percent, dollar, hash, braces, and double quotes.',
      'An optional "preserve existing" mode avoids double-escaping sequences like \\_ or \\& that are already safe.',
      'A reversible unescape mode converts common LaTeX escape sequences back to plain text where unambiguous.',
      'Non-ASCII Unicode can optionally be converted to \\char"XXXX notation.'
    ],
    steps: [
      'Paste text or select a .txt/.md/.tex file.',
      'Choose Escape (text → LaTeX) or Unescape (LaTeX → text).',
      'Enable "Preserve already-escaped" to avoid double-escaping.',
      'Optionally escape non-ASCII characters as \\char"XXXX.',
      'Copy or download the result as .txt or .tex.'
    ],
    faqs: [
      { q: 'Which characters are escaped?', a: '\\ ~ ^ _ & % $ # { } " — all 11 LaTeX reserved characters.' },
      { q: 'Can it unescape arbitrary LaTeX?', a: 'No. Only common escape sequences (\\_, \\&, \\%, etc.) are reversed. Full LaTeX parsing is not supported.' },
      { q: 'What does "preserve already-escaped" do?', a: 'It detects sequences like \\_ and leaves them alone instead of turning them into \\textbackslash{}\\_.' },
      { q: 'Are files uploaded?', a: 'No. All processing is local in your browser.' }
    ],
    relatedIds: ['latex-table-generator', 'academic-formatter', 'citation-formatter']
  },
  {
    id: 'acronym-auditor',
    slug: 'acronym-auditor',
    name: 'Acronym Auditor',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers', 'analysts'],
    shortDesc: 'Audit manuscript for undefined, unused, or inconsistent acronyms',
    metaDescription: 'Scan manuscripts for undefined acronyms, unused definitions, redefinitions, inconsistent capitalization, and plural forms.',
    explanation: [
      'Acronym Auditor scans your manuscript for acronym-like patterns (2+ uppercase letters) and checks their usage.',
      'It detects acronyms used without a prior parenthetical definition (e.g., "photocatalytic water splitting (PWS)").',
      'It finds acronyms that are defined but never used again, definitions that appear after first use, and conflicting redefinitions.',
      'Optional checks flag inconsistent capitalization across definitions and inconsistent plural forms.',
      'Common false positives (units, chemical symbols, well-known abbreviations) are filtered automatically, and you can add custom ignore lists.',
      'Results include acronym, first occurrence, definition, issue type, severity, and suggested action.'
    ],
    steps: [
      'Paste manuscript text or select .txt/.md/.docx files.',
      'Optionally add acronyms to ignore (comma-separated).',
      'Enable plural and case consistency checks as desired.',
      'Run the audit and review findings grouped by severity (errors, warnings, suggestions).',
      'Export the report as plain text, Markdown, or JSON.'
    ],
    faqs: [
      { q: 'Does it modify my manuscript?', a: 'No. It only analyzes and reports findings. Your text is never altered.' },
      { q: 'How does it detect definitions?', a: 'It looks for parenthetical patterns like "Full Name (ACRONYM)" or "ACRONYM (Full Name)".' },
      { q: 'What counts as an acronym?', a: 'Words of 2–10 uppercase letters (A–Z, 0–9), excluding common false positives like units, chemical symbols, and well-known abbreviations.' },
      { q: 'Can I ignore specific acronyms?', a: 'Yes. Use the ignore list to add project-specific acronyms like your institution name or domain-specific terms.' },
      { q: 'Are files uploaded?', a: 'No. All processing happens locally in your browser.' }
    ],
    relatedIds: ['latex-escaper', 'latex-table-generator', 'academic-formatter', 'research-audit']
  },
  {
    id: 'pass-forge',
    slug: 'pass-forge',
    name: 'Password Generator',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'business', 'writers', 'students'],
    shortDesc: 'Generate random passwords locally with the Web Crypto API.',
    metaDescription: 'Generate cryptographically random passwords in your browser using crypto.getRandomValues() with unbiased sampling and zero storage.',
    explanation: [
      'Uses crypto.getRandomValues() with rejection sampling so every character in the selected pool has equal probability.',
      'Supports configurable length (8–128), batch count (1–25), character classes, ambiguous-character filtering, custom symbols, and excluded characters.',
      'Generated passwords stay in memory inside your browser tab and are never logged or saved to localStorage or IndexedDB.'
    ],
    steps: [
      'Choose desired password length and quantity.',
      'Toggle lowercase, uppercase, numbers, symbols, and optional exclusions.',
      'Copy individual passwords, copy the list, regenerate, or clear.'
    ],
    faqs: [
      { q: 'Are generated passwords saved anywhere?', a: 'No. Passwords are generated in memory only and never persisted to storage or sent over the network.' },
      { q: 'How is randomness generated?', a: 'It uses the browser Web Crypto API (crypto.getRandomValues()) with rejection sampling to eliminate modulo bias.' }
    ],
    relatedIds: ['uuid-gen', 'hash-gen', 'redact-helper']
  },
  {
    id: 'hash-gen',
    slug: 'hash-gen',
    name: 'Hash Generator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'researchers', 'business'],
    shortDesc: 'Compute SHA-1, SHA-256, SHA-384, and SHA-512 digests locally.',
    metaDescription: 'Compute SHA-1, SHA-256, SHA-384, and SHA-512 cryptographic digests for text or local files up to 50 MB using Web Crypto.',
    explanation: [
      'Uses native crypto.subtle.digest() in your browser without uploading files or sending text to any server.',
      'Supports SHA-256, SHA-384, SHA-512, and legacy SHA-1 (clearly labeled as unsuitable for security-sensitive integrity checks).',
      'Checksums verify file equality against a trusted digest; a hash alone does not prove authenticity.'
    ],
    steps: [
      'Select a hash algorithm (SHA-256 recommended).',
      'Paste text or select a local file up to 50 MB.',
      'Copy the hexadecimal digest or clear the workspace.'
    ],
    faqs: [
      { q: 'Is SHA-1 safe for security verification?', a: 'No. SHA-1 is provided only for legacy compatibility and is unsuitable for security-sensitive integrity verification.' },
      { q: 'Should I use this to hash user passwords?', a: 'No. Fast SHA digests are general-purpose checksums, not password-hashing KDFs.' }
    ],
    relatedIds: ['pass-forge', 'uuid-gen', 'redact-helper']
  },
  {
    id: 'uuid-gen',
    slug: 'uuid-gen',
    name: 'UUID Generator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'researchers', 'business'],
    shortDesc: 'Generate batches of random UUID v4 identifiers locally.',
    metaDescription: 'Generate RFC 4122 UUID v4 identifiers locally in your browser using crypto.randomUUID() or crypto.getRandomValues().',
    explanation: [
      'Uses crypto.randomUUID() (or crypto.getRandomValues() with RFC 4122 version 4 and variant bits) without Math.random().',
      'Supports batches of 1–100 UUIDs, uppercase/lowercase formatting, and optional hyphens.',
      'UUID v4 relies on 122 random bits; collisions are statistically negligible but never mathematically guaranteed impossible.'
    ],
    steps: [
      'Set the batch size (1–100) and formatting options.',
      'Copy individual UUIDs, copy all, or regenerate.'
    ],
    faqs: [
      { q: 'Are UUIDs guaranteed globally unique?', a: 'UUID v4 uses 122 random bits, making collisions extraordinarily unlikely, though not mathematically guaranteed across all systems.' }
    ],
    relatedIds: ['pass-forge', 'hash-gen', 'lorem-gen']
  },
  {
    id: 'lorem-gen',
    slug: 'lorem-gen',
    name: 'Placeholder Text',
    audience: 'writers',
    audiences: ['writers', 'students', 'professionals', 'business'],
    shortDesc: 'Generate placeholder paragraphs, sentences, or words offline.',
    metaDescription: 'Generate clean placeholder paragraphs, sentences, or words locally for layout and document drafts without external requests.',
    explanation: [
      'Generates bounded batches of paragraphs (1–50), sentences (1–200), or words (1–2000) locally.',
      'Supports starting with the standard "Lorem ipsum dolor sit amet..." opening or a randomized opening.'
    ],
    steps: [
      'Choose paragraphs, sentences, or words and set the quantity.',
      'Toggle the classic starting phrase if desired, then copy, regenerate, or clear.'
    ],
    faqs: [
      { q: 'Does this work offline?', a: 'Yes. All placeholder text is generated locally in your browser.' }
    ],
    relatedIds: ['count-words', 'clean-text', 'template-studio']
  },
  {
    id: 'case-convert',
    slug: 'case-convert',
    name: 'Case Converter',
    audience: 'writers',
    audiences: ['writers', 'students', 'professionals', 'analysts'],
    shortDesc: 'Convert text between UPPERCASE, lowercase, Title Case, camelCase, snake_case, and more.',
    metaDescription: 'Convert pasted text or local documents between letter cases and programming naming conventions locally in your browser.',
    explanation: [
      'Supports nine case modes: UPPERCASE, lowercase, Title Case, Sentence case, camelCase, PascalCase, snake_case, kebab-case, and CONSTANT_CASE.',
      'Uses Unicode-aware word tokenization so accented characters, combining marks, and non-Latin scripts are preserved safely without corruption.',
      'Extracts plain text from .docx files and exports .txt output; original DOCX styling and layout are not preserved.'
    ],
    steps: [
      'Paste text or upload a .txt, .md, or .docx file.',
      'Select the target case mode.',
      'Inspect the converted preview, copy the result, or download as a .txt file.'
    ],
    faqs: [
      { q: 'Does Title Case handle every language perfectly?', a: 'Title Case follows standard English-style minor-word rules and Unicode word boundaries; specialized linguistic rules for every language are not claimed.' },
      { q: 'Is DOCX formatting preserved?', a: 'No. Case Converter extracts plain text from .docx files and exports a plain .txt file without original fonts, styles, or layout.' }
    ],
    relatedIds: ['clean-text', 'line-tools', 'count-words']
  },
  {
    id: 'line-tools',
    slug: 'line-tools',
    name: 'Line Tools',
    audience: 'writers',
    audiences: ['writers', 'analysts', 'researchers', 'professionals'],
    shortDesc: 'Trim, deduplicate, sort, reverse, number, filter, or wrap lines of text.',
    metaDescription: 'Clean, sort, deduplicate, number, filter, and wrap lines of text locally in your browser without uploading files.',
    explanation: [
      'Normalizes CRLF and LF line endings cleanly and lets you compose trimming, blank-line removal, deduplication, sorting, reversing, line numbering, prefix/suffix wrapping, and substring filtering.',
      'Deduplication supports both case-sensitive and case-insensitive matching while preserving the first occurrence order.',
      'Extracts plain text from .docx files, shows before-and-after line counts, and downloads the processed lines as .txt (DOCX formatting is not preserved).'
    ],
    steps: [
      'Paste lines or load a .txt, .md, .csv, .tsv, or .docx file.',
      'Choose sorting, deduplication, filtering, numbering, or prefix/suffix options.',
      'Review the output lines and copy or download the .txt result.'
    ],
    faqs: [
      { q: 'Are blank lines removed automatically?', a: 'No. Meaningful blank lines are preserved unless you enable the Remove blank lines option.' },
      { q: 'Is DOCX formatting preserved?', a: 'No. Line Tools extracts plain text from .docx files and exports plain .txt lines without original document formatting.' }
    ],
    relatedIds: ['case-convert', 'reference-sorter', 'clean-text']
  },
  {
    id: 'md-preview',
    slug: 'md-preview',
    name: 'Markdown Preview',
    audience: 'writers',
    audiences: ['writers', 'students', 'researchers', 'professionals'],
    shortDesc: 'Render Markdown safely offline with headings, lists, code blocks, links, and tables.',
    metaDescription: 'Preview Markdown documents offline with strict HTML escaping, safe link filtering, and zero network requests.',
    explanation: [
      'Renders headings, paragraphs, line breaks, bold, italic, inline code, fenced code blocks, blockquotes, ordered/unordered lists, horizontal rules, links, and GFM-style tables.',
      'Treats all Markdown input as untrusted: raw HTML tags are escaped, event handlers cannot execute, javascript: links are blocked, and remote images are never fetched.',
      'Exports sanitized HTML locally when needed.'
    ],
    steps: [
      'Paste Markdown or load a .md or .txt file.',
      'Inspect the rendered preview beside the output summary.',
      'Copy or download the sanitized HTML file.'
    ],
    faqs: [
      { q: 'Can embedded HTML or scripts run in the preview?', a: 'No. Raw HTML is escaped as literal text and dangerous link schemes such as javascript: or data: are neutralized.' }
    ],
    relatedIds: ['md-print', 'count-words', 'clean-text']
  },
  {
    id: 'md-print',
    slug: 'md-print',
    name: 'Markdown Print',
    audience: 'writers',
    audiences: ['writers', 'students', 'researchers', 'professionals', 'business'],
    shortDesc: 'Convert Markdown into a self-contained, print-ready offline HTML document.',
    metaDescription: 'Turn Markdown into a clean, print-formatted, self-contained HTML document with embedded print CSS and no external dependencies.',
    explanation: [
      'Generates a standalone HTML document with embedded @page margins, typography, heading page-break guards, code blocks, and styled tables.',
      'Contains zero external fonts, stylesheets, CDNs, or scripts—open the downloaded HTML in any browser and use File -> Print or Save as PDF.',
      'Supports optional page breaks before top-level headings and escapes all untrusted HTML.'
    ],
    steps: [
      'Paste Markdown or upload a .md or .txt file.',
      'Optionally set a document title and toggle page breaks before headings.',
      'Download the self-contained print HTML and open it in your browser print dialog.'
    ],
    faqs: [
      { q: 'Does this upload my Markdown to create a PDF?', a: 'No. It builds a self-contained offline HTML file with print CSS that you can print or save as PDF directly from your browser.' }
    ],
    relatedIds: ['md-preview', 'academic-formatter', 'template-studio']
  },
  {
    id: 'pdf-watermark',
    slug: 'pdf-watermark',
    name: 'Watermark PDF',
    audience: 'professionals',
    audiences: ['professionals', 'researchers', 'writers', 'business'],
    shortDesc: 'Stamp translucent diagonal text across pages.',
    metaDescription: 'Add a customizable translucent diagonal watermark (DRAFT, CONFIDENTIAL, etc.) to PDF pages locally in your browser.',
    explanation: [
      'Watermark PDF applies a text watermark at a configurable angle, opacity, font size, and color to selected pages of a PDF.',
      'All processing happens locally—your document never leaves your browser. The watermark is drawn on top of existing page content without re-encoding images or fonts.',
      'You can target all pages or specify a page range (e.g., 1-3, 5).'
    ],
    steps: [
      'Add a PDF file to the workspace.',
      'Open Watermark PDF and enter the watermark text (e.g., DRAFT, CONFIDENTIAL).',
      'Adjust opacity, font size, rotation, color, and page range as needed.',
      'Click Export to download the watermarked PDF.'
    ],
    faqs: [
      { q: 'Does the watermark affect the original PDF content?', a: 'No. The watermark is layered on top of each page. Text, images, and vector content remain unchanged.' },
      { q: 'Can I watermark only specific pages?', a: 'Yes. Disable "Apply to all pages" and enter a page range like 1-3, 5.' }
    ],
    relatedIds: ['remove-pdf-metadata', 'merge-pdfs', 'extract-pages']
  },
  {
    id: 'json-format',
    slug: 'json-format',
    name: 'JSON Formatter & Validator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'researchers'],
    shortDesc: 'Pretty-print, minify, and validate JSON locally without altering values.',
    metaDescription: 'Format, minify, and validate JSON syntax locally in your browser with line/column error reporting and zero uploads.',
    explanation: [
      'Formats JSON using 2 spaces, 4 spaces, or tabs, minifies to compact JSON, or validates syntax without silently repairing malformed input.',
      'Preserves all valid JSON types (objects, arrays, strings, numbers, booleans, null, Unicode, and escape sequences).',
      'Reports approximate error position, line, and column when invalid JSON is supplied.'
    ],
    steps: [
      'Paste JSON or load a .json or .txt file.',
      'Choose Pretty-print, Minify, or Validate only and select indentation.',
      'Inspect the output, copy it, or download formatted.json.'
    ],
    faqs: [
      { q: 'Does it automatically fix trailing commas or missing quotes?', a: 'No. Invalid JSON is rejected with an error location so data is never silently altered.' }
    ],
    relatedIds: ['csv-json', 'base64-tool', 'text-diff']
  },
  {
    id: 'csv-json',
    slug: 'csv-json',
    name: 'CSV <-> JSON Converter',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'researchers', 'business'],
    shortDesc: 'Convert RFC-4180 CSV/TSV to JSON and JSON arrays to CSV locally.',
    metaDescription: 'Convert between CSV/TSV and JSON locally with support for quoted delimiters, embedded newlines, duplicate headers, and custom delimiters.',
    explanation: [
      'Uses a strict state-machine CSV parser that handles quoted fields, doubled quotes, embedded newlines, and comma, semicolon, tab, or pipe delimiters.',
      'Supports header-row mode (disambiguating duplicate headers so values are never overwritten) and headerless mode (column1, column2, ...).',
      'When converting JSON to CSV, requires a JSON array of objects and serializes nested objects/arrays via JSON.stringify().'
    ],
    steps: [
      'Select CSV -> JSON or JSON -> CSV and choose the delimiter.',
      'Paste data or upload a .csv, .tsv, .json, or .txt file.',
      'Review the converted output and copy or download the result.'
    ],
    faqs: [
      { q: 'How are nested objects or arrays in JSON handled?', a: 'Nested objects and arrays are serialized as JSON strings inside the corresponding CSV cell.' }
    ],
    relatedIds: ['json-format', 'application-tracker', 'latex-table-generator']
  },
  {
    id: 'base64-tool',
    slug: 'base64-tool',
    name: 'Base64 Encoder / Decoder',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'business'],
    shortDesc: 'Encode UTF-8 text to Base64 or decode Base64 back to text locally.',
    metaDescription: 'Encode and decode UTF-8 and Unicode text to and from Base64 locally in your browser using TextEncoder and TextDecoder.',
    explanation: [
      'Uses TextEncoder, TextDecoder, and Uint8Array for full Unicode, emoji, and multi-language safety without raw btoa()/atob() Unicode errors.',
      'Validates Base64 syntax and padding separately from UTF-8 byte decoding.',
      'Base64 is an encoding format, not encryption.'
    ],
    steps: [
      'Choose Text -> Base64 or Base64 -> Text.',
      'Paste text/Base64 or select a local file.',
      'Copy the encoded/decoded output or download as a .txt file.'
    ],
    faqs: [
      { q: 'Does Base64 encrypt or protect sensitive data?', a: 'No. Base64 is an encoding format, not encryption; anyone can decode it.' }
    ],
    relatedIds: ['hash-gen', 'json-format', 'pass-forge']
  },
  {
    id: 'time-epoch',
    slug: 'time-epoch',
    name: 'Unix Timestamp Converter',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'researchers'],
    shortDesc: 'Convert Unix seconds/milliseconds and ISO 8601 dates between UTC and local time.',
    metaDescription: 'Convert Unix timestamps (seconds or milliseconds) and ISO 8601 dates locally with explicit UTC and browser-local timezone output.',
    explanation: [
      'Requires explicit selection of seconds or milliseconds rather than guessing ambiguous timestamps.',
      'Supports zero, negative timestamps, dates before 1970, leap days, and fractional seconds (rounded to nearest millisecond).',
      'Displays ISO 8601 UTC, RFC UTC string, and your browser local timezone.'
    ],
    steps: [
      'Choose Unix timestamp -> Date, Date / ISO 8601 -> Unix timestamp, or Current timestamp.',
      'Select seconds or milliseconds when converting a Unix timestamp.',
      'Copy individual ISO, seconds, or millisecond values or download the report.'
    ],
    faqs: [
      { q: 'How are fractional seconds handled?', a: 'In seconds mode, fractional seconds are multiplied by 1000 and rounded to the nearest millisecond.' }
    ],
    relatedIds: ['json-format', 'csv-json', 'uuid-gen']
  },
  {
    id: 'yaml-json',
    slug: 'yaml-json',
    name: 'YAML <-> JSON Converter',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'researchers'],
    shortDesc: 'Convert a safe YAML 1.2 subset to JSON and JSON to YAML locally.',
    metaDescription: 'Convert between YAML and JSON locally in your browser with prototype-pollution protection and explicit rejection of unsupported YAML tags or aliases.',
    explanation: [
      'Supports a safe YAML 1.2 Core-Schema subset: block mappings, sequences, flow collections, quoted/multiline (| and >) strings, numbers, booleans, and null.',
      'Protects against prototype pollution (__proto__, constructor, prototype) and never executes YAML tags or custom constructors.',
      'Explicitly rejects unsupported constructs (anchors &, aliases *, merge keys <<, custom tags !, tab indentation, and multi-document --- streams) instead of silently corrupting data.'
    ],
    steps: [
      'Select YAML -> JSON or JSON -> YAML.',
      'Paste YAML/JSON or upload a .yaml, .yml, .json, or .txt file.',
      'Inspect the converted output, copy it, or download the result.'
    ],
    faqs: [
      { q: 'Does this support the entire YAML 1.2 specification?', a: 'No. It supports a safe Core-Schema subset and explicitly rejects anchors, aliases, merge keys, custom tags, and multi-document streams.' }
    ],
    relatedIds: ['json-format', 'csv-json', 'text-diff']
  },
  {
    id: 'url-parser',
    slug: 'url-parser',
    name: 'URL Parser',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'researchers'],
    shortDesc: 'Inspect URL components and duplicate query parameters or encode/decode URLs locally.',
    metaDescription: 'Parse URLs into protocol, host, path, query parameters, and hash, or encode/decode URL components locally using native URL APIs.',
    explanation: [
      'Uses the native browser URL and URLSearchParams APIs while preserving duplicate query parameter names and their exact order.',
      'Requires an explicit Base URL for relative URLs rather than guessing one, and strips credentials (username and password) from all outputs.',
      'Distinguishes component encoding/decoding (encodeURIComponent/decodeURIComponent) from full-URL encoding/decoding (encodeURI/decodeURI).'
    ],
    steps: [
      'Choose Parse URL or one of the encode/decode modes.',
      'Enter an absolute URL (or a relative URL together with a Base URL).',
      'Inspect structured components and query parameters or copy individual values.'
    ],
    faqs: [
      { q: 'What is the difference between component encoding and full URL encoding?', a: 'Component encoding escapes reserved delimiters like /, ?, &, and = for use inside query values, while full URL encoding preserves URL structure.' }
    ],
    relatedIds: ['json-format', 'base64-tool', 'regex-lab']
  },
  {
    id: 'regex-lab',
    slug: 'regex-lab',
    name: 'Regex Tester',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'researchers'],
    shortDesc: 'Test JavaScript regular expressions, flags, and capture groups locally.',
    metaDescription: 'Test JavaScript RegExp patterns, flags, indices, and named/numbered capture groups locally with zero-length match safety.',
    explanation: [
      'Evaluates all patterns inside an isolated, terminable Web Worker with a 2-second deadline and fails closed if Workers are unavailable.',
      'Safely advances past zero-length matches to prevent infinite loops and caps input at 100,000 characters (5,000 matches).',
      'Warns on nested-quantifier patterns prone to catastrophic backtracking.'
    ],
    steps: [
      'Enter a regular expression pattern and flags.',
      'Paste test text or load a .txt or .md file.',
      'Inspect highlighted matches, indices, and capture groups.'
    ],
    faqs: [
      { q: 'How are expensive or backtracking patterns handled?', a: 'Matching runs inside an isolated Web Worker that is terminated after 2 seconds or on cancellation, and fails closed if Workers are unavailable.' }
    ],
    relatedIds: ['url-parser', 'line-tools', 'clean-text']
  },
  {
    id: 'jwt-decode',
    slug: 'jwt-decode',
    name: 'JWT Decoder',
    audience: 'professionals',
    audiences: ['professionals', 'analysts'],
    shortDesc: 'Decode JWT headers and payload claims locally without verifying signatures.',
    metaDescription: 'Inspect JSON Web Token headers, payloads, and standard timestamp claims locally in transient memory without network requests or signature verification.',
    explanation: [
      'Decoding is not signature verification. This tool does not establish that a token is authentic, valid, or trustworthy.',
      'Decodes Base64URL segments with UTF-8 validation and formats standard claims (iss, sub, aud, exp, nbf, iat, jti) against your local clock.',
      'Keeps token contents in transient memory only—never persisted to storage, never logged, and never sent over the network.'
    ],
    steps: [
      'Paste a three-segment JWT (header.payload.signature).',
      'Inspect the decoded header, payload, and timestamp claim checks.',
      'Click Clear when finished; avoid pasting production credentials in shared environments.'
    ],
    faqs: [
      { q: 'Does decoding a JWT prove it is valid or authentic?', a: 'No. Decoding only reads Base64URL-encoded JSON; it does not verify cryptographic signatures or trust.' }
    ],
    relatedIds: ['base64-tool', 'hash-gen', 'json-format']
  },
  {
    id: 'duplicate-citation-finder',
    slug: 'duplicate-citation-finder',
    name: 'Duplicate Citation Finder',
    audience: 'researchers',
    audiences: ['researchers', 'students'],
    shortDesc: 'Find duplicate citation entries and conflicting keys in BibTeX or reference lists',
    metaDescription: 'Detect duplicate BibTeX entries by DOI or normalized title/author/year, report conflicting citation keys, and flag page range issues locally.',
    explanation: [
      'Duplicate Citation Finder parses your .bib files or pasted references and identifies entries that share the same DOI or have the same normalized title, first author, and year.',
      'It also reports case-insensitive key conflicts and suspiciously similar keys (e.g., smith2024 vs smith2024a) that may indicate duplicate entries with typos.',
      'Page range warnings flag reversed ranges (start > end) and ambiguous shorthand notation.',
      'All analysis happens locally in your browser with no network requests.'
    ],
    steps: [
      'Select one or more .bib files, or paste BibTeX entries directly.',
      'Choose which detection methods to enable (DOI, title/author/year, key conflicts, page ranges).',
      'Review the duplicate groups, key conflicts, and page range warnings.',
      'Export the detailed report as a text file.'
    ],
    faqs: [
      { q: 'How are duplicates detected?', a: 'Entries with the same DOI or the same normalized title, first author, and year are treated as duplicates.' },
      { q: 'Does it modify my .bib file?', a: 'No. It only analyzes and reports findings. Your original file is never altered.' },
      { q: 'Can it detect near-duplicates with different DOIs?', a: 'Yes, by matching normalized titles with the same first author and year.' }
    ],
    relatedIds: ['bibtex-cleaner', 'citation-formatter', 'reference-sorter']
  },
  {
    id: 'title-case-brace-fixer',
    slug: 'title-case-brace-fixer',
    name: 'Title Case & Brace Fixer',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers'],
    shortDesc: 'Fix title casing and protect brace-wrapped terms in BibTeX titles',
    metaDescription: 'Apply sentence case or Title Case to BibTeX titles while preserving brace-wrapped terms (e.g., {NASA}) and LaTeX commands locally.',
    explanation: [
      'Title Case & Brace Fixer processes BibTeX title fields (title, booktitle, journal) to apply consistent casing.',
      'It offers multiple modes: Sentence case (first word capitalized), Title Case (major words capitalized), lowercase, UPPERCASE, or no change (validation only).',
      'Brace-wrapped terms like {NASA}, {XPS}, {SnO2} and LaTeX commands like \\emph{}, \\textbf{}, \\url{} are preserved unchanged.',
      'Optionally fixes unbalanced braces and reports all changes in detail.',
      'All processing happens locally in your browser.'
    ],
    steps: [
      'Select a .bib file or paste BibTeX entries.',
      'Choose the casing mode and protection options.',
      'Review the reported changes and brace warnings.',
      'Export the fixed .bib file and detailed report.'
    ],
    faqs: [
      { q: 'Does it handle LaTeX commands correctly?', a: 'Yes, common LaTeX commands like \\emph{}, \\textbf{}, \\url{} are detected and preserved.' },
      { q: 'Can it fix unbalanced braces?', a: 'Optionally, yes. It can attempt to balance mismatched braces in titles.' },
      { q: 'Does it support Title Case for non-English titles?', a: 'Title Case follows English-style minor-word rules and Unicode word boundaries.' }
    ],
    relatedIds: ['bibtex-cleaner', 'latex-escaper', 'citation-formatter']
  },
  {
    id: 'page-range-fixer',
    slug: 'page-range-fixer',
    name: 'Page Range & En-Dash Fixer',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers'],
    shortDesc: 'Normalize page ranges, convert hyphens to en-dashes, expand shorthand, and fix reversed ranges',
    metaDescription: 'Normalize BibTeX page ranges locally: convert hyphens to en-dashes (--), expand shorthand (112-8 → 112--118), flag reversed ranges.',
    explanation: [
      'Page Range & En-Dash Fixer processes the pages field in BibTeX entries to standardize page range formatting.',
      'It converts hyphens to en-dashes (--), expands shorthand ranges (e.g., 112-8 becomes 112--118), and handles multiple ranges separated by commas.',
      'Article numbers and eLocators (e.g., e12345, 12345) are preserved automatically.',
      'Reversed ranges (start > end) are flagged with warnings but kept in original order.',
      'All processing happens locally in your browser.'
    ],
    steps: [
      'Select a .bib file or paste BibTeX entries.',
      'Enable the normalization options you want (hyphens to en-dashes, shorthand expansion, etc.).',
      'Review the fixed ranges and any warnings.',
      'Export the corrected .bib file and report.'
    ],
    faqs: [
      { q: 'Does it modify article numbers like e12345?', a: 'No. Article numbers and eLocators are detected and preserved unchanged.' },
      { q: 'Can it fix ranges in other fields besides pages?', a: 'Yes, it also checks other fields for page range patterns.' },
      { q: 'How are reversed ranges handled?', a: 'They are flagged with a warning but kept in their original order.' }
    ],
    relatedIds: ['bibtex-cleaner', 'title-case-brace-fixer', 'citation-formatter']
  },
  {
    id: 'credit-author-generator',
    slug: 'credit-author-generator',
    name: 'CRediT Author Contribution Generator',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers'],
    shortDesc: 'Generate CRediT author contribution tables and statements for manuscripts',
    metaDescription: 'Create CRediT (Contributor Roles Taxonomy) author contribution statements and tables locally with 14 standard roles.',
    explanation: [
      'CRediT Author Contribution Generator helps you create standardized author contribution statements using the NISO CRediT taxonomy.',
      'It supports all 14 CRediT roles: Conceptualization, Methodology, Software, Validation, Formal Analysis, Investigation, Resources, Data Curation, Writing – Original Draft, Writing – Review & Editing, Visualization, Supervision, Project Administration, and Funding Acquisition.',
      'You can specify author names and their roles, or start with placeholder authors.',
      'Output formats include a human-readable statement, a TSV table for spreadsheets, structured JSON, or all formats combined.',
      'All generation happens locally in your browser.'
    ],
    steps: [
      'Set the number of authors.',
      'Choose the output format (Statement, Table, JSON, or All).',
      'Optionally paste author data as JSON with names and roles.',
      'Generate and export the CRediT contributions.'
    ],
    faqs: [
      { q: 'What are the 14 CRediT roles?', a: 'Conceptualization, Methodology, Software, Validation, Formal Analysis, Investigation, Resources, Data Curation, Writing – Original Draft, Writing – Review & Editing, Visualization, Supervision, Project Administration, Funding Acquisition.' },
      { q: 'Can I import author data from a file?', a: 'Yes, you can paste JSON array data with author names and role arrays.' },
      { q: 'Is the output compatible with journal submission systems?', a: 'The TSV and JSON outputs are structured for easy integration; the statement format follows standard CRediT conventions.' }
    ],
    relatedIds: ['author-affiliation-formatter', 'template-studio', 'academic-formatter']
  },
  {
    id: 'author-affiliation-formatter',
    slug: 'author-affiliation-formatter',
    name: 'Author & Affiliation Formatter',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers', 'professionals'],
    shortDesc: 'Format author lists with affiliations, emails, ORCIDs, and contribution markers for manuscripts',
    metaDescription: 'Format author lists for manuscripts with multiple output styles (Standard, Grouped, Numbered, LaTeX, APA, JSON) including affiliations, emails, ORCIDs, and contribution markers.',
    explanation: [
      'Author & Affiliation Formatter helps you prepare properly formatted author lists for manuscript submissions.',
      'It supports parsing author lines with superscript affiliations, emails, ORCIDs, and contribution markers († for equal contribution, * for corresponding author).',
      'Output styles include: Standard (Name^1, Name^2...), Grouped by affiliation, Numbered list, LaTeX \\author/\\affil format, APA style, and structured JSON.',
      'Affiliations are automatically numbered and listed at the end.',
      'All formatting happens locally in your browser.'
    ],
    steps: [
      'Paste author list (one per line) with affiliation markers like Name^1 or Name[1,2].',
      'Add affiliation lines starting with ^1, ^2, etc.',
      'Choose output style and options (emails, ORCIDs, contribution markers).',
      'Export the formatted author list.'
    ],
    faqs: [
      { q: 'What input formats are supported?', a: 'Plain text (one author per line with ^1, [1,2] markers), or JSON array with structured author data.' },
      { q: 'Can it handle corresponding author and equal contribution markers?', a: 'Yes, use * or ✉ for corresponding author, † or ‡ for equal contribution.' },
      { q: 'Does it generate LaTeX-compatible output?', a: 'Yes, the LaTeX output style produces \\author{} and \\affil[] commands ready for LaTeX documents.' }
    ],
    relatedIds: ['credit-author-generator', 'academic-formatter', 'template-studio']
  },
  {
    id: 'double-blind-anonymizer',
    slug: 'double-blind-anonymizer',
    name: 'Double-Blind Manuscript Anonymizer',
    audience: 'researchers',
    audiences: ['researchers', 'students', 'writers'],
    shortDesc: 'Anonymize manuscripts for double-blind peer review by masking author names, affiliations, emails, and other identifying information',
    metaDescription: 'Automatically mask author names, affiliations, emails, ORCIDs, URLs, DOIs, grant numbers, addresses, and phone numbers in manuscripts for double-blind peer review.',
    explanation: [
      'Double-Blind Manuscript Anonymizer helps prepare manuscripts for double-blind peer review by automatically masking identifying information.',
      'It uses pattern matching to detect and mask: author-like names, email addresses, ORCID IDs, URLs, DOIs, grant/funding numbers, institutional affiliations, street addresses, and phone numbers.',
      'Optionally removes the Acknowledgments/Funding section entirely.',
      'Supports custom regex patterns for project-specific identifiers.',
      'Always manually review the anonymized output—pattern matching cannot detect contextual clues like self-citations or unique methodology descriptions.',
      'All processing happens locally in your browser; no content leaves your device.'
    ],
    steps: [
      'Paste manuscript text or select .txt/.md/.tex files.',
      'Enable the masking categories you need (names, emails, affiliations, etc.).',
      'Optionally add custom regex patterns for project-specific identifiers.',
      'Review the anonymized preview and export the masked manuscript and report.'
    ],
    faqs: [
      { q: 'Does this guarantee complete anonymity?', a: 'No. Pattern matching only detects structured identifiers. Contextual clues like self-citations, unique datasets, or distinctive methodology may still reveal authorship. Always manually review.' },
      { q: 'Can I add custom patterns?', a: 'Yes, add custom regex patterns (one per line) to mask project-specific identifiers.' },
      { q: 'Does it process PDF files?', a: 'No. It processes plain text, Markdown, and LaTeX source files. For PDFs, extract text first using PDF to text tool.' }
    ],
    relatedIds: ['redact-helper', 'remove-pdf-metadata', 'academic-formatter']
  },
  {
    id: 'photo-studio',
    slug: 'photo-studio',
    name: 'Adjust Photo',
    audience: 'writers',
    audiences: ['writers', 'professionals', 'business'],
    shortDesc: 'Adjust exposure, contrast, saturation, and orientation locally in your browser',
    metaDescription: 'Adjust photo brightness, contrast, saturation, rotation, and flip locally in your browser with zero uploads.',
    explanation: [
      'Adjust Photo lets you fine-tune brightness, contrast, and saturation, rotate in 90-degree increments, or flip horizontally/vertically.',
      'All pixel processing runs locally using HTML5 Canvas—your photos never leave your device.'
    ],
    steps: [
      'Select a PNG, JPEG, or WebP image.',
      'Set brightness, contrast, saturation, rotation, flip, and target format.',
      'Preview and download the adjusted image.'
    ],
    faqs: [
      { q: 'Are my photos uploaded?', a: 'No. All image decoding, pixel adjustments, and encoding happen locally in your browser.' }
    ],
    relatedIds: ['img-resize', 'img-crop', 'img-convert']
  },
  {
    id: 'img-resize',
    slug: 'img-resize',
    name: 'Resize Image',
    audience: 'writers',
    audiences: ['writers', 'professionals', 'business'],
    shortDesc: 'Scale images to exact pixel dimensions with optional aspect-ratio lock',
    metaDescription: 'Resize PNG, JPEG, and WebP images to exact pixel dimensions with aspect-ratio lock locally in your browser.',
    explanation: [
      'Resize Image scales PNG, JPEG, and WebP files to exact pixel dimensions with optional aspect-ratio preservation.',
      'Header dimensions are checked before decoding to guard against oversized files.'
    ],
    steps: [
      'Select a PNG, JPEG, or WebP image.',
      'Enter target width and/or height and choose whether to lock the aspect ratio.',
      'Download the resized image.'
    ],
    faqs: [
      { q: 'How does aspect ratio lock work?', a: 'When enabled, specifying width automatically computes the proportional height (and vice versa).' }
    ],
    relatedIds: ['img-compress', 'img-crop', 'photo-studio']
  },
  {
    id: 'img-compress',
    slug: 'img-compress',
    name: 'Compress Image',
    audience: 'business',
    audiences: ['business', 'professionals', 'writers'],
    shortDesc: 'Shrink images to WebP or JPEG and see the exact bytes saved',
    metaDescription: 'Compress PNG, JPEG, and WebP images to smaller WebP or JPEG files locally in your browser.',
    explanation: [
      'Compress Image re-encodes raster images into WebP or JPEG at your chosen quality level and optionally constrains maximum width.',
      'Displays exact original size, compressed size, and percentage saved.'
    ],
    steps: [
      'Select a PNG, JPEG, or WebP image.',
      'Choose WebP or JPEG, quality (10–100), and optional max width.',
      'Review size savings and download.'
    ],
    faqs: [
      { q: 'Which format gives smaller files?', a: 'WebP typically produces smaller files than JPEG at equivalent visual quality.' }
    ],
    relatedIds: ['img-resize', 'img-convert', 'images-to-pdf']
  },
  {
    id: 'img-convert',
    slug: 'img-convert',
    name: 'Convert Image',
    audience: 'professionals',
    audiences: ['professionals', 'writers', 'business'],
    shortDesc: 'Convert cleanly between PNG, JPEG, and WebP formats',
    metaDescription: 'Convert PNG, JPEG, WebP, GIF, and BMP images to PNG, JPEG, or WebP locally in your browser.',
    explanation: [
      'Convert Image decodes PNG, JPEG, WebP, GIF, or BMP files and exports them as PNG, JPEG, or WebP.',
      'When converting transparent images to JPEG, a configurable background fill color is applied.'
    ],
    steps: [
      'Select an image file.',
      'Choose the target format (PNG, JPEG, or WebP) and quality.',
      'Download the converted image.'
    ],
    faqs: [
      { q: 'What happens to transparency when converting to JPEG?', a: 'JPEG does not support alpha transparency, so transparent pixels are composited onto the chosen background color.' }
    ],
    relatedIds: ['img-compress', 'svg-raster', 'images-to-pdf']
  },
  {
    id: 'img-crop',
    slug: 'img-crop',
    name: 'Crop to Ratio',
    audience: 'writers',
    audiences: ['writers', 'professionals', 'business'],
    shortDesc: 'Crop images cleanly to 1:1, 16:9, 4:3, 9:16, 3:2, or 4:5 aspect ratios',
    metaDescription: 'Crop PNG, JPEG, and WebP images to exact aspect ratios (1:1, 16:9, 4:3, 9:16, 3:2, 4:5) locally in your browser.',
    explanation: [
      'Crop to Ratio trims images to standard aspect ratios with selectable anchor alignment (center, top, bottom, left, right).'
    ],
    steps: [
      'Select an image file.',
      'Pick an aspect ratio and crop anchor.',
      'Preview and download the cropped image.'
    ],
    faqs: [
      { q: 'Does cropping upscale the image?', a: 'No. It extracts the largest matching rectangle within the original pixel dimensions.' }
    ],
    relatedIds: ['img-resize', 'photo-studio', 'img-convert']
  },
  {
    id: 'img-palette',
    slug: 'img-palette',
    name: 'Image Palette',
    audience: 'analysts',
    audiences: ['analysts', 'writers', 'business'],
    shortDesc: 'Extract dominant color swatches (HEX, RGB, HSL) from any image',
    metaDescription: 'Extract dominant color swatches from any PNG, JPEG, or WebP image as CSS variables, JSON, or plain text.',
    explanation: [
      'Image Palette samples pixels locally on a canvas, clusters dominant colors, and exports HEX, RGB, and HSL swatches.',
      'Copy individual hex codes directly or export as CSS custom properties or JSON.'
    ],
    steps: [
      'Select an image file.',
      'Choose how many swatches (3–12) and export format (CSS, JSON, or text).',
      'Copy individual hex values or download the palette.'
    ],
    faqs: [
      { q: 'Are transparent pixels included?', a: 'Pixels with very low alpha are ignored so transparent backgrounds do not skew the palette.' }
    ],
    relatedIds: ['img-convert', 'photo-studio']
  },
  {
    id: 'svg-raster',
    slug: 'svg-raster',
    name: 'SVG to PNG',
    audience: 'professionals',
    audiences: ['professionals', 'writers', 'business'],
    shortDesc: 'Export crisp 1x–4x PNGs from sanitized SVG files',
    metaDescription: 'Convert SVG vector graphics to crisp 1x–4x PNG images locally in your browser with script sanitization.',
    explanation: [
      'SVG to PNG sanitizes SVG markup (stripping scripts, event handlers, foreignObject, and external links) and renders it to a high-resolution PNG at 1×–4× scale.'
    ],
    steps: [
      'Select an .svg file.',
      'Choose scale factor (1×–4×) and background (transparent, white, or black).',
      'Download the rendered PNG.'
    ],
    faqs: [
      { q: 'Is SVG input sanitized?', a: 'Yes. Scripts, inline event handlers, foreignObject elements, and external URLs are stripped before rendering.' }
    ],
    relatedIds: ['img-convert', 'img-resize', 'images-to-pdf']
  },
  {
    id: 'color-studio',
    slug: 'color-studio',
    name: 'Contrast Checker',
    audience: 'professionals',
    audiences: ['professionals', 'writers', 'business'],
    shortDesc: 'Verify WCAG AA and AAA color legibility with live specimen preview',
    metaDescription: 'Check WCAG 2.1 AA and AAA foreground/background color contrast ratios locally in your browser.',
    explanation: [
      'Contrast Checker computes exact WCAG 2.1 relative luminance and contrast ratio for any foreground and background color pair.'
    ],
    steps: [
      'Enter foreground and background hex or rgb() colors.',
      'Inspect AA Normal, AA Large, AAA Normal, and AAA Large pass/fail badges and export JSON.'
    ],
    faqs: [
      { q: 'What contrast ratio passes WCAG AA for normal text?', a: '4.5:1 or higher for normal text, and 3.0:1 or higher for large text.' }
    ],
    relatedIds: ['gradient-lab', 'img-palette', 'shadow-lab']
  },
  {
    id: 'gradient-lab',
    slug: 'gradient-lab',
    name: 'Gradient Builder',
    audience: 'professionals',
    audiences: ['professionals', 'business', 'writers'],
    shortDesc: 'Compose smooth linear and radial CSS gradients with live preview',
    metaDescription: 'Build linear and radial CSS gradients with 2 or 3 color stops and export clean CSS locally.',
    explanation: [
      'Gradient Builder generates clean linear-gradient() and radial-gradient() CSS rules with a live surface preview.'
    ],
    steps: [
      'Choose linear or radial mode, angle, and 2–3 color stops.',
      'Copy the CSS rule or download gradient.css.'
    ],
    faqs: [
      { q: 'Can I add a third midpoint color?', a: 'Yes, enter an optional middle color stop.' }
    ],
    relatedIds: ['shadow-lab', 'color-studio']
  },
  {
    id: 'qr-studio',
    slug: 'qr-studio',
    name: 'QR Code',
    audience: 'business',
    audiences: ['business', 'professionals', 'writers'],
    shortDesc: 'Generate scannable SVG QR codes locally with custom colors and error correction',
    metaDescription: 'Generate scannable ISO/IEC 18004 SVG QR codes offline in your browser with zero external requests.',
    explanation: [
      'QR Code encodes URLs or text into a standards-compliant SVG QR matrix entirely offline using Reed-Solomon error correction.'
    ],
    steps: [
      'Enter a URL or text (or drop a .txt file).',
      'Pick error correction level (L/M/Q/H) and foreground/background colors.',
      'Download qr-code.svg or copy the SVG markup.'
    ],
    faqs: [
      { q: 'Is any network request made to generate the QR code?', a: 'No. The QR matrix and SVG are computed 100% locally in your browser.' }
    ],
    relatedIds: ['svg-raster', 'color-studio']
  },
  {
    id: 'shadow-lab',
    slug: 'shadow-lab',
    name: 'Shadow Builder',
    audience: 'professionals',
    audiences: ['professionals', 'business'],
    shortDesc: 'Build CSS box-shadow declarations with a live card preview',
    metaDescription: 'Design CSS box-shadow elevation styles with offset, blur, spread, color, opacity, and inset controls.',
    explanation: [
      'Shadow Builder lets you configure X/Y offsets, blur, spread, color, opacity, and inset mode with a live preview card.'
    ],
    steps: [
      'Adjust shadow offsets, blur, spread, color, and opacity.',
      'Copy the CSS box-shadow declaration or download shadow.css.'
    ],
    faqs: [
      { q: 'Does it support inset shadows?', a: 'Yes, toggle the Inset shadow checkbox.' }
    ],
    relatedIds: ['gradient-lab', 'type-scale']
  },
  {
    id: 'type-scale',
    slug: 'type-scale',
    name: 'Type Scale',
    audience: 'writers',
    audiences: ['writers', 'professionals', 'business'],
    shortDesc: 'Generate modular typographic hierarchies in CSS, JSON, or text',
    metaDescription: 'Generate modular typographic scales (Major Third, Perfect Fourth, Golden Ratio) as CSS variables or JSON.',
    explanation: [
      'Type Scale computes harmonic font-size steps in px and rem from a base size and modular ratio.'
    ],
    steps: [
      'Set the base font size and select a modular ratio.',
      'Preview the live specimen and export CSS custom properties, JSON, or plain text.'
    ],
    faqs: [
      { q: 'What root size is rem calculated against?', a: '16px standard browser root font size.' }
    ],
    relatedIds: ['unit-calc', 'shadow-lab']
  },
  {
    id: 'unit-calc',
    slug: 'unit-calc',
    name: 'Unit Converter',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'writers'],
    shortDesc: 'Convert px, rem, em, pt, mm, cm, and in simultaneously',
    metaDescription: 'Convert CSS and print length units (px, rem, em, pt, mm, cm, in) instantly in your browser.',
    explanation: [
      'Unit Converter translates any CSS or print length into all 7 supported units using configurable root font size.'
    ],
    steps: [
      'Enter a numeric value, source unit, and root font size.',
      'Copy any converted unit value or export JSON.'
    ],
    faqs: [
      { q: 'What DPI is used for pt/mm/cm/in?', a: 'Standard CSS 96 DPI (1in = 96px = 72pt = 25.4mm).' }
    ],
    relatedIds: ['type-scale', 'code-minify']
  },
  {
    id: 'code-minify',
    slug: 'code-minify',
    name: 'CSS / HTML Minifier',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'business'],
    shortDesc: 'Compress CSS stylesheets and HTML markup with byte-savings statistics',
    metaDescription: 'Minify CSS and HTML locally in your browser while preserving strings and preformatted blocks.',
    explanation: [
      'CSS / HTML Minifier strips comments and redundant whitespace while preserving quoted strings and <pre>/<code>/<script>/<style> blocks.'
    ],
    steps: [
      'Paste CSS or HTML code or select a .css / .html file.',
      'Inspect the minified output and byte savings, then copy or download.'
    ],
    faqs: [
      { q: 'Can I keep license comments?', a: 'Yes, enable Preserve license comments (/*! ... */).' }
    ],
    relatedIds: ['json-format', 'yaml-json']
  },
  {
    id: 'pdf-organizer',
    slug: 'pdf-organizer',
    name: 'PDF Page Organizer',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'business'],
    shortDesc: 'Inspect, rotate, reorder, duplicate, delete, and insert blank or PDF pages interactively',
    metaDescription: 'Organize PDF pages locally in your browser: view thumbnails, rotate, reorder, duplicate, delete, insert blank or PDF pages, undo/redo, and export.',
    explanation: [
      'PDF Page Organizer opens a full-viewport local workbench to visually inspect, rotate, reorder, duplicate, delete, and insert blank or PDF pages.',
      'All rendering and PDF assembly run strictly in your browser with undo/redo and post-export PDF.js verification.'
    ],
    steps: [
      'Open PDF Page Organizer with a staged PDF or choose a PDF inside the workbench.',
      'Select pages to rotate, duplicate, delete, reorder, or insert blank/PDF pages.',
      'Export organized.pdf after automatic PDF.js page-count verification.'
    ],
    faqs: [
      { q: 'Are bookmarks or form fields preserved?', a: 'No. Like Merge PDFs and Extract pages, page-level content and rotations are preserved while document-level bookmarks, form fields, and tags are not carried over.' }
    ],
    relatedIds: ['merge-pdfs', 'rotate-and-delete-pdf-pages', 'reorder-pdf-pages']
  },
  {
    id: 'password-strength-analyzer',
    slug: 'password-strength-analyzer',
    name: 'Password Strength Analyzer',
    audience: 'professionals',
    audiences: ['professionals', 'business', 'writers', 'students'],
    shortDesc: 'Analyze password strength locally using entropy, length, diversity, and pattern checks.',
    metaDescription: 'Evaluate password strength locally in your browser with entropy, length, diversity, and common-password checks. Nothing is uploaded.',
    explanation: [
      'Password Strength Analyzer scores a password using entropy, length, character diversity, and pattern checks entirely on your device.',
      'It checks for uppercase, lowercase, digits, symbols, and common-password patterns without sending your password anywhere.',
      'Use it to vet a password before adopting it, with no network request and no storage.'
    ],
    steps: [
      'Type (or paste) a password into the input field.',
      'Open Password Strength Analyzer and review the entropy score and checks.',
      'Adjust the password until it meets your strength requirements.'
    ],
    faqs: [
      { q: 'Is my password sent to a server?', a: 'No. Everything is analysed in your browser tab with connect-src set to none.' },
      { q: 'Does it store my password?', a: 'No. Nothing is written to disk or sent over the network.' }
    ],
    relatedIds: ['pass-forge', 'hash-gen', 'redact-helper']
  },
  {
    id: 'html-to-markdown',
    slug: 'html-to-markdown',
    name: 'HTML to Markdown Converter',
    audience: 'writers',
    audiences: ['writers', 'analysts', 'professionals'],
    shortDesc: 'Convert HTML to clean Markdown using safe DOM parsing with no script execution.',
    metaDescription: 'Convert HTML to clean Markdown locally in your browser using safe DOM parsing, with no script execution.',
    explanation: [
      'HTML to Markdown Converter turns HTML into Markdown using the browser DOM parser, with script tags stripped for safety.',
      'You can preserve code blocks and choose how the conversion behaves.',
      'All conversion runs locally; no HTML is uploaded.'
    ],
    steps: [
      'Paste HTML into the input field or load an HTML file.',
      'Choose conversion options such as preserving code blocks.',
      'Click Convert and copy or export the Markdown output.'
    ],
    faqs: [
      { q: 'Is JavaScript in the HTML executed?', a: 'No. Script tags are stripped before parsing for safety.' },
      { q: 'Which input formats are accepted?', a: 'HTML (.html, .htm) and plain text.' }
    ],
    relatedIds: ['md-to-plain-text', 'markdown-link-extractor', 'clean-text']
  },
  {
    id: 'xml-formatter',
    slug: 'xml-formatter',
    name: 'XML Formatter & Validator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Format, minify, and validate XML with line/column error reporting and XXE protection.',
    metaDescription: 'Format, minify, and validate XML locally in your browser with line/column error reporting and XXE protection.',
    explanation: [
      'XML Formatter & Validator pretty-prints or minifies XML and reports errors with line and column numbers.',
      'It uses a local parser with XXE protection so external entity declarations are not resolved.',
      'Validation errors are surfaced clearly before you export.'
    ],
    steps: [
      'Paste XML or load an XML file.',
      'Choose Format, Minify, or Validate only and set indentation.',
      'Review the output and any error report, then export.'
    ],
    faqs: [
      { q: 'Are external entities resolved?', a: 'No. XXE processing is disabled for local safety.' },
      { q: 'Which formats are accepted?', a: 'XML (.xml) and plain text.' }
    ],
    relatedIds: ['json-format', 'json-schema-generator', 'sql-formatter']
  },
  {
    id: 'sql-formatter',
    slug: 'sql-formatter',
    name: 'SQL Formatter',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'students'],
    shortDesc: 'Format SQL with configurable indent and casing while preserving statement semantics.',
    metaDescription: 'Format SQL locally in your browser with configurable indentation and keyword casing.',
    explanation: [
      'SQL Formatter reformats SQL with your choice of dialect, indentation, and keyword casing.',
      'It preserves statement semantics while normalizing whitespace and case.',
      'All formatting runs locally; no SQL is uploaded.'
    ],
    steps: [
      'Paste SQL or load a .sql file.',
      'Select dialect, indentation, and keyword casing.',
      'Click Format and copy or export the result.'
    ],
    faqs: [
      { q: 'Which SQL dialects are supported?', a: 'ANSI SQL, PostgreSQL, MySQL, and SQLite.' },
      { q: 'Does it run queries?', a: 'No. It only formats; it never connects to a database.' }
    ],
    relatedIds: ['json-format', 'csv-json', 'xml-formatter']
  },
  {
    id: 'json-schema-generator',
    slug: 'json-schema-generator',
    name: 'JSON Schema Generator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Infer JSON Schema from sample JSON with nested objects, arrays, and nullable handling.',
    metaDescription: 'Infer JSON Schema from sample JSON locally in your browser, handling nested objects, arrays, and nullable types.',
    explanation: [
      'JSON Schema Generator inspects sample JSON and infers a JSON Schema (draft-07 style).',
      'It detects nested objects, arrays, nullability, and additional-property tolerance.',
      'All inference runs locally; no JSON leaves your browser.'
    ],
    steps: [
      'Paste sample JSON or load a .json file.',
      'Choose whether to allow additional properties and treat values as nullable.',
      'Copy or export the generated schema.'
    ],
    faqs: [
      { q: 'Which JSON Schema draft is produced?', a: 'A draft-07-compatible schema inferred from your sample.' },
      { q: 'Can I validate against it?', a: 'The tool generates the schema; pair it with your own validator for checking instances.' }
    ],
    relatedIds: ['json-format', 'json-query', 'json-deep-merge']
  },
  {
    id: 'csv-profiler',
    slug: 'csv-profiler',
    name: 'CSV Data Profiler',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'students', 'business'],
    shortDesc: 'Profile CSV files with streaming parsing, column stats, missing values, and outlier detection.',
    metaDescription: 'Profile CSV files locally in your browser with streaming parsing, column statistics, missing values, and outlier detection.',
    explanation: [
      'CSV Data Profiler reads CSV in streaming chunks and reports column types, missing values, min/max, and outliers.',
      'You can set the delimiter and whether the first row is a header.',
      'Large files are processed in chunks to keep memory usage low.'
    ],
    steps: [
      'Load a .csv file and choose the delimiter and header setting.',
      'Review the per-column statistics and outlier summary.',
      'Export the profiling report as text.'
    ],
    faqs: [
      { q: 'Are large CSV files streamed?', a: 'Yes. Rows are processed in chunks to avoid loading everything into memory at once.' },
      { q: 'Which delimiters are supported?', a: 'Comma, tab, semicolon, and pipe.' }
    ],
    relatedIds: ['csv-column-extractor', 'csv-json', 'jsonl-converter']
  },
  {
    id: 'css-animation-generator',
    slug: 'css-animation-generator',
    name: 'CSS Animation Generator',
    audience: 'business',
    audiences: ['business', 'professionals', 'writers'],
    shortDesc: 'Generate CSS keyframe animations with live preview and export.',
    metaDescription: 'Generate CSS keyframe animations locally in your browser with presets, duration, easing, and repeat controls.',
    explanation: [
      'CSS Animation Generator builds @keyframes rules from presets (fade, slide, bounce, pulse, spin, custom).',
      'You set duration, easing, repeat count, and animation name, then copy the CSS.',
      'Everything is generated locally with no network calls.'
    ],
    steps: [
      'Pick a preset animation or choose Custom.',
      'Set duration, easing, repeat count, and name.',
      'Copy the generated CSS or export it as a file.'
    ],
    faqs: [
      { q: 'Can I preview the animation?', a: 'Yes. A live preview box shows the animation as you adjust options.' },
      { q: 'What output is produced?', a: 'CSS containing @keyframes and a sample class using the animation.' }
    ],
    relatedIds: ['color-studio', 'gradient-lab', 'type-scale']
  },
  {
    id: 'favicon-generator',
    slug: 'favicon-generator',
    name: 'Favicon Generator',
    audience: 'business',
    audiences: ['business', 'professionals', 'writers'],
    shortDesc: 'Generate multi-size favicons from an image with HTML head snippet and ZIP export.',
    metaDescription: 'Generate multi-size favicons (ICO, PNG, SVG) from an image locally in your browser with an HTML head snippet and ZIP export.',
    explanation: [
      'Favicon Generator creates favicon sets in multiple sizes from one source image.',
      'It exports ICO, PNG, and SVG variants plus an HTML <head> snippet, bundled in a ZIP.',
      'All canvas and ZIP work happens locally.'
    ],
    steps: [
      'Load an image (PNG, JPG, WebP, GIF, BMP, or SVG).',
      'Choose sizes and output formats.',
      'Click Generate and download the ZIP package.'
    ],
    faqs: [
      { q: 'Which source image formats are accepted?', a: 'PNG, JPEG, WebP, GIF, BMP, and SVG.' },
      { q: 'Is the image uploaded?', a: 'No. It is processed on canvas in your browser only.' }
    ],
    relatedIds: ['img-resize', 'img-convert', 'image-metadata-inspector']
  },
  {
    id: 'image-metadata-inspector',
    slug: 'image-metadata-inspector',
    name: 'Image Metadata Inspector',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Inspect image dimensions, format, EXIF, and color info; strip metadata locally.',
    metaDescription: 'Inspect image dimensions, format, EXIF, and color info locally in your browser, with optional metadata stripping on export.',
    explanation: [
      'Image Metadata Inspector reads dimensions, format, and EXIF data from an image file.',
      'You can choose to strip metadata when exporting a cleaned copy.',
      'All inspection runs locally; no image is uploaded.'
    ],
    steps: [
      'Load an image file.',
      'Review dimensions, format, EXIF, and colour information.',
      'Optionally strip metadata and export the cleaned image.'
    ],
    faqs: [
      { q: 'Which image formats are supported?', a: 'PNG, JPEG, WebP, GIF, BMP, and SVG.' },
      { q: 'Is EXIF data sent anywhere?', a: 'No. It is read locally in your browser only.' }
    ],
    relatedIds: ['img-resize', 'img-convert', 'favicon-generator']
  },
  {
    id: 'image-upscaler',
    slug: 'image-upscaler',
    name: 'Image Upscaler',
    audience: 'business',
    audiences: ['business', 'analysts', 'professionals'],
    shortDesc: 'Upscale images using classical Lanczos/Bicubic interpolation (not AI).',
    metaDescription: 'Upscale images locally in your browser using Lanczos, Bicubic, or Bilinear interpolation (no AI models).',
    explanation: [
      'Image Upscaler enlarges images using classical interpolation (Lanczos, Bicubic, Bilinear) on an offscreen canvas.',
      'Choose a scale factor of 2×, 3×, or 4× and the interpolation method.',
      'No AI models are downloaded; everything runs locally.'
    ],
    steps: [
      'Load an image and choose scale factor and method.',
      'Preview the upscaled result on the canvas.',
      'Export the upscaled image as PNG.'
    ],
    faqs: [
      { q: 'Does it download AI models?', a: 'No. It uses classical interpolation only, fully local.' },
      { q: 'What is the maximum image size?', a: 'Large images are capped to keep the canvas responsive.' }
    ],
    relatedIds: ['img-resize', 'image-metadata-inspector', 'image-rotate-flip']
  },
  {
    id: 'json-query',
    slug: 'json-query',
    name: 'JSON Query Extractor',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Extract values from JSON using dot-notation paths, with preview and export.',
    metaDescription: 'Extract values from JSON using dot-notation paths locally in your browser, with preview and export.',
    explanation: [
      'JSON Query Extractor walks JSON using dot-notation paths such as users.0.name or settings.theme.',
      'You can supply a default value for missing paths and preview the result.',
      'All querying runs locally; no JSON is uploaded.'
    ],
    steps: [
      'Paste JSON or load a .json file.',
      'Enter a dot-notation path and an optional default value.',
      'Copy or export the extracted value.'
    ],
    faqs: [
      { q: 'Which path syntax is used?', a: 'Dot-notation paths, with numeric indices for array access.' },
      { q: 'What happens if the path is missing?', a: 'It returns your default value (or reports that the path was not found).' }
    ],
    relatedIds: ['json-schema-generator', 'json-deep-merge', 'json-format']
  },
  {
    id: 'totp-generator',
    slug: 'totp-generator',
    name: 'TOTP Authenticator',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'business'],
    shortDesc: 'Generate time-based one-time passwords (RFC 6238) locally with secret key entry.',
    metaDescription: 'Generate time-based one-time passwords (TOTP, RFC 6238) locally in your browser from a base32 secret key.',
    explanation: [
      'TOTP Authenticator computes 6- or 8-digit codes from a base32 secret using HMAC-SHA1 via Web Crypto.',
      'It shows the current code and time remaining until expiry.',
      'The secret never leaves your browser.'
    ],
    steps: [
      'Enter your base32 secret key from your authenticator app.',
      'Choose code length (6 or 8 digits) and time step (default 30s).',
      'Copy the current code before it expires.'
    ],
    faqs: [
      { q: 'Which algorithm is used?', a: 'HMAC-SHA1 via the Web Crypto API, per RFC 6238.' },
      { q: 'Is my secret key uploaded?', a: 'No. It stays in your browser tab.' }
    ],
    relatedIds: ['hash-gen', 'pass-forge', 'uuid-gen']
  },
  {
    id: 'color-blindness-simulator',
    slug: 'color-blindness-simulator',
    name: 'Color Blindness Simulator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Simulate protanopia, deuteranopia, and tritanopia on an uploaded image with before/after preview.',
    metaDescription: 'Simulate colour-blindness (protanopia, deuteranopia, tritanopia) on an image locally in your browser with before/after preview.',
    explanation: [
      'Color Blindness Simulator applies protanopia, deuteranopia, or tritanopia filters to an uploaded image.',
      'You see the original and simulated versions side by side for comparison.',
      'All pixel manipulation runs on an offscreen canvas locally.'
    ],
    steps: [
      'Load an image (PNG, JPEG, WebP, GIF, BMP).',
      'Choose a colour-blindness type to simulate.',
      'Compare before/after and export the simulated image.'
    ],
    faqs: [
      { q: 'Which simulation types are supported?', a: 'Protanopia (red-blind), deuteranopia (green-blind), and tritanopia (blue-blind).' },
      { q: 'Is the image uploaded?', a: 'No. It is processed on canvas in your browser only.' }
    ],
    relatedIds: ['color-converter', 'color-studio', 'image-metadata-inspector']
  },
  {
    id: 'binary-compare',
    slug: 'binary-compare',
    name: 'Binary File Comparator',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Compare two binary files byte-for-byte using chunked reads, reporting size delta, first differing offset, and a capped hex/ASCII mismatch table.',
    metaDescription: 'Compare two binary files byte-for-byte locally in your browser using chunked reads.',
    explanation: [
      'Binary File Comparator reads two files in chunks and reports size delta, first differing offset, and a capped hex/ASCII mismatch table.',
      'Chunked reads keep memory low even for large files.',
      'No file content is uploaded.'
    ],
    steps: [
      'Select exactly two files to compare.',
      'Set chunk size and maximum differences to display.',
      'Review the size delta, first differing offset, and mismatch table.'
    ],
    faqs: [
      { q: 'Are large files loaded fully into memory?', a: 'No. Files are read in chunks to keep memory usage low.' },
      { q: 'What file types are accepted?', a: 'Any file type (*).' }
    ],
    relatedIds: ['text-diff', 'csv-column-extractor', 'aes-file-encrypt']
  },
  {
    id: 'csv-column-extractor',
    slug: 'csv-column-extractor',
    name: 'CSV Column Extractor',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'students', 'business'],
    shortDesc: 'Extract, reorder, and rename CSV columns with RFC 4180 parsing; export as clean CSV or JSON.',
    metaDescription: 'Extract, reorder, and rename CSV columns locally in your browser with RFC 4180 parsing.',
    explanation: [
      'CSV Column Extractor lets you pick, reorder, and rename columns from CSV or TSV input.',
      'It parses per RFC 4180 and exports as clean CSV or JSON.',
      'You can provide CSV text directly or load a file.'
    ],
    steps: [
      'Load a .csv file or paste CSV text.',
      'Choose delimiter, header setting, and columns to extract.',
      'Set column order and renames, then export as CSV or JSON.'
    ],
    faqs: [
      { q: 'Which delimiter is auto-detected?', a: 'Comma, tab, semicolon, and pipe are supported; choose the matching one.' },
      { q: 'Can I rename columns?', a: 'Yes. Supply renames as JSON or old=new lines.' }
    ],
    relatedIds: ['csv-profiler', 'csv-json', 'jsonl-converter']
  },
  {
    id: 'aes-file-encrypt',
    slug: 'aes-file-encrypt',
    name: 'AES File Encrypt / Decrypt',
    audience: 'professionals',
    audiences: ['professionals', 'analysts', 'business'],
    shortDesc: 'Encrypt or decrypt files locally with AES-256-GCM (PBKDF2-SHA-256, 600k iterations). Nothing is uploaded.',
    metaDescription: 'Encrypt or decrypt files locally in your browser with AES-256-GCM and PBKDF2-SHA-256.',
    explanation: [
      'AES File Encrypt / Decrypt encrypts or decrypts files with AES-256-GCM, deriving the key from your passphrase with PBKDF2-SHA-256 (600k iterations).',
      'Files up to 50 MB are supported; nothing is uploaded.',
      'Decryption requires the same passphrase used for encryption.'
    ],
    steps: [
      'Load a file (or use text input) and choose Encrypt or Decrypt.',
      'Enter a strong passphrase and PBKDF2 iteration count.',
      'Click Run and download the result.'
    ],
    faqs: [
      { q: 'Which cipher is used?', a: 'AES-256-GCM with PBKDF2-SHA-256 key derivation (600k iterations).' },
      { q: 'Are files uploaded?', a: 'No. Encryption and decryption happen entirely in your browser.' }
    ],
    relatedIds: ['hash-gen', 'pass-forge', 'redact-helper']
  },
  {
    id: 'image-rotate-flip',
    slug: 'image-rotate-flip',
    name: 'Image Rotate & Flip',
    audience: 'business',
    audiences: ['business', 'analysts', 'professionals'],
    shortDesc: 'Rotate images by 90/180/270 degrees and flip horizontally/vertically using Canvas; export as PNG.',
    metaDescription: 'Rotate images by 90, 180, or 270 degrees and flip horizontally or vertically using Canvas, then export as PNG.',
    explanation: [
      'Image Rotate & Flip rotates images by 90/180/270 degrees and flips them horizontally or vertically on a canvas.',
      'You can combine rotation and flip, then export the result as PNG.',
      'All canvas work runs locally.'
    ],
    steps: [
      'Load an image (PNG, JPEG, WebP, GIF, BMP).',
      'Choose rotation and flip options.',
      'Export the transformed image as PNG.'
    ],
    faqs: [
      { q: 'What is the maximum image size?', a: 'Images are capped at 4096 px to keep the canvas responsive.' },
      { q: 'Is the image uploaded?', a: 'No. It is processed on canvas in your browser only.' }
    ],
    relatedIds: ['img-resize', 'image-upscaler', 'image-metadata-inspector']
  },
  {
    id: 'json-deep-merge',
    slug: 'json-deep-merge',
    name: 'JSON Deep Merge',
    audience: 'analysts',
    audiences: ['analysts', 'business', 'professionals'],
    shortDesc: 'Deep-merge two JSON documents with array strategies, conflict priority, key sorting, and prototype-pollution defense.',
    metaDescription: 'Deep-merge two JSON documents locally in your browser with array strategies and conflict priority.',
    explanation: [
      'JSON Deep Merge merges two JSON objects deeply, with selectable array strategies (replace, concatenate, deduplicate).',
      'Conflict priority can be left-wins or right-wins, and keys can be sorted alphabetically.',
      'Prototype-pollution keys (e.g. __proto__) are blocked and depth is guarded.'
    ],
    steps: [
      'Load or paste two JSON documents (left and right).',
      'Choose array strategy, conflict priority, and indentation.',
      'Copy or export the merged result.'
    ],
    faqs: [
      { q: 'Are prototype-pollution keys blocked?', a: 'Yes. Keys such as __proto__ are rejected.' },
      { q: 'Which array strategies are supported?', a: 'Replace, concatenate, and concatenate unique (dedupe).' }
    ],
    relatedIds: ['json-query', 'json-schema-generator', 'json-format']
  },
  {
    id: 'jsonl-converter',
    slug: 'jsonl-converter',
    name: 'JSONL / NDJSON Converter',
    audience: 'analysts',
    audiences: ['analysts', 'business', 'professionals', 'students'],
    shortDesc: 'Convert between JSON arrays and JSONL/NDJSON (one JSON value per line) with line-by-line validation.',
    metaDescription: 'Convert between JSON arrays and JSONL/NDJSON locally in your browser with line-by-line validation.',
    explanation: [
      'JSONL / NDJSON Converter converts between JSON arrays and JSON Lines (one JSON value per line).',
      'You can skip empty lines and ignore malformed lines (JSONL to array only).',
      'Validation is line-by-line so large files stay responsive.'
    ],
    steps: [
      'Paste JSON or JSONL, or load a .json/.jsonl file.',
      'Choose the conversion direction and options.',
      'Copy or export the converted result.'
    ],
    faqs: [
      { q: 'What happens to malformed lines?', a: 'They are reported; for JSONL to array you can ignore them.' },
      { q: 'Which file extensions are accepted?', a: '.json and .jsonl (and plain text).' }
    ],
    relatedIds: ['csv-column-extractor', 'csv-json', 'json-deep-merge']
  },
  {
    id: 'md-to-plain-text',
    slug: 'md-to-plain-text',
    name: 'Markdown to Plain Text',
    audience: 'writers',
    audiences: ['writers', 'students', 'researchers'],
    shortDesc: 'Strip Markdown formatting (headers, bold, lists, links, code, tables) to plain text; export as TXT.',
    metaDescription: 'Strip Markdown formatting to plain text locally in your browser and export as TXT.',
    explanation: [
      'Markdown to Plain Text removes Markdown formatting (headers, bold, lists, links, code, tables) while keeping readable text.',
      'You can choose whether to preserve paragraph line breaks.',
      'Export the result as a .txt file.'
    ],
    steps: [
      'Paste Markdown or load a .md file.',
      'Choose whether to preserve paragraph line breaks.',
      'Copy or export the plain text result.'
    ],
    faqs: [
      { q: 'Are links removed?', a: 'Link text is kept; the URL is shown inline for reference links.' },
      { q: 'Which formats are accepted?', a: '.md and plain text.' }
    ],
    relatedIds: ['html-to-markdown', 'markdown-link-extractor', 'clean-text']
  },
  {
    id: 'markdown-link-extractor',
    slug: 'markdown-link-extractor',
    name: 'Markdown Link Extractor',
    audience: 'writers',
    audiences: ['writers', 'analysts', 'researchers'],
    shortDesc: 'Extract inline, reference, and autolinks from Markdown; filter by type, flag suspicious schemes, export as URL list, Markdown, CSV, or JSON.',
    metaDescription: 'Extract links from Markdown locally in your browser, with filtering, suspicious-scheme flagging, and multiple export formats.',
    explanation: [
      'Markdown Link Extractor finds inline, reference, and autolinks in Markdown documents.',
      'You can filter by link type, include images/bare URLs, deduplicate, and flag suspicious schemes.',
      'Export as plain URL list, Markdown list, CSV, or JSON.'
    ],
    steps: [
      'Paste Markdown or load a .md file.',
      'Choose link types, filters, and export format.',
      'Copy or export the extracted link list.'
    ],
    faqs: [
      { q: 'Are code-block links included?', a: 'Links inside code blocks are ignored.' },
      { q: 'Which export formats are supported?', a: 'Plain URL list, Markdown list, CSV, and JSON.' }
    ],
    relatedIds: ['md-to-plain-text', 'html-to-markdown', 'clean-text']
  },
  {
    id: 'pdf-bates-numbering',
    slug: 'pdf-bates-numbering',
    name: 'PDF Bates Numbering',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'analysts', 'business'],
    shortDesc: 'Stamp sequential Bates numbers on every page of a PDF with custom prefix, suffix, padding, position, and page range.',
    metaDescription: 'Stamp sequential Bates numbers on every page of a PDF locally in your browser with custom prefix, suffix, padding, position, and page range.',
    explanation: [
      'PDF Bates Numbering stamps sequential Bates numbers (prefix + number + suffix) on every page of a PDF.',
      'You control start number, padding digits, position, font size, margin, and page range.',
      'All stamping runs locally using pdf-lib; nothing is uploaded.'
    ],
    steps: [
      'Load a single PDF file.',
      'Set prefix, suffix, start number, padding, position, font size, and page range.',
      'Click Apply and download the stamped PDF.'
    ],
    faqs: [
      { q: 'Is there a file size limit?', a: 'PDFs up to 50 MB are supported.' },
      { q: 'Which library stamps the numbers?', a: 'pdf-lib, bundled locally.' }
    ],
    relatedIds: ['merge-pdfs', 'extract-pages', 'split-pdf']
  },
  {
    id: 'color-converter',
    slug: 'color-converter',
    name: 'Color Converter',
    audience: 'analysts',
    audiences: ['analysts', 'professionals', 'business'],
    shortDesc: 'Convert between HEX, RGB, HSL, HSV, HWB, CMYK, OKLCH, and OKLAB color spaces with WCAG contrast ratios.',
    metaDescription: 'Convert between HEX, RGB, HSL, HSV, HWB, CMYK, OKLCH, and OKLAB colour spaces locally in your browser with WCAG contrast ratios.',
    explanation: [
      'Color Converter translates colours between HEX, RGB, HSL, HSV, HWB, CMYK, OKLCH, and OKLAB.',
      'It computes WCAG contrast ratios against black and white.',
      'All conversion runs locally; no colour data is uploaded.'
    ],
    steps: [
      'Enter a colour in any supported space or pick one visually.',
      'View conversions across all colour spaces and contrast ratios.',
      'Copy your preferred representation.'
    ],
    faqs: [
      { q: 'Which colour spaces are supported?', a: 'HEX, RGB, HSL, HSV, HWB, CMYK, OKLCH, and OKLAB.' },
      { q: 'Is WCAG contrast included?', a: 'Yes. Contrast ratios against black and white are shown.' }
    ],
    relatedIds: ['color-studio', 'color-blindness-simulator', 'gradient-lab']
  },
  {
    id: 'pdf-comparison',
    slug: 'pdf-comparison',
    name: 'PDF Comparison',
    audience: 'students',
    audiences: ['students', 'researchers', 'professionals', 'analysts', 'business'],
    shortDesc: 'Compare two PDFs page by page and report added, removed, or modified pages.',
    metaDescription: 'Compare two PDFs page by page locally in your browser and report added, removed, or modified pages.',
    explanation: [
      'PDF Comparison extracts text from two PDFs page by page and reports which pages were added, removed, or modified.',
      'It uses a local PDF text engine (lazy-loaded worker) so no PDF leaves your browser.',
      'Results include a per-page change table and a similarity percentage for modified pages.'
    ],
    steps: [
      'Select exactly two PDF files.',
      'Open PDF Comparison and choose a comparison mode.',
      'Review the page-by-page changes and export the report.'
    ],
    faqs: [
      { q: 'Is the PDF text extraction local?', a: 'Yes. The PDF worker runs in your browser tab.' },
      { q: 'How many PDFs are compared?', a: 'Exactly two, page by page.' }
    ],
    relatedIds: ['pdf-bates-numbering', 'extract-pages', 'split-pdf']
  },
  {
    id: 'sprite-sheet-generator',
    slug: 'sprite-sheet-generator',
    name: 'Sprite Sheet Generator',
    audience: 'professionals',
    audiences: ['professionals', 'business', 'analysts'],
    shortDesc: 'Combine images into a sprite sheet with configurable grid, spacing, and CSS output.',
    metaDescription: 'Combine images into a sprite sheet locally in your browser with configurable grid, spacing, and CSS output.',
    explanation: [
      'Sprite Sheet Generator combines multiple images into a single sprite sheet with a configurable grid.',
      'You set columns, spacing, padding, and output format, and get CSS for using the sheet.',
      'All canvas work runs locally; no images are uploaded.'
    ],
    steps: [
      'Load the images you want to combine.',
      'Set columns, spacing, padding, and output format.',
      'Export the sprite sheet and CSS.'
    ],
    faqs: [
      { q: 'Which image formats are accepted?', a: 'PNG, JPEG, WebP, GIF, BMP, and SVG.' },
      { q: 'Are images uploaded?', a: 'No. They are composited on canvas in your browser only.' }
    ],
    relatedIds: ['image-metadata-inspector', 'image-upscaler', 'color-converter']
  }
];

export function getToolMetaById(id: string): ToolMeta | undefined {
  return TOOL_METADATA.find(t => t.id === id);
}
