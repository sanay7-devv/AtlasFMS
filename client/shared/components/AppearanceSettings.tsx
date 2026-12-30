import { useEffect, useRef, useState } from 'react';
import {
  modes,
  readMode,
  readTheme,
  resolveMode,
  saveMode,
  saveTheme,
  themes,
  type Theme,
  type ThemeMode,
} from '../lib/appearance';
import '../styles/appearance.css';

const choices: Record<Theme, [string, string]> = {
  festival: ['Festival', 'Ink on warm paper, ink-blue actions and marigold highlight. The house look.'],
  fall: ['Fall', 'Maple primary, marigold highlight and warm parchment.'],
  dew: ['Dew', 'Mint paper, deep teal and morning-lemon highlight.'],
  rays: ['Rays', 'Butter paper, cobalt primary and solar-yellow highlight.'],
  professional: ['Professional', 'Quiet warm neutrals, fine borders and deep teal.'],
};

const modeLabels: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

export function ThemeToggleButton() {
  const [mode, setMode] = useState<ThemeMode>(readMode);
  const resolved = resolveMode(mode);
  const isDark = resolved === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  useEffect(() => {
    const sync = () => setMode(readMode());
    window.addEventListener('atlas:mode-change', sync);
    return () => window.removeEventListener('atlas:mode-change', sync);
  }, []);

  function toggle() {
    const next: ThemeMode = isDark ? 'light' : 'dark';
    setMode(next);
    saveMode(next);
    window.dispatchEvent(new Event('atlas:mode-change'));
  }

  return (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

export function Appearance() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [mode, setMode] = useState<ThemeMode>(readMode);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    const sync = () => setMode(readMode());
    window.addEventListener('atlas:mode-change', sync);
    return () => window.removeEventListener('atlas:mode-change', sync);
  }, []);

  function selectTheme(value: Theme) {
    setTheme(value);
    setSaved(saveTheme(value));
  }

  function selectMode(value: ThemeMode) {
    setMode(value);
    setSaved(saveMode(value));
    window.dispatchEvent(new Event('atlas:mode-change'));
  }

  const resolved = resolveMode(mode);

  return (
    <>
      <button
        type="button"
        className="appearance-trigger"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Settings
      </button>
      <dialog className="appearance" ref={dialog} aria-labelledby="theme-title">
        <h2 id="theme-title">Appearance</h2>
        <p>Pick a colour mode and palette family for this browser.</p>

        <fieldset className="appearance-mode-group">
          <legend className="appearance-legend">Colour mode</legend>
          <div className="appearance-modes" role="radiogroup" aria-label="Colour mode">
            {modes.map(value => (
              <button
                key={value}
                type="button"
                className="appearance-mode-btn"
                role="radio"
                aria-checked={mode === value}
                onClick={() => selectMode(value)}
              >
                {modeLabels[value]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="appearance-mode-group">
          <legend className="appearance-legend">Palette family</legend>
          <div role="radiogroup" aria-label="Palette family">
            {themes.map(value => (
              <label key={value} className="appearance-option">
                <input
                  type="radio"
                  name="appearance"
                  value={value}
                  checked={theme === value}
                  onChange={() => selectTheme(value)}
                />
                <span>
                  <strong>{choices[value][0]}</strong>
                  {value === 'festival' && ' (default)'}
                  <small>{choices[value][1]}</small>
                  <span
                    className={'appearance-swatch' + (resolved === 'dark' ? ' dark' : '')}
                    data-theme={value}
                    aria-hidden="true"
                  >
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {!saved && <p role="status">Storage unavailable. This choice lasts until reload.</p>}
        <form method="dialog">
          <button type="submit">Done</button>
        </form>
      </dialog>
    </>
  );
}
