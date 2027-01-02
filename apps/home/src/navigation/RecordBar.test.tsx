import React from 'react';
import { cleanup, render } from '@snag/app-core/test/render';
import RecordBar from './RecordBar';

jest.mock('@snag/app-core/navigation/Dock', () => ({ useDock: () => null }));
const routes = ['House', 'Jobs', 'Renovations', 'Documents'].map((name) => ({ key: name, name }));
const descriptors = Object.fromEntries(['Records', 'Jobs', 'Renovations', 'All documents'].map((tabBarLabel, i) => [routes[i].key, { options: { tabBarLabel } }]));
const bar = (index: number, onShutOffs?: () => void) => render(
  <RecordBar {...({ state: { index, routes }, descriptors, navigation: { emit: () => ({}), navigate: jest.fn() } } as any)} onShutOffs={onShutOffs} />,
);
afterEach(cleanup);

// The owner's decision: four names did not fit across a phone.
it('says only the name of the page being looked at, and tells a screen reader all of them', () => {
  const r = bar(1, () => {});
  r.getByText('Jobs');
  for (const folded of ['Records', 'Renovations', 'All documents', 'Shut-offs']) {
    expect(r.queryByText(folded)).toBeNull();
    expect(r.root.findAll((n) => n.props?.accessibilityLabel === folded).length).toBeGreaterThan(0);
  }
  cleanup();
  bar(3).getByText('All documents');
});

it('has no shut-offs for a boat, car or caravan', () => {
  expect(bar(0).root.findAll((n) => n.props?.accessibilityLabel === 'Shut-offs')).toHaveLength(0);
});
