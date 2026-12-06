(() => {
  'use strict';

  // Landmarks on the six actual photo plates, in a common 360 × 240 frame.
  // The torso span excludes sleeves. Sleeve rows run from the torso-facing to
  // the outward edge, in screen order (first sleeve is on screen left).
  const poses = {
    male:{span:114, sleeves:[
      [[127,48,120,43],[116,127,80,108]], [[228,48,238,44],[242,126,276,107]]],
      long:[[[124,131,97,128],[112,223,98,224]], [[233,132,258,129],[246,222,260,222]]]},
    'male-left':{span:98, sleeves:[
      [[137,47,133,47],[131,121,114,114]], [[202,43,218,44],[219,125,253,107]]],
      long:[[[126,135,117,128],[116,216,102,215]], [[212,137,238,133],[214,220,231,222]]]},
    female:{span:74, sleeves:[
      [[147,98,141,95],[143,145,132,138]], [[213,98,224,99],[215,145,237,139]]],
      long:[[[141,157,132,153],[119,225,109,222]], [[218,158,235,154],[240,228,253,227]]]},
    'female-right':{span:76, sleeves:[
      [[148,79,138,82],[138,117,120,114]], [[210,84,218,85],[210,130,232,126]]],
      long:[[[132,134,120,135],[164,83,152,78]], [[209,151,226,149],[209,206,221,209]]]},
    'photo-one':{span:71, sleeves:[
      [[150,76,144,80],[151,122,136,119]], [[212,77,219,79],[217,119,231,116]]],
      long:[[[151,136,138,134],[145,183,135,183]], [[216,133,231,129],[215,160,224,160]]]},
    'photo-two':{span:68, sleeves:[
      [[153,84,144,85],[148,131,128,124]], [[208,88,214,92],[214,126,226,121]]],
      long:[[[142,143,127,140],[131,200,118,199]], [[211,141,226,138],[242,174,247,170]]]}
  };

  const median = a => a.sort((x,y) => x-y)[Math.floor(a.length/2)];
  // Register the same cloth surface for the ruler, hit testing and printed ink.
  // Only coarse fold relief bends this mesh; fiber detail remains in the photograph.
  function draped(shirt, geometry, base) {
    const cols=20, rows=26, u=Array.from({length:cols+1},(_,i)=>i/cols), v=Array.from({length:rows+1},(_,i)=>i/rows);
    const reach=Math.max(4,Math.round(shirt.h*.018));
    function luminance(x,y) {
      let sum=0,total=0;
      for(const dy of [-.5,0,.5]) for(const dx of [-.5,0,.5]) {
        const col=Math.round(x+dx*reach), row=Math.round(y+dy*reach);
        if(col<0 || row<0 || col>=shirt.width || row>=shirt.height) continue;
        const i=row*shirt.width+col;
        if(shirt.printMask[i]<180)continue;
        sum+=Math.min(1.55,shirt.illumination[shirt.foldLight[i]]);total++;
      }
      return total ? sum/total : null;
    }
    const points=v.map(t=>u.map(s=>{
      const p=base.project(s,t), x=shirt.left+p.x*shirt.w,y=shirt.top+p.y*shirt.h;
      const fade=Math.min(1,Math.max(0,t)*12,Math.max(0,1-t)*12);
      const l=luminance(x,y);
      const slopeX=l===null ? 0 : (luminance(x+reach,y)??l)-(luminance(x-reach,y)??l);
      const slopeY=l===null ? 0 : (luminance(x,y+reach)??l)-(luminance(x,y-reach)??l);
      const bound=x=>Math.max(-.60,Math.min(.60,x));
      const contour=(2*s-1)**2*(.011+.007*Math.cos(2*Math.PI*t));
      return [(x+.019*shirt.w*bound(slopeX)*fade)/shirt.width,
        (y+shirt.h*fade*(.016*bound(slopeY)-contour))/shirt.height];
    }));
    return window.GarmentProjection.create({u,v,points},geometry);
  }
  function create(shirt, geometry, registration, options, model, face) {
    if (options.studioRegistration) {
      const body = window.SBStudioBodyMap.create(shirt, geometry, options, model, face);
      const sleeves = new Map();
      return {body, sleeve(surface) {
        if (!sleeves.has(surface)) sleeves.set(surface, window.SBStudioSleeveMap.create(shirt, geometry, options, model, face, surface));
        return sleeves.get(surface);
      }};
    }
    const rig = poses[model];
    const yaw = (window.SB_MODELS?.find(p => p.id === model)?.yaw || 0) * Math.PI / 180;
    const technical = Boolean(options.technical), long = options.garment !== 'short' && Boolean(options.garment);
    const asPhoto = p => [(shirt.left+p.x*shirt.w)/shirt.width, (shirt.top+p.y*shirt.h)/shirt.height];
    const original = registration?.project || ((x,y) => ({x,y}));
    const center = v => asPhoto(original(.5,v));
    const torsoWidth = technical ? (model?.startsWith('male') ? 448 : 409)*Math.cos(yaw)/1536 :
      rig ? rig.span/360 : median([.47,.54,.61].map(v => {
        const [cx,cy] = center(v), mid = Math.round(cx*shirt.width), row = Math.floor(cy*shirt.height)*shirt.width;
        let l = mid, r = mid;
        while (l>0 && shirt.mask[row+l]>48) --l;
        while (r<shirt.width-1 && shirt.mask[row+r]>48) ++r;
        return Math.max((r-l)/shirt.width,.42*shirt.w/shirt.width);
      }));
    const arc = 1.38, phase = technical ? 0 : yaw;
    const horizontal = s => (Math.sin(phase+arc*(s-.5))-Math.sin(phase)) /
      (Math.sin(phase+arc*.5)-Math.sin(phase-arc*.5));
    const u = [0,.2,.35,.5,.65,.8,1], v = [0,.10,.25,.40,.54,.68,.84,1];
    const points = v.map(t => {
      const [cx,cy] = center(t);
      const left = asPhoto(original(.3,t)), right = asPhoto(original(.7,t));
      const slope = Math.max(-.22,Math.min(.22,(right[1]-left[1])/Math.max(.01,right[0]-left[0])));
      return u.map(s => {
        const dx = horizontal(s)*torsoWidth;
        return [cx+dx,cy+dx*slope];
      });
    });
    const registeredBody = options.referenceBack && registration ? registration : window.GarmentProjection.create({u,v,points}, geometry);
    const body = draped(shirt,geometry,registeredBody);
    const sleeves = new Map();
    function sleeve(surface) {
      if (sleeves.has(surface)) return sleeves.get(surface);
      const screenLeft = (surface === 'rightSleeve') === (face !== 'back');
      const index = screenLeft ? 0 : 1;
      let rows;
      if (options.referenceBack && registration) {
        // Sleeve layers in earlier packages still follow the rear silhouette of
        // the chosen cut even though new projects are authored on the body.
        rows=(long ? [.10,.51,.95] : [.10,.24,.37]).map((t,j)=>{
          const inner=asPhoto(registration.project(screenLeft ? 0 : 1,t));
          const y=Math.max(0,Math.min(shirt.height-1,Math.round(inner[1]*shirt.height)));
          let x=screenLeft?shirt.left:shirt.left+shirt.w-1;
          const end=Math.round(inner[0]*shirt.width), sign=screenLeft?1:-1;
          while((end-x)*sign>0 && shirt.mask[y*shirt.width+x]<112)x+=sign;
          const outer=(end-sign*Math.max(3,Math.abs(end-x)))/shirt.width;
          return [...inner,outer,inner[1]+(long || j!==2 ? .003 : -.026)];
        });
      } else if (technical || !rig) {
        const male = model?.startsWith('male'), sign = screenLeft ? -1 : 1;
        const shoulder = (male ? 235 : 212)+(options.garment === 'jacket' ? 15 : 0);
        const hip = (male ? 237 : 222)+(options.garment === 'jacket' ? 17 : 0);
        const p = (x,y) => [(768+Math.cos(yaw)*sign*x)/1536,(y+Math.sin(yaw)*.13*sign*x)/1024];
        rows = [[...p(shoulder-8,178),...p(shoulder+5,174)]];
        rows.push(long ? [...p(hip+25,902),...p(hip+109,889)] :
          [...p(male?313:286,male?446:395),...p(male?421:374,male?355:316)]);
      } else {
        rows = [rig.sleeves[index][0], ...(long ? rig.long[index] : [rig.sleeves[index][1]])]
          .map(row => row.map((n,i) => n/(i%2 ? 240 : 360)));
      }
      // The outside of a sleeve is seen edge-on when facing the camera.
      // Clip the hidden half of the panel instead of printing it on the torso.
      const visible = Math.max(.26,Math.min(.92,.57 + (screenLeft ? 1 : -1)*Math.sin(yaw)*.48));
      const reverse = screenLeft;
      const us = [0,.35,.70,1].map(k => reverse ? 1-visible+k*visible : k*visible);
      const vs = rows.length===3 ? [0,.52,1] : [0,1];
      const sleevePoints = rows.map(([ix,iy,ox,oy]) => us.map((s,i) => {
        const r = i/(us.length-1);
        const t = Math.sin((reverse ? 1-r : r)*Math.PI*.47);
        return [ix+(ox-ix)*t, iy+(oy-iy)*t];
      }));
      const map = window.GarmentProjection.create({u:us,v:vs,points:sleevePoints},geometry);
      sleeves.set(surface,map);
      return map;
    }
    return {body,sleeve};
  }
  window.SBPhysicalProjection = Object.freeze({create});
})();
