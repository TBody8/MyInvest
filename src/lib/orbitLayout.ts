export interface OrbitItem { r: number; isSimulatedReceiver?: boolean }
export interface PackedOrbit {
  points: Array<{ x: number; y: number }>;
  radius: number;
}

/** Deterministic disk packing. Includes halos, hover margin and simulation
 * badges; the disk expands instead of repeating a fixed set of slots. */
export function packOrbit(items: OrbitItem[]): PackedOrbit {
  if (!items.length) return { points: [], radius: 80 };
  if (items.some(item => !Number.isFinite(item.r) || item.r < 0)) throw new Error("Radio de burbuja no válido");
  const extents = items.map(item => item.r * 1.05 + 14 + (item.isSimulatedReceiver ? 14 : 0));
  // Small portfolios look balanced as a regular ring, not a greedy spiral
  // anchored to the first holding. The largest footprint keeps badges apart.
  if (items.length <= 6) {
    const extent = Math.max(...extents);
    const ring = items.length === 1 ? 0 : extent / Math.sin(Math.PI / items.length);
    const points = items.map((_, i) => ({
      x: ring * Math.cos(-Math.PI / 2 + i * 2 * Math.PI / items.length),
      y: ring * Math.sin(-Math.PI / 2 + i * 2 * Math.PI / items.length),
    }));
    return { points, radius: Math.max(80, ring + extent + 10) };
  }
  const ordered = items.map((_, i) => i).sort((a, b) => extents[b] - extents[a] || a - b);
  let radius = Math.max(80, Math.sqrt(extents.reduce((sum, r) => sum + r * r, 0) / 0.62));
  for (;;) {
    const step = Math.max(6, Math.min(12, radius / 30));
    const candidates: Array<{ x: number; y: number }> = [];
    for (let y = -Math.floor(radius / step); y <= Math.floor(radius / step); y++) {
      for (let x = -Math.floor(radius / step); x <= Math.floor(radius / step); x++) {
        const point = { x: x * step, y: y * step };
        if (Math.hypot(point.x, point.y) <= radius) candidates.push(point);
      }
    }
    candidates.sort((a, b) => a.x * a.x + a.y * a.y - b.x * b.x - b.y * b.y || a.y - b.y || a.x - b.x);
    const points: Array<{ x: number; y: number }> = new Array(items.length);
    const placed: number[] = [];
    for (const index of ordered) {
      const candidate = candidates.find(p => Math.hypot(p.x, p.y) + extents[index] <= radius
        && placed.every(j => Math.hypot(p.x - points[j].x, p.y - points[j].y) >= extents[index] + extents[j]));
      if (!candidate) break;
      points[index] = candidate;
      placed.push(index);
    }
    if (placed.length === items.length) {
      // Recenter the occupied bounds, including halos and simulation badges.
      const centerX = (Math.min(...points.map((p, i) => p.x - extents[i]))
        + Math.max(...points.map((p, i) => p.x + extents[i]))) / 2;
      const centerY = (Math.min(...points.map((p, i) => p.y - extents[i]))
        + Math.max(...points.map((p, i) => p.y + extents[i]))) / 2;
      points.forEach(p => { p.x -= centerX; p.y -= centerY; });
      return { points, radius: Math.max(80, ...points.map((p, i) => Math.hypot(p.x, p.y) + extents[i] + 10)) };
    }
    radius *= 1.15;
  }
}
