(() => {
  'use strict';

  const faces = {front:'Frente', back:'Costas', leftSleeve:'Manga esquerda', rightSleeve:'Manga direita'};
  const cuts = {short:'Camiseta de manga curta', long:'Camiseta de manga longa', jacket:'Casaco'};
  const utf8 = new TextEncoder();
  const number = (value, digits = 2) => Number(value.toFixed(digits)).toLocaleString('pt-BR');
  const cm = (value, digits = 2) => number(value, digits) + ' cm';
  const safe = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const slug = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'').slice(0,70) || 'arte';
  const pxPerCm = 300 / 2.54;
  const pngBytes = src => Uint8Array.from(atob(src.slice(src.indexOf(',')+1)), c => c.charCodeAt(0));
  const crcTable = Array.from({length:256}, (_, value) => {
    for (let i=0;i<8;i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });
  function crc(bytes) {
    let value = 0xffffffff;
    for (const b of bytes) value = crcTable[(value ^ b) & 255] ^ (value >>> 8);
    return (value ^ 0xffffffff) >>> 0;
  }
  // Store PNGs as-is: recompressing them in the ZIP barely changes the size.
  function zip(entries) {
    const parts = [], directory = [];
    let offset = 0, directorySize = 0;
    for (const [name,data] of entries) {
      const filename = utf8.encode(name);
      const length = data.length, checksum = crc(data);
      const local = new Uint8Array(30), l = new DataView(local.buffer);
      l.setUint32(0,0x04034b50,true); l.setUint16(4,20,true); l.setUint16(6,0x800,true);
      l.setUint32(14,checksum,true); l.setUint32(18,length,true); l.setUint32(22,length,true); l.setUint16(26,filename.length,true);
      const central = new Uint8Array(46), c = new DataView(central.buffer);
      c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x800,true);
      c.setUint32(16,checksum,true); c.setUint32(20,length,true); c.setUint32(24,length,true);
      c.setUint16(28,filename.length,true); c.setUint32(42,offset,true);
      parts.push(local,filename,data); directory.push(central,filename);
      offset += 30+filename.length+length; directorySize += 46+filename.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true); e.setUint16(8,entries.length,true); e.setUint16(10,entries.length,true);
    e.setUint32(12,directorySize,true); e.setUint32(16,offset,true);
    return new Blob([...parts,...directory,end],{type:'application/zip'});
  }
  function withPhysicalSize(bytes, xPixelsPerCm, yPixelsPerCm) {
    const data = new Uint8Array(21), d = new DataView(data.buffer);
    d.setUint32(0,9); data.set(utf8.encode('pHYs'),4);
    d.setUint32(8,Math.max(1, Math.round(xPixelsPerCm*100)));
    d.setUint32(12,Math.max(1, Math.round(yPixelsPerCm*100))); data[16]=1; d.setUint32(17,crc(data.subarray(4,17)));
    const chunks = [bytes.subarray(0,8)], view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    for (let off=8;off+12<=bytes.length;) {
      const size = view.getUint32(off), type = view.getUint32(off+4), next = off+size+12;
      if (next>bytes.length) throw Error('Uma das artes PNG está incompleta.');
      if (type!==0x70485973) chunks.push(bytes.subarray(off,next));
      if (type===0x49484452) chunks.push(data);
      off=next;
    }
    const result = new Uint8Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
    let at=0; for (const chunk of chunks) { result.set(chunk,at); at+=chunk.length; }
    return result;
  }
  function applications(pkg, side) {
    const images = new Map(pkg.images.map(image=>[image.id,image]));
    const membership = new Map();
    for (const group of pkg.groups?.[side] || []) for (const id of group.layerIds) membership.set(id,group);
    const signature = {id:Symbol(),name:'Assinatura inferior'};
    const entries = new Map();
    for (const [order,layer] of (pkg.sides[side] || []).entries()) {
      const im = images.get(layer.imageId);
      const {widthCm:w,heightCm:h,leftCm:x,topCm:y}=window.SBPackage.measureLayer(pkg,{...layer,aspect:im.width/im.height},side);
      const group=membership.get(layer.id) ?? (layer.fixedHem ? signature : null), id=group?.id??layer.id;
      if(!entries.has(id)) entries.set(id,{name:group?.name??layer.name, parts:[]});
      entries.get(id).parts.push({im,w,h,x,y,order,name:layer.name});
    }
    return [...entries.values()].map(item=>{
      const x=Math.min(...item.parts.map(p=>p.x)), y=Math.min(...item.parts.map(p=>p.y));
      const w=Math.max(...item.parts.map(p=>p.x+p.w))-x, h=Math.max(...item.parts.map(p=>p.y+p.h))-y;
      const rasterParts=item.parts.filter(p=>!p.im.svg || /<image[\s>]/i.test(p.im.svg));
      return {...item,x,y,w,h,ppi:Math.min(Infinity,...rasterParts.map(p=>2.54*p.im.width/p.w))};
    });
  }
  function raster(width,height) {
    const canvas=document.createElement('canvas'); canvas.width=Math.max(1,Math.round(width)); canvas.height=Math.max(1,Math.round(height)); return canvas;
  }
  async function draw(parts,cache,canvas,box,forPrint=false) {
    const ctx=canvas.getContext('2d');
    if (!ctx) throw Error('Não foi possível preparar a arte neste navegador.');
    for (const p of parts) {
      const outputW=p.w/box.w*canvas.width,outputH=p.h/box.h*canvas.height;
      let img;
      if(forPrint && p.im.svg){
        const svg=physicalSvg(p,[Math.max(1,Math.ceil(outputW)),Math.max(1,Math.ceil(outputH))]);
        if(svg){
          img=new Image();
          const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
          try { img.src=url;await img.decode(); } finally { URL.revokeObjectURL(url); }
        }
      }
      if(!img){
        if(!cache.has(p.im)) {
          const bitmap=new Image(); bitmap.src=p.im.src; cache.set(p.im,bitmap.decode().then(()=>bitmap));
        }
        img=await cache.get(p.im);
      }
      ctx.drawImage(img,(p.x-box.x)/box.w*canvas.width,(p.y-box.y)/box.h*canvas.height,outputW,outputH);
    }
  }
  async function pngFor(app,cache) {
    const first=app.parts[0];
    if (app.parts.length===1 && !first.im.svg) return withPhysicalSize(pngBytes(first.im.src),first.im.width/app.w,first.im.height/app.h);
    // Render vectors at output resolution. The sheet reports lower source resolution for raster elements separately.
    const resolution=Math.min(pxPerCm,8192/app.w,8192/app.h,Math.sqrt(20000000/(app.w*app.h)));
    const canvas=raster(app.w*resolution,app.h*resolution);
    await draw(app.parts,cache,canvas,app,true);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob) throw Error('Não foi possível gerar o PNG dessa aplicação.');
    const out=withPhysicalSize(new Uint8Array(await blob.arrayBuffer()),canvas.width/app.w,canvas.height/app.h);
    canvas.width=canvas.height=1;
    return out;
  }
  function physicalSvg(part,pixels) {
    const doc=new DOMParser().parseFromString(part.im.svg,'image/svg+xml'), svg=doc.documentElement;
    if(svg.localName!=='svg' || doc.querySelector('parsererror')) return null;
    if(!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox','0 0 '+part.im.width+' '+part.im.height);
    svg.setAttribute('width',pixels?String(pixels[0]):(part.w*10).toFixed(3)+'mm');
    svg.setAttribute('height',pixels?String(pixels[1]):(part.h*10).toFixed(3)+'mm');
    return utf8.encode(new XMLSerializer().serializeToString(svg));
  }
  function diagram(side,panel,apps,cut) {
    const w=panel.widthCm,h=panel.lengthCm,pattern=window.SBFlatPatterns.get(cut,side);
    const sx=w/(pattern.right-pattern.left),sy=h/(pattern.hem-pattern.shoulder);
    const transform='scale('+sx+' '+sy+') translate('+(-pattern.left)+' '+(-pattern.shoulder)+')';
    const margin=2,extent=pattern.bounds;
    const viewport=[(-extent.halfWidth-pattern.left)*sx-margin,(extent.top-pattern.shoulder)*sy-margin,
      2*extent.halfWidth*sx+2*margin,(extent.bottom-extent.top)*sy+2*margin];
    const parts=apps.flatMap(app=>app.parts).sort((a,b)=>a.order-b.order).map(p=>'<image x="'+p.x+'" y="'+p.y+'" width="'+p.w+'" height="'+p.h+'" href="'+p.thumb+'"/>').join('');
    return '<svg role="img" aria-label="'+faces[side]+' com aplicações" viewBox="'+viewport.join(' ')+'">'+
      '<defs><clipPath id="painel-'+side+'"><path d="'+pattern.printable+'" transform="'+transform+'"/></clipPath></defs>'+
      '<path d="'+pattern.outline+'" transform="'+transform+'" fill="#abb8bc" stroke="#485b69" vector-effect="non-scaling-stroke"/>'+
      '<g clip-path="url(#painel-'+side+')"><path d="M'+w*.5+' 0v'+h+'" stroke="#f5f7f6" stroke-dasharray="1 1" stroke-width=".22"/>'+parts+'</g></svg>';
  }
  function locationDescription(app,panel,digits) {
    const delta=app.x+app.w/2-panel.widthCm/2;
    return Number(Math.abs(delta).toFixed(digits))===0 ? 'No eixo central' : cm(Math.abs(delta),digits)+(delta>0?' à direita':' à esquerda')+' do eixo, na vista';
  }
  async function build(pkg) {
    if(pkg.version!==2) throw Error('Confirme as medidas da peça no editor 2D antes de exportar para a estampadora.');
    const ref=window.SBPackage.referenceFor(pkg), files=[], cache=new Map(), thumbs=new Map(), sheets=[];
    for (const side of Object.keys(faces)) {
      const apps=applications(pkg,side);
      if(!apps.length) continue;
      const panel=window.SBPackage.panelFor(pkg,side), rows=[];
      for(const [index,app] of apps.entries()){
        const stem=slug(faces[side])+'-'+(index+1)+'-'+slug(app.name);
        const png=await pngFor(app,cache);
        files.push([stem+'.png',png]);
        for(const [partIndex,p] of app.parts.entries()){
          if(p.im.svg){
            const svg=physicalSvg(p);
            if(svg) files.push([app.parts.length===1?stem+'.svg':stem+'-elemento-'+(partIndex+1)+'.svg',svg]);
          }
          if(!thumbs.has(p.im)){
            const factor=Math.min(1,256/Math.max(p.im.width,p.im.height));
            const small=raster(p.im.width*factor,p.im.height*factor);
            await draw([p],cache,small,p); thumbs.set(p.im,small.toDataURL('image/png'));
          }
          p.thumb=thumbs.get(p.im);
        }
        const outside=app.x<-.005||app.y<-.005||app.x+app.w>panel.widthCm+.005||app.y+app.h>panel.lengthCm+.005;
        const pngView=new DataView(png.buffer,png.byteOffset,png.byteLength);
        const resolution=Math.min(app.ppi,2.54*pngView.getUint32(16)/app.w,2.54*pngView.getUint32(20)/app.h);
        const sizes = box => number(box.w,3)+' × '+cm(box.h,3);
        const position = box => locationDescription(box,panel,3)+'<br>Centro a '+cm(box.y+box.h/2,3)+' e topo a '+cm(box.y,3)+' da linha de referência';
        rows.push('<tr><th scope="row">'+safe(app.name)+'<small>'+safe(stem)+'.png</small></th><td>'+sizes(app)+'</td><td>'+position(app)+(outside?'<small>Conferir limite da peça</small>':'')+'</td><td>'+Math.round(resolution)+' ppi'+(resolution<299.5?'<small>Conferir nitidez no tamanho final</small>':'')+'</td></tr>');
        if(app.parts.length>1) app.parts.forEach((part,i)=>{
          const file=part.im.svg?safe(stem)+'-elemento-'+(i+1)+'.svg':'No PNG do conjunto';
          rows.push('<tr><td>↳ '+safe(part.name)+'<small>'+file+'</small></td><td>'+sizes(part)+'</td><td>'+position(part)+'</td><td>Parte do conjunto</td></tr>');
        });
      }
      const sleeve=side.endsWith('Sleeve');
      sheets.push('<section><h2>'+faces[side]+'</h2><p>'+ (sleeve?'Manga de quem veste. Linha de referência no alto do painel externo da manga.':'Vista de quem olha a peça aberta. Linha de referência na altura do ponto mais alto do ombro.')+' Painel de '+number(panel.widthCm)+' × '+cm(panel.lengthCm)+'.</p>'+diagram(side,panel,apps,ref.garment)+'<table><thead><tr><th>Aplicação</th><th>Largura × altura</th><th>Posição</th><th>PNG</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></section>');
    }
    if(!sheets.length) throw Error('Adicione uma arte para preparar o kit.');
    const sheet = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ficha de aplicação · ${safe(pkg.name)}</title>
<style>
  body{max-width:900px;margin:32px auto;padding:0 20px;color:#17262d;font:15px/1.5 system-ui,sans-serif}
  h1,h2{line-height:1.2} h2{margin-bottom:0}
  section{border-top:1px solid #ccd4d7;margin-top:24px}
  svg{display:block;width:100%;height:230px}
  table{border-collapse:collapse;width:100%;font-size:14px}
  th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid #ccd4d7}
  small{display:block;font-size:.82em;color:#535f64;overflow-wrap:anywhere}
  button{padding:8px 16px;font:inherit}
  @page{size:A4;margin:14mm}
  @media print{button{display:none}body{margin:0;padding:0}section+section{break-before:page}tr,svg{break-inside:avoid}}
</style></head><body>
<h1>${safe(pkg.name)}</h1>
<p>Ficha de aplicação DTF · ${cuts[ref.garment]||cuts.short} · M ${number(ref.widthCm)} × ${cm(ref.lengthCm)} · ${ref.measured?'Medidas informadas da peça.':'Medidas de referência. Conferir na peça pronta.'}</p>
<p>Conserve o tamanho de cada aplicação do P ao GG. Meça a peça estendida. A distância horizontal parte do eixo central do painel até o centro da arte. As distâncias verticais partem da linha de referência até o centro e o topo da arte. Confira as dimensões em centímetros ao importar os arquivos.</p>
<button onclick="window.print()">Imprimir ou salvar em PDF</button>
${sheets.join('\n')}
</body></html>`;
    files.unshift(['Ficha-de-aplicacao.html',utf8.encode(sheet)]);
    return zip(files);
  }
  async function download(pkg) {
    const blob=await build(pkg), url=URL.createObjectURL(blob), a=document.createElement('a');
    a.download=slug(pkg.name)+'-DTF.zip'; a.href=url; document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  window.SBProduction={download,build};
})();
