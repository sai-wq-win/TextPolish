import { formatBytes } from '../utils/format';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export function minifyCss(css: string, preserveImportantComments = false): string {
  let out = '';
  let i = 0;
  const n = css.length;
  let inQuote: string | null = null;

  while (i < n) {
    const ch = css[i];
    if (inQuote) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inQuote = ch;
      out += ch;
      i++;
      continue;
    }

    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      const commentEnd = end === -1 ? n : end + 2;
      if (preserveImportantComments && css[i + 2] === '!') {
        out += css.slice(i, commentEnd);
      }
      i = commentEnd;
      continue;
    }

    if (/\s/.test(ch)) {
      if (out.length > 0 && !/[\s{}:;,>~+(/]$/.test(out)) {
        out += ' ';
      }
      while (i < n && /\s/.test(css[i])) i++;
      continue;
    }

    if ('{}:;,>~+)'.includes(ch) && out.endsWith(' ')) {
      out = out.slice(0, -1);
    }
    if (ch === '}' && out.endsWith(';')) {
      out = out.slice(0, -1);
    }
    out += ch;
    i++;
  }

  return out.trim();
}

export function minifyHtml(html: string, preserveComments = false): string {
  // Preserve <pre>, <code>, <textarea>, <script>, <style> raw inner whitespace
  const blocks: string[] = [];
  let tokenized = html.replace(/<(pre|code|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, match => {
    const idx = blocks.length;
    blocks.push(match);
    return `<__BLOCK_${idx}__>`;
  });

  if (!preserveComments) {
    tokenized = tokenized.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  }

  tokenized = tokenized
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .trim();

  return tokenized.replace(/<__BLOCK_(\d+)__>/g, (_m, idx) => blocks[Number(idx)] ?? '');
}

export const codeMinifyTool: Tool = {
  id: 'code-minify',
  name: 'CSS / HTML Minifier',
  accepts: ['.css', '.html', '.htm', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Compress markup and stylesheets with byte stats.',
  icon: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  optionFields: [
    {
      type: 'select',
      key: 'language',
      label: 'Language',
      defaultValue: 'auto',
      choices: [
        { value: 'auto', label: 'Auto-detect (CSS / HTML)' },
        { value: 'css', label: 'CSS' },
        { value: 'html', label: 'HTML' }
      ]
    },
    {
      type: 'checkbox',
      key: 'preserveComments',
      label: 'Preserve license comments (/*! ... */)',
      defaultValue: false
    },
    {
      type: 'textarea',
      key: 'codeInput',
      label: 'CSS or HTML input',
      defaultValue: '',
      placeholder: 'Paste CSS or HTML here (or drop a .css / .html file)...'
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let source = String(options.values.codeInput ?? '');
    let fileName = '';
    if (!source.trim() && files[0]) {
      if (files[0].size === 0) throw new Error(`"${files[0].name}" is empty (0 bytes).`);
      source = await files[0].text();
      fileName = files[0].name;
    }
    throwIfAborted(options.signal);
    if (!source.trim()) {
      throw new Error('Paste CSS or HTML code or select a .css / .html file to minify.');
    }

    const langOpt = String(options.values.language ?? 'auto');
    let lang: 'css' | 'html';
    if (langOpt === 'css' || langOpt === 'html') {
      lang = langOpt;
    } else if (/\.css$/i.test(fileName)) {
      lang = 'css';
    } else if (/\.html?$/i.test(fileName)) {
      lang = 'html';
    } else {
      lang = /<[a-z!/]/i.test(source.trim()) ? 'html' : 'css';
    }

    const preserve = options.values.preserveComments === true;
    const minified = lang === 'html' ? minifyHtml(source, preserve) : minifyCss(source, preserve);

    const origBytes = new TextEncoder().encode(source).byteLength;
    const outBytes = new TextEncoder().encode(minified).byteLength;
    const savedPct = origBytes > 0 ? (((origBytes - outBytes) / origBytes) * 100).toFixed(1) : '0.0';
    const outExt = lang === 'html' ? 'html' : 'css';
    const mime = lang === 'html' ? 'text/html;charset=utf-8' : 'text/css;charset=utf-8';
    const outName = fileName ? fileName.replace(/\.(css|html?|txt)$/i, `.min.${outExt}`) : `minified.${outExt}`;
    const summary = `Minified ${lang.toUpperCase()}: ${formatBytes(origBytes)} → ${formatBytes(outBytes)} (${savedPct}% saved)`;

    return {
      summary,
      previewText: minified,
      copyableItems: [minified],
      outputs: [{ name: outName, blob: new Blob([minified], { type: mime }) }]
    };
  }
};
