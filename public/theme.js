// Aplica o tema salvo antes da primeira pintura. Fica fora do HTML por causa da CSP.
(function () {
  var preference = null;
  try {
    preference = localStorage.getItem('theme');
  } catch {
    // Armazenamento bloqueado: segue o tema do sistema.
  }
  var dark =
    preference === 'dark' ||
    (preference !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
