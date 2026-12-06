// Preserve saved catalog arrangements from earlier versions of SB STUDIO.
// Imported projects are positioned by SBPackage directly on their photo panels.
(() => {
  'use strict';
  const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
  const pivots={frase:.39,apple:.286,restore:.545,sinal:.546};

  function bounds(renderer,layers) {
    const rects=layers.map(layer=>renderer.bounds(layer));
    const x=Math.min(...rects.map(r=>r.x)),y=Math.min(...rects.map(r=>r.y));
    return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y};
  }

  function layers(renderer,body,side,print,saved,initialScale=1) {
    const aspect=renderer.geometry.aspect, pivot=pivots[print];
    const designKey=['design',side,print].join('/');
    const shared=saved[designKey];
    const sharedAspect=Array.isArray(shared?.parts) && Number.isFinite(shared.aspect) && shared.aspect>0 ? shared.aspect : null;
    const stored=sharedAspect ? shared.parts : saved[[body,side,print].join('/')];
    const parts=window.SB_PARTS[print].map(part=>({...part,
      y:part.id==='assinatura' ? part.y : pivot+(part.y-pivot)*aspect/(840/842)
    }));
    const motif=parts.filter(part=>part.id!=='assinatura');
    if(motif.length && renderer.designPoint) {
      const rect=bounds(renderer,motif);
      for(const part of motif) Object.assign(part,renderer.designPoint(part.x,part.y,rect.x+rect.w/2,rect.y+rect.h/2));
    }
    if(Array.isArray(stored)) {
      for(const part of parts) {
        const old=stored.find(item=>item?.id===part.id);
        if(!old || !Number.isFinite(old.x) || !Number.isFinite(old.y) || !Number.isFinite(old.w) ||
          old.x<0 || old.x>1 || old.y<0 || old.y>1 || old.w<=0 || old.w>2) continue;
        part.x=old.x;part.w=old.w;
        part.y=sharedAspect && part.id!=='assinatura' ? clamp(pivot+(old.y-pivot)*aspect/sharedAspect,0,1) : old.y;
      }
    } else if(initialScale!==1 && parts.length) {
      const rect=bounds(renderer,parts),cx=rect.x+rect.w/2,cy=rect.y+rect.h/2;
      const scale=Math.min(initialScale,1/Math.max(.001,rect.w),1/Math.max(.001,rect.h));
      const x=clamp(cx,rect.w*scale/2,1-rect.w*scale/2),y=clamp(cy,rect.h*scale/2,1-rect.h*scale/2);
      for(const part of parts) {
        part.x=x+(part.x-cx)*scale;part.y=y+(part.y-cy)*scale;part.w*=scale;
      }
    }
    if(!sharedAspect && (Array.isArray(stored) || initialScale!==1)) {
      saved[designKey]={aspect,parts:parts.map(({id,x,y,w})=>({id,x,y,w}))};
    }
    return parts;
  }

  window.SBCatalogPhoto=Object.freeze({layers});
})();
