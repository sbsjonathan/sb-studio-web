(() => {
  'use strict';

  const rearPlates = window.SB_BACK_PHOTOS = Object.create(null);
  const pendingBack = new Map();
  const prepareFront = window.SB_PREPARE_MEDIA;

  // Portable image modules also work when the editor is opened from a local folder.
  window.SB_PREPARE_MEDIA = (id, side, wear = 'short') => {
    if (side !== 'back') return prepareFront(id, side, wear);
    if (window.SB_PHOTOS?.[id]?.back && wear === 'short') return Promise.resolve();
    const key = id+'/'+wear;
    if (rearPlates[key]) return Promise.resolve();
    if (!window.SB_MODELS.some(model=>model.id===id) || !['short','long','jacket'].includes(wear)) {
      return Promise.reject(new Error('Referência de costas desconhecida.'));
    }
    if (!pendingBack.has(key)) {
      const loading = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = 'assets/photo-back/'+id+'-'+wear+'.js';
        script.onload = () => {script.remove();rearPlates[key] ? resolve() : reject(new Error('Referência de costas inválida.'));};
        script.onerror = () => {script.remove();reject(new Error('A referência de costas não pôde ser carregada.'));};
        document.head.append(script);
      }).finally(()=>pendingBack.delete(key));
      pendingBack.set(key,loading);
    }
    return pendingBack.get(key);
  };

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
      return {src,background:override.background || src,mask:override.mask,printMask:override.printMask,projection:override.projection,technical:false};
    }
    if(side==='back') {
      const back=rearPlates[id+'/'+wear];
      if(!back) throw new Error('A referência de costas ainda não carregou.');
      return {...back,background:back.src,technical:false,studioRegistration:true};
    }
    const plate=window.SB_MEDIA?.[id+'/'+wear];
    if(!plate?.src) throw new Error('Não foi possível abrir a foto desta peça.');
    return {...plate,technical:false,studioRegistration:true};
  };
})();
