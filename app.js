(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const catalog = [...window.PRINT_CATALOG];
  const fabrics = [
    { id: 'black', name: 'Preto', color: '#202123' },
    { id: 'blue', name: 'Azul', color: '#364f9b' },
    { id: 'red', name: 'Vermelho', color: '#b43c41' }
  ];
  const inks = [
    { id: 'original', name: 'Original' },
    { id: '#f5f1ea', name: 'Branco' },
    { id: '#1b1b1c', name: 'Preto' },
    { id: '#f08a51', name: 'Laranja' },
    { id: '#7da2d9', name: 'Azul' }
  ];
  const tileColors = {
    frase:['#4a413b','#83705e'], apple:['#394347','#667b82'],
    restore:['#4c3d39','#84655d'], sinal:['#404339','#73765d']
  };
  const models = window.SB_MODELS;
  const garments = {short:'Manga curta',long:'Manga longa',jacket:'Casaco'};
  const materials = {cotton:'Algodão',polyester:'Poliéster'};
  const base = {print:'frase',fabric:'black',ink:'#f5f1ea',model:'male',side:'front',garment:'short',material:'cotton',shortMaterial:'cotton'};
  const storageKey = 'sb-studio-uniformes-v2';
  const state = {...base};
  const preset = () => models.find(item=>item.id===state.model);
  const effectiveMaterial = () => state.garment==='short' ? state.material : 'cotton';
  const layoutBody = () => preset().body + (state.garment==='short' ? '' : '-'+state.garment);
  let renderer, pendingPresentation, renderRequest=0, plateRequest=0, scheduled=false, toastTimer, exporting=false;
  let swipeUntil=0, legacyScale=1, savedLayouts={}, choices={};
  let wantedPrint, activePackage;
  let orbit=null, orbitTask=Promise.resolve(), orbitSerial=0, orbitVisible=false;
  const orbitSnapshots = new Map();
  const catalogReference=window.SBPackage.create().reference;
  const icon = name => '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const colorValid = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const hasPrint = id => catalog.some(item=>item.id===id);
  try {
    const raw=localStorage.getItem(storageKey);
    const saved=JSON.parse(raw || localStorage.getItem('trama-studio-uniformes-v1') || '{}');
    wantedPrint=saved.print;
    if(hasPrint(saved.print)) state.print=saved.print;
    if(fabrics.some(item=>item.id===saved.fabric)) state.fabric=saved.fabric;
    if(saved.ink==='original' || colorValid(saved.ink)) state.ink=saved.ink;
    if(models.some(m=>m.id===saved.model)) state.model=saved.model;
    if(Object.hasOwn(garments,saved.garment)) state.garment=saved.garment;
    if(Object.hasOwn(materials,saved.material)) state.material=saved.material;
    state.shortMaterial=Object.hasOwn(materials,saved.shortMaterial) ? saved.shortMaterial : state.material;
    if(state.garment!=='short') state.material='cotton';
    if(saved.side==='back') state.side='back';
    if(saved.layouts && typeof saved.layouts==='object') savedLayouts=saved.layouts;
    if(saved.choices && typeof saved.choices==='object') choices=saved.choices;
    if(!raw && Number.isInteger(saved.size)) legacyScale=Math.min(130,Math.max(60,saved.size))/100;
  } catch {}
  const editor=new window.GarmentEditor(savedLayouts,()=>{persist();queuePaint();});
  function persist(){
    try {localStorage.setItem(storageKey,JSON.stringify({...state,layouts:editor.saved,choices}));} catch {}
  }
  function queuePaint(){
    ++renderRequest;
    renderer?.cancelPending();
    if(renderer && !scheduled){scheduled=true;requestAnimationFrame(()=>{if(scheduled) paint();});}
  }
  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.setAttribute('aria-label', label);
    element.addEventListener('click', action);
    return element;
  }
  function buildControls() {
    for(const model of models) $('model-select').add(new Option(model.name,model.id));
    $('model-select').onchange = e => switchView({model:e.target.value});
    for(const b of $('materials').children) b.onclick=()=>{if(state.garment==='short') change({material:b.dataset.material,shortMaterial:b.dataset.material});};
    for(const b of $('garments').children) b.onclick=()=>{if(state.garment!==b.dataset.garment) switchView({garment:b.dataset.garment});};
    const swatches=$('swatches');
    $('show-swatches').onclick=()=>swatches.showModal();
    $('close-swatches').onclick=()=>swatches.close();
    swatches.onclick=e=>{if(e.target===swatches) swatches.close();};
    for (const fabric of fabrics) {
      const b = button(fabric.name, () => change({fabric:fabric.id}));
      b.dataset.fabric = fabric.id;
      b.style.setProperty('--sample',fabric.color);
      b.innerHTML = '<i aria-hidden="true"></i><span>' + fabric.name + '</span>';
      $('fabrics').append(b);
    }
    for (const ink of inks) {
      const b = button(ink.name, () => change({ink:ink.id}));
      b.dataset.ink = ink.id;
      b.title = ink.name === 'Original' ? 'Usar a cor original da arte' : ink.name;
      b.className = 'ink-chip' + (ink.id === 'original' ? ' original' : '');
      b.style.setProperty('--sample', ink.id);
      if (ink.name === 'Preto') b.style.setProperty('--mark','#fff');
      b.innerHTML = icon('check');
      $('inks').append(b);
    }
    const custom = document.createElement('label');
    custom.className = 'ink-chip custom-ink';
    custom.title = 'Escolher outra cor de estampa';
    custom.innerHTML = icon('drop') + '<input id="custom-ink" type="color" aria-label="Escolher outra cor de estampa" value="#cca16f">';
    $('inks').append(custom);
    $('custom-ink').addEventListener('input', event => change({ink:event.target.value}));
    $('custom-ink').addEventListener('change', event => change({ink:event.target.value}));

  }
  function buildCatalog() {
    $('cards').replaceChildren();
    $('art-count').textContent = catalog.length + ' artes';
    for (const art of catalog) {
      const b = button(art.name, () => {
        if (performance.now() >= swipeUntil) selectPrint(art.id);
      });
      b.className = 'art-card';
      b.dataset.art = art.id;
      b.title = art.description || art.name;
      const [tile,tint] = tileColors[art.id] || ['#45423f','#7b756c'];
      b.style.setProperty('--tile',tile);
      b.style.setProperty('--tint',tint);
      const face = document.createElement('span');
      face.className = 'art-face';
      const image = new Image();
      image.src = art.mainSrc;
      image.alt = '';
      image.draggable = false;
      face.append(image);
      const foot = document.createElement('span');
      foot.className = 'art-foot';
      foot.textContent = art.name;
      const check = document.createElement('span');
      check.className = 'card-check';
      check.innerHTML = icon('check');
      foot.append(check);
      b.append(face, foot);
      $('cards').append(b);
    }
  }
  function refreshControls() {
    const orbitAvailable=window.SBGarment3D?.supports(state.garment);
    if(!orbitAvailable && orbitVisible) showOrbit(false);
    $('view-orbit').disabled=!orbitAvailable;
    $('model-select').disabled=orbitVisible;
    const ref=activePackage?.id===state.print ? activePackage.pkg.reference : null;
    $('studio-view-info').textContent=!orbitAvailable ? 'Este corte tem prévia fotográfica em 2D.' :
      ref ? 'M · '+ref.widthCm.toLocaleString('pt-BR')+' × '+ref.lengthCm.toLocaleString('pt-BR')+' cm' : '';
    for (const b of $('fabrics').children) b.setAttribute('aria-pressed',b.dataset.fabric === state.fabric);
    for (const b of $('inks').querySelectorAll('button')) b.setAttribute('aria-pressed',b.dataset.ink === state.ink);
    const ink = inks.find(item => item.id === state.ink);
    const picker = $('custom-ink');
    picker.parentElement.classList.toggle('chosen',!ink);
    if (!ink) picker.value = state.ink;
    $('ink-name').textContent = ink?.name || state.ink.toUpperCase();
    for (const card of $('cards').children) card.setAttribute('aria-pressed',card.dataset.art === state.print);
    const number = models.indexOf(preset())+1;
    $('counter').innerHTML = String(number).padStart(2,'0') + ' <b>/</b> ' + String(models.length).padStart(2,'0');
    $('counter').setAttribute('aria-label','Modelo ' + number + ' de ' + models.length + ', ' + preset().name + '. Avançar.');
    $('model-select').value=state.model;
    for(const b of $('garments').children) b.setAttribute('aria-pressed',b.dataset.garment===state.garment);
    for(const b of $('materials').children){
      b.setAttribute('aria-pressed',b.dataset.material===effectiveMaterial());
      b.hidden=state.garment!=='short' && b.dataset.material==='polyester';
      b.disabled=b.hidden;
    }
    const cottonOnly=state.garment!=='short';
    $('materials').classList.toggle('cotton-only',cottonOnly);
    $('swatches').classList.toggle('cotton-only',cottonOnly);
    $('polyester-sample').hidden=cottonOnly;
    $('swatch-title').textContent=cottonOnly ? 'Textura do algodão' : 'Textura do tecido';
    const blackSamples=state.fabric==='black' && !cottonOnly;
    for(const img of document.querySelectorAll('img[data-sample]')){
      const material=img.dataset.sample;
      const source='assets/'+material+(blackSamples?'-black':'')+'-swatch.webp';
      if(img.getAttribute('src')!==source) img.src=source;
      if(img.closest('figure')) img.alt='Amostra ampliada de '+materials[material].toLowerCase()+(blackSamples?' em preto.':' em azul.');
    }
    const sampleCaption=cottonOnly ? 'Amostra ilustrativa ampliada em azul.' : 'Amostras ilustrativas ampliadas em azul.';
    $('swatches').querySelector('.swatch-intro').textContent=blackSamples ? 'Amostras de referência em preto.' : sampleCaption;
    $('materials').querySelector('[data-material="cotton"] small').textContent=state.garment==='jacket' ? 'Moletom' : 'Fosco';
    for(const b of $('sides').children) b.setAttribute('aria-pressed',b.dataset.side===state.side);
  }
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').classList.add('open');
    toastTimer = setTimeout(() => $('toast').classList.remove('open'),2600);
  }
  function orbitLayout() {
    const record=activePackage?.id===state.print ? activePackage : null;
    const pkg=record?.pkg, reference=pkg?.reference || catalogReference;
    const layers={}, opposite=state.side==='front'?'back':'front';
    const mapOld=(layers,side)=>layers.map(part=>renderer.toPanel?.(part,reference,side,state.model) || part);
    const keyFor=(side,print)=>[state.model,state.garment,side,print,record?.revision || ''].join('/');
    layers[state.side]=pkg?.version===2 ? editor.layers : mapOld(editor.layers,state.side);
    if(pkg?.version!==2){
      const key=keyFor(state.side,state.print);
      orbitSnapshots.delete(key);
      orbitSnapshots.set(key,layers[state.side]);
      if(orbitSnapshots.size>12) orbitSnapshots.delete(orbitSnapshots.keys().next().value);
    }
    if(pkg) {
      for(const side of [opposite,'leftSleeve','rightSleeve']){
        const base=window.SBPackage.getLayers(pkg,state.model,side,state.garment);
        if(pkg.version===2){
          const key=['package',record.id,record.revision,state.model,side,state.garment].join('/');
          const edits=new Map((editor.saved[key]||[]).map(p=>[p.id,p]));
          layers[side]=base.map(p=>({...p,...edits.get(p.id)}));
        }else layers[side]=orbitSnapshots.get(keyFor(side,state.print)) || mapOld(base,side);
      }
    } else {
      const print=choices[layoutBody()+'/'+opposite] || state.print;
      const stored=editor.saved[['design',opposite,print].join('/')]?.parts || [];
      const edits=new Map(stored.map(p=>[p.id,p]));
      const parts=(window.SB_PARTS[print] || []).map(p=>({...p,...edits.get(p.id)}));
      layers[opposite]=orbitSnapshots.get(keyFor(opposite,print)) || mapOld(parts,opposite);
      layers.leftSleeve=[]; layers.rightSleeve=[];
    }
    return {pkg,reference,layers,garment:state.garment,side:state.side,material:effectiveMaterial(),
      color:state.fabric,ink:state.ink};
  }
  function syncOrbit() {
    if(!orbitVisible || !renderer || $('stage').dataset.state!=='ready') return;
    const serial=++orbitSerial;
    try {
      orbit ||= window.SBGarment3D.mount($('studio-orbit'),{onFallback:()=>showOrbit(false)});
      orbitTask=Promise.resolve(orbit.update(orbitLayout())).catch(error=>{
        if(serial===orbitSerial && orbitVisible){showOrbit(false);toast(error.message || 'Abrindo a vista 2D.');}
      });
    } catch(error) {showOrbit(false);toast(error.message || 'Abrindo a vista 2D.');}
  }
  function showOrbit(yes) {
    orbitVisible=Boolean(yes && window.SBGarment3D?.supports(state.garment));
    $('view-photo').setAttribute('aria-pressed',String(!orbitVisible));
    $('view-orbit').setAttribute('aria-pressed',String(orbitVisible));
    if(orbitVisible && editor.editing) editor.setMode(false);
    $('model-select').disabled=orbitVisible;
    $('studio-orbit').hidden=!orbitVisible;
    $('stage').hidden=orbitVisible;
    if(orbitVisible) syncOrbit();
    else {++orbitSerial;orbit?.destroy();orbit=null;}
  }
  $('view-photo').onclick=()=>showOrbit(false);
  $('view-orbit').onclick=()=>showOrbit(true);
  async function paint() {
    scheduled=false;
    if(!renderer) return;
    const request=++renderRequest;
    const target=renderer;
    try {
      const pkg = activePackage?.id === state.print ? activePackage.pkg : null;
      const sleeves = pkg?.reference ? ['leftSleeve','rightSleeve'].flatMap(side =>
        window.SBPackage.getLayers(pkg,state.model,side,state.garment)) : [];
      const visibleLayers = [...editor.layers,...sleeves];
      await target.set({fabric:state.fabric,garment:state.garment,material:effectiveMaterial(),ink:state.ink,layers:visibleLayers});
      if(request!==renderRequest || target!==renderer) return;
      if(pendingPresentation){
        const {canvas,background,caption}=pendingPresentation;
        canvas.id='mockup';
        canvas.setAttribute('role','img');
        $('mockup').replaceWith(canvas);
        $('stage').style.setProperty('--plate-bg','url("'+background+'")');
        $('stage-kicker').textContent=caption;
        pendingPresentation=null;
      }
      const art=catalog.find(item=>item.id===state.print).name;
      const cloth=fabrics.find(item=>item.id===state.fabric).name.toLowerCase();
      $('mockup').setAttribute('aria-label',preset().name+', '+garments[state.garment]+', '+materials[effectiveMaterial()]+', cor '+cloth+', '+(state.side==='back'?'costas':'frente')+', estampa '+art+'.');
      $('stage-name').textContent=art;
      $('empty-side').hidden=visibleLayers.length>0;
      $('empty-side').textContent=visibleLayers.length?'':state.side==='front'?'Sem elementos na frente.':'Sem elementos nas costas.';
      $('stage').dataset.state='ready';
      refreshControls();
      syncOrbit();
      $('export').disabled=exporting;
    } catch(error) {
      if(request!==renderRequest) return;
      $('stage').dataset.state='error';
      $('export').disabled=true;
      toast(error.message);
    }
  }
  function change(patch){
    Object.assign(state,patch);
    refreshControls();
    persist();
    queuePaint();
  }
  async function loadView(){
    const ticket=++plateRequest;
    ++renderRequest;
    renderer?.cancelPending();
    renderer=null;
    pendingPresentation=null;
    scheduled=false;
    editor.renderer=null;
    editor.drag=null;
    $('stage').dataset.state='loading';
    $('export').disabled=true;
    try {
      const art=catalog.find(item=>item.id===state.print);
      const [,record]=await Promise.all([
        window.SB_PREPARE_MEDIA(state.model,state.side,state.garment),
        art.imported ? (activePackage?.id===art.id ? activePackage : window.SBPackageLibrary.get(art.id)) : null
      ]);
      if(ticket!==plateRequest) return;
      const plate=window.SB_PLATES(state.model,state.side,state.garment);
      const canvas=document.createElement('canvas');
      const fresh=await window.Mockup.mount(canvas,{plate:plate.src,mask:plate.mask,printMask:plate.printMask,projection:plate.projection,technical:plate.technical,garment:state.garment,side:state.side,model:state.model,deferFirstFrame:true});
      if(ticket!==plateRequest) return;
      renderer=fresh;
      activePackage=record;
      editor.photoPlacements=state.garment==='short' ? plate.photoPlacements : null;
      pendingPresentation={canvas,background:plate.background || plate.src,caption:plate.technical ? 'Molde técnico · costas' : preset().caption};
      activateArt(legacyScale);
      legacyScale=1;
      await paint();
      if(ticket===plateRequest) persist();
    } catch(error){
      if(ticket!==plateRequest) return;
      $('stage').dataset.state='error';
      toast(error.message);
    }
  }
  function activateArt(initialScale=1){
    let calibration=null;
    if(activePackage?.id===state.print){
      const {pkg,id,revision}=activePackage;
      calibration={
        key:['package',id,revision,state.model,state.side,state.garment].join('/'),
        layers:window.SBPackage.getLayers(pkg,state.model,state.side,state.garment)
      };
    }
    renderer.setReference(calibration ? activePackage.pkg.reference : null,state.side,state.model);
    editor.activate(renderer,layoutBody(),state.side,state.print,initialScale,calibration);
  }
  function switchView(patch){
    const oldKey=layoutBody()+'/'+state.side;
    choices[oldKey]=state.print;
    Object.assign(state,patch);
    if(patch.garment) state.material=patch.garment==='short' ? state.shortMaterial : 'cotton';
    // Changing camera or garment keeps the selected artwork. Front and back remain independently editable.
    const id=patch.side && !state.print.startsWith('pkg-') && choices[layoutBody()+'/'+state.side];
    if(hasPrint(id)) state.print=id;
    refreshControls();
    persist();
    bringCardIntoView();
    loadView();
  }
  function bringCardIntoView() {
    const track = $('cards'), card = track.querySelector('[aria-pressed=true]');
    if (!card || track.scrollWidth <= track.clientWidth) return;
    const item = card.getBoundingClientRect(), view = track.getBoundingClientRect();
    const delta = item.left < view.left ? item.left - view.left - 3 : Math.max(0,item.right - view.right + 3);
    if (delta) track.scrollBy({left:delta,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
  function selectPrint(id,originalInk=false,side=state.side) {
    if(!hasPrint(id)) return;
    const changedSide=state.side!==side;
    state.side=side;
    state.print=id;
    choices[layoutBody()+'/'+state.side]=id;
    if(originalInk) state.ink='original';
    const needsPackage=id.startsWith('pkg-') && activePackage?.id!==id;
    refreshControls();
    if(renderer && !needsPackage && !changedSide){activateArt();queuePaint();}
    else loadView();
    persist();
    bringCardIntoView();
  }
  function stepArt(direction) {
    const index = catalog.findIndex(art => art.id === state.print);
    selectPrint(catalog[(index + direction + catalog.length) % catalog.length].id);
  }
  function stepModel(direction) {
    const index=models.indexOf(preset());
    switchView({model:models[(index+direction+models.length)%models.length].id});
  }
  function enableSwipe(surface) {
    let origin = null;
    surface.addEventListener('pointerdown', event => {
      if (event.defaultPrevented || !event.isPrimary || event.button !== 0 || event.target.closest('.stage-action,.stage-pager,.view-switch,.quick-position') || (surface===stage && editor.editing)) return;
      origin = {id:event.pointerId,x:event.clientX,y:event.clientY};
    });
    surface.addEventListener('pointermove',event => {
      if (!origin || origin.id !== event.pointerId) return;
      const dx = Math.abs(event.clientX - origin.x), dy = Math.abs(event.clientY - origin.y);
      if (dy > 16 && dy > dx) origin = null;
      else if (dx > 8 && dx > dy && !surface.hasPointerCapture(event.pointerId)) surface.setPointerCapture(event.pointerId);
    });
    surface.addEventListener('pointerup',event => {
      if (!origin || origin.id !== event.pointerId) return;
      const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
      origin = null;
      if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        swipeUntil = performance.now() + 250;
        (surface===stage ? stepModel : stepArt)(dx < 0 ? 1 : -1);
      }
    });
    surface.addEventListener('pointercancel',() => { origin = null; });
    surface.addEventListener('pointerleave',event => { if (!surface.hasPointerCapture(event.pointerId)) origin = null; });
  }
  const stage = $('stage'), dialog = $('lightbox');
  function setExpandIcon(expanded) {
    $('expand').innerHTML = icon(expanded ? 'close' : 'expand');
    const label = expanded ? 'Fechar prévia ampliada' : 'Ampliar prévia';
    $('expand').setAttribute('aria-label',label);
    $('expand').title = label;
  }
  $('expand').addEventListener('click',() => {
    if (dialog.open) { dialog.close(); return; }
    dialog.append(stage);
    setExpandIcon(true);
    dialog.showModal();
    $('expand').focus({preventScroll:true});
  });
  dialog.addEventListener('close',() => {
    $('stage-home').append(stage);
    setExpandIcon(false);
    $('expand').focus({preventScroll:true});
  });
  dialog.addEventListener('click',event => { if (event.target === dialog) dialog.close(); });
  $('prev').addEventListener('click',() => stepModel(-1));
  $('next').addEventListener('click',() => stepModel(1));
  $('counter').addEventListener('click',() => stepModel(1));
  $('reset').addEventListener('click',() => {
    if(!renderer) return;
    delete editor.saved[editor.key];
    if(editor.designKey) delete editor.saved[editor.designKey];
    activateArt();
    if(editor.designKey) editor.remember();
    change({fabric:base.fabric,ink:state.print.startsWith('pkg-')?'original':base.ink,material:base.material,shortMaterial:state.garment==='short'?base.material:state.shortMaterial});
    toast('Cores e posição desta estampa restauradas');
  });
  document.addEventListener('keydown',event=>{
    if(orbitVisible && event.target.closest('#studio-orbit')) return;
    if($('swatches').open) return;
    if(event.altKey || event.metaKey || event.ctrlKey || ['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)) return;
    const dir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[event.key];
    if(!dir) return;
    if((editor.editing || event.target===stage) && !event.target.closest('#cards')){
      event.preventDefault();
      editor.nudge(dir,event.shiftKey ? .025 : .004);
    } else if(dir==='left' || dir==='right') {
      event.preventDefault();
      (event.target.closest('#cards') ? stepArt : stepModel)(dir==='left'?-1:1);
      if(event.target.closest('#cards')) $('cards').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
  });
  $('quick-position').onclick=()=>editor.setMode(!editor.editing);
  $('appearance-tab').onclick=()=>editor.setMode(false);
  $('position-tab').onclick=()=>{if(orbitVisible) showOrbit(false);editor.setMode(true);};
  for(const b of $('sides').children) b.onclick=()=>{if(state.side!==b.dataset.side) switchView({side:b.dataset.side});};
  const narrow = matchMedia('(max-width:760px)');
  function placeLibrary() {
    const library = $('biblioteca');
    if (narrow.matches) $('stage-home').after(library);
    else document.querySelector('.workbench').after(library);
  }
  narrow.addEventListener('change',placeLibrary);
  $('export').addEventListener('click',async () => {
    if (!renderer || exporting) return;
    exporting = true;
    $('export').disabled = true;
    try {
      if (scheduled) await paint();
      if(orbitVisible) await orbitTask;
      const in3d=orbitVisible && orbit;
      const blob = in3d ? await orbit.exportBlob() : await renderer.exportBlob();
      const garmentSlug={short:'manga-curta',long:'manga-longa',jacket:'casaco'}[state.garment];
      const filename=['SB-STUDIO',state.print,in3d?'3D':preset().file,garmentSlug,effectiveMaterial()==='cotton'?'algodao':'poliester',...(in3d?[]:[state.side==='back'?'costas':'frente'])].join('-')+'.png';
      const file=new File([blob],filename,{type:'image/png'});
      if(navigator.maxTouchPoints>0 && navigator.canShare?.({files:[file]})){
        try {await navigator.share({files:[file],title:'SB STUDIO'});return;}
        catch(error){if(error.name==='AbortError') return;}
      }
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url;
      link.download=filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url),30000);
      toast('Prévia exportada em PNG');
    } catch { toast('Falha ao exportar a prévia. Tente novamente.'); }
    finally { exporting = false; $('export').disabled = $('stage').dataset.state !== 'ready'; }
  });
  let watchedFolder=null, checkingFolder=false, importing=false;
  async function importFiles(files,fromFolder,background=false){
    const accepted=new Set();
    if(importing) return accepted;
    const selected=fromFolder ? files.filter(file=>/\.sbestampa(?:\.json)?$/i.test(file.name))
      .sort((a,b)=>a.lastModified-b.lastModified || a.name.localeCompare(b.name,'pt-BR')) : files;
    const status=$('package-status');
    status.hidden=false;
    if(!selected.length){status.textContent='Nenhum arquivo .sbestampa encontrado.';return accepted;}
    const failures=[],opened=new Map(),cuts=new Map();
    let transient=false;
    importing=true;
    $('import-art').disabled=$('import-folder').disabled=$('refresh-folder').disabled=true;
    try{
      for(const [index,file] of selected.entries()){
        status.textContent='Lendo '+(index+1)+' de '+selected.length+'…';
        try{
          const pkg=await window.SBPackage.read(file);
          const {meta,temporary}=await window.SBPackageLibrary.store(pkg);
          transient ||= temporary;
          if(!temporary) accepted.add(file);
          const oldIndex=catalog.findIndex(item=>item.id===meta.id);
          if(oldIndex<0) catalog.push(meta); else catalog[oldIndex]=meta;
          if(activePackage?.id===meta.id) activePackage=null;
          for(const key of Object.keys(editor.saved)){
            if(key.startsWith('package/'+meta.id+'/')) delete editor.saved[key];
          }
          const other=state.side==='front'?'back':'front';
          opened.set(meta.id,pkg.sides[state.side].length || !pkg.sides[other].length ? state.side : other);
          if(pkg.reference?.garment) cuts.set(meta.id,pkg.reference.garment);
        }catch(error){failures.push(file.name+' — '+error.message);}
      }
      if(opened.size){
        const chosen=opened.has(state.print)?state.print:opened.keys().next().value;
        buildCatalog();
        if(!background || opened.has(state.print)) {
          if(!background && cuts.has(chosen)) applyCut(cuts.get(chosen));
          selectPrint(chosen,!background,opened.get(chosen));
        }
        else refreshControls();
      }
      const summary=opened.size===1?'1 estampa aberta.':opened.size+' estampas abertas.';
      status.textContent=[summary,transient?'Disponível apenas nesta sessão.':'',failures.length?failures.join(' · '):''].filter(Boolean).join(' ');
      return accepted;
    }finally{importing=false;$('import-art').disabled=$('import-folder').disabled=$('refresh-folder').disabled=false;}
  }
  function bindPackageInput(buttonId,inputId){
    const input=$(inputId);
    $(buttonId).onclick=()=>input.click();
    input.onchange=()=>{const files=[...input.files];input.value='';if(files.length) importFiles(files,inputId==='package-folder');};
  }
  function describeFolder(text){
    $('package-status').textContent=text;
    $('package-status').hidden=false;
  }
  async function scanFolder(background=false){
    if(!watchedFolder || checkingFolder || importing) return;
    checkingFolder=true;
    const folder=watchedFolder,api=window.SBPackageFolder;
    try{
      if(await api.permission(folder)!=='granted'){
        if(!background) describeFolder('Use Abrir pasta para autorizar a leitura de '+folder.name+'.');
        return;
      }
      const changes=await api.changes(folder);
      if(!changes.length){
        if(!background) describeFolder('Pasta '+folder.name+' em dia. Nenhuma estampa nova ou alterada.');
        return;
      }
      const accepted=await importFiles(changes.map(item=>item.file),true,background);
      for(const item of changes) if(accepted.has(item.file)) await api.ack(folder,item.path,item.stamp);
    }catch(error){if(!background) describeFolder('Falha ao ler a pasta. '+error.message);}
    finally{checkingFolder=false;}
  }
  function useFolder(handle){
    watchedFolder=handle;
    $('refresh-folder').hidden=!handle;
    if(handle) $('refresh-folder').title='Reler '+handle.name;
  }
  async function chooseFolder(){
    if(checkingFolder || importing) return;
    checkingFolder=true;
    try{
      const folder=await window.SBPackageFolder.choose();
      if(!folder){$('package-folder').click();return;}
      await window.SBPackageFolder.remember(folder);
      useFolder(folder);
    }catch(error){if(error.name!=='AbortError') describeFolder(error.message);return;}
    finally{checkingFolder=false;}
    await scanFolder();
  }
  function applyCut(cut) {
    if(!Object.hasOwn(garments,cut)) return;
    state.garment=cut;
    state.material=cut==='short' ? state.shortMaterial : 'cotton';
  }
  async function start(){
    catalog.push(...await window.SBPackageLibrary.list());
    if(hasPrint(wantedPrint)) state.print=wantedPrint;
    const linked=new URLSearchParams(location.search).get('projeto');
    if(linked && hasPrint(linked) && linked.startsWith('pkg-')){
      try {
        activePackage=await window.SBPackageLibrary.get(linked);
        state.print=linked;state.ink='original';
        state.side=activePackage.pkg.sides.front.length || !activePackage.pkg.sides.back.length ? 'front' : 'back';
        applyCut(activePackage.pkg.reference?.garment);
      } catch(error) {toast(error.message);}
    } else if(linked) toast('Abra o arquivo .sbestampa para carregar este projeto neste navegador.');
    buildControls();
    buildCatalog();
    bindPackageInput('import-art','package-files');
    bindPackageInput('import-folder','package-folder');
    $('import-folder').hidden=!('webkitdirectory' in $('package-folder')) && typeof window.showDirectoryPicker!=='function';
    $('import-folder').onclick=chooseFolder;
    $('refresh-folder').onclick=()=>scanFolder();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) scanFolder(true);});
    window.addEventListener('focus',()=>scanFolder(true));
    placeLibrary();
    refreshControls();
    enableSwipe($('cards'));
    enableSwipe(stage);
    bringCardIntoView();
    await loadView();
    try{
      const savedFolder=await window.SBPackageFolder.restore();
      if(savedFolder && !watchedFolder && !checkingFolder){useFolder(savedFolder);scanFolder(true);}
    }catch{}
  }
  start();
  if(/^https?:$/.test(location.protocol)){
    $('app-manifest').href='manifest.webmanifest';
    if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
})();
