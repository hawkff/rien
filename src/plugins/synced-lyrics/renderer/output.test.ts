import { expect, test } from '@playwright/test';

import { identify, watchOutput } from './output';
import { outputKey, setConfig, setOutputKey, timing } from './signals';

import type { SyncedLyricsPluginConfig } from '../types';

const output = (deviceId: string, label: string, groupId = '') => ({
  deviceId,
  label,
  groupId,
  kind: 'audiooutput' as const,
});

test('anonymous and ambiguous default outputs have no stored identity', async () => {
  const devices = Object.assign(new EventTarget(), {
    enumerateDevices: () => Promise.resolve(outputs),
  });
  const outputs = [output('default', '')];
  expect(await identify('', devices)).toBeUndefined();
  outputs[0] = output('default', 'Default - Headset', 'virtual');
  outputs.push(
    output('one', 'Headset', 'first'),
    output('two', 'Headset', 'second'),
  );
  expect(await identify('', devices)).toBeUndefined();
  outputs[0].groupId = 'second';
  expect(await identify('', devices)).toBe('id:two');
});

test('timing follows the default and custom sinks without using a microphone', async () => {
  const context = Object.assign(new EventTarget(), { sinkId: '' });
  const outputs = [
    output('default', 'Default - Bluetooth headset'),
    output('headset', 'Bluetooth headset'),
    output('speakers', 'Speakers', 'speaker-group'),
  ];
  const devices = Object.assign(new EventTarget(), {
    enumerateDevices: () => Promise.resolve(outputs),
  });
  setConfig({ offsetMs: 100 } as SyncedLyricsPluginConfig);
  const stop = watchOutput(context, devices, setOutputKey);
  try {
    await expect.poll(() => outputKey() ?? '').toMatch(/^[a-f0-9]{64}$/);
    expect(timing()).toBe(100);
    const headset = outputKey()!;
    setConfig({
      offsetMs: 100,
      outputOffsetsMs: { [headset]: -250 },
    } as SyncedLyricsPluginConfig);
    expect(timing()).toBe(-150);

    outputs[0] = output('default', '', 'speaker-group');
    devices.dispatchEvent(new Event('devicechange'));
    await expect.poll(outputKey).toBeTruthy();
    expect(timing()).toBe(100);
    context.sinkId = 'headset';
    context.dispatchEvent(new Event('sinkchange'));
    await expect.poll(timing).toBe(-150);
  } finally {
    stop();
    setConfig(null);
  }
  expect(outputKey()).toBeUndefined();
});
