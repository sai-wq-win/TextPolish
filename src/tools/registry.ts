import { t } from '../i18n';
import { categoryOf, extOf } from '../utils/format';
import { academicFormatterTool } from './academic-formatter';
import { acronymAuditorTool } from './acronym-auditor';
import { aesFileEncryptTool } from './aes-file-encrypt';
import { atsAnalyzerTool } from './ats-analyzer';
import { applicationTrackerTool } from './application-tracker';
import { authorAffiliationFormatterTool } from './author-affiliation-formatter';
import { base64Tool } from './base64-tool';
import { bibtexCleanerTool } from './bibtex-cleaner';
import { bibliographyConverterTool } from './bibliography-converter';
import { caseConvertTool } from './case-convert';
import { citationFormatterTool } from './citation-formatter';
import { cleanTextTool } from './clean-text';
import { codeMinifyTool } from './code-minify';
import { colorStudioTool } from './color-studio';
import { countWordsTool } from './count-words';
import { gradientLabTool } from './gradient-lab';
import { qrStudioTool } from './qr-studio';
import { shadowLabTool } from './shadow-lab';
import { typeScaleTool } from './type-scale';
import { unitCalcTool } from './unit-calc';
import { coverLetterStudioTool } from './cover-letter-studio';
import { creditAuthorGeneratorTool } from './credit-author-generator';
import { csvJsonTool } from './csv-json';
import { doubleBlindAnonymizerTool } from './double-blind-anonymizer';
import { pdfWatermarkTool } from './pdf-watermark';
import { duplicateCitationFinderTool } from './duplicate-citation-finder';
import { extractPagesTool } from './extract-pages';
import { hashGenTool } from './hash-gen';
import { imagesToPdfTool } from './images-to-pdf';
import { imgCompressTool } from './img-compress';
import { imgConvertTool } from './img-convert';
import { imgCropTool } from './img-crop';
import { imgPaletteTool } from './img-palette';
import { imgResizeTool } from './img-resize';
import { photoStudioTool } from './photo-studio';
import { svgRasterTool } from './svg-raster';
import { jsonFormatTool } from './json-format';
import { jwtDecodeTool } from './jwt-decode';
import { latexEscaperTool } from './latex-escaper';
import { latexTableGeneratorTool } from './latex-table-generator';
import { limitCheckerTool } from './limit-checker';
import { lineToolsTool } from './line-tools';
import { loremGenTool } from './lorem-gen';
import { mdPreviewTool } from './md-preview';
import { mdPrintTool } from './md-print';
import { mergePdfsTool } from './merge-pdfs';
import { pageRangeFixerTool } from './page-range-fixer';
import { passForgeTool } from './pass-forge';
import { pdfOrganizerTool } from './pdf-organizer';
import { pdfToTextTool } from './pdf-to-text';
import { readabilityTool } from './readability';
import { redactHelperTool } from './redact-helper';
import { referenceAuditTool } from './reference-audit';
import { referenceSorterTool } from './reference-sorter';
import { regexLabTool } from './regex-lab';
import { removePdfMetadataTool } from './remove-pdf-metadata';
import { reorderPagesTool } from './reorder-pages';
import { researchAuditTool } from './research-audit';
import { resumeStudioTool } from './resume-studio';
import { rotateDeletePagesTool } from './rotate-delete-pages';
import { splitPdfTool } from './split-pdf';
import { submissionPackTool } from './submission-pack';
import { templateStudioTool } from './template-studio';
import { textDiffTool } from './text-diff';
import { timeEpochTool } from './time-epoch';
import { titleCaseBraceFixerTool } from './title-case-brace-fixer';
import type { Tool } from './types';
import { binaryCompareTool } from './binary-compare';
import { colorBlindnessSimulatorTool } from './color-blindness-simulator';
import { colorConverterTool } from './color-converter';
import { cssAnimationGeneratorTool } from './css-animation-generator';
import { csvColumnExtractorTool } from './csv-column-extractor';
import { csvProfilerTool } from './csv-profiler';
import { faviconGeneratorTool } from './favicon-generator';
import { htmlToMarkdownTool } from './html-to-markdown';
import { imageMetadataInspectorTool } from './image-metadata-inspector';
import { imageRotateFlipTool } from './image-rotate-flip';
import { imageUpscalerTool } from './image-upscaler';
import { jsonDeepMergeTool } from './json-deep-merge';
import { jsonQueryTool } from './json-query';
import { jsonlConverterTool } from './jsonl-converter';
import { markdownLinkExtractorTool } from './markdown-link-extractor';
import { mdToPlainTextTool } from './md-to-plain-text';
import { passwordStrengthAnalyzerTool } from './password-strength-analyzer';
import { pdfBatesNumberingTool } from './pdf-bates-numbering';
import { pdfComparisonTool } from './pdf-comparison';
import { spriteSheetGeneratorTool } from './sprite-sheet-generator';
import { sqlFormatterTool } from './sql-formatter';
import { jsonSchemaGeneratorTool } from './json-schema-generator';
import { totpGeneratorTool } from './totp-generator';
import { xmlFormatterTool } from './xml-formatter';
import { urlParserTool } from './url-parser';
import { uuidGenTool } from './uuid-gen';
import { yamlJsonTool } from './yaml-json';
import { throwIfAborted } from '../utils/pdf-utils';

const toolDefinitions: Tool[] = [
  countWordsTool,
  cleanTextTool,
  limitCheckerTool,
  readabilityTool,
  textDiffTool,
  redactHelperTool,
  mergePdfsTool,
  extractPagesTool,
  splitPdfTool,
  rotateDeletePagesTool,
  reorderPagesTool,
  imagesToPdfTool,
  pdfToTextTool,
  removePdfMetadataTool,
  bibtexCleanerTool,
  bibliographyConverterTool,
  citationFormatterTool,
  referenceSorterTool,
  duplicateCitationFinderTool,
  titleCaseBraceFixerTool,
  pageRangeFixerTool,
  submissionPackTool,
  atsAnalyzerTool,
  resumeStudioTool,
  coverLetterStudioTool,
  applicationTrackerTool,
  academicFormatterTool,
  referenceAuditTool,
  researchAuditTool,
  templateStudioTool,
  latexTableGeneratorTool,
  latexEscaperTool,
  acronymAuditorTool,
  creditAuthorGeneratorTool,
  authorAffiliationFormatterTool,
  doubleBlindAnonymizerTool,
  pdfWatermarkTool,
  passForgeTool,
  hashGenTool,
  uuidGenTool,
  loremGenTool,
  caseConvertTool,
  lineToolsTool,
  mdPreviewTool,
  mdPrintTool,
  jsonFormatTool,
  csvJsonTool,
  base64Tool,
  timeEpochTool,
  yamlJsonTool,
  urlParserTool,
  regexLabTool,
  jwtDecodeTool,
  photoStudioTool,
  imgResizeTool,
  imgCompressTool,
  imgConvertTool,
  imgCropTool,
  imgPaletteTool,
  svgRasterTool,
  colorStudioTool,
  gradientLabTool,
  qrStudioTool,
  shadowLabTool,
  typeScaleTool,
  unitCalcTool,
  codeMinifyTool,
  pdfOrganizerTool,
  passwordStrengthAnalyzerTool,
  htmlToMarkdownTool,
  xmlFormatterTool,
  sqlFormatterTool,
  jsonSchemaGeneratorTool,
  csvProfilerTool,
  cssAnimationGeneratorTool,
  faviconGeneratorTool,
  imageMetadataInspectorTool,
  imageUpscalerTool,
  jsonQueryTool,
  totpGeneratorTool,
  colorBlindnessSimulatorTool,
  colorConverterTool,
  binaryCompareTool,
  csvColumnExtractorTool,
  aesFileEncryptTool,
  imageRotateFlipTool,
  jsonDeepMergeTool,
  jsonlConverterTool,
  mdToPlainTextTool,
  markdownLinkExtractorTool,
  pdfBatesNumberingTool,
  pdfComparisonTool,
  spriteSheetGeneratorTool
];

export const TOOLS: Tool[] = toolDefinitions.map(tool => ({
  ...tool,
  async run(files, options) {
    throwIfAborted(options.signal);
    const result = await tool.run(files, options);
    throwIfAborted(options.signal);
    return result;
  }
}));

export function getToolById(id: string): Tool | undefined {
  return TOOLS.find(tool => tool.id === id);
}

export function toolEnabled(tool: Tool, selectedFiles: File[]): boolean {
  if (selectedFiles.length === 0) {
    return Boolean(tool.allowEmptyFiles);
  }
  if (selectedFiles.length < tool.needs) {
    return false;
  }
  if (typeof tool.maxFiles === 'number' && selectedFiles.length > tool.maxFiles) {
    return false;
  }
  if (tool.accepts.includes('*')) {
    return true;
  }
  return selectedFiles.every(file => tool.accepts.includes(extOf(file.name)));
}

export function getToolsStatusHint(selectedFiles: File[]): { text: string; isWarning: boolean } {
  if (selectedFiles.length === 0) {
    return { text: t('tools.selectPrompt'), isWarning: false };
  }

  const enabledCount = TOOLS.filter(tool => toolEnabled(tool, selectedFiles)).length;
  if (enabledCount > 0) {
    return {
      text: t('tools.readyCount', {
        count: enabledCount,
        unit: enabledCount === 1 ? t('tools.unitOne') : t('tools.unitMany')
      }),
      isWarning: false
    };
  }

  const categories = new Set(selectedFiles.map(f => categoryOf(f.name)));
  if (categories.size > 1) {
    return { text: t('tools.mixedWarning'), isWarning: true };
  }

  return { text: t('tools.noMatch'), isWarning: true };
}
