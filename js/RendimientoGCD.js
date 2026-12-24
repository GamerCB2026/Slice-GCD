/* Slice GCD V0.9.0 B2 — Rendimiento ligero sin thrashing del DOM.
   · Pausa animaciones CSS cuando la pestaña no está visible.
   · Mantiene API compatible window.GCDSecciones sin desmontar/remontar editores en cada clic o tecla. */
(function () {
  "use strict";
  function pausa() { document.documentElement.classList.toggle("gcd-pausado", document.hidden); }
  document.addEventListener("visibilitychange", pausa);
  pausa();
  window.GCDSecciones = {
    aparcadas: function () { return []; },
    restaurar: function () {}
  };
})();
