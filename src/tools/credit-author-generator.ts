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

function generateCreditTable(authors: Array<{ name: string; roles: string[] }>): string {
  const header = ['Author', ...CRediT_ROLES.map(r => r.label)].join('\t');
  const rows = authors.map(a => {
    const cells = [a.name];
    for (const role of CRediT_ROLES) {
      cells.push(a.roles.includes(role.id) ? '✓' : '');
    }
    return cells.join('\t');
  });
  return [header, ...rows].join('\n');
}

function generateCreditStatement(authors: Array<{ name: string; roles: string[] }>): string {
  const lines: string[] = [];
  lines.push('CRediT Author Statement');
  lines.push('========================');
  lines.push('');
  for (const author of authors) {
    if (author.roles.length === 0) continue;
    const roleLabels = author.roles.map(id => CRediT_ROLES.find(r => r.id === id)?.label ?? id).join(', ');
    lines.push(`${author.name}: ${roleLabels}`);
  }
  lines.push('');
  lines.push('CRediT Taxonomy: https://credit.niso.org/');
  return lines.join('\n');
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

export const creditAuthorGeneratorTool: Tool = {
  id: 'credit-author-generator',
  name: 'CRediT Author Contribution Generator',
  accepts: ['.json', '.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  allowRegenerate: true,
  desc: 'Generate CRediT author contribution tables and statements for manuscripts',
  icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  optionFields: [
    {
      type: 'number',
      key: 'creditAuthorCount',
      label: 'Number of authors',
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
    const authorCount = Math.max(1, Math.min(20, Number(String(options.values.creditAuthorCount ?? '2'))));
    const outputFormat = String(options.values.creditOutputFormat ?? 'statement');
    const authorsJson = String(options.values.creditAuthorsJson ?? '');

    let authors: Array<{ name: string; roles: string[] }> = [];

    if (authorsJson.trim()) {
      try {
        const parsed = JSON.parse(authorsJson);
        if (Array.isArray(parsed)) {
          authors = parsed.map((a: any) => ({
            name: String(a.name ?? '').trim(),
            roles: Array.isArray(a.roles) ? a.roles.map(String).filter((r: string) => CRediT_ROLES.some(cr => cr.id === r)) : []
          })).filter(a => a.name);
        }
      } catch {
        // Ignore parse errors, will use default empty authors
      }
    }

    // If no valid authors from JSON, create placeholder authors
    if (authors.length === 0) {
      authors = Array.from({ length: authorCount }, (_, i) => ({
        name: `Author ${i + 1}`,
        roles: [] as string[]
      }));
    }

    // Ensure we have at least authorCount authors
    while (authors.length < authorCount) {
      authors.push({ name: `Author ${authors.length + 1}`, roles: [] });
    }

    const statement = generateCreditStatement(authors);
    const table = generateCreditTable(authors);
    const json = generateCreditJson(authors);

    let outputText = '';
    let outputs: Array<{ name: string; blob: Blob }> = [];

    if (outputFormat === 'statement' || outputFormat === 'all') {
      outputText += statement + '\n\n';
      outputs.push({ name: 'credit-statement.txt', blob: new Blob([statement], { type: 'text/plain;charset=utf-8' }) });
    }
    if (outputFormat === 'table' || outputFormat === 'all') {
      outputText += 'CONTRIBUTION TABLE (TSV)\n=========================\n\n' + table + '\n\n';
      outputs.push({ name: 'credit-table.tsv', blob: new Blob([table], { type: 'text/tab-separated-values;charset=utf-8' }) });
    }
    if (outputFormat === 'json' || outputFormat === 'all') {
      outputText += 'STRUCTURED JSON\n===============\n\n' + json + '\n\n';
      outputs.push({ name: 'credit-contributions.json', blob: new Blob([json], { type: 'application/json;charset=utf-8' }) });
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
      copyableItems: [statement, table, json],
      outputs
    };
  }
};