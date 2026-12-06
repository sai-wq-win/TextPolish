const FAVOURITES_KEY = 'textpolish-favourites';
const RECENT_TOOLS_KEY = 'textpolish-recent-tools';
const MAX_RECENT_TOOLS = 6;

export function readFavourites(): string[] {
  try {
    const raw = localStorage.getItem(FAVOURITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isFavouriteTool(toolId: string): boolean {
  return readFavourites().includes(toolId);
}

export function toggleFavouriteTool(toolId: string): string[] {
  const current = readFavourites();
  const next = current.includes(toolId)
    ? current.filter(id => id !== toolId)
    : [toolId, ...current];
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function readRecentToolIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentToolId(toolId: string): string[] {
  const current = readRecentToolIds().filter(id => id !== toolId);
  const next = [toolId, ...current].slice(0, MAX_RECENT_TOOLS);
  try {
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
