import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

type Preset = 'fade' | 'slide' | 'bounce' | 'pulse' | 'spin' | 'custom';
type Easing = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';

const EASING_CSS: Record<Easing, string> = {
  linear: 'linear',
  ease: 'ease',
  'ease-in': 'ease-in',
  'ease-out': 'ease-out',
  'ease-in-out': 'ease-in-out'
};

function keyframesFor(preset: Preset): string {
  switch (preset) {
    case 'fade':
      return `from { opacity: 0; }\nto { opacity: 1; }`;
    case 'slide':
      return `from { transform: translateX(-100%); opacity: 0; }\nto { transform: translateX(0); opacity: 1; }`;
    case 'bounce':
      return `from, 20%, 53%, 80%, to { transform: translate3d(0,0,0); animation-timing-function: cubic-bezier(0.215,0.61,0.355,1); }\n40%, 43% { transform: translate3d(0,-30px,0); animation-timing-function: cubic-bezier(0.755,0.05,0.855,0.06); }\n70% { transform: translate3d(0,-15px,0); animation-timing-function: cubic-bezier(0.755,0.05,0.855,0.06); }\n90% { transform: translate3d(0,-4px,0); }`;
    case 'pulse':
      return `from { transform: scale3d(1, 1, 1); }\n50% { transform: scale3d(1.05, 1.05, 1.05); }\nto { transform: scale3d(1, 1, 1); }`;
    case 'spin':
      return `from { transform: rotate(0deg); }\nto { transform: rotate(360deg); }`;
    case 'custom':
    default:
      return `from { opacity: 0; transform: translateY(10px); }\nto { opacity: 1; transform: translateY(0); }`;
  }
}

export function generateCssAnimation(options: {
  preset: Preset;
  duration: number;
  easing: Easing;
  repeatCount: number | 'infinite';
  name: string;
  prefersReducedMotion: boolean;
}): { css: string; className: string; reducedMotionNote: string } {
  const { preset, duration, easing, repeatCount, name: animName, prefersReducedMotion } = options;
  const className = `animate-${animName}`;
  const easingCss = EASING_CSS[easing] ?? 'ease';
  const iteration = repeatCount === 'infinite' ? 'infinite' : String(repeatCount);
  const keyframes = keyframesFor(preset);

  const prefersReducedMotionCss = prefersReducedMotion
    ? `\n@media (prefers-reduced-motion: reduce) {\n  .${className} {\n    animation: none !important;\n  }\n}`
    : '';

  const css = [
    `@keyframes ${animName} {`,
    `  ${keyframes.replace(/\n/g, '\n  ')}`,
    `}`,
    `.${className} {`,
    `  animation: ${animName} ${duration}s ${easingCss} ${iteration} both;`,
    `}` + prefersReducedMotionCss
  ].join('\n');

  const reducedMotionNote = prefersReducedMotion
    ? 'Respects prefers-reduced-motion: animation disabled when reduced motion is requested.'
    : '';

  return { css, className, reducedMotionNote };
}

export const cssAnimationGeneratorTool: Tool = {
  id: 'css-animation-generator',
  name: 'CSS Animation Generator',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Generate CSS keyframe animations with live preview and export.',
  icon: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8Z"/>',

  optionFields: [
    {
      type: 'select',
      key: 'preset',
      label: 'Preset',
      defaultValue: 'fade',
      choices: [
        { value: 'fade', label: 'Fade in' },
        { value: 'slide', label: 'Slide in' },
        { value: 'bounce', label: 'Bounce' },
        { value: 'pulse', label: 'Pulse' },
        { value: 'spin', label: 'Spin' },
        { value: 'custom', label: 'Custom' }
      ]
    },
    {
      type: 'select',
      key: 'duration',
      label: 'Duration (seconds)',
      defaultValue: '1',
      choices: [
        { value: '0.5', label: '0.5s' },
        { value: '1', label: '1s' },
        { value: '2', label: '2s' },
        { value: '3', label: '3s' }
      ]
    },
    {
      type: 'select',
      key: 'easing',
      label: 'Easing',
      defaultValue: 'ease',
      choices: [
        { value: 'linear', label: 'Linear' },
        { value: 'ease', label: 'Ease' },
        { value: 'ease-in', label: 'Ease in' },
        { value: 'ease-out', label: 'Ease out' },
        { value: 'ease-in-out', label: 'Ease in-out' }
      ]
    },
    {
      type: 'select',
      key: 'repeatCount',
      label: 'Repeat count',
      defaultValue: '1',
      choices: [
        { value: '1', label: '1' },
        { value: '2', label: '2' },
        { value: '3', label: '3' },
        { value: 'infinite', label: 'Infinite' }
      ]
    },
    {
      type: 'text',
      key: 'name',
      label: 'Animation name',
      defaultValue: 'fadeIn',
      placeholder: 'fadeIn'
    }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const preset = (String(options.values.preset ?? 'fade') as Preset) || 'fade';
    const duration = Number(String(options.values.duration ?? '1')) || 1;
    const easing = (String(options.values.easing ?? 'ease') as Easing) || 'ease';
    const repeatCountRaw = String(options.values.repeatCount ?? '1');
    const repeatCount: number | 'infinite' = repeatCountRaw === 'infinite' ? 'infinite' : Number(repeatCountRaw) || 1;
    const name = String(options.values.name ?? 'fadeIn') || 'fadeIn';

    // prefers-reduced-motion is a user-agent preference; report it in output.
    const prefersReducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    const { css, className, reducedMotionNote } = generateCssAnimation({
      preset, duration, easing, repeatCount, name, prefersReducedMotion
    });
    throwIfAborted(options.signal);

    const htmlExample = `<div class="${className}">Animated content</div>`;
    const preview = [css, '', '/* Usage: */', htmlExample, '', reducedMotionNote].filter(Boolean).join('\n');

    return {
      summary: `Generated CSS animation “${name}” (${duration}s, ${easing}, ${repeatCount === 'infinite' ? 'infinite' : repeatCount + '×'}).`,
      previewText: preview,
      copyableItems: [css],
      outputs: [
        {
          name: 'animation.css',
          blob: new Blob([css], { type: 'text/css;charset=utf-8' })
        }
      ]
    };
  }
};
