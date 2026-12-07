(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const studio = document.documentElement.dataset.studio || 'studio-y';
  const api = window.SBPhotoStudioRender || window.StudioYRender;
  const poseButtons = [...document.querySelectorAll('.pose-switch button[data-model]')];
  const poseIds = poseButtons.map(button => button.dataset.model);
  const poses = Object.fromEntries(poseButtons.filter(button => button.dataset.plate)
    .map(button => [button.dataset.model,button.dataset.plate]));
  const scene = api.create($('photo'), Object.keys(poses).length ? {models:poses} : undefined);
  const state = {model:poseIds[0],side:'front',fabric:'marsala',artwork:'uniforme-03',ink:'original'};
  const arts = [{id:'none',name:'Sem estampa'}, ...api.catalog];
  const mobile = matchMedia('(max-width:760px)');
  const recentKey = studio+'-custom-fabrics';
  const validHex = value => /^#[a-f\d]{6}$/i.test(value);
  let saved = [];
  try {
    const stored = JSON.parse(localStorage.getItem(recentKey) || '[]');
    if (Array.isArray(stored)) saved = stored.filter(color => typeof color==='string' && validHex(color)).slice(0,4);
  } catch {}
  let ticket = 0, importTicket = 0, spinnerTimer, toastTimer, pickerTimer;
  let tab = 'colors', picker = null, lastFrame = null;
  const artInfo = () => arts.find(a => a.id===state.artwork);
  const fabricInfo = () => api.fabrics.find(f => f.id===state.fabric);

  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    svg.setAttribute('class','icon');
    svg.setAttribute('aria-hidden','true');
    use.setAttribute('href','#'+id);
    svg.append(use);
    return svg;
  }
  function message(text) {
    clearTimeout(toastTimer);
    $('notice').textContent=text;
    $('notice').hidden=false;
    toastTimer=setTimeout(()=>{$('notice').hidden=true},4400);
  }
  function pressed(selector, key, value) {
    for (const btn of document.querySelectorAll(selector)) btn.setAttribute('aria-pressed',String(btn.dataset[key]===value));
  }
  function swatch(value, color, name) {
    const btn = document.createElement('button');
    btn.type='button'; btn.className='swatch'; btn.dataset.fabric=value;
    btn.title=name; btn.setAttribute('aria-label',name);
    const chip = document.createElement('span');
    chip.style.setProperty('--chip',color);
    const channels = color.slice(1).match(/../g).map(c=>parseInt(c,16));
    chip.style.setProperty('--check',channels[0]*.299+channels[1]*.587+channels[2]*.114>155?'#302622':'#fff');
    chip.append(icon('check')); btn.append(chip);
    if (!validHex(value)) {
      const label = document.createElement('small'); label.textContent=name==='Branca'?'Branco':name;
      btn.append(label);
    }
    return btn;
  }
  function showRecent() {
    $('recent-list').replaceChildren(...saved.map(hex=>swatch(hex,hex,hex.toUpperCase())));
    $('recent').hidden=!saved.length;
  }
  function artButton(art) {
    const btn = document.createElement('button');
    btn.type='button'; btn.className='art';
    btn.dataset.artwork=art.id; btn.title=art.name; btn.setAttribute('aria-label',art.name);
    if (art.thumbnail) {
      const img=document.createElement('img'); img.src=art.thumbnail; img.alt=''; img.draggable=false;
      btn.append(img);
    } else btn.append(icon('none'));
    return btn;
  }
  function revealArt() {
    const list=$('arts'), selected=list.querySelector('[aria-pressed=true]');
    if (!selected || !list.clientWidth) return;
    const tile=selected.getBoundingClientRect(), viewport=list.getBoundingClientRect();
    if (tile.left<viewport.left+1 || tile.right>viewport.right-1) {
      list.scrollBy({left:tile.left-viewport.left+(tile.width-viewport.width)/2,behavior:'instant'});
    }
  }
  function controls() {
    pressed('button[data-model]','model',state.model);
    pressed('button[data-side]','side',state.side);
    pressed('button[data-fabric]','fabric',state.fabric);
    pressed('button[data-artwork]','artwork',state.artwork);
    for (const art of api.catalog) {
      if (!art.thumbnails?.back) continue;
      const img=$('arts').querySelector('button[data-artwork="'+art.id+'"] img');
      const src=art.thumbnails[state.side] || art.thumbnail;
      if (img && img.getAttribute('src')!==src) img.src=src;
    }
    pressed('button[data-ink]','ink',state.ink);
    $('fabric-name').textContent=fabricInfo()?.name || state.fabric.toUpperCase();
    $('art-name').textContent=artInfo()?.name || '';
    $('ink-tools').hidden=state.artwork==='none';
    const custom = !['original','#222222','#ffffff'].includes(state.ink);
    $('custom-ink').setAttribute('aria-pressed',String(custom));
    $('custom-ink').querySelector('span').style.background=custom?state.ink:'';
  }
  async function render() {
    const current = ++ticket, frame = {...state};
    $('preview').dataset.state='loading';
    $('preview').setAttribute('aria-busy','true');
    $('save-photo').disabled=true;
    clearTimeout(spinnerTimer);
    spinnerTimer=setTimeout(()=>{$('loading').hidden=false},240);
    try {
      if (!await scene.render(frame) || current!==ticket) return;
      lastFrame=frame;
      Object.assign($('preview').dataset,frame,{state:'ready',hasPhoto:'true'});
      $('photo').setAttribute('aria-label',`Modelo ${frame.model}, ${frame.side==='front'?'frente':'costas'}, camiseta ${$('fabric-name').textContent}, ${artInfo()?.name}.`);
      $('save-photo').disabled=false;
    } catch (err) {
      if (current!==ticket) return;
      $('preview').dataset.state='error';
      message(err.message || 'Não foi possível carregar a foto.');
      if (lastFrame && Object.keys(frame).some(key=>frame[key]!==lastFrame[key])) {
        Object.assign(state,lastFrame); controls(); revealArt(); void render();
      }
    } finally {
      if (current===ticket) {
        clearTimeout(spinnerTimer); $('loading').hidden=true; $('preview').setAttribute('aria-busy','false');
      }
    }
  }
  function choose(values) {
    if (Object.entries(values).every(([k,v])=>state[k]===v) && $('preview').dataset.state!=='error') return;
    Object.assign(state,values); controls(); void render();
  }
  function selectArt(id) {
    ++importTicket; choose({artwork:id}); revealArt();
  }
  function changeTab(name,focus=false) {
    tab=name;
    for (const [heading,panel] of [['colors','colors'],['prints','prints-panel']]) {
      const active=heading===tab, btn=$('tab-'+heading), pane=$(panel);
      btn.setAttribute('aria-selected',String(active)); btn.tabIndex=active?0:-1;
      if (mobile.matches) {
        pane.setAttribute('role','tabpanel'); pane.setAttribute('aria-labelledby',btn.id);
      } else {
        pane.removeAttribute('role'); pane.removeAttribute('aria-labelledby');
      }
      pane.classList.toggle('active',active);
      if (active && focus) btn.focus();
    }
    if (name==='prints' || !mobile.matches) revealArt();
  }
  for (const region of ['fabrics','recent-list']) {
    $(region).addEventListener('click',e=>{
      const btn=e.target.closest('button[data-fabric]'); if (btn) choose({fabric:btn.dataset.fabric});
    });
  }
  document.querySelector('.sides').addEventListener('click',e=>{
    const btn=e.target.closest('button[data-side]'); if (btn) choose({side:btn.dataset.side});
  });
  document.querySelector('.pose-switch').addEventListener('click',e=>{
    const btn=e.target.closest('button[data-model]'); if (btn) choose({model:btn.dataset.model});
  });
  let swipe=null, originX=52, originY=49;
  const boundPercent=n=>Math.max(0,Math.min(100,n));
  $('photo').addEventListener('pointerdown',e=>{
    if(!e.isPrimary) return;
    const zoom=$('preview').dataset.zoom==='true';
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY,zoom,originX,originY};
    if(zoom) $('photo').setPointerCapture(e.pointerId);
  });
  $('photo').addEventListener('pointermove',e=>{
    if(!swipe?.zoom || swipe.id!==e.pointerId) return;
    const r=$('preview').getBoundingClientRect();
    originX=boundPercent(swipe.originX-(e.clientX-swipe.x)/(.7*r.width)*100);
    originY=boundPercent(swipe.originY-(e.clientY-swipe.y)/(.7*r.height)*100);
    $('photo').style.transformOrigin=originX+'% '+originY+'%';
  });
  $('photo').addEventListener('pointercancel',()=>{swipe=null});
  $('photo').addEventListener('pointerup',e=>{
    if (swipe?.id!==e.pointerId) return;
    const {x,y,zoom}=swipe; swipe=null;
    const dx=Math.abs(e.clientX-x),dy=Math.abs(e.clientY-y);
    if (!zoom && dx>55 && dx>dy*1.8) choose({model:poseIds[(poseIds.indexOf(state.model)+1)%poseIds.length]});
  });
  $('zoom').addEventListener('click',()=>{
    const active=$('preview').dataset.zoom!=='true';
    originX=52; originY=49; $('photo').style.removeProperty('transform-origin');
    $('preview').dataset.zoom=String(active); $('zoom').setAttribute('aria-pressed',String(active));
    $('zoom').setAttribute('aria-label',active?'Ver foto inteira':'Aproximar a camiseta');
    $('zoom').replaceChildren(icon(active?'zoom-out':'zoom-in'));
  });
  for (const name of ['colors','prints']) $('tab-'+name).addEventListener('click',()=>changeTab(name));
  document.querySelector('.tabs').addEventListener('keydown',e=>{
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault(); changeTab(e.key==='Home'?'colors':e.key==='End'?'prints':tab==='colors'?'prints':'colors',true);
  });
  mobile.addEventListener('change',()=>changeTab(tab));
  $('arts').addEventListener('click',e=>{const btn=e.target.closest('[data-artwork]');if (btn) selectArt(btn.dataset.artwork)});
  function stepArt(delta) {
    const i=arts.findIndex(a=>a.id===state.artwork);
    selectArt(arts[(i+delta+arts.length)%arts.length].id);
  }
  $('prev-art').addEventListener('click',()=>stepArt(-1));
  $('next-art').addEventListener('click',()=>stepArt(1));
  document.querySelector('.ink-options').addEventListener('click',e=>{
    const btn=e.target.closest('[data-ink]'); if (btn) choose({ink:btn.dataset.ink});
  });
  $('import').addEventListener('click',()=>$('art-file').click());
  $('art-file').addEventListener('change',async()=>{
    const file=$('art-file').files[0]; $('art-file').value=''; if (!file) return;
    const request=++importTicket;
    try {
      const art=await api.importArt(file,state.side);
      if (request!==importTicket) return;
      arts.unshift(art); $('arts').prepend(artButton(art));
      choose({artwork:art.id,side:art.side,ink:'original'}); revealArt();
    } catch (err) {if(request===importTicket)message(err.message || 'Não foi possível abrir a estampa.')}
  });
  $('save-photo').addEventListener('click',async()=>{
    const frame={...state}; $('save-photo').disabled=true;
    try {
      const image=await scene.exportPNG();
      const url=URL.createObjectURL(image), link=document.createElement('a');
      link.href=url; link.download=`sb-${studio}-${frame.model}-${frame.side==='front'?'frente':'costas'}.png`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      message('Foto exportada em PNG.');
    } catch (err) {message(err.message || 'Não foi possível salvar a foto.')}
    finally { $('save-photo').disabled=$('preview').dataset.state!=='ready'; }
  });

  function hsv(hex, fallbackHue=0) {
    const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
    const max=Math.max(r,g,b),delta=max-Math.min(r,g,b);
    let h=fallbackHue;
    if (delta) h=(60*(max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta)+360)%360;
    return {h,s:max?delta/max:0,v:max};
  }
  function hexOf({h,s,v}) {
    const channel = i=>{
      const k=(i+h/60)%6;
      return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0');
    };
    return '#'+[5,3,1].map(channel).join('');
  }
  function pickerColor(hex,update=false) {
    $('picker').style.setProperty('--hue',picker.h);
    $('picker').style.setProperty('--chosen',hex);
    $('hue').value=String(Math.round(picker.h));
    $('cursor').style.left=picker.s*100+'%'; $('cursor').style.top=(1-picker.v)*100+'%';
    $('native-color').value=hex;
    if (document.activeElement!==$('hex') || !update) $('hex').value=hex.toUpperCase();
    $('apply-color').disabled=false;
    if (update) {
      picker.draft=hex; clearTimeout(pickerTimer);
      pickerTimer=setTimeout(()=>{if(picker)choose({[picker.key]:picker.draft})},75);
    }
  }
  function openPicker(key) {
    const color=(key==='fabric'?fabricInfo()?.color || state.fabric:state.ink==='original'?'#ffffff':state.ink).toLowerCase();
    picker={key,original:state[key],draft:color,...hsv(color)};
    $('picker-title').textContent=key==='fabric'?'Cor da camiseta':'Cor da estampa';
    pickerColor(color); $('picker').showModal();
    $('cancel-color').focus({preventScroll:true});
  }
  function closePicker(apply) {
    if (!picker) return;
    clearTimeout(pickerTimer); const p=picker; picker=null;
    $('picker').close();
    if (apply && p.key==='fabric') {
      saved=[p.draft,...saved.filter(c=>c!==p.draft)].slice(0,4);
      try {localStorage.setItem(recentKey,JSON.stringify(saved))} catch {}
      showRecent();
    }
    choose({[p.key]:apply?p.draft:p.original}); controls();
  }
  $('custom-fabric').addEventListener('click',()=>openPicker('fabric'));
  $('custom-ink').addEventListener('click',()=>openPicker('ink'));
  $('cancel-color').addEventListener('click',()=>closePicker(false));
  $('picker').addEventListener('cancel',e=>{e.preventDefault();closePicker(false)});
  $('picker').addEventListener('click',e=>{
    if(e.target!==$('picker')) return;
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)closePicker(false);
  });
  $('picker-form').addEventListener('submit',e=>{e.preventDefault();if(picker && !$('apply-color').disabled)closePicker(true)});
  function fromHex(value) {
    const hex=(value.startsWith('#')?value:'#'+value).toLowerCase();
    if (!validHex(hex)) {clearTimeout(pickerTimer);$('apply-color').disabled=true;return}
    Object.assign(picker,hsv(hex,picker.h)); pickerColor(hex,true);
  }
  $('hex').addEventListener('input',()=>fromHex($('hex').value.trim()));
  $('native-color').addEventListener('input',()=>fromHex($('native-color').value));
  $('hue').addEventListener('input',()=>{picker.h=+$('hue').value;pickerColor(hexOf(picker),true)});
  function spectrumAt(e) {
    const r=$('spectrum').getBoundingClientRect(), clamp=n=>Math.max(0,Math.min(1,n));
    picker.s=clamp((e.clientX-r.left)/r.width); picker.v=clamp(1-(e.clientY-r.top)/r.height);
    pickerColor(hexOf(picker),true);
  }
  $('spectrum').addEventListener('pointerdown',e=>{
    if(!e.isPrimary) return;
    $('spectrum').setPointerCapture(e.pointerId); $('hex').blur(); spectrumAt(e);
  });
  $('spectrum').addEventListener('pointermove',e=>{if(picker && $('spectrum').hasPointerCapture(e.pointerId))spectrumAt(e)});

  $('fabrics').replaceChildren(...api.fabrics.map(f=>swatch(f.id,f.color,f.name)));
  $('arts').replaceChildren(...arts.map(artButton));
  showRecent(); controls(); changeTab('colors'); void render();
})();
