/* Orchestrator for Origin's Review System (dock, collapsible tray, review card, face,
 * dual particle layers, and companion bot). Review System Only. */

import { createCompanionBot, type CompanionBotController } from './bot';
import { prefersReducedMotion } from './particles';
import { createReviewCard, type FeedbackTopic, type ReviewCardController } from './review';
import { createReviewTray, type TrayController } from './tray';

export interface OriginReviewSystemOptions {
  footerInner: HTMLElement;
  insertBefore?: Element | null;
  botMount: HTMLElement;
  getTheme: () => string;
  hasBlockingModal?: () => boolean;
}

export interface OriginReviewSystemController {
  openReview: (topic?: FeedbackTopic, opts?: { fromBot?: boolean }) => void;
  closeReview: (opts?: { returnFocus?: boolean }) => void;
  notifyTaskSuccess: (toolName: string) => void;
  notifyTaskError: (toolName: string) => void;
  notifyModalClosed: () => void;
  handleEscape: () => boolean;
  refreshLocale: () => void;
  destroy: () => void;
}

export function initOriginReviewSystem(options: OriginReviewSystemOptions): OriginReviewSystemController {
  let tray: TrayController | null = null;
  let focusTimer: number | null = null;

  const review: ReviewCardController = createReviewCard({
    getTheme: options.getTheme,
    onTopicChange: () => tray?.syncIntro()
  });

  tray = createReviewTray({
    card: review.element,
    getTopic: () => review.getTopic(),
    onOpenChange: open => review.setActive(open)
  });

  const openReview = (topic?: FeedbackTopic, opts: { fromBot?: boolean } = {}) => {
    review.showForm();
    if (opts.fromBot && topic) {
      review.applyBotSuggestion(topic);
    } else if (topic) {
      review.setTopic(topic);
    }
    tray?.open({ scroll: true, spotlight: true });
    if (focusTimer !== null) window.clearTimeout(focusTimer);
    if (prefersReducedMotion()) {
      focusTimer = null;
      if (tray?.isOpen()) review.focusTextarea();
    } else {
      focusTimer = window.setTimeout(() => {
        focusTimer = null;
        if (tray?.isOpen()) review.focusTextarea();
      }, 240);
    }
  };

  const bot: CompanionBotController = createCompanionBot({
    hasBlockingModal: options.hasBlockingModal,
    onOpenReview: topic => openReview(topic, { fromBot: true })
  });

  options.footerInner.insertBefore(tray.element, options.insertBefore ?? options.footerInner.firstChild);
  options.botMount.appendChild(bot.element);

  function handleEscape(): boolean {
    if (bot.isOpen()) {
      bot.dismiss();
      return true;
    }
    if (tray?.isOpen()) {
      tray.close({ returnFocus: true });
      return true;
    }
    return false;
  }

  function destroy(): void {
    if (focusTimer !== null) {
      window.clearTimeout(focusTimer);
      focusTimer = null;
    }
    bot.destroy();
    tray?.destroy();
    review.destroy();
    tray?.element.remove();
    bot.element.remove();
  }

  return {
    openReview,
    closeReview: opts => tray?.close(opts),
    notifyTaskSuccess: toolName => bot.notifySuccess(toolName),
    notifyTaskError: toolName => bot.notifyError(toolName),
    notifyModalClosed: () => bot.flushPendingError(),
    handleEscape,
    refreshLocale: () => {
      tray?.refreshLocale();
      review.refreshLocale();
      bot.refreshLocale();
    },
    destroy
  };
}
