// Registration of the outer sleeve panels on the SB STUDIO photographs.
(() => {
  'use strict';

  // Coordinates are in a common 360 x 240 photograph frame. Each cross-section
  // is [left-edge Y, left-edge X, right-edge X, optional right-edge Y].
  // The last section traces the cuff opening; its tilt matters on a raised arm.
  // The two lists follow the left and right sleeves as seen by the camera.
  const standing = {
    short: [
      [[43,120,126,40],[58,108,125,61],[79,94,125,85],[96,85,125,113],[107,79,117,129]],
      [[40,231,240,45],[60,232,253,63],[85,230,263,80],[113,231,272,96],[129,240,277,107]]
    ],
    long: [
      [[43,120,125,40],[62,108,124],[95,101,128],[123,97,128],[150,94,124],[179,93,120],[207,94,116],[224,97,114,223]],
      [[40,232,239,44],[62,234,250],[95,230,256],[123,230,261],[150,233,263],[179,237,264],[207,241,263],[223,243,260,224]]
    ],
    jacket: [
      [[44,121,127,40],[62,108,125],[95,97,125],[127,89,128],[165,83,122],[191,84,118],[205,85,115],[224,90,111]],
      [[40,230,238,44],[62,230,249],[95,230,261],[127,230,268],[165,234,274],[191,239,274],[205,241,271],[224,246,267]]
    ]
  };
  const front = {
    male: standing,
    'male-left': {
      short:[[[51,134,137,48],[65,128,132],[84,122,132],[112,113,130,125]],
        [[40,214,221,40],[63,202,236],[85,199,246],[112,207,251,100],[125,212,255,108]]],
      long:[[[51,134,137,48],[75,125,132],[110,119,133],[145,112,131],[180,105,129],[202,102,122],[217,101,117,219]],
        [[47,216,225,43],[67,200,238],[98,203,241],[133,207,244],[168,208,242],[202,210,238],[222,211,231,225]]],
      jacket:[[[51,129,136,46],[76,121,130],[110,112,129],[151,103,125],[181,97,122],[202,96,120],[216,98,117,218]],
        [[50,218,227,47],[72,200,242],[104,199,249],[142,205,251],[180,210,247],[202,210,242],[221,210,232,225]]]
    },
    female: {
      short:[[[96,139,145,92],[110,134,143],[124,131,143],[132,130,143,142]],
        [[94,209,218,98],[113,209,232],[128,209,236],[143,215,240,137]]],
      long:[[[97,138,145,92],[122,132,143],[153,129,145],[175,121,141],[196,115,134],[223,107,119,225]],
        [[94,209,218,98],[122,209,234],[151,213,238],[178,219,243],[202,228,249],[239,242,256,237]]],
      jacket:[[[96,137,145,92],[121,132,146],[149,129,147],[176,121,143],[199,114,133],[220,107,119,223]],
        [[92,210,218,95],[119,207,234],[149,209,239],[178,216,244],[203,226,249],[235,242,255,232]]]
    },
    'female-right': {
      short:[[[77,137,148,74],[83,132,149],[94,126,149],[105,122,144],[113,119,137,117]],
        [[76,214,220,84],[97,214,225],[114,210,229],[130,207,232,125]]],
      long:[[[77,137,148,74],[84,131,149],[103,124,145],[120,120,141],[129,118,137],[136,119,129]],
        [[77,214,220,84],[105,211,226],[135,205,226],[162,207,225],[192,209,224],[209,209,221,211]]],
      jacket:[[[77,137,148,74],[84,131,149],[103,124,145],[120,119,142],[129,117,137],[136,118,129]],
        [[77,214,220,84],[106,211,226],[136,204,226],[166,207,225],[194,210,225],[209,209,221,211]]]
    },
    'photo-one': {
      short:[[[75,146,154,69],[91,139,152],[103,137,152],[116,135,152,121]],
        [[68,209,218,70],[82,211,227],[90,212,228],[102,213,230],[115,216,232,112]]],
      long:[[[75,145,154,69],[99,138,153],[126,136,152],[149,133,146],[169,133,145],[185,134,145,184]],
        [[68,209,219,70],[83,210,228],[96,211,229],[122,216,232],[140,215,230],[155,214,226],[158,215,223,161]]],
      jacket:[[[75,144,154,69],[99,135,151],[121,129,149],[143,126,147],[168,124,145],[187,133,146,185]],
        [[68,209,220,69],[83,210,229],[97,210,230],[120,210,236],[141,212,235],[151,211,231],[155,209,221,161]]]
    },
    'photo-two': {
      short:[[[83,142,149,78],[96,134,155],[108,131,158],[120,126,149,127]],
        [[84,204,212,88],[98,210,219],[109,212,224],[125,215,227,119]]],
      long:[[[82,142,149,77],[102,133,157],[123,129,150],[146,123,141],[169,118,135],[198,118,131,197]],
        [[82,204,212,87],[106,209,221],[130,210,225],[145,210,231],[162,221,242],[178,239,248,173]]],
      jacket:[[[84,137,147,79],[106,130,153],[133,121,151],[156,117,141],[180,113,134],[202,116,131]],
        [[82,206,216,86],[108,210,228],[130,208,234],[150,210,239],[166,221,248],[180,238,250,176]]]
    }
  };
  const rear = {
    // The rear male mannequin uses the same photographed arm outlines as the front.
    male: standing,
    'male-left': {
      short:[[[43,140,148,39],[62,127,154],[83,118,156],[108,108,147,125]],
        [[40,209,217,44],[64,222,233],[91,226,240],[121,225,242,110]]],
      long:[[[44,139,149,38],[68,125,157],[99,122,159],[130,117,153],[162,112,140],[195,106,130],[217,104,122,220]],
        [[41,211,219,46],[70,224,231],[105,220,235],[140,219,239],[173,218,238],[200,219,235],[213,219,233,214]]],
      jacket:[[[45,135,145,39],[72,118,153],[107,110,153],[142,104,144],[175,98,132],[199,96,127],[217,99,118,220]],
        [[44,214,222,49],[73,229,239],[107,228,245],[144,228,250],[176,226,246],[199,222,245],[216,223,241,215]]]
    },
    female: {
      short:[[[96,140,149,91],[110,129,144],[123,124,145],[133,120,145,143]],
        [[89,219,225,96],[110,221,232],[124,219,238],[142,217,240,130]]],
      long:[[[95,140,148,91],[122,126,145],[151,120,144],[178,112,136],[203,104,123],[228,100,113,229]],
        [[90,218,225,95],[121,219,234],[151,216,240],[177,225,248],[204,238,257],[227,249,260,225]]],
      jacket:[[[95,139,147,91],[123,127,145],[151,120,146],[177,114,140],[203,105,127],[229,101,115,230]],
        [[90,218,226,96],[121,218,235],[151,216,240],[177,222,248],[203,236,256],[226,248,260,224]]]
    },
    'female-right': {
      short:[[[80,140,148,76],[94,132,147],[111,129,150],[120,129,151,126]],
        [[77,217,224,83],[95,220,231],[111,216,234],[121,216,234,116]]],
      long:[[[81,139,147,76],[104,130,149],[133,128,151],[167,126,145],[192,126,140],[212,129,138,211]],
        [[77,217,224,82],[103,218,233],[124,214,237],[140,215,238],[147,222,231,145]]],
      jacket:[[[81,138,147,76],[105,130,149],[134,127,151],[166,125,146],[195,125,141],[213,128,139,212]],
        [[77,217,224,82],[103,218,234],[125,214,239],[141,217,238],[149,224,232,147]]]
    },
    'photo-one': {
      short:[[[73,139,148,67],[88,133,150],[99,131,153],[103,130,147,109]],
        [[68,214,220,74],[88,212,225],[102,209,228],[115,208,230,111]]],
      long:[[[72,140,148,67],[97,131,153],[120,125,144],[133,124,142],[149,132,147],[164,141,149,161]],
        [[70,214,220,75],[97,212,225],[127,209,228],[150,214,230],[171,219,232],[186,222,232,185]]],
      jacket:[[[73,140,148,68],[99,128,151],[119,121,150],[140,123,146],[152,131,146],[165,140,149,163]],
        [[70,214,220,75],[95,214,230],[122,211,235],[145,214,236],[164,217,238],[187,222,232,186]]]
    },
    'photo-two': {
      short:[[[78,141,149,73],[94,131,152],[106,127,150],[118,123,146,126]],
        [[78,204,213,83],[96,210,219],[111,212,224],[127,212,226,121]]],
      long:[[[78,140,149,72],[100,129,151],[123,125,147],[141,116,139],[154,105,129],[163,99,117],[169,99,108,172]],
        [[78,204,212,84],[105,209,222],[127,211,226],[150,214,232],[169,221,236],[191,228,240,190]]],
      jacket:[[[78,139,148,72],[101,126,148],[126,115,144],[147,107,141],[161,98,129],[168,95,115],[171,98,107,175]],
        [[78,204,213,83],[106,208,224],[131,206,231],[152,207,235],[174,219,242],[197,228,241,196]]]
    }
  };

  // Fraction of the wrap from underarm to underarm seen from each photographed
  // side. U=.5 is the outside of the upper arm, not the centre of its silhouette.
  const visible = {
    male:[[.61,.61],[.61,.61]], 'male-left':[[.39,.88],[.84,.43]],
    female:[[.55,.70],[.68,.56]], 'female-right':[[.67,.61],[.61,.62]],
    'photo-one':[[.57,.64],[.65,.57]], 'photo-two':[[.81,.45],[.75,.47]]
  };

  function strip(stations, fraction, screenLeft, geometry, aspectRatio, start=0, end=1) {
    const rows=stations.map(([y,x,right,yRight=y])=>[x,y,right,yRight]);
    const distances=[0];
    for(let j=1;j<rows.length;j++) {
      const a=rows[j-1], b=rows[j];
      const dx=(b[0]+b[2]-a[0]-a[2])*.5, dy=(b[1]+b[3]-a[1]-a[3])*.5;
      distances.push(distances[j-1]+Math.hypot(dx,dy));
    }
    const v=distances.map(d=>start+(end-start)*d/distances.at(-1));
    const first=screenLeft ? 1-fraction : 0;
    const samples=[0,.2,.4,.6,.8,1];
    // A project may describe a different blank. Anchor its outer centreline and
    // both edges; the local derivative at U=.5 scales with the measured panel.
    // Reparameterizing the cloth once also keeps edges of adjacent logos joined.
    for(const anchor of [.40,.47,.5,.53,.60]) {
      const t=(anchor-first)/fraction;
      if(t>0 && t<1 && samples.every(s=>Math.abs(s-t)>.004)) samples.push(t);
    }
    samples.sort((a,b)=>a-b);
    const u=samples.map(t=>{
      const offset=first+fraction*t-.5, distance=2*Math.abs(offset);
      return .5+offset/(aspectRatio+(1-aspectRatio)*distance);
    });
    // Orthographic foreshortening increases toward the outer silhouette.
    // Photo edges include the fabric thickness, so the last strip retains some width.
    const curve=t=>(Math.cos(.28)-Math.cos(.28+1.16*t))/(Math.cos(.28)-Math.cos(1.44));
    const points=rows.map(([x,y,right,yRight])=>samples.map(t=>{
      const k=screenLeft ? curve(t) : 1-curve(1-t);
      return [(x+(right-x)*k)/360,(y+(yRight-y)*k)/240];
    }));
    return window.GarmentProjection.create({u,v,points},geometry);
  }

  // The wrist crosses the upper arm on the collar pose. Both pieces retain their
  // measured longitudinal scale. The foreground forearm wins at overlapping pixels.
  function bentSleeve(upper, lower, geometry) {
    const which = (x,y) => lower.includes(x,y) ? lower : upper;
    function foreground(x,y) {
      const p=lower.unproject(x,y);
      return lower.includes(p.x,p.y);
    }
    function rasterRegion(left,top,width,height,density) {
      const area=upper.rasterRegion(left,top,width,height,density);
      const forearm=lower.rasterRegion(left,top,width,height,density);
      for(let i=0;i<forearm.us.length;i++) if(Number.isFinite(forearm.us[i])) {
        area.us[i]=forearm.us[i]; area.vs[i]=forearm.vs[i];
      }
      return area;
    }
    let atlas;
    return {
      project:(u,v)=>which(u,v).project(u,v),
      unproject:(x,y)=>(foreground(x,y)?lower:upper).unproject(x,y),
      includes(u,v) {
        if(lower.includes(u,v)) return true;
        if(!upper.includes(u,v)) return false;
        const p=upper.project(u,v); return !foreground(p.x,p.y);
      },
      viewBounds(box) {
        const rects=[upper.viewBounds(box),lower.viewBounds(box)].filter(r=>r.w>0 && r.h>0);
        if(rects.length<2) return rects[0] || {x:0,y:0,w:0,h:0};
        const [a,b]=rects, x=Math.min(a.x,b.x), y=Math.min(a.y,b.y);
        return {x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,h:Math.max(a.y+a.h,b.y+b.h)-y};
      },
      rasterRegion,
      raster:()=>atlas ||= rasterRegion(0,0,geometry.w,geometry.h,1)
    };
  }

  function create(shirt, geometry, options, model, face, surface) {
    const back=face==='back', table=back?rear:front, cut=options.garment || 'short';
    const routes=table[model]?.[cut];
    if(!routes || !['rightSleeve','leftSleeve'].includes(surface)) return null;
    const screenLeft=(surface==='rightSleeve')!==back, index=screenLeft?0:1;
    const fraction=visible[model][back?1:0][index];
    const raised=model==='female-right' && surface==='rightSleeve' && cut!=='short';
    const standardAspect=18/(cut==='short' ? 20 : 60);
    const ratio=Number.isFinite(options.sleeveAspect) && options.sleeveAspect>0 ? options.sleeveAspect/standardAspect : 1;
    const join=raised ? (back ? .53 : .46) : 1;
    let map=strip(routes[index],fraction,screenLeft,geometry,ratio,0,join);
    if(raised && !back) {
      // The shared section at the elbow and its curved outline keep a print
      // crossing the fold connected. Farther up the forearm, it hides the bicep.
      const turn=[[143,121,129.4,137.0],[148,128,130.3,137.7],[144,136,131.1,137.1],[137,139,131.4,136.0]];
      const forearm=cut==='long' ? [[126,142,119,120],[114,145,124,108],[99,150,141,93]]
        : [[126,143,118,120],[114,146,124,108],[99,151,142,93]];
      const lower=[routes[index].at(-1),...turn,...forearm];
      map=bentSleeve(map,strip(lower,fraction,true,geometry,ratio,join,1),geometry);
    }
    map.useSleeveMask=back || (model!=='male' && model!=='female');
    return map;
  }
  window.SBStudioSleeveMap=Object.freeze({create});
})();
