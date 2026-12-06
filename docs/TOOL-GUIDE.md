# TextPolish tool guide

All tools run in the browser. Add files to the workspace, select the relevant inputs, and choose a tool. Tool availability depends on the selected file types and number of files.

| Tool | Accepted input | What it does | Important limitation |
| --- | --- | --- | --- |
| Count words | TXT, MD, DOCX | Counts words, characters, sentences, reading time, and Markdown heading sections. | DOCX text is extracted; layout and formatting are not analysed. |
| Clean text | TXT, MD, DOCX | Trims whitespace, reduces repeated spaces and blank lines, and normalises smart quotes. | Produces cleaned text; it is not a rich-text editor and does not preserve Word formatting. |
| Images to PDF | JPG, JPEG, PNG | Combines images into a PDF with page-size, margin, and ordering options. | Does not perform OCR or image enhancement. |
| PDF to text | PDF | Extracts the embedded text layer page by page. | No OCR for scanned/image-only PDFs. |
| Word & page limit checker | TXT, MD, DOCX, PDF | Checks word limits for text/Word files and page limits for PDFs. | PDF mode checks pages, not PDF word count. |
| Readability (English) | TXT, MD, DOCX | Estimates Flesch Reading Ease, Flesch-Kincaid grade, sentence length, and likely passive constructions. | English-only heuristic; not a universal measure of writing quality. |
| Merge PDFs | 2 or more PDFs | Combines PDFs in the order shown in the selected file list. | Password-protected or damaged PDFs may fail; large files need available memory. |
| Extract pages | PDF | Exports specified pages and ranges, such as 1-3, 5, 8-10. | Page numbers must exist in the source PDF. |
| Split PDF | PDF | Creates a separate single-page PDF for each page and packages them in a ZIP. | ZIP size and processing time depend on source size and page count. |
| Rotate & delete pages | PDF | Rotates pages and optionally removes selected pages. | Check the page selection carefully before exporting; protected PDFs may not open. |
| Reorder pages | PDF | Reorders pages using a sequence such as 3, 1, 2, 4-6. | Review the sequence to ensure no required page is omitted. |
| Text diff | 2 TXT, MD, or DOCX files | Compares original and revised text and exports a Markdown diff. | Compares text, not Word formatting, comments, or tracked changes. |
| Redact helper | TXT, MD, DOCX | Finds common email, phone, and numeric ID patterns and masks selected matches. | Pattern-based only; it cannot guarantee complete anonymisation or redact visual PDF content. |
| Remove PDF metadata | PDF | Inspects and removes supported document metadata fields. | Does not visually redact content or guarantee removal of every possible embedded identifier. |
| BibTeX cleaner | BIB | Tidies and sorts BibTeX entries and helps identify duplicates. | Review unusual/custom BibTeX fields after cleaning. |
| Citation formatter | BIB or pasted references | Formats references in supported styles including APA 7, MLA 9, Harvard, IEEE, and Chicago. | Always verify output against the style guide required by your institution or publisher. |
| Reference list sorter | Text/reference list | Sorts references alphabetically and flags likely near-duplicates. | Similarity flags are suggestions; different works can have similar titles. |
| Submission pack | Supported text and PDF inputs | Combines selected cleanup, PDF merge, and metadata-removal steps into a ZIP workflow. | Inspect every output before submission; it is not a substitute for a final manual check. |

## File-size guidance

Files over 50 MB trigger a slow-processing warning. Files over 200 MB are refused. These thresholds are safety guardrails; available memory varies by device and browser.

## Before relying on an output

- Keep your originals.
- Review extracted text and page order.
- Verify citations and reference metadata.
- Inspect redaction results manually.
- Check exported PDFs and ZIP files before submitting or sharing.
