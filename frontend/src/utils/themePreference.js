export const THEME_STORAGE_KEY = 'tlbc-theme';

function isTheme(value) {
  return value === 'light' || value === 'dark';
}

export function getThemePreference(storage, userId) {
  if (userId) {
    const userTheme = storage.getItem(`${THEME_STORAGE_KEY}:${userId}`);
    if (isTheme(userTheme)) return userTheme;
  }

  const savedTheme = storage.getItem(THEME_STORAGE_KEY);
  return isTheme(savedTheme) ? savedTheme : 'light';
}

export function saveThemePreference(storage, theme, userId) {
  if (!isTheme(theme)) {
    throw new TypeError('Theme must be "light" or "dark".');
  }

  storage.setItem(THEME_STORAGE_KEY, theme);
  if (userId) {
    storage.setItem(`${THEME_STORAGE_KEY}:${userId}`, theme);
  }
}
