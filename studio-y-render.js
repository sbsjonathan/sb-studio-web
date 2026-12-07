(() => {
  'use strict';

  const defaultModels = Object.freeze({'05':'photo-one', '06':'photo-two'});
  const catalog = window.SBStudioYCollection.map(({id,name,thumbnail,thumbnails}) => ({id,name,thumbnail,thumbnails}));
  const projects = new Map(window.SBStudioYCollection.map(entry => [entry.id,entry]));
  const imported = new Map();
  const catalogueRequests = new Map();
  let importNumber = 0;

  function getPackage(id) {
    if (id === 'none') return null;
    if (imported.has(id)) return imported.get(id);
    if (!catalogueRequests.has(id)) {
      const entry = projects.get(id);
      if (!entry) throw new Error('Esta estampa não está na coleção.');
      const script = document.createElement('script');
      const load = new Promise((resolve,reject) => {
        script.onload = () => {
          const record = script.studioYProject;
          if (record?.id === id && record.revision === entry.revision && record.pkg) resolve(record.pkg);
          else reject(new Error('A coleção mudou. Reabra o simulador para atualizar as estampas.'));
        };
        script.onerror = () => reject(new Error('Não foi possível carregar '+entry.name+'.'));
        script.src = entry.src+'?v='+entry.revision;
        document.head.append(script);
      }).finally(() => script.remove()).catch(error => {
        catalogueRequests.delete(id);
        throw error;
      });
      catalogueRequests.set(id,load);
    }
    return catalogueRequests.get(id);
  }

  async function importArt(file, side = 'front') {
    if (!['front','back'].includes(side)) throw new Error('Escolha frente ou costas.');
    const api = window.SBPackage;
    let pkg;
    if (/\.sbe?stampa(?:\.json)?$/i.test(file.name)) {
      const filename = file.name.replace(/\.sbstampa(?=\.json$|$)/i,'.sbestampa');
      pkg = await api.read(filename===file.name ? file : new File([file],filename,{type:file.type}));
    } else {
      const image = await api.importImage(file);
      pkg = api.create(image.name);
      // Plain artwork has no placement. Fit it within the chest, including
      // very tall designs. Calibrated packages retain their own measurements.
      const {widthCm,lengthCm} = pkg.reference;
      const w = Math.min(.4, .38*lengthCm*image.width/(widthCm*image.height));
      api.addImage(pkg,image,side,{w});
    }
    const other = side==='front' ? 'back' : 'front';
    if (!pkg.sides[side]?.length && pkg.sides[other]?.length) side = other;
    const first = pkg.sides[side][0] || pkg.sides.leftSleeve?.[0] || pkg.sides.rightSleeve?.[0];
    if (!first) throw new Error('O arquivo está sem estampas.');
    const asset = pkg.images.find(image => image.id===first.imageId);
    const image = new Image();
    image.src = asset.src;
    await image.decode();
    const preview = document.createElement('canvas');
    const fit = Math.min(1,160/image.naturalWidth,110/image.naturalHeight);
    preview.width = Math.max(1,Math.round(image.naturalWidth*fit));
    preview.height = Math.max(1,Math.round(image.naturalHeight*fit));
    preview.getContext('2d').drawImage(image,0,0,preview.width,preview.height);
    const id = 'import-'+(++importNumber);
    imported.set(id,pkg);
    return {id,name:pkg.name,thumbnail:preview.toDataURL('image/png'),side};
  }

  function create(canvas, {models = defaultModels} = {}) {
    const target = canvas.getContext('2d',{alpha:false});
    const firstModel = Object.keys(models)[0];
    let slot, sequence = 0, pending;

    function openView(model, side) {
      const key = model+'/'+side;
      if (slot?.key===key) return slot.promise;
      const next = {key};
      slot = next;
      next.promise = (async () => {
        await window.SB_PREPARE_MEDIA(model,side,'short');
        if (slot!==next) return null;
        const plate = window.SB_PLATES(model,side,'short');
        const buffer = document.createElement('canvas');
        const scene = await window.Mockup.mount(buffer,{
          ...plate,plate:plate.src,garment:'short',model,side,deferFirstFrame:true
        });
        next.scene = scene;
        return {scene,buffer};
      })().catch(error => {
        if (slot===next) slot = null;
        throw error;
      });
      return next.promise;
    }

    async function paint({model=firstModel,side='front',fabric='black',artwork='none',ink='original',material='cotton'}, ticket) {
      if (!Object.hasOwn(models,model) || !['front','back'].includes(side)) throw new Error('Escolha uma das duas poses.');
      const pose = models[model];
      const [view,pkg] = await Promise.all([openView(pose,side),getPackage(artwork)]);
      if (ticket!==sequence) return false;
      const {scene,buffer} = view;
      scene.setReference(pkg?.reference || null,side,pose);
      const faces = pkg?.reference ? [side,'leftSleeve','rightSleeve'] : [side];
      const layers = pkg ? faces.flatMap(face => window.SBPackage.getLayers(pkg,pose,face,'short')) : [];
      await scene.set({fabric,material,ink,garment:'short',layers});
      if (ticket!==sequence) return false;
      if (canvas.width!==buffer.width) canvas.width = buffer.width;
      if (canvas.height!==buffer.height) canvas.height = buffer.height;
      target.drawImage(buffer,0,0);
      return true;
    }

    function render(settings = {}) {
      const ticket = ++sequence;
      slot?.scene?.cancelPending();
      pending = paint(settings,ticket).catch(error => {
        if (ticket!==sequence) return false;
        throw error;
      });
      return pending;
    }

    async function exportPNG() {
      if (!pending) throw new Error('Escolha uma foto para salvar.');
      // Color changes can arrive while a model or package is loading.
      let frame;
      do { frame = pending; await frame; } while (frame!==pending);
      return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) :
        reject(new Error('Não foi possível salvar a foto.')), 'image/png'));
    }
    return {render,exportPNG};
  }

  window.SBPhotoStudioRender = Object.freeze({catalog,fabrics:window.Mockup.fabrics,create,importArt});
  window.StudioYRender = window.SBPhotoStudioRender;
})();
