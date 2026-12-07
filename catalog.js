// Prepared from the same Corel pages and placement rules as the Mockup SB editor.
(() => {
  'use strict';
  const entries = window.SBCorelUniformes.map(art => {
    const code = art.fileName.slice(0, 2);
    return {id:'uniforme-' + code, code, name:art.title, description:art.fileName,
      mainSrc:art.thumbnail, revision:art.revision};
  });
  const pending = new Map();
  function get(id) {
    const art = entries.find(item => item.id === id);
    if (!art) return Promise.reject(Error('Esta estampa não está na coleção de uniformes.'));
    if (pending.has(id)) return pending.get(id).promise;
    const slot = {};
    const script = document.createElement('script');
    slot.promise = new Promise((resolve, reject) => {
      slot.receive = (revision, pkg) => {
        if (revision === art.revision) resolve({id, revision, pkg});
        else reject(Error('A versão desta estampa mudou. Reabra o aplicativo para atualizar a coleção.'));
      };
      script.onload = () => reject(Error('O arquivo da estampa está incompleto.'));
      script.onerror = () => reject(Error('Não foi possível carregar ' + art.name + '.'));
    }).finally(() => { pending.delete(id); script.remove(); });
    pending.set(id, slot);
    script.src = 'assets/uniformes-studio/' + art.code + '.js';
    document.head.append(script);
    return slot.promise;
  }
  window.SBUniformCatalog = Object.freeze({
    entries, get, receive:(id, revision, pkg) => pending.get(id)?.receive(revision, pkg)
  });
})();
