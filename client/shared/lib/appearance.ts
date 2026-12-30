export const themes = ['festival', 'fall', 'dew', 'rays', 'professional'] as const;
export type Theme = typeof themes[number];
export const modes = ['light', 'dark', 'system'] as const;
export type ThemeMode = typeof modes[number];
export type ResolvedMode = 'light' | 'dark';

export const preferenceKey = 'pearlops.appearance';
export const modePreferenceKey = 'atlas.mode';

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (themes as readonly string[]).includes(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (modes as readonly string[]).includes(value);
}

export function readTheme(get: () => string | null = () => localStorage.getItem(preferenceKey)): Theme {
  try {
    const raw = get();
    return isTheme(raw) ? raw : 'festival';
  } catch {
    return 'festival';
  }
}

export function readMode(get: () => string | null = () => localStorage.getItem(modePreferenceKey)): ThemeMode {
  try {
    const raw = get();
    return isThemeMode(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function resolveMode(mode: ThemeMode, prefersDark?: boolean): ResolvedMode {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof prefersDark === 'boolean') return prefersDark ? 'dark' : 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function updateMetaThemeColor() {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim();
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.style = theme === 'professional' ? 'minimal' : 'toon';
  updateMetaThemeColor();
}

export function applyMode(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const resolved = resolveMode(mode);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document.documentElement.dataset.mode = resolved;
  updateMetaThemeColor();
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(preferenceKey, theme);
    return true;
  } catch {
    return false;
  }
}

export function saveMode(mode: ThemeMode) {
  applyMode(mode);
  try {
    localStorage.setItem(modePreferenceKey, mode);
    return true;
  } catch {
    return false;
  }
}
