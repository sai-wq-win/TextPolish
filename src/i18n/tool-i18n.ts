import { en, type MessageKey } from './en';
import { readLocale, t, type LocaleCode } from './index';

function hasKey(key: string): key is MessageKey {
  return key in en;
}

export function getToolName(toolId: string, fallback = toolId, locale: LocaleCode = readLocale()): string {
  const key = `tool.${toolId}.name`;
  return hasKey(key) ? t(key, undefined, locale) : fallback;
}

export function getToolDesc(toolId: string, fallback = '', locale: LocaleCode = readLocale()): string {
  const key = `tool.${toolId}.desc`;
  return hasKey(key) ? t(key, undefined, locale) : fallback;
}

export function getOptionLabel(
  fieldKey: string,
  fallback: string,
  locale: LocaleCode = readLocale(),
  toolId?: string
): string {
  if (toolId) {
    const scoped = `opt.${toolId}.${fieldKey}.label`;
    if (hasKey(scoped)) return t(scoped, undefined, locale);
  }
  const key = `opt.${fieldKey}.label`;
  return hasKey(key) ? t(key, undefined, locale) : fallback;
}

export function getOptionPlaceholder(
  fieldKey: string,
  fallback?: string,
  locale: LocaleCode = readLocale(),
  toolId?: string
): string | undefined {
  if (toolId) {
    const scoped = `opt.${toolId}.${fieldKey}.placeholder`;
    if (hasKey(scoped)) return t(scoped, undefined, locale);
  }
  const key = `opt.${fieldKey}.placeholder`;
  return hasKey(key) ? t(key, undefined, locale) : fallback;
}

export function getOptionChoiceLabel(
  fieldKey: string,
  choiceValue: string,
  fallback: string,
  locale: LocaleCode = readLocale(),
  toolId?: string
): string {
  if (toolId) {
    const scoped = `opt.${toolId}.${fieldKey}.${choiceValue}`;
    if (hasKey(scoped)) return t(scoped, undefined, locale);
  }
  const key = `opt.${fieldKey}.${choiceValue}`;
  return hasKey(key) ? t(key, undefined, locale) : fallback;
}
