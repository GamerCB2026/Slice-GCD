/* Slice GCD V0.9.1 B2 - Probar song en FNF original (PC) via protocolo slicegcd://
   Funciona tanto en local como en la version HTML web (incluida GitHub Pages):
   1. Empaqueta la song actual (chart, metadata, variaciones, audio, eventos y assets del mod activo) en un .zip rapido (STORE, sin lag).
   2. Descarga el paquete y dispara slicegcd://play?... para abrir FNF (v0.8.7 o Preview 5 segun el formato detectado).
   3. Si el protocolo slicegcd:// no esta instalado en la PC, no rompe nada ni saca al usuario del editor. */
(function () {
  "use strict";

  var enCurso = false;

  function dispararProtocoloSeguro(url) {
    try {
      var iframe = document.createElement("iframe");
      iframe.style.display = "none";
      iframe.setAttribute("aria-hidden", "true");
      iframe.src = url;
      document.body.appendChild(iframe);
      setTimeout(function () {
        try { if (iframe.parentNode) iframe.parentNode.removeChild(iframe); } catch (e) {}
      }, 4000);
    } catch (e) {
      try {
        var a = document.createElement("a");
        a.href = url;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          try { if (a.parentNode) a.parentNode.removeChild(a); } catch (err) {}
        }, 1000);
      } catch (err2) {}
    }
  }

  function normalizarRutaRel(p) {
    return String(p || "").replace(/\\/g, "/").replace(/^\/+/, "");
  }

  var TIPOS = {
    stages: { old: "data/stages/", p5: "gameplay/stages/" },
    characters: { old: "data/characters/", p5: "gameplay/characters/" },
    notestyles: { old: "data/notestyles/", p5: "gameplay/notestyles/" }
  };
  var AUDIO = /\.(ogg|mp3|wav|flac)$/i;
  var SCRIPT = /\.(hxc|hx)$/i;

  function nombreDe(p) { return p.slice(p.lastIndexOf("/") + 1); }
  function carpetaDe(p) { var i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }
  function limpiarRuta(p) {
    var out = [];
    normalizarRutaRel(p).split("/").forEach(function (s) {
      if (!s || s === ".") return;
      if (s === "..") out.pop(); else out.push(s);
    });
    return out.join("/");
  }
  function separarPoly(p) {
    var m = p.match(/^(_merge|_append|_prepend|_replace)\/(.*)$/i);
    return m ? { pre: m[1].toLowerCase() + "/", path: m[2] } : { pre: "", path: p };
  }
  function sinAssets(p) {
    return p.replace(/^assets\/(?=gameplay\/|ui\/|data\/|images\/|scripts\/|songs\/|sounds\/|music\/|videos\/|fonts\/|shaders\/|_merge\/|_append\/|[^/]+\/(images|sounds|music|data|scripts)\/)/i, "");
  }
  function detectarRaiz(paths) {
    var metas = paths.filter(function (p) { return /(^|\/)_polymod_meta\.json$/i.test(p); });
    metas.sort(function (a, b) { return a.split("/").length - b.split("/").length; });
    if (metas.length) {
      var m = metas[0];
      return m.slice(0, m.length - nombreDe(m).length);
    }
    var votos = new Map();
    paths.forEach(function (p) {
      var partes = p.split("/");
      for (var i = 0; i < partes.length - 1; i++) {
        var s = partes[i].toLowerCase();
        var n = partes[i + 1].toLowerCase();
        var inicio = /^(gameplay|ui|data|images|scripts|songs|sounds|music|videos|fonts|shaders|_merge|_append|_prepend|_replace|agregados|archivados)$/.test(s)
          || (i < partes.length - 2 && /^(images|sounds|music|data)$/.test(n)
            && /^(shared|preload|tutorial|week\d+|weekend\d+|sserafim)$/.test(s));
        if (inicio) {
          var raiz = partes.slice(0, i).join("/");
          if (raiz) raiz += "/";
          votos.set(raiz, (votos.get(raiz) || 0) + 1);
          break;
        }
      }
    });
    var mejor = "", max = 0;
    votos.forEach(function (n, r) { if (n > max) { max = n; mejor = r; } });
    return mejor;
  }

  async function contenidoDe(v) {
    if (typeof v === "string" && /^data:/i.test(v)) {
      var coma = v.indexOf(",");
      var cab = v.slice(5, coma);
      var dato = v.slice(coma + 1);
      var tipo = cab.split(";")[0] || "application/octet-stream";
      if (/;base64/i.test(cab)) {
        var bin = atob(dato);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: tipo });
      }
      return new Blob([decodeURIComponent(dato)], { type: tipo });
    }
    return v;
  }
  async function textoDe(v) {
    if (v == null) return "";
    if (typeof v === "string") {
      if (/^data:/i.test(v)) return await (await contenidoDe(v)).text();
      return v;
    }
    if (typeof v.text === "function") return await v.text();
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return await new Blob([v]).text();
    return JSON.stringify(v);
  }
  async function jsonDe(v) {
    try {
      var t = (await textoDe(v)).replace(/^\uFEFF/, "").trim();
      try { return JSON.parse(t); } catch (e) {
        var a = t.search(/[\[{]/);
        var b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
        if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
      }
    } catch (e) {}
    return null;
  }

  function crearFuente(ctx) {
    var src = { ctx: ctx, paths: [], mapa: new Map(), stems: new Map(), dirs: new Map(), libs: new Set(), indexed: false };
    src.paths = Array.isArray(ctx.paths)
      ? ctx.paths.map(normalizarRutaRel)
      : (ctx.archivos || []).filter(Boolean).map(function (f) { return normalizarRutaRel(f.path); });
    var blobs = new Map();
    (ctx.archivos || []).forEach(function (f) { if (f && f.path) blobs.set(normalizarRutaRel(f.path), f.blob); });
    src.indexar = function () {
      if (src.indexed) return;
      src.indexed = true;
      var raiz = detectarRaiz(src.paths);
      function agregar(map, k, f) {
        var a = map.get(k);
        if (a) a.push(f); else map.set(k, [f]);
      }
      src.paths.forEach(function (original) {
        if (!original || (raiz && original.indexOf(raiz) !== 0)) return;
        var p = sinAssets(original.slice(raiz.length));
        if (!p || /(^|\/)__MACOSX\//.test(original)) return;
        var poly = separarPoly(p);
        if (poly.pre) p = poly.pre + sinAssets(poly.path);
        var f = {
          path: p, original: original, src: src, cache: null,
          leer: async function () {
            if (f.cache == null) f.cache = ctx.leer ? await ctx.leer(original) : blobs.get(original);
            return f.cache;
          }
        };
        src.mapa.set(p.toLowerCase(), f);
        var partes = p.split("/");
        for (var i = 1; i < partes.length; i++) agregar(src.dirs, partes.slice(0, i).join("/").toLowerCase(), f);
        var punto = p.lastIndexOf(".");
        if (punto > p.lastIndexOf("/")) agregar(src.stems, p.slice(0, punto).toLowerCase(), f);
        var lp = partes[0].toLowerCase();
        if (partes.length >= 3 && /^(images|sounds|music|data|videos)$/i.test(partes[1])
            && lp !== "gameplay" && lp !== "ui" && lp.charAt(0) !== "_") src.libs.add(partes[0]);
      });
    };
    src.get = function (p) { src.indexar(); return src.mapa.get(String(p).toLowerCase()) || null; };
    return src;
  }

  function leerDBExistente(nombre, stores) {
    return new Promise(function (resolve) {
      if (!window.indexedDB) { resolve([]); return; }
      var terminado = false;
      function fin(v) { if (!terminado) { terminado = true; resolve(v || []); } }
      try {
        var req = window.indexedDB.open(nombre);
        req.onupgradeneeded = function () { try { req.transaction.abort(); } catch (e) {} };
        req.onerror = function () { fin([]); };
        req.onblocked = function () { fin([]); };
        req.onsuccess = function () {
          var db = req.result;
          var existentes = stores.filter(function (s) { return db.objectStoreNames.contains(s); });
          if (!existentes.length) { db.close(); fin([]); return; }
          try {
            var tx = db.transaction(existentes, "readonly");
            var out = [];
            existentes.forEach(function (s) {
              var r = tx.objectStore(s).getAll();
              r.onsuccess = function () { out = out.concat(r.result || []); };
            });
            tx.oncomplete = function () { db.close(); fin(out); };
            tx.onerror = tx.onabort = function () { db.close(); fin([]); };
          } catch (e) { db.close(); fin([]); }
        };
      } catch (e) { fin([]); }
    });
  }

  function claveNombre(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

  function rutaEntidad(tipo, id, p5, ext) {
    ext = ext || ".json";
    if (p5) return TIPOS[tipo].p5 + id + "/" + id + ext;
    if (ext === ".json") return TIPOS[tipo].old + id + ".json";
    return "scripts/" + tipo + "/" + id + ".hxc";
  }

  function localizarEntidad(src, tipo, id) {
    src.indexar();
    var paths = [rutaEntidad(tipo, id, true), rutaEntidad(tipo, id, false)];
    for (var i = 0; i < paths.length; i++) {
      var f = src.get(paths[i]);
      if (f) return f;
    }
    for (var j = 0; j < paths.length; j++) {
      var m = src.get("_merge/" + paths[j]);
      if (m) return m;
    }
    var wanted = id.toLowerCase();
    for (var k = 0; k < src.paths.length; k++) {
      var raw = nombreDe(src.paths[k]).toLowerCase();
      if (tipo === "stages" && raw === wanted + ".fnfs") {
        var vals = src.mapa.values(), it;
        while (!(it = vals.next()).done) {
          if (nombreDe(it.value.path).toLowerCase() === raw) return it.value;
        }
      }
      if (raw === wanted + ".json" && /agregados/i.test(src.paths[k])) {
        var vs = src.mapa.values(), x;
        while (!(x = vs.next()).done) {
          var ap = x.value.path;
          if (nombreDe(ap).toLowerCase() !== raw) continue;
          if (tipo === "stages" && /(^|\/)agregados\/stages?\//i.test(ap)) return x.value;
          if (tipo === "characters" && /(^|\/)agregados\/(char|character|characters|anim|personaje)\//i.test(ap)) return x.value;
        }
      }
    }
    return null;
  }

  async function empaquetarAssetsFNF(zip, built, songId, version, fuentes, completo) {
    var p5 = version === "preview5";
    var salida = new Map();
    var vistos = new Set();
    var scriptsVistos = new Set();
    var ultimo = Date.now();
    var registrosStage = null;

    async function pausa() {
      if (Date.now() - ultimo > 12) {
        await new Promise(function (r) { setTimeout(r, 0); });
        ultimo = Date.now();
      }
    }
    async function emitir(path, f, directo) {
      path = limpiarRuta(path);
      if (!path) return;
      var k = path.toLowerCase();
      if (salida.has(k)) return;
      if (directo === undefined && completo && f && f.src === completo.src) {
        var originalCompleto = completo.porOriginal.get(f.original);
        if (originalCompleto && originalCompleto.toLowerCase() === k) {
          salida.set(k, path);
          return;
        }
      }
      var data = directo !== undefined ? directo : await f.leer();
      if (data == null) return;
      salida.set(k, path);
      zip.file("mod_assets/" + path, data);
      await pausa();
    }
    function buscarPrimero(paths, preferida) {
      var orden = preferida ? [preferida].concat(fuentes.filter(function (s) { return s !== preferida; })) : fuentes;
      for (var i = 0; i < orden.length; i++) {
        for (var j = 0; j < paths.length; j++) {
          var f = orden[i].get(paths[j]);
          if (f) return f;
        }
      }
      return null;
    }

    function desglosarViejo(p) {
      var m = p.match(/^(images|sounds|music|videos|fonts|shaders|data)\/(.+)$/i);
      if (m) return { lib: "", kind: m[1].toLowerCase(), rest: m[2] };
      m = p.match(/^([^/]+)\/(images|sounds|music|videos|fonts|shaders|data)\/(.+)$/i);
      if (m && !/^(gameplay|ui)$/i.test(m[1])) return { lib: m[1], kind: m[2].toLowerCase(), rest: m[3] };
      m = p.match(/^(shared|tutorial|week\d+|weekend\d+)\/(.+)$/i);
      if (m) return { lib: m[1], kind: "images", rest: m[2] };
      return null;
    }

    function destinoBase(base, ctx, audio) {
      var nuevo = /^(gameplay|ui)\//i.test(base);
      if (p5) {
        if (nuevo) return { physical: base, ref: base };
        var d = desglosarViejo(base);
        var resto = d ? (d.lib ? d.lib + "/" : "") + d.rest : base;
        var folder = (ctx && ctx.p5folder) || "gameplay/general";
        var dest = folder + "/" + resto;
        return { physical: dest, ref: dest };
      }
      if (!nuevo) {
        var old = desglosarViejo(base);
        if (old) {
          var kind = old.kind;
          var pre = old.lib ? old.lib + "/" : "";
          return { physical: pre + kind + "/" + old.rest, ref: (old.lib || "preload") + ":" + old.rest };
        }
        return { physical: "shared/" + (audio ? "sounds" : "images") + "/" + base, ref: "shared:" + base };
      }
      var logico = base.replace(/^gameplay\//i, "");
      var sinPrefijo = ctx && (ctx.tipo === "stages" || ctx.tipo === "songs" || (ctx.tipo === "characters" && !ctx.esMultiAtlas));
      return { physical: "shared/" + (audio ? "sounds" : "images") + "/" + logico, ref: sinPrefijo ? logico : "shared:" + logico };
    }

    function parseAsset(raw) {
      var s = String(raw || "").replace(/\\/g, "/").trim();
      var lib = "";
      var m = s.match(/^([A-Za-z0-9_-]+):(.+)$/);
      if (m && !/^(https?|data|blob)$/i.test(m[1])) { lib = m[1]; s = m[2]; }
      s = s.replace(/^\/+/, "");
      if (/^assets\//i.test(s)) s = sinAssets(s);
      var ext = "";
      var e = s.match(/\.(png|xml|txt|ogg|mp3|wav|webp|jpg|jpeg|astc)$/i);
      if (e) { ext = e[0]; s = s.slice(0, -ext.length); }
      return { lib: lib, path: s, ext: ext };
    }

    function candidatos(src, raw, ctx, audio) {
      var a = parseAsset(raw);
      var s = a.path, list = [];
      function add(x) { x = limpiarRuta(x); if (x && list.indexOf(x) < 0) list.push(x); }
      var kind = audio ? "sounds" : "images";
      if (a.lib) {
        if (/^(preload|default)$/i.test(a.lib)) {
          add(kind + "/" + s);
          if (audio) add("music/" + s);
        } else {
          add(a.lib + "/" + kind + "/" + s);
          if (audio) add(a.lib + "/music/" + s);
          add(a.lib + "/" + s);
        }
        add(s);
      } else {
        if (/^(gameplay|ui)\//i.test(s)) add(s);
        if (ctx && ctx.folder) add(ctx.folder + "/" + s);
        if (ctx && ctx.p5folder) add(ctx.p5folder + "/" + s);
      }
      add("shared/" + kind + "/" + s);
      add(kind + "/" + s);
      if (ctx && ctx.directory) add(ctx.directory + "/" + kind + "/" + s);
      src.libs.forEach(function (l) { add(l + "/" + kind + "/" + s); });
      if (audio) {
        add("shared/music/" + s);
        add("music/" + s);
        src.libs.forEach(function (l) { add(l + "/music/" + s); });
      }
      add(s);
      return list;
    }

    function archivosDeBase(src, base, audio) {
      src.indexar();
      var k = base.toLowerCase();
      var out = (src.stems.get(k) || []).filter(function (f) {
        return audio ? AUDIO.test(f.path) : /\.(png|xml|txt|webp|jpg|jpeg|astc|dbb|dds|ktx|ktx2)$/i.test(f.path);
      });
      if (!audio && src.mapa.has(k + "/animation.json")) {
        (src.dirs.get(k) || []).forEach(function (f) {
          if (!SCRIPT.test(f.path)) out.push(f);
        });
      }
      return out;
    }

    function localizarAsset(raw, ctx, audio, preferida) {
      var orden = preferida ? [preferida].concat(fuentes.filter(function (s) { return s !== preferida; })) : fuentes;
      for (var i = 0; i < orden.length; i++) {
        var src = orden[i];
        src.indexar();
        var cs = candidatos(src, raw, ctx, audio);
        for (var j = 0; j < cs.length; j++) {
          var fs = archivosDeBase(src, cs[j], audio);
          if (fs.length) return { src: src, base: fs[0].path.slice(0, cs[j].length), files: fs };
        }
      }
      return null;
    }

    async function incluirAsset(raw, ctx, audio, preferida) {
      if (typeof raw !== "string" || !raw || raw.charAt(0) === "#" || /^(https?:|data:|blob:)/i.test(raw)) return raw;
      var found = localizarAsset(raw, ctx, audio, preferida);
      if (!found) {
        // Asset del juego base: conservar referencia o adaptarla al formato de destino.
        if (!p5 && /^(gameplay|ui)\//i.test(raw)) {
          return destinoBase(parseAsset(raw).path, ctx, audio).ref;
        }
        return raw;
      }
      var dest = destinoBase(found.base, ctx, audio);
      for (var i = 0; i < found.files.length; i++) {
        var f = found.files[i];
        await emitir(dest.physical + f.path.slice(found.base.length), f);
      }
      // rework-37: en v0.8.7, Stage.hx y SparrowCharacter.hx fallan si se les inyecta "shared:" o "preload:"
      // cuando el asset ya vive en el formato v0.8.7; conservar la referencia original sin prefijo.
      if (!p5 && !/^(gameplay|ui)\//i.test(found.base) && !parseAsset(raw).lib) {
        return raw;
      }
      return dest.ref;
    }

    function convertirScriptRuta(path) {
      var poly = separarPoly(path), p = poly.path, m, out = p;
      if (p5) {
        if ((m = p.match(/^scripts\/(stages|characters|notestyles)\/([^/]+)\.hx[c]?$/i)))
          out = TIPOS[m[1].toLowerCase()].p5 + m[2] + "/" + m[2] + ".hxc";
        else if ((m = p.match(/^scripts\/songs\/([^/]+)\.hx[c]?$/i)))
          out = "gameplay/songs/" + songId + "/" + m[1] + ".hxc";
        else if ((m = p.match(/^scripts\/notekinds\/(.+)$/i)))
          out = "gameplay/notekinds/" + m[1];
        else if ((m = p.match(/^scripts\/dialogue\/(boxes|conversations|speakers)\/([^/]+)\.hxc$/i)))
          out = "gameplay/dialogue/" + m[1] + "/" + m[2] + "/" + m[2] + ".hxc";
        else if ((m = p.match(/^scripts\/(.+)$/i)))
          out = "gameplay/scripts/" + m[1];
      } else {
        if ((m = p.match(/^gameplay\/(stages|characters|notestyles)\/([^/]+)\/(.+)\.hx[c]?$/i))) {
          out = m[3].toLowerCase() === m[2].toLowerCase()
            ? "scripts/" + m[1] + "/" + m[2] + ".hxc"
            : "scripts/classes/" + nombreDe(m[3]) + ".hxc";
        } else if ((m = p.match(/^gameplay\/songs\/([^/]+)\/(.+)\.hx[c]?$/i))) {
          var n = nombreDe(m[2]);
          out = n.toLowerCase() === m[1].toLowerCase() || n.toLowerCase().indexOf(m[1].toLowerCase() + "-") === 0
            ? "scripts/songs/" + n + ".hxc"
            : "scripts/classes/" + n + ".hxc";
        } else if ((m = p.match(/^gameplay\/notekinds\/(.+)$/i))) out = "scripts/notekinds/" + m[1];
        else if ((m = p.match(/^gameplay\/dialogue\/(boxes|conversations|speakers)\/([^/]+)\/([^/]+)\.hxc$/i)))
          out = "scripts/dialogue/" + m[1] + "/" + m[3] + ".hxc";
        else if ((m = p.match(/^(?:gameplay|ui)\/scripts\/(.+)$/i))) out = "scripts/" + m[1];
        else if ((m = p.match(/^ui\/shaders\/([^/]+\.hxc)$/i))) out = "scripts/shaders/" + m[1];
      }
      return poly.pre + out;
    }

    function contextoDe(tipo, id, data, folder) {
      return {
        tipo: tipo, id: id,
        folder: folder || "",
        p5folder: TIPOS[tipo] ? TIPOS[tipo].p5 + id : (tipo === "songs" ? "gameplay/songs/" + id : "gameplay/general"),
        directory: data && data.directory
      };
    }

    async function incluirScript(f, ctx) {
      if (!f) return;
      var clave = fuentes.indexOf(f.src) + ":" + f.path.toLowerCase();
      if (scriptsVistos.has(clave)) return;
      scriptsVistos.add(clave);
      // rework-37: si el script pertenece al mod completo en la misma version, dejarlo intacto en mod_completo.
      var scriptOrigenP5 = /^(gameplay|ui)\//i.test(separarPoly(f.path).path);
      if (completo && f.src === completo.src && scriptOrigenP5 === p5) return;
      var code = await textoDe(await f.leer());
      var original = code;
      var re = /(["'])([^"'\r\n]{2,240})\1/g;
      var matches = [], m;
      while ((m = re.exec(original))) matches.push({ value: m[2], index: m.index, length: m[0].length });
      var cambios = [];
      for (var i = 0; i < matches.length; i++) {
        var q = matches[i], val = q.value;
        var antes = original.slice(Math.max(0, q.index - 45), q.index);
        var llamadaAudio = /(?:sound|sounds|music|soundRandom|audio)\s*\(\s*$/i.test(antes);
        var llamadaImg = /(?:image|animateAtlas|getSparrowAtlas|loadTexture|loadTextureAtlas|loadSparrow|loadPacker)\s*\(\s*$/i.test(antes);
        if (!llamadaAudio && !llamadaImg && val.indexOf("/") < 0 && val.indexOf(":") < 0) continue;
        if (/^(https?:|data:)/i.test(val)) continue;
        var audio = llamadaAudio || AUDIO.test(val);
        if (!localizarAsset(val, ctx, audio, f.src)) continue;
        var nuevo = await incluirAsset(val, ctx, audio, f.src);
        nuevo += parseAsset(val).ext;
        if (nuevo !== val) cambios.push({ q: q, value: nuevo });
      }
      for (var j = cambios.length - 1; j >= 0; j--) {
        var c = cambios[j];
        code = code.slice(0, c.q.index + 1) + c.value + code.slice(c.q.index + c.q.length - 1);
      }
      var dest = convertirScriptRuta(f.path);
      if (/SliceGCDAutoLaunch\.hxc$/i.test(dest)) return;
      await emitir(dest, f, code);
    }

    async function recorrerDatos(obj, ctx, src) {
      if (!obj || typeof obj !== "object") return;
      var keys = Object.keys(obj);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], v = obj[k];
        if (typeof v === "string" && /^(assetPath|audioPath|imagePath|soundPath|musicPath)$/i.test(k)) {
          obj[k] = await incluirAsset(v, ctx, /^(audioPath|soundPath|musicPath)$/i.test(k), src);
        } else if (v && typeof v === "object") {
          await recorrerDatos(v, ctx, src);
        }
      }
    }

    function coincideStage(r, id) {
      if (!r || !r.data) return false;
      var key = claveNombre(id);
      var rid = String(r.id || "").replace(/^mod_/, "");
      return [rid, r.nombre, r.data.name].some(function (v) { return v && claveNombre(v) === key; });
    }
    async function buscarStageLocal(id) {
      if (typeof stg !== "undefined" && stg && stg.stage && coincideStage(stg.stage, id)) return stg.stage;
      if (!registrosStage) registrosStage = await leerDBExistente("GCDStageEditor", ["recientes", "archivados"]);
      var lista = registrosStage.filter(function (r) { return coincideStage(r, id); })
        .sort(function (a, b) { return (b.fecha || 0) - (a.fecha || 0); });
      return lista[0] || null;
    }

    async function leerFNFS(f) {
      var blob = await f.leer();
      if (!blob) return null;
      var z = await JSZip.loadAsync(blob);
      var data = null, files = {};
      var entries = Object.keys(z.files);
      for (var i = 0; i < entries.length; i++) {
        var e = z.files[entries[i]];
        if (e.dir) continue;
        var n = normalizarRutaRel(e.name);
        if (/(^|\/)manifest\.json$/i.test(n)) continue;
        if (/\.json$/i.test(n) && n.indexOf("/") < 0) {
          var d = await jsonDe(await e.async("string"));
          if (d && (d.props || d.characters)) { data = d; continue; }
        }
        files[n.replace(/^images\//i, "")] = new Blob([await e.async("uint8array")]);
      }
      return data ? { data: data, files: files } : null;
    }

    function prepararStage(data, id) {
      if (typeof data.version !== "string" || !/^1\.0\.\d+$/.test(data.version)) data.version = "1.0.2";
      if (!data.name) data.name = id;
      if (!Array.isArray(data.props)) {
        data.props = [];
        var bg = data.backgroundImage || (typeof data.background === "string" ? data.background : "");
        if (bg) data.props.push({ name: "background", assetPath: bg, position: [0, 0] });
      }
      if (!data.characters || typeof data.characters !== "object") data.characters = {};
      var defaults = {
        bf: { zIndex: 300, position: [989.5, 885], cameraOffsets: [-100, -100], scale: 1 },
        dad: { zIndex: 200, position: [335, 890], cameraOffsets: [150, -100], scale: 1 },
        gf: { zIndex: 100, position: [751.5, 787], cameraOffsets: [0, 0], scale: 1 }
      };
      Object.keys(defaults).forEach(function (k) {
        if (!data.characters[k] || typeof data.characters[k] !== "object") data.characters[k] = defaults[k];
      });
      Object.keys(data.characters).forEach(function (k) {
        var c = data.characters[k];
        if (c && Array.isArray(c.scale)) c.scale = Number(c.scale[0]) || 1;
      });
      data.props = data.props.filter(Boolean);
      data.props.forEach(function (p) {
        if (!Array.isArray(p.position)) p.position = [0, 0];
        if (p.assetPath == null) p.assetPath = "#000000";
        if (typeof p.zIndex === "number" && !Number.isInteger(p.zIndex)) p.zIndex = Math.round(p.zIndex);
      });
      if (!p5 && (!data.directory || /^(gameplay|ui)$/i.test(data.directory))) data.directory = "shared";
      return data;
    }

    function quitarCamposEditor(v) {
      if (Array.isArray(v)) return v.map(quitarCamposEditor);
      if (!v || typeof v !== "object") return v;
      var o = {};
      Object.keys(v).forEach(function (k) {
        if (k === "_srcKey" || k === "_xmlKey" || k === "_gcdRuta") return;
        o[k] = quitarCamposEditor(v[k]);
      });
      return o;
    }

    async function incluirScriptsEntidad(tipo, id, ctx, src) {
      var rutas = [rutaEntidad(tipo, id, true, ".hxc"), rutaEntidad(tipo, id, false, ".hxc")];
      for (var i = 0; i < rutas.length; i++) await incluirScript(buscarPrimero([rutas[i]], src), ctx);
      var lista = src ? [src] : fuentes;
      for (var j = 0; j < lista.length; j++) {
        var s = lista[j];
        s.indexar();
        var fs = s.dirs.get((TIPOS[tipo].p5 + id).toLowerCase()) || [];
        for (var k = 0; k < fs.length; k++) {
          if (SCRIPT.test(fs[k].path)) await incluirScript(fs[k], ctx);
        }
      }
    }

    async function agregarStageLocal(id, registro) {
      var data = prepararStage(JSON.parse(JSON.stringify(registro.data || {})), id);
      var files = Object.assign({}, registro.files || {});
      Object.keys(registro.imagenes || {}).forEach(function (k) {
        if (files[k + ".png"] == null) files[k + ".png"] = registro.imagenes[k];
      });
      var ctx = contextoDe("stages", id, data, p5 ? "gameplay/stages/" + id : "");
      var mapaLocal = new Map();
      Object.keys(files).forEach(function (k) { mapaLocal.set(normalizarRutaRel(k).toLowerCase(), k); });

      for (var i = 0; i < data.props.length; i++) {
        var p = data.props[i];
        if (typeof p.assetPath !== "string" || p.assetPath.charAt(0) === "#") continue;
        var original = p.assetPath;
        var grupos = new Map();
        [p.assetPath, p._srcKey, p._xmlKey].filter(Boolean).forEach(function (cl) {
          var prefix = normalizarRutaRel(cl).toLowerCase();
          mapaLocal.forEach(function (real, k) {
            if (k.indexOf(prefix) !== 0) return;
            var suf = k.slice(prefix.length);
            var valido = /^\.(png|xml|txt|webp|jpg|jpeg|astc)$/.test(suf)
              || (suf.charAt(0) === "/" && mapaLocal.has(prefix + "/animation.json"));
            if (valido && !grupos.has(suf)) grupos.set(suf, real.slice(real.length - suf.length));
          });
        });
        if (!grupos.size) {
          await recorrerDatos(p, ctx, null);
          continue;
        }
        var a = parseAsset(original);
        var nombre = limpiarRuta(a.path) || ("prop" + i);
        var fisicoOriginal;
        if (/^(gameplay|ui)\//i.test(nombre) && !a.lib) fisicoOriginal = nombre;
        else {
          var lib = a.lib || data.directory || "shared";
          fisicoOriginal = (/^(preload|default)$/i.test(lib) ? "" : lib + "/") + "images/" + nombre.replace(/^images\//i, "");
        }
        var dest = destinoBase(fisicoOriginal, ctx, false);
        var archivosLocales = Object.keys(files);
        var sufijos = Array.from(grupos.entries());
        for (var j = 0; j < sufijos.length; j++) {
          var suf = sufijos[j][0];
          var elegido = null;
          var claves = [p.assetPath, p._srcKey, p._xmlKey].filter(Boolean);
          if (/^\.(xml|txt)$/i.test(suf)) claves = [p._xmlKey, p.assetPath, p._srcKey].filter(Boolean);
          for (var ci = 0; ci < claves.length && elegido == null; ci++) {
            var ck = normalizarRutaRel(claves[ci]).toLowerCase() + suf.toLowerCase();
            if (mapaLocal.has(ck)) elegido = mapaLocal.get(ck);
          }
          if (elegido == null) {
            var actual = sufijos[j][1];
            elegido = archivosLocales.find(function (x) { return normalizarRutaRel(x).toLowerCase() === normalizarRutaRel(original).toLowerCase() + suf.toLowerCase(); });
            if (!elegido) continue;
            suf = actual;
          }
          await emitir(dest.physical + sufijos[j][1], null, await contenidoDe(files[elegido]));
        }
        p.assetPath = dest.ref;
        if (Array.isArray(p.animations)) {
          for (var n = 0; n < p.animations.length; n++) {
            var an = p.animations[n];
            if (!an || !an.assetPath) continue;
            an.assetPath = an.assetPath === original ? dest.ref : await incluirAsset(an.assetPath, ctx, false);
          }
        }
      }
      for (var s = 0; s < Object.keys(files).length; s++) {
        var sk = Object.keys(files)[s];
        if (SCRIPT.test(sk)) await emitir(rutaEntidad("stages", id, p5, ".hxc"), null, await contenidoDe(files[sk]));
      }
      await incluirScriptsEntidad("stages", id, ctx, null);
      await emitir(rutaEntidad("stages", id, p5), null, JSON.stringify(quitarCamposEditor(data), null, 2));
    }

    async function incluirIcono(id, src) {
      if (!id) return;
      var rutas = [
        "gameplay/characters/" + id + "/icon-" + id + ".png",
        "images/icons/icon-" + id + ".png",
        "shared/images/icons/icon-" + id + ".png"
      ];
      var f = buscarPrimero(rutas, src);
      if (f) await emitir(p5 ? rutas[0] : rutas[1], f);
    }

    async function incluirEntidad(tipo, id) {
      if (typeof id !== "string" || !id) return;
      var clave = tipo + ":" + id.toLowerCase();
      if (vistos.has(clave)) return;
      vistos.add(clave);

      var encontrado = null;
      for (var si = 0; si < fuentes.length && !encontrado; si++) encontrado = localizarEntidad(fuentes[si], tipo, id);

      if (encontrado && /\.fnfs$/i.test(encontrado.path)) {
        var empaquetado = await leerFNFS(encontrado);
        if (empaquetado) await agregarStageLocal(id, empaquetado);
        return;
      }
      if (!encontrado) {
        if (tipo === "stages") {
          var local = await buscarStageLocal(id);
          if (local) { await agregarStageLocal(id, local); return; }
        }
        await incluirScriptsEntidad(tipo, id, contextoDe(tipo, id, null, ""), null);
        if (tipo === "characters") await incluirIcono(id, null);
        return;
      }

      var src = encontrado.src;
      var poly = separarPoly(encontrado.path);
      var origenP5 = /^(gameplay|ui)\//i.test(poly.path);
      var ctx = contextoDe(tipo, id, null, origenP5 ? carpetaDe(poly.path) : "");
      var data = await jsonDe(await encontrado.leer());
      var paths = [rutaEntidad(tipo, id, true), rutaEntidad(tipo, id, false)];

      if (tipo === "stages" && !poly.pre && typeof stg !== "undefined" && stg && stg.stage
          && stg.stage.dirty && coincideStage(stg.stage, id)) {
        await agregarStageLocal(id, stg.stage);
        return;
      }

      // rework-37: si la entidad pertenece al mod completo en la misma version, no reescribir ni sobrescribir
      // sus JSON/assets/scripts originales en mod_assets; solo resolver dependencias externas si las hay.
      if (completo && src === completo.src && origenP5 === p5) {
        if (tipo === "characters" && data && data.variation && typeof data.variation.parent === "string")
          await incluirEntidad("characters", data.variation.parent);
        if (tipo === "notestyles" && data && typeof data.fallback === "string" && data.fallback)
          await incluirEntidad("notestyles", data.fallback);
        return;
      }

      if (data && typeof data === "object" && tipo === "characters" && /multianimateatlas/i.test(String(data.renderType || ""))) {
        ctx.esMultiAtlas = true;
      }

      if (poly.pre) {
        if (data && !Array.isArray(data)) await recorrerDatos(data, ctx, src);
        await emitir(poly.pre + rutaEntidad(tipo, id, p5), encontrado, data ? JSON.stringify(data) : undefined);
      } else if (data && typeof data === "object") {
        ctx.directory = data.directory;
        if (tipo === "stages") data = prepararStage(data, id);
        else if (tipo === "characters" && (typeof data.version !== "string" || !/^1\.0\.\d+$/.test(data.version))) data.version = "1.0.2";
        else if (tipo === "notestyles" && !data.version) data.version = "1.1.0";

        await recorrerDatos(data, ctx, src);
        await emitir(rutaEntidad(tipo, id, p5), null, JSON.stringify(quitarCamposEditor(data), null, 2));
        for (var mi = 0; mi < paths.length; mi++) {
          var merge = src.get("_merge/" + paths[mi]);
          if (!merge) continue;
          var md = await jsonDe(await merge.leer());
          if (md && !Array.isArray(md)) await recorrerDatos(md, ctx, src);
          await emitir("_merge/" + rutaEntidad(tipo, id, p5), merge, md ? JSON.stringify(md) : undefined);
          break;
        }
      } else {
        await emitir(rutaEntidad(tipo, id, p5), encontrado);
      }

      await incluirScriptsEntidad(tipo, id, ctx, src);

      // Recursos propios de la carpeta que también pueden cargar los scripts.
      src.indexar();
      var extrasDir = src.dirs.get((TIPOS[tipo].p5 + id).toLowerCase()) || [];
      for (var ei = 0; ei < extrasDir.length; ei++) {
        var ef = extrasDir[ei];
        if (SCRIPT.test(ef.path)) continue;
        var ep = ef.path;
        if (ep.toLowerCase() === rutaEntidad(tipo, id, true).toLowerCase()
            || ep.toLowerCase() === ("_merge/" + rutaEntidad(tipo, id, true)).toLowerCase()) continue;
        if (/\/icon-[^/]+\.png$/i.test(ep) && tipo === "characters") continue;
        if (p5) {
          await emitir(ep, ef);
        } else {
          var audio = AUDIO.test(ef.path);
          var punto = ef.path.lastIndexOf(".");
          if (punto < 0) continue;
          // Los archivos de un atlas deben permanecer juntos.
          var atlasBase = "";
          var parent = carpetaDe(ef.path);
          while (parent && parent.toLowerCase() !== (TIPOS[tipo].p5 + id).toLowerCase()) {
            if (src.mapa.has(parent.toLowerCase() + "/animation.json")) { atlasBase = parent; break; }
            parent = carpetaDe(parent);
          }
          if (atlasBase) {
            var ad = destinoBase(atlasBase, ctx, false);
            await emitir(ad.physical + ef.path.slice(atlasBase.length), ef);
          } else {
            var eb = ef.path.slice(0, punto);
            var ed = destinoBase(eb, ctx, audio);
            await emitir(ed.physical + ef.path.slice(punto), ef);
          }
        }
      }

      if (tipo === "characters") {
        var icon = data && data.healthIcon && data.healthIcon.id ? data.healthIcon.id : id;
        await incluirIcono(icon, src);
        if (data && data.variation && typeof data.variation.parent === "string")
          await incluirEntidad("characters", data.variation.parent);
      }
      if (tipo === "notestyles" && data && typeof data.fallback === "string" && data.fallback)
        await incluirEntidad("notestyles", data.fallback);
    }

    var etapas = [], personajes = [], estilos = [], kinds = new Set();
    function add(list, v) { if (typeof v === "string" && v && list.indexOf(v) < 0) list.push(v); }
    var jsons = built.jsons || {};
    var clavesJson = Object.keys(jsons);
    for (var vi = 0; vi < clavesJson.length; vi++) {
      var par = jsons[clavesJson[vi]] || {};
      var pd = (par.metadata || {}).playData || {};
      add(etapas, pd.stage);
      var ch = pd.characters || {};
      add(personajes, ch.player);
      add(personajes, ch.opponent);
      add(personajes, ch.girlfriend);
      add(estilos, pd.noteStyle);
      var chart = par.chart || {};
      var notes = chart.notes || {};
      Object.keys(notes).forEach(function (d) {
        if (!Array.isArray(notes[d])) return;
        notes[d].forEach(function (n) {
          if (n && typeof n.k === "string" && n.k) kinds.add(n.k.toLowerCase());
          if (n && n.noteStyle) add(estilos, n.noteStyle);
        });
      });
      (Array.isArray(chart.events) ? chart.events : []).forEach(function (ev) {
        if (!ev || typeof ev !== "object") return;
        var nombre = String(ev.e || ev.event || ev.name || "");
        var v = ev.v !== undefined ? ev.v : ev.value;
        if (/stage/i.test(nombre)) {
          if (typeof v === "string") add(etapas, v);
          else if (v && typeof v === "object") add(etapas, v.stage || v.stageId);
        }
        if (/(set|change|add).*character/i.test(nombre)) {
          if (typeof v === "string") add(personajes, v);
          else if (v && typeof v === "object") add(personajes, v.character || v.characterId || v.newCharacter);
        }
        if (/notestyle/i.test(nombre)) {
          if (typeof v === "string") add(estilos, v);
          else if (v && typeof v === "object") add(estilos, v.noteStyle || v.style || v.id);
        }
      });
      await pausa();
    }

    for (var a1 = 0; a1 < etapas.length; a1++) await incluirEntidad("stages", etapas[a1]);
    for (var b1 = 0; b1 < personajes.length; b1++) await incluirEntidad("characters", personajes[b1]);
    for (var c1 = 0; c1 < estilos.length; c1++) await incluirEntidad("notestyles", estilos[c1]);

    var songCtx = contextoDe("songs", songId, null, "gameplay/songs/" + songId);
    var principal = fuentes[0] || null;
    if (!principal) return salida.size;
    principal.indexar();
    var todos = Array.from(principal.mapa.values());
    var idsSong = new Set([songId.toLowerCase()]);
    clavesJson.forEach(function (v) { if (v !== "default") idsSong.add((songId + "-" + v).toLowerCase()); });
    var songExportados = new Set(built.archivos.map(function (x) { return String(x[0]).toLowerCase(); }));

    for (var ti = 0; ti < todos.length; ti++) {
      var tf = todos[ti], polyT = separarPoly(tf.path), tp = polyT.path, tl = tp.toLowerCase(), sm;
      if (SCRIPT.test(tp)) {
        var incluir = false;
        if ((sm = tl.match(/^scripts\/songs\/(.+)\.hx[c]?$/))) incluir = idsSong.has(sm[1]);
        else if (tl.indexOf("gameplay/songs/" + songId.toLowerCase() + "/") === 0) incluir = true;
        else if (/^scripts\/(modules|classes|events|shaders)\//.test(tl) || /^(gameplay|ui)\/scripts\//.test(tl) || /^ui\/shaders\//.test(tl)) incluir = true;
        else if ((sm = tl.match(/^(?:scripts|gameplay)\/notekinds\/([^/]+)\.hx[c]?$/))) incluir = kinds.has(sm[1]);
        if (incluir) await incluirScript(tf, songCtx);
      } else if (/^(shaders|gameplay\/shaders|ui\/shaders)\//.test(tl) && /\.(frag|vert|glsl)$/.test(tl)) {
        var shaderDest = tp;
        if (p5 && /^shaders\//i.test(tp)) shaderDest = "gameplay/shaders/" + tp.slice(8);
        if (!p5 && /^(gameplay|ui)\/shaders\//i.test(tp)) shaderDest = "shaders/" + tp.replace(/^(gameplay|ui)\/shaders\//i, "");
        await emitir(polyT.pre + shaderDest, tf);
      } else if (/^(sprites\/)?fonts\//i.test(tl)) {
        await emitir(tf.path, tf);
      } else {
        var prefixes = ["songs/" + songId.toLowerCase() + "/", "gameplay/songs/" + songId.toLowerCase() + "/"];
        for (var pi = 0; pi < prefixes.length; pi++) {
          if (polyT.pre || tl.indexOf(prefixes[pi]) !== 0) continue;
          var rel = tp.slice(prefixes[pi].length);
          if (AUDIO.test(rel) && rel.indexOf("/") < 0) {
            // Conservar pistas del mod que el chart no exportó; las del editor tienen prioridad.
            var baseAudio = rel.toLowerCase();
            if (!songExportados.has(baseAudio) && /^voices/.test(baseAudio)) {
              var hayVoces = Array.from(songExportados).some(function (n) { return /^voices/.test(n); });
              if (!hayVoces) {
                zip.file("song/" + rel, await tf.leer());
              }
            }
          } else if (!/-metadata(?:-[^/]*)?\.json$/i.test(rel) && !/-chart(?:-[^/]*)?\.json$/i.test(rel) && !/(^|\/)manifest\.json$/i.test(rel)) {
            if (p5) await emitir("gameplay/songs/" + songId + "/" + rel, tf);
            else if (prefixes[pi].indexOf("gameplay/") !== 0) await emitir(tf.path, tf);
            else if (AUDIO.test(rel)) await emitir("shared/sounds/songs/" + songId + "/" + rel, tf);
            else if (/\.(png|xml|webp|jpg|jpeg)$/i.test(rel)) await emitir("shared/images/songs/" + songId + "/" + rel, tf);
                  else await emitir("shared/images/songs/" + songId + "/" + rel, tf);
          }
          break;
        }
      }
      await pausa();
    }

    for (var evI = 0; evI < clavesJson.length; evI++) {
      var variationId = clavesJson[evI];
      var chartEv = (jsons[variationId] || {}).chart;
      var evs = chartEv && Array.isArray(chartEv.events) ? chartEv.events : [];
      var cambio = false;
      for (var ej = 0; ej < evs.length; ej++) {
        var ev2 = evs[ej];
        if (!ev2 || !ev2.v || typeof ev2.v !== "object") continue;
        var fields = ["sound", "audioPath", "soundPath"];
        for (var fi = 0; fi < fields.length; fi++) {
          var field = fields[fi], son = ev2.v[field];
          if (typeof son !== "string" || !son) continue;
          var nuevoSon = await incluirAsset(son, songCtx, true);
          if (nuevoSon !== son) {
            // No modificar el chart que permanece abierto en el editor.
            chartEv = JSON.parse(JSON.stringify(chartEv));
            evs = chartEv.events;
            evs[ej].v[field] = nuevoSon;
            cambio = true;
          }
        }
      }
      if (cambio) {
        var nombreChart = songId + "-chart" + (variationId === "default" ? "" : "-" + variationId) + ".json";
        if (zip.file("song/" + nombreChart)) zip.file("song/" + nombreChart, JSON.stringify(chartEv, null, 2));
      }
    }
    return salida.size;
  }

  function prepararModCompleto(src) {
    if (!src) return null;
    var paths = src.paths.filter(function (p) {
      return p && p.charAt(p.length - 1) !== "/" && !/(^|\/)__MACOSX\//.test(p);
    });
    var raiz = detectarRaiz(paths);
    var completo = { src: src, raiz: raiz, archivos: new Map(), porOriginal: new Map(), rutaLocal: "" };
    paths.forEach(function (original) {
      var p;
      if (raiz && original.indexOf(raiz) !== 0) {
        // Los archivos guardados por el editor dentro del mod.
        if (!/^archivados\//i.test(original)) return;
        p = original;
      } else {
        p = sinAssets(original.slice(raiz.length));
        var poly = separarPoly(p);
        if (poly.pre) p = poly.pre + sinAssets(poly.path);
      }
      p = limpiarRuta(p);
      if (!p) return;
      completo.archivos.set(p.toLowerCase(), { path: p, original: original });
      completo.porOriginal.set(original, p);
    });
    var ctx = src.ctx || {};
    var ruta = ctx.rutaLocal || ctx.localPath || ctx.rutaAbsoluta || "";
    if (typeof ruta === "string" && /^(?:[a-z]:[\\/]|\\\\[^\\])/i.test(ruta)) completo.rutaLocal = ruta;
    return completo;
  }

  var tablaCRC = null;
  function crearCalculadorCRC() {
    var worker = null, workerUrl = null, pendiente = null;
    var ultimo = Date.now();
    function desactivar() {
      if (worker) { try { worker.terminate(); } catch (e) {} }
      if (workerUrl) { try { URL.revokeObjectURL(workerUrl); } catch (e) {} }
      worker = null; workerUrl = null;
    }
    function fallo(err) {
      var p = pendiente;
      pendiente = null;
      desactivar();
      if (p) p.reject(err || new Error("Worker CRC no disponible"));
    }
    try {
      if (typeof Worker !== "undefined" && typeof URL !== "undefined" && URL.createObjectURL) {
        // El trabajador lee los Blob directamente y devuelve solo el CRC.
        var codigo = "var t=new Uint32Array(256);for(var i=0;i<256;i++){var c=i;for(var k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[i]=c>>>0;}" +
          "self.onmessage=async function(e){try{var lista=e.data,out=[];for(var j=0;j<lista.length;j++){var b=lista[j],c=0xffffffff;" +
          "for(var o=0;o<b.size;o+=4194304){var a=new Uint8Array(await b.slice(o,o+4194304).arrayBuffer());for(var i=0;i<a.length;i++)c=t[(c^a[i])&255]^(c>>>8);}" +
          "out.push((c^0xffffffff)>>>0);}self.postMessage({crc:out});}catch(err){self.postMessage({error:String(err)});} };";
        workerUrl = URL.createObjectURL(new Blob([codigo], { type: "text/javascript" }));
        worker = new Worker(workerUrl);
        worker.onmessage = function (e) {
          if (e.data && e.data.crc) {
            var p = pendiente; pendiente = null;
            if (p) p.resolve(e.data.crc);
          } else fallo(new Error(e.data && e.data.error || "Error CRC"));
        };
        worker.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); fallo(); };
      }
    } catch (e) { desactivar(); }

    async function local(blobs) {
      if (!tablaCRC) {
        tablaCRC = new Uint32Array(256);
        for (var i = 0; i < 256; i++) {
          var c = i;
          for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          tablaCRC[i] = c >>> 0;
        }
      }
      var out = [];
      for (var j = 0; j < blobs.length; j++) {
        var b = blobs[j], crc = 0xffffffff;
        for (var o = 0; o < b.size; o += 1048576) {
          var a = new Uint8Array(await b.slice(o, o + 1048576).arrayBuffer());
          for (var n = 0; n < a.length; n++) {
            crc = tablaCRC[(crc ^ a[n]) & 255] ^ (crc >>> 8);
            if ((n & 262143) === 262143 && Date.now() - ultimo > 12) {
              await new Promise(function (r) { setTimeout(r, 0); });
              ultimo = Date.now();
            }
          }
        }
        out.push((crc ^ 0xffffffff) >>> 0);
        if (Date.now() - ultimo > 12) {
          await new Promise(function (r) { setTimeout(r, 0); });
          ultimo = Date.now();
        }
      }
      return out;
    }
    return {
      calcular: async function (blobs) {
        if (worker) {
          try {
            return await new Promise(function (resolve, reject) {
              var timer = setTimeout(function () { fallo(new Error("Tiempo de espera CRC")); }, 120000);
              pendiente = {
                resolve: function (v) { clearTimeout(timer); resolve(v); },
                reject: function (e) { clearTimeout(timer); reject(e); }
              };
              worker.postMessage(blobs);
            });
          } catch (e) { fallo(e); }
        }
        return local(blobs);
      },
      cerrar: desactivar
    };
  }

  function blobZip(v) {
    return Promise.resolve(contenidoDe(v)).then(function (d) {
      if (d == null) throw new Error("Falta un archivo del mod.");
      if (typeof Blob !== "undefined" && d instanceof Blob) return d;
      if (typeof d === "string" || d instanceof ArrayBuffer || ArrayBuffer.isView(d)) return new Blob([d]);
      if (typeof d.size === "number" && typeof d.slice === "function") return d.slice(0, d.size);
      return new Blob([JSON.stringify(d)]);
    });
  }

  // ZIP STORE: los Blob se mantienen como referencias; solo se leen por partes para calcular CRC.
  async function generarZipCompleto(zip, completo) {
    var partes = [], centrales = [];
    var offset = 0, centralSize = 0, count = 0;
    var encoder = new TextEncoder();
    var crc = crearCalculadorCRC();
    var ahora = new Date();
    var hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
    var fecha = ((Math.max(1980, ahora.getFullYear()) - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();

    async function agregarLote(lote) {
      if (!lote.length) return;
      var sums = await crc.calcular(lote.map(function (x) { return x.blob; }));
      for (var i = 0; i < lote.length; i++) {
        var item = lote[i], b = item.blob;
        var nombre = encoder.encode(item.path);
        if (count >= 65534 || b.size >= 0xffffffff || offset + 30 + nombre.length + b.size >= 0xffffffff) {
          throw new Error("El mod supera el tamano maximo del paquete ZIP.");
        }
        var local = new Uint8Array(30 + nombre.length);
        var l = new DataView(local.buffer);
        l.setUint32(0, 0x04034b50, true);
        l.setUint16(4, 20, true);
        l.setUint16(6, 0x0800, true);
        l.setUint16(10, hora, true);
        l.setUint16(12, fecha, true);
        l.setUint32(14, sums[i], true);
        l.setUint32(18, b.size, true);
        l.setUint32(22, b.size, true);
        l.setUint16(26, nombre.length, true);
        local.set(nombre, 30);

        var central = new Uint8Array(46 + nombre.length);
        var c = new DataView(central.buffer);
        c.setUint32(0, 0x02014b50, true);
        c.setUint16(4, 20, true);
        c.setUint16(6, 20, true);
        c.setUint16(8, 0x0800, true);
        c.setUint16(12, hora, true);
        c.setUint16(14, fecha, true);
        c.setUint32(16, sums[i], true);
        c.setUint32(20, b.size, true);
        c.setUint32(24, b.size, true);
        c.setUint16(28, nombre.length, true);
        c.setUint32(42, offset, true);
        central.set(nombre, 46);

        partes.push(local, b);
        centrales.push(central);
        offset += local.length + b.size;
        centralSize += central.length;
        count++;
        if (partes.length >= 128) {
          var bloque = new Blob(partes);
          partes = [bloque];
        }
      }
    }

    try {
      if (completo && !completo.rutaLocal) {
        var lista = Array.from(completo.archivos.values());
        var ctx = completo.src.ctx;
        var blobsLocales = null;
        if (!ctx.leerVarios && !ctx.leer) {
          blobsLocales = new Map();
          (ctx.archivos || []).forEach(function (f) { if (f && f.path) blobsLocales.set(normalizarRutaRel(f.path), f.blob); });
        }
        for (var i = 0; i < lista.length; i += 24) {
          var lote = [];
          var grupo = lista.slice(i, i + 24);
          var contenidos;
          if (ctx.leerVarios) contenidos = await ctx.leerVarios(grupo.map(function (f) { return f.original; }));
          else {
            contenidos = [];
            for (var g = 0; g < grupo.length; g++) {
              contenidos.push(ctx.leer ? await ctx.leer(grupo[g].original) : blobsLocales.get(grupo[g].original));
            }
          }
          for (var h = 0; h < grupo.length; h++) {
            var bl;
            try { bl = await blobZip(contenidos[h]); }
            catch (e) { throw new Error("No se pudo leer el archivo del mod: " + grupo[h].original); }
            lote.push({ path: "mod_completo/" + grupo[h].path, blob: bl });
          }
          await agregarLote(lote);
        }
      }

      var extras = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
      for (var e = 0; e < extras.length; e += 16) {
        var otros = [];
        for (var k = e; k < Math.min(extras.length, e + 16); k++) {
          var entrada = zip.files[extras[k]];
          otros.push({ path: entrada.name, blob: await entrada.async("blob") });
        }
        await agregarLote(otros);
      }

      var fin = new Uint8Array(22);
      var v = new DataView(fin.buffer);
      v.setUint32(0, 0x06054b50, true);
      v.setUint16(8, count, true);
      v.setUint16(10, count, true);
      v.setUint32(12, centralSize, true);
      v.setUint32(16, offset, true);
      return new Blob([new Blob(partes), new Blob(centrales), fin], { type: "application/zip" });
    } finally {
      crc.cerrar();
    }
  }


  function claveIdSong(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

  async function idSongEnModGCD(songId, built) {
    if (!window.ModsReworkGCD || typeof window.ModsReworkGCD.obtenerContextoPruebaFNF !== "function") return "";
    const ctxs = await window.ModsReworkGCD.obtenerContextoPruebaFNF();
    const mods = [ctxs && ctxs.activo].concat((ctxs && ctxs.otros) || []).filter(Boolean);
    const guardado = typeof currentChartData !== "undefined" && currentChartData && currentChartData.songIdMod ? String(currentChartData.songIdMod) : "";
    const clave = claveIdSong(songId);
    const nombre = typeof currentChartData !== "undefined" && currentChartData ? claveIdSong(currentChartData.songName) : "";
    for (const mod of mods) {
      const paths = (mod.paths || (mod.archivos || []).map(function (a) { return a.path; }) || []).map(function (p) { return String(p).replace(/\\/g, "/"); });
      const ids = [];
      paths.forEach(function (p) {
        const m = p.match(/(?:^|\/)(?:data\/songs|gameplay\/songs|songs)\/([^/]+)\/[^/]+-(?:chart|metadata)(?:-[^/]*)?\.json$/i);
        if (m && ids.indexOf(m[1]) < 0) ids.push(m[1]);
      });
      if (!ids.length) continue;
      if (guardado && ids.indexOf(guardado) >= 0) return guardado;
      if (ids.indexOf(songId) >= 0) return songId;
      const igual = ids.filter(function (id) { return claveIdSong(id) === clave || (nombre && claveIdSong(id) === nombre); });
      if (igual.length === 1) return igual[0];
      // Comparar por songName del metadata de cada song del mod.
      const songName = typeof currentChartData !== "undefined" && currentChartData ? String(currentChartData.songName || "").trim().toLowerCase() : "";
      if (songName && mod.leer) {
        for (const id of ids) {
          const p = paths.find(function (q) { return new RegExp("(^|/)(data/songs|gameplay/songs)/" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "-metadata\.json$", "i").test(q); });
          if (!p) continue;
          try {
            const j = JSON.parse(await mod.leer(p));
            if (j && String(j.songName || "").trim().toLowerCase() === songName) return id;
          } catch (e) {}
        }
      }
    }
    return "";
  }

  function esMovilPlayTest() {
    var ua = navigator.userAgent || "";
    return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }

  function ocultarPlayTestMovil() {
    if (!esMovilPlayTest()) return;
    var item = document.getElementById("menu-item-fnfgcd");
    if (item) {
      item.hidden = true;
      item.style.setProperty("display", "none", "important");
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ocultarPlayTestMovil);
  else ocultarPlayTestMovil();

  async function probarEnFNF() {
    if (esMovilPlayTest()) return;
    if (enCurso) return;
    if (window.GCDAudio && typeof GCDAudio.pausarPorExterno === "function") GCDAudio.pausarPorExterno();
    var vista = document.getElementById("menu-vista-wrapper");
    if (vista) vista.classList.remove("open");

    if (typeof currentChartData === "undefined" || !currentChartData) {
      alert("Abre un chart primero para usar PlayTest.");
      return;
    }
    if (typeof JSZip === "undefined" || typeof construirContenidoFNFCGCD !== "function") {
      alert("No se pudo preparar el paquete de la song.");
      return;
    }

    enCurso = true;
    try {
      if (typeof mostrarToastGCD === "function") {
        mostrarToastGCD("Preparando paquete para FNF...");
      }

      var built = construirContenidoFNFCGCD();
      var songId = built.songNameId || "song";
      // rework-36: usar el id real de la carpeta de la song en el mod (p. ej. "swings-hell-tequilla"
      // aunque el nombre "Swing's Hell Tequilla" daria "swing-s-hell-tequilla"), para que su script .hxc se aplique.
      try {
        var idMod = await idSongEnModGCD(songId, built);
        if (idMod && idMod !== songId) {
          var anterior = songId;
          songId = idMod;
          built.archivos = built.archivos.map(function (par) {
            var n = String(par[0]);
            return n.indexOf(anterior + "-") === 0 ? [songId + n.slice(anterior.length), par[1]] : par;
          });
          if (built.songNameId) built.songNameId = songId;
        }
      } catch (e) { console.warn("[FnfLauncherGCD] id de song del mod", e); }
      var diff = (typeof dificultadActiva === "string" && dificultadActiva) ? dificultadActiva : "normal";
      var variation = (typeof variacionActivaGCD === "function" && variacionActivaGCD()) ? variacionActivaGCD() : "default";
      var instId = "";
      if (variation !== "default" && typeof datosVariacionGCD === "function") {
        var dv = datosVariacionGCD(variation);
        if (dv && dv.metaExtra && dv.metaExtra.instrumental) {
          instId = String(dv.metaExtra.instrumental);
        }
      }

      var version = "v087";
      var modCtx = null;
      var fuentes = [];
      if (window.ModsReworkGCD && typeof window.ModsReworkGCD.obtenerContextoPruebaFNF === "function") {
        try {
          var contextos = await window.ModsReworkGCD.obtenerContextoPruebaFNF();
          modCtx = contextos.activo;
          if (modCtx) fuentes.push(crearFuente(modCtx));
          (contextos.otros || []).forEach(function (m) { fuentes.push(crearFuente(m)); });
          if (!modCtx) {
            var principalData = (built.jsons && built.jsons.default && built.jsons.default.metadata && built.jsons.default.metadata.playData) || {};
            var buscados = [];
            if (principalData.stage) buscados.push(["stages", principalData.stage]);
            var chars = principalData.characters || {};
            [chars.opponent, chars.player, chars.girlfriend].forEach(function (c) { if (c) buscados.push(["characters", c]); });
            for (var bi = 0; bi < buscados.length && !modCtx; bi++) {
              for (var si = 0; si < fuentes.length; si++) {
                if (localizarEntidad(fuentes[si], buscados[bi][0], buscados[bi][1])) {
                  var elegido = fuentes.splice(si, 1)[0];
                  fuentes.unshift(elegido);
                  modCtx = elegido.ctx;
                  break;
                }
              }
            }
          }
        } catch (e) {
          console.warn("[FnfLauncherGCD] No se pudo leer el mod activo:", e);
        }
      } else if (window.ModsReworkGCD && typeof window.ModsReworkGCD.obtenerContextoModActivo === "function") {
        try {
          modCtx = await window.ModsReworkGCD.obtenerContextoModActivo();
          if (modCtx) fuentes.push(crearFuente(modCtx));
        } catch (e) {
          console.warn("[FnfLauncherGCD] No se pudo leer el mod activo:", e);
        }
      }
      if (modCtx && modCtx.isPreview5) version = "preview5";

      var zip = new JSZip();
      built.archivos.forEach(function (par) {
        zip.file("song/" + par[0], par[1]);
      });

      var fuenteCompleta = modCtx ? (fuentes.filter(function (f) { return f.ctx === modCtx; })[0] || null) : null;
      var completo = prepararModCompleto(fuenteCompleta);
      // Conservar adaptaciones, cambios del editor y recursos de otros mods necesarios.
      await empaquetarAssetsFNF(zip, built, songId, version, fuentes, completo);

      var ts = Date.now();
      var fileName = "slicegcd-test-" + ts + ".zip";
      var launchMeta = {
        songId: songId,
        difficulty: diff,
        variation: variation,
        instrumental: instId,
        version: version,
        timestamp: ts,
        packageId: "slicegcd-test-" + ts
      };
      if (completo) {
        launchMeta.modCompleto = {
          rutaLocal: completo.rutaLocal,
          raiz: completo.rutaLocal ? completo.raiz : "",
          nombre: modCtx.nombre || modCtx.id || ""
        };
      }
      zip.file("slicegcd-launch.json", JSON.stringify(launchMeta, null, 2));

      // STORE evita comprimir OGG/PNG de nuevo: generacion instantanea y sin lag
      var blob = completo ? await generarZipCompleto(zip, completo)
        : await zip.generateAsync({ type: "blob", compression: "STORE" });
      if (typeof descargarBlobGCD === "function") {
        descargarBlobGCD(blob, fileName);
      } else {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      }

      var protoUrl = "slicegcd://play"
        + "?file=" + encodeURIComponent(fileName)
        + "&song=" + encodeURIComponent(songId)
        + "&diff=" + encodeURIComponent(diff)
        + "&var=" + encodeURIComponent(variation)
        + "&ver=" + encodeURIComponent(version);

      setTimeout(function () {
        dispararProtocoloSeguro(protoUrl);
      }, 350);

      if (typeof mostrarToastGCD === "function") {
        mostrarToastGCD("Paquete listo. Acepta abrir FNF en el aviso del navegador (requiere protocolo slicegcd://).");
      }
    } catch (err) {
      console.error("[FnfLauncherGCD]", err);
      alert("No se pudo preparar la song para FNF.");
    } finally {
      enCurso = false;
    }
  }

  window.FnfLauncherGCD = {
    probarEnFNF: probarEnFNF
  };
})();
