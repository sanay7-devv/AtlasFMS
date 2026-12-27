export const themes = ['festival', 'professional'] as const;
export type Theme = typeof themes[number];
export const preferenceKey = 'pearlops.appearance';

export function readTheme(get = () => localStorage.getItem(preferenceKey)): Theme {
  try {
    return get() === 'professional' ? 'professional' : 'festival';
  } catch {
    return 'festival';
  }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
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
