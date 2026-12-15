import { t } from '../i18n';
import type { Tool } from './types';

const CRediT_ROLES = [
  { id: 'conceptualization', label: 'Conceptualization', desc: 'Ideas; formulation or evolution of overarching research goals and aims' },
  { id: 'methodology', label: 'Methodology', desc: 'Development or design of methodology; creation of models' },
  { id: 'software', label: 'Software', desc: 'Programming, software development; designing computer programs, implementation of the computer code and supporting algorithms' },
  { id: 'validation', label: 'Validation', desc: 'Verification of the overall replication/reproducibility of results/experiments and other research outputs' },
  { id: 'formal-analysis', label: 'Formal Analysis', desc: 'Application of statistical, mathematical, computational, or other formal techniques to analyze or synthesize study data' },
  { id: 'investigation', label: 'Investigation', desc: 'Conducting a research and investigation process, specifically performing the experiments, or data/evidence collection' },
  { id: 'resources', label: 'Resources', desc: 'Provision of study materials, reagents, materials, patients, laboratory samples, animals, instrumentation, computing resources, or other analysis tools' },
  { id: 'data-curation', label: 'Data Curation', desc: 'Management activities to annotate, scrub data and maintain research data for initial use and later reuse' },
  { id: 'writing-original', label: 'Writing – Original Draft', desc: 'Preparation, creation and/or presentation of the published work, specifically writing the initial draft' },
  { id: 'writing-review', label: 'Writing – Review & Editing', desc: 'Preparation, creation and/or presentation of the published work by those from the original research group, specifically critical review, commentary or revision' },
  { id: 'visualization', label: 'Visualization', desc: 'Preparation, creation and/or presentation of the published work, specifically visualization/data presentation' },
  { id: 'supervision', label: 'Supervision', desc: 'Oversight and leadership responsibility for the research activity planning and execution, including mentorship external to the core team' },
  { id: 'project-admin', label: 'Project Administration', desc: 'Management and coordination responsibility for the research activity planning and execution' },
  { id: 'funding', label: 'Funding Acquisition', desc: 'Acquisition of the financial support for the project leading to this publication' }
];

function escapeTsvCell(cell: string): string {
  // Properly escape for TSV: replace tabs, newlines, carriage returns with spaces
  // Escape double quotes by doubling them
  // Escape leading =, +, -, @ to prevent spreadsheet formula injection
  let escaped = cell
    .replace(/[\t\n\r]/g, ' ')
    .replace(/"/g, '""');
  if (/^[@=+\-]/.test(escaped)) {
    escaped = "'" + escaped;
  }
  return escaped;
}

function generateCreditStatement(authors: Array<{ name: string; roles: string[] }>): string {
  const lines: string[] = [];
  lines.push('CRediT Author Statement');
  lines.push('========================');
  lines.push('');
  for (const author of authors) {
    const roleLabels = author.roles.length > 0 
      ? author.roles.map(id => CRediT_ROLES.find(r => r.id === id)?.label ?? id).join(', ')
      : '(no roles assigned)';
    lines.push(`${author.name}: ${roleLabels}`);
  }
  lines.push('');
  lines.push('CRediT Taxonomy: https://credit.niso.org/');
  return lines.join('\n');
}

function generateCreditTable(authors: Array<{ name: string; roles: string[] }>): string {
  const header = ['Author', ...CRediT_ROLES.map(r => r.label)].map(escapeTsvCell).join('\t');
  const rows = authors.map(a => {
    const cells = [escapeTsvCell(a.name)];
    for (const role of CRediT_ROLES) {
      cells.push(a.roles.includes(role.id) ? '✓' : '');
    }
    return cells.join('\t');
  });
  return [header, ...rows].join('\n');
}

function generateCreditJson(authors: Array<{ name: string; roles: string[] }>): string {
  const output = authors.map(a => ({
    name: a.name,
    roles: a.roles.map(id => {
      const role = CRediT_ROLES.find(r => r.id === id);
      return { id, label: role?.label ?? id, description: role?.desc ?? '' };
    })
  }));
  return JSON.stringify(output, null, 2);
}

function parseAuthorCount(value: string): number {
  const num = Number(value);
  if (isNaN(num) || !isFinite(num)) {
    throw new Error('Invalid author count: must be a finite number');
  }
  const intVal = Math.floor(num);
  if (intVal < 1 || intVal > 20) {
    throw new Error('Author count must be between 1 and 20');
  }
  return intVal;
}

export const creditAuthorGeneratorTool: Tool = {
  id: 'credit-author-generator',
  name: 'CRediT Author Contribution Generator',
  accepts: [], // No file uploads - JSON author data is provided via textarea
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  allowRegenerate: true,
  desc: 'Generate CRediT author contribution tables and statements for manuscripts from JSON author data',
  icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  optionFields: [
    {
      type: 'number',
      key: 'creditAuthorCount',
      label: 'Number of authors (used when no JSON author data provided)',
      defaultValue: '2',
      min: 1,
      placeholder: '2'
    },
    {
      type: 'select',
      key: 'creditOutputFormat',
      label: 'Output format',
      defaultValue: 'statement',
      choices: [
        { value: 'statement', label: 'CRediT Statement (text)' },
        { value: 'table', label: 'Contribution Table (TSV for spreadsheets)' },
        { value: 'json', label: 'Structured JSON' },
        { value: 'all', label: 'All formats' }
      ]
    },
    {
      type: 'textarea',
      key: 'creditAuthorsJson',
      label: 'Author data (JSON array, optional)',
      defaultValue: '',
      placeholder: '[{"name": "Jane Doe", "roles": ["conceptualization", "writing-original"]}, {"name": "John Smith", "roles": ["methodology", "software"]}]'
    }
  ],

  async run(_files, options) {
    if (options.signal?.aborted) {
      throw new Error('Operation cancelled');
    }

    const authorCount = parseAuthorCount(String(options.values.creditAuthorCount ?? '2'));
    const outputFormat = String(options.values.creditOutputFormat ?? 'statement');
    const authorsJson = String(options.values.creditAuthorsJson ?? '');

    let authors: Array<{ name: string; roles: string[] }> = [];

    // Parse authors from pasted JSON
    if (authorsJson.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(authorsJson);
      } catch (e) {
        throw new Error('Invalid JSON in author data: ' + (e instanceof Error ? e.message : 'Parse error'));
      }
      if (!Array.isArray(parsed)) {
        throw new Error('Author data must be a JSON array');
      }
      for (const a of parsed) {
        const name = String(a.name ?? '').trim();
        if (!name) {
          throw new Error('Author entry must have a non-empty name');
        }
        const roles = Array.isArray(a.roles) 
          ? a.roles.map(String).filter((r: string) => CRediT_ROLES.some(cr => cr.id === r))
          : [];
        authors.push({ name, roles });
      }
    }

    // If no valid authors from JSON, create placeholder authors based on authorCount
    if (authors.length === 0) {
      authors = Array.from({ length: authorCount }, (_, i) => ({
        name: `Author ${i + 1}`,
        roles: [] as string[]
      }));
    }

    // If we have authors from JSON, we use all of them (don't truncate to authorCount)
    // The authorCount is only used as a default when no JSON is provided

    const statement = generateCreditStatement(authors);
    const table = generateCreditTable(authors);
    const json = generateCreditJson(authors);

    let outputText = '';
    let outputs: Array<{ name: string; blob: Blob }> = [];
    let copyableItems: string[] = [];

    if (outputFormat === 'statement' || outputFormat === 'all') {
      outputText += statement + '\n\n';
      outputs.push({ name: 'credit-statement.txt', blob: new Blob([statement], { type: 'text/plain;charset=utf-8' }) });
      if (outputFormat === 'statement') copyableItems.push(statement);
    }
    if (outputFormat === 'table' || outputFormat === 'all') {
      outputText += (outputText ? '\n\n' : '') + table + '\n\n';
      outputs.push({ name: 'credit-table.tsv', blob: new Blob([table], { type: 'text/tab-separated-values;charset=utf-8' }) });
      if (outputFormat === 'table') copyableItems.push(table);
    }
    if (outputFormat === 'json' || outputFormat === 'all') {
      outputText += (outputText ? '\n\n' : '') + json + '\n\n';
      outputs.push({ name: 'credit-contributions.json', blob: new Blob([json], { type: 'application/json;charset=utf-8' }) });
      if (outputFormat === 'json') copyableItems.push(json);
    }
    if (outputFormat === 'all') {
      copyableItems.push(statement, table, json);
    }

    const previewLines: string[] = [
      t('prev.creditHeader'),
      t('prev.creditAuthors', { count: authors.length }),
      t('prev.creditRoles', { count: CRediT_ROLES.length }),
      '',
      outputText.length > 2000 ? `${outputText.slice(0, 2000)}…` : outputText
    ];

    return {
      summary: t('sum.creditGenerated', { authors: authors.length, format: outputFormat }),
      previewText: previewLines.join('\n'),
      copyableItems,
      outputs
    };
  }
};