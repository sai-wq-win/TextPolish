import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { xmlFormatterTool, formatXml } from './xml-formatter';

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error((r as { error?: { message?: string } }).error?.message ?? 'expected ok');
  return r as Extract<T, { ok: true }>;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

interface Attr { name: string; value: string; }
interface XmlEl {
  nodeType: number;
  nodeName: string;
  tagName: string;
  textContent: string;
  childNodes: XmlEl[];
  attributes: Attr[];
  parentElement: XmlEl | null;
  children: XmlEl[];
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
  remove(): void;
  appendChild(child: XmlEl): XmlEl;
  querySelectorAll(selector: string): XmlEl[];
}

function createXmlEl(tagName: string, parent: XmlEl | null): XmlEl {
  const el: XmlEl = {
    nodeType: ELEMENT_NODE,
    nodeName: tagName,
    tagName,
    textContent: '',
    childNodes: [],
    attributes: [],
    parentElement: parent,
    children: [],
    setAttribute(name: string, value: string) { el.attributes.push({ name, value }); },
    getAttribute(name: string) { return el.attributes.find(a => a.name === name)?.value ?? null; },
    removeAttribute(name: string) { el.attributes = el.attributes.filter(a => a.name !== name); },
    remove() { const p = el.parentElement; if (p) { p.childNodes = p.childNodes.filter(n => n !== el); p.children = p.children.filter(c => c !== el); } },
    appendChild(child: XmlEl) { el.childNodes.push(child); el.children.push(child); return child; },
    querySelectorAll(selector: string) {
      const tag = selector.toLowerCase();
      const out: XmlEl[] = [];
      const walk = (n: XmlEl) => {
        if (n.tagName.toLowerCase() === tag) out.push(n);
        for (const c of n.childNodes) walk(c);
      };
      walk(el);
      return out;
    }
  };
  return el;
}

const voidXml = new Set(['br', 'hr', 'img']);

interface ParseResult { root: XmlEl | null; error: { line: number; column: number; message: string } | null; }

function parseXmlShim(xml: string): ParseResult {
  const root = createXmlEl('__root__', null);
  const stack: XmlEl[] = [root];
  let current: XmlEl = root;
  let i = 0;
  const n = xml.length;
  while (i < n) {
    if (xml[i] === '<') {
      if (xml.startsWith('<![CDATA[', i)) {
        const endCdata = xml.indexOf(']]>', i + 9);
        if (endCdata === -1) return { root: null, error: { line: 1, column: i + 1, message: 'Unclosed CDATA' } };
        const value = xml.slice(i + 9, endCdata);
        const cn: XmlEl & { nodeValue?: string } = {
          nodeType: 4, nodeName: '#cdata-section', tagName: '#cdata-section', textContent: value, nodeValue: value,
          childNodes: [], attributes: [], parentElement: current, children: [],
          setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, remove() {},
          appendChild() { return this; }, querySelectorAll() { return []; }
        };
        current.appendChild(cn);
        i = endCdata + 3;
        continue;
      }
      const close = xml.indexOf('>', i);
      if (close === -1) {
        return { root: null, error: { line: 1, column: i + 1, message: 'Unclosed tag' } };
      }
      const tagContent = xml.slice(i + 1, close).trim();
      i = close + 1;
      if (tagContent.startsWith('!') || tagContent.startsWith('?')) continue;
      if (tagContent.startsWith('/')) {
        const tag = tagContent.slice(1).trim();
        if (stack.length > 1 && stack[stack.length - 1].tagName === tag) { stack.pop(); current = stack[stack.length - 1]; }
        else return { root: null, error: { line: 1, column: i + 1, message: `Unexpected close tag </${tag}>` } };
        continue;
      }
      const isSelfClosing = tagContent.endsWith('/');
      const [tagName] = tagContent.replace(/\/$/, '').split(/\s+/);
      const el = createXmlEl(tagName, current);
      const attrStr = tagContent.slice(tagName.length).replace(/\/$/, '');
      const attrRegex = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(attrStr)) !== null) {
        const decoded = m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
        el.attributes.push({ name: m[1], value: decoded });
      }
      current.appendChild(el);
      if (!isSelfClosing && !voidXml.has(tagName.toLowerCase())) { stack.push(el); current = el; }
    } else {
      const next = xml.indexOf('<', i);
      const text = next === -1 ? xml.slice(i) : xml.slice(i, next);
      if (text.trim()) {
        const tn: XmlEl = {
          nodeType: TEXT_NODE, nodeName: '#text', tagName: '#text', textContent: text,
          childNodes: [], attributes: [], parentElement: current, children: [],
          setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, remove() {},
          appendChild() { return this; }, querySelectorAll() { return []; }
        };
        current.appendChild(tn);
        current.textContent += text;
      }
      i = next === -1 ? n : next;
    }
  }
  if (stack.length > 1) {
    const unclosed = stack[stack.length - 1].tagName;
    return { root: null, error: { line: 1, column: n, message: `Unclosed tag <${unclosed}>` } };
  }
  return { root: root.children[0] ?? null, error: null };
}

const realDOMParser = globalThis.DOMParser as typeof DOMParser | undefined;
class ShimDOMParser {
  parseFromString(xml: string, _type: string) {
    const parsed = parseXmlShim(xml);
    const docEl = parsed.root;
    const errorEl = parsed.error
      ? {
          nodeType: ELEMENT_NODE, nodeName: 'parsererror', tagName: 'parsererror', textContent: parsed.error.message,
          childNodes: [], attributes: [], parentElement: null, children: [],
          setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, remove() {},
          appendChild() { return this; }, querySelectorAll() { return []; }
        }
      : null;
    return {
      documentElement: docEl,
      querySelector: (selector: string) => selector === 'parsererror' ? errorEl : (docEl?.querySelectorAll(selector)[0] ?? null),
      querySelectorAll: (selector: string) => selector === 'parsererror' ? (errorEl ? [errorEl] : []) : (docEl?.querySelectorAll(selector) ?? [])
    } as unknown as Document;
  }
}

beforeAll(() => { if (typeof globalThis.DOMParser === 'undefined') (globalThis as any).DOMParser = ShimDOMParser; });
afterAll(() => { if (realDOMParser !== undefined) (globalThis as any).DOMParser = realDOMParser; else delete (globalThis as any).DOMParser; });

describe('xml-formatter', () => {
  it('formats XML with indentation', () => {
    const out = ok(formatXml('<root><child attr="1">text</child></root>', 'format', '2'));
    expect(out.result).toContain('<root>');
    expect(out.result).toContain('<child attr="1">');
    expect(out.result).toContain('text');
    expect(out.result).toContain('</root>');
  });

  it('minifies XML', () => {
    const out = ok(formatXml('<root>  <child>text</child>  </root>', 'minify', '2'));
    expect(out.result).not.toContain('\n');
    expect(out.result).toContain('<root><child>text</child></root>');
  });

  it('validates XML', () => {
    const out = ok(formatXml('<root><child/></root>', 'validate', '2'));
    expect(out.result).toBe('Valid XML.');
  });

  it('reports malformed XML with an error message', () => {
    const out = formatXml('<root><unclosed>', 'format', '2');
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error.line).toBeGreaterThanOrEqual(1);
      expect(out.error.message.length).toBeGreaterThan(0);
    }
  });

  it('rejects nested DOCTYPE (XXE prevention)', () => {
    const out = formatXml('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>', 'format', '2');
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error.message).toMatch(/DOCTYPE|XXE/i);
    }
  });

  it('preserves CDATA sections and XML-escapes attributes and text', () => {
    const withCdata = ok(formatXml('<root note="a&amp;b"><![CDATA[<raw>&text</raw>]]></root>', 'format', '2'));
    expect(withCdata.result).toContain('<![CDATA[<raw>&text</raw>]]>');
    expect(withCdata.result).toContain('note="a&amp;b"');
  });

  it('empty input returns empty', () => {
    const out = ok(formatXml('', 'format', '2'));
    expect(out.result).toBe('');
  });

  it('tool.run produces an output file with correct "XML formatted" spelling', async () => {
    const result = await xmlFormatterTool.run([], {
      values: { xmlInput: '<root><child/></root>', action: 'format', indent: '2' },
      signal: undefined
    });
    expect(result.summary).toMatch(/^XML formatted \(/);
    expect(result.summary).not.toContain('formated');
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('formatted.xml');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(xmlFormatterTool.run([], { values: { xmlInput: '<root/>' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
