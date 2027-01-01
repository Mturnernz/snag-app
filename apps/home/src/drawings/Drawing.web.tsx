import React from 'react';

import { drawing, viewBox, type DrawingName } from './art';

/** The browser draws its own `<svg>`; react-native-svg would build every shape as a component. */
export default function Drawing({ name, wall, close }: {
  name: DrawingName; wall?: string | null; close?: boolean;
}) {
  return React.createElement('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: viewBox(close),
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': true,
    focusable: 'false',
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none' },
    dangerouslySetInnerHTML: { __html: drawing(name, wall) },
  });
}
