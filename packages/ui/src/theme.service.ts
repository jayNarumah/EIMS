import { Injectable, signal } from '@angular/core';
import { onThemeModeChanged } from './tenant-branding';

export type ThemeMode = 'light' | 'dark';

const THEME_KEY = 'pw-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly modeSignal = signal<ThemeMode>(this.readInitial());

  readonly mode = this.modeSignal.asReadonly();
  readonly isDark = () => this.modeSignal() === 'dark';

  constructor() {
    this.apply(this.modeSignal());
  }

  toggle() {
    this.set(this.modeSignal() === 'dark' ? 'light' : 'dark');
  }

  set(mode: ThemeMode) {
    this.modeSignal.set(mode);
    this.apply(mode);
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch {
      /* ignore */
    }
  }

  private apply(mode: ThemeMode) {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.dataset['theme'] = mode;
    document.documentElement.style.colorScheme = mode;
    // Dark stays on the generic platform palette; light restores school brand vars.
    onThemeModeChanged();
  }

  private readInitial(): ThemeMode {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }
}
