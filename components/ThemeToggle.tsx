'use client';
import { useEffect, useState } from 'react';
import { IMoon, ISun } from './icons';

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => setTheme((document.documentElement.dataset.theme as 'dark' | 'light') || 'dark'), []);
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('pt-theme', next);
    setTheme(next);
  };
  return (
    <button type="button" className="btn icon" onClick={flip} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title="Theme">
      {theme === 'dark' ? <ISun /> : <IMoon />}
    </button>
  );
}
