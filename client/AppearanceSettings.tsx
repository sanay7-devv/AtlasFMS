import { useRef, useState } from 'react';
import { readTheme, saveTheme, themes, type Theme } from './appearance';
import './appearance.css';

const choices = {
  festival: ['Festival', 'Warm paper, ink-blue actions, comic outlines and mustard highlights.'],
  professional: ['Professional', 'Warm neutrals, fine borders and deep teal.']
};

export function Appearance() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [theme, setTheme] = useState(readTheme);
  const [saved, setSaved] = useState(true);
  function select(value: Theme) {
    setTheme(value);
    setSaved(saveTheme(value));
  }

  return <>
    <button type="button" className="appearance-trigger" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>Settings</button>
    <dialog className="appearance" ref={dialog} aria-labelledby="theme-title">
      <h2 id="theme-title">Appearance</h2>
      <p>Choose a theme for this browser.</p>
      <div role="radiogroup" aria-labelledby="theme-title">
        {themes.map(value => <label key={value} className="appearance-option">
          <input type="radio" name="appearance" value={value} checked={theme === value}
            onChange={() => select(value)} />
          <span><strong>{choices[value][0]}</strong>{value === 'festival' && ' (default)'}
            <small>{choices[value][1]}</small>
            <span className="appearance-swatch" data-theme={value} aria-hidden="true">
              <i/><i/><i/><i/>
            </span>
          </span>
        </label>)}
      </div>
      {!saved && <p role="status">Storage unavailable. This choice lasts until reload.</p>}
      <form method="dialog"><button type="submit">Done</button></form>
    </dialog>
  </>;
}
