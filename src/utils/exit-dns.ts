// Looks up IPv4 addresses through a proxy exit. Some exits prefer IPv6 and have
// an IPv6 address that the music site places in a country without the service,
// while their IPv4 address gets in. An exit that is given an address instead of
// a name has no choice, and the lookup leaves this computer only through it.
import net from 'node:net';
import tls from 'node:tls';

import { throughProxy } from './socks-relay';

import type { Duplex } from 'node:stream';

type Answer = { id: number; address?: string; ttl: number };

/** A question for a name's IPv4 addresses, as DNS over TCP sends it */
export const dnsQuestion = (id: number, host: string) => {
  const name = host
    .split('.')
    .map((label) => Buffer.from([label.length, ...Buffer.from(label)]));
  const question = Buffer.concat([
    Buffer.from([id >> 8, id & 255, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]),
    ...name,
    Buffer.from([0, 0, 1, 0, 1]),
  ]);
  return Buffer.concat([
    Buffer.from([question.length >> 8, question.length & 255]),
    question,
  ]);
};

/** The first IPv4 address in an answer, without its length in front */
export const dnsAnswer = (data: Buffer): Answer => {
  const skipName = (at: number) => {
    while (data[at] > 0) {
      if (data[at] >= 0xc0) return at + 2;
      at += data[at] + 1;
    }
    return at + 1;
  };
  let at = skipName(12) + 4;
  for (let left = data.readUInt16BE(6); left > 0; left--) {
    at = skipName(at);
    const length = data.readUInt16BE(at + 8);
    if (data.readUInt16BE(at) === 1 && length === 4) {
      return {
        id: data.readUInt16BE(0),
        address: [...data.subarray(at + 10, at + 14)].join('.'),
        ttl: data.readUInt32BE(at + 4),
      };
    }
    at += 10 + length;
  }
  return { id: data.readUInt16BE(0), ttl: 60 };
};

/**
 * Gives a name's IPv4 address, or the name itself when there is none or no
 * answer comes. Keeps one connection for all questions.
 */
export const ipv4Lookup = (connect: () => Promise<Duplex>, wait = 3000) => {
  const known = new Map<string, { address: Promise<string>; until: number }>();
  const asked = new Map<
    number,
    {
      over: Promise<Duplex>;
      resolve: (answer: Answer) => void;
      reject: (error: Error) => void;
    }
  >();
  let link: Promise<Duplex> | undefined;
  let lastId = 0;
  // After a failure names go to the exit as they are for a while
  let brokenUntil = 0;

  const open = () => {
    const opened: Promise<Duplex> = connect().then((stream) => {
      const drop = () => {
        if (link === opened) link = undefined;
        // Only this connection's questions: a new one may be open already
        for (const { over, reject } of asked.values()) {
          if (over === opened) reject(new Error('Closed'));
        }
      };
      let rest = Buffer.alloc(0);
      stream.on('data', (chunk: Buffer) => {
        rest = Buffer.concat([rest, chunk]);
        while (rest.length >= 2 && rest.length >= 2 + rest.readUInt16BE(0)) {
          const end = 2 + rest.readUInt16BE(0);
          try {
            const answer = dnsAnswer(rest.subarray(2, end));
            asked.get(answer.id)?.resolve(answer);
          } catch {
            stream.destroy();
            return;
          }
          rest = rest.subarray(end);
        }
      });
      stream.on('error', drop);
      stream.on('close', drop);
      return stream;
    });
    return opened;
  };

  const ask = (host: string) =>
    new Promise<Answer>((resolve, reject) => {
      const id = (lastId = (lastId + 1) % 65_536);
      const fail = (error: Error) => {
        clearTimeout(timer);
        asked.delete(id);
        reject(error);
      };
      const timer = setTimeout(() => {
        // The next question gets a connection of its own
        const silent = link;
        link = undefined;
        silent?.then(
          (stream) => stream.destroy(),
          () => {},
        );
        fail(new Error('No answer'));
      }, wait);
      const over = (link ??= open());
      asked.set(id, {
        over,
        resolve: (answer) => {
          clearTimeout(timer);
          asked.delete(id);
          resolve(answer);
        },
        reject: fail,
      });
      over.then(
        (stream) => stream.write(dnsQuestion(id, host)),
        (error: Error) => {
          if (link === over) link = undefined;
          fail(error);
        },
      );
    });

  return async (host: string) => {
    if (net.isIP(host) || !host.includes('.')) return host;
    const now = Date.now();
    const found = known.get(host);
    if (found && found.until > now) return found.address;
    if (brokenUntil > now) return host;
    const entry = {
      until: now + 60_000,
      // A second try: the server closes a connection that was idle
      address: ask(host)
        .catch(() => ask(host))
        .then(
          ({ address, ttl }) => {
            entry.until = Date.now() + Math.max(ttl, 30) * 1000;
            return address ?? host;
          },
          () => {
            brokenUntil = Date.now() + 60_000;
            known.delete(host);
            return host;
          },
        ),
    };
    known.set(host, entry);
    return entry.address;
  };
};

/** The lookup for an exit: Quad9 over TLS, through the exit itself */
export const exitLookup = (exit: string) =>
  ipv4Lookup(async () => {
    const tunnel = await throughProxy(exit, '9.9.9.9', 853, 5000);
    return new Promise((resolve, reject) => {
      const secure = tls.connect(
        { socket: tunnel, servername: 'dns.quad9.net' },
        () => {
          clearTimeout(timer);
          resolve(secure);
        },
      );
      const fail = (error: Error) => {
        clearTimeout(timer);
        tunnel.destroy();
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error('No handshake')), 5000);
      secure.once('error', fail);
    });
  });
