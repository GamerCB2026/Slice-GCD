/* Slice GCD V0.9.1 B2 — PlayTest (Minimal Mode)
   Modo de juego dentro de Slice GCD: fondo Menu.mp4 + strums/notas/sustains como FNF.
   Canvas único + requestAnimationFrame; solo se dibujan las notas dentro de la ventana visible. */
(function () {
  "use strict";

  var LS_DOWN = "slicegcd_playtest_minimal_downscroll";
  var LS_KEYS = "gcd_playtest_minimal_keys";
  var FONDO = "Interfaz/Fondos/Menu.mp4";
  var GH = "https://raw.githubusercontent.com/FunkinCrew/funkin.assets/main/";
  var DIRS = ["Left", "Down", "Up", "Right"];
  var HIT_MS = 160;       // ventana de golpe (como FNF: ±166 ms aprox.)
  var MISS_MS = 160;
  var PX_PER_MS = 0.45;   // velocidad base de FNF

  var S = null; // estado activo

  function tr(s) { try { return typeof window.gcdT === "function" ? window.gcdT(s) : (typeof window.t === "function" ? window.t(s) : s); } catch (e) { return s; } }

  // ---------- caché IndexedDB compartida (gcd-fnf-github-assets) ----------
  var dbP = null;
  function abrirDb() {
    if (dbP) return dbP;
    dbP = new Promise(function (ok, bad) {
      var terminado = false;
      var timer = setTimeout(function () { terminar(new Error("IndexedDB")); }, 2000);
      function terminar(err, db) {
        if (terminado) { if (db) db.close(); return; }
        terminado = true; clearTimeout(timer);
        if (err) bad(err); else ok(db);
      }
      try {
        var r = indexedDB.open("gcd-fnf-github-assets", 1);
        r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains("fnfGithubAssets")) r.result.createObjectStore("fnfGithubAssets"); };
        r.onsuccess = function () {
          var db = r.result;
          db.onversionchange = function () { db.close(); dbP = null; };
          terminar(null, db);
        };
        r.onerror = function () { terminar(r.error || new Error("IndexedDB")); };
        r.onblocked = function () { terminar(new Error("IndexedDB")); };
      } catch (e) { terminar(e); }
    }).catch(function (e) { dbP = null; throw e; });
    return dbP;
  }
  function limitar(p, ms, valor) {
    return new Promise(function (ok) {
      var timer = setTimeout(function () { ok(valor); }, ms);
      Promise.resolve(p).then(function (v) { clearTimeout(timer); ok(v); }, function () { clearTimeout(timer); ok(valor); });
    });
  }
  function cacheGet(k) {
    return limitar(abrirDb().then(function (db) {
      return new Promise(function (ok) {
        var q = db.transaction("fnfGithubAssets", "readonly").objectStore("fnfGithubAssets").get(k);
        q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); };
      });
    }), 2000, null);
  }
  function cacheWrite(k, v, borrar) {
    return limitar(abrirDb().then(function (db) {
      return new Promise(function (ok) {
        var tx = db.transaction("fnfGithubAssets", "readwrite");
        if (borrar) tx.objectStore("fnfGithubAssets").delete(k);
        else tx.objectStore("fnfGithubAssets").put(v, k);
        tx.oncomplete = function () { ok(); };
        tx.onerror = tx.onabort = function () { ok(); };
      });
    }), 2000, null);
  }
  function espera(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  async function ghAsset(path, convertir) {
    var c = await cacheGet(path);
    if (c instanceof Blob && c.size) {
      try { return await convertir(c); } catch (e) { await cacheWrite(path, null, true); }
    } else if (c) {
      await cacheWrite(path, null, true);
    }
    var ultimo;
    for (var intento = 0; intento < 3; intento++) {
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
      try {
        var op = ctrl ? { signal: ctrl.signal } : {};
        if (intento > 0) op.cache = "reload";
        var res = await fetch(GH + path, op);
        if (!res.ok) throw new Error(path + ": " + res.status);
        var b = await res.blob();
        if (!b.size) throw new Error(path);
        clearTimeout(timer);
        var valor = await convertir(b);
        cacheWrite(path, b, false);
        return valor;
      } catch (e) {
        ultimo = e;
      } finally {
        clearTimeout(timer);
      }
      if (intento < 2) await espera(400 * (intento + 1));
    }
    throw ultimo;
  }
  function blobImg(b) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(b), im = new Image();
      im.onload = function () {
        var fin = function () { ok(im); };
        if (im.decode) im.decode().then(fin, fin); else fin();
      };
      im.onerror = function () { URL.revokeObjectURL(url); bad(new Error("Imagen no válida")); };
      im.src = url;
    });
  }
  function parseAtlas(xmlText) {
    var frames = {};
    if (!xmlText) return frames;
    var doc = new DOMParser().parseFromString(xmlText.replace(/^\uFEFF/, ""), "application/xml");
    var list = Array.prototype.slice.call(doc.getElementsByTagName("SubTexture"));
    // Algunos atlas de FNF contienen caracteres sin escapar en el XML.
    if (!list.length || doc.getElementsByTagName("parsererror").length) {
      list = [];
      xmlText.replace(/<SubTexture\s+((?:[^>"']|"[^"]*"|'[^']*')*)\/?>/g, function (_, attrs) {
        var datos = {};
        attrs.replace(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, function (__, k, a, b) { datos[k] = a !== undefined ? a : b; return __; });
        list.push({ getAttribute: function (k) { return datos[k] !== undefined ? datos[k] : null; } });
        return _;
      });
    }
    for (var i = 0; i < list.length; i++) {
      var a = list[i], n = a.getAttribute("name");
      if (n === null) continue;
      frames[n] = {
        x: +a.getAttribute("x") || 0, y: +a.getAttribute("y") || 0,
        w: +a.getAttribute("width") || 0, h: +a.getAttribute("height") || 0,
        fx: +a.getAttribute("frameX") || 0, fy: +a.getAttribute("frameY") || 0,
        fw: +(a.getAttribute("frameWidth") || a.getAttribute("width")) || 0,
        fh: +(a.getAttribute("frameHeight") || a.getAttribute("height")) || 0
      };
    }
    return frames;
  }
  async function ghAtlas(nombre, prefijos) {
    var r = await Promise.all([
      ghAsset(nombre + ".png", blobImg),
      ghAsset(nombre + ".xml", async function (b) {
        var frames = parseAtlas(await b.text());
        var keys = Object.keys(frames);
        if (!keys.length) throw new Error(nombre + ".xml");
        (prefijos || []).forEach(function (p) {
          if (!keys.some(function (k) { return k.slice(0, p.length) === p && /^\d+$/.test(k.slice(p.length)); })) throw new Error(nombre + ".xml: " + p);
        });
        return frames;
      })
    ]);
    var anim = {};
    var keys = Object.keys(r[1]).sort();
    (prefijos || []).forEach(function (p) {
      anim[p] = keys.filter(function (k) { return k.slice(0, p.length) === p && /^\d+$/.test(k.slice(p.length)); });
    });
    return { img: r[0], frames: r[1], anim: anim };
  }
  function audioBlob(b) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(b), a = new Audio();
      var terminado = false;
      var timer = setTimeout(function () { fin(new Error("Audio")); }, 10000);
      function fin(err) {
        if (terminado) return;
        terminado = true; clearTimeout(timer);
        a.oncanplaythrough = a.onloadeddata = a.onerror = null;
        if (err) { a.removeAttribute("src"); a.load(); URL.revokeObjectURL(url); bad(err); }
        else ok(a);
      }
      a.preload = "auto";
      a.oncanplaythrough = a.onloadeddata = function () { fin(); };
      a.onerror = function () { fin(new Error("Audio")); };
      a.src = url;
      a.load();
    });
  }

  var assetsP = null;
  function cargarAssets() {
    if (assetsP) return assetsP;
    var strumPref = [], notePref = [];
    DIRS.forEach(function (d) {
      ["static", "press", "confirm"].forEach(function (e) { strumPref.push(e + d); });
      notePref.push("note" + d);
    });
    var ogg = !!new Audio().canPlayType('audio/ogg; codecs="vorbis"');
    var ext = ogg ? ".ogg" : ".mp3";
    var p = Promise.all([
      ghAtlas("shared/images/noteStrumline", strumPref),
      ghAtlas("shared/images/notes", notePref),
      ghAsset("shared/images/NOTE_hold_assets.png", blobImg),
      ghAtlas("preload/images/fonts/bold", "REUSMDLTPSXCO/".split("").map(function (c) { return c === "/" ? "-forward slash-" : c; })),
      ghAsset("preload/sounds/scrollMenu" + ext, audioBlob),
      ghAsset("shared/music/breakfast/breakfast" + ext, audioBlob),
      Promise.all(["sick", "good", "bad", "shit"].map(function (r) {
        return ghAsset("preload/images/ui/popup/funkin/" + r + ".png", blobImg);
      }))
    ]);
    assetsP = p.then(function (r) {
      r[5].loop = true;
      r[4].volume = 0.4;
      return { strum: r[0], notes: r[1], hold: r[2], font: r[3], scrollSound: r[4], pauseMusic: r[5], labels: {}, ratings: { sick: r[6][0], good: r[6][1], bad: r[6][2], shit: r[6][3] } };
    }).catch(function (e) {
      assetsP = null;
      throw e;
    });
    return assetsP;
  }

  // ---------- timing ----------
  function pasoAMs(step, tcs, bpm) {
    if (tcs && tcs.length > 1 && typeof window.stepAMsListaGCD === "function") return window.stepAMsListaGCD(step, tcs, bpm);
    return step * (60000 / bpm) / 4;
  }

  function juntarNotas() {
    var cd = currentChartData;
    var notes = (typeof notasActualesGCD === "function") ? notasActualesGCD() : (cd.notes || {});
    var bpm = Number(cd.bpm) || 100;
    var tcs = Array.isArray(cd.timeChanges) ? cd.timeChanges : null;
    var cambios = (tcs || []).map(function (c) { return { t: Number(c && c.t) || 0, bpm: Number(c && c.bpm) || bpm }; }).sort(function (a, b) { return a.t - b.t; });
    var out = [];
    for (var k in notes) {
      var n = notes[k]; if (!n) continue;
      var p = (typeof partesClaveNotaGCD === "function") ? partesClaveNotaGCD(k) : { f: parseInt(k, 10), c: parseInt(k.split("-")[1], 10) };
      if (!Number.isFinite(p.f) || !Number.isFinite(p.c) || p.c < 0 || p.c > 7) continue;
      var paso = p.f + (Number(n.off) || 0);
      var len = Math.max(0, parseFloat(n.len) || 0);
      var t = pasoAMs(paso, tcs, bpm);
      var fin = len > 0 ? pasoAMs(paso + len, tcs, bpm) : t;
      var tolerancia = 160;
      var nbpm = bpm;
      if (cambios.length) {
        var lo = 0, hi = cambios.length - 1;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (cambios[mid].t <= fin) { if (cambios[mid].bpm > 0) nbpm = cambios[mid].bpm; lo = mid + 1; }
          else hi = mid - 1;
        }
      }
      tolerancia = Math.max(tolerancia, 15000 / nbpm);
      out.push({ t: t, fin: fin, lane: p.c, dir: p.c % 4, jugador: p.c < 4, hit: false, miss: false, done: false, holding: false, drop: false, tolerancia: tolerancia });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function velocidad() {
    var cd = currentChartData;
    var inp = document.getElementById("speed-dummy-input");
    var v = parseFloat(inp && inp.value);
    if (!(v > 0)) v = parseFloat(cd && cd.scrollSpeeds && cd.scrollSpeeds[dificultadActiva]);
    if (!(v > 0)) v = parseFloat(cd && cd.speed);
    return v > 0 ? v : 1;
  }

  // ---------- teclas ----------
  var asignaciones = leerAsignaciones();

  function teclasBase() {
    return [["ArrowLeft", "KeyA"], ["ArrowDown", "KeyS"], ["ArrowUp", "KeyW"], ["ArrowRight", "KeyD"]];
  }
  function reservada(c) {
    return c === "Escape" || c === "Enter" || c === "NumpadEnter";
  }
  function leerAsignaciones() {
    var base = teclasBase();
    try {
      var v = JSON.parse(localStorage.getItem(LS_KEYS) || "null");
      if (Array.isArray(v) && v.length === 4) {
        var vistas = Object.create(null), valido = true;
        v.forEach(function (par) {
          if (!Array.isArray(par) || par.length !== 2) { valido = false; return; }
          par.forEach(function (c) {
            if (typeof c !== "string" || !c || reservada(c) || vistas[c]) valido = false;
            vistas[c] = true;
          });
        });
        if (valido) return v;
      }
    } catch (e) {}
    return base;
  }
  function carrilDe(e) {
    var mapa = S ? S.asignaciones : asignaciones;
    for (var i = 0; i < 4; i++) {
      if (mapa[i][0] === e.code || mapa[i][1] === e.code) return i;
    }
    return -1;
  }
  function nombreTecla(c) {
    var flechas = { ArrowLeft: "Izquierda", ArrowDown: "Abajo", ArrowRight: "Derecha", ArrowUp: "Arriba" };
    if (Object.prototype.hasOwnProperty.call(flechas, c)) return tr(flechas[c]) ;
    if (c === "Space") return tr("Espacio");
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^Numpad/.test(c)) return "Num " + c.slice(6);
    return c;
  }

  var capturando = null, teclaCapturada = null, ajusteTeclas = null;
  function pintarAjustes() {
    if (!ajusteTeclas) return;
    ajusteTeclas.querySelectorAll("[data-ptm-dir]").forEach(function (b) {
      var d = +b.dataset.ptmDir, k = +b.dataset.ptmKey;
      var espera = capturando && capturando.d === d && capturando.k === k;
      b.textContent = espera ? tr("Pulsa una tecla…") : nombreTecla(asignaciones[d][k]);
      b.classList.toggle("active-theme", !!espera);
      b.setAttribute("aria-pressed", espera ? "true" : "false");
    });
  }
  function cancelarCaptura() {
    capturando = null;
    pintarAjustes();
  }
  function crearAjustes() {
    var list = document.querySelector("#panel-ajustes .settings-list");
    if (!list || document.getElementById("ptm-ajustes")) return;
    var titulo = document.createElement("div");
    titulo.className = "settings-section-title";
    titulo.textContent = "PlayTest (Minimal Mode)";
    var box = document.createElement("div");
    box.id = "ptm-ajustes";
    box.className = "setting-item";
    var html = '<div class="setting-name">Asignación de teclas</div><div class="ptm-teclas"><span></span><span>Principal</span><span>Alternativa</span>';
    ["Izquierda", "Abajo", "Arriba", "Derecha"].forEach(function (nombre, d) {
      html += '<span>' + nombre + '</span>';
      for (var k = 0; k < 2; k++) {
        html += '<button type="button" class="theme-select-card ptm-tecla" data-no-i18n data-ptm-dir="' + d + '" data-ptm-key="' + k + '"></button>';
      }
    });
    box.innerHTML = html + '</div>';
    var antes = document.getElementById("gcd-personalizacion-title");
    if (antes && antes.parentNode === list) {
      list.insertBefore(titulo, antes);
      list.insertBefore(box, antes);
    } else {
      list.appendChild(titulo); list.appendChild(box);
    }
    ajusteTeclas = box;
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ptm-dir]");
      if (!b) return;
      var d = +b.dataset.ptmDir, k = +b.dataset.ptmKey;
      if (capturando && capturando.d === d && capturando.k === k) cancelarCaptura();
      else { capturando = { d: d, k: k }; pintarAjustes(); }
    });
    box.addEventListener("pointerenter", function () {
      if (!capturando) { asignaciones = leerAsignacionesSiExiste(); pintarAjustes(); }
    });
    window.addEventListener("pointerdown", function (e) {
      if (capturando && !(e.target.closest && e.target.closest("#ptm-ajustes [data-ptm-dir]"))) cancelarCaptura();
    }, true);
    window.addEventListener("gcd-idioma", pintarAjustes);
    pintarAjustes();
  }
  function leerAsignacionesSiExiste() {
    try {
      if (localStorage.getItem(LS_KEYS)) return leerAsignaciones();
    } catch (e) {}
    return asignaciones;
  }
  window.addEventListener("keydown", function (e) {
    if (!capturando || S) return;
    if (e.key === "F5" || e.key === "F12") { cancelarCaptura(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    teclaCapturada = e.code;
    if (e.code === "Escape") { cancelarCaptura(); return; }
    if (!e.code || reservada(e.code)) return;
    var d = capturando.d, k = capturando.k, anterior = asignaciones[d][k];
    for (var i = 0; i < 4; i++) for (var j = 0; j < 2; j++) {
      if (asignaciones[i][j] === e.code) asignaciones[i][j] = anterior;
    }
    asignaciones[d][k] = e.code;
    try { localStorage.setItem(LS_KEYS, JSON.stringify(asignaciones)); } catch (err) {}
    cancelarCaptura();
  }, true);
  window.addEventListener("keyup", function (e) {
    if (S) return;
    if (capturando || (teclaCapturada && teclaCapturada === e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (teclaCapturada === e.code) teclaCapturada = null;
    }
  }, true);
  window.addEventListener("storage", function (e) {
    if (e.key === LS_KEYS || e.key === null) {
      asignaciones = leerAsignaciones();
      pintarAjustes();
    }
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", crearAjustes);
  else crearAjustes();

  // El ratón no realiza acciones mientras el Minimal Mode está abierto.
  var mouseEvents = ["click", "dblclick", "auxclick", "mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave",
    "pointerdown", "pointerup", "pointermove", "pointerover", "pointerout", "pointerenter", "pointerleave", "pointercancel",
    "contextmenu", "wheel", "selectstart", "dragstart", "drag", "dragover", "drop",
    "touchstart", "touchmove", "touchend", "touchcancel"];
  function bloquearMouse(e) {
    if (!S && !abriendo) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }
  mouseEvents.forEach(function (tipo) {
    window.addEventListener(tipo, bloquearMouse, { capture: true, passive: false });
  });

  function tiempoMs() {
    if (S.sinAudio || S.entrada) return S.relojBase + (S.pausado ? 0 : performance.now() - S.relojT0);
    return (typeof getMasterSongTime === "function" ? getMasterSongTime() : 0) * 1000;
  }
  function duracionMs() {
    var d = typeof getMasterDuration === "function" ? getMasterDuration() : 0;
    if (d > 0) return d * 1000;
    var last = S.notas.length ? S.notas[S.notas.length - 1].fin : 0;
    return last + 2000;
  }

  // ---------- construcción ----------
  function construir() {
    var root = document.createElement("div");
    root.id = "ptm-root";
    root.innerHTML =
      '<video id="ptm-fondo" loop muted playsinline preload="auto"></video>' +
      '<canvas id="ptm-canvas"></canvas>' +
      '<div id="ptm-pausa" hidden data-no-i18n><div class="ptm-menu">' +
      '<button type="button" data-a="reanudar"><canvas></canvas></button>' +
      '<button type="button" data-a="scroll"><canvas></canvas></button>' +
      '<button type="button" data-a="salir"><canvas></canvas></button>' +
      '</div></div>';
    document.body.appendChild(root);
    var v = root.querySelector("#ptm-fondo");
    v.muted = true;
    v.src = FONDO;
    v.addEventListener("error", function () { v.style.display = "none"; });
    var p = v.play(); if (p && p.catch) p.catch(function () {});
    root.querySelectorAll("#ptm-pausa button").forEach(function (b) { b._canvas = b.querySelector("canvas"); b.tabIndex = -1; });
    return root;
  }

  function textoScroll() {
    var bs = S.pausaBotones;
    pintarEtiqueta(bs[0], tr("Reanudar"));
    pintarEtiqueta(bs[1], S.down ? "Downscroll" : "Upscroll");
    pintarEtiqueta(bs[2], tr("Salir"));
  }

  function medir() {
    var c = S.canvas, w = window.innerWidth, h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    c.style.width = w + "px"; c.style.height = h + "px";
    // Escala tipo FNF: escenario lógico de 1280x720.
    S.esc = Math.min(w / 1280, h / 720);
    S.dpr = dpr; S.w = w; S.h = h;
    var ns = 0.7 * S.esc;           // escala de notas/strums
    S.ns = ns;
    S.paso = 112 * S.esc;           // separación entre strums
    var anchoGrupo = S.paso * 4;
    S.xOp = (w * 0.25) - anchoGrupo / 2 + S.paso / 2;
    S.xPl = (w * 0.75) - anchoGrupo / 2 + S.paso / 2;
    S.margen = 50 * S.esc;
    if (S.pausado && S.pausaBotones) { moverMenu(false); S.pausaDibujada = false; }
  }

  function strumY() {
    var alto = 110 * S.esc;
    return S.down ? (S.h - S.margen - alto) : S.margen;
  }
  function strumX(lane) {
    return (lane < 4 ? S.xPl : S.xOp) + (lane % 4) * S.paso;
  }

  // ---------- dibujo ----------
  function dibujarFrame(ctx, atlas, nombre, cx, cy, escala, alpha) {
    var f = atlas.frames[nombre];
    if (!f) return false;
    var fw = f.fw || f.w, fh = f.fh || f.h;
    var x = cx - fw * escala / 2 - f.fx * escala;
    var y = cy - fh * escala / 2 - f.fy * escala;
    if (alpha !== undefined && alpha !== 1) { ctx.globalAlpha = alpha; }
    ctx.drawImage(atlas.img, f.x, f.y, f.w, f.h, x, y, f.w * escala, f.h * escala);
    if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = 1;
    return true;
  }
  function dibujarStrum(ctx, lane, ahora) {
    var st = S.strums[lane], cx = strumX(lane), cy = strumY() + 55 * S.esc;
    var atlas = S.assets.strum, dir = DIRS[lane % 4];
    var sosteniendo = lane < 4 && st.press && st.holds.length > 0;
    var estado = sosteniendo || st.confirm > ahora ? "confirm" : (st.press ? "press" : "static");
    var frames = atlas.anim[estado + dir];
    var inicio = (estado === "press" ? st.pressT : st.animT) || 0;
    var idx = estado === "static" ? 0 : Math.max(0, Math.floor((ahora - inicio) / (1000 / 24)));
    if (idx >= frames.length) idx = frames.length - 1;
    dibujarFrame(ctx, atlas, frames[idx], cx, cy, S.ns);
  }

  var NOTAS_ANIM = ["noteLeft", "noteDown", "noteUp", "noteRight"];
  function dibujarNota(ctx, dir, cx, cy, alpha) {
    var atlas = S.assets.notes;
    dibujarFrame(ctx, atlas, atlas.anim[NOTAS_ANIM[dir]][0], cx, cy, S.ns, alpha);
  }

  // Sustain: NOTE_hold_assets = 8 segmentos (pieza, final) por color: morado, azul, verde, rojo.
  function dibujarSustain(ctx, n, cx, yCabeza, yCola, alpha) {
    var im = S.assets.hold;
    var arriba = Math.min(yCabeza, yCola), abajo = Math.max(yCabeza, yCola);
    if (abajo - arriba < 0.5 || abajo < 0 || arriba > S.h) return;
    ctx.globalAlpha = alpha;
    var seg = im.width / 8, ancho = seg * S.ns;
    var sy = im.height * 0.5;
    var altoFin = Math.min(sy * S.ns, abajo - arriba);
    var pieza = n.dir * 2, fin = pieza + 1;
    var x = cx - ancho / 2;
    var pArriba = S.down ? arriba + altoFin : arriba;
    var pAbajo = S.down ? abajo : abajo - altoFin;
    var a = Math.max(0, pArriba), b = Math.min(S.h, pAbajo);
    if (b > a) ctx.drawImage(im, pieza * seg, 0, seg, im.height, x, a, ancho, b - a);
    if (S.down) {
      ctx.save();
      ctx.translate(x, arriba + altoFin);
      ctx.scale(1, -1);
      ctx.drawImage(im, fin * seg, 0, seg, sy, 0, 0, ancho, altoFin);
      ctx.restore();
    } else {
      ctx.drawImage(im, fin * seg, 0, seg, sy, x, abajo - altoFin, ancho, altoFin);
    }
    ctx.globalAlpha = 1;
  }

  function lowerBound(arr, t) {
    var lo = 0, hi = arr.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (arr[m].t < t) lo = m + 1; else hi = m; }
    return lo;
  }

  function dibujar(ahora) {
    var ctx = S.ctx, t = tiempoMs();
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.clearRect(0, 0, S.w, S.h);
    var sy = strumY() + 55 * S.esc;
    var v = PX_PER_MS * S.speed * S.esc;
    var signo = S.down ? 1 : -1; // downscroll: notas vienen de arriba (y menor) y bajan

    for (var l = 0; l < 8; l++) dibujarStrum(ctx, l, ahora);

    // Ventana visible por tiempo (+ margen de 3 frames aprox.).
    var distArriba = sy + 240 * S.esc, distAbajo = S.h - sy + 240 * S.esc;
    var antes = (S.down ? distArriba : distAbajo) / v;  // notas futuras visibles
    var despues = (S.down ? distAbajo : distArriba) / v; // notas pasadas visibles
    var notas = S.notas;
    var i0 = lowerBound(notas, t - despues - S.maxSus);
    var i1 = lowerBound(notas, t + antes + 50);
    S.visibles = 0;
    // sustains primero (detrás), luego cabezas
    for (var pasada = 0; pasada < 2; pasada++) {
      for (var i = i0; i < i1; i++) {
        var n = notas[i];
        var cx = strumX(n.lane);
        var y = sy - (n.t - t) * v * signo;
        if (pasada === 0) {
          if (n.fin > n.t && !n.drop && !(n.hit && (!n.holding || n.fin <= t))) {
            var yCola = sy - (n.fin - t) * v * signo;
            var yCab = y;
            if (n.holding) yCab = sy; // sostenido: recortado en el strum
            dibujarSustain(ctx, n, cx, yCab, yCola, n.miss && !n.hit ? 0.3 : 0.6);
          }
        } else {
          if (n.hit) continue;
          if (n.miss) { dibujarNota(ctx, n.dir, cx, y, 0.3); S.visibles++; continue; }
          dibujarNota(ctx, n.dir, cx, y, 1); S.visibles++;
        }
      }
    }
    dibujarCalificaciones(ctx, ahora);
  }

  // ---------- calificaciones: PopUpStuff.hx de FNF ----------
  function mostrarCalificacion(n, diferencia, ahora) {
    var d = Math.abs(diferencia);
    var r = d <= 45 ? "sick" : d <= 90 ? "good" : d <= 135 ? "bad" : d <= 160 ? "shit" : null;
    if (!r) return;
    n.rating = r;
    var bpm = S.bpm;
    for (var i = 0; i < S.cambios.length; i++) {
      if (S.cambios[i].t <= n.t) { if (S.cambios[i].bpm > 0) bpm = S.cambios[i].bpm; }
      else break;
    }
    S.ratings.push({
      img: S.assets.ratings[r], rating: r, inicio: ahora,
      vx: -Math.floor(Math.random() * 11),
      vy: -(140 + Math.floor(Math.random() * 36)),
      espera: 60000 / bpm, alpha: 1
    });
    if (S.ratings.length > 12) S.ratings.shift();
  }
  function dibujarCalificaciones(ctx, ahora) {
    var rs = S.ratings;
    while (rs.length && ahora - rs[0].inicio >= rs[0].espera + 200) rs.shift();
    for (var i = rs.length - 1; i >= 0; i--) {
      if (ahora - rs[i].inicio >= rs[i].espera + 200) rs.splice(i, 1);
    }
    for (var j = 0; j < rs.length; j++) {
      var r = rs[j], ms = Math.max(0, ahora - r.inicio), t = ms / 1000;
      var alpha = ms <= r.espera ? 1 : Math.max(0, 1 - (ms - r.espera) / 200);
      var escala = 0.65 * S.esc;
      var w = r.img.naturalWidth * escala, h = r.img.naturalHeight * escala;
      var cx = (S.w - 1280 * S.esc) / 2 + (1280 * 0.474 + r.vx * t) * S.esc;
      var cy = (S.h - 720 * S.esc) / 2 + (720 * 0.45 - 60 + r.vy * t + 275 * t * t) * S.esc;
      ctx.globalAlpha = alpha;
      ctx.drawImage(r.img, cx - w / 2, cy - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- lógica ----------
  function confirmarStrum(lane, ahora, sostenido) {
    var st = S.strums[lane];
    st.confirm = ahora + 200;
    st.animT = ahora;
    st.estado = "confirm";
  }

  function completarHold(n) {
    n.holding = false;
    n.done = true;
    var st = S.strums[n.lane];
    var i = st.holds.indexOf(n);
    if (i >= 0) st.holds.splice(i, 1);
  }
  function cortarHold(n, t, ahora) {
    if (!n.holding) return;
    if (n.fin - t <= n.tolerancia) {
      completarHold(n);
    } else {
      n.drop = true;
      if (!n.miss) n.miss = true;
      completarHold(n);
      var st = S.strums[n.lane];
      if (!st.holds.length) { st.confirm = ahora; st.estado = "static"; }
    }
  }

  function golpear(lane, ahora) {
    var t = tiempoMs(), notas = S.notas, mejor = null;
    var st = S.strums[lane];
    // Tras reanudar, volver a pulsar continúa el sostenido activo.
    for (var h = 0; h < st.holds.length; h++) {
      if (st.holds[h].reanudarHasta) {
        st.holds.forEach(function (n) { n.reanudarHasta = 0; });
        confirmarStrum(lane, ahora, true);
        return;
      }
    }
    var i0 = lowerBound(notas, t - MISS_MS - 1);
    for (var i = i0; i < notas.length; i++) {
      var n = notas[i];
      if (n.t > t + HIT_MS) break;
      if (!n.jugador || n.lane !== lane || n.hit || n.miss) continue;
      if (Math.abs(n.t - t) <= HIT_MS) { mejor = n; break; }
    }
    if (mejor) {
      mejor.hit = true;
      if (mejor.fin > mejor.t && mejor.fin > t) { mejor.holding = true; st.holds.push(mejor); }
      else mejor.done = true;
      mostrarCalificacion(mejor, t - mejor.t, ahora);
      confirmarStrum(lane, ahora, false);
    } else {
      st.press = true; st.estado = "press"; st.pressT = ahora;
    }
  }

  function soltar(lane, ahora) {
    var st = S.strums[lane], t = tiempoMs();
    st.press = false;
    var sostenia = st.holds.length > 0;
    for (var i = st.holds.length - 1; i >= 0; i--) cortarHold(st.holds[i], t, ahora);
    if (sostenia) {
      st.confirm = ahora;
      st.estado = "static";
    } else if (st.estado === "press") st.estado = "static";
  }

  function actualizar(ahora) {
    var t = tiempoMs(), notas = S.notas;
    for (var pl = 0; pl < 4; pl++) {
      var ps = S.strums[pl];
      for (var q = ps.holds.length - 1; q >= 0; q--) {
        var hn = ps.holds[q];
        if (ps.press) {
          hn.reanudarHasta = 0;
          hn.liberacionAnticipada = false;
          if (t >= hn.fin) {
            completarHold(hn);
            ps.confirm = ahora;
            if (!ps.holds.length) { ps.estado = "press"; ps.pressT = ahora; }
          } else {
            ps.confirm = ahora + 60;
            ps.estado = "confirm";
          }
        } else if (t >= hn.fin && hn.reanudarHasta) {
          completarHold(hn);
        } else if (hn.reanudarHasta && ahora < hn.reanudarHasta) {
          // Margen para volver a pulsar después de una pausa.
        } else if (hn.liberacionAnticipada && t <= hn.t) {
          // Aún no comienza el sostenido.
        } else {
          cortarHold(hn, t, ahora);
        }
      }
    }
    var i0 = lowerBound(notas, t - MISS_MS - S.maxSus - 1000);
    for (var i = i0; i < notas.length; i++) {
      var n = notas[i];
      if (n.t > t + 1 && n.jugador) break;
      if (!n.jugador) {
        if (n.t > t) break;
        var st = S.strums[n.lane];
        if (!n.hit) { n.hit = true; confirmarStrum(n.lane, ahora, false); if (n.fin > n.t) n.holding = true; else n.done = true; }
        if (n.holding) {
          if (t >= n.fin) { n.holding = false; n.done = true; confirmarStrum(n.lane, ahora, false); }
          else { st.confirm = ahora + 60; st.estado = "confirm"; }
        }
      } else {
        if (!n.hit && !n.miss && t - n.t > MISS_MS) { n.miss = true; n.done = true; }
      }
    }
    for (var l = 0; l < 8; l++) {
      var s = S.strums[l];
      if (s.estado === "confirm" && s.confirm <= ahora && !s.press) s.estado = "static";
    }
    if (!S.pausado && t >= duracionMs() + 500) pausar();
  }

  function bucle() {
    if (!S) return;
    var ahora = performance.now();
    if (!S.pausado) {
      if (S.entrada && tiempoMs() >= 0) {
        S.entrada = false;
        if (S.sinAudio) { S.relojBase = 0; S.relojT0 = ahora; }
        else if (typeof startWaPlayback === "function") startWaPlayback(0);
      }
      actualizar(ahora);
      dibujar(ahora);
    } else {
      if (!S.pausaDibujada) { dibujar(S.pausaT0); S.pausaDibujada = true; }
      animarPausa(ahora);
    }
    S.raf = requestAnimationFrame(bucle);
  }

  // ---------- letras del menú de pausa ----------
  function etiqueta(texto) {
    var A = S.assets;
    if (A.labels[texto]) return A.labels[texto];
    var font = A.font;
    if (!font.letras) {
      font.letras = {};
      font.maxH = 0;
      Object.keys(font.frames).sort().forEach(function (k) {
        var m = /^(.*?)(\d{4})$/.exec(k);
        if (!m) return;
        if (!font.letras[m[1]]) font.letras[m[1]] = [];
        font.letras[m[1]].push(k);
        font.maxH = Math.max(font.maxH, font.frames[k].fh);
      });
    }
    var letras = [], ancho = 0;
    texto.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split("").forEach(function (c) {
      if (c === " ") { ancho += 40; return; }
      var fs = font.letras[c === "/" ? "-forward slash-" : c];
      if (!fs) return;
      var f = font.frames[fs[0]];
      letras.push({ fs: fs, x: ancho });
      ancho += f.fw;
    });
    var frames = [];
    for (var i = 0; i < 4; i++) {
      var c = document.createElement("canvas");
      c.width = Math.max(1, ancho); c.height = font.maxH || 1;
      var ctx = c.getContext("2d");
      letras.forEach(function (l) {
        var base = font.frames[l.fs[0]], f = font.frames[l.fs[i % l.fs.length]];
        ctx.drawImage(font.img, f.x, f.y, f.w, f.h, l.x - f.fx, c.height - base.fh - f.fy, f.w, f.h);
      });
      frames.push(c);
    }
    return A.labels[texto] = { frames: frames, width: ancho, height: font.maxH || 1 };
  }
  function pintarEtiqueta(b, texto) {
    var L = etiqueta(texto);
    if (b._label === L) return;
    b._label = L;
    b.setAttribute("aria-label", texto);
    var c = b._canvas;
    c.width = L.frames[0].width; c.height = L.frames[0].height;
    c.getContext("2d").drawImage(L.frames[0], 0, 0);
    b._frame = 0;
  }
  function moverMenu(inicial) {
    var bs = S.pausaBotones, esc = S.esc;
    function posicion(i) {
      var delta = i - S.sel;
      var sep = Math.min(150 * esc, S.h / 4);
      var x = Math.max(12, (S.w - 1280 * esc) / 2 + (90 + delta * 26) * esc);
      var y = S.h * 0.48 + delta * sep - bs[i]._label.height * bs[i]._escala / 2;
      // Mantener las tres opciones dentro de la pantalla.
      y = S.h * 0.48 + (i - 1) * sep + (1 - S.sel) * sep * 0.35 - bs[i]._label.height * bs[i]._escala / 2;
      return "translate(" + x + "px," + y + "px)";
    }
    bs.forEach(function (b, i) {
      var L = b._label;
      b._escala = Math.min(esc * 1.15, (S.w - 40) / Math.max(1, L.width));
      b.style.width = L.width * b._escala + "px";
      b.style.height = L.height * b._escala + "px";
      b.classList.toggle("ptm-sel", i === S.sel);
      if (inicial) {
        b.style.transition = "none";
        b.style.transform = "translate(" + (-L.width * b._escala) + "px," + ((70 * i + 30) * esc) + "px)";
      }
    });
    if (inicial) void S.root.querySelector("#ptm-pausa").offsetWidth;
    bs.forEach(function (b, i) {
      b.style.transition = "";
      b.style.transform = posicion(i);
    });
  }
  function animarPausa(ahora) {
    var frame = Math.floor((ahora - S.pausaT0) / (1000 / 24)) % 4;
    var bs = S.pausaBotones;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (b._frame === frame) continue;
      var c = b._canvas, ctx = c.getContext("2d");
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(b._label.frames[frame], 0, 0);
      b._frame = frame;
    }
    var m = S.assets.pauseMusic;
    var vol = Math.min(1, Math.max(0, (ahora - S.pausaT0) / 1200)) * 0.75;
    if (Math.abs(m.volume - vol) > 0.01 || (vol === 0.75 && m.volume !== vol)) m.volume = vol;
  }
  function detenerMusicaPausa() {
    if (!S) return;
    S.assets.pauseMusic.pause();
    S.assets.scrollSound.pause();
  }

  // ---------- pausa ----------
  // ---------- pausa ----------
  function pausar() {
    if (!S || S.pausado) return;
    var tPausa = tiempoMs();
    S.pausado = true;
    if (S.sinAudio || S.entrada) { S.relojBase = tPausa; }
    else if (typeof pauseWaPlayback === "function") pauseWaPlayback();
    for (var l = 0; l < 4; l++) { S.strums[l].press = false; }
    S.pausaT0 = performance.now();
    S.pausaDibujada = false;
    S.sel = 0;
    textoScroll();
    S.root.querySelector("#ptm-pausa").hidden = false;
    moverMenu(true);
    var m = S.assets.pauseMusic;
    m.volume = 0;
    try {
      if (isFinite(m.duration) && m.duration > 0) m.currentTime = Math.random() * m.duration / 2;
      var pm = m.play(); if (pm && pm.catch) pm.catch(function () {});
    } catch (e) {}
    var v = S.root.querySelector("#ptm-fondo"); try { v.pause(); } catch (e) {}
  }
  function reanudar() {
    if (!S || !S.pausado) return;
    detenerMusicaPausa();
    var pausaMs = performance.now() - S.pausaT0;
    S.strums.forEach(function (st) {
      st.confirm += pausaMs; st.animT += pausaMs;
      if (st.pressT) st.pressT += pausaMs;
    });
    S.ratings.forEach(function (r) { r.inicio += pausaMs; });
    for (var hl = 0; hl < 4; hl++) {
      var hs = S.strums[hl];
      hs.press = false;
      for (var hk in S.teclas) if (S.teclas[hk] === hl) hs.press = true;
      hs.holds.forEach(function (n) {
        n.reanudarHasta = hs.press ? 0 : performance.now() + 1000;
      });
    }
    S.pausado = false;
    S.root.querySelector("#ptm-pausa").hidden = true;
    if (S.sinAudio || S.entrada) S.relojT0 = performance.now();
    else if (typeof startWaPlayback === "function") startWaPlayback(tiempoMs() / 1000);
    var v = S.root.querySelector("#ptm-fondo"); var p = v.play(); if (p && p.catch) p.catch(function () {});
  }
  function alternarScroll() {
    S.down = !S.down;
    try { localStorage.setItem(LS_DOWN, S.down ? "1" : "0"); } catch (e) {}
    textoScroll();
    moverMenu(false);
    S.pausaDibujada = false;
  }
  function activarOpcion(a) {
    if (!S || !S.pausado) return;
    if (a === "reanudar") reanudar();
    else if (a === "scroll") alternarScroll();
    else if (a === "salir") salir();
  }

  function onKeyDown(e) {
    if (!S) return;
    e.stopImmediatePropagation();
    if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Escape") {
      e.preventDefault();
      if (e.repeat) return;
      if (!S.pausado) pausar();
      else if (e.code === "Escape") reanudar();
      else activarOpcion(S.pausaBotones[S.sel].dataset.a);
      return;
    }
    if (S.pausado) {
      var menuLane = carrilDe(e);
      if (e.code === "ArrowUp" || e.code === "ArrowDown" || e.code === "KeyW" || e.code === "KeyS" || menuLane === 1 || menuLane === 2) {
        e.preventDefault();
        if (e.repeat) return;
        var paso;
        if (e.code === "ArrowDown" || e.code === "KeyS") paso = 1;
        else if (e.code === "ArrowUp" || e.code === "KeyW") paso = -1;
        else paso = menuLane === 1 ? 1 : -1;
        S.sel = (S.sel + paso + S.pausaBotones.length) % S.pausaBotones.length;
        moverMenu(false);
        var a = S.assets.scrollSound;
        try { a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e2) {}
      }
      return;
    }
    var lane = carrilDe(e);
    if (lane < 0) return;
    e.preventDefault();
    if (e.repeat || S.teclas[e.code] !== undefined) return;
    S.teclas[e.code] = lane;
    S.strums[lane].press = true;
    S.strums[lane].pressT = performance.now();
    golpear(lane, performance.now());
  }
  function onKeyUp(e) {
    if (!S) return;
    e.stopImmediatePropagation();
    var lane = S.teclas[e.code];
    if (lane === undefined) { if (carrilDe(e) >= 0) e.preventDefault(); return; }
    delete S.teclas[e.code];
    e.preventDefault();
    // otra tecla del mismo carril sigue pulsada
    for (var k in S.teclas) if (S.teclas[k] === lane) return;
    S.strums[lane].press = false;
    if (!S.pausado) soltar(lane, performance.now());
  }
  function onBlur() {
    if (!S) return;
    if (!S.pausado) pausar();
    S.teclas = {};
    for (var l = 0; l < 4; l++) S.strums[l].press = false;
  }

  // ---------- abrir / salir ----------
  var abriendo = false;
  async function abrir() {
    if (S || abriendo) return;
    document.getElementById("menu-vista-wrapper") && document.getElementById("menu-vista-wrapper").classList.remove("open");
    if (typeof currentChartData === "undefined" || !currentChartData) { alert(tr("Abre un chart primero para usar PlayTest.")); return; }
    if (window.GCDAudio && typeof GCDAudio.pausarPorExterno === "function") GCDAudio.pausarPorExterno();
    var estaba = typeof isPlaying !== "undefined" && isPlaying;
    if (estaba && typeof togglePlayPause === "function") togglePlayPause();
    var tPrev = typeof getMasterSongTime === "function" ? getMasterSongTime() : 0;
    if (typeof pauseWaPlayback === "function") pauseWaPlayback();

    var assets;
    abriendo = true;
    var carga = document.createElement("div");
    carga.id = "ptm-carga";
    carga.textContent = tr("Cargando sprites…");
    document.body.appendChild(carga);
    try {
      assets = await cargarAssets();
    } catch (e) {
      if (window.GCDAudio && typeof GCDAudio.reanudarPorExterno === "function") GCDAudio.reanudarPorExterno();
      var lang = typeof window.gcdIdioma === "function" ? window.gcdIdioma() : "es";
      alert(lang === "en" ? "Could not load the FNF sprites. Check your connection and try again." :
            lang === "pt-BR" ? "Não foi possível carregar os sprites do FNF. Verifique sua conexão e tente novamente." :
            "No se pudieron cargar los sprites de FNF. Revisa tu conexión e inténtalo de nuevo.");
      return;
    } finally {
      abriendo = false;
      carga.remove();
    }
    var notas = juntarNotas();
    var maxSus = 0;
    notas.forEach(function (n) { if (n.fin - n.t > maxSus) maxSus = n.fin - n.t; });
    var down = false;
    try { down = localStorage.getItem(LS_DOWN) === "1"; } catch (e) {}

    cancelarCaptura();
    asignaciones = leerAsignacionesSiExiste();
    try { var seleccion = window.getSelection(); if (seleccion) seleccion.removeAllRanges(); } catch (e) {}
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var root = construir();
    S = {
      root: root, canvas: root.querySelector("#ptm-canvas"), assets: assets, notas: notas, maxSus: maxSus,
      speed: velocidad(), down: down, pausado: false, teclas: {}, asignaciones: asignaciones.map(function (a) { return a.slice(); }), sel: 0,
      ratings: [], bpm: Number(currentChartData.bpm) || 100,
      cambios: (Array.isArray(currentChartData.timeChanges) ? currentChartData.timeChanges : []).map(function (c) { return { t: Number(c && c.t) || 0, bpm: Number(c && c.bpm) || 0 }; }).sort(function (a, b) { return a.t - b.t; }),
      strums: [], tPrev: tPrev, raf: 0, visibles: 0
    };
    S.ctx = S.canvas.getContext("2d", { alpha: true });
    for (var l = 0; l < 8; l++) S.strums.push({ press: false, confirm: 0, animT: 0, estado: "static", holds: [] });
    var hay = typeof hayAudioCargado === "function" ? hayAudioCargado() : !!(audioInst || audioVoice1 || audioVoice2);
    S.sinAudio = !hay;
    S.pausaBotones = Array.prototype.slice.call(root.querySelectorAll("#ptm-pausa button"));
    S.entrada = true;
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    var recorrido = (S.h + 120 * S.esc) / (PX_PER_MS * S.speed * S.esc);
    S.relojBase = notas.length ? Math.min(0, notas[0].t - recorrido) : 0;
    S.relojT0 = performance.now();
    S.entrada = S.relojBase < 0;
    if (!S.entrada && !S.sinAudio && typeof startWaPlayback === "function") startWaPlayback(0);
    S.raf = requestAnimationFrame(bucle);
  }

  function salir() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    detenerMusicaPausa();
    if (typeof pauseWaPlayback === "function") pauseWaPlayback();
    window.removeEventListener("resize", medir);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", onBlur);
    var v = S.root.querySelector("#ptm-fondo"); try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
    S.root.remove();
    var tPrev = S.tPrev;
    S = null;
    if (typeof seekWaPlayback === "function") { try { seekWaPlayback(tPrev); } catch (e) {} }
    if (window.GCDAudio && typeof GCDAudio.reanudarPorExterno === "function") GCDAudio.reanudarPorExterno();
    if (typeof reposicionarScroll === "function") { try { reposicionarScroll(true); } catch (e) {} }
  }

  window.abrirPlayTestMinimalGCD = abrir;
  window.PlayTestMinimalGCD = {
    abrir: abrir, salir: salir, pausar: pausar, reanudar: reanudar,
    estado: function () {
      if (!S) return null;
      return { activo: true, pausado: S.pausado, down: S.down, t: tiempoMs(), notas: S.notas.length, visibles: S.visibles, speed: S.speed,
        hits: S.notas.filter(function (n) { return n.hit; }).length, miss: S.notas.filter(function (n) { return n.miss; }).length,
        assets: { strum: !!S.assets.strum, notes: !!S.assets.notes, hold: !!S.assets.hold, font: !!S.assets.font, pauseMusic: !S.assets.pauseMusic.paused },
        fondo: (function () { var v = S.root.querySelector("#ptm-fondo"); return { src: v.currentSrc, w: v.videoWidth, err: !!v.error }; })() };
    }
  };
})();
