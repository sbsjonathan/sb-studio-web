(() => {
  'use strict';

  const matchesPackage = name => /\.sbestampa(?:\.json)?$/i.test(name);
  let databasePromise, active = null, volatile = false;
  let rememberedStamps = new Map();
  let pendingStamps = new Map();
  let selectionQueue = Promise.resolve();
  const scans = new Map();

  function database() {
    if (!databasePromise) databasePromise = new Promise(resolve => {
      let req;
      try { req = indexedDB.open('sb-studio-package-folder', 1); }
      catch { resolve(null); return; }
      req.onupgradeneeded = () => {
        req.result.createObjectStore('folder');
        req.result.createObjectStore('imports', {keyPath:'path'});
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); databasePromise = undefined; };
        resolve(db);
      };
    });
    return databasePromise;
  }

  function transaction(db, stores, mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error || new Error('Falha ao guardar a pasta de estampas.'));
      tx.onerror = () => {};
      try { result = work(tx); }
      catch (error) { tx.abort(); reject(error); }
    });
  }

  function setActive(record) {
    if (active?.id !== record?.id) {
      rememberedStamps = new Map();
      pendingStamps = new Map();
    }
    active = record || null;
    return active;
  }

  async function current() {
    if (volatile) return active;
    const db = await database();
    if (db) {
      try {
        const row = await transaction(db, ['folder'], 'readonly', tx => tx.objectStore('folder').get('active'));
        return setActive(row);
      } catch { volatile = true; }
    }
    return active;
  }

  async function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a.isSameEntry !== 'function') return false;
    try { return await a.isSameEntry(b); }
    catch (err) {
      if (['NotAllowedError','NotFoundError','SecurityError','TypeError'].includes(err.name)) return false;
      throw err;
    }
  }

  async function choose() {
    if (typeof window.showDirectoryPicker !== 'function') return null;
    try { return await window.showDirectoryPicker({id:'sb-pasta-estampas',mode:'read'}); }
    catch (err) {
      if (['SecurityError','NotSupportedError','NotAllowedError'].includes(err.name)) return null;
      throw err;
    }
  }

  async function select(handle) {
    if (handle?.kind !== 'directory') throw new Error('Escolha uma pasta de estampas.');
    const previous = await current();
    if (await same(handle, previous?.handle)) return handle;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const next = {id:Array.from(bytes, n => n.toString(16).padStart(2,'0')).join(''), handle};
    const db = await database();
    if (db) {
      try {
        await transaction(db, ['folder','imports'], 'readwrite', tx => {
          tx.objectStore('folder').put(next, 'active');
          tx.objectStore('imports').clear();
        });
        volatile = false;
      } catch {
        // Some file origins allow IndexedDB but do not support cloning a directory handle.
        volatile = true;
        try {
          await transaction(db, ['folder','imports'], 'readwrite', tx => {
            tx.objectStore('folder').delete('active');
            tx.objectStore('imports').clear();
          });
        } catch {}
      }
    } else volatile = true;
    setActive(next);
    return handle;
  }

  function remember(handle) {
    const selectOnce = async () => {
      try {
        if (navigator.locks?.request) {
          return await navigator.locks.request('sb-studio-select-package-folder', () => select(handle));
        }
      } catch (err) { if (err.name !== 'SecurityError') throw err; }
      return select(handle);
    };
    const pending = selectionQueue.then(selectOnce);
    selectionQueue = pending.catch(() => {});
    return pending;
  }

  async function restore() {
    await selectionQueue;
    return (await current())?.handle ?? null;
  }

  async function permission(handle) {
    if (!handle || handle.kind !== 'directory') return 'denied';
    if (typeof handle.queryPermission !== 'function') return 'prompt';
    try { return await handle.queryPermission({mode:'read'}); }
    catch { return 'denied'; }
  }

  async function stamp(file) {
    const metadata = file.size + ':' + file.lastModified;
    // A replacement copied from another folder can carry the old size and timestamp.
    // Valid package files are at most 64 MiB; hash them sequentially during a scan.
    if (file.size > 64*1024*1024 || !crypto.subtle) return metadata;
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return 'sha256:' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('');
  }

  async function siblingPaths(entries) {
    const byName=new Map(), result=new Map();
    const nameOf=file=>file.name.normalize('NFC').toLowerCase();
    for(const entry of entries) {
      const key=nameOf(entry.file);
      if(!byName.has(key)) byName.set(key,[]);
      byName.get(key).push(entry);
    }
    for(const matches of byName.values()) {
      if(matches.length<2) continue;
      const byId=new Map();
      for(const entry of matches) {
        if(entry.file.size>64*1024*1024) continue;
        try {
          const id=JSON.parse((await entry.file.text()).replace(/^\uFEFF/,'')).id;
          if(typeof id!=='string') continue;
          if(!byId.has(id)) byId.set(id,[]);
          byId.get(id).push(entry);
        } catch { /* The normal file reader will report invalid packages. */ }
      }
      for(const copies of byId.values()) {
        if(copies.length>1) for(const {file,path} of copies) if(path.includes('/')) result.set(file,path);
      }
    }
    return result;
  }

  async function collect(record, includeUnchanged) {
    if (await permission(record.handle) !== 'granted') {
      throw new DOMException('O navegador precisa de permissão para reler a pasta.', 'NotAllowedError');
    }
    const known = new Map(rememberedStamps);
    const db = volatile ? null : await database();
    if (db) {
      try {
        const rows = await transaction(db, ['imports'], 'readonly', tx => tx.objectStore('imports').getAll());
        for (const row of rows) if (row.folderId === record.id) known.set(row.path, row.stamp);
        for (const [path, signature] of pendingStamps) known.set(path, signature);
      } catch { /* The same open session can still compare its in-memory stamps. */ }
    }
    const entries = [];
    async function walk(dir, prefix, parents) {
      try {
        for await (const [name, child] of dir.entries()) {
          const path = prefix + name;
          if (child.kind === 'directory') {
            let cycle = false;
            for (const ancestor of parents) if (await same(child, ancestor)) { cycle = true; break; }
            if (!cycle) await walk(child, path + '/', [...parents, child]);
          } else if (child.kind === 'file' && matchesPackage(name)) {
            try {
              const file = await child.getFile(), signature = await stamp(file);
              entries.push({file, path, stamp:signature});
            } catch (err) { if (err.name !== 'NotFoundError') throw err; }
          }
        }
      } catch (err) { if (err.name !== 'NotFoundError' || !prefix) throw err; }
    }
    await walk(record.handle, '', [record.handle]);
    if ((await current())?.id !== record.id) return [];
    const siblings=await siblingPaths(entries);
    for(const entry of entries) {
      entry.sibling=siblings.get(entry.file);
      entry.stamp='file-v2:'+(entry.sibling || '')+':'+entry.stamp;
    }
    return entries.filter(e=>includeUnchanged || known.get(e.path)!==e.stamp)
      .sort((a,b) => a.path.localeCompare(b.path,'pt-BR',{numeric:true}));
  }

  async function changes(handle, includeUnchanged = false) {
    await selectionQueue;
    const record = await current();
    if (!record || !await same(handle, record.handle)) return [];
    const key=record.id+(includeUnchanged ? ':all' : ':changes');
    if (!scans.has(key)) {
      const task = collect(record,includeUnchanged).finally(() => scans.delete(key));
      scans.set(key, task);
    }
    return scans.get(key);
  }

  async function ack(handle, path, signature) {
    if (typeof path !== 'string' || !matchesPackage(path) || typeof signature !== 'string' || !signature) {
      throw new Error('Identificação do arquivo importado inválida.');
    }
    await selectionQueue;
    const record = await current();
    if (!record || !await same(handle, record.handle)) return false;
    const db = volatile ? null : await database();
    let accepted = true;
    let saved = false;
    if (db) {
      try {
        await transaction(db, ['folder','imports'], 'readwrite', tx => {
          const req = tx.objectStore('folder').get('active');
          req.onsuccess = () => {
            accepted = req.result?.id === record.id;
            if (accepted) tx.objectStore('imports').put({folderId:record.id, path, stamp:signature});
          };
        });
        saved = accepted;
      } catch { /* Preserve this completed import in memory until the tab closes. */ }
    }
    if (accepted && active?.id === record.id) {
      rememberedStamps.set(path, signature);
      if (saved) pendingStamps.delete(path);
      else pendingStamps.set(path, signature);
    }
    return accepted && active?.id === record.id;
  }

  window.SBPackageFolder = Object.freeze({choose, remember, restore, permission, changes, ack, siblingPaths});
})();
