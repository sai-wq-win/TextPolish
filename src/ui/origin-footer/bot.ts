/* Post-task Origin Companion Bot.
 * - Success variant appears 360ms after a real completed download.
 * - Error variant appears after a genuine non-validation, non-cancelled runtime failure.
 * - Max once per session, never over an open modal, never steals focus.
 * - Never attaches file names/contents, never overwrites an existing draft, never inserts text. */

import { t } from '../../i18n';
import { prefersReducedMotion } from './particles';
import type { FeedbackTopic } from './review';

export type BotKind = 'success' | 'error';

export const BOT_SESSION_KEY = 'origin-bot-shown';

export function readBotShownSession(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(BOT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markBotShownSession(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(BOT_SESSION_KEY, '1');
  } catch {
    // Fall back to in-memory flag when sessionStorage is blocked or unavailable.
  }
}

export interface CompanionBotOptions {
  onOpenReview: (topic: FeedbackTopic) => void;
  hasBlockingModal?: () => boolean;
}

export interface CompanionBotController {
  element: HTMLElement;
  notifySuccess: (toolName: string) => void;
  notifyError: (toolName: string) => void;
  flushPendingError: () => void;
  isOpen: () => boolean;
  dismiss: () => void;
  refreshLocale: () => void;
  hasShownThisSession: () => boolean;
  destroy: () => void;
}

function defaultHasBlockingModal(): boolean {
  const panel = document.getElementById('panel');
  if (panel && !panel.hidden && panel.classList.contains('open')) return true;
  if (document.querySelector('.wb-overlay')) return true;
  if (document.querySelector('.ed-modal-backdrop:not([hidden])')) return true;
  if (document.querySelector('#palette-backdrop:not([hidden])')) return true;
  if (document.querySelector('#shortcuts-backdrop:not([hidden])')) return true;
  return false;
}

export function createCompanionBot(options: CompanionBotOptions): CompanionBotController {
  const bot = document.createElement('aside');
  bot.id = 'originBot';
  bot.className = 'origin-bot';
  bot.setAttribute('role', 'status');
  bot.setAttribute('aria-live', 'polite');
  bot.setAttribute('aria-hidden', 'true');
  bot.inert = true;

  bot.innerHTML = `
    <div class="bot-head">
      <div class="bot-avatar" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="7" width="16" height="12" rx="4"></rect>
          <path d="M12 3v4"></path>
          <circle cx="9.5" cy="13" r="1.2" fill="currentColor" stroke="none"></circle>
          <circle cx="14.5" cy="13" r="1.2" fill="currentColor" stroke="none"></circle>
        </svg>
      </div>
      <div style="min-width:0;flex:1;">
        <div class="bot-kicker"><span id="botTag"></span></div>
        <h4 id="botTitle" class="bot-title"></h4>
        <p id="botBody" class="bot-body"></p>
      </div>
      <button id="botCloseBtn" type="button" class="bot-close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>
      </button>
    </div>
    <div id="botActions" class="bot-actions"></div>
  `;

  const tagEl = bot.querySelector<HTMLElement>('#botTag')!;
  const titleEl = bot.querySelector<HTMLElement>('#botTitle')!;
  const bodyEl = bot.querySelector<HTMLElement>('#botBody')!;
  const closeBtn = bot.querySelector<HTMLButtonElement>('#botCloseBtn')!;
  const actionsEl = bot.querySelector<HTMLElement>('#botActions')!;

  const hasModal = options.hasBlockingModal ?? defaultHasBlockingModal;

  let shownThisSession = readBotShownSession();
  let open = false;
  let activeKind: BotKind = 'success';
  let activeToolName = '';
  let pendingErrorTool: string | null = null;
  let showTimer: number | null = null;
  let destroyed = false;

  function renderContent(): void {
    const name = activeToolName || t('origin.bot.defaultTool');
    bot.classList.toggle('is-error', activeKind === 'error');
    closeBtn.setAttribute('aria-label', t('origin.bot.dismissAria'));
    actionsEl.textContent = '';

    if (activeKind === 'error') {
      tagEl.textContent = t('origin.bot.errorTag');
      titleEl.textContent = t('origin.bot.errorTitle', { tool: name });
      bodyEl.textContent = t('origin.bot.errorBody');

      const reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'bot-btn is-danger';
      reportBtn.dataset.botAction = 'report-bug';
      reportBtn.textContent = t('origin.bot.reportError');

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'bot-btn';
      dismissBtn.dataset.botAction = 'dismiss';
      dismissBtn.textContent = t('origin.bot.dismiss');

      actionsEl.append(reportBtn, dismissBtn);
    } else {
      tagEl.textContent = t('origin.bot.successTag');
      titleEl.textContent = t('origin.bot.successTitle', { tool: name });
      bodyEl.textContent = t('origin.bot.successBody');

      const praiseBtn = document.createElement('button');
      praiseBtn.type = 'button';
      praiseBtn.className = 'bot-btn is-primary';
      praiseBtn.dataset.botAction = 'worked-review';
      praiseBtn.textContent = t('origin.bot.workedWell');

      const bugBtn = document.createElement('button');
      bugBtn.type = 'button';
      bugBtn.className = 'bot-btn';
      bugBtn.dataset.botAction = 'report-bug';
      bugBtn.textContent = t('origin.bot.hitError');

      const notNowBtn = document.createElement('button');
      notNowBtn.type = 'button';
      notNowBtn.className = 'bot-btn';
      notNowBtn.dataset.botAction = 'dismiss';
      notNowBtn.textContent = t('origin.bot.notNow');

      actionsEl.append(praiseBtn, bugBtn, notNowBtn);
    }
  }

  function show(kind: BotKind, toolName: string): void {
    if (destroyed || shownThisSession) return;
    if (hasModal()) return;
    shownThisSession = true;
    markBotShownSession();
    open = true;
    activeKind = kind;
    activeToolName = toolName;
    renderContent();
    bot.classList.add('is-open');
    bot.setAttribute('aria-hidden', 'false');
    bot.inert = false;
  }

  function dismiss(): void {
    if (showTimer !== null) {
      window.clearTimeout(showTimer);
      showTimer = null;
    }
    open = false;
    bot.classList.remove('is-open');
    bot.setAttribute('aria-hidden', 'true');
    bot.inert = true;
  }

  function notifySuccess(toolName: string): void {
    if (destroyed || shownThisSession) return;
    pendingErrorTool = null;
    if (showTimer !== null) window.clearTimeout(showTimer);
    if (prefersReducedMotion()) {
      show('success', toolName);
      return;
    }
    showTimer = window.setTimeout(() => {
      showTimer = null;
      show('success', toolName);
    }, 360);
  }

  function notifyError(toolName: string): void {
    if (destroyed || shownThisSession) return;
    if (hasModal()) {
      pendingErrorTool = toolName;
      return;
    }
    pendingErrorTool = null;
    show('error', toolName);
  }

  function flushPendingError(): void {
    if (destroyed || shownThisSession || pendingErrorTool === null) return;
    if (hasModal()) return;
    const toolName = pendingErrorTool;
    pendingErrorTool = null;
    show('error', toolName);
  }

  const onCloseClick = () => dismiss();
  const onActionClick = (event: MouseEvent) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-bot-action]');
    if (!btn) return;
    const action = btn.dataset.botAction;
    dismiss();
    if (action === 'worked-review') {
      options.onOpenReview('praise');
    } else if (action === 'report-bug') {
      options.onOpenReview('bug');
    }
  };

  closeBtn.addEventListener('click', onCloseClick);
  actionsEl.addEventListener('click', onActionClick);

  function destroy(): void {
    destroyed = true;
    pendingErrorTool = null;
    dismiss();
    closeBtn.removeEventListener('click', onCloseClick);
    actionsEl.removeEventListener('click', onActionClick);
  }

  return {
    element: bot,
    notifySuccess,
    notifyError,
    flushPendingError,
    isOpen: () => open,
    dismiss,
    refreshLocale: () => {
      if (open) renderContent();
    },
    hasShownThisSession: () => shownThisSession,
    destroy
  };
}
