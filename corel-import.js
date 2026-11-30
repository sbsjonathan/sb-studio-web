(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const unitBox = { x: 0, y: 0, w: 1, h: 1 };

  async function catalogMetadata(file) {
    const name = file.name.replace(/\.svg$/i, '.cdr').toLowerCase();
    const art = window.SBCorelUniformes?.find(art => art.fileName.toLowerCase() === name);
    if (!art) return null;
    const entry = window.SB_UNIFORMES?.find(e => e.name.toLowerCase() === file.name.toLowerCase());
    if (entry) {
      if (4 * Math.ceil(file.size / 3) !== entry.data.length) return null;
      const original = atob(entry.data), bytes = new Uint8Array(await file.arrayBuffer());
      return bytes.length === original.length && bytes.every((n, i) => n === original.charCodeAt(i)) ? art : null;
    }
    if (!/\.cdr$/i.test(file.name) || file.size > 32*1024*1024 || !globalThis.crypto?.subtle) return null;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    return Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('') === art.sha256 ? art : null;
  }

  async function choose(file) {
    const isSvg = /\.svg$/i.test(file.name) || file.type === 'image/svg+xml';
    if (isSvg && (!file.size || file.size > 24*1024*1024)) throw Error('Escolha um SVG de até 24 MB.');
    const [doc, known] = await Promise.all([isSvg ? file.text().then(svg => ({pages:[svg]})) : window.SBCorel.read(file), catalogMetadata(file)]);
    if (!doc.pages?.length) throw new Error('O arquivo não contém uma página legível.');
    // Converted catalogue pages may contain artwork on the Corel pasteboard, outside the paper.
    const useSvgViewport = isSvg && !known;
    const initial = isSvg ? await window.SBCorelArt.prepare(doc.pages[0], file.name, known, 'layers', useSvgViewport) : null;
    if (initial && !initial.canExpand && !initial.parts.length) {
      return {parts:[{image:initial.whole,box:unitBox}], drawingAspect:initial.whole.width/initial.whole.height};
    }
    const dialog = el('corel-dialog'), page = el('corel-page'), modeBar = el('corel-mode');
    const list = el('corel-parts'), preview = el('corel-preview'), status = el('corel-status');
    const buttons = [...modeBar.querySelectorAll('button')], add = el('corel-add');
    let art = null, mode = 'whole', token = 0, index = 0, chosen = new Set(), pendingObjects = null;
    let previewToken = 0;
    const choices = new Map();
    const thumbnails = new WeakMap();

    el('corel-title').textContent = isSvg ? 'Importar SVG' : 'Importar do CorelDRAW';
    el('corel-name').textContent = file.name;
    el('corel-pages').hidden = doc.pages.length < 2;
    page.replaceChildren(...doc.pages.map((_, i) => new Option(String(i + 1), String(i))));
    page.value = '0';
    function available() {
      if (!art) return [];
      if (mode === 'whole') return [{image:art.whole, box:unitBox}];
      return mode === 'objects' ? art.objects : art.parts;
    }
    function selection() {
      return available().filter((_, i) => mode === 'whole' || chosen.has(i));
    }
    async function previewSelection(items) {
      const ticket = ++previewToken;
      if (!art) return;
      if (mode === 'whole' || items.length === available().length) {
        preview.alt = 'Arte da página selecionada';
        preview.src = art.whole.src; preview.hidden = false;
        return;
      }
      if (!items.length) { preview.hidden = true; return; }
      const original = art.whole, scale = Math.min(1, 640 / Math.max(original.width, original.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(original.width*scale));
      canvas.height = Math.max(1, Math.round(original.height*scale));
      try {
        const images = await Promise.all(items.map(({image}) => {
          if (!thumbnails.has(image)) {
            const im = new Image();
            im.src = image.src;
            thumbnails.set(image, im.decode().then(() => im));
          }
          return thumbnails.get(image);
        }));
        if (ticket !== previewToken || !dialog.open) return;
        const ctx = canvas.getContext('2d');
        for (const [i, {box}] of items.entries()) ctx.drawImage(images[i], box.x*canvas.width, box.y*canvas.height, box.w*canvas.width, box.h*canvas.height);
        preview.alt = 'Prévia dos elementos marcados';
        preview.src = canvas.toDataURL('image/png'); preview.hidden = false;
      } catch {
        if (ticket === previewToken && dialog.open) {
          preview.src = original.src; preview.alt = 'Arte da página selecionada'; preview.hidden = false;
        }
      } finally { canvas.width = 0; }
    }
    function update() {
      const selected = selection(), n = selected.length;
      add.disabled = !n;
      add.textContent = n > 1 ? 'Adicionar (' + n + ')' : 'Adicionar';
      list.hidden = !art || mode === 'whole' || !available().length;
      buttons.forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
        if (b.dataset.mode === 'objects') b.hidden = !art?.canExpand;
        if (b.dataset.mode === 'parts') {
          b.hidden = !art?.parts.length;
          b.textContent = art?.canExpand ? 'Camadas' : 'Elementos separados';
        }
      });
      previewSelection(selected);
    }
    function showItems() {
      const items = available();
      chosen = choices.get(mode) || new Set(items.map((_, i) => i));
      if (items.length) choices.set(mode, chosen);
      list.replaceChildren(...(mode === 'whole' ? [] : items).map(({image}, i) => {
        const label = document.createElement('label'), check = document.createElement('input');
        const icon = document.createElement('img'), caption = document.createElement('span');
        check.type = 'checkbox'; check.checked = chosen.has(i);
        check.onchange = () => { if (check.checked) chosen.add(i); else chosen.delete(i); update(); };
        icon.alt = ''; icon.src = image.src; caption.textContent = image.name;
        label.append(check, icon, caption); return label;
      }));
      update();
    }
    async function changeMode(next) {
      if (!art || mode === next) return;
      mode = next;
      status.textContent = mode === 'parts' && art.canExpand ? 'Escolha Objetos para editar as partes dentro de uma camada.' : '';
      showItems();
      if (mode !== 'objects' || art.objects.length) return;
      const snapshot = art, ix = index;
      status.textContent = 'Separando os objetos vetoriais…';
      try {
        pendingObjects ||= window.SBCorelArt.prepare(doc.pages[ix], file.name, (ix === 0 && known) || doc.pageMetadata?.[ix], 'objects', useSvgViewport);
        const detailed = await pendingObjects;
        if (art !== snapshot || !dialog.open) return;
        art.objects = detailed.objects;
        art.canExpand = art.objects.length > 0;
        if (mode !== 'objects') { update(); return; }
        status.textContent = art.canExpand ? '' : 'Os efeitos desta arte preservam os objetos na mesma camada.';
        if (!art.canExpand) mode = art.parts.length ? 'parts' : 'whole';
      } catch (error) {
        if (art !== snapshot || !dialog.open || mode !== 'objects') return;
        pendingObjects = null;
        mode = art.parts.length ? 'parts' : 'whole';
        status.textContent = error.message;
      }
      modeBar.hidden = !art.parts.length && !art.canExpand;
      showItems();
    }
    async function readPage() {
      const current = ++token, ix = Number(page.value);
      art = null; index = ix; pendingObjects = null; choices.clear(); chosen = new Set(); preview.hidden = true; preview.removeAttribute('src');
      modeBar.hidden = true; list.replaceChildren(); update();
      status.textContent = 'Preparando a arte…';
      try {
        const result = initial || await window.SBCorelArt.prepare(doc.pages[ix], file.name, (ix === 0 && known) || doc.pageMetadata?.[ix]);
        if (current !== token) return;
        art = result;
        mode = art.parts.length > 1 ? 'parts' : 'whole';
        modeBar.hidden = art.parts.length < 2 && !art.canExpand;
        status.textContent = art.canExpand ? 'Escolha Objetos para editar as partes dentro de uma camada.' : '';
        showItems();
      } catch (e) {
        if (current === token) status.textContent = e.message || 'Não foi possível preparar esta página.';
      }
    }
    page.onchange = readPage;
    buttons.forEach(b => { b.onclick = () => changeMode(b.dataset.mode); });
    dialog.returnValue = 'cancel';
    const closed = new Promise(resolve => dialog.addEventListener('close', () => {
      ++token; ++previewToken;
      const selected = dialog.returnValue === 'add' ? selection() : [];
      const drawingAspect = art ? art.whole.width / art.whole.height : 1;
      art = null;
      page.onchange = null; buttons.forEach(b => { b.onclick = null; });
      list.replaceChildren(); preview.removeAttribute('src');
      resolve({parts: selected, drawingAspect});
    }, {once: true}));
    dialog.showModal();
    readPage();
    return closed;
  }

  // Normalize the chosen elements together so the original spacing and overlap survive.
  function place({parts, drawingAspect}, aspect) {
    if (!parts.length) return [];
    const boxes = parts.map(p => p.box), left = Math.min(...boxes.map(b => b.x)), top = Math.min(...boxes.map(b => b.y));
    const width = Math.max(...boxes.map(b => b.x + b.w)) - left;
    const height = Math.max(...boxes.map(b => b.y + b.h)) - top;
    const unitX = Math.min(.44 / width, .48 * drawingAspect / (height * aspect));
    const unitY = unitX * aspect / drawingAspect;
    return parts.map(({image, box, sourceGroup}) => ({image, sourceGroup, position: {
      x: .5 + (box.x + box.w / 2 - left - width / 2) * unitX,
      y: .38 + (box.y + box.h / 2 - top - height / 2) * unitY,
      w: box.w * unitX
    }}));
  }

  window.SBCorelImport = Object.freeze({choose, place});
})();
