(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const clamp = (n, a, b) => Math.max(a,Math.min(b,n));
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const shifts = {left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};

  class GarmentEditor {
    constructor(saved, changed) {
      this.saved = saved && typeof saved === 'object' ? saved : {};
      this.changed = changed;
      this.layers = [];
      this.selected = new Set();
      this.nodes = new Map();
      this.editing = false;
      $('all-parts').onclick = () => this.select(this.layers.map(p => p.id));
      $('photo-fit').onclick = () => this.fitToPhoto();
      $('anchor').onchange = event => {
        if (event.target.value) this.anchor(event.target.value);
        event.target.value = '';
      };
      $('nudge').onclick = event => {
        const direction = event.target.closest('button')?.dataset.nudge;
        if (direction) this.nudge(direction);
      };
      $('part-size').oninput = event => this.resize(Number(event.target.value),false);
      $('size').oninput = event => this.resize(Number(event.target.value),true);
      this.bindGestures();
    }
    activate(renderer, model, side, print, initialScale = 1, calibration = null) {
      this.drag = null;
      this.renderer = renderer;
      this.side = side;
      this.print=print;
      this.key = calibration ? calibration.key : [model,side,print].join('/');
      this.designKey = calibration ? null : ['design',side,print].join('/');
      const shared = this.designKey && this.saved[this.designKey];
      const useShared=Array.isArray(shared?.parts) && finite(shared.aspect) && shared.aspect>0;
      const positions = useShared ? shared.parts : this.saved[this.key];
      const g = renderer.geometry;
      const aspectRatio = g.aspect / (840/842);
      const pivots = {frase:.39,apple:.286,restore:.545,sinal:.546};
      this.defaults = calibration ? calibration.layers : window.SB_PARTS[print].map(part => {
        const pivot = pivots[print];
        let y = pivot + (part.y-pivot)*aspectRatio;
        // Keep hem signatures anchored while adapting the motif to different cuts.
        if (part.id === 'assinatura') y = part.y;
        return {...part,y, x:part.x};
      });
      if (!calibration && renderer.designPoint) {
        const motif = this.defaults.filter(part => part.id !== 'assinatura');
        const group = this.bounds(motif);
        if (group) for (const part of motif) {
          Object.assign(part, renderer.designPoint(part.x, part.y, group.x + group.w/2, group.y + group.h/2));
        }
      }
      this.layers = this.defaults.map(part => {
        const p = Array.isArray(positions) && positions.find(item => item?.id === part.id);
        if (p && finite(p.x) && finite(p.y) && finite(p.w) && p.w > 0 && p.w <= 2 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
          const pivot=pivots[print];
          const y=useShared && part.id!=='assinatura' ? clamp(pivot+(p.y-pivot)*g.aspect/shared.aspect,0,1) : p.y;
          return {...part,x:p.x,y,w:p.w};
        }
        return {...part};
      });
      this.selected = new Set(this.layers.map(p=>p.id));
      this.makeControls();
      if (!calibration && !positions && initialScale !== 1) this.resize(initialScale * 100,true);
      else this.refresh();
      if (this.designKey && !useShared && Array.isArray(positions)) this.remember();
    }
    makeControls() {
      $('parts').replaceChildren();
      $('guides').replaceChildren();
      this.nodes.clear();
      for (const layer of this.layers) {
        const chip = document.createElement('button');
        chip.type='button';
        chip.textContent=layer.name;
        chip.onclick=() => this.toggle(layer.id,true);
        $('parts').append(chip);
        const box=document.createElement('div');
        box.className='layer-box';
        $('guides').append(box);
        this.nodes.set(layer.id,{chip,box});
      }
      this.groupBox=document.createElement('div');
      this.groupBox.className='selection-box';
      $('guides').append(this.groupBox);
      $('anchor').options[1].text = this.side === 'front' ? 'Peito esquerdo' : 'Costas à esquerda';
      $('anchor').options[3].text = this.side === 'front' ? 'Peito direito' : 'Costas à direita';
    }
    setMode(editing) {
      this.editing=editing;
      this.drag=null;
      $('stage').classList.toggle('editing',editing);
      $('appearance-tab').setAttribute('aria-pressed',!editing);
      $('position-tab').setAttribute('aria-pressed',editing);
      $('quick-position').setAttribute('aria-pressed',editing);
      $('quick-position').textContent=editing ? 'Concluir' : 'Mover estampa';
      $('appearance').hidden=editing;
      $('position').hidden=!editing;
      this.refresh();
    }
    select(ids) { this.selected=new Set(ids); this.refresh(); }
    toggle(id, isolateAll=false) {
      if (isolateAll && this.selected.size === this.layers.length) {this.select([id]);return;}
      const selection=new Set(this.selected);
      if (selection.has(id)) selection.delete(id); else selection.add(id);
      this.select(selection);
    }
    subset(all=false) { return all ? this.layers : this.layers.filter(p=>this.selected.has(p.id)); }
    bounds(items, inView = false) {
      if (!items.length) return null;
      const rects=items.map(layer=>{
        const r=this.renderer.bounds(layer);
        return inView ? this.renderer.viewBounds(r) : r;
      });
      const x=Math.min(...rects.map(r=>r.x)), y=Math.min(...rects.map(r=>r.y));
      return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y};
    }
    showBox(node,r) {
      const g=this.renderer.geometry;
      node.style.left=(g.left+r.x*g.w)/g.width*100+'%';
      node.style.top=(g.top+r.y*g.h)/g.height*100+'%';
      node.style.width=r.w*g.w/g.width*100+'%';
      node.style.height=r.h*g.h/g.height*100+'%';
    }
    scaleOf(items) {
      if (!items.length) return 100;
      const total = items.reduce((sum,p)=>sum+Math.log(p.w/this.defaults.find(d=>d.id===p.id).w),0);
      return 100*Math.exp(total/items.length);
    }
    refresh() {
      if (!this.renderer) return;
      for (const p of this.layers) {
        const {chip,box}=this.nodes.get(p.id), chosen=this.selected.has(p.id);
        chip.setAttribute('aria-pressed',chosen);
        box.classList.toggle('selected',chosen);
        this.showBox(box,this.renderer.viewBounds(this.renderer.bounds(p)));
      }
      const selected=this.subset(), box=this.bounds(selected,true);
      this.groupBox.hidden=!box;
      if (box && this.editing) this.showBox(this.groupBox,box);
      for (const [id,output,items] of [['size','size-value',this.layers],['part-size','part-size-value',selected]]) {
        const val=Math.round(this.scaleOf(items)), input=$(id);
        input.value=val;
        input.style.setProperty('--progress',clamp((val-5)/175*100,0,100)+'%');
        input.setAttribute('aria-valuetext',val+'%');
        $(output).textContent=items.length ? val+'%' : '—';
        input.disabled=!items.length;
      }
      $('anchor').disabled=!selected.length;
      $('photo-fit').hidden=!this.photoPlacements?.[this.print];
      for (const b of $('nudge').children) b.disabled=!selected.length;
    }
    apply(proposed) {
      if (!proposed.length) return false;
      for(const p of proposed) {
        if (!finite(p.x) || !finite(p.y) || !finite(p.w) || p.w<=0 || p.x<0 || p.x>1 || p.y<0 || p.y>1) return false;
      }
      for(const p of proposed) Object.assign(this.layers.find(l=>l.id===p.id),{x:p.x,y:p.y,w:p.w});
      this.remember();
      this.refresh();
      this.changed();
      return true;
    }
    remember() {
      const parts=this.layers.map(({id,x,y,w})=>({id,x,y,w}));
      this.saved[this.key]=parts;
      if (this.designKey) this.saved[this.designKey]={aspect:this.renderer.geometry.aspect,parts};
    }
    fitToPhoto() {
      const reference=this.photoPlacements?.[this.print];
      if(!reference || !this.renderer) return;
      const {width,height,left,top,w,h}=this.renderer.geometry;
      const inverse=(x,y)=>this.renderer.unproject((x*width-left)/w,(y*height-top)/h);
      const parts=this.layers.map(part=>{
        const rect=reference[part.id];
        if(!rect) return part;
        const center=inverse(rect.x,rect.y);
        const a=inverse(rect.x-rect.w/2,rect.y), b=inverse(rect.x+rect.w/2,rect.y);
        return {...part,...center,w:this.renderer.photoWidth ? this.renderer.photoWidth(center.x,center.y,rect.w*width/w) : Math.abs(b.x-a.x)};
      });
      this.apply(parts);
    }
    translate(items, dx, dy) {
      if (!items.length) return;
      // Keep the selected centers on the pattern. A full-width print can still slide off an edge.
      const xs=items.map(p=>p.x), ys=items.map(p=>p.y);
      dx=clamp(dx,-Math.min(...xs),1-Math.max(...xs));
      dy=clamp(dy,-Math.min(...ys),1-Math.max(...ys));
      this.apply(items.map(p=>({...p,x:p.x+dx,y:p.y+dy})));
    }
    transform(items, factor, destX, destY) {
      const r=this.bounds(items), x=r.x+r.w/2, y=r.y+r.h/2;
      return items.map(p=>({...p,x:destX+(p.x-x)*factor,y:destY+(p.y-y)*factor,w:p.w*factor}));
    }
    resize(percent, all=false) {
      if (!this.renderer) return;
      const items=this.subset(all);
      if (!items.length) return;
      const r=this.bounds(items);
      const factor=clamp(percent,5,180)/this.scaleOf(items);
      if (!this.designKey) {
        const xs=items.map(p=>p.x), ys=items.map(p=>p.y);
        const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
        const scale=Math.min(factor,2/Math.max(...items.map(p=>p.w)),1/(maxX-minX),1/(maxY-minY));
        const cx=r.x+r.w/2, cy=r.y+r.h/2;
        const x=clamp(cx,(cx-minX)*scale,1-(maxX-cx)*scale);
        const y=clamp(cy,(cy-minY)*scale,1-(maxY-cy)*scale);
        if (!this.apply(this.transform(items,scale,x,y))) this.refresh();
        return;
      }
      const maxFactor=Math.min(1/Math.max(.001,r.w),1/Math.max(.001,r.h));
      const scale=Math.min(factor,maxFactor);
      const x=clamp(r.x+r.w/2,r.w*scale/2,1-r.w*scale/2);
      const y=clamp(r.y+r.h/2,r.h*scale/2,1-r.h*scale/2);
      if (!this.apply(this.transform(items,scale,x,y))) this.refresh();
    }
    anchor(key) {
      if (!this.renderer) return;
      const items=this.subset();
      if (!items.length) return;
      const r=this.bounds(items), left=this.side === 'front' ? .632 : .368;
      const anchors={left:[left,.27,.16,.18],right:[1-left,.27,.16,.18],center:[.5,.40,.46,.50],hemLeft:[left,.86,.17,.14],hemRight:[1-left,.86,.17,.14]};
      const [x,y,maxW,maxH]=anchors[key];
      const k=Math.min(1,maxW/r.w,maxH/r.h);
      this.apply(this.transform(items,k,x,y));
    }
    nudge(dir,amount=.007) {
      if (!this.renderer) return;
      const delta=shifts[dir];
      if (delta) this.translate(this.subset(),delta[0]*amount,delta[1]*amount);
    }
    pointerPosition(e) {
      const rect=$('guides').getBoundingClientRect(), g=this.renderer.geometry;
      const imageScale=g.width/rect.width;
      const x=(e.clientX-rect.left)*imageScale, y=(e.clientY-rect.top)*g.height/rect.height;
      return {x,y,imageScale,point:this.renderer.unproject((x-g.left)/g.w,(y-g.top)/g.h)};
    }
    bindGestures() {
      const surface=$('guides');
      const stage=$('stage');
      stage.tabIndex=-1;
      stage.addEventListener('pointerdown',e=>{
        if (!this.renderer || stage.dataset.state!=='ready' || e.button!==0 || !e.isPrimary) return;
        if (e.target.closest('button,a,input,select,textarea') || (this.editing && !surface.contains(e.target))) return;
        const {x,y,imageScale,point}=this.pointerPosition(e), padding=.012;
        const inside=(r)=>r && point.x>=r.x-padding && point.x<=r.x+r.w+padding && point.y>=r.y-padding && point.y<=r.y+r.h+padding;
        let hit;
        if (this.editing) {
          hit=[...this.layers].reverse().find(p=>inside(this.renderer.bounds(p)));
          if (!hit && !inside(this.bounds(this.subset()))) return;
        } else {
          const id=this.renderer.hitLayer(x,y,imageScale*(e.pointerType==='touch' ? 5 : 2));
          hit=this.layers.find(p=>p.id===id);
          if (!hit) return;
        }
        e.preventDefault();
        stage.focus({preventScroll:true});
        if (hit && (e.shiftKey || e.ctrlKey || e.metaKey)) {this.toggle(hit.id);return;}
        if (hit && !this.selected.has(hit.id)) this.select([hit.id]);
        this.drag={pointer:e.pointerId,point,startX:e.clientX,startY:e.clientY,hit:hit?.id,items:this.subset().map(p=>({...p})),moved:false};
        surface.setPointerCapture(e.pointerId);
      },{capture:true});
      surface.addEventListener('pointermove',e=>{
        if (!this.drag || this.drag.pointer!==e.pointerId) return;
        if (!this.drag.moved && Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY)<(e.pointerType==='touch' ? 4 : 2)) return;
        const p=this.pointerPosition(e).point, dx=p.x-this.drag.point.x,dy=p.y-this.drag.point.y;
        this.drag.moved=true;
        this.translate(this.drag.items,dx,dy);
      });
      surface.addEventListener('pointerup',e=>{
        if (this.drag?.pointer!==e.pointerId) return;
        if (!this.drag.moved && this.drag.hit) this.select([this.drag.hit]);
        this.drag=null;
      });
      surface.addEventListener('pointercancel',()=>{this.drag=null;});
      surface.addEventListener('lostpointercapture',()=>{this.drag=null;});
    }
  }
  window.GarmentEditor=GarmentEditor;
})();
