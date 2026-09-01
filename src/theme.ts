/**
 * Zentrale Design-Tokens. Die App ist bewusst dunkel gehalten – Vitrinen- und
 * Regalfotos wirken auf dunklem Grund ruhiger, und beim Scannen im Laden
 * blendet ein heller Screen.
 */
export const colors = {
  bg: '#0B0F14',
  surface: '#151C24',
  surfaceAlt: '#1E2833',
  border: '#2A3541',
  text: '#E8EEF4',
  textDim: '#8FA3B5',
  textFaint: '#5C7186',
  accent: '#4DA3FF',
  accentDim: '#1D4E7F',
  danger: '#F87171',
  white: '#FFFFFF',
} as const;

export const radius = { sm: 8, md: 12, lg: 18, xl: 26 } as const;

export const spacing = (n: number) => n * 4;
