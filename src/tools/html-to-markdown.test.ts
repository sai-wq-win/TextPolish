import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { htmlToMarkdown, htmlToMarkdownTool } from './html-to-markdown';

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

interface Attr { name: string; value: string; }
interface MinimalElement {
  nodeType: number;
  nodeName: string;
  tagName: string;
  textContent: string;
  childNodes: MinimalElement[];
  attributes: Attr[];
  parentElement: MinimalElement | null;
  children: MinimalElement[];
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
  remove(): void;
  appendChild(child: MinimalElement): MinimalElement;
  querySelector(selector: string): MinimalElement | null;
  querySelectorAll(selector: string): MinimalElement[];
  getElementsByTagName(tag: string): MinimalElement[];
}

function attrValue(el: MinimalElement, name: string): string | null {
  const a = el.attributes.find(a => a.name.toLowerCase() === name.toLowerCase());
  return a ? a.value : null;
}

function createEl(tagName: string, parent: MinimalElement | null): MinimalElement {
  const el: MinimalElement = {
    nodeType: ELEMENT_NODE,
    nodeName: tagName,
    tagName: tagName.toUpperCase(),
    textContent: '',
    childNodes: [],
    attributes: [],
    parentElement: parent,
    children: [],
    setAttribute(name: string, value: string) { this.attributes.push({ name, value }); },
    getAttribute(name: string) { return attrValue(this, name); },
    removeAttribute(name: string) { this.attributes = this.attributes.filter(a => a.name.toLowerCase() !== name.toLowerCase()); },
    remove() { const p = this.parentElement; if (p) { p.childNodes = p.childNodes.filter(n => n !== this); p.children = p.children.filter(c => c !== this); } },
    appendChild(child: MinimalElement) { this.childNodes.push(child); if (child.nodeType === ELEMENT_NODE) this.children.push(child); return child; },
    querySelector(selector: string) {
      const tag = selector.replace(/[.#\[\]=]/g, '').toLowerCase();
      let found: MinimalElement | null = null;
      const walk = (n: MinimalElement) => {
        if (found) return;
        if (n.tagName.toLowerCase() === tag) { found = n; return; }
        for (const c of n.childNodes) walk(c);
      };
      walk(this);
      return found;
    },
    querySelectorAll(selector: string) {
      const tag = selector.replace(/[.#\[\]=]/g, '').toLowerCase();
      const out: MinimalElement[] = [];
      const walk = (n: MinimalElement) => {
        if (n.tagName.toLowerCase() === tag) out.push(n);
        for (const c of n.childNodes) walk(c);
      };
      walk(this);
      return out;
    },
    getElementsByTagName(tag: string) {
      const out: MinimalElement[] = [];
      const walk = (n: MinimalElement) => {
        if (n.tagName.toLowerCase() === tag.toLowerCase()) out.push(n);
        for (const c of n.childNodes) walk(c);
      };
      walk(this);
      return out;
    }
  };
  return el;
}

const voidElements = new Set(['br', 'hr', 'img']);

function parseHTML(html: string): MinimalElement {
  const root = createEl('html', null);
  const stack: MinimalElement[] = [root];
  let current: MinimalElement = root;
  let i = 0;

  while (i < html.length) {
    if (html[i] === '<') {
      const close = html.indexOf('>', i);
      if (close === -1) {
        const text = html.slice(i);
        if (text.trim()) current.textContent += text;
        break;
      }
      const tagContent = html.slice(i + 1, close).trim();
      i = close + 1;

      if (tagContent.startsWith('/')) {
        const tag = tagContent.slice(1).trim().toLowerCase();
        if (stack.length > 1 && stack[stack.length - 1].tagName.toLowerCase() === tag) {
          stack.pop();
          current = stack[stack.length - 1];
        }
        continue;
      }

      const [tagName] = tagContent.split(/\s+/);
      const isVoid = voidElements.has(tagName.toLowerCase());
      const el = createEl(tagName, current);
      current.appendChild(el);
      if (!isVoid) {
        stack.push(el);
        current = el;
      }

      // parse attributes
      const attrStr = tagContent.slice(tagName.length);
      const attrRegex = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(attrStr)) !== null) {
        el.attributes.push({ name: m[1], value: m[2] ?? m[3] ?? m[4] ?? '' });
      }
    } else {
      const next = html.indexOf('<', i);
      const text = next === -1 ? html.slice(i) : html.slice(i, next);
      if (text.trim()) {
        const textNode: MinimalElement = {
          nodeType: TEXT_NODE,
          nodeName: '#text',
          tagName: '#text',
          textContent: text,
          childNodes: [],
          attributes: [],
          parentElement: current,
          children: [],
          setAttribute() {},
          getAttribute() { return null; },
          removeAttribute() {},
          remove() { const p = this.parentElement; if (p) { p.childNodes = p.childNodes.filter(n => n !== this); p.children = p.children.filter(c => c !== this); } },
          appendChild() { return this; },
          querySelector() { return null; },
          querySelectorAll() { return []; },
          getElementsByTagName() { return []; }
        };
        current.appendChild(textNode);
        current.textContent += text;
      }
      i = next === -1 ? html.length : next;
    }
  }

  const body = createEl('body', root);
  body.childNodes = root.childNodes.slice();
  body.children = root.children.slice();
  for (const c of body.childNodes) c.parentElement = body;
  root.childNodes = [body];
  root.children = [body];
  return root;
}

const realDOMParser = globalThis.DOMParser as typeof DOMParser | undefined;

class ShimDOMParser {
  parseFromString(html: string, _type: string) {
    const root = parseHTML(html);
    const body = root.children[0];
    return {
      documentElement: root,
      body,
      querySelectorAll: (selector: string) => root.querySelectorAll(selector),
      getElementsByTagName: (tag: string) => root.getElementsByTagName(tag),
      createElement: (tag: string) => createEl(tag, null)
    } as unknown as Document;
  }
}

beforeAll(() => {
  if (typeof globalThis.DOMParser === 'undefined') {
    (globalThis as any).DOMParser = ShimDOMParser;
  }
});

afterAll(() => {
  if (realDOMParser !== undefined) {
    (globalThis as any).DOMParser = realDOMParser;
  } else {
    delete (globalThis as any).DOMParser;
  }
});

describe('html-to-markdown', () => {
  it('converts headings and paragraphs', () => {
    const md = htmlToMarkdown('<h1>Title</h1><p>Hello world</p>');
    expect(md).toContain('# Title');
    expect(md).toContain('Hello world');
  });

  it('converts links and images', () => {
    const md = htmlToMarkdown('<a href="https://example.com">link</a><img src="img.png" alt="an image">');
    expect(md).toContain('[link](https://example.com)');
    expect(md).toContain('![an image](img.png)');
  });

  it('converts lists', () => {
    const md = htmlToMarkdown('<ul><li>one</li><li>two</li></ul><ol><li>a</li><li>b</li></ol>');
    expect(md).toContain('- one');
    expect(md).toContain('- two');
    expect(md).toContain('1. a');
    expect(md).toContain('2. b');
  });

  it('converts bold/emphasis/code', () => {
    const md = htmlToMarkdown('<strong>bold</strong><em>italic</em><code>code</code>');
    expect(md).toContain('**bold**');
    expect(md).toContain('*italic*');
    expect(md).toContain('`code`');
  });

  it('converts tables', () => {
    const md = htmlToMarkdown('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>');
    expect(md).toContain('| A | B |');
    expect(md).toContain('| --- | --- |');
    expect(md).toContain('| 1 | 2 |');
  });

  it('converts code blocks', () => {
    const md = htmlToMarkdown('<pre><code class="language-ts">const x = 1;</code></pre>');
    expect(md).toContain('```ts');
    expect(md).toContain('const x = 1;');
  });

  it('removes script and style elements (XSS-safe)', () => {
    const md = htmlToMarkdown('<script>alert(1)</script><style>body{}</style><p>safe</p>');
    expect(md).not.toContain('alert');
    expect(md).not.toContain('<script');
    expect(md).toContain('safe');
  });

  it('strips scriptable URLs and event handlers', () => {
    const md = htmlToMarkdown('<a href="javascript:alert(1)" onclick="bad()">x</a>');
    expect(md).not.toContain('javascript:');
    expect(md).not.toContain('onclick');
  });

  it('empty input returns empty', () => {
    expect(htmlToMarkdown('')).toBe('');
    expect(htmlToMarkdown('   ')).toBe('');
  });

  it('tool.run produces a markdown output file', async () => {
    const result = await htmlToMarkdownTool.run([], {
      values: { htmlInput: '<p>hello</p>', preserveCode: 'true' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('converted.md');
    expect(result.previewText).toContain('hello');
  });

  it('reads HTML from a file', async () => {
    const file = new File(['<p>from file</p>'], 'in.html', { type: 'text/html' });
    const result = await htmlToMarkdownTool.run([file], {
      values: { htmlInput: '', preserveCode: 'true' },
      signal: undefined
    });
    expect(result.previewText).toContain('from file');
  });

  it('strips obfuscated scriptable URLs (java\\tscript:)', () => {
    const md = htmlToMarkdown('<a href="java\tscript:alert(1)">click</a>');
    expect(md).not.toContain('javascript:');
    expect(md).not.toContain('script:');
    expect(md).toContain('[click]()');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(htmlToMarkdownTool.run([], { values: { htmlInput: '<p>x</p>' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
