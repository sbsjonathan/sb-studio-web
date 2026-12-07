(() => {
  'use strict';

  const format = 'sb-studio-estampa';
  const bodySides = ['front', 'back'];
  const sides = [...bodySides, 'leftSleeve', 'rightSleeve'];
  const oppositeSide = {front:'back', back:'front', leftSleeve:'rightSleeve', rightSleeve:'leftSleeve'};
  const referenceM = Object.freeze({size:'M', garment:'short', widthCm:52, lengthCm:72, sleeveWidthCm:18, sleeveLengthCm:20, measured:false});
  const emptySides = keys => Object.fromEntries(keys.map(key => [key, []]));
  const filesMax = 64 * 1024 * 1024;
  const imageMax = 24 * 1024 * 1024;
  const validImages = new WeakMap();
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  function requireValue(ok, message) { if (!ok) throw new Error(message); }
  function id(value) {
    requireValue(typeof value === 'string' && /^[a-zA-Z0-9][\w-]{0,95}$/.test(value) && !(value in Object.prototype), 'Identificador inválido no pacote.');
    return value;
  }
  function label(value) {
    requireValue(typeof value === 'string' && value.trim().length > 0 && value.length <= 240 && !/[\x00-\x1f\x7f]/.test(value), 'Nome ausente ou inválido no pacote.');
    return value.trim();
  }
  function uid() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return 'sb-' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  }
  function sideName(side) {
    requireValue(sides.includes(side), 'Lado da peça inválido.');
    return side;
  }
  function viewKey(model, side, garment) {
    requireValue(['short', 'long', 'jacket'].includes(garment), 'Tipo de peça inválido.');
    return [id(model), sideName(side), garment].join('/');
  }
  function dimensions(width, height) {
    requireValue(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 &&
      width <= 8192 && height <= 8192 && width * height <= 24000000, 'A imagem precisa ter até 8.192 px por lado e 24 megapixels.');
  }
  function coords(input, partial = false, nullable = false) {
    requireValue(object(input), 'Posição inválida no pacote.');
    const out = {};
    for (const field of ['x', 'y', 'w']) {
      if (!own(input, field) && partial) continue;
      const n = input[field];
      if (!(nullable && n === null)) {
        const valid = field === 'w' ? n > 0 && n <= 2 : n >= 0 && n <= 1;
        requireValue(typeof n === 'number' && Number.isFinite(n) && valid, 'Posição ou largura fora do intervalo permitido.');
      }
      out[field] = n;
    }
    return out;
  }

  function create(name = 'Nova estampa') {
    return {format, version:2, reference:{...referenceM}, id:uid(), name:label(name), images:[], sides:emptySides(sides), groups:emptySides(sides), overrides:{}};
  }
  function checkedReference(value) {
    requireValue(object(value) && value.size === 'M' && ['short','long','jacket'].includes(value.garment) && typeof value.measured === 'boolean', 'Referência de peça M inválida.');
    const out = {size:'M', garment:value.garment, measured:value.measured};
    for (const key of ['widthCm','lengthCm','sleeveWidthCm','sleeveLengthCm']) {
      requireValue(Number.isFinite(value[key]) && value[key] >= 1 && value[key] <= 200, 'Informe medidas da peça entre 1 e 200 cm.');
      out[key] = value[key];
    }
    return out;
  }
  const referenceFor = pkg => pkg.version === 2 ? pkg.reference : null;
  function panelDimensions(ref, side, garment = ref.garment) {
    if (bodySides.includes(sideName(side))) return {widthCm:ref.widthCm, lengthCm:ref.lengthCm};
    const sameLengthClass = (ref.garment === 'short') === (garment === 'short');
    return {widthCm:ref.sleeveWidthCm, lengthCm:sameLengthClass ? ref.sleeveLengthCm : garment === 'short' ? 20 : 60};
  }
  function panelFor(pkg, side, garment) {
    const ref = referenceFor(pkg);
    return ref ? panelDimensions(ref, side, garment) : null;
  }
  // Physical coordinates on the front panel, as viewed from the front.
  const hemSignature = Object.freeze({
    offsetXCm:-15.445, centerYCm:66.998, widthCm:8.528, heightCm:3.727,
    center(panel) {
      requireValue(panel && panel.widthCm >= 2*Math.abs(this.offsetXCm) + this.widthCm &&
        panel.lengthCm >= this.centerYCm + this.heightCm/2,
        'A assinatura inferior não cabe nas medidas desta frente. Confira a largura e o comprimento da peça.');
      return {x:.5 + this.offsetXCm/panel.widthCm, y:this.centerYCm/panel.lengthCm};
    },
    fit(panel, aspect) {
      requireValue(Number.isFinite(aspect) && aspect > 0, 'Falta a proporção da assinatura inferior.');
      return {...this.center(panel), w:Math.min(this.widthCm, this.heightCm*aspect)/panel.widthCm};
    }
  });

  function fixHemLayer(pkg, layer, position) {
    let changed = layer.fixedHem !== true;
    for (const field of ['x','y','w']) {
      if (Math.abs(layer[field]-position[field]) > 1e-12) {
        layer[field] = position[field];
        changed = true;
      }
    }
    layer.fixedHem = true;
    for (const [key, values] of Object.entries(pkg.overrides)) {
      if (own(values, layer.id)) {
        delete values[layer.id];
        if (!Object.keys(values).length) delete pkg.overrides[key];
        changed = true;
      }
    }
    return changed;
  }
  function alignHemSignature(pkg, layer) {
    const panel = panelFor(pkg,'front');
    requireValue(panel && pkg.sides.front.includes(layer),'Selecione a assinatura na frente da peça.');
    const image = pkg.images.find(im => im.id === layer.imageId);
    return fixHemLayer(pkg,layer,hemSignature.fit(panel,image.width/image.height));
  }
  // Older Corel imports stored objects as independent crops. Match the
  // source SVG canvas AND its original signature bounds to migrate even a
  // single imported object, without moving adjacent artwork or guessing by name.
  const legacyHemPages = [
    {viewBox:'-6.725634508132934 -4.544779472351074 301.9999917602539 522.1947549438477', x:33,y:2141,w:319,h:129},
    {viewBox:'1.8031749629974365 1.8632585906982422 70.2820506286621 31.793365020751953', x:33,y:33,w:2238,h:976},
    {viewBox:'-9.431565589904785 -9.212738342285157 672.7745825195312 1412.3455053710939', x:32,y:2103,w:271,h:111},
    {viewBox:'-9.692598304748536 -9.520670852661134 964.90681640625 1434.5614184570313', x:33,y:2159,w:275,h:112},
    {viewBox:'-5.989100227355955 -5.774473915100096 670.6885180664062 1184.189189453125', x:33,y:2135,w:332,h:136},
    {viewBox:'8.671531410217286 8.828443260192872 176.1809373474121 74.50319534301758', x:33,y:33,w:2223,h:908},
    {viewBox:'-10.306288032531736 -10.175561218261716 996.3393579101562 1484.3509545898437', x:33,y:2162,w:265,h:109}
  ];
  function restoreLegacySignatures(pkg) {
    if (pkg.version !== 2) return;
    const panel = panelFor(pkg,'front');
    // A smaller legacy blank must still open with its original artwork.
    try { hemSignature.center(panel); } catch { return; }
    for (const layer of pkg.sides.front) {
      if (layer.fixedHem) continue;
      const image = pkg.images.find(im => im.id === layer.imageId);
      if (image.id === 'sb-assinatura-inferior-0411b') {
        alignHemSignature(pkg,layer);
        continue;
      }
      if (!image.svg) continue;
      const boxes = image.svg.slice(0,1024).matchAll(/\bviewBox="([^"]+)"/g);
      const crop = boxes.next().value?.[1], canvas = boxes.next().value?.[1];
      const page = legacyHemPages.find(item => item.viewBox === canvas);
      if (!page) continue;
      const [x,y,w,h] = crop.trim().split(/[\s,]+/).map(Number);
      if (w !== image.width || h !== image.height || x < page.x || y < page.y ||
          x+w > page.x+page.w || y+h > page.y+page.h) continue;
      const target = hemSignature.fit(panel,page.w/page.h);
      const cmPerPixel = target.w*panel.widthCm/page.w;
      fixHemLayer(pkg,layer,{
        x:target.x + (x+w/2-page.x-page.w/2)*cmPerPixel/panel.widthCm,
        y:target.y + (y+h/2-page.y-page.h/2)*cmPerPixel/panel.lengthCm,
        w:w*cmPerPixel/panel.widthCm
      });
    }
  }
  // Relative to the printable panel, seen flat. Every view projects this same
  // rectangle. Only the camera or the garment surface can change its outline.
  function layerBounds(layer, panelAspect) {
    const h = layer.w * panelAspect / layer.aspect;
    return {x:layer.x-layer.w/2, y:layer.y-h/2, w:layer.w, h};
  }
  function measureLayer(pkg, layer, side = 'front') {
    const panel = panelFor(pkg, side);
    if (!panel) return null;
    const image = !layer.aspect && pkg.images.find(im => im.id === layer.imageId);
    const aspect = layer.aspect || (image && image.width / image.height);
    requireValue(Number.isFinite(aspect) && aspect > 0, 'Falta a proporção da arte.');
    const lengthCm = layer.panelLengthCm || panel.lengthCm;
    const box = layerBounds({...layer,aspect}, panel.widthCm/lengthCm);
    return {offsetXCm:(layer.x-.5)*panel.widthCm, centerYCm:layer.y*lengthCm,
      widthCm:box.w*panel.widthCm, heightCm:box.h*lengthCm,
      leftCm:box.x*panel.widthCm, topCm:box.y*lengthCm};
  }
  function setReference(pkg, values) {
    const prior = referenceFor(pkg);
    const base = prior || referenceM;
    const next = {...base, ...values};
    if (base.garment !== next.garment && !own(values,'measured')) next.measured = false;
    if (!own(values,'sleeveLengthCm') && (base.garment === 'short') !== (next.garment === 'short')) next.sleeveLengthCm = next.garment === 'short' ? 20 : 60;
    const reference = checkedReference(next);
    if (pkg.sides.front.some(layer => layer.fixedHem)) hemSignature.center(reference);
    if (prior) {
      // A change of blank keeps ink width, signed distance from the centreline
      // and distance below the shoulder. Validate the whole design before committing.
      const changes = [];
      function adapt(target, side) {
        const from = panelDimensions(prior, side), to = panelDimensions(reference, side);
        const patch = {};
        if (own(target,'x')) patch.x = .5 + (target.x-.5) * from.widthCm/to.widthCm;
        if (own(target,'y')) patch.y = target.y*from.lengthCm/to.lengthCm;
        if (own(target,'w')) patch.w = target.w*from.widthCm/to.widthCm;
        try { coords(patch, true); }
        catch { throw new Error('Uma arte fica fora das novas medidas. Reposicione ou reduza a arte antes de alterar a referência.'); }
        changes.push([target,patch]);
      }
      for (const side of sides) for (const layer of pkg.sides[side]) adapt(layer,side);
      for (const [target,patch] of changes) Object.assign(target,patch);
    } else {
      // Legacy projects retain their original photo-space coordinates until
      // the editor explicitly adopts physical panels; they carry no source ruler.
      for (const side of sides) {
        pkg.sides[side] ||= [];
        pkg.groups[side] ||= [];
      }
    }
    pkg.reference = reference;
    pkg.version = 2;
    pkg.overrides = {};
    restoreLegacySignatures(pkg);
    return reference;
  }
  function getLayers(pkg, model, side, garment = pkg.reference?.garment || 'short') {
    const key = viewKey(model, side, garment);
    const byView = pkg.version === 1 ? pkg.overrides[key] : null;
    const images = new Map(pkg.images.map(im => [im.id, im]));
    const panel = panelFor(pkg, side);
    const displayLength = panelFor(pkg,side,garment)?.lengthCm;
    return (pkg.sides[side] || []).map(layer => {
      const im = images.get(layer.imageId);
      const placed = layer.fixedHem ? {...layer} : {...layer,...byView?.[layer.id]};
      // A print 10 cm below the shoulder stays at 10 cm when trying a
      // different cut. A forearm print can thus fall beyond a short cuff.
      if (panel && panel.lengthCm !== displayLength) placed.y *= panel.lengthCm/displayLength;
      return {...placed, src:im.src, svg:im.svg, aspect:im.width / im.height,
        ...(panel ? {surface:side,panelAspect:panel.widthCm/displayLength,panelWidthCm:panel.widthCm,panelLengthCm:displayLength} : {})};
    });
  }
  function checkPngHeader(bytes) {
    requireValue(bytes.length >= 24 && [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n) &&
      bytes[12] === 73 && bytes[13] === 72 && bytes[14] === 68 && bytes[15] === 82, 'PNG incorporado inválido.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = [view.getUint32(16), view.getUint32(20)];
    dimensions(...size);
    return size;
  }
  function checkAsset(image) {
    requireValue(object(image), 'Imagem ausente no pacote.');
    id(image.id); label(image.name); dimensions(image.width, image.height);
    const src = image.src, prefix = 'data:image/png;base64,';
    requireValue(typeof src === 'string' && src.startsWith(prefix) && src.length <= imageMax * 4 / 3 + 32, 'A arte incorporada deve ser um PNG válido de até 24 MB.');
    let head;
    try { head = Uint8Array.from(atob(src.slice(prefix.length, prefix.length + 32)), c => c.charCodeAt(0)); }
    catch { throw new Error('PNG incorporado inválido.'); }
    const [w, h] = checkPngHeader(head);
    requireValue(w === image.width && h === image.height, 'As dimensões declaradas não correspondem às da imagem.');
  }
  function addImage(pkg, image, side, placement = {}) {
    sideName(side);
    checkAsset(image);
    const position = coords({x:.5, y:.37, w:.32, ...placement});
    const name = label(placement.name ?? image.name);
    const present = pkg.images.find(im => im.id === image.id);
    requireValue(!present || (present.src === image.src && present.width === image.width && present.height === image.height), 'Outra imagem já usa esse identificador.');
    requireValue(pkg.sides[side].length < 256 && (present || pkg.images.length < 128), 'O pacote atingiu o limite de elementos.');
    if (!present) {
      const size = im => im.src.length + (im.svg?.length || 0);
      const bytes = pkg.images.reduce((n, im) => n + size(im), size(image));
      requireValue(bytes < filesMax, 'As imagens ultrapassam o limite de 64 MB do pacote.');
    }
    const layer = {id:uid(), imageId:image.id, name, ...position};
    if (pkg.version === 2 && side === 'front' && placement.fixedHem === true) layer.fixedHem = true;
    if (!present) pkg.images.push(image);
    pkg.sides[side].push(layer);
    return layer.id;
  }
  function clearOverride(pkg, model, side, garment, layerId) {
    const key = viewKey(model, side, garment);
    const overrides = pkg.overrides[key];
    id(layerId);
    if (!overrides) return;
    delete overrides[layerId];
    if (!Object.keys(overrides).length) delete pkg.overrides[key];
  }
  function setPlacement(pkg, model, side, garment, layerId, values, scope = 'override') {
    const key = viewKey(model, side, garment);
    const layer = pkg.sides[side].find(p => p.id === layerId);
    requireValue(layer && ['override', 'base'].includes(scope), 'Elemento ou tipo de ajuste inválido.');
    const patch = coords(values, true, scope === 'override');
    if (layer.fixedHem) return;
    if (scope === 'base' || pkg.version === 2) { Object.assign(layer, coords(patch,true)); return; }
    const merged = {...pkg.overrides[key]?.[layerId], ...patch};
    for (const field of Object.keys(merged)) if (merged[field] === null) delete merged[field];
    if (!Object.keys(merged).length) { clearOverride(pkg, model, side, garment, layerId); return; }
    (pkg.overrides[key] ||= {})[layerId] = merged;
  }

  function selectedLayers(pkg, side, layerIds) {
    const layers = pkg.sides[sideName(side)];
    requireValue(Array.isArray(layerIds) || layerIds instanceof Set, 'Selecione os elementos da roupa.');
    const ids = new Set(layerIds);
    requireValue(ids.size > 0 && (!Array.isArray(layerIds) || ids.size === layerIds.length), 'Seleção de elementos inválida.');
    const selected = layers.filter(layer => ids.has(layer.id));
    requireValue(selected.length === ids.size, 'A seleção contém um elemento de outra face ou inexistente.');
    return selected;
  }
  function withoutMembers(groups, ids) {
    return groups.map(group => ({...group, layerIds:group.layerIds.filter(layerId => !ids.has(layerId))}))
      .filter(group => group.layerIds.length >= 2);
  }
  function groupLayers(pkg, side, layerIds, name) {
    const layers = selectedLayers(pkg, side, layerIds);
    requireValue(layers.length >= 2, 'Selecione pelo menos dois elementos para agrupar.');
    const members = layers.map(layer => layer.id);
    const remaining = withoutMembers(pkg.groups?.[side] || [], new Set(members));
    if (name === undefined) {
      const names = new Set(remaining.map(group => group.name));
      let n = 1;
      while (names.has('Grupo ' + n)) ++n;
      name = 'Grupo ' + n;
    }
    const group = {id:uid(), name:label(name), layerIds:members};
    (pkg.groups ||= {front:[], back:[]})[side] = [...remaining, group];
    return group;
  }
  function ungroupLayers(pkg, side, layerIds) {
    const selected = new Set(selectedLayers(pkg, side, layerIds).map(layer => layer.id));
    if (pkg.groups?.[side]) {
      pkg.groups[side] = pkg.groups[side].filter(group => !group.layerIds.some(layerId => selected.has(layerId)));
    }
  }
  function copyLayers(pkg, side, layerIds, placements) {
    const layers = selectedLayers(pkg, side, layerIds);
    const target = oppositeSide[side];
    requireValue(pkg.sides[target].length + layers.length <= 256, 'A outra face atingiu o limite de elementos.');
    const ids = new Map();
    const copies = layers.map(layer => {
      const copyId = uid();
      ids.set(layer.id, copyId);
      const {fixedHem, ...original} = layer;
      return {...original, ...coords(placements?.get(layer.id) ?? layer), id:copyId};
    });
    const copiesOfGroups = (pkg.groups?.[side] || [])
      .filter(group => group.layerIds.every(layerId => ids.has(layerId)))
      .map(group => ({id:uid(), name:group.name, layerIds:group.layerIds.map(layerId => ids.get(layerId))}));
    pkg.sides[target].push(...copies);
    if (copiesOfGroups.length) pkg.groups[target] = [...(pkg.groups[target] || []), ...copiesOfGroups];
    return copies.map(layer => layer.id);
  }

  function removeLayer(pkg, side, layerId) {
    sideName(side); id(layerId);
    const layers = pkg.sides[side], index = layers.findIndex(p => p.id === layerId);
    if (index < 0) return;
    const [{imageId}] = layers.splice(index, 1);
    if (pkg.groups?.[side]) pkg.groups[side] = withoutMembers(pkg.groups[side], new Set([layerId]));
    for (const key of Object.keys(pkg.overrides)) {
      if (key.split('/')[1] === side) clearOverride(pkg, ...key.split('/'), layerId);
    }
    if (!sides.some(s => pkg.sides[s]?.some(p => p.imageId === imageId))) {
      pkg.images = pkg.images.filter(im => im.id !== imageId);
    }
  }
  async function load(src) {
    const im = new Image();
    im.decoding = 'async';
    await new Promise((resolve, reject) => {
      im.onload = resolve;
      im.onerror = () => reject(new Error('Não foi possível decodificar a imagem.'));
      im.src = src;
    });
    return im;
  }
  function completePng(src) {
    const encoded = src.slice('data:image/png;base64,'.length);
    requireValue(encoded.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(encoded), 'PNG incorporado inválido.');
    const bytes = atob(encoded);
    let offset = 8, hasData = false;
    while (offset + 12 <= bytes.length) {
      const length = bytes.charCodeAt(offset)*16777216 + bytes.charCodeAt(offset+1)*65536 +
        bytes.charCodeAt(offset+2)*256 + bytes.charCodeAt(offset+3);
      const type = bytes.slice(offset+4, offset+8);
      if (offset === 8 && (type !== 'IHDR' || length !== 13)) break;
      if (offset + 12 + length > bytes.length || type === 'acTL') break;
      offset += 12 + length;
      if (type === 'IDAT' && length) hasData = true;
      if (type === 'IEND' && !length && hasData && offset === bytes.length) return;
    }
    throw new Error('O PNG incorporado está incompleto ou contém animação.');
  }

  function inspectRaster(bytes) {
    const s = (position, n) => String.fromCharCode(...bytes.subarray(position, position + n));
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes[0] === 137 && s(1, 3) === 'PNG') {
      checkPngHeader(bytes);
      return 'image/png';
    }
    if (bytes[0] === 255 && bytes[1] === 216) {
      let p = 2;
      while (p + 4 < bytes.length) {
        if (bytes[p++] !== 255) break;
        while (bytes[p] === 255) p++;
        const marker = bytes[p++];
        if (marker === 0xda || marker === 0xd9 || p + 2 > bytes.length) break;
        if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        const count = data.getUint16(p);
        if (count < 2 || p + count > bytes.length) break;
        if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && count >= 8) {
          dimensions(data.getUint16(p + 5), data.getUint16(p + 3));
          return 'image/jpeg';
        }
        p += count;
      }
      throw new Error('JPEG inválido ou incompleto.');
    }
    if (bytes.length >= 30 && s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') {
      const chunk = s(12, 4);
      if (chunk === 'VP8X') {
        const u24 = p => bytes[p] + 256 * bytes[p + 1] + 65536 * bytes[p + 2];
        dimensions(u24(24) + 1, u24(27) + 1);
      } else if (chunk === 'VP8L' && bytes[20] === 0x2f) {
        const code = data.getUint32(21, true);
        dimensions((code & 16383) + 1, ((code >>> 14) & 16383) + 1);
      } else if (chunk === 'VP8 ' && s(23, 3) === '\x9d\x01\x2a') {
        dimensions(data.getUint16(26, true) & 16383, data.getUint16(28, true) & 16383);
      } else throw new Error('WebP inválido ou incompleto.');
      return 'image/webp';
    }
    return null;
  }

  function safeSvg(bytes, {embeddedRaster = false} = {}) {
    // Strip the standard, nonessential declaration emitted by vector editors.
    const source = new TextDecoder().decode(bytes).replace(/<!DOCTYPE\s+svg\s+PUBLIC\s+["']-\/\/W3C\/\/DTD SVG [^"']+["']\s+["']https?:\/\/www\.w3\.org\/[^"'><\[\]]+["']\s*>/i, '');
    requireValue(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source), 'A arte SVG precisa ser autocontida.');
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    const root = doc.documentElement;
    requireValue(root.localName === 'svg' && root.namespaceURI === 'http://www.w3.org/2000/svg' &&
      !doc.querySelector('parsererror'), 'Use uma imagem PNG, JPEG, WebP ou SVG válida.');
    for (const el of root.querySelectorAll('metadata,desc,title')) el.remove();
    const elements = [root, ...root.querySelectorAll('*')];
    requireValue(elements.length <= 20000, 'O SVG contém elementos demais. Exporte a arte em PNG.');
    const unsupported = new Set(['script','foreignobject','image','feimage','iframe','object','embed','audio','video','a','animate','animatemotion','animatetransform','set','discard']);
    if (embeddedRaster) unsupported.delete('image');
    const checkedRasters = new Set();
    function embeddedImage(value) {
      if (!embeddedRaster || value.length > imageMax * 4 / 3 + 32) return false;
      if (checkedRasters.has(value)) return true;
      const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/\s]+=*\s*)$/i.exec(value);
      if (!match) return false;
      const raster = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
      if (inspectRaster(raster) !== match[1].toLowerCase()) return false;
      checkedRasters.add(value);
      return true;
    }
    function css(value) {
      return !/[@\\]|\/\*|\*\/|(?:image-set|image|paint|element|expression)\s*\(/i.test(value) &&
        [...value.matchAll(/url\s*\(([^)]*)\)/gi)].every(m => /^['"]?#[\w:.-]+['"]?$/.test(m[1].trim()));
    }
    for (const node of elements) {
      if (node.namespaceURI !== root.namespaceURI) { node.remove(); continue; }
      requireValue(!unsupported.has(node.localName.toLowerCase()), 'O SVG contém conteúdo ativo ou imagens vinculadas. Exporte a arte em PNG.');
      if (node.localName === 'style') requireValue(css(node.textContent), 'O CSS do SVG contém referências externas.');
      for (const a of Array.from(node.attributes)) {
        const name = a.localName.toLowerCase();
        const safeLink = name !== 'href' || /^#[\w:.-]+$/.test(a.value) || (node.localName === 'image' && embeddedImage(a.value));
        requireValue(!name.startsWith('on') && name !== 'base' && safeLink,
          'O SVG contém eventos ou referências externas.');
        if (name === 'style' || /url\s*\(/i.test(a.value)) requireValue(css(a.value), 'O SVG contém referências externas.');
      }
    }
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const hasView = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
    function length(value) {
      const m = /^([\d.]+)(px|pt|mm|cm|in|pc)?$/i.exec((value || '').trim());
      const scale = {px:1, pt:96/72, mm:96/25.4, cm:96/2.54, in:96, pc:16};
      return m ? Number(m[1]) * scale[(m[2] || 'px').toLowerCase()] : 0;
    }
    let w = length(root.getAttribute('width')), h = length(root.getAttribute('height'));
    if (!(w > 0 && h > 0) && hasView) { w = vb[2]; h = vb[3]; }
    requireValue(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0, 'O SVG precisa ter dimensões ou um viewBox válido.');
    if (!hasView) root.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const edge = Math.min(4096, Math.max(1024, w, h));
    const scale = edge / Math.max(w, h);
    root.setAttribute('width', Math.max(1, Math.round(w * scale)));
    root.setAttribute('height', Math.max(1, Math.round(h * scale)));
    return new Blob([new XMLSerializer().serializeToString(root)], {type:'image/svg+xml'});
  }
  function dataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Falha ao incorporar a imagem.'));
      reader.readAsDataURL(blob);
    });
  }
  function inkBounds(ctx, width, height) {
    let left = width, top = height, right = -1, bottom = -1;
    // Bounded strips avoid a second full-resolution pixel buffer on iPhone.
    for (let row = 0; row < height; row += 96) {
      const rows = Math.min(96,height-row);
      const data = ctx.getImageData(0,row,width,rows).data;
      for (let y=0,i=3; y<rows; y++) for (let x=0; x<width; x++,i+=4) {
        if (!data[i]) continue;
        if (x<left) left=x;
        if (x>right) right=x;
        if (row+y<top) top=row+y;
        bottom=row+y;
      }
    }
    requireValue(right >= left, 'A imagem está totalmente transparente.');
    return {left,top,width:right-left+1,height:bottom-top+1};
  }
  async function importImage(file, {trim = true} = {}) {
    requireValue(file instanceof Blob && file.size > 0 && file.size <= imageMax, 'Escolha uma imagem de até 24 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = inspectRaster(bytes);
    const declared = file.type.toLowerCase().split(';')[0];
    if (['image/png','image/jpeg','image/svg+xml','image/webp'].includes(declared)) {
      requireValue(declared === (mime || 'image/svg+xml'), 'O conteúdo da imagem difere do tipo de arquivo declarado.');
    }
    const blob = mime ? new Blob([bytes], {type:mime}) : safeSvg(bytes);
    const url = URL.createObjectURL(blob);
    try {
      const image = await load(url);
      let width = image.naturalWidth, height = image.naturalHeight;
      dimensions(width, height);
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d',{willReadFrequently:mime !== 'image/jpeg'});
      requireValue(ctx, 'O navegador não conseguiu preparar a imagem.');
      ctx.drawImage(image, 0, 0);
      const box = mime === 'image/jpeg' || !trim ? {left:0,top:0,width,height} : inkBounds(ctx,width,height);
      const cropped = box.width !== width || box.height !== height;
      if (cropped) {
        width = box.width; height = box.height;
        canvas.width = width; canvas.height = height;
        ctx.drawImage(image,box.left,box.top,width,height,0,0,width,height);
      }
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      requireValue(png && png.size <= imageMax, 'A imagem convertida é grande demais. Reduza a resolução e importe novamente.');
      const name = (file.name || 'Imagem').replace(/\.[^.]+$/, '').slice(0, 240).replace(/[\x00-\x1f\x7f]/g, ' ').trim() || 'Imagem';
      const result = {id:uid(), name, width, height, src:await dataUrl(png)};
      if (!mime) {
        const svg = await blob.text();
        result.svg = cropped
          ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[box.left,box.top,width,height].join(' ')+'" width="'+width+'" height="'+height+'">'+
            new XMLSerializer().serializeToString(new DOMParser().parseFromString(svg,'image/svg+xml').documentElement)+'</svg>'
          : svg;
      }
      validImages.set(result, result.src);
      return result;
    } finally { URL.revokeObjectURL(url); }
  }

  async function normalize(raw) {
    requireValue(object(raw) && raw.format === format && [1,2].includes(raw.version), 'Formato de estampa ou versão incompatível.');
    requireValue(Array.isArray(raw.images) && raw.images.length <= 128 && object(raw.sides) && object(raw.overrides), 'Estrutura do pacote inválida.');
    const panels = raw.version === 1 ? bodySides : sides;
    const pkg = {format, version:raw.version, id:id(raw.id), name:label(raw.name), images:[], sides:emptySides(panels), groups:emptySides(panels), overrides:{}};
    if (raw.version === 2) pkg.reference = checkedReference(raw.reference);
    const imageIds = new Set(), layerIds = new Set(), check = [];
    let weight = 0;
    for (const im of raw.images) {
      checkAsset(im);
      requireValue(!imageIds.has(im.id), 'Imagem duplicada no pacote.');
      weight += im.src.length + (typeof im.svg === 'string' ? im.svg.length : 0);
      requireValue(weight <= filesMax, 'O pacote supera o limite de 64 MB.');
      imageIds.add(im.id);
      const copy = {id:im.id, name:im.name.trim(), src:im.src, width:im.width, height:im.height};
      if (raw.version === 2 && own(im,'svg')) {
        requireValue(typeof im.svg === 'string' && im.svg.length <= imageMax, 'SVG incorporado inválido.');
        const vector = safeSvg(new TextEncoder().encode(im.svg), {embeddedRaster:true});
        copy.svg = await vector.text();
      }
      pkg.images.push(copy);
      if (validImages.get(im) !== im.src) check.push(copy);
    }
    for (const side of panels) {
      const elements = raw.sides[side];
      requireValue(Array.isArray(elements) && elements.length <= 256, 'Lista de elementos inválida.');
      for (const layer of elements) {
        requireValue(object(layer) && imageIds.has(layer.imageId) && !layerIds.has(layer.id), 'Imagem inexistente ou elemento duplicado no pacote.');
        const item = {id:id(layer.id), imageId:layer.imageId, name:label(layer.name), ...coords(layer)};
        if (pkg.version === 2 && side === 'front' && layer.fixedHem === true) item.fixedHem = true;
        pkg.sides[side].push(item);
        layerIds.add(layer.id);
      }
    }
    if (own(raw, 'groups')) {
      requireValue(object(raw.groups) && Object.keys(raw.groups).every(side => panels.includes(side)), 'Lista de grupos inválida.');
      const groupIds = new Set();
      for (const side of panels) {
        if (!own(raw.groups, side)) continue;
        const groups = raw.groups[side], available = new Set(pkg.sides[side].map(layer => layer.id));
        requireValue(Array.isArray(groups) && groups.length <= Math.floor(available.size / 2), 'Lista de grupos inválida.');
        for (const group of groups) {
          requireValue(object(group) && !groupIds.has(group.id) && !layerIds.has(group.id), 'Identificador de grupo repetido ou inválido.');
          requireValue(Array.isArray(group.layerIds) && group.layerIds.length >= 2 && group.layerIds.length <= available.size,
            'Cada grupo precisa de pelo menos dois elementos distintos da mesma face.');
          const members = group.layerIds.map(member => {
            requireValue(available.delete(member), 'Elemento de grupo repetido, inexistente ou pertencente a outra face.');
            return member;
          });
          pkg.groups[side].push({id:id(group.id), name:label(group.name), layerIds:members});
          groupIds.add(group.id);
        }
      }
    }
    for (const [key, values] of Object.entries(raw.overrides)) {
      const parts = key.split('/');
      requireValue(parts.length === 3 && panels.includes(parts[1]) && viewKey(...parts) === key && object(values), 'Ajuste de pose inválido.');
      for (const [layerId, value] of Object.entries(values)) {
        requireValue(pkg.sides[parts[1]].some(layer => layer.id === layerId), 'Camada ausente no ajuste de pose.');
        const patch = coords(value, true);
        // Legacy photos had a separate layout per camera. On a measured blank
        // the saved flat face is the production master, including on re-export.
        if (pkg.version === 1) setPlacement(pkg, ...parts, layerId, patch);
      }
    }
    // Decode one image at a time to keep the iPhone's working memory bounded.
    for (const im of check) {
      completePng(im.src);
      const decoded = await load(im.src);
      requireValue(decoded.naturalWidth === im.width && decoded.naturalHeight === im.height, 'PNG incorporado inválido.');
    }
    for (const im of pkg.images) validImages.set(im, im.src);
    restoreLegacySignatures(pkg);
    await window.SBHemLegacy?.restoreWholePages(pkg);
    await window.SBFraseLegacy?.restore(pkg);
    return pkg;
  }
  function fileHash(text) {
    // A portable filename hash also works on local HTTP without SubtleCrypto.
    let hash = 14695981039346656037n;
    for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
    return hash.toString(16);
  }
  function fileIdentity(pkg, filename, siblingPath) {
    const stem = filename?.replace(/(?:\.sbestampa(?:\.json)?|\.json)$/i, '').normalize('NFC').trim();
    if (!stem) return {id:pkg.id, name:pkg.name};
    const folded = stem.toLowerCase();
    const expected = basename(pkg.name).slice(0, -'.sbestampa'.length).normalize('NFC').toLowerCase();
    // Downloads and the directory saver may suffix the name of a genuine revision.
    let key=pkg.id, name=pkg.name;
    if (folded !== expected && folded.replace(/ \(\d+\)$/, '') !== expected) {
      // Old copies could inherit both the name and ID from another design.
      key='file-'+fileHash(pkg.id+'\n'+folded);
      name=label(stem.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,240) || pkg.name);
    }
    if (siblingPath) {
      const suffix='-dir-'+fileHash(siblingPath.normalize('NFC'));
      if (!key.endsWith(suffix)) key='file-'+fileHash(key)+suffix;
    }
    return {id:key,name};
  }
  async function read(file, siblingPath) {
    requireValue(file instanceof Blob && file.size > 0 && file.size <= filesMax, 'Escolha um arquivo .sbestampa de até 64 MB.');
    let parsed;
    try { parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
    catch { throw new Error('O arquivo .sbestampa não contém JSON válido.'); }
    const pkg = await normalize(parsed);
    return Object.assign(pkg, fileIdentity(pkg, file.name, siblingPath));
  }
  async function serialize(pkg) {
    const text = JSON.stringify(await normalize(pkg));
    requireValue(new Blob([text]).size <= filesMax, 'O pacote supera o limite de 64 MB.');
    return text;
  }
  async function pickDirectory() {
    if (typeof window.showDirectoryPicker !== 'function') return null;
    try { return await window.showDirectoryPicker({id:'sb-estampas',mode:'readwrite'}); }
    catch (error) {
      if (error.name === 'SecurityError' || error.name === 'NotSupportedError') return null;
      throw error;
    }
  }
  function basename(value) {
    let stem = String(value || 'estampa').replace(/\.sbestampa$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
      .trim().slice(0, 140).replace(/[. ]+$/g, '') || 'estampa';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = 'estampa-' + stem;
    return stem + '.sbestampa';
  }
  async function save(pkg, {directoryHandle, filename} = {}) {
    const name = basename(filename || pkg.name), text = await serialize(pkg);
    const blob = new Blob([text], {type:'application/json'});
    if (directoryHandle) {
      const extension = '.sbestampa';
      const stem = name.slice(0, -extension.length);
      const fold = value => value.normalize('NFC').toLowerCase();
      const foldedName = fold(name), foldedStem = fold(stem);
      const packageId = pkg.id;

      async function writeInDirectory() {
        const candidates = [];
        const occupied = new Set();
        for await (const entry of directoryHandle.keys()) {
          const lower = fold(entry);
          const suffix = /^(.*) \(([2-9]|[1-9]\d+)\)\.sbestampa$/.exec(lower);
          let slot = 0;
          if (lower === foldedName) slot = 1;
          else if (suffix && suffix[1] === foldedStem) slot = Number(suffix[2]);
          if (!slot || !Number.isSafeInteger(slot)) continue;
          occupied.add(slot);
          candidates.push({name:entry, slot});
        }
        candidates.sort((a, b) => a.slot - b.slot);

        let file;
        for (const candidate of candidates) {
          try {
            const handle = await directoryHandle.getFileHandle(candidate.name);
            const prior = await handle.getFile();
            if (!prior.size || prior.size > filesMax) continue;
            const raw = JSON.parse((await prior.text()).replace(/^\uFEFF/, ''));
            if (raw?.format !== format || typeof raw.name !== 'string' ||
                (raw.id !== packageId && fileIdentity(raw, candidate.name).id !== packageId)) continue;
            await normalize(raw);
            file = handle;
            break;
          } catch {
            // Directories, unreadable files and damaged packages keep their names.
          }
        }
        if (!file) {
          let slot = 1;
          while (occupied.has(slot)) slot++;
          const target = slot === 1 ? name : stem + ' (' + slot + ')' + extension;
          file = await directoryHandle.getFileHandle(target, {create:true});
        }
        const stream = await file.createWritable();
        try { await stream.write(blob); await stream.close(); }
        catch (error) { try { await stream.abort(); } catch {} throw error; }
        return {method:'directory', filename:file.name};
      }
      // A directory lock also covers literal package names such as "Estampa (2)".
      if (navigator.locks?.request) {
        return navigator.locks.request('sb-studio:package-save:' + fold(directoryHandle.name), writeInDirectory);
      }
      return writeInDirectory();
    }
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    try {
      link.href = url; link.download = name; document.body.append(link); link.click();
    } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
    return {method:'download', filename:name};
  }

  window.SBPackage = Object.freeze({create, referenceFor, panelFor, panelDimensions, layerBounds, measureLayer, setReference, hemSignature, alignHemSignature, restoreLegacySignatures, importImage, safeSvg, addImage, getLayers, setPlacement, clearOverride, groupLayers, ungroupLayers, copyLayers, removeLayer, normalize, read, serialize, pickDirectory, save});
})();
