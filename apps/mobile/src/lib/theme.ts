export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceElevated: string;
  subtle: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  green: string;
  greenDisabled: string;
  greenSoft: string;
  greenText: string;
  tagBg: string;
  tagText: string;
  hlBg: string;
  hlText: string;
  codeBg: string;
  codeText: string;
  quoteBg: string;
  quoteBar: string;
  link: string;
  postcardBg: string;
  postcardBorder: string;
  danger: string;
  dangerSoft: string;
  shadow: string;
  toastBg: string;
  toastText: string;
  heat: [string, string, string, string, string];
}

export const LIGHT_THEME: ThemeColors = {
  bg: '#f4f5f7',
  surface: '#ffffff',
  surfaceElevated: '#ffffff',
  subtle: '#f0f1f4',
  border: '#eceef2',
  borderStrong: '#dcdfe6',
  text: '#26282e',
  textSecondary: '#5c606c',
  textMuted: '#989da8',
  green: '#30cf79',
  greenDisabled: '#b7ebd0',
  greenSoft: '#eafaf1',
  greenText: '#1c9654',
  tagBg: '#eef3fe',
  tagText: '#4c7cf3',
  hlBg: '#fff2a8',
  hlText: '#26282e',
  codeBg: '#f1f3f6',
  codeText: '#c7254e',
  quoteBg: '#f7f9fb',
  quoteBar: '#30cf79',
  link: '#3b82f6',
  postcardBg: '#fffdf8',
  postcardBorder: '#e9e2d2',
  danger: '#ef4444',
  dangerSoft: '#fef2f2',
  shadow: '#111827',
  toastBg: '#1f2329',
  toastText: '#ffffff',
  heat: ['#eaecef', '#c5eed7', '#7ce0aa', '#30cf79', '#1fa35c'],
};

export const DARK_THEME: ThemeColors = {
  bg: '#131417',
  surface: '#1d1f24',
  surfaceElevated: '#252830',
  subtle: '#262930',
  border: '#2c2f37',
  borderStrong: '#3d414c',
  text: '#e8eaef',
  textSecondary: '#a4a9b5',
  textMuted: '#727785',
  green: '#2ab86a',
  greenDisabled: '#224533',
  greenSoft: '#193224',
  greenText: '#5ce096',
  tagBg: '#1f2b42',
  tagText: '#7ba7ff',
  hlBg: '#5c4b14',
  hlText: '#fef08a',
  codeBg: '#282c34',
  codeText: '#f472b6',
  quoteBg: '#22252c',
  quoteBar: '#2ab86a',
  link: '#60a5fa',
  postcardBg: '#23211d',
  postcardBorder: '#3d382f',
  danger: '#f87171',
  dangerSoft: '#351c1e',
  shadow: '#000000',
  toastBg: '#f3f4f6',
  toastText: '#131417',
  heat: ['#262930', '#1b422d', '#216b43', '#289b5d', '#30cf79'],
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}
