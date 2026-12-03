interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb | null {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return null;
  const value = match[1];
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mix(hex: string, target: Rgb, ratio: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return rgbToHex({
    r: rgb.r + (target.r - rgb.r) * ratio,
    g: rgb.g + (target.g - rgb.g) * ratio,
    b: rgb.b + (target.b - rgb.b) * ratio,
  });
}

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };

const lighten = (hex: string, ratio: number) => mix(hex, WHITE, ratio);
const darken = (hex: string, ratio: number) => mix(hex, BLACK, ratio);

/**
 * Builds a Tailwind-style 50-900 shade ramp anchored exactly at `600`,
 * matching how the storefront's "clay" brand color is used (solid buttons/text).
 */
function buildBrandRamp(baseHex: string): Record<string, string> {
  return {
    "--brand-50": lighten(baseHex, 0.93),
    "--brand-100": lighten(baseHex, 0.85),
    "--brand-200": lighten(baseHex, 0.7),
    "--brand-300": lighten(baseHex, 0.5),
    "--brand-400": lighten(baseHex, 0.3),
    "--brand-500": lighten(baseHex, 0.12),
    "--brand-600": baseHex,
    "--brand-700": darken(baseHex, 0.15),
    "--brand-800": darken(baseHex, 0.3),
    "--brand-900": darken(baseHex, 0.45),
  };
}

/**
 * Builds the "sand" surface ramp anchored at `50` (the page background),
 * getting progressively darker for borders and placeholder fills.
 */
function buildSurfaceRamp(baseHex: string): Record<string, string> {
  return {
    "--surface-50": baseHex,
    "--surface-100": darken(baseHex, 0.06),
    "--surface-200": darken(baseHex, 0.14),
  };
}

export function buildThemeVars(
  primaryHex: string | null | undefined,
  secondaryHex: string | null | undefined,
): Record<string, string> | undefined {
  const brand = primaryHex && hexToRgb(primaryHex) ? buildBrandRamp(primaryHex) : undefined;
  const surface = secondaryHex && hexToRgb(secondaryHex) ? buildSurfaceRamp(secondaryHex) : undefined;
  if (!brand && !surface) return undefined;
  return { ...brand, ...surface };
}
