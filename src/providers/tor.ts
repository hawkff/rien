// Tor, run by Rien with a folder of its own. It keeps connections with
// different logins on different circuits, so each login is an exit of its own.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import net, { type AddressInfo } from 'node:net';
import path from 'node:path';

import { app } from 'electron';

import * as config from '@/config';
import { LoggerPrefix } from '@/utils';

const places = () => [
  config.get('options.torPath') ?? '',
  '/opt/homebrew/bin/tor',
  '/usr/local/bin/tor',
  '/usr/bin/tor',
  '/usr/sbin/tor',
  '/Applications/Tor Browser.app/Contents/MacOS/Tor/tor',
  ...(process.env.PATH ?? '')
    .split(path.delimiter)
    .filter((folder) => path.isAbsolute(folder))
    .map((folder) => path.join(folder, 'tor')),
];
/** The Tor that is installed: Homebrew's, the system's, Tor Browser's, one on PATH or the one chosen */
export const findTor = () => places().find((place) => existsSync(place));

/** Whether a file is Tor's program */
export const isTor = (file: string) =>
  spawnSync(file, ['--version'], {
    encoding: 'utf8',
    timeout: 5000,
  }).stdout?.startsWith('Tor version') ?? false;

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = net.createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

let port: number | undefined;
let ready = false;
let starting: Promise<void> | undefined;
let stop: (() => void) | undefined;

/** Whether Tor has a way into its network, which takes seconds after a start */
export const torReady = () => ready;

const launch = async () => {
  const binary = findTor();
  if (!binary) throw new Error('Tor is not installed');
  const folder = path.join(app.getPath('userData'), 'tor');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const socks = await freePort();
  const tor = spawn(
    binary,
    [
      // Not the settings of a Tor that the computer runs for itself
      ...['-f', path.join(folder, 'none'), '--ignore-missing-torrc'],
      ...['--defaults-torrc', path.join(folder, 'none')],
      ...['--DataDirectory', folder],
      // The site takes most exits' IPv6 addresses for another country's
      ...['--SocksPort', `127.0.0.1:${socks} NoIPv6Traffic`],
      // A song's stream is tied to its exit: keep circuits for an hour
      ...['--MaxCircuitDirtiness', '3600'],
      // Tor ends when Rien does, also after a crash
      ...['--__OwningControllerProcess', String(process.pid)],
      ...['--Log', 'notice stdout'],
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const forget = () => {
    if (stop !== end) return;
    stop = undefined;
    port = undefined;
    ready = false;
    starting = undefined;
  };
  const end = () => {
    forget();
    tor.kill();
  };
  stop = end;
  tor.stdout.on('data', (text: Buffer) => {
    if (stop !== end || !text.includes('Bootstrapped 100%')) return;
    ready = true;
    console.log(LoggerPrefix, 'Tor is connected');
  });
  tor.once('error', (error) => console.error(LoggerPrefix, 'Tor:', error));
  // Not `exit`, which a failed start doesn't send
  tor.once('close', forget);
  port = socks;
};

export const startTor = () => {
  starting ??= launch().catch((error: unknown) => {
    starting = undefined;
    throw error;
  });
  return starting;
};
export const stopTor = () => stop?.();
app.on('will-quit', stopTor);

const run = randomBytes(4).toString('hex');
const exits = Array.from({ length: 20 }, (_, at) => `rien-${run}-${at}`);
/** Tor's circuits as exits, once it runs */
export const torExits = () =>
  port ? exits.map((login) => `socks5://${login}:x@127.0.0.1:${port}`) : [];
