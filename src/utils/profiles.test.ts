import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import {
  isNamedProfile,
  profilesAt,
  profileRestartArgs,
  usesProfiles,
} from './profiles';

test('restart and guest switches keep the profile but not the request to show it', () => {
  expect(
    profileRestartArgs([
      '--user-data-dir=/profile',
      '--rien-open-profile',
      '--rien-guest=/account',
    ]),
  ).toEqual(['--user-data-dir=/profile', '--rien-guest=/account']);
});

const setup = () => {
  const root = test.info().outputPath('primary');
  mkdirSync(root);
  writeFileSync(
    join(root, 'config.json'),
    JSON.stringify({
      options: {
        proxy: 'http://example.invalid:8000',
        proxyExits: ['http://example.invalid:8001'],
      },
      plugins: { 'api-server': { enabled: true } },
    }),
  );
  writeFileSync(join(root, 'Cookies'), 'private');
  return { root, store: profilesAt(root, 'Default') };
};

test('a profile is private, starts clean and can open its siblings after a rename', async () => {
  const { root, store } = setup();
  expect(usesProfiles(root)).toBe(false);
  expect(store.rename('Home')).toBeNull();
  const work = store.create(' Work ', 'socks5://example.invalid:1080');
  if (!work.id) throw new Error('Missing work profile');
  const dir = store.target(work.id)!;
  expect(isNamedProfile(dir)).toBe(true);
  expect(usesProfiles(root)).toBe(true);
  expect(readdirSync(dir).sort()).toEqual(['config.json', 'rien-profile-name']);
  expect(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'))).toEqual({
    options: expect.objectContaining({
      proxy: 'socks5://example.invalid:1080',
      appVisible: true,
      tray: false,
      proxyExits: [],
    }),
  });
  if (process.platform !== 'win32') {
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(join(dir, 'config.json')).mode & 0o777).toBe(0o600);
  }
  const other = profilesAt(dir, 'Default');
  expect(other.target('default')).toBe(root);
  expect(other.target(work.id)).toBeUndefined();
  expect(other.rename('Studio')).toBeNull();
  expect(await store.listWithRoutes()).toEqual([
    { id: 'default', name: 'Home', current: true, route: 'exits' },
    { id: work.id, name: 'Studio', current: false, route: 'proxy-on' },
  ]);
  const plain = other.create('Other', '');
  expect(plain.id).toBeTruthy();
  expect(
    JSON.parse(
      readFileSync(join(store.target(plain.id)!, 'config.json'), 'utf8'),
    ),
  ).toMatchObject({ options: { proxy: '', appVisible: true } });
  expect(store.target(work.id)).toBe(dir);
  expect(readFileSync(join(root, 'Cookies'), 'utf8')).toBe('private');
});

test('rejects duplicate labels, broken proxy settings and invalid profile targets', async () => {
  const { store } = setup();
  for (const name of [null, ' ', 'x'.repeat(49), 'one\ntwo'])
    expect(store.create(name, '')).toEqual({ error: 'invalid-name' });
  expect(store.create(' default ', '')).toEqual({ error: 'duplicate' });
  for (const address of [
    [],
    'ftp://host:555',
    'http://host:0',
    'socks5://host',
    'http://host:12/invalid',
    'malformed',
  ]) {
    expect(store.create('New', address)).toEqual({ error: 'invalid-proxy' });
  }
  expect(await store.listWithRoutes()).toHaveLength(1);
  const added = store.create('../One', '');
  expect(store.rename('../one')).toBe('duplicate');
  const child = store.target(added.id)!;
  expect(child).not.toContain('One');
  expect(store.target('../One')).toBeUndefined();
  expect((await store.listWithRoutes())[1].route).toBe('system');
  unlinkSync(join(child, 'config.json'));
  expect(store.target(added.id)).toBeUndefined();
});

test('a stopped writer does not reserve a profile name forever', () => {
  const { root, store } = setup();
  const hash = createHash('sha256').update('studio').digest('hex');
  const lock = join(root, `.rien-profile-${hash}.new`);
  mkdirSync(lock);
  const ticket = join(lock, '12345678-1234-1234-1234-123456789012');
  writeFileSync(ticket, 'Studio');
  expect(store.create('studio', '')).toEqual({ error: 'duplicate' });
  const expired = new Date(Date.now() - 60_000);
  utimesSync(ticket, expired, expired);
  expect(store.create('Studio', '').id).toBeTruthy();
  expect(store.rename('studio')).toBe('duplicate');
});

test('the manager ignores directory links', async () => {
  test.skip(process.platform === 'win32');
  const { root, store } = setup();
  const one = store.create('One', '');
  const target = store.target(one.id)!;
  const other = '12345678-1234-1234-1234-123456789012';
  symlinkSync(target, join(root, 'rien-profiles', other));
  expect(store.target(other)).toBeUndefined();
  expect(await store.listWithRoutes()).toHaveLength(2);
});
