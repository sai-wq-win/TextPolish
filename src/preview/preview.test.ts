import { zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { TOOLS } from '../tools/registry';
import { rotateDeletePagesTool } from '../tools/rotate-delete-pages';
import { PREVIEW_ADAPTERS, getPreviewAdapter, resolveAdapterState } from './adapters';
import { collectInspectableOutputs } from './zip-inspector';

describe('Universal Live Preview System', () => {
  it('registers an explicit preview adapter for all 26 tools without exclusions', () => {
    expect(PREVIEW_ADAPTERS.length).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      const adapter = PREVIEW_ADAPTERS.find(a => a.toolId === tool.id);
      expect(adapter, `Missing preview adapter for ${tool.id}`).toBeDefined();
      expect(adapter!.supportedInputs.length).toBeGreaterThan(0);
      expect(adapter!.reversible).toBe(true);
      expect(getPreviewAdapter(tool.id).toolId).toBe(tool.id);
    }
  });

  it('resolves exact paginated PDF vs approximate DOCX vs exact Markdown states dynamically', () => {
    const templateAdapter = getPreviewAdapter('template-studio');
    expect(
      resolveAdapterState(
        templateAdapter,
        { summary: '', previewText: '', outputs: [{ name: 'doc.pdf', blob: new Blob() }] },
        { format: 'pdf' }
      )
    ).toEqual({ mode: 'paginated-pdf', fidelity: 'exact' });

    expect(
      resolveAdapterState(
        templateAdapter,
        { summary: '', previewText: '', outputs: [{ name: 'doc.docx', blob: new Blob() }] },
        { format: 'docx' }
      )
    ).toEqual({ mode: 'rich-document', fidelity: 'approximate' });

    expect(
      resolveAdapterState(
        templateAdapter,
        { summary: '', previewText: '', outputs: [{ name: 'doc.md', blob: new Blob() }] },
        { format: 'md' }
      )
    ).toEqual({ mode: 'rich-document', fidelity: 'exact' });
  });

  it('reports a worker failure instead of silently accepting a ZIP preview on the main thread', async () => {
    const archive = zipSync({ 'manifest.txt': new TextEncoder().encode('Manifest summary') });
    const choices = await collectInspectableOutputs([
      { name: 'split-pages.zip', blob: new Blob([archive], { type: 'application/zip' }) }
    ]);

    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({
      label: 'split-pages.zip',
      kind: 'other',
      zipErrorCode: 'worker'
    });
  });

  it('preserves the original File bytes unchanged while generating rotated output preview bytes', async () => {
    const orig = await PDFDocument.create();
    orig.addPage([300, 500]);
    const origBytes = new Uint8Array(await orig.save());
    const file = new File([origBytes], 'lecture.pdf', { type: 'application/pdf' });

    const result = await rotateDeletePagesTool.run([file], {
      values: { rotation: '90', deletePages: '' }
    });

    // Original file remains untouched
    const reloadedOrig = await PDFDocument.load(await file.arrayBuffer());
    expect(reloadedOrig.getPage(0).getRotation().angle).toBe(0);

    // Output reflects 90-degree clockwise rotation
    const reloadedOut = await PDFDocument.load(await result.outputs[0].blob.arrayBuffer());
    expect(reloadedOut.getPage(0).getRotation().angle).toBe(90);
  });
});
