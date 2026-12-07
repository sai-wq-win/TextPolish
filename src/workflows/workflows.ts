import type { MessageKey } from '../i18n';

export type WorkflowId =
  | 'prepare-paper'
  | 'clean-references'
  | 'prepare-pdf-submission'
  | 'check-limits'
  | 'career-application'
  | 'academic-manuscript-prep';

export interface WorkflowStep {
  toolId: string;
  labelKey: MessageKey;
}

export interface GuidedWorkflow {
  id: WorkflowId;
  titleKey: MessageKey;
  descKey: MessageKey;
  steps: WorkflowStep[];
}

export const GUIDED_WORKFLOWS: GuidedWorkflow[] = [
  {
    id: 'prepare-paper',
    titleKey: 'workflow.preparePaper.title',
    descKey: 'workflow.preparePaper.desc',
    steps: [
      { toolId: 'clean-text', labelKey: 'workflow.preparePaper.step1' },
      { toolId: 'count-words', labelKey: 'workflow.preparePaper.step2' },
      { toolId: 'readability', labelKey: 'workflow.preparePaper.step3' },
      { toolId: 'citation-formatter', labelKey: 'workflow.preparePaper.step4' }
    ]
  },
  {
    id: 'clean-references',
    titleKey: 'workflow.cleanReferences.title',
    descKey: 'workflow.cleanReferences.desc',
    steps: [
      { toolId: 'bibtex-cleaner', labelKey: 'workflow.cleanReferences.step1' },
      { toolId: 'reference-sorter', labelKey: 'workflow.cleanReferences.step2' },
      { toolId: 'citation-formatter', labelKey: 'workflow.cleanReferences.step3' }
    ]
  },
  {
    id: 'prepare-pdf-submission',
    titleKey: 'workflow.preparePdf.title',
    descKey: 'workflow.preparePdf.desc',
    steps: [
      { toolId: 'merge-pdfs', labelKey: 'workflow.preparePdf.step1' },
      { toolId: 'rotate-delete-pages', labelKey: 'workflow.preparePdf.step2' },
      { toolId: 'remove-pdf-metadata', labelKey: 'workflow.preparePdf.step3' },
      { toolId: 'submission-pack', labelKey: 'workflow.preparePdf.step4' }
    ]
  },
  {
    id: 'check-limits',
    titleKey: 'workflow.checkLimits.title',
    descKey: 'workflow.checkLimits.desc',
    steps: [
      { toolId: 'count-words', labelKey: 'workflow.checkLimits.step1' },
      { toolId: 'limit-checker', labelKey: 'workflow.checkLimits.step2' }
    ]
  },
  {
    id: 'career-application',
    titleKey: 'workflow.careerApp.title',
    descKey: 'workflow.careerApp.desc',
    steps: [
      { toolId: 'resume-studio', labelKey: 'workflow.careerApp.step1' },
      { toolId: 'ats-analyzer', labelKey: 'workflow.careerApp.step2' },
      { toolId: 'cover-letter-studio', labelKey: 'workflow.careerApp.step3' },
      { toolId: 'application-tracker', labelKey: 'workflow.careerApp.step4' }
    ]
  },
  {
    id: 'academic-manuscript-prep',
    titleKey: 'workflow.manuscriptPrep.title',
    descKey: 'workflow.manuscriptPrep.desc',
    steps: [
      { toolId: 'research-audit', labelKey: 'workflow.manuscriptPrep.step1' },
      { toolId: 'reference-audit', labelKey: 'workflow.manuscriptPrep.step2' },
      { toolId: 'academic-formatter', labelKey: 'workflow.manuscriptPrep.step3' },
      { toolId: 'remove-pdf-metadata', labelKey: 'workflow.manuscriptPrep.step4' }
    ]
  }
];

export function getWorkflowById(id: string): GuidedWorkflow | undefined {
  return GUIDED_WORKFLOWS.find(w => w.id === id);
}
