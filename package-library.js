(() => {
  'use strict';
  let database;
  const session = new Map();

  function openDatabase() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('sb-studio-estampas', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('catalog', {keyPath:'id'});
        request.result.createObjectStore('packages', {keyPath:'id'});
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db=request.result;
        db.onversionchange=()=>{db.close();database=undefined;};
        resolve(db);
      };
    });
    return database;
  }
  async function read(store, id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const table = tx.objectStore(store);
      const request = id === undefined ? table.getAll() : table.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function list() {
    let stored;
    try { stored = await read('catalog'); } catch { stored = []; }
    const combined = new Map(stored.map(meta => [meta.id,meta]));
    for (const [id,record] of session) combined.set(id,record.meta);
    return [...combined.values()].sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
  }
  async function thumbnail(pkg) {
    const part = Object.values(pkg.sides).find(layers => layers.length)?.[0];
    const image = pkg.images.find(item => item.id===part?.imageId);
    if (!image) throw new Error('A estampa precisa de pelo menos um elemento na peça.');
    const img = new Image();
    img.src = image.src;
    await img.decode();
    const factor = Math.min(1,240/img.naturalWidth,130/img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(img.naturalWidth*factor));
    canvas.height = Math.max(1,Math.round(img.naturalHeight*factor));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/png');
  }
  async function store(pkg) {
    const id = 'pkg-'+pkg.id;
    const revision = Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>n.toString(36)).join('-');
    const meta = {id,name:pkg.name,mainSrc:await thumbnail(pkg),imported:true};
    const record = {id,revision,pkg};
    let db;
    try { db = await openDatabase(); } catch {
      session.set(id,{meta,record});
      return {meta,revision,temporary:true};
    }
    await new Promise((resolve,reject) => {
      const tx = db.transaction(['catalog','packages'],'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(new Error('O navegador não conseguiu guardar a estampa. Confira o espaço disponível.'));
      tx.objectStore('catalog').put(meta);
      tx.objectStore('packages').put(record);
    });
    return {meta,revision,temporary:false};
  }
  async function get(id) {
    if (id.startsWith('uniforme-')) return window.SBUniformCatalog.get(id);
    const record = session.get(id)?.record || await read('packages',id);
    if (!record) throw new Error('Abra novamente o arquivo desta estampa.');
    window.SBPackage.restoreLegacySignatures(record.pkg);
    await window.SBHemLegacy?.restoreWholePages(record.pkg);
    await window.SBFraseLegacy?.restore(record.pkg);
    return record;
  }
  window.SBPackageLibrary = {list,store,get};
})();
