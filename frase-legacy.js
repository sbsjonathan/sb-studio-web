// Projects exported before uniform 03 used live text from the old CDR decoder.
(() => {
  'use strict';

  const lines = ['Placa&', 'iPhone&', 'Reparo&', 'SB Apple'];
  const baselines = [134.8217, 297.7336, 490.8135, 653.7254];
  function originalCrop(image) {
    if (!image.svg?.includes('Swis721 Hv BT')) return;
    const outer = new DOMParser().parseFromString(image.svg, 'image/svg+xml').documentElement;
    const page = outer.firstElementChild;
    const only = (el, attrs) => Array.from(el.attributes).every(a => attrs.includes(a.name));
    const svgAttrs = ['xmlns', 'xmlns:xlink', 'viewBox', 'width', 'height', 'version'];
    if (outer.localName !== 'svg' || outer.childElementCount !== 1 || page?.localName !== 'svg' ||
        !only(outer, svgAttrs) || !only(page, svgAttrs)) return;
    const box = el => (el.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const [left, top, width, height] = box(outer);
    const [, , pageW, pageH] = box(page);
    const vpW = Number(page.getAttribute('width')), vpH = Number(page.getAttribute('height'));
    if (![left,top,width,height].every(Number.isInteger) || left < 0 || top < 0 ||
        width !== image.width || height !== image.height || left+width > vpW || top+height > vpH ||
        !(pageW > 0 && pageH > 0) || Math.max(vpW,vpH) !== 2304) return;
    const indexes = [];
    for (const text of page.children) {
      const span = text.firstElementChild;
      if (text.localName !== 'text' || text.childElementCount !== 1 || span.localName !== 'tspan' ||
          span.childElementCount || !only(text,['x','y','style']) || text.getAttribute('style')?.trim() ||
          !only(span,['font-family','font-size','fill']) || span.getAttribute('font-family') !== 'Swis721 Hv BT' ||
          Number(span.getAttribute('font-size')) !== 162 || span.getAttribute('fill') !== '#ffffff' ||
          Number(text.getAttribute('x')) !== 11.2612) return;
      const index = lines.indexOf(span.textContent.trim());
      if (index < 0 || Number(text.getAttribute('y')) !== baselines[index] ||
          text.textContent.trim() !== lines[index]) return;
      indexes.push(index);
    }
    const whole = indexes.join(',') === '0,1,2,3';
    if (indexes.length !== 1 && !whole) return;
    // The inner viewport is in typographic points, while the outer crop is in pixels.
    return {index:whole ? -1 : indexes[0], x:left+width/2, y:top+height/2, w:width, h:height,
      cmPerPixel:Math.max(pageW/vpW, pageH/vpH)*2.54/72, viewport:page.getAttribute('viewBox')};
  }

  function bounds(rows) {
    const left = Math.min(...rows.map(r => r.x-r.w/2)), right = Math.max(...rows.map(r => r.x+r.w/2));
    const top = Math.min(...rows.map(r => r.y-r.h/2)), bottom = Math.max(...rows.map(r => r.y+r.h/2));
    return {x:(left+right)/2, y:(top+bottom)/2, w:right-left, h:bottom-top};
  }

  function nativeRows(catalog) {
    const panel = window.SBPackage.panelFor(catalog, 'front');
    return lines.map((name, i) => {
      const layer = catalog.sides.front.find(item => item.imageId === 'img-p1-'+(i+1));
      const image = catalog.images.find(item => item.id === layer?.imageId);
      if (layer?.name !== name || !image?.svg?.includes('<path') || image.svg.includes('<text')) return null;
      const w = layer.w*panel.widthCm;
      return {image, x:layer.x*panel.widthCm, y:layer.y*panel.lengthCm, w, h:w*image.height/image.width};
    });
  }

  function fitGroup(layers, matches, panel, native, envelope) {
    if (layers.length !== lines.length) return;
    const crops = layers.map(layer => matches.get(layer.imageId));
    if (new Set(crops.map(crop => crop.index)).size !== lines.length ||
        crops.some(crop => crop.viewport !== crops[0].viewport)) return;
    const original = bounds(crops);
    const unit = layers[0].w*panel.widthCm/crops[0].w;
    const cx = layers[0].x*panel.widthCm - (crops[0].x-original.x)*unit;
    const cy = layers[0].y*panel.lengthCm - (crops[0].y-original.y)*unit;
    // Only repair automatic spacing. A separately moved or scaled line is intentional.
    if (layers.some((layer, i) => {
      const crop = crops[i];
      return Math.abs(layer.x*panel.widthCm-cx-(crop.x-original.x)*unit) > 0.015 ||
        Math.abs(layer.y*panel.lengthCm-cy-(crop.y-original.y)*unit) > 0.015 ||
        Math.abs(layer.w*panel.widthCm-crop.w*unit) > 0.015;
    })) return;
    const scale = unit/crops[0].cmPerPixel;
    const positions = crops.map(crop => {
      const row = native[crop.index];
      return {x:(cx+(row.x-envelope.x)*scale)/panel.widthCm, y:(cy+(row.y-envelope.y)*scale)/panel.lengthCm,
        w:row.w*scale/panel.widthCm};
    });
    if (positions.every(p => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && p.w > 0 && p.w <= 2)) {
      layers.forEach((layer,i) => Object.assign(layer,positions[i]));
    }
  }

  async function wholeImage(rows, envelope) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', [0,0,envelope.w,envelope.h].join(' '));
    svg.setAttribute('width', '2304');
    svg.setAttribute('height', String(2304*envelope.h/envelope.w));
    for (const row of rows) {
      const node = new DOMParser().parseFromString(row.image.svg,'image/svg+xml').documentElement;
      node.setAttribute('x', row.x-row.w/2-envelope.x+envelope.w/2);
      node.setAttribute('y', row.y-row.h/2-envelope.y+envelope.h/2);
      node.setAttribute('width', row.w);
      node.setAttribute('height', row.h);
      svg.appendChild(node);
    }
    return window.SBPackage.importImage(new Blob([new XMLSerializer().serializeToString(svg)], {type:'image/svg+xml'}), {trim:false});
  }

  // The photo-only studio has its own collection. Its old Corel text
  // reference is needed only when repairing a recognized legacy project.
  let referenceCatalog;
  function loadScript(src) {
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.onload = () => { script.remove(); resolve(); };
      script.onerror = () => { script.remove(); reject(new Error(src)); };
      script.src = src;
      document.head.append(script);
    });
  }
  async function getReferenceCatalog() {
    if (window.SBUniformCatalog) return window.SBUniformCatalog;
    referenceCatalog ??= (async () => {
      if (!window.SBCorelUniformes) await loadScript('./corel-uniformes.js');
      await loadScript('./catalog.js');
      return window.SBUniformCatalog;
    })().catch(error => { referenceCatalog = null; throw error; });
    return referenceCatalog;
  }

  async function restore(pkg) {
    if (pkg?.version !== 2) return;
    const matches = new Map();
    for (const image of pkg.images) {
      const crop = originalCrop(image);
      if (crop) matches.set(image.id,crop);
    }
    if (!matches.size) return;
    // A saved project is self-contained. If this installation lacks the new catalogue,
    // keep its embedded art usable and let a subsequent open retry the upgrade.
    let entry;
    try { entry = await (await getReferenceCatalog()).get('uniforme-03'); } catch { return; }
    const rows = nativeRows(entry.pkg);
    if (rows.some(row => !row)) return;
    const envelope = bounds(rows);
    const whole = [...matches.values()].some(crop => crop.index === -1) ? await wholeImage(rows,envelope) : null;
    for (const [side, layers] of Object.entries(pkg.sides)) {
      const panel = window.SBPackage.panelFor(pkg,side);
      const lineLayers = layers.filter(layer => (matches.get(layer.imageId)?.index ?? -1) >= 0);
      if (lineLayers.length === lines.length) fitGroup(lineLayers, matches, panel, rows, envelope);
      else for (const group of pkg.groups?.[side] || []) {
        fitGroup(lineLayers.filter(layer => group.layerIds.includes(layer.id)), matches, panel, rows, envelope);
      }
      for (const layer of layers) {
        const crop = matches.get(layer.imageId);
        if (crop?.index === -1) {
          const width = layer.w * envelope.w/(crop.w*crop.cmPerPixel);
          if (width > 0 && width <= 2) layer.w = width;
        }
      }
    }
    for (const image of pkg.images) {
      const crop = matches.get(image.id);
      if (!crop) continue;
      const {src,svg,width,height} = crop.index === -1 ? whole : rows[crop.index].image;
      Object.assign(image,{src,svg,width,height});
    }
  }

  window.SBFraseLegacy = {restore};
})();
