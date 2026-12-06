(() => {
  'use strict';
  let database;
  function open() {
    if (!database) database = new Promise((resolve,reject) => {
      const request=indexedDB.open('sb-mockup-edicao',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('rascunhos');
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>{db.close(); database=null;};
        resolve(db);
      };
      request.onerror=()=>reject(request.error);
    });
    return database;
  }
  async function read() {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const request=db.transaction('rascunhos').objectStore('rascunhos').get('atual');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  async function save(draft) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('rascunhos','readwrite');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      tx.objectStore('rascunhos').put(draft,'atual');
    });
  }
  window.SBMockupDraft={read,save};
})();
