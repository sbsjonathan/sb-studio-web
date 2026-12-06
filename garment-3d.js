/* Physical print coordinates are shared with the flat editor.
 * Mesh sources, licenses and adaptations: assets/garment-3d/CREDITOS.txt. */
(() => {
  'use strict';
  const assetRoot = new URL('assets/garment-3d/', document.currentScript.src);
  const faces = ['front', 'back', 'leftSleeve', 'rightSleeve'];
  const labels = {front:'Frente', back:'Costas', leftSleeve:'Manga esquerda', rightSleeve:'Manga direita'};
  const angles = {front:0, back:Math.PI, leftSleeve:Math.PI / 2, rightSleeve:-Math.PI / 2};
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const colors = {black:[34,35,37], blue:[37,77,151], red:[166,40,49]};
  const models = {
    short: {source:'crew-neck.js', detail:'cotton-weave.webp', factory:'makeSBReferenceMesh'},
    long: {source:'long-sleeve.js', detail:'long-weave.webp', factory:'makeSBLongMesh'},
    jacket: {source:'hoodie.js', factory:'makeSBHoodieMesh'}
  };
  const geometries = new Map();

  function loadMesh(type) {
    if (geometries.has(type)) return geometries.get(type);
    const model=models[type];
    const geometry = new Promise((resolve, reject) => {
      const build = () => resolve(prepareMesh(window[model.factory](),type));
      if (window[model.factory]) { build(); return; }
      const script = document.createElement('script');
      script.src = new URL(model.source, assetRoot).href;
      script.onload = () => { try { build(); } catch (error) { reject(error); } };
      script.onerror = () => reject(new Error('A malha da camiseta não carregou.'));
      document.head.appendChild(script);
    }).catch(error => { geometries.delete(type); throw error; });
    geometries.set(type,geometry);
    return geometry;
  }

  // The physical body panel wraps from one side seam to the other. An arc-length
  // lookup keeps motifs on the chest from widening as the fabric turns away.
  const arc = [0];
  for (let i=1; i<=128; i++) {
    const angle = (i-.5) * Math.PI / 256;
    arc.push(arc[i-1] + Math.hypot(.55*Math.cos(angle), .405*Math.sin(angle)));
  }
  function bodyUV(x, y, depth, back) {
    const angle = Math.atan2(back ? -x : x, (back ? -depth : depth) * .55/.405);
    const index = Math.min(128, Math.abs(angle) * 256 / Math.PI);
    const i = Math.floor(index);
    const distance = arc[i] + ((arc[Math.min(128,i+1)] - arc[i]) * (index-i));
    return [.5 + Math.sign(angle) * .5 * distance / arc[128], (.956-y)/1.93];
  }
  function sleeveUV(x, y, z, left) {
    // Local axes follow the shoulder-to-cuff slope; screen right points toward
    // the back on the wearer's left sleeve and toward the front on the right.
    const side = left ? 1 : -1;
    const dx = side*x-.81, dy = y-.475;
    const radius = dx*.923 + dy*.385 + .177;
    const angle = Math.atan2(-side*(z+.125)/.19, radius/.177);
    return [.5+angle/Math.PI, .5-(-dx*.385+dy*.923)/.575];
  }
  function longSleeveUV(x,y,z,left) {
    const side=left?1:-1;
    // Follow the actual sleeve's centre line from the shoulder seam to the cuff.
    const along=clamp((.78-y)/1.75,0,1), radius=.19-.072*along;
    const axisX=.675-.23*y, axisZ=-.105+.20*clamp(-y,0,1);
    const angle=Math.atan2(-side*(z-axisZ)/radius,(side*x-axisX)/(radius*.94));
    return [.5+angle/Math.PI,(.78-y)/1.75];
  }
  function prepareMesh(mesh,type) {
    const {positions, normals, uvs, ambient, indices} = mesh;
    const stride = 12;
    const vertices = new Float32Array(indices.length*stride);
    for (let t=0; t<indices.length; t+=3) {
      let x=0, y=0, z=0, nx=0, ny=0, nz=0;
      for (let j=0; j<3; j++) {
        const p=3*indices[t+j];
        x+=positions[p]/3; y+=positions[p+1]/3; z+=positions[p+2]/3;
        nx+=normals[p]/3; ny+=normals[p+1]/3; nz+=normals[p+2]/3;
      }
      const long=type==='long';
      const centerDepth = h => long ? .01-.12*clamp((h+.15)/1.05,0,1) : -.022-.12*clamp((h+.65)/1.55,0,1);
      const depth = z-centerDepth(y);
      const sleeve = long ? Math.abs(x)>.50+.073*clamp((.25-y)/.9,0,1)+.035*clamp(y/.55,0,1) :
        y>.022 && Math.abs(x)>.541+.084*clamp((y-.10)/.65,0,1);
      const back = depth<0, left=x>=0;
      let region = sleeve ? (left?2:3) : (back?1:0);
      if (sleeve) {
        if ((left?nx:-nx)*.923+ny*(long?.215:.385) < -.05 || ny<-.72) region=-1;
      } else if (x*nx + depth*nz<.025 || (y>.79 && Math.abs(x)<.26 && ny>.36)) region=-1;
      const clo=type==='jacket';
      if (clo) {
        // The production pattern has separate pieces for the hood, cords, ribbing,
        // front pocket and each sleeve. Only outward printable panels sample art.
        const piece=mesh.groups[indices[t]];
        region = piece<=3 ? piece : piece===8 ? (z<-.023?1:0) :
          piece===5 ? -2 : piece===6 ? -4 : piece===7 ? -3 : -1;
        if (piece===2 || piece===3) {
          const us=[0,1,2].map(j=>uvs[2*indices[t+j]]);
          if(Math.max(...us)-Math.min(...us)>1) region=-1; // inside seam of circular sleeve
        }
      }
      for (let j=0; j<3; j++) {
        const index=indices[t+j], p=index*3, q=index*2, out=(t+j)*stride;
        const px=positions[p], py=positions[p+1], pz=positions[p+2];
        const uv=clo ? [uvs[q],uvs[q+1]] : sleeve ? (long?longSleeveUV:sleeveUV)(px,py,pz,left) : bodyUV(px,py,pz-centerDepth(py),back);
        vertices.set([px,py,pz, normals[p],normals[p+1],normals[p+2], ambient[index]/255,
          uvs[q],uvs[q+1], uv[0],uv[1],region],out);
      }
    }
    return vertices;
  }

  const vert = `
    attribute vec3 aPos,aNormal,aPanel;
    attribute float aAmbient;
    attribute vec2 aUV;
    uniform vec3 uRight,uUp,uEye;
    uniform vec2 uScale;
    uniform float uBodyWidth;
    varying vec3 vPos,vNormal,vPanel;
    varying float vAmbient;
    varying vec2 vUV;
    void main() {
      vec3 size=vec3(uBodyWidth,1.,uBodyWidth)/max(1.,uBodyWidth);
      vPos=aPos*size; vNormal=aNormal/size;
      vAmbient=aAmbient;vUV=aUV;vPanel=aPanel;
      float depth=5.6-dot(vPos,uEye);
      gl_Position=vec4(vec2(dot(vPos,uRight),dot(vPos,uUp))*uScale*5.6,depth*.8-4.8,depth);
    }`;
  const frag = `
    precision highp float;
    varying vec3 vPos,vNormal,vPanel;
    varying float vAmbient;
    varying vec2 vUV;
    uniform vec3 uRight,uUp,uEye,uColor;
    uniform float uPoly,uBorder;
    uniform sampler2D uArt,uWeave,uKnit;
    void main() {
      vec3 N=normalize(vNormal), V=normalize(5.6*uEye-vPos);
      vec3 key=normalize(-.63*uRight+.78*uUp+.85*uEye);
      vec3 fill=normalize(.74*uRight+.29*uUp-.36*uEye);
      float k=max(dot(N,key),0.), f=max(dot(N,fill),0.), sky=clamp(N.y*.5+.5,0.,1.);
      float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
      vec3 weights=pow(abs(N),vec3(4.)); weights/=max(.0001,weights.x+weights.y+weights.z);
      float grain=dot(weights,vec3(texture2D(uKnit,vPos.zy*7.).r,texture2D(uKnit,vPos.xz*7.).r,texture2D(uKnit,vPos.xy*7.).r))-.5;
      float seams=texture2D(uWeave,vUV).r-.5;
      float lighting=(.48+.58*k+.15*f+.13*sky)*vAmbient;
      float spec=pow(max(dot(N,normalize(key+V)),0.),mix(12.,24.,uPoly));
      float colorLight=max(uColor.r,max(uColor.g,uColor.b));
      vec3 fabric=uColor*lighting*(1.+.32*seams)*(1.+mix(.17,.06,uPoly)*grain);
      fabric+=mix(vec3(.026,.034,.042),uColor*.12+.012,uPoly)*rim*(.25+.75*sky);
      fabric+=mix(vec3(.016),uColor*.21+vec3(.025*colorLight),uPoly)*spec*vAmbient;
      if(vPanel.z < -3.5) fabric*=.87;
      else if(vPanel.z < -2.5) fabric=vec3(.34,.285,.20)*lighting+vec3(.16)*spec;
      else if(vPanel.z < -1.5) fabric=vec3(.16,.155,.145)*lighting;
      vec4 art=vec4(0.);
      if(vPanel.z>=0. && all(greaterThanEqual(vPanel.xy,vec2(0.))) && all(lessThanEqual(vPanel.xy,vec2(1.)))) {
        float region=floor(vPanel.z+.5);
        vec2 offset=vec2(mod(region,2.),floor(region/2.));
        art=texture2D(uArt,(offset+clamp(vPanel.xy,uBorder,1.-uBorder))*.5);
      }
      vec3 printed=art.rgb*(.74+.22*k+.05*sky)*(.72+.28*vAmbient)*(1.+.04*grain);
      gl_FragColor=vec4(mix(fabric,printed,art.a),1.);
    }`;

  function knit() {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(128,128);
    let seed=9731401;
    for(let y=0; y<128; y++) for(let x=0; x<128; x++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const loop=Math.sin(2*Math.PI*(x/8+.2*Math.cos(2*Math.PI*y/8)));
      const value=128+20*loop+14*Math.sin(2*Math.PI*y/4+.7*loop)+50*(seed/4294967296-.5);
      const i=(128*y+x)*4;
      image.data[i]=image.data[i+1]=image.data[i+2]=value; image.data[i+3]=255;
    }
    ctx.putImageData(image,0,0); return canvas;
  }
  function loadImage(src) {
    return new Promise((resolve,reject) => {
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(new Error('Não foi possível carregar uma imagem da camiseta.'));
      image.src=src;
    });
  }
  function graphics(canvas,gl,vertices) {
    function compile(kind, source) {
      const shader=gl.createShader(kind); gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const program=gl.createProgram();
    const shaders=[compile(gl.VERTEX_SHADER,vert),compile(gl.FRAGMENT_SHADER,frag)];
    shaders.forEach(shader=>gl.attachShader(program,shader)); gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    shaders.forEach(shader=>gl.deleteShader(shader)); gl.useProgram(program);
    const buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    function attr(name,size,offset) {
      const id=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id,size,gl.FLOAT,false,48,offset*4);
    }
    attr('aPos',3,0);attr('aNormal',3,3);attr('aAmbient',1,6);attr('aUV',2,7);attr('aPanel',3,9);
    const uniforms={};
    for(const name of ['Right','Up','Eye','Scale','BodyWidth','Color','Poly','Border','Art','Weave','Knit'])
      uniforms[name]=gl.getUniformLocation(program,'u'+name);
    const textures=['Art','Weave','Knit'].map((key,unit)=>{
      gl.uniform1i(uniforms[key],unit); return gl.createTexture();
    });
    function upload(unit, source, repeat=false) {
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,textures[unit]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      const wrap=repeat?gl.REPEAT:gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
    }
    const empty=document.createElement('canvas');empty.width=empty.height=1;
    upload(0,empty);
    const ctx=empty.getContext('2d');ctx.fillStyle='#808080';ctx.fillRect(0,0,1,1);
    upload(1,empty);upload(2,knit(),true);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    const atlasSize=Math.min(2048,2**Math.floor(Math.log2(gl.getParameter(gl.MAX_TEXTURE_SIZE))));
    gl.uniform1f(uniforms.Border,1/atlasSize);
    return {
      atlasSize, upload,
      draw(state,color,bodyWidth,poly) {
        const aspect=canvas.width/canvas.height;
        const scale=.84*Math.min(1,aspect/(.98*Math.min(1,bodyWidth)))*state.zoom;
        const sy=Math.sin(state.yaw),cy=Math.cos(state.yaw),sp=Math.sin(state.pitch),cp=Math.cos(state.pitch);
        gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform3f(uniforms.Right,cy,0,-sy);gl.uniform3f(uniforms.Up,-sy*sp,cp,-cy*sp);
        gl.uniform3f(uniforms.Eye,sy*cp,sp,cy*cp);gl.uniform2f(uniforms.Scale,scale/aspect,scale);
        gl.uniform1f(uniforms.BodyWidth,bodyWidth); gl.uniform1f(uniforms.Poly,poly?1:0);
        gl.uniform3fv(uniforms.Color,color);gl.drawArrays(gl.TRIANGLES,0,vertices.length/12);
      },
      destroy() { textures.forEach(texture=>gl.deleteTexture(texture));gl.deleteBuffer(buffer);gl.deleteProgram(program); }
    };
  }

  function sceneFrom(options) {
    const pkg=options.pkg;
    const ref=options.reference || (pkg && window.SBPackage?.referenceFor?.(pkg)) || {};
    const width=Number(ref.widthCm)||52, length=Number(ref.lengthCm)||72;
    const sleeveWidth=Number(ref.sleeveWidthCm)||18, sleeveLength=Number(ref.sleeveLengthCm)||(options.garment==='long'||options.garment==='jacket'?60:20);
    const layers = faces.map((face,i)=>{
      const byFace=options.layers || options.layersBySide;
      let items=byFace?.[face];
      if (!items && pkg?.sides?.[face]) items=SBPackage.getLayers(pkg,options.model||'reference',face,options.garment||'short');
      return (items||[]).filter(layer=>layer.src).map(layer=>({
        src:layer.src, x:layer.x??.5, y:layer.y??.4, w:layer.w??.32, h:layer.h,
        aspect:layer.aspect, panelAspect:layer.panelAspect || (i<2?width/length:sleeveWidth/sleeveLength)
      }));
    });
    const color=options.color || options.fabric || 'blue', poly=options.material==='polyester' && (!options.garment || options.garment==='short');
    const hex = typeof color==='string' && /^#[a-f0-9]{6}$/i.test(color);
    let rgb = hex ? [1,3,5].map(i=>parseInt(color.slice(i,i+2),16)) : colors[color] || colors.blue;
    if (poly) {
      if (color==='black') rgb=[21,22,24];
      else {
        const gray=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
        rgb=rgb.map(n=>clamp(gray+(n-gray)*1.12,0,255));
      }
    }
    const grid = options.grid ? [width,length,sleeveWidth,sleeveLength] : null;
    return {layers,grid,ink:options.ink || 'original',color:rgb.map(n=>n/255),poly,bodyWidth:(width/length)/(52/72)};
  }
  function sameArt(a,b) {
    if(!a || a.ink!==b.ink || String(a.grid)!==String(b.grid)) return false;
    return a.layers.every((list,face)=>list.length===b.layers[face].length && list.every((layer,index)=>{
      const other=b.layers[face][index];
      return layer.src===other.src && layer.x===other.x && layer.y===other.y && layer.w===other.w &&
        layer.h===other.h && layer.aspect===other.aspect && layer.panelAspect===other.panelAspect;
    }));
  }
  async function artAtlas(scene,size,cache) {
    const sourceFor=src=>window.PRINT_LOCAL_SOURCES?.[src] || window.PRINT_DATA?.[src] || src;
    const used=new Set(scene.layers.flat().map(layer=>layer.src));
    for (const src of cache.keys()) if (!used.has(src)) cache.delete(src);
    const images=new Map();
    await Promise.all(Array.from(used,async src=>{
      const promise=cache.get(src)||loadImage(sourceFor(src));
      cache.set(src,promise);
      try { images.set(src,await promise); }
      catch(error) { if(cache.get(src)===promise) cache.delete(src); throw error; }
    }));
    const atlas=document.createElement('canvas'); atlas.width=atlas.height=size;
    const ctx=atlas.getContext('2d'), tile=size/2;
    ctx.imageSmoothingQuality='high';
    scene.layers.forEach((list,index)=>{
      ctx.save(); ctx.translate((index%2)*tile,Math.floor(index/2)*tile);
      ctx.beginPath();ctx.rect(0,0,tile,tile);ctx.clip();
      for (const layer of list) {
        const image=images.get(layer.src);
        const aspect=layer.aspect || image.naturalWidth/image.naturalHeight;
        const w=tile*layer.w, h=tile*(layer.h || layer.w*layer.panelAspect/aspect);
        ctx.drawImage(image,layer.x*tile-w/2,layer.y*tile-h/2,w,h);
      }
      ctx.restore();
    });
    if (/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(scene.ink)) {
      ctx.globalCompositeOperation='source-in';ctx.fillStyle=scene.ink;ctx.fillRect(0,0,size,size);
    }
    if(scene.grid) {
      ctx.globalCompositeOperation='destination-over';
      for(let face=0; face<faces.length; face++) {
        const start=face<2?0:2, width=scene.grid[start], length=scene.grid[start+1];
        ctx.save();ctx.translate((face%2)*tile,Math.floor(face/2)*tile);
        ctx.beginPath();ctx.rect(0,0,tile,tile);ctx.clip();
        ctx.lineWidth=tile/320;ctx.strokeStyle='rgba(245,247,237,.56)';ctx.beginPath();
        for(let cm=5; cm<width/2; cm+=5) {
          const offset=tile*cm/width;
          for(const x of [tile/2-offset,tile/2+offset]) {ctx.moveTo(x,0);ctx.lineTo(x,tile);}
        }
        for(let cm=5; cm<length; cm+=5) {
          const y=tile*cm/length;ctx.moveTo(0,y);ctx.lineTo(tile,y);
        }
        ctx.stroke();ctx.setLineDash([tile/80,tile/120]);ctx.strokeStyle='#fcf6da';ctx.beginPath();
        ctx.moveTo(tile/2,0);ctx.lineTo(tile/2,tile);ctx.stroke();ctx.restore();
      }
    }
    return atlas;
  }

  function mount(container,{onFallback}={}) {
    const pane=document.createElement('section');pane.className='sb-garment-view';
    pane.setAttribute('aria-label','Camiseta de referência em 3D');
    pane.innerHTML=`<div class="sb-garment-stage">
      <canvas tabindex="0" aria-label="Camiseta em 3D. Arraste ou use as setas para girar, mais e menos para aproximar."></canvas>
      <div class="sb-garment-message" hidden><span role="status"></span><button type="button" data-fallback>Ver em 2D</button></div>
    </div>
    <div class="sb-garment-tools"><div class="sb-garment-angles" role="group" aria-label="Ângulo da camiseta"></div>
    <div class="sb-garment-zoom" role="group" aria-label="Zoom"><button type="button" data-factor="0.8333333" aria-label="Afastar">−</button>
    <output aria-label="Aproximação">100%</output><button type="button" data-factor="1.2" aria-label="Aproximar">+</button>
    <button type="button" data-reset>Reenquadrar</button></div></div>`;
    container.appendChild(pane);
    const credits=document.createElement('a');
    credits.className='sb-garment-credit';credits.textContent='Créditos do modelo';
    credits.href=new URL('CREDITOS.txt',assetRoot).href;credits.target='_blank';credits.rel='noopener';
    credits.hidden=true;pane.querySelector('.sb-garment-tools').appendChild(credits);
    const canvas=pane.querySelector('canvas'), message=pane.querySelector('.sb-garment-message');
    const controls=pane.querySelector('.sb-garment-tools'), readout=pane.querySelector('output');
    const angleGroup=pane.querySelector('.sb-garment-angles');
    const buttons=faces.map(face=>{
      const btn=document.createElement('button');btn.type='button';btn.dataset.face=face;
      btn.textContent=labels[face];btn.setAttribute('aria-pressed','false');angleGroup.appendChild(btn);return btn;
    });
    const state={yaw:.15,pitch:.035,zoom:1,face:'front'};
    const cache=new Map(), pointers=new Map(), removers=[];
    let gpu, gl, activeModel, destroyed=false, frame=0, revision=0, renderVersion=0, lastSide, scene, uploadedScene;
    let pending=Promise.resolve(), weavePending=Promise.resolve();
    const listen=(el,name,callback,options)=>{
      el.addEventListener(name,callback,options);removers.push(()=>el.removeEventListener(name,callback,options));
    };
    function notice(text,allowFallback=true) {
      message.hidden=!text;
      message.querySelector('span').textContent=text;
      message.querySelector('button').hidden=!allowFallback || !onFallback;
      controls.hidden=Boolean(text);
    }
    function draw() {
      frame=0;
      if(!gpu || !scene || destroyed) return;
      const box=canvas.getBoundingClientRect();
      if(box.width<1 || box.height<1) return;
      const ratio=Math.min(window.devicePixelRatio||1,2,1800/Math.max(box.width,box.height));
      const width=Math.max(1,Math.round(box.width*ratio)), height=Math.max(1,Math.round(box.height*ratio));
      if(canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
      gpu.draw(state,scene.color,scene.bodyWidth,scene.poly);
    }
    function queue() {
      if(!frame&&!destroyed) frame=requestAnimationFrame(draw);
    }
    function selection() {
      buttons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.face===state.face)));
      readout.textContent=Math.round(state.zoom*100)+'%'; queue();
    }
    function setView(key) {
      const face=({left:'leftSleeve',right:'rightSleeve',side:'leftSleeve'})[key]||key;
      if(!Object.hasOwn(angles,face)) return;
      Object.assign(state,{yaw:angles[face],pitch:.025,face});selection();
    }
    function zoomBy(value) {
      if(value>0 && Number.isFinite(value)) state.zoom=clamp(state.zoom*value,.65,3);
      selection();
    }
    function turn(dx,dy) {
      state.yaw+=dx;state.pitch=clamp(state.pitch+dy,-1.2,1.2);state.face='free';selection();
    }
    function reset() {state.zoom=1;setView('front');}
    function initialize(type,geometry) {
      gpu?.destroy();
      gpu=graphics(canvas,gl,geometry);
      const target=gpu;activeModel=type;uploadedScene=null;
      credits.hidden=type!=='jacket';
      const name={short:'Camiseta de manga curta',long:'Camiseta de manga longa',jacket:'Moletom com capuz'}[type];
      pane.setAttribute('aria-label',name+' de referência em 3D');
      canvas.setAttribute('aria-label',name+' em 3D. Arraste ou use as setas para girar, mais e menos para aproximar.');
      const detail=models[type].detail;
      weavePending=detail ? loadImage(new URL(detail,assetRoot).href).then(image=>{
        if(destroyed || target!==gpu) return;
        const swatch=document.createElement('canvas');swatch.width=swatch.height=Math.min(2048,gpu.atlasSize);
        swatch.getContext('2d').drawImage(image,0,0,swatch.width,swatch.height);
        gpu.upload(1,swatch);queue();
      }).catch(()=>{}) : Promise.resolve(); // Cloth geometry and knit are independent of a baked detail atlas.
      queue();
    }
    async function update(options={}) {
      const version=++revision;
      const type=options.garment || 'short';
      if(!Object.hasOwn(models,type)) {
        notice('Esta peça está disponível na visualização 2D.');
        return false;
      }
      if(destroyed) return false;
      try {
        scene=sceneFrom(options);
        if(options.side && options.side!==lastSide) {lastSide=options.side;setView(lastSide);}
        if(!gpu || type!==activeModel) notice('Carregando a peça em 3D…',false);
        gl=gl || canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
        if(!gl || gl.isContextLost()) throw new Error('O 3D está indisponível neste navegador. A edição continua em 2D.');
        const geometry=await loadMesh(type);
        if(destroyed || version!==revision) return false;
        if(!gpu || type!==activeModel) initialize(type,geometry);
        if(!sameArt(uploadedScene,scene)) {
          const next=scene, atlas=await artAtlas(next,gpu.atlasSize,cache);
          if(destroyed || version!==revision) return false;
          gpu.upload(0,atlas);uploadedScene=next;
        }
        renderVersion=version;notice('');selection();
        return true;
      } catch(error) {
        if(!destroyed && version===revision) notice(error.message || 'A prévia 3D não carregou. Abra a vista 2D.');
        return false;
      }
    }
    async function exportBlob() {
      // An edit or a texture can still be loading when the Export button is pressed.
      let waiting;
      do {waiting=pending;await waiting;await weavePending;} while(waiting!==pending);
      if(!gpu || destroyed || renderVersion!==revision || !message.hidden) throw new Error('A prévia 3D ainda não está disponível.');
      const credit=activeModel==='jacket';
      draw();
      const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;
      const ctx=out.getContext('2d'), bg=ctx.createRadialGradient(out.width*.4,out.height*.28,1,out.width*.49,out.height*.5,out.width*.86);
      bg.addColorStop(0,'#f0eee8');bg.addColorStop(1,'#cbc8be');ctx.fillStyle=bg;ctx.fillRect(0,0,out.width,out.height);
      ctx.drawImage(canvas,0,0);
      const result=await new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject(Error('Não foi possível exportar a prévia.')),'image/png'));
      return credit ? creditHoodiePNG(result) : result;
    }
    listen(pane,'click',event=>{
      const btn=event.target.closest('button');if(!btn)return;
      if(btn.hasAttribute('data-fallback')) onFallback?.();
      else if(btn.dataset.face) setView(btn.dataset.face);
      else if(btn.dataset.factor) zoomBy(Number(btn.dataset.factor));
      else if(btn.hasAttribute('data-reset'))reset();
    });
    listen(canvas,'pointerdown',event=>{
      if(event.button!==0)return;
      canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId,[event.clientX,event.clientY]);
    });
    listen(canvas,'pointermove',event=>{
      const previous=pointers.get(event.pointerId);if(!previous)return;
      const other=[...pointers].find(([id])=>id!==event.pointerId)?.[1];
      if(other) {
        const distance=Math.hypot(previous[0]-other[0],previous[1]-other[1]);
        if(distance>3) zoomBy(Math.hypot(event.clientX-other[0],event.clientY-other[1])/distance);
      } else {
        const speed=2*Math.PI/Math.max(340,canvas.clientWidth);
        turn(-(event.clientX-previous[0])*speed,(event.clientY-previous[1])*speed*.68);
      }
      pointers.set(event.pointerId,[event.clientX,event.clientY]);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']) listen(canvas,name,event=>pointers.delete(event.pointerId));
    listen(canvas,'wheel',event=>{
      event.preventDefault();const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1;
      zoomBy(Math.exp(-clamp(event.deltaY*unit,-200,200)*.00155));
    },{passive:false});
    listen(canvas,'keydown',event=>{
      const actions={ArrowLeft:()=>turn(-.14,0),ArrowRight:()=>turn(.14,0),ArrowUp:()=>turn(0,.1),ArrowDown:()=>turn(0,-.1),
        '+':()=>zoomBy(1.15),'=':()=>zoomBy(1.15),'-':()=>zoomBy(1/1.15),Home:reset};
      if(!actions[event.key])return;event.preventDefault();event.stopPropagation();actions[event.key]();
    });
    listen(canvas,'webglcontextlost',event=>{
      event.preventDefault();gpu=null;activeModel=null;uploadedScene=null;++revision;
      notice('O navegador interrompeu a visualização 3D. Você pode continuar em 2D.');
    });
    const resize=new ResizeObserver(queue);resize.observe(canvas);selection();
    return {
      update(options) {pending=update(options);return pending;},
      setView,zoomBy,reset,exportBlob,
      destroy() {
        destroyed=true;++revision;cancelAnimationFrame(frame);resize.disconnect();
        removers.forEach(remove=>remove());cache.clear();gpu?.destroy();
        gl?.getExtension('WEBGL_lose_context')?.loseContext();pane.remove();
      }
    };
  }
  // Preserve the author's attribution when the rendered garment leaves the app.
  // PNG tEXt metadata keeps the image itself clear for the print shop.
  function creditHoodiePNG(blob) {
    const fields={
      Author:'Hoodie by Virtual Pandora',
      Source:'https://sketchfab.com/3d-models/hoodie-97611a53e3b846f69e0655b210f72b2f',
      Copyright:'3D model CC BY 4.0: https://creativecommons.org/licenses/by/4.0/',
      Description:'Model optimized, unbranded, recolored and remapped for Mockup SB. The attribution applies to the 3D garment.'
    };
    const chunks=Object.entries(fields).map(([name,value])=>{
      const data=new TextEncoder().encode('tEXt'+name+'\0'+value);
      const record=new Uint8Array(8+data.length);const view=new DataView(record.buffer);
      view.setUint32(0,data.length-4);record.set(data,4);
      let crc=0xffffffff;
      for(const byte of data) {
        crc^=byte;
        for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      view.setUint32(record.length-4,(crc^0xffffffff)>>>0);return record;
    });
    return new Blob([blob.slice(0,-12),...chunks,blob.slice(-12)],{type:'image/png'});
  }
  window.SBGarment3D=Object.freeze({mount,supports:garment=>Object.hasOwn(models,garment)});
})();
