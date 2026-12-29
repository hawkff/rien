import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { test, expect } from '@playwright/test';

import { historyStore, writeNew } from './history';
import { withPlay } from './often';

test('pin changes survive concurrent plays and downloads', async () => {
  const file = test.info().outputPath('often-played.json');
  const a = { title: 'A', file: 'a.mp3', plays: [1] };
  const b = { title: 'B', plays: [2] };
  await writeFile(file, JSON.stringify({ a, b }));
  const history = historyStore(file);
  await Promise.all([
    history.update((songs) => withPlay(songs, 'a', 'A', 3)),
    history.setPinned('a', 'a.mp3', true),
    history.update((songs) => ({
      ...songs,
      b: { ...songs.b, file: 'b.mp3' },
    })),
  ]);
  const reopened = historyStore(file);
  expect(await reopened.read()).toEqual({
    a: { ...a, plays: [1, 3], pinned: true },
    b: { ...b, file: 'b.mp3' },
  });
  await expect(reopened.setPinned('a', 'other.mp3', false)).rejects.toThrow();
  expect((await reopened.read()).a.pinned).toBe(true);
  await reopened.setPinned('a', 'a.mp3', false);
  expect((await historyStore(file).read()).a.pinned).toBe(false);
});

test('the next save keeps completed files but not failed pin changes', async () => {
  const dir = test.info().outputPath('history');
  const path = join(dir, 'often-played.json');
  const history = historyStore(path);
  const a = { title: 'A', file: 'a.mp3', plays: [1] };
  await expect(
    history.update(() => ({ a }), 'files-changed'),
  ).rejects.toThrow();
  await expect(history.setPinned('a', 'a.mp3', true)).rejects.toThrow();
  await mkdir(dir);
  await history.update((songs) => withPlay(songs, 'b', 'B', 2));
  expect((await historyStore(path).read()).a).toEqual(a);
});

test('a failed write removes only the file it created', async () => {
  const path = test.info().outputPath('test.mp3');
  await expect(
    writeNew(path, async (file) => {
      await file.writeFile('partial');
      throw new Error('disk full');
    }),
  ).rejects.toThrow('disk full');
  await writeNew(path, (file) => file.writeFile('complete'));
  await expect(
    writeNew(path, (file) => file.writeFile('other')),
  ).rejects.toMatchObject({ code: 'EEXIST' });
  expect(await readFile(path, 'utf8')).toBe('complete');
});

test('a play never overwrites a damaged history', async () => {
  const file = test.info().outputPath('often-played.json');
  for (const damaged of ['{', '{"a":{"pinned":true}}']) {
    await writeFile(file, damaged);
    const history = historyStore(file);
    await expect(
      history.update((songs) => withPlay(songs, 'b', 'B', 1)),
    ).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(damaged);
  }
});
