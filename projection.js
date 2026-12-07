(() => {
  'use strict';

  // Each triangle stores affine transforms between the pattern and the photographed garment.
  function basis(a, b, c, offset, minimumArea = 1e-9) {
    const x = a[offset], y = a[offset + 1];
    const bx = b[offset] - x, by = b[offset + 1] - y;
    const cx = c[offset] - x, cy = c[offset + 1] - y;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < minimumArea) throw new Error('A malha de projeção contém um triângulo sem área.');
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

  // Adjacent cross-sections of the photographed torso form a strip. Splitting
  // each strip on a diagonal also handles a concave outline near a raised hem.
  function photoClip(rows, geometry) {
    const {width,height,left,top,w,h} = geometry;
    const point = (x,y) => [(x*width-left)/w,(y*height-top)/h];
    const sections = rows.map(([lx,ly,rx,ry]) => [point(lx,ly),point(rx,ry)]);
    const pieces = [];
    function add(a,b,c) {
      const area = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      if (Math.abs(area)<1e-13) return;
      const edges = [[a,b],[b,c],[c,a]].map(([p,q]) => {
        const dx=q[0]-p[0], dy=q[1]-p[1], sign=Math.sign(area)/Math.hypot(dx,dy);
        return [-dy*sign,dx*sign,(dy*p[0]-dx*p[1])*sign];
      });
      pieces.push({edges,left:Math.min(a[0],b[0],c[0]),right:Math.max(a[0],b[0],c[0]),
        top:Math.min(a[1],b[1],c[1]),bottom:Math.max(a[1],b[1],c[1])});
    }
    const turn = (p,q,r) => (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    for (let i=1; i<sections.length; i++) {
      const [a,b]=sections[i-1], [d,c]=sections[i];
      if (turn(a,b,c)*turn(a,c,d)>=0) {
        add(a,b,c);
        add(a,c,d);
      } else {
        add(a,b,d);
        add(b,c,d);
      }
    }
    return pieces;
  }

  // Every new boundary vertex interpolates both design UVs and photo XY.
  function clipToEdge(polygon, [ex,ey,k]) {
    const output=[];
    let a=polygon[polygon.length-1], da=ex*a[2]+ey*a[3]+k;
    for(const b of polygon) {
      const db=ex*b[2]+ey*b[3]+k;
      if ((da>=0)!==(db>=0)) {
        const t=da/(da-db);
        output.push(a.map((n,i)=>n+t*(b[i]-n)));
      }
      if (db>=0) output.push(b);
      a=b; da=db;
    }
    return output;
  }

  function visibleTriangles(triangles, pieces) {
    const result=[];
    for (const triangle of triangles) {
      const {a,b,c}=triangle;
      const left=Math.min(a[2],b[2],c[2]),right=Math.max(a[2],b[2],c[2]);
      const top=Math.min(a[3],b[3],c[3]),bottom=Math.max(a[3],b[3],c[3]);
      for (const piece of pieces) {
        if (left>piece.right || right<piece.left || top>piece.bottom || bottom<piece.top) continue;
        let polygon=[a,b,c];
        for (const edge of piece.edges) {
          polygon=clipToEdge(polygon,edge);
          if (polygon.length<3) break;
        }
        for (let i=2;i<polygon.length;i++) {
          const [p,q,r]=[polygon[0],polygon[i-1],polygon[i]];
          const area=(q[2]-p[2])*(r[3]-p[3])-(q[3]-p[3])*(r[2]-p[2]);
          if (Math.abs(area)>1e-13) result.push({a:p,b:q,c:r,inverse:basis(p,q,r,2,1e-13)});
        }
      }
    }
    return result;
  }

  function mesh(definition, g) {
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
    const pieces = definition.clipRows ? photoClip(definition.clipRows,g) : null;
    const visible = pieces ? visibleTriangles(triangles,pieces) : triangles;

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
      for (const triangle of visible) {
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

    function rasterRegion(left, top, width, height, density) {
      const us = new Float32Array(width * height).fill(NaN), vs = new Float32Array(width * height);
      for (const t of visible) {
        const k = t.inverse;
        const x0 = Math.max(0, Math.floor((Math.min(t.a[2], t.b[2], t.c[2]) * g.w-left)*density));
        const y0 = Math.max(0, Math.floor((Math.min(t.a[3], t.b[3], t.c[3]) * g.h-top)*density));
        const x1 = Math.min(width, Math.ceil((Math.max(t.a[2], t.b[2], t.c[2]) * g.w-left)*density));
        const y1 = Math.min(height, Math.ceil((Math.max(t.a[3], t.b[3], t.c[3]) * g.h-top)*density));
        for (let y = y0; y < y1; y++) {
          const dy = (top+(y+.5)/density) / g.h - k.y;
          for (let x = x0; x < x1; x++) {
            const dx = (left+(x+.5)/density) / g.w - k.x;
            const s = dx * k.bx + dy * k.by, r = dx * k.cx + dy * k.cy;
            if (s < -1e-8 || r < -1e-8 || s + r > 1 + 1e-8) continue;
            const i = y * width + x;
            us[i] = t.a[0] + s * (t.b[0] - t.a[0]) + r * (t.c[0] - t.a[0]);
            vs[i] = t.a[1] + s * (t.b[1] - t.a[1]) + r * (t.c[1] - t.a[1]);
          }
        }
      }
      return { us, vs };
    }
    let atlas;
    const raster = () => atlas ||= rasterRegion(0,0,g.w,g.h,1);
    function includes(x,y) {
      if (!(x>=u[0] && x<=u[u.length-1] && y>=v[0] && y<=v[v.length-1])) return false;
      if (!pieces) return true;
      const p=map(x,y,false), tolerance=1e-9;
      return pieces.some(piece=>p.x>=piece.left-tolerance && p.x<=piece.right+tolerance &&
        p.y>=piece.top-tolerance && p.y<=piece.bottom+tolerance &&
        piece.edges.every(([ex,ey,k])=>ex*p.x+ey*p.y+k>=-tolerance));
    }

    return {
      project: (x, y) => map(x, y, false), unproject: (x, y) => map(x, y, true), viewBounds, raster, rasterRegion, includes
    };
  }

  function create(definition, g) {
    const registration = mesh(definition, g);
    if (!definition.printSurface) return registration;

    // The outer photo landmarks describe where to place an element. Their span can
    // include sleeves and arms; using that width as a textile ruler stretches ink.
    // Measure the print surface in the same units as the collar-to-hem centreline.
    const {u, v, points, aspect, printSurface} = definition;
    const mid = u.indexOf(.5);
    const yaw = printSurface.yaw * Math.PI / 180, arc = printSurface.arc * Math.PI / 180;
    const surfacePoints = points.map((row, j) => {
      const lo = Math.max(0, j - 2), hi = Math.min(v.length - 1, j + 2);
      const a = points[lo][mid], b = points[hi][mid];
      const length = Math.hypot((b[0] - a[0]) * g.width, (b[1] - a[1]) * g.height) / (v[hi] - v[lo]);
      const span = length * aspect * printSurface.scale / g.width;
      return row.map(([, y], i) => [
        row[mid][0] + span * (Math.sin(yaw + arc * (u[i] - .5)) - Math.sin(yaw)) / arc, y
      ]);
    });
    const surface = mesh({...definition, points:surfacePoints}, g);

    function offset(box) {
      const x = box.x + box.w / 2, y = box.y + box.h / 2;
      const anchor = registration.project(x, y), ink = surface.project(x, y);
      return {x:Math.round((anchor.x - ink.x) * g.w), y:Math.round((anchor.y - ink.y) * g.h)};
    }
    function inkBounds(box) {
      const r = surface.viewBounds(box), shift = offset(box);
      return {...r, x:r.x + shift.x / g.w, y:r.y + shift.y / g.h};
    }
    function designPoint(x, y, anchorX, anchorY) {
      const p = surface.project(x, y);
      const anchor = registration.project(anchorX, anchorY), origin = surface.project(anchorX, anchorY);
      return registration.unproject(p.x + anchor.x - origin.x, p.y + anchor.y - origin.y);
    }
    function widthAt(x, y, viewWidth) {
      // Measure the horizontal span on the print surface for the photographed logo.
      let lo = 0, hi = 2;
      for (let i = 0; i < 20; i++) {
        const w = (lo + hi) / 2;
        const left = surface.project(x - w/2, y), right = surface.project(x + w/2, y);
        if (right.x - left.x < viewWidth) lo = w; else hi = w;
      }
      return (lo + hi) / 2;
    }
    return {...registration, viewBounds:inkBounds, inkPoint:surface.project, inkOffset:offset, inkRaster:surface.raster, inkRasterRegion:surface.rasterRegion, designPoint, widthAt};
  }

  window.GarmentProjection = { create };
})();
