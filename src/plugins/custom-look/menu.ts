import prompt from 'custom-electron-prompt';
import { dialog, type MenuItemConstructorOptions } from 'electron';

import { t } from '@/i18n';
import promptOptions from '@/providers/prompt-options';
import { colorItem } from '@/utils/menu-view';

import type { CustomLookConfig } from './index';
import type { MenuContext } from '@/types/contexts';

export const menu = async ({
  getConfig,
  setConfig,
  window,
  refresh,
}: MenuContext<CustomLookConfig>): Promise<MenuItemConstructorOptions[]> => {
  const saved = await getConfig();
  const label = (key: string) => t(`plugins.custom-look.menu.${key}`);
  const ask = async (title: string, value: string) => {
    const text = await prompt(
      {
        title,
        label: title,
        type: 'input',
        value,
        width: 400,
        ...promptOptions(),
      },
      window,
    );
    return typeof text === 'string' ? text.trim() : undefined;
  };
  const choose = async (name: string, extensions: string[]) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      filters: [{ name, extensions }],
      properties: ['openFile'],
    });
    return filePaths.at(0);
  };
  const radio = <K extends 'logo' | 'bar' | 'cover' | 'smallCover'>(
    key: K,
    value: CustomLookConfig[K],
    // Asks for what the choice needs; nothing when the listener gave up
    more?: () => Promise<Partial<CustomLookConfig> | undefined>,
  ): MenuItemConstructorOptions => ({
    label: label(`${key}.${value}`),
    type: 'radio',
    checked: saved[key] === value,
    async click() {
      const extra = more ? await more() : {};
      // Without it the old choice stays, in the menu too
      setConfig(extra ? { [key]: value, ...extra } : { [key]: saved[key] });
    },
  });
  const color = (
    key: 'barColor' | 'background' | 'accent',
    title: string,
    change: (value: string) => Partial<CustomLookConfig>,
  ) =>
    colorItem(
      title,
      {
        value:
          saved[key] ||
          { background: '#030303', accent: '#ff0033' }[key as 'accent'],
        set: (value) => setConfig(change(value)),
      },
      async () => {
        const text = await ask(label('color-prompt'), saved[key]);
        if (text && /^#?[\da-f]{6}$/i.test(text)) {
          setConfig(change(`#${text.replace('#', '')}`));
        }
      },
    );
  return [
    {
      label: label('font.label'),
      submenu: [
        {
          label: label('font.site'),
          type: 'radio',
          checked: !saved.font && !saved.fontFile,
          click: () => setConfig({ font: '', fontFile: '' }),
        },
        {
          label: saved.font || label('font.name'),
          type: 'radio',
          checked: !!saved.font,
          async click() {
            const font = await ask(label('font.prompt'), saved.font);
            setConfig(font ? { font, fontFile: '' } : { font: saved.font });
          },
        },
        {
          label: label('font.file'),
          type: 'radio',
          checked: !!saved.fontFile,
          async click() {
            const file = await choose(label('font.label'), [
              ...['ttf', 'otf', 'woff', 'woff2'],
            ]);
            setConfig(
              file
                ? { fontFile: file, font: '' }
                : { fontFile: saved.fontFile },
            );
          },
        },
      ],
    },
    {
      label: label('logo.label'),
      submenu: [
        radio('logo', 'site'),
        radio('logo', 'none'),
        radio('logo', 'image', async () => {
          const logoFile = await choose(label('logo.label'), [
            ...['svg', 'png', 'jpg', 'jpeg', 'webp', 'gif'],
          ]);
          return logoFile ? { logoFile } : undefined;
        }),
      ],
    },
    {
      label: label('bar.label'),
      submenu: [
        radio('bar', 'site'),
        radio('bar', 'album'),
        radio('bar', 'color'),
      ],
    },
    color('barColor', label('bar.color-of'), (barColor) => ({
      barColor,
      bar: 'color',
    })),
    {
      label: label('cover.label'),
      submenu: [
        radio('cover', 'site'),
        radio('cover', 'blended'),
        radio('cover', 'record'),
      ],
    },
    {
      label: label('smallCover.label'),
      submenu: [
        radio('smallCover', 'site'),
        radio('smallCover', 'round'),
        radio('smallCover', 'record'),
      ],
    },
    { type: 'separator' },
    ...(['background', 'accent'] as const).flatMap((key) => [
      color(key, label(`${key}.label`), (value) => ({ [key]: value })),
      {
        label: label(`${key}.site`),
        visible: !!saved[key],
        async click() {
          await setConfig({ [key]: '' });
          await refresh();
        },
      },
    ]),
  ];
};
