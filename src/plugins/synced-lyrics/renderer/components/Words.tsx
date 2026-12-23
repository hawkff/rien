import { createEffect, For, onCleanup } from 'solid-js';

import { config } from '../signals';

import type { TimedWord } from '../../types';

interface WordsProps {
  words: TimedWord[];
  current: boolean;
  class?: string;
  convert: (text: string) => string;
}

/** Words that light up as they are sung, drawn once per frame */
export const Words = (props: WordsProps) => {
  const elements: HTMLElement[] = [];

  createEffect(() => {
    const { words } = props;
    if (!props.current) return;
    const offset = config()?.offsetMs ?? 0;
    const video = document.querySelector('video');
    if (!video) return;
    let frame = 0;
    const draw = () => {
      const now = video.currentTime * 1000 + offset;
      words.forEach(({ timeInMs, duration }, index) => {
        const sung = Math.min(
          Math.max((now - timeInMs) / Math.max(duration, 1), 0),
          1,
        );
        const value = `${Math.round(sung * 100)}%`;
        const element = elements[index];
        if (element && element.dataset.sung !== value) {
          element.dataset.sung = value;
          element.style.setProperty('--sung', value);
          element.classList.toggle('sung', sung > 0);
          element.classList.toggle('done', sung === 1);
        }
      });
    };
    const loop = () => {
      draw();
      frame = video.paused ? 0 : requestAnimationFrame(loop);
    };
    const wake = () => {
      cancelAnimationFrame(frame);
      loop();
    };
    video.addEventListener('playing', wake);
    video.addEventListener('seeked', wake);
    loop();
    onCleanup(() => {
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', wake);
      video.removeEventListener('seeked', wake);
      // The list keeps lines for later: they start dark again
      for (const element of elements) {
        delete element.dataset.sung;
        element.style.removeProperty('--sung');
        element.classList.remove('sung', 'done');
      }
    });
  });

  return (
    <span
      class={`timed-words ${props.class ?? ''}`}
      data-effect={config()?.wordEffect}
    >
      <For each={props.words}>
        {(word, index) => (
          <span
            class="timed-word"
            ref={(element) => {
              elements[index()] = element;
            }}
          >
            {props.convert(word.text)}
          </span>
        )}
      </For>
    </span>
  );
};
