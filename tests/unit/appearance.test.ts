import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTheme, themes } from '../../client/appearance.ts';

test('appearance has two options and only accepts the known preference', () => {
  assert.deepEqual(themes, ['festival', 'professional']);
  for (const value of themes) assert.equal(readTheme(() => value), value);
  for (const value of [null, '', 'system', 'dark', 'Professional', '__proto__']) {
    assert.equal(readTheme(() => value), 'festival');
  }
  assert.equal(readTheme(() => { throw new Error('Storage disabled'); }), 'festival');
});
