import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import {
  getThemePreference,
  saveThemePreference,
} from '../utils/themePreference';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const { firebaseUser } = useAuth();
  const userId = firebaseUser?.uid ?? null;
  const [savedTheme, setSavedTheme] = useState(() => ({
    userId: null,
    theme: getThemePreference(window.localStorage, null),
  }));
  const theme = savedTheme.userId === userId
    ? savedTheme.theme
    : getThemePreference(window.localStorage, userId);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    saveThemePreference(window.localStorage, theme, userId);
  }, [theme, userId]);

  const toggleTheme = useCallback(() => {
    setSavedTheme((current) => {
      const currentTheme = current.userId === userId
        ? current.theme
        : getThemePreference(window.localStorage, userId);
      return {
        userId,
        theme: currentTheme === 'dark' ? 'light' : 'dark',
      };
    });
  }, [userId]);

  const value = useMemo(
    () => ({ theme, toggleTheme }),
    [theme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider.');
  return context;
}
