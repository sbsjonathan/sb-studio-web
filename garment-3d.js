/* Physical print coordinates are shared with the flat editor.
 * Mesh sources, licenses and adaptations: assets/garment-3d/CREDITOS.txt. */
(() => {
  'use strict';
  const assetRoot = new URL('assets/garment-3d/', document.currentScript.src);
  const faces = ['front', 'back', 'leftSleeve', 'rightSleeve'];
  const labels = {front:'Frente', back:'Costas'};
  const angles = {front:0, back:Math.PI, leftSleeve:Math.PI / 2, rightSleeve:-Math.PI / 2};
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const colors = {white:[240,239,236],black:[34,35,37], blue:[37,77,151], red:[166,40,49]};
  const models = {
    short: {source:'binarycloth-tee.js',factory:'makeSBBinaryClothTee',registered:true,openPanels:true,chestSpan:[.695,.701],
      detail:'binarycloth-tee-color.webp',relief:'binarycloth-tee-normal.webp',material:'binarycloth-tee-material.webp',normalY:1,
      // Mean surface normals across a 6 cm transfer on each outer sleeve.
      sleeveViews:{leftSleeve:[88,17],rightSleeve:[-84,17]},
      credit:{author:'Men Regular Apparel Fit Sporty T-Shirt by BINARYCLOTH',source:'https://sketchfab.com/3d-models/men-regular-apparel-fit-sporty-t-shirt-4d055bb8c1e04549a4b2dac7b27ebb2c'}},
    long: {source:'studio-long.js',detail:'studio-long-light.webp',relief:'studio-long-normal.webp',chestSpan:[.771,.756],
      factory:'makeSBStudioLong',registered:true,openPanels:true,normalY:1,
      credit:{author:'Dickies Long Sleeve Shirt by Kodie Russell',source:'https://sketchfab.com/3d-models/dickies-long-sleeve-shirt-f6f27327fbaf423081ae9da8e5dc109e'}},
    jacket: {source:'hoodie.js', factory:'makeSBHoodieMesh',chestSpan:[.874,.788],
      credit:{author:'Hoodie by Virtual Pandora',source:'https://sketchfab.com/3d-models/hoodie-97611a53e3b846f69e0655b210f72b2f'}}
  };
  const geometries = new Map();
  const vertexStride=16;
  const smooth = (a,b,value) => {
    const t=clamp((value-a)/(b-a),0,1);
    return t*t*(3-2*t);
  };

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
  // The centre of a transfer lies against the chest. A fold that brings a
  // vertex forward must not stretch the design sideways. Ease into the
  // wrapped coordinates only towards the side seams.
  function printU(x,back,wrapped,hoodie) {
    const length=hoodie?1.326:1.93;
    const frontal=.5+(back?-x:x)/(length*52/72);
    const wrap=hoodie?smooth(.19,.39,Math.abs(x)):smooth(.29,.535,Math.abs(x));
    return frontal+(wrapped-frontal)*wrap;
  }
  const bell = value => Math.exp(-value*value);
  // Work in fractions of shoulder-to-hem length so all three cuts hang from
  // the same underlying form. The top is supported by the rib cage and
  // shoulder blades; the waist and hip only touch the hanging lower panel.
  function fleecePoint(x,y,z) {
    const shoulder=.39,length=1.326,width=.39;
    const t=(shoulder-y)/length, across=Math.abs(x)/width;
    const sleeve=smooth(.89,1.27,across), body=1-sleeve;
    const depth=z+.023, direction=clamp(depth/(width*.53),-1,1);
    const chest=bell((t-.285)/.215), waist=bell((t-.67)/.235);
    const shoulderCap=bell((t-.155)/.125)*bell((across-.91)/.35);
    const chestRise=chest*bell((across-.40)/.53);
    const scapula=bell((t-.24)/.17)*bell((across-.47)/.38);
    const support=smooth(-.065,.085,t);
    const fit=.74,scale=width*fit;
    const lower=smooth(.40,.90,t);
    const girth=1+fit*support*body*(.095+.075*chest+.017*waist-.012*lower);
    const armDrop=sleeve*smooth(.015,.37,t);
    const px=x*girth+Math.sign(x)*armDrop*.005;
    const py=y+scale*.028*shoulderCap;
    // Above the waist the front and back follow different landmarks. The
    // straight fabric below bridges the belly and hip, softly hollowing
    // between the shoulder blades on the back.
    const profile=direction>0 ? .115*chestRise+.033*bell((t-.63)/.20) : .11*scapula;
    const sideDepth=1+fit*(.018*chest-.175*lower-.020*waist);
    const shape=body*(direction*scale*support*profile+depth*(sideDepth-1));
    // One hanging flute either side of the abdomen and the diagonal pull
    // from each armhole. Leave the lower edge free of repeated scallops.
    const side=x<0?-1:1;
    const flute=bell((across-(.65+.08*t+.024*side))/.104)-
      .80*bell((across-(.49+.12*t+.018*side))/.115);
    const crease=bell((t-(.35+.32*(.86-across)+.016*side))/.032)-
      .48*bell((t-(.405+.30*(.86-across)+.016*side))/.045);
    const folds=direction*body*scale*(.057*flute*smooth(.32,.81,t)+
      .028*crease*bell((across-.77)/.25))*.62;
    return [px,py, z+shape+folds];
  }
  function relaxedFleece(mesh) {
    const p=mesh.positions,n=mesh.normals,ix=mesh.indices;
    const pos=new Float32Array(p.length), regular=new Float32Array(p.length);
    const edges=new Float32Array(n.length), weights=new Float32Array(n.length/3);
    // Smooth the small normal changes of adjacent cloth triangles. Separate
    // pattern pieces and opposing surfaces keep their own crease at the edge.
    for(let t=0;t<ix.length;t+=3) for(let corner=0;corner<3;corner++) {
      const a=ix[t+corner],b=ix[t+(corner+1)%3],i=a*3,j=b*3;
      const dot=n[i]*n[j]+n[i+1]*n[j+1]+n[i+2]*n[j+2];
      const w=smooth(.18,.84,dot);
      for(let k=0;k<3;k++){edges[i+k]+=w*n[j+k];edges[j+k]+=w*n[i+k];}
      weights[a]+=w;weights[b]+=w;
    }
    for(let i=0;i<p.length;i+=3) {
      const x=p[i],y=p[i+1],z=p[i+2], c=fleecePoint(x,y,z), h=.001;
      pos.set(c,i);
      // Cofactors of the deformation gradient carry the shading normal with
      // the same bend as the surface and preserve the original seam detail.
      const dx=fleecePoint(x+h,y,z),dy=fleecePoint(x,y+h,z),dz=fleecePoint(x,y,z+h);
      for(let k=0;k<3;k++){dx[k]-=c[k];dy[k]-=c[k];dz[k]-=c[k];}
      const sum=weights[i/3], factor=sum?.66:0;
      const nx=(1-factor)*n[i]+factor*edges[i]/(sum||1);
      const ny=(1-factor)*n[i+1]+factor*edges[i+1]/(sum||1);
      const nz=(1-factor)*n[i+2]+factor*edges[i+2]/(sum||1);
      for(let k=0;k<3;k++){
        const a=(k+1)%3,b=(k+2)%3;
        regular[i+k]=(dy[a]*dz[b]-dy[b]*dz[a])*nx+(dz[a]*dx[b]-dz[b]*dx[a])*ny+(dx[a]*dy[b]-dx[b]*dy[a])*nz;
      }
      const norm=Math.hypot(regular[i],regular[i+1],regular[i+2])||1;
      for(let k=0;k<3;k++) regular[i+k]/=norm;
    }
    return {pos,regular};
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
  // Imported patterns keep their authored drape, normals, face assignments and
  // UV islands. Photography and scanned material detail use one atlas, and
  // physical artwork uses an independently calibrated atlas.
  function registeredMesh(mesh,withRelief) {
    const {positions,normals,uvs,ambient,indices,groups,panelUVs}=mesh;
    const vertices=new Float32Array(indices.length*vertexStride);
    for(let i=0;i<indices.length;i++) {
      const index=indices[i],p=3*index,q=2*index,offset=i*vertexStride;
      const x=positions[p],y=positions[p+1],z=positions[p+2];
      const piece=groups[index],region=piece<4?piece:piece>=5?-piece:-1;
      let u,v;
      if(panelUVs) {u=panelUVs[q];v=panelUVs[q+1];}
      else if(piece===0 || piece===1) {
        const wrapped=bodyUV(x,y,z,piece===1);
        u=printU(x,piece===1,wrapped[0],false);v=(.956-y)/1.93;
      } else if(piece===2 || piece===3) [u,v]=sleeveUV(x,y,z,piece===2);
      else {u=0;v=0;}
      vertices.set([x,y,z,normals[p],normals[p+1],normals[p+2],ambient?ambient[index]/255:1,
        uvs[q],uvs[q+1],u,v,region],offset);
    }
    return withRelief?withTangents(vertices):vertices;
  }
  // Tangents keep the measured fabric relief in its pattern's weave direction
  // at every angle, including mirrored UV islands and overlapping seam pieces.
  function withTangents(vertices) {
    const s=vertexStride;
    for(let a=0;a<vertices.length;a+=3*s) {
      const b=a+s,c=b+s;
      const ab=[0,1,2].map(i=>vertices[b+i]-vertices[a+i]);
      const ac=[0,1,2].map(i=>vertices[c+i]-vertices[a+i]);
      const du=vertices[b+7]-vertices[a+7],dv=vertices[b+8]-vertices[a+8];
      const eu=vertices[c+7]-vertices[a+7],ev=vertices[c+8]-vertices[a+8];
      const det=du*ev-eu*dv,sign=det<0?-1:1;
      const tangent=[0,1,2].map(k=>(ab[k]*ev-ac[k]*dv)*sign);
      const length=Math.hypot(...tangent);
      if(length>1e-9) for(let k=0;k<3;k++) tangent[k]/=length;
      else {tangent[0]=1;tangent[1]=0;tangent[2]=0;}
      // A flipped UV axis and the inward normal on an interior panel both
      // change the sign of the bitangent.
      const cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
      const outward=cross.reduce((sum,v,k)=>sum+v*vertices[a+3+k],0)>=0?1:-1;
      for(const o of [a,b,c]) vertices.set([...tangent,sign*outward],o+12);
    }
    return vertices;
  }
  function prepareMesh(mesh,type) {
    if(models[type].registered || mesh.registered || mesh.panelUVs) return registeredMesh(mesh,Boolean(models[type].relief));
    const {positions, normals, uvs, ambient, indices} = mesh;
    const {pos,regular}=relaxedFleece(mesh);
    const vertices=new Float32Array(indices.length*vertexStride);
    for (let t=0;t<indices.length;t+=3) {
      const first=indices[t],second=indices[t+1],third=indices[t+2];
      // The fleece pattern has separate pieces for the hood, drawcords, ribs
      // and pocket. Leave the accessories and the inside sleeve seam unprinted.
      const piece=mesh.groups[first];
      const depth=(positions[3*first+2]+positions[3*second+2]+positions[3*third+2])/3;
      let region=piece<=3?piece:piece===8?(depth<-.023?1:0):piece===5?-2:piece===6?-4:piece===7?-3:-1;
      if (piece===2 || piece===3) {
        const u=uvs[2*first],v=uvs[2*second],w=uvs[2*third];
        if(Math.max(u,v,w)-Math.min(u,v,w)>1) region=-1;
      }
      for (let j=0; j<3; j++) {
        const index=indices[t+j],p=index*3,q=index*2,out=(t+j)*vertexStride;
        const u=region===0 || region===1?printU(pos[p],region===1,uvs[q],true):uvs[q];
        vertices.set([pos[p],pos[p+1],pos[p+2], regular[p],regular[p+1],regular[p+2], ambient[index]/255,
          uvs[q],uvs[q+1],u,uvs[q+1],region],out);
      }
    }
    return vertices;
  }

  const vert = `
    attribute vec3 aPos,aNormal,aPanel;
    attribute vec4 aTangent;
    attribute float aAmbient;
    attribute vec2 aUV;
    uniform vec3 uRight,uUp,uEye;
    uniform vec2 uScale,uPan;
    uniform float uBodyWidth,uSway,uPass;
    varying vec3 vPos,vNormal,vPanel;
    varying float vAmbient;
    varying vec2 vUV;
    varying vec4 vTangent;
    void main() {
      if(uPass>1.5) {vUV=.5*aPos.xy+.5;gl_Position=vec4(aPos.xy,0.,1.);return;}
      vec3 size=vec3(uBodyWidth,1.,uBodyWidth)/max(1.,uBodyWidth);
      vPos=aPos*size; vNormal=aNormal/size;vTangent=vec4(aTangent.xyz*size,aTangent.w);
      float freeHem=clamp((.75-aPos.y)/1.75,0.,1.);
      vPos.x+=uSway*freeHem*freeHem;
      vNormal.y+=vNormal.x*(2.*uSway/1.75)*freeHem/size.y;
      vAmbient=aAmbient;vUV=aUV;vPanel=aPanel;
      vec3 point=vPos;
      if(uPass>.5) {
        // A studio key to the upper left casts the garment's own silhouette
        // onto the floor. The turntable, scale and pan move both together.
        vec3 forward=vec3(-uRight.z,0.,uRight.x);
        float h=max(0.,point.y+1.055*size.y);
        point+=h*(.345*uRight-1.42*forward-vec3(0.,1.,0.));
      }
      float depth=5.6-dot(point,uEye);
      gl_Position=vec4(vec2(dot(point,uRight),dot(point,uUp))*uScale*5.6+uPan*depth,depth*.8-4.8,depth);
    }`;
  const frag = `
    precision highp float;
    varying vec3 vPos,vNormal,vPanel;
    varying float vAmbient;
    varying vec2 vUV;
    varying vec4 vTangent;
    uniform vec3 uRight,uUp,uEye,uColor;
    uniform float uPoly,uBorder,uPass,uMapContrast,uOpenPanels,uNormalY,uMaterialMap;
    uniform vec2 uBlur;
    uniform sampler2D uArt,uWeave,uKnit,uRelief,uShadow,uOrm;
    float ridge(float distance) { return exp(-distance*distance); }
    vec4 transfer(bool inside) {
      if(inside || vPanel.z<0. || any(lessThan(vPanel.xy,vec2(0.))) || any(greaterThan(vPanel.xy,vec2(1.)))) return vec4(0.);
      float region=floor(vPanel.z+.5);
      vec2 offset=vec2(mod(region,2.),floor(region/2.));
      return texture2D(uArt,(offset+clamp(vPanel.xy,uBorder,1.-uBorder))*.5);
    }
    // Direct glTF metallic-roughness lighting. A wide key, fill and
    // hemisphere illuminate the original normals and baked occlusion.
    vec3 softbox(vec3 n,vec3 eye,vec3 dir,vec3 diffuseColor,vec3 f0,float rough) {
      const float pi=3.14159265;
      vec3 halfVector=normalize(eye+dir);
      float nl=max(dot(n,dir),0.),nv=max(dot(n,eye),.02);
      float nh=max(dot(n,halfVector),0.),vh=max(dot(eye,halfVector),0.);
      float alpha=rough*rough,alpha2=alpha*alpha;
      float denom=nh*nh*(alpha2-1.)+1.;
      float distribution=alpha2/max(pi*denom*denom,.0001);
      float ggxL=nv*sqrt(alpha2+(1.-alpha2)*nl*nl);
      float ggxV=nl*sqrt(alpha2+(1.-alpha2)*nv*nv);
      float visibility=.5/max(ggxL+ggxV,.0001);
      vec3 fresnel=f0+(1.-f0)*pow(1.-vh,5.);
      return nl*(diffuseColor*(1.-fresnel)+pi*distribution*visibility*fresnel);
    }
    vec3 gltfFabric(vec3 n,vec3 eye,vec3 key,vec3 fill,vec4 art,bool inside) {
      vec3 orm=texture2D(uOrm,vUV).rgb;
      // A neutral swatch retains the photographed knit and seam values;
      // all four printable panels use an independent, true-scale UV set.
      float pigment=texture2D(uWeave,vUV).r*(255./222.);
      vec3 base=pow(clamp(uColor*pigment,0.,1.),vec3(2.2));
      float dark=1.-smoothstep(.15,.4,max(uColor.r,max(uColor.g,uColor.b)));
      base*=1.-.24*dark*uPoly;
      base=mix(base,pow(art.rgb,vec3(2.2)),art.a);
      float rough=clamp(mix(orm.g,orm.g*.75,uPoly),.13,1.);
      float metal=orm.b*(1.-art.a);
      vec3 diffuseColor=base*(1.-metal);
      vec3 f0=mix(vec3(.027),base,metal);
      float sky=.5+.5*n.y;
      float occlusion=orm.r;
      vec3 ambient=diffuseColor*(.49+.195*sky)*occlusion;
      vec3 lit=ambient+.79*softbox(n,eye,key,diffuseColor,f0,rough)
                      +.19*softbox(n,eye,fill,diffuseColor,f0,rough);
      if(inside) lit*=.37+.34*smoothstep(.58,.98,vPos.y)+.08*sky;
      // Roll off the white jersey's bright reflections before conversion to
      // display colour. A single luminance gain preserves the warm dye and
      // lets the knit and shoulder folds remain visible against the backdrop.
      float whiteDye=smoothstep(.72,.91,min(uColor.r,min(uColor.g,uColor.b)));
      float luminance=dot(lit,vec3(.2126,.7152,.0722));
      float excess=max(0.,luminance-.68);
      float compressed=min(luminance,.68)+excess/(1.+excess/.28);
      lit*=mix(1.,compressed/max(.0001,luminance),whiteDye*(1.-art.a));
      return pow(max(lit,vec3(0.)),vec3(1./2.2));
    }
    void main() {
      if(uPass>2.5) {
        gl_FragColor=vec4(0.,0.,0.,texture2D(uShadow,vUV).a*.205*smoothstep(-.07,.15,uEye.y));return;
      }
      if(uPass>1.5) {
        float mask=.227027*texture2D(uShadow,vUV).a;
        mask+=.316216*(texture2D(uShadow,vUV+1.384615*uBlur).a+texture2D(uShadow,vUV-1.384615*uBlur).a);
        mask+=.070270*(texture2D(uShadow,vUV+3.230769*uBlur).a+texture2D(uShadow,vUV-3.230769*uBlur).a);
        gl_FragColor=vec4(0.,0.,0.,mask);return;
      }
      if(uPass>.5) {gl_FragColor=vec4(1.);return;}
      vec3 N=normalize(vNormal), V=normalize(5.6*uEye-vPos);
      bool inside=uOpenPanels>.5 && !gl_FrontFacing;
      if(inside) N=-N;
      if(uNormalY!=0.) {
        vec3 relief=texture2D(uRelief,vUV).xyz*2.-1.;
        vec3 T=vTangent.xyz-N*dot(N,vTangent.xyz);
        T/=max(.0001,length(T));
        N=normalize(N*relief.z+T*relief.x+cross(N,T)*vTangent.w*relief.y*uNormalY);
      }
      vec3 key=normalize(-.78*uRight+1.02*uUp+.88*uEye);
      vec3 fill=normalize(.85*uRight+.25*uUp+.15*uEye);
      vec4 art=transfer(inside);
      if(uMaterialMap>.5) {
        gl_FragColor=vec4(gltfFabric(N,V,key,fill,art,inside),1.);return;
      }
      float k=max(dot(N,key),0.), f=max(dot(N,fill),0.), sky=clamp(N.y*.5+.5,0.,1.);
      float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
      vec3 weights=pow(abs(N),vec3(4.)); weights/=max(.0001,weights.x+weights.y+weights.z);
      float grain=dot(weights,vec3(texture2D(uKnit,vPos.zy*7.).r,texture2D(uKnit,vPos.xz*7.).r,texture2D(uKnit,vPos.xy*7.).r))-.5;
      float seams=texture2D(uWeave,vUV).r-.5;
      // A broad source keeps knit folds diffuse; only polyester picks up a
      // small coloured sheen. Cotton has a soft grazing fibre response.
      float diffuse=clamp((dot(N,key)+.16)/1.16,0.,1.);
      float colorLight=max(uColor.r,max(uColor.g,uColor.b));
      float bounce=.11*colorLight*colorLight*(1.-diffuse);
      float lighting=(.465+.475*diffuse+.145*f+.085*sky+bounce)*(.42+.58*vAmbient);
      float lobe=max(dot(N,normalize(key+V)),0.);
      float spec=pow(lobe,mix(6.,21.,uPoly));
      // Work with linear reflected light. An area key, fill and soft grazing
      // fibre lobe preserve the modelling of both white jersey and black dye.
      vec3 albedo=pow(uColor,vec3(2.2));
      vec3 light=albedo*lighting*lighting*clamp(1.+uMapContrast*seams,.18,1.8);
      light+=mix(.0019,.0008,uPoly)*(spec+.72*rim*sky)*vAmbient;
      light+=albedo*mix(.025,.14,uPoly)*spec*vAmbient;
      vec3 fabric=pow(max(light,vec3(0.)),vec3(1./2.2))*(1.+mix(.13,.05,uPoly)*grain);
      if(vPanel.z>=0. && vPanel.z<3.5 && vPanel.y>.92 && vPanel.y<=1.) {
        float hem=vPanel.z<1.5?.959:.942;
        float rolled=ridge((vPanel.y-hem)/.0048);
        float thread=ridge((vPanel.y-hem-.005)/.0019)+.7*ridge((vPanel.y-hem-.010)/.0019);
        float stitch=.5+.5*cos(vPanel.x*(vPanel.z<1.5?540.:210.));
        fabric*=1.-.085*rolled+.07*thread*(.38+.62*stitch);
      }
      if(vPanel.z < -6.5) fabric*=.973;
      else if(vPanel.z < -5.5) fabric*=.89+.035*cos(vUV.x*2200.);
      else if(vPanel.z < -4.5) fabric=vec3(.26,.25,.235)*lighting;
      else if(vPanel.z < -3.5) fabric*=.87;
      else if(vPanel.z < -2.5) fabric=vec3(.34,.285,.20)*lighting+vec3(.16)*spec;
      else if(vPanel.z < -1.5) fabric=vec3(.16,.155,.145)*lighting;
      if(inside) fabric*=.64;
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
  function graphics(canvas,gl,vertices,model) {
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
    const triangle=new Float32Array(3*vertexStride);
    triangle.set([-1,-1,0],0);triangle.set([3,-1,0],vertexStride);triangle.set([-1,3,0],2*vertexStride);
    gl.bufferData(gl.ARRAY_BUFFER,vertices.byteLength+triangle.byteLength,gl.STATIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,vertices);gl.bufferSubData(gl.ARRAY_BUFFER,vertices.byteLength,triangle);
    const count=vertices.length/vertexStride;
    function attr(name,size,offset) {
      const id=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id,size,gl.FLOAT,false,vertexStride*4,offset*4);
    }
    attr('aPos',3,0);attr('aNormal',3,3);attr('aAmbient',1,6);attr('aUV',2,7);attr('aPanel',3,9);attr('aTangent',4,12);
    const uniforms={};
    for(const name of ['Right','Up','Eye','Scale','Pan','Sway','BodyWidth','Color','Poly','Border','Art','Weave','Knit','Relief','Shadow','Orm','Pass','Blur','MapContrast','OpenPanels','NormalY','MaterialMap'])
      uniforms[name]=gl.getUniformLocation(program,'u'+name);
    const textures=['Art','Weave','Knit','Relief','Shadow','Orm'].map((key,unit)=>{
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
    upload(0,empty);upload(4,empty);
    const ctx=empty.getContext('2d');ctx.fillStyle='#808080';ctx.fillRect(0,0,1,1);
    upload(1,empty);upload(2,knit(),true);
    ctx.fillStyle='#ffff00';ctx.fillRect(0,0,1,1);upload(5,empty);
    ctx.fillStyle='#8080ff';ctx.fillRect(0,0,1,1);upload(3,empty);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    const atlasSize=Math.min(2048,2**Math.floor(Math.log2(gl.getParameter(gl.MAX_TEXTURE_SIZE))));
    gl.uniform1f(uniforms.Border,1/atlasSize);
    gl.uniform1f(uniforms.MapContrast,model.detailContrast??.62);
    gl.uniform1f(uniforms.OpenPanels,model.openPanels?1:0);
    gl.uniform1f(uniforms.NormalY,model.relief?(model.normalY??-1):0);
    gl.uniform1f(uniforms.MaterialMap,model.material?1:0);
    const shadows=[0,1].map(()=>{
      const framebuffer=gl.createFramebuffer(),texture=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
      return {framebuffer,texture};
    });
    let shadowW=0,shadowH=0,shadowCamera=null;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,textures[3]);
    function drawShadow(state,bodyWidth,moving) {
      // Below the ground plane the shadow composite is fully transparent.
      if(Math.sin(state.pitch)<=-.07) return;
      const factor=Math.min(1,(moving?192:384)/Math.max(canvas.width,canvas.height));
      const w=Math.max(1,Math.round(canvas.width*factor)),h=Math.max(1,Math.round(canvas.height*factor));
      gl.activeTexture(gl.TEXTURE4);
      if(w!==shadowW || h!==shadowH) {
        shadowW=w;shadowH=h;
        for(const {texture} of shadows) {
          gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        }
      }
      // A change of ink, garment colour or grid does not change the silhouette.
      // During small turns a blurred floor shadow can be shared by nearby frames.
      const s=shadowCamera;
      const angleTolerance=moving?.105:0;
      if(!s || s.w!==w || s.h!==h || s.aspect!==canvas.width/canvas.height ||
          s.zoom!==state.zoom || s.panX!==state.panX || s.panY!==state.panY || s.bodyWidth!==bodyWidth ||
          Math.abs(s.yaw-state.yaw)+Math.abs(s.pitch-state.pitch)>angleTolerance ||
          Math.abs(s.sway-state.sway)>(moving?.025:0)) {
        gl.bindTexture(gl.TEXTURE_2D,textures[4]);gl.bindFramebuffer(gl.FRAMEBUFFER,shadows[0].framebuffer);
        gl.disable(gl.DEPTH_TEST);gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uniforms.Pass,1);gl.drawArrays(gl.TRIANGLES,0,count);
        const radius=Math.min(w,h)*.0048*state.zoom;
        gl.uniform1f(uniforms.Pass,2);
        for(let i=0;i<2;i++) {
          gl.bindFramebuffer(gl.FRAMEBUFFER,shadows[1-i].framebuffer);
          gl.bindTexture(gl.TEXTURE_2D,shadows[i].texture);
          gl.uniform2f(uniforms.Blur,i?0:radius/w,i?radius/h:0);
          gl.drawArrays(gl.TRIANGLES,count,3);
        }
        shadowCamera={w,h,aspect:canvas.width/canvas.height,zoom:state.zoom,panX:state.panX,panY:state.panY,
          yaw:state.yaw,pitch:state.pitch,sway:state.sway,bodyWidth};
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,shadows[0].texture);
      gl.disable(gl.DEPTH_TEST);gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform1f(uniforms.Pass,3);gl.drawArrays(gl.TRIANGLES,count,3);
      gl.enable(gl.DEPTH_TEST);gl.uniform1f(uniforms.Pass,0);
    }
    return {
      atlasSize, upload,
      draw(state,color,bodyWidth,poly,moving) {
        const aspect=canvas.width/canvas.height;
        const scale=.84*Math.min(1,aspect/(.98*Math.min(1,bodyWidth)))*state.zoom;
        const sy=Math.sin(state.yaw),cy=Math.cos(state.yaw),sp=Math.sin(state.pitch),cp=Math.cos(state.pitch);
        gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform3f(uniforms.Right,cy,0,-sy);gl.uniform3f(uniforms.Up,-sy*sp,cp,-cy*sp);
        gl.uniform3f(uniforms.Eye,sy*cp,sp,cy*cp);gl.uniform2f(uniforms.Scale,scale/aspect,scale);
        gl.uniform2f(uniforms.Pan,state.panX,state.panY);gl.uniform1f(uniforms.Sway,state.sway);
        gl.uniform1f(uniforms.BodyWidth,bodyWidth); gl.uniform1f(uniforms.Poly,poly?1:0);
        gl.uniform3fv(uniforms.Color,color);drawShadow(state,bodyWidth,moving);gl.drawArrays(gl.TRIANGLES,0,count);
      },
      destroy() {
        textures.forEach(texture=>gl.deleteTexture(texture));
        for(const {framebuffer,texture} of shadows){gl.deleteFramebuffer(framebuffer);gl.deleteTexture(texture);}
        gl.deleteBuffer(buffer);gl.deleteProgram(program);
      }
    };
  }

  // Flat chest landmarks are measured between the armholes, while the native
  // UV ruler also includes the fabric turning around the ribcage. chestSpan
  // is the projected seam-to-seam width at V=.30 divided by the X tangent
  // of the native print chart between U=.40 and .60, measured on each mesh.
  function chestU(type, side, x, y) {
    const offset=x-.5, distance=Math.abs(offset);
    const chest=smooth(.07,.19,y)*(1-smooth(.50,.74,y));
    const lateral=smooth(.065,.175,distance)*(1-smooth(.35,.50,distance));
    return x-offset*(1-models[type].chestSpan[side])*chest*lateral;
  }
  function registerChest(type, face, layers, groups) {
    const members=new Map(layers.map(layer=>[layer.id,layer]));
    const grouped=new Set();
    function position(parts) {
      if (!parts.length) return;
      const left=Math.min(...parts.map(p=>p.x-p.w/2)),right=Math.max(...parts.map(p=>p.x+p.w/2));
      const halfHeight=p=>(p.h || p.w*p.panelAspect/p.aspect || 0)/2;
      const top=Math.min(...parts.map(p=>p.y-halfHeight(p))),bottom=Math.max(...parts.map(p=>p.y+halfHeight(p)));
      const x=(left+right)/2, y=(top+bottom)/2, u=chestU(type,face,x,y);
      // BinaryCloth uses the patternmaker's developed UVs. Measure the local
      // fabric on that mesh for compact transfers on the pectoral panels.
      const chart=type==='short' && Math.abs(u-x)>.003 && right-left<.36 && bottom>top && bottom-top<.32
        ? {u,v:y,w:right-left,h:bottom-top} : null;
      for (const part of parts) { part.x+=u-x; part.chart=chart; }
    }
    for (const group of groups || []) {
      const parts=group.layerIds.map(id=>members.get(id)).filter(Boolean);
      position(parts);
      for (const part of parts) grouped.add(part);
    }
    // Translate a decal in its original chart, preserving the print dimensions
    // and the offsets among its grouped components as the camera orbits.
    for (const layer of layers) if (!grouped.has(layer)) position([layer]);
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
      const panel=(items||[]).filter(layer=>layer.src).map(layer=>({
        id:layer.id, src:layer.src, x:layer.x??.5, y:layer.y??.4, w:layer.w??.32, h:layer.h,
        aspect:layer.aspect, panelAspect:layer.panelAspect || (i<2?width/length:sleeveWidth/sleeveLength)
      }));
      if (i<2) registerChest(options.garment || 'short',i,panel,pkg?.groups?.[face]);
      return panel;
    });
    const color=options.color || options.fabric || 'white', poly=options.material==='polyester' && (!options.garment || options.garment==='short');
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
    return {garment:options.garment || 'short',layers,grid,ink:options.ink || 'original',color:rgb.map(n=>n/255),poly,bodyWidth:(width/length)/(52/72)};
  }
  function sameArt(a,b) {
    if(!a || a.ink!==b.ink || String(a.grid)!==String(b.grid)) return false;
    return a.layers.every((list,face)=>list.length===b.layers[face].length && list.every((layer,index)=>{
      const other=b.layers[face][index];
      return layer.src===other.src && layer.x===other.x && layer.y===other.y && layer.w===other.w &&
          layer.h===other.h && layer.aspect===other.aspect && layer.panelAspect===other.panelAspect &&
          layer.chart?.u===other.chart?.u && layer.chart?.v===other.chart?.v &&
          layer.chart?.w===other.chart?.w && layer.chart?.h===other.chart?.h;
    }));
  }
  const bodyTriangles=new WeakMap();
  function surfaceRuler(vertices,side,frame) {
    // Index the native triangles once. Orbiting never recalculates a transfer.
    const cells=12;
    const cell=n=>clamp(Math.floor(n*cells),0,cells-1);
    let index=bodyTriangles.get(vertices);
    if (!index) {
      index=Array.from({length:2*cells*cells},()=>[]);
      for (let a=0; a<vertices.length; a+=3*vertexStride) {
        const region=vertices[a+11];
        if (region!==0 && region!==1) continue;
        const b=a+vertexStride,c=b+vertexStride;
        const x=[vertices[a+9],vertices[b+9],vertices[c+9]], y=[vertices[a+10],vertices[b+10],vertices[c+10]];
        const lastX=cell(Math.max(...x)), lastY=cell(Math.max(...y));
        for (let j=cell(Math.min(...y));j<=lastY;j++)
          for (let i=cell(Math.min(...x));i<=lastX;i++) index[(region*cells+j)*cells+i].push(a);
      }
      bodyTriangles.set(vertices,index);
    }
    function point(u,v) {
      for (const a of index[(side*cells+cell(v))*cells+cell(u)]) {
        const b=a+vertexStride,c=b+vertexStride, x=vertices[a+9],y=vertices[a+10];
        const bx=vertices[b+9]-x,by=vertices[b+10]-y,cx=vertices[c+9]-x,cy=vertices[c+10]-y;
        const det=bx*cy-cx*by;
        if (!det) continue;
        const s=((u-x)*cy-(v-y)*cx)/det,t=(bx*(v-y)-by*(u-x))/det;
        if (s>=0 && t>=0 && s+t<=1) return [0,1,2].map(k=>(1-s-t)*vertices[a+k]+s*vertices[b+k]+t*vertices[c+k]);
      }
    }
    function length(du,dv) {
      let length=0, previous;
      for (let i=0;i<=8;i++) {
        const step=i/8-.5,next=point(frame.u+du*step,frame.v+dv*step);
        if (!next) return 0;
        if (previous) length+=Math.hypot(next[0]-previous[0],next[1]-previous[1],next[2]-previous[2]);
        previous=next;
      }
      return length;
    }
    const across=length(frame.w,0), down=length(0,frame.h);
    return across && down ? (52/72)*(frame.w/frame.h)*(down/across) : 1;
  }
  async function artAtlas(scene,size,cache,vertices) {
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
      const rulers=new Map();
      ctx.save(); ctx.translate((index%2)*tile,Math.floor(index/2)*tile);
      ctx.beginPath();ctx.rect(0,0,tile,tile);ctx.clip();
      for (const layer of list) {
        const image=images.get(layer.src);
        const aspect=layer.aspect || image.naturalWidth/image.naturalHeight;
        const frame=layer.chart;
        if (frame && !rulers.has(frame)) rulers.set(frame,surfaceRuler(vertices,index,frame));
        const scale=frame?rulers.get(frame):1, x=frame?frame.u+(layer.x-frame.u)*scale:layer.x;
        const w=tile*layer.w*scale, h=tile*(layer.h || layer.w*layer.panelAspect/aspect);
        ctx.drawImage(image,x*tile-w/2,layer.y*tile-h/2,w,h);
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
          for(const x of [tile/2-offset,tile/2+offset]) {
            if(face<2) {
              ctx.moveTo(x,0);
              for(let row=1;row<=32;row++) ctx.lineTo(tile*chestU(scene.garment,face,x/tile,row/32),tile*row/32);
            } else {ctx.moveTo(x,0);ctx.lineTo(x,tile);}
          }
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
    <div class="sb-garment-tools"><div class="sb-garment-modes" role="group" aria-label="Ferramenta de navegação">
      <button type="button" data-tool="rotate" aria-pressed="true" title="Arrastar para girar a peça">Girar</button>
      <button type="button" data-tool="pan" aria-pressed="false" title="Arrastar a peça para os lados, para cima ou para baixo">Mover</button></div>
    <div class="sb-garment-angles" role="group" aria-label="Ângulo da camiseta"></div>
    <div class="sb-garment-zoom" role="group" aria-label="Zoom"><button type="button" data-factor="0.8333333" aria-label="Afastar">−</button>
    <output aria-label="Aproximação">100%</output><button type="button" data-factor="1.2" aria-label="Aproximar">+</button>
    <button type="button" data-reset>Reenquadrar</button></div></div>`;
    container.appendChild(pane);
    const canvas=pane.querySelector('canvas'), message=pane.querySelector('.sb-garment-message');
    const controls=pane.querySelector('.sb-garment-tools'), readout=pane.querySelector('output');
    const angleGroup=pane.querySelector('.sb-garment-angles');
    const buttons=['front','back'].map(face=>{
      const btn=document.createElement('button');btn.type='button';btn.dataset.face=face;
      btn.textContent=labels[face];btn.setAttribute('aria-pressed','false');angleGroup.appendChild(btn);return btn;
    });
    const state={yaw:0,pitch:.16,zoom:1,face:'front',panX:0,panY:0,sway:0};
    const cache=new Map(), pointers=new Map(), removers=[];
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    let tool='rotate',vx=0,vy=0,coasting=false,motionTime=0,lastDrag=0;
    let navigationUntil=0,settleTimer=0,previousMotionFrame=0,motionScale=1;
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
    function draw(timestamp) {
      if(timestamp!==undefined) frame=0;
      if(!gpu || !scene || destroyed) return;
      const box=canvas.getBoundingClientRect();
      if(box.width<1 || box.height<1) return;
      const moving=timestamp!==undefined && (coasting || state.sway!==0 || timestamp<navigationUntil);
      let ratio=Math.min(window.devicePixelRatio||1,2,1800/Math.max(box.width,box.height));
      if(moving) {
        // Reduce fill cost on high-density displays and when consecutive
        // interactive frames exceed the budget. Resting views and PNGs use
        // the original full-resolution geometry, texture and drawing buffer.
        if(previousMotionFrame && timestamp-previousMotionFrame>35) motionScale=Math.max(.59,motionScale*.84);
        previousMotionFrame=timestamp;
        ratio=Math.min(ratio,1.45,1250/Math.max(box.width,box.height))*motionScale;
      } else if(!pointers.size) {
        previousMotionFrame=0;motionScale=1;
      }
      const width=Math.max(1,Math.round(box.width*ratio)), height=Math.max(1,Math.round(box.height*ratio));
      if(canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
      if(timestamp && (coasting || state.sway || pointers.size && lastDrag)) {
        const dt=clamp(timestamp-motionTime,1,48);motionTime=timestamp;
        if(coasting) {
          const attenuation=Math.exp(-dt/130);
          state.yaw+=vx*130*(1-attenuation);
          state.pitch=clamp(state.pitch+vy*130*(1-attenuation),-1.2,1.2);
          vx*=attenuation;vy*=attenuation;
          if(Math.abs(vx)+Math.abs(vy)<.00012) coasting=false;
        }
        const dragging=pointers.size && lastDrag && timestamp-lastDrag<75;
        const swayTarget=(coasting||dragging) && !reducedMotion.matches ? clamp(vx*3.1,-.038,.038) : 0;
        state.sway+=(swayTarget-state.sway)*(1-Math.exp(-dt/85));
        if(Math.abs(state.sway)<.0003 && !swayTarget) state.sway=0;
        if(coasting || state.sway) queue();
      }
      gpu.draw(state,scene.color,scene.bodyWidth,scene.poly,moving);
    }
    function queue() {
      if(!frame&&!destroyed) frame=requestAnimationFrame(draw);
    }
    function markNavigation() {
      navigationUntil=performance.now()+150;
      clearTimeout(settleTimer);
      settleTimer=setTimeout(queue,160);
    }
    function selection() {
      buttons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.face===state.face)));
      readout.textContent=Math.round(state.zoom*100)+'%'; queue();
    }
    function stopMotion() {coasting=false;vx=0;vy=0;lastDrag=0;state.sway=0;}
    function setTool(value) {
      stopMotion();tool=value;
      pane.dataset.navigation=value;
      for(const b of pane.querySelectorAll('button[data-tool]')) b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
      const action=tool==='pan'?'mover a peça na tela':'girar a peça';
      canvas.setAttribute('aria-label',pane.getAttribute('aria-label')+'. Arraste ou use as setas para '+action+'. Use a roda ou a pinça para aproximar.');
      queue();
    }
    function setView(key) {
      const face=({left:'leftSleeve',right:'rightSleeve',side:'leftSleeve'})[key]||key;
      if(!Object.hasOwn(angles,face)) return;
      stopMotion();
      const view=models[scene?.garment]?.sleeveViews?.[face];
      Object.assign(state,{yaw:view?view[0]*Math.PI/180:angles[face],pitch:view?view[1]*Math.PI/180:.16,face});selection();
    }
    function zoomBy(value,x,y) {
      const old=state.zoom;
      if(value>0 && Number.isFinite(value)) state.zoom=clamp(old*value,.55,4);
      if(Number.isFinite(x) && Number.isFinite(y)) {
        const box=canvas.getBoundingClientRect(), sx=2*(x-box.left)/box.width-1, sy=1-2*(y-box.top)/box.height;
        state.panX=clamp(sx-(sx-state.panX)*state.zoom/old,-1.35,1.35);
        state.panY=clamp(sy-(sy-state.panY)*state.zoom/old,-1.35,1.35);
      }
      selection();
    }
    function pan(dx,dy) {
      state.panX=clamp(state.panX+2*dx/canvas.clientWidth,-1.35,1.35);
      state.panY=clamp(state.panY-2*dy/canvas.clientHeight,-1.35,1.35);queue();
    }
    function turn(dx,dy) {
      state.yaw+=dx;state.pitch=clamp(state.pitch+dy,-1.2,1.2);
      if(state.face==='free') queue();
      else {state.face='free';selection();}
    }
    function reset() {state.zoom=1;state.panX=state.panY=0;setView('front');}
    function initialize(type,geometry) {
      gpu?.destroy();
      gpu=graphics(canvas,gl,geometry,models[type]);
      const target=gpu;activeModel=type;uploadedScene=null;
      const name={short:'Camiseta regular de manga curta',long:'Camiseta de manga longa',jacket:'Moletom com capuz'}[type];
      pane.setAttribute('aria-label',name+' de referência em 3D');
      setTool(tool);
      weavePending=Promise.all([[1,models[type].detail],[3,models[type].relief],[5,models[type].material]].map(async([unit,file])=>{
        if(!file) return;
        const image=await loadImage(new URL(file,assetRoot).href);
        if(destroyed || target!==gpu) return;
        const pot=n=>Math.min(gpu.atlasSize,2**Math.floor(Math.log2(n)));
        const width=pot(image.naturalWidth),height=pot(image.naturalHeight);
        if(width===image.naturalWidth && height===image.naturalHeight) gpu.upload(unit,image);
        else {
          const swatch=document.createElement('canvas');swatch.width=width;swatch.height=height;
          swatch.getContext('2d').drawImage(image,0,0,width,height);gpu.upload(unit,swatch);
        }
        queue();
      })).then(()=>null,error=>error);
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
        const previousGarment=scene?.garment;
        scene=sceneFrom(options);
        if(options.side && (options.side!==lastSide || (previousGarment!==type && state.face===options.side))) {
          lastSide=options.side;setView(lastSide);
        }
        if(!gpu || type!==activeModel) notice('Carregando a peça em 3D…',false);
        gl=gl || canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
        if(!gl || gl.isContextLost()) throw new Error('O 3D está indisponível neste navegador. A edição continua em 2D.');
        const geometry=await loadMesh(type);
        if(destroyed || version!==revision) return false;
        if(!gpu || type!==activeModel) initialize(type,geometry);
        if(!sameArt(uploadedScene,scene)) {
          const next=scene, atlas=await artAtlas(next,gpu.atlasSize,cache,geometry);
          if(destroyed || version!==revision) return false;
          gpu.upload(0,atlas);uploadedScene=next;
        }
        const textureError=await weavePending;
        if(destroyed || version!==revision) return false;
        if(textureError) {activeModel=null;throw textureError;}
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
      const credit=models[activeModel].credit;
      draw();
      const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;
      const ctx=out.getContext('2d'), bg=ctx.createRadialGradient(out.width*.4,out.height*.28,1,out.width*.49,out.height*.5,out.width*.86);
      bg.addColorStop(0,'#fcfcfb');bg.addColorStop(1,'#edecea');ctx.fillStyle=bg;ctx.fillRect(0,0,out.width,out.height);
      ctx.drawImage(canvas,0,0);
      const result=await new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject(Error('Não foi possível exportar a prévia.')),'image/png'));
      return credit ? creditModelPNG(result,credit) : result;
    }
    listen(pane,'click',event=>{
      const btn=event.target.closest('button');if(!btn)return;
      if(btn.hasAttribute('data-fallback')) onFallback?.();
      else if(btn.dataset.tool) setTool(btn.dataset.tool);
      else if(btn.dataset.face) setView(btn.dataset.face);
      else if(btn.dataset.factor) zoomBy(Number(btn.dataset.factor));
      else if(btn.hasAttribute('data-reset'))reset();
    });
    listen(canvas,'pointerdown',event=>{
      if(event.button!==0 && event.button!==1)return;
      event.preventDefault();canvas.focus({preventScroll:true});stopMotion();
      canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId,[event.clientX,event.clientY]);
    });
    listen(canvas,'pointermove',event=>{
      const previous=pointers.get(event.pointerId);if(!previous)return;
      const dx=event.clientX-previous[0],dy=event.clientY-previous[1];
      if(!dx && !dy) return;
      markNavigation();
      const other=pointers.size>1?[...pointers].find(([id])=>id!==event.pointerId)?.[1]:null;
      if(other) {
        const distance=Math.hypot(previous[0]-other[0],previous[1]-other[1]);
        if(distance>3) zoomBy(Math.hypot(event.clientX-other[0],event.clientY-other[1])/distance,(previous[0]+other[0])/2,(previous[1]+other[1])/2);
        pan(dx/2,dy/2);
      } else if(tool==='pan' || event.shiftKey || (event.buttons&4)) {
        pan(dx,dy);stopMotion();
      } else {
        const speed=Math.PI/clamp(Math.min(canvas.clientWidth,canvas.clientHeight*1.45)*.37,115,285);
        const yaw=-dx*speed,pitch=dy*speed*.77,now=performance.now(),dt=clamp(now-lastDrag,8,45);
        vx=.34*vx+.66*clamp(yaw/dt,-.013,.013);
        vy=.34*vy+.66*clamp(pitch/dt,-.009,.009);
        lastDrag=motionTime=now;
        turn(yaw,pitch);
      }
      pointers.set(event.pointerId,[event.clientX,event.clientY]);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']) listen(canvas,name,event=>{
      if(!pointers.delete(event.pointerId)) return;
      const now=performance.now();
      // A pause before lifting the finger dissipates momentum gradually,
      // including on devices that batch pointer samples at a low frame rate.
      const release=Math.exp(-Math.max(0,now-lastDrag-40)/90);
      vx*=release;vy*=release;
      coasting=name==='pointerup' && !pointers.size && now-lastDrag<300 && Math.abs(vx)+Math.abs(vy)>.0007 && !reducedMotion.matches;
      if(!coasting){vx=0;vy=0;}
      motionTime=now;if(!pointers.size) navigationUntil=0;queue();
    });
    listen(canvas,'wheel',event=>{
      event.preventDefault();const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1;
      markNavigation();
      zoomBy(Math.exp(-clamp(event.deltaY*unit,-200,200)*.0024),event.clientX,event.clientY);
    },{passive:false});
    listen(canvas,'keydown',event=>{
      const moving=tool==='pan' || event.shiftKey;
      const actions={ArrowLeft:()=>moving?pan(-24,0):turn(-.19,0),ArrowRight:()=>moving?pan(24,0):turn(.19,0),ArrowUp:()=>moving?pan(0,-24):turn(0,.13),ArrowDown:()=>moving?pan(0,24):turn(0,-.13),
        '+':()=>zoomBy(1.15),'=':()=>zoomBy(1.15),'-':()=>zoomBy(1/1.15),Home:reset};
      if(!actions[event.key])return;event.preventDefault();event.stopPropagation();stopMotion();
      if(event.repeat) markNavigation();actions[event.key]();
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
        destroyed=true;++revision;cancelAnimationFrame(frame);clearTimeout(settleTimer);resize.disconnect();
        removers.forEach(remove=>remove());cache.clear();gpu?.destroy();
        gl?.getExtension('WEBGL_lose_context')?.loseContext();pane.remove();
      }
    };
  }
  // Preserve the author's attribution when the rendered garment leaves the app.
  // PNG tEXt metadata keeps the image itself clear for the print shop.
  function creditModelPNG(blob,credit) {
    const fields={
      Author:credit.author,
      Source:credit.source,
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
