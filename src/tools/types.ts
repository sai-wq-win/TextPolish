export interface ToolOutput {
  name: string;
  blob: Blob;
}

export interface ToolResult {
  summary: string;
  previewText: string;
  /** Optional trusted, tool-generated HTML for rich previews; callers must escape user content. */
  previewHtml?: string;
  /** Optional individual generated values exposed for per-item copy controls in the panel. */
  copyableItems?: string[];
  outputs: ToolOutput[];
}

export type ToolOptionField =
  | {
      type: 'text';
      key: string;
      label: string;
      defaultValue: string;
      placeholder?: string;
    }
  | {
      type: 'textarea';
      key: string;
      label: string;
      defaultValue: string;
      placeholder?: string;
    }
  | {
      type: 'number';
      key: string;
      label: string;
      defaultValue: string;
      placeholder?: string;
      min?: number;
    }
  | {
      type: 'select';
      key: string;
      label: string;
      defaultValue: string;
      choices: Array<{ value: string; label: string }>;
    }
  | {
      type: 'checkbox';
      key: string;
      label: string;
      defaultValue: boolean;
    };

export interface ToolRunOptions {
  values: Record<string, string | boolean>;
  onProgress?: (message: string) => void;
  /** Aborted when the user closes the panel or changes an option; tools should stop between steps. */
  signal?: AbortSignal;
}

export interface WorkbenchHostContext {
  tool: Tool;
  initialFiles: File[];
  container: HTMLElement;
  setDirty(dirty: boolean): void;
  setDialogBusy(busy: boolean): void;
  announce(message: string): void;
  onExport(output: ToolOutput): void;
  onStageOutput?(file: File): void;
  onSwitchTool?(tool: Tool, files: File[]): void;
  onFavouriteChanged?(): void;
  requestClose(): void;
}

export interface WorkbenchSession {
  destroy(): void;
}

export interface Tool {
  id: string;
  name: string;
  accepts: string[];
  needs: number;
  maxFiles?: number;
  allowEmptyFiles?: boolean;
  allowRegenerate?: boolean;
  allowClear?: boolean;
  sensitiveOutput?: boolean;
  surface?: 'panel' | 'workbench';
  desc: string;
  icon: string;
  allowReorder?: boolean;
  optionFields?: ToolOptionField[];
  run(files: File[], options: ToolRunOptions): Promise<ToolResult>;
  mountWorkbench?(host: WorkbenchHostContext): Promise<WorkbenchSession>;
}
