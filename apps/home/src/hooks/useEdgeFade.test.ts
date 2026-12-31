import { fadeEnds } from './useEdgeFade';

describe('the ends of a row of pills', () => {
  it('fades only a side with more to see, and by how much', () => {
    expect(fadeEnds({ x: 0, view: 300, content: 280 })).toEqual({ left: 0, right: 0 });
    expect(fadeEnds({ x: 0, view: 300, content: 500 })).toEqual({ left: 0, right: 48 });
    expect(fadeEnds({ x: 20, view: 300, content: 500 })).toEqual({ left: 20, right: 48 });
    expect(fadeEnds({ x: 200, view: 300, content: 500 })).toEqual({ left: 48, right: 0 });
  });

  it('is off before the row has been measured, and past the end on a bounce', () => {
    expect(fadeEnds({ x: 0, view: 0, content: 500 })).toEqual({ left: 0, right: 0 });
    expect(fadeEnds({ x: -30, view: 300, content: 500 }).left).toBe(0);
  });
});
