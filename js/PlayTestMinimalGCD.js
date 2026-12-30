/* Slice GCD V0.9.1 B2 — PlayTest (Minimal Mode)
   Modo de juego dentro de Slice GCD: fondo menu-bg.png + strums/notas/sustains como FNF.
   Canvas único + requestAnimationFrame; solo se dibujan las notas dentro de la ventana visible. */
(function () {
  "use strict";

  var LS_DOWN = "slicegcd_playtest_minimal_downscroll";
  var LS_KEYS = "gcd_playtest_minimal_keys";
  var FONDO = "Interfaz/Fondos/menu-bg.png";
  var GH = "https://raw.githubusercontent.com/FunkinCrew/funkin.assets/main/";
  var DIRS = ["Left", "Down", "Up", "Right"];
  var HIT_MS = 160;       // ventana de golpe (como FNF: ±166 ms aprox.)
  var MISS_MS = 160;
  var PX_PER_MS = 0.45;   // velocidad base de FNF

  var S = null; // estado activo

  // Móvil: puntero principal táctil (pointer: coarse) o dispositivo solo táctil.
  function esMovil() {
    try {
      if (window.matchMedia) {
        if (window.matchMedia("(pointer: coarse)").matches) return true;
        if ((navigator.maxTouchPoints || 0) > 0 && !window.matchMedia("(any-pointer: fine)").matches) return true;
        return false;
      }
    } catch (e) {}
    return (navigator.maxTouchPoints || 0) > 0;
  }
  var PAUSA_PNG = "Interfaz/Fondos/pause-button.png";
  var PAUSA_XML = "Interfaz/Fondos/pause-button.xml";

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
  // Igual que ghAsset pero sin reintentos: para rutas que pueden no existir (404 inmediato).
  var faltantes = {};
  async function ghUnaVez(path, convertir) {
    if (faltantes[path]) throw new Error(path);
    var c = await cacheGet(path);
    if (c instanceof Blob && c.size) {
      try { return await convertir(c); } catch (e) { await cacheWrite(path, null, true); }
    }
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    try {
      var res = await fetch(GH + path, ctrl ? { signal: ctrl.signal } : {});
      if (res.status === 404) { faltantes[path] = true; throw new Error(path + ": 404"); }
      if (!res.ok) throw new Error(path + ": " + res.status);
      var b = await res.blob();
      if (!b.size) throw new Error(path);
      var valor = await convertir(b);
      cacheWrite(path, b, false);
      return valor;
    } finally { clearTimeout(timer); }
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

  // ---------- rework-38: notestyles (funkin, pixel y los del mod vinculado) ----------
  // Rutas como FNF (Paths.hx): "lib:ruta" -> lib/images|sounds/ruta; "default" = preload;
  // sin librería: shared, luego preload. Se busca primero en el mod vinculado y luego en GitHub.
  var EXT_IMG = [".png", ".astc", ".ktx2", ".ktx", ".dds"];

  function blobTexto(b) { return b.text(); }
  function ghCrudo(path, conv) { return ghUnaVez(path, conv || (async function (b) { return b; })); }

  async function contextoModMinimal() {
    try {
      var M = window.ModsReworkGCD;
      if (!M || typeof M.obtenerContextoPruebaFNF !== "function") return null;
      var c = await M.obtenerContextoPruebaFNF();
      var a = c && c.activo;
      if (!a || !Array.isArray(a.paths) || typeof a.leer !== "function") return null;
      var mapa = new Map();
      a.paths.forEach(function (p) {
        var n = String(p || "").replace(/\\/g, "/").replace(/^\/+/, "");
        mapa.set(n.toLowerCase(), p);
      });
      // Mods dentro de una carpeta envoltorio (p. ej. "MiMod/data/...").
      var prefijos = [""];
      mapa.forEach(function (_, k) {
        var m = /^([^/]+)\/(data|gameplay|shared|images|songs|preload|week[0-9a-z]+)\//.exec(k);
        if (m && prefijos.indexOf(m[1] + "/") < 0) prefijos.push(m[1] + "/");
      });
      return { mapa: mapa, prefijos: prefijos, leer: a.leer, isPreview5: !!a.isPreview5, id: a.id };
    } catch (e) { return null; }
  }
  async function modBlob(mod, cands) {
    if (!mod) return null;
    for (var i = 0; i < cands.length; i++) {
      for (var j = 0; j < mod.prefijos.length; j++) {
        var orig = mod.mapa.get(mod.prefijos[j] + cands[i].toLowerCase());
        if (orig === undefined) continue;
        try {
          var b = await mod.leer(orig);
          if (b && b.size) return { blob: b, ruta: mod.prefijos[j] + cands[i] };
        } catch (e) {}
      }
    }
    return null;
  }
  function partirRuta(ap) {
    var s = String(ap || "").replace(/\\/g, "/");
    var i = s.indexOf(":");
    if (i > 0) {
      var lib = s.slice(0, i);
      if (lib === "default") lib = "preload";
      return { lib: lib, ruta: s.slice(i + 1).replace(/^\/+/, "") };
    }
    return { lib: null, ruta: s.replace(/^\/+/, "") };
  }
  function candidatos(ap, tipo) {
    var p = partirRuta(ap), r = p.ruta.replace(/\.(png|ogg|mp3)$/i, "");
    var out = [];
    function add(x) { if (x && out.indexOf(x) < 0) out.push(x); }
    if (tipo === "imagen") {
      var bases = [];
      if (p.lib) bases.push(p.lib + "/images/" + r, "assets/" + p.lib + "/images/" + r);
      else if (/^(gameplay|ui|images)\//i.test(r)) bases.push(r);
      else bases.push("shared/images/" + r, "preload/images/" + r, "images/" + r, r);
      bases.forEach(function (b) { EXT_IMG.forEach(function (e) { add(b + e); }); });
    } else if (tipo === "xml") {
      var bx = [];
      if (p.lib) bx.push(p.lib + "/images/" + r, "assets/" + p.lib + "/images/" + r);
      else if (/^(gameplay|ui|images)\//i.test(r)) bx.push(r);
      else bx.push("shared/images/" + r, "preload/images/" + r, "images/" + r, r);
      bx.forEach(function (b) { add(b + ".xml"); });
    } else if (tipo === "sonido") {
      var bs = [];
      if (p.lib) bs.push(p.lib + "/sounds/" + r, "assets/" + p.lib + "/sounds/" + r, p.lib + "/music/" + r);
      else if (/^(gameplay|ui|sounds)\//i.test(r)) bs.push(r);
      else bs.push("shared/sounds/" + r, "preload/sounds/" + r, "sounds/" + r, r);
      var ogg = !!new Audio().canPlayType('audio/ogg; codecs="vorbis"');
      bs.forEach(function (b) { (ogg ? [".ogg", ".mp3"] : [".mp3", ".ogg"]).forEach(function (e) { add(b + e); }); });
    } else if (tipo === "atlas") {
      // Carpeta Animate atlas (Animation.json + spritemap).
      if (p.lib) add(p.lib + "/images/" + r);
      else add(r);
    }
    return out;
  }
  async function buscarBlob(mod, ap, tipo) {
    var cands = candidatos(ap, tipo);
    var m = await modBlob(mod, cands);
    if (m) return m.blob;
    for (var i = 0; i < cands.length; i++) {
      try { return await ghCrudo(cands[i]); } catch (e) {}
    }
    return null;
  }
  async function buscarJson(mod, cands) {
    var m = await modBlob(mod, cands);
    if (m) { try { return JSON.parse((await m.blob.text()).replace(/^\uFEFF/, "")); } catch (e) {} }
    for (var i = 0; i < cands.length; i++) {
      try { return JSON.parse((await ghCrudo(cands[i], blobTexto)).replace(/^\uFEFF/, "")); } catch (e) {}
    }
    return null;
  }
  async function imagenDeBlob(b) {
    if (typeof normalizarImagenGCD === "function") { try { b = await normalizarImagenGCD(b); } catch (e) {} }
    if (typeof normalizarImagenDDS === "function") { try { b = await normalizarImagenDDS(b); } catch (e) {} }
    return blobImg(b);
  }

  // Frames por prefijo como Flixel (addByPrefix): empieza por el prefijo; si hay con sufijo numérico, solo esos.
  function framesPrefijo(frames, prefijo) {
    var keys = Object.keys(frames).sort();
    var p = String(prefijo || "");
    var todos = keys.filter(function (k) { return k.slice(0, p.length) === p; });
    var num = todos.filter(function (k) { return /^\d*$/.test(k.slice(p.length)); });
    return num.length ? num : todos;
  }

  // Atlas sparrow (png+xml), imagen suelta, cuadrícula pixel o Animate atlas.
  async function cargarAtlasEstilo(mod, ap, renderType) {
    if (!ap) return null;
    var imgBlob = await buscarBlob(mod, ap, "imagen");
    if (imgBlob && renderType !== "animateatlas") {
      var img = await imagenDeBlob(imgBlob);
      var xmlBlob = await buscarBlob(mod, ap, "xml");
      if (xmlBlob) {
        var frames = parseAtlas(await xmlBlob.text());
        if (Object.keys(frames).length) return { tipo: "sparrow", img: img, frames: frames };
      }
      return { tipo: "imagen", img: img, frames: null };
    }
    if (typeof atlasParsearAnimacion === "function") {
      var base = candidatos(ap, "atlas")[0];
      var animJson = await buscarJson(mod, [base + "/Animation.json"]);
      if (animJson) {
        var modelo = atlasParsearAnimacion(animJson);
        var mapas = [];
        if (mod) mod.mapa.forEach(function (_, k) {
          mod.prefijos.forEach(function (pre) {
            if (k.indexOf(pre + base.toLowerCase() + "/spritemap") === 0 && /\.json$/.test(k)) mapas.push(k.slice(pre.length));
          });
        });
        if (!mapas.length) mapas.push(base + "/spritemap1.json");
        var cargo = false;
        for (var i = 0; i < mapas.length; i++) {
          var sm = await buscarJson(mod, [mapas[i]]);
          if (!sm) continue;
          var spr = atlasLeerSpritemap(sm);
          var pngRuta = mapas[i].replace(/\.json$/i, ".png");
          var pb = await modBlob(mod, [pngRuta]);
          var pblob = pb ? pb.blob : null;
          if (!pblob) { try { pblob = await ghCrudo(pngRuta); } catch (e) {} }
          if (!pblob) continue;
          atlasAgregarSpritemap(modelo, spr, await imagenDeBlob(pblob));
          cargo = true;
        }
        if (cargo) return { tipo: "animate", modelo: modelo };
      }
    }
    if (imgBlob) return { tipo: "imagen", img: await imagenDeBlob(imgBlob), frames: null };
    return null;
  }

  // Cuadrícula pixel (sin XML): arrows-pixels = 4 columnas de 17px; filas static / nota / press / confirm.
  function atlasCuadriculaPixel(atlas) {
    if (!atlas || atlas.tipo !== "imagen") return atlas;
    var img = atlas.img, cw = img.naturalWidth / 4, ch = cw;
    var filas = Math.floor(img.naturalHeight / ch + 0.001);
    var frames = {};
    function poner(nombre, col, fila) {
      if (fila >= filas) return;
      frames[nombre] = { x: col * cw, y: fila * ch, w: cw, h: ch, fx: 0, fy: 0, fw: cw, fh: ch };
    }
    DIRS.forEach(function (d, c) {
      poner("static" + d + "0001", c, 0);
      poner("note" + d + "0001", c, 1);
      poner("pressed" + d + "0001", c, 1);
      poner("pressed" + d + "0002", c, Math.min(2, filas - 1));
      poner("confirm" + d + "0001", c, Math.min(3, filas - 1));
      poner("confirm" + d + "0002", c, Math.min(4, filas - 1));
    });
    atlas.tipo = "sparrow"; atlas.frames = frames;
    return atlas;
  }

  function notaEstiloId() {
    var cd = currentChartData || {};
    if (typeof window.noteStyleActualGCD === "function") { var v = window.noteStyleActualGCD(cd); if (v) return String(v); }
    if (typeof cd.noteStyle === "string" && cd.noteStyle) return cd.noteStyle;
    if (cd.metaExtra && typeof cd.metaExtra.noteStyle === "string" && cd.metaExtra.noteStyle) return cd.metaExtra.noteStyle;
    return "funkin";
  }

  async function leerNoteStyleJson(mod, id) {
    id = String(id || "").trim();
    if (!id || /[\\/]/.test(id)) return null;
    var bajo = id.toLowerCase();
    var cands = ["data/notestyles/" + id + ".json", "preload/data/notestyles/" + id + ".json",
      "gameplay/notestyles/" + id + ".json", "gameplay/notestyles/" + id + "/" + id + ".json"];
    if (mod) {
      // Coincidencia sin distinguir mayúsculas.
      mod.mapa.forEach(function (_, k) {
        var m = /(?:^|\/)(?:data|gameplay)\/notestyles\/([^/]+?)(?:\/([^/]+))?\.json$/.exec(k);
        if (!m) return;
        var nombre = m[2] !== undefined ? (m[1] === m[2] ? m[1] : null) : m[1];
        if (nombre === bajo && cands.indexOf(k) < 0) cands.unshift(k);
      });
    }
    var j = await buscarJson(mod, cands);
    if (!j && (bajo === "funkin" || bajo === "pixel")) j = await buscarJson(null, ["preload/data/notestyles/" + bajo + ".json"]);
    return j;
  }

  // Cadena del estilo + fallbacks (el hijo pisa al padre, clave por clave).
  async function cadenaNoteStyle(mod, id) {
    var cadena = [], visto = {}, actual = id;
    for (var i = 0; i < 8 && actual && !visto[actual]; i++) {
      visto[actual] = true;
      var j = await leerNoteStyleJson(mod, actual);
      if (!j) break;
      cadena.push({ id: actual, json: j });
      actual = typeof j.fallback === "string" && j.fallback ? j.fallback : null;
    }
    if (!cadena.length || String(cadena[cadena.length - 1].id).toLowerCase() !== "funkin") {
      var f = await leerNoteStyleJson(null, "funkin");
      if (f && !visto.funkin) cadena.push({ id: "funkin", json: f });
    }
    return cadena;
  }
  function assetEstilo(cadena, clave) {
    for (var i = 0; i < cadena.length; i++) {
      var a = cadena[i].json && cadena[i].json.assets && cadena[i].json.assets[clave];
      if (a !== undefined && a !== null) return a;
    }
    return null;
  }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function offs(v) { return Array.isArray(v) ? [num(v[0], 0), num(v[1], 0)] : [0, 0]; }

  async function cargarEstiloNotas(mod, id) {
    var cadena = await cadenaNoteStyle(mod, id);
    var E = { id: id, cadena: cadena.map(function (c) { return c.id; }), mod: mod ? mod.id : null };

    var aN = assetEstilo(cadena, "note") || {};
    E.note = { atlas: await cargarAtlasEstilo(mod, aN.assetPath || "shared:notes", aN.renderType), scale: num(aN.scale, 0.7),
      pixel: !!aN.isPixel, offsets: offs(aN.offsets), animated: !!aN.animated, pref: {}, fps: {} };
    if (E.note.pixel) atlasCuadriculaPixel(E.note.atlas);
    ["left", "down", "up", "right"].forEach(function (d) {
      var dd = aN.data && aN.data[d];
      E.note.pref[d] = dd && dd.prefix ? dd.prefix : "note" + d.charAt(0).toUpperCase() + d.slice(1);
      E.note.fps[d] = dd && num(dd.frameRate, 24) || 24;
    });

    var aS = assetEstilo(cadena, "noteStrumline") || {};
    E.strum = { atlas: await cargarAtlasEstilo(mod, aS.assetPath || "shared:noteStrumline", aS.renderType), scale: num(aS.scale, 0.7),
      pixel: !!aS.isPixel, offsets: offs(aS.offsets), anim: {} };
    if (E.strum.pixel) atlasCuadriculaPixel(E.strum.atlas);
    ["left", "down", "up", "right"].forEach(function (d) {
      var D = d.charAt(0).toUpperCase() + d.slice(1);
      [["Static", "static"], ["Press", "press"], ["Confirm", "confirm"], ["ConfirmHold", "confirm"]].forEach(function (par) {
        var dd = aS.data && aS.data[d + par[0]];
        E.strum.anim[d + par[0]] = { prefix: dd && dd.prefix ? dd.prefix : par[1] + D, fps: (dd && num(dd.frameRate, 24)) || 24,
          loop: !!(dd && dd.looped) };
      });
    });

    var aH = assetEstilo(cadena, "holdNote") || {};
    var hb = await buscarBlob(mod, aH.assetPath || "NOTE_hold_assets", "imagen");
    E.hold = { img: hb ? await imagenDeBlob(hb) : null, scale: num(aH.scale, 0.7), pixel: !!aH.isPixel, offsets: offs(aH.offsets) };

    E.ratings = {};
    await Promise.all(["sick", "good", "bad", "shit"].map(async function (r) {
      var R = r.charAt(0).toUpperCase() + r.slice(1);
      var a = assetEstilo(cadena, "judgement" + R) || {};
      var b = await buscarBlob(mod, a.assetPath || ("default:ui/popup/funkin/" + r), "imagen");
      E.ratings[r] = { img: b ? await imagenDeBlob(b) : null, scale: num(a.scale, 0.65), pixel: !!a.isPixel, offsets: offs(a.offsets) };
    }));

    E.countdown = {};
    await Promise.all([["three", "Three"], ["two", "Two"], ["one", "One"], ["go", "Go"]].map(async function (par) {
      var a = assetEstilo(cadena, "countdown" + par[1]) || {};
      var c = { img: null, scale: num(a.scale, 1), pixel: !!a.isPixel, offsets: offs(a.offsets), sound: null };
      if (a.assetPath) {
        var b = await buscarBlob(mod, a.assetPath, "imagen");
        if (b) c.img = await imagenDeBlob(b);
      }
      var ap = a.data && a.data.audioPath;
      if (ap) {
        var sb = await buscarBlob(mod, ap, "sonido");
        if (sb) { try { c.sound = await audioBlob(sb); } catch (e) {} }
      }
      E.countdown[par[0]] = c;
    }));
    return E;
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
    // En móvil el toque sí se usa (pausa, menú de pausa y flechas).
    if (S && S.movil && (e.pointerType === "touch" || e.pointerType === "pen" || e.type.indexOf("touch") === 0)) return;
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
      '<img id="ptm-fondo" alt="" draggable="false">' +
      '<canvas id="ptm-canvas"></canvas>' +
      '<div id="ptm-pausa" hidden data-no-i18n><div class="ptm-menu">' +
      '<button type="button" data-a="reanudar"><canvas></canvas></button>' +
      '<button type="button" data-a="reiniciar"><canvas></canvas></button>' +
      '<button type="button" data-a="scroll"><canvas></canvas></button>' +
      '<button type="button" data-a="salir"><canvas></canvas></button>' +
      '</div></div>';
    document.body.appendChild(root);
    var v = root.querySelector("#ptm-fondo");
    v.src = FONDO;
    v.addEventListener("error", function () { v.style.display = "none"; });
    root.querySelectorAll("#ptm-pausa button").forEach(function (b) { b._canvas = b.querySelector("canvas"); b.tabIndex = -1; });
    return root;
  }

  function textoScroll() {
    var bs = S.pausaBotones;
    for (var i = 0; i < bs.length; i++) {
      var a = bs[i].dataset.a;
      if (a === "reanudar") pintarEtiqueta(bs[i], tr("Reanudar"));
      else if (a === "reiniciar") pintarEtiqueta(bs[i], tr("Reiniciar"));
      else if (a === "scroll") pintarEtiqueta(bs[i], S.down ? "Downscroll" : "Upscroll");
      else if (a === "salir") pintarEtiqueta(bs[i], tr("Salir"));
    }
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
    var E = S.estilo;
    S.escNota = E ? E.note.scale * S.esc : ns;
    S.escStrum = E ? E.strum.scale * S.esc : ns;
    S.escHold = E ? E.hold.scale * S.esc : ns;
    S.paso = 112 * S.esc;           // separación entre strums
    var anchoGrupo = S.paso * 4;
    S.xOp = (w * 0.25) - anchoGrupo / 2 + S.paso / 2;
    S.xPl = (w * 0.75) - anchoGrupo / 2 + S.paso / 2;
    S.margen = 50 * S.esc;
    if (S.movil) { calcularHitboxes(); calcularBotonPausa(); }
    if (S.pausado && S.pausaBotones) { moverMenu(false); S.pausaDibujada = false; }
  }

  function strumY() {
    var alto = 110 * S.esc;
    return S.down ? (S.h - S.margen - alto) : S.margen;
  }
  function strumX(lane) {
    return (lane < 4 ? S.xPl : S.xOp) + (lane % 4) * S.paso;
  }
  function offStrumX() { var E = S.estilo; return E && E.strum.atlas ? E.strum.offsets[0] * S.esc : 0; }
  function offStrumY() { var E = S.estilo; return E && E.strum.atlas ? E.strum.offsets[1] * S.esc : 0; }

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

  // Dibuja un frame sparrow / imagen / Animate atlas centrado en (cx, cy), como el hitbox centrado de Flixel.
  function dibujarAtlas(ctx, atlas, nombre, idx, cx, cy, escala, alpha) {
    if (!atlas) return false;
    var suave = !atlas.pixel;
    if (ctx.imageSmoothingEnabled !== suave) ctx.imageSmoothingEnabled = suave;
    if (atlas.tipo === "animate") {
      animAtlas(atlas, nombre);
      var a = atlas.anims[nombre];
      if (!a) return false;
      var k = Math.max(0, Math.min(a.frames.length - 1, idx || 0));
      var fr = a.frames[k];
      var clave = nombre + ":" + k;
      var b = atlas.bounds[clave];
      if (b === undefined) b = atlas.bounds[clave] = atlasBounds(atlas.modelo, a.timeline, fr) || null;
      if (!b) return false;
      var e = escala * S.dpr;
      var tx = cx * S.dpr - (b.minX + b.maxX) / 2 * e;
      var ty = cy * S.dpr - (b.minY + b.maxY) / 2 * e;
      if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = alpha;
      atlasDibujar(ctx, atlas.modelo, a.timeline, fr, [e, 0, 0, e, tx, ty]);
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = 1;
      return true;
    }
    if (atlas.tipo === "imagen") {
      var im = atlas.img, w = im.naturalWidth * escala, h = im.naturalHeight * escala;
      if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = alpha;
      ctx.drawImage(im, cx - w / 2, cy - h / 2, w, h);
      if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = 1;
      return true;
    }
    var lista = atlas.pref[nombre];
    if (!lista) lista = atlas.pref[nombre] = framesPrefijo(atlas.frames, nombre);
    if (!lista.length) return false;
    var q = Math.max(0, Math.min(lista.length - 1, idx || 0));
    return dibujarFrame(ctx, atlas, lista[q], cx, cy, escala, alpha);
  }
  function prepararAtlas(atlas, pixel) {
    if (!atlas) return null;
    atlas.pixel = !!pixel;
    if (atlas.tipo !== "animate") atlas.pref = {};
    else { atlas.anims = {}; atlas.bounds = {}; }
    return atlas;
  }
  function animAtlas(atlas, nombre) {
    if (!atlas || atlas.tipo !== "animate") return;
    if (atlas.anims[nombre] !== undefined) return;
    atlas.anims[nombre] = atlasBuscarAnimacion(atlas.modelo, { prefijo: nombre, animType: "framelabel" }) || null;
  }
  function largoAnim(atlas, nombre) {
    if (!atlas) return 0;
    if (atlas.tipo === "animate") { animAtlas(atlas, nombre); var a = atlas.anims[nombre]; return a ? a.frames.length : 0; }
    if (atlas.tipo === "imagen") return 1;
    if (!atlas.pref[nombre]) atlas.pref[nombre] = framesPrefijo(atlas.frames, nombre);
    return atlas.pref[nombre].length;
  }

  var DIR_MIN = ["left", "down", "up", "right"];
  function dibujarStrum(ctx, lane, ahora) {
    var st = S.strums[lane], E = S.estilo;
    var cx = strumX(lane), cy = strumY() + 55 * S.esc;
    var sosteniendo = lane < 4 && st.press && st.holds.length > 0;
    var estado = sosteniendo ? "ConfirmHold" : (st.confirm > ahora ? "Confirm" : (st.press ? "Press" : "Static"));
    if (!E || !E.strum.atlas) {
      var atlas0 = S.assets.strum, dir0 = DIRS[lane % 4];
      var est0 = estado === "ConfirmHold" ? "confirm" : estado.toLowerCase();
      var frames = atlas0.anim[est0 + dir0];
      var inicio0 = (est0 === "press" ? st.pressT : st.animT) || 0;
      var idx0 = est0 === "static" ? 0 : Math.max(0, Math.floor((ahora - inicio0) / (1000 / 24)));
      if (idx0 >= frames.length) idx0 = frames.length - 1;
      if (!ctx.imageSmoothingEnabled) ctx.imageSmoothingEnabled = true;
      dibujarFrame(ctx, atlas0, frames[idx0], cx, cy, S.ns);
      return;
    }
    var atlas = E.strum.atlas, d = DIR_MIN[lane % 4];
    var an = E.strum.anim[d + estado];
    if (estado === "ConfirmHold" && !largoAnim(atlas, an.prefix)) an = E.strum.anim[d + "Confirm"];
    var inicio = (estado === "Press" ? st.pressT : st.animT) || 0;
    var idx = estado === "Static" ? 0 : Math.max(0, Math.floor((ahora - inicio) / (1000 / an.fps)));
    // El offset del notestyle se suma a la posición del strum (applyStrumlineOffsets).
    dibujarAtlas(ctx, atlas, an.prefix, idx, cx + E.strum.offsets[0] * S.esc, cy + E.strum.offsets[1] * S.esc, S.escStrum);
  }

  var NOTAS_ANIM = ["noteLeft", "noteDown", "noteUp", "noteRight"];
  function dibujarNota(ctx, dir, cx, cy, alpha, ahora) {
    var E = S.estilo;
    if (!E || !E.note.atlas) {
      var atlas = S.assets.notes;
      if (!ctx.imageSmoothingEnabled) ctx.imageSmoothingEnabled = true;
      dibujarFrame(ctx, atlas, atlas.anim[NOTAS_ANIM[dir]][0], cx, cy, S.ns, alpha);
      return;
    }
    var dn = DIR_MIN[dir], pref = E.note.pref[dn], idx = 0;
    if (E.note.animated && ahora !== undefined) {
      var largo = largoAnim(E.note.atlas, pref);
      if (largo > 1) idx = Math.floor(ahora / (1000 / E.note.fps[dn])) % largo;
    }
    // Offset de la nota: Flixel lo resta al dibujar.
    dibujarAtlas(ctx, E.note.atlas, pref, idx, cx - E.note.offsets[0] * S.esc, cy - E.note.offsets[1] * S.esc, S.escNota, alpha);
  }
  // Tira vertical de la pieza del sustain, repitiendo la textura (drawImage no repite si el origen se sale de la imagen).
  function tiraSustain(ctx, im, sx, sw, x, y, ancho, alto, esc, desde) {
    var H = im.naturalHeight || im.height;
    var pos = 0, src = desde % H;
    while (pos < alto - 0.01) {
      var dispSrc = Math.min(H - src, (alto - pos) / esc);
      if (dispSrc <= 0.001) { src = 0; continue; }
      var dh = Math.min(alto - pos, dispSrc * esc);
      ctx.drawImage(im, sx, src, sw, dispSrc, x, y + pos, ancho, dh);
      pos += dh;
      src = 0;
    }
  }

  // Sustain como SustainTrail.hx de FNF: nace del centro de la nota (o del strum si se sostiene),
  // la pieza llega hasta endOffset de la cola y el remate (end cap) se dibuja hasta bottomClip.
  // yCabeza / yCola: centros; dirCrec: +1 si la cola queda debajo (upscroll), -1 si queda arriba (downscroll).
  function dibujarSustain(ctx, n, cx, yCabeza, yCola, alpha) {
    var E = S.estilo;
    var propio = !!(E && E.hold.img);
    var im = propio ? E.hold.img : S.assets.hold;
    if (!im) return;
    var esc = propio ? S.escHold : S.ns;
    var pixel = propio && E.hold.pixel;
    if (ctx.imageSmoothingEnabled === pixel) ctx.imageSmoothingEnabled = !pixel;
    var H = im.naturalHeight || im.height, W = im.naturalWidth || im.width;
    var endOffset = pixel ? 1 : 0.5, bottomClip = pixel ? 1 : 0.9;
    var largo = Math.abs(yCola - yCabeza);
    if (largo < 0.5) return;
    var dirCrec = yCola >= yCabeza ? 1 : -1;
    if (propio) { cx -= E.hold.offsets[0] * S.esc; yCabeza -= E.hold.offsets[1] * S.esc; }
    var seg = W / 8, ancho = seg * esc;
    var x = cx - ancho / 2;
    var pieza = n.dir * 2, fin = pieza + 1;
    var altoPieza = endOffset * H * esc;
    var cuerpo = largo - altoPieza;
    var altoFin = bottomClip * H * esc;
    ctx.globalAlpha = alpha;
    if (cuerpo > 0.01) {
      var y0 = dirCrec > 0 ? yCabeza : yCabeza - cuerpo;
      var a = Math.max(0, y0), b = Math.min(S.h, y0 + cuerpo);
      if (b > a) tiraSustain(ctx, im, pieza * seg, seg, x, a, ancho, b - a, esc, (a - y0) / esc);
      var yFin = dirCrec > 0 ? y0 + cuerpo : y0;
      // Remate: en downscroll se voltea (flipY) y sale desde el final de la pieza hacia arriba.
      var tope = dirCrec > 0 ? yFin : yFin - altoFin;
      if (tope < S.h && tope + altoFin > 0) {
        if (dirCrec > 0) {
          ctx.drawImage(im, fin * seg, 0, seg, bottomClip * H, x, yFin, ancho, altoFin);
        } else {
          ctx.save();
          ctx.translate(x, yFin);
          ctx.scale(1, -1);
          ctx.drawImage(im, fin * seg, 0, seg, bottomClip * H, 0, 0, ancho, altoFin);
          ctx.restore();
        }
      }
    } else {
      // Sostenido casi terminado: solo queda parte del remate.
      var frac = Math.max(0, largo / altoPieza);
      var srcH = bottomClip * H * frac;
      if (srcH > 0.01) {
        if (dirCrec > 0) {
          ctx.drawImage(im, fin * seg, 0, seg, srcH, x, yCabeza, ancho, largo);
        } else {
          ctx.save();
          ctx.translate(x, yCabeza);
          ctx.scale(1, -1);
          ctx.drawImage(im, fin * seg, 0, seg, srcH, 0, 0, ancho, largo);
          ctx.restore();
        }
      }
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
    var sy = strumY() + 55 * S.esc + offStrumY();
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
        var cx = strumX(n.lane) + offStrumX();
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
          if (n.miss) { dibujarNota(ctx, n.dir, cx, y, 0.3, ahora); S.visibles++; continue; }
          dibujarNota(ctx, n.dir, cx, y, 1, ahora); S.visibles++;
        }
      }
    }
    dibujarCalificaciones(ctx, ahora);
    dibujarCountdown(ctx, t);
    if (S.movil && !S.pausado) dibujarBotonPausa(ctx, ahora);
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
      img: (S.estilo && S.estilo.ratings[r] && S.estilo.ratings[r].img) || S.assets.ratings[r],
      est: S.estilo && S.estilo.ratings[r] && S.estilo.ratings[r].img ? S.estilo.ratings[r] : null, rating: r, inicio: ahora,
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
      var escala = (r.est ? r.est.scale : 0.65) * S.esc;
      var suave = !(r.est && r.est.pixel);
      if (ctx.imageSmoothingEnabled !== suave) ctx.imageSmoothingEnabled = suave;
      var w = r.img.naturalWidth * escala, h = r.img.naturalHeight * escala;
      var cx = (S.w - 1280 * S.esc) / 2 + (1280 * 0.474 + r.vx * t) * S.esc;
      var cy = (S.h - 720 * S.esc) / 2 + (720 * 0.45 - 60 + r.vy * t + 275 * t * t) * S.esc;
      if (r.est) { cx -= r.est.offsets[0] * escala; cy -= r.est.offsets[1] * escala; }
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
      actualizarCountdown(tiempoMs());
      dibujar(ahora);
    } else {
      if (!S.pausaDibujada) {
        dibujar(S.pausaT0); S.pausaDibujada = true;
        if (S.movil && S.animPausa && ahora - S.pausaT0 >= 900) { S.animPausa.terminada = false; }
      }
      if (S.movil) dibujarAnimPausa(ahora);
      animarPausa(ahora);
    }
    S.raf = requestAnimationFrame(bucle);
  }

  // ---------- cuenta regresiva de FNF (Countdown.hx): empieza en -5 beats; THREE/TWO/ONE/GO en -4/-3/-2/-1 ----------
  var CD_PASOS = [["three", -4], ["two", -3], ["one", -2], ["go", -1]];
  function cubeInOut(x) {
    x *= 2;
    if (x < 1) return 0.5 * x * x * x;
    x -= 2;
    return 0.5 * (x * x * x + 2);
  }
  function actualizarCountdown(t) {
    var C = S.countdown;
    if (!C || !S.estilo) return;
    var beat = C.beat;
    for (var i = 0; i < CD_PASOS.length; i++) {
      if (C.hechos[i]) continue;
      var inicio = CD_PASOS[i][1] * beat;
      if (t < inicio) break;
      C.hechos[i] = true;
      if (t - inicio > beat) continue; // paso ya vencido (no debería pasar al abrir)
      var paso = S.estilo.countdown[CD_PASOS[i][0]];
      if (!paso) continue;
      if (paso.sound) {
        try { paso.sound.currentTime = 0; paso.sound.volume = 0.6; var p = paso.sound.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        C.sonidos.push(paso.sound);
      }
      if (paso.img) C.sprite = { paso: paso, t0: inicio };
    }
    if (C.sprite && t >= C.sprite.t0 + beat) C.sprite = null;
  }
  function dibujarCountdown(ctx, t) {
    var C = S.countdown;
    if (!C || !C.sprite) return;
    var paso = C.sprite.paso;
    var prog = Math.max(0, Math.min(1, (t - C.sprite.t0) / C.beat));
    var alpha = 1 - (paso.pixel ? Math.floor(prog * 8) / 8 : cubeInOut(prog));
    if (alpha <= 0) return;
    var img = paso.img, esc = paso.scale * S.esc;
    var w = img.naturalWidth * esc, h = img.naturalHeight * esc;
    var cx = S.w / 2 + paso.offsets[0] * S.esc, cy = S.h / 2 + paso.offsets[1] * S.esc;
    var suave = !paso.pixel;
    if (ctx.imageSmoothingEnabled !== suave) ctx.imageSmoothingEnabled = suave;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.globalAlpha = 1;
  }
  function detenerSonidosCountdown() {
    if (!S || !S.countdown) return;
    S.countdown.sonidos.forEach(function (a) { try { a.pause(); } catch (e) {} });
    S.countdown.sonidos = [];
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
      var sep = Math.min(150 * esc, S.h / (bs.length + 1));
      var x = Math.max(12, (S.w - 1280 * esc) / 2 + (90 + delta * 26) * esc);
      var y = S.h * 0.48 + delta * sep - bs[i]._label.height * bs[i]._escala / 2;
      // Mantener las tres opciones dentro de la pantalla.
      var centro = (bs.length - 1) / 2;
      y = S.h * 0.48 + (i - centro) * sep + (centro - S.sel) * sep * 0.35 - bs[i]._label.height * bs[i]._escala / 2;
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
    if (S.countdown) {
      S.countdown.tPausa = tPausa;
      S.countdown.sonidos.forEach(function (a) { try { a.pause(); } catch (e) {} });
    }
    if (S.sinAudio || S.entrada) { S.relojBase = tPausa; }
    else if (typeof pauseWaPlayback === "function") pauseWaPlayback();
    for (var l = 0; l < 4; l++) { S.strums[l].press = false; }
    if (S.movil) limpiarToques();
    S.pausaT0 = performance.now();
    S.pausaDibujada = false;
    if (S.movil && S.botonPausa && S.bp) {
      var animPausa = S.animPausa || prepararAnimPausa();
      animPausa.terminada = false;
      dibujarAnimPausa(S.pausaT0);
    }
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
    if (S.countdown) {
      S.countdown.sonidos.forEach(function (a) { if (a.ended) return; try { var pp = a.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (e) {} });
    }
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
    if (S.movil) S.bpFadeT = performance.now();
    if (S.sinAudio || S.entrada) S.relojT0 = performance.now();
    else if (typeof startWaPlayback === "function") startWaPlayback(tiempoMs() / 1000);
  }
  function alternarScroll() {
    if (S.movil) return;
    S.down = !S.down;
    try { localStorage.setItem(LS_DOWN, S.down ? "1" : "0"); } catch (e) {}
    textoScroll();
    moverMenu(false);
    S.pausaDibujada = false;
  }
  function activarOpcion(a) {
    if (!S || !S.pausado) return;
    if (a === "reanudar") reanudar();
    else if (a === "reiniciar") reiniciar();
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
    if (S.movil && toqueEnCarril(lane)) return;
    S.strums[lane].press = false;
    if (!S.pausado) soltar(lane, performance.now());
  }
  function onBlur() {
    if (!S) return;
    if (!S.pausado) pausar();
    S.teclas = {};
    if (S.movil) limpiarToques();
    for (var l = 0; l < 4; l++) S.strums[l].press = false;
  }

  // ---------- reiniciar ----------
  function reiniciar() {
    if (!S) return;
    detenerMusicaPausa();
    detenerSonidosCountdown();
    if (typeof pauseWaPlayback === "function") pauseWaPlayback();
    if (typeof seekWaPlayback === "function") { try { seekWaPlayback(0); } catch (e) {} }
    S.notas.forEach(function (n) {
      n.hit = false; n.miss = false; n.done = false; n.holding = false; n.drop = false;
      n.reanudarHasta = 0; n.liberacionAnticipada = false;
    });
    for (var l = 0; l < 8; l++) S.strums[l] = { press: false, confirm: 0, animT: 0, estado: "static", holds: [] };
    S.ratings = [];
    S.teclas = {};
    if (S.movil) limpiarToques();
    S.pausado = false;
    S.root.querySelector("#ptm-pausa").hidden = true;
    S.bpFadeT = null;
    S.pausaDibujada = false;
    S.sel = 0;
    // Igual que al abrir: cuenta regresiva desde -5 beats.
    var recorrido = (S.h + 120 * S.esc) / (PX_PER_MS * S.speed * S.esc);
    var beatCd = 60000 / (S.bpm > 0 ? S.bpm : 100);
    S.countdown = { beat: beatCd, hechos: [false, false, false, false], sprite: null, sonidos: [] };
    var inicioCd = S.estilo ? -5 * beatCd : 0;
    S.relojBase = Math.min(inicioCd, S.notas.length ? Math.min(0, S.notas[0].t - recorrido) : 0);
    S.relojT0 = performance.now();
    S.entrada = S.relojBase < 0;
    if (!S.entrada && !S.sinAudio && typeof startWaPlayback === "function") startWaPlayback(0);
  }

  // ---------- móvil: botón de pausa, menú táctil y hitboxes de las flechas (FNF V-Slice) ----------
  function cargarImgLocal(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.blob(); }).then(blobImg);
  }
  async function cargarBotonPausa() {
    var r = await Promise.all([cargarImgLocal(PAUSA_PNG), fetch(PAUSA_XML).then(function (x) { if (!x.ok) throw new Error(PAUSA_XML); return x.text(); })]);
    var frames = parseAtlas(r[1]);
    var lista = Object.keys(frames).filter(function (k) { return /^pause\d{4}$/.test(k); }).sort().map(function (k) { return frames[k]; });
    if (!lista.length) return null;
    return { img: r[0], frames: lista };
  }
  // FNF V-Slice: idle en PlayState; al pausar, PauseSubState reproduce pause0006..pause0032 a 24 fps.
  function prepararAnimPausa() {
    var A = S.animPausa;
    if (!A) {
      var c = document.createElement("canvas");
      c.setAttribute("aria-hidden", "true");
      c.style.position = "absolute";
      c.style.left = "0";
      c.style.top = "0";
      c.style.pointerEvents = "none";
      S.root.querySelector("#ptm-pausa").appendChild(c);
      A = S.animPausa = { c: c, ctx: c.getContext("2d"), w: 0, h: 0, terminada: true };
    }
    var bp = S.bp;
    A.w = 340 * S.esc; A.h = 340 * S.esc;
    A.c.width = Math.max(1, Math.ceil(A.w * S.dpr));
    A.c.height = Math.max(1, Math.ceil(A.h * S.dpr));
    A.c.style.width = A.w + "px";
    A.c.style.height = A.h + "px";
    A.x = bp.x + bp.w / 2 - A.w / 2;
    A.y = bp.y + bp.h / 2 - A.h / 2;
    A.c.style.transform = "translate(" + A.x + "px," + A.y + "px)";
    return A;
  }
  function calcularBotonPausa() {
    if (!S.botonPausa) { S.bp = null; return; }
    var f0 = S.botonPausa.frames[0];
    var fw = f0.fw || f0.w, fh = f0.fh || f0.h;
    var e = 0.8 * S.esc;
    var w = fw * e, h = fh * e;
    S.bp = { e: e, fw: fw, fh: fh, w: w, h: h, x: S.w - w - 35 * S.esc, y: 35 * S.esc };
    if (S.animPausa) prepararAnimPausa();
  }
  function dibujarCirculoPausa(ctx, bp, sx, sy, alpha) {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgb(173,173,173)";
    ctx.beginPath();
    ctx.ellipse(bp.w / 2, bp.h / 2, 237 * sx * S.esc / 2, 237 * sy * S.esc / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function dibujarFramePausa(ctx, idx, x, y, alpha) {
    var B = S.botonPausa, bp = S.bp;
    var f = B.frames[Math.min(idx, B.frames.length - 1)];
    if (!ctx.imageSmoothingEnabled) ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = alpha;
    ctx.drawImage(B.img, f.x, f.y, f.w, f.h, x - f.fx * bp.e, y - f.fy * bp.e, f.w * bp.e, f.h * bp.e);
  }
  function backInOutPausa(t) {
    t *= 2;
    if (t < 1) return t * t * (2.70158 * t - 1.70158) / 2;
    t -= 2;
    return (1 + t * t * (2.70158 * t + 1.70158)) / 2 + 0.5;
  }
  function dibujarBotonPausa(ctx, ahora) {
    var B = S.botonPausa, bp = S.bp;
    if (!B || !bp) return;
    var alpha = 1;
    if (S.bpFadeT != null) {
      var t = Math.max(0, Math.min(1, (ahora - S.bpFadeT) / 250));
      alpha = 1 - Math.pow(1 - t, 4);
      if (t >= 1) S.bpFadeT = null;
    }
    ctx.save();
    ctx.translate(bp.x, bp.y);
    dibujarCirculoPausa(ctx, bp, 0.84, 0.8, 0.1 * alpha);
    dibujarFramePausa(ctx, 0, 0, 0, alpha);
    ctx.restore();
  }
  function dibujarAnimPausa(ahora) {
    if (!S.movil || !S.botonPausa || !S.bp) return;
    var A = S.animPausa;
    if (!A || A.terminada) return;
    var t = Math.max(0, ahora - S.pausaT0);
    var ctx = A.ctx, bp = S.bp;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, A.c.width, A.c.height);
    if (t >= 900) { A.terminada = true; return; }
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.save();
    ctx.translate(bp.x - A.x, bp.y - A.y);
    var k = backInOutPausa(Math.min(1, t / 400));
    var escala = 1.4 + (0.8 - 1.4) * k;
    var ac = 0.4 * Math.pow(1 - Math.min(1, t / 600), 4);
    dibujarCirculoPausa(ctx, bp, 0.84 * escala, 0.8 * escala, ac);
    var ab = 1;
    if (t >= 300) ab = Math.pow(1 - Math.min(1, (t - 300) / 600), 4);
    var idx = Math.min(S.botonPausa.frames.length - 1, 6 + Math.floor(t / (1000 / 24)));
    dibujarFramePausa(ctx, idx, 0, 0, ab);
    ctx.restore();
  }
  function enBotonPausa(x, y) {
    var bp = S.bp;
    if (!bp || !S.botonPausa) return false;
    var m = 12 * S.esc;
    return x >= bp.x - m && x <= bp.x + bp.w + m && y >= bp.y - m && y <= bp.y + bp.h + m;
  }

  // Hitbox del esquema "Arrows" de FNF (FunkinHint.follow): sigue a cada strum del jugador.
  function tamStrum(lane) {
    var E = S.estilo;
    var atlas = E && E.strum.atlas ? E.strum.atlas : S.assets.strum;
    var esc = E && E.strum.atlas ? S.escStrum : S.ns;
    var fw = 0, fh = 0;
    if (atlas) {
      if (atlas.tipo === "animate") {
        var d = DIR_MIN[lane % 4];
        var an = E && E.strum.anim ? E.strum.anim[d + "Static"] : null;
        if (an) {
          animAtlas(atlas, an.prefix);
          var a = atlas.anims[an.prefix];
          if (a && a.frames.length) {
            var clave = an.prefix + ":0";
            var b = atlas.bounds[clave];
            if (b === undefined) b = atlas.bounds[clave] = atlasBounds(atlas.modelo, a.timeline, a.frames[0]) || null;
            if (b) { fw = b.maxX - b.minX; fh = b.maxY - b.minY; }
          }
        }
      } else if (atlas.tipo === "imagen" && atlas.img) {
        fw = atlas.img.naturalWidth; fh = atlas.img.naturalHeight;
      } else if (atlas.frames) {
        var nombres = [];
        if (E && E.strum.anim && E.strum.anim[DIR_MIN[lane % 4] + "Static"]) nombres = framesPrefijo(atlas.frames, E.strum.anim[DIR_MIN[lane % 4] + "Static"].prefix);
        else if (atlas.anim && atlas.anim["static" + DIRS[lane % 4]]) nombres = atlas.anim["static" + DIRS[lane % 4]];
        var f = nombres.length ? atlas.frames[nombres[0]] : null;
        if (f) { fw = f.fw || f.w; fh = f.fh || f.h; }
      }
    }
    if (!(fw > 0)) fw = 157;
    if (!(fh > 0)) fh = 154;
    return { w: fw * esc, h: fh * esc };
  }
  function calcularHitboxes() {
    var E = S.estilo;
    var pixel = !!(E && (E.strum.pixel || E.note.pixel));
    var wm = 1.35, hm = 8;
    var xo = (pixel ? 43.265 : 0) * S.esc, yo = (pixel ? 57.65 : 0) * S.esc;
    var cajas = [];
    for (var l = 0; l < 4; l++) {
      var t = tamStrum(l);
      var cx = strumX(l) + offStrumX(), cy = strumY() + 55 * S.esc + offStrumY();
      var izq = cx - t.w / 2, arriba = cy - t.h / 2;
      var w = t.w * wm + (pixel ? 93.05 * S.esc : 0);
      var h = t.h * hm + (pixel ? 118 * S.esc : 0);
      var x = izq - t.w * ((wm - 1) / 2) - xo;
      var y = arriba - 220 * S.esc - yo;
      cajas.push({ x: x, y: y, w: w, h: h, cx: x + w / 2 });
    }
    S.hitboxes = cajas;
  }
  function carrilTocado(x, y) {
    var c = S.hitboxes;
    if (!c) return -1;
    var mejor = -1, dist = Infinity;
    for (var l = 0; l < 4; l++) {
      var b = c[l];
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      var d = Math.abs(x - b.cx);
      if (d < dist) { dist = d; mejor = l; }
    }
    return mejor;
  }
  function toqueEnCarril(lane) { return S.dedos[lane] > 0; }
  function limpiarToques() {
    S.toques = {};
    S.dedos = [0, 0, 0, 0];
    S.gesto = null;
  }
  function presionarCarrilTactil(lane) {
    S.dedos[lane]++;
    if (S.dedos[lane] > 1) return;
    var ahora = performance.now();
    S.strums[lane].press = true;
    S.strums[lane].pressT = ahora;
    golpear(lane, ahora);
  }
  function soltarCarrilTactil(lane) {
    if (S.dedos[lane] > 0) S.dedos[lane]--;
    if (S.dedos[lane] > 0) return;
    for (var k in S.teclas) if (S.teclas[k] === lane) return;
    S.strums[lane].press = false;
    soltar(lane, performance.now());
  }
  function moverDedo(tq, x, y) {
    var lane = carrilTocado(x, y);
    if (lane === tq.lane) return;
    if (tq.lane >= 0) soltarCarrilTactil(tq.lane);
    tq.lane = lane;
    // Deslizar el dedo hacia otra flecha la presiona (como FNF).
    if (lane >= 0) presionarCarrilTactil(lane);
  }

  function botonEnPunto(x, y) {
    var bs = S.pausaBotones;
    for (var i = 0; i < bs.length; i++) {
      var r = bs[i].getBoundingClientRect();
      var m = 10 * S.esc;
      if (x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m) return i;
    }
    return -1;
  }
  function moverSelTactil(paso) {
    var n = S.pausaBotones.length;
    var nuevo = Math.max(0, Math.min(n - 1, S.sel + paso)); // en móvil no da la vuelta (como FNF)
    if (nuevo === S.sel) return;
    S.sel = nuevo;
    moverMenu(false);
    var a = S.assets.scrollSound;
    try { a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }

  function onPointerDown(e) {
    if (!S || !S.movil) return;
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    var x = e.clientX, y = e.clientY;
    if (S.pausado) {
      if (!S.gesto) S.gesto = { id: e.pointerId, x0: x, y0: y, pasos: 0, movido: false };
      return;
    }
    if (enBotonPausa(x, y)) {
      S.toques[e.pointerId] = { lane: -1, pausa: true };
      return;
    }
    var lane = carrilTocado(x, y);
    S.toques[e.pointerId] = { lane: lane, pausa: false };
    if (lane >= 0) presionarCarrilTactil(lane);
  }
  function onPointerMove(e) {
    if (!S || !S.movil) return;
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    if (S.pausado) {
      var g = S.gesto;
      if (!g || g.id !== e.pointerId) return;
      var dy = e.clientY - g.y0;
      if (Math.abs(dy) > 12 || Math.abs(e.clientX - g.x0) > 12) g.movido = true;
      // Arrastrar hacia abajo baja la selección; hacia arriba la sube.
      var paso = Math.max(24, 60 * S.esc);
      var pasos = dy > 0 ? Math.floor(dy / paso) : -Math.floor(-dy / paso);
      if (pasos !== g.pasos) {
        moverSelTactil(pasos - g.pasos);
        g.pasos = pasos;
      }
      return;
    }
    var tq = S.toques[e.pointerId];
    if (!tq || tq.pausa) return;
    moverDedo(tq, e.clientX, e.clientY);
  }
  function onPointerUp(e) {
    if (!S || !S.movil) return;
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    if (S.pausado) {
      var g = S.gesto;
      if (!g || g.id !== e.pointerId) return;
      S.gesto = null;
      if (e.type === "pointercancel" || g.movido) return;
      var i = botonEnPunto(e.clientX, e.clientY);
      if (i < 0) return;
      // Tocar el texto seleccionado lo ejecuta; tocar otro solo lo selecciona.
      if (i === S.sel) activarOpcion(S.pausaBotones[i].dataset.a);
      else {
        S.sel = i;
        moverMenu(false);
        var a = S.assets.scrollSound;
        try { a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e2) {}
      }
      return;
    }
    var tq = S.toques[e.pointerId];
    if (!tq) return;
    delete S.toques[e.pointerId];
    if (tq.pausa) {
      if (e.type !== "pointercancel" && enBotonPausa(e.clientX, e.clientY)) pausar();
      return;
    }
    if (tq.lane >= 0) soltarCarrilTactil(tq.lane);
  }
  var OPC_TOQUE = { passive: true };
  function activarToque(root) {
    root.addEventListener("pointerdown", onPointerDown, OPC_TOQUE);
    root.addEventListener("pointermove", onPointerMove, OPC_TOQUE);
    root.addEventListener("pointerup", onPointerUp, OPC_TOQUE);
    root.addEventListener("pointercancel", onPointerUp, OPC_TOQUE);
  }
  function desactivarToque(root) {
    root.removeEventListener("pointerdown", onPointerDown, OPC_TOQUE);
    root.removeEventListener("pointermove", onPointerMove, OPC_TOQUE);
    root.removeEventListener("pointerup", onPointerUp, OPC_TOQUE);
    root.removeEventListener("pointercancel", onPointerUp, OPC_TOQUE);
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

    var assets, estilo = null;
    abriendo = true;
    var carga = document.createElement("div");
    carga.id = "ptm-carga";
    carga.textContent = tr("Cargando sprites…");
    document.body.appendChild(carga);
    try {
      assets = await cargarAssets();
      try {
        var modCtx = await contextoModMinimal();
        estilo = await cargarEstiloNotas(modCtx, notaEstiloId());
        prepararAtlas(estilo.note.atlas, estilo.note.pixel);
        prepararAtlas(estilo.strum.atlas, estilo.strum.pixel);
        if (!estilo.note.atlas || !estilo.strum.atlas) estilo = null;
      } catch (eEstilo) { estilo = null; }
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
    var movil = esMovil();
    if (movil) down = true; // móvil: downscroll predeterminado
    var botonPausa = null;
    if (movil) { try { botonPausa = await cargarBotonPausa(); } catch (eP) { botonPausa = null; } }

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
      strums: [], tPrev: tPrev, raf: 0, visibles: 0, estilo: estilo,
      movil: movil, botonPausa: botonPausa, toques: {}, dedos: [0, 0, 0, 0], gesto: null, hitboxes: null, bp: null
    };
    S.ctx = S.canvas.getContext("2d", { alpha: true });
    for (var l = 0; l < 8; l++) S.strums.push({ press: false, confirm: 0, animT: 0, estado: "static", holds: [] });
    var hay = typeof hayAudioCargado === "function" ? hayAudioCargado() : !!(audioInst || audioVoice1 || audioVoice2);
    S.sinAudio = !hay;
    S.pausaBotones = Array.prototype.slice.call(root.querySelectorAll("#ptm-pausa button")).filter(function (b) {
      if (movil && b.dataset.a === "scroll") { b.hidden = true; return false; }
      return true;
    });
    if (movil) activarToque(root);
    S.entrada = true;
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    var recorrido = (S.h + 120 * S.esc) / (PX_PER_MS * S.speed * S.esc);
    // Cuenta regresiva: FNF arranca 5 beats antes (beat según el BPM inicial).
    var beatCd = 60000 / (S.bpm > 0 ? S.bpm : 100);
    S.countdown = { beat: beatCd, hechos: [false, false, false, false], sprite: null, sonidos: [] };
    var inicioCd = estilo ? -5 * beatCd : 0;
    S.relojBase = Math.min(inicioCd, notas.length ? Math.min(0, notas[0].t - recorrido) : 0);
    S.relojT0 = performance.now();
    S.entrada = S.relojBase < 0;
    if (!S.entrada && !S.sinAudio && typeof startWaPlayback === "function") startWaPlayback(0);
    S.raf = requestAnimationFrame(bucle);
  }

  function salir() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    detenerMusicaPausa();
    detenerSonidosCountdown();
    if (typeof pauseWaPlayback === "function") pauseWaPlayback();
    window.removeEventListener("resize", medir);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", onBlur);
    if (S.movil) desactivarToque(S.root);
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
        estilo: S.estilo ? { id: S.estilo.id, cadena: S.estilo.cadena, mod: S.estilo.mod,
          note: S.estilo.note.atlas ? S.estilo.note.atlas.tipo : null, strum: S.estilo.strum.atlas ? S.estilo.strum.atlas.tipo : null,
          hold: !!S.estilo.hold.img, pixel: S.estilo.note.pixel,
          ratings: Object.keys(S.estilo.ratings).filter(function (k) { return !!S.estilo.ratings[k].img; }),
          countdown: Object.keys(S.estilo.countdown).map(function (k) { var c = S.estilo.countdown[k]; return k + (c.img ? ":img" : "") + (c.sound ? ":snd" : ""); }) } : null,
        countdown: S.countdown ? { beat: S.countdown.beat, hechos: S.countdown.hechos.slice(), sprite: S.countdown.sprite ? S.countdown.sprite.paso === S.estilo.countdown.three ? "three" : S.countdown.sprite.paso === S.estilo.countdown.two ? "two" : S.countdown.sprite.paso === S.estilo.countdown.one ? "one" : "go" : null } : null,
        fondo: (function () { var v = S.root.querySelector("#ptm-fondo"); return { src: v.currentSrc || v.src, w: v.naturalWidth, err: !v.naturalWidth }; })() };
    }
  };
})();
