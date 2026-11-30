(() => {
  'use strict';

  const workerContext = typeof document === 'undefined';
  const engineURL = workerContext ? self.location.href : document.currentScript.src;
  const decoderURL = new URL('assets/corel/decoder.js', engineURL);
  const inputLimit = 32 * 1024 * 1024;
  let loading;

  function loadDecoder() {
    if (window.SBCorelRuntime) return Promise.resolve();
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = decoderURL.href;
        script.onload = () => {
          script.remove();
          if (typeof window.SBCorelRuntime === 'function') resolve();
          else reject(new Error('Não foi possível iniciar o leitor de CorelDRAW.'));
        };
        script.onerror = () => {
          script.remove();
          reject(new Error('Não foi possível carregar o leitor de CorelDRAW. Abra o calibrador com conexão e tente novamente.'));
        };
        document.head.append(script);
      }).catch(error => { loading = undefined; throw error; });
    }
    return loading;
  }

  // Runs inside a disposable worker; the WASI filesystem contains only the input.
  function convertInWorker(loadRuntime) {
    self.onmessage = async ({ data }) => {
      try {
        const { WASI, File, OpenFile, PreopenDirectory, ConsoleStdout, binary } = loadRuntime();
        const moduleBytes = Uint8Array.from(atob(binary), char => char.charCodeAt(0));
        const chunks = [];
        let size = 0;
        const output = new ConsoleStdout(chunk => {
          size += chunk.length;
          if (size > 16 * 1024 * 1024) throw new Error('O desenho convertido ultrapassa 16 MB. Divida a arte no CorelDRAW.');
          chunks.push(chunk.slice());
        });
        const fds = [
          new OpenFile(new File([])), output, new ConsoleStdout(() => {}),
          new PreopenDirectory('/', [['arte.cdr', new File(data, { readonly: true })]])
        ];
        const wasi = new WASI(['cdr2svg', '/arte.cdr'], [], fds, { debug: false });
        const { instance } = await WebAssembly.instantiate(moduleBytes, { wasi_snapshot_preview1: wasi.wasiImport });
        const status = wasi.start(instance);
        if (status === 3) throw new Error('Esta versão ou formato de CDR não foi reconhecido. Você pode exportar a arte como SVG pelo CorelDRAW.');
        if (status !== 0 || !size) throw new Error('Não foi possível ler o desenho deste CDR. Verifique se ele abre no CorelDRAW.');
        // The native converter separates complete page SVGs with a literal NUL,
        // which is not valid XML document content.
        const text = await new Blob(chunks).text();
        self.postMessage({ pages: text.split('\0'), firstPageOnly: false });
      } catch (error) {
        const message = error instanceof WebAssembly.CompileError
          ? 'Esta versão do navegador não suporta o leitor de CDR. Atualize o navegador ou exporte a arte como SVG pelo CorelDRAW.'
          : error instanceof WebAssembly.RuntimeError || error instanceof RangeError
            ? 'Este desenho é complexo demais para o leitor de CorelDRAW.'
            : error.message || 'Não foi possível converter esse arquivo CorelDRAW.';
        self.postMessage({ error: message });
      }
    };
  }

  async function read(file) {
    if (!file || !file.size || typeof file.arrayBuffer !== 'function') throw new Error('Escolha um arquivo CDR com um desenho.');
    if (file.size > inputLimit) throw new Error('O arquivo CDR pode ter até 32 MB.');
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') throw new Error('Este navegador não oferece o leitor de CorelDRAW.');
    // On a local HTML file the script element can read sibling assets, whereas
    // file-origin workers cannot import sibling scripts in several browsers.
    let localURL;
    if (location.protocol === 'file:') {
      await loadDecoder();
      const source = '(' + convertInWorker.toString() + ')(' + window.SBCorelRuntime.toString() + ');';
      localURL = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    }
    let worker;
    let timer;
    try {
      const bytes = await file.arrayBuffer();
      worker = new Worker(localURL || engineURL);
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('A conversão demorou demais. Divida o desenho em arquivos menores no CorelDRAW.')), 30000);
        worker.onerror = () => reject(new Error('O navegador não conseguiu executar o leitor de CorelDRAW.'));
        worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
        worker.postMessage(bytes, [bytes]);
      });
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      if (localURL) URL.revokeObjectURL(localURL);
    }
  }

  if (workerContext) {
    try {
      importScripts(decoderURL.href);
      convertInWorker(self.SBCorelRuntime);
    } catch {
      self.onmessage = () => self.postMessage({ error: 'Não foi possível carregar o leitor de CorelDRAW. Abra o calibrador com conexão e tente novamente.' });
    }
  } else {
    window.SBCorel = Object.freeze({ read });
  }
})();
