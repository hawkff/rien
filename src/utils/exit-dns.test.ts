import { Duplex } from 'node:stream';

import { test, expect } from '@playwright/test';

import { dnsAnswer, dnsQuestion, ipv4Lookup } from './exit-dns';

// An answer to `question`: a CNAME first, then the address
const answerTo = (question: Buffer, address?: string) => {
  const body = question.subarray(2);
  const alias = Buffer.from([
    0xc0, 12, 0, 5, 0, 1, 0, 0, 0, 60, 0, 2, 0xc0, 12,
  ]);
  const record = Buffer.from([
    ...[0xc0, 12, 0, 1, 0, 1, 0, 0, 1, 44, 0, 4],
    ...(address ?? '0.0.0.0').split('.').map(Number),
  ]);
  const data = Buffer.concat([body, alias, ...(address ? [record] : [])]);
  data.writeUInt16BE(address ? 2 : 1, 6);
  return data;
};
const framed = (data: Buffer) =>
  Buffer.concat([Buffer.from([data.length >> 8, data.length & 255]), data]);

// A DNS server that `handle` answers for
const server = (handle: (question: Buffer, stream: Duplex) => void) => {
  const stream: Duplex = new Duplex({
    read() {},
    write(chunk: Buffer, _, done) {
      handle(chunk, stream);
      done();
    },
  });
  return stream;
};

test('an answer gives the first IPv4 address and how long it holds', () => {
  const question = dnsQuestion(258, 'music.example.com');
  expect(dnsAnswer(answerTo(question, '142.250.1.4'))).toEqual({
    id: 258,
    address: '142.250.1.4',
    ttl: 300,
  });
  expect(dnsAnswer(answerTo(question)).address).toBeUndefined();
});

test('names become addresses over one connection, each asked once', async () => {
  let links = 0;
  let questions = 0;
  const lookup = ipv4Lookup(() => {
    links++;
    return Promise.resolve(
      server((question, stream) => {
        questions++;
        const answer = framed(answerTo(question, `10.0.0.${question[3]}`));
        // In two pieces, as TCP may cut it
        stream.push(answer.subarray(0, 5));
        stream.push(answer.subarray(5));
      }),
    );
  });
  expect(
    await Promise.all(['a.example', 'b.example', 'a.example'].map(lookup)),
  ).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.1']);
  expect(await lookup('a.example')).toBe('10.0.0.1');
  expect(await lookup('1.2.3.4')).toBe('1.2.3.4');
  expect([links, questions]).toEqual([1, 2]);
});

test('a closed connection is opened again, and no answer leaves the name', async () => {
  let links = 0;
  const closing = ipv4Lookup(() => {
    links++;
    const first = links === 1;
    return Promise.resolve(
      server((question, stream) => {
        if (first) stream.destroy();
        else stream.push(framed(answerTo(question, '10.0.0.9')));
      }),
    );
  });
  expect(await closing('a.example')).toBe('10.0.0.9');
  expect(links).toBe(2);

  let asked = 0;
  const silent = ipv4Lookup(() => {
    asked++;
    return Promise.resolve(server(() => {}));
  }, 20);
  expect(await silent('a.example')).toBe('a.example');
  // Asked twice, each time over a connection of its own; the next name doesn't
  // wait again
  expect(await silent('b.example')).toBe('b.example');
  expect(asked).toBe(2);
  const refused = ipv4Lookup(() => Promise.reject(new Error('refused')));
  expect(await refused('a.example')).toBe('a.example');
});
