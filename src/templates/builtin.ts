import { TEMPLATE_SCHEMA_VERSION, type DocumentTemplate } from './schema';

export const BUILTIN_TEMPLATES: DocumentTemplate[] = [
  {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: 'imrad-manuscript',
    version: '1.1.0',
    title: 'IMRaD Research Paper Blueprint',
    summary: 'Structured academic paper scaffold covering Abstract, Introduction, Methods, Results, and Discussion.',
    category: 'research',
    audiences: ['students', 'researchers'],
    attribution: {
      author: 'OriginLocal3 Contributors',
      license: 'MIT'
    },
    fields: [
      { key: 'title', label: 'Document title', defaultValue: 'Client-Side Document Integrity in Academic Publishing', required: true },
      { key: 'author', label: 'Author & affiliation', defaultValue: 'Jordan Rivera · Department of Informatics' },
      { key: 'date', label: 'Date / Version', defaultValue: '2026-12-07' },
      { key: 'summary', label: 'Abstract', defaultValue: 'We examine deterministic browser pipelines for reproducible manuscript preparation without remote server dependencies.', multiline: true },
      { key: 'primaryBody', label: 'Methods & Protocol', defaultValue: '- All PDF and DOCX transforms execute strictly inside client-side browser memory.\n- Regression suites verify zero external network calls under connect-src none.', multiline: true },
      { key: 'secondaryBody', label: 'Results & Discussion', defaultValue: 'Across Chromium, Firefox, and WebKit builds, local document workflows complete reliably offline.', multiline: true }
    ],
    bodyTemplate: [
      '# {{title}}',
      '{{author}} · {{date}}',
      '---',
      '## Abstract',
      '{{summary}}',
      '## 1. Introduction',
      'Confidential manuscripts require zero-upload workflows during drafting and peer review.',
      '## 2. Methods',
      '{{primaryBody}}',
      '## 3. Results & Discussion',
      '{{secondaryBody}}'
    ].join('\n\n')
  },
  {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: 'peer-review-rebuttal',
    version: '1.0.0',
    title: 'Peer Review Response Matrix',
    summary: 'Structured point-by-point response letter to editors and reviewers.',
    category: 'academic',
    audiences: ['researchers', 'students'],
    attribution: {
      author: 'OriginLocal3 Contributors',
      license: 'CC-BY-4.0'
    },
    fields: [
      { key: 'title', label: 'Manuscript ID & Title', defaultValue: 'MS-2026-418: Response to Reviewers' },
      { key: 'author', label: 'Corresponding author', defaultValue: 'Dr. Jordan Rivera' },
      { key: 'date', label: 'Submission date', defaultValue: '2026-12-07' },
      { key: 'summary', label: 'Editorial summary note', defaultValue: 'We thank the editors and reviewers for their constructive feedback and detail each revision below.', multiline: true },
      { key: 'primaryBody', label: 'Reviewer 1 responses', defaultValue: '- Comment 1.1: Clarified sample inclusion criteria in Section 2.1.\n- Comment 1.2: Added Figure 2 confidence intervals.', multiline: true },
      { key: 'secondaryBody', label: 'Reviewer 2 responses', defaultValue: '- Comment 2.1: Updated bibliography DOIs and verified Table 1 totals.', multiline: true }
    ],
    bodyTemplate: [
      '# {{title}}',
      '{{author}} · {{date}}',
      '---',
      '## Summary of Revisions',
      '{{summary}}',
      '## Reviewer 1',
      '{{primaryBody}}',
      '## Reviewer 2',
      '{{secondaryBody}}'
    ].join('\n\n')
  },
  {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: 'career-impact-brief',
    version: '1.0.0',
    title: '30-60-90 Day Role Plan Brief',
    summary: 'Concise onboarding and impact roadmap for interviews or role proposals.',
    category: 'career',
    audiences: ['professionals', 'business'],
    attribution: {
      author: 'OriginLocal3 Contributors',
      license: 'MIT'
    },
    fields: [
      { key: 'title', label: 'Plan title', defaultValue: '30-60-90 Day Plan: Senior Research Engineer' },
      { key: 'author', label: 'Candidate name', defaultValue: 'Jordan Rivera' },
      { key: 'date', label: 'Target quarter', defaultValue: 'Q1 2027' },
      { key: 'summary', label: 'Core objective', defaultValue: 'Deliver reliable client-side workflows while strengthening automated browser verification coverage.', multiline: true },
      { key: 'primaryBody', label: 'First 30 & 60 days', defaultValue: '- Days 1-30: Audit build pipeline, test suite, and accessibility baselines.\n- Days 31-60: Ship prioritized workflow refinements with zero regression overhead.', multiline: true },
      { key: 'secondaryBody', label: 'Days 61-90 outcomes', defaultValue: '- Lead cross-functional architecture reviews and finalize Q2 technical roadmap.', multiline: true }
    ],
    bodyTemplate: [
      '# {{title}}',
      '{{author}} · {{date}}',
      '---',
      '## Strategic Objective',
      '{{summary}}',
      '## Foundation & Delivery (Days 1–60)',
      '{{primaryBody}}',
      '## Scale & Measurable Outcomes (Days 61–90)',
      '{{secondaryBody}}'
    ].join('\n\n')
  },
  {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: 'data-analysis-memo',
    version: '1.0.0',
    title: 'Reproducible Data Analysis Brief',
    summary: 'Clean analytical summary documenting dataset scope, methodology, metrics, and caveats.',
    category: 'analysis',
    audiences: ['analysts', 'researchers', 'business'],
    attribution: {
      author: 'OriginLocal3 Contributors',
      license: 'MIT'
    },
    fields: [
      { key: 'title', label: 'Analysis title', defaultValue: 'Quarterly Retention & Cohort Stability Audit' },
      { key: 'author', label: 'Analyst team', defaultValue: 'Data & Reliability Group' },
      { key: 'date', label: 'Report date', defaultValue: '2026-12-07' },
      { key: 'summary', label: 'Executive takeaway', defaultValue: 'Retention stabilized at 91.4% across Q3 cohorts after resolving onboarding friction in week 1.', multiline: true },
      { key: 'primaryBody', label: 'Dataset scope & methodology', defaultValue: '- Cohort window: 24,500 anonymized user sessions.\n- Significance evaluated via two-proportion z-test (alpha = 0.05).', multiline: true },
      { key: 'secondaryBody', label: 'Limitations & next steps', defaultValue: '- Seasonal holiday traffic excluded from baseline trend.\n- Next audit scheduled post-Q4 export.', multiline: true }
    ],
    bodyTemplate: [
      '# {{title}}',
      'Prepared by {{author}} · {{date}}',
      '---',
      '## Key Finding',
      '{{summary}}',
      '## Data Scope & Methodology',
      '{{primaryBody}}',
      '## Limitations & Recommendations',
      '{{secondaryBody}}'
    ].join('\n\n')
  },
  {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: 'executive-decision-brief',
    version: '1.0.0',
    title: 'Executive Decision Memo',
    summary: 'Compact decision brief weighing options, risks, cost impact, and recommended action.',
    category: 'business',
    audiences: ['business', 'professionals', 'analysts'],
    attribution: {
      author: 'OriginLocal3 Contributors',
      license: 'MIT'
    },
    fields: [
      { key: 'title', label: 'Proposal title', defaultValue: 'Proposal: Offline-First Document Archival Pipeline' },
      { key: 'author', label: 'Sponsor', defaultValue: 'Operations & Engineering' },
      { key: 'date', label: 'Effective date', defaultValue: '2026-12-07' },
      { key: 'summary', label: 'Recommendation summary', defaultValue: 'Adopt browser-local document processing to eliminate third-party vendor PII transfers and lower hosting overhead.', multiline: true },
      { key: 'primaryBody', label: 'Options evaluated & trade-offs', defaultValue: '- Option A (Browser-local): Zero upload surface, predictable operational cost.\n- Option B (Cloud SaaS API): Introduces vendor compliance reviews and recurring API latency.', multiline: true },
      { key: 'secondaryBody', label: 'Execution timeline & owners', defaultValue: '- Milestone 1: Complete accessibility and CSP audit.\n- Milestone 2: Roll out internally across teams.', multiline: true }
    ],
    bodyTemplate: [
      '# {{title}}',
      '{{author}} · {{date}}',
      '---',
      '## Decision & Recommendation',
      '{{summary}}',
      '## Options & Trade-Offs',
      '{{primaryBody}}',
      '## Next Steps',
      '{{secondaryBody}}'
    ].join('\n\n')
  }
];
