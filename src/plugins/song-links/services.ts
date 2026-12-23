export const services = ['spotify', 'apple-music', 'deezer'] as const;
export type Service = (typeof services)[number];
