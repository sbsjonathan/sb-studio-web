(() => {
  'use strict';

  const format = 'sb-studio-estampa';
  const sides = ['front', 'back'];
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
    return {format, version:1, id:uid(), name:label(name), images:[], sides:{front:[], back:[]}, groups:{front:[], back:[]}, overrides:{}};
  }
  function getLayers(pkg, model, side, garment = 'short') {
    const byView = pkg.overrides[viewKey(model, side, garment)];
    const images = new Map(pkg.images.map(im => [im.id, im]));
    return pkg.sides[side].map(layer => {
      const im = images.get(layer.imageId);
      return {...layer, ...byView?.[layer.id], src:im.src, aspect:im.width / im.height};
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
      const bytes = pkg.images.reduce((n, im) => n + im.src.length, image.src.length);
      requireValue(bytes < filesMax, 'As imagens ultrapassam o limite de 64 MB do pacote.');
    }
    const layer = {id:uid(), imageId:image.id, name, ...position};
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
    if (scope === 'base') { Object.assign(layer, patch); return; }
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
    const target = side === 'front' ? 'back' : 'front';
    requireValue(pkg.sides[target].length + layers.length <= 256, 'A outra face atingiu o limite de elementos.');
    const ids = new Map();
    const copies = layers.map(layer => {
      const copyId = uid();
      ids.set(layer.id, copyId);
      return {...layer, ...coords(placements?.get(layer.id) ?? layer), id:copyId};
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
    if (!sides.some(s => pkg.sides[s].some(p => p.imageId === imageId))) {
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
  async function importImage(file) {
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
      const width = image.naturalWidth, height = image.naturalHeight;
      dimensions(width, height);
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      requireValue(ctx, 'O navegador não conseguiu preparar a imagem.');
      ctx.drawImage(image, 0, 0);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      requireValue(png && png.size <= imageMax, 'A imagem convertida é grande demais. Reduza a resolução e importe novamente.');
      const name = (file.name || 'Imagem').replace(/\.[^.]+$/, '').slice(0, 240).replace(/[\x00-\x1f\x7f]/g, ' ').trim() || 'Imagem';
      const result = {id:uid(), name, width, height, src:await dataUrl(png)};
      validImages.set(result, result.src);
      return result;
    } finally { URL.revokeObjectURL(url); }
  }

  async function normalize(raw) {
    requireValue(object(raw) && raw.format === format && raw.version === 1, 'Formato de estampa ou versão incompatível.');
    requireValue(Array.isArray(raw.images) && raw.images.length <= 128 && object(raw.sides) && object(raw.overrides), 'Estrutura do pacote inválida.');
    const pkg = {format, version:1, id:id(raw.id), name:label(raw.name), images:[], sides:{front:[],back:[]}, groups:{front:[],back:[]}, overrides:{}};
    const imageIds = new Set(), layerIds = new Set(), check = [];
    let weight = 0;
    for (const im of raw.images) {
      checkAsset(im);
      requireValue(!imageIds.has(im.id), 'Imagem duplicada no pacote.');
      weight += im.src.length;
      requireValue(weight <= filesMax, 'O pacote supera o limite de 64 MB.');
      imageIds.add(im.id);
      const copy = {id:im.id, name:im.name.trim(), src:im.src, width:im.width, height:im.height};
      pkg.images.push(copy);
      if (validImages.get(im) !== im.src) check.push(copy);
    }
    for (const side of sides) {
      const elements = raw.sides[side];
      requireValue(Array.isArray(elements) && elements.length <= 256, 'Lista de elementos inválida.');
      for (const layer of elements) {
        requireValue(object(layer) && imageIds.has(layer.imageId) && !layerIds.has(layer.id), 'Imagem inexistente ou elemento duplicado no pacote.');
        pkg.sides[side].push({id:id(layer.id), imageId:layer.imageId, name:label(layer.name), ...coords(layer)});
        layerIds.add(layer.id);
      }
    }
    if (own(raw, 'groups')) {
      requireValue(object(raw.groups) && Object.keys(raw.groups).every(side => sides.includes(side)), 'Lista de grupos inválida.');
      const groupIds = new Set();
      for (const side of sides) {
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
      requireValue(parts.length === 3 && viewKey(...parts) === key && object(values), 'Ajuste de pose inválido.');
      for (const [layerId, value] of Object.entries(values)) setPlacement(pkg, ...parts, layerId, coords(value, true));
    }
    // Decode one image at a time to keep the iPhone's working memory bounded.
    for (const im of check) {
      completePng(im.src);
      const decoded = await load(im.src);
      requireValue(decoded.naturalWidth === im.width && decoded.naturalHeight === im.height, 'PNG incorporado inválido.');
    }
    for (const im of pkg.images) validImages.set(im, im.src);
    return pkg;
  }
  async function read(file) {
    requireValue(file instanceof Blob && file.size > 0 && file.size <= filesMax, 'Escolha um arquivo .sbestampa de até 64 MB.');
    let parsed;
    try { parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
    catch { throw new Error('O arquivo .sbestampa não contém JSON válido.'); }
    return normalize(parsed);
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
            if (raw?.id !== packageId || raw.format !== format) continue;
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

  window.SBPackage = Object.freeze({create, importImage, safeSvg, addImage, getLayers, setPlacement, clearOverride, groupLayers, ungroupLayers, copyLayers, removeLayer, normalize, read, serialize, pickDirectory, save});
})();
