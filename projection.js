(() => {
  'use strict';

  // Each triangle stores affine transforms between the pattern and the photographed garment.
  function basis(a, b, c, offset) {
    const x = a[offset], y = a[offset + 1];
    const bx = b[offset] - x, by = b[offset + 1] - y;
    const cx = c[offset] - x, cy = c[offset + 1] - y;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) throw new Error('A malha de projeção contém um triângulo sem área.');
    return { x, y, bx: cy / det, by: -cx / det, cx: -by / det, cy: bx / det };
  }

  function clip(polygon, axis, limit, keepLarger) {
    const output = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[(i + polygon.length - 1) % polygon.length], b = polygon[i];
      const insideA = keepLarger ? a[axis] >= limit : a[axis] <= limit;
      const insideB = keepLarger ? b[axis] >= limit : b[axis] <= limit;
      if (insideA !== insideB) {
        const t = (limit - a[axis]) / (b[axis] - a[axis]);
        output.push(a.map((v, k) => v + t * (b[k] - v)));
      }
      if (insideB) output.push(b);
    }
    return output;
  }

  function create(definition, g) {
    const { u, v, points } = definition;
    const sorted = a => Array.isArray(a) && a.length >= 2 && a.every((n, i) => Number.isFinite(n) && (!i || n > a[i - 1]));
    if (!sorted(u) || !sorted(v) || points?.length !== v.length) throw new Error('Coordenadas de calibração inválidas.');
    const grid = points.map((row, j) => {
      if (row?.length !== u.length) throw new Error('Número incorreto de pontos na calibração.');
      return row.map(([x, y], i) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Ponto de calibração inválido.');
        return [u[i], v[j], (x * g.width - g.left) / g.w, (y * g.height - g.top) / g.h];
      });
    });
    const triangles = [];
    function add(a, b, c) {
      triangles.push({ a, b, c, forward: basis(a, b, c, 0), inverse: basis(a, b, c, 2) });
    }
    for (let j = 0; j < v.length - 1; j++) {
      for (let i = 0; i < u.length - 1; i++) {
        const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
        add(a, b, c);
        add(a, c, d);
      }
    }

    function map(x, y, invert) {
      const out = invert ? 0 : 2;
      let best = -Infinity, result;
      for (const t of triangles) {
        const k = invert ? t.inverse : t.forward;
        const dx = x - k.x, dy = y - k.y;
        const s = dx * k.bx + dy * k.by, r = dx * k.cx + dy * k.cy;
        const proximity = Math.min(s, r, 1 - s - r);
        if (proximity <= best) continue;
        best = proximity;
        result = {
          x: t.a[out] + s * (t.b[out] - t.a[out]) + r * (t.c[out] - t.a[out]),
          y: t.a[out + 1] + s * (t.b[out + 1] - t.a[out + 1]) + r * (t.c[out + 1] - t.a[out + 1])
        };
        if (proximity >= -1e-8) break;
      }
      return result;
    }

    function viewBounds(box) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const triangle of triangles) {
        let polygon = [triangle.a, triangle.b, triangle.c];
        polygon = clip(polygon, 0, box.x, true);
        polygon = clip(polygon, 0, box.x + box.w, false);
        polygon = clip(polygon, 1, box.y, true);
        polygon = clip(polygon, 1, box.y + box.h, false);
        for (const [, , x, y] of polygon) {
          x0 = Math.min(x0, x); y0 = Math.min(y0, y);
          x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
      }
      if (x1 < x0) return { ...map(box.x, box.y, false), w: 0, h: 0 };
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    let atlas;
    function raster() {
      if (atlas) return atlas;
      const us = new Float32Array(g.w * g.h).fill(NaN), vs = new Float32Array(g.w * g.h);
      for (const t of triangles) {
        const k = t.inverse;
        const x0 = Math.max(0, Math.floor(Math.min(t.a[2], t.b[2], t.c[2]) * g.w));
        const y0 = Math.max(0, Math.floor(Math.min(t.a[3], t.b[3], t.c[3]) * g.h));
        const x1 = Math.min(g.w, Math.ceil(Math.max(t.a[2], t.b[2], t.c[2]) * g.w));
        const y1 = Math.min(g.h, Math.ceil(Math.max(t.a[3], t.b[3], t.c[3]) * g.h));
        for (let y = y0; y < y1; y++) {
          const dy = (y + .5) / g.h - k.y;
          for (let x = x0; x < x1; x++) {
            const dx = (x + .5) / g.w - k.x;
            const s = dx * k.bx + dy * k.by, r = dx * k.cx + dy * k.cy;
            if (s < -1e-8 || r < -1e-8 || s + r > 1 + 1e-8) continue;
            const i = y * g.w + x;
            us[i] = t.a[0] + s * (t.b[0] - t.a[0]) + r * (t.c[0] - t.a[0]);
            vs[i] = t.a[1] + s * (t.b[1] - t.a[1]) + r * (t.c[1] - t.a[1]);
          }
        }
      }
      atlas = { us, vs };
      return atlas;
    }

    return {
      project: (x, y) => map(x, y, false), unproject: (x, y) => map(x, y, true), viewBounds, raster,
      includes: (x, y) => x >= u[0] && x <= u[u.length - 1] && y >= v[0] && y <= v[v.length - 1]
    };
  }

  window.GarmentProjection = { create };
})();
