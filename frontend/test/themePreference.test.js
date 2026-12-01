import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getThemePreference,
  saveThemePreference,
  THEME_STORAGE_KEY,
} from '../src/utils/themePreference.js';

function createStorage(initialValues = {}) {
  const values = new Map(Object.entries(initialValues));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('account preferences override the shared theme and remain independent', () => {
  const storage = createStorage({ [THEME_STORAGE_KEY]: 'dark' });

  saveThemePreference(storage, 'light', 'member-a');
  saveThemePreference(storage, 'dark', 'member-b');

  assert.equal(getThemePreference(storage, 'member-a'), 'light');
  assert.equal(getThemePreference(storage, 'member-b'), 'dark');
  assert.equal(getThemePreference(storage, 'member-c'), 'dark');
});

test('existing shared preference is used when an account has no saved theme', () => {
  const storage = createStorage({ [THEME_STORAGE_KEY]: 'dark' });

  assert.equal(getThemePreference(storage, 'member-a'), 'dark');
  assert.equal(getThemePreference(createStorage(), null), 'light');
});

test('invalid saved themes fall back to light mode', () => {
  const storage = createStorage({
    [THEME_STORAGE_KEY]: 'sepia',
    [`${THEME_STORAGE_KEY}:member-a`]: 'sepia',
  });

  assert.equal(getThemePreference(storage, 'member-a'), 'light');
  assert.throws(() => saveThemePreference(storage, 'sepia', 'member-a'), TypeError);
});
