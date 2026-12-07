(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const unitBox = { x: 0, y: 0, w: 1, h: 1 };
  const signatureName = 'Assinatura inferior';
  const decodeSvg = data => new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)));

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

  async function choose(file, {side = 'front', entry = null, replace = false, allowSleeves = true} = {}) {
    const isSvg = /\.svg$/i.test(file.name) || file.type === 'image/svg+xml';
    if (isSvg && (!file.size || file.size > 24*1024*1024)) throw Error('Escolha um SVG de até 24 MB.');
    const [doc, known] = await Promise.all([isSvg ? file.text().then(svg => ({pages:[svg]})) : window.SBCorel.read(file), catalogMetadata(file)]);
    if (isSvg && entry?.extraPages) {
      doc.pages.push(...entry.extraPages.map(decodeSvg));
    }
    if (!isSvg && known?.pages.some(page => page.nativeSvg)) {
      const bundled = window.SB_UNIFORMES?.find(art => art.code === known.fileName.slice(0, 2));
      const svgPages = bundled && /\.svg$/i.test(bundled.name) ? [bundled.data, ...(bundled.extraPages || [])] : bundled?.nativePages;
      known.pages.forEach((page, i) => {
        if (page.nativeSvg && svgPages?.[i]) doc.pages[i] = decodeSvg(svgPages[i]);
      });
    }
    if (!doc.pages?.length) throw new Error('O arquivo não contém uma página legível.');
    // Converted catalogue pages may contain artwork on the Corel pasteboard, outside the paper.
    const useSvgViewport = isSvg && !known;
    const pageSide = ix => known?.pages?.[ix]?.side || (ix === 0 ? 'front' : 'back');
    const pairedFront = doc.pages.length > 1 && pageSide(0) === 'front' && pageSide(1) === 'front';
    const initial = isSvg && doc.pages.length === 1 ? await window.SBCorelArt.prepare(doc.pages[0], file.name, known, 'layers', useSvgViewport) : null;
    if (doc.pages.length === 1 && initial && !initial.canExpand && !initial.parts.length) {
      return [{side, parts:[{image:initial.whole,box:unitBox}], drawingAspect:initial.whole.width/initial.whole.height, paperArt:initial.paperArt}];
    }
    const dialog = el('corel-dialog'), page = el('corel-page'), modeBar = el('corel-mode');
    const list = el('corel-parts'), preview = el('corel-preview'), status = el('corel-status');
    const buttons = [...modeBar.querySelectorAll('button')], add = el('corel-add');
    const range = el('corel-range'), target = el('corel-target'), form = dialog.querySelector('form');
    for (const option of target.options) if (option.value.endsWith('Sleeve')) option.hidden=option.disabled=!allowSleeves;
    const multi = doc.pages.length > 1, pages = new Map(), sessions = new Map();
    let art = null, mode = 'whole', token = 0, index = 0, chosen = new Set(), pendingObjects = null;
    let choices = new Map(), working = false, output = [];
    let previewToken = 0;
    const thumbnails = new WeakMap();

    const action = replace ? 'Abrir' : 'Adicionar';
    el('corel-title').textContent = action + (isSvg ? ' SVG' : ' arte do CorelDRAW');
    el('corel-name').textContent = file.name;
    el('corel-pages').hidden = !multi;
    el('corel-paper').hidden = !multi;
    range.value = multi ? 'pair' : 'one';
    range.querySelector('[value="pair"]').textContent = pairedFront ? 'As duas páginas na frente' : 'Frente e costas · páginas 1 e 2';
    function pageName(i) {
      if (known?.pages?.[i]) return (i+1) + ' · ' + known.pages[i].label;
      return i === 0 ? '1 · Frente' : i === 1 ? '2 · Costas' : String(i+1);
    }
    function updatePages() {
      const count = range.value === 'pair' ? 2 : doc.pages.length;
      page.replaceChildren(...doc.pages.slice(0,count).map((_,i) => new Option(pageName(i),String(i))));
      el('corel-target-label').hidden = !multi || range.value === 'pair';
      page.value = String(Math.min(index,count-1));
    }
    updatePages();
    function pageMeta(ix) { return ix === 0 ? known || doc.pageMetadata?.[ix] : doc.pageMetadata?.[ix]; }
    function preparePage(ix) {
      if (!pages.has(ix)) {
        const result = ix === 0 && initial ? Promise.resolve(initial) :
          window.SBCorelArt.prepare(doc.pages[ix], file.name, pageMeta(ix), 'layers', useSvgViewport);
        pages.set(ix, result.catch(error => {
          if (error.code === 'EMPTY_PAGE') return null;
          pages.delete(ix); throw error;
        }));
      }
      return pages.get(ix);
    }
    function stash() {
      if (!art) return;
      if (mode === 'objects' && !art.objects.length) {
        // Changing page during a detailed conversion must keep the layer selection.
        const picked = choices.get('parts');
        const selected = art.parts.length ? art.parts.filter((_,i) => !picked || picked.has(i)) : [{image:art.whole,box:unitBox}];
        sessions.set(index,{mode:art.parts.length ? 'parts' : 'whole', choices, selected});
      } else sessions.set(index,{mode, choices, selected:selection()});
    }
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
      const pair = multi && range.value === 'pair';
      add.disabled = working || (mode === 'objects' && art && !art.objects.length) || (!n && !pair);
      add.textContent = pair ? action + (pairedFront ? ' as duas na frente' : ' frente e costas') :
        n > 1 ? action + ' (' + n + ')' : action;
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
        pendingObjects ||= window.SBCorelArt.prepare(doc.pages[ix], file.name, pageMeta(ix), 'objects', useSvgViewport);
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
      stash();
      art = null; index = ix; pendingObjects = null; choices = sessions.get(ix)?.choices || new Map();
      target.value = ix < 2 && multi ? pageSide(ix) : side;
      chosen = new Set(); preview.hidden = true; preview.removeAttribute('src');
      modeBar.hidden = true; list.replaceChildren(); update();
      status.textContent = 'Preparando a arte…';
      try {
        const result = await preparePage(ix);
        if (current !== token) return;
        if (!result) {
          status.textContent = 'Página vazia. Você pode conferir a outra página.';
          return;
        }
        art = result;
        mode = sessions.get(ix)?.mode || (art.parts.length > 1 ? 'parts' : 'whole');
        modeBar.hidden = art.parts.length < 2 && !art.canExpand;
        status.textContent = art.canExpand ? 'Escolha Objetos para editar as partes dentro de uma camada.' : '';
        showItems();
      } catch (e) {
        if (current === token) status.textContent = e.message || 'Não foi possível preparar esta página.';
      }
    }
    range.onchange = () => { updatePages(); readPage(); };
    page.onchange = readPage;
    buttons.forEach(b => { b.onclick = () => changeMode(b.dataset.mode); });
    dialog.returnValue = 'cancel';
    function lockSelection(locked) {
      for (const input of [page,range,target]) input.disabled = locked;
      modeBar.inert = locked;
      list.inert = locked;
    }
    form.onsubmit = async event => {
      if (event.submitter !== add) return;
      event.preventDefault();
      if (working) return;
      working = true; stash();
      const pair = multi && range.value === 'pair', current = ++token;
      add.disabled = true;
      lockSelection(true);
      status.textContent = 'Preparando a importação…';
      try {
        const selectedPages = [];
        for (const ix of pair ? [0,1] : [index]) {
          const a = await preparePage(ix);
          if (!a) continue;
          const session = sessions.get(ix);
          const parts = session?.selected ?? (a.parts.length ? a.parts : [{image:a.whole,box:unitBox}]);
          if (parts.length) selectedPages.push({
            side:pair ? pageSide(ix) : multi ? target.value : side,
            placement:known?.pages?.[ix]?.placement, layoutParts:a.parts,
            wholeGroup:session?.mode === 'whole' ? a.whole.name : null,
            parts, drawingAspect:a.whole.width/a.whole.height, paperArt:a.paperArt
          });
        }
        if (current !== token || !dialog.open) return;
        if (!selectedPages.length) throw Error('Escolha pelo menos um elemento visível para importar.');
        output = selectedPages;
        dialog.close('add');
      } catch (error) {
        if (current === token && dialog.open) status.textContent = error.message;
      } finally {
        working = false;
        if (current === token && dialog.open) {
          lockSelection(false);
          update();
        }
      }
    };
    const closed = new Promise(resolve => dialog.addEventListener('close', () => {
      ++token; ++previewToken;
      art = null;
      page.onchange = null; range.onchange = null; form.onsubmit = null; buttons.forEach(b => { b.onclick = null; });
      lockSelection(false);
      list.replaceChildren(); preview.removeAttribute('src');
      resolve(dialog.returnValue === 'add' ? output : []);
    }, {once: true}));
    dialog.showModal();
    readPage();
    return closed;
  }

  function place(page, aspect, panel) {
    const {placement, drawingAspect, wholeGroup, layoutParts = page.parts, side = 'front'} = page;
    const signaturePage = placement === 'hem-right';
    const signature = signaturePage ? unitBox : layoutParts.find(p => p.image.name === signatureName)?.box;
    if (!signature || !panel || side !== 'front' || !page.parts.length) return placeDrawing(page, aspect, panel);

    // One selectable group can still register the chest art and the hem independently.
    // A flattened page would force the chest to follow every change to the hem.
    const parts = wholeGroup && !signaturePage && layoutParts.length > 1
      ? layoutParts.map(part => ({...part, sourceGroup:{key:'whole', name:wholeGroup}}))
      : page.parts;
    const placed = placeDrawing({...page, parts}, aspect, panel);
    const isSignature = part => signaturePage || part.image.name === signatureName || part.sourceGroup?.name === signatureName;
    if (!parts.some(isSignature)) return placed;

    const frame = window.SBPackage.hemSignature.fit(panel, drawingAspect * signature.w / signature.h);
    const scaleX = frame.w / signature.w;
    const scaleY = scaleX * panel.widthCm / (panel.lengthCm * drawingAspect);
    return placed.map((element, i) => {
      if (!isSignature(parts[i])) return element;
      const {box} = parts[i];
      return {...element, position:{
        fixedHem:true,
        x:frame.x + (box.x + box.w/2 - signature.x - signature.w/2) * scaleX,
        y:frame.y + (box.y + box.h/2 - signature.y - signature.h/2) * scaleY,
        w:box.w * scaleX
      }};
    });
  }

  // Normalize the chosen elements together so the original spacing and overlap survive.
  function placeDrawing({parts, drawingAspect, paperArt, placement, layoutParts = parts}, aspect, panel) {
    if (!parts.length) return [];
    const boxes = parts.map(p => p.box), left = Math.min(...boxes.map(b => b.x)), top = Math.min(...boxes.map(b => b.y));
    const width = Math.max(...boxes.map(b => b.x + b.w)) - left;
    const height = Math.max(...boxes.map(b => b.y + b.h)) - top;
    // At garment scale the Corel page is the shirt's flat panel. Otherwise preserve the
    // artwork's nominal size and relative spacing, leaving final garment placement editable.
    const onPaper = panel && paperArt &&
      Math.abs(paperArt.pageWidthCm-panel.widthCm) <= .1 && Math.abs(paperArt.pageLengthCm-panel.lengthCm) <= .1;
    if (onPaper && parts.every(({box}) => {
      const x = paperArt.leftCm+(box.x+box.w/2)*paperArt.widthCm, y = paperArt.topCm+(box.y+box.h/2)*paperArt.heightCm;
      return x >= 0 && x <= panel.widthCm && y >= 0 && y <= panel.lengthCm && box.w*paperArt.widthCm <= panel.widthCm*2;
    })) {
      return parts.map(({image,box,sourceGroup}) => ({image,sourceGroup,position:{
        x:(paperArt.leftCm+(box.x+box.w/2)*paperArt.widthCm)/panel.widthCm,
        y:(paperArt.topCm+(box.y+box.h/2)*paperArt.heightCm)/panel.lengthCm,
        w:box.w*paperArt.widthCm/panel.widthCm
      }}));
    }
    // Artwork-sized Corel pages can name a garment destination without recording a panel origin.
    // Keep their ink size and the original distances between objects inside each placement.
    if (placement && panel && paperArt?.widthCm > 0 && paperArt.heightCm > 0) {
      const w = paperArt.widthCm / panel.widthCm, h = paperArt.heightCm / panel.lengthCm;
      const marginX = 3 / panel.widthCm, marginY = 3 / panel.lengthCm;
      const signature = layoutParts.find(part => part.image.name === signatureName)?.box;
      const motif = layoutParts.find(part => part.image.name === 'Estampa central')?.box;
      // Keep whole-art imports intact, even when separate layers have individual destinations.
      const intact = parts.length === 1 && parts[0].box.w === 1 && parts[0].box.h === 1;
      const split = placement === 'chest-and-hem' && signature && motif && !intact;
      if (w <= 1 && h <= 1 && (split || placement !== 'chest-and-hem')) {
        return parts.map(({image, box, sourceGroup}) => {
          const cx = box.x + box.w/2, cy = box.y + box.h/2;
          let x, y;
          if (placement === 'left-chest') {
            x = .7 + (cx-.5)*w;
            y = .29 + (cy-.5)*h;
          } else if (split && cy < signature.y) {
            x = .5 + (cx-motif.x-motif.w/2)*w;
            y = .38 + (cy-motif.y-motif.h/2)*h;
          } else {
            const hem = signature || unitBox;
            x = marginX + (cx-hem.x)*w;
            y = 1-marginY + (cy-hem.y-hem.h)*h;
          }
          return {image, sourceGroup, position:{x,y,w:box.w*w}};
        });
      }
    }
    const nominal = panel && paperArt && paperArt.widthCm/panel.widthCm;
    const unitX = nominal && nominal*width <= 1 && nominal*aspect/drawingAspect*height <= 1
      ? nominal : Math.min(.44 / width, .48 * drawingAspect / (height * aspect));
    const unitY = unitX * aspect / drawingAspect;
    return parts.map(({image, box, sourceGroup}) => ({image, sourceGroup, position: {
      x: .5 + (box.x + box.w / 2 - left - width / 2) * unitX,
      y: Math.max(.38, height*unitY/2) + (box.y + box.h / 2 - top - height / 2) * unitY,
      w: box.w * unitX
    }}));
  }

  window.SBCorelImport = Object.freeze({choose, place});
})();
