(() => {
  'use strict';

  const ns='http://www.w3.org/2000/svg';
  const labelCm=value=>value.toLocaleString('pt-BR',{maximumFractionDigits:2})+' cm';
  let instance=0;
  function mount(svg,{side,garment,panel}) {
    const compact=matchMedia('(max-width:650px)').matches;
    const W=compact?960:1440, H=compact?1000:960;
    const pattern=window.SBFlatPatterns.get(garment,side);
    const panelW=pattern.right-pattern.left, panelH=pattern.hem-pattern.shoulder;
    const sx=panel.widthCm/panelW, sy=panel.lengthCm/panelH;
    const boundsOfPiece=pattern.bounds;
    const boardHeight=boundsOfPiece.bottom-boundsOfPiece.top;
    const scale=Math.min((W-(compact?152:200))/(2*boundsOfPiece.halfWidth*sx),(H-150)/(boardHeight*sy));
    const dx=sx*scale,dy=sy*scale,ox=W/2+10,oy=(H-boardHeight*dy)/2-13-boundsOfPiece.top*dy;
    const left=ox+pattern.left*dx,top=oy+pattern.shoulder*dy,w=panelW*dx,h=panelH*dy;
    const geometry={width:W,height:H,left,top,w,h,aspect:w/h};
    const clip='flat-face-'+(++instance);
    const transform='translate('+ox+' '+oy+') scale('+dx+' '+dy+')';
    const cache=new Map(),masks=new WeakMap();
    let current=[],request=0;
    const bounds=layer=>window.SBPackage.layerBounds(layer,geometry.aspect);
    function source(layer) {
      if(!cache.has(layer.src)) {
        const image=new Image();image.src=layer.src;
        cache.set(layer.src,image.decode().then(()=>image).catch(error=>{cache.delete(layer.src);throw error;}));
      }
      return cache.get(layer.src);
    }

    svg.setAttribute('viewBox','0 0 '+W+' '+H);
    svg.setAttribute('class','flat-drawing');
    svg.setAttribute('role','img');
    const xDim=Math.max(45,ox-boundsOfPiece.halfWidth*dx-39),yDim=Math.max(top+h,oy+boundsOfPiece.bottom*dy)+23;
    const gridLines=[];
    for(let n=5;n<panel.widthCm/2;n+=5) {
      const d=n*scale;
      for(const x of [left+w/2-d,left+w/2+d]) gridLines.push('M'+x+' '+top+'v'+h);
    }
    for(let n=5;n<panel.lengthCm;n+=5)gridLines.push('M'+left+' '+(top+n*scale)+'h'+w);
    svg.innerHTML=`<defs>
      <clipPath id="${clip}"><path transform="${transform}" d="${pattern.printable}"/></clipPath>
      <clipPath id="${clip}-outline"><path d="${pattern.outline}"/></clipPath>
      <filter id="${clip}-ink" color-interpolation-filters="sRGB"><feFlood flood-color="#ffffff"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs>
      <rect width="${W}" height="${H}" fill="#f7f7f3"/>
      <g class="flat-piece" transform="${transform}">
        <path d="${pattern.outline}" class="flat-shell"/><g clip-path="url(#${clip}-outline)">${pattern.art}</g>
      </g>
      <g clip-path="url(#${clip})">
        <g data-grid><path d="${gridLines.join(' ')}" class="flat-grid"/>
          <path d="M${left+w/2} ${top}v${h}" class="flat-axis"/></g>
        <g data-art></g>
      </g>
      <g class="flat-ruler">
        <path d="M${left} ${yDim}h${w}m0 -6v12M${left} ${yDim-6}v12 M${xDim} ${top}v${h}m-6 0h12M${xDim-6} ${top}h12"/>
        <text x="${left+w/2}" y="${yDim+29}">${labelCm(panel.widthCm)}</text>
        <text transform="translate(${xDim-11} ${top+h/2}) rotate(-90)">${labelCm(panel.lengthCm)}</text>
      </g>`;
    const gridGroup=svg.querySelector('[data-grid]'),arts=svg.querySelector('[data-art]');
    async function set({layers,grid,fabric,ink='original'}) {
      if (/^#[0-9a-f]{6}$/i.test(ink)) {
        svg.querySelector('feFlood').setAttribute('flood-color',ink);
        arts.setAttribute('filter','url(#'+clip+'-ink)');
      } else arts.removeAttribute('filter');
      svg.dataset.fabric=fabric || '';
      const ticket=++request;
      const images=await Promise.all(layers.map(source));
      if(ticket!==request)return;
      const used=new Set(layers.map(p=>p.src));
      for(const src of cache.keys())if(!used.has(src))cache.delete(src);
      current=layers.map((layer,i)=>({...layer,bitmap:images[i]}));
      gridGroup.setAttribute('display',grid?'inline':'none');
      const nodes=Array.from(arts.children);
      for(let i=0;i<layers.length;i++) {
        const layer=layers[i],b=bounds(layer);
        const image=nodes[i]||arts.appendChild(document.createElementNS(ns,'image'));
        if(image.getAttribute('href')!==layer.src)image.setAttribute('href',layer.src);
        image.setAttribute('x',left+b.x*w);image.setAttribute('y',top+b.y*h);
        image.setAttribute('width',b.w*w);image.setAttribute('height',b.h*h);
      }
      for(let i=layers.length;i<nodes.length;i++)nodes[i].remove();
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
