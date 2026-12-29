import { randomUUID } from 'node:crypto';
import {
  type FileHandle,
  lstat,
  open,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';

import { Mutex } from 'async-mutex';

import { type History, historySchema } from './often';

// Don't leave a partial download that the next play would treat as someone else's.
export const writeNew = async (
  path: string,
  write: (file: FileHandle) => Promise<void>,
) => {
  const file = await open(path, 'wx');
  try {
    await write(file);
  } catch (error) {
    const original = await file.stat();
    const current = await lstat(path).catch(() => undefined);
    if (current?.dev === original.dev && current.ino === original.ino)
      await rm(path);
    throw error;
  } finally {
    await file.close();
  }
};

export const historyStore = (file: string) => {
  const lock = new Mutex();
  let saved: History | undefined;
  const load = async (): Promise<History> => {
    if (saved) return saved;
    try {
      saved = historySchema.parse(JSON.parse(await readFile(file, 'utf8')));
      return saved;
    } catch (error) {
      // Never replace an unreadable history (and its pins) with a new one.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw error;
    }
  };

  const update = (
    change: (history: History) => History | Promise<History>,
    mode?: 'files-changed',
  ) =>
    lock.runExclusive(async () => {
      const history = await load();
      const next = await change(history);
      if (next === history) return history;
      const temp = `${file}.${randomUUID()}.new`;
      try {
        await writeFile(temp, JSON.stringify(next), {
          mode: 0o600,
          flag: 'wx',
        });
        await rename(temp, file);
      } catch (error) {
        // A completed download or a move to the trash cannot be rolled back.
        // Include it in the next save, but never keep a failed pin change.
        if (mode === 'files-changed') saved = next;
        await rm(temp, { force: true });
        throw error;
      }
      saved = next;
      return next;
    });

  const setPinned = (id: string, expectedFile: string, pinned: boolean) =>
    update((history) => {
      const song = history[id];
      if (!song?.file || song.file !== expectedFile) {
        throw new Error('The downloaded song has changed');
      }
      return { ...history, [id]: { ...song, pinned } };
    });

  return { read: () => lock.runExclusive(load), update, setPinned };
};
