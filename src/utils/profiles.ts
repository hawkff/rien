import { createHash, randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { readFile, lstat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { defaultConfig } from '@/config/defaults';

import { activeExits, exitAddress } from './proxy-exits';

export const openProfileSwitch = 'rien-open-profile';

// Only an explicit Open should override starting hidden in the tray.
export const profileRestartArgs = (args?: string[]) => {
  const flag = `--${openProfileSwitch}`;
  const current = args ?? process.argv.slice(1);
  return current.includes(flag)
    ? current.filter((value) => value !== flag)
    : args;
};

const folder = 'rien-profiles';
const marker = 'rien-profile-name';
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const privateFile = { mode: 0o600, flag: 'wx' } as const;
const reservationMs = 10_000;

export const isNamedProfile = (dir: string) =>
  basename(dirname(dir)) === folder && idPattern.test(basename(dir));

export const usesProfiles = (dir: string) =>
  isNamedProfile(dir) ||
  !!lstatSync(join(dir, folder), { throwIfNoEntry: false })?.isDirectory();

const nameOf = (value: unknown) => {
  if (typeof value !== 'string') return '';
  const name = value.trim().normalize('NFC');
  return name.length <= 48 && !/[\p{Cc}\p{Cf}]/u.test(name) ? name : '';
};

export const profileName = (dir: string) => {
  try {
    const file = join(dir, marker);
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile())
      return nameOf(readFileSync(file, 'utf8'));
  } catch {
    // A missing label must not block startup of the original profile.
  }
  return '';
};

// Only the saved routing mode leaves the main process, never an address or login.
const routeOf = async (dir: string) => {
  const file = join(dir, 'config.json');
  try {
    if (!(await lstat(file)).isFile()) return 'unavailable';
    const { options } = JSON.parse(await readFile(file, 'utf8')) as {
      options?: Partial<typeof defaultConfig.options>;
    };
    if (options?.tor) return 'tor';
    if (options?.proxyOff) return 'system';
    if (activeExits(options?.proxyExits ?? []).length) return 'exits';
    return options?.proxy ? 'proxy-on' : 'system';
  } catch {
    return 'unavailable';
  }
};

// Another process may have claimed this name since the marker moved.
const removeEmpty = (dir: string) => {
  try {
    rmdirSync(dir);
  } catch {
    // Never remove a nonempty reservation.
  }
};

export const profilesAt = (current: string, defaultName: string) => {
  const root = isNamedProfile(current) ? dirname(dirname(current)) : current;
  const profiles = join(root, folder);
  const directory = (id: string) =>
    id === 'default' ? root : join(profiles, id);
  const list = () => {
    const entries = [
      {
        id: 'default',
        name: profileName(root) || defaultName,
        current: root === current,
      },
    ];
    if (!lstatSync(profiles, { throwIfNoEntry: false })?.isDirectory())
      return entries;
    for (const entry of readdirSync(profiles, { withFileTypes: true })) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      const dir = directory(entry.name);
      const name = profileName(dir);
      if (name)
        entries.push({ id: entry.name, name, current: dir === current });
    }
    return entries;
  };
  // Publish a nonempty directory atomically. Only the unique ticket can
  // publish the name, so a writer that outlives its lease cannot overwrite it.
  const saveName = (dir: string, name: string, createDir?: () => void) => {
    const key = name.toLowerCase();
    const hash = createHash('sha256').update(key).digest('hex');
    const lock = join(root, `.rien-profile-${hash}.new`);
    if (lstatSync(lock, { throwIfNoEntry: false })?.isDirectory()) {
      let owner;
      try {
        [owner] = readdirSync(lock);
      } catch (error) {
        // A concurrent writer may already have published and removed its lock.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      if (owner) {
        const stale = join(lock, owner);
        const info = lstatSync(stale, { throwIfNoEntry: false });
        if (info) {
          if (
            !idPattern.test(owner) ||
            !info.isFile() ||
            Date.now() - info.mtimeMs < reservationMs
          )
            return 'duplicate';
          rmSync(stale, { force: true });
        }
      }
      removeEmpty(lock);
    }
    const staging = mkdtempSync(join(root, '.rien-name-'));
    const ticket = randomUUID();
    try {
      writeFileSync(join(staging, ticket), name, privateFile);
      renameSync(staging, lock);
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOTEMPTY' || code === 'EEXIST') return 'duplicate';
      throw error;
    }
    const temp = join(lock, ticket);
    try {
      if (
        list().some(
          (entry) =>
            dir !== directory(entry.id) && entry.name.toLowerCase() === key,
        )
      )
        return 'duplicate';
      createDir?.();
      renameSync(temp, join(dir, marker));
      return null;
    } finally {
      rmSync(temp, { force: true });
      removeEmpty(lock);
    }
  };

  // A label never becomes part of a path. Only IDs in the current list can
  // open a profile. Never recreate a missing config with a direct connection.
  const target = (id: unknown) => {
    const found = list().find((entry) => entry.id === id && !entry.current);
    if (!found) return;
    const dir = directory(found.id);
    return lstatSync(join(dir, 'config.json'), {
      throwIfNoEntry: false,
    })?.isFile()
      ? dir
      : undefined;
  };

  const create = (value: unknown, address: unknown) => {
    const name = nameOf(value);
    if (!name) return { error: 'invalid-name' } as const;
    if (typeof address !== 'string') return { error: 'invalid-proxy' } as const;
    const raw = address.trim();
    const proxy = raw ? exitAddress(raw) : '';
    if (
      proxy === undefined ||
      (raw &&
        (!/^[a-z0-9]+:\/\//i.test(raw) ||
          /\s/.test(raw) ||
          URL.parse(proxy)?.port === '0'))
    )
      return { error: 'invalid-proxy' } as const;

    const id = randomUUID();
    const dir = directory(id);
    let created = false;
    try {
      const error = saveName(dir, name, () => {
        mkdirSync(profiles, { recursive: true, mode: 0o700 });
        if (!lstatSync(profiles).isDirectory())
          throw new Error('Invalid profiles folder');
        mkdirSync(dir, { mode: 0o700 });
        created = true;
        // The name marker only becomes visible once the proxy is in place.
        writeFileSync(
          join(dir, 'config.json'),
          JSON.stringify({ options: { ...defaultConfig.options, proxy } }),
          privateFile,
        );
      });
      return error ? { error } : { id };
    } catch (error) {
      if (created) rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  };

  const rename = (value: unknown) => {
    const name = nameOf(value);
    if (!name) return 'invalid-name';
    return saveName(current, name);
  };
  const listWithRoutes = () =>
    Promise.all(
      list().map(async (item) => ({
        ...item,
        route: await routeOf(directory(item.id)),
      })),
    );
  return { listWithRoutes, create, rename, target };
};
