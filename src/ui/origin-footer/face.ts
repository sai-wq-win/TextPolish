/* Expressive rating face with unit-fixed eyebrows, cubic-out mouth morph,
 * pointer-tracking pupils, and a visibility-gated blink interval. */

import { isElementVisible, prefersReducedMotion } from './particles';

export type ReviewMood = 'neutral' | 'low' | 'mid' | 'high' | 'love';

export interface RatingFaceSpec {
  mood: ReviewMood;
  mouth: string;
  browL: string;
  browR: string;
  labelKey:
    | 'origin.review.rating0'
    | 'origin.review.rating1'
    | 'origin.review.rating2'
    | 'origin.review.rating3'
    | 'origin.review.rating4'
    | 'origin.review.rating5';
  promptKey:
    | 'origin.review.prompt0'
    | 'origin.review.prompt1'
    | 'origin.review.prompt2'
    | 'origin.review.prompt3'
    | 'origin.review.prompt4'
    | 'origin.review.prompt5';
}

/* Unit-qualified transforms fix the reference bug where unitless translate/rotate were rejected. */
export const RATING_SPECS: readonly RatingFaceSpec[] = [
  {
    mood: 'neutral',
    mouth: 'M23 41.5 Q32 41.5 41 41.5',
    browL: 'translate(0px, 0px)',
    browR: 'translate(0px, 0px)',
    labelKey: 'origin.review.rating0',
    promptKey: 'origin.review.prompt0'
  },
  {
    mood: 'low',
    mouth: 'M23 45.5 Q32 34.5 41 45.5',
    browL: 'translateY(-1px) rotate(-14deg)',
    browR: 'translateY(-1px) rotate(14deg)',
    labelKey: 'origin.review.rating1',
    promptKey: 'origin.review.prompt1'
  },
  {
    mood: 'mid',
    mouth: 'M24 44 Q32 39 40 44',
    browL: 'translateY(0px) rotate(-7deg)',
    browR: 'translateY(0px) rotate(7deg)',
    labelKey: 'origin.review.rating2',
    promptKey: 'origin.review.prompt2'
  },
  {
    mood: 'mid',
    mouth: 'M23 41.5 Q32 44.5 41 41.5',
    browL: 'translate(0px, 0px)',
    browR: 'translate(0px, 0px)',
    labelKey: 'origin.review.rating3',
    promptKey: 'origin.review.prompt3'
  },
  {
    mood: 'high',
    mouth: 'M22 39.5 Q32 50 42 39.5',
    browL: 'translateY(-1.2px)',
    browR: 'translateY(-1.2px)',
    labelKey: 'origin.review.rating4',
    promptKey: 'origin.review.prompt4'
  },
  {
    mood: 'love',
    mouth: 'M21 38 Q32 54.5 43 38',
    browL: 'translateY(-2px) rotate(-4deg)',
    browR: 'translateY(-2px) rotate(4deg)',
    labelKey: 'origin.review.rating5',
    promptKey: 'origin.review.prompt5'
  }
];

export const FACE_SVG_MARKUP = `
  <svg id="fxFace" class="fx-face" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle class="halo" cx="32" cy="32" r="29" stroke="none"></circle>
    <circle cx="32" cy="32" r="23"></circle>
    <ellipse class="cheek" cx="19" cy="36.5" rx="4.2" ry="2.5" stroke="none"></ellipse>
    <ellipse class="cheek" cx="45" cy="36.5" rx="4.2" ry="2.5" stroke="none"></ellipse>
    <path id="fxBrowL" class="brow" d="M19.5 20.5 Q24 19.5 27.5 20.5" stroke-width="1.8"></path>
    <path id="fxBrowR" class="brow" d="M36.5 20.5 Q40 19.5 44.5 20.5" stroke-width="1.8"></path>
    <g class="eyes-blink">
      <circle class="sclera" cx="23.5" cy="27.5" r="4.8"></circle>
      <circle class="sclera" cx="40.5" cy="27.5" r="4.8"></circle>
      <g id="fxEyes" class="eyes-group">
        <circle class="pupil" cx="23.5" cy="27.5" r="2.3" fill="var(--face-pupil, #1d211c)" stroke="none"></circle>
        <circle cx="24.4" cy="26.6" r="0.8" fill="#ffffff" stroke="none"></circle>
        <circle class="pupil" cx="40.5" cy="27.5" r="2.3" fill="var(--face-pupil, #1d211c)" stroke="none"></circle>
        <circle cx="41.4" cy="26.6" r="0.8" fill="#ffffff" stroke="none"></circle>
      </g>
    </g>
    <path class="tear" d="M18.5 31.5 C16.8 34.4 16.5 36.2 18.5 36.2 C20.5 36.2 20.2 34.4 18.5 31.5 Z" stroke="none"></path>
    <path id="fxMouth" d="M23 41.5 Q32 41.5 41 41.5" stroke-width="2.2"></path>
    <path class="spark" d="M52 10l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" stroke="none"></path>
  </svg>
`;

function parsePathNums(path: string): number[] {
  return (path.match(/-?\d*\.?\d+/g) ?? []).map(Number);
}

export interface FaceController {
  setRating: (value: number) => void;
  bounce: () => void;
  lookAtPoint: (clientX: number, clientY: number) => void;
  setActive: (open: boolean) => void;
  isBlinkTimerRunning: () => boolean;
  hasActiveRaf: () => boolean;
  destroy: () => void;
}

export function createFaceController(wrap: HTMLElement): FaceController {
  wrap.innerHTML = FACE_SVG_MARKUP;
  const face = wrap.querySelector<SVGSVGElement>('#fxFace')!;
  const browL = wrap.querySelector<SVGPathElement>('#fxBrowL')!;
  const browR = wrap.querySelector<SVGPathElement>('#fxBrowR')!;
  const eyes = wrap.querySelector<SVGGElement>('#fxEyes')!;
  const mouth = wrap.querySelector<SVGPathElement>('#fxMouth')!;

  let active = false;
  let destroyed = false;
  let blinkInterval: number | null = null;
  let blinkTimeout: number | null = null;
  let mouthRaf = 0;
  let renderedPath = mouth.getAttribute('d') ?? RATING_SPECS[0].mouth;

  function morphMouth(targetPath: string): void {
    if (mouthRaf) {
      window.cancelAnimationFrame(mouthRaf);
      mouthRaf = 0;
    }
    if (prefersReducedMotion() || !isElementVisible(mouth)) {
      mouth.setAttribute('d', targetPath);
      renderedPath = targetPath;
      return;
    }
    if (targetPath === renderedPath) return;

    const from = parsePathNums(renderedPath);
    const to = parsePathNums(targetPath);
    if (from.length !== 6 || to.length !== 6) {
      mouth.setAttribute('d', targetPath);
      renderedPath = targetPath;
      return;
    }

    const start = performance.now();
    const duration = 390;
    const step = (now: number) => {
      if (destroyed) {
        mouthRaf = 0;
        return;
      }
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - Math.pow(1 - progress, 3);
      const values = from.map((v, i) => v + (to[i] - v) * eased);
      const next = `M${values[0].toFixed(2)} ${values[1].toFixed(2)} Q${values[2].toFixed(2)} ${values[3].toFixed(2)} ${values[4].toFixed(2)} ${values[5].toFixed(2)}`;
      mouth.setAttribute('d', next);
      renderedPath = next;

      if (progress < 1) {
        mouthRaf = window.requestAnimationFrame(step);
      } else {
        mouth.setAttribute('d', targetPath);
        renderedPath = targetPath;
        mouthRaf = 0;
      }
    };
    mouthRaf = window.requestAnimationFrame(step);
  }

  function setRating(value: number): void {
    const idx = Math.max(0, Math.min(5, value));
    const spec = RATING_SPECS[idx];
    browL.style.transform = spec.browL;
    browR.style.transform = spec.browR;
    morphMouth(spec.mouth);

    face.classList.toggle('is-sad', idx === 1);
    face.classList.toggle('is-happy', idx >= 4);
    face.classList.toggle('is-ecstatic', idx === 5);
    wrap.classList.toggle('is-active', idx > 0);
  }

  function bounce(): void {
    if (prefersReducedMotion()) return;
    wrap.classList.remove('is-bounce');
    void wrap.getBoundingClientRect();
    wrap.classList.add('is-bounce');
  }

  function lookAtPoint(clientX: number, clientY: number): void {
    if (destroyed || !active || prefersReducedMotion() || document.hidden) return;
    const rect = face.getBoundingClientRect();
    if (!rect.width) return;
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height * 0.43);
    const dist = Math.hypot(dx, dy) || 1;
    const maxShift = 2.4;
    const factor = Math.min(1, dist / 160);
    eyes.style.transform = `translate(${((dx / dist) * maxShift * factor).toFixed(2)}px, ${((dy / dist) * maxShift * factor).toFixed(2)}px)`;
  }

  function recentreEyes(): void {
    eyes.style.transform = 'translate(0px, 0px)';
  }

  function stopBlinkTimer(): void {
    if (blinkInterval !== null) {
      window.clearInterval(blinkInterval);
      blinkInterval = null;
    }
    if (blinkTimeout !== null) {
      window.clearTimeout(blinkTimeout);
      blinkTimeout = null;
    }
    face.classList.remove('is-blinking');
  }

  function syncBlinkTimer(): void {
    const shouldRun = !destroyed && active && !document.hidden && !prefersReducedMotion();
    if (!shouldRun) {
      stopBlinkTimer();
      return;
    }
    if (blinkInterval !== null) return;
    blinkInterval = window.setInterval(() => {
      if (destroyed || !active || document.hidden || prefersReducedMotion()) {
        stopBlinkTimer();
        return;
      }
      if (!isElementVisible(face)) return;
      face.classList.add('is-blinking');
      if (blinkTimeout !== null) window.clearTimeout(blinkTimeout);
      blinkTimeout = window.setTimeout(() => {
        blinkTimeout = null;
        face.classList.remove('is-blinking');
      }, 180);
    }, 4200);
  }

  function setActive(open: boolean): void {
    active = open;
    if (!open) {
      recentreEyes();
    }
    syncBlinkTimer();
  }

  const onPointerMove = (event: PointerEvent) => lookAtPoint(event.clientX, event.clientY);
  const onPointerLeave = () => recentreEyes();
  const onVisibilityChange = () => syncBlinkTimer();

  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('visibilitychange', onVisibilityChange);

  setRating(0);

  function destroy(): void {
    destroyed = true;
    active = false;
    stopBlinkTimer();
    if (mouthRaf) {
      window.cancelAnimationFrame(mouthRaf);
      mouthRaf = 0;
    }
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', onPointerLeave);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  return {
    setRating,
    bounce,
    lookAtPoint,
    setActive,
    isBlinkTimerRunning: () => blinkInterval !== null,
    hasActiveRaf: () => mouthRaf !== 0,
    destroy
  };
}
