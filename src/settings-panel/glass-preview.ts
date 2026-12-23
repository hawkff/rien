import {
  createLens,
  glassVariables,
  type LiquidGlassConfig,
} from '@/plugins/liquid-glass/look';
import { h } from '@/utils/editor-elements';

/** A small stage with the parts of the page that turn into glass */
export const createGlassPreview = (words: { song: string; menu: string[] }) => {
  const pane = (name: string, ...children: (Node | string)[]) =>
    h('div', { className: `pane ${name}` }, ...children);
  const picture = h('img', { alt: '' });
  const line = h('div', { className: 'line' });
  const current = h('i', { className: 'on' });
  const side = pane('side', current, h('i', {}), h('i', {}));
  const menu = pane('menu', ...words.menu.map((word) => h('div', {}, word)));
  const buttons = h('span', {});
  buttons.innerHTML =
    '<svg viewBox="0 0 72 24" width="72" height="24" fill="currentColor"><path d="M4 6h2v12H4zm4 6 9-6v12zM30 5v14l11-7zM55 6l9 6-9 6zm11 0h2v12h-2z"/></svg>';
  const bar = pane(
    'bar',
    line,
    picture,
    h('span', { className: 'grow' }, h('b', {}, words.song), '1:23 / 3:45'),
    buttons,
  );
  const element = h('div', { className: 'stage', ariaHidden: 'true' });
  element.append(side, menu, bar);
  let lens: Element | undefined;
  let album: string | undefined;
  let last: LiquidGlassConfig | undefined;

  const draw = () => {
    if (!last) return;
    const { parts, progress, highlight, bend, radius } = last;
    for (const [name, value] of Object.entries(glassVariables(last, album))) {
      element.style.setProperty(name, value);
    }
    side.classList.toggle('plain', !parts.side);
    menu.classList.toggle('plain', !parts.menus);
    bar.classList.toggle('plain', !parts.bar);
    current.classList.toggle('on', highlight);
    line.hidden = !progress;
    lens?.remove();
    lens = undefined;
    const { offsetWidth, offsetHeight } = bar;
    if (!bend || !offsetWidth) {
      element.style.removeProperty('--lens');
      return;
    }
    const corner = Math.min(radius, 26);
    lens = createLens('lens', offsetWidth, offsetHeight, corner, bend);
    element.append(lens);
    element.style.setProperty('--lens', 'url(#lens)');
  };
  return {
    element,
    show: (config: LiquidGlassConfig) => {
      last = config;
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
