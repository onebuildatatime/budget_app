/** A rectangle in a treemap, in the same units as the area it was laid out in. */
export type Tile<T> = { item: T; x: number; y: number; width: number; height: number };

/**
 * Squarified treemap: lays items out in rows along the shorter side so tiles stay close to square, which
 * makes their sizes easy to compare. Items should be sorted largest first; zero values are left out.
 */
export function treemap<T>(items: T[], value: (item: T) => number, width: number, height: number): Tile<T>[] {
  const total = items.reduce((sum, item) => sum + Math.max(0, value(item)), 0);
  if (total <= 0 || width <= 0 || height <= 0) return [];
  const scale = (width * height) / total;
  const queue = items.filter((item) => value(item) > 0).map((item) => ({ item, area: value(item) * scale }));
  const tiles: Tile<T>[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  const worst = (row: { area: number }[], side: number) => {
    const sum = row.reduce((a, r) => a + r.area, 0);
    const max = Math.max(...row.map((r) => r.area));
    const min = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (queue.length) {
    const side = Math.min(w, h);
    const row = [queue.shift()!];
    while (queue.length && worst([...row, queue[0]], side) <= worst(row, side)) row.push(queue.shift()!);
    const sum = row.reduce((a, r) => a + r.area, 0);
    if (w >= h) {
      // A column on the left.
      const colWidth = sum / h;
      let cy = y;
      for (const r of row) {
        const th = r.area / colWidth;
        tiles.push({ item: r.item, x, y: cy, width: colWidth, height: th });
        cy += th;
      }
      x += colWidth;
      w -= colWidth;
    } else {
      // A row along the top.
      const rowHeight = sum / w;
      let cx = x;
      for (const r of row) {
        const tw = r.area / rowHeight;
        tiles.push({ item: r.item, x: cx, y, width: tw, height: rowHeight });
        cx += tw;
      }
      y += rowHeight;
      h -= rowHeight;
    }
  }
  return tiles;
}
