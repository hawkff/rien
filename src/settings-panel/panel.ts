import { averageColor } from '@/plugins/utils/renderer/album-color';
import { get, h, wording } from '@/utils/editor-elements';
import { type MenuView, type Path, withWords } from '@/utils/menu-view';

import { createGlassPreview } from './glass-preview';

import type { LiquidGlassConfig } from '@/plugins/liquid-glass/look';

type Plugin = {
  id: string;
  section: string;
  name: string;
  description: string;
  enabled: boolean;
  restarts: boolean;
  options: boolean;
};
type Options = { items: MenuView[]; config?: unknown };
declare const settings: {
  load(): Promise<{
    plugins: Plugin[];
    sections: [id: string, label: string][];
    side: 'left' | 'right';
    cover: string;
    text: Record<string, string>;
  }>;
  options(id: string): Promise<Options>;
  act(
    id: string,
    path: Path,
    label: string,
    value: unknown,
  ): Promise<Options | undefined>;
  enable(id: string, on: boolean): Promise<Plugin[]>;
  reset(id: string): Promise<Options | undefined>;
  side(side: 'left' | 'right'): void;
  close(): void;
  onCover(show: (cover: string) => void): void;
};

const loaded = await settings.load();
const { sections, text } = loaded;
// For the search
const { items: generalItems } = await settings.options('general');
let { plugins, side, cover } = loaded;
const say = wording(text);

const list = get('list', HTMLElement);
const search = get('search', HTMLInputElement);
get('title', HTMLElement).textContent = say('title');
search.placeholder = say('search');
search.ariaLabel = say('search');

// ---- One plugin's options

const glass = 'liquid-glass';
const general = 'general';
const searched = () => search.value.toLowerCase().split(/\s+/).filter(Boolean);
const preview = createGlassPreview({
  song: say('preview-song'),
  menu: [say('preview-menu-1'), say('preview-menu-2'), say('preview-menu-3')],
});
const showCover = async () => {
  const url = cover;
  const color = url ? await averageColor(url) : undefined;
  if (url === cover) preview.setCover(url, color);
};

const drawOptions = (id: string, box: HTMLElement, options: Options) => {
  const { config } = options;
  // Rien's own options go with the search; a plugin's stay together
  const words = id === general ? searched() : [];
  const items = words.length ? withWords(options.items, words) : options.items;
  // What has the focus keeps it, by its place
  const active = document.activeElement;
  const focused =
    active instanceof HTMLElement && box.contains(active)
      ? active.dataset.path
      : undefined;
  const opened = new Set(
    [...box.querySelectorAll<HTMLElement>('details[open]')].map(
      (it) => it.dataset.path,
    ),
  );
  const answer = async (
    { path, label }: { path: Path; label: string },
    value: unknown,
  ) => {
    const next = await settings.act(id, path, label, value);
    if (next && box.isConnected) drawOptions(id, box, next);
  };
  const row = (
    { label, hint }: MenuView,
    className: string,
    ...children: (Node | string)[]
  ) =>
    h(
      'label',
      { className: `option ${className}` },
      h('span', {}, label),
      ...children,
      ...(hint ? [h('span', { className: 'hint' }, hint)] : []),
    );
  const draw = (view: MenuView): Node => {
    const place = view.path.join('.');
    const disabled = view.off === true;
    switch (view.kind) {
      case 'line':
        return h('hr', {});
      case 'title':
        return h('div', { className: 'title' }, view.label);
      case 'button': {
        const button = h(
          'button',
          { type: 'button', disabled, title: view.hint ?? '' },
          view.label,
        );
        button.dataset.path = place;
        button.addEventListener('click', () => answer(view, true));
        return h('div', {}, button);
      }
      case 'toggle': {
        const input = h('input', {
          type: 'checkbox',
          className: 'switch',
          checked: view.on,
          disabled,
        });
        input.dataset.path = place;
        input.addEventListener('change', () => answer(view, input.checked));
        return row(view, '', input);
      }
      case 'choice': {
        const { options } = view;
        // A few short ones side by side, more in a list
        const letters = options.reduce(
          (sum, { label }) => sum + label.length,
          0,
        );
        if (options.length <= 5 && letters <= 70) {
          const segments = h('div', { className: 'segments', role: 'group' });
          for (const option of options) {
            const { path, label, on } = option;
            const button = h(
              'button',
              { type: 'button', ariaPressed: String(on), disabled },
              label,
            );
            button.dataset.path = path.join('.');
            button.addEventListener('click', () => answer(option, true));
            segments.append(button);
          }
          segments.ariaLabel = view.label;
          return h(
            'div',
            { className: 'option wide' },
            ...(view.label ? [h('span', {}, view.label)] : []),
            segments,
            ...(view.hint ? [h('span', { className: 'hint' }, view.hint)] : []),
          );
        }
        const select = h(
          'select',
          { disabled },
          ...options.map(({ label, on }) =>
            h('option', { selected: on }, label),
          ),
        );
        if (!options.some(({ on }) => on)) select.selectedIndex = -1;
        select.dataset.path = place;
        select.addEventListener('change', () =>
          answer(options[select.selectedIndex], true),
        );
        return row(view, '', select);
      }
      case 'slider': {
        const input = h('input', {
          type: 'range',
          min: String(view.min),
          max: String(view.max),
          step: String(view.step),
          disabled,
        });
        input.value = String(view.value);
        input.dataset.path = place;
        const output = h('output', {}, `${view.value}${view.unit}`);
        // Each step shows in the app at once; steps that come while one is
        // under way wait for it, and only the last of them goes out
        let busy = false;
        let waiting = false;
        const send = async () => {
          output.textContent = `${input.value}${view.unit}`;
          if (busy) {
            waiting = true;
            return;
          }
          busy = true;
          const next = await settings.act(
            id,
            view.path,
            view.label,
            Number(input.value),
          );
          busy = false;
          if (id === glass && next?.config) {
            preview.show(next.config as LiquidGlassConfig);
          }
          if (waiting) {
            waiting = false;
            send();
          }
        };
        input.addEventListener('input', send);
        // Not while it moves: drawing it anew would let go of it
        input.addEventListener('change', async () => {
          while (busy) await new Promise((done) => setTimeout(done, 20));
          answer(view, Number(input.value));
        });
        return row(view, 'slider', input, output);
      }
      case 'color': {
        const input = h('input', { type: 'color', disabled });
        input.value = view.value;
        input.dataset.path = place;
        input.addEventListener('change', () => answer(view, input.value));
        return row(view, '', input);
      }
      case 'group': {
        const details = h(
          'details',
          // A search opens the groups it finds something in
          { open: opened.has(place) || words.length > 0 },
          h('summary', {}, view.label),
          h('div', { className: 'options' }, ...view.items.map(draw)),
        );
        details.dataset.path = place;
        return details;
      }
    }
  };
  const reset = h('button', { type: 'button' }, say('reset'));
  reset.addEventListener('click', async () => {
    // Asks on the button itself: a second click does it
    if (reset.dataset.sure === undefined) {
      reset.dataset.sure = '';
      reset.textContent = say('reset-sure');
      return;
    }
    const next = await settings.reset(id);
    if (next) drawOptions(id, box, next);
  });
  box.replaceChildren(
    ...(id === glass ? [preview.element] : []),
    ...items.map(draw),
    ...(id === general ? [] : [h('div', {}, reset)]),
  );
  if (id === glass) preview.show(config as LiquidGlassConfig);
  if (focused !== undefined) {
    box.querySelector<HTMLElement>(`[data-path="${focused}"]`)?.focus();
  }
};

// ---- The list

// The section in view: all, those turned on, or one of Rien's
let section = 'all';
const open = new Set<string>();

const showOptions = async (id: string, box: HTMLElement) => {
  const options = await settings.options(id);
  if (box.isConnected) drawOptions(id, box, options);
};

const pluginCard = (plugin: Plugin) => {
  const { id, name, description, enabled } = plugin;
  const hasOptions = plugin.options && enabled;
  const isOpen = hasOptions && open.has(id);
  const box = h('div', { className: 'options', hidden: !isOpen });
  const about = h(
    'button',
    { type: 'button', className: 'about', disabled: !hasOptions },
    h('b', { className: hasOptions ? 'more' : '' }, name),
    h('small', { title: description }, description),
    ...(plugin.restarts ? [h('small', {}, say('restarts'))] : []),
  );
  if (hasOptions) about.ariaExpanded = String(isOpen);
  const onOff = h('input', {
    type: 'checkbox',
    className: 'switch',
    checked: enabled,
    ariaLabel: name,
  });
  const card = h(
    'section',
    { className: `plugin${isOpen ? ' open' : ''}` },
    h('div', { className: 'head' }, about, onOff),
    box,
  );
  card.dataset.id = id;
  about.addEventListener('click', () => {
    const show = box.hidden !== false;
    box.hidden = !show;
    card.classList.toggle('open', show);
    about.ariaExpanded = String(show);
    if (show) {
      open.add(id);
      showOptions(id, box);
    } else open.delete(id);
  });
  onOff.addEventListener('change', async () => {
    // Its options are what one looks for next
    if (onOff.checked) open.add(id);
    else open.delete(id);
    plugins = await settings.enable(id, onOff.checked);
    const next = pluginCard(plugins.find((it) => it.id === id) ?? plugin);
    card.replaceWith(next);
    next.querySelector<HTMLElement>('.switch')?.focus();
  });
  if (isOpen) queueMicrotask(() => showOptions(id, box));
  return card;
};

const draw = () => {
  const words = searched();
  const matches = ({ name, description, enabled, ...it }: Plugin) => {
    const all = `${name} ${description}`.toLowerCase();
    if (!words.every((word) => all.includes(word))) return false;
    // A search goes through everything
    if (words.length || section === 'all') return true;
    return section === 'on' ? enabled : it.section === section;
  };
  const found = plugins.filter(matches);
  const parts = sections.flatMap(([id, label]) => {
    if (id === general) {
      if (
        words.length ? !withWords(generalItems, words).length : section !== id
      )
        return [];
      const box = h('div', { className: 'options' });
      queueMicrotask(() => showOptions(id, box));
      return [h('h2', {}, label), box];
    }
    const own = found.filter((it) => it.section === id);
    return own.length ? [h('h2', {}, label), ...own.map(pluginCard)] : [];
  });
  list.replaceChildren(
    ...(parts.length
      ? parts
      : [h('p', { className: 'empty' }, say('nothing'))]),
  );
  for (const chip of get('chips', HTMLElement).querySelectorAll('button')) {
    chip.ariaPressed = String(!words.length && chip.dataset.id === section);
  }
};

const chips: [string, string][] = [
  ['all', say('all')],
  ['on', say('on')],
  ...sections.filter(
    ([id]) => id === general || plugins.some((it) => it.section === id),
  ),
];
get('chips', HTMLElement).append(
  ...chips.map(([id, label]) => {
    const chip = h('button', { type: 'button' }, label);
    chip.dataset.id = id;
    chip.addEventListener('click', () => {
      section = id;
      search.value = '';
      draw();
      window.scrollTo(0, 0);
      chip.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
    return chip;
  }),
);
search.addEventListener('input', draw);

const sideButton = get('side', HTMLButtonElement);
sideButton.title = say('side');
sideButton.ariaLabel = say('side');
sideButton.addEventListener('click', () => {
  side = side === 'left' ? 'right' : 'left';
  settings.side(side);
});
const closeButton = get('close', HTMLButtonElement);
closeButton.title = say('close');
closeButton.ariaLabel = say('close');
closeButton.addEventListener('click', () => settings.close());
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  // First out of the search, then out of the panel
  if (search.value) {
    search.value = '';
    draw();
  } else settings.close();
});

settings.onCover((url) => {
  cover = url;
  showCover();
});
draw();
showCover();
search.focus();
