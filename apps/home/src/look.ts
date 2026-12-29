import type { AppLook } from '@snag/app-core/lib/look';

/**
 * The look agreed in the design preview: a white page, black words, one green
 * for actions, and Figtree throughout. Measured on white: ink 17:1, the muted
 * grey 6.1:1 (5.4:1 on a chip), the green 6.8:1, the red 6.8:1.
 */
export const look: AppLook = {
  scheme: {
    id: 'fern', label: 'Green',
    primary: '#25664A', tint: '#E5ECE8', bright: '#8CCBA9',
    bone: '#FFFFFF', well: '#EEF1F2', hairline: '#DFE3E5',
  },
  ink: '#17191B',
  muted: '#5B6367',
  danger: '#A83222',
  fieldLine: '#8A9397',
  radius: { button: 14, input: 12, sheet: 28, card: 18 },
  fontFiles: {
    sans400: 'Figtree_400Regular',
    sans500: 'Figtree_500Medium',
    sans600: 'Figtree_600SemiBold',
    sans700: 'Figtree_700Bold',
    sans800: 'Figtree_800ExtraBold',
    // Codes are Figtree too, as in the preview.
    mono400: 'Figtree_500Medium',
    mono500: 'Figtree_700Bold',
  },
  fonts: () => ({
    Figtree_400Regular: require('@expo-google-fonts/figtree/400Regular/Figtree_400Regular.ttf'),
    Figtree_500Medium: require('@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf'),
    Figtree_600SemiBold: require('@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf'),
    Figtree_700Bold: require('@expo-google-fonts/figtree/700Bold/Figtree_700Bold.ttf'),
    Figtree_800ExtraBold: require('@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.ttf'),
  }),
};
