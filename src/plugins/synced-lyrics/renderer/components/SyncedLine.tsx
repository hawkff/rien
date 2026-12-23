import { createEffect, For, Show, createSignal, createMemo } from 'solid-js';
import { type VirtualizerHandle } from 'virtua/solid';

import { type LineLyrics } from '@/plugins/synced-lyrics/types';

import { Words } from './Words';

import { _ytAPI } from '..';
import { config, currentTime } from '../signals';
import { translationOf } from '../translation';
import {
  canonicalize,
  convertChineseCharacter,
  romanize,
  simplifyUnicode,
} from '../utils';

interface SyncedLineProps {
  scroller: VirtualizerHandle;
  index: number;

  line: LineLyrics;
  status: 'upcoming' | 'current' | 'previous';
}

// The list's clock runs ahead of the song by the listener's timing
const seekTo = ({ timeInMs }: LineLyrics) =>
  _ytAPI?.seekTo(Math.max(timeInMs + 10 - (config()?.offsetMs ?? 0), 0) / 1000);

const EmptyLine = (props: SyncedLineProps) => {
  const states = createMemo(() => {
    const defaultText = config()?.defaultTextString ?? '';
    return Array.isArray(defaultText) ? defaultText : [defaultText];
  });

  const index = createMemo(() => {
    const progress = currentTime() - props.line.timeInMs;
    const total = props.line.duration;

    const percentage = Math.min(1, progress / total);
    return Math.max(0, Math.floor((states().length - 1) * percentage));
  });

  return (
    <div
      class={`synced-line ${props.status}`}
      onClick={() => {
        seekTo(props.line);
      }}
    >
      <div class="description ytmusic-description-shelf-renderer" dir="auto">
        <yt-formatted-string
          text={{
            runs: [
              {
                text: config()?.showTimeCodes ? `[${props.line.time}] ` : '',
              },
            ],
          }}
        />

        <div class="text-lyrics">
          <span>
            <span>
              <Show
                fallback={
                  <yt-formatted-string
                    text={{ runs: [{ text: states()[0] }] }}
                  />
                }
                when={states().length > 1}
              >
                <yt-formatted-string
                  text={{
                    runs: [
                      {
                        text: states().at(
                          props.status === 'current' ? index() : -1,
                        )!,
                      },
                    ],
                  }}
                />
              </Show>
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};

export const SyncedLine = (props: SyncedLineProps) => {
  const convert = (line: string) => {
    const mode = config()?.convertChineseCharacter;
    return mode && mode !== 'disabled'
      ? convertChineseCharacter(line, mode)
      : line;
  };
  const text = createMemo(() => convert(props.line.text).trim());
  const words = () => (config()?.wordSync ? props.line.words : undefined);

  const [romanization, setRomanization] = createSignal('');
  createEffect(() => {
    const input = canonicalize(text());
    if (!config()?.romanization) return;

    romanize(input).then((result) => {
      setRomanization(canonicalize(result));
    });
  });

  return (
    <Show fallback={<EmptyLine {...props} />} when={text()}>
      <div
        class={`synced-line ${props.status}`}
        classList={{ 'second-voice': props.line.second }}
        onClick={() => {
          seekTo(props.line);
        }}
      >
        <div class="description ytmusic-description-shelf-renderer" dir="auto">
          <yt-formatted-string
            text={{
              runs: [
                {
                  text: config()?.showTimeCodes ? `[${props.line.time}] ` : '',
                },
              ],
            }}
          />

          <div
            class="text-lyrics"
            ref={(div: HTMLDivElement) => {
              // TODO: Investigate the animation, even though the duration is properly set, all lines have the same animation duration
              div.style.setProperty(
                '--lyrics-duration',
                `${props.line.duration / 1000}s`,
                'important',
              );
            }}
            style={{ 'display': 'flex', 'flex-direction': 'column' }}
          >
            <Show
              fallback={
                <span>
                  <For each={text().split(' ')}>
                    {(word, index) => {
                      return (
                        <span
                          style={{
                            'transition-delay': `${index() * 0.05}s`,
                            'animation-delay': `${index() * 0.05}s`,
                          }}
                        >
                          <yt-formatted-string
                            text={{
                              runs: [{ text: `${word} ` }],
                            }}
                          />
                        </span>
                      );
                    }}
                  </For>
                </span>
              }
              when={words()}
            >
              {(timed) => (
                <Words
                  convert={convert}
                  current={props.status === 'current'}
                  words={timed()}
                />
              )}
            </Show>
            <Show when={config()?.wordSync && props.line.background}>
              {(timed) => (
                <Words
                  class="background-voice"
                  convert={convert}
                  current={props.status === 'current'}
                  words={timed()}
                />
              )}
            </Show>

            <Show
              when={
                config()?.romanization &&
                simplifyUnicode(text()) !== simplifyUnicode(romanization())
              }
            >
              <span class="romaji">
                <For each={romanization().split(' ')}>
                  {(word, index) => {
                    return (
                      <span
                        style={{
                          'transition-delay': `${index() * 0.05}s`,
                          'animation-delay': `${index() * 0.05}s`,
                        }}
                      >
                        <yt-formatted-string
                          text={{
                            runs: [{ text: `${word} ` }],
                          }}
                        />
                      </span>
                    );
                  }}
                </For>
              </span>
            </Show>
            <Show when={translationOf(props.line.text)}>
              {(translated) => <span class="translation">{translated()}</span>}
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
};
