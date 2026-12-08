import type { ToolOutput, ToolResult } from '../tools/types';
import type { ZipPreviewErrorCode } from '../utils/zip-limits';

export type PreviewMode =
  | 'paginated-pdf'
  | 'rich-document'
  | 'image'
  | 'before-after'
  | 'structured-data'
  | 'metadata'
  | 'extracted-text';

export type PreviewTab = 'output' | 'original' | 'compare';
export type PreviewFidelity = 'exact' | 'approximate';
export type PreviewExecution = 'sync' | 'async';

export interface PreviewAdapterDescriptor {
  toolId: string;
  supportedInputs: string[];
  mode: PreviewMode;
  originalMode?: PreviewMode;
  hasOriginalPreview: boolean;
  hasOutputPreview: boolean;
  fidelity: PreviewFidelity;
  execution: PreviewExecution;
  reversible: boolean;
  limitations?: string;
  /** Inspects runtime tool output & option values to refine dynamic output preview mode & fidelity. */
  resolveOutputMode?: (
    result: ToolResult | null,
    optionValues: Record<string, string | boolean>
  ) => { mode: PreviewMode; fidelity: PreviewFidelity };
}

export interface PreviewSessionInput {
  toolId: string;
  files: File[];
  optionValues: Record<string, string | boolean>;
  result: ToolResult | null;
}

export interface ZipEntryBinary {
  name: string;
  bytes: Uint8Array;
}

export interface OutputArtifactChoice {
  label: string;
  output?: ToolOutput;
  loadBlob?: (signal?: AbortSignal) => Promise<Blob>;
  zipErrorCode?: ZipPreviewErrorCode;
  kind: 'pdf' | 'text' | 'image' | 'other';
}
