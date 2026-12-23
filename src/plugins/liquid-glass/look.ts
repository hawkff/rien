// What the page and the settings panel's preview share
import { displacement } from './refraction';

export const glassParts = [
  'bar',
  'top',
  'side',
  'menus',
  'dialogs',
  'buttons',
] as const;
export type GlassPart = (typeof glassParts)[number];

// What makes up a look: the parts it is on are no matter of taste
const lookKeys = [
  ...(['tint', 'color', 'opacity', 'shine', 'blur', 'bend'] as const),
  ...(['radius', 'margin', 'lift', 'width'] as const),
];
export type GlassLook = Pick<LiquidGlassConfig, (typeof lookKeys)[number]>;

export type LiquidGlassConfig = {
  enabled: boolean;
  tint: 'dark' | 'light' | 'album' | 'color';
  color: string;
  // In percent
  opacity: number;
  shine: number;
  // In pixels
  blur: number;
  bend: number;
  // The player bar's: corners, distance to the window's sides and bottom, and
  // its width in percent
  radius: number;
  margin: number;
  lift: number;
  width: number;
  progress: boolean;
  // The highlight of the page that is open, in the sidebar
  highlight: boolean;
  parts: Record<GlassPart, boolean>;
  // Looks the listener saved, by name; null where one was deleted
  saved: Record<string, GlassLook | null>;
  // The last look that was made and not saved, for the way back to it
  unsaved: GlassLook | null;
};

export const defaultGlass: LiquidGlassConfig = {
  enabled: false,
  tint: 'dark',
  color: '#3a2a5e',
  opacity: 42,
  shine: 38,
  blur: 8,
  bend: 60,
  radius: 24,
  margin: 16,
  lift: 10,
  width: 100,
  progress: true,
  highlight: true,
  parts: {
    bar: true,
    top: true,
    side: false,
    menus: true,
    dialogs: true,
    buttons: true,
  },
  saved: {},
  unsaved: null,
};

const shape = { radius: 24, margin: 16, lift: 10, width: 100 };
/** Looks to start from */
export const glassStyles = {
  balanced: { opacity: 42, shine: 38, blur: 8, bend: 60, ...shape },
  clear: { opacity: 14, shine: 60, blur: 2, bend: 100, ...shape },
  frosted: { opacity: 50, shine: 26, blur: 30, bend: 20, ...shape },
  capsule: {
    ...{ opacity: 34, shine: 50, blur: 8, bend: 80 },
    ...{ radius: 36, margin: 16, lift: 14, width: 72 },
  },
  edge: {
    ...{ opacity: 42, shine: 20, blur: 14, bend: 0 },
    ...{ radius: 0, margin: 0, lift: 0, width: 100 },
  },
} satisfies Record<string, Partial<LiquidGlassConfig>>;

export const lookOf = (config: LiquidGlassConfig) =>
  Object.fromEntries(lookKeys.map((key) => [key, config[key]])) as GlassLook;

const fits = (config: LiquidGlassConfig, look: Partial<GlassLook>) =>
  Object.entries(look).every(
    ([key, value]) => config[key as keyof GlassLook] === value,
  );
const sameTint = (a: GlassLook, b: Partial<GlassLook> | null) =>
  a.tint === b?.tint && (a.tint !== 'color' || a.color === b.color);

/** What a click on a look changes. A look of one's own is not lost by it. */
export const chooseLook = (
  config: LiquidGlassConfig,
  look: Partial<GlassLook>,
): Partial<LiquidGlassConfig> => {
  const saved = Object.values(config.saved).some(
    (own) => own && fits(config, own),
  );
  const styled = Object.values(glassStyles).some((own) => fits(config, own));
  // Rien's styles leave the tint as it is, a look of one's own brings its own
  const tintStays =
    !look.tint ||
    [look, defaultGlass, config.unsaved].some((own) => sameTint(config, own));
  return {
    ...(!saved && !(styled && tintStays) && { unsaved: lookOf(config) }),
    ...look,
  };
};
export { fits as hasLook };

export const rgbOf = (hex: string) => {
  const color = parseInt(hex.slice(1), 16);
  return [16, 8, 0].map((by) => (color >> by) & 255).join(', ');
};

/** The look as CSS variables. `album` is the cover's color as "r, g, b". */
export const glassVariables = (
  config: LiquidGlassConfig,
  album = '24, 24, 28',
): Record<string, string> => {
  const { tint } = config;
  const color = {
    dark: '24, 24, 28',
    light: '255, 255, 255',
    album,
    color: rgbOf(config.color),
  }[tint];
  // White covers more than black does, and the text on it is white
  const fill = (config.opacity / 100) * (tint === 'light' ? 0.38 : 1);
  const shine = config.shine / 100;
  return {
    '--rien-glass-tint': color,
    '--rien-glass-fill': fill.toFixed(3),
    '--rien-glass-shine': String(shine),
    '--rien-glass-radius': `${config.blur}px`,
    '--rien-glass-corner': `${config.radius}px`,
    '--rien-glass-margin': `${config.margin}px`,
    '--rien-glass-lift': `${config.lift}px`,
    '--rien-glass-width': String(config.width),
  };
};

/** An SVG filter, by `id`, that bends what is behind a pane of this size */
export const createLens = (
  id: string,
  width: number,
  height: number,
  corner: number,
  bend: number,
) => {
  const canvas = Object.assign(document.createElement('canvas'), {
    width,
    height,
  });
  canvas
    .getContext('2d')!
    .putImageData(
      new ImageData(displacement(width, height, corner, 18), width, height),
      0,
      0,
    );
  const create = (tag: string, attributes: Record<string, string | number>) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, String(value));
    }
    return element;
  };
  const svg = create('svg', { 'width': 0, 'height': 0, 'aria-hidden': 'true' });
  const filter = create('filter', {
    id,
    'x': 0,
    'y': 0,
    width,
    height,
    'filterUnits': 'userSpaceOnUse',
    'primitiveUnits': 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  });
  filter.append(
    create('feImage', {
      x: 0,
      y: 0,
      width,
      height,
      href: canvas.toDataURL(),
      result: 'map',
    }),
    create('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'map',
      scale: bend,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
    }),
  );
  svg.append(filter);
  return svg;
};
