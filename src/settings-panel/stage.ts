import {
  createLens,
  defaultGlass,
  glassVariables,
  type LiquidGlassConfig,
} from '@/plugins/liquid-glass/look';
import { h } from '@/utils/editor-elements';

import type { SpinningVinylConfig } from '@/plugins/spinning-vinyl';

export type Looks = {
  glass?: LiquidGlassConfig;
  vinyl?: SpinningVinylConfig;
};

let count = 0;

/**
 * The page in small, to show Liquid Glass and Spinning Vinyl on. `shown` is the
 * one it stands for, which shows even while it is turned off.
 */
export const createStage = (
  shown: keyof Looks,
  words: { song: string; menu: string[] },
) => {
  const lensId = `lens-${count++}`;
  const pane = (name: string, ...children: (Node | string)[]) =>
    h('div', { className: `pane ${name}` }, ...children);
  const picture = h('img', { alt: '' });
  const thumb = h('span', { className: 'thumb' }, picture);
  const line = h('div', { className: 'line' });
  const current = h('i', { className: 'on' });
  const side = pane('side', current, h('i', {}), h('i', {}));
  const menu = pane('menu', ...words.menu.map((word) => h('div', {}, word)));
  const buttons = h('span', {});
  buttons.innerHTML =
    '<svg viewBox="0 0 72 24" width="72" height="24" style="fill:currentColor;stroke:none"><path d="M4 6h2v12H4zm4 6 9-6v12zM30 5v14l11-7zM55 6l9 6-9 6zm11 0h2v12h-2z"/></svg>';
  const bar = pane(
    'bar',
    line,
    thumb,
    h('span', { className: 'grow' }, h('b', {}, words.song), '1:23 / 3:45'),
    buttons,
  );
  const element = h('div', { className: 'stage', ariaHidden: 'true' });
  element.append(side, menu, bar);
  let lens: Element | undefined;
  let album: string | undefined;
  let last: Looks = {};

  const draw = () => {
    const { vinyl } = last;
    const glass = last.glass ?? defaultGlass;
    const isGlass = shown === 'glass' || glass.enabled;
    const isVinyl = !!vinyl?.bar && (shown === 'vinyl' || vinyl.enabled);
    thumb.className = [
      'thumb',
      isVinyl && 'vinyl',
      isVinyl && vinyl.spin && 'spin',
      isVinyl && vinyl.grooves && 'grooves',
    ]
      .filter(Boolean)
      .join(' ');
    element.style.setProperty('--turn', `${vinyl?.turn ?? 12}s`);

    const { parts, progress, highlight, bend, radius } = glass;
    for (const [name, value] of Object.entries(glassVariables(glass, album))) {
      element.style.setProperty(name, value);
    }
    side.classList.toggle('plain', !isGlass || !parts.side);
    menu.classList.toggle('plain', !isGlass || !parts.menus);
    bar.classList.toggle('plain', !isGlass || !parts.bar);
    current.classList.toggle('on', highlight);
    line.hidden = !progress;
    lens?.remove();
    lens = undefined;
    const { offsetWidth, offsetHeight } = bar;
    if (!isGlass || !bend || !offsetWidth) {
      element.style.removeProperty('--lens');
      return;
    }
    const corner = Math.min(radius, 26);
    lens = createLens(lensId, offsetWidth, offsetHeight, corner, bend);
    element.append(lens);
    element.style.setProperty('--lens', `url(#${lensId})`);
  };
  // The lens has the bar's size, which goes with the panel's
  new ResizeObserver(draw).observe(element);
  return {
    element,
    show: (looks: Looks) => {
      last = looks;
      draw();
    },
    setCover: (url: string, color?: string) => {
      picture.hidden = !url;
      if (url) {
        picture.src = url;
        element.style.setProperty('--cover', `url("${url}")`);
      }
      album = color;
      draw();
    },
  };
};
