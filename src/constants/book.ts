/**
 * Moonbeam's look: a dreamy twilight sky by day, a deep starry night for reading at bedtime.
 * Soft periwinkle, warm gold and pink, rounded friendly type.
 */

export const Colors = {
  // Daytime screens (home, create, library)
  sky: '#EEEBFF',
  skyLight: '#FAF8FF',
  card: '#FFFFFF',
  ink: '#2D2A5A',
  inkSoft: '#6B6894',
  line: '#E3DFFA',
  primary: '#6C63FF',
  primaryDark: '#5149E0',
  primarySoft: '#E7E5FF',
  gold: '#FFC857',
  pink: '#FF9EC1',
  mint: '#7ED9C3',
  peach: '#FFB38A',

  // Night reading
  night: '#1B1A3D',
  nightDeep: '#121130',
  nightCard: '#2A2860',
  nightLine: '#3A3780',
  moonlight: '#FFF6E5',
  moonSoft: '#C9C6EE',
} as const;

/** Each choice button gets its own friendly colour. */
export const ChoiceColors = ['#FFC857', '#FF9EC1', '#7ED9C3'] as const;

export const Fonts = {
  title: 'Fredoka_600SemiBold',
  titleMedium: 'Fredoka_500Medium',
  body: 'Nunito_400Regular',
  bodyBold: 'Nunito_700Bold',
  bodyExtra: 'Nunito_800ExtraBold',
} as const;

export const Radius = { card: 28, button: 999, small: 16 } as const;

export const Shadow = {
  shadowColor: '#4B3FB8',
  shadowOpacity: 0.12,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: 10 },
  elevation: 6,
} as const;

export const AppName = 'Moonbeam';
export const Mascot = 'Luma';
