// A plugin's options as controls. They stay in place while their values change:
// drawing them anew would let go of the focus and of the place in the list.
import { h } from '@/utils/editor-elements';

import type { MenuView, Path } from '@/utils/menu-view';

/** Does what an option does. The answer comes back through `show`. */
export type Answer = (
  item: { path: Path; label: string },
  value: unknown,
) => Promise<void>;
type Control = { node: ChildNode; update: (view: MenuView) => void };
type Held = Control & { key: string };

export const chevron = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'chevron');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="m9 6 6 6-6 6"/>';
  return svg;
};

const row = (
  { label, hint }: MenuView,
  className: string,
  ...children: Node[]
) =>
  h(
    'label',
    { className: `option ${className}` },
    h('span', {}, label),
    ...children,
    ...(hint ? [h('span', { className: 'hint' }, hint)] : []),
  );

const segments = (
  view: Extract<MenuView, { kind: 'choice' }>,
  answer: Answer,
): Control => {
  const buttons = view.options.map((option, index) => {
    const button = h(
      'button',
      { type: 'button', disabled: view.off === true },
      option.label,
    );
    button.addEventListener('click', () => answer(view.options[index], true));
    return button;
  });
  const group = h(
    'div',
    { className: 'segments', role: 'group', ariaLabel: view.label },
    ...buttons,
  );
  return {
    node: h(
      'div',
      { className: 'option wide' },
      ...(view.label ? [h('span', {}, view.label)] : []),
      group,
      ...(view.hint ? [h('span', { className: 'hint' }, view.hint)] : []),
    ),
    update: (next) => {
      if (next.kind !== 'choice') return;
      view = next;
      next.options.forEach(({ on }, index) => {
        buttons[index].ariaPressed = String(on);
      });
    },
  };
};

const list = (
  view: Extract<MenuView, { kind: 'choice' }>,
  answer: Answer,
): Control => {
  const select = h(
    'select',
    { disabled: view.off === true },
    ...view.options.map(({ label }) => h('option', {}, label)),
  );
  select.addEventListener('change', () =>
    answer(view.options[select.selectedIndex], true),
  );
  return {
    node: row(view, '', select),
    update: (next) => {
      if (next.kind !== 'choice') return;
      view = next;
      select.selectedIndex = next.options.findIndex(({ on }) => on);
    },
  };
};

const slider = (
  view: Extract<MenuView, { kind: 'slider' }>,
  answer: Answer,
): Control => {
  const input = h('input', {
    type: 'range',
    min: String(view.min),
    max: String(view.max),
    step: String(view.step),
    disabled: view.off === true,
  });
  const output = h('output', {});
  const say = () => {
    output.textContent = `${input.value}${view.unit}`;
    input.ariaValueText = output.textContent;
  };
  // Each step shows in the app at once. Steps that come while one is under way
  // wait for it, and only the last of them goes out.
  let busy = false;
  let waiting = false;
  const send = async () => {
    say();
    waiting = busy;
    if (busy) return;
    busy = true;
    await answer(view, Number(input.value));
    busy = false;
    if (waiting) await send();
  };
  input.addEventListener('input', send);
  return {
    node: row(view, 'slider', input, output),
    update: (next) => {
      if (next.kind !== 'slider') return;
      view = next;
      // What the hand holds is newer than any answer
      if (waiting) return;
      input.value = String(next.value);
      say();
    },
  };
};

/** A control for an item. `openAll` opens the groups, for a search. */
const controlFor = (
  view: MenuView,
  answer: Answer,
  openAll: boolean,
): Control => {
  const disabled = view.off === true;
  const still = (node: ChildNode): Control => ({
    node,
    update: (next) => {
      view = next;
    },
  });
  switch (view.kind) {
    case 'line':
      return still(h('hr', {}));
    case 'title':
      return still(h('div', { className: 'title' }, view.label));
    case 'button': {
      const button = h(
        'button',
        { type: 'button', disabled, title: view.hint ?? '' },
        view.label,
      );
      button.addEventListener('click', () => answer(view, true));
      return still(h('div', {}, button));
    }
    case 'toggle': {
      const input = h('input', {
        type: 'checkbox',
        role: 'switch',
        className: 'switch',
        disabled,
      });
      input.addEventListener('change', () => answer(view, input.checked));
      return {
        node: row(view, '', input),
        update: (next) => {
          view = next;
          if (next.kind === 'toggle') input.checked = next.on;
        },
      };
    }
    case 'choice': {
      // A few short ones side by side, more in a list
      const letters = view.options.reduce(
        (sum, { label }) => sum + label.length,
        0,
      );
      return view.options.length <= 9 && letters <= 90
        ? segments(view, answer)
        : list(view, answer);
    }
    case 'slider':
      return slider(view, answer);
    case 'color': {
      const input = h('input', { type: 'color', disabled });
      input.addEventListener('change', () => answer(view, input.value));
      return {
        node: row(view, '', input),
        update: (next) => {
          view = next;
          if (next.kind === 'color') input.value = next.value;
        },
      };
    }
    case 'group': {
      const box = h('div', { className: 'options' });
      let controls: Held[] = [];
      return {
        node: h(
          'details',
          { open: openAll },
          h('summary', {}, chevron(), view.label),
          box,
        ),
        update: (next) => {
          if (next.kind !== 'group') return;
          controls = fill(box, controls, next.items, answer, openAll);
        },
      };
    }
  }
};

/** What a control is built from: all of an item but its place and its value */
const keyOf = (view: MenuView, openAll: boolean) =>
  view.kind === 'group'
    ? JSON.stringify([view.kind, view.label, openAll])
    : JSON.stringify(view, (key, value: unknown) =>
        key === 'path' || key === 'on' || key === 'value' ? undefined : value,
      );

/**
 * Shows items in `box`. Controls that are there already stay where they are, or
 * a slider would drop out of the hand that moves it.
 */
const fill = (
  box: HTMLElement,
  held: Held[],
  views: MenuView[],
  answer: Answer,
  openAll: boolean,
): Held[] => {
  const old = [...held];
  const next = views.map((view): Held => {
    const key = keyOf(view, openAll);
    const at = old.findIndex((control) => control.key === key);
    return at < 0
      ? { key, ...controlFor(view, answer, openAll) }
      : old.splice(at, 1)[0];
  });
  for (const { node } of old) node.remove();
  next.forEach(({ node, update }, index) => {
    const there = box.childNodes.item(index);
    if (there !== node) box.insertBefore(node, there);
    update(views[index]);
  });
  return next;
};

/** Shows items in `box`, and later their new values */
export const createOptions = (box: HTMLElement, answer: Answer) => {
  let controls: Held[] = [];
  return (views: MenuView[], openAll = false) => {
    const active = document.activeElement;
    const held = box.contains(active);
    const option = active?.closest('.option')?.firstChild?.textContent;
    controls = fill(box, controls, views, answer, openAll);
    if (!held || active?.isConnected) return;
    // A choice that got one more is a new row of buttons, or a new list
    const button = [...box.querySelectorAll('button')].find(
      ({ textContent }) => textContent === active?.textContent,
    );
    const row = [...box.querySelectorAll('.option')].find(
      ({ firstChild }) => firstChild?.textContent === option,
    );
    (button ?? row?.querySelector('select'))?.focus({ preventScroll: true });
  };
};
