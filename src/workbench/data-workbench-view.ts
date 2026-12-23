import { t } from '../i18n';
import { getToolName } from '../i18n/tool-i18n';
import { csvToJson, jsonToCsv, parseCsvStrict, type CsvJsonDirection } from '../tools/csv-json';
import { formatJsonText, type JsonFormatMode, type JsonIndent } from '../tools/json-format';
import type { WorkbenchHostContext, WorkbenchSession } from '../tools/types';
import { formatBytes, readTextFromFile } from '../utils/format';
import {
  createContinueWithBar,
  createIconButton,
  createPanelSection,
  createStatusBar,
  createSwitch,
  createWorkbenchHeader
} from './shell';

export type DataWorkbenchMode = 'csv-json' | 'json-format';

function renderJsonTreeNode(key: string | null, value: unknown, depth = 0): HTMLElement {
  const row = document.createElement('div');
  if (depth > 0) row.className = 'wb-tree-node';

  const line = document.createElement('div');
  if (key !== null) {
    const kSpan = document.createElement('span');
    kSpan.className = 'wb-tree-key';
    kSpan.textContent = `${key}: `;
    line.appendChild(kSpan);
  }

  if (value !== null && typeof value === 'object') {
    const isArr = Array.isArray(value);
    const entries = isArr
      ? value.map((v, i) => [String(i), v] as const)
      : Object.entries(value as Record<string, unknown>);
    const summary = document.createElement('span');
    summary.className = 'wb-tree-val';
    summary.textContent = isArr ? `Array(${entries.length})` : `Object(${entries.length})`;
    line.appendChild(summary);
    row.appendChild(line);

    const limit = Math.min(entries.length, 60);
    for (let i = 0; i < limit; i++) {
      row.appendChild(renderJsonTreeNode(entries[i][0], entries[i][1], depth + 1));
    }
    if (entries.length > limit) {
      const more = document.createElement('div');
      more.className = 'wb-tree-node wb-tree-val';
      more.textContent = t('wb.data.moreItems', { count: entries.length - limit });
      row.appendChild(more);
    }
    return row;
  }

  const vSpan = document.createElement('span');
  vSpan.className = 'wb-tree-val';
  vSpan.textContent = typeof value === 'string' ? JSON.stringify(value) : String(value);
  line.appendChild(vSpan);
  row.appendChild(line);
  return row;
}

export async function mountDataWorkbench(
  host: WorkbenchHostContext,
  mode: DataWorkbenchMode
): Promise<WorkbenchSession> {
  const { container } = host;
  container.innerHTML = '';

  let sourceText = '';
  let lastSavedText = '';
  let undoStack: string[] = [];
  let redoStack: string[] = [];
  let direction: CsvJsonDirection = 'csv-to-json';
  let delimiter = ',';
  let hasHeader = true;
  let jsonMode: JsonFormatMode = 'pretty';
  let jsonIndent: JsonIndent = '2';
  let resultView: 'structured' | 'code' = 'structured';
  let inspectorCollapsed = typeof window !== 'undefined' && window.innerWidth <= 1080;
  let destroyed = false;
  let showExportNote = false;
  let lastExportedBlob: Blob | null = null;
  let lastExportedName = '';
  let lastFormattedOutput = '';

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
      sourceText
        ? [
            new File(
              [sourceText],
              mode === 'csv-json' ? (direction === 'csv-to-json' ? 'data.csv' : 'data.json') : 'data.json',
              { type: 'text/plain;charset=utf-8' }
            )
          ]
        : [],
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

  // Mode buttons
  let dirCsvBtn: HTMLButtonElement | null = null;
  let dirJsonBtn: HTMLButtonElement | null = null;
  let prettyBtn: HTMLButtonElement | null = null;
  let minifyBtn: HTMLButtonElement | null = null;
  let validateBtn: HTMLButtonElement | null = null;

  if (mode === 'csv-json') {
    dirCsvBtn = createIconButton({
      label: 'CSV → JSON',
      textLabel: 'CSV → JSON',
      dataAttr: 'data-wb-dir-csv',
      pressed: true,
      onClick: () => {
        direction = 'csv-to-json';
        refreshResult();
      }
    });
    dirJsonBtn = createIconButton({
      label: 'JSON → CSV',
      textLabel: 'JSON → CSV',
      dataAttr: 'data-wb-dir-json',
      pressed: false,
      onClick: () => {
        direction = 'json-to-csv';
        refreshResult();
      }
    });
    toolbarRow.append(dirCsvBtn, dirJsonBtn, makeSep());
  } else {
    prettyBtn = createIconButton({
      label: t('wb.data.pretty'),
      textLabel: t('wb.data.pretty'),
      dataAttr: 'data-wb-mode-pretty',
      pressed: true,
      onClick: () => {
        jsonMode = 'pretty';
        refreshResult();
      }
    });
    minifyBtn = createIconButton({
      label: t('wb.data.minify'),
      textLabel: t('wb.data.minify'),
      dataAttr: 'data-wb-mode-minify',
      pressed: false,
      onClick: () => {
        jsonMode = 'minify';
        refreshResult();
      }
    });
    validateBtn = createIconButton({
      label: t('wb.data.validate'),
      textLabel: t('wb.data.validate'),
      dataAttr: 'data-wb-mode-validate',
      pressed: false,
      onClick: () => {
        jsonMode = 'validate';
        refreshResult();
      }
    });
    toolbarRow.append(prettyBtn, minifyBtn, validateBtn, makeSep());
  }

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
  const syncUndoRedo = () => {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  };
  const pushSource = (nextText: string, recordUndo = true) => {
    if (recordUndo && nextText !== sourceText) {
      undoStack.push(sourceText);
      if (undoStack.length > 50) undoStack.shift();
      redoStack = [];
    }
    sourceText = nextText;
    if (textarea.value !== nextText) textarea.value = nextText;
    host.setDirty(sourceText !== lastSavedText);
    syncUndoRedo();
    refreshResult();
  };
  undoBtn.addEventListener('click', () => {
    const prev = undoStack.pop();
    if (prev !== undefined) {
      redoStack.push(sourceText);
      sourceText = prev;
      textarea.value = prev;
      host.setDirty(sourceText !== lastSavedText);
      syncUndoRedo();
      refreshResult();
    }
  });
  redoBtn.addEventListener('click', () => {
    const next = redoStack.pop();
    if (next !== undefined) {
      undoStack.push(sourceText);
      sourceText = next;
      textarea.value = next;
      host.setDirty(sourceText !== lastSavedText);
      syncUndoRedo();
      refreshResult();
    }
  });
  toolbarRow.append(undoBtn, redoBtn, makeSep());

  const structuredViewBtn = createIconButton({
    label: mode === 'csv-json' ? t('wb.data.table') : t('wb.data.tree'),
    textLabel: mode === 'csv-json' ? t('wb.data.table') : t('wb.data.tree'),
    dataAttr: 'data-wb-view-structured',
    pressed: true,
    onClick: () => {
      resultView = 'structured';
      refreshResult();
    }
  });
  const codeViewBtn = createIconButton({
    label: t('wb.data.code'),
    textLabel: t('wb.data.code'),
    dataAttr: 'data-wb-view-code',
    pressed: false,
    onClick: () => {
      resultView = 'code';
      refreshResult();
    }
  });

  const openBtn = createIconButton({
    label: t('wb.common.openFile'),
    textLabel: t('wb.common.openFile'),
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
  const copyBtn = createIconButton({
    label: t('wb.common.copy'),
    textLabel: t('wb.common.copy'),
    dataAttr: 'data-wb-copy'
  });

  const toolbarHint = document.createElement('span');
  toolbarHint.className = 'wb-toolbar-hint';
  toolbarHint.textContent = mode === 'csv-json' ? t('wb.data.csvHint') : t('wb.data.jsonHint');

  const toggleInspectorBtn = createIconButton({
    label: t('wb.common.options'),
    textLabel: t('wb.common.options'),
    dataAttr: 'data-wb-toggle-inspector',
    pressed: !inspectorCollapsed
  });

  toolbarRow.append(
    structuredViewBtn,
    codeViewBtn,
    makeSep(),
    openBtn,
    sampleBtn,
    clearBtn,
    copyBtn,
    toolbarHint,
    toggleInspectorBtn
  );
  toolbar.appendChild(toolbarRow);

  // Body
  const body = document.createElement('div');
  body.className = 'wb-body';

  const drawerScrim = document.createElement('div');
  drawerScrim.className = 'wb-drawer-scrim';
  drawerScrim.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'wb-stage';

  const validationBanner = document.createElement('div');
  validationBanner.className = 'wb-validation-banner';
  validationBanner.setAttribute('aria-live', 'polite');
  validationBanner.dataset.wbValidation = '';

  const dataViews = document.createElement('div');
  dataViews.className = 'wb-data-views';

  // Left: Input editor
  const inputPane = document.createElement('section');
  inputPane.className = 'wb-pane';
  const inputHead = document.createElement('div');
  inputHead.className = 'wb-pane-head';
  const inputTitle = document.createElement('h3');
  inputTitle.className = 'wb-pane-title';
  inputTitle.textContent = t('wb.data.sourceInput');
  const inputMeta = document.createElement('span');
  inputMeta.className = 'wb-pane-meta';
  inputHead.append(inputTitle, inputMeta);

  const textarea = document.createElement('textarea');
  textarea.className = 'wb-editor-textarea';
  textarea.dataset.wbDataInput = '';
  textarea.setAttribute('aria-label', t('wb.data.sourceAria'));
  textarea.placeholder =
    mode === 'csv-json'
      ? t('wb.data.csvPlaceholder')
      : t('wb.data.jsonPlaceholder');
  inputPane.append(inputHead, textarea);

  // Right: Table/Tree/Code Canvas
  const resultPane = document.createElement('section');
  resultPane.className = 'wb-pane';
  const resultHead = document.createElement('div');
  resultHead.className = 'wb-pane-head';
  const resultTitle = document.createElement('h3');
  resultTitle.className = 'wb-pane-title';
  resultTitle.textContent = mode === 'csv-json' ? t('wb.data.tableOutput') : t('wb.data.treeOutput');
  const resultMeta = document.createElement('span');
  resultMeta.className = 'wb-pane-meta';
  resultHead.append(resultTitle, resultMeta);

  const resultBody = document.createElement('div');
  resultBody.style.cssText = 'display:flex;flex-direction:column;flex:1 1 auto;min-height:0;';
  resultBody.dataset.wbDataOutput = '';
  resultPane.append(resultHead, resultBody);

  dataViews.append(inputPane, resultPane);
  stage.append(validationBanner, dataViews);

  // Right Contextual Panel
  const inspectorPanel = document.createElement('aside');
  inspectorPanel.className = 'wb-inspector-panel';
  inspectorPanel.setAttribute('aria-label', t('wb.data.inspector'));
  inspectorPanel.dataset.wbInspector = '';

  const inspHead = document.createElement('div');
  inspHead.className = 'wb-panel-header';
  const inspTitle = document.createElement('span');
  inspTitle.textContent = t('wb.data.inspector');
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

  const summarySec = createPanelSection({ title: t('wb.common.summary') });
  const summaryDl = document.createElement('dl');
  summaryDl.className = 'wb-prop-grid';
  const stat1Val = document.createElement('dd');
  stat1Val.className = 'wb-prop-val';
  const stat2Val = document.createElement('dd');
  stat2Val.className = 'wb-prop-val';
  const stat3Val = document.createElement('dd');
  stat3Val.className = 'wb-prop-val';
  const addSumRow = (lbl: string, dd: HTMLElement) => {
    const dt = document.createElement('dt');
    dt.className = 'wb-prop-key';
    dt.textContent = lbl;
    summaryDl.append(dt, dd);
  };
  if (mode === 'csv-json') {
    addSumRow(t('wb.data.records'), stat1Val);
    addSumRow(t('wb.data.columnsNotes'), stat2Val);
    addSumRow(t('wb.data.outputSize'), stat3Val);
  } else {
    addSumRow(t('wb.data.rootType'), stat1Val);
    addSumRow(t('wb.data.indentation'), stat2Val);
    addSumRow(t('wb.data.outputSize'), stat3Val);
  }
  summarySec.body.appendChild(summaryDl);

  if (mode === 'csv-json') {
    const convSec = createPanelSection({ title: t('wb.data.convSettings') });
    const delimField = document.createElement('div');
    delimField.className = 'wb-field';
    const delimLbl = document.createElement('label');
    delimLbl.className = 'wb-field-label';
    delimLbl.textContent = t('wb.data.delimiter');
    delimLbl.htmlFor = 'wb-csv-delim';
    const delimSel = document.createElement('select');
    delimSel.id = 'wb-csv-delim';
    delimSel.className = 'wb-select';
    delimSel.dataset.wbCsvDelim = '';
    for (const [val, lbl] of [
      [',', t('wb.data.delimComma')],
      [';', t('wb.data.delimSemicolon')],
      ['\t', t('wb.data.delimTab')],
      ['|', t('wb.data.delimPipe')]
    ] as const) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      delimSel.appendChild(o);
    }
    delimSel.addEventListener('change', () => {
      delimiter = delimSel.value;
      refreshResult();
    });
    delimField.append(delimLbl, delimSel);

    const headerSw = createSwitch({
      label: t('wb.data.firstRowHeader'),
      checked: hasHeader,
      dataAttr: 'data-wb-csv-header',
      onChange: v => {
        hasHeader = v;
        refreshResult();
      }
    });
    convSec.body.append(delimField, headerSw.root);
    inspBody.append(convSec.root, summarySec.root);
  } else {
    const fmtSec = createPanelSection({ title: t('wb.data.jsonFormatting') });
    const indentField = document.createElement('div');
    indentField.className = 'wb-field';
    const indentLbl = document.createElement('label');
    indentLbl.className = 'wb-field-label';
    indentLbl.textContent = t('wb.data.indentation');
    indentLbl.htmlFor = 'wb-json-indent';
    const indentSel = document.createElement('select');
    indentSel.id = 'wb-json-indent';
    indentSel.className = 'wb-select';
    indentSel.dataset.wbJsonIndent = '';
    for (const [val, lbl] of [
      ['2', t('wb.data.indent2')],
      ['4', t('wb.data.indent4')],
      ['tab', t('wb.data.indentTab')]
    ] as const) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      indentSel.appendChild(o);
    }
    indentSel.addEventListener('change', () => {
      jsonIndent = indentSel.value as JsonIndent;
      refreshResult();
    });
    indentField.append(indentLbl, indentSel);
    fmtSec.body.appendChild(indentField);
    inspBody.append(fmtSec.root, summarySec.root);
  }

  inspectorPanel.append(inspHead, inspBody);
  body.append(drawerScrim, stage, inspectorPanel);

  // Export note bar
  const exportNoteBar = document.createElement('div');
  exportNoteBar.className = 'wb-export-note';
  exportNoteBar.hidden = true;

  // Two-level Quiet Status Area
  const statusHandle = createStatusBar({
    changes: t('wb.noChanges'),
    pages: t('wb.data.statusItems', { count: 0 }),
    zoom: mode === 'csv-json' ? 'CSV → JSON' : t('wb.data.pretty')
  });

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = mode === 'csv-json' ? '.csv,.tsv,.json,.txt' : '.json,.txt';
  fileInput.hidden = true;
  fileInput.dataset.wbFileInput = '';

  container.append(header, toolbar, body, exportNoteBar, statusHandle.root, fileInput);

  function renderTable(rows: string[][]): void {
    resultBody.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'wb-table-wrap';
    const table = document.createElement('table');
    table.className = 'wb-data-table';
    const thead = document.createElement('thead');
    const tbody = document.createElement('tbody');

    const headerCells = hasHeader && rows.length > 0 ? rows[0] : rows[0]?.map((_, i) => `column${i + 1}`) ?? [];
    const dataRows = hasHeader && rows.length > 0 ? rows.slice(1) : rows;

    const hr = document.createElement('tr');
    for (const h of headerCells) {
      const th = document.createElement('th');
      th.textContent = h || '—';
      hr.appendChild(th);
    }
    thead.appendChild(hr);

    const limit = Math.min(dataRows.length, 200);
    for (let i = 0; i < limit; i++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < headerCells.length; c++) {
        const td = document.createElement('td');
        td.textContent = dataRows[i][c] ?? '';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }

    table.append(thead, tbody);
    wrap.appendChild(table);
    resultBody.appendChild(wrap);
  }

  function refreshResult(): void {
    if (dirCsvBtn && dirJsonBtn) {
      dirCsvBtn.setAttribute('aria-pressed', String(direction === 'csv-to-json'));
      dirJsonBtn.setAttribute('aria-pressed', String(direction === 'json-to-csv'));
    }
    if (prettyBtn && minifyBtn && validateBtn) {
      prettyBtn.setAttribute('aria-pressed', String(jsonMode === 'pretty'));
      minifyBtn.setAttribute('aria-pressed', String(jsonMode === 'minify'));
      validateBtn.setAttribute('aria-pressed', String(jsonMode === 'validate'));
    }
    structuredViewBtn.setAttribute('aria-pressed', String(resultView === 'structured'));
    codeViewBtn.setAttribute('aria-pressed', String(resultView === 'code'));

    inputMeta.textContent = `${formatBytes(new TextEncoder().encode(sourceText).byteLength)}`;

    if (!sourceText.trim()) {
      lastFormattedOutput = '';
      validationBanner.dataset.state = 'idle';
      validationBanner.textContent =
        mode === 'csv-json'
          ? t('wb.data.csvIdle')
          : t('wb.data.jsonIdle');
      resultBody.innerHTML = '';
      const emptyEl = document.createElement('div');
      emptyEl.className = 'wb-pane-empty';
      emptyEl.textContent = t('wb.data.noDataLoaded');
      resultBody.appendChild(emptyEl);
      resultMeta.textContent = t('wb.data.zeroBytes');
      stat1Val.textContent = '—';
      stat2Val.textContent = '—';
      stat3Val.textContent = '0 B';
      copyBtn.disabled = true;
      exportBtn.disabled = true;
      clearBtn.disabled = true;
      statusHandle.pagesEl.textContent = t('wb.data.statusItems', { count: 0 });
      return;
    }

    clearBtn.disabled = false;

    try {
      if (mode === 'csv-json') {
        if (direction === 'csv-to-json') {
          const parsed = parseCsvStrict(sourceText, delimiter);
          const res = csvToJson(sourceText, { delimiter, hasHeader });
          lastFormattedOutput = res.json;
          validationBanner.dataset.state = 'ok';
          validationBanner.textContent =
            `${t('wb.data.validCsv', { records: res.recordCount })}${res.unevenRows > 0 ? t('wb.data.unevenRows', { count: res.unevenRows }) : ''}`;
          stat1Val.textContent = String(res.recordCount);
          stat2Val.textContent =
            `${t('wb.data.colsLabel', { count: parsed.rows[0]?.length ?? 0 })}${res.unevenRows ? t('wb.data.unevenSuffix', { count: res.unevenRows }) : ''}`;
          stat3Val.textContent = formatBytes(new TextEncoder().encode(res.json).byteLength);
          statusHandle.pagesEl.textContent = t('wb.data.statusRecords', { count: res.recordCount });
          statusHandle.zoomEl.textContent = 'CSV → JSON';

          if (resultView === 'structured') {
            renderTable(parsed.rows);
          } else {
            resultBody.innerHTML = '';
            const pre = document.createElement('pre');
            pre.className = 'wb-output-pre';
            pre.textContent = res.json;
            resultBody.appendChild(pre);
          }
        } else {
          const res = jsonToCsv(sourceText, { delimiter });
          lastFormattedOutput = res.csv;
          validationBanner.dataset.state = 'ok';
          validationBanner.textContent = t('wb.data.validJsonCsv', { rows: res.recordCount, cols: res.columnCount });
          stat1Val.textContent = String(res.recordCount);
          stat2Val.textContent = t('wb.data.colsLabel', { count: res.columnCount });
          stat3Val.textContent = formatBytes(new TextEncoder().encode(res.csv).byteLength);
          statusHandle.pagesEl.textContent = t('wb.data.statusRows', { count: res.recordCount });
          statusHandle.zoomEl.textContent = 'JSON → CSV';

          if (resultView === 'structured') {
            renderTable(parseCsvStrict(res.csv, delimiter).rows);
          } else {
            resultBody.innerHTML = '';
            const pre = document.createElement('pre');
            pre.className = 'wb-output-pre';
            pre.textContent = res.csv;
            resultBody.appendChild(pre);
          }
        }
      } else {
        const res = formatJsonText(sourceText, jsonMode, jsonIndent);
        lastFormattedOutput = res.formatted;
        validationBanner.dataset.state = 'ok';
        validationBanner.textContent = t('wb.data.validJson', {
          type: res.summaryType,
          size: formatBytes(res.sizeBytes)
        });
        stat1Val.textContent = res.summaryType;
        stat2Val.textContent =
          jsonIndent === 'tab' ? t('wb.data.indentTab') : jsonIndent === '4' ? t('wb.data.indent4') : t('wb.data.indent2');
        stat3Val.textContent = formatBytes(res.sizeBytes);
        statusHandle.pagesEl.textContent = res.summaryType;
        statusHandle.zoomEl.textContent = jsonMode;

        if (resultView === 'structured') {
          resultBody.innerHTML = '';
          const tree = document.createElement('div');
          tree.className = 'wb-tree-view';
          tree.appendChild(renderJsonTreeNode(null, JSON.parse(sourceText)));
          resultBody.appendChild(tree);
        } else {
          resultBody.innerHTML = '';
          const pre = document.createElement('pre');
          pre.className = 'wb-output-pre';
          pre.textContent = res.formatted;
          resultBody.appendChild(pre);
        }
      }

      resultMeta.textContent = formatBytes(new TextEncoder().encode(lastFormattedOutput).byteLength);
      copyBtn.disabled = false;
      exportBtn.disabled = false;
    } catch (err) {
      lastFormattedOutput = '';
      validationBanner.dataset.state = 'error';
      validationBanner.textContent = err instanceof Error ? err.message : t('wb.data.invalidInput');
      resultBody.innerHTML = '';
      const errEmpty = document.createElement('div');
      errEmpty.className = 'wb-pane-empty';
      errEmpty.textContent = t('wb.data.fixSyntax');
      resultBody.appendChild(errEmpty);
      resultMeta.textContent = t('wb.data.errorLabel');
      copyBtn.disabled = true;
      exportBtn.disabled = true;
    }

    statusHandle.changesEl.textContent = sourceText === lastSavedText ? t('wb.noChanges') : t('wb.common.modified');
    if (showExportNote && lastExportedBlob) {
      exportNoteBar.hidden = false;
      exportNoteBar.innerHTML = '';
      const msg = document.createElement('span');
      msg.textContent = t('wb.common.exportedFile', { name: lastExportedName, size: formatBytes(lastExportedBlob.size) });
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
        refreshResult();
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
    if (!lastFormattedOutput) return;
    const isJsonOut = mode === 'json-format' || direction === 'csv-to-json';
    const outName = mode === 'csv-json'
      ? direction === 'csv-to-json'
        ? 'converted.json'
        : 'converted.csv'
      : jsonMode === 'minify'
        ? 'formatted.min.json'
        : 'formatted.json';
    const mime = isJsonOut ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
    const blob = new Blob([lastFormattedOutput], { type: mime });
    lastExportedBlob = blob;
    lastExportedName = outName;
    showExportNote = true;
    lastSavedText = sourceText;
    host.setDirty(false);
    host.onExport({ name: outName, blob });
    host.announce(t('wb.common.exportedFile', { name: outName, size: formatBytes(blob.size) }));
    refreshResult();
  }

  textarea.addEventListener('input', () => pushSource(textarea.value, true));
  openBtn.addEventListener('click', () => fileInput.click());
  sampleBtn.addEventListener('click', () => {
    const sample =
      mode === 'csv-json'
        ? 'name,role,score\nAda Lovelace,Mathematician,98\nAlan Turing,Computer Scientist,99\nGrace Hopper,Admiral,97'
        : '{\n  "workspace": "Origin",\n  "localOnly": true,\n  "tools": ["pdf-organizer", "clean-text", "csv-json", "json-format"]\n}';
    pushSource(sample, true);
  });
  clearBtn.addEventListener('click', () => pushSource('', true));
  copyBtn.addEventListener('click', async () => {
    if (!lastFormattedOutput) return;
    try {
      await navigator.clipboard.writeText(lastFormattedOutput);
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
    if (window.innerWidth <= 1080 && !inspectorCollapsed) inspectorCollapsed = true;
    syncLayout();
  };
  window.addEventListener('resize', onResize);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    headerHandle.setDocBadge(file.name);
    if (mode === 'csv-json' && file.name.toLowerCase().endsWith('.json')) {
      direction = 'json-to-csv';
    }
    const loaded = await readTextFromFile(file);
    if (!destroyed) {
      sourceText = loaded;
      textarea.value = loaded;
      host.setDirty(sourceText !== lastSavedText);
      refreshResult();
    }
  });

  if (host.initialFiles.length > 0) {
    const first = host.initialFiles[0];
    headerHandle.setDocBadge(first.name);
    if (mode === 'csv-json' && first.name.toLowerCase().endsWith('.json')) {
      direction = 'json-to-csv';
    }
    const loaded = await readTextFromFile(first);
    if (!destroyed) {
      sourceText = loaded;
      lastSavedText = loaded;
      textarea.value = loaded;
    }
  }

  syncUndoRedo();
  syncLayout();
  refreshResult();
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
