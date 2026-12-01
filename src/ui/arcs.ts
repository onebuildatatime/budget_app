/** SVG arc helpers. Angles are degrees clockwise from 12 o'clock. */

export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** The path of an arc from `from` to `to` degrees (a full circle stops just short, so it still draws). */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const end = Math.min(to, from + 359.99);
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, end);
  const large = end - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** An 8-digit-free colour with alpha, for hex (#rrggbb) or rgba() input. */
export function fade(color: string, alpha: number): string {
  if (color.startsWith('#') && color.length === 7) {
    const n = parseInt(color.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return color;
  const [r, g, b] = m[1].split(',').map((x) => x.trim());
  return `rgba(${r},${g},${b},${alpha})`;
}
