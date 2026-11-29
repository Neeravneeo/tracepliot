import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const publicPage = ['/', '/home', '/landing'].includes(pathname);
  const key = publicPage ? 'tracepilot_theme' : 'tracepilot_workspace_theme';
  const [preferences, setPreferences] = useState(() => ({
    tracepilot_theme: localStorage.getItem('tracepilot_theme'),
    tracepilot_workspace_theme: localStorage.getItem('tracepilot_workspace_theme'),
  }));
  const saved = preferences[key];
  const theme: Theme = saved === 'dark' || saved === 'light' ? saved : publicPage ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(key, next);
    setPreferences(prev => ({ ...prev, [key]: next }));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
