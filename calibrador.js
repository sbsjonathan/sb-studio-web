(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const api = window.SBPackage;
  const faces = { front: 'frente', back: 'costas' };
  const pct = n => Number((n * 100).toFixed(2));
  const formatted = n => pct(n).toLocaleString('pt-BR');
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const otherSide = () => side === 'front' ? 'back' : 'front';
  const display = (element, value) => { element.hidden = !value; };

  const {envelope, transform} = window.SBCalibrationTransform;
  let pkg, model = 'male', side = 'front', garment = 'short', scope = 'base';
  let selected = new Set(), isolated = null, multi = false;
  let scene = null, viewToken = 0, paintFrame = 0, drag = null, zoom = 1;
  let panX = 0, panY = 0;
  let dirty = false, busy = false, revision = 0, lastSaved = '', stateId = 0, savedStateId = 0;
  const undoStack = [], redoStack = [];

  function feedback(text, error = false) {
    $('feedback').classList.toggle('error', error);
    $('feedback').textContent = text;
  }

  function saveNotice(text, error = false) {
    $('save-notice').classList.toggle('error', error);
    $('save-notice').textContent = text;
  }

  function fileStatus() {
    $('file-status').textContent = dirty ? 'Alterações por salvar' : lastSaved || 'Novo pacote';
    $('save').disabled = busy;
    $('save-folder').disabled = busy || !(pkg.sides.front.length || pkg.sides.back.length);
    for (const id of ['open','new-package','import','uniformes-open','package-name','group-name']) $(id).disabled = busy;
    for (const id of ['copy','remove']) $(id).disabled = busy || !selected.size;
    $('undo').disabled = busy || !undoStack.length;
    $('redo').disabled = busy || !redoStack.length;
  }

  const baseLayers = () => pkg.sides[side];
  const groups = () => pkg.groups?.[side] || [];
  const overrideFor = id => pkg.overrides?.[[model, side, garment].join('/')]?.[id];
  const exactGroup = () => groups().find(g => g.layerIds.length === selected.size && g.layerIds.every(id => selected.has(id)));
  const selectedFrom = layers => layers.filter(p => selected.has(p.id));

  function snapshot() {
    // Image payloads never change. History stores their references and clones editable metadata.
    const {images, ...meta} = pkg;
    return {pkg:{...JSON.parse(JSON.stringify(meta)), images:images.slice()}, model, garment, side, scope,
      selected:[...selected], isolated, stateId};
  }
  function pushStep(stack, step) {
    stack.push(step);
    if (stack.length > 32) stack.shift();
    const payloads = new Set();
    let bytes = 0;
    for (let i = stack.length-1; i >= 0; i--) {
      for (const im of stack[i].pkg.images) {
        if (!payloads.has(im)) { payloads.add(im); bytes += im.src.length; }
      }
      if (bytes > 128*1024*1024 && i < stack.length-1) { stack.splice(0, i+1); break; }
    }
  }
  function markChanged(before, batch) {
    saveNotice('');
    if (before) { pushStep(undoStack, before); if (batch) batch.saved = true; }
    redoStack.length = 0;
    stateId = ++revision;
    dirty = true;
    fileStatus();
  }
  function resetHistory() {
    saveNotice('');
    undoStack.length = redoStack.length = 0;
    stateId = savedStateId = ++revision;
    dirty = false; drag = null; multi = false; isolated = null;
  }
  function restore(from, to) {
    if (busy || !from.length) return;
    saveNotice('');
    pushStep(to, snapshot());
    const s = from.pop(), changedView = s.model !== model || s.side !== side || s.garment !== garment;
    pkg = s.pkg; model = s.model; garment = s.garment; side = s.side; scope = s.scope;
    selected = new Set(s.selected); isolated = s.isolated; stateId = s.stateId; ++revision;
    dirty = stateId !== savedStateId; drag = null;
    $('package-name').value = pkg.name; $('model').value = model; $('garment').value = garment;
    if (changedView) loadView(true);
    else { refreshPanel(); focusZoom(); queuePaint(); }
  }
  function setBusy(value) { busy = value; fileStatus(); }

  function visibleLayers() {
    const parts = api.getLayers(pkg, model, side, garment);
    if (scope !== 'base' || !selected.size) return parts;
    const bases = new Map(baseLayers().map(p => [p.id, p]));
    return parts.map(p => selected.has(p.id) ? {...p, ...bases.get(p.id)} : p);
  }

  function pick(ids, {toggle = false, member = null, center = false} = {}) {
    if (toggle) {
      const remove = ids.every(id => selected.has(id));
      for (const id of ids) remove ? selected.delete(id) : selected.add(id);
    } else selected = new Set(ids);
    isolated = member && selected.size === 1 && selected.has(member) ? member : null;
    refreshPanel();
    if (center && zoom > 1) focusZoom();
    queuePaint();
  }

  function selectedBox(items = selectedFrom(visibleLayers())) {
    return scene && envelope(items.map(p => scene.bounds(p)));
  }
  function panTo(x,y) {
    const plane = $('plane');
    panX = clamp(x, 1-zoom, 0); panY = clamp(y, 1-zoom, 0);
    plane.style.transform = 'translate(' + panX*100 + '%, ' + panY*100 + '%) scale(' + zoom + ')';
    plane.style.setProperty('--zoom-inverse', String(1/zoom));
  }
  function focusZoom() {
    let x = .5, y = .5;
    if (scene && zoom > 1) {
      const box = selectedBox(), p = scene.project(box?.cx ?? .5, box?.cy ?? .4), g = scene.geometry;
      x = (g.left + p.x * g.w) / g.width;
      y = (g.top + p.y * g.h) / g.height;
    }
    panTo(.5-x*zoom, .5-y*zoom);
    const label = zoom === 4 ? 'Ver peça inteira' : 'Ampliar prévia para ' + zoom*2 + ' vezes';
    $('zoom').setAttribute('aria-label', label); $('zoom').title = label;
    $('zoom').querySelector('span').textContent = zoom + '×';
    updateHint();
    showSelection();
  }

  const outlines = new Map();
  function drawBox(element, r) {
    const g = scene.geometry;
    element.style.left = (g.left + r.x*g.w) / g.width*100 + '%';
    element.style.top = (g.top + r.y*g.h) / g.height*100 + '%';
    element.style.width = r.w*g.w / g.width*100 + '%';
    element.style.height = r.h*g.h / g.height*100 + '%';
  }
  function showSelection() {
    const box = $('selection'), parts = scene ? selectedFrom(visibleLayers()) : [];
    for (const [id, el] of outlines) if (parts.length < 2 || !selected.has(id)) { el.remove(); outlines.delete(id); }
    const rects = parts.map(p => scene.viewBounds(scene.bounds(p)));
    const r = envelope(rects.filter(rect => rect.w > 0 && rect.h > 0));
    display(box, !!r);
    if (!r) return;
    drawBox(box, r);
    const rect = box.getBoundingClientRect();
    box.classList.toggle('compact', Math.min(rect.width, rect.height)<31);
    if (parts.length > 1) parts.forEach((p, i) => {
      let el = outlines.get(p.id);
      if (!el) {
        el = document.createElement('div'); el.className = 'selection-member'; el.setAttribute('aria-hidden','true');
        box.before(el); outlines.set(p.id,el);
      }
      drawBox(el, rects[i]);
    });
  }

  function refreshPosition(skipField) {
    const items = selectedFrom(visibleLayers()), box = selectedBox(items);
    display($('position'), !!box);
    if (box) {
      const values = {x:box.cx, y:box.cy, w:box.w};
      $('w').max = selected.size > 1 ? '300' : '200';
      for (const k of ['x','y','w']) if (skipField !== k) $(k).value = pct(values[k]);
      for (const button of $('scope').children) button.setAttribute('aria-pressed', String(button.dataset.scope === scope));
      $('context').textContent = scope === 'base' ? 'Posição compartilhada nas vistas da ' + faces[side] + '.' :
        $('model').selectedOptions[0].text + ' · ' + $('garment').selectedOptions[0].text + ' · ' + faces[side] + '.';
      display($('base-details'), scope === 'override');
      if (scope === 'override') {
        const originals = new Map(baseLayers().map(p => [p.id,p]));
        const base = selectedBox(items.map(p=>({...p,...originals.get(p.id)})));
        $('base-values').textContent = 'Base · X ' + formatted(base.cx) + '% · Y ' + formatted(base.cy) + '% · largura ' + formatted(base.w) + '%';
        $('reset-override').disabled = !items.some(p => overrideFor(p.id));
      }
    }
    showSelection();
  }

  function layerButton(p, group) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'layer' + (group ? ' in-group' : ''); b.dataset.layer = p.id;
    b.setAttribute('aria-pressed', String(selected.has(p.id)));
    if (group) b.title = 'Editar somente ' + p.name;
    const im = document.createElement('img'); im.className = 'thumbnail'; im.alt = ''; im.src = p.src;
    const name = document.createElement('span'); name.className = 'layer-name'; name.textContent = p.name;
    const note = document.createElement('span'); note.className = 'layer-note'; note.textContent = overrideFor(p.id) ? 'Com ajuste' : 'Base';
    b.append(im, name, note);
    b.onclick = e => {
      pick([p.id], {toggle:multi || modifier(e), member:group ? p.id : null, center:true});
      if (!e.detail) $('guides').focus({preventScroll:true});
    };
    return b;
  }

  function updateHint() {
    const hint = multi ? 'Toque nos elementos para incluir ou retirar da seleção. Arraste para mover o conjunto.' :
      exactGroup() ? 'Arraste o grupo. Para editar só um elemento, selecione seu nome na lista.' :
      'Toque na estampa para selecionar e arraste para posicionar. O canto inferior ajusta o tamanho.';
    $('view-note').textContent = hint + (zoom > 1 ? ' Arraste o fundo para percorrer a peça.' : '');
  }

  function refreshPanel() {
    const parts = visibleLayers(), byGroup = new Map(), displayed = new Set();
    for (const g of groups()) for (const id of g.layerIds) byGroup.set(id,g);
    const order = [...parts].reverse(), list = $('layers');
    list.replaceChildren();
    for (const p of order) {
      const group = byGroup.get(p.id);
      if (!group) { list.append(layerButton(p,null)); continue; }
      if (displayed.has(group.id)) continue;
      displayed.add(group.id);
      const header = document.createElement('button');
      header.type = 'button'; header.className = 'layer-group'; header.dataset.group = group.id;
      header.setAttribute('aria-pressed', String(group.layerIds.every(id=>selected.has(id))));
      header.textContent = group.name + ' · ' + group.layerIds.length;
      header.onclick = e => {
        pick(group.layerIds, {toggle:multi || modifier(e), center:true});
        if (!e.detail) $('guides').focus({preventScroll:true});
      };
      list.append(header, ...order.filter(part=>byGroup.get(part.id) === group).map(part=>layerButton(part,group)));
    }
    const combined = exactGroup(), individual = parts.find(p=>selected.has(p.id));
    $('count').textContent = String(parts.length);
    display($('empty'), !parts.length); display($('selection-tools'), !!parts.length); display($('layer-actions'), !!selected.size);
    $('multi').setAttribute('aria-pressed', String(multi));
    $('select-all').disabled = !parts.length || selected.size === parts.length;
    $('clear-selection').disabled = !selected.size;
    $('group').disabled = selected.size < 2 || !!combined;
    $('ungroup').disabled = !groups().some(g => g.layerIds.every(id=>selected.has(id)));
    display($('group-name-row'), !!combined);
    if (combined && document.activeElement !== $('group-name')) $('group-name').value = combined.name;
    $('selection-status').textContent = combined ? combined.name + ' · ' + selected.size + ' elementos' :
      selected.size > 1 ? selected.size + ' elementos selecionados' : individual ? individual.name : 'Nenhum elemento selecionado';
    updateHint();
    $('copy').querySelector('span').textContent = 'Copiar para ' + faces[otherSide()];
    for (const button of $('side').children) button.setAttribute('aria-pressed', String(button.dataset.side === side));
    refreshPosition(); fileStatus();
  }

  let grid = false;
  const drawing = () => ({grid, garment, ink:'original', layers:visibleLayers()});
  function queuePaint() {
    if (!scene || paintFrame) return;
    paintFrame = requestAnimationFrame(async () => {
      paintFrame = 0;
      const target = scene;
      if (!target) return;
      try {
        await target.set(drawing());
        if (target === scene) showSelection();
      } catch (error) { if (target === scene) feedback(error.message, true); }
    });
  }

  async function loadView(keepScope = false) {
    const ticket = ++viewToken;
    if (!keepScope) scope = baseLayers().some(layer => overrideFor(layer.id)) ? 'override' : 'base';
    drag = null; scene = null;
    $('stage').setAttribute('aria-busy', 'true');
    $('load').textContent = 'Carregando modelo…'; display($('load'), true);
    refreshPanel();
    try {
      await window.SB_PREPARE_MEDIA(model, side, garment);
      if (ticket !== viewToken) return;
      const plate = window.SB_PLATES(model, side, garment);
      const canvas = document.createElement('canvas');
      canvas.id = 'preview'; canvas.setAttribute('aria-label','Posicionamento na ' + faces[side] + ' · ' + $('model').selectedOptions[0].text);
      const fresh = await window.Mockup.mount(canvas, {plate:plate.src, mask:plate.mask, printMask:plate.printMask, projection:plate.projection, technical:plate.technical, garment, positionGuide:true, deferFirstFrame:true});
      if (ticket !== viewToken) return;
      await fresh.set(drawing());
      if (ticket !== viewToken) return;
      $('preview').replaceWith(canvas);
      scene = fresh;
      $('stage').setAttribute('aria-busy', 'false'); display($('load'), false);
      refreshPanel(); focusZoom(); queuePaint();
    } catch (error) {
      if (ticket !== viewToken) return;
      $('stage').setAttribute('aria-busy', 'false'); $('load').textContent = 'Prévia indisponível';
      feedback(error.message, true);
    }
  }

  function place(target, {items,box,batch,skipField} = {}) {
    if (busy || !scene || !selected.size) return;
    items ||= selectedFrom(visibleLayers()); box ||= selectedBox(items);
    const current = new Map(selectedFrom(visibleLayers()).map(p=>[p.id,p]));
    const patches = [];
    for (const next of transform(items,box,target)) {
      const previous = current.get(next.id), patch = {};
      for (const key of ['x','y','w']) if (Math.abs(next[key]-previous[key]) > 1e-10) patch[key] = next[key];
      if (Object.keys(patch).length) patches.push([next.id,patch]);
    }
    if (!patches.length) return;
    try {
      const before = batch?.saved ? null : snapshot();
      for (const [id, patch] of patches) api.setPlacement(pkg, model, side, garment, id, patch, scope);
      markChanged(before,batch);
      if (scope === 'override') for (const b of $('layers').querySelectorAll('[data-layer]')) {
        if (selected.has(b.dataset.layer) && overrideFor(b.dataset.layer)) b.querySelector('.layer-note').textContent = 'Com ajuste';
      }
      refreshPosition(skipField); queuePaint();
    } catch (error) { feedback(error.message, true); }
  }

  function nudge(direction, fine = false) {
    const box = selectedBox();
    if (!box) return;
    const step = fine ? .001 : .005;
    if (direction === 'left' || direction === 'right') place({x:box.cx + (direction === 'left' ? -step : step)});
    else place({y:box.cy + (direction === 'up' ? -step : step)});
  }
  const modifier = e => e.shiftKey || e.ctrlKey || e.metaKey;
  function point(event) {
    const r = $('guides').getBoundingClientRect(), g = scene.geometry;
    const px = (event.clientX-r.left)*g.width/r.width, py = (event.clientY-r.top)*g.height/r.height;
    return {px,py,unit:g.width/r.width, ...scene.unproject((px-g.left)/g.w,(py-g.top)/g.h)};
  }
  function canvasUnit(id) {
    const group = groups().find(g=>g.layerIds.includes(id));
    return group && isolated !== id ? group.layerIds : [id];
  }
  function gestures() {
    const guides = $('guides');
    guides.onpointerdown = e => {
      if (busy || !scene || !e.isPrimary || e.button !== 0) return;
      const p = point(e), resize = !!e.target.closest('#handle'), moveHandle = !!e.target.closest('#move-handle');
      const hit = !resize && !moveHandle && scene.hitLayer(p.px,p.py, p.unit*(e.pointerType === 'touch' ? 4 : 1));
      const additive = multi || modifier(e);
      let tap = null;
      if (hit) {
        const ids = canvasUnit(hit);
        if (selected.has(hit)) {
          tap = () => pick(ids,{toggle:additive, member:isolated === hit ? hit : null});
        } else pick(ids,{toggle:additive});
      } else if (!resize && !moveHandle) {
        const box = $('selection').getBoundingClientRect();
        const within = selected.size && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
        if (!within) {
          if (zoom > 1) {
            drag = {pointer:e.pointerId,clientX:e.clientX,clientY:e.clientY,pan:true,panX,panY,tap:additive ? null : () => pick([])};
            guides.setPointerCapture(e.pointerId); guides.focus({preventScroll:true}); e.preventDefault();
          } else if (!additive) pick([]);
          return;
        }
        if (!additive) tap = () => pick([]);
      }
      const items = selectedFrom(visibleLayers()), box = selectedBox(items);
      if (!box) return;
      drag = {pointer:e.pointerId, origin:p, clientX:e.clientX, clientY:e.clientY, items,box,resize,tap,moved:false};
      guides.setPointerCapture(e.pointerId);
      guides.focus({preventScroll:true}); e.preventDefault();
    };
    guides.onpointermove = e => {
      if (!scene || !drag || e.pointerId !== drag.pointer) return;
      if (!drag.moved && Math.hypot(e.clientX-drag.clientX,e.clientY-drag.clientY)<(e.pointerType === 'touch' ? 3 : 1.5)) return;
      drag.moved = true;
      if (drag.pan) {
        const r = guides.getBoundingClientRect();
        panTo(drag.panX+(e.clientX-drag.clientX)*zoom/r.width,drag.panY+(e.clientY-drag.clientY)*zoom/r.height);
        return;
      }
      const p = point(e), {origin,box,items,resize} = drag;
      let dest;
      if (resize) {
        const distance = v=>Math.hypot((v.x-box.cx)*scene.geometry.aspect,v.y-box.cy);
        dest = {w:box.w*distance(p)/Math.max(.00001,distance(origin))};
      } else dest = {x:box.cx + p.x-origin.x, y:box.cy + p.y-origin.y};
      place(dest, {items,box,batch:drag});
    };
    guides.onpointerup = e => {
      if (drag?.pointer !== e.pointerId) return;
      const {tap,moved} = drag; drag = null;
      if (!moved && tap) tap();
    };
    const cancel = e => { if (drag?.pointer === e.pointerId) drag = null; };
    guides.onpointercancel = cancel; guides.onlostpointercapture = cancel;
  }

  const isDrawing = file => /\.(?:cdr|svg)$/i.test(file.name) || file.type === 'image/svg+xml';
  async function importFiles(files) {
    if (busy || !files.length) return;
    const target = side, accepted = [], errors = [], before = snapshot();
    const aspect = scene?.geometry.aspect || 1;
    setBusy(true); feedback('Lendo arquivos…');
    try {
      for (const file of files) {
        try {
          if (isDrawing(file)) {
            feedback('Abrindo ' + file.name + '…');
            const choice = await window.SBCorelImport.choose(file);
            const elements = window.SBCorelImport.place(choice, aspect);
            if (!elements.length) continue;
            const next = snapshot().pkg, importedGroups = new Map();
            const ids = elements.map(({image, position, sourceGroup}) => {
              const id = api.addImage(next, image, target, position);
              if (sourceGroup) {
                if (!importedGroups.has(sourceGroup.key)) importedGroups.set(sourceGroup.key, {name:sourceGroup.name, ids:[]});
                importedGroups.get(sourceGroup.key).ids.push(id);
              }
              return id;
            });
            for (const group of importedGroups.values()) if (group.ids.length > 1) api.groupLayers(next,target,group.ids,group.name);
            if (pkg.name === 'Nova estampa' && !pkg.images.length) {
              const name = file.name.replace(/\.(?:cdr|svg)$/i, '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 120);
              if (name) { next.name = name; $('package-name').value = name; }
            }
            pkg = next;
            accepted.push(...ids);
            continue;
          }
          const image = await api.importImage(file);
          const width = Math.max(.001, Math.min(.34,.40*image.width/image.height/aspect));
          accepted.push(api.addImage(pkg, image, target, {x:.5,y:.36+(accepted.length%4)*.055,w:width}));
        } catch (error) { errors.push(file.name + ' — ' + error.message); }
      }
      if (accepted.length) {
        if (side === target) { isolated = null; selected = new Set(canvasUnit(accepted[0])); scope = 'base'; }
        markChanged(before); refreshPanel(); queuePaint();
      }
      const note = accepted.length === 1 ? '1 camada adicionada' : accepted.length + ' camadas adicionadas';
      feedback([accepted.length ? note + ' à ' + faces[target] + '.' : '', ...errors].filter(Boolean).join(' '), !!errors.length);
    } finally { setBusy(false); }
  }

  function bindUniformes() {
    const entries = window.SB_UNIFORMES || [];
    const catalog = new Map((window.SBCorelUniformes || []).map(art => [art.fileName.replace(/\.cdr$/i,''), art]));
    const allSvg = entries.length > 0 && entries.every(entry => /\.svg$/i.test(entry.name));
    $('uniformes-count').textContent = entries.length + (allSvg ? ' estampas em SVG' : ' arquivos do CorelDRAW');
    const dialog = $('uniformes-dialog');
    $('uniformes-open').onclick = () => dialog.showModal();
    for (const entry of entries) {
      const button = document.createElement('button'), image = document.createElement('img');
      const name = document.createElement('span');
      const art = catalog.get(entry.name.replace(/\.(cdr|svg)$/i,''));
      button.type = 'button'; button.dataset.code = entry.code; button.title = entry.name;
      image.alt = ''; image.src = art?.thumbnail || 'assets/corel-uniformes/' + entry.code + '.png';
      name.textContent = art?.title || entry.name;
      button.append(image, name);
      button.onclick = () => {
        dialog.close();
        const bytes = Uint8Array.from(atob(entry.data), c => c.charCodeAt(0));
        const type = /\.svg$/i.test(entry.name) ? 'image/svg+xml' : 'application/vnd.corel-draw';
        importFiles([new File([bytes], entry.name, {type})]);
      };
      $('uniformes-grid').append(button);
    }
  }

  function confirmReplace(action = 'Abrir outro pacote') {
    if (!dirty) return Promise.resolve(true);
    const d = $('replace');
    $('replace-action').textContent = action;
    return new Promise(resolve => {
      d.returnValue = 'cancel'; d.addEventListener('close', () => resolve(d.returnValue === 'replace'), { once: true });
      d.showModal();
    });
  }

  async function newPackage() {
    if (busy) return;
    setBusy(true);
    try {
      if (!await confirmReplace('Criar novo pacote')) return;
      pkg = api.create();
      resetHistory();
      lastSaved = '';
      $('package-name').value = pkg.name;
      side = 'front';
      selected = new Set();
      zoom = 1;
      feedback('');
      await loadView();
    } finally { setBusy(false); }
  }

  async function openFile(file) {
    if (!file || busy) return;
    if (isDrawing(file)) return importFiles([file]);
    setBusy(true); feedback('Lendo pacote…');
    try {
      const next = await api.read(file);
      if (!await confirmReplace()) { feedback(''); return; }
      pkg = next; resetHistory(); lastSaved = 'Pacote aberto';
      side = pkg.sides.front.length || !pkg.sides.back.length ? 'front' : 'back';
      scope = 'base'; selected = new Set();
      if (baseLayers().length) selected = new Set(canvasUnit(baseLayers().at(-1).id));
      $('package-name').value = pkg.name;
      feedback(`${file.name} aberto.`); await loadView();
    } catch (error) { feedback(error.message, true); }
    finally { setBusy(false); }
  }

  async function saveFile(toFolder = false) {
    if (busy) return;
    if (document.activeElement?.matches('#x,#y,#w,#group-name')) document.activeElement.blur();
    if (!(pkg.sides.front.length || pkg.sides.back.length)) {
      saveNotice('Escolha uma estampa em Pasta UNIFORMES ou use Adicionar arte antes de salvar.');
      return;
    }
    if (!pkg.name.trim()) {
      $('package-name').focus();
      saveNotice('Dê um nome ao pacote antes de salvar.', true);
      return;
    }
    setBusy(true); saveNotice('Preparando arquivo…');
    try {
      let directoryHandle = null;
      if (toFolder) {
        try { directoryHandle = await api.pickDirectory(); }
        catch (error) {
          if (!['NotAllowedError', 'SecurityError', 'NotSupportedError'].includes(error.name)) throw error;
        }
        if (!directoryHandle) {
          saveNotice('A pasta não está disponível. Use Salvar edição para baixar o arquivo.');
          return;
        }
      }
      const version = revision, result = await api.save(pkg, { directoryHandle });
      if (version === revision) { dirty = false; savedStateId = stateId; lastSaved = 'Pacote salvo'; }
      saveNotice(result.method === 'directory' ? `${result.filename} salvo na pasta ${directoryHandle.name}.` : `Download de ${result.filename} iniciado.`);
    } catch (error) {
      if (error.name === 'AbortError') saveNotice('Salvamento cancelado.');
      else saveNotice(error.message, true);
    }
    finally { setBusy(false); }
  }

  function selectAll() { pick(baseLayers().map(p=>p.id)); }
  function groupSelection() {
    if (busy || selected.size < 2 || exactGroup()) return;
    try {
      const before = snapshot(), group = api.groupLayers(pkg,side,[...selected]);
      isolated = null; multi = false;
      markChanged(before); refreshPanel(); feedback(group.name + ' criado.');
    } catch (error) { feedback(error.message,true); }
  }
  function ungroupSelection() {
    if (busy) return;
    const whole = groups().filter(g=>g.layerIds.every(id=>selected.has(id)));
    if (!whole.length) return;
    const before = snapshot();
    api.ungroupLayers(pkg,side,whole.flatMap(g=>g.layerIds));
    multi = false; isolated = null;
    markChanged(before); refreshPanel(); feedback('Elementos desagrupados.');
  }
  function keyboard(e) {
    if (document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key === 's') {
      e.preventDefault();
      if (!busy && !e.repeat) saveFile();
      return;
    }
    if (busy || e.target.closest('input,select,textarea,[contenteditable="true"]')) return;
    if (e.metaKey || e.ctrlKey) {
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) restore(redoStack,undoStack); else restore(undoStack,redoStack);
      } else if (key === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection(); else groupSelection();
      } else if (key === 'a' && baseLayers().length) { e.preventDefault(); selectAll(); }
      return;
    }
    if (e.key === 'Escape') { multi = false; pick([]); return; }
    const dir = {ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];
    if (dir && selected.size) { e.preventDefault(); nudge(dir,e.shiftKey); }
  }
  function bind() {
    let nameBatch = {};
    $('package-name').onfocus = () => { nameBatch = {}; };
    $('package-name').oninput = e => {
      const before = nameBatch.saved ? null : snapshot();
      pkg.name = e.target.value; markChanged(before,nameBatch);
    };
    $('undo').onclick = () => restore(undoStack,redoStack);
    $('redo').onclick = () => restore(redoStack,undoStack);
    $('multi').onclick = () => { multi = !multi; refreshPanel(); };
    $('select-all').onclick = selectAll;
    $('clear-selection').onclick = () => pick([]);
    $('group').onclick = groupSelection;
    $('ungroup').onclick = ungroupSelection;
    $('group-name').onchange = e => {
      const group = exactGroup();
      if (!group) return;
      const name = e.target.value.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,120) || group.name;
      e.target.value = name;
      if (group.name === name) return;
      const before = snapshot();
      group.name = name;
      markChanged(before);
      const caption = group.name + ' · ' + group.layerIds.length;
      const header = [...$('layers').querySelectorAll('[data-group]')].find(b=>b.dataset.group === group.id);
      if (header) header.textContent = caption;
      $('selection-status').textContent = caption + ' elementos';
    };
    $('group-name').onkeydown = e => { if (e.key==='Enter') e.target.blur(); };
    $('grid').onclick = () => { grid = !grid; $('grid').setAttribute('aria-pressed',String(grid)); queuePaint(); };
    document.addEventListener('keydown',keyboard);
    $('open').onclick = () => $('package-file').click();
    $('new-package').onclick = newPackage;
    $('package-file').onchange = e => { const file = e.target.files[0]; e.target.value = ''; openFile(file); };
    $('save').onclick = () => saveFile();
    $('save-folder').hidden = typeof window.showDirectoryPicker !== 'function';
    $('save-folder').onclick = () => saveFile(true);
    $('zoom').onclick = () => { zoom = zoom === 4 ? 1 : zoom * 2; focusZoom(); };
    window.addEventListener('resize', showSelection);
    $('import').onclick = () => $('image-files').click();
    $('image-files').onchange = e => { const files = [...e.target.files]; e.target.value = ''; importFiles(files); };
    for (const zone of [$('stage'), document.querySelector('.layers')]) {
      zone.ondragover = e => {
        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; $('stage').classList.add('drag-over');
      };
      zone.ondragleave = e => { if (!zone.contains(e.relatedTarget)) $('stage').classList.remove('drag-over'); };
      zone.ondrop = e => { e.preventDefault(); $('stage').classList.remove('drag-over'); importFiles([...e.dataTransfer.files]); };
    }
    $('model').onchange = e => { model = e.target.value; loadView(); };
    $('garment').onchange = e => { garment = e.target.value; loadView(); };
    for (const b of $('side').children) b.onclick = () => {
      if (side === b.dataset.side) return;
      side = b.dataset.side; selected = new Set(); isolated = null; loadView();
    };
    for (const b of $('scope').children) b.onclick = () => { scope = b.dataset.scope; refreshPanel(); queuePaint(); };
    for (const k of ['x','y','w']) {
      const field = $(k);
      let batch = {};
      field.onfocus = () => { batch = {}; };
      field.oninput = () => {
        if (Number.isFinite(field.valueAsNumber) && field.validity.valid) place({[k]:field.valueAsNumber/100},{skipField:k,batch});
      };
      field.onchange = () => {
        if (Number.isFinite(field.valueAsNumber)) place({[k]:clamp(field.valueAsNumber,Number(field.min),Number(field.max))/100},{batch});
        refreshPosition();
      };
      field.onkeydown = e => { if (e.key === 'Enter') field.blur(); };
    }
    for (const b of $('nudge').children) b.onclick = () => nudge(b.dataset.move);
    $('reset-override').onclick = () => {
      const ids = [...selected].filter(id=>overrideFor(id));
      if (busy || !ids.length) return;
      const before = snapshot();
      for (const id of ids) api.clearOverride(pkg,model,side,garment,id);
      markChanged(before); refreshPanel(); queuePaint();
    };
    $('remove').onclick = () => {
      if (busy || !selected.size) return;
      const before = snapshot();
      for (const id of selected) api.removeLayer(pkg,side,id);
      selected.clear(); isolated = null;
      markChanged(before); refreshPanel(); queuePaint();
    };
    $('copy').onclick = () => {
      if (busy || !selected.size) return;
      const before = snapshot();
      try {
        const placements = new Map(selectedFrom(visibleLayers()).map(({id,x,y,w})=>[id,{x,y,w}]));
        const ids = api.copyLayers(pkg,side,[...selected],placements);
        side = otherSide(); selected = new Set(ids); scope = 'base'; isolated = null;
        markChanged(before); loadView(true);
        feedback((ids.length === 1 ? 'Elemento copiado' : 'Elementos copiados') + ' para ' + faces[side] + '.');
      } catch (error) { feedback(error.message,true); }
    };
    window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    gestures();
  }

  if (!api || !window.Mockup || !window.SB_MODELS) { feedback('Não foi possível carregar os recursos do calibrador.', true); return; }
  pkg = api.create('Nova estampa'); $('package-name').value = pkg.name;
  for (const item of window.SB_MODELS) $('model').add(new Option(item.name, item.id));
  $('model').value = model;
  bind(); bindUniformes(); loadView();
  if (new URLSearchParams(location.search).get('pasta') === 'uniformes') $('uniformes-dialog').showModal();
  if (['https:', 'http:'].includes(location.protocol)) {
    $('app-manifest').href = 'calibrador.webmanifest';
    navigator.serviceWorker?.register('./sw.js').catch(() => {});
  }
})();
