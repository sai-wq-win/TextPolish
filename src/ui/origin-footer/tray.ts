/* Collapsible Review-only Footer Dock & Tray.
 * Preserves reference dock orb, sheen, conic ring, grid-row accordion, spotlight halo,
 * pointer glow/rim tracking, and IntersectionObserver entrance.
 * Fixes closed-tray focusability with inert + aria-hidden and returns focus on close. */

import { t } from '../../i18n';
import { isElementVisible, prefersReducedMotion } from './particles';
import type { FeedbackTopic } from './review';

const EXPO = 'cubic-bezier(.16,1,.3,1)';

export interface TrayOptions {
  card: HTMLElement;
  getTopic: () => FeedbackTopic;
  onOpenChange: (open: boolean) => void;
}

export interface TrayController {
  element: HTMLElement;
  isOpen: () => boolean;
  open: (opts?: { scroll?: boolean; spotlight?: boolean }) => void;
  close: (opts?: { returnFocus?: boolean }) => void;
  toggle: () => void;
  syncIntro: () => void;
  refreshLocale: () => void;
  destroy: () => void;
}

export function createReviewTray(options: TrayOptions): TrayController {
  const section = document.createElement('div');
  section.className = 'fx-dock-section';

  section.innerHTML = `
    <div id="fxDockBar" class="fx-dock-bar">
      <div class="fx-dock-copy">
        <div class="fx-dock-orb" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"></path>
          </svg>
        </div>
        <div>
          <strong data-fx-dock-title></strong>
          <span data-fx-dock-sub></span>
        </div>
      </div>
      <div class="fx-dock-actions">
        <button type="button" id="fxDockReviewBtn" class="fx-dock-btn" aria-expanded="false" aria-controls="fxCollapseShell">
          <span aria-hidden="true">★</span>
          <span data-fx-dock-btn-label></span>
        </button>
        <button type="button" id="fxDockCloseBtn" class="fx-dock-collapse" hidden></button>
      </div>
    </div>

    <div id="fxCollapseShell" class="fx-collapse-shell" data-tray-mode="" aria-hidden="true" inert>
      <div class="fx-collapse-inner">
        <div class="fx-tray-layout">
          <div class="fx-intro-wrap">
            <div class="fx-intro">
              <span class="fx-kicker"><span class="fx-kicker-dot" aria-hidden="true"></span><span id="fxIntroKicker"></span></span>
              <h2 id="fxIntroTitle"></h2>
              <p id="fxIntroSub"></p>
            </div>
            <div class="fx-pledge-strip" data-fx-pledge-strip>
              <span class="fx-pledge-pill" data-fx-pledge="1"></span>
              <span class="fx-pledge-pill" data-fx-pledge="2"></span>
              <span class="fx-pledge-pill" data-fx-pledge="3"></span>
            </div>
          </div>
          <div id="fxGrid" class="fx-grid"></div>
        </div>
      </div>
    </div>
  `;

  const dockBar = section.querySelector<HTMLElement>('#fxDockBar')!;
  const dockTitle = section.querySelector<HTMLElement>('[data-fx-dock-title]')!;
  const dockSub = section.querySelector<HTMLElement>('[data-fx-dock-sub]')!;
  const dockReviewBtn = section.querySelector<HTMLButtonElement>('#fxDockReviewBtn')!;
  const dockBtnLabel = section.querySelector<HTMLElement>('[data-fx-dock-btn-label]')!;
  const dockCloseBtn = section.querySelector<HTMLButtonElement>('#fxDockCloseBtn')!;
  const shell = section.querySelector<HTMLElement>('#fxCollapseShell')!;
  const introKicker = section.querySelector<HTMLElement>('#fxIntroKicker')!;
  const introTitle = section.querySelector<HTMLElement>('#fxIntroTitle')!;
  const introSub = section.querySelector<HTMLElement>('#fxIntroSub')!;
  const pledgeStrip = section.querySelector<HTMLElement>('[data-fx-pledge-strip]')!;
  const pledge1 = section.querySelector<HTMLElement>('[data-fx-pledge="1"]')!;
  const pledge2 = section.querySelector<HTMLElement>('[data-fx-pledge="2"]')!;
  const pledge3 = section.querySelector<HTMLElement>('[data-fx-pledge="3"]')!;
  const grid = section.querySelector<HTMLElement>('#fxGrid')!;

  grid.appendChild(options.card);

  let opened = false;
  let spotlightTimer: number | null = null;
  let scrollTimer: number | null = null;
  let dockObserver: IntersectionObserver | null = null;
  let destroyed = false;

  function setIntroHeading(prefix: string, emWord: string, suffix: string): void {
    introTitle.textContent = '';
    if (prefix) introTitle.append(document.createTextNode(prefix));
    const em = document.createElement('em');
    em.textContent = emWord;
    introTitle.append(em);
    if (suffix) introTitle.append(document.createTextNode(suffix));
  }

  function syncIntro(): void {
    if (options.getTopic() === 'bug') {
      introKicker.textContent = t('origin.review.bugKicker');
      setIntroHeading(
        t('origin.review.bugTitlePrefix'),
        t('origin.review.bugTitleEm'),
        t('origin.review.bugTitleSuffix')
      );
      introSub.textContent = t('origin.review.bugSub');
    } else {
      introKicker.textContent = t('origin.review.introKicker');
      setIntroHeading(
        t('origin.review.introTitlePrefix'),
        t('origin.review.introTitleEm'),
        t('origin.review.introTitleSuffix')
      );
      introSub.textContent = t('origin.review.introSub');
    }
  }

  function refreshLocale(): void {
    dockTitle.textContent = t('origin.review.dockTitle');
    dockSub.textContent = t('origin.review.dockSub');
    dockBtnLabel.textContent = t('origin.review.dockBtn');
    dockCloseBtn.textContent = `${t('origin.review.dockHide')} ▴`;
    pledgeStrip.setAttribute('aria-label', t('origin.review.pledgesAria'));
    pledge1.textContent = t('origin.review.pledge1');
    pledge2.textContent = t('origin.review.pledge2');
    pledge3.textContent = t('origin.review.pledge3');
    syncIntro();
  }

  function clearTimers(): void {
    if (spotlightTimer !== null) {
      window.clearTimeout(spotlightTimer);
      spotlightTimer = null;
    }
    if (scrollTimer !== null) {
      window.clearTimeout(scrollTimer);
      scrollTimer = null;
    }
  }

  function open(opts: { scroll?: boolean; spotlight?: boolean } = {}): void {
    if (destroyed) return;
    const wasClosed = !opened;
    opened = true;

    shell.dataset.trayMode = 'review';
    shell.classList.add('is-open');
    shell.setAttribute('aria-hidden', 'false');
    shell.inert = false;

    dockBar.classList.add('is-open');
    dockReviewBtn.setAttribute('aria-expanded', 'true');
    dockCloseBtn.hidden = false;

    syncIntro();
    options.onOpenChange(true);

    if (wasClosed && !prefersReducedMotion()) {
      options.card.classList.remove('is-entering');
      void options.card.offsetWidth;
      options.card.classList.add('is-entering');
    }

    if (opts.scroll || opts.spotlight) {
      if (spotlightTimer !== null) window.clearTimeout(spotlightTimer);
      options.card.classList.add('is-spotlit');
      spotlightTimer = window.setTimeout(() => {
        spotlightTimer = null;
        options.card.classList.remove('is-spotlit');
      }, 1100);
    }

    if (opts.scroll) {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      if (prefersReducedMotion()) {
        options.card.scrollIntoView({ behavior: 'auto', block: 'center' });
      } else {
        scrollTimer = window.setTimeout(() => {
          scrollTimer = null;
          if (!destroyed && opened) {
            options.card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 140);
      }
    }
  }

  function close(opts: { returnFocus?: boolean } = {}): void {
    if (!opened && shell.inert) return;
    opened = false;
    clearTimers();

    shell.dataset.trayMode = '';
    shell.classList.remove('is-open');
    shell.setAttribute('aria-hidden', 'true');
    shell.inert = true;

    dockBar.classList.remove('is-open');
    dockReviewBtn.setAttribute('aria-expanded', 'false');
    dockCloseBtn.hidden = true;
    options.card.classList.remove('is-spotlit');

    options.onOpenChange(false);

    if (opts.returnFocus) {
      dockReviewBtn.focus({ preventScroll: true });
    }
  }

  function toggle(): void {
    if (opened) close({ returnFocus: true });
    else open({ scroll: true, spotlight: true });
  }

  // Pointer-following glow/rim on review card and submit button light
  const onCardPointerMove = (event: PointerEvent) => {
    if (prefersReducedMotion()) return;
    const rect = options.card.getBoundingClientRect();
    options.card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    options.card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };
  options.card.addEventListener('pointermove', onCardPointerMove, { passive: true });

  const sendBtn = options.card.querySelector<HTMLButtonElement>('#fxSend');
  const finePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const onBtnPointerMove = (event: PointerEvent) => {
    if (!sendBtn || prefersReducedMotion()) return;
    const rect = sendBtn.getBoundingClientRect();
    sendBtn.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    sendBtn.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };
  if (finePointer && sendBtn) {
    sendBtn.addEventListener('pointermove', onBtnPointerMove, { passive: true });
  }

  const onDockClick = () => toggle();
  const onHideClick = () => close({ returnFocus: true });
  dockReviewBtn.addEventListener('click', onDockClick);
  dockCloseBtn.addEventListener('click', onHideClick);

  // Quiet single entrance when the dock first becomes 18% visible
  if (!prefersReducedMotion() && typeof IntersectionObserver === 'function') {
    dockObserver = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        if (isElementVisible(dockBar) && typeof dockBar.animate === 'function' && !prefersReducedMotion()) {
          try {
            dockBar.animate(
              [
                { opacity: 0, transform: 'translateY(18px) scale(.985)' },
                { opacity: 1, transform: 'translateY(0) scale(1)' }
              ],
              { duration: 720, easing: EXPO }
            );
          } catch {
            // Ignore WAAPI errors
          }
        }
        dockObserver?.disconnect();
        dockObserver = null;
      },
      { threshold: 0.18 }
    );
    dockObserver.observe(dockBar);
  }

  refreshLocale();

  function destroy(): void {
    destroyed = true;
    clearTimers();
    dockObserver?.disconnect();
    dockObserver = null;
    dockReviewBtn.removeEventListener('click', onDockClick);
    dockCloseBtn.removeEventListener('click', onHideClick);
    options.card.removeEventListener('pointermove', onCardPointerMove);
    if (finePointer && sendBtn) {
      sendBtn.removeEventListener('pointermove', onBtnPointerMove);
    }
  }

  return {
    element: section,
    isOpen: () => opened,
    open,
    close,
    toggle,
    syncIntro,
    refreshLocale,
    destroy
  };
}
