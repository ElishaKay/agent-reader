import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CONFIG_DIR = path.join(os.homedir(), '.agent-reader');
const CONFIG_PATH = path.join(CONFIG_DIR, 'preferences.json');

const MODE_ALIASES = {
  auto: 'auto',
  web: 'web',
  html: 'web',
  browser: 'web',
  word: 'word',
  docx: 'word',
  pdf: 'pdf',
  ppt: 'ppt',
  slides: 'ppt',
  slideshow: 'ppt',
  presentation: 'ppt',
};

const DEFAULT_PREFERENCES = {
  default_open_mode: 'web',
  default_theme: 'light',
};

function sanitizeTheme(theme) {
  const value = typeof theme === 'string' ? theme.trim() : '';
  return value || DEFAULT_PREFERENCES.default_theme;
}

export function normalizeOpenMode(mode, fallback = 'auto') {
  const key = String(mode || '').trim().toLowerCase();
  if (!key) {
    return fallback;
  }
  return MODE_ALIASES[key] || fallback;
}

export function getPreferencesPath() {
  return CONFIG_PATH;
}

export async function ensurePreferencesDir() {
  await fs.mkdir(CONFIG_DIR, { recursive: true });
}

export function sanitizePreferences(input = {}) {
  return {
    default_open_mode: normalizeOpenMode(input.default_open_mode, DEFAULT_PREFERENCES.default_open_mode),
    default_theme: sanitizeTheme(input.default_theme),
  };
}

export async function loadPreferences() {
  await ensurePreferencesDir();

  let parsed = {};
  try {
    const raw = await fs.readFile(CONFIG_PATH, 'utf8');
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  return {
    ...DEFAULT_PREFERENCES,
    ...sanitizePreferences(parsed),
  };
}

export async function savePreferences(preferences) {
  const finalPreferences = {
    ...DEFAULT_PREFERENCES,
    ...sanitizePreferences(preferences),
  };

  await ensurePreferencesDir();
  await fs.writeFile(CONFIG_PATH, `${JSON.stringify(finalPreferences, null, 2)}\n`, 'utf8');
  return finalPreferences;
}

export async function updatePreferences(partial) {
  const current = await loadPreferences();
  return savePreferences({
    ...current,
    ...partial,
  });
}
