(() => {
  'use strict';

  const sleeve = side => /Sleeve$/.test(side);
  const cm = value => value.toLocaleString('pt-BR', {maximumFractionDigits:2}) + ' cm';

  function outline(side, garment) {
    const path = new Path2D();
    if (sleeve(side)) {
      path.moveTo(0,.08); path.quadraticCurveTo(.5,-.08,1,.08);
      path.lineTo(.92,1); path.quadraticCurveTo(.5,.98,.08,1); path.closePath();
      return path;
    }
    const long = garment !== 'short';
    path.moveTo(.30,0); path.lineTo(.02,.045);
    path.quadraticCurveTo(-.04,.06,-.07,.105);
    path.lineTo(long ? -.30 : -.23,long ? .89 : .30);
    path.lineTo(long ? -.12 : -.04,long ? .93 : .36);
    path.lineTo(.016,.28); path.quadraticCurveTo(0,.46,0,.62);
    path.lineTo(0,.99); path.quadraticCurveTo(.5,1.01,1,.99);
    path.lineTo(1,.62); path.quadraticCurveTo(1,.46,.984,.28);
    path.lineTo(long ? 1.12 : 1.04,long ? .93 : .36);
    path.lineTo(long ? 1.30 : 1.23,long ? .89 : .30);
    path.lineTo(1.07,.105); path.quadraticCurveTo(1.04,.06,.98,.045);
    path.lineTo(.70,0); path.bezierCurveTo(.65,side === 'front' ? .14 : .05,.35,side === 'front' ? .14 : .05,.30,0);
    path.closePath();
    return path;
  }

  function mount(canvas,{side, garment, panel}) {
    const compact=matchMedia('(max-width:650px)').matches;
    const W=compact?960:1440, H=compact?1000:960;
    canvas.width=W; canvas.height=H;
    const ctx=canvas.getContext('2d');
    const scale=Math.min((H-180)/panel.lengthCm,(sleeve(side) ? W*.68 : W*.54)/panel.widthCm);
    const w=panel.widthCm*scale, h=panel.lengthCm*scale;
    const geometry={width:W,height:H,left:(W-w)/2,top:(H-h)/2-7,w,h,aspect:w/h};
    const {left,top}=geometry, path=outline(side,garment);
    const cache=new Map(), masks=new WeakMap();
    let current=[], request=0;
    const bounds=layer=>{
      const height=layer.w * geometry.aspect / layer.aspect;
      return {x:layer.x-layer.w/2,y:layer.y-height/2,w:layer.w,h:height};
    };
    function source(layer) {
      if (!cache.has(layer.src)) {
        const image=new Image(); image.src=layer.src;
        cache.set(layer.src,image.decode().then(()=>image));
      }
      return cache.get(layer.src);
    }
    function pathToCanvas() { ctx.translate(left,top); ctx.scale(w,h); }
    function dimensions() {
      ctx.save();
      ctx.strokeStyle='#938d7e'; ctx.lineWidth=1.7;
      const y=top+h+40, x=Math.max(44,left-(sleeve(side)?42:.31*w+38));
      ctx.beginPath();
      ctx.moveTo(left,y); ctx.lineTo(left+w,y);
      ctx.moveTo(left,y-8); ctx.lineTo(left,y+8);
      ctx.moveTo(left+w,y-8); ctx.lineTo(left+w,y+8);
      ctx.moveTo(x,top); ctx.lineTo(x,top+h);
      ctx.moveTo(x-8,top); ctx.lineTo(x+8,top);
      ctx.moveTo(x-8,top+h); ctx.lineTo(x+8,top+h); ctx.stroke();
      ctx.fillStyle='#524d42'; ctx.font='24px system-ui'; ctx.textAlign='center';
      ctx.fillText(cm(panel.widthCm),left+w/2,y+32);
      ctx.translate(x-15,top+h/2); ctx.rotate(-Math.PI/2); ctx.fillText(cm(panel.lengthCm),0,0);
      ctx.restore();
    }
    function seams() {
      ctx.save(); pathToCanvas(); ctx.strokeStyle='#677870'; ctx.lineWidth=1.8/w;
      ctx.beginPath();
      if (sleeve(side)) {
        ctx.moveTo(.081,.974); ctx.quadraticCurveTo(.5,.95,.919,.974);
      } else {
        ctx.moveTo(.014,.963); ctx.quadraticCurveTo(.5,.984,.986,.963);
        ctx.moveTo(.02,.045); ctx.quadraticCurveTo(.09,.175,.016,.28);
        ctx.moveTo(.98,.045); ctx.quadraticCurveTo(.91,.175,.984,.28);
        ctx.moveTo(.28,.004); ctx.bezierCurveTo(.35,side==='front'?.177:.073,.65,side==='front'?.177:.073,.72,.004);
        if(garment==='jacket' && side==='front') {
          ctx.moveTo(.31,.66);ctx.lineTo(.69,.66);ctx.quadraticCurveTo(.71,.75,.81,.80);
          ctx.lineTo(.81,.90);ctx.lineTo(.19,.90);ctx.lineTo(.19,.80);ctx.quadraticCurveTo(.29,.75,.31,.66);
        }
      }
      ctx.stroke(); ctx.restore();
    }
    async function set({layers,grid}) {
      const token=++request;
      const imgs=await Promise.all(layers.map(source));
      if(token!==request) return;
      const used=new Set(layers.map(p=>p.src));
      for(const key of cache.keys()) if(!used.has(key)) cache.delete(key);
      current=layers.map((layer,index)=>({...layer,bitmap:imgs[index]}));
      ctx.fillStyle='#f0ede7'; ctx.fillRect(0,0,W,H);
      ctx.save(); pathToCanvas();
      if(garment==='jacket' && !sleeve(side)){
        ctx.beginPath();ctx.moveTo(.295,.025);ctx.quadraticCurveTo(.32,-.105,.50,-.112);
        ctx.quadraticCurveTo(.68,-.105,.705,.025);ctx.quadraticCurveTo(.52,.17,.295,.025);
        ctx.fillStyle=side==='front'?'#889990':'#92a198';ctx.fill();
        ctx.strokeStyle='#66776e';ctx.lineWidth=2/w;ctx.stroke();
      }
      ctx.fillStyle='#94a198';ctx.fill(path);ctx.strokeStyle='#66776e';ctx.lineWidth=2/w;ctx.stroke(path);
      ctx.restore(); seams();
      ctx.save(); pathToCanvas(); ctx.clip(path);ctx.setTransform(1,0,0,1,0,0);
      if(grid) {
        ctx.beginPath();ctx.strokeStyle='#364e4077';ctx.lineWidth=2;
        const limit=Math.floor(panel.widthCm/10)*5;
        for(let n=-limit;n<=limit;n+=5) {
          const x=left+w/2+n*scale;
          ctx.moveTo(x,top);ctx.lineTo(x,top+h);
        }
        for(let n=0;n<=panel.lengthCm;n+=5) {
          ctx.moveTo(left,top+n*scale);ctx.lineTo(left+w,top+n*scale);
        }
        ctx.stroke();ctx.setLineDash([8,7]);ctx.strokeStyle='#324638bd';ctx.beginPath();
        ctx.moveTo(left+w/2,top);ctx.lineTo(left+w/2,top+h);ctx.stroke();
      }
      layers.forEach((layer,index)=>{
        const b=bounds(layer);ctx.drawImage(imgs[index],left+b.x*w,top+b.y*h,b.w*w,b.h*h);
      });
      ctx.restore(); dimensions();
    }
    function hitLayer(px,py,padding=0) {
      for(let index=current.length-1;index>=0;index--){
        const part=current[index],b=bounds(part);
        const dx=(px-left-b.x*w)/(b.w*w), dy=(py-top-b.y*h)/(b.h*h);
        if(dx<0 || dx>1 || dy<0 || dy>1) continue;
        const image=part.bitmap;
        let mask=masks.get(image);
        if(!mask){
          const sample=document.createElement('canvas'), factor=Math.min(1,384/Math.max(image.naturalWidth,image.naturalHeight));
          sample.width=Math.max(1,Math.round(image.naturalWidth*factor));
          sample.height=Math.max(1,Math.round(image.naturalHeight*factor));
          const pixels=sample.getContext('2d',{willReadFrequently:true});
          pixels.drawImage(image,0,0,sample.width,sample.height);
          mask=pixels.getImageData(0,0,sample.width,sample.height);
          masks.set(image,mask);
        }
        const x=Math.floor(dx*mask.width), y=Math.floor(dy*mask.height);
        const rx=Math.min(8,Math.ceil(padding*mask.width/(b.w*w))), ry=Math.min(8,Math.ceil(padding*mask.height/(b.h*h)));
        for(let j=Math.max(0,y-ry); j<=Math.min(mask.height-1,y+ry); j++)
          for(let i=Math.max(0,x-rx); i<=Math.min(mask.width-1,x+rx); i++)
            if(mask.data[(j*mask.width+i)*4+3]>20) return part.id;
      }
      return null;
    }
    return {geometry,bounds,viewBounds:b=>b,project:(x,y)=>({x,y}),unproject:(x,y)=>({x,y}),hitLayer,set};
  }
  window.SBFlatEditor={mount};
})();
