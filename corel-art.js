(() => {
  'use strict';

  const drawable = new Set(['g', 'a', 'svg', 'use', 'switch', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'image']);
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const graphics = node => Array.from(node.children).filter(child => drawable.has(child.localName));
  const clean = name => String(name || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 240);

  const partLimit = 128;
  const emptyPage = () => Object.assign(Error('Esta página não contém arte visível.'), {code:'EMPTY_PAGE'});

  function candidates(root) {
    let nodes = graphics(root);
    // A document with one layer can still contain several independent groups or paths.
    while (nodes.length === 1 && nodes[0].localName === 'g') nodes = graphics(nodes[0]);
    return nodes.length > 1 && nodes.length <= partLimit ? nodes : [];
  }

  // A path with several subpaths is one Corel/SVG object. Its cutouts belong to it.
  function primitives(node, limit) {
    const result = [], pending = [node];
    while (pending.length && result.length <= limit) {
      const item = pending.pop();
      const children = item.localName === 'g' ? graphics(item) : [];
      if (children.length) {
        if (pending.length + children.length + result.length > limit) return [];
        for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
      } else result.push(item);
    }
    return result.length > 1 && result.length <= limit ? result : [];
  }

  function measure(root) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:fixed;left:-20000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    wrapper.setAttribute('aria-hidden', 'true');
    const shadow = wrapper.attachShadow({mode:'closed'});
    document.body.appendChild(wrapper);
    try {
      shadow.appendChild(root);
      const { x, y, width, height } = root.getBBox();
      if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) throw Error('Não foi possível medir a arte desta página.');
      // getBBox() omits strokes. Use the stroke width in page coordinates, including transforms.
      const rootMatrix = root.getScreenCTM();
      if (!rootMatrix) throw Error('Não foi possível medir a página do CorelDRAW.');
      const inverse = rootMatrix.inverse();
      let pad = Math.max(width, height) * .015;
      for (const item of root.querySelectorAll('path,rect,circle,ellipse,line,polygon,polyline,text,use')) {
        const style = getComputedStyle(item);
        if (style.stroke === 'none') continue;
        const ctm = item.getScreenCTM();
        if (!ctm) continue;
        const m = inverse.multiply(ctm);
        const stretch = Math.hypot(m.a, m.b, m.c, m.d);
        const reach = parseFloat(style.strokeWidth) * stretch * (style.strokeLinejoin === 'miter' ? parseFloat(style.strokeMiterlimit) : 1) / 2;
        if (Number.isFinite(reach)) pad = Math.max(pad, reach);
      }
      if (root.querySelector('filter')) pad = Math.max(pad, Math.max(width, height) * .25);
      if (!(width > 0 || height > 0 || pad > 0)) throw emptyPage();
      return { x:x-pad, y:y-pad, w:width+2*pad, h:height+2*pad };
    } finally { root.remove(); wrapper.remove(); }
  }

  function label(node, index, metadata) {
    const given = node.getAttribute('aria-label') || node.getAttribute('data-name') ||
      node.getAttributeNS('http://www.inkscape.org/namespaces/inkscape', 'label') || metadata?.layerNames?.[index];
    const id = node.getAttribute('id');
    if (clean(given)) return clean(given);
    if (node.localName === 'text' && clean(node.textContent)) return clean(node.textContent);
    if (id && !/^(?:Layer|Group|path|g|svg|rect|image)[-_\d]+$/i.test(id)) return clean(id);
    return (node.localName === 'g' ? 'Camada ' : 'Elemento ') + (index + 1);
  }

  function alphaBounds(rgba, width, height) {
    let xMin = width, yMin = height, xMax = -1, yMax = -1;
    for (let y = 0, i = 3; y < height; ++y) {
      for (let x = 0; x < width; ++x, i += 4) {
        if (rgba[i] === 0) continue;
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
        if (y < yMin) yMin = y;
        yMax = y;
      }
    }
    return xMax < xMin ? null : {x:xMin, y:yMin, w:xMax-xMin+1, h:yMax-yMin+1};
  }

  async function paint(root, surface) {
    const xml = new XMLSerializer().serializeToString(root);
    const url = URL.createObjectURL(new Blob([xml], {type:'image/svg+xml'}));
    try {
      const im = new Image();
      await new Promise((resolve, reject) => { im.onload = resolve; im.onerror = () => reject(Error('Não foi possível desenhar esta página do CorelDRAW.')); im.src = url; });
      const {width, height} = surface, ctx = surface.getContext('2d', {willReadFrequently:true});
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(im, 0, 0, width, height);
      const pixels = ctx.getImageData(0, 0, width, height);
      return alphaBounds(pixels.data, width, height);
    } finally { URL.revokeObjectURL(url); }
  }

  function crop(source, bounds) {
    const cropped = canvas(bounds.w, bounds.h);
    cropped.getContext('2d', {willReadFrequently:true}).drawImage(source, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);
    return cropped;
  }

  function imageAsset(source, name, root, bounds) {
    const id = 'cdr-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
    const src = source.toDataURL('image/png');
    if (!src.startsWith('data:image/png;base64,') || src.length > 32 * 1024 * 1024) throw Error('Esta imagem do CorelDRAW é grande demais para incorporar.');
    // The preview bitmap was cropped in viewport pixels. An outer viewBox
    // applies the identical crop to the original vector paths and transforms.
    const svg = root.ownerDocument.createElementNS(root.namespaceURI,'svg');
    svg.setAttribute('viewBox',[bounds.x,bounds.y,bounds.w,bounds.h].join(' '));
    svg.setAttribute('width',bounds.w); svg.setAttribute('height',bounds.h);
    const drawing = root.cloneNode(true);
    // visitVisible marks sibling graphic branches while splitting Corel objects.
    for (const node of drawing.querySelectorAll('[style]')) {
      if (node.style?.display === 'none' && node.style.getPropertyPriority('display') === 'important') node.remove();
    }
    svg.appendChild(drawing);
    return {id, name, src, width:source.width, height:source.height, svg:new XMLSerializer().serializeToString(svg)};
  }

  function sameInk(original, rebuilt) {
    const a = original.getContext('2d').getImageData(0, 0, original.width, original.height).data;
    const b = rebuilt.getContext('2d').getImageData(0, 0, rebuilt.width, rebuilt.height).data;
    // Canvas rounds premultiplied colours when compositing overlapping antialiased edges.
    for (let i = 0; i < a.length; i += 4) {
      const alphaA = a[i+3], alphaB = b[i+3];
      if (Math.abs(alphaA - alphaB) > 3) return false;
      for (let j = i; j < i+3; ++j) if (Math.abs(a[j]*alphaA-b[j]*alphaB) > 3*255) return false;
    }
    return true;
  }

  async function visitVisible(nodes, fn) {
    const styles = nodes.map(n => n.getAttribute('style'));
    const hide = node => node.style.setProperty('display', 'none', 'important');
    const restore = (node, i) => {
      if (styles[i] === null) node.removeAttribute('style');
      else node.setAttribute('style', styles[i]);
    };
    nodes.forEach(hide);
    try {
      for (const [i, node] of nodes.entries()) {
        restore(node, i);
        try { await fn(node, i); }
        finally { hide(node); }
      }
    } finally { nodes.forEach(restore); }
  }

  function inside(bounds, area) {
    return bounds.x >= area.x && bounds.y >= area.y && bounds.x+bounds.w <= area.x+area.w && bounds.y+bounds.h <= area.y+area.h;
  }

  function partOf(cropped, bounds, area, name, root) {
    const box = {x:(bounds.x-area.x)/area.w, y:(bounds.y-area.y)/area.h, w:bounds.w/area.w, h:bounds.h/area.h};
    return {image:imageAsset(cropped, name, root, bounds), box};
  }

  async function splitGroup(root, surface, area, original, bounds, nodes, sourceGroup) {
    const proof = canvas(original.width, original.height);
    const ctx = proof.getContext('2d', {willReadFrequently:true});
    const result = [];
    let valid = true, bytes = 0;
    try {
      await visitVisible(nodes, async (node, index) => {
        if (!valid) return;
        const box = await paint(root, surface);
        if (!box) return;
        if (!inside(box, bounds)) { valid = false; return; }
        const cropCanvas = crop(surface, box);
        try {
          const name = label(node, index);
          const item = partOf(cropCanvas, box, area, name === sourceGroup.name ? name : clean(sourceGroup.name + ' · ' + name), root);
          bytes += item.image.src.length + item.image.svg.length;
          if (bytes > 64*1024*1024) { valid = false; return; }
          result.push({...item, sourceGroup});
          ctx.drawImage(cropCanvas, box.x-bounds.x, box.y-bounds.y);
        } finally { cropCanvas.width = 0; }
      });
      return valid && result.length > 1 && sameInk(original,proof) ? result : [];
    } finally { proof.width = 0; }
  }

  async function prepare(svg, fileName, metadata, detail = 'layers', isSvg = /\.svg$/i.test(fileName)) {
    const bytes = new TextEncoder().encode(svg);
    if (!bytes.length || bytes.length > 32 * 1024 * 1024) throw Error('A página está vazia ou ultrapassa 32 MB.');
    const blob = window.SBPackage.safeSvg(bytes, {embeddedRaster:true});
    const doc = new DOMParser().parseFromString(await blob.text(), 'image/svg+xml');
    const root = doc.documentElement;
    // libcdr also emits the nonprinting cyan construction guide of the 04.11-B mark.
    for (const id of metadata?.hiddenGroupIds || []) {
      const group = doc.getElementById(id);
      if (group?.localName === 'g') group.remove();
    }
    const nodes = candidates(root);
    // libcdr exports inch-sized pages with coordinates in PostScript points.
    // Other Corel SVG exports also use mm or cm. A pixel-only canvas has no
    // reliable physical size, so it retains the original free-placement behavior.
    const original = new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
    const units = {in:2.54, cm:1, mm:.1, pt:2.54/72, pc:2.54/6};
    const paper = ['width','height'].map(key => {
      const value = /^([\d.]+)\s*(in|cm|mm|pt|pc)$/i.exec((original.getAttribute(key) || '').trim());
      return value ? Number(value[1])*units[value[2].toLowerCase()] : 0;
    });
    const paperBox = (original.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const view = isSvg ? {w:Number(root.getAttribute('width')), h:Number(root.getAttribute('height'))} : measure(root);
    let count = nodes.length;
    const children = nodes.map(node => {
      const descendants = primitives(node, partLimit - count + 1);
      if (descendants.length) count += descendants.length - 1;
      return descendants;
    });
    // Bound memory and draw work for unusually large collections of independent objects.
    const edge = Math.min(2304, Math.floor(Math.sqrt(96000000 / (count + nodes.length + 1))));
    const scale = edge / Math.max(view.w, view.h);
    const width = Math.max(1, Math.round(view.w * scale)), height = Math.max(1, Math.round(view.h * scale));
    // Respect the SVG author's original viewport and clipping. CDR pages often include artwork on the pasteboard.
    if (!isSvg) root.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '));
    root.setAttribute('width', width); root.setAttribute('height', height);
    const surface = canvas(width, height);
    let wholeCanvas, proof;
    try {
      const area = await paint(root, surface);
      if (!area) throw emptyPage();
      wholeCanvas = crop(surface, area);
      const name = clean(String(fileName || '').replace(/\.(?:cdr|svg)$/i, '')) || 'Arte';
      const whole = imageAsset(wholeCanvas, name, root, area);
      let paperArt;
      if (isSvg && paper.every(n => n > 0)) {
        paperArt = {pageWidthCm:paper[0], pageLengthCm:paper[1],
          leftCm:area.x*paper[0]/width, topCm:area.y*paper[1]/height,
          widthCm:area.w*paper[0]/width, heightCm:area.h*paper[1]/height};
      } else if (paper.every(n => n > 0) && paperBox.length === 4 && paperBox[2] > 0 && paperBox[3] > 0) {
        const factor = Math.min(width/view.w, height/view.h);
        const unitX = paper[0]/paperBox[2], unitY = paper[1]/paperBox[3];
        paperArt = {
          pageWidthCm:paper[0], pageLengthCm:paper[1],
          leftCm:(view.x-paperBox[0]+(area.x-(width-view.w*factor)/2)/factor)*unitX,
          topCm:(view.y-paperBox[1]+(area.y-(height-view.h*factor)/2)/factor)*unitY,
          widthCm:area.w*unitX/factor, heightCm:area.h*unitY/factor
        };
      }
      const parts = [], objects = [];
      if (!nodes.length) return {whole, paperArt, parts, objects, canExpand:false};
      proof = canvas(area.w, area.h);
      const proofCtx = proof.getContext('2d', {willReadFrequently:true});
      let totalBytes = whole.src.length + whole.svg.length, objectBytes = 0, valid = true, canExpand = false;
      await visitVisible(nodes, async (node,i) => {
        if (!valid) return;
        const bounds = await paint(root, surface);
        if (!bounds) return;
        const left = bounds.x - area.x, top = bounds.y - area.y;
        // Some blend modes and erasing masks depend on the other layers.
        if (!inside(bounds, area)) { valid = false; return; }
        const part = crop(surface, bounds);
        try {
          const name = label(node,i,metadata);
          const element = partOf(part,bounds,area,name,root);
          totalBytes += element.image.src.length + element.image.svg.length;
          if (totalBytes > 64 * 1024 * 1024) { valid = false; return; }
          proofCtx.drawImage(part, left, top);
          parts.push(element);
          if (children[i].length) canExpand = true;
          if (detail === 'objects' && objectBytes <= 64*1024*1024) {
            const items = children[i].length ? await splitGroup(root,surface,area,part,bounds,children[i],{key:'group-'+i,name}) : [];
            if (!items.length) items.push(element);
            objectBytes += items.reduce((sum,p) => sum + p.image.src.length + p.image.svg.length, 0);
            if (objectBytes <= 64*1024*1024) objects.push(...items);
            else objects.length = 0;
          }
        } finally { part.width = 0; }
      });
      if (!valid || !parts.length || !sameInk(wholeCanvas, proof)) return {whole, paperArt, parts:[], objects:[], canExpand:false};
      return {whole, paperArt, parts:parts.length > 1 ? parts : [], objects:objects.length > parts.length ? objects : [], canExpand};
    } finally {
      surface.width = 0;
      if (wholeCanvas) wholeCanvas.width = 0;
      if (proof) proof.width = 0;
    }
  }

  window.SBCorelArt = {prepare};
})();
