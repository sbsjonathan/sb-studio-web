// Torso seams traced on the photographic plates. Coordinates use a 360 x 240
// survey of the whole photo, independent of the garment cutout or preview size.
(() => {
  'use strict';

  // Each transverse row is [left seam X/Y, centre of the garment X/Y, right seam X/Y].
  // The top is the shoulder datum of the flat pattern. The neckline, hands, hair and
  // hood can obscure it. The hem follows the fabric, including the tucked/pulled side.
  const front = {
    male: {
      short: [[120,44,179,26,236,44],[124,67,179,65,233,67],[126,109,179,108,230,109],
        [123,152,179,152,233,152],[121,189,179,190,234,189],[121,221,179,223,235,221]],
      long: [[122,44,179,26,237,44],[126,68,179,65,232,68],[129,108,179,108,229,108],
        [128,152,179,152,229,152],[125,189,179,190,232,189],[124,221,179,223,234,221]],
      jacket: [[122,43,180,26,235,43],[127,67,179,65,232,67],[129,109,179,108,230,109],
        [125,151,179,151,231,151],[121,187,179,188,235,187],[125,220,179,221,232,220]]
    },
    'male-left': {
      // The third row follows the inward bend of the armhole on each cut,
      // between the sloping shoulder seam and the opening below the chest.
      short: [[135,51,165,24,223,48],[131,67,157,64,204,63],[130,81,153,79,199,77],[130,109,152,105,204,103],
        [128,151,153,151,209,150],[126,187,155,188,210,188],[126,219,157,222,211,222]],
      long: [[135,51,165,24,222,47],[131,67,157,64,203,63],[131,81,153.5,79,200,77],[133,109,153,105,205,103],
        [131,151,153,151,208,150],[129,187,155,188,208,188],[127,219,157,222,210,221]],
      jacket: [[132,50,165,24,224,52],[128,66,156,63,201,63],[128,79,151.7,77,197.5,75],[129,106,152,103,201,102],
        [125,147,152,148,206,148],[125,183,154,184,210,184],[130,213,157,216,210,215]]
    },
    female: {
      short: [[140,98,174,85,215,98],[141,114,171,114,211,115],[145,144,172,145,213,146],
        [143,174,173,176,215,177],[136,201,176,203,222,204],[134,220,179,228,227,223]],
      long: [[140,98,174,85,215,98],[141,114,171,114,212,115],[144,144,172,145,213,146],
        [143,175,173,177,215,178],[137,201,176,204,223,205],[134,222,179,228,227,223]],
      jacket: [[140,98,174,84,215,97],[140,113,172,112,215,114],[143,142,170,143,213,144],
        [141,172,170,174,214,175],[136,199,171,200,222,201],[135,218,172,224,224,220]]
    },
    'female-right': {
      short: [[139,79,176,69,215,81],[144,96,177,97,214,98],[144,126,176,127,206,128],
        [138,156,173,157,204,159],[132,183,170,184,209,185],[130,200,168,206,210,205]],
      long: [[139,79,176,69,215,81],[143,96,177,97,214,98],[143,126,176,127,206,128],
        [138,156,173,157,204,159],[132,183,170,184,209,185],[130,200,168,206,210,204]],
      jacket: [[139,79,178,68,216,81],[144,95,178,95,215,97],[144,124,177,125,207,127],
        [138,153,176,155,205,157],[132,179,175,180,209,182],[130,198,173,202,211,200]]
    },
    'photo-one': {
      short: [[149,76,186,63,215,73],[151,88,188,86,214,85],[153,114,188,112,213,111],
        [150,139,187,137,213,131],[147,160,184,159,215,145],[144,176,180,178,215,154]],
      long: [[148,76,186,63,215,73],[151,88,188,86,214,85],[152,114,188,112,212,111],
        [149,139,187,137,212,131],[145,160,184,159,215,145],[144,174,180,177,215,154]],
      jacket: [[147,75,186,62,216,73],[150,87,187,85,215,85],[151,112,188,110,212,110],
        [148,136,187,134,211,129],[145,157,184,155,213,142],[144,174,180,174,214,153]]
    },
    'photo-two': {
      short: [[145,84,181,70,209,84],[155,92,190,95,209,97],[152,119,194,121,214,122],
        [147,147,193,148,208,150],[141,168,191,172,209,173],[142,194,189,193,210,190]],
      long: [[145,84,181,70,210,84],[155,92,190,95,210,97],[153,119,194,121,213,122],
        [149,147,193,148,208,150],[143,168,191,172,209,173],[141,194,189,193,210,190]],
      jacket: [[144,85,181,69,210,84],[153,92,190,94,209,96],[155,117,193,119,211,120],
        [144,144,192,147,210,148],[140,166,191,171,211,172],[142,190,189,192,210,190]]
    }
  };

  // Fraction of the print panel actually facing the camera. On the turned poses
  // the far side disappears beyond the outline; the side seam on the near side
  // is still visible. Back shots reverse the turn.
  const rotations = {
    male: [0, 0], 'male-left': [-34, 34], female: [-10, 8],
    'female-right': [0, 2], 'photo-one': [3, -3], 'photo-two': [24, -23]
  };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function rearRows(definition) {
    const middle = definition?.u.indexOf(.5);
    if (!(middle >= 0)) return null;
    // Every rear photograph already carries individual shoulder, armhole, waist
    // and hem landmarks; in particular use the CUT's outline at the hood and hem.
    return definition.points.map(row => [row[0], row[middle], row[row.length-1]]
      .flatMap(([x,y]) => [360*x, 240*y]));
  }

  // Monotone cubic easing across the ribcage: at the centre both halves have the
  // same physical tangent. Their endpoints are the photographed side seams. A
  // flat badge at the sternum therefore keeps its proportions and text turns
  // progressively away from the camera towards either armhole.
  function wrap(q, tangent) {
    const flat = .13;
    if (q <= flat) return tangent*q;
    const rest = 1-tangent*flat, w=(q-flat)/(1-flat);
    const a=tangent*(1-flat)/rest, b=clamp(3-2*a,.12,1.2);
    return tangent*flat + rest*w*(a+w*(3-2*a-b+w*(a+b-2)));
  }

  // Across the facing pectorals a centimetre of ink follows the same ruler
  // horizontally and vertically. Reserve the remaining fabric for the roll
  // towards the side seam, with a continuous tangent and no fold-over.
  function chestWrap(q, tangent) {
    const flat = Math.min(.75, .91/tangent);
    if (q <= flat) return tangent*q;
    const rest = 1-tangent*flat;
    const t = (q-flat)/(1-flat), slope = tangent*(1-flat)/rest;
    return tangent*flat + rest*slope*t/(1+(slope-1)*t);
  }

  function smoothstep(start,end,x) {
    const t = clamp((x-start)/(end-start),0,1);
    return t*t*(3-2*t);
  }

  // Shape-preserving splines between the measured rows. A narrowing waist or
  // a raised hem must not cause a kink through text or overshoot a side seam.
  function interpolateRows(levels, rows) {
    const secants = rows.slice(1).map((row,i) =>
      row.map((value,k) => (value-rows[i][k])/(levels[i+1]-levels[i])));
    const slopes = rows.map((row,i) => row.map((_,k) => {
      if (i===0) return secants[0][k];
      if (i===rows.length-1) return secants[i-1][k];
      const before = secants[i-1][k], after = secants[i][k];
      return before*after > 0 ? 2*before*after/(before+after) : 0;
    }));
    const v = [], samples=[];
    for (let i=0;i<rows.length-1;i++) {
      const span=levels[i+1]-levels[i];
      for (let n=0;n<3;n++) {
        const t=n/3, h=t*t*(3-2*t);
        v.push(levels[i]+t*span);
        samples.push(rows[i].map((a,k) => a*(1-h)+rows[i+1][k]*h +
          span*t*(1-t)*((1-t)*slopes[i][k]-t*slopes[i+1][k])));
      }
    }
    v.push(1);samples.push(rows[rows.length-1]);
    return {v,samples};
  }

  // Use centimetres along the pictured centreline. Some rear reference rows are
  // crowded near the neck for tracing; their spacing is not a physical ruler.
  function measuredLevels(rows) {
    let total = 0;
    const distances = rows.map((row,i) => {
      if (i) total += Math.hypot(row[2]-rows[i-1][2], row[3]-rows[i-1][3]);
      return total;
    });
    return distances.map(distance => distance/total);
  }

  // Ink on the upper torso sits on one continuous fabric panel. A shoulder
  // seam or a narrowing armhole limits its visibility, not the width of a
  // letter. Keep the chest ruler fixed in the local camera plane. Fit the
  // changing outline separately, and let the hem follow the pose below it.
  function shortSleevePanel(geometry, rows, levels, aspect, yaw, chestScale, nearChest) {
    const chestV = .31;
    const rowIndex = levels.findIndex(level => level >= chestV);
    const fraction = (chestV-levels[rowIndex-1])/(levels[rowIndex]-levels[rowIndex-1]);
    const chest = rows[rowIndex-1].map((a,k) => a + fraction*(rows[rowIndex][k]-a));
    const [lx,ly,cx,cy,rx,ry] = chest;
    const shoulder = rows[0], hem = rows.at(-1);
    const length = Math.hypot(hem[2]-shoulder[2],hem[3]-shoulder[3]);
    const angle = yaw*Math.PI/180, hidden = Math.abs(yaw)/180;
    const start = yaw<0 ? hidden : 0, end = yaw>0 ? 1-hidden : 1;
    const u = Array.from({length:33},(_,i) => i<16 ? start+(.5-start)*i/16 : .5+(end-.5)*(i-16)/16);
    // Above the waist straight rulings need only their ends. Sample the
    // transition more closely, including both ends of its smooth interval.
    const v = [0,.21,.43,.48,.53,.58,.63,.68,.73,.78,.83,.86,.93,1];
    const chestLean = -clamp((ry-ly)/(rx-lx),-.08,.08);
    const roundChest = s => aspect*(Math.sin(angle+.78*(s-.5))-Math.sin(angle))/.78;
    // Fit the ruler once to BOTH photographed armholes. If a posed torso
    // occupies less of the frame, a logo inside the panel must still appear
    // inside its seam. Keep this scale for the whole upper print field.
    const armholes = rows.filter((_,i) => i>0 && levels[i]<.58);
    let leftRoom = cx-lx, rightRoom = rx-cx;
    for (const [left,,middle,y,right] of armholes) {
      const axis = cx + (y-cy)*chestLean;
      leftRoom = Math.min(leftRoom,axis-left,middle-left);
      rightRoom = Math.min(rightRoom,right-axis,right-middle);
    }
    const leftScale = leftRoom/-roundChest(start), rightScale = rightRoom/roundChest(end);
    const down = nearChest ? length*chestScale :
      Math.min(length*Math.max(.88,chestScale), 1.04*Math.min(leftScale,rightScale));
    function transverse(s) {
      if (nearChest) {
        // In this three-quarter view the right-hand pectoral faces the lens.
        // Use the photographed distance to its armhole as the transverse ruler.
        const nearWidth = rx-cx, tangent = Math.cos(angle)**2;
        if (s>=.5) {
          const q = (s-.5)/(end-.5);
          return nearWidth*(tangent*q+(1-tangent)*q*q*(3-2*q));
        }
        const q = (.5-s)/(.5-start), farWidth = cx-lx;
        return -farWidth*wrap(q,clamp(tangent*nearWidth*(.5-start)/((end-.5)*farWidth),.25,2.2));
      }
      // Orthographic view of a gently rounded panel. The angular span is
      // modest on the chest; at three quarters the far side rolls out of sight.
      const scale = s<.5 ? leftScale : rightScale;
      const q = s<.5 ? (.5-s)/(.5-start) : (s-.5)/(end-.5);
      return down*roundChest(s)*(1-Math.max(0,1-scale/down)*q**4);
    }
    // The torso faces the camera squarely at the chest. Introduce the small
    // change of perspective towards the hem in both axes together.
    const hemDepth = down*(1-chestV)/(hem[3]-cy);
    const perspective = (hemDepth-1)/(1-chestV);
    const hemLean = (hem[2]-cx)/(hem[3]-cy);
    const points = v.map(t => {
      const dv = t-chestV, f = clamp((t-.43)/.43,0,1);
      const lower = f*f*(3-2*f), rate = 6*f*(1-f)/.43;
      const depth = 1+lower*perspective*dv;
      const lean = chestLean+lower*(hemLean-chestLean);
      // The transverse direction stays perpendicular to the moving centreline,
      // including where the pose leans over a hip.
      const crossLean = clamp(lean + (hemLean-chestLean)*rate*dv*depth/(1-rate*perspective*dv*dv),-.16,.16);
      return u.map(s => {
        const dx = transverse(s);
        const q = s<.5 ? (.5-s)/(.5-start) : (s-.5)/(end-.5);
        const across = dx/depth, along = dv*down/depth;
        const x = cx+lean*along+across;
        const y = cy+along-crossLean*across+q*q*length*.0018/depth;
        return [x/360,y/240];
      });
    });
    const clipRows = rows.map(([x0,y0,,yc,x1,y1],i) => {
      // At the neckline and the tucked hem the actual cloth mask supplies
      // the curved top and bottom edges inside the two side seams.
      if (!i) y0 = y1 = Math.min(y0,y1,yc);
      if (i===rows.length-1) y0 = y1 = Math.max(y0,y1,yc);
      return [x0/360,y0/240,x1/360,y1/240];
    });
    return window.GarmentProjection.create({u,v,points,clipRows},geometry);
  }

  function create(_shirt, geometry, options, model, face) {
    if (options.technical || !Object.hasOwn(front, model)) return null;
    const back = face === 'back', cut = options.garment || 'short';
    const rows = back ? rearRows(options.projection) : front[model][cut];
    if (!rows) return null;
    const levels = measuredLevels(rows);
    const yaw = rotations[model][back ? 1 : 0];
    const top = rows[0], hem = rows[rows.length-1];
    // One horizontal centimetre at the sternum uses the local vertical scale
    // and the actual project measurements; take yaw into account only once.
    const bodyAspect = Number.isFinite(options.bodyAspect) && options.bodyAspect>0 ? options.bodyAspect : 52/72;
    const length = Math.hypot(hem[2]-top[2],hem[3]-top[3]);
    const yawRad = yaw*Math.PI/180;
    const horizontalScale = bodyAspect*Math.cos(yawRad);
    const facing = back ? 0 : 1-smoothstep(8,24,Math.abs(yaw));
    // The bust can be closer or farther from the camera than the shoulder
    // and hem. Calibrate its local centimetres from the armhole rows in both
    // axes. The outer fifth of the panel continues around the sides.
    const chestHalf = Math.min(...rows.slice(1,3).map(([lx,,cx,,rx]) => Math.min(cx-lx,rx-cx)));
    // In the three-quarter mannequin the left pectoral faces the lens. The
    // far side disappears around the sternum; it cannot be the ruler here.
    const obliqueChest = !back && model === 'male-left';
    const nearTangent = Math.cos(yawRad)**2;
    // The local horizontal scale at the pectoral crest is the derivative of
    // the near-panel cubic at its midpoint, viewed at about half the torso yaw.
    const crestScale = (1+.5*(1-nearTangent))/Math.cos(yawRad/2);
    const chestScale = obliqueChest ? clamp(2*(rows[2][4]-rows[2][2])*crestScale/(length*bodyAspect),.70,1)
      : clamp(chestHalf/(length*horizontalScale*.40),.76,1);
    if (cut==='short') return shortSleevePanel(geometry,rows,levels,bodyAspect,yaw,chestScale,obliqueChest);
    const {v:photoV, samples} = interpolateRows(levels, rows);
    const hidden = Math.abs(yaw)/180;
    const start = yaw < 0 ? hidden : 0, end = yaw > 0 ? 1-hidden : 1;
    const u = Array.from({length:33}, (_,i) =>
      i < 16 ? start + (.5-start)*i/16 : .5 + (end-.5)*(i-16)/16);
    const v = photoV.map(t => t + (t-.31)*(1/chestScale-1)*(obliqueChest ? 1 : facing)*
      smoothstep(.03,.17,t)*(1-smoothstep(.46,.72,t)));
    const points = samples.map(([lx,ly,cx,cy,rx,ry], j) => {
      const lo=Math.max(0,j-1), hi=Math.min(samples.length-1,j+1);
      const scale=Math.hypot(samples[hi][2]-samples[lo][2],samples[hi][3]-samples[lo][3])/(v[hi]-v[lo]);
      const chestTangent = clamp(scale,.68*length,1.24*length)*horizontalScale;
      const slope = clamp((ry-ly)/(rx-lx), -.14, .14);
      const chestBand = smoothstep(.08,.20,v[j])*(1-smoothstep(.50,.70,v[j]));
      const facingChest = facing*chestBand;
      return u.map(s => {
        const left = s < .5, distance = left ? cx-lx : rx-cx;
        const half = left ? .5-start : end-.5;
        const q = Math.abs(s-.5) / half;
        const tangent = clamp(chestTangent*half/distance, .7, 2.2);
        const rounded = wrap(q,tangent);
        let progress = rounded + facingChest*(chestWrap(q,tangent)-rounded);
        if (obliqueChest && chestBand) {
          // Register the near print panel between the sternum and the visible
          // armhole. Its middle faces the lens. Turn the fabric at its ends,
          // and join the far panel with the same tangent at the sternum.
          const nearProgress = left ? wrap(q, clamp(nearTangent*(rx-cx)*half/((end-.5)*distance), .25, 2.2))
            : nearTangent*q + (1-nearTangent)*q*q*(3-2*q);
          progress += chestBand*(nearProgress-progress);
        }
        const dx = (left ? -1 : 1)*distance*progress;
        const edgeY = left ? ly : ry;
        let y = cy + slope*dx + (edgeY-cy-slope*(left ? lx-cx : rx-cx))*progress*progress;
        if (!back && model === 'photo-two' && s<.5 && v[j]>.64) {
          // The lifting front hem is plainly visible over the walking model's jeans.
          const lift = cut === 'jacket' ? 2.3 : 5.8;
          y -= lift*((v[j]-.64)/.36)**2 * Math.sin(Math.PI*q)**2;
        }
        return [(cx+dx)/360, y/240];
      });
    });
    return window.GarmentProjection.create({u,v,points}, geometry);
  }
  window.SBStudioBodyMap = Object.freeze({create});
})();
