import { averageColor } from '@/plugins/utils/renderer/album-color';
import { get, h, wording } from '@/utils/editor-elements';
import {
  labelsOf,
  type MenuView,
  type Path,
  withWords,
} from '@/utils/menu-view';

import { chevron, createOptions } from './options';
import { createStage, type Looks } from './stage';

type Plugin = {
  id: string;
  section: string;
  name: string;
  description: string;
  enabled: boolean;
  restarts: boolean;
  options: boolean;
};
type Options = { items: MenuView[]; config?: object };
type Look = {
  side: 'left' | 'right';
  width: number;
  full: boolean;
  background: string;
  accent: string;
  small: boolean;
  lights: boolean;
};
declare const settings: {
  load(): Promise<{
    plugins: Plugin[];
    sections: [id: string, label: string][];
    cover: string;
    text: Record<string, string>;
  }>;
  words(): Promise<Record<string, string[]>>;
  options(id: string): Promise<Options>;
  act(
    id: string,
    path: Path,
    label: string,
    value: unknown,
  ): Promise<(Options & { many: boolean }) | undefined>;
  enable(id: string, on: boolean): Promise<Plugin[]>;
  reset(id: string): Promise<Options | undefined>;
  undo(): Promise<(Options & { id: string }) | undefined>;
  look(change: Partial<Pick<Look, 'side' | 'full' | 'width'>>): void;
  close(): void;
  onLook(show: (look: Look) => void): void;
  onCover(show: (cover: string) => void): void;
};

const root = document.documentElement;
const list = get('list', HTMLElement);
const search = get('search', HTMLInputElement);

// ---- The panel's own look. Before anything else, so that none comes too late.

let look: Look | undefined;
let say: ReturnType<typeof wording> = (key) => key;
const name = (id: string, key: string) => {
  const button = get(id, HTMLElement);
  button.title = say(key);
  button.ariaLabel = say(key);
};
const showLook = () => {
  if (!look) return;
  const { side, full, small, lights, width, background, accent } = look;
  root.style.setProperty('--page', background);
  root.style.setProperty('--accent', accent);
  const color = parseInt(background.slice(1), 16);
  const [red, green, blue] = [16, 8, 0].map((by) => (color >> by) & 255);
  // Dark text where white would be hard to read
  root.classList.toggle(
    'light',
    0.299 * red + 0.587 * green + 0.114 * blue > 140,
  );
  root.classList.toggle('at-left', side === 'left');
  root.classList.toggle('full', full);
  root.classList.toggle('small', small);
  root.classList.toggle('lights', lights);
  name('side', side === 'left' ? 'move-right' : 'move-left');
  name('full', full ? 'restore' : 'maximize');
  get('resize', HTMLElement).ariaValueNow = String(width);
};
settings.onLook((next) => {
  look = next;
  showLook();
});

const loaded = await settings.load();
const { sections, text } = loaded;
let { plugins, cover } = loaded;
say = wording(text);
showLook();
get('title', HTMLElement).textContent = say('title');
search.placeholder = say('search');
search.ariaLabel = say('search');
name('close', 'close');
name('resize', 'resize');
get('sections', HTMLElement).ariaLabel = say('sections');

// ---- Width: by the handle, by its arrow keys, or all of it by the button

const resize = get('resize', HTMLElement);
const setWidth = (width: number) => settings.look({ width });
resize.addEventListener('pointerdown', (event) => {
  if (!look || event.button !== 0) return;
  resize.setPointerCapture(event.pointerId);
  resize.classList.add('moving');
  const from = event.screenX;
  const { width, side } = look;
  let frame = 0;
  const move = ({ screenX }: PointerEvent) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() =>
      setWidth(width + (side === 'left' ? screenX - from : from - screenX)),
    );
  };
  resize.addEventListener('pointermove', move);
  resize.addEventListener(
    'lostpointercapture',
    () => {
      resize.classList.remove('moving');
      resize.removeEventListener('pointermove', move);
    },
    { once: true },
  );
});
resize.addEventListener('keydown', ({ key }) => {
  if (!look || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return;
  const wider = (key === 'ArrowRight') === (look.side === 'left');
  setWidth(look.width + (wider ? 40 : -40));
});
resize.addEventListener('dblclick', () => setWidth(460));
get('side', HTMLElement).addEventListener('click', () =>
  settings.look({ side: look?.side === 'left' ? 'right' : 'left' }),
);
get('full', HTMLElement).addEventListener('click', () =>
  settings.look({ full: !look?.full }),
);

// ---- Undo

const undoBar = get('undo', HTMLElement);
get('undo-do', HTMLElement).textContent = say('undo');
name('undo-close', 'dismiss');
const offerUndo = (key: string) => {
  get('undo-text', HTMLElement).textContent = say(key);
  undoBar.hidden = false;
};
get('undo-do', HTMLElement).addEventListener('click', async () => {
  undoBar.hidden = true;
  const back = await settings.undo();
  if (!back) return;
  // Its card may be out of sight, a preview shows it all the same
  takeLook(back.id, back.config);
  cards.get(back.id)?.show(back);
});
get('undo-close', HTMLElement).addEventListener('click', () => {
  undoBar.hidden = true;
});

// ---- Looks on a small stage

const words = {
  song: say('preview-song'),
  menu: [say('preview-menu-1'), say('preview-menu-2'), say('preview-menu-3')],
};
const stageOf: Record<string, keyof Looks | undefined> = {
  'liquid-glass': 'glass',
  'spinning-vinyl': 'vinyl',
};
const stages: Partial<Record<keyof Looks, ReturnType<typeof createStage>>> = {};
const looks: Looks = {};
const takeLook = (id: string, config?: object) => {
  const kind = stageOf[id];
  if (!kind || !config) return;
  Object.assign(looks, { [kind]: config });
  for (const stage of Object.values(stages)) stage.show(looks);
};
const showCover = async () => {
  const url = cover;
  const color = url ? await averageColor(url) : undefined;
  if (url !== cover) return;
  for (const stage of Object.values(stages)) stage.setCover(url, color);
};
const stageFor = (id: string) => {
  const kind = stageOf[id];
  if (!kind) return [];
  const stage = (stages[kind] ??= createStage(kind, words));
  showCover();
  return [stage.element];
};
for (const id of Object.keys(stageOf)) {
  settings.options(id).then(({ config }) => takeLook(id, config));
}

// ---- The list

const general = 'general';
const { items: generalItems } = await settings.options(general);
// The section in view: all, those turned on, or one of Rien's
let section = 'all';
const open = new Set<string>();
// The options of every plugin by their labels, once they are there
let labels: Record<string, string[]> = {};
const searched = () => search.value.toLowerCase().split(/\s+/).filter(Boolean);

type Card = { element: HTMLElement; show: (options: Options) => void };
const cards = new Map<string, Card>();

const optionsIn = (id: string, box: HTMLElement) => {
  const show = createOptions(box, async ({ path, label }, value) => {
    const next = await settings.act(id, path, label, value);
    if (!next) return;
    if (next.many) offerUndo('undone-style');
    else undoBar.hidden = true;
    showAll(next);
  });
  // Rien's own options go with the search; a plugin's stay together
  const showAll = ({ items, config }: Options) => {
    const filter = id === general ? searched() : [];
    labels[id] = labelsOf(items);
    show(filter.length ? withWords(items, filter) : items, filter.length > 0);
    takeLook(id, config);
  };
  return showAll;
};

const createCard = (plugin: Plugin, found: string[]): Card => {
  const { id, name: title, description } = plugin;
  const box = h('div', { className: 'options' });
  const note = h(
    'p',
    { className: 'note', hidden: plugin.enabled },
    say('off'),
  );
  note.style.margin = '0';
  const reset = h('button', { type: 'button' }, say('reset'));
  const inside = h(
    'div',
    { className: 'options', hidden: !open.has(id) },
    note,
    ...stageFor(id),
    box,
    h('div', {}, reset),
  );
  const about = h(
    'button',
    { type: 'button', className: 'about', disabled: !plugin.options },
    h('b', {}, title, ...(plugin.options ? [chevron()] : [])),
    h('small', {}, description),
    ...(found.length
      ? [
          h(
            'small',
            { className: 'found' },
            say('found-in', { options: found.slice(0, 4).join(', ') }),
          ),
        ]
      : []),
    ...(plugin.restarts ? [h('small', {}, say('restarts'))] : []),
  );
  const onOff = h('input', {
    type: 'checkbox',
    role: 'switch',
    className: 'switch',
    checked: plugin.enabled,
    ariaLabel: title,
  });
  const element = h(
    'section',
    { className: 'plugin' },
    h('div', { className: 'head' }, about, onOff),
    ...(plugin.options ? [inside] : []),
  );
  element.dataset.id = id;
  const show = optionsIn(id, box);
  const unfold = async (wanted: boolean) => {
    if (!plugin.options) return;
    if (wanted) open.add(id);
    else open.delete(id);
    // Filled first, so that it opens in one step
    if (wanted) show(await settings.options(id));
    // Closed again meanwhile
    if (open.has(id) !== wanted) return;
    inside.hidden = !wanted;
    about.ariaExpanded = String(wanted);
  };
  if (plugin.options) unfold(open.has(id));
  about.addEventListener('click', () => unfold(!open.has(id)));
  onOff.addEventListener('change', async () => {
    note.hidden = onOff.checked;
    plugins = await settings.enable(id, onOff.checked);
    // Its options are what one looks for next
    if (onOff.checked) unfold(true);
    takeLook(id, plugin.options ? (await settings.options(id)).config : {});
  });
  reset.addEventListener('click', async () => {
    const next = await settings.reset(id);
    if (!next) return;
    show(next);
    offerUndo('undone-reset');
  });
  return { element, show };
};

const draw = () => {
  const filter = searched();
  cards.clear();
  const parts = sections.flatMap(([id, label]) => {
    if (id === general) {
      const wanted = filter.length
        ? withWords(generalItems, filter).length > 0
        : section === id;
      if (!wanted) return [];
      const box = h('div', { className: 'options' });
      const show = optionsIn(id, box);
      settings.options(id).then(show);
      return [h('h2', {}, label), box];
    }
    const own = plugins.filter((it) => it.section === id);
    const shown = own.flatMap((plugin) => {
      const about = `${plugin.name} ${plugin.description}`.toLowerCase();
      const inside = labels[plugin.id] ?? [];
      const named = filter.every((word) => about.includes(word));
      if (filter.length) {
        // A search goes through everything, the options inside too
        const all = `${about} ${inside.join(' ').toLowerCase()}`;
        if (!filter.every((word) => all.includes(word))) return [];
      } else if (section === 'on') {
        if (!plugin.enabled) return [];
      } else if (section !== 'all' && section !== id) return [];
      const found = named
        ? []
        : inside.filter((it) =>
            filter.some((word) => it.toLowerCase().includes(word)),
          );
      const card = createCard(plugin, found);
      cards.set(plugin.id, card);
      return [card.element];
    });
    return shown.length ? [h('h2', {}, label), ...shown] : [];
  });
  list.replaceChildren(
    ...(parts.length
      ? parts
      : [
          h(
            'p',
            { className: 'empty' },
            say('nothing', { words: search.value }),
          ),
        ]),
  );
  for (const it of get('sections', HTMLElement).querySelectorAll('button')) {
    it.ariaPressed = String(!filter.length && it.dataset.id === section);
  }
};

const shownSections: [string, string][] = [
  ['all', say('all')],
  ['on', say('on')],
  ...sections.filter(
    ([id]) => id === general || plugins.some((it) => it.section === id),
  ),
];
get('sections', HTMLElement).append(
  ...shownSections.map(([id, label]) => {
    const button = h('button', { type: 'button' }, label);
    button.dataset.id = id;
    button.addEventListener('click', () => {
      section = id;
      search.value = '';
      draw();
      window.scrollTo(0, 0);
      button.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
    return button;
  }),
);
search.addEventListener('input', () => {
  draw();
  window.scrollTo(0, 0);
});

get('close', HTMLElement).addEventListener('click', () => settings.close());
window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'f') {
    event.preventDefault();
    search.focus();
    search.select();
    return;
  }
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
search.focus();
labels = await settings.words();
if (search.value) draw();
