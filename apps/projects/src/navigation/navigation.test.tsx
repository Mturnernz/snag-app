import React from 'react';
import { render } from '@snag/app-core/test/render';
import NotOpenYetScreen from '../screens/NotOpenYetScreen';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

/**
 * Two accounts have Projects. Everybody else can sign in, so what they see has
 * to say it is not a fault and must not offer to start something.
 */
it('says Projects is not open yet, and offers nothing to press', () => {
  const r = render(<NotOpenYetScreen />);
  r.getByText("Projects isn't open yet");
  expect(r.root.findAll((n) => n.props?.accessibilityRole === 'button')).toHaveLength(0);
});
