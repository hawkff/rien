export const services = ['spotify', 'apple-music', 'deezer', 'tidal'] as const;
export type Service = (typeof services)[number];
