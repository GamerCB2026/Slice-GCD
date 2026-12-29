/* Slice GCD V0.9.0 B2 — Botón "Navidad" en la interfaz de inicio (en flujo, sin tapar otros botones). */
(function () {
  "use strict";
  var KEY = "gcd-navidad";
  var lucesEl = null;
  var nieveEl = null;
  var btnEl = null;

  function activo() {
    try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
  }
  function guardar(on) {
    try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) {}
  }

  function montarDecoracion() {
    if (!lucesEl) {
      lucesEl = document.createElement("div");
      lucesEl.className = "gcd-nav-luces";
      lucesEl.setAttribute("aria-hidden", "true");
      document.body.appendChild(lucesEl);
    }
    if (!nieveEl) {
      nieveEl = document.createElement("div");
      nieveEl.className = "gcd-nav-nieve";
      nieveEl.setAttribute("aria-hidden", "true");
      var frag = document.createDocumentFragment();
      var xs = [4, 11, 18, 25, 33, 41, 48, 56, 63, 70, 77, 84, 91, 96];
      for (var i = 0; i < xs.length; i++) {
        var c = document.createElement("span");
        c.className = "gcd-nav-copo";
        var sz = 3 + (i % 4);
        var dur = 9 + (i % 5) * 2.2;
        var del = -((i * 1.37) % dur);
        var dx = (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 6);
        c.style.cssText = "--x:" + xs[i] + "%;--s:" + sz + "px;--d:" + dur.toFixed(1) + "s;--dl:" + del.toFixed(1) + "s;--dx:" + dx + "px;";
        frag.appendChild(c);
      }
      nieveEl.appendChild(frag);
      document.body.appendChild(nieveEl);
    }
  }

  function quitarDecoracion() {
    if (lucesEl) { lucesEl.remove(); lucesEl = null; }
    if (nieveEl) { nieveEl.remove(); nieveEl = null; }
  }

  function actualizarBoton(on) {
    if (!btnEl) return;
    btnEl.setAttribute("aria-pressed", on ? "true" : "false");
    btnEl.title = on ? "Desactivar modo Navidad" : "Activar modo Navidad";
    var sp = btnEl.querySelector(".gcd-nav-txt");
    if (sp) { var tx = on ? "Navidad: ON" : "Navidad"; sp.textContent = typeof window.gcdT === "function" ? window.gcdT(tx) : tx; }
    btnEl.title = typeof window.gcdT === "function" ? window.gcdT(btnEl.title) : btnEl.title;
  }

  function aplicar(on) {
    document.documentElement.classList.toggle("gcd-navidad", !!on);
    if (on) montarDecoracion();
    else quitarDecoracion();
    actualizarBoton(!!on);
  }

  function toggle() {
    var next = !activo();
    guardar(next);
    aplicar(next);
    if (typeof window.mostrarToastGCD === "function") {
      window.mostrarToastGCD(next ? "Modo Navidad activado 🎄" : "Modo Navidad desactivado");
    }
  }

  function montarBoton(intentos) {
    intentos = intentos || 0;
    var titleInner = document.querySelector("#main-menu .gcd-title-inner");
    if (!titleInner) {
      if (intentos < 30) setTimeout(function () { montarBoton(intentos + 1); }, 80);
      return;
    }
    if (document.getElementById("gcd-navidad-btn")) return;
    btnEl = document.createElement("button");
    btnEl.id = "gcd-navidad-btn";
    btnEl.type = "button";
    btnEl.innerHTML = '<span class="gcd-nav-ic" aria-hidden="true">🎄</span><span class="gcd-nav-txt">Navidad</span>';
    btnEl.addEventListener("click", function (e) {
      e.stopPropagation();
      toggle();
    });
    titleInner.appendChild(btnEl);
    actualizarBoton(activo());
    window.addEventListener("gcd-idioma", function () { actualizarBoton(activo()); });
  }

  window.addEventListener("gcd-audio-estado", function () {
    var playing = false;
    try { playing = typeof isPlaying !== "undefined" && !!isPlaying; } catch (e) {}
    document.documentElement.classList.toggle("gcd-reproduciendo", playing);
  });

  function init() {
    // V0.9.1: se quitó el botón de Navidad y la tira de luces.
    try { localStorage.removeItem(KEY); } catch (e) {}
    document.documentElement.classList.remove("gcd-navidad");
    quitarDecoracion();
    var viejo = document.getElementById("gcd-navidad-btn");
    if (viejo) viejo.remove();
  }

  window.GCDNavidad = {
    activo: activo,
    set: function (on) { guardar(!!on); aplicar(!!on); },
    toggle: toggle
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
