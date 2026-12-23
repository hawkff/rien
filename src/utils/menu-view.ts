// The settings panel shows the same items as the menus. This turns a menu's
// template into plain data for the panel, and an answer of the panel into the
// item's own click.
import type { MenuItemConstructorOptions } from 'electron';

type Slider = {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  set: (value: number) => unknown;
};
type ColorChoice = { value: string; set: (value: string) => unknown };
type Item = MenuItemConstructorOptions & {
  slider?: Slider;
  color?: ColorChoice;
};

/** A number: a slider in the panel, and its presets in the menu */
export const sliderItem = (
  label: string,
  { presets, ...slider }: Slider & { presets: number[] },
): MenuItemConstructorOptions => {
  const values = [...new Set([...presets, slider.value])].sort((a, b) => a - b);
  const item: Item = {
    label,
    submenu: values.map((value) => ({
      label: `${value}${slider.unit}`,
      type: 'radio',
      checked: value === slider.value,
      click: () => slider.set(value),
    })),
    slider,
  };
  return item;
};

/** A color: a color field in the panel, and `ask` in the menu */
export const colorItem = (
  label: string,
  color: ColorChoice,
  ask: () => unknown,
): MenuItemConstructorOptions => {
  const item: Item = { label, click: ask, color };
  return item;
};

export type Path = number[];
export type MenuView = {
  path: Path;
  label: string;
  hint?: string;
  off?: true;
} & (
  | { kind: 'title' | 'line' | 'button' }
  | { kind: 'toggle'; on: boolean }
  | { kind: 'choice'; options: { path: Path; label: string; on: boolean }[] }
  | { kind: 'group'; items: MenuView[] }
  | ({ kind: 'slider' } & Omit<Slider, 'set'>)
  | { kind: 'color'; value: string }
);

const childrenOf = ({ submenu }: Item) =>
  Array.isArray(submenu) ? (submenu as Item[]) : undefined;

/** A template as data. Radio items next to each other become one choice. */
export const viewOf = (template: Item[], at: Path = []): MenuView[] => {
  const views: MenuView[] = [];
  let choice: Extract<MenuView, { kind: 'choice' }> | undefined;
  template.forEach((item, index) => {
    const path = [...at, index];
    if (item.type === 'radio' && item.visible !== false) {
      if (!choice) {
        choice = { kind: 'choice', path, label: '', options: [] };
        views.push(choice);
      }
      choice.options.push({
        path,
        label: item.label ?? '',
        on: item.checked ?? false,
      });
      return;
    }
    choice = undefined;
    // What a role does belongs to the window, not to the panel
    if (item.visible === false || item.role) return;
    const base = {
      path,
      label: item.label ?? '',
      ...(item.toolTip && { hint: item.toolTip }),
      ...(item.enabled === false && { off: true as const }),
    };
    if (item.slider) {
      const { value, min, max, step, unit } = item.slider;
      views.push({ ...base, kind: 'slider', value, min, max, step, unit });
      return;
    }
    if (item.color) {
      views.push({ ...base, kind: 'color', value: item.color.value });
      return;
    }
    const children = childrenOf(item);
    if (children) {
      const items = viewOf(children, path);
      const [only] = items;
      if (items.length === 1 && only.kind === 'choice') {
        views.push({ ...only, ...base, kind: 'choice' });
      } else if (items.length) views.push({ ...base, kind: 'group', items });
      return;
    }
    if (item.type === 'separator') views.push({ ...base, kind: 'line' });
    else if (item.type === 'header') views.push({ ...base, kind: 'title' });
    else if (item.type === 'checkbox') {
      views.push({ ...base, kind: 'toggle', on: item.checked ?? false });
    } else if (item.click) views.push({ ...base, kind: 'button' });
    else views.push({ ...base, kind: 'title' });
  });
  return views;
};

/** Every label, for a search */
export const labelsOf = (views: MenuView[]): string[] =>
  views
    .flatMap((view) => [
      view.label,
      ...(view.kind === 'choice' ? view.options.map(({ label }) => label) : []),
      ...(view.kind === 'group' ? labelsOf(view.items) : []),
    ])
    .filter(Boolean);

/** The items that hold every word, with the groups they stand in */
export const withWords = (views: MenuView[], words: string[]): MenuView[] =>
  views.flatMap((view): MenuView[] => {
    const own = [
      view.label,
      view.hint ?? '',
      ...(view.kind === 'choice' ? view.options.map(({ label }) => label) : []),
    ]
      .join(' ')
      .toLowerCase();
    if (words.every((word) => own.includes(word))) return [view];
    if (view.kind !== 'group') return [];
    const items = withWords(view.items, words);
    return items.length ? [{ ...view, items }] : [];
  });

/**
 * Does what the item at `path` does; `value` is a checkbox's, slider's or
 * color's. `label` is what the panel showed: the menu may have changed since.
 */
export const act = async (
  template: Item[],
  path: Path,
  label: unknown,
  value: unknown,
  ...rest: unknown[]
) => {
  let items: Item[] | undefined = template;
  let item: Item | undefined;
  for (const index of path) {
    item = items?.[index];
    items = item && childrenOf(item);
  }
  if (!item || item.enabled === false || item.label !== label) return;
  if (item.slider) {
    const { min, max, set } = item.slider;
    if (typeof value === 'number' && value >= min && value <= max) {
      await set(value);
    }
  } else if (item.color) {
    if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) {
      await item.color.set(value);
    }
  } else {
    const click = item.click as
      | ((item: object, ...rest: unknown[]) => unknown)
      | undefined;
    await click?.(
      { ...item, checked: item.type === 'checkbox' ? value === true : true },
      ...rest,
    );
  }
};
