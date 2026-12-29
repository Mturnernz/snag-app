import { Platform, type TextStyle } from 'react-native';

/**
 * A search field's surround shows the focus, and the browser draws its own
 * black outline round the box inside it unless the outline's style is off:
 * a width of nought is not enough.
 */
export const NO_OUTLINE: TextStyle | null = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
