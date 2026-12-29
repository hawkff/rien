import prompt from 'custom-electron-prompt';
import { deepmerge } from 'deepmerge-ts';
import { dialog } from 'electron';

import { t } from '@/i18n';
import promptOptions from '@/providers/prompt-options';

import { type DownloaderPluginConfig, defaultConfig } from './index';
import { downloadPlaylist, oftenHistory } from './main';
import { getFolder } from './main/utils';
import { DefaultPresetList, presetName } from './types';

import type { OftenConfig } from './main/often';
import type { MenuTemplate } from '@/menu';
import type { MenuContext } from '@/types/contexts';

const pinMenu = async ({
  refresh,
  window,
}: MenuContext<DownloaderPluginConfig>): Promise<MenuTemplate> => {
  const history = oftenHistory(refresh);
  const songs = await history.read().catch(() => undefined);
  if (!songs) {
    const label = t('plugins.downloader.often.read-error');
    return [{ label, enabled: false }];
  }
  const pins: MenuTemplate = [];
  for (const [id, { file, pinned, title }] of Object.entries(songs)) {
    if (!file) continue;
    // The panel checks the label on click. Two downloads can share a title.
    const name = title.replace(/\p{Cc}/gu, ' ').trim();
    pins.push({
      label: name ? `${name} (${id})` : id,
      type: 'checkbox',
      checked: pinned ?? false,
      async click({ checked }) {
        try {
          await history.setPinned(id, file, checked);
        } catch {
          await dialog.showMessageBox(window, {
            type: 'error',
            message: t('plugins.downloader.often.pin-error'),
          });
        }
        if (!window.isDestroyed()) await refresh();
      },
    });
  }
  if (!pins.length) {
    pins.push({ label: t('plugins.downloader.often.empty'), enabled: false });
  }
  return pins;
};

export const onMenu = async (
  context: MenuContext<DownloaderPluginConfig>,
): Promise<MenuTemplate> => {
  const { getConfig, setConfig } = context;
  const config = await getConfig();

  const often = { ...defaultConfig.often!, ...config.often };
  const choices = (
    key: 'plays' | 'mostSongs' | 'days',
    values: number[],
  ): MenuTemplate[number] => ({
    label: t(`plugins.downloader.often.${key}`),
    submenu: values.map((value) => ({
      label: value ? String(value) : t('plugins.downloader.often.never'),
      type: 'radio',
      checked: often[key] === value,
      click() {
        setConfig({
          often: { [key]: value } as Partial<OftenConfig> as OftenConfig,
        });
      },
    })),
  });

  return [
    {
      label: t('plugins.downloader.often.label'),
      submenu: [
        {
          label: t('plugins.downloader.often.enabled'),
          type: 'checkbox',
          checked: often.enabled,
          click({ checked }) {
            setConfig({ often: { ...often, enabled: checked } });
          },
        },
        { type: 'separator' },
        choices('plays', [2, 3, 5, 10]),
        choices('mostSongs', [25, 50, 100, 250, 500]),
        choices('days', [7, 14, 30, 60, 0]),
        {
          label: t('plugins.downloader.often.pins'),
          toolTip: t('plugins.downloader.often.pins-hint'),
          submenu: await pinMenu(context),
        },
      ],
    },
    {
      label: t('plugins.downloader.menu.download-finish-settings.label'),
      type: 'submenu',
      submenu: [
        {
          label: t(
            'plugins.downloader.menu.download-finish-settings.submenu.enabled',
          ),
          type: 'checkbox',
          checked: config.downloadOnFinish?.enabled ?? false,
          click(item) {
            setConfig({
              downloadOnFinish: {
                ...deepmerge(
                  defaultConfig.downloadOnFinish,
                  config.downloadOnFinish,
                ),
                enabled: item.checked,
              },
            });
          },
        },
        {
          type: 'separator',
        },
        {
          label: t('plugins.downloader.menu.choose-download-folder'),
          click() {
            const result = dialog.showOpenDialogSync({
              properties: ['openDirectory', 'createDirectory'],
              defaultPath: getFolder(
                config.downloadOnFinish?.folder ?? config.downloadFolder,
              ),
            });
            if (result) {
              setConfig({
                downloadOnFinish: {
                  ...deepmerge(
                    defaultConfig.downloadOnFinish,
                    config.downloadOnFinish,
                  ),
                  folder: result[0],
                },
              });
            }
          },
        },
        {
          label: t(
            'plugins.downloader.menu.download-finish-settings.submenu.mode',
          ),
          type: 'submenu',
          submenu: [
            {
              label: t(
                'plugins.downloader.menu.download-finish-settings.submenu.seconds',
              ),
              type: 'radio',
              checked: config.downloadOnFinish?.mode === 'seconds',
              click() {
                setConfig({
                  downloadOnFinish: {
                    ...deepmerge(
                      defaultConfig.downloadOnFinish,
                      config.downloadOnFinish,
                    ),
                    mode: 'seconds',
                  },
                });
              },
            },
            {
              label: t(
                'plugins.downloader.menu.download-finish-settings.submenu.percent',
              ),
              type: 'radio',
              checked: config.downloadOnFinish?.mode === 'percent',
              click() {
                setConfig({
                  downloadOnFinish: {
                    ...deepmerge(
                      defaultConfig.downloadOnFinish,
                      config.downloadOnFinish,
                    ),
                    mode: 'percent',
                  },
                });
              },
            },
          ],
        },
        {
          label: t(
            'plugins.downloader.menu.download-finish-settings.submenu.advanced',
          ),
          async click() {
            const res = await prompt({
              title: t(
                'plugins.downloader.menu.download-finish-settings.prompt.title',
              ),
              type: 'multiInput',
              multiInputOptions: [
                {
                  label: t(
                    'plugins.downloader.menu.download-finish-settings.prompt.last-seconds',
                  ),
                  inputAttrs: {
                    type: 'number',
                    required: true,
                    min: '0',
                    step: '1',
                  },
                  value:
                    config.downloadOnFinish?.seconds ??
                    defaultConfig.downloadOnFinish!.seconds,
                },
                {
                  label: t(
                    'plugins.downloader.menu.download-finish-settings.prompt.last-percent',
                  ),
                  inputAttrs: {
                    type: 'number',
                    required: true,
                    min: '1',
                    max: '100',
                    step: '1',
                  },
                  value:
                    config.downloadOnFinish?.percent ??
                    defaultConfig.downloadOnFinish!.percent,
                },
              ],
              ...promptOptions(),
              height: 240,
              resizable: true,
            }).catch(console.error);

            if (!res) {
              return undefined;
            }

            setConfig({
              downloadOnFinish: {
                ...deepmerge(
                  defaultConfig.downloadOnFinish,
                  config.downloadOnFinish,
                ),
                seconds: Number(res[0]),
                percent: Number(res[1]),
              },
            });
            return;
          },
        },
      ],
    },

    {
      label: t('plugins.downloader.menu.download-playlist'),
      click: () => downloadPlaylist(),
    },
    {
      label: t('plugins.downloader.menu.choose-download-folder'),
      click() {
        const result = dialog.showOpenDialogSync({
          properties: ['openDirectory', 'createDirectory'],
          defaultPath: getFolder(config.downloadFolder ?? ''),
        });
        if (result) {
          setConfig({ downloadFolder: result[0] });
        } // Else = user pressed cancel
      },
    },
    {
      label: t('plugins.downloader.menu.presets'),
      submenu: Object.keys(DefaultPresetList).map((preset) => ({
        label: preset,
        type: 'radio',
        checked: presetName(config.selectedPreset) === preset,
        click() {
          setConfig({ selectedPreset: preset });
        },
      })),
    },
    {
      label: t('plugins.downloader.menu.skip-existing'),
      type: 'checkbox',
      checked: config.skipExisting,
      click(item) {
        setConfig({ skipExisting: item.checked });
      },
    },
  ];
};
