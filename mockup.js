(() => {
  'use strict';

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const smoothstep = (low, high, value) => {
    const t = clamp((value - low) / (high - low), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const fabrics = {
    black: { name:'Preto', color:'#202123', rgb:[34,35,37], contrast:1.4, sheen:21 },
    white: { name:'Branca', color:'#f2f1ee', rgb:[238,238,236], contrast:.66, sheen:0 },
    blue: { name:'Azul', color:'#364f9b', rgb:[37,77,151], contrast:1.06, sheen:12 },
    red: { name:'Vermelho', color:'#b43c41', rgb:[166,40,49], contrast:1.06, sheen:12 },
    yellow: { name:'Amarelo claro', color:'#f7eb9c', rgb:[247,235,156], contrast:.73, sheen:2 },
    green: { name:'Verde', color:'#205447', rgb:[32,84,71], contrast:1.05, sheen:9 },
    brown: { name:'Marrom', color:'#704732', rgb:[112,71,50], contrast:1.03, sheen:9 },
    marsala: { name:'Marsala', color:'#763348', rgb:[118,51,72], contrast:1.04, sheen:9 },
    gray: { name:'Cinza', color:'#828486', rgb:[130,132,134], contrast:.88, sheen:6 },
    offwhite: { name:'Off-white', color:'#e5decc', rgb:[229,222,204], contrast:.68, sheen:0 }
  };
  const presetByColor = new Map(Object.entries(fabrics).map(([id, fabric]) => [fabric.color, id]));

  function fabricKey(value) {
    if (typeof value !== 'string') return null;
    if (Object.hasOwn(fabrics, value)) return value;
    if (value.length !== 7 || !/^#[0-9a-f]{6}$/i.test(value)) return null;
    const hex = value.toLowerCase();
    return presetByColor.get(hex) || hex;
  }

  function customDye(hex) {
    const channels = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
    // Even a black textile reflects a little studio light. Keep highlights
    // below clipping so that white and saturated dyes still show the weave.
    const lift = 18*(1-smoothstep(0,64,Math.max(...channels)));
    const rgb = channels.map(c => c+lift-8*smoothstep(216,255,c));
    const brightness = .2126*rgb[0] + .7152*rgb[1] + .0722*rgb[2];
    const pale = smoothstep(20,224,brightness);
    return {rgb, contrast:1.36-.69*pale, sheen:19*(1-pale)};
  }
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
    function percentile(fraction) {
      let lum = 0, cumulative = histogram[0];
      while (cumulative < clothPixels * fraction && lum < 255) cumulative += histogram[++lum];
      return lum;
    }
    const reference = Math.max(1, percentile(.60));
    // The two reference cotton shirts have a 10th percentile near .71 of
    // their midtone and a 90th near 1.22. Correct the exposure range of the
    // other plates before interpreting photographed variation as material.
    function exposureGain(expected, measured) {
      const gain = clamp(expected / Math.max(.05, measured), .2, 1.55);
      return Math.abs(gain - 1) < .15 ? 1 : gain;
    }
    const shadowGain = exposureGain(.29, 1 - percentile(.10) / reference);
    const lightGain = exposureGain(.22, percentile(.90) / reference - 1);
    const illumination = Float64Array.from({length:256}, (_, lum) => {
      if (shadowGain === 1 && lightGain === 1) return lum / reference;
      const delta = lum / reference - 1;
      let ratio = 1 + delta * (delta < 0 ? shadowGain : lightGain);
      if (shadowGain < .8 && ratio < .72) {
        const depth = .72 - ratio;
        ratio -= 1.2 * depth * smoothstep(0, .19, depth);
      }
      if (lightGain < 1 && ratio > 1.40) {
        const excess = ratio - 1.40;
        ratio = 1.40 + excess / (1 + excess / .20);
      }
      return Math.max(.025, ratio);
    });
    const shirt = {mask, light, textileLight:light, foldLight:light, reference, illumination,
      edges:clothEdgeSamples(mask, width, height),
      left, top, w:right-left+1, h:bottom-top+1, width, height};
    if (reference < 48) {
      // In a dark jersey a single camera code value used to pull the lettering
      // sideways. Separate the relief of the folds from photographed fiber detail.
      const normalized = Uint8ClampedArray.from(light, lum => 128 * illumination[lum]);
      const folds = smoothCloth(shirt, normalized, Math.max(2, Math.round(shirt.h * .007)));
      const yarn = smoothCloth(shirt, normalized, 1);
      for (let i = 0; i < count; i++) normalized[i] = .25 * normalized[i] + .55 * yarn[i] + .20 * folds[i];
      shirt.textileLight = normalized;
      shirt.foldLight = folds;
      shirt.reference = 128;
      shirt.illumination = Float64Array.from({length:256}, (_, lum) => lum / 128);
    }
    shirt.shade = Float32Array.from(shirt.illumination, ratio => clamp(.19 + .78 * Math.pow(ratio, .85), .28, 1.12));
    return shirt;
  }

  // At a curl or a seam a photograph already mixes the cloth with its
  // surroundings. Keep a nearby sample of pure cloth for those pixels.
  function clothEdgeSamples(mask, width, height) {
    const offsets = [];
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const distance = dx * dx + dy * dy;
        if (distance > 0 && distance <= 25) offsets.push({dx, dy, distance});
      }
    }
    offsets.sort((a,b) => a.distance - b.distance);
    const pairs = [];
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || mask[i] === 255) continue;
      const x = i % width, y = Math.floor(i / width);
      for (const {dx, dy} of offsets) {
        if (x+dx < 0 || x+dx >= width || y+dy < 0 || y+dy >= height) continue;
        const source = i + dy * width + dx;
        if (mask[source] < 250) continue;
        pairs.push(i, source);
        break;
      }
    }
    return Int32Array.from(pairs);
  }

  // Masked separable filter for illumination; hair, skin, and the studio cannot bleed into the cloth.
  function smoothCloth(shirt, light, radius) {
    const {mask, width} = shirt;
    const clean = new Uint8ClampedArray(light);
    const smooth = new Uint8ClampedArray(light);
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
    soften(light, clean, true);
    soften(clean, smooth, false);
    return smooth;
  }

  function polyesterLighting(shirt) {
    const {textileLight:light, mask, width, height, illumination} = shirt;
    const clean = new Uint8ClampedArray(light);
    const smooth = smoothCloth(shirt, light, Math.max(1, Math.round(shirt.h / 320)));
    const relief = smoothCloth(shirt, smooth, Math.max(2, Math.round(shirt.h * .006)));
    const sheen = new Uint8Array(light.length);
    const small = Math.max(3, Math.round(shirt.h * .018));
    const large = Math.max(2 * small, Math.round(shirt.h * .061));
    const sample = (x, y, fallback) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return fallback;
      const i = y * width + x;
      return mask[i] >= 224 ? illumination[relief[i]] : fallback;
    };
    for (let y = shirt.top; y < shirt.top + shirt.h; y++) {
      for (let x = shirt.left; x < shirt.left + shirt.w; x++) {
        const i = y * width + x;
        if (!mask[i]) continue;
        clean[i] = .70 * smooth[i] + .30 * light[i];
        const level = illumination[relief[i]];
        const near = (sample(x-small,y,level) + sample(x+small,y,level) +
          sample(x,y-small,level) + sample(x,y+small,level)) / 4;
        const far = (sample(x-large,y,level) + sample(x+large,y,level) +
          sample(x,y-large,level) + sample(x,y+large,level)) / 4;
        // Existing ridges and broad, light-facing turns catch the softbox. A flat
        // chest receives only a weak soft return regardless of its X position.
        const ridge = smoothstep(.012, .14, level - near);
        const turn = smoothstep(.015, .18, level - far);
        const facing = smoothstep(.67, 1.24, level);
        const broad = smoothstep(1.00, 1.36, .65 * level + .35 * far);
        // Neutral dielectric reflection, in 12-bit linear-light units.
        sheen[i] = Math.round(facing * (5 + 19 * broad + 49 * turn + 76 * ridge));
      }
    }
    return {clean, sheen};
  }

  const linearValue = Uint16Array.from({length:256}, (_, i) => {
    const v = i / 255;
    return Math.round(4095 * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  });
  const displayValue = Uint8ClampedArray.from({length:4096}, (_, i) => {
    const v = i / 4095;
    return 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
  });

  // The three dark photographic sets have different exposures and noise floors.
  // Calibrate their cotton against the matte studio references, including the
  // relief of the folds in each individual photograph.
  const cottonProfiles = {
    female:      {dark: .90, light: .915, highlight: .72, detail: .63},
    'photo-one': {dark: .87, light: .905, highlight: .64, detail: .35},
    'photo-two': {dark: .88, light: .910, highlight: .68, detail: .40}
  };

  function cottonLighting(shirt, profile, shortSleeves, originalLight) {
    const {mask, textileLight, illumination} = shirt;
    const exposure = originalLight || Uint8ClampedArray.from(textileLight, level => 128 * illumination[level]);
    const broad = originalLight ? null : smoothCloth(shirt, exposure, Math.max(3, Math.round(shirt.h * .014)));
    const fine = originalLight ? null : smoothCloth(shirt, exposure, Math.max(1, Math.round(shirt.h * .0025)));
    const histogram = new Uint32Array(256);
    const fibres = new Int8Array(mask.length);
    const tile = window.SB_COTTON_GRAIN;
    const pitch = 839 / shirt.h;
    const grainGain = Math.min(1, 1/Math.sqrt(pitch));
    const origin = shortSleeves ? 96 : 0;
    const tileAt = (x,y) => tile[(y%96)*96+(x%96)];
    let count = 0;
    for (let i = 0; i < exposure.length; i++) {
      if (!mask[i]) continue;
      if (tile) {
        // Sample photographed yarn at the scale of the garment in this view.
        // Bilinear filtering avoids turning fine fibres into a screen-space grid.
        const phase = shortSleeves ? (exposure[i] - 128) * .035 : 0;
        const u = (i%shirt.width)*pitch+phase+origin, v = Math.floor(i/shirt.width)*pitch+phase*.4+origin;
        const x = Math.floor(u), y = Math.floor(v), fx = u-x, fy = v-y;
        const a = tileAt(x,y)*(1-fx) + tileAt(x+1,y)*fx;
        const b = tileAt(x,y+1)*(1-fx) + tileAt(x+1,y+1)*fx;
        fibres[i] = Math.round((a*(1-fy)+b*fy-128)*grainGain);
      }
      if (originalLight) continue;
      const relief = fine[i] - broad[i];
      // Retain the sharper transitions at a seam or deep fold. Compression
      // grain in an underexposed flat area receives much less local contrast.
      const detail = profile.detail + (1-profile.detail)*smoothstep(8, 28, Math.abs(relief));
      exposure[i] = broad[i] + detail*relief + .23*(exposure[i]-fine[i]);
      if (mask[i] >= 250) { histogram[exposure[i]]++; count++; }
    }
    // The registered light map already has a common photographic key: 128
    // is the midtone and 40 steps correspond to its measured diffuse range.
    if (originalLight) return {levels:exposure, fibres, mid:128, spread:40, shortSleeves};
    const quantile = fraction => {
      let cumulative = 0;
      return histogram.findIndex(n => (cumulative += n) >= fraction * count);
    };
    const mid = quantile(.5);
    return {levels:exposure, fibres, mid, shadow:Math.max(9, mid-quantile(.1)),
      highlight:Math.max(10, quantile(.90)-mid), profile, shortSleeves,
      spread:shortSleeves ? Math.max(16,(quantile(.92)-quantile(.08))*.5) : 0};
  }

  function cottonTone(level, cotton, brightness) {
    const {mid, shadow, highlight, profile} = cotton;
    const delta = level-mid;
    const pale = smoothstep(42, 229, brightness);
    if (cotton.shortSleeves) {
      // A light dye retains coloured shadows. In the lit areas the matte
      // yarn has a soft shoulder rather than an additive, glossy reflection.
      const z = delta / cotton.spread;
      const key = .945-.016*pale;
      if (z < 0) return key - (.66-.17*pale) * -Math.expm1(z*(.55-.30*pale));
      return key + (.52-.423*pale) * -Math.expm1(-z*(.85+.10*pale));
    }
    const middle = profile.dark + (profile.light-profile.dark)*pale;
    // A diffuse shoulder leaves headroom for the knit on a white shirt. In
    // black cotton the same light changes the dye's value without a glossy glint.
    const blend = smoothstep(-.55,.55, 2*delta/(highlight+shadow));
    const spread = shadow + blend*(highlight-shadow);
    const change = (delta/spread)*(.36-.25*pale);
    const limit = delta < 0 ? .70-.32*pale : profile.highlight*(1-pale)+.135*pale;
    return middle + change/Math.hypot(1, change/limit);
  }

  function dye(photo, shirt, fabric, polyester, cotton) {
    const preset = fabrics[fabric];
    const {rgb, contrast, sheen} = preset || customDye(fabric);
    const average = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    const tint = !polyester ? rgb : fabric === 'black' ? [24, 25, 27] :
      rgb.map(channel => {
        const saturated = average + (channel - average) * 1.16;
        return preset ? saturated : clamp(saturated,0,247);
      });
    const tones = new Uint8ClampedArray(256 * 3);
    for (let lum = 0; lum < 256; lum++) {
      const ratio = shirt.illumination[lum];
      if (cotton) {
        const diffuse = cottonTone(lum, cotton, average);
        for (let c = 0; c < 3; c++) tones[lum*3+c] = tint[c]*diffuse;
        continue;
      }
      let diffuse = Math.pow(ratio, contrast + (polyester ? .06 : 0));
      // Camera blacks in the base shirt compress its shadow detail. Light
      // dyes still receive diffuse studio light inside those same creases.
      if (diffuse < .84) {
        const depth = .84 - diffuse;
        diffuse += smoothstep(42, 202, average) * depth * depth / (.46 + depth);
      }
      const highlight = (polyester ? 0 : sheen) * Math.pow(Math.max(0, ratio - .86), 1.45);
      for (let c = 0; c < 3; c++) {
        const light = tint[c] * diffuse + highlight;
        // Reserve highlight detail in pale dyes and headroom for polyester's
        // specular reflection. The curve joins the diffuse response smoothly.
        const headroom = 248 - tint[c];
        tones[lum * 3 + c] = tint[c] >= 196 && light > tint[c]
          ? tint[c] + headroom * (1 - Math.exp(-(light - tint[c]) / headroom))
          : light;
      }
    }
    const pixels = new Uint8ClampedArray(photo.data);
    const levels = cotton ? cotton.levels : polyester ? polyester.clean : shirt.textileLight;
    const edges = shirt.edges;
    let edge = 0;
    for (let i = 0; i < shirt.mask.length; i++) {
      const opacity = shirt.mask[i];
      if (!opacity) continue;
      let sample = i;
      if (edges[edge] === i) { sample = edges[edge + 1]; edge += 2; }
      const p = i * 4, t = levels[sample] * 3, alpha = opacity / 255;
      for (let c = 0; c < 3; c++) {
        const diffuse = tones[t + c];
        const value = cotton ? diffuse + (cotton.shortSleeves ? 2.1+.009*diffuse : 1.35+.0055*diffuse)*cotton.fibres[sample]/22 :
          polyester ? displayValue[Math.min(4095, linearValue[diffuse] + polyester.sheen[sample])] : diffuse;
        if (opacity === 255) pixels[p + c] = value;
        else {
          const foreground = clamp(photo.data[p + c] - alpha * photo.data[sample * 4 + c], 0, 255 - opacity);
          pixels[p + c] = foreground + alpha * value;
        }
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

  function photoGrid(shirt, projection, panel, sleeve) {
    const {left,top,w,h} = shirt;
    const ctx = surface(w,h), pixels = ctx.createImageData(w,h);
    const atlas = projection?.raster(), mask = sleeve ? shirt.mask : (shirt.bodyInkMask || shirt.printMask);
    const stepX = panel ? 5/panel.widthCm : .1, stepY = panel ? 5/panel.lengthCm : .1;
    for (let y=0;y<h;y++) {
      for (let x=0;x<w;x++) {
        const i=y*w+x, pixel=(top+y)*shirt.width+left+x;
        const coverage=sleeve && projection?.useSleeveMask ? Math.max(0,mask[pixel]-shirt.printMask[pixel]) : mask[pixel];
        if (!coverage) continue;
        const u=atlas ? atlas.us[i] : (x+.5)/w, v=atlas ? atlas.vs[i] : (y+.5)/h;
        if (!Number.isFinite(u)) continue;
        // The grid follows the projected cloth. Local derivatives keep the lines legible
        // when the print panel is seen almost edge-on along a sleeve.
        const right=x+1<w && Number.isFinite(atlas?.us[i+1]) ? i+1 : i;
        const below=y+1<h && Number.isFinite(atlas?.us[i+w]) ? i+w : i;
        const du=atlas ? Math.max(.1/w,Math.hypot(atlas.us[right]-u,atlas.us[below]-u)) : 1/w;
        const dv=atlas ? Math.max(.1/h,Math.hypot(atlas.vs[right]-v,atlas.vs[below]-v)) : 1/h;
        const dx=u-.5, xLine=Math.abs(dx-Math.round(dx/stepX)*stepX)/du;
        const yLine=Math.abs(v-Math.round(v/stepY)*stepY)/dv;
        const center=Math.abs(dx)/du<1.65, distance=Math.min(xLine,yLine);
        const opacity=clamp((center ? 2.0 : 1.45)-distance,0,1);
        if (!opacity) continue;
        const p=i*4;
        const lighting=shirt.shade[shirt.foldLight[(top+y)*shirt.width+left+x]];
        // A weave guide receives the same softbox and cast shadows as the artwork.
        pixels.data[p]=(center?232:202)*lighting; pixels.data[p+1]=(center?186:208)*lighting; pixels.data[p+2]=(center?118:206)*lighting;
        pixels.data[p+3]=opacity*coverage*(center?.86:.71)*clamp(lighting,.40,1);
      }
    }
    ctx.putImageData(pixels,0,0);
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
    const { w, h, center, top, radiusX, halfWidth, box } = frame;
    // The historical ink mask isolates the body panel. A sleeve has its
    // own registered surface, clipped by the photograph's actual cloth mask.
    const inkMask = frame.sleeve ? shirt.mask : (shirt.bodyInkMask || shirt.printMask);
    const atlasLeft = shirt.left + (frame.inkOffset?.x || 0), atlasTop = shirt.top + (frame.inkOffset?.y || 0);
    const { width: sampleW, height: sampleH, data: pixels } = sprite;
    const scaleX = sampleW / w, scaleY = sampleH / h;
    const scaledSample = w !== sampleW || h !== sampleH;
    const margin = Math.ceil(shirt.w * .009) + 2;
    const x0 = Math.max(shirt.left, Math.floor(center - halfWidth) - margin);
    const y0 = Math.max(shirt.top, top - margin);
    const x1 = Math.min(shirt.left + shirt.w, Math.ceil(center + halfWidth) + margin);
    const y1 = Math.min(shirt.top + shirt.h, top + (frame.viewHeight ?? h) + margin);
    if (x1 <= x0 || y1 <= y0) return null;

    const width = x1 - x0, height = y1 - y0;
    // Supersample the printed patch, keeping the cloth analysis at photographic
    // resolution. A small chest badge can then have hundreds of samples at zoom.
    const density = Math.min(frame.inkDensity || 1, Math.sqrt(3000000/(width*height)));
    const ctx = surface(Math.ceil(width*density), Math.ceil(height*density));
    const patch = ctx.createImageData(ctx.canvas.width, ctx.canvas.height);
    const atlas = frame.rasterRegion
      ? frame.rasterRegion(x0-atlasLeft,y0-atlasTop,patch.width,patch.height,density)
      : frame.atlas;
    const output = patch.data;
    const solid = inkColor(ink);
    const stride = shirt.width;
    const radius = Math.max(1, Math.round(shirt.w * .010));
    const light = shirt.foldLight;
    const sourceX = atlas ? null : Float32Array.from({ length: patch.width }, (_, column) => {
      const dx = x0 + (column+.5)/density - .5 - center;
      return w / 2 + (radiusX ? radiusX * Math.asin(clamp(dx / radiusX, -1, 1)) : dx);
    });

    for (let py = 0; py < patch.height; py++) {
      const y = Math.min(y1-1, y0 + Math.floor((py+.5)/density));
      let out = py * patch.width * 4;
      for (let px = 0; px < patch.width; px++, out += 4) {
        const x = Math.min(x1-1, x0 + Math.floor((px+.5)/density));
        const i = y * stride + x;
        const coverage = frame.useSleeveMask ? Math.max(0, shirt.mask[i] - shirt.printMask[i]) : inkMask[i];
        if (!coverage) continue;
        const col = x - atlasLeft, row = y - atlasTop;
        if (atlas && (col < 0 || col >= shirt.w || row < 0 || row >= shirt.h)) continue;
        const pos = frame.rasterRegion ? py * patch.width + px : row * shirt.w + col;
        let u, v;
        if (frame.registeredCloth) {
          // Adjacent pieces of artwork sample the exact same point on the cloth.
          // Photography supplies the fold shading, including across separated letters.
          const s = (atlas.us[pos] - box.x) / box.w, t = (atlas.vs[pos] - box.y) / box.h;
          // The border also has fractional coverage when the vector's viewBox
          // touches its ink. Include transparent samples beyond the crop.
          u = s * sampleW - .5;
          v = t * sampleH - .5;
          if (!(u > -1 && u < sampleW && v > -1 && v < sampleH)) continue;
        } else {
          const xL = Math.max(0, x - radius), xR = Math.min(stride - 1, x + radius);
          const yT = Math.max(0, y - radius), yB = Math.min(shirt.height - 1, y + radius);
          const slopeX = (light[y * stride + xR] - light[y * stride + xL]) / shirt.reference;
          const slopeY = (light[yB * stride + x] - light[yT * stride + x]) / shirt.reference;
          const localX = atlas ? (atlas.us[pos] - box.x) / box.w * w - .5 : sourceX[px];
          const localY = atlas ? (atlas.vs[pos] - box.y) / box.h * h - .5 : y0+(py+.5)/density-.5-top;
          u = localX + clamp(slopeX, -.7, .7) * shirt.w * .008;
          v = localY + clamp(slopeY, -.7, .7) * shirt.w * .005;
          if (scaledSample) {
            u = (u + .5) * scaleX - .5;
            v = (v + .5) * scaleY - .5;
          }
          if (!(u >= -1 && v >= -1 && u < sampleW && v < sampleH)) continue;
        }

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
        output[out + 3] = .97 * alpha * coverage;
      }
    }
    ctx.putImageData(patch, 0, 0);
    return { image: ctx.canvas, x: x0, y: y0, density };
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
    shirt.printMask = shirt.mask;
    if (printMask) {
      if (printMask.naturalWidth !== w || printMask.naturalHeight !== h) throw new Error('A máscara da estampa não corresponde à foto.');
      const coverage = readImage(printMask, w, h).data;
      shirt.printMask = Uint8Array.from(shirt.mask, (alpha, i) => Math.round(alpha * coverage[i*4] * coverage[i*4+3] / 65025));
    }
    if (options.studioRegistration) {
      shirt.bodyInkMask = window.SBStudioInkMask.apply(shirt, options.model, options.side, options.garment);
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
    const editSleeve = options.editSurface==='leftSleeve' || options.editSurface==='rightSleeve';
    let physicalReference = null, physicalMap = null, mapKey = '', gridOverlay = null;
    const geometry = Object.freeze({ left: shirt.left, top: shirt.top, w: shirt.w, h: shirt.h, width: w, height: h,
      get aspect() {
        if (!physicalReference) return aspect;
        return editSleeve ? physicalReference.sleeveWidthCm/physicalReference.sleeveLengthCm : physicalReference.widthCm/physicalReference.lengthCm;
      } });
    const photoProjection = options.projection ? window.GarmentProjection.create(options.projection, geometry) : null;
    let projection = photoProjection, editProjection = photoProjection;
    const identity = (x, y) => ({ x, y });
    const project = (x,y) => editProjection ? editProjection.project(x,y) : identity(x,y);
    const unproject = (x,y) => editProjection ? editProjection.unproject(x,y) : identity(x,y);
    const legacyShortPhoto = () => !physicalReference && options.studioRegistration && (options.garment || 'short') === 'short';
    const viewBounds = box => legacyShortPhoto() ? legacyInkPlane(box).viewBounds(box) : editProjection ? editProjection.viewBounds(box) : box;
    const backgrounds = new Map();
    let polyester = null, cotton = null, cottonLight = null;
    const artwork = new Map();
    const vectorArt = new WeakSet();
    const aspects = new Map();
    const overlays = new Map();
    const sprites = new WeakMap();
    let sequence = 0;
    let pending = Promise.resolve();
    let state = { fabric: 'black', material: 'cotton', print: null, ink: 'original', scale: 1 };

    function mapFor(face = options.side || 'front', model = options.model, reference = physicalReference) {
      let settings = options, key = face + '/' + model;
      if (options.studioRegistration && reference) {
        const sleeve = window.SBPackage.panelDimensions(reference,'leftSleeve',options.garment);
        const bodyAspect = reference.widthCm / reference.lengthCm;
        const sleeveAspect = sleeve.widthCm / sleeve.lengthCm;
        settings = {...options, bodyAspect, sleeveAspect};
        key += '/' + bodyAspect + '/' + sleeveAspect;
      }
      if (!physicalMap || mapKey !== key) {
        physicalMap = window.SBPhysicalProjection.create(shirt, geometry, photoProjection, settings, model, face);
        mapKey = key;
      }
      return physicalMap;
    }
    function setReference(reference, face, model) {
      const next = reference ? mapFor(face,model,reference).body : photoProjection;
      if (next !== projection || reference !== physicalReference) {
        overlays.clear();
        gridOverlay=null;
      }
      physicalReference = reference || null;
      projection = next;
      editProjection = editSleeve && reference ? physicalMap.sleeve(options.editSurface) : next;
    }
    function toPanel(layer, reference, face, model) {
      // Catalogue art is still stored in historical photo coordinates. Lift its
      // visible centre and apparent width onto the measured reference panel.
      const body = mapFor(face,model,reference).body;
      const source = photoProjection?.project(layer.x,layer.y) || identity(layer.x,layer.y);
      const center = body.unproject(source.x,source.y);
      const w = layer.w, h = layer.h || w*aspect/aspectOf(layer);
      const box = {x:layer.x-w/2,y:layer.y-h/2,w,h};
      const shown = photoProjection?.viewBounds(box) || box;
      const left = body.unproject(source.x-shown.w/2,source.y);
      const right = body.unproject(source.x+shown.w/2,source.y);
      return {...layer,x:center.x,y:center.y,w:Math.abs(right.x-left.x),h:undefined,
        aspect:aspectOf(layer),panelAspect:reference.widthCm/reference.lengthCm};
    }

    function artSource(src) {
      return src.startsWith('data:') ? src : window.PRINT_LOCAL_SOURCES?.[src] || window.PRINT_DATA?.[src] || src;
    }

    function getArtwork(src, imported = false, svg) {
      const key = svg || src;
      if (!artwork.has(key)) {
        const loading = (async () => {
          if (svg) {
            const url = URL.createObjectURL(new Blob([svg], {type:'image/svg+xml'}));
            try {
              const image = await loadImage(url);
              vectorArt.add(image);
              return image;
            } catch {
              // Older readers and SVGs with unsupported features retain their PNG preview.
            } finally { URL.revokeObjectURL(url); }
          }
          const image = await loadImage(artSource(src));
          aspects.set(src, image.naturalWidth / image.naturalHeight);
          return imported && window.createImageBitmap ? createImageBitmap(image).catch(() => image) : image;
        })().catch(err => { artwork.delete(key); throw err; });
        artwork.set(key, loading);
      }
      return artwork.get(key);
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
      if (editProjection) {
        if (!editProjection.includes(x, y)) return false;
        ({x, y} = project(x, y));
        if (x < 0 || x > 1 || y < 0 || y > 1) return false;
      }
      const col = shirt.left + Math.min(shirt.w - 1, Math.floor(x * shirt.w));
      const row = shirt.top + Math.min(shirt.h - 1, Math.floor(y * shirt.h));
      return shirt.mask[row * w + col] >= 128;
    }

    function bounds(layer) {
      if (physicalReference && layer.panelAspect && layer.aspect) {
        return window.SBPackage.layerBounds(layer,layer.panelAspect);
      }
      const minWidth = layer.imageId ? 0 : 1 / shirt.w;
      let width = Number.isFinite(layer.w) ? Math.max(minWidth, layer.w) : .25;
      let height = Number.isFinite(layer.h) ? Math.max(1 / shirt.h, layer.h) : width * (layer.panelAspect || geometry.aspect) / aspectOf(layer);
      if (!layer.imageId) {
        const fit = Math.max(1, width, height);
        width /= fit;
        height /= fit;
      }
      const x = Number.isFinite(layer.x) ? layer.x : .5;
      const y = Number.isFinite(layer.y) ? layer.y : .4;
      return { x: x - width / 2, y: y - height / 2, w: width, h: height };
    }

    function legacyInkPlane(box) {
      // V1 records a photo-space centre and apparent width, with no physical ruler.
      // Keep those two authored quantities. Project a single plane through that
      // centre so shadows or a sleeve landmark cannot bend an individual stroke.
      const cx = box.x + box.w/2, cy = box.y + box.h/2;
      const anchor = project(cx,cy);
      const inkPoint = photoProjection?.inkPoint || photoProjection?.project || identity;
      const sampledWidth = Math.max(.01,box.w);
      const a = inkPoint(cx-sampledWidth/2,cy), b = inkPoint(cx+sampledWidth/2,cy);
      const dx = Math.max(.01,(b.x-a.x)*shirt.w);
      const angle = Math.atan(clamp((b.y-a.y)*shirt.h/dx,-.14,.14));
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const yaw = window.SB_MODELS?.find(p => p.id===options.model)?.yaw || 0;
      const planeWidth = dx/(sampledWidth*cos);
      const planeHeight = planeWidth/(aspect*Math.cos(yaw*Math.PI/180));
      const centerX = shirt.left+anchor.x*shirt.w, centerY = shirt.top+anchor.y*shirt.h;
      const u = [Math.min(0,box.x),Math.max(1,box.x+box.w)], v = [Math.min(0,box.y),Math.max(1,box.y+box.h)];
      const points = v.map(t => u.map(s => [
        (centerX+(s-cx)*planeWidth*cos-(t-cy)*planeHeight*sin)/w,
        (centerY+(s-cx)*planeWidth*sin+(t-cy)*planeHeight*cos)/h
      ]));
      return window.GarmentProjection.create({u,v,points},geometry);
    }

    function projectedFrame(box, map = projection, samplingAspect = aspect, artAspect) {
      const view = map.viewBounds(box);
      let width = Math.max(1, Math.round(shirt.h * samplingAspect * box.w));
      let height = Math.max(1, Math.round(shirt.h * box.h));
      const registeredCloth = Boolean(options.studioRegistration && (physicalReference || (legacyShortPhoto() && artAspect)));
      if (registeredCloth && artAspect > 0) {
        const longest = Math.max(width, height, view.w * shirt.w, view.h * shirt.h);
        width = Math.max(1, Math.ceil(longest * Math.min(1, artAspect)));
        height = Math.max(1, Math.ceil(longest * Math.min(1, 1 / artAspect)));
      }
      return {
        w: width, h: height, center: shirt.left + (view.x + view.w / 2) * shirt.w,
        top: Math.floor(shirt.top + view.y * shirt.h), halfWidth: view.w * shirt.w / 2,
        viewHeight: Math.ceil(view.h * shirt.h) + 1, box,
        registeredCloth, useSleeveMask:map.useSleeveMask,
        rasterRegion:options.studioRegistration ? (map.inkRasterRegion || map.rasterRegion) : null,
        atlas:options.studioRegistration ? null : (map.inkRaster ? map.inkRaster() : map.raster()), inkOffset:map.inkOffset?.(box)
      };
    }

    function layerFrame(layer) {
      const box = bounds(layer);
      if (legacyShortPhoto()) return projectedFrame(box,legacyInkPlane(box),aspect,aspectOf(layer));
      if (physicalReference && (layer.surface === 'leftSleeve' || layer.surface === 'rightSleeve')) {
        return {...projectedFrame(box,physicalMap.sleeve(layer.surface),layer.panelAspect,layer.aspect),sleeve:true};
      }
      if (projection) return projectedFrame(box, projection, aspect, layer.aspect);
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
      const stamp = [frame.w, frame.h, frame.center, frame.top, frame.radiusX, frame.box?.x, frame.box?.y, frame.box?.w, frame.box?.h, frame.inkDensity, ink].join('|');
      const previous = overlays.get(key);
      if (previous?.art === art && previous.stamp === stamp) return previous.image;
      let width = Math.ceil(frame.w*(frame.inkDensity || 1)), height = Math.ceil(frame.h*(frame.inkDensity || 1));
      // A tall narrow logo can cover millions of logical pixels vertically. Keep its geometry
      // for clipping and projection, but cap the sampling buffer at 4 megapixels and 8192 px per side.
      const maxPixels = 4 * 1024 * 1024;
      if (imported && (width * height > maxPixels || Math.max(width, height) > 8192)) {
        const ratio = Math.min(1,8192/Math.max(width,height),Math.sqrt(maxPixels / (width * height)));
        width = Math.max(1, Math.floor(width * ratio));
        height = Math.max(1, Math.floor(height * ratio));
      }
      let sprite = previous?.art === art && previous.sprite || sprites.get(art);
      if (!sprite || sprite.width !== width || sprite.height !== height) {
        sprite = imported && !vectorArt.has(art) ? readImportedArt(art, width, height) : readImage(art, width, height);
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
        if (options.editSurface && layers[i].surface && layers[i].surface!==options.editSurface) continue;
        const key = layers[i].id ?? i, patch = overlays.get(key)?.image;
        if (!patch) continue;
        const left = Math.max(x - reach, patch.x), top = Math.max(y - reach, patch.y);
        const right = Math.min(x + reach + 1, patch.x + Math.ceil(patch.image.width/patch.density));
        const bottom = Math.min(y + reach + 1, patch.y + Math.ceil(patch.image.height/patch.density));
        if (right <= left || bottom <= top) continue;
        const sx = Math.floor((left-patch.x)*patch.density), sy = Math.floor((top-patch.y)*patch.density);
        const sample = patch.image.getContext('2d').getImageData(sx, sy,
          Math.ceil((right-patch.x)*patch.density)-sx,Math.ceil((bottom-patch.y)*patch.density)-sy);
        for (let row = top; row < bottom; row++) {
          for (let col = left; col < right; col++) {
            const ix=Math.floor((col+.5-patch.x)*patch.density)-sx, iy=Math.floor((row+.5-patch.y)*patch.density)-sy;
            const alpha = sample.data[(iy*sample.width+ix)*4+3];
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
        if (layers) images = await Promise.all(layers.map(layer => getArtwork(layer.src, Boolean(layer.imageId), options.studioRegistration && layer.svg)));
        else if (layout) [motif, signature] = await Promise.all([getArtwork(print.mainSrc), getArtwork(print.signatureSrc)]);
        else if (print?.src) motif = await getArtwork(print.src);
      } catch (error) {
        if (token === sequence) throw error;
        return;
      }
      if (token !== sequence || owner.active !== revision) return;
      const synthetic = config.material === 'polyester' && (options.garment || config.garment || 'short') === 'short' && !options.technical;
      const backgroundKey = config.fabric + (synthetic ? '/polyester' : '/cotton');
      if (!backgrounds.has(backgroundKey)) {
        if (synthetic && !polyester) polyester = polyesterLighting(shirt);
        const profile = cottonProfiles[options.model];
        if (!synthetic && profile && !cotton) {
          const shortSleeves = (options.garment || config.garment || 'short') === 'short';
          let originalLight = null;
          if (shortSleeves && options.cottonLight && options.side !== 'back') {
            // Load only when this short-sleeve photo is viewed in cotton.
            cottonLight ||= loadImage(options.cottonLight).catch(error => { cottonLight = null; throw error; });
            const original = await cottonLight;
            if (token !== sequence || owner.active !== revision) return;
            if (original.naturalWidth !== w || original.naturalHeight !== h) throw new Error('A luz do algodão não corresponde à foto.');
            const rgba = readImage(original, w, h).data;
            originalLight = new Uint8Array(w*h);
            for (let i=0; i<originalLight.length; i++) originalLight[i] = rgba[i*4];
          }
          cotton = cottonLighting(shirt, profile, shortSleeves, originalLight);
        }
        if (backgrounds.size >= 3) {
          const oldest = backgrounds.keys().next().value;
          backgrounds.get(oldest).width = 1;
          backgrounds.delete(oldest);
        }
        backgrounds.set(backgroundKey, dye(photo, shirt, config.fabric, synthetic ? polyester : null, synthetic ? null : cotton));
      }
      const used = new Set();
      const prepared = [];
      // Zoom, retina displays and full screen can all magnify the original
      // photo. Bound the presentation surface without upsampling all the masks.
      const displayDensity = options.studioRegistration
        ? Math.min(4, Math.sqrt(8388608/(w*h)), Math.max(1, Math.ceil((config.displayHeight || h)/h*2)/2)) : 1;
      function add(key, art, frame, ink, imported = false) {
        used.add(key);
        if (options.studioRegistration) frame.inkDensity = Math.max(2,displayDensity*1.5);
        const patch = overlay(key, art, frame, ink, imported);
        if (patch) prepared.push(patch);
      }
      if (layers) {
        for (const [i, layer] of layers.entries()) add(layer.id ?? i, images[i], layerFrame(layer), layer.ink || config.ink, Boolean(layer.imageId));
      } else {
        if (signature) add('signature', signature, layoutFrame(signature, 1, layout.signature), config.ink);
        if (motif) add('motif', motif, layoutFrame(motif, config.scale, { ...(layout ? layout.motif : placement), ...placementOverrides, ...print.placement }), config.ink);
      }
      const outputW=Math.round(w*displayDensity), outputH=Math.round(h*displayDensity);
      if (canvas.width!==outputW || canvas.height!==outputH) { canvas.width=outputW;canvas.height=outputH; }
      ctx.setTransform(outputW/w,0,0,outputH/h,0,0);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(backgrounds.get(backgroundKey), 0, 0);
      if (options.editSurface && config.grid) {
        if (!gridOverlay) {
          const panel=editSleeve && physicalReference ? window.SBPackage.panelDimensions(physicalReference,options.editSurface,options.garment) : physicalReference;
          gridOverlay=photoGrid(shirt,editProjection,panel,editSleeve);
        }
        ctx.drawImage(gridOverlay,shirt.left,shirt.top);
      }
      for (const patch of prepared) ctx.drawImage(patch.image, patch.x, patch.y, patch.image.width/patch.density, patch.image.height/patch.density);
      for (const key of overlays.keys()) if (!used.has(key)) overlays.delete(key);
      if (layers) {
        const visible = new Set(layers.map(layer => (options.studioRegistration && layer.svg) || layer.src));
        for (const src of artwork.keys()) if (!visible.has(src)) {
          artwork.delete(src);
          aspects.delete(src);
        }
      }
    }

    function set(changes) {
      if (Object.hasOwn(changes, 'fabric')) {
        const key = fabricKey(changes.fabric);
        if (!key) return Promise.reject(new Error('Cor de tecido inválida.'));
        changes = {...changes, fabric:key};
      }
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
    return { set, setReference, toPanel, cancelPending: () => { ++sequence; }, exportBlob, geometry, bounds, onFabric, project, unproject, viewBounds, hitLayer, technical:Boolean(options.technical),referenceBack:Boolean(options.referenceBack),
      designPoint:projection?.designPoint, photoWidth:projection?.widthAt };
  }

  window.Mockup = {mount, fabrics:Object.entries(fabrics).map(([id,{name,color}]) => ({id,name,color}))};
})();
