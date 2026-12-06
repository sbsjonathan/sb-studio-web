(() => {
  'use strict';

  function bind(view, button) {
    const dialog = document.createElement('dialog');
    dialog.className = 'sb-view-dialog';
    dialog.setAttribute('aria-label', 'Visualização da peça em tela cheia');
    document.body.append(dialog);
    const marker = document.createComment('Local da prévia');
    view.before(marker);
    let enteredNative = false;

    function caption(expanded) {
      const label = expanded ? 'Sair da tela cheia' : 'Tela cheia';
      button.querySelector('span').textContent = label;
      button.title = label;
      button.setAttribute('aria-pressed', String(expanded));
    }

    button.addEventListener('click', () => {
      if (dialog.open) { dialog.close(); return; }
      dialog.append(view);
      dialog.showModal();
      document.documentElement.classList.add('sb-view-expanded');
      caption(true);
      button.focus({preventScroll:true});
      if (!document.fullscreenElement && document.fullscreenEnabled) {
        document.documentElement.requestFullscreen().then(() => {
          if (!dialog.open && document.fullscreenElement) document.exitFullscreen().catch(() => {});
        }).catch(() => {}); // The viewport dialog also works in Safari and embedded browsers.
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (!dialog.open) return;
      if (document.fullscreenElement === document.documentElement) enteredNative = true;
      else if (enteredNative) dialog.close();
    });
    dialog.addEventListener('close', () => {
      marker.after(view);
      document.documentElement.classList.remove('sb-view-expanded');
      if (enteredNative && document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
      enteredNative = false;
      caption(false);
      button.focus({preventScroll:true});
    });
  }

  window.SBFullscreen = {bind};
})();
