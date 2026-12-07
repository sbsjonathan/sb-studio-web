(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const catalog = [...window.SBUniformCatalog.entries];
  const fabrics = window.Mockup.fabrics;
  const inks = [
    { id: 'original', name: 'Original' },
    { id: '#f5f1ea', name: 'Branco' },
    { id: '#1b1b1c', name: 'Preto' },
    { id: '#f08a51', name: 'Laranja' },
    { id: '#7da2d9', name: 'Azul' }
  ];
  const models = window.SB_MODELS;
  const garments = {short:'Manga curta',long:'Manga longa',jacket:'Casaco'};
  const materials = {cotton:'Algodão',polyester:'Poliéster'};
  const base = {print:catalog[0].id,fabric:'black',ink:'original',model:'female',side:'front',garment:'short',material:'cotton',shortMaterial:'cotton'};
  const storageKey = 'sb-studio-uniformes-v2';
  const state = {...base};
  const preset = () => models.find(item=>item.id===state.model);
  const effectiveMaterial = () => state.garment==='short' ? state.material : 'cotton';
  let renderer, pendingPresentation, renderRequest=0, plateRequest=0, scheduled=false, toastTimer, exporting=false;
  let swipeUntil=0, savedSettings={};
  let wantedPrint, activePackage;
  let photoLayers=[];
  const icon = name => '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const colorValid = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const hasPrint = id => catalog.some(item=>item.id===id);
  const printName = art => art.code ? art.code+' · '+art.name : art.name;
  try {
    const raw=localStorage.getItem(storageKey);
    const saved=JSON.parse(raw || localStorage.getItem('trama-studio-uniformes-v1') || '{}');
    savedSettings=saved;
    const formerPrint={restore:'uniforme-01',apple:'uniforme-02',frase:'uniforme-03',sinal:'uniforme-05'};
    wantedPrint=Object.hasOwn(formerPrint,saved.print) ? formerPrint[saved.print] : saved.print;
    if(hasPrint(wantedPrint)) state.print=wantedPrint;
    if(fabrics.some(item=>item.id===saved.fabric)) state.fabric=saved.fabric;
    if(saved.ink==='original' || colorValid(saved.ink)) state.ink=saved.ink;
    if(models.some(m=>m.id===saved.model)) state.model=saved.model;
    if(Object.hasOwn(garments,saved.garment)) state.garment=saved.garment;
    if(Object.hasOwn(materials,saved.material)) state.material=saved.material;
    state.shortMaterial=Object.hasOwn(materials,saved.shortMaterial) ? saved.shortMaterial : state.material;
    if(state.garment!=='short') state.material='cotton';
    if(saved.side==='back') state.side='back';
  } catch {}
  let zoom = 1, detailTimer;
  function refreshDetail() {
    clearTimeout(detailTimer);
    detailTimer = setTimeout(queuePaint,100);
  }
  const camera=window.SBViewCamera.bind($('stage'),document.querySelector('.photo-camera'),$('studio-pan'),{
    onZoom(scale) { zoom=scale; refreshDetail(); }
  });
  new ResizeObserver(refreshDetail).observe($('stage'));
  function persist(){
    try {localStorage.setItem(storageKey,JSON.stringify({...savedSettings,...state}));} catch {}
  }
  function queuePaint(){
    if(!renderer || activePackage?.id!==state.print) return;
    ++renderRequest;
    renderer.cancelPending();
    if(!scheduled){scheduled=true;requestAnimationFrame(()=>{if(scheduled) paint();});}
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
      const b = button(printName(art), () => {
        if (performance.now() >= swipeUntil) selectPrint(art.id);
      });
      b.className = 'art-card';
      b.dataset.art = art.id;
      b.title = art.description || art.name;
      const face = document.createElement('span');
      face.className = 'art-face';
      const image = new Image();
      image.src = art.mainSrc;
      image.alt = '';
      image.draggable = false;
      face.append(image);
      const foot = document.createElement('span');
      foot.className = 'art-foot';
      foot.textContent = printName(art);
      const check = document.createElement('span');
      check.className = 'card-check';
      check.innerHTML = icon('check');
      foot.append(check);
      b.append(face, foot);
      $('cards').append(b);
    }
  }
  function refreshControls() {
    const record=activePackage?.id===state.print ? activePackage : null;
    const ref=record?.pkg.reference;
    $('studio-view-info').textContent=ref ? ref.size+' · '+ref.widthCm.toLocaleString('pt-BR')+' × '+ref.lengthCm.toLocaleString('pt-BR')+' cm' : '';
    const editLink=$('edit-project');
    const editQuery=new URLSearchParams({projeto:state.print,lado:state.side,modelo:state.model,peca:state.garment});
    editLink.href=record ? './calibrador.html?'+editQuery : './calibrador.html';
    editLink.textContent=record ? 'Editar no Mockup SB' : 'Mockup SB';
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
  async function paint() {
    scheduled=false;
    if(!renderer) return;
    const request=++renderRequest;
    const target=renderer;
    try {
      const displayHeight=$('stage').clientHeight*zoom*(window.devicePixelRatio || 1);
      await target.set({fabric:state.fabric,garment:state.garment,material:effectiveMaterial(),ink:state.ink,layers:photoLayers,displayHeight});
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
      const art=printName(catalog.find(item=>item.id===state.print));
      const cloth=fabrics.find(item=>item.id===state.fabric).name.toLowerCase();
      $('mockup').setAttribute('aria-label',preset().name+', '+garments[state.garment]+', '+materials[effectiveMaterial()]+', cor '+cloth+', '+(state.side==='back'?'costas':'frente')+', estampa '+art+'.');
      $('stage-name').textContent=art;
      $('empty-side').hidden=photoLayers.length>0;
      $('empty-side').textContent=photoLayers.length?'':state.side==='front'?'Sem elementos na frente.':'Sem elementos nas costas.';
      $('stage').dataset.state='ready';
      refreshControls();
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
    $('stage').dataset.state='loading';
    $('export').disabled=true;
    try {
      const art=catalog.find(item=>item.id===state.print);
      const [,record]=await Promise.all([
        window.SB_PREPARE_MEDIA(state.model,state.side,state.garment),
        activePackage?.id===art.id ? activePackage : window.SBPackageLibrary.get(art.id)
      ]);
      if(ticket!==plateRequest) return;
      const plate=window.SB_PLATES(state.model,state.side,state.garment);
      const canvas=document.createElement('canvas');
      const fresh=await window.Mockup.mount(canvas,{...plate,plate:plate.src,garment:state.garment,side:state.side,model:state.model,deferFirstFrame:true});
      if(ticket!==plateRequest) return;
      renderer=fresh;
      activePackage=record;
      pendingPresentation={canvas,background:plate.background || plate.src,caption:plate.referenceBack ? 'Costas · referência de estúdio' : preset().caption};
      activateArt();
      await paint();
      if(ticket===plateRequest) persist();
    } catch(error){
      if(ticket!==plateRequest) return;
      $('stage').dataset.state='error';
      toast(error.message);
    }
  }
  function activateArt(){
    const pkg=activePackage.pkg;
    renderer.setReference(pkg.reference || null,state.side,state.model);
    const faces=pkg.reference ? [state.side,'leftSleeve','rightSleeve'] : [state.side];
    photoLayers=faces.flatMap(face=>window.SBPackage.getLayers(pkg,state.model,face,state.garment));
  }
  function switchView(patch){
    Object.assign(state,patch);
    if(patch.garment) state.material=patch.garment==='short' ? state.shortMaterial : 'cotton';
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
  async function loadArt(id) {
    const ticket=++plateRequest;
    ++renderRequest;
    renderer.cancelPending();
    scheduled=false;
    $('stage').dataset.state='loading';
    $('export').disabled=true;
    try {
      const record=activePackage?.id===id ? activePackage : await window.SBPackageLibrary.get(id);
      if(ticket!==plateRequest) return;
      activePackage=record;
      activateArt();
      await paint();
    } catch(error) {
      if(ticket!==plateRequest) return;
      $('stage').dataset.state='error';
      toast(error.message);
    }
  }
  function selectPrint(id) {
    if(!hasPrint(id)) return;
    ++openSequence;
    state.print=id;
    refreshControls();
    if(renderer) loadArt(id);
    else loadView();
    persist();
    bringCardIntoView();
  }
  function openProject(record,query) {
    const pkg=record.pkg, side=query?.get('lado'), model=query?.get('modelo');
    const oldModel=state.model, oldSide=state.side, oldCut=state.garment;
    Object.assign(state,base,{print:record.id});
    state.side=side==='front' || side==='back' ? side :
      pkg.sides.front.length || !pkg.sides.back.length ? 'front' : 'back';
    if(models.some(item=>item.id===model)) state.model=model;
    applyCut(pkg.reference?.garment || query?.get('peca'));
    activePackage=record;
    photoLayers=[];
    camera.reset();
    camera.setHand(false);
    refreshControls();
    persist();
    bringCardIntoView();
    return renderer && oldModel===state.model && oldSide===state.side && oldCut===state.garment
      ? loadArt(record.id) : loadView();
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
      if (event.defaultPrevented || !event.isPrimary || event.button !== 0 || (surface===stage && event.target.closest('button,a,input,select'))) return;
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
  const stage = $('stage');
  window.SBFullscreen.bind($('stage-home'), $('expand'));
  $('prev').addEventListener('click',() => stepModel(-1));
  $('next').addEventListener('click',() => stepModel(1));
  $('counter').addEventListener('click',() => stepModel(1));
  $('reset').addEventListener('click',() => {
    if(!renderer) return;
    change({fabric:base.fabric,ink:base.ink,material:base.material,shortMaterial:state.garment==='short'?base.material:state.shortMaterial});
    toast('Cores e tecido restaurados');
  });
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented || $('swatches').open) return;
    if(event.altKey || event.metaKey || event.ctrlKey || ['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)) return;
    if(event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
    event.preventDefault();
    const inCards=event.target.closest('#cards');
    (inCards ? stepArt : stepModel)(event.key==='ArrowLeft'?-1:1);
    if(inCards) $('cards').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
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
      const target=renderer;
      if(!target || $('stage').dataset.state!=='ready') return;
      const garmentSlug={short:'manga-curta',long:'manga-longa',jacket:'casaco'}[state.garment];
      const filename=['SB-STUDIO',state.print,preset().file,garmentSlug,effectiveMaterial()==='cotton'?'algodao':'poliester',state.side==='back'?'costas':'frente'].join('-')+'.png';
      const blob=await target.exportBlob();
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
  let watchedFolder=null, folderRequest=0, openSequence=0, scanning=null, importQueue=Promise.resolve();
  function importFiles(files,fromFolder,open=true,folderEntries,sequence=open ? ++openSequence : openSequence){
    const work=importQueue.then(()=>readFiles(files,fromFolder,open,folderEntries,sequence));
    importQueue=work.catch(()=>{});
    return work;
  }
  async function readFiles(files,fromFolder,open,folderEntries,sequence){
    const accepted=new Set();
    const selected=fromFolder ? files.filter(file=>/\.sbestampa(?:\.json)?$/i.test(file.name)) : files;
    let siblings;
    if(folderEntries) siblings=new Map(folderEntries.map(e=>[e.file,e.sibling]));
    else if(fromFolder) {
      const path=file=>file.webkitRelativePath?.split('/').slice(1).join('/') || file.name;
      selected.sort((a,b)=>path(a).localeCompare(path(b),'pt-BR',{numeric:true}));
      siblings=await window.SBPackageFolder.siblingPaths(selected.map(file=>({file,path:path(file)})));
    }
    const status=$('package-status');
    status.hidden=false;
    if(!selected.length){status.textContent='Nenhum arquivo .sbestampa encontrado.';return accepted;}
    const failures=[],opened=new Set();
    let chosen,transient=false;
    for(const [index,file] of selected.entries()){
      status.textContent='Lendo '+(index+1)+' de '+selected.length+'…';
      try{
        const pkg=await window.SBPackage.read(file,siblings?.get(file));
        const {meta,revision,temporary}=await window.SBPackageLibrary.store(pkg);
        transient ||= temporary;
        if(!temporary) accepted.add(file);
        const oldIndex=catalog.findIndex(item=>item.id===meta.id);
        if(oldIndex<0) catalog.push(meta); else catalog[oldIndex]=meta;
        opened.add(meta.id);
        // Retain only the project about to be displayed, even for large folders.
        if(open ? !fromFolder || !chosen || chosen.id===meta.id : meta.id===state.print) {
          chosen={id:meta.id,revision,pkg};
        }
      }catch(error){failures.push(file.name+' — '+error.message);}
    }
    if(opened.size){
      buildCatalog();
      if(sequence!==openSequence) refreshControls();
      else if(open) await openProject(chosen);
      else if(opened.has(state.print)) {
        const id=state.print;
        const record=chosen?.id===id ? chosen : await window.SBPackageLibrary.get(id);
        if(state.print!==id) return accepted;
        activePackage=record;
        if(renderer) await loadArt(state.print);
        else await loadView();
      } else refreshControls();
    }
    const summary=opened.size===1?'1 estampa aberta.':opened.size+' estampas abertas.';
    status.textContent=[summary,transient?'Disponível apenas nesta sessão.':'',failures.length?failures.join(' · '):''].filter(Boolean).join(' ');
    return accepted;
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
  async function scanFolder(background=false,open=false,sequence=openSequence){
    if(!watchedFolder || (background && scanning)) return;
    const folder=watchedFolder,api=window.SBPackageFolder;
    const ticket=folderRequest;
    const scan={};scanning=scan;
    try{
      if(await api.permission(folder)!=='granted'){
        if(!background) describeFolder('Use Abrir pasta para autorizar a leitura de '+folder.name+'.');
        return;
      }
      const changes=await api.changes(folder,open);
      if(folderRequest!==ticket || sequence!==openSequence || folder!==watchedFolder) return;
      if(!changes.length){
        if(!background) describeFolder('Pasta '+folder.name+' em dia. Nenhuma estampa nova ou alterada.');
        return;
      }
      const accepted=await importFiles(changes.map(e=>e.file),true,open,changes,sequence);
      for(const item of changes) if(accepted.has(item.file)) await api.ack(folder,item.path,item.stamp);
    }catch(error){if(!background) describeFolder('Falha ao ler a pasta. '+error.message);}
    finally{if(scanning===scan) scanning=null;}
  }
  function useFolder(handle){
    watchedFolder=handle;
    $('refresh-folder').hidden=!handle;
    if(handle) $('refresh-folder').title='Reler '+handle.name;
  }
  async function chooseFolder(){
    const ticket=++folderRequest;
    const sequence=++openSequence;
    try{
      const folder=await window.SBPackageFolder.choose();
      if(ticket!==folderRequest || sequence!==openSequence) return;
      if(!folder){$('package-folder').click();return;}
      await window.SBPackageFolder.remember(folder);
      if(ticket!==folderRequest || sequence!==openSequence) return;
      useFolder(folder);
    }catch(error){if(error.name!=='AbortError') describeFolder(error.message);return;}
    await scanFolder(false,true,sequence);
  }
  function applyCut(cut) {
    if(!Object.hasOwn(garments,cut)) return;
    state.garment=cut;
    state.material=cut==='short' ? state.shortMaterial : 'cotton';
  }
  async function start(){
    catalog.push(...await window.SBPackageLibrary.list());
    if(hasPrint(wantedPrint)) state.print=wantedPrint;
    const query=new URLSearchParams(location.search);
    const linked=query.get('projeto');
    let linkedRecord;
    if(linked){
      try { linkedRecord=await window.SBPackageLibrary.get(linked); }
      catch { toast('Abra o arquivo .sbestampa para carregar este projeto neste navegador.'); }
      const url=new URL(location.href);
      for(const key of ['projeto','lado','modelo','peca']) url.searchParams.delete(key);
      try {history.replaceState(history.state,'',url.href);} catch {}
    }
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
    if(linkedRecord) await openProject(linkedRecord,query);
    else await loadView();
    try{
      const savedFolder=await window.SBPackageFolder.restore();
      if(savedFolder && !watchedFolder && !folderRequest){useFolder(savedFolder);scanFolder(true);}
    }catch{}
  }
  start();
  if(/^https?:$/.test(location.protocol)){
    $('app-manifest').href='manifest.webmanifest';
    if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
})();
