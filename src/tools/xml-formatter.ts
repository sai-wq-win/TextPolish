import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const CDATA_SECTION_NODE = 4;

interface XmlError {
  line: number;
  column: number;
  message: string;
}

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(value: string): string {
  return escapeXmlText(value).replace(/"/g, '&quot;');
}

/**
 * Parses XML while explicitly rejecting DOCTYPE/DTD declarations (bracket-aware XXE protection).
 * Preserves CDATA sections and prevents nested `<!ENTITY ...>` inside `[...]` from corrupting parsing.
 */
function parseXml(xml: string): { ok: true; doc: Document } | { ok: false; error: XmlError } {
  if (/<!DOCTYPE\b/i.test(xml)) {
    return {
      ok: false,
      error: {
        line: 1,
        column: 1,
        message: 'DOCTYPE / DTD declarations are blocked for XXE safety.'
      }
    };
  }
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml');
  } catch (err) {
    return { ok: false, error: { line: 1, column: 1, message: err instanceof Error ? err.message : 'Invalid XML' } };
  }
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    const text = parserError.textContent ?? '';
    const lineMatch = text.match(/line\s+(\d+)/i);
    const colMatch = text.match(/column\s+(\d+)/i);
    return {
      ok: false,
      error: {
        line: lineMatch ? Number(lineMatch[1]) : 1,
        column: colMatch ? Number(colMatch[1]) : 1,
        message: text.replace(/^\s*/, '')
      }
    };
  }
  return { ok: true, doc };
}

function formatNode(node: Node, indent: string, level: number): string {
  const pad = indent.repeat(level);
  if (node.nodeType === CDATA_SECTION_NODE) {
    return `${pad}<![CDATA[${node.nodeValue ?? ''}]]>`;
  }
  if (node.nodeType === TEXT_NODE) {
    const text = node.textContent ?? '';
    return text.trim() ? `${pad}${escapeXmlText(text.trim())}` : '';
  }
  if (node.nodeType !== ELEMENT_NODE) return '';
  const el = node as Element;
  const children = Array.from(el.childNodes);
  const hasChildren = children.some(
    c =>
      c.nodeType === ELEMENT_NODE ||
      c.nodeType === CDATA_SECTION_NODE ||
      (c.nodeType === TEXT_NODE && (c.textContent ?? '').trim())
  );
  const attrs = Array.from(el.attributes).map(a => ` ${a.name}="${escapeXmlAttr(a.value)}"`).join('');
  if (!hasChildren) return `${pad}<${el.tagName}${attrs} />`;
  const inner = children.map(c => formatNode(c, indent, level + 1)).filter(Boolean).join('\n');
  return `${pad}<${el.tagName}${attrs}>\n${inner}\n${pad}</${el.tagName}>`;
}

function minifyNode(node: Node): string {
  if (node.nodeType === CDATA_SECTION_NODE) {
    return `<![CDATA[${node.nodeValue ?? ''}]]>`;
  }
  if (node.nodeType === TEXT_NODE) {
    const text = node.textContent ?? '';
    return text.trim() ? escapeXmlText(text.trim()) : '';
  }
  if (node.nodeType !== ELEMENT_NODE) return '';
  const el = node as Element;
  const attrs = Array.from(el.attributes).map(a => ` ${a.name}="${escapeXmlAttr(a.value)}"`).join('');
  const children = Array.from(el.childNodes).map(c => minifyNode(c)).filter(Boolean).join('');
  return `<${el.tagName}${attrs}>${children}</${el.tagName}>`;
}

export function formatXml(xml: string, mode: 'format' | 'minify' | 'validate', indent: '2' | '4' | 'tab'): { ok: true; result: string } | { ok: false; error: XmlError } {
  const parsed = parseXml(xml);
  if (!parsed.ok) return parsed;
  const doc = parsed.doc;
  const docEl = doc.documentElement;
  if (!docEl) return { ok: true, result: '' };

  const indentChar = indent === 'tab' ? '\t' : indent === '4' ? '    ' : '  ';
  if (mode === 'validate') return { ok: true, result: 'Valid XML.' };
  if (mode === 'minify') return { ok: true, result: minifyNode(docEl) };
  return { ok: true, result: formatNode(docEl, indentChar, 0) };
}

export const xmlFormatterTool: Tool = {
  id: 'xml-formatter',
  name: 'XML Formatter & Validator',
  accepts: ['.xml', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Format, minify, and validate XML with line/column error reporting and XXE protection.',
  icon: '<path d="M20 6H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z"/><polyline points="16 2 16 8 20 8"/><polyline points="8 22 8 16 4 16"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'xmlInput',
      label: 'XML to format',
      defaultValue: '',
      placeholder: 'Paste XML here to format, minify, or validate locally…'
    },
    {
      type: 'select',
      key: 'action',
      label: 'Action',
      defaultValue: 'format',
      choices: [
        { value: 'format', label: 'Format' },
        { value: 'minify', label: 'Minify' },
        { value: 'validate', label: 'Validate only' }
      ]
    },
    {
      type: 'select',
      key: 'indent',
      label: 'Indentation',
      defaultValue: '2',
      choices: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
        { value: 'tab', label: 'Tab' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let xml = '';
    if (files.length > 0) {
      xml = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      xml = String(options.values.xmlInput ?? '');
    }
    throwIfAborted(options.signal);

    const action = String(options.values.action ?? 'format') as 'format' | 'minify' | 'validate';
    const indent = String(options.values.indent ?? '2') as '2' | '4' | 'tab';

    const result = formatXml(xml, action, indent);
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'XML validation failed',
        previewText: `Line ${result.error.line}, column ${result.error.column}: ${result.error.message}`,
        copyableItems: [],
        outputs: []
      };
    }

    const output = result.result;
    const preview = output.length > 4000 ? `${output.slice(0, 4000)}\n…` : output;
    return {
      summary:
        action === 'validate'
          ? 'Valid XML.'
          : action === 'minify'
            ? `XML minified (${output.length} bytes).`
            : `XML formatted (${output.length} bytes).`,
      previewText: preview || '(empty)',
      copyableItems: [output],
      outputs: [
        {
          name: action === 'minify' ? 'minified.xml' : 'formatted.xml',
          blob: new Blob([output], { type: 'application/xml;charset=utf-8' })
        }
      ]
    };
  }
};
