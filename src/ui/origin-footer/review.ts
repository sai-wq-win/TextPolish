/* Origin Review Card: 5-star radiogroup, mood face, topic chips, draft persistence,
 * circular character meter, Copy my note / Copied not sent, and public GitHub issue link.
 * Zero fetch, zero email, zero innerHTML of user text. */

import { GITHUB_ISSUES_URL } from '../../config/support';
import { readLocale, t, type MessageKey } from '../../i18n';
import { createFaceController, RATING_SPECS, type FaceController } from './face';
import { createParticleController, isElementVisible, prefersReducedMotion, type ParticleController } from './particles';

export type FeedbackTopic = '' | 'praise' | 'bug' | 'missing' | 'rough';

export const DRAFT_KEY = 'origin-feedback-draft';
export const MAX_FEEDBACK_LENGTH = 1000;
export const WARN_THRESHOLD = 850;
const METER_CIRCUMFERENCE = 43.98;
const STAR_PATH =
  'M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z';
const EXPO = 'cubic-bezier(.16,1,.3,1)';
const SPRING = 'cubic-bezier(.2,1.42,.35,1)';

const TOPIC_DEFS: Array<{ id: Exclude<FeedbackTopic, ''>; icon: string; labelKey: MessageKey; placeholderKey: MessageKey }> = [
  { id: 'praise', icon: '✦', labelKey: 'origin.review.topicPraise', placeholderKey: 'origin.review.phPraise' },
  { id: 'bug', icon: '◈', labelKey: 'origin.review.topicBug', placeholderKey: 'origin.review.phBug' },
  { id: 'missing', icon: '+', labelKey: 'origin.review.topicMissing', placeholderKey: 'origin.review.phMissing' },
  { id: 'rough', icon: '◇', labelKey: 'origin.review.topicRough', placeholderKey: 'origin.review.phRough' }
];

const TOPIC_IDS = new Set<string>(TOPIC_DEFS.map(d => d.id));

export interface FeedbackDraft {
  text: string;
  rating: number;
  topic: FeedbackTopic;
}

export function parseFeedbackDraft(raw: string | null): FeedbackDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.slice(0, MAX_FEEDBACK_LENGTH) : '';
    const rating =
      typeof obj.rating === 'number' && Number.isInteger(obj.rating) && obj.rating >= 0 && obj.rating <= 5
        ? obj.rating
        : 0;
    const topic: FeedbackTopic =
      typeof obj.topic === 'string' && TOPIC_IDS.has(obj.topic) ? (obj.topic as FeedbackTopic) : '';
    return { text, rating, topic };
  } catch {
    return null;
  }
}

export function getMeterState(length: number): { count: number; near: boolean; dashOffset: string } {
  const count = Math.max(0, Math.min(MAX_FEEDBACK_LENGTH, length));
  return {
    count,
    near: count >= WARN_THRESHOLD,
    dashOffset: (METER_CIRCUMFERENCE * (1 - Math.min(1, count / MAX_FEEDBACK_LENGTH))).toFixed(2)
  };
}

export interface FeedbackPayloadData {
  rating: number | null;
  topic: FeedbackTopic;
  message: string;
  theme?: string;
  language?: string;
}

export function formatFeedbackPlainText(data: FeedbackPayloadData): string {
  const lines: string[] = [];
  if (data.rating) lines.push(`rating: ${data.rating}/5`);
  lines.push(`type: ${data.topic || 'general'}`);
  if (data.message) lines.push(`message: ${data.message}`);
  if (data.theme) lines.push(`theme: ${data.theme}`);
  if (data.language) lines.push(`language: ${data.language}`);
  return lines.join('\n');
}

export function buildGitHubIssueUrl(baseIssuesUrl: string, data: FeedbackPayloadData): string {
  const base = baseIssuesUrl.replace(/\/+$/, '');
  const titleLabel =
    data.topic === 'bug'
      ? 'Bug report'
      : data.topic === 'missing'
        ? 'Tool suggestion'
        : data.topic === 'rough'
          ? 'UX feedback'
          : data.topic === 'praise'
            ? 'Feedback'
            : 'Feedback';
  const body = formatFeedbackPlainText(data);
  const params = new URLSearchParams({
    title: `[Origin] ${titleLabel}`,
    body
  });
  return `${base}/new?${params.toString()}`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function animateSafe(
  el: Element | null | undefined,
  frames: Keyframe[],
  options: KeyframeAnimationOptions
): Animation | null {
  if (prefersReducedMotion() || !isElementVisible(el) || typeof el.animate !== 'function') return null;
  try {
    return el.animate(frames, options);
  } catch {
    return null;
  }
}

function haptic(pattern: number | number[]): void {
  if (prefersReducedMotion()) return;
  if (typeof window.matchMedia !== 'function') return;
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Ignore unsupported vibration API errors
  }
}

export interface ReviewCardOptions {
  onTopicChange?: (topic: FeedbackTopic) => void;
  getTheme: () => string;
}

export interface ReviewCardController {
  element: HTMLElement;
  setActive: (open: boolean) => void;
  showForm: () => void;
  setTopic: (topic: FeedbackTopic) => void;
  getTopic: () => FeedbackTopic;
  hasDraft: () => boolean;
  /** Pre-selects a topic for the companion bot without ever overwriting an existing draft or inserting text. */
  applyBotSuggestion: (topic: FeedbackTopic) => void;
  focusTextarea: () => void;
  refreshLocale: () => void;
  isBlinkTimerRunning: () => boolean;
  hasActiveRaf: () => boolean;
  destroy: () => void;
}

export function createReviewCard(options: ReviewCardOptions): ReviewCardController {
  const card = document.createElement('section');
  card.id = 'footer-feedback-desk';
  card.className = 'fx-card';
  card.dataset.mood = 'neutral';
  card.setAttribute('aria-labelledby', 'fxReviewTitle');

  card.innerHTML = `
    <div class="fx-card-grain" aria-hidden="true"></div>
    <div class="fx-mood-bar" aria-hidden="true"></div>
    <form id="fxForm" novalidate>
      <div class="fx-head">
        <div>
          <span class="fx-kicker" data-fx-kicker></span>
          <h3 id="fxReviewTitle"></h3>
          <p class="fx-sub" id="fxPrompt"></p>
        </div>
        <div id="fxFaceWrap" class="fx-face-wrap" aria-hidden="true"></div>
      </div>

      <div class="fx-stars-dock">
        <div id="fxStars" class="fx-stars-row" role="radiogroup"></div>
        <div class="fx-rating-meta">
          <span id="fxRatingLabel" class="fx-rating-pill" aria-live="polite"></span>
          <button type="button" id="fxClearRating" class="fx-clear-rating" hidden></button>
        </div>
      </div>

      <div id="fxTypes" class="fx-types" role="group"></div>

      <div class="fx-field">
        <textarea id="fxText" class="fx-textarea" maxlength="${MAX_FEEDBACK_LENGTH}"></textarea>
        <span id="fxMeter" class="fx-meter">
          <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true">
            <circle class="ring-track" cx="9" cy="9" r="7" fill="none" stroke-width="2"></circle>
            <circle id="fxRing" class="ring-fill" cx="9" cy="9" r="7" fill="none" stroke-width="2" stroke-dasharray="43.98" stroke-dashoffset="43.98" stroke-linecap="round"></circle>
          </svg>
          <span id="fxMeterText">0 / ${MAX_FEEDBACK_LENGTH}</span>
        </span>
      </div>

      <div class="fx-meta-row">
        <label><input id="fxContext" type="checkbox" /> <span data-fx-context-label></span></label>
        <span id="fxDraft" aria-live="polite"></span>
      </div>

      <div id="fxAlert" class="fx-alert" role="alert" hidden></div>

      <div class="fx-actions">
        <button type="button" id="fxReset" class="fx-text-btn"></button>
        <button type="submit" id="fxSend" class="fx-btn"></button>
      </div>

      <div class="fx-github-row">
        <span data-fx-gh-note></span>
        <a id="fxGithubLink" class="fx-github-link" target="_blank" rel="noopener noreferrer"></a>
      </div>
    </form>

    <div id="fxDone" class="fx-done" hidden>
      <svg class="fx-seal" viewBox="0 0 88 88" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="44" cy="44" r="40"></circle><path d="M27 45l12 12 23-25"></path>
      </svg>
      <h3 id="fxDoneTitle" tabindex="-1"></h3>
      <p id="fxDoneText"></p>
      <div class="fx-done-actions" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:center;">
        <button type="button" id="fxAgain" class="fx-ghost"></button>
        <a id="fxDoneGithubLink" class="fx-github-link" target="_blank" rel="noopener noreferrer"></a>
      </div>
    </div>
  `;

  const form = card.querySelector<HTMLFormElement>('#fxForm')!;
  const kickerEl = card.querySelector<HTMLElement>('[data-fx-kicker]')!;
  const titleEl = card.querySelector<HTMLElement>('#fxReviewTitle')!;
  const promptEl = card.querySelector<HTMLElement>('#fxPrompt')!;
  const faceWrap = card.querySelector<HTMLElement>('#fxFaceWrap')!;
  const starsRow = card.querySelector<HTMLElement>('#fxStars')!;
  const ratingPill = card.querySelector<HTMLElement>('#fxRatingLabel')!;
  const clearRatingBtn = card.querySelector<HTMLButtonElement>('#fxClearRating')!;
  const typesRow = card.querySelector<HTMLElement>('#fxTypes')!;
  const textarea = card.querySelector<HTMLTextAreaElement>('#fxText')!;
  const meterEl = card.querySelector<HTMLElement>('#fxMeter')!;
  const ringEl = card.querySelector<SVGCircleElement>('#fxRing')!;
  const meterText = card.querySelector<HTMLElement>('#fxMeterText')!;
  const contextCheckbox = card.querySelector<HTMLInputElement>('#fxContext')!;
  const contextLabel = card.querySelector<HTMLElement>('[data-fx-context-label]')!;
  const draftEl = card.querySelector<HTMLElement>('#fxDraft')!;
  const alertEl = card.querySelector<HTMLElement>('#fxAlert')!;
  const resetBtn = card.querySelector<HTMLButtonElement>('#fxReset')!;
  const sendBtn = card.querySelector<HTMLButtonElement>('#fxSend')!;
  const ghNote = card.querySelector<HTMLElement>('[data-fx-gh-note]')!;
  const ghLink = card.querySelector<HTMLAnchorElement>('#fxGithubLink')!;
  const doneEl = card.querySelector<HTMLElement>('#fxDone')!;
  const doneSeal = card.querySelector<SVGSVGElement>('.fx-seal')!;
  const doneTitle = card.querySelector<HTMLElement>('#fxDoneTitle')!;
  const doneText = card.querySelector<HTMLElement>('#fxDoneText')!;
  const againBtn = card.querySelector<HTMLButtonElement>('#fxAgain')!;
  const doneGhLink = card.querySelector<HTMLAnchorElement>('#fxDoneGithubLink')!;

  const face: FaceController = createFaceController(faceWrap);
  const particles: ParticleController = createParticleController(card);

  const state = {
    rating: 0,
    topic: '' as FeedbackTopic,
    draftSaved: false
  };

  let doneBurstTimer: number | null = null;
  let destroyed = false;

  // Build star buttons (DOM APIs only)
  const starButtons: HTMLButtonElement[] = [];
  for (let n = 1; n <= 5; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-star';
    btn.setAttribute('role', 'radio');
    btn.dataset.n = String(n);
    btn.style.setProperty('--i', String(n - 1));
    btn.innerHTML = `
      <svg class="rays" viewBox="0 0 56 56" fill="none" stroke="var(--star-active)" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <line x1="28" y1="3" x2="28" y2="9"></line><line x1="28" y1="47" x2="28" y2="53"></line>
        <line x1="3" y1="28" x2="9" y2="28"></line><line x1="47" y1="28" x2="53" y2="28"></line>
        <line x1="10" y1="10" x2="15" y2="15"></line><line x1="41" y1="41" x2="46" y2="46"></line>
        <line x1="46" y1="10" x2="41" y2="15"></line><line x1="15" y1="41" x2="10" y2="46"></line>
      </svg>
      <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"></path></svg>
    `;
    starsRow.appendChild(btn);
    starButtons.push(btn);
  }

  // Build topic buttons (DOM APIs only)
  const topicButtons = new Map<Exclude<FeedbackTopic, ''>, HTMLButtonElement>();
  for (const def of TOPIC_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-type';
    btn.dataset.fxType = def.id;
    btn.setAttribute('aria-pressed', 'false');
    const iconSpan = document.createElement('span');
    iconSpan.setAttribute('aria-hidden', 'true');
    iconSpan.style.opacity = '0.7';
    iconSpan.textContent = def.icon;
    const labelSpan = document.createElement('span');
    labelSpan.dataset.fxTypeLabel = def.id;
    btn.append(iconSpan, labelSpan);
    typesRow.appendChild(btn);
    topicButtons.set(def.id, btn);
  }

  function currentPayload(): FeedbackPayloadData {
    const data: FeedbackPayloadData = {
      rating: state.rating || null,
      topic: state.topic,
      message: textarea.value.trim()
    };
    if (contextCheckbox.checked) {
      data.theme = options.getTheme();
      data.language = readLocale();
    }
    return data;
  }

  function syncGithubLinks(): void {
    const url = buildGitHubIssueUrl(GITHUB_ISSUES_URL, currentPayload());
    ghLink.href = url;
    doneGhLink.href = url;
  }

  function paintStars(preview = 0): void {
    const value = preview || state.rating;
    const spec = RATING_SPECS[value] ?? RATING_SPECS[0];
    card.dataset.mood = spec.mood;

    starButtons.forEach((btn, i) => {
      const idx = i + 1;
      btn.classList.toggle('on', i < value);
      btn.setAttribute('aria-checked', String(idx === state.rating));
      // Single roving tab stop: active star, or star 1 when unrated
      btn.tabIndex = idx === (state.rating || 1) ? 0 : -1;
    });

    const label = t(spec.labelKey);
    if (ratingPill.textContent !== label) ratingPill.textContent = label;
    ratingPill.classList.toggle('is-lit', value > 0);
    clearRatingBtn.hidden = state.rating === 0;
    promptEl.textContent = t(spec.promptKey);
    face.setRating(value);
  }

  function pulseEl(el: Element | null, strength: number): void {
    animateSafe(
      el,
      [{ transform: 'scale(1)' }, { transform: `scale(${strength})` }, { transform: 'scale(1)' }],
      { duration: 460, easing: SPRING }
    );
  }

  function starWave(n: number, amount = 1): void {
    if (prefersReducedMotion()) return;
    starButtons.slice(0, n).forEach((item, index) => {
      animateSafe(
        item,
        [
          { transform: 'translateY(0) scale(1)' },
          {
            transform: `translateY(${-7 * amount}px) scale(${1 + 0.1 * amount}) rotate(${index % 2 ? 2 : -2}deg)`,
            offset: 0.42
          },
          { transform: 'translateY(0) scale(1)' }
        ],
        { duration: 440, delay: index * 42, easing: EXPO }
      );
    });
  }

  function starShockwave(star: HTMLButtonElement): void {
    if (prefersReducedMotion() || !isElementVisible(star)) return;
    const ring = document.createElement('i');
    ring.className = 'fx-ring';
    ring.setAttribute('aria-hidden', 'true');
    star.appendChild(ring);
    const anim = animateSafe(
      ring,
      [
        { transform: 'scale(.35)', opacity: 0.95 },
        { transform: 'scale(2.05)', opacity: 0 }
      ],
      { duration: 620, easing: EXPO }
    );
    if (anim) anim.onfinish = () => ring.remove();
    else ring.remove();
  }

  function setRating(n: number, mode: 'pointer' | 'keyboard' | 'silent'): void {
    state.rating = n;
    paintStars(0);
    syncGithubLinks();

    const star = n >= 1 ? starButtons[n - 1] : undefined;
    if (mode === 'pointer' && star) {
      if (!prefersReducedMotion()) {
        star.classList.remove('pop');
        void star.offsetWidth;
        star.classList.add('pop');
        starWave(n, 1);
        starShockwave(star);
        pulseEl(faceWrap, n === 5 ? 1.13 : 1.07);
        pulseEl(ratingPill, 1.06);
        if (n >= 4) {
          particles.burstCanvas(star, {
            count: n === 5 ? 34 : 16,
            power: n === 5 ? 1.18 : 0.82,
            size: n === 5 ? 6 : 5,
            colors: ['var(--star-active)', 'var(--accent-lime)', '#7ae5aa', '#ffffff'],
            shapes: ['star', 'star', 'dot', 'line']
          });
        }
        if (n === 5) {
          particles.burstSquares(star);
        }
      }
      haptic(n === 5 ? [10, 25, 14] : 8);
    } else if (mode === 'keyboard' && star) {
      // Keyboard arrows: glyph pop and CSS face bounce only (per reference spec)
      face.bounce();
      if (!prefersReducedMotion()) {
        star.classList.remove('pop');
        void star.offsetWidth;
        star.classList.add('pop');
      }
    }

    saveDraft();
  }

  function updatePlaceholder(): void {
    const def = TOPIC_DEFS.find(d => d.id === state.topic);
    textarea.placeholder = t(def ? def.placeholderKey : 'origin.review.phDefault');
  }

  function setTopic(topic: FeedbackTopic, notify = true): void {
    state.topic = topic;
    for (const [id, btn] of topicButtons) {
      btn.setAttribute('aria-pressed', String(id === topic));
    }
    updatePlaceholder();
    syncGithubLinks();
    if (notify) options.onTopicChange?.(topic);
    saveDraft();
  }

  function updateMeter(): void {
    const m = getMeterState(textarea.value.length);
    meterText.textContent = `${m.count} / ${MAX_FEEDBACK_LENGTH}`;
    meterEl.classList.toggle('near', m.near);
    ringEl.style.strokeDashoffset = m.dashOffset;
  }

  function showAlert(msg: string, kind: 'error' | 'warn' = 'error'): void {
    alertEl.hidden = !msg;
    alertEl.className = `fx-alert ${kind}`;
    alertEl.textContent = msg;
  }

  function saveDraft(): void {
    const text = textarea.value;
    try {
      if (text || state.rating || state.topic) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ text, rating: state.rating, topic: state.topic }));
        state.draftSaved = true;
        draftEl.textContent = t('origin.review.draftSaved');
      } else {
        localStorage.removeItem(DRAFT_KEY);
        state.draftSaved = false;
        draftEl.textContent = '';
      }
    } catch {
      state.draftSaved = false;
      draftEl.textContent = '';
    }
  }

  function hasDraft(): boolean {
    return Boolean(textarea.value.trim() || state.rating > 0 || state.topic);
  }

  function showForm(): void {
    if (doneBurstTimer !== null) {
      window.clearTimeout(doneBurstTimer);
      doneBurstTimer = null;
    }
    form.hidden = false;
    doneEl.hidden = true;
  }

  function showDone(): void {
    form.hidden = true;
    doneEl.hidden = false;
    doneTitle.textContent = t('origin.review.doneTitle');
    doneText.textContent = t('origin.review.doneText');
    syncGithubLinks();
    doneTitle.focus({ preventScroll: true });

    if (doneBurstTimer !== null) window.clearTimeout(doneBurstTimer);
    if (!prefersReducedMotion()) {
      doneBurstTimer = window.setTimeout(() => {
        doneBurstTimer = null;
        if (destroyed || doneEl.hidden) return;
        particles.burstCanvas(doneSeal, {
          count: 26,
          upward: true,
          power: 0.95,
          size: 5.5,
          colors: ['var(--green)', 'var(--accent-lime)', '#ffffff'],
          shapes: ['star', 'dot', 'line']
        });
      }, 520);
    }
  }

  function resetForm(): void {
    textarea.value = '';
    contextCheckbox.checked = false;
    state.rating = 0;
    state.topic = '';
    for (const btn of topicButtons.values()) btn.setAttribute('aria-pressed', 'false');
    updatePlaceholder();
    paintStars(0);
    updateMeter();
    showAlert('');
    syncGithubLinks();
    saveDraft();
  }

  function refreshLocale(): void {
    kickerEl.textContent = t('origin.review.kicker');
    titleEl.textContent = t('origin.review.title');
    starsRow.setAttribute('aria-label', t('origin.review.starsAria'));
    typesRow.setAttribute('aria-label', t('origin.review.typesAria'));
    textarea.setAttribute('aria-label', t('origin.review.textareaAria'));
    clearRatingBtn.textContent = t('origin.review.clearRating');
    contextLabel.textContent = t('origin.review.attachContext');
    resetBtn.textContent = t('origin.review.clearForm');
    sendBtn.textContent = t('origin.review.copyBtn');
    ghNote.textContent = t('origin.review.githubNote');
    ghLink.textContent = `${t('origin.review.githubLink')} ↗`;
    doneGhLink.textContent = `${t('origin.review.githubLink')} ↗`;
    againBtn.textContent = t('origin.review.backToForm');
    doneTitle.textContent = t('origin.review.doneTitle');
    doneText.textContent = t('origin.review.doneText');

    starButtons.forEach((btn, i) => {
      btn.setAttribute('aria-label', t(RATING_SPECS[i + 1].labelKey));
    });
    for (const def of TOPIC_DEFS) {
      const labelSpan = typesRow.querySelector<HTMLElement>(`[data-fx-type-label="${def.id}"]`);
      if (labelSpan) labelSpan.textContent = t(def.labelKey);
    }

    updatePlaceholder();
    paintStars(0);
    if (state.draftSaved) draftEl.textContent = t('origin.review.draftSaved');
    syncGithubLinks();
  }

  // Event listeners
  const starHandlers: Array<() => void> = [];
  starButtons.forEach((btn, idx) => {
    const n = idx + 1;
    const onEnter = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') paintStars(n);
      if (event.pointerType !== 'touch') starWave(n, 0.72);
    };
    const onClick = () => {
      const rect = btn.getBoundingClientRect();
      face.lookAtPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      setRating(n, 'pointer');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const rtl = document.documentElement.dir === 'rtl';
      const stepMap: Record<string, number> = {
        ArrowUp: 1,
        ArrowDown: -1,
        ArrowRight: rtl ? -1 : 1,
        ArrowLeft: rtl ? 1 : -1
      };
      const step = stepMap[event.key];
      if (!step) return;
      event.preventDefault();
      const next = Math.min(5, Math.max(1, n + step));
      setRating(next, 'keyboard');
      starButtons[next - 1].focus();
    };
    btn.addEventListener('pointerenter', onEnter);
    btn.addEventListener('click', onClick);
    btn.addEventListener('keydown', onKeyDown);
    starHandlers.push(() => {
      btn.removeEventListener('pointerenter', onEnter);
      btn.removeEventListener('click', onClick);
      btn.removeEventListener('keydown', onKeyDown);
    });
  });

  const onStarsLeave = () => paintStars(0);
  const onClearRating = () => setRating(0, 'silent');
  const onTypesClick = (event: MouseEvent) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-fx-type]');
    if (!btn) return;
    const id = btn.dataset.fxType as Exclude<FeedbackTopic, ''>;
    setTopic(state.topic === id ? '' : id);
  };
  const onTextInput = () => {
    updateMeter();
    showAlert('');
    syncGithubLinks();
    saveDraft();
  };
  const onContextChange = () => syncGithubLinks();
  const onResetClick = () => resetForm();
  const onAgainClick = () => {
    showForm();
    textarea.focus({ preventScroll: true });
  };
  const onSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    showAlert('');
    const message = textarea.value.trim();
    if (!state.rating && message.length < 3) {
      showAlert(t('origin.review.validation'), 'error');
      textarea.focus();
      return;
    }
    const plain = formatFeedbackPlainText(currentPayload());
    if (await copyTextSafe(plain)) {
      showDone();
    } else {
      showAlert(t('origin.review.copyFailed'), 'warn');
    }
  };

  starsRow.addEventListener('pointerleave', onStarsLeave);
  clearRatingBtn.addEventListener('click', onClearRating);
  typesRow.addEventListener('click', onTypesClick);
  textarea.addEventListener('input', onTextInput);
  contextCheckbox.addEventListener('change', onContextChange);
  resetBtn.addEventListener('click', onResetClick);
  againBtn.addEventListener('click', onAgainClick);
  form.addEventListener('submit', onSubmit);

  // Restore saved draft safely
  try {
    const restored = parseFeedbackDraft(localStorage.getItem(DRAFT_KEY));
    if (restored) {
      textarea.value = restored.text;
      state.rating = restored.rating;
      state.topic = restored.topic;
      state.draftSaved = Boolean(restored.text || restored.rating || restored.topic);
      for (const [id, btn] of topicButtons) {
        btn.setAttribute('aria-pressed', String(id === state.topic));
      }
    }
  } catch {
    // Ignore storage read errors
  }

  refreshLocale();
  updateMeter();

  function destroy(): void {
    destroyed = true;
    if (doneBurstTimer !== null) {
      window.clearTimeout(doneBurstTimer);
      doneBurstTimer = null;
    }
    starHandlers.forEach(fn => fn());
    starsRow.removeEventListener('pointerleave', onStarsLeave);
    clearRatingBtn.removeEventListener('click', onClearRating);
    typesRow.removeEventListener('click', onTypesClick);
    textarea.removeEventListener('input', onTextInput);
    contextCheckbox.removeEventListener('change', onContextChange);
    resetBtn.removeEventListener('click', onResetClick);
    againBtn.removeEventListener('click', onAgainClick);
    form.removeEventListener('submit', onSubmit);
    face.destroy();
    particles.destroy();
  }

  return {
    element: card,
    setActive: (open: boolean) => face.setActive(open),
    showForm,
    setTopic: (topic: FeedbackTopic) => setTopic(topic, true),
    getTopic: () => state.topic,
    hasDraft,
    applyBotSuggestion: (topic: FeedbackTopic) => {
      // Never overwrite an existing draft or insert feedback text without user action.
      if (!hasDraft() && topic) {
        setTopic(topic, true);
      }
    },
    focusTextarea: () => textarea.focus({ preventScroll: true }),
    refreshLocale,
    isBlinkTimerRunning: () => face.isBlinkTimerRunning(),
    hasActiveRaf: () => face.hasActiveRaf() || particles.hasActiveRaf(),
    destroy
  };
}
