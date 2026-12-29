type Output = Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'groupId' | 'label'>;
type Devices = EventTarget & { enumerateDevices(): Promise<Output[]> };

const isAlias = (id: string) =>
  !id || id === 'default' || id === 'communications';

// The default can be the same device as an explicitly selected sink. Group
// IDs can change on reload, so use them only to find the physical device.
export const identify = async (sink: unknown, devices: Devices | undefined) => {
  if (typeof sink !== 'string') return;
  if (!isAlias(sink)) return `id:${sink}`;
  if (!devices) return;
  const outputs = (await devices.enumerateDevices()).filter(
    (device) => device.kind === 'audiooutput',
  );
  const active =
    outputs.find((device) => device.deviceId === (sink || 'default')) ??
    (sink !== 'communications' ? outputs[0] : undefined);
  if (!active) return;
  if (!isAlias(active.deviceId)) return `id:${active.deviceId}`;

  const physical = outputs.filter(({ deviceId }) => !isAlias(deviceId));
  const group = physical.filter(
    (d) => d.groupId && d.groupId === active.groupId,
  );
  const matches = group.length
    ? group
    : physical.filter(
        (d) =>
          d.label &&
          (active.label === d.label || active.label.endsWith(` - ${d.label}`)),
      );
  const ids = new Set(matches.map((d) => d.deviceId));
  if (ids.size > 1) return;
  if (ids.size === 1) return `id:${matches[0].deviceId}`;
  const label = active.label.replace(/^.+? - /, '').trim();
  return label && !isAlias(label.toLowerCase()) ? `label:${label}` : undefined;
};

export const watchOutput = (
  context: EventTarget & { readonly sinkId?: unknown },
  devices: Devices | undefined,
  select: (key: string | undefined) => void,
) => {
  let revision = 0;
  const refresh = async () => {
    const request = ++revision;
    select(undefined);
    try {
      const output = await identify(context.sinkId ?? '', devices);
      if (!output) return;
      // Neither device names nor raw sink IDs belong in the settings.
      const bytes = new TextEncoder().encode(output);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      if (request === revision) {
        select(
          Array.from(new Uint8Array(hash), (byte) =>
            byte.toString(16).padStart(2, '0'),
          ).join(''),
        );
      }
    } catch {
      // Without permission to enumerate outputs, keep the global timing.
    }
  };
  context.addEventListener('sinkchange', refresh);
  devices?.addEventListener('devicechange', refresh);
  refresh();
  return () => {
    revision++;
    context.removeEventListener('sinkchange', refresh);
    devices?.removeEventListener('devicechange', refresh);
    select(undefined);
  };
};
