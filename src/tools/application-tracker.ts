import { escapeHtml, readTextBlob, readTextFromFile } from '../utils/format';
import { FieldValidationError, throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export type ApplicationStatus = 'Saved' | 'Applied' | 'Interviewing' | 'Offer' | 'Closed';

export interface JobApplicationRecord {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  deadline: string;
  notes: string;
  updatedAt: string;
}

export const APPLICATIONS_STORAGE_KEY = 'textpolish-applications';
const ALLOWED_STATUSES: ApplicationStatus[] = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Closed'];
const MAX_STORED_APPLICATIONS = 200;

function normalizeStatus(raw: unknown): ApplicationStatus {
  const s = String(raw ?? '').trim();
  return (ALLOWED_STATUSES as string[]).includes(s) ? (s as ApplicationStatus) : 'Saved';
}

export function sanitizeCsvCell(value: string): string {
  const clean = value.replace(/\r\n?/g, ' ').replace(/\n/g, ' ');
  // Prevent CSV formula execution when opened in spreadsheets
  const neutralized = /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function exportApplicationsCsv(items: JobApplicationRecord[]): string {
  const header = ['ID', 'Company', 'Role', 'Status', 'Deadline', 'Notes', 'UpdatedAt'].join(',');
  const rows = items.map(item =>
    [
      sanitizeCsvCell(item.id),
      sanitizeCsvCell(item.company),
      sanitizeCsvCell(item.role),
      sanitizeCsvCell(item.status),
      sanitizeCsvCell(item.deadline),
      sanitizeCsvCell(item.notes),
      sanitizeCsvCell(item.updatedAt)
    ].join(',')
  );
  return `${header}\n${rows.join('\n')}\n`;
}

function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map(s => s.trim());
}

/**
 * Detects the header line of both our exported CSV (`ID,Company,Role,...`) and a
 * user-written `Company,Role,Status,...` CSV so neither is imported as a phantom row.
 */
function isHeaderRow(cols: string[]): boolean {
  const normalized = cols.map(c => c.trim().toLowerCase());
  const companyIdx = normalized.indexOf('company');
  const roleIdx = normalized.indexOf('role');
  return companyIdx >= 0 && companyIdx <= 1 && roleIdx >= 0 && roleIdx <= 2;
}

export function parseImportedApplications(raw: string): JobApplicationRecord[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const results: JobApplicationRecord[] = [];
  const nowIso = new Date().toISOString().slice(0, 10);

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const company = String(obj.company ?? obj.Company ?? '').trim().slice(0, 120);
      const role = String(obj.role ?? obj.Role ?? '').trim().slice(0, 120);
      if (!company || !role) continue;
      results.push({
        id: String(obj.id ?? `${company.toLowerCase().slice(0, 12)}-${Date.now()}`).slice(0, 48),
        company,
        role,
        status: normalizeStatus(obj.status ?? obj.Status),
        deadline: String(obj.deadline ?? obj.Deadline ?? '').trim().slice(0, 32),
        notes: String(obj.notes ?? obj.Notes ?? '').trim().slice(0, 400),
        updatedAt: String(obj.updatedAt ?? obj.UpdatedAt ?? nowIso).trim().slice(0, 32)
      });
    }
    return results.slice(0, MAX_STORED_APPLICATIONS);
  }

  const lines = trimmed.replace(/\r\n?/g, '\n').split('\n').filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]);
    if (i === 0 && isHeaderRow(cols)) continue;
    const hasIdCol = cols.length >= 6 && !/^(Saved|Applied|Interviewing|Offer|Closed)$/i.test(cols[2] ?? '');
    const company = (hasIdCol ? cols[1] : cols[0])?.trim().slice(0, 120) ?? '';
    const role = (hasIdCol ? cols[2] : cols[1])?.trim().slice(0, 120) ?? '';
    if (!company || !role) continue;
    results.push({
      id: (hasIdCol ? cols[0] : `${company.toLowerCase().slice(0, 12)}-${i + 1}`).slice(0, 48),
      company,
      role,
      status: normalizeStatus(hasIdCol ? cols[3] : cols[2]),
      deadline: (hasIdCol ? cols[4] : cols[3])?.trim().slice(0, 32) ?? '',
      notes: (hasIdCol ? cols[5] : cols[4])?.trim().slice(0, 400) ?? '',
      updatedAt: nowIso
    });
  }
  return results.slice(0, MAX_STORED_APPLICATIONS);
}

let memoryApplications: JobApplicationRecord[] = [];

export function readStoredApplications(): JobApplicationRecord[] {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return [...memoryApplications];
    }
    const raw = localStorage.getItem(APPLICATIONS_STORAGE_KEY);
    if (!raw) return [...memoryApplications];
    return parseImportedApplications(raw);
  } catch {
    return [...memoryApplications];
  }
}

export function saveStoredApplications(items: JobApplicationRecord[]): void {
  memoryApplications = items.slice(0, MAX_STORED_APPLICATIONS);
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(APPLICATIONS_STORAGE_KEY, JSON.stringify(memoryApplications));
    }
  } catch {
    // Keep in-memory fallback when localStorage is restricted
  }
}

export const applicationTrackerTool: Tool = {
  id: 'application-tracker',
  name: 'Application tracker',
  accepts: ['.txt', '.md', '.docx', '.json', '.csv'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Track applications locally with status, deadlines, and CSV/JSON export',
  icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="8" x2="16" y1="2" y2="2"/><line x1="8" x2="16" y1="10" y2="10"/><line x1="8" x2="14" y1="14" y2="14"/>',
  optionFields: [
    {
      type: 'select',
      key: 'action',
      label: 'Tracker action',
      defaultValue: 'view',
      choices: [
        { value: 'view', label: 'View saved applications' },
        { value: 'add', label: 'Save / update application' },
        { value: 'import', label: 'Import from uploaded file or JSON/CSV box' },
        { value: 'remove', label: 'Remove matching company + role' },
        { value: 'clear', label: 'Clear all saved applications' }
      ]
    },
    {
      type: 'text',
      key: 'company',
      label: 'Organization / University',
      defaultValue: '',
      placeholder: 'e.g. Horizon Lab'
    },
    {
      type: 'text',
      key: 'role',
      label: 'Role title',
      defaultValue: '',
      placeholder: 'e.g. Research Engineer'
    },
    {
      type: 'select',
      key: 'status',
      label: 'Status',
      defaultValue: 'Applied',
      choices: ALLOWED_STATUSES.map(s => ({ value: s, label: s }))
    },
    {
      type: 'text',
      key: 'deadline',
      label: 'Deadline (YYYY-MM-DD)',
      defaultValue: '',
      placeholder: 'e.g. 2026-12-20'
    },
    {
      type: 'text',
      key: 'notes',
      label: 'Notes',
      defaultValue: '',
      placeholder: 'Referral, interview date, or portfolio link'
    },
    {
      type: 'textarea',
      key: 'importPayload',
      label: 'JSON or CSV import payload (used when importing without a file)',
      defaultValue: '',
      placeholder: 'Paste CSV (Company,Role,Status,Deadline,Notes) or JSON array'
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Export format',
      defaultValue: 'csv',
      choices: [
        { value: 'csv', label: 'CSV spreadsheet (.csv)' },
        { value: 'json', label: 'JSON backup (.json)' },
        { value: 'md', label: 'Markdown summary (.md)' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const action = String(options.values.action ?? 'view');
    const company = String(options.values.company ?? '').trim();
    const role = String(options.values.role ?? '').trim();
    const status = normalizeStatus(options.values.status);
    const deadline = String(options.values.deadline ?? '').trim();
    const notes = String(options.values.notes ?? '').trim();
    const exportFormat =
      options.values.exportFormat === 'json'
        ? 'json'
        : options.values.exportFormat === 'md'
          ? 'md'
          : 'csv';

    let items = readStoredApplications();

    if (action === 'add') {
      if (!company) throw new FieldValidationError('company', 'Enter an organization name to save.');
      if (!role) throw new FieldValidationError('role', 'Enter a role title to save.');
      const nowIso = new Date().toISOString().slice(0, 10);
      const idx = items.findIndex(
        x => x.company.toLowerCase() === company.toLowerCase() && x.role.toLowerCase() === role.toLowerCase()
      );
      if (idx >= 0) {
        items[idx] = { ...items[idx], status, deadline, notes, updatedAt: nowIso };
      } else {
        items.unshift({
          id: `app-${Date.now().toString(36)}`,
          company,
          role,
          status,
          deadline,
          notes,
          updatedAt: nowIso
        });
      }
      saveStoredApplications(items);
    } else if (action === 'import') {
      let raw = String(options.values.importPayload ?? '').trim();
      if (files.length > 0 && !raw) {
        const ext = files[0].name.toLowerCase();
        if (ext.endsWith('.docx')) {
          raw = await readTextFromFile(files[0], options.onProgress, options.signal);
        } else {
          raw = await readTextBlob(files[0], options.signal);
        }
        throwIfAborted(options.signal);
      }
      if (!raw) {
        throw new FieldValidationError(
          'importPayload',
          'Select a CSV/JSON file or paste CSV/JSON entries above before importing.'
        );
      }
      let imported: JobApplicationRecord[];
      try {
        imported = parseImportedApplications(raw);
      } catch {
        throw new FieldValidationError('importPayload', 'Could not parse JSON or CSV import payload.');
      }
      if (imported.length === 0) {
        throw new FieldValidationError('importPayload', 'No valid Company + Role entries found.');
      }
      const merged = [...items];
      for (const rec of imported) {
        const existing = merged.findIndex(
          x =>
            x.company.toLowerCase() === rec.company.toLowerCase() &&
            x.role.toLowerCase() === rec.role.toLowerCase()
        );
        if (existing >= 0) merged[existing] = rec;
        else merged.push(rec);
      }
      items = merged.slice(0, MAX_STORED_APPLICATIONS);
      throwIfAborted(options.signal);
      saveStoredApplications(items);
    } else if (action === 'remove') {
      if (!company && !role) {
        throw new FieldValidationError('company', 'Enter the company or role to remove.');
      }
      items = items.filter(x => {
        const matchCo = !company || x.company.toLowerCase() === company.toLowerCase();
        const matchRole = !role || x.role.toLowerCase() === role.toLowerCase();
        return !(matchCo && matchRole);
      });
      saveStoredApplications(items);
    } else if (action === 'clear') {
      items = [];
      saveStoredApplications(items);
    }

    const mdLines = [
      '# Job Applications (Local Browser Storage)',
      '',
      items.length === 0
        ? 'No saved applications yet. Switch Tracker action to "Save / update application" to add one.'
        : items
            .map(
              it =>
                `- **${it.company}** — ${it.role} (${it.status})${it.deadline ? ` · Due ${it.deadline}` : ''}${it.notes ? ` · ${it.notes}` : ''}`
            )
            .join('\n')
    ];
    const mdText = mdLines.join('\n') + '\n';

    const previewHtml =
      items.length === 0
        ? '<p class="studio-disclaimer">No saved applications yet. Choose <strong>Save / update application</strong> to add an entry locally.</p>'
        : `<div class="studio-table-wrap"><table class="studio-table"><thead><tr><th>Company</th><th>Role</th><th>Status</th><th>Deadline</th></tr></thead><tbody>${items
            .map(
              it =>
                `<tr><td>${escapeHtml(it.company)}</td><td>${escapeHtml(it.role)}</td><td>${escapeHtml(it.status)}</td><td>${escapeHtml(it.deadline || '—')}</td></tr>`
            )
            .join('')}</tbody></table></div>`;

    let outputBlob: Blob;
    let outputName: string;
    if (exportFormat === 'json') {
      outputName = 'applications.json';
      outputBlob = new Blob([JSON.stringify(items, null, 2)], {
        type: 'application/json;charset=utf-8'
      });
    } else if (exportFormat === 'md') {
      outputName = 'applications.md';
      outputBlob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
    } else {
      outputName = 'applications.csv';
      outputBlob = new Blob([exportApplicationsCsv(items)], {
        type: 'text/csv;charset=utf-8'
      });
    }

    return {
      summary: `${items.length} saved application(s) in local storage.`,
      previewText: mdText,
      previewHtml,
      outputs: items.length > 0 ? [{ name: outputName, blob: outputBlob }] : []
    };
  }
};
