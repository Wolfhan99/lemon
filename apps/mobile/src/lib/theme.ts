export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  bg: string;
  surface: string;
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
  postcardBg: string;
  postcardBorder: string;
  danger: string;
  heat: [string, string, string, string, string];
}

export const LIGHT_THEME: ThemeColors = {
  bg: '#fafafa',
  surface: '#ffffff',
  subtle: '#f2f2f2',
  border: '#ececec',
  borderStrong: '#dedede',
  text: '#323232',
  textSecondary: '#666666',
  textMuted: '#9d9d9d',
  green: '#30cf79',
  greenDisabled: '#b7ebd0',
  greenSoft: '#eafaf1',
  greenText: '#1f9d59',
  tagBg: '#eef3fe',
  tagText: '#5783f7',
  hlBg: '#fff3b0',
  hlText: '#323232',
  postcardBg: '#fffdf8',
  postcardBorder: '#e9e2d2',
  danger: '#ef4444',
  heat: ['#efefef', '#c5eed7', '#7ce0aa', '#30cf79', '#1fa35c'],
};

export const DARK_THEME: ThemeColors = {
  bg: '#191919',
  surface: '#232323',
  subtle: '#2b2b2b',
  border: '#313131',
  borderStrong: '#424242',
  text: '#e6e6e6',
  textSecondary: '#a3a3a3',
  textMuted: '#757575',
  green: '#2ab86a',
  greenDisabled: '#244a35',
  greenSoft: '#1b3426',
  greenText: '#5ce096',
  tagBg: '#222e45',
  tagText: '#7da5ff',
  hlBg: '#5c4b14',
  hlText: '#fef08a',
  postcardBg: '#24221e',
  postcardBorder: '#3d382f',
  danger: '#f87171',
  heat: ['#2b2b2b', '#1b422d', '#216b43', '#289b5d', '#30cf79'],
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}
