// Layer order, wearable destinations and source fingerprints for UNIFORMES/01-10.
// Pages named "Barra direita" in the Corel documents share the front panel.
(() => {
  const front = {label:'Frente', side:'front'};
  const hem = {label:'Barra direita · frente', side:'front', placement:'hem-right'};
  const hemLayout = {label:'Frente', side:'front', placement:'hem-layout'};
  const signature = 'Assinatura inferior';
  window.SBCorelUniformes = [
    ['01-Restore.cdr', 'Restore', ['Estampa central', signature], 'c3a0cec3d79cb86f830f7030378dcacb5fff674570a34c500ce1173635d65ade', [{...front, placement:'chest-and-hem'}]],
    ['02-Apple-vazado.cdr', 'Apple vazado', ['Maçã', 'Folha'], '129ea19c64c6436adcbce8038e82e648991ed9782ebd1e8ceebc98e4d09ffb93'],
    ['03-frase&.cdr', 'iPhone & Reparo', [], '70f2ae074493d1de81d6d19ba9ebfd238a1682d0d0927cc6bf18bbcaf88ff1d5', [{label:'Peito · frente', side:'front', nativeSvg:'03-peito.svg'}, hem]],
    ['04.11-B-SB-Apple-final.cdr', 'SB Apple · 04.11-B', ['Monograma', 'SB Apple'], '708be7839d1de1c7e8cd6c3d346714f923bd9c8c5ab4c01e68266f7d9d8c03e9', [front], ['Layer1001']],
    ['05-Sinal-Wi-Fi-e-bateria.cdr', 'Sinal, Wi-Fi e bateria', ['Sinal celular', 'Wi-Fi', 'Bateria', signature], '455581971ded45d17ef7a29dd1e84b98b0f916f60099a42c95afa5090a18c368', [hemLayout]],
    ['06-Bateria-e-raio.cdr', 'Bateria e raio', ['Bateria', 'Raio', signature], '1c921d7227e5b892d7dcfa8d94b5209307c5af95cfe6d35c0e67c4a040d78527', [hemLayout]],
    ['07-Bateria-raio-e-cabo.cdr', 'Bateria, raio e cabo', ['Bateria', 'Raio', 'Cabo', signature], '9550aa32bfb4abca6d730240bd862b573543ad5fc394a29b4a918989cb85eeb3', [hemLayout]],
    ['08-Processador.cdr', 'Processador', [], 'b86069b6325ed4108d17d4e1a2f150c899e134a079da20005f1c0ebe74a8b222', [front, hem]],
    ['09-Restauracao-iOS.cdr', 'Restauração iOS', ['Símbolo da Apple', 'Barra de progresso', signature], 'efe315cf50b5e843ddcbdfa064d7225c2a1320d11955e1d303b606bfe25019be', [hemLayout]],
    ['10-Servicos-frente-e-verso.cdr', 'Serviços · frente e verso', ['Folha', 'SB entrelaçado'], '6fc8744614ebeb157128cf19709acb0e92d831e0c62fdd31ec8ceb65f87235b2', [
      {label:'Peito esquerdo · frente', side:'front', placement:'left-chest'}, {label:'Serviços · costas', side:'back', thumbnail:'assets/corel-uniformes/10-verso.png'}
    ]]
  ].map(([fileName, title, layerNames, sha256, pages = [front], hiddenGroupIds = []]) => ({
    fileName, title, layerNames, sha256, pages, hiddenGroupIds,
    revision:sha256 + (pages.some(page => ['hem-right','hem-layout','chest-and-hem'].includes(page.placement)) ? '.hem-1' : '') +
      (pages.some(page => page.nativeSvg) ? '.curves-1' : ''),
    thumbnail:'assets/corel-uniformes/' + fileName.slice(0, 2) + '.png'
  }));
})();
