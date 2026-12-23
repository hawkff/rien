import { IconCheckCircle } from '@mdui/icons/check-circle.js';
import { IconChevronLeft } from '@mdui/icons/chevron-left.js';
import { IconChevronRight } from '@mdui/icons/chevron-right.js';
import { IconContentCopy } from '@mdui/icons/content-copy.js';
import { IconError } from '@mdui/icons/error.js';
import { IconFullscreen } from '@mdui/icons/fullscreen.js';
import { IconSearch } from '@mdui/icons/search.js';
import { IconStarBorder } from '@mdui/icons/star-border.js';
import { IconStar } from '@mdui/icons/star.js';
import { IconWarning } from '@mdui/icons/warning.js';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Index,
  Match,
  onCleanup,
  onMount,
  runWithOwner,
  type Setter,
  Show,
  Switch,
} from 'solid-js';
import * as z from 'zod';

import { t } from '@/i18n';
import { showToast } from '@/plugins/utils/renderer';
import { getSongInfo } from '@/providers/song-info-front';
import { LitElementWrapper } from '@/solit';

import {
  type ProviderName,
  ProviderNames,
  ProviderNameSchema,
  providersFor,
  type ProviderState,
} from '../../providers';
import { _ytAPI, askSong } from '../index';
import { reactiveOwner } from '../reactive-root';
import { config } from '../signals';
import { currentLyrics, lyricsStore, searchAs, setLyricsStore } from '../store';

import type { PlayerAPIEvents } from '@/types/player-api-events';

const LocalStorageSchema = z.object({
  provider: ProviderNameSchema,
});

const shownProviders = runWithOwner(reactiveOwner, () =>
  createMemo(() => providersFor(config()?.wordSync)),
)!;
export const providerIdx = runWithOwner(reactiveOwner, () =>
  createMemo(() => shownProviders().indexOf(lyricsStore.provider)),
)!;

const shouldSwitchProvider = (providerData: ProviderState) => {
  if (providerData.state === 'error') return true;
  if (providerData.state === 'fetching') return true;
  return (
    providerData.state === 'done' &&
    !providerData.data?.lines &&
    !providerData.data?.lyrics
  );
};

const hasWords = (p: ProviderName) =>
  !!config()?.wordSync &&
  !!lyricsStore.lyrics[p].data?.lines?.some((it) => it.words);

const providerBias = (p: ProviderName) =>
  (lyricsStore.lyrics[p].state === 'done' ? 1 : -1) +
  (lyricsStore.lyrics[p].data?.lines?.length ? 2 : -1) +
  (hasWords(p) ? 4 : 0) +
  (lyricsStore.lyrics[p].data?.lines?.length && p === ProviderNames.YTMusic
    ? 1
    : 0) +
  (lyricsStore.lyrics[p].data?.lyrics ? 1 : -1);

const pickBestProvider = () => {
  const providers = Array.from(shownProviders());
  const preferred = config()?.preferredProvider;
  // A saved provider that was removed since counts as no preference, and
  // lyrics with timed words, when they are asked for, come before one without.
  if (
    preferred &&
    providers.includes(preferred) &&
    (hasWords(preferred) || !providers.some(hasWords))
  ) {
    const data = lyricsStore.lyrics[preferred].data;
    if (Array.isArray(data?.lines) || data?.lyrics) {
      return { provider: preferred, force: true };
    }
  }

  providers.sort((a, b) => providerBias(b) - providerBias(a));

  return { provider: providers[0], force: false };
};

const [hasManuallySwitchedProvider, setHasManuallySwitchedProvider] =
  createSignal(false);

export const LyricsPicker = (props: {
  setStickRef: Setter<HTMLElement | null>;
}) => {
  const [videoId, setVideoId] = createSignal<string | null>(null);
  const [starredProvider, setStarredProvider] =
    createSignal<ProviderName | null>(null);

  createEffect(() => {
    const id = videoId();
    if (id === null) {
      setStarredProvider(null);
      return;
    }

    const key = `ytmd-sl-starred-${id}`;
    const value = localStorage.getItem(key);
    if (!value) {
      setStarredProvider(null);
      return;
    }

    const parseResult = LocalStorageSchema.safeParse(JSON.parse(value));
    if (parseResult.success) {
      setLyricsStore('provider', parseResult.data.provider);
      setStarredProvider(parseResult.data.provider);
    } else {
      setStarredProvider(null);
    }
  });

  const toggleStar = () => {
    const id = videoId();
    if (id === null) return;

    const key = `ytmd-sl-starred-${id}`;

    setStarredProvider((starredProvider) => {
      if (lyricsStore.provider === starredProvider) {
        localStorage.removeItem(key);
        return null;
      }

      const provider = lyricsStore.provider;
      localStorage.setItem(key, JSON.stringify({ provider }));

      return provider;
    });
  };

  const videoDataChangeHandler = (
    name: string,
    { videoId }: PlayerAPIEvents['videodatachange']['value'],
  ) => {
    setVideoId(videoId);

    if (name !== 'dataloaded') return;
    setHasManuallySwitchedProvider(false);
  };

  // prettier-ignore
  {
    onMount(() => _ytAPI?.addEventListener('videodatachange', videoDataChangeHandler));
    onCleanup(() => _ytAPI?.removeEventListener('videodatachange', videoDataChangeHandler));
  }

  createEffect(() => {
    // One that was turned off just now
    if (providerIdx() < 0) setLyricsStore('provider', shownProviders()[0]);
  });

  createEffect(() => {
    if (!hasManuallySwitchedProvider()) {
      const starred = starredProvider();
      if (starred !== null) {
        setLyricsStore('provider', starred);
        return;
      }

      const allProvidersFailed = shownProviders().every((p) =>
        shouldSwitchProvider(lyricsStore.lyrics[p]),
      );
      if (allProvidersFailed) return;

      const { provider, force } = pickBestProvider();
      if (
        force ||
        providerBias(lyricsStore.provider) < providerBias(provider)
      ) {
        setLyricsStore('provider', provider);
      }
    }
  });

  const next = () => {
    setHasManuallySwitchedProvider(true);
    setLyricsStore('provider', (prevProvider) => {
      const idx = shownProviders().indexOf(prevProvider);
      return shownProviders()[(idx + 1) % shownProviders().length];
    });
  };

  const previous = () => {
    setHasManuallySwitchedProvider(true);
    setLyricsStore('provider', (prevProvider) => {
      const idx = shownProviders().indexOf(prevProvider);
      return shownProviders()[
        (idx + shownProviders().length - 1) % shownProviders().length
      ];
    });
  };

  const copy = () => {
    const { data } = currentLyrics();
    const text =
      data?.lines?.map((line) => line.text).join('\n') ?? data?.lyrics;
    if (!text) return;
    navigator.clipboard.writeText(text.trim());
    showToast(t('plugins.synced-lyrics.copied'));
  };
  // Another title or artist than the site's, which can be a video's name
  const searchOther = async () => {
    const info = getSongInfo();
    const text = await askSong(`${info.artist} - ${info.title}`);
    const [artist, ...rest] = text?.split(' - ') ?? [];
    const title = rest.join(' - ').trim();
    if (!artist?.trim() || !title) return;
    searchAs({ ...info, artist: artist.trim(), title });
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else {
      document.querySelector('#synced-lyrics-container')?.requestFullscreen();
    }
  };
  const actions = [
    { icon: IconContentCopy, label: 'copy', run: copy },
    { icon: IconSearch, label: 'search', run: searchOther },
    { icon: IconFullscreen, label: 'fullscreen', run: toggleFullscreen },
  ] as const;

  // A button gets its name from its icon: the button inside mdui-button-icon
  // takes no label from the element around it.
  const starProps = {
    'role': 'img',
    'aria-label': t('plugins.synced-lyrics.menu.preferred-provider.label'),
  };

  return (
    <div class="lyrics-picker" ref={props.setStickRef}>
      <div class="lyrics-picker-left">
        {/* The buttons take the click, so the keyboard works on them too. Each
            arrow is named after the provider it switches to. */}
        <mdui-button-icon onClick={previous}>
          <LitElementWrapper
            elementClass={IconChevronLeft}
            props={{
              'style': { padding: '5px' },
              'role': 'img',
              'aria-label': shownProviders().at(providerIdx() - 1),
            }}
          />
        </mdui-button-icon>
      </div>

      <div class="lyrics-picker-content">
        <div class="lyrics-picker-content-label">
          <Index each={shownProviders()}>
            {(provider) => (
              <div
                class="lyrics-picker-item"
                // Only the provider in view takes focus and clicks.
                inert={provider() !== lyricsStore.provider}
                style={{
                  transform: `translateX(${providerIdx() * -100 - 5}%)`,
                }}
                tabindex="-1"
              >
                <Switch>
                  <Match
                    when={
                      // prettier-ignore
                      currentLyrics().state === 'fetching'
                    }
                  >
                    <tp-yt-paper-spinner-lite
                      active
                      class="loading-indicator style-scope"
                      style={{ padding: '5px', transform: 'scale(0.5)' }}
                      tabindex="-1"
                    />
                  </Match>
                  <Match when={currentLyrics().state === 'error'}>
                    <LitElementWrapper
                      elementClass={IconError}
                      props={{ style: { padding: '5px', scale: '0.8' } }}
                    />
                  </Match>
                  <Match
                    when={
                      currentLyrics().state === 'done' &&
                      (currentLyrics().data?.lines ||
                        currentLyrics().data?.lyrics)
                    }
                  >
                    <LitElementWrapper
                      elementClass={IconCheckCircle}
                      props={{ style: { padding: '5px', scale: '0.8' } }}
                    />
                  </Match>
                  <Match
                    when={
                      currentLyrics().state === 'done' &&
                      !currentLyrics().data?.lines &&
                      !currentLyrics().data?.lyrics
                    }
                  >
                    <LitElementWrapper
                      elementClass={IconWarning}
                      props={{ style: { padding: '5px', scale: '0.8' } }}
                    />
                  </Match>
                </Switch>
                <yt-formatted-string
                  class="description ytmusic-description-shelf-renderer"
                  text={{ runs: [{ text: provider() }] }}
                />
                <mdui-button-icon onClick={toggleStar}>
                  <Show
                    fallback={
                      <LitElementWrapper
                        elementClass={IconStarBorder}
                        props={starProps}
                      />
                    }
                    when={starredProvider() === provider()}
                  >
                    <LitElementWrapper
                      elementClass={IconStar}
                      props={starProps}
                    />
                  </Show>
                </mdui-button-icon>
              </div>
            )}
          </Index>
        </div>

        {/* The arrows do the same for the keyboard and screen readers. */}
        <ul aria-hidden="true" class="lyrics-picker-content-dots">
          <For each={shownProviders()}>
            {(_, idx) => (
              <li
                class="lyrics-picker-dot"
                onClick={() => {
                  setHasManuallySwitchedProvider(true);
                  setLyricsStore('provider', shownProviders()[idx()]);
                }}
                style={{
                  background: idx() === providerIdx() ? 'white' : 'black',
                }}
              />
            )}
          </For>
        </ul>
      </div>

      <div class="lyrics-picker-left">
        <mdui-button-icon onClick={next}>
          <LitElementWrapper
            elementClass={IconChevronRight}
            props={{
              'style': { padding: '5px' },
              'role': 'img',
              'aria-label':
                shownProviders()[(providerIdx() + 1) % shownProviders().length],
            }}
          />
        </mdui-button-icon>
      </div>
      <div class="lyrics-picker-actions">
        <For each={actions}>
          {({ icon, label, run }) => (
            <mdui-button-icon onClick={run}>
              <LitElementWrapper
                elementClass={icon}
                props={{
                  'role': 'img',
                  'aria-label': t(`plugins.synced-lyrics.actions.${label}`),
                }}
              />
            </mdui-button-icon>
          )}
        </For>
      </div>
    </div>
  );
};
