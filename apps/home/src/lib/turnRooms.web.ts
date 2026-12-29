import type { View } from 'react-native';

import type { Playing, Turn, TurnRoom } from './turnRooms';

export type { Playing, Turn, TurnRoom } from './turnRooms';

const MS = 1500;
/** Of the whole, how long one room takes; the rest is them setting off in turn. */
const EACH = 0.72;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - ((2 - 2 * x) ** 3) / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A React Native view is an element here. */
const node = (view: View) => view as unknown as HTMLElement;
interface Box { x: number; y: number; w: number; h: number }

/**
 * Little boxes, the animation the owner chose from three: each room's picture
 * becomes a box of its own, turns over once, and lands beside its name in the
 * list, whose lines unfold under it. Going back is the same thing backwards.
 *
 * It plays on copies laid over the page, so nothing React owns is moved, and the
 * page underneath is swapped once they are done. Rooms off the screen at both
 * ends are not drawn at all.
 */
export const turnRooms: ((turn: Turn) => Playing | null) | null = (turn) => {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
  const frame = node(turn.frame);
  const at = frame.getBoundingClientRect();
  if (!at.width || !at.height) return null;

  // The view being left is where it is; the other is where it will be once scrolled.
  const shift = turn.from - turn.to;
  const boxOf = (el: HTMLElement, coming: boolean): Box => {
    const r = el.getBoundingClientRect();
    return { x: r.left - at.left, y: r.top - at.top + (coming ? shift : 0), w: r.width, h: r.height };
  };
  const seen = (box: Box) => box.y < at.height && box.y + box.h > 0;

  const over = document.createElement('div');
  over.setAttribute('aria-hidden', 'true');
  over.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#fff;perspective:1100px;z-index:1';

  /** A copy of a view, where it is or will be, with its pictures left out. */
  const copy = (view: View, coming: boolean, pictures: TurnRoom[] = []) => {
    const el = node(view);
    const box = boxOf(el, coming);
    pictures.forEach((room) => { node(room.picture).dataset.turn = 'picture'; });
    pictures.forEach((room) => { node(room.whole).dataset.turnRoom = room.key; });
    const made = el.cloneNode(true) as HTMLElement;
    pictures.forEach((room) => {
      delete node(room.picture).dataset.turn;
      delete node(room.whole).dataset.turnRoom;
    });
    made.style.cssText += `;position:absolute;left:${box.x}px;top:${box.y}px;width:${box.w}px;margin:0`;
    made.querySelectorAll<HTMLElement>('[data-turn]').forEach((one) => { one.style.opacity = '0'; });
    over.append(made);
    return made;
  };

  const cards = copy(turn.cards.root, !turn.toList, turn.cards.rooms);
  const list = copy(turn.list.root, turn.toList, turn.list.rooms);
  list.style.perspective = '900px';
  const lines = new Map([...list.querySelectorAll<HTMLElement>('[data-turn-room]')]
    .map((el) => [el.dataset.turnRoom!, el]));

  let header: HTMLElement | null = null;
  const boxes = turn.cards.rooms.flatMap((card) => {
    const line = turn.list.rooms.find((one) => one.key === card.key);
    if (!line) return [];
    const a = boxOf(node(card.picture), !turn.toList);
    const b = boxOf(node(line.picture), turn.toList);
    const words = seen(boxOf(node(line.whole), turn.toList));
    if (!seen(a) && !seen(b) && !words) return [];
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;transform-style:preserve-3d;will-change:transform';
    // The picture already on the page, because the other may not have loaded yet.
    const picture = node((turn.toList ? card : line).picture).firstElementChild as HTMLElement | null;
    const sides = [0, 1, 2, 3, 4, 5].map((i) => {
      const side = i < 2 && picture ? picture.cloneNode(true) as HTMLElement : document.createElement('div');
      side.style.position = 'absolute';
      side.style.backfaceVisibility = 'hidden';
      if (i > 1) {
        side.style.background = turn.sideOf(card.key);
        side.style.filter = `brightness(${[0.9, 0.75, 1.12, 0.6][i - 2]})`;
      }
      el.append(side);
      return side;
    });
    over.append(el);
    return [{ el, sides, a, b, line: lines.get(card.key) }];
  });
  if (turn.header) {
    header = copy(turn.header, false);
    // The chips along the top may have been scrolled sideways.
    const was = node(turn.header).querySelectorAll('*');
    const made = header;
    queueMicrotask(() => made.querySelectorAll('*').forEach((el, i) => {
      if (was[i]?.scrollLeft) el.scrollLeft = was[i].scrollLeft;
    }));
  }
  const gap = boxes.length > 1 ? Math.min(0.04, (1 - EACH) / (boxes.length - 1)) : 0;

  /** `t` runs from the cards (0) to the list (1), whichever way it is played. */
  const draw = (t: number) => {
    cards.style.opacity = String(1 - ease(clamp(t / 0.18)));
    if (header) header.style.transform = `translateY(${shift * ease(turn.toList ? t : 1 - t)}px)`;
    boxes.forEach(({ el, sides, a, b, line }, i) => {
      const mine = clamp((t - gap * i) / EACH);
      // It turns where it is first, and only then leaves for its line.
      const turned = ease(clamp(mine / 0.85));
      const moved = ease(clamp((mine - 0.34) / 0.6));
      const up = Math.sin(Math.PI * ease(mine));
      const w = mix(a.w, b.w, moved);
      const h = mix(a.h, b.h, moved);
      const d = Math.min(w, h) * 0.8 * Math.min(1, up * 1.6);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.left = `${mix(a.x, b.x, moved)}px`;
      el.style.top = `${mix(a.y, b.y, moved)}px`;
      el.style.transform = `rotateX(${-22 * up}deg) rotateY(${360 * turned}deg) scale(${1 - 0.22 * up})`;
      const round = `${mix(18, 12, moved) * (1 - Math.min(1, up * 5))}px`;
      const place = (side: HTMLElement, sw: number, sh: number, turnTo: string, out: number) => {
        side.style.width = `${sw}px`;
        side.style.height = `${sh}px`;
        side.style.left = `${(w - sw) / 2}px`;
        side.style.top = `${(h - sh) / 2}px`;
        side.style.transform = `${turnTo} translateZ(${out / 2}px)`;
      };
      sides[0].style.borderRadius = round;
      sides[1].style.borderRadius = round;
      place(sides[0], w, h, '', d);
      place(sides[1], w, h, 'rotateY(180deg)', d);
      place(sides[2], d, h, 'rotateY(90deg)', w);
      place(sides[3], d, h, 'rotateY(-90deg)', w);
      place(sides[4], w, d, 'rotateX(90deg)', h);
      place(sides[5], w, d, 'rotateX(-90deg)', h);
      if (line) {
        const open = clamp((t - gap * i - 0.5) / 0.2);
        line.style.opacity = String(open);
        line.style.transformOrigin = '50% 0';
        line.style.transform = open < 1 ? `rotateX(${-75 * (1 - open)}deg)` : 'none';
      }
    });
    // What follows the last room comes in with it.
    const rest = clamp((t - 0.7) / 0.25);
    list.querySelectorAll<HTMLElement>(':scope > *:not([data-turn-room])').forEach((el) => { el.style.opacity = String(rest); });
  };

  draw(turn.toList ? 0 : 1);
  frame.append(over);
  let live = true;
  const done = new Promise<void>((resolve) => {
    let start = 0;
    const step = (now: number) => {
      if (!live) return resolve();
      start = start || now;
      const p = clamp((now - start) / MS);
      draw(turn.toList ? p : 1 - p);
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  return { done, remove: () => { live = false; over.remove(); } };
};
