import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modes, readMode, readTheme, resolveMode, themes } from '../../client/shared/lib/appearance.ts';

test('appearance supports all Toon Mela palettes plus professional and only accepts known preferences', () => {
  assert.deepEqual(themes, ['festival', 'fall', 'dew', 'rays', 'professional']);
  for (const value of themes) assert.equal(readTheme(() => value), value);
  for (const value of [null, '', 'system', 'dark', 'Professional', '__proto__']) {
    assert.equal(readTheme(() => value), 'festival');
  }
  assert.equal(readTheme(() => { throw new Error('Storage disabled'); }), 'festival');
});

test('color mode supports light, dark, and system with safe fallback', () => {
  assert.deepEqual(modes, ['light', 'dark', 'system']);
  for (const value of modes) assert.equal(readMode(() => value), value);
  for (const value of [null, '', 'auto', 'DARK', '__proto__']) {
    assert.equal(readMode(() => value), 'light');
  }
  assert.equal(readMode(() => { throw new Error('Storage disabled'); }), 'light');
  assert.equal(resolveMode('dark', false), 'dark');
  assert.equal(resolveMode('light', true), 'light');
  assert.equal(resolveMode('system', true), 'dark');
  assert.equal(resolveMode('system', false), 'light');
});
