import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const CHAR_CLASSES = [
  { test: /[a-z]/, size: 26 },
  { test: /[A-Z]/, size: 26 },
  { test: /[0-9]/, size: 10 },
  { test: /[^a-zA-Z0-9]/, size: 32 }
] as const;

const COMMON_PASSWORDS = new Set([
  '123456', 'password', '123456789', '12345678', '12345', '1234567',
  'qwerty', 'abc123', '111111', '1234567890', 'password1', 'iloveyou',
  'monkey', 'dragon', 'master', 'sunshine', 'princess', 'football',
  'welcome', 'admin'
]);

function entropyBits(password: string): number {
  const classesPresent = CHAR_CLASSES.filter(c => c.test.test(password)).length;
  const poolSize = [26, 26, 10, 32].slice(0, classesPresent).reduce((sum, s) => sum + s, 0);
  if (poolSize === 0 || password.length === 0) return 0;
  return password.length * Math.log2(poolSize);
}

function hasSequence(password: string): boolean {
  const lower = password.toLowerCase();
  const sequences = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiop', 'asdfghjkl'];
  for (const seq of sequences) {
    for (let i = 0; i <= seq.length - 3; i++) {
      if (lower.includes(seq.slice(i, i + 3))) return true;
    }
  }
  return false;
}

function maxRepeated(password: string): number {
  let max = 1;
  let run = 1;
  for (let i = 1; i < password.length; i++) {
    if (password[i] === password[i - 1]) {
      run++;
      max = Math.max(max, run);
    } else {
      run = 1;
    }
  }
  return max;
}

export type StrengthLabel = 'weak' | 'fair' | 'strong' | 'very strong';

interface StrengthResult {
  score: number;
  label: StrengthLabel;
  entropy: number;
  length: number;
  classes: number;
  feedback: string[];
  issues: string[];
}

export function analyzePassword(password: string, options: Record<string, string | boolean>): StrengthResult {
  const issues: string[] = [];
  const feedback: string[] = [];

  const minLength = Number(String(options.minLength ?? '')) || 0;
  const requireUpper = Boolean(options.requireUpper);
  const requireLower = Boolean(options.requireLower);
  const requireDigit = Boolean(options.requireDigit);
  const requireSymbol = Boolean(options.requireSymbol);
  const disallowCommon = Boolean(options.disallowCommon);

  const classesPresent = CHAR_CLASSES.filter(c => c.test.test(password)).length;
  const entropy = entropyBits(password);
  const len = password.length;
  const repeated = maxRepeated(password);
  const sequence = hasSequence(password);
  const isCommon = disallowCommon && COMMON_PASSWORDS.has(password.toLowerCase());

  if (len === 0) {
    return { score: 0, label: 'weak', entropy: 0, length: 0, classes: 0, feedback: [], issues: [] };
  }

  if (isCommon) issues.push('This password appears in common password lists and should not be used.');
  if (sequence) issues.push('Contains a keyboard or character sequence (e.g. abc, 123).');
  if (repeated >= 3) issues.push(`Contains ${repeated} repeated consecutive characters.`);

  if (minLength > 0 && len < minLength) {
    issues.push(`Shorter than the requested minimum length of ${minLength}.`);
  }
  if (requireUpper && !/[A-Z]/.test(password)) issues.push('No uppercase letters.');
  if (requireLower && !/[a-z]/.test(password)) issues.push('No lowercase letters.');
  if (requireDigit && !/[0-9]/.test(password)) issues.push('No digits.');
  if (requireSymbol && !/[^a-zA-Z0-9]/.test(password)) issues.push('No symbols.');

  let score = 0;
  score += Math.min(30, Math.floor((len / 16) * 30));
  score += Math.min(30, classesPresent * 7);
  score += Math.min(30, Math.floor((entropy / 64) * 30));
  score = Math.max(0, score - issues.length * 10);

  let label: 'weak' | 'fair' | 'strong' | 'very strong';
  if (score < 40) label = 'weak';
  else if (score < 60) label = 'fair';
  else if (score < 80) label = 'strong';
  else label = 'very strong';

  if (len < 12) feedback.push('Use at least 12 characters; longer passwords increase entropy exponentially.');
  if (classesPresent < 4) feedback.push('Combine uppercase, lowercase, digits, and symbols.');
  if (!sequence && repeated < 3 && !isCommon) feedback.push('Avoid common sequences and repeated characters.');
  if (isCommon) feedback.push('Choose a password not found in common password lists.');
  if (feedback.length === 0) feedback.push('No major issues detected. Consider a passphrase for even higher entropy.');

  return { score, label, entropy, length: len, classes: classesPresent, feedback, issues };
}

function formatEntropy(bits: number): string {
  return bits === 0 ? '0 bits' : `${bits.toFixed(1)} bits`;
}

function maskPassword(password: string): string {
  return password.replace(/./g, '•');
}

export const passwordStrengthAnalyzerTool: Tool = {
  id: 'password-strength-analyzer',
  name: 'Password Strength Analyzer',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  sensitiveOutput: true,
  desc: 'Analyze password strength locally using entropy, length, diversity, and pattern checks.',
  icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8-10 8 10Z"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'password',
      label: 'Password to analyze',
      defaultValue: '',
      placeholder: 'Type a password to evaluate locally…'
    },
    {
      type: 'number',
      key: 'minLength',
      label: 'Minimum length',
      defaultValue: '',
      placeholder: 'e.g. 12',
      min: 1
    },
    {
      type: 'checkbox',
      key: 'requireUpper',
      label: 'Require uppercase',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'requireLower',
      label: 'Require lowercase',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'requireDigit',
      label: 'Require digits',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'requireSymbol',
      label: 'Require symbols',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'disallowCommon',
      label: 'Block common passwords',
      defaultValue: true
    }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const password = String(options.values.password ?? '');

    if (password.length === 0) {
      return {
        summary: t('tool.password-strength-analyzer.name'),
        previewText: t('empty.passwordStrength'),
        copyableItems: [],
        outputs: []
      };
    }

    const res = analyzePassword(password, options.values);
    throwIfAborted(options.signal);

    const masked = maskPassword(password);
    const lines = [
      `Password: ${masked}`,
      `Score: ${res.score} / 100 (${res.label})`,
      `Entropy: ${formatEntropy(res.entropy)}`,
      `Length: ${res.length} characters`,
      `Character classes: ${res.classes} of 4`,
      ''
    ];
    if (res.issues.length > 0) {
      lines.push('Issues:');
      for (const issue of res.issues) lines.push(`- ${issue}`);
      lines.push('');
    }
    lines.push('Suggestions:');
    for (const suggestion of res.feedback) lines.push(`- ${suggestion}`);
    lines.push('', 'Disclaimer: This is a heuristic strength estimate, not a guarantee of security. ' +
      'Do not reuse passwords across services and consider a password manager.');

    const previewText = lines.join('\n');
    const report = [
      'Password Strength Report (local-only estimate)',
      `Score: ${res.score} / 100 (${res.label})`,
      `Entropy: ${formatEntropy(res.entropy)}`,
      `Length: ${res.length}`,
      `Character classes: ${res.classes} of 4`,
      '',
      'Issues:',
      ...res.issues.map(issue => `- ${issue}`),
      '',
      'Suggestions:',
      ...res.feedback.map(s => `- ${s}`),
      '',
      'Disclaimer: Heuristic estimate only; not a guarantee of security.'
    ].join('\n');

    return {
      summary: `Strength: ${res.label} (${res.score}/100, ${formatEntropy(res.entropy)})`,
      previewText,
      copyableItems: [previewText],
      outputs: [
        {
          name: 'password-strength-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
