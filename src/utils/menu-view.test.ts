import { test, expect } from '@playwright/test';

import {
  act,
  colorItem,
  labelsOf,
  sliderItem,
  viewOf,
  withWords,
} from './menu-view';

import type { MenuItemConstructorOptions } from 'electron';

const template = (log: unknown[]): MenuItemConstructorOptions[] => [
  {
    label: 'Dark',
    type: 'radio',
    checked: true,
    click: () => log.push('dark'),
  },
  { label: 'Light', type: 'radio', click: () => log.push('light') },
  { type: 'separator' },
  {
    label: 'More',
    submenu: [
      {
        label: 'Box',
        type: 'checkbox',
        checked: false,
        click: ({ checked }) => log.push(checked),
      },
      { label: 'Gone', visible: false, click: () => log.push('gone') },
      { label: 'Grey', enabled: false, click: () => log.push('grey') },
    ],
  },
  sliderItem('Blur', {
    value: 7,
    min: 0,
    max: 60,
    step: 1,
    unit: ' px',
    presets: [2, 8],
    set: (value) => log.push(value),
  }),
  colorItem(
    'Color',
    { value: '#112233', set: (value) => log.push(value) },
    () => log.push('asked'),
  ),
  { label: 'Mode', submenu: [{ label: 'A', type: 'radio', checked: true }] },
];

test('a template becomes data for the panel', () => {
  const views = viewOf(template([]));
  expect(views.map(({ kind, label }) => [kind, label])).toEqual([
    ['choice', ''],
    ['line', ''],
    ['group', 'More'],
    ['slider', 'Blur'],
    ['color', 'Color'],
    ['choice', 'Mode'],
  ]);
  const [choice, , group] = views;
  expect(choice.kind === 'choice' && choice.options.map((it) => it.on)).toEqual(
    [true, false],
  );
  expect(group.kind === 'group' && group.items.map((it) => it.path)).toEqual([
    [3, 0],
    [3, 2],
  ]);
  // Only data: it goes to another process
  expect(() => structuredClone(views)).not.toThrow();
});

test('a search keeps the matching items and their groups', () => {
  const found = withWords(viewOf(template([])), ['box']);
  expect(found.map(({ label }) => label)).toEqual(['More']);
  expect(found[0].kind === 'group' && found[0].items).toHaveLength(1);
  expect(withWords(viewOf(template([])), ['light'])).toHaveLength(1);
  expect(withWords(viewOf(template([])), ['nowhere'])).toEqual([]);
});

test('every label can be searched, inside groups too', () => {
  expect(labelsOf(viewOf(template([])))).toEqual([
    ...['Dark', 'Light', 'More', 'Box', 'Grey', 'Blur', 'Color', 'Mode', 'A'],
  ]);
});

test('an answer runs its item, and nothing that is off or out of range', async () => {
  const log: unknown[] = [];
  const items = template(log);
  await act(items, [1], 'Light', true);
  await act(items, [3, 0], 'Box', true);
  await act(items, [3, 2], 'Grey', true);
  await act(items, [4], 'Blur', 33);
  await act(items, [4], 'Blur', 99);
  await act(items, [5], 'Color', '#abcdef');
  await act(items, [5], 'Color', 'url(x)');
  await act(items, [9, 9], 'Box', true);
  // The menu changed since the panel showed it
  await act(items, [0], 'Light', true);
  expect(log).toEqual(['light', true, 33, '#abcdef']);
});

test('a slider keeps its value among the presets of the menu', () => {
  const [, , , , blur] = template([]);
  const labels = (blur.submenu as MenuItemConstructorOptions[]).map(
    ({ label, checked }) => [label, checked],
  );
  expect(labels).toEqual([
    ['2 px', false],
    ['7 px', true],
    ['8 px', false],
  ]);
});
