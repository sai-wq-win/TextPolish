import { extOf } from '../utils/format';
import { extractZipPreviewEntry, inspectZipPreviewEntries } from '../workers/worker-client';
import { ZipPreviewError } from '../utils/zip-limits';
import type { OutputArtifactChoice } from './types';
import type { ToolOutput } from '../tools/types';

function classifyExt(name: string): OutputArtifactChoice['kind'] {
  const ext = extOf(name);
  if (ext === '.pdf') return 'pdf';
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp' || ext === '.gif' || ext === '.bmp' || ext === '.svg') return 'image';
  if (ext === '.txt' || ext === '.md' || ext === '.bib' || ext === '.csv' || ext === '.json') return 'text';
  return 'other';
}

/**
 * Expands ToolOutput[] into inspectable preview choices, unpacking ZIP archives locally in memory
 * so users can inspect every PDF/text entry inside Split PDF, Submission pack, or multi-PDF outputs.
 */
export async function collectInspectableOutputs(outputs: ToolOutput[]): Promise<OutputArtifactChoice[]> {
  const choices: OutputArtifactChoice[] = [];

  for (const out of outputs) {
    const ext = extOf(out.name);
    if (ext === '.zip') {
      try {
        const entries = await inspectZipPreviewEntries(out.blob);
        for (const entry of entries) {
          if (entry.isDirectory || entry.uncompressedSize === 0) continue;
          const kind = classifyExt(entry.name);
          if (kind === 'pdf' || kind === 'text' || kind === 'image') {
            choices.push({
              label: entry.name,
              kind,
              loadBlob: signal => extractZipPreviewEntry(out.blob, entry.archiveIndex, signal)
            });
          }
        }
      } catch (error) {
        if (!(error instanceof ZipPreviewError)) throw error;
        choices.push({
          label: out.name,
          output: out,
          kind: 'other',
          zipErrorCode: error.code
        });
      }
      continue;
    }

    choices.push({
      label: out.name,
      output: out,
      kind: classifyExt(out.name)
    });
  }

  return choices;
}
