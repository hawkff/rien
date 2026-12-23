import { createEffect, createSignal, runWithOwner } from 'solid-js';

import { translateInMain } from '.';
import { reactiveOwner } from './reactive-root';
import { config, isVisible } from './signals';
import { currentLyrics } from './store';

const [translations, setTranslations] = createSignal(new Map<string, string>());
/** The line in the listener's language, once it is there */
export const translationOf = (line: string) => translations().get(line.trim());

const known = new Map<string, Promise<Map<string, string>>>();

export const setupTranslation = () =>
  runWithOwner(reactiveOwner, () => {
    createEffect(() => {
      const to = config()?.translateTo;
      const data = currentLyrics().data;
      setTranslations(new Map<string, string>());
      // Only what is looked at goes out
      if (!to || !data || !isVisible()) return;
      const lines = [
        ...new Set(
          (
            data.lines?.map(({ text }) => text) ??
            data.lyrics?.split('\n') ??
            []
          )
            .map((line) => line.trim())
            .filter(Boolean),
        ),
      ];
      if (!lines.length) return;
      const key = `${to}\n${lines.join('\n')}`;
      let asked = known.get(key);
      if (!asked) {
        asked = translateInMain(lines, to).then(
          (translated) =>
            new Map(
              translated
                ?.map((line, index): [string, string] => [lines[index], line])
                // Names and "oh" stay as they are
                .filter(([line, other]) => line !== other.trim()),
            ),
        );
        known.set(key, asked);
        if (known.size > 50) known.delete(known.keys().next().value!);
      }
      asked.then(
        (found) => {
          if (currentLyrics().data === data && config()?.translateTo === to) {
            setTranslations(found);
          }
        },
        (error: unknown) => {
          known.delete(key);
          console.warn('Could not translate the lyrics:', error);
        },
      );
    });
  });
