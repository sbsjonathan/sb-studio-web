(() => {
  'use strict';
  const clamp = (n,low,high) => Math.max(low,Math.min(high,n));

  // Position is relative to the unscaled preview, so resizing or entering full screen
  // preserves the point under the pointer without changing artwork coordinates.
  function bind(stage, plane, button, {onStart, panBackground, onZoom} = {}) {
    let scale=1, x=0, y=0, hand=false, gesture=null;
    const touches=new Map();
    function position(nextScale,nextX,nextY) {
      const changed = scale !== nextScale;
      scale=nextScale;
      x=clamp(nextX,.35-scale,.65);
      y=clamp(nextY,.35-scale,.65);
      plane.style.transform='translate('+100*x+'%, '+100*y+'%) scale('+scale+')';
      plane.style.setProperty('--zoom-inverse',String(1/scale));
      if (changed) onZoom?.(scale);
    }
    function frame() {
      const rect=plane.getBoundingClientRect();
      const width=rect.width/scale, height=rect.height/scale;
      return {width,height,left:rect.left-x*width,top:rect.top-y*height,scale,x,y};
    }
    function anchored(origin,from,to,factor) {
      if(!origin.width || !origin.height) return;
      const next=clamp(origin.scale*factor,.65,6);
      const u=((from.x-origin.left)/origin.width-origin.x)/origin.scale;
      const v=((from.y-origin.top)/origin.height-origin.y)/origin.scale;
      position(next,(to.x-origin.left)/origin.width-u*next,(to.y-origin.top)/origin.height-v*next);
    }
    const point=e=>({x:e.clientX,y:e.clientY});
    function pair() {
      const [a,b]=touches.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function take(e) { e.preventDefault();e.stopImmediatePropagation(); }
    function capture(id) { if(!stage.hasPointerCapture(id)) stage.setPointerCapture(id); }
    function setHand(active) {
      hand=active; stage.classList.toggle('camera-hand',active);
      button.setAttribute('aria-pressed',String(active));
    }
    button.addEventListener('click',()=>setHand(!hand));
    stage.addEventListener('wheel',e=>{
      if(e.target.closest('button,select,input'))return;
      const p=point(e), unit=e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1;
      anchored(frame(),p,p,Math.exp(-clamp(e.deltaY*unit,-300,300)*(e.ctrlKey?.008:.002)));
      take(e);
    },{passive:false});
    stage.addEventListener('pointerdown',e=>{
      if(e.target.closest('button,select,input') || (e.button!==0 && e.button!==1)) return;
      if(e.pointerType==='touch') touches.set(e.pointerId,point(e));
      if(touches.size===2) {
        onStart?.(); gesture={kind:'pinch',start:pair(),origin:frame()};
        for(const id of touches.keys()) capture(id);
      } else if(gesture?.kind==='pinch') { take(e);return; }
      else if(hand || e.button===1 || panBackground?.(e,scale)) {
        onStart?.();gesture={kind:'pan',id:e.pointerId,start:point(e),origin:frame()};capture(e.pointerId);
      } else return;
      stage.classList.add('camera-moving');stage.focus({preventScroll:true});take(e);
    },true);
    stage.addEventListener('pointermove',e=>{
      if(touches.has(e.pointerId)) touches.set(e.pointerId,point(e));
      if(!gesture) return;
      if(gesture.kind==='pinch' && touches.size>=2) {
        const p=pair();anchored(gesture.origin,gesture.start,p,p.d/gesture.start.d);
      } else if(gesture.kind==='pan' && gesture.id===e.pointerId) {
        anchored(gesture.origin,gesture.start,point(e),1);
      } else return;
      take(e);
    },true);
    function end(e) {
      if(e.type==='lostpointercapture' && e.target!==stage) return;
      const wasTouch=touches.delete(e.pointerId);
      if(!gesture || (gesture.kind==='pan' && e.pointerId!==gesture.id)) return;
      if(gesture.kind==='pinch' && !wasTouch) return;
      if(gesture.kind==='pinch' && wasTouch && touches.size>=2) {
        gesture={kind:'pinch',start:pair(),origin:frame()};
      } else if(gesture.kind==='pinch' && wasTouch && touches.size===1) {
        const [id,start]=touches.entries().next().value;
        gesture={kind:'pan',id,start,origin:frame()};
      } else {
        gesture=null;stage.classList.remove('camera-moving');
      }
      take(e);
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name,end,true);
    function reset(){position(1,0,0);}
    stage.addEventListener('dblclick',e=>{if(!e.target.closest('button,input,select'))reset();});
    stage.addEventListener('keydown',e=>{
      if(e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button,input,select'))return;
      const r=stage.getBoundingClientRect(),p={x:r.left+r.width/2,y:r.top+r.height/2};
      if(e.key==='Home' || e.key==='0') reset();
      else if(['+','=','-'].includes(e.key)) anchored(frame(),p,p,e.key==='-'?1/1.25:1.25);
      else if(hand && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
        const dx=e.key==='ArrowLeft'?-32:e.key==='ArrowRight'?32:0, dy=e.key==='ArrowUp'?-32:e.key==='ArrowDown'?32:0;
        anchored(frame(),p,{x:p.x+dx,y:p.y+dy},1);
      } else return;
      take(e);
    },true);
    return {reset,setHand};
  }
  window.SBViewCamera={bind};
})();
