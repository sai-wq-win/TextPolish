import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export type UrlParserMode =
  | 'parse'
  | 'encode-component'
  | 'decode-component'
  | 'encode-url'
  | 'decode-url';

export interface ParsedUrlReport {
  href: string;
  protocol: string;
  origin: string;
  hasUsername: boolean;
  hasPassword: boolean;
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  queryParams: Array<{ key: string; value: string }>;
}

function isAbsoluteUrl(raw: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
}

export function parseUrlDetails(rawUrl: string, baseUrl = ''): ParsedUrlReport {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new UserInputError(t('err.urlNoInput'));
  }

  const trimmedBase = baseUrl.trim();
  if (!isAbsoluteUrl(trimmed) && !trimmedBase) {
    throw new UserInputError(t('err.urlBaseRequired'));
  }

  let parsed: URL;
  try {
    parsed = trimmedBase ? new URL(trimmed, trimmedBase) : new URL(trimmed);
  } catch {
    throw new UserInputError(t('err.urlInvalid'));
  }

  const queryParams: Array<{ key: string; value: string }> = [];
  parsed.searchParams.forEach((value, key) => {
    queryParams.push({ key, value });
  });

  const hasUsername = parsed.username.length > 0;
  const hasPassword = parsed.password.length > 0;
  const sanitized = new URL(parsed.href);
  sanitized.username = '';
  sanitized.password = '';

  return {
    href: sanitized.href,
    protocol: parsed.protocol,
    origin: parsed.origin,
    hasUsername,
    hasPassword,
    hostname: parsed.hostname,
    port: parsed.port,
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
    queryParams
  };
}

export function transformUrlString(input: string, mode: Exclude<UrlParserMode, 'parse'>): string {
  if (!input.length) {
    throw new UserInputError(t('err.urlNoInput'));
  }
  try {
    switch (mode) {
      case 'encode-component':
        return encodeURIComponent(input);
      case 'decode-component':
        return decodeURIComponent(input);
      case 'encode-url':
        return encodeURI(input);
      case 'decode-url':
        return decodeURI(input);
    }
  } catch {
    throw new UserInputError(t('err.urlMalformedEncoding'));
  }
}

export const urlParserTool: Tool = {
  id: 'url-parser',
  name: 'URL Parser',
  accepts: ['.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Parse URL components and query parameters or encode/decode URLs locally',
  icon: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Mode',
      defaultValue: 'parse',
      choices: [
        { value: 'parse', label: 'Parse URL & query parameters' },
        { value: 'encode-component', label: 'Encode component (encodeURIComponent)' },
        { value: 'decode-component', label: 'Decode component (decodeURIComponent)' },
        { value: 'encode-url', label: 'Encode full URL (encodeURI)' },
        { value: 'decode-url', label: 'Decode full URL (decodeURI)' }
      ]
    },
    {
      type: 'text',
      key: 'baseUrl',
      label: 'Base URL (required only for relative URLs)',
      defaultValue: '',
      placeholder: 'https://example.com/docs/'
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'URL or component text',
      defaultValue: '',
      placeholder: 'https://example.com:8443/search?q=hello%20world&tag=a&tag=b#results'
    }
  ],

  async run(files, options) {
    const mode = (String(options.values.mode ?? 'parse') as UrlParserMode) || 'parse';
    const baseUrl = String(options.values.baseUrl ?? '');
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    if (mode !== 'parse') {
      const transformed = transformUrlString(source, mode);
      return {
        summary: t('sum.urlTransformed'),
        previewText: [t('prev.urlEncodingNote'), '', transformed].join('\n'),
        copyableItems: [transformed],
        outputs: [
          {
            name: 'url-output.txt',
            blob: new Blob([transformed], { type: 'text/plain;charset=utf-8' })
          }
        ]
      };
    }

    const parsed = parseUrlDetails(source, baseUrl);
    const jsonOut = JSON.stringify(parsed, null, 2);
    const lines = [
      t('prev.urlHeader'),
      `Protocol: ${parsed.protocol}`,
      `Origin:   ${parsed.origin}`,
      `Hostname: ${parsed.hostname || '(none)'}`,
      `Port:     ${parsed.port || '(default)'}`,
      `Pathname: ${parsed.pathname}`,
      `Search:   ${parsed.search || '(none)'}`,
      `Hash:     ${parsed.hash || '(none)'}`
    ];

    if (parsed.hasUsername || parsed.hasPassword) {
      lines.push(
        `Userinfo: ${parsed.hasUsername ? '(username present, redacted)' : '(none)'}${parsed.hasPassword ? ' : (password present, redacted)' : ''}`
      );
    }

    lines.push('', t('prev.urlParamsHeader', { count: parsed.queryParams.length }));
    if (parsed.queryParams.length === 0) {
      lines.push('  (none)');
    } else {
      parsed.queryParams.forEach((p, idx) => {
        lines.push(`  [${idx + 1}] ${p.key} = ${p.value}`);
      });
    }

    const report = lines.join('\n');
    return {
      summary: t('sum.urlParsed', { count: parsed.queryParams.length }),
      previewText: report,
      copyableItems: [jsonOut, parsed.pathname, parsed.search || parsed.href],
      outputs: [
        {
          name: 'parsed-url.json',
          blob: new Blob([jsonOut], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
