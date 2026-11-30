(() => {
  'use strict';

  const paperWidth = 1536;
  const paperHeight = 1024;
  const backViews = new Map();

  const male = {
    neck: 90, shoulder: 235, shoulderY: 169, tip: 421, tipY: 355,
    cuff: 313, cuffY: 446, pit: 222, pitY: 358, waist: 222,
    hip: 237, hemY: 925
  };
  const female = {
    neck: 87, shoulder: 212, shoulderY: 172, tip: 374, tipY: 316,
    cuff: 286, cuffY: 395, pit: 202, pitY: 325, waist: 157,
    hip: 222, hemY: 918
  };

  function stroke(ctx, path, color, width, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(path);
    ctx.setLineDash([]);
  }

  function draftingPaper(ctx) {
    const wash = ctx.createRadialGradient(718, 408, 150, 768, 498, 950);
    wash.addColorStop(0, '#eeeae1');
    wash.addColorStop(1, '#dcd6c9');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, paperWidth, paperHeight);

    for (const step of [24, 120]) {
      const grid = new Path2D();
      for (let x = 48.5; x < paperWidth; x += step) {
        grid.moveTo(x, 0);
        grid.lineTo(x, paperHeight);
      }
      for (let y = 32.5; y < paperHeight; y += step) {
        grid.moveTo(0, y);
        grid.lineTo(paperWidth, y);
      }
      stroke(ctx, grid, step === 24 ? 'rgba(89,76,53,.055)' : 'rgba(89,76,53,.10)', 1);
    }
    const centerline = new Path2D('M768 56 V968');
    stroke(ctx, centerline, 'rgba(100,82,56,.30)', 1, [12, 5, 2, 5]);
  }

  function outline(s) {
    const { neck:n, shoulder:a, shoulderY:b, tip:c, tipY:d, cuff:e, cuffY:f,
      pit:g, pitY:h, waist:w, hip:i, hemY:j } = s;
    return new Path2D(`
      M ${-n} 106 Q 0 132 ${n} 106
      C ${n + 29} 116 ${a - 32} ${b - 20} ${a} ${b}
      Q ${a + 29} ${b + 13} ${c} ${d}
      L ${e} ${f} Q ${g + 41} ${h + 39} ${g} ${h}
      C ${g - 4} ${h + 95} ${w} 530 ${w} 611
      C ${w} 710 ${i - 4} 814 ${i} ${j}
      Q 0 ${j + 27} ${-i} ${j}
      C ${-i + 4} 814 ${-w} 710 ${-w} 611
      C ${-w} 530 ${-g + 4} ${h + 95} ${-g} ${h}
      Q ${-g - 41} ${h + 39} ${-e} ${f}
      L ${-c} ${d} Q ${-a - 29} ${b + 13} ${-a} ${b}
      C ${-a + 32} ${b - 20} ${-n - 29} 116 ${-n} 106 Z`);
  }

  function drawShoulderAndSleeve(ctx, s, sign) {
    ctx.save();
    ctx.scale(sign, 1);
    const arm = new Path2D(`M ${s.shoulder} ${s.shoulderY}
      C ${s.shoulder - 16} ${s.shoulderY + 54}
        ${s.pit - 21} ${s.pitY - 37} ${s.pit} ${s.pitY}`);
    stroke(ctx, arm, '#2d5957', 2.1);
    ctx.save();
    ctx.translate(4, 0);
    stroke(ctx, arm, '#64918a', 1.2, [3.6, 2.8]);
    ctx.restore();
    for (const inset of [11, 15]) {
      const cuff = new Path2D(`M ${s.cuff - inset * .68} ${s.cuffY - inset * .78}
        L ${s.tip - inset * .68} ${s.tipY - inset * .78}`);
      stroke(ctx, cuff, '#618b84', 1.6, [3.6, 2.8]);
    }
    const shoulder = new Path2D(`M ${s.neck} 111
      C ${s.neck + 29} 120 ${s.shoulder - 32} ${s.shoulderY - 15} ${s.shoulder} ${s.shoulderY + 4}`);
    stroke(ctx, shoulder, '#668e88', 1.45, [3.6, 2.8]);
    ctx.restore();
  }

  function longOutline(s) {
    const edge=s.hip+112, inner=s.hip+24;
    return new Path2D(`M ${-s.neck} 106 Q 0 132 ${s.neck} 106
      Q ${s.shoulder-24} 144 ${s.shoulder} ${s.shoulderY}
      C ${s.shoulder+53} 265 ${edge+8} 580 ${edge} 889 L ${inner} 903
      Q ${inner-19} 629 ${s.pit} ${s.pitY}
      C ${s.pit} 484 ${s.waist-7} 615 ${s.waist} 671 L ${s.hip} ${s.hemY}
      Q 0 ${s.hemY+27} ${-s.hip} ${s.hemY} L ${-s.waist} 671
      C ${-s.waist+7} 615 ${-s.pit} 484 ${-s.pit} ${s.pitY}
      Q ${-inner+19} 629 ${-inner} 903 L ${-edge} 889
      C ${-edge-8} 580 ${-s.shoulder-53} 265 ${-s.shoulder} ${s.shoulderY}
      Q ${-s.shoulder+24} 144 ${-s.neck} 106 Z`);
  }
  function technicalBack(model, angle, wear) {
    const key = [model,angle,wear].join('/');
    if (backViews.has(key)) return backViews.get(key);
    const cut = model === 'female' ? female : male;
    const hoodie=wear==='jacket', long=wear!=='short';
    const s=hoodie ? {...cut,waist:cut.hip+6,hip:cut.hip+17,shoulder:cut.shoulder+15} : cut;
    const canvas = document.createElement('canvas');
    canvas.width = paperWidth;
    canvas.height = paperHeight;
    const ctx = canvas.getContext('2d');
    draftingPaper(ctx);
    ctx.translate(paperWidth / 2, 0);
    const rad = angle * Math.PI / 180;
    const horizontal = Math.cos(rad), slope = Math.sin(rad) * .13;
    ctx.transform(horizontal,slope,0,1,0,0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const garment = long ? longOutline(s) : outline(s);

    // Cool-channel separation is the garment mask used by the fabric renderer.
    const fabric = ctx.createLinearGradient(-s.tip, 160, s.tip, 800);
    fabric.addColorStop(0, '#437470');
    fabric.addColorStop(.43, '#51837d');
    fabric.addColorStop(1, '#40716e');
    ctx.fillStyle = fabric;
    ctx.save();
    ctx.shadowColor = 'rgba(57,47,32,.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fill(garment);
    ctx.restore();
    stroke(ctx, garment, '#345c58', 2.5);

    ctx.save();
    ctx.clip(garment);
    const collar = new Path2D(`M ${-s.neck} 106 Q 0 132 ${s.neck} 106
      L ${s.neck + 7} 119 Q 0 151 ${-s.neck - 7} 119 Z`);
    ctx.fillStyle = '#457570';
    ctx.fill(collar);
    stroke(ctx, collar, '#375e5b', 1.6);
    const neckStitch = new Path2D(`M ${-s.neck - 8} 123 Q 0 155 ${s.neck + 8} 123`);
    stroke(ctx, neckStitch, '#739a91', 1.4, [3.6, 2.8]);
    if (long) {
      for(const sign of [-1,1]){
        ctx.save();ctx.scale(sign,1);
        stroke(ctx,new Path2D(`M ${s.shoulder} ${s.shoulderY} Q ${s.pit-22} 253 ${s.pit} ${s.pitY}`),'#386360',2);
        const rise=hoodie ? 49 : 13;
        stroke(ctx,new Path2D(`M ${s.hip+22} ${903-rise} L ${s.hip+115} ${889-rise}`),'#345c58',2);
        ctx.restore();
      }
    } else {
      drawShoulderAndSleeve(ctx, s, -1);
      drawShoulderAndSleeve(ctx, s, 1);
    }
    for (const inset of (hoodie ? [13,53] : [12,17])) {
      const hem = new Path2D(`M ${-s.hip} ${s.hemY - inset}
        Q 0 ${s.hemY + 27 - inset} ${s.hip} ${s.hemY - inset}`);
      stroke(ctx, hem, '#6b938b', 1.5, [3.6, 2.8]);
    }
    ctx.restore();
    if (hoodie) {
      const hood=new Path2D('M-95 106 Q-84 62 0 63 Q85 62 96 108 Q139 196 89 242 Q53 279 0 299 Q-62 277 -99 238 Q-136 202 -95 106Z');
      ctx.fillStyle='#437773';ctx.fill(hood);stroke(ctx,hood,'#345c58',2.8);
      stroke(ctx,new Path2D('M0 64 Q-17 160 0 296'),'#608c85',1.8,[4,3]);
    }

    const src = canvas.toDataURL('image/png');
    const result = {src,background:src,technical:true};
    if (angle || long) {
      const w = model === 'male' ? 840 : 746, h = model === 'male' ? 835 : 828;
      result.projection = {u:[0,1],v:[0,1],aspect:w/h,
        points:[0,1].map(v=>[0,1].map(u=>{
          const x=(u-.5)*w;
          return [(paperWidth/2+horizontal*x)/paperWidth,(105+v*h+slope*x)/paperHeight];
        }))};
    }
    backViews.set(key, result);
    return result;
  }

  // A photographic plate can be registered before or after loading this file.
  // window.SB_PHOTOS = { female: { back: { src: dataUrl, background: optionalUrl } } };
  // A plain source URL is also supported in place of the object.
  // Slot IDs are also used in saved packages and per-pose adjustments.
  window.SB_MODELS = [
    {id:'male',body:'male',name:'Manequim masculino',caption:'Masculino · frontal',file:'masculino-frontal',yaw:0},
    {id:'male-left',body:'male',name:'Masculino · três quartos esquerdo',caption:'Masculino · ¾ esquerdo',file:'masculino-tres-quartos-esquerdo',yaw:-34},
    {id:'female',body:'female',name:'Modelo · cabelo ao vento',caption:'Modelo · cabelo ao vento',file:'modelo-cabelo-ao-vento',yaw:-10},
    {id:'female-right',body:'female',name:'Modelo · mão no colar',caption:'Modelo · mão no colar',file:'modelo-mao-no-colar',yaw:0},
    {id:'photo-one',body:'female',name:'Modelo · pose frontal',caption:'Modelo · pose frontal',file:'modelo-pose-frontal',yaw:0},
    {id:'photo-two',body:'female',name:'Modelo · em movimento',caption:'Modelo · em movimento',file:'modelo-em-movimento',yaw:24}
  ];
  window.SB_PLATES = (id, side, wear='short') => {
    const preset=window.SB_MODELS.find(p=>p.id===id);
    const model=preset?.body;
    if (model !== 'male' && model !== 'female') throw new Error('Modelo de camiseta desconhecido.');
    if (side !== 'front' && side !== 'back') throw new Error('Vista de camiseta desconhecida.');
    const override=window.SB_PHOTOS?.[id]?.[side];
    if(override && wear==='short'){
      const src=typeof override==='string' ? override : override.src;
      return {src,background:override.background || src,mask:override.mask,projection:override.projection,technical:false};
    }
    if(side==='back') return technicalBack(model,preset.yaw,wear);
    const plate=window.SB_MEDIA?.[id+'/'+wear];
    if(!plate?.src) throw new Error('Não foi possível abrir a foto desta peça.');
    return {...plate,technical:false};
  };
})();
