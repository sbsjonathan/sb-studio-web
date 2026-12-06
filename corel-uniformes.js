// Paint order of the nonempty layers in the original CorelDRAW documents.
// The Apple drawing has one layer containing two individual curves.
window.SBCorelUniformes = [
  ['01-Restore.cdr', 'Restore', ['Estampa-central', 'assinatura-inferior'], 'ea2640ea6a29fe844d8f6ef2a10b69a5d13b8863386f6f6ec75543df8a15917e'],
  ['02-Apple-vazado.cdr', 'Apple vazado', ['Maca', 'Folha'], '129ea19c64c6436adcbce8038e82e648991ed9782ebd1e8ceebc98e4d09ffb93'],
  ['03-frase&.cdr', 'iPhone & Reparo', [], '70f2ae074493d1de81d6d19ba9ebfd238a1682d0d0927cc6bf18bbcaf88ff1d5'],
  ['04-SB-Apple-logo.cdr', 'Logo SB Apple', ['Monograma', 'SB-Apple'], '3b687b46c4f8380359ee7fcd424d3580e28193e7b32774ae74805b6d58c08abf'],
  ['05-Sinal-Wi-Fi-e-bateria.cdr', 'Sinal, Wi-Fi e bateria', ['Sinal-celular', 'Wi-Fi', 'Bateria', 'Assinatura-SB-Apple'], '7950a2fec398695f52fbdf840045b4a4be3737808c46d513ed4c6048dbf968e0'],
  ['08-Processador.cdr', 'Processador', [], 'b86069b6325ed4108d17d4e1a2f150c899e134a079da20005f1c0ebe74a8b222'],
  ['09-Bateria-e-raio.cdr', 'Bateria e raio', ['Bateria', 'Raio'], '16ebbaa8e6c0e6e1600e56fd8c2024aa92b95e571d32b27d4e418537a9069868'],
  ['10-Bateria-raio-e-cabo.cdr', 'Bateria, raio e cabo', ['Bateria', 'Raio', 'Cabo'], '70e65e3357aa20fa4b88b05fef27d65d7e8c9ac1b32afe9012b02363b1de3e7e'],
  ['13-Restauracao-iOS.cdr', 'Restauração iOS', ['Simbolo-da-Apple', 'Barra-de-progresso'], '06fb823451078ac0d7c440db34d36e1eaac99f6375adc495323e91475ac17162']
].map(([fileName, title, layerNames, sha256]) => ({
  fileName, title, layerNames, sha256, thumbnail:'assets/corel-uniformes/' + fileName.slice(0, 2) + '.png'
}));
