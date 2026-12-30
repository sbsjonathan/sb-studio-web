(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const api = window.SBPackage;
  const faces = {front:'frente', back:'costas', leftSleeve:'manga esquerda', rightSleeve:'manga direita'};
  const pct = n => Number((n * 100).toFixed(2));
  const formatted = n => pct(n).toLocaleString('pt-BR');
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const otherSide = () => ({front:'back',back:'front',leftSleeve:'rightSleeve',rightSleeve:'leftSleeve'})[side];
  const physical = () => api.referenceFor(pkg);
  const panelSize = () => physical() && api.panelFor(pkg,side,garment);
  const hasArt = () => Object.values(pkg.sides).some(layers=>layers.length);
  const rounded = n => Number(n.toFixed(3));
  const display = (element, value) => { element.hidden = !value; };

  const {envelope, transform} = window.SBCalibrationTransform;
  let pkg, model = 'male', side = 'front', garment = 'short', scope = 'base';
  let mode = 'flat', orbit = null, leaving = false, draftTimer, ready = false, draftFailed = false;
  let libraryRevision = null;
  let previewFabric = '', previewInk = 'original';
  let selected = new Set(), isolated = null, multi = false;
  let scene = null, viewToken = 0, paintFrame = 0, drag = null, camera;
  let dirty = false, busy = false, revision = 0, stateId = 0, savedStateId = 0;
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
    $('signature-insert').disabled = busy;
    $('save').disabled = busy;
    $('save-folder').disabled = busy || !hasArt();
    $('production-kit').disabled = busy || !hasArt() || !physical();
    $('open-studio').disabled = busy || !hasArt();
    $('apply-reference').disabled = busy;
    for (const id of ['open','import','uniformes-open','package-name','group-name','model','garment','preview-fabric','preview-ink']) $(id).disabled = busy;
    for (const button of $('side').children) button.disabled = busy;
    for (const id of ['copy','remove']) $(id).disabled = busy || !selected.size;
    $('undo').disabled = busy || !undoStack.length;
    $('redo').disabled = busy || !redoStack.length;
  }

  const baseLayers = () => pkg.sides[side];
  const groups = () => pkg.groups?.[side] || [];
  const overrideFor = id => !physical() && pkg.overrides?.[[model, side, garment].join('/')]?.[id];
  const exactGroup = () => groups().find(g => g.layerIds.length === selected.size && g.layerIds.every(id => selected.has(id)));
  const selectedFrom = layers => layers.filter(p => selected.has(p.id));
  const isFixedHem = layer => side === 'front' && layer.fixedHem === true;

  function copyPackage(source) {
    // Image payloads never change; editable placement and group metadata must be isolated.
    const {images, ...meta} = source;
    return {...JSON.parse(JSON.stringify(meta)), images:images.slice()};
  }
  function snapshot() {
    return {pkg:copyPackage(pkg), model, garment, side, scope,mode,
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
    fileStatus(); scheduleDraft();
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
    const s = from.pop();
    const changedView = s.model !== model || s.side !== side || s.garment !== garment || s.mode !== mode ||
      JSON.stringify(s.pkg.reference) !== JSON.stringify(pkg.reference);
    pkg = s.pkg; model = s.model; garment = s.garment; side = s.side; scope = s.scope; mode=s.mode;
    selected = new Set(s.selected); isolated = s.isolated; stateId = s.stateId; ++revision;
    dirty = stateId !== savedStateId; drag = null;
    $('package-name').value = pkg.name; $('model').value = model; $('garment').value = garment;
    scheduleDraft();
    if (changedView) loadView(true);
    else { refreshPanel(); queuePaint(); }
  }
  function setBusy(value) { busy = value; fileStatus(); }

  function saveDraft() {
    clearTimeout(draftTimer); draftTimer=null;
    if(!ready) return Promise.resolve();
    const name=pkg.name;
    const draftPkg=copyPackage(pkg);
    if (!name.trim()) draftPkg.name='Nova estampa';
    return window.SBMockupDraft.save({pkg:draftPkg,name,side,garment,model,mode,previewFabric,previewInk,selected:[...selected],dirty,libraryRevision}).catch(()=>{
      if(!draftFailed) saveNotice('Rascunho local indisponível. Use Salvar edição para guardar seu trabalho.');
      draftFailed=true;
    });
  }
  function scheduleDraft() {
    clearTimeout(draftTimer);
    if(ready) draftTimer=setTimeout(saveDraft,300);
  }

  const refFields = {'ref-width':'widthCm','ref-length':'lengthCm','ref-sleeve-width':'sleeveWidthCm','ref-sleeve-length':'sleeveLengthCm'};
  function refreshReference() {
    const ref=physical();
    display($('reference'),!!ref);
    if(!ref) return;
    $('reference-size').textContent=ref.widthCm.toLocaleString('pt-BR')+' × '+ref.lengthCm.toLocaleString('pt-BR')+' cm';
    for(const [id,field] of Object.entries(refFields)) $(id).value=rounded(ref[field]);
    display($('reference-source'),!ref.measured && ref.garment==='short' && ref.widthCm===52 && ref.lengthCm===72);
    const blank = ref.garment === 'short' ? 'camiseta regular M' : 'peça M';
    $('reference-status').textContent=ref.measured ? 'Medidas informadas para esta peça, estendida sobre a mesa.' :
      `Medidas de referência da ${blank}. Ajuste os valores com a sua peça estendida sobre a mesa.`;
  }
  function syncMode() {
    const legacy=!physical();
    const hasMesh=Boolean(window.SBGarment3D?.supports?.(garment));
    if(legacy) mode='photo';
    if(!hasMesh && mode==='orbit') mode='flat';
    for(const button of $('display-mode').children) {
      const name=button.dataset.display;
      button.setAttribute('aria-pressed',String(mode===name));
      button.disabled=name==='orbit' && !hasMesh;
      button.title=button.disabled ? 'Use o plano 2D para conferir este corte.' : '';
    }
    display($('model-label'),mode==='photo');
    display($('stage'),mode!=='orbit'); display($('orbit-stage'),mode==='orbit');
    $('plane').classList.toggle('flat-plane',mode!=='photo');
    display($('pan-view'),mode!=='orbit');
    display($('scope'),legacy && mode==='photo');
    for (const button of $('side').children) display(button,!legacy || !button.dataset.side.endsWith('Sleeve'));
    syncGrid();
    if(mode!=='orbit' && orbit) { orbit.destroy();orbit=null; }
  }
  async function setMode(next) {
    if(busy || mode===next) return;
    if(!physical() && next!=='photo') {
      const dialog=$('convert');
      dialog.returnValue='cancel';
      const confirm=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='convert'),{once:true}));
      dialog.showModal();
      if(!await confirm) return;
      const before=snapshot();
      api.setReference(pkg,{garment,widthCm:52,lengthCm:72,measured:false});
      markChanged(before);
    }
    mode=next; scope='base'; drag=null; camera?.reset(); scheduleDraft(); await loadView();
  }

  function visibleLayers() {
    const parts = api.getLayers(pkg, model, side, garment);
    if (physical()) return parts;
    if (scope !== 'base' || (mode==='photo' && !selected.size)) return parts;
    const bases = new Map(baseLayers().map(p => [p.id, p]));
    return parts.map(p => (mode!=='photo' || selected.has(p.id)) ? {...p, ...bases.get(p.id)} : p);
  }

  function pick(ids, {toggle = false, member = null} = {}) {
    if (toggle) {
      const remove = ids.every(id => selected.has(id));
      for (const id of ids) remove ? selected.delete(id) : selected.add(id);
    } else selected = new Set(ids);
    isolated = member && selected.size === 1 && selected.has(member) ? member : null;
    refreshPanel();
    queuePaint();
  }

  function positionLayers() {
    const items = selectedFrom(visibleLayers());
    const movable = items.filter(p => !isFixedHem(p));
    return movable.length ? movable : items;
  }
  function selectedBox(items = positionLayers()) {
    if (physical()) return envelope(items.map(p => api.layerBounds(p,p.panelAspect)));
    return scene && envelope(items.map(p => scene.bounds(p)));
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
    const movable = parts.some(p => !isFixedHem(p));
    const r = envelope(rects.filter((rect,i) => rect.w > 0 && rect.h > 0 && (!movable || !isFixedHem(parts[i]))));
    display(box, !!r);
    if (!r) {
      for (const el of outlines.values()) el.remove();
      outlines.clear();
      return;
    }
    drawBox(box, r);
    display($('move-handle'), movable);
    display($('handle'), movable);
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
    const items = positionLayers(), box = selectedBox(items);
    display($('position'), !!box);
    if (box) {
      const panel=panelSize(), width=panel?.widthCm||100, height=panel?.lengthCm||100;
      const fixed = items.every(isFixedHem);
      const values={x:box.cx*width-(panel?width/2:0),y:box.cy*height,w:box.w*width,h:box.h*height};
      const limits={x:panel?[-width/2,width/2]:[0,100],y:[0,height],w:[.001*width,(items.length>1?3:2)*width]};
      limits.h=[.001,limits.w[1]*values.h/values.w];
      for(const k of ['x','y','w','h']) {
        $(k).min=limits[k][0];$(k).max=limits[k][1];
        $(k).readOnly = fixed;
        if(skipField!==k) $(k).value=rounded(values[k]);
      }
      for (const button of $('nudge').children) button.disabled = fixed;
      $('align-center').disabled = fixed;
      $('xlabel').textContent=panel?'Desvio do eixo central':'Centro X';
      const sleeve=side.endsWith('Sleeve');
      $('ylabel').textContent=panel?(sleeve?'Topo da manga ao centro':'Ombro ao centro da arte'):'Centro Y';
      for(const unit of document.querySelectorAll('.pos-unit')) unit.textContent=panel?'cm':'%';
      $('nudge-label').textContent=panel?'Ajuste de 0,5 cm':'Ajuste fino';
      const sideNote=sleeve?'Considere a manga de quem veste, vista por fora.':side==='front'?'Na frente, a direita da vista é a esquerda de quem veste.':'Nas costas, a direita da vista é a direita de quem veste.';
      $('measure-note').textContent=panel?'X positivo vai para a direita do painel. '+sideNote:'A altura e a largura mantêm a proporção.';
      const edges=$('edge-distances');display(edges,!!panel);
      if(panel) {
        const outside=box.x < -1e-7 || box.y < -1e-7 || box.x+box.w>1.0000001 || box.y+box.h>1.0000001;
        const top=(box.y*height).toLocaleString('pt-BR',{maximumFractionDigits:2});
        const bottom=((1-box.y-box.h)*height).toLocaleString('pt-BR',{maximumFractionDigits:2});
        edges.textContent=outside?'A seleção ultrapassa os limites deste painel.':
          'Topo da arte a '+top+(sleeve?' cm do topo da manga · Base a ':' cm do ombro · Base a ')+bottom+(sleeve?' cm do punho':' cm da barra');
        edges.classList.toggle('outside',outside);
      }
      for (const button of $('scope').children) button.setAttribute('aria-pressed', String(button.dataset.scope === scope));
      const subject = items.length < selected.size ? (items.length > 1 ? 'das camadas livres' : 'da camada livre') :
        (items.length > 1 ? 'do conjunto' : 'da arte');
      $('context').textContent = physical() ? 'Medidas '+subject+' · '+faces[side]+'. Válidas em todas as vistas e na ficha DTF.' :
        scope === 'base' ? 'Centro e medidas '+subject+' · '+faces[side]+'.' :
        $('model').selectedOptions[0].text + ' · ' + $('garment').selectedOptions[0].text + ' · ' + faces[side] + '.';
      display($('base-details'), scope === 'override');
      if (scope === 'override') {
        const originals = new Map(baseLayers().map(p => [p.id,p]));
        const base = selectedBox(items.map(p=>({...p,...originals.get(p.id)})));
        const unit=panel?' cm':'%';
        $('base-values').textContent = 'Base · X ' + rounded((base.cx-(panel ? .5 : 0))*width) +unit+ ' · Y ' +rounded(base.cy*height)+unit+ ' · largura ' + rounded(base.w*width)+unit;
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
    const note = document.createElement('span'); note.className = 'layer-note'; note.textContent = p.fixedHem ? 'Posição fixa' : overrideFor(p.id) ? 'Com ajuste' : 'Base';
    b.append(im, name, note);
    b.onclick = e => {
      pick([p.id], {toggle:multi || modifier(e), member:group ? p.id : null});
      if (!e.detail) $('guides').focus({preventScroll:true});
    };
    return b;
  }

  function updateHint() {
    const selection = selectedFrom(baseLayers());
    if (selection.some(isFixedHem)) {
      $('view-note').textContent = selection.every(isFixedHem)
        ? 'A assinatura inferior tem posição fixa na frente da peça.'
        : 'Mova ou redimensione as camadas livres da seleção. A assinatura inferior permanece na barra.';
      return;
    }
    if(mode==='orbit') { $('view-note').textContent='Gire a peça para conferir a aplicação. Ajuste as medidas no painel ou arraste a arte no modo 2D.';return; }
    const view = mode==='photo' && side==='back' ? 'Vista traseira de referência. ' : '';
    const navigation = 'Role ou faça pinça para ampliar. Arraste com Mover vista.';
    if (!baseLayers().length) {
      $('view-note').textContent=view+navigation;
      return;
    }
    const hint = multi ? 'Toque nos elementos para incluir ou retirar da seleção. Arraste para mover o conjunto.' :
      exactGroup() ? 'Arraste o grupo. Para editar só um elemento, selecione seu nome na lista.' :
      'Toque na estampa para selecionar e arraste para posicionar. O canto inferior ajusta o tamanho.';
    $('view-note').textContent = view + hint + ' ' + navigation;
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
        pick(group.layerIds, {toggle:multi || modifier(e)});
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

  const gridKey = 'mockup-sb.grade';
  const snapKey = 'mockup-sb.encaixar';
  function preference(key, fallback) {
    try { return localStorage.getItem(key) === null ? fallback : localStorage.getItem(key) === 'true'; }
    catch { return fallback; }
  }
  function remember(key, value) {
    try { localStorage.setItem(key, String(value)); } catch { /* Current session still works. */ }
  }
  let grid = preference(gridKey, true), snap = preference(snapKey, false);
  function syncGrid() {
    const interval = physical() ? '5 cm' : '10%';
    $('grid').querySelector('span').textContent = 'Grade · ' + interval;
    $('grid').title = (grid ? 'Ocultar' : 'Mostrar') + ' a grade de ' + interval;
    $('grid').setAttribute('aria-pressed',String(grid));
    display($('snap-label'),mode !== 'orbit');
    $('snap-grid').checked = grid && snap;
    $('snap-grid').disabled = !grid;
  }
  function snapCenter(x,y) {
    const panel = panelSize();
    if (!panel) return {x:Math.round(x*10)/10, y:Math.round(y*10)/10};
    return {
      x:.5 + Math.round((x-.5)*panel.widthCm/5)*5/panel.widthCm,
      y:Math.round(y*panel.lengthCm/5)*5/panel.lengthCm
    };
  }
  function drawing() {
    const photoFace = side==='back' ? 'back' : 'front';
    const layers = mode==='photo' && physical()
      ? [photoFace,'leftSleeve','rightSleeve'].flatMap(surface => surface===side ? visibleLayers() : api.getLayers(pkg,model,surface,garment))
      : visibleLayers();
    const fabric=previewFabric || (mode==='photo' ? 'black' : '');
    return {grid,garment,fabric,ink:previewInk,layers};
  }
  function queuePaint() {
    if (!scene || paintFrame) return;
    paintFrame = requestAnimationFrame(async () => {
      paintFrame = 0;
      const target = scene;
      if (!target) return;
      try {
        if(mode==='orbit' && orbit) await orbit.update({pkg,garment,side,grid,ink:previewInk,color:previewFabric || 'white'});
        else await target.set(drawing());
        if (target === scene) showSelection();
      } catch (error) { if (target === scene) feedback(error.message, true); }
    });
  }

  async function loadView(keepScope = false) {
    const ticket = ++viewToken;
    syncMode(); refreshReference();
    if (physical()) scope = 'base';
    else if (!keepScope) scope = mode==='photo' && baseLayers().some(layer => overrideFor(layer.id)) ? 'override' : 'base';
    drag = null; scene = null;
    $('stage').setAttribute('aria-busy', 'true');
    $('load').textContent = 'Carregando modelo…'; display($('load'), true);
    refreshPanel();
    try {
      if(mode!=='photo') {
        const mountingFabric=previewFabric, mountingInk=previewInk;
        const drawingSurface=document.createElementNS('http://www.w3.org/2000/svg','svg');
        drawingSurface.id='preview';drawingSurface.setAttribute('aria-label','Plano de aplicação em centímetros · '+faces[side]);
        const fresh=window.SBFlatEditor.mount(drawingSurface,{side,garment,panel:panelSize()});
        if(mode==='orbit') {
          orbit ||= window.SBGarment3D.mount($('orbit-stage'),{onFallback:()=>setMode('flat')});
          await orbit.update({pkg,garment,side,grid,ink:previewInk,color:previewFabric || 'white'});
        } else await fresh.set(drawing());
        if(ticket!==viewToken) return;
        $('preview').replaceWith(drawingSurface);scene=fresh;
        $('stage').setAttribute('aria-busy','false');display($('load'),false);
        refreshPanel();if(mountingFabric!==previewFabric || mountingInk!==previewInk) queuePaint();return;
      }
      const photoFace=side==='back' ? 'back' : 'front';
      await window.SB_PREPARE_MEDIA(model, photoFace, garment);
      if (ticket !== viewToken) return;
      const plate = window.SB_PLATES(model, photoFace, garment);
      const canvas = document.createElement('canvas');
      canvas.id = 'preview';
      canvas.setAttribute('aria-label',[plate.referenceBack?'Referência de estúdio':'Foto',faces[side],$('model').selectedOptions[0].text].join(' · '));
      const fresh = await window.Mockup.mount(canvas, {...plate, plate:plate.src, garment, model, side:photoFace, editSurface:side, deferFirstFrame:true});
      if (ticket !== viewToken) return;
      fresh.setReference(physical()||null,photoFace,model);
      await fresh.set(drawing());
      if (ticket !== viewToken) return;
      $('preview').replaceWith(canvas);
      scene = fresh;
      $('stage').setAttribute('aria-busy', 'false'); display($('load'), false);
      refreshPanel(); queuePaint();
    } catch (error) {
      if (ticket !== viewToken) return;
      if(mode==='orbit') { mode='flat'; await loadView(); feedback('O modo 2D está disponível neste navegador.'); return; }
      $('stage').setAttribute('aria-busy', 'false'); $('load').textContent = 'Prévia indisponível';
      feedback(error.message, true);
    }
  }

  function place(target, {items,box,batch,skipField} = {}) {
    if (busy || !scene || !selected.size) return;
    items ||= positionLayers();
    if (items.every(isFixedHem)) return;
    box ||= selectedBox(items);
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
    const panel=panelSize(), horizontal=direction==='left'||direction==='right';
    const step = panel ? (fine ? .1 : .5)/(horizontal?panel.widthCm:panel.lengthCm) : fine ? .001 : .005;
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
          if (!additive) {
            drag={pointer:e.pointerId,empty:true,clientX:e.clientX,clientY:e.clientY,tap:()=>pick([])};
            guides.setPointerCapture(e.pointerId);
          }
          return;
        }
        if (!additive) tap = () => pick([]);
      }
      const items = positionLayers(), box = selectedBox(items);
      if (!box) return;
      drag = {pointer:e.pointerId, origin:p, clientX:e.clientX, clientY:e.clientY, items,box,resize,tap,moved:false};
      guides.setPointerCapture(e.pointerId);
      guides.focus({preventScroll:true}); e.preventDefault();
    };
    guides.onpointermove = e => {
      if (!scene || !drag || e.pointerId !== drag.pointer) return;
      if (!drag.moved && Math.hypot(e.clientX-drag.clientX,e.clientY-drag.clientY)<(e.pointerType === 'touch' ? 3 : 1.5)) return;
      drag.moved = true;
      if(drag.empty) return;
      const p = point(e), {origin,box,items,resize} = drag;
      let dest;
      if (resize) {
        const distance = v=>Math.hypot((v.x-box.cx)*scene.geometry.aspect,v.y-box.cy);
        dest = {w:box.w*distance(p)/Math.max(.00001,distance(origin))};
      } else {
        const x = box.cx + p.x-origin.x, y = box.cy + p.y-origin.y;
        dest = grid && snap ? snapCenter(x,y) : {x,y};
      }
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
  const signatureId = 'sb-assinatura-inferior-0411b';
  async function signatureImage() {
    // Same outlines, centred inside the approved frame. At 8.528 cm wide
    // this raster measures 3.727 cm high to the editor's 0.001 cm precision.
    const svg = new DOMParser().parseFromString(window.SBHemSignatureSvg, 'image/svg+xml').documentElement;
    svg.setAttribute('width', '1199');
    svg.setAttribute('height', '524');
    const file = new File([new XMLSerializer().serializeToString(svg)], 'Assinatura inferior.svg', {type:'image/svg+xml'});
    const image = await api.importImage(file, {trim:false});
    image.id = signatureId;
    return image;
  }

  async function insertSignature() {
    if (busy) return;
    if (!physical()) {
      await setMode('flat');
      if (!physical()) return;
    }
    setBusy(true);
    try {
      const next = snapshot().pkg, panel = api.panelFor(next, 'front');
      let layers = next.sides.front.filter(p => p.fixedHem || p.imageId === signatureId);
      let image = next.images.find(im => im.id === signatureId), changed = false;
      // Upgrade the old button's canvas without altering copies of it on other faces.
      if (image && (!layers.length || layers.some(p => p.imageId === signatureId)) &&
          Math.abs(image.height / image.width * api.hemSignature.widthCm - api.hemSignature.heightCm) > .0005) {
        const framed = await signatureImage();
        const copies = Object.entries(next.sides).filter(([face]) => face !== 'front')
          .flatMap(([,parts]) => parts.filter(p => p.imageId === signatureId));
        if (copies.length) {
          let originalId = signatureId+'-original';
          for (let n = 2; next.images.some(im => im.id === originalId); ++n) originalId = signatureId+'-original-'+n;
          next.images[next.images.indexOf(image)] = {...image,id:originalId};
          for (const copy of copies) copy.imageId = originalId;
          next.images.push(framed);
          await api.normalize(next);
        } else {
          next.images[next.images.indexOf(image)] = framed;
        }
        image = framed;
        changed = true;
      }
      if (!layers.length) {
        image ||= await signatureImage();
        const placement = api.hemSignature.fit(panel, image.width / image.height);
        const id = api.addImage(next, image, 'front', {...placement, fixedHem:true});
        layers = [next.sides.front.find(p => p.id === id)];
        changed = true;
      }
      // Catalogue objects are anchored to their full Corel page. A selection
      // containing only the divider must retain its offset and original scale.
      for (const layer of layers) {
        if (layer.imageId === signatureId && api.alignHemSignature(next, layer)) changed = true;
      }
      if (changed) {
        const before = snapshot();
        pkg = next;
        markChanged(before);
      }
      const changedSide = side !== 'front';
      side = 'front'; scope = 'base'; multi = false;
      isolated = layers.length === 1 ? layers[0].id : null;
      selected = new Set(layers.map(layer => layer.id));
      if (changedSide) await loadView(true);
      else { refreshPanel(); queuePaint(); }
      scheduleDraft();
      feedback('Assinatura inferior na posição fixa da frente.');
    } catch (error) { feedback(error.message, true); }
    finally { setBusy(false); }
  }

  function activateProject(next, sourceRevision = null) {
    clearTimeout(draftTimer); draftTimer = null;
    if (paintFrame) cancelAnimationFrame(paintFrame);
    paintFrame = 0; ++viewToken; scene = null;
    camera?.reset(); camera?.setHand(false);
    orbit?.destroy(); orbit = null;
    pkg = next; libraryRevision = sourceRevision; resetHistory();
    side = Object.keys(faces).find(face => pkg.sides[face]?.length) || 'front';
    model = 'male'; garment = physical()?.garment || 'short';
    mode = physical() ? 'flat' : 'photo'; scope = 'base'; previewFabric = ''; previewInk = 'original';
    $('preview-ink').value = previewInk;
    selected = new Set(baseLayers().length ? canvasUnit(baseLayers().at(-1).id) : []);
    $('package-name').value = pkg.name; $('model').value = model; $('garment').value = garment;
    $('preview-fabric').value = ''; $('preview-fabric-picker').dataset.fabric = '';
  }

  function artworkName(file) {
    return file.name.replace(/\.[^.]+$/, '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0,120) || 'Nova estampa';
  }

  async function importFiles(files, {entry = null, replace = false} = {}) {
    if (busy || !files.length) return;
    const target = replace ? 'front' : side, accepted = [], errors = [];
    const before = replace ? null : snapshot();
    let next = replace ? api.create(artworkName(files[0])) : copyPackage(pkg);
    const panel = api.referenceFor(next) && api.panelFor(next,target);
    const aspect = panel ? panel.widthCm/panel.lengthCm : scene?.geometry.aspect || 1;
    setBusy(true); feedback('Lendo arquivos…');
    try {
      for (const file of files) {
        try {
          if (isDrawing(file)) {
            feedback('Abrindo ' + file.name + '…');
            const pages = await window.SBCorelImport.choose(file, {side:target,entry,replace,allowSleeves:!!api.referenceFor(next)});
            if (!pages.length) continue;
            const inserted = [];
            // A failed page must not insert part of its Corel file.
            const staged = copyPackage(next);
            for (const page of pages) {
              const panel = api.referenceFor(staged) && api.panelFor(staged,page.side);
              const elements = window.SBCorelImport.place(page, panel ? panel.widthCm/panel.lengthCm : aspect, panel);
              const importedGroups = new Map();
              for (const {image, position, sourceGroup} of elements) {
                const id = api.addImage(staged, image, page.side, position);
                if (sourceGroup) {
                  if (!importedGroups.has(sourceGroup.key)) importedGroups.set(sourceGroup.key,{name:sourceGroup.name,ids:[]});
                  importedGroups.get(sourceGroup.key).ids.push(id);
                }
                inserted.push({id,side:page.side});
              }
              for (const group of importedGroups.values()) if (group.ids.length > 1) api.groupLayers(staged,page.side,group.ids,group.name);
            }
            if (next.name === 'Nova estampa' && !next.images.length) staged.name = artworkName(file);
            next = staged;
            accepted.push(...inserted);
            continue;
          }
          const image = await api.importImage(file);
          const width = Math.max(.001, Math.min(.34,.40*image.width/image.height/aspect));
          if (!next.images.length && next.name === 'Nova estampa') next.name = artworkName(file);
          accepted.push({id:api.addImage(next, image, target, {x:.5,y:.36+(accepted.length%4)*.055,w:width}),side:target});
        } catch (error) { errors.push(file.name + ' — ' + error.message); }
      }
      if (accepted.length) {
        if (replace) {
          if (!await confirmReplace()) {feedback(''); return;}
          activateProject(next);
        } else pkg = next;
        $('package-name').value = pkg.name;
        const first = accepted.find(p=>p.side===target) || accepted[0], changedSide = side !== first.side;
        side = first.side; isolated = null; selected = new Set(canvasUnit(first.id)); scope = 'base';
        markChanged(before);
        if (changedSide || replace) await loadView(true); else {refreshPanel(); queuePaint();}
        if (replace) await saveDraft();
      }
      const note = accepted.length === 1 ? '1 camada adicionada' : accepted.length + ' camadas adicionadas';
      const locations = [...new Set(accepted.map(p=>faces[p.side]))].join(' e ');
      const summary = accepted.length ? (replace ? pkg.name + ' aberto. ' : '') + note + ' · ' + locations + '.' : '';
      feedback([summary, ...errors].filter(Boolean).join(' '), !!errors.length);
    } finally { setBusy(false); }
  }

  function bindUniformes() {
    const entries = window.SB_UNIFORMES || [];
    const catalog = new Map((window.SBCorelUniformes || []).map(art => [art.fileName.replace(/\.cdr$/i,''), art]));
    const allSvg = entries.length > 0 && entries.every(entry => /\.svg$/i.test(entry.name));
    $('uniformes-count').textContent = entries.length + (allSvg ? ' estampas em SVG' : ' arquivos do CorelDRAW');
    const dialog = $('uniformes-dialog');
    $('uniformes-open').onclick = () => { $('catalog-add').checked = false; dialog.showModal(); };
    function thumbnail(src) {
      const image = new Image();
      image.alt = ''; image.src = src;
      return image;
    }
    for (const entry of entries) {
      const button = document.createElement('button');
      const name = document.createElement('span');
      const art = catalog.get(entry.name.replace(/\.(cdr|svg)$/i,''));
      button.type = 'button'; button.dataset.code = entry.code; button.title = entry.name;
      const front = art?.thumbnail || 'assets/corel-uniformes/' + entry.code + '.png';
      name.textContent = art ? entry.code + ' · ' + art.title : entry.name;
      const back = art?.pages.find(page => page.side === 'back' && page.thumbnail);
      if (back) {
        button.className = 'uniform-duplex';
        button.setAttribute('aria-label', name.textContent);
        const pair = document.createElement('span');
        pair.className = 'uniform-previews';
        for (const [label, src] of [['Frente', front], ['Verso', back.thumbnail]]) {
          const face = document.createElement('span'), caption = document.createElement('span');
          caption.textContent = label;
          face.append(thumbnail(src), caption); pair.append(face);
        }
        button.append(pair);
      } else button.append(thumbnail(front));
      name.className = 'uniform-title';
      button.append(name);
      button.onclick = () => {
        dialog.close();
        const bytes = Uint8Array.from(atob(entry.data), c => c.charCodeAt(0));
        const type = /\.svg$/i.test(entry.name) ? 'image/svg+xml' : 'application/vnd.corel-draw';
        importFiles([new File([bytes], entry.name, {type})],{entry, replace:!$('catalog-add').checked});
      };
      $('uniformes-grid').append(button);
    }
  }

  function confirmReplace() {
    if (!dirty) return Promise.resolve(true);
    const d = $('replace');
    return new Promise(resolve => {
      d.returnValue = 'cancel'; d.addEventListener('close', () => resolve(d.returnValue === 'replace'), { once: true });
      d.showModal();
    });
  }

  async function openFile(file) {
    if (!file || busy) return;
    if (!/\.(?:sbestampa|json)$/i.test(file.name) && file.type !== 'application/json') {
      return importFiles([file],{replace:true});
    }
    setBusy(true); feedback('Lendo pacote…');
    try {
      const next = await api.read(file);
      if (!await confirmReplace()) { feedback(''); return; }
      activateProject(next);
      feedback(`${file.name} aberto.`); await loadView(true); await saveDraft();
    } catch (error) { feedback(error.message, true); }
    finally { setBusy(false); }
  }

  async function saveFile(toFolder = false) {
    if (busy) return;
    if (document.activeElement?.matches('#x,#y,#w,#h,#group-name')) document.activeElement.blur();
    if (!hasArt()) {
      saveNotice('Escolha uma estampa em UNIFORMES / 01-10 ou use Adicionar arte antes de salvar.');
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
      if (version === revision) { dirty = false; savedStateId = stateId; }
      scheduleDraft();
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
    if (document.querySelector('dialog[open]:not(.sb-view-dialog)')) return;
    if (e.key === 'Escape' && document.querySelector('.sb-view-dialog[open]')) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key === 's') {
      e.preventDefault();
      if (!busy && !e.repeat) saveFile();
      return;
    }
    if (busy || e.target.closest('input,select,textarea,[contenteditable="true"],#orbit-stage')) return;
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
    $('example-download').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const {pkg:example} = await window.SBUniformCatalog.get('uniforme-10');
        await api.save(example, {filename:'10-Servicos-frente-e-verso'});
      } catch (error) { feedback(error.message, true); }
      finally { button.disabled = false; }
    };
    $('signature-insert').onclick = insertSignature;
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
    const fabricSelect=$('preview-fabric'),fabricPicker=$('preview-fabric-picker');
    fabricSelect.value=previewFabric;fabricPicker.dataset.fabric=previewFabric;
    $('preview-ink').value=previewInk;
    $('preview-ink').onchange=e=>{
      previewInk=e.target.value;
      queuePaint();scheduleDraft();
    };
    fabricSelect.onchange=()=>{
      previewFabric=fabricSelect.value;
      fabricPicker.dataset.fabric=previewFabric;
      queuePaint();scheduleDraft();
    };
    $('grid').onclick = () => { grid = !grid; remember(gridKey,grid); syncGrid(); queuePaint(); };
    $('snap-grid').onchange = e => { snap = e.target.checked; remember(snapKey,snap); };
    window.SBFullscreen.bind(document.querySelector('.scene'), $('fullscreen'));
    document.addEventListener('keydown',keyboard);
    $('open').onclick = () => $('package-file').click();
    for(const button of $('display-mode').children) button.onclick=()=>setMode(button.dataset.display);
    $('package-file').onchange = e => { const file = e.target.files[0]; e.target.value = ''; openFile(file); };
    $('save').onclick = () => saveFile();
    $('save-folder').hidden = typeof window.showDirectoryPicker !== 'function';
    $('save-folder').onclick = () => saveFile(true);
    $('production-kit').onclick=async()=>{
      if(busy || !hasArt() || !physical()) return;
      setBusy(true);
      try {await window.SBProduction.download(pkg);saveNotice('Download do kit da estampadora iniciado.');}
      catch(error){saveNotice(error.message,true);}
      finally{setBusy(false);}
    };
    $('open-studio').onclick=async()=>{
      if(busy || !hasArt()) return;
      setBusy(true);
      try {
        const normalized=await api.normalize(pkg);
        const {meta,revision,temporary}=await window.SBPackageLibrary.store(normalized);
        if(temporary) {saveNotice('Este navegador não conseguiu guardar o projeto. Use Salvar edição e abra o arquivo no SB STUDIO.',true);return;}
        libraryRevision=revision;
        await saveDraft();leaving=true;
        const query=new URLSearchParams({projeto:meta.id,lado:side==='back'?'back':'front'});
        if(mode==='photo') query.set('modelo',model);
        if(!physical()) query.set('peca',garment);
        location.assign('index.html?'+query);
      } catch(error) {saveNotice(error.message,true);}
      finally{setBusy(false);}
    };
    $('reference-form').onsubmit=async e=>{
      e.preventDefault();if(busy) return;
      const next={...physical(),garment,measured:true};
      for(const [id,field] of Object.entries(refFields)) next[field]=$(id).valueAsNumber;
      const before=snapshot();
      try {
        api.setReference(pkg,next);
        markChanged(before);await loadView(true);
        feedback('Medidas da peça atualizadas. As artes conservam suas medidas em centímetros.');
      } catch(error) { feedback(error.message,true); }
    };
    camera=window.SBViewCamera.bind($('stage'),$('plane'),$('pan-view'),{
      onStart:()=>{drag=null;},
      panBackground:(e,scale)=>{
        if(scale<=1 || !scene || multi || modifier(e) || e.target.closest('#selection')) return false;
        const r=$('selection').getBoundingClientRect();
        if(selected.size && e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom) return false;
        const p=point(e);
        return !scene.hitLayer(p.px,p.py,p.unit*(e.pointerType==='touch'?4:1));
      }
    });
    window.addEventListener('resize', showSelection);
    matchMedia('(max-width:650px)').addEventListener('change',()=>{if(mode==='flat')loadView(true);});
    $('import').onclick = () => $('image-files').click();
    $('image-files').onchange = e => { const files = [...e.target.files]; e.target.value = ''; importFiles(files); };
    for (const zone of [$('stage'), document.querySelector('.layers')]) {
      zone.ondragover = e => {
        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; $('stage').classList.add('drag-over');
      };
      zone.ondragleave = e => { if (!zone.contains(e.relatedTarget)) $('stage').classList.remove('drag-over'); };
      zone.ondrop = e => {
        e.preventDefault(); $('stage').classList.remove('drag-over');
        const files = [...e.dataTransfer.files];
        if(files.some(file=>/\.(?:sbestampa|json)$/i.test(file.name))) {
          if(files.length === 1) openFile(files[0]); else feedback('Abra um projeto .sbestampa por vez.',true);
        } else importFiles(files,{replace:zone === $('stage')});
      };
    }
    $('model').onchange = e => { model = e.target.value; scheduleDraft();loadView(); };
    $('garment').onchange = e => {
      const next=e.target.value;
      if(physical()){
        const before=snapshot(),ref=physical();
        try {
          api.setReference(pkg,{garment:next,widthCm:ref.widthCm,lengthCm:ref.lengthCm,sleeveWidthCm:ref.sleeveWidthCm,measured:false});
          markChanged(before);
        } catch(error) {e.target.value=garment;feedback(error.message,true);return;}
      }
      garment=next;loadView();scheduleDraft();
    };
    for (const b of $('side').children) b.onclick = () => {
      if (busy || side === b.dataset.side || !pkg.sides[b.dataset.side]) return;
      side = b.dataset.side; selected = new Set(); isolated = null; loadView();scheduleDraft();
    };
    for (const b of $('scope').children) b.onclick = () => { if (physical()) return; scope = b.dataset.scope; refreshPanel(); queuePaint(); };
    for (const k of ['x','y','w','h']) {
      const field = $(k);
      let batch = {};
      field.onfocus = () => { batch = {}; };
      function apply(value,typing) {
        const panel=panelSize(),width=panel?.widthCm||100,height=panel?.lengthCm||100,box=selectedBox();
        if(!box)return;
        let target;
        if(k==='x') target={x:value/width+(panel ? .5 : 0)};
        else if(k==='y') target={y:value/height};
        else if(k==='w') target={w:value/width};
        else target={w:box.w*value/(box.h*height)};
        place(target,{batch,skipField:typing?k:null});
      }
      field.oninput = () => {if(Number.isFinite(field.valueAsNumber) && field.validity.valid) apply(field.valueAsNumber,true);};
      field.onchange = () => {
        if (Number.isFinite(field.valueAsNumber)) apply(clamp(field.valueAsNumber,Number(field.min),Number(field.max)),false);
        refreshPosition();
      };
      field.onkeydown = e => { if (e.key === 'Enter') field.blur(); };
    }
    for (const b of $('nudge').children) b.onclick = () => nudge(b.dataset.move);
    $('align-center').onclick=()=>place({x:.5});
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
    window.addEventListener('beforeunload', e => { if(draftTimer) saveDraft(); if (dirty && !leaving) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden' && draftTimer) saveDraft();});
    gestures();
  }

  if (!api || !window.Mockup || !window.SB_MODELS) { feedback('Não foi possível carregar os recursos do calibrador.', true); return; }
  pkg = api.create('Nova estampa'); $('package-name').value = pkg.name;
  for (const item of window.SB_MODELS) $('model').add(new Option(item.name, item.id));
  $('model').value = model;

  async function openStudioProject(query) {
    const id=query.get('projeto');
    if(!id) return false;
    try {
      const record=await window.SBPackageLibrary.get(id);
      const current=id==='pkg-'+pkg.id && libraryRevision===record.revision;
      if(!current) {
        const next=await api.normalize(record.pkg);
        if(!await confirmReplace()) {feedback('Rascunho mantido no Mockup SB.');return false;}
        // Editing a built-in uniform creates a personal project in the shared library.
        if (id.startsWith('uniforme-')) next.id=api.create().id;
        activateProject(next,record.revision);
      }
      const face=query.get('lado'), pose=query.get('modelo'), cut=query.get('peca');
      if(pkg.sides[face] && Object.hasOwn(faces,face) && side!==face) {side=face;selected.clear();}
      if(window.SB_MODELS.some(item=>item.id===pose)) model=pose;
      if(!physical() && ['short','long','jacket'].includes(cut)) garment=cut;
      $('package-name').value=pkg.name; $('garment').value=garment; $('model').value=model;
      feedback('Projeto do SB STUDIO aberto para posicionamento.');
      return true;
    } catch(error) {
      feedback('Não foi possível abrir esse projeto do SB STUDIO. Você pode abrir o arquivo .sbestampa.',true);
      return false;
    } finally {
      // A refresh should restore the current draft, including any project opened later.
      const url=new URL(location.href);
      for(const name of ['projeto','lado','modelo','peca']) url.searchParams.delete(name);
      try {history.replaceState(history.state,'',url.href);} catch {}
    }
  }

  async function start() {
    setBusy(true);
    try {
      const draft=await window.SBMockupDraft.read();
      if(draft?.pkg){
        pkg=await api.normalize(draft.pkg);
        if(typeof draft.name==='string') pkg.name=draft.name;
        model=window.SB_MODELS.some(item=>item.id===draft.model)?draft.model:'male';
        garment=pkg.reference?.garment||draft.garment||'short';
        side=Object.hasOwn(faces,draft.side) && pkg.sides[draft.side] ? draft.side : 'front';
        mode=physical() && ['flat','photo','orbit'].includes(draft.mode)?draft.mode:physical()?'flat':'photo';
        selected=new Set((draft.selected||[]).filter(id=>baseLayers().some(layer=>layer.id===id)));
        previewInk=Array.from($('preview-ink').options).some(opt=>opt.value===draft.previewInk) ? draft.previewInk : 'original';
        previewFabric=Array.from($('preview-fabric').options).some(opt=>opt.value===draft.previewFabric) ? draft.previewFabric : '';
        libraryRevision=draft.libraryRevision || null;
        dirty=Boolean(draft.dirty);stateId=++revision;savedStateId=dirty?-1:stateId;
        $('package-name').value=pkg.name;$('garment').value=garment;$('model').value=model;
      }
    } catch(error){feedback('O rascunho local está indisponível. Você pode abrir uma edição salva.',true);}
    const query = new URLSearchParams(location.search);
    const opened=await openStudioProject(query);
    if (query.get('vista') === '3d' && physical() && window.SBGarment3D?.supports?.(garment)) mode = 'orbit';
    bind();bindUniformes();ready=true;setBusy(false);await loadView();
    if(opened) await saveDraft();
    if(query.get('pasta')==='uniformes') $('uniformes-dialog').showModal();
  }
  start();
  if (['https:', 'http:'].includes(location.protocol)) {
    $('app-manifest').href = 'calibrador.webmanifest';
    navigator.serviceWorker?.register('./sw.js').catch(() => {});
  }
})();
