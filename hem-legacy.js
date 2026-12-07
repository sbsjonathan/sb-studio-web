// Whole-page imports from the original uniform collection included a chest design
// and a lower signature in the same SVG. The crops below are in its inner viewport.
(() => {
  'use strict';

  const pages = {
    '1266x2236': ['bcd8ea88d9ba9e738928b4574aaa8787b40f0399e3bef668d6c507ffb5888689', [775,34,524,1761], [33,2141,319,129]],
    '1006x2181': ['77df4442c021a3b20e1fbaa44e2ab49547e9d1cd82b6b87ca3c99e22edc97321', [857,33,181,427], [32,2103,271,111]],
    '1484x2238': ['a231943b51ebac2023f8a59efbb29a1a462db3cd21c27cccc4e1045e9d877baf', [1174,33,343,328], [33,2159,275,112]],
    '1239x2238': ['e611d66a04f958c5aa34d4cba9192eaa4b207035cebb12d25241126fd2c14bf6', [784,33,488,1603], [33,2135,332,136]],
    '1481x2238': ['656089d11e6b69fd99823032a6324da551a97fad99ea63cf9d8e27e7f949c71b', [369,33,1145,582], [33,2162,265,109]]
  };
  const signatureName = 'Assinatura inferior';
  const pending = new WeakMap();

  function uniqueId(ids, source, suffix) {
    const stem = source.slice(0,76) + '-' + suffix;
    let id = stem;
    for (let i = 2; ids.has(id); ++i) id = stem + '-' + i;
    ids.add(id);
    return id;
  }

  function chestPosition(original, [x,y,w,h], full, panel) {
    return {
      x:original.x + (x + w/2 - full[0] - full[2]/2) * original.w/full[2],
      y:original.y + (y + h/2 - full[1] - full[3]/2) * original.w/full[2] * panel.widthCm/panel.lengthCm,
      w:original.w * w/full[2]
    };
  }

  function hasExtraInk(bitmap, full, crops) {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.naturalWidth; canvas.height = bitmap.naturalHeight;
    try {
      const ctx = canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(bitmap,0,0);
      for (const [x,y,w,h] of crops) ctx.clearRect(x-full[0],y-full[1],w,h);
      const {data} = ctx.getImageData(0,0,canvas.width,canvas.height);
      return new Uint32Array(data.buffer,data.byteOffset,data.length/4).some(pixel => pixel !== 0);
    } finally { canvas.width = 0; }
  }

  function croppedImage(bitmap, outer, full, rect, signature, id, name, paddedChest = false) {
    const [x,y,width,height] = paddedChest ? full : rect;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    try {
      const ctx = canvas.getContext('2d');
      // Copy only the approved design/mark. Even a padded crop has no old hem ink.
      ctx.drawImage(bitmap, rect[0]-full[0], rect[1]-full[1], rect[2], rect[3],
        rect[0]-x, rect[1]-y, rect[2], rect[3]);
      const vector = outer.cloneNode(true);
      const drawing = vector.firstElementChild, groups = [...drawing.children];
      const mark = groups.at(-1);
      for (const node of groups) if ((node === mark) !== signature) node.remove();
      vector.setAttribute('viewBox', [x,y,width,height].join(' '));
      vector.setAttribute('width', width); vector.setAttribute('height', height);
      return {id, name, width, height, src:canvas.toDataURL('image/png'), svg:new XMLSerializer().serializeToString(vector)};
    } finally { canvas.width = 0; }
  }

  async function splitImage(pkg, image, layers, spec, panel, ids) {
    const keepOriginal = Object.entries(pkg.sides).some(([face,items]) =>
      face !== 'front' && items.some(layer => layer.imageId === image.id));
    if (pkg.sides.front.length + layers.length > 256 || pkg.images.length + (keepOriginal ? 2 : 1) > 128) return;
    const [hash, chest, hem] = spec;
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(image.svg));
    if (Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('') !== hash) return;
    const outer = new DOMParser().parseFromString(image.svg,'image/svg+xml').documentElement;
    const full = outer.getAttribute('viewBox').split(/\s+/).map(Number);
    const poses = Object.entries(pkg.overrides).filter(([key]) => key.split('/')[1] === 'front');
    const changes = layers.map(layer => {
      const base = chestPosition(layer,chest,full,panel);
      const overrides = poses.filter(([,values]) => values[layer.id]).map(([,values]) => {
        const oldPatch = values[layer.id];
        const next = chestPosition({...layer,...oldPatch},chest,full,panel);
        const patch = Object.fromEntries(Object.entries(next).filter(([key,value]) => key in oldPatch || value !== base[key]));
        return {values, next, patch};
      });
      return {layer,base,overrides};
    });
    // A chest centre outside the panel is valid ink in an old page with transparent
    // padding. Retain that canvas in every pose to preserve its visible placement.
    const padded = changes.some(({base,overrides}) => [base,...overrides.map(o => o.next)].some(p =>
      p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1));
    const bitmap = new Image();
    bitmap.src = image.src;
    await bitmap.decode();
    if (bitmap.naturalWidth !== full[2] || bitmap.naturalHeight !== full[3] || hasExtraInk(bitmap,full,[chest,hem])) return;
    const body = croppedImage(bitmap,outer,full,chest,false,uniqueId(ids,image.id,'peito'),image.name,padded);
    const mark = croppedImage(bitmap,outer,full,hem,true,uniqueId(ids,image.id,'barra'),signatureName);
    const size = im => im.src.length + (im.svg?.length || 0);
    const bytes = pkg.images.reduce((sum,im) => sum+size(im), 0) + size(body) + size(mark) - (keepOriginal ? 0 : size(image));
    if (bytes > 64*1024*1024 || ![body,mark].every(im => im.src.startsWith('data:image/png;base64,'))) return;
    const position = window.SBPackage.hemSignature.fit(panel,mark.width/mark.height);
    if (!keepOriginal) pkg.images.splice(pkg.images.indexOf(image),1);
    pkg.images.push(body,mark);
    for (const {layer,base,overrides} of changes) {
      layer.imageId = body.id;
      if (!padded) {
        Object.assign(layer,base);
        for (const {values,patch} of overrides) values[layer.id] = patch;
      }
      const id = uniqueId(ids,layer.id,'barra');
      pkg.sides.front.splice(pkg.sides.front.indexOf(layer)+1,0,{id,imageId:mark.id,name:signatureName,...position,fixedHem:true});
    }
  }

  async function restore(pkg) {
    if (pkg.version !== 2 || !globalThis.crypto?.subtle) return;
    const panel = window.SBPackage.panelFor(pkg,'front');
    const candidates = pkg.images.filter(im => im.svg && pages[im.width+'x'+im.height]);
    if (!candidates.length) return;
    try { window.SBPackage.hemSignature.center(panel); } catch { return; }
    const ids = new Set([...pkg.images,...Object.values(pkg.sides).flat(),...Object.values(pkg.groups || {}).flat()].map(item => item.id));
    for (const image of candidates) {
      const layers = pkg.sides.front.filter(l => !l.fixedHem && l.imageId === image.id);
      if (layers.length) await splitImage(pkg,image,layers,pages[image.width+'x'+image.height],panel,ids);
    }
  }

  function restoreWholePages(pkg) {
    if (!pending.has(pkg)) pending.set(pkg,restore(pkg).finally(() => pending.delete(pkg)));
    return pending.get(pkg);
  }
  window.SBHemLegacy = {restoreWholePages};
})();
