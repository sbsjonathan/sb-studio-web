(() => {
  'use strict';

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const smoothstep = (low, high, value) => {
    const t = clamp((value - low) / (high - low), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const fabrics = {
    black: { rgb: [34, 35, 37], contrast: 1.4, sheen: 21 },
    blue: { rgb: [37, 77, 151], contrast: 1.06, sheen: 12 },
    red: { rgb: [166, 40, 49], contrast: 1.06, sheen: 12 }
  };
  const activeMounts = new WeakMap();

  // Positions come from the motif and signature viewBoxes within each original Corel layout.
  const uniformLayouts = {
    restore: {
      motif: { centerX: .6261, centerY: .4076, width: .1799, maxHeight: .4903 },
      signature: { centerX: .3359, centerY: .916, width: .1039, maxHeight: .0229 }
    },
    sinal: {
      motif: { centerX: .3575, centerY: .2487, width: .0729, maxHeight: .1723 },
      signature: { centerX: .6255, centerY: .909, width: .107, maxHeight: .037 }
    }
  };

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível carregar a imagem do estúdio.'));
      image.src = source;
    });
  }

  function surface(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d', { willReadFrequently: true });
  }

  function readImage(image, width, height) {
    const ctx = surface(width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  }

  function readImportedArt(image, width, height) {
    const target = surface(width, height);
    target.imageSmoothingQuality = 'high';
    if (image.naturalWidth && (width !== image.naturalWidth || height !== image.naturalHeight)) {
      // Fallback for browsers without ImageBitmap. Isolate the full-size decode from thumbnail caches.
      const original = surface(image.naturalWidth, image.naturalHeight);
      original.drawImage(image, 0, 0);
      target.drawImage(original.canvas, 0, 0, width, height);
      original.canvas.width = 1;
    } else target.drawImage(image, 0, 0, width, height);
    return target.getImageData(0, 0, width, height);
  }

  function measureShirt(photo, explicitMask) {
    const { width, height, data } = photo;
    const count = width * height;
    const mask = new Uint8Array(count);
    const light = new Uint8Array(count);
    const histogram = new Uint32Array(256);
    const columns = new Uint32Array(width);
    const rows = new Uint32Array(height);
    let clothPixels = 0;

    for (let i = 0; i < count; i++) {
      const p = i * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const lum = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      light[i] = lum;
      // Compare the two cool channels to red to keep warm walls and the metal stand intact.
      if (explicitMask) {
        mask[i] = Math.round(explicitMask.data[p] * explicitMask.data[p + 3] / 255);
      } else {
        const excess = Math.min(g - r, b - r);
        mask[i] = Math.round(255 * smoothstep(1, 9, excess) * smoothstep(.018, .10, excess / Math.max(15, g, b)));
      }
      if (mask[i] >= 224) {
        histogram[lum]++;
        columns[i % width]++;
        rows[Math.floor(i / width)]++;
        clothPixels++;
      }
    }
    if (clothPixels < count * .01) throw new Error('A área de tecido não pôde ser identificada.');

    // Ignore isolated hot pixels when measuring the silhouette and use a robust tonal reference.
    const left = columns.findIndex(n => n > height * .005);
    const right = columns.findLastIndex(n => n > height * .005);
    const top = rows.findIndex(n => n > width * .005);
    const bottom = rows.findLastIndex(n => n > width * .005);
    if (!explicitMask) {
      // A cool glint on the metal cap or a stray hair is a different island from the jersey.
      const seed = Math.round(top * .64 + bottom * .36) * width + Math.round((left + right) / 2);
      if (mask[seed] >= 128) {
        const kept = new Uint8Array(count), queue = new Int32Array(count);
        let head = 0, tail = 1;
        queue[0] = seed;
        kept[seed] = mask[seed];
        function keep(p) {
          if (mask[p] && !kept[p]) { kept[p] = mask[p]; queue[tail++] = p; }
        }
        while (head < tail) {
          const i = queue[head++], x = i % width;
          if (x) keep(i - 1);
          if (x < width - 1) keep(i + 1);
          if (i >= width) keep(i - width);
          if (i + width < count) keep(i + width);
        }
        mask.set(kept);
      }
    }
    let reference = 0, cumulative = histogram[0];
    while (cumulative < clothPixels * .60 && reference < 255) cumulative += histogram[++reference];
    reference = Math.max(1, reference);
    const shade = Float32Array.from({ length: 256 }, (_, lum) => clamp(.19 + .78 * Math.pow(lum / reference, .85), .28, 1.12));
    return { mask, light, shade, reference, left, top, w: right - left + 1, h: bottom - top + 1, width, height };
  }

  function polyesterLighting(shirt) {
    const { light, mask, width, height, reference } = shirt;
    const clean = new Uint8ClampedArray(light);
    const sheen = new Float32Array(light.length);
    const darkSheen = new Uint8ClampedArray(light.length);
    const fold = Math.max(3, Math.round(shirt.h * .020));
    const drape = Math.max(2 * fold, Math.round(shirt.h * .065));
    // Remove cotton lint at the scale of the softbox estimate. Otherwise individual fibers
    // would become tiny metallic-looking highlights when the broader filament reflection is added.
    const radius = Math.max(2, Math.round(shirt.h / 230));
    function soften(source, result, horizontal) {
      const lines = horizontal ? shirt.h : shirt.w, length = horizontal ? shirt.w : shirt.h;
      const step = horizontal ? 1 : width;
      for (let line = 0; line < lines; line++) {
        const start = shirt.top * width + shirt.left + line * (horizontal ? width : 1);
        let sum = 0, n = 0;
        for (let j = 0; j <= Math.min(radius, length - 1); j++) {
          const i = start + j * step;
          if (mask[i] >= 96) { sum += source[i]; n++; }
        }
        for (let j = 0; j < length; j++) {
          const i = start + j * step;
          if (mask[i] && n) result[i] = sum / n;
          const remove = i - radius * step, add = i + (radius + 1) * step;
          if (j >= radius && mask[remove] >= 96) { sum -= source[remove]; n--; }
          if (j + radius + 1 < length && mask[add] >= 96) { sum += source[add]; n++; }
        }
      }
    }
    const smooth = new Uint8ClampedArray(light);
    soften(light, clean, true);
    soften(clean, smooth, false);
    // Paired, garment-masked samples separate the fill on the bust from the slope of individual folds.
    const sample = (x, y, fallback) => {
      const i = clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1);
      return mask[i] > 160 ? smooth[i] : fallback;
    };
    for (let y = shirt.top; y < shirt.top + shirt.h; y++) {
      const bodyY = (y - shirt.top) / shirt.h;
      for (let x = shirt.left; x < shirt.left + shirt.w; x++) {
        const i = y * width + x;
        if (!mask[i]) continue;
        const lum = light[i];
        const filtered = smooth[i];
        clean[i] = .79 * filtered + .21 * lum;
        const left = sample(x - fold, y, filtered), right = sample(x + fold, y, filtered);
        const up = sample(x, y - fold, filtered), down = sample(x, y + fold, filtered);
        const farL = sample(x - drape, y, filtered), farR = sample(x + drape, y, filtered);
        const farU = sample(x, y - drape, filtered), farD = sample(x, y + drape, filtered);
        const local = (left + right + up + down) / (4 * reference);
        const broad = (farL + farR + farU + farD) / (4 * reference);
        const relative = filtered / reference;
        const diffuseLight = smoothstep(.46, 1.32, .57 * local + .43 * relative);
        const bodyX = (x - shirt.left) / shirt.w - .5;
        const nx = bodyX * 1.94 + (right - left + .47 * (farR - farL)) / reference;
        const ny = (down - up + .42 * (farD - farU)) / reference;
        const ridge = Math.max(0, relative - (.62 * local + .38 * broad));

        // An elongated reflection from aligned filaments plus smaller highlights on convex folds.
        const tangent = (nx + .24 + .24 * ny + .14 * (bodyY - .35)) / .39;
        const lobe = Math.exp(-tangent * tangent) / (1 + 1.9 * (ny + .12) ** 2);
        const returnLight = smoothstep(.03, .47, ridge) * smoothstep(.58, 1.22, relative);
        const shoulder = smoothstep(.18, .36, Math.abs(bodyX)) * (1 - smoothstep(.35, .61, bodyY));
        const gloss = diffuseLight * (9 + 68 * lobe + 9 * shoulder) + 57 * returnLight;

        // At this distance a fine jersey averages into a continuous sheen. Keep only a trace
        // of the original photographed fiber detail and uncorrelated grain in the enlarged view.
        let seed = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
        seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
        const grain = ((seed >>> 24) / 255 - .5) * .94;
        const detail = clamp(lum - filtered, -5, 5) * .18;
        sheen[i] = gloss * .915 + (grain + detail) * (.48 + .52 * diffuseLight);
        // A deep-dyed black jersey shows its finish mainly on turning folds and seam ridges.
        // Keep the broad, face-on chest dark under the same softbox as the colored jerseys.
        const slope = (Math.abs(right - left) + .55 * Math.abs(down - up)) / reference;
        const relief = smoothstep(.032, .34, 1.6 * ridge + .72 * slope);
        const narrow = lobe * lobe * lobe;
        const seam = smoothstep(.028, .13, (lum - filtered) / reference) * (1 + 3 * relief);
        const foldSheen = relief * (5 + 18 * narrow) + 24 * returnLight + seam;
        darkSheen[i] = diffuseLight * (1.1 + 2.2 * narrow + foldSheen) + .36 * (grain + detail);
      }
    }
    return { clean, sheen, darkSheen };
  }

  function dye(photo, shirt, fabric, polyester) {
    const { rgb, contrast, sheen } = fabrics[fabric];
    const deepBlack = polyester && fabric === 'black';
    const average = (rgb[0] + rgb[1] + rgb[2]) / 3;
    const tint = deepBlack ? [17, 17.9, 19.3] : polyester ? rgb.map(c => Math.max(0, (average + (c - average) * 1.19) * .73)) : rgb;
    const tones = new Uint8ClampedArray(256 * 3);
    for (let lum = 0; lum < 256; lum++) {
      const ratio = lum / shirt.reference;
      const diffuse = Math.pow(ratio, deepBlack ? 1.48 : contrast + (polyester ? .32 : 0));
      const highlight = (deepBlack ? 2.0 : polyester ? sheen * .55 : sheen) * Math.pow(Math.max(0, ratio - .86), 1.45);
      for (let c = 0; c < 3; c++) tones[lum * 3 + c] = tint[c] * diffuse + highlight;
    }
    const pixels = new Uint8ClampedArray(photo.data);
    for (let i = 0; i < shirt.mask.length; i++) {
      const opacity = shirt.mask[i];
      if (!opacity) continue;
      const level = deepBlack ? Math.round(.58 * polyester.clean[i] + .42 * shirt.light[i]) : polyester ? polyester.clean[i] : shirt.light[i];
      const p = i * 4, t = level * 3;
      const glint = deepBlack ? polyester.darkSheen[i] : polyester ? polyester.sheen[i] : 0;
      for (let c = 0; c < 3; c++) {
        let reflected = tones[t + c] + glint;
        if (deepBlack && reflected > 33) reflected = 33 + (reflected - 33) / (1 + (reflected - 33) / 29);
        pixels[p + c] += (Math.min(255, reflected) - pixels[p + c]) * opacity / 255;
      }
    }
    const ctx = surface(photo.width, photo.height);
    ctx.putImageData(new ImageData(pixels, photo.width, photo.height), 0, 0);
    return ctx.canvas;
  }

  function inkColor(value) {
    if (!value || value === 'original') return null;
    let hex = String(value).replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = [...hex].map(digit => digit + digit).join('');
    if (!/^[0-9a-f]{6}$/i.test(hex)) throw new Error('Cor de tinta inválida.');
    return [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  }

  // The registration view uses the same projection and occlusion mask as the finished shirt.
  function positioningMap(shirt, projection, grid) {
    const ctx = surface(shirt.width, shirt.height);
    const pixels = ctx.createImageData(shirt.width, shirt.height);
    const atlas = grid && projection ? projection.raster() : null;
    for (let y = 0, i = 0; y < shirt.height; y++) {
      for (let x = 0; x < shirt.width; x++, i++) {
        const mask = shirt.mask[i] / 255;
        const printable = shirt.printMask[i] / 255;
        let tone = (166 + shirt.light[i] * .27) * (1 - mask) + 104 * mask + 24 * printable;
        if (grid && printable && x >= shirt.left && x < shirt.left + shirt.w && y >= shirt.top && y < shirt.top + shirt.h) {
          const col = x - shirt.left, row = y - shirt.top, ix = row * shirt.w + col;
          const u = atlas ? atlas.us[ix] : (col + .5) / shirt.w;
          const v = atlas ? atlas.vs[ix] : (row + .5) / shirt.h;
          if (Number.isFinite(u) && Number.isFinite(v)) {
            const dx = Math.abs(10*u - Math.round(10*u)) * shirt.w / 10;
            const dy = Math.abs(10*v - Math.round(10*v)) * shirt.h / 10;
            const center = Math.min(Math.abs(u - .5)*shirt.w, Math.abs(v - .5)*shirt.h);
            tone -= printable * Math.max(24 * clamp(1.5 - Math.min(dx, dy), 0, 1), 42 * clamp(2 - center, 0, 1));
          }
        }
        const pos = i * 4;
        pixels.data[pos] = pixels.data[pos + 1] = pixels.data[pos + 2] = tone;
        pixels.data[pos + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return ctx.canvas;
  }

  function legacyFrame(shirt, art, scale, placement) {
    const widthLimit = shirt.w * placement.width * scale;
    const heightLimit = shirt.h * placement.maxHeight * scale;
    const zoom = Math.min(widthLimit / art.naturalWidth, heightLimit / art.naturalHeight);
    const w = Math.max(1, Math.round(art.naturalWidth * zoom));
    const h = Math.max(1, Math.round(art.naturalHeight * zoom));
    const center = shirt.left + shirt.w * placement.centerX;
    const radiusX = placement.wrap ? shirt.w * .282 : 0;
    // Fabric length follows the bust in an arc. Project its lateral ends onto the visible chest.
    const halfWidth = radiusX ? radiusX * Math.sin(Math.min(w / (2 * radiusX), Math.PI / 2)) : w / 2;
    const top = Math.round(shirt.top + shirt.h * placement.centerY - h / 2);
    return { w, h, center, top, radiusX, halfWidth };
  }

  function imprint(shirt, sprite, frame, ink) {
    const { w, h, center, top, radiusX, halfWidth, box, atlas } = frame;
    const { width: sampleW, height: sampleH, data: pixels } = sprite;
    const scaleX = sampleW / w, scaleY = sampleH / h;
    const scaledSample = w !== sampleW || h !== sampleH;
    const margin = Math.ceil(shirt.w * .009) + 2;
    const x0 = Math.max(shirt.left, Math.floor(center - halfWidth) - margin);
    const y0 = Math.max(shirt.top, top - margin);
    const x1 = Math.min(shirt.left + shirt.w, Math.ceil(center + halfWidth) + margin);
    const y1 = Math.min(shirt.top + shirt.h, top + (frame.viewHeight ?? h) + margin);
    if (x1 <= x0 || y1 <= y0) return null;

    const ctx = surface(x1 - x0, y1 - y0);
    const patch = ctx.createImageData(ctx.canvas.width, ctx.canvas.height);
    const output = patch.data;
    const solid = inkColor(ink);
    const stride = shirt.width;
    const radius = Math.max(1, Math.round(shirt.w * .010));
    const light = shirt.light;
    const sourceX = atlas ? null : Float32Array.from({ length: patch.width }, (_, column) => {
      const dx = x0 + column - center;
      return w / 2 + (radiusX ? radiusX * Math.asin(clamp(dx / radiusX, -1, 1)) : dx);
    });

    for (let y = y0; y < y1; y++) {
      let i = y * stride + x0;
      let out = (y - y0) * patch.width * 4;
      for (let x = x0; x < x1; x++, i++, out += 4) {
        if (!shirt.printMask[i]) continue;
        const xL = Math.max(0, x - radius), xR = Math.min(stride - 1, x + radius);
        const yT = Math.max(0, y - radius), yB = Math.min(shirt.height - 1, y + radius);
        const slopeX = (light[y * stride + xR] - light[y * stride + xL]) / shirt.reference;
        const slopeY = (light[yB * stride + x] - light[yT * stride + x]) / shirt.reference;
        const pos = (y - shirt.top) * shirt.w + x - shirt.left;
        const localX = atlas ? (atlas.us[pos] - box.x) / box.w * w - .5 : sourceX[x - x0];
        const localY = atlas ? (atlas.vs[pos] - box.y) / box.h * h - .5 : y - top;
        let u = localX + clamp(slopeX, -.7, .7) * shirt.w * .008;
        let v = localY + clamp(slopeY, -.7, .7) * shirt.w * .005;
        if (scaledSample) {
          if (!(u >= 0 && u < w && v >= 0 && v < h)) continue;
          u = clamp((u + .5) * scaleX - .5, 0, sampleW - 1);
          v = clamp((v + .5) * scaleY - .5, 0, sampleH - 1);
        }
        if (!(u >= -1 && v >= -1 && u < sampleW && v < sampleH)) continue;

        // Bilinear sampling in premultiplied color keeps fine lettering and transparent edges clean.
        const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy;
        let alpha = 0, red = 0, green = 0, blue = 0;
        for (let dy = 0; dy < 2; dy++) {
          const sy = iy + dy;
          if (sy < 0 || sy >= sampleH) continue;
          for (let dx = 0; dx < 2; dx++) {
            const sx = ix + dx;
            if (sx < 0 || sx >= sampleW) continue;
            const p = (sy * sampleW + sx) * 4;
            const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * pixels[p + 3] / 255;
            alpha += weight;
            if (!solid) {
              red += weight * pixels[p]; green += weight * pixels[p + 1]; blue += weight * pixels[p + 2];
            }
          }
        }
        if (!alpha) continue;

        const shade = shirt.shade[light[i]];
        const r = solid ? solid[0] : red / alpha;
        const g = solid ? solid[1] : green / alpha;
        const b = solid ? solid[2] : blue / alpha;
        output[out] = r * shade;
        output[out + 1] = g * shade;
        output[out + 2] = b * shade;
        output[out + 3] = .97 * alpha * shirt.printMask[i];
      }
    }
    ctx.putImageData(patch, 0, 0);
    return { image: ctx.canvas, x: x0, y: y0 };
  }

  async function mount(canvas, options = {}) {
    const owner = activeMounts.get(canvas) || {};
    const revision = Symbol();
    owner.request = revision;
    activeMounts.set(canvas, owner);
    const supplied = options.plate || 'assets/atelier.webp';
    const packagedPlates = { 'assets/atelier.webp': window.MOCKUP_PLATE, 'assets/female-front.webp': window.SB_FEMALE_PLATE };
    const plateSource = supplied.startsWith('data:') ? supplied : window.MOCKUP_LOCAL_SOURCES?.[supplied] || packagedPlates[supplied] || supplied;
    const maskSource = options.mask || window.MOCKUP_MASK;
    const [plate, mask, printMask] = await Promise.all([
      loadImage(plateSource), maskSource ? loadImage(maskSource) : null,
      options.printMask ? loadImage(options.printMask) : null
    ]);
    const w = plate.naturalWidth, h = plate.naturalHeight;
    const photo = readImage(plate, w, h);
    const shirt = measureShirt(photo, mask ? readImage(mask, w, h) : null);
    if (options.positionGuide) shirt.shade.fill(1);
    shirt.printMask = shirt.mask;
    if (printMask) {
      if (printMask.naturalWidth !== w || printMask.naturalHeight !== h) throw new Error('A máscara da estampa não corresponde à foto.');
      const coverage = readImage(printMask, w, h).data;
      shirt.printMask = Uint8Array.from(shirt.mask, (alpha, i) => Math.round(alpha * coverage[i*4] * coverage[i*4+3] / 65025));
    }
    const placement = { centerX: .5, centerY: .39, width: .50, maxHeight: .395, wrap: true };
    const placementOverrides = { ...window.MOCKUP_PLACEMENT, ...options.placement };
    const ctx = canvas.getContext('2d', { alpha: false });
    if (owner.request === revision) {
      canvas.width = w;
      canvas.height = h;
      owner.active = revision;
    }
    const aspect = Number(options.projection?.aspect) > 0 ? Number(options.projection.aspect) : shirt.w / shirt.h;
    const geometry = Object.freeze({ left: shirt.left, top: shirt.top, w: shirt.w, h: shirt.h, width: w, height: h, aspect });
    const projection = options.projection ? window.GarmentProjection.create(options.projection, geometry) : null;
    const identity = (x, y) => ({ x, y });
    const project = projection?.project || identity, unproject = projection?.unproject || identity;
    const viewBounds = projection?.viewBounds || (box => box);
    const backgrounds = new Map();
    let polyester = null;
    const artwork = new Map();
    const aspects = new Map();
    const overlays = new Map();
    const sprites = new WeakMap();
    let sequence = 0;
    let pending = Promise.resolve();
    let state = { fabric: 'black', material: 'cotton', print: null, ink: 'original', scale: 1 };

    function artSource(src) {
      return src.startsWith('data:') ? src : window.PRINT_LOCAL_SOURCES?.[src] || window.PRINT_DATA?.[src] || src;
    }

    function getArtwork(src, imported = false) {
      if (!artwork.has(src)) {
        const loading = loadImage(artSource(src)).then(image => {
          aspects.set(src, image.naturalWidth / image.naturalHeight);
          // An immutable native-resolution bitmap prevents a catalog thumbnail from changing later resampling.
          return imported && window.createImageBitmap ? createImageBitmap(image).catch(() => image) : image;
        }).catch(err => { artwork.delete(src); throw err; });
        artwork.set(src, loading);
      }
      return artwork.get(src);
    }

    function aspectOf(layer) {
      if (Number.isFinite(layer.aspect) && layer.aspect > 0) return layer.aspect;
      if (aspects.has(layer.src)) return aspects.get(layer.src);
      const src = artSource(layer.src || '');
      // The editor may need hit boxes before Image.onload. Local catalog SVGs include a viewBox.
      if (/^data:image\/svg\+xml[,;]/i.test(src)) {
        const split = src.indexOf(',');
        const svg = /;base64/i.test(src.slice(0, split)) ? atob(src.slice(split + 1, split + 2049)) : decodeURIComponent(src.slice(split + 1));
        const match = svg.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
        if (match) {
          const [, , width, height] = match[1].trim().split(/[\s,]+/).map(Number);
          if (width > 0 && height > 0) { aspects.set(layer.src, width / height); return width / height; }
        }
      }
      return 1;
    }

    function onFabric(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 1 || y > 1) return false;
      if (projection) {
        if (!projection.includes(x, y)) return false;
        ({x, y} = project(x, y));
        if (x < 0 || x > 1 || y < 0 || y > 1) return false;
      }
      const col = shirt.left + Math.min(shirt.w - 1, Math.floor(x * shirt.w));
      const row = shirt.top + Math.min(shirt.h - 1, Math.floor(y * shirt.h));
      return shirt.mask[row * w + col] >= 128;
    }

    function bounds(layer) {
      const minWidth = layer.imageId ? 0 : 1 / shirt.w;
      let width = Number.isFinite(layer.w) ? Math.max(minWidth, layer.w) : .25;
      let height = Number.isFinite(layer.h) ? Math.max(1 / shirt.h, layer.h) : width * aspect / aspectOf(layer);
      if (!layer.imageId) {
        const fit = Math.max(1, width, height);
        width /= fit;
        height /= fit;
      }
      const x = Number.isFinite(layer.x) ? layer.x : .5;
      const y = Number.isFinite(layer.y) ? layer.y : .4;
      return { x: x - width / 2, y: y - height / 2, w: width, h: height };
    }

    function projectedFrame(box) {
      const view = viewBounds(box);
      const width = Math.max(1, Math.round(shirt.h * aspect * box.w));
      const height = Math.max(1, Math.round(shirt.h * box.h));
      return {
        w: width, h: height, center: shirt.left + (view.x + view.w / 2) * shirt.w,
        top: Math.floor(shirt.top + view.y * shirt.h), halfWidth: view.w * shirt.w / 2,
        viewHeight: Math.ceil(view.h * shirt.h) + 1, box, atlas: projection.raster()
      };
    }

    function layerFrame(layer) {
      const box = bounds(layer);
      if (projection) return projectedFrame(box);
      const width = Math.max(1, Math.round(shirt.w * box.w));
      return { w: width, h: Math.max(1, Math.round(shirt.h * box.h)), center: shirt.left + (box.x + box.w / 2) * shirt.w, top: Math.round(shirt.top + box.y * shirt.h), radiusX: 0, halfWidth: width / 2 };
    }

    function layoutFrame(art, scale, layout) {
      if (!projection) return legacyFrame(shirt, art, scale, layout);
      const reference = { top: 0, left: 0, h: shirt.h, w: shirt.h * aspect };
      const f = legacyFrame(reference, art, scale, layout);
      return projectedFrame({ x: (f.center - f.halfWidth) / reference.w, y: f.top / reference.h, w: f.halfWidth * 2 / reference.w, h: f.h / reference.h });
    }

    function overlay(key, art, frame, ink, imported) {
      const stamp = [frame.w, frame.h, frame.center, frame.top, frame.radiusX, frame.box?.x, frame.box?.y, frame.box?.w, frame.box?.h, ink].join('|');
      const previous = overlays.get(key);
      if (previous?.art === art && previous.stamp === stamp) return previous.image;
      let width = frame.w, height = frame.h;
      // A tall narrow logo can cover millions of logical pixels vertically. Keep its geometry
      // for clipping and projection, but cap the sampling buffer at 4 megapixels and 8192 px per side.
      const maxPixels = 4 * 1024 * 1024;
      if (imported && (width * height > maxPixels || Math.max(width, height) > 8192)) {
        width = Math.min(width, art.naturalWidth || art.width, 8192);
        height = Math.min(height, art.naturalHeight || art.height, 8192);
        const ratio = Math.min(1, Math.sqrt(maxPixels / (width * height)));
        width = Math.max(1, Math.floor(width * ratio));
        height = Math.max(1, Math.floor(height * ratio));
      }
      let sprite = previous?.art === art && previous.sprite || sprites.get(art);
      if (!sprite || sprite.width !== width || sprite.height !== height) {
        sprite = imported ? readImportedArt(art, width, height) : readImage(art, width, height);
        sprites.set(art, sprite);
      }
      const image = imprint(shirt, sprite, frame, ink);
      overlays.set(key, { art, stamp, image, sprite: imported ? sprite : null });
      return image;
    }

    // Select the nearest visible ink pixel. The painted patches already include fabric occlusion.
    function hitLayer(imageX, imageY, radius = 0) {
      const layers = state.layers;
      if (!Array.isArray(layers)) return null;
      const x = Math.floor(imageX), y = Math.floor(imageY);
      const reach = Math.ceil(clamp(radius, 0, 32));
      let closest = reach * reach + 1, hit = null;
      for (let i = layers.length - 1; i >= 0; i--) {
        const key = layers[i].id ?? i, patch = overlays.get(key)?.image;
        if (!patch) continue;
        const left = Math.max(x - reach, patch.x), top = Math.max(y - reach, patch.y);
        const right = Math.min(x + reach + 1, patch.x + patch.image.width);
        const bottom = Math.min(y + reach + 1, patch.y + patch.image.height);
        if (right <= left || bottom <= top) continue;
        const sample = patch.image.getContext('2d').getImageData(left - patch.x, top - patch.y, right - left, bottom - top);
        for (let row = top; row < bottom; row++) {
          for (let col = left; col < right; col++) {
            const alpha = sample.data[((row - top) * sample.width + col - left) * 4 + 3];
            const distance = (col - x) ** 2 + (row - y) ** 2;
            if (alpha > 16 && distance < closest) {
              if (distance === 0) return key;
              closest = distance;
              hit = key;
            }
          }
        }
      }
      return hit;
    }

    async function paint(config, token) {
      const print = config.print;
      const layout = print?.signatureSrc && uniformLayouts[print.id];
      const layers = config.layers;
      let motif, signature, images;
      try {
        if (layers) images = await Promise.all(layers.map(layer => getArtwork(layer.src, Boolean(layer.imageId))));
        else if (layout) [motif, signature] = await Promise.all([getArtwork(print.mainSrc), getArtwork(print.signatureSrc)]);
        else if (print?.src) motif = await getArtwork(print.src);
      } catch (error) {
        if (token === sequence) throw error;
        return;
      }
      if (token !== sequence || owner.active !== revision) return;
      if (!Object.hasOwn(fabrics, config.fabric)) throw new Error('Cor de tecido inválida.');
      const synthetic = config.material === 'polyester' && (options.garment || config.garment || 'short') === 'short' && !options.technical;
      const backgroundKey = options.positionGuide ? (config.grid ? 'guide-grid' : 'guide') : config.fabric + (synthetic ? '/polyester' : '/cotton');
      if (!backgrounds.has(backgroundKey)) {
        if (synthetic && !polyester) polyester = polyesterLighting(shirt);
        if (backgrounds.size >= 3) {
          const oldest = backgrounds.keys().next().value;
          backgrounds.get(oldest).width = 1;
          backgrounds.delete(oldest);
        }
        backgrounds.set(backgroundKey, options.positionGuide
          ? positioningMap(shirt, projection, config.grid)
          : dye(photo, shirt, config.fabric, synthetic ? polyester : null));
      }
      const used = new Set();
      const prepared = [];
      function add(key, art, frame, ink, imported = false) {
        used.add(key);
        const patch = overlay(key, art, frame, ink, imported);
        if (patch) prepared.push(patch);
      }
      if (layers) {
        for (const [i, layer] of layers.entries()) add(layer.id ?? i, images[i], layerFrame(layer), layer.ink || config.ink, Boolean(layer.imageId));
      } else {
        if (signature) add('signature', signature, layoutFrame(signature, 1, layout.signature), config.ink);
        if (motif) add('motif', motif, layoutFrame(motif, config.scale, { ...(layout ? layout.motif : placement), ...placementOverrides, ...print.placement }), config.ink);
      }
      ctx.drawImage(backgrounds.get(backgroundKey), 0, 0);
      for (const patch of prepared) ctx.drawImage(patch.image, patch.x, patch.y);
      for (const key of overlays.keys()) if (!used.has(key)) overlays.delete(key);
    }

    function set(changes) {
      state = { ...state, ...changes };
      if (Object.hasOwn(changes, 'layers')) state.layers = Array.isArray(changes.layers) ? changes.layers.filter(layer => layer?.src).map(layer => ({ ...layer })) : null;
      else if (Object.hasOwn(changes, 'print')) state.layers = null;
      const scale = Number(state.scale);
      state.scale = Number.isFinite(scale) ? clamp(scale, .25, 2) : 1;
      pending = paint(state, ++sequence);
      return pending;
    }

    async function exportBlob() {
      let frame;
      do { frame = pending; await frame; } while (frame !== pending);
      if (owner.active !== revision) throw new Error('Este manequim foi substituído.');
      return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Não foi possível exportar a prévia.')), 'image/png'));
    }

    if (!options.deferFirstFrame) await set({});
    return { set, cancelPending: () => { ++sequence; }, exportBlob, geometry, bounds, onFabric, project, unproject, viewBounds, hitLayer };
  }

  window.Mockup = { mount };
})();
