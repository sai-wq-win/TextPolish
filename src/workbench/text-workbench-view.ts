import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import type { WorkbenchHostContext, WorkbenchSession } from '../tools/types';
import { cleanPlainText, readTextFromFile } from '../utils/format';
import { transformLines, type LineToolsOptions } from '../tools/line-tools';
import {
  createContinueWithBar,
  createIconButton,
  createPanelSection,
  createStatusBar,
  createSwitch,
  createWorkbenchHeader
} from './shell';

export type TextWorkbenchMode = 'clean-text' | 'line-tools';

function countTextStats(text: string): { lines: number; words: number; chars: number } {
  if (!text) return { lines: 0, words: 0, chars: 0 };
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { lines, words, chars: text.length };
}

export async function mountTextWorkbench(
  host: WorkbenchHostContext,
  mode: TextWorkbenchMode
): Promise<WorkbenchSession> {
  const { container } = host;
  container.innerHTML = '';

  let sourceText = '';
  let cleanFormat: 'txt' | 'md' = 'txt';
  let livePreview = true;
  let sourceName = mode === 'clean-text' ? 'cleaned.txt' : 'lines.txt';
  let undoStack: string[] = [];
  let redoStack: string[] = [];
  let lastSavedText = '';
  let inspectorCollapsed = typeof window !== 'undefined' && window.innerWidth <= 1080;
  let destroyed = false;
  let showExportNote = false;
  let lastExportedBlob: Blob | null = null;
  let lastExportedName = sourceName;

  const lineOpts: LineToolsOptions = {
    trimLines: true,
    removeBlankLines: false,
    deduplicate: 'none',
    sortOrder: 'none',
    reverseLines: false,
    lineNumbers: false,
    filterTerm: '',
    prefix: '',
    suffix: ''
  };

  const headerHandle = createWorkbenchHeader({
    toolId: host.tool.id,
    toolName: getToolName(host.tool.id, host.tool.name),
    toolIconSvg: host.tool.icon,
    onHomeClick: () => host.requestClose(),
    onCloseClick: () => host.requestClose(),
    onSwitchTool: host.onSwitchTool
      ? (nextTool, files) => {
          host.requestClose();
          host.onSwitchTool?.(nextTool, files);
        }
      : undefined,
    onFavouriteChanged: host.onFavouriteChanged,
    getCurrentFiles: () =>
      sourceText ? [new File([sourceText], sourceName, { type: 'text/plain;charset=utf-8' })] : [],
    primaryAction: {
      label: t('panel.export'),
      datasetAttr: 'data-wb-export',
      onClick: () => handleExport()
    }
  });
  const header = headerHandle.root;
  const exportBtn = headerHandle.primaryBtn!;

  // Compact Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'wb-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', t('wb.toolbarLabel'));

  const toolbarRow = document.createElement('div');
  toolbarRow.className = 'wb-toolbar-row';

  const makeSep = () => {
    const s = document.createElement('span');
    s.className = 'wb-toolbar-sep';
    s.setAttribute('aria-hidden', 'true');
    return s;
  };

  const undoBtn = createIconButton({
    label: t('wb.undo'),
    svgPath: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/>',
    dataAttr: 'data-wb-undo'
  });
  const redoBtn = createIconButton({
    label: t('wb.redo'),
    svgPath: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/>',
    dataAttr: 'data-wb-redo'
  });
  const openBtn = createIconButton({
    label: t('wb.common.openFile'),
    textLabel: t('wb.common.openFile'),
    svgPath: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    dataAttr: 'data-wb-open-file'
  });
  const sampleBtn = createIconButton({
    label: t('wb.common.sample'),
    textLabel: t('wb.common.sample'),
    dataAttr: 'data-wb-sample'
  });
  const clearBtn = createIconButton({
    label: t('wb.common.clear'),
    textLabel: t('wb.common.clear'),
    dataAttr: 'data-wb-clear'
  });
  const applyBtn = createIconButton({
    label: t('wb.common.applyInput'),
    textLabel: t('wb.common.applyInput'),
    dataAttr: 'data-wb-apply'
  });
  const copyBtn = createIconButton({
    label: t('wb.common.copy'),
    textLabel: t('wb.common.copy'),
    svgPath: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    dataAttr: 'data-wb-copy'
  });

  const toolbarHint = document.createElement('span');
  toolbarHint.className = 'wb-toolbar-hint';
  toolbarHint.textContent = t('wb.text.hint');

  const toggleInspectorBtn = createIconButton({
    label: t('wb.common.options'),
    textLabel: t('wb.common.options'),
    dataAttr: 'data-wb-toggle-inspector',
    pressed: !inspectorCollapsed
  });

  toolbarRow.append(
    undoBtn,
    redoBtn,
    makeSep(),
    openBtn,
    sampleBtn,
    clearBtn,
    makeSep(),
    applyBtn,
    copyBtn,
    toolbarHint,
    toggleInspectorBtn
  );
  toolbar.appendChild(toolbarRow);

  // Body: Stage (Two-Pane Input/Output) + Right Contextual Options Panel
  const body = document.createElement('div');
  body.className = 'wb-body';

  const drawerScrim = document.createElement('div');
  drawerScrim.className = 'wb-drawer-scrim';
  drawerScrim.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'wb-stage';

  const splitPanes = document.createElement('div');
  splitPanes.className = 'wb-split-panes';

  // Input pane
  const inputPane = document.createElement('section');
  inputPane.className = 'wb-pane';
  const inputHead = document.createElement('div');
  inputHead.className = 'wb-pane-head';
  const inputTitle = document.createElement('h3');
  inputTitle.className = 'wb-pane-title';
  inputTitle.textContent = t('wb.common.input');
  const inputMeta = document.createElement('span');
  inputMeta.className = 'wb-pane-meta';
  inputMeta.dataset.wbInputMeta = '';
  inputHead.append(inputTitle, inputMeta);

  const textarea = document.createElement('textarea');
  textarea.className = 'wb-editor-textarea';
  textarea.dataset.wbTextInput = '';
  textarea.setAttribute('aria-label', t('wb.text.inputAria'));
  textarea.placeholder =
    mode === 'clean-text'
      ? t('wb.text.cleanPlaceholder')
      : t('wb.text.linesPlaceholder');
  inputPane.append(inputHead, textarea);

  // Output pane
  const outputPane = document.createElement('section');
  outputPane.className = 'wb-pane';
  const outputHead = document.createElement('div');
  outputHead.className = 'wb-pane-head';
  const outputTitle = document.createElement('h3');
  outputTitle.className = 'wb-pane-title';
  outputTitle.textContent = t('wb.common.output');
  const outputMeta = document.createElement('span');
  outputMeta.className = 'wb-pane-meta';
  outputMeta.dataset.wbOutputMeta = '';
  outputHead.append(outputTitle, outputMeta);

  const outputPre = document.createElement('pre');
  outputPre.className = 'wb-output-pre';
  outputPre.dataset.wbTextOutput = '';
  outputPre.setAttribute('aria-live', 'polite');
  outputPane.append(outputHead, outputPre);

  splitPanes.append(inputPane, outputPane);
  stage.appendChild(splitPanes);

  // Right Contextual Options Panel
  const inspectorPanel = document.createElement('aside');
  inspectorPanel.className = 'wb-inspector-panel';
  inspectorPanel.setAttribute('aria-label', t('wb.common.options'));
  inspectorPanel.dataset.wbInspector = '';

  const inspHead = document.createElement('div');
  inspHead.className = 'wb-panel-header';
  const inspTitle = document.createElement('span');
  inspTitle.textContent = t('wb.common.options');
  const inspClose = document.createElement('button');
  inspClose.type = 'button';
  inspClose.className = 'wb-drawer-close';
  inspClose.textContent = '×';
  inspClose.setAttribute('aria-label', t('wb.close'));
  inspClose.addEventListener('click', () => {
    inspectorCollapsed = true;
    syncLayout();
  });
  inspHead.append(inspTitle, inspClose);

  const inspBody = document.createElement('div');
  inspBody.className = 'wb-inspector-body';

  // Stats grid inside Inspector
  const statsSection = createPanelSection({ title: t('wb.common.statistics') });
  const statsDl = document.createElement('dl');
  statsDl.className = 'wb-prop-grid';
  const statLinesEl = document.createElement('dd');
  statLinesEl.className = 'wb-prop-val';
  const statWordsEl = document.createElement('dd');
  statWordsEl.className = 'wb-prop-val';
  const statCharsEl = document.createElement('dd');
  statCharsEl.className = 'wb-prop-val';
  const addStatRow = (label: string, dd: HTMLElement) => {
    const dt = document.createElement('dt');
    dt.className = 'wb-prop-key';
    dt.textContent = label;
    statsDl.append(dt, dd);
  };
  addStatRow(t('wb.common.lines'), statLinesEl);
  addStatRow(t('wb.common.words'), statWordsEl);
  addStatRow(t('wb.common.characters'), statCharsEl);
  statsSection.body.appendChild(statsDl);

  if (mode === 'clean-text') {
    const secMode = createPanelSection({ title: t('wb.text.cleanupFormat') });
    const fmtField = document.createElement('div');
    fmtField.className = 'wb-field';
    const fmtLabel = document.createElement('label');
    fmtLabel.className = 'wb-field-label';
    fmtLabel.textContent = t('wb.text.exportFormat');
    fmtLabel.htmlFor = 'wb-clean-format';
    const fmtSelect = document.createElement('select');
    fmtSelect.id = 'wb-clean-format';
    fmtSelect.className = 'wb-select';
    fmtSelect.dataset.wbCleanFormat = '';
    for (const [val, lbl] of [
      ['txt', t('wb.text.formatPlain')],
      ['md', t('wb.text.formatMarkdown')]
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      fmtSelect.appendChild(opt);
    }
    fmtSelect.addEventListener('change', () => {
      cleanFormat = fmtSelect.value === 'md' ? 'md' : 'txt';
      updateOutput();
    });
    fmtField.append(fmtLabel, fmtSelect);

    const liveSw = createSwitch({
      label: t('wb.text.livePreview'),
      description: t('wb.text.livePreviewDesc'),
      checked: livePreview,
      dataAttr: 'data-wb-live-preview',
      onChange: val => {
        livePreview = val;
        updateOutput();
      }
    });
    secMode.body.append(fmtField, liveSw.root);
    inspBody.append(secMode.root, statsSection.root);
  } else {
    const secClean = createPanelSection({ title: t('wb.text.lineCleanup') });
    secClean.body.append(
      createSwitch({
        label: t('wb.text.trimWhitespace'),
        checked: lineOpts.trimLines,
        dataAttr: 'data-wb-opt-trim',
        onChange: v => {
          lineOpts.trimLines = v;
          updateOutput();
        }
      }).root,
      createSwitch({
        label: t('wb.text.removeBlank'),
        checked: lineOpts.removeBlankLines,
        dataAttr: 'data-wb-opt-blank',
        onChange: v => {
          lineOpts.removeBlankLines = v;
          updateOutput();
        }
      }).root,
      createSwitch({
        label: t('wb.text.reverseOrder'),
        checked: lineOpts.reverseLines,
        dataAttr: 'data-wb-opt-reverse',
        onChange: v => {
          lineOpts.reverseLines = v;
          updateOutput();
        }
      }).root,
      createSwitch({
        label: t('wb.text.lineNumbers'),
        checked: lineOpts.lineNumbers,
        dataAttr: 'data-wb-opt-numbers',
        onChange: v => {
          lineOpts.lineNumbers = v;
          updateOutput();
        }
      }).root
    );

    const secSort = createPanelSection({ title: t('wb.text.dedupSort') });
    const dedupField = document.createElement('div');
    dedupField.className = 'wb-field';
    const dedupLbl = document.createElement('label');
    dedupLbl.className = 'wb-field-label';
    dedupLbl.textContent = t('wb.text.dedupLabel');
    dedupLbl.htmlFor = 'wb-opt-dedup';
    const dedupSel = document.createElement('select');
    dedupSel.id = 'wb-opt-dedup';
    dedupSel.className = 'wb-select';
    dedupSel.dataset.wbOptDedup = '';
    for (const [val, lbl] of [
      ['none', t('wb.text.dedupNone')],
      ['exact', t('wb.text.dedupExact')],
      ['insensitive', t('wb.text.dedupInsensitive')]
    ] as const) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      dedupSel.appendChild(o);
    }
    dedupSel.addEventListener('change', () => {
      lineOpts.deduplicate = dedupSel.value as LineToolsOptions['deduplicate'];
      updateOutput();
    });
    dedupField.append(dedupLbl, dedupSel);

    const sortField = document.createElement('div');
    sortField.className = 'wb-field';
    const sortLbl = document.createElement('label');
    sortLbl.className = 'wb-field-label';
    sortLbl.textContent = t('wb.text.sortLabel');
    sortLbl.htmlFor = 'wb-opt-sort';
    const sortSel = document.createElement('select');
    sortSel.id = 'wb-opt-sort';
    sortSel.className = 'wb-select';
    sortSel.dataset.wbOptSort = '';
    for (const [val, lbl] of [
      ['none', t('wb.text.sortNone')],
      ['asc', t('wb.text.sortAsc')],
      ['desc', t('wb.text.sortDesc')]
    ] as const) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      sortSel.appendChild(o);
    }
    sortSel.addEventListener('change', () => {
      lineOpts.sortOrder = sortSel.value as LineToolsOptions['sortOrder'];
      updateOutput();
    });
    sortField.append(sortLbl, sortSel);

    const filterField = document.createElement('div');
    filterField.className = 'wb-field';
    const filterLbl = document.createElement('label');
    filterLbl.className = 'wb-field-label';
    filterLbl.textContent = t('wb.text.filterLabel');
    filterLbl.htmlFor = 'wb-opt-filter';
    const filterInput = document.createElement('input');
    filterInput.id = 'wb-opt-filter';
    filterInput.type = 'text';
    filterInput.className = 'wb-input';
    filterInput.placeholder = t('wb.text.filterPlaceholder');
    filterInput.dataset.wbOptFilter = '';
    filterInput.addEventListener('input', () => {
      lineOpts.filterTerm = filterInput.value;
      updateOutput();
    });
    filterField.append(filterLbl, filterInput);

    secSort.body.append(dedupField, sortField, filterField);
    inspBody.append(secClean.root, secSort.root, statsSection.root);
  }

  inspectorPanel.append(inspHead, inspBody);
  body.append(drawerScrim, stage, inspectorPanel);

  // Export notice bar
  const exportNoteBar = document.createElement('div');
  exportNoteBar.className = 'wb-export-note';
  exportNoteBar.hidden = true;

  // Two-level Quiet Status Area
  const statusHandle = createStatusBar({
    changes: t('wb.noChanges'),
    pages: t('wb.text.statusLines', { count: 0 }),
    zoom: mode === 'clean-text' ? '.txt' : t('wb.text.liveBadge')
  });

  // Hidden file input
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = mode === 'clean-text' ? '.txt,.md,.docx' : '.txt,.md,.csv,.tsv,.docx';
  fileInput.hidden = true;
  fileInput.dataset.wbFileInput = '';

  container.append(header, toolbar, body, exportNoteBar, statusHandle.root, fileInput);

  function computeOutput(): { text: string; inputLines: number; outputLines: number } {
    if (!sourceText) return { text: '', inputLines: 0, outputLines: 0 };
    if (mode === 'clean-text') {
      const text = livePreview ? cleanPlainText(sourceText) : sourceText;
      return {
        text,
        inputLines: countTextStats(sourceText).lines,
        outputLines: countTextStats(text).lines
      };
    }
    const res = transformLines(sourceText, lineOpts);
    return { text: res.output, inputLines: res.inputCount, outputLines: res.outputCount };
  }

  function pushSource(nextText: string, recordUndo = true): void {
    if (recordUndo && nextText !== sourceText) {
      undoStack.push(sourceText);
      if (undoStack.length > 50) undoStack.shift();
      redoStack = [];
    }
    sourceText = nextText;
    if (textarea.value !== sourceText) textarea.value = sourceText;
    host.setDirty(sourceText !== lastSavedText);
    updateOutput();
  }

  function updateOutput(): void {
    const inStats = countTextStats(sourceText);
    const { text: outText } = computeOutput();
    const outStats = countTextStats(outText);

    inputMeta.textContent = t('wb.text.metaLinesWords', { lines: inStats.lines, words: inStats.words });
    outputMeta.textContent = t('wb.text.metaLinesWords', { lines: outStats.lines, words: outStats.words });
    outputPre.textContent = outText || (sourceText ? '' : t('wb.text.outputPlaceholder'));

    statLinesEl.textContent = `${inStats.lines} → ${outStats.lines}`;
    statWordsEl.textContent = `${inStats.words} → ${outStats.words}`;
    statCharsEl.textContent = `${inStats.chars} → ${outStats.chars}`;

    const hasInput = sourceText.length > 0;
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
    clearBtn.disabled = !hasInput;
    applyBtn.disabled = !outText || outText === sourceText;
    copyBtn.disabled = !outText;
    exportBtn.disabled = !hasInput;

    statusHandle.changesEl.textContent =
      sourceText === lastSavedText ? t('wb.noChanges') : t('wb.common.modified');
    statusHandle.selectionEl.textContent = t('wb.text.statusWordsChars', { words: inStats.words, chars: inStats.chars });
    statusHandle.pagesEl.textContent = t('wb.text.statusLines', { count: outStats.lines });
    statusHandle.zoomEl.textContent = mode === 'clean-text' ? `.${cleanFormat}` : lineOpts.sortOrder;

    if (showExportNote && lastExportedBlob) {
      exportNoteBar.hidden = false;
      exportNoteBar.innerHTML = '';
      const msg = document.createElement('span');
      msg.textContent = t('wb.common.exportedFile', { name: lastExportedName, size: `${lastExportedBlob.size} B` });
      const acts = document.createElement('div');
      acts.className = 'wb-export-note-actions';
      if (host.onStageOutput) {
        const stageBtn = document.createElement('button');
        stageBtn.type = 'button';
        stageBtn.className = 'wb-btn';
        stageBtn.textContent = t('panel.useInWorkspace');
        stageBtn.addEventListener('click', () => {
          if (!lastExportedBlob) return;
          host.onStageOutput?.(new File([lastExportedBlob], lastExportedName, { type: lastExportedBlob.type }));
          host.announce(t('wb.stagedAnnounce'));
        });
        acts.appendChild(stageBtn);
      }
      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'wb-btn';
      dismissBtn.textContent = t('wb.dismiss');
      dismissBtn.addEventListener('click', () => {
        showExportNote = false;
        updateOutput();
      });
      acts.appendChild(dismissBtn);
      exportNoteBar.append(msg, acts);
      if (host.onSwitchTool) {
        const outFile = new File([lastExportedBlob], lastExportedName, { type: lastExportedBlob.type });
        const contBar = createContinueWithBar({
          currentToolId: host.tool.id,
          outputFile: outFile,
          onSelectTool: (nextTool, file) => {
            host.requestClose();
            host.onSwitchTool?.(nextTool, [file]);
          }
        });
        if (contBar) exportNoteBar.appendChild(contBar);
      }
    } else {
      exportNoteBar.hidden = true;
    }
  }

  function syncLayout(): void {
    inspectorPanel.hidden = inspectorCollapsed;
    toggleInspectorBtn.setAttribute('aria-pressed', String(!inspectorCollapsed));
    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    drawerScrim.hidden = !(w <= 1080 && !inspectorCollapsed);
  }

  function handleExport(): void {
    if (!sourceText) return;
    const outText = mode === 'clean-text' ? cleanPlainText(sourceText) : computeOutput().text;
    const ext = mode === 'clean-text' ? cleanFormat : 'txt';
    const mime = ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const base = sourceName.replace(/\.[^.]+$/, '') || mode;
    const outName = `${base}-${mode === 'clean-text' ? 'cleaned' : 'lines'}.${ext}`;
    const blob = new Blob([outText], { type: mime });
    lastExportedBlob = blob;
    lastExportedName = outName;
    showExportNote = true;
    lastSavedText = sourceText;
    host.setDirty(false);
    host.onExport({ name: outName, blob });
    host.announce(t('wb.common.exportedFile', { name: outName, size: `${blob.size} B` }));
    updateOutput();
  }

  textarea.addEventListener('input', () => pushSource(textarea.value, true));
  undoBtn.addEventListener('click', () => {
    const prev = undoStack.pop();
    if (prev !== undefined) {
      redoStack.push(sourceText);
      sourceText = prev;
      textarea.value = prev;
      host.setDirty(sourceText !== lastSavedText);
      updateOutput();
    }
  });
  redoBtn.addEventListener('click', () => {
    const next = redoStack.pop();
    if (next !== undefined) {
      undoStack.push(sourceText);
      sourceText = next;
      textarea.value = next;
      host.setDirty(sourceText !== lastSavedText);
      updateOutput();
    }
  });
  openBtn.addEventListener('click', () => fileInput.click());
  sampleBtn.addEventListener('click', () => {
    const sample =
      mode === 'clean-text'
        ? '  Draft   manuscript   notes  \n"Straight quotes"   and extra   spaces   \n\n\nTrailing whitespace   '
        : 'zeta\nalpha\nalpha\nbeta\n  delta  \n';
    pushSource(sample, true);
  });
  clearBtn.addEventListener('click', () => pushSource('', true));
  applyBtn.addEventListener('click', () => {
    const { text } = computeOutput();
    if (text) pushSource(text, true);
  });
  copyBtn.addEventListener('click', async () => {
    const { text } = computeOutput();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toolbarHint.textContent = t('wb.common.copied');
      host.announce(t('wb.common.copied'));
    } catch {
      toolbarHint.textContent = t('wb.common.copyUnavailable');
    }
  });
  toggleInspectorBtn.addEventListener('click', () => {
    inspectorCollapsed = !inspectorCollapsed;
    syncLayout();
  });
  drawerScrim.addEventListener('click', () => {
    inspectorCollapsed = true;
    syncLayout();
  });

  const onResize = () => {
    if (window.innerWidth <= 1080 && !inspectorCollapsed) {
      inspectorCollapsed = true;
    }
    syncLayout();
  };
  window.addEventListener('resize', onResize);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    sourceName = file.name;
    headerHandle.setDocBadge(file.name);
    const loaded = await readTextFromFile(file);
    if (!destroyed) pushSource(loaded, true);
  });

  if (host.initialFiles.length > 0) {
    const first = host.initialFiles[0];
    sourceName = first.name;
    headerHandle.setDocBadge(first.name);
    const loaded = await readTextFromFile(first);
    if (!destroyed) {
      sourceText = loaded;
      lastSavedText = loaded;
      textarea.value = loaded;
    }
  }

  syncLayout();
  updateOutput();
  textarea.focus();

  return {
    destroy() {
      destroyed = true;
      headerHandle.destroy();
      window.removeEventListener('resize', onResize);
      container.innerHTML = '';
    }
  };
}
