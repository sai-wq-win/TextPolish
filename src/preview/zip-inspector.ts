import { unzipSync } from 'fflate';
import { extOf } from '../utils/format';
import type { OutputArtifactChoice } from './types';
import type { ToolOutput } from '../tools/types';

function classifyExt(name: string): OutputArtifactChoice['kind'] {
  const ext = extOf(name);
  if (ext === '.pdf') return 'pdf';
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') return 'image';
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
        const raw = new Uint8Array(await out.blob.arrayBuffer());
        const entries = unzipSync(raw);
        for (const [entryName, bytes] of Object.entries(entries)) {
          if (!bytes || bytes.byteLength === 0 || entryName.endsWith('/')) continue;
          const kind = classifyExt(entryName);
          if (kind === 'pdf' || kind === 'text' || kind === 'image') {
            choices.push({
              label: entryName,
              bytes,
              kind
            });
          }
        }
      } catch {
        choices.push({ label: out.name, output: out, kind: 'other' });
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
