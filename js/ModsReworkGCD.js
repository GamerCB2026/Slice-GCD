/* Slice GCD V0.9.1 — Mods en la nueva interfaz.
   New Project: insertar .zip o carpeta de mod, carga, guardado en IndexedDB.
   Your Projects: lista de mods guardados. Nunca abre la vista morada vieja.
   Barra inferior dentro de los editores cuando hay un mod asignado. */
(function () {
  "use strict";

  var DB_NAME = "gcd-mods-rework-v1";
  var ACTIVO_KEY = "gcd_mod_activo_v1";
  var dbp = null;

  function abrirDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok, bad) {
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains("mods")) db.createObjectStore("mods", { keyPath: "id" });
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { bad(r.error); };
    });
    return dbp;
  }

  function txDone(tx) {
    return new Promise(function (ok, bad) {
      tx.oncomplete = function () { ok(); };
      tx.onerror = function () { bad(tx.error); };
      tx.onabort = function () { bad(tx.error); };
    });
  }

  function reqDone(req) {
    return new Promise(function (ok, bad) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { bad(req.error); };
    });
  }

  function guardarMod(meta, archivos, progreso) {
    return abrirDB().then(function (db) {
      var tx = db.transaction("mods", "readwrite");
      tx.objectStore("mods").put(meta);
      return txDone(tx).then(function () {
        var i = 0;
        function siguiente() {
          if (i >= archivos.length) return Promise.resolve();
          var lote = archivos.slice(i, i + 12);
          i += lote.length;
          var t = db.transaction("files", "readwrite");
          var st = t.objectStore("files");
          lote.forEach(function (a) { st.put(a.blob, meta.id + "/" + a.path); });
          return txDone(t).then(function () {
            if (progreso) progreso(i, archivos.length);
            return siguiente();
          });
        }
        return siguiente();
      });
    });
  }

  function listarMods() {
    return abrirDB().then(function (db) {
      return reqDone(db.transaction("mods", "readonly").objectStore("mods").getAll());
    }).then(function (lista) {
      lista = lista || [];
      lista.sort(function (a, b) { return (b.fecha || 0) - (a.fecha || 0); });
      return lista;
    });
  }

  function leerMod(id) {
    return abrirDB().then(function (db) {
      return reqDone(db.transaction("mods", "readonly").objectStore("mods").get(id));
    });
  }

  function leerArchivo(modId, path) {
    return abrirDB().then(function (db) {
      return reqDone(db.transaction("files", "readonly").objectStore("files").get(modId + "/" + path));
    });
  }

  function borrarMod(id) {
    return abrirDB().then(function (db) {
      var tx = db.transaction(["mods", "files"], "readwrite");
      tx.objectStore("mods").delete(id);
      var st = tx.objectStore("files");
      var rango = IDBKeyRange.bound(id + "/", id + "/\uffff");
      st.delete(rango);
      return txDone(tx);
    });
  }

  function ponerArchivo(modId, path, blob) {
    return abrirDB().then(function (db) {
      var tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(blob, modId + "/" + path);
      return txDone(tx);
    });
  }

  function guardarMeta(meta) {
    return abrirDB().then(function (db) {
      var tx = db.transaction("mods", "readwrite");
      tx.objectStore("mods").put(meta);
      return txDone(tx);
    });
  }

  /* ---------- índice del mod ---------- */
  function norm(p) { return String(p || "").replace(/\\/g, "/").replace(/^\/+/, ""); }

  function nombreBase(p) {
    var s = norm(p);
    var i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(i + 1) : s;
  }

  function carpetaDe(p) {
    var s = norm(p);
    var i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(0, i) : "";
  }

  /* Detección por estructura real (no por lo que declare el mod):
     Preview 5: gameplay/... o ui/... en la raíz del mod (o dentro de _merge/_append/...).
     v0.8.7: data/..., songs/..., shared/... (data/ui, images/ui, shared/music/gameplay NO son Preview 5).
     Con señales mezcladas gana la mayoría de archivos. */
  var RAIZ_MOD_GCD = /^(gameplay|ui|data|images|scripts|songs|sounds|music|videos|fonts|shaders|shared|preload|tutorial|week\d+|weekend\d+|_merge|_append|_prepend|_replace|source|credits)$/i;

  function quitarEnvoltorioMod(paths) {
    var lista = (paths || []).map(norm).filter(Boolean);
    for (var vuelta = 0; vuelta < 3; vuelta++) {
      var carpetas = {};
      var conocida = false;
      var sueltosOk = true;
      lista.forEach(function (p) {
        var partes = p.split("/");
        var seg = partes[0];
        if (partes.length === 1) {
          if (!/^(_polymod_.*|readme.*|leeme.*|license.*|.*\.(txt|md))$/i.test(seg)) sueltosOk = false;
          return;
        }
        carpetas[seg.toLowerCase()] = seg;
        if (RAIZ_MOD_GCD.test(seg)) conocida = true;
      });
      var claves = Object.keys(carpetas);
      if (conocida || claves.length !== 1 || !sueltosOk) break;
      var env = carpetas[claves[0]];
      lista = lista.map(function (p) {
        return p.slice(0, env.length + 1).toLowerCase() === env.toLowerCase() + "/" ? p.slice(env.length + 1) : p;
      });
    }
    return lista;
  }

  function detectarVersionMod(paths) {
    var p5 = 0;
    var viejo = 0;
    quitarEnvoltorioMod(paths).forEach(function (raw) {
      var low = raw.toLowerCase().replace(/^(_merge|_append|_prepend|_replace)\//, "");
      if (/^(gameplay|ui)\//.test(low)) p5++;
      else if (/^(data|songs|shared)\//.test(low)) viejo++;
    });
    return p5 > viejo ? "Preview 5" : "v0.8.7";
  }



  function esRutaPersonaje(low) {
    low = String(low || "").toLowerCase().replace(/\\/g, "/");
    if (/(^|\/)images\//.test(low)) return false;
    var base = low.split("/").pop();
    if (base === "animation.json" || /^spritemap.*\.json$/.test(base) || base === "metadata.json" || /-metadata\.json$/.test(base)) return false;
    if (/(^|\/)data\/characters\//.test(low)) return true;
    if (/(^|\/)gameplay\/characters\//.test(low)) return true;
    if (/(^|\/)characters\//.test(low)) return true;
    return false;
  }

  function rutaIgnorada(low) {
    low = String(low || "").toLowerCase().replace(/\\/g, "/");
    if (/(^|\/)(albums|freeplay|levels|players|dialogue|stickers|results|notestyles|scripts)\//.test(low)) return true;
    if (/(^|\/)ui\//.test(low)) return true;
    if (/(^|\/)sounds\//.test(low)) return true;
    if (/(^|\/)music\//.test(low) && !/(^|\/)songs\//.test(low)) return true;
    return false;
  }

  function indexar(paths) {
    var canciones = [];
    var stages = [];
    var personajes = [];
    var vistos = {};
    paths.forEach(function (raw) {
      var p = norm(raw);
      var low = p.toLowerCase();
      var base = nombreBase(low);
      if (/\.(png|jpg|jpeg|webp)$/.test(base) && /(^|\/)(images|shared\/images)\//.test(low) === false) {
        /* no cuenta como recurso de lista salvo stages abajo */
      }
      if ((base === "song-chart.json" || /-chart(?:-[a-z0-9_-]+)?\.json$/.test(base)) && !rutaIgnorada(low)) {
        var carpeta = carpetaDe(p);
        var esMerge = /(^|\/)_merge\//.test(low);
        var mVar = base.match(/^(.+)-chart-([a-z0-9_-]+)\.json$/i);
        var songId = mVar ? mVar[1] : (base === "song-chart.json" ? (nombreBase(carpeta) || "chart") : base.replace(/-chart\.json$/, ""));
        var variacion = mVar ? mVar[2] : "";
        var nombre = variacion ? (songId + " (" + variacion + ")") : songId;
        var clave = (esMerge ? "merge|" : "") + carpeta + "|" + nombre;
        if (!vistos[clave]) {
          vistos[clave] = true;
          var meta = paths.map(norm).find(function (q) {
            var b = nombreBase(q).toLowerCase();
            if (carpetaDe(q) !== carpeta) return false;
            if (variacion) return b === songId.toLowerCase() + "-metadata-" + variacion.toLowerCase() + ".json";
            return b === "song-metadata.json" || b === songId.toLowerCase() + "-metadata.json" || b === "metadata.json";
          }) || "";
          canciones.push({
            nombre: nombre,
            songId: songId,
            variacion: variacion,
            chart: esMerge ? "" : p,
            metadata: esMerge ? "" : meta,
            mergeChart: esMerge ? p : "",
            mergeMeta: esMerge ? meta : "",
            tipo: esMerge ? "vslice-merge" : "vslice"
          });
        }
      } else if (/(^|\/)_merge\/.*\/songs\//.test(low) && /-metadata(?:-[a-z0-9_-]+)?\.json$/.test(base) && !rutaIgnorada(low)) {
        var carpM = carpetaDe(p);
        var mMetaVar = base.match(/^(.+)-metadata-([a-z0-9_-]+)\.json$/i);
        var sidM = mMetaVar ? mMetaVar[1] : base.replace(/-metadata\.json$/, "");
        var varM = mMetaVar ? mMetaVar[2] : "";
        var nomM = varM ? (sidM + " (" + varM + ")") : sidM;
        var keyM = "mergemeta|" + sidM + "|" + varM;
        if (!vistos[keyM]) {
          vistos[keyM] = true;
          var existente = canciones.find(function (c) {
            return String(c.songId || c.nombre).toLowerCase() === sidM.toLowerCase() && String(c.variacion || "").toLowerCase() === varM.toLowerCase();
          });
          if (existente) {
            existente.mergeMeta = p;
          } else {
            canciones.push({
              nombre: nomM,
              songId: sidM,
              variacion: varM,
              chart: "",
              metadata: "",
              mergeChart: "",
              mergeMeta: p,
              tipo: "vslice-merge"
            });
          }
        }
      } else if (false && /\.json$/.test(base) && /(^|\/)data\//.test(low) && !/-metadata\.json$/.test(base) && !/\/stages\//.test(low) && !/\/characters\//.test(low) && !/\/songs\//.test(low) && !/\/cameras\//.test(low) && !/\/shaders\//.test(low)) {
        var carp = carpetaDe(p);
        var nom = base.replace(/\.json$/, "").replace(/-(easy|normal|hard|erect|nightmare)$/, "");
        var key = "psych|" + carp + "|" + nom;
        if (!vistos[key] && nom && nom !== "chart") {
          vistos[key] = true;
          canciones.push({ nombre: nom, chart: p, metadata: "", tipo: "json" });
        }
      } else if (/\.json$/.test(base) && /(^|\/)songs\//.test(low) && !rutaIgnorada(low) && !/-metadata\.json$/.test(base) && !/-metadata-/.test(base) && !/\/stages\//.test(low) && !/\/characters\//.test(low)) {
        var carpS = carpetaDe(p);
        var nomS = base.replace(/\.json$/, "").replace(/-(easy|normal|hard|erect|nightmare)$/, "");
        var keyS = "psychsong|" + carpS + "|" + nomS;
        if (!vistos[keyS] && nomS) {
          vistos[keyS] = true;
          canciones.push({ nombre: nomS, chart: p, metadata: "", tipo: "json" });
        }
      }
      if (low.indexOf("archivados/") === 0) return;
      if (/\.(json|fnfs)$/.test(base) && (/(^|\/)stages\//.test(low) || /(^|\/)agregados\/stage\//.test(low)) && !rutaIgnorada(low) && !/\.lua$/.test(base)) {
        stages.push({ nombre: base.replace(/\.(json|fnfs)$/, ""), path: p, tipo: /\.fnfs$/.test(base) ? "fnfs" : "stage" });
      }
      if (/\.json$/.test(base) && esRutaPersonaje(low) && !rutaIgnorada(low)) {
        personajes.push({ nombre: base.replace(/\.json$/, ""), path: p, tipo: "anim" });
      }
    });
    var camaras = [];
    var shaders = [];
    paths.forEach(function (raw) {
      var p = norm(raw);
      var low = p.toLowerCase();
      var base = nombreBase(low);
      if (low.indexOf("archivados/") === 0) return;
      if (/(^|\/)agregados\/chart\//.test(low) && /\.json$/.test(base) && !/-metadata\.json$/.test(base) && !vistos["add|" + low] && canciones.every(function (c) { return c.chart !== p; })) {
        vistos["add|" + low] = true;
        canciones.push({ nombre: base.replace(/\.json$/, ""), chart: p, metadata: "", tipo: "json" });
      }
      if (/\.fnfc$/i.test(base) && !rutaIgnorada(low) && !vistos["fnfc|" + low]) {
        vistos["fnfc|" + low] = true;
        canciones.push({ nombre: base.replace(/\.fnfc$/i, ""), chart: p, metadata: "", tipo: "fnfc" });
      }
      if (/\.json$/.test(base) && !rutaIgnorada(low) && (/(^|\/)cameras\//.test(low) || /(^|\/)agregados\/cam\//.test(low))) {
        if (!/-chart\.json$/.test(base) && !/-metadata\.json$/.test(base)) {
          camaras.push({ nombre: base.replace(/\.json$/, ""), path: p });
        }
      }
      if (!rutaIgnorada(low) && (/\.(frag|vert|glsl|fs|vs)$/i.test(base) || (/\.(hx|hxc)$/i.test(base) && /shader/.test(low)) || (/\.json$/.test(base) && (/(^|\/)shaders\//.test(low) || /(^|\/)data\/shaders\//.test(low))) || (/(^|\/)agregados\/shd\//.test(low) && /\.(frag|vert|glsl|json|hx|hxc)$/i.test(base)))) {
        shaders.push({ nombre: base, path: p });
      }
    });
    var modPathsIndex = paths.map(norm);
    var porCarpeta = {};
    canciones.forEach(function (c) {
      if (!c.chart || c.tipo === "fnfc") return;
      var carp = carpetaDe(c.chart);
      (porCarpeta[carp] = porCarpeta[carp] || []).push(c);
    });
    canciones = canciones.filter(function (c) {
      if (!c.chart || c.tipo === "fnfc") return true;
      var b = nombreBase(c.chart).toLowerCase();
      var mv = b.match(/-chart-([a-z0-9_-]+)\.json$/);
      if (!mv) return true;
      var carpeta = carpetaDe(c.chart);
      var metaVar = (modPathsIndex || []).some(function (q) {
        return carpetaDe(q) === carpeta && nombreBase(q).toLowerCase().indexOf("-metadata-" + mv[1] + ".json") >= 0;
      });
      var hermanos = porCarpeta[carpeta] || [];
      var base = hermanos.some(function (h) {
        var hb = nombreBase(h.chart).toLowerCase();
        var hv = hb.match(/-chart-([a-z0-9_-]+)\.json$/);
        if (h === c) return false;
        if (!hv) return true;
        return !(modPathsIndex || []).some(function (q) {
          return carpetaDe(q) === carpeta && nombreBase(q).toLowerCase().indexOf("-metadata-" + hv[1] + ".json") >= 0;
        });
      });
      return !(metaVar && base);
    });
    canciones = canciones.filter(function (c) {
      if (c.tipo !== "fnfc") return true;
      var carp = nombreBase(carpetaDe(c.chart)).toLowerCase();
      var nom = String(c.nombre || "").toLowerCase();
      return !canciones.some(function (o) {
        if (o === c || o.tipo === "fnfc" || !o.chart) return false;
        var oc = nombreBase(carpetaDe(o.chart)).toLowerCase();
        return oc === carp || oc === nom || String(o.nombre || "").toLowerCase() === nom;
      });
    });
    canciones.forEach(function (c) {
      if (c.metadata || !c.chart) return;
      var carpeta = carpetaDe(c.chart);
      var meta = paths.map(norm).find(function (q) {
        var b = nombreBase(q).toLowerCase();
        if (carpetaDe(q) !== carpeta) return false;
        return b === "metadata.json" || b === "song-metadata.json" || /-metadata\.json$/.test(b);
      }) || "";
      c.metadata = meta;
    });
    return { canciones: canciones, stages: stages, personajes: personajes, camaras: camaras, shaders: shaders };
  }

  function buscarAudio(paths, cancion, clase) {
    var nom = String(cancion.nombre || "").toLowerCase();
    var candidatos = paths.map(norm).filter(function (p) {
      return /\.(ogg|mp3|wav|m4a|opus)$/i.test(p);
    });
    function enCarpeta(p) {
      var low = p.toLowerCase();
      return low.indexOf("/" + nom + "/") >= 0 || low.indexOf(nom + "/") === 0 || carpetaDe(low).split("/").pop() === nom;
    }
    var pool = candidatos.filter(enCarpeta);
    if (!pool.length) pool = candidatos;
    var hallado = pool.find(function (p) {
      var b = nombreBase(p).toLowerCase();
      if (clase === "inst") return /^inst\./.test(b) || b.indexOf("inst") === 0;
      if (clase === "player") return b.indexOf("voices") === 0 && b.indexOf("opponent") < 0;
      if (clase === "opponent") return b.indexOf("voices") === 0 && (b.indexOf("opponent") >= 0 || b.indexOf("dad") >= 0);
      return false;
    });
    return hallado || "";
  }

  /* ---------- lectura zip / carpeta ---------- */
  function leerZip(file, progreso) {
    if (!window.JSZip) return Promise.reject(new Error("JSZip no está disponible"));
    return JSZip.loadAsync(file).then(function (zip) {
      var entradas = [];
      zip.forEach(function (rel, entry) {
        if (!entry.dir) entradas.push({ path: norm(rel), entry: entry });
      });
      var out = [];
      var i = 0;
      function paso() {
        if (i >= entradas.length) return Promise.resolve(out);
        var e = entradas[i++];
        return e.entry.async("blob").then(function (blob) {
          out.push({ path: e.path, blob: blob });
          if (progreso) progreso(i, entradas.length);
          return paso();
        });
      }
      return paso();
    });
  }

  function leerListaArchivos(fileList) {
    var out = [];
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      var path = norm(f.webkitRelativePath || f.name);
      out.push({ path: path, blob: f });
    }
    return out;
  }

  function leerEntrada(entry, prefix, out) {
    return new Promise(function (ok, bad) {
      if (entry.isFile) {
        entry.file(function (file) {
          out.push({ path: norm(prefix + entry.name), blob: file });
          ok();
        }, bad);
      } else if (entry.isDirectory) {
        var reader = entry.createReader();
        var todos = [];
        (function leerLote() {
          reader.readEntries(function (lote) {
            if (!lote.length) {
              var cadena = Promise.resolve();
              todos.forEach(function (hijo) {
                cadena = cadena.then(function () { return leerEntrada(hijo, prefix + entry.name + "/", out); });
              });
              cadena.then(ok, bad);
            } else {
              todos = todos.concat(Array.prototype.slice.call(lote));
              leerLote();
            }
          }, bad);
        })();
      } else ok();
    });
  }

  function archivosDeDrop(dt) {
    var items = dt && dt.items;
    if (items && items.length && items[0].webkitGetAsEntry) {
      var entries = [];
      for (var i = 0; i < items.length; i++) {
        var en = items[i].webkitGetAsEntry();
        if (en) entries.push(en);
      }
      if (entries.length === 1 && entries[0].isFile && /\.zip$/i.test(entries[0].name)) {
        return new Promise(function (ok, bad) { entries[0].file(ok, bad); }).then(function (f) {
          return { nombre: f.name.replace(/\.zip$/i, ""), zip: f };
        });
      }
      var out = [];
      var cadena = Promise.resolve();
      entries.forEach(function (en) {
        cadena = cadena.then(function () { return leerEntrada(en, "", out); });
      });
      return cadena.then(function () {
        var nombre = entries[0] && entries[0].isDirectory ? entries[0].name : (out[0] ? nombreBase(carpetaDe(out[0].path) || out[0].path) : "Mod");
        return { nombre: nombre || "Mod", archivos: out };
      });
    }
    var files = dt && dt.files;
    if (files && files.length === 1 && /\.zip$/i.test(files[0].name)) {
      return Promise.resolve({ nombre: files[0].name.replace(/\.zip$/i, ""), zip: files[0] });
    }
    return Promise.resolve({ nombre: "Mod", archivos: leerListaArchivos(files || []) });
  }

  /* ---------- Móvil: rutas de carpeta y alternativa por archivos/.zip ---------- */
  function esMovilImportacion() {
    var ua = navigator.userAgent || "";
    return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }

  function movilPermiteCarpetas() {
    if (window.GCDAndroid && typeof window.GCDAndroid.pickFolder === "function") return true;
    if (!("webkitdirectory" in document.createElement("input"))) return false;
    var ua = navigator.userAgent || "";
    if (!/Android/i.test(ua)) return false;
    var ff = ua.match(/Firefox\/(\d+)/i);
    if (ff) return Number(ff[1]) >= 142;
    var ch = ua.match(/Chrome\/(\d+)/i);
    return !!ch && Number(ch[1]) >= 132;
  }

  function normalizarRutaAndroid(path) {
    var p = String(path || "").replace(/\\/g, "/");
    function dec(v) { try { return decodeURIComponent(v); } catch (e) { return v; } }
    if (/\/document\//i.test(p) && /%3a|%2f/i.test(p)) {
      var partes = p.split(/\/document\//i);
      var raiz = dec(partes[0].split("/").pop()).split(":");
      var raizPath = raiz.length > 1 ? raiz.slice(1).join(":") : raiz[0];
      var archivo = dec(partes[partes.length - 1]);
      var ci = archivo.indexOf(":");
      if (ci >= 0) archivo = archivo.slice(ci + 1);
      var nombreRaiz = raizPath.replace(/\/+$/, "").split("/").pop();
      if (raizPath && archivo.indexOf(raizPath.replace(/\/+$/, "") + "/") === 0)
        return norm(nombreRaiz + "/" + archivo.slice(raizPath.replace(/\/+$/, "").length + 1));
      return norm(archivo);
    }
    if (/^\/?(storage\/emulated\/\d+|storage\/[A-Z0-9-]+|sdcard)\//i.test(p)) {
      var segs = p.replace(/^\/+/, "").split("/");
      for (var i = 1; i < segs.length; i++) {
        if (/^(data|gameplay|_merge|_append|_prepend|_replace)$/i.test(segs[i])) {
          return segs.slice(Math.max(0, i - 1), segs.length).join("/");
        }
      }
    }
    return norm(p);
  }

  function sonArchivosPlanos(paths) {
    return !!paths && paths.length > 0 &&
      paths.every(function (p) { return norm(p).indexOf("/") < 0; }) &&
      paths.some(function (p) { return /\.json$/i.test(p); });
  }

  function necesitaRepararRutas(paths) {
    return esMovilImportacion() && !!paths && (sonArchivosPlanos(paths) ||
      paths.some(function (p) { return normalizarRutaAndroid(p) !== norm(p); }));
  }

  async function reconstruirRutasMovil(archivos) {
    var paths = archivos.map(function (a) { return normalizarRutaAndroid(a.path); });
    if (!sonArchivosPlanos(paths)) {
      return archivos.map(function (a, i) { return { path: paths[i], blob: a.blob }; });
    }
    var destinos = paths.slice();
    var canciones = [];
    function agregar(id) {
      if (canciones.indexOf(id) < 0) canciones.push(id);
      return id;
    }
    var generica = "";
    var jsons = [];
    for (var i = 0; i < paths.length; i++) {
      jsons[i] = null;
      if (!/\.json$/i.test(paths[i])) continue;
      try { jsons[i] = JSON.parse((await blobTexto(archivos[i].blob)).replace(/^\uFEFF/, "")); } catch (e) {}
    }
    for (var g = 0; g < jsons.length; g++) {
      if (/^(chart|song-chart|metadata|song-metadata)\.json$/i.test(paths[g]) && jsons[g]) {
        var gj = jsons[g];
        var gn = gj.songName || (gj.song && typeof gj.song === "object" && gj.song.song) || (typeof gj.song === "string" ? gj.song : "");
        if (gn) { generica = String(gn).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); break; }
      }
    }
    for (var n = 0; n < paths.length; n++) {
      var nombre = paths[n], low = nombre.toLowerCase(), j = jsons[n];
      if (j && typeof j === "object") {
        var sm = nombre.match(/^(.+)-(chart|metadata)(?:-([a-z0-9_-]+))?\.json$/i);
        if (sm && (chartValido(j) || metadataValida(j) || Array.isArray(j))) {
          var sid = sm[1];
          destinos[n] = "data/songs/" + agregar(sid) + "/" + nombre;
        } else if (/^(chart|song-chart|metadata|song-metadata)\.json$/i.test(nombre) && (chartValido(j) || metadataValida(j))) {
          sid = agregar(generica || "chart");
          destinos[n] = "data/songs/" + sid + "/" + nombre;
        } else if (Array.isArray(j.props) || (j.characters && typeof j.characters === "object" && !Array.isArray(j.characters))) {
          destinos[n] = "data/stages/" + nombre;
        } else if (j.assetPath && Array.isArray(j.animations)) {
          destinos[n] = "data/characters/" + nombre;
        } else if (chartValido(j)) {
          sid = agregar(nombre.replace(/\.json$/i, "").replace(/-(easy|normal|hard|erect|nightmare)$/i, ""));
          destinos[n] = "songs/" + sid + "/" + nombre;
        }
      }
    }
    var soloUna = canciones.length === 1 ? canciones[0] : "";
    for (var a = 0; a < paths.length; a++) {
      if (destinos[a] !== paths[a]) continue;
      var f = paths[a], fl = f.toLowerCase();
      if (/\.(ogg|mp3|wav|m4a|opus)$/i.test(f)) {
        var audioId = "";
        canciones.some(function (id) {
          var prefix = id.toLowerCase();
          if (fl.indexOf(prefix + "-") === 0 && /^(inst|voices)/i.test(f.slice(id.length + 1))) { audioId = id; return true; }
          return false;
        });
        var audioNombre = f;
        if (audioId) audioNombre = f.slice(audioId.length + 1);
        else if (soloUna && /^(inst|voices)(?:[-_.]|$)/i.test(f)) audioId = soloUna;
        if (audioId) destinos[a] = "songs/" + audioId + "/" + audioNombre;
      } else if (/\.(png|jpg|jpeg|webp|astc|xml|txt)$/i.test(f) && !/^(readme|leeme|license)/i.test(f)) {
        destinos[a] = "images/" + f;
      } else if (/\.(frag|vert|glsl|fs|vs)$/i.test(f)) {
        destinos[a] = "shaders/" + f;
      } else if (/\.(hxc|hx|hscript)$/i.test(f)) {
        destinos[a] = "data/events/" + f;
      }
    }
    return archivos.map(function (item, k) { return { path: destinos[k], blob: item.blob }; });
  }

  async function repararModMovil(mod) {
    if (!mod || !necesitaRepararRutas(mod.paths)) return mod;
    var originales = [];
    for (var i = 0; i < mod.paths.length; i++) {
      var b = await leerArchivo(mod.id, mod.paths[i]);
      if (!b) return mod;
      originales.push({ path: mod.paths[i], blob: b });
    }
    var nuevos = await reconstruirRutasMovil(originales);
    var paths = nuevos.map(function (a) { return a.path; });
    var idx = indexar(paths);
    var actualizado = Object.assign({}, mod, {
      paths: paths, archivos: paths.length, canciones: idx.canciones,
      stages: idx.stages, personajes: idx.personajes, version: detectarVersionMod(paths)
    });
    var db = await abrirDB();
    var tx = db.transaction(["mods", "files"], "readwrite");
    var fin = txDone(tx);
    var st = tx.objectStore("files");
    nuevos.forEach(function (a) { st.put(a.blob, mod.id + "/" + a.path); });
    var nuevosPaths = new Set(paths);
    originales.forEach(function (a) {
      if (!nuevosPaths.has(a.path)) st.delete(mod.id + "/" + a.path);
    });
    tx.objectStore("mods").put(actualizado);
    await fin;
    delete hxcAnalizadosMod[mod.id];
    return actualizado;
  }

  /* ---------- UI ---------- */
  var vista = null;
  var inputZip = null;
  var inputDir = null;
  var inputDirMovil = null;

  function asegurarVista() {
    if (vista) return vista;
    vista = document.createElement("div");
    vista.id = "gcd-rw-vista";
    vista.className = "gcd-rw-vista";
    vista.hidden = true;
    vista.setAttribute("data-no-i18n", "");
    document.body.appendChild(vista);

    inputZip = document.createElement("input");
    inputZip.type = "file";
    inputZip.accept = ".zip,application/zip";
    inputZip.hidden = true;
    inputDir = document.createElement("input");
    inputDir.type = "file";
    inputDir.multiple = true;
    inputDir.setAttribute("webkitdirectory", "");
    inputDir.setAttribute("directory", "");
    inputDir.hidden = true;
    if (esMovilImportacion()) {
      inputZip.accept = "";
      inputDirMovil = document.createElement("input");
      inputDirMovil.type = "file";
      inputDirMovil.multiple = true;
      inputDirMovil.hidden = true;
      document.body.appendChild(inputDirMovil);
      inputDirMovil.addEventListener("change", function () { recibirCarpeta(inputDirMovil); });
    }
    document.body.appendChild(inputZip);
    document.body.appendChild(inputDir);

    function recibirCarpeta(input) {
      var lista = Array.prototype.slice.call(input.files || []);
      input.value = "";
      if (!lista.length) return;
      if (esMovilImportacion() && lista.length === 1 &&
          (/\.zip$/i.test(lista[0].name) || /^(application\/(zip|x-zip-compressed|x-zip))$/i.test(lista[0].type || ""))) {
        importarZip(lista[0], lista[0].name.replace(/\.zip$/i, ""));
        return;
      }
      var archivos = leerListaArchivos(lista);
      var nombre = "Mod";
      var rel = lista[0].webkitRelativePath || "";
      if (esMovilImportacion()) {
        archivos = lista.map(function (f) { return { path: normalizarRutaAndroid(f.webkitRelativePath || f.name), blob: f }; });
        rel = archivos[0].path;
      }
      if (rel.indexOf("/") > 0) nombre = rel.split("/")[0];
      else if (esMovilImportacion()) {
        var cancion = lista.map(function (f) { return f.name.match(/^(.+)-(chart|metadata)(?:-[a-z0-9_-]+)?\.json$/i); }).find(Boolean);
        if (cancion) nombre = cancion[1];
      }
      importarArchivos(archivos, nombre);
    }

    inputZip.addEventListener("change", function () {
      var f = inputZip.files && inputZip.files[0];
      inputZip.value = "";
      if (f) importarZip(f, f.name.replace(/\.zip$/i, ""));
    });
    inputDir.addEventListener("change", function () { recibirCarpeta(inputDir); });
    return vista;
  }

  function limpiarNuevoProyecto() {
    if (vista && vista.classList.contains("gcd-yp")) {
      if (window.MenuReworkGCD && window.MenuReworkGCD.desmontarFondoTusProyectos) window.MenuReworkGCD.desmontarFondoTusProyectos();
      vista.classList.remove("gcd-yp");
    }
    if (!vista || !vista.classList.contains("gcd-np")) return;
    if (window.MenuReworkGCD && window.MenuReworkGCD.desmontarNuevoProyecto) window.MenuReworkGCD.desmontarNuevoProyecto();
    vista.classList.remove("gcd-np");
    vista.removeAttribute("aria-label");
  }

  function mostrarVista(html) {
    var el = asegurarVista();
    limpiarNuevoProyecto();
    el.innerHTML = html;
    el.hidden = false;
    document.body.classList.add("gcd-rw-vista-abierta");
  }

  function cerrarVista() {
    if (!vista) return;
    limpiarNuevoProyecto();
    vista.hidden = true;
    vista.innerHTML = "";
    document.body.classList.remove("gcd-rw-vista-abierta");
    mostrarMenuNuevo();
  }

  function mostrarMenuNuevo() {
    var main = document.getElementById("main-menu");
    if (!main) return;
    var yaMenu = !main.classList.contains("hidden")
      && main.classList.contains("gcd-screen-menu")
      && !main.classList.contains("gcd-screen-section")
      && !document.body.classList.contains("gcd-screen-section");
    if (yaMenu) return;
    main.classList.remove("hidden");
    if (window.GCDMenuShell && typeof window.GCDMenuShell.mostrarMenu === "function") {
      window.GCDMenuShell.mostrarMenu();
    }
    document.body.classList.remove("gcd-screen-section");
    main.classList.remove("gcd-screen-section");
    main.classList.add("gcd-screen-menu");
  }

  function cabecera(titulo) {
    return '<div class="gcd-rw-vista-head">' +
      '<button type="button" class="gcd-rw-vista-back" data-rw="menu">Menú</button>' +
      '<h2>' + titulo + '</h2>' +
      '</div>';
  }

  function abrirNuevo() {
    var lang = typeof window.gcdIdioma === "function" ? window.gcdIdioma() : "es";
    var t = lang === "en" ? ["Choose .zip", "Choose folder"] :
      lang === "pt-BR" ? ["Escolher .zip", "Escolher pasta"] : ["Elegir .zip", "Elegir carpeta"];
    mostrarVista(
      '<div class="gcd-np-panel" id="gcd-rw-drop">' +
        '<div class="gcd-rw-drop-acc gcd-np-acc" hidden>' +
          '<button type="button" data-rw="zip">' + t[0] + '</button>' +
          '<button type="button" data-rw="carpeta">' + t[1] + '</button>' +
        '</div>' +
      '</div>'
    );
    var drop = document.getElementById("gcd-rw-drop");
    vista.classList.add("gcd-np");
    vista.setAttribute("aria-label", "New Project");
    var choices = drop.querySelector(".gcd-np-acc");
    var mostrarMas = function (si) {
      choices.hidden = si;
      var mas = drop.querySelector(".gcd-np-mas");
      if (mas) mas.classList.toggle("gcd-np-oculto", !si);
    };
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("sobre"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("sobre"); });
    drop.addEventListener("drop", function (e) {
      e.preventDefault();
      drop.classList.remove("sobre");
      archivosDeDrop(e.dataTransfer).then(function (res) {
        if (res.zip) importarZip(res.zip, res.nombre);
        else importarArchivos(res.archivos || [], res.nombre);
      }).catch(function (err) {
        alert("No se pudo leer lo que soltaste: " + (err && err.message ? err.message : err));
      });
    });
    vista.onclick = function (e) {
      var b = e.target.closest("[data-rw]");
      if (!b) {
        if (!choices.hidden && drop.contains(e.target)) mostrarMas(true);
        return;
      }
      var a = b.getAttribute("data-rw");
      if (a === "zip") inputZip.click();
      if (a === "carpeta") {
        if (inputDirMovil && !movilPermiteCarpetas()) inputDirMovil.click();
        else inputDir.click();
      }
    };
    if (window.MenuReworkGCD && window.MenuReworkGCD.montarNuevoProyecto) {
      window.MenuReworkGCD.montarNuevoProyecto(vista, drop, {
        volver: cerrarVista,
        agregar: function () { mostrarMas(false); }
      });
    }
  }

  function pantallaCarga(texto, pct) {
    mostrarVista(
      cabecera("Cargando mod") +
      '<div class="gcd-rw-carga">' +
        '<div class="gcd-rw-carga-txt" id="gcd-rw-carga-txt">' + texto + '</div>' +
        '<div class="gcd-rw-carga-barra"><span id="gcd-rw-carga-fill" style="transform:scaleX(' + (pct || 0) + ')"></span></div>' +
      '</div>'
    );
    vista.onclick = function (e) {
      var b = e.target.closest("[data-rw]");
      if (b && b.getAttribute("data-rw") === "menu") cerrarVista();
    };
  }

  function actualizarCarga(texto, pct) {
    var t = document.getElementById("gcd-rw-carga-txt");
    var f = document.getElementById("gcd-rw-carga-fill");
    if (t) t.textContent = texto;
    if (f) f.style.transform = "scaleX(" + Math.max(0, Math.min(1, pct || 0)) + ")";
  }

  function importarZip(file, nombre) {
    pantallaCarga("Leyendo .zip…", 0.02);
    leerZip(file, function (i, n) {
      actualizarCarga("Leyendo .zip… " + i + "/" + n, 0.05 + 0.55 * (i / Math.max(1, n)));
    }).then(function (archivos) {
      return guardarImportacion(archivos, nombre || "Mod");
    }).catch(function (err) {
      alert("No se pudo leer el .zip: " + (err && err.message ? err.message : err));
      abrirNuevo();
    });
  }

  function importarArchivos(archivos, nombre) {
    pantallaCarga("Leyendo carpeta…", 0.08);
    var preparacion = Promise.resolve(archivos);
    if (esMovilImportacion()) {
      preparacion = (async function () {
        var lista = (archivos || []).filter(function (a) { return a && a.path && a.blob; });
        return await reconstruirRutasMovil(lista);
      })();
    }
    return preparacion.then(function (lista) {
      return guardarImportacion(lista, nombre || "Mod");
    }).catch(function (err) {
      alert("No se pudo guardar el mod: " + (err && err.message ? err.message : err));
      abrirNuevo();
    });
  }

  function guardarImportacion(archivos, nombre) {
    archivos = (archivos || []).filter(function (a) { return a && a.path && a.blob; });
    if (!archivos.length) {
      alert("No se encontraron archivos en el mod.");
      abrirNuevo();
      return Promise.resolve();
    }
    actualizarCarga("Indexando archivos…", 0.66);
    var paths = archivos.map(function (a) { return a.path; });
    var idx = indexar(paths);
    var meta = {
      id: "mod_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      nombre: nombre || "Mod",
      fecha: Date.now(),
      archivos: archivos.length,
      canciones: idx.canciones,
      stages: idx.stages,
      personajes: idx.personajes,
      archivados: [],
      paths: paths,
      version: detectarVersionMod(paths)
    };
    actualizarCarga("Guardando en Your Projects…", 0.72);
    return guardarMod(meta, archivos, function (i, n) {
      actualizarCarga("Guardando… " + i + "/" + n, 0.72 + 0.26 * (i / Math.max(1, n)));
    }).then(function () {
      actualizarCarga("Listo", 1);
      return abrirTusProyectos();
    });
  }

  function fechaTxt(ts) {
    try { return new Date(ts).toLocaleString(); } catch (e) { return ""; }
  }

  function abrirTusProyectos() {
    return listarMods().then(function (lista) {
      var cuerpo;
      if (!lista.length) {
        cuerpo = '<p class="gcd-rw-vacio">Todavía no hay mods guardados. Usa New Project para insertar un .zip o una carpeta.</p>';
      } else {
        cuerpo = '<div class="gcd-rw-mods">' + lista.map(function (m) {
          var nCanc = (m.canciones && m.canciones.length) || 0;
          return '<article class="gcd-rw-mod" data-id="' + m.id + '">' +
            '<div class="gcd-rw-mod-info">' +
              '<strong>' + escapar(m.nombre || "Mod") + ' · ' + escapar(detectarVersionMod(m.paths || [])) + '</strong>' +
              '<span>' + nCanc + ' canción' + (nCanc === 1 ? "" : "es") + ' · ' + (m.archivos || 0) + ' archivos · ' + escapar(fechaTxt(m.fecha)) + '</span>' +
            '</div>' +
            '<div class="gcd-rw-mod-acc">' +
              '<button type="button" data-rw="abrir" data-id="' + m.id + '">Abrir</button>' +
              '<button type="button" data-rw="borrar" data-id="' + m.id + '">Eliminar</button>' +
            '</div>' +
          '</article>';
        }).join("") + '</div>';
      }
      mostrarVista(cabecera("Your Projects") + cuerpo);
      vista.classList.add("gcd-yp");
      if (window.MenuReworkGCD && window.MenuReworkGCD.montarFondoTusProyectos) window.MenuReworkGCD.montarFondoTusProyectos(vista);
      vista.onclick = function (e) {
        var b = e.target.closest("[data-rw]");
        if (!b) return;
        var a = b.getAttribute("data-rw");
        var id = b.getAttribute("data-id");
        if (a === "menu") cerrarVista();
        if (a === "abrir") abrirMod(id);
        if (a === "borrar") {
          if (!confirm("¿Eliminar este mod guardado?")) return;
          borrarMod(id).then(function () {
            if (modActivoId() === id) asignarMod(null);
            abrirTusProyectos();
          });
        }
      };
    });
  }

  function escapar(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function modActivoId() {
    try { return localStorage.getItem(ACTIVO_KEY) || ""; } catch (e) { return ""; }
  }

  function asignarMod(id) {
    try {
      if (id) localStorage.setItem(ACTIVO_KEY, id);
      else localStorage.removeItem(ACTIVO_KEY);
    } catch (e) {}
    window.GCDModActivo = id ? { id: id } : null;
  }

  function blobTexto(blob) {
    if (!blob) return Promise.resolve("");
    if (blob.text) return blob.text();
    return new Promise(function (ok, bad) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result || "")); };
      r.onerror = function () { bad(r.error); };
      r.readAsText(blob);
    });
  }

  function marcarRutaArchivo(file, ruta) {
    if (!file || !ruta) return file;
    var r = norm(ruta);
    try { file._gcdRuta = r; } catch (e) {}
    try { Object.defineProperty(file, "webkitRelativePath", { value: r, configurable: true }); } catch (e) { try { file.webkitRelativePath = r; } catch (e2) {} }
    return file;
  }

  function archivoDesdeBlob(blob, nombre) {
    if (!blob) return null;
    var file;
    try { file = new File([blob], nombre || "audio.ogg", { type: blob.type || "audio/ogg" }); }
    catch (e) { blob.name = nombre || "audio.ogg"; file = blob; }
    if (nombre && String(nombre).indexOf("/") >= 0) marcarRutaArchivo(file, nombre);
    return file;
  }


  async function esZipBlob(blob) {
    if (!blob) return false;
    try {
      var buf = await blob.slice(0, 4).arrayBuffer();
      var b = new Uint8Array(buf);
      return b[0] === 0x50 && b[1] === 0x4b;
    } catch (e) { return false; }
  }

  async function jsonSeguro(blob) {
    if (!blob) return null;
    if (await esZipBlob(blob)) return null;
    try { return JSON.parse(await blobTexto(blob)); } catch (e) { return null; }
  }


  async function abrirFnfcBlob(blob, nombre) {
    if (!blob || typeof JSZip === "undefined") return false;
    try {
      var zip = await JSZip.loadAsync(blob);
      var anidado = null;
      zip.forEach(function (rel, entry) {
        if (!entry.dir && !anidado && /\.(fnfc|zip)$/i.test(rel)) anidado = entry;
      });
      var tieneJson = false;
      zip.forEach(function (rel, entry) {
        if (!entry.dir && /\.json$/i.test(rel)) tieneJson = true;
      });
      if (anidado && !tieneJson) return abrirFnfcBlob(await anidado.async("blob"), nombre);
      var file = archivoDesdeBlob(blob, (nombre || "cancion") + ".fnfc");
      cerrarEditores("chart");
      if (typeof procesarArchivoFNFC === "function") {
        await procesarArchivoFNFC({ files: [file], value: "" });
        return true;
      }
    } catch (e) { console.warn(e); }
    return false;
  }


  function conservarMetadataModGCD(metaJson, songId) {
    var c = typeof currentChartData !== "undefined" ? currentChartData : null;
    if (!c) return;
    if (songId) c.songIdMod = String(songId);
    var pd = metaJson && metaJson.playData;
    if (!pd || typeof pd !== "object") return;
    if (typeof pd.noteStyle === "string" && pd.noteStyle) {
      c.noteStyle = pd.noteStyle;
      if (!c.metaExtra || typeof c.metaExtra !== "object") c.metaExtra = {};
      c.metaExtra.noteStyle = pd.noteStyle;
    }
    var ch = pd.characters && typeof pd.characters === "object" ? pd.characters : null;
    if (ch) {
      if (typeof ch.player === "string" && ch.player) c.player = ch.player;
      if (typeof ch.opponent === "string" && ch.opponent) c.opponent = ch.opponent;
      if (typeof ch.girlfriend === "string") c.girlfriend = ch.girlfriend;
      if (!c.metaExtra || typeof c.metaExtra !== "object") c.metaExtra = {};
      if (typeof ch.instrumental === "string") c.metaExtra.instrumental = ch.instrumental;
      if (Array.isArray(ch.playerVocals)) c.metaExtra.playerVocals = ch.playerVocals.map(String);
      if (Array.isArray(ch.opponentVocals)) c.metaExtra.opponentVocals = ch.opponentVocals.map(String);
    }
    if (typeof pd.stage === "string" && pd.stage) c.stage = pd.stage;
    if (typeof actualizarMetadataEnInterfaz === "function") actualizarMetadataEnInterfaz();
  }

  async function cargarCancion(mod, cancion) {
    await autoImportarHxcMod(mod);
    var blob = cancion.chart ? await leerArchivo(mod.id, cancion.chart) : null;
    if (blob && (cancion.tipo === "fnfc" || /\.(fnfc|zip)$/i.test(cancion.chart || "") || await esZipBlob(blob))) {
      var okFnfc = await abrirFnfcBlob(blob, cancion.nombre);
      if (okFnfc) reiniciarTiempoChartEditor();
      return okFnfc;
    }
    var songId = cancion.songId || cancion.nombre;
    var variacion = cancion.variacion || "";
    var preferP5 = esModPreview5(mod);
    var chartJson = blob ? await jsonSeguro(blob) : null;
    var metaJson = cancion.metadata ? await jsonSeguro(await leerArchivo(mod.id, cancion.metadata)) : null;
    var mergeMetaJson = cancion.mergeMeta ? await jsonSeguro(await leerArchivo(mod.id, cancion.mergeMeta)) : null;
    var mergeChartJson = cancion.mergeChart ? await jsonSeguro(await leerArchivo(mod.id, cancion.mergeChart)) : null;

    // Si falta chart/metadata base o hay _merge, descargar base desde GitHub FNF y fusionar
    if (!chartJson || !metaJson || mergeMetaJson || mergeChartJson || cancion.tipo === "vslice-merge") {
      var ghBase = await descargarCancionBaseGithub(songId, variacion, preferP5);
      if (ghBase) {
        if (!metaJson && ghBase.meta) metaJson = ghBase.meta;
        if (!chartJson && ghBase.chart) chartJson = ghBase.chart;
      }
      if (mergeMetaJson) metaJson = mergeJsonVSlice(metaJson || {}, mergeMetaJson);
      if (mergeChartJson) chartJson = mergeJsonVSlice(chartJson || {}, mergeChartJson);
    }

    if (!chartJson) return false;
    var data = JSON.parse(JSON.stringify(chartJson));
    if (metaJson && typeof metaJson === "object") {
      data.songName = data.songName || metaJson.songName || cancion.nombre;
      if (metaJson.timeChanges && metaJson.timeChanges[0] && metaJson.timeChanges[0].bpm) {
        data.bpm = metaJson.timeChanges[0].bpm;
        data.timeChanges = metaJson.timeChanges;
      } else if (metaJson.bpm) {
        data.bpm = metaJson.bpm;
      }
      if (metaJson.artist) data.author = metaJson.artist;
      if (metaJson.charter) data.charter = metaJson.charter;
      if (metaJson.playData && metaJson.playData.characters) {
        data.characters = metaJson.playData.characters;
        if (typeof metaJson.playData.characters.player === "string" && metaJson.playData.characters.player) data.player = metaJson.playData.characters.player;
        if (typeof metaJson.playData.characters.opponent === "string" && metaJson.playData.characters.opponent) data.opponent = metaJson.playData.characters.opponent;
        if (typeof metaJson.playData.characters.girlfriend === "string") data.girlfriend = metaJson.playData.characters.girlfriend;
      }
      if (metaJson.playData && metaJson.playData.stage) data.stage = metaJson.playData.stage;
    }
    if (!data.songName) data.songName = cancion.nombre;

    // Si es un chart V-Slice con notes por dificultad ({ easy, normal, hard }), preparar todas las dificultades
    if (data.notes && typeof data.notes === "object" && !Array.isArray(data.notes) && typeof convertirChartExterno === "function") {
      var difsObj = {};
      var difNombres = Object.keys(data.notes);
      var offsetInstMs = parseFloat(metaJson && metaJson.offsets && metaJson.offsets.instrumental) || 0;
      difNombres.forEach(function (dn) {
        var conv = convertirChartExterno({
          songName: data.songName,
          bpm: data.bpm || 100,
          author: data.author || "",
          charter: data.charter || "",
          timeChanges: data.timeChanges,
          notes: data.notes[dn],
          events: (data.events && !Array.isArray(data.events) ? data.events[dn] : data.events) || [],
          difficultyName: dn,
          importOffsetMs: offsetInstMs,
          scrollSpeed: (data.scrollSpeed && typeof data.scrollSpeed === "object" ? data.scrollSpeed[dn] : data.scrollSpeed) || 1
        });
        if (conv) difsObj[dn] = { notes: conv.notes, events: conv.events };
      });
      if (Object.keys(difsObj).length) {
        var defDif = difsObj.normal ? "normal" : (difsObj.hard ? "hard" : Object.keys(difsObj)[0]);
        data.difficulties = difsObj;
        data.activeDifficulty = defDif;
        data.notes = data.notes[defDif];
      }
    }

    if (typeof window.abrirChartEnEditor !== "function" || !window.abrirChartEnEditor(data, true)) return false;
    // rework-36: conservar id de carpeta, noteStyle, personajes (gf vacia) y vocals del metadata original.
    try { conservarMetadataModGCD(metaJson, songId); } catch (e) { console.warn("[ModsRework] metadata", e); }

    var paths = mod.paths || [];
    var audioPuesto = { inst: false, player: false, opponent: false };
    async function ponerAudio(clase, setter) {
      var p = buscarAudio(paths, cancion, clase);
      if (!p) return;
      var b = await leerArchivo(mod.id, p);
      if (!b) return;
      audioPuesto[clase] = true;
      setter(archivoDesdeBlob(b, nombreBase(p)));
    }
    try {
      if (typeof limpiarAudiosExistentes === "function") limpiarAudiosExistentes();
      await ponerAudio("inst", function (f) {
        fileRawInst = f;
        if (typeof crearElementoAudio === "function") audioInst = crearElementoAudio(f);
      });
      await ponerAudio("player", function (f) {
        fileRawV1 = f;
        if (typeof crearElementoAudio === "function") audioVoice1 = crearElementoAudio(f);
      });
      await ponerAudio("opponent", function (f) {
        fileRawV2 = f;
        if (typeof crearElementoAudio === "function") audioVoice2 = crearElementoAudio(f);
      });
      if (!audioPuesto.inst || !audioPuesto.player || !audioPuesto.opponent) {
        var ghAud = await descargarAudioCancionGithub(songId, variacion, metaJson, preferP5);
        if (!audioPuesto.inst && ghAud.inst) {
          fileRawInst = ghAud.inst;
          if (typeof crearElementoAudio === "function") audioInst = crearElementoAudio(ghAud.inst);
        }
        if (!audioPuesto.player && ghAud.player) {
          fileRawV1 = ghAud.player;
          if (typeof crearElementoAudio === "function") audioVoice1 = crearElementoAudio(ghAud.player);
        }
        if (!audioPuesto.opponent && ghAud.opponent) {
          fileRawV2 = ghAud.opponent;
          if (typeof crearElementoAudio === "function") audioVoice2 = crearElementoAudio(ghAud.opponent);
        }
      }
      if (typeof decodeAudioFile === "function") {
        if (fileRawInst) buffers.inst = await decodeAudioFile(fileRawInst);
        if (fileRawV1) buffers.v1 = await decodeAudioFile(fileRawV1);
        if (fileRawV2) buffers.v2 = await decodeAudioFile(fileRawV2);
      }
      if (typeof reconstruirCacheWaveforms === "function") reconstruirCacheWaveforms();
      if (typeof actualizarWaveforms === "function") setTimeout(function () { actualizarWaveforms(null, true); }, 160);
    } catch (e) {
      console.warn("[ModsRework] audio", e);
    }
    reiniciarTiempoChartEditor();
    return true;
  }

  var abriendoModMovil = false;
  async function abrirMod(id) {
    if (esMovilImportacion()) {
      if (abriendoModMovil) return;
      abriendoModMovil = true;
      try {
        var guardado = await leerMod(id);
        if (guardado) await repararModMovil(guardado);
      } catch (e) {
        console.warn("[ModsRework] carpeta móvil", e);
        alert("No se pudo abrir la carpeta: " + (e && e.message ? e.message : e));
        abriendoModMovil = false;
        return;
      }
      try { return await cargarModAbierto(id); }
      catch (e) {
        console.warn("[ModsRework] abrir móvil", e);
        alert("No se pudo abrir la carpeta: " + (e && e.message ? e.message : e));
        return abrirTusProyectos();
      } finally {
        abriendoModMovil = false;
      }
    }
    return cargarModAbierto(id);
  }

  async function cargarModAbierto(id) {
    var mod = await leerMod(id);
    if (!mod) return;
    asignarMod(id);
    window.GCDModActivo = mod;
    if (vista) { limpiarNuevoProyecto(); vista.hidden = true; document.body.classList.remove("gcd-rw-vista-abierta"); }
    await autoImportarHxcMod(mod);
    var idxAbrir = await indiceValidado(mod);
    var cancion = idxAbrir.canciones && idxAbrir.canciones[0];
    var cargada = false;
    if (cancion) {
      try { cargada = await cargarCancionCompleta(mod, cancion); } catch (e) { console.warn(e); }
    }
    if (!cargada && typeof inicializarWorkspace === "function") inicializarWorkspace();
    if (esMovilImportacion() && cargada && editorActual() !== "chart" && typeof inicializarWorkspace === "function") {
      cerrarEditores("chart");
      inicializarWorkspace();
    }
    actualizarBarra();
  }

  /* ---------- barra inferior ---------- */
  var barra = null;

  function editorActual() {
    var ws = document.getElementById("editor-workspace");
    if (ws && ws.classList.contains("active")) return "chart";
    if (document.body.classList.contains("stage-editor-abierto")) return "stage";
    if (document.body.classList.contains("anim-editor-abierto")) return "anim";
    if (document.body.classList.contains("ce-abierto")) return "cam";
    if (document.body.classList.contains("shd-abierto")) return "shd";
    var cam = document.getElementById("cam-editor");
    if (cam && !cam.hidden && cam.offsetParent !== null) return "cam";
    var shd = document.getElementById("shd-editor");
    if (shd && !shd.hidden && shd.offsetParent !== null) return "shd";
    return "";
  }

  function asegurarBarra() {
    if (barra) return barra;
    barra = document.createElement("div");
    barra.id = "gcd-rw-barra";
    barra.className = "gcd-rw-barra";
    barra.hidden = true;
    barra.setAttribute("data-no-i18n", "");
    barra.innerHTML =
      '<button type="button" data-ed="menu" title="Menú">Menú</button>' +
      '<button type="button" data-ed="chart">Chart Editor</button>' +
      '<button type="button" data-ed="stage">Stage Editor</button>' +
      '<button type="button" data-ed="anim">Animation Editor</button>' +
      '<button type="button" data-ed="cam">Camera Editor</button>' +
      '<button type="button" data-ed="shd">Shader Editor</button>' +
      '<button type="button" data-ed="selmod">Seleccionar modificación</button>' +
      '<button type="button" data-ed="archivar">Archivar</button>' +
      '<button type="button" data-ed="ocultar" title="Ocultar barra">Ocultar</button>';
    document.body.appendChild(barra);
    barra.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ed]");
      if (!b) return;
      var a = b.getAttribute("data-ed");
      if (a === "menu") volverAlMenu();
      else if (a === "archivar") archivarActual();
      else if (a === "selmod") abrirSeleccionarModificacion();
      else if (a === "ocultar") ocultarBarra(true);
      else cambiarEditor(a);
    });
    return barra;
  }

  function actualizarBarra() {
    var el = asegurarBarra();
    var ed = editorActual();
    var on = !!ed;
    el.hidden = !on || barraOculta;
    var tab = asegurarPestana();
    tab.hidden = !(on && barraOculta);
    document.body.classList.toggle("gcd-rw-con-barra", on && !barraOculta);
    if (!on) return;
    el.querySelectorAll("[data-ed]").forEach(function (b) {
      b.classList.toggle("activo", b.getAttribute("data-ed") === ed);
    });
  }

  function cerrarEditores(excepto) {
    if (excepto !== "chart") {
      var ws = document.getElementById("editor-workspace");
      if (ws && ws.classList.contains("active")) {
        ws.classList.remove("active");
        if (typeof limpiarAudiosExistentes === "function") {
          try { limpiarAudiosExistentes(); } catch (e) {}
        }
      }
    }
    if (excepto !== "stage" && document.body.classList.contains("stage-editor-abierto") && typeof salirStageEditor === "function") {
      try { salirStageEditor(); } catch (e) {}
    }
    if (excepto !== "anim" && document.body.classList.contains("anim-editor-abierto") && typeof aeSalir === "function") {
      try { aeSalir(); } catch (e) {}
    }
    if (excepto !== "cam" && typeof ceSalir === "function") {
      var cam = document.getElementById("cam-editor");
      if (document.body.classList.contains("ce-abierto") || (cam && !cam.hidden)) {
        try { ceSalir(true); } catch (e) {}
      }
    }
    if (excepto !== "shd" && typeof shdCerrar === "function") {
      var shd = document.getElementById("shd-editor");
      if (document.body.classList.contains("shd-abierto") || (shd && !shd.hidden)) {
        try { shdCerrar(); } catch (e) {}
      }
    }
  }

  function cambiarEditor(dest) {
    if (editorActual() === dest) return;
    omitirVolverChart = true;
    cerrarEditores(dest);
    setTimeout(function () { omitirVolverChart = false; }, 80);
    if (dest === "chart") {
      if (typeof inicializarWorkspace === "function") inicializarWorkspace();
    } else if (dest === "stage") {
      if (typeof crearStageNuevo === "function") crearStageNuevo();
      else if (typeof abrirModalNuevoStage === "function") abrirModalNuevoStage();
    } else if (dest === "anim") {
      if (typeof aeAbrir === "function") aeAbrir();
    } else if (dest === "cam") {
      var idCam = modActivoId();
      if (idCam) {
        leerMod(idCam).then(function (mod) {
          if (!mod) { if (typeof ceNuevo === "function") ceNuevo(); return; }
          indiceValidado(mod).then(function (idx) {
          var can = (idx.canciones || [])[0];
          if (can) cargarCancionEnCamaraCompleta(mod, can, null);
          else if (typeof ceNuevo === "function") ceNuevo();
          });
        }).catch(function () { if (typeof ceNuevo === "function") ceNuevo(); });
      } else if (typeof ceNuevo === "function") ceNuevo();
    } else if (dest === "shd") {
      if (typeof shdNuevo === "function") shdNuevo();
    }
    setTimeout(function () {
      mostrarMenuNuevoSiMenuVisible();
      actualizarBarra();
    }, 0);
  }

  function mostrarMenuNuevoSiMenuVisible() {
    var main = document.getElementById("main-menu");
    if (main && !main.classList.contains("hidden") && !editorActual()) mostrarMenuNuevo();
  }

  function volverAlMenu() {
    omitirVolverChart = true;
    cerrarEditores("");
    setTimeout(function () { omitirVolverChart = false; }, 80);
    var ws = document.getElementById("editor-workspace");
    if (ws) ws.classList.remove("active");
    if (vista) { limpiarNuevoProyecto(); vista.hidden = true; document.body.classList.remove("gcd-rw-vista-abierta"); }
    mostrarMenuNuevo();
    actualizarBarra();
  }

  function toast(msg) {
    if (typeof mostrarToastGCD === "function") mostrarToastGCD(msg);
    else {
      var t = document.createElement("div");
      t.className = "gcd-rw-toast";
      t.textContent = msg;
      document.body.appendChild(t);
      setTimeout(function () { t.remove(); }, 1600);
    }
  }

  async function archivarActual() {
    var id = modActivoId();
    if (!id) return;
    var mod = await leerMod(id);
    if (!mod) return;
    var ed = editorActual();
    var nombre = ed;
    var payload = null;
    try {
      if (ed === "chart" && typeof currentChartData !== "undefined" && currentChartData) {
        if (typeof sincronizarChartDesdeInterfaz === "function") sincronizarChartDesdeInterfaz();
        nombre = currentChartData.songName || "chart";
        payload = currentChartData;
      } else if (ed === "stage" && typeof stg !== "undefined" && stg && stg.stage) {
        nombre = (stg.stage.data && stg.stage.data.name) || "stage";
        payload = stg.stage.data;
      } else if (ed === "anim" && typeof ae !== "undefined" && ae) {
        nombre = "animacion";
        payload = { anim: ae.anim, sprite: ae.sprite, datos: ae.pj && ae.pj.datos };
      } else if (ed === "cam" && typeof ce !== "undefined" && ce) {
        nombre = ce.nombre || "camara";
        payload = { nombre: ce.nombre, eventos: ce.eventos || ce.events || null };
      } else if (ed === "shd" && typeof shd !== "undefined" && shd) {
        nombre = shd.nombre || "shader";
        payload = { nombre: shd.nombre };
      }
    } catch (e) {
      console.warn(e);
    }
    if (!payload) {
      toast("No hay nada para archivar en este editor.");
      return;
    }
    var path = "archivados/" + ed + "/" + String(nombre).replace(/[\\/:*?"<>|]+/g, "_") + ".json";
    await ponerArchivo(id, path, new Blob([JSON.stringify(payload)], { type: "application/json" }));
    mod.archivados = mod.archivados || [];
    mod.archivados = mod.archivados.filter(function (a) { return a.path !== path; });
    mod.archivados.push({ editor: ed, nombre: nombre, path: path, fecha: Date.now() });
    if (mod.paths && mod.paths.indexOf(path) < 0) mod.paths.push(path);
    await guardarMeta(mod);
    window.GCDModActivo = mod;
    toast("Archivado en el mod: " + nombre);
  }

  async function cargarStageMod(mod, st) {
    try {
      var blob = await leerArchivo(mod.id, st.path);
      var data = JSON.parse(await blobTexto(blob));
      cerrarEditores("stage");
      if (typeof abrirStageEditorCon === "function") {
        await abrirStageEditorCon({ id: "mod_" + st.nombre, data: data, files: {} });
      }
    } catch (e) {
      toast("No se pudo cargar el stage.");
    }
  }

  async function cargarArchivado(mod, a) {
    try {
      var blob = await leerArchivo(mod.id, a.path);
      var data = JSON.parse(await blobTexto(blob));
      if (a.editor === "chart") {
        cerrarEditores("chart");
        if (typeof abrirChartEnEditor === "function") abrirChartEnEditor(data, true);
      } else if (a.editor === "stage") {
        cerrarEditores("stage");
        if (typeof abrirStageEditorCon === "function") await abrirStageEditorCon({ id: "arch_" + Date.now(), data: data, files: {} });
      } else {
        cambiarEditor(a.editor === "anim" || a.editor === "cam" || a.editor === "shd" ? a.editor : "chart");
      }
    } catch (e) {
      toast("No se pudo cargar el archivado.");
    }
  }


  var barraOculta = false;
  var pestana = null;

  function asegurarPestana() {
    if (pestana) return pestana;
    pestana = document.createElement("button");
    pestana.type = "button";
    pestana.id = "gcd-rw-barra-tab";
    pestana.className = "gcd-rw-barra-tab";
    pestana.hidden = true;
    pestana.textContent = "▲";
    pestana.title = "Mostrar barra";
    pestana.setAttribute("aria-label", "Mostrar barra");
    pestana.addEventListener("click", function () { ocultarBarra(false); });
    document.body.appendChild(pestana);
    return pestana;
  }

  function ocultarBarra(ocultar) {
    barraOculta = !!ocultar;
    actualizarBarra();
  }

  function blobADataURL(blob) {
    return new Promise(function (ok, bad) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result || "")); };
      r.onerror = function () { bad(r.error); };
      r.readAsDataURL(blob);
    });
  }

  function archivoNombrado(blob, path) {
    return marcarRutaArchivo(archivoDesdeBlob(blob, nombreBase(path)), path);
  }

  async function archivosDelMod(mod) {
    var out = [];
    var paths = mod.paths || [];
    for (var i = 0; i < paths.length; i++) {
      var blob = await leerArchivo(mod.id, paths[i]);
      if (blob) out.push({ path: norm(paths[i]), blob: blob });
    }
    return out;
  }


  function chartValido(j) {
    if (!j || typeof j !== "object") return false;
    if (j.notes && (Array.isArray(j.notes) || typeof j.notes === "object")) return true;
    if (j.song && j.song.notes) return true;
    return false;
  }
  function metadataValida(j) {
    if (!j || typeof j !== "object") return false;
    return !!(j.songName || j.timeChanges || j.playData);
  }
  function stageValido(j) {
    if (!j || typeof j !== "object") return false;
    if (Array.isArray(j.props)) return true;
    var ch = j.characters;
    return !!(ch && typeof ch === "object" && (ch.bf || ch.dad || ch.gf));
  }
  function personajeValido(j) {
    if (!j || typeof j !== "object") return false;
    return Array.isArray(j.animations) && !!(j.assetPath || j.renderType || j.image);
  }
  function shaderJsonValido(j, texto) {
    var t = String(texto || "");
    if (/gl_FragColor|void\s+main|uniform\s+|precision\s+/.test(t)) return true;
    if (j && typeof j === "object" && (j.efecto || j.params || j.effect)) return true;
    return false;
  }

  async function indiceValidado(mod) {
    var idx = indiceDe(mod);
    var canciones = [];
    for (var i = 0; i < (idx.canciones || []).length; i++) {
      var c = idx.canciones[i];
      var low = String(c.chart || "").toLowerCase();
      if (rutaIgnorada(low)) continue;
      if (c.tipo === "fnfc" || /\.fnfc$/i.test(low)) {
        try {
          var zb = await leerArchivo(mod.id, c.chart);
          if (!zb || !(await esZipBlob(zb))) continue;
          var zip = await JSZip.loadAsync(zb);
          var ok = false;
          var nombres = [];
          zip.forEach(function (rel, entry) { if (!entry.dir) nombres.push(rel); });
          for (var n = 0; n < nombres.length && !ok; n++) {
            var b = nombreBase(nombres[n]).toLowerCase();
            if (/\.(fnfc|zip)$/.test(b)) { ok = true; break; }
            if (!/\.json$/.test(b)) continue;
            var txt = await zip.file(nombres[n]).async("string");
            var jj = null;
            try { jj = JSON.parse(txt); } catch (e) { jj = null; }
            if (b.indexOf("chart") >= 0 && chartValido(jj)) ok = true;
            if (b.indexOf("metadata") >= 0 && metadataValida(jj)) ok = true;
          }
          if (ok) canciones.push(c);
        } catch (e) {}
        continue;
      }
      if (c.tipo === "vslice-merge") {
        var mjM = c.mergeMeta ? await jsonSeguro(await leerArchivo(mod.id, c.mergeMeta)) : null;
        var cjM = c.mergeChart ? await jsonSeguro(await leerArchivo(mod.id, c.mergeChart)) : null;
        if ((mjM && typeof mjM === "object") || (cjM && typeof cjM === "object")) canciones.push(c);
        continue;
      }
      if (!/(^|\/)songs\//.test(low) && !/(^|\/)agregados\/chart\//.test(low)) continue;
      var chartJ = await jsonSeguro(await leerArchivo(mod.id, c.chart));
      var metaJ = c.metadata ? await jsonSeguro(await leerArchivo(mod.id, c.metadata)) : null;
      if (chartValido(chartJ) || metadataValida(metaJ) || metadataValida(chartJ)) canciones.push(c);
    }
    var stages = [];
    for (var s = 0; s < (idx.stages || []).length; s++) {
      var st = idx.stages[s];
      if (rutaIgnorada(String(st.path).toLowerCase())) continue;
      if (/\.fnfs$/i.test(st.path)) { stages.push(st); continue; }
      var sj = await jsonSeguro(await leerArchivo(mod.id, st.path));
      if (stageValido(sj)) stages.push(st);
    }
    var personajes = [];
    for (var p = 0; p < (idx.personajes || []).length; p++) {
      var pj = idx.personajes[p];
      var pl = String(pj.path).toLowerCase();
      if (rutaIgnorada(pl) || !esRutaPersonaje(pl)) continue;
      var basep = nombreBase(pl);
      if (basep === "animation.json" || /^spritemap/.test(basep) || basep === "metadata.json") continue;
      var pjd = await jsonSeguro(await leerArchivo(mod.id, pj.path));
      if (personajeValido(pjd)) personajes.push(pj);
    }
    var shaders = [];
    for (var h = 0; h < (idx.shaders || []).length; h++) {
      var sh = idx.shaders[h];
      var sl = String(sh.path).toLowerCase();
      if (rutaIgnorada(sl)) continue;
      if (/\.(frag|vert|glsl|fs|vs)$/i.test(sl)) { shaders.push(sh); continue; }
      if (/\.json$/.test(sl)) {
        var blob = await leerArchivo(mod.id, sh.path);
        var texto = blob ? await blobTexto(blob) : "";
        var hj = null;
        try { hj = JSON.parse(texto); } catch (e) { hj = null; }
        if (shaderJsonValido(hj, texto)) shaders.push(sh);
        continue;
      }
      shaders.push(sh);
    }
    var camaras = (idx.camaras || []).filter(function (cm) { return !rutaIgnorada(String(cm.path).toLowerCase()); });
    return { canciones: canciones, stages: stages, personajes: personajes, camaras: camaras, shaders: shaders };
  }

  function indiceDe(mod) {
    return indexar(mod.paths || []);
  }

  function clavesImagen(path) {
    var p = norm(path);
    var low = p.toLowerCase();
    var keys = [];
    function add(k) {
      if (!k) return;
      k = String(k).replace(/\\/g, "/").replace(/^\/+/, "");
      if (keys.indexOf(k) < 0) keys.push(k);
      var lk = k.toLowerCase();
      if (keys.indexOf(lk) < 0) keys.push(lk);
    }
    add(p);
    var parts = p.split("/");
    if (parts.length > 1) add(parts.slice(1).join("/"));
    var ix = low.indexOf("/images/");
    if (ix >= 0) add(p.slice(ix + 8));
    else if (low.indexOf("images/") === 0) add(p.slice(7));
    var gi = low.search(/(^|\/)(gameplay|ui|shared)\/images\//);
    if (gi >= 0) {
      var cut = low.indexOf("images/", gi);
      if (cut >= 0) add(p.slice(cut + 7));
    }
    add(nombreBase(p));
    var sinLib = p.replace(/(^|\/)[a-z0-9_-]+:/ig, "$1");
    add(sinLib);
    add(nombreBase(sinLib));
    var baseLib = nombreBase(p).replace(/^[a-z0-9_-]+:/i, "");
    add(baseLib);
    return keys;
  }

  async function mapaArchivosStage(mod) {
    var files = {};
    var lista = await archivosDelMod(mod);
    for (var i = 0; i < lista.length; i++) {
      var p = lista[i].path;
      var low = p.toLowerCase();
      if (!/\.(png|webp|jpg|jpeg|xml|txt|json|astc)$/i.test(low)) continue;
      var ext = (low.match(/\.[^.]+$/) || [""])[0];
      var valor = lista[i].blob;
      if (/\.(png|webp|jpg|jpeg|astc|dbb|dds|ktx|ktx2)$/i.test(ext)) valor = await blobADataURL(lista[i].blob);
      else valor = await blobTexto(lista[i].blob);
      var claves = clavesImagen(p);
      for (var c = 0; c < claves.length; c++) {
        var k = claves[c];
        files[k] = valor;
        if (/\.(webp|jpg|jpeg)$/i.test(ext)) {
          var pngKey = k.replace(/\.[^.]+$/, ".png");
          if (files[pngKey] == null) files[pngKey] = valor;
        }
      }
    }
    return files;
  }

  async function cargarStageMod(mod, st) {
    try {
      var blob = await leerArchivo(mod.id, st.path);
      var texto = await blobTexto(blob);
      var data;
      var filesFnfs = null;
      if (/\.fnfs$/i.test(st.path) || /\.zip$/i.test(st.path)) {
        if (typeof stgLeerFNFS === "function") {
          var leido = await stgLeerFNFS(blob, nombreBase(st.path));
          data = leido.data;
          filesFnfs = leido.files || {};
        } else {
          var zip = await JSZip.loadAsync(blob);
          var jsonEntry = null;
          zip.forEach(function (rel, entry) {
            if (!entry.dir && /\.json$/i.test(rel) && !jsonEntry) jsonEntry = entry;
          });
          if (!jsonEntry) throw new Error("sin json");
          data = JSON.parse(await jsonEntry.async("string"));
        }
      } else {
        data = typeof stgConvertirPorContenido === "function" ? stgConvertirPorContenido(texto, nombreBase(st.path)) : JSON.parse(texto);
      }
      var files = await mapaArchivosStage(mod);
      if (filesFnfs) Object.keys(filesFnfs).forEach(function (k) { files[k] = filesFnfs[k]; });
      cerrarEditores("stage");
      await autoImportarHxcMod(mod);
      if (window.HxcVisualAnalyzer && typeof window.HxcVisualAnalyzer.aplicarOverridesStage === "function") {
        data = window.HxcVisualAnalyzer.aplicarOverridesStage(data, st.nombre);
      }
      if (typeof abrirStageEditorCon === "function") {
        await abrirStageEditorCon({ id: "mod_" + st.nombre, data: data, files: files });
      }
    } catch (e) {
      console.warn(e);
      toast("No se pudo cargar el stage.");
    }
  }

  async function cargarPersonajeMod(mod, pj) {
    try {
      var blob = await leerArchivo(mod.id, pj.path);
      var datos = JSON.parse(await blobTexto(blob));
      var files = await archivosDePersonajeMod(mod, pj);
      cerrarEditores("anim");
      if (typeof aeAbrir === "function") await aeAbrir();
      if (typeof aeClasificar !== "function") throw new Error("sin clasificador");
      var cl = await aeClasificar(files);
      var pref = typeof aePrefijos === "function" ? aePrefijos(cl.fuentes) : [];
      var filas = typeof aeFilasIniciales === "function" ? aeFilasIniciales(pref, datos) : [];
      await autoImportarHxcMod(mod);
      var ovPj = window.HxcVisualAnalyzer ? window.HxcVisualAnalyzer.obtenerOverridesPersonaje(datos.name || pj.nombre) : null;
      var escPj = (ovPj && typeof ovPj.scale === "number") ? ovPj.scale : (datos.scale || 1);
      var armado = aeConstruir(cl.fuentes, filas, datos.name || pj.nombre, escPj);
      ae.pj = armado;
      ae.anim = armado.anims.idle ? "idle" : (armado.anims.danceLeft ? "danceLeft" : Object.keys(armado.anims)[0]);
      ae.frame = 0;
      ae.play = true;
      ae.t0 = performance.now();
      ae.flip = (ovPj && typeof ovPj.flipX === "boolean") ? ovPj.flipX : !!datos.flipX;
      if (ovPj && ovPj.animInicial && armado.anims[ovPj.animInicial]) ae.anim = ovPj.animInicial;
      ae.cam = { x: 0, y: 0 };
      ae.pos = { x: 0, y: 0 };
      if (typeof aeAjustar === "function") aeAjustar();
      var nom = document.getElementById("ae-nombre");
      if (nom) nom.textContent = "Animation Editor · " + (datos.name || pj.nombre);
      if (typeof aePintarLado === "function") aePintarLado();
      if (typeof aePintarMini === "function") aePintarMini();
      if (typeof aeEncuadrar === "function") aeEncuadrar();
    } catch (e) {
      console.warn(e);
      toast("No se pudo cargar el personaje.");
    }
  }

  async function archivoModComoFile(mod, path) {
    if (!path) return null;
    var blob = await leerArchivo(mod.id, path);
    if (!blob) return null;
    return archivoNombrado(blob, path);
  }

  async function cancionDesdeFnfc(mod, cancion) {
    var blob = await leerArchivo(mod.id, cancion.chart);
    var zip = await JSZip.loadAsync(blob);
    var chart = null, meta = null;
    zip.forEach(function (rel, entry) {
      var b = nombreBase(rel).toLowerCase();
      if (!chart && /\.json$/.test(b) && b.indexOf("chart") >= 0 && !/-chart-/.test(b) && b.indexOf("metadata") < 0) chart = entry;
      if (!meta && (b === "song-metadata.json" || /-metadata\.json$/.test(b) || b === "metadata.json")) meta = entry;
    });
    if (!chart) return false;
    var data = JSON.parse(await chart.async("string"));
    if (meta) {
      try {
        var m = JSON.parse(await meta.async("string"));
        data.songName = data.songName || m.songName || cancion.nombre;
        if (m.timeChanges && m.timeChanges[0] && m.timeChanges[0].bpm) data.bpm = m.timeChanges[0].bpm;
      } catch (e) {}
    }
    if (!data.songName) data.songName = cancion.nombre;
    cerrarEditores("chart");
    return typeof abrirChartEnEditor === "function" && abrirChartEnEditor(data, true);
  }

  async function cargarCancionEnChart(mod, cancion) {
    cerrarEditores("chart");
    if (cancion.tipo === "fnfc") return cancionDesdeFnfc(mod, cancion);
    return cargarCancion(mod, cancion);
  }


  async function adjuntarPersonajesCamara(mod, cancion, arch) {
    var idx = await indiceValidado(mod);
    var meta = await metaDeCancion(mod, cancion);
    var ch = meta && meta.playData && meta.playData.characters ? meta.playData.characters : {};
    var roles = [["player", ch.player || "bf"], ["opponent", ch.opponent || "dad"], ["girlfriend", ch.girlfriend || "gf"]];
    var lista = await archivosDelMod(mod);
    arch.chars = arch.chars || {};
    for (var i = 0; i < roles.length; i++) {
      var rol = roles[i][0];
      var idp = String(roles[i][1] || "").toLowerCase();
      var item = (idx.personajes || []).find(function (p) { return String(p.nombre).toLowerCase() === idp; });
      if (!item && idp) {
        for (var j = 0; j < (idx.personajes || []).length; j++) {
          var cand = idx.personajes[j];
          try {
            var dj0 = await jsonSeguro(await leerArchivo(mod.id, cand.path));
            if (dj0 && String(dj0.name || "").toLowerCase() === idp) { item = cand; break; }
          } catch (e) {}
        }
      }
      if (!item) item = (idx.personajes || []).find(function (p) { return String(p.nombre).toLowerCase().indexOf(idp) >= 0; });
      var cjBlob = null, cj = null, rutaJson = "";
      if (item) {
        cjBlob = await leerArchivo(mod.id, item.path);
        cj = archivoNombrado(cjBlob, nombreBase(item.path));
        rutaJson = item.path;
      } else {
        cjBlob = await jsonPersonajeGithub(idp);
        if (!cjBlob) continue;
        rutaJson = "preload/data/characters/" + idp + ".json";
        cj = archivoGithub(cjBlob, rutaJson);
      }
      var dj = await jsonSeguro(cjBlob);
      var rutas = rutasAssetPersonaje(dj, (item && item.nombre) || idp);
      var sprites = [];
      var carpetaPj = item ? carpetaDe(item.path).toLowerCase() : "";
      var nombreCarpeta = carpetaPj.split("/").pop();
      var junto = /(^|\/)characters\//.test(carpetaPj + "/") && nombreCarpeta && nombreCarpeta !== "characters";
      lista.forEach(function (a) {
        var low = a.path.toLowerCase();
        var base = nombreBase(low);
        if (!/\.(png|webp|jpg|jpeg|xml|json|txt|astc|dbb|dds|ktx|ktx2)$/i.test(base)) return;
        var enCarpeta = junto && (carpetaDe(low) === carpetaPj || carpetaDe(low).indexOf(carpetaPj + "/") === 0);
        if (enCarpeta || archivoCoincideAsset(a.path, rutas)) sprites.push(a.path);
      });
      if (sprites.indexOf(rutaJson) < 0) sprites.push(rutaJson);
      if (!item && !arch.mod.some(function (m) { return m.ruta === rutaJson; })) arch.mod.push({ ruta: rutaJson, file: cj });
      var pedidos = [];
      function addPed(a) { if (a && pedidos.indexOf(a) < 0) pedidos.push(a); }
      if (dj) {
        addPed(dj.assetPath || dj.image);
        (dj.animations || []).forEach(function (an) { if (an && an.assetPath) addPed(an.assetPath); });
      }
      var pathsLocales = lista.map(function (a) { return a.path; });
      for (var pi = 0; pi < pedidos.length; pi++) {
        if (junto && sprites.some(function (s) { return s !== rutaJson && /\.(png|xml|json|astc|dbb|dds)$/i.test(s); })) break;
        if (rutaLocalDeAsset(pathsLocales, pedidos[pi]) || rutaLocalDeAsset(sprites, pedidos[pi])) continue;
        var bajados = await archivosGithubDeAsset(pedidos[pi]);
        bajados.forEach(function (f) {
          var rr = f._gcdRuta || f.name;
          if (!arch.mod.some(function (m) { return m.ruta === rr; })) arch.mod.push({ ruta: rr, file: f });
          if (sprites.indexOf(rr) < 0) sprites.push(rr);
        });
      }
      arch.chars[rol] = { json: cj, sprites: sprites };
    }
  }

  async function cargarEnCamara(mod, cancion, extra) {
    extra = extra || {};
    var metaFile = null, chartFile = null, inst = null, voces = [];
    if (cancion) {
      if (cancion.tipo === "fnfc") {
        var zb = await leerArchivo(mod.id, cancion.chart);
        var zip = await JSZip.loadAsync(zb);
        var chartE = null, metaE = null, instE = null;
        zip.forEach(function (rel, entry) {
          var b = nombreBase(rel).toLowerCase();
          if (!chartE && /\.json$/.test(b) && b.indexOf("chart") >= 0 && !/-chart-/.test(b) && b.indexOf("metadata") < 0) chartE = entry;
          if (!metaE && /\.json$/.test(b) && b.indexOf("metadata") >= 0 && !/-metadata-/.test(b)) metaE = entry;
          if (!instE && /^inst\./.test(b)) instE = entry;
        });
        if (chartE) chartFile = archivoDesdeBlob(await chartE.async("blob"), "chart.json");
        if (metaE) metaFile = archivoDesdeBlob(await metaE.async("blob"), "metadata.json");
        if (instE) inst = archivoDesdeBlob(await instE.async("blob"), "Inst.ogg");
      } else {
        var chartBlobCam = cancion.chart ? await leerArchivo(mod.id, cancion.chart) : null;
        if (chartBlobCam && (await esZipBlob(chartBlobCam))) {
          var zipCam = await JSZip.loadAsync(chartBlobCam);
          var chartE2 = null, metaE2 = null, instE2 = null;
          zipCam.forEach(function (rel, entry) {
            var b = nombreBase(rel).toLowerCase();
            if (!chartE2 && /\.json$/.test(b) && b.indexOf("chart") >= 0 && !/-chart-/.test(b)) chartE2 = entry;
            if (!metaE2 && /\.json$/.test(b) && b.indexOf("metadata") >= 0 && !/-metadata-/.test(b)) metaE2 = entry;
            if (!instE2 && /^inst\./.test(b)) instE2 = entry;
          });
          if (chartE2) chartFile = archivoDesdeBlob(await chartE2.async("blob"), "chart.json");
          if (metaE2) metaFile = archivoDesdeBlob(await metaE2.async("blob"), "metadata.json");
          if (instE2) inst = archivoDesdeBlob(await instE2.async("blob"), "Inst.ogg");
        } else {
          chartFile = await archivoModComoFile(mod, cancion.chart);
          metaFile = await archivoModComoFile(mod, cancion.metadata);
        }
        var paths = mod.paths || [];
        var pi = buscarAudio(paths, cancion, "inst");
        var pp = buscarAudio(paths, cancion, "player");
        var po = buscarAudio(paths, cancion, "opponent");
        var instBuscado = await archivoModComoFile(mod, pi);
        if (instBuscado) inst = instBuscado;
        var v1 = await archivoModComoFile(mod, pp);
        var v2 = await archivoModComoFile(mod, po);
        if (v1) voces.push(v1);
        if (v2) voces.push(v2);
      }
    }
    if (!chartFile) chartFile = new File([JSON.stringify({ notes: { normal: [] }, events: [] })], "chart.json", { type: "application/json" });
    if (!metaFile) metaFile = new File([JSON.stringify({ songName: (cancion && cancion.nombre) || "Cámara", timeChanges: [{ t: 0, bpm: 100 }] })], "metadata.json", { type: "application/json" });

    var arch = { metadata: metaFile, chart: chartFile, inst: inst, voces: voces, mod: [], chars: {}, stage: null, hxc: [] };
    var lista = await archivosDelMod(mod);
    lista.forEach(function (a) { arch.mod.push({ ruta: a.path, file: archivoNombrado(a.blob, a.path) }); });

    await autoImportarHxcMod(mod);
    if (extra.stage) {
      var stFile = await archivoModComoFile(mod, extra.stage.path);
      if (stFile && window.HxcVisualAnalyzer && typeof window.HxcVisualAnalyzer.aplicarOverridesStage === "function") {
        try {
          var stJ = JSON.parse(await stFile.text());
          var stMod = window.HxcVisualAnalyzer.aplicarOverridesStage(stJ, extra.stage.nombre);
          stFile = new File([JSON.stringify(stMod)], stFile.name, { type: "application/json" });
        } catch (e) {}
      }
      var imgs = {};
      var spr = {};
      arch.mod.forEach(function (m) {
        var low = m.ruta.toLowerCase();
        if (!/\.(png|webp|jpg|jpeg|xml|json|txt|astc|dbb|dds|ktx|ktx2)$/i.test(low)) return;
        m.file._ruta = m.ruta;
        var claves = clavesImagen(m.ruta);
        claves.forEach(function (k) {
          var key = k.replace(/\.[^.]+$/, "");
          if (!imgs[key]) imgs[key] = m.ruta;
          var base = nombreBase(key).replace(/^[a-z0-9_-]+:/i, "");
          if (!imgs[base]) imgs[base] = m.ruta;
          if (/animation\.json$/i.test(nombreBase(m.ruta)) || /spritemap/i.test(nombreBase(m.ruta)) || /\.(png|xml|astc|dbb|dds|webp|jpe?g)$/i.test(low)) {
            var carpeta = key.split("/").slice(0, -1).join("/") || base;
            if (!spr[carpeta]) spr[carpeta] = [];
            if (spr[carpeta].indexOf(m.ruta) < 0) spr[carpeta].push(m.ruta);
            var cb = nombreBase(carpeta);
            if (cb && cb !== carpeta) {
              if (!spr[cb]) spr[cb] = [];
              if (spr[cb].indexOf(m.ruta) < 0) spr[cb].push(m.ruta);
            }
          }
        });
      });
      arch.stage = { json: stFile, imgs: imgs, spr: spr };
    }
    if (extra.personaje) {
      var cj = await archivoModComoFile(mod, extra.personaje.path);
      var sprites = [];
      var asset = extra.personaje.nombre.toLowerCase();
      try {
        var dj = JSON.parse(await blobTexto(await leerArchivo(mod.id, extra.personaje.path)));
        if (dj && dj.assetPath) asset = String(dj.assetPath).split("/").pop().toLowerCase();
      } catch (e) {}
      arch.mod.forEach(function (m) {
        var low = m.ruta.toLowerCase();
        if (low.indexOf("/" + asset) >= 0 || nombreBase(low).indexOf(asset) === 0) sprites.push(m.ruta);
      });
      arch.chars = { player: { json: cj, sprites: sprites } };
    }
    var op = {};
    if (extra.camara) {
      try {
        var cam = JSON.parse(await blobTexto(await leerArchivo(mod.id, extra.camara.path)));
        if (Array.isArray(cam)) op.eventos = cam;
        else if (cam && Array.isArray(cam.events)) op.eventos = cam.events;
      } catch (e) {}
    }
    if (cancion) {
      try { await adjuntarPersonajesCamara(mod, cancion, arch); } catch (e) { console.warn(e); }
    }
    cerrarEditores("cam");
    if (typeof ceCargar === "function") await ceCargar(arch, op);
    else if (typeof ceNuevo === "function") ceNuevo();
  }

  async function cargarShaderMod(mod, sh) {
    try {
      var blob = await leerArchivo(mod.id, sh.path);
      var texto = await blobTexto(blob);
      cerrarEditores("shd");
      var idxSh = indiceDe(mod);
      var stageSh = (idxSh.stages || [])[0];
      if (stageSh && typeof shdCargarProyecto === "function") {
        var stFile = await archivoModComoFile(mod, stageSh.path);
        if (stFile) stFile._ruta = stageSh.path;
        var imgsSh = [];
        var listaSh = await archivosDelMod(mod);
        listaSh.forEach(function (a) {
          if (!/\.(png|webp|jpg|jpeg|xml|txt|json|astc)$/i.test(a.path)) return;
          var f = archivoNombrado(a.blob, nombreBase(a.path));
          if (f) { f._ruta = a.path; imgsSh.push(f); }
        });
        try { await shdCargarProyecto({ stage: { json: stFile, imgs: imgsSh }, chars: {} }, {}); } catch (e) { console.warn(e); }
      } else if (typeof shdAbrir === "function") shdAbrir();
      var base = nombreBase(sh.path).toLowerCase();
      if (/\.(hx|hxc)$/.test(base) && typeof shdAplicarHxc === "function") {
        await shdAplicarHxc(nombreBase(sh.path), texto, false);
      } else if (typeof shdImportarFrag === "function") {
        await shdImportarFrag([archivoDesdeBlob(blob, nombreBase(sh.path))]);
      }
    } catch (e) {
      console.warn(e);
      toast("No se pudo cargar el shader.");
    }
  }

  function nombreLimpio(texto) {
    var s = String(texto || "").replace(/\\/g, "/").split("/").pop();
    s = s.replace(/\.(json|fnfs|fnfc|frag|vert|glsl|fs|vs|hx|hxc)$/i, "");
    s = s.replace(/-(chart|metadata)(-[a-z0-9_-]+)?$/i, "");
    s = s.replace(/-camera$/i, "");
    s = s.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return "Sin nombre";
    return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  async function nombreCancionLimpio(mod, cancion) {
    if (cancion.metadata) {
      try {
        var meta = JSON.parse(await blobTexto(await leerArchivo(mod.id, cancion.metadata)));
        if (meta && meta.songName) return String(meta.songName);
      } catch (e) {}
    }
    if (cancion.tipo === "fnfc") {
      try {
        var zip = await JSZip.loadAsync(await leerArchivo(mod.id, cancion.chart));
        var metaE = null;
        zip.forEach(function (rel, entry) {
          var b = nombreBase(rel).toLowerCase();
          if (!metaE && (b === "song-metadata.json" || /-metadata\.json$/.test(b))) metaE = entry;
        });
        if (metaE) {
          var m = JSON.parse(await metaE.async("string"));
          if (m && m.songName) return String(m.songName);
        }
      } catch (e) {}
    }
    return nombreLimpio(cancion.nombre);
  }

  async function nombreJsonLimpio(mod, item, campo) {
    try {
      if (/\.(fnfs|zip)$/i.test(item.path)) return nombreLimpio(item.nombre);
      var d = JSON.parse(await blobTexto(await leerArchivo(mod.id, item.path)));
      if (d && d[campo]) return String(d[campo]);
      if (d && d.name) return String(d.name);
    } catch (e) {}
    return nombreLimpio(item.nombre);
  }

  function archivosDeCancion(mod, cancion) {
    var paths = (mod.paths || []).map(norm);
    var nom = String(cancion.nombre || "").toLowerCase();
    var carpeta = cancion.chart ? carpetaDe(cancion.chart).toLowerCase() : "";
    var idCarpeta = carpeta ? carpeta.split("/").pop() : "";
    return paths.filter(function (p) {
      var low = p.toLowerCase();
      if (low.indexOf("archivados/") === 0) return false;
      if (/\.(fnfc|zip)$/i.test(low)) return false;
      if (carpeta && carpetaDe(low) === carpeta) return true;
      if (idCarpeta && (low.indexOf("/songs/" + idCarpeta + "/") >= 0 || low.indexOf("songs/" + idCarpeta + "/") === 0)) return true;
      if (nom && (low.indexOf("/" + nom + "/") >= 0 || low.indexOf(nom + "/") === 0)) return true;
      var b = nombreBase(low);
      if (nom && b.indexOf(nom) === 0 && /\.(ogg|mp3|wav|json|txt)$/i.test(b)) return true;
      return false;
    });
  }

  async function zipDeCancion(mod, cancion) {
    if (cancion.tipo === "fnfc" || /\.(fnfc|zip)$/i.test(cancion.chart || "")) return await leerArchivo(mod.id, cancion.chart);
    var zip = new JSZip();
    var lista = archivosDeCancion(mod, cancion);
    if (cancion.chart && lista.indexOf(cancion.chart) < 0) lista.push(cancion.chart);
    if (cancion.metadata && lista.indexOf(cancion.metadata) < 0) lista.push(cancion.metadata);
    for (var i = 0; i < lista.length; i++) {
      var blob = await leerArchivo(mod.id, lista[i]);
      if (!blob) continue;
      zip.file(nombreBase(lista[i]), blob);
    }
    var nombres = Object.keys(zip.files).map(function (n) { return n.toLowerCase(); });
    function tiene(n) { return nombres.indexOf(n) >= 0; }
    var alias = [];
    Object.keys(zip.files).forEach(function (n) {
      var low = n.toLowerCase();
      if (/^voices-dad\./.test(low) && !tiene("voices-opponent.ogg") && !tiene("voices-dadtest.ogg")) alias.push([n, "Voices-Opponent.ogg"]);
      if (/^voices-bf\./.test(low) && !tiene("voices-player.ogg")) alias.push([n, "Voices-Player.ogg"]);
    });
    for (var a = 0; a < alias.length; a++) {
      var src = zip.file(alias[a][0]);
      if (src) zip.file(alias[a][1], await src.async("blob"));
    }
    return await zip.generateAsync({ type: "blob" });
  }


  function rutaEnCancion(path, songId) {
    var low = String(path || "").toLowerCase().replace(/\\/g, "/");
    var id = String(songId || "").toLowerCase();
    return low.indexOf("/songs/" + id + "/") >= 0 || low.indexOf("songs/" + id + "/") === 0;
  }

  function buscarArchivoCancionMod(paths, songId, nombreArchivo, merge) {
    var want = String(nombreArchivo || "").toLowerCase();
    var hit = "";
    (paths || []).map(norm).forEach(function (p) {
      if (hit) return;
      var low = p.toLowerCase();
      var esMerge = /(^|\/)_merge\//.test(low);
      if (!!merge !== esMerge) return;
      if (!rutaEnCancion(low, songId)) return;
      if (nombreBase(low) === want) hit = p;
    });
    return hit;
  }

  async function descargarJsonCancionExacto(songId, nombre, preferP5) {
    var id = String(songId || "").toLowerCase();
    var ramas = preferP5 ? ["preview/public-playtest", "main"] : ["main", "preview/public-playtest"];
    for (var i = 0; i < ramas.length; i++) {
      var br = ramas[i];
      var pref = br === "preview/public-playtest" ? ("gameplay/songs/" + id + "/") : ("preload/data/songs/" + id + "/");
      var blob = await descargarGithubAssetRama(br, pref + nombre);
      if (blob) return blob;
    }
    return null;
  }

  async function descargarAudioExacto(songId, nombre, preferP5) {
    var id = String(songId || "").toLowerCase();
    var ramas = preferP5 ? ["preview/public-playtest", "main"] : ["main", "preview/public-playtest"];
    for (var i = 0; i < ramas.length; i++) {
      var br = ramas[i];
      var pref = br === "preview/public-playtest" ? ("gameplay/songs/" + id + "/") : ("songs/" + id + "/");
      var blob = await descargarGithubAssetRama(br, pref + nombre);
      if (blob) return blob;
    }
    return null;
  }

  async function armarZipCancionConVariaciones(mod, cancion) {
    var songId = String(cancion.songId || cancion.nombre || "").toLowerCase();
    songId = songId.replace(/\s*\([^)]*\)\s*$/, "");
    if (!songId) return null;
    var paths = mod.paths || [];
    var preferP5 = esModPreview5(mod);
    var zip = new JSZip();

    async function leerModOGithub(nombre) {
      var local = buscarArchivoCancionMod(paths, songId, nombre, false);
      var blob = local ? await leerArchivo(mod.id, local) : null;
      if (!blob) blob = await descargarJsonCancionExacto(songId, nombre, preferP5);
      var mergePath = buscarArchivoCancionMod(paths, songId, nombre, true);
      if (mergePath && /\.json$/i.test(nombre)) {
        var baseJ = blob ? await jsonSeguro(blob) : {};
        var patch = await jsonSeguro(await leerArchivo(mod.id, mergePath));
        if (patch) blob = new Blob([JSON.stringify(mergeJsonVSlice(baseJ || {}, patch))], { type: "application/json" });
      }
      return blob;
    }

    var metaName = songId + "-metadata.json";
    var chartName = songId + "-chart.json";
    var metaBlob = await leerModOGithub(metaName);
    var chartBlob = await leerModOGithub(chartName);
    if (!chartBlob && cancion.chart && !cancion.variacion) chartBlob = await leerArchivo(mod.id, cancion.chart);
    if (!metaBlob && cancion.metadata && !cancion.variacion) metaBlob = await leerArchivo(mod.id, cancion.metadata);
    if (!chartBlob) return null;
    if (metaBlob) zip.file(metaName, metaBlob);
    zip.file(chartName, chartBlob);

    var meta = metaBlob ? await jsonSeguro(metaBlob) : {};
    var orden = [];
    var vars = meta && meta.playData && Array.isArray(meta.playData.songVariations) ? meta.playData.songVariations : [];
    vars.forEach(function (v) {
      var id = String(v || "").trim().toLowerCase();
      if (id && id !== "default" && orden.indexOf(id) < 0) orden.push(id);
    });
    var custom = [];
    (paths || []).map(norm).forEach(function (p) {
      var low = p.toLowerCase();
      if (!rutaEnCancion(low, songId)) return;
      var b = nombreBase(low);
      var re = new RegExp("^" + songId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "-(?:chart|metadata)-([a-z0-9_-]+)\.json$");
      var m = b.match(re);
      if (m && m[1] !== "default" && orden.indexOf(m[1]) < 0 && custom.indexOf(m[1]) < 0) custom.push(m[1]);
    });
    custom.sort();
    orden = orden.concat(custom);

    for (var i = 0; i < orden.length; i++) {
      var vid = orden[i];
      var mn = songId + "-metadata-" + vid + ".json";
      var cn = songId + "-chart-" + vid + ".json";
      var mb = await leerModOGithub(mn);
      var cb = await leerModOGithub(cn);
      if (mb) zip.file(mn, mb);
      if (cb) zip.file(cn, cb);
    }

    if (meta && typeof meta === "object") {
      meta.playData = meta.playData || {};
      meta.playData.songVariations = orden.slice();
      zip.file(metaName, JSON.stringify(meta));
    }

    async function buscarAudioNombre(nombre) {
      var local = buscarArchivoCancionMod(paths, songId, nombre, false);
      if (!local) local = buscarArchivoCancionMod(paths, songId, nombre, true);
      var blob = local ? await leerArchivo(mod.id, local) : null;
      if (!blob) blob = await descargarAudioExacto(songId, nombre, preferP5);
      return blob;
    }
    async function ponerAudioCandidatos(destino, candidatos) {
      for (var ci = 0; ci < candidatos.length; ci++) {
        if (!candidatos[ci]) continue;
        var blob = await buscarAudioNombre(candidatos[ci]);
        if (blob) { zip.file(destino, blob); return true; }
      }
      return false;
    }
    function listaVoces(chars, rol) {
      var out = [];
      var arr = chars && Array.isArray(chars[rol + "Vocals"]) ? chars[rol + "Vocals"] : [];
      arr.forEach(function (x) { var n = String(x || "").trim().toLowerCase(); if (n && out.indexOf(n) < 0) out.push(n); });
      var base = String((chars && chars[rol]) || (rol === "player" ? "bf" : "dad")).trim().toLowerCase();
      if (base && out.indexOf(base) < 0) out.push(base);
      return out;
    }
    var chars = (meta && meta.playData && meta.playData.characters) || {};
    var pl = String(chars.player || "bf").toLowerCase();
    var op = String(chars.opponent || "dad").toLowerCase();
    var instId = String(chars.instrumental || "").trim().toLowerCase();
    await ponerAudioCandidatos("Inst.ogg", [instId ? "Inst-" + instId + ".ogg" : null, "Inst.ogg"]);
    var pv = listaVoces(chars, "player");
    var ov = listaVoces(chars, "opponent");
    await ponerAudioCandidatos("Voices-" + pl + ".ogg", pv.map(function (n) { return "Voices-" + n + ".ogg"; }).concat(["Voices-Player.ogg", "Voices.ogg"]));
    await ponerAudioCandidatos("Voices-" + op + ".ogg", ov.map(function (n) { return "Voices-" + n + ".ogg"; }).concat(["Voices-Opponent.ogg", "Voices.ogg"]));
    for (var j = 0; j < orden.length; j++) {
      var v2 = orden[j];
      var vm = null;
      var vmetaPath = songId + "-metadata-" + v2 + ".json";
      if (zip.file(vmetaPath)) {
        try { vm = JSON.parse(await zip.file(vmetaPath).async("string")); } catch (e) { vm = null; }
      }
      var vchars = (vm && vm.playData && vm.playData.characters) || chars;
      var vpl = String(vchars.player || pl).toLowerCase();
      var vop = String(vchars.opponent || op).toLowerCase();
      var vinst = String(vchars.instrumental || "").trim().toLowerCase();
      var vpv = listaVoces(vchars, "player");
      var vov = listaVoces(vchars, "opponent");
      await ponerAudioCandidatos("Inst-" + v2 + ".ogg", [vinst ? "Inst-" + vinst + ".ogg" : null, "Inst-" + v2 + ".ogg", "Inst.ogg"]);
      var candP = [];
      vpv.forEach(function (n) { candP.push("Voices-" + n + "-" + v2 + ".ogg"); });
      candP.push("Voices-" + vpl + "-" + v2 + ".ogg", "Voices-Player-" + v2 + ".ogg");
      vpv.forEach(function (n) { candP.push("Voices-" + n + ".ogg"); });
      candP.push("Voices-" + vpl + ".ogg", "Voices.ogg");
      var candO = [];
      vov.forEach(function (n) { candO.push("Voices-" + n + "-" + v2 + ".ogg"); });
      candO.push("Voices-" + vop + "-" + v2 + ".ogg", "Voices-Opponent-" + v2 + ".ogg");
      vov.forEach(function (n) { candO.push("Voices-" + n + ".ogg"); });
      candO.push("Voices-" + vop + ".ogg", "Voices.ogg");
      await ponerAudioCandidatos("Voices-" + vpl + "-" + v2 + ".ogg", candP);
      await ponerAudioCandidatos("Voices-" + vop + "-" + v2 + ".ogg", candO);
    }
    return { blob: await zip.generateAsync({ type: "blob" }), activa: cancion.variacion || "" };
  }

  async function cargarCancionCompleta(mod, cancion) {
    cerrarEditores("chart");
    await autoImportarHxcMod(mod);
    var necesitaMergeOGithub = cancion && (
      cancion.tipo === "vslice-merge" ||
      !!cancion.mergeMeta ||
      !!cancion.mergeChart ||
      !!cancion.variacion ||
      !cancion.chart ||
      !buscarAudio(mod.paths || [], cancion, "inst")
    );
    if (cancion && cancion.tipo !== "fnfc" && !/\.(fnfc|zip)$/i.test(cancion.chart || "") && (cancion.tipo === "vslice" || cancion.tipo === "vslice-merge" || cancion.songId)) {
      try {
        var armado = await armarZipCancionConVariaciones(mod, cancion);
        if (armado && armado.blob && typeof procesarArchivoFNFC === "function") {
          var fileV = archivoDesdeBlob(armado.blob, (cancion.songId || cancion.nombre || "cancion") + ".fnfc");
          await procesarArchivoFNFC({ files: [fileV], value: "" });
          if (armado.activa && typeof cambiarVariacionGCD === "function") {
            try { await cambiarVariacionGCD(armado.activa); } catch (e) {}
          }
          reiniciarTiempoChartEditor();
          return true;
        }
      } catch (e) { console.warn("[ModsRework] variaciones", e); }
    }
    if (necesitaMergeOGithub && cancion.tipo !== "fnfc" && !/\.(fnfc|zip)$/i.test(cancion.chart || "")) {
      return await cargarCancion(mod, cancion);
    }
    try {
      var blob = await zipDeCancion(mod, cancion);
      var file = archivoDesdeBlob(blob, (cancion.nombre || "cancion") + ".fnfc");
      if (typeof procesarArchivoFNFC === "function") {
        await procesarArchivoFNFC({ files: [file], value: "" });
        reiniciarTiempoChartEditor();
        return true;
      }
    } catch (e) {
      console.warn(e);
    }
    if (cancion.tipo === "fnfc" || /\.(fnfc|zip)$/i.test(cancion.chart || "")) {
      var okF = await abrirFnfcBlob(await leerArchivo(mod.id, cancion.chart), cancion.nombre);
      if (okF) reiniciarTiempoChartEditor();
      return okF;
    }
    return cargarCancionEnChart(mod, cancion);
  }

  function buscarStageDeCancion(idx, meta) {
    var id = meta && meta.playData && meta.playData.stage ? String(meta.playData.stage).toLowerCase() : "";
    var stages = idx.stages || [];
    if (id) {
      var hit = stages.find(function (s) { return String(s.nombre).toLowerCase() === id; });
      if (hit) return hit;
    }
    return stages[0] || null;
  }

  function buscarPersonajesDeCancion(idx, meta) {
    var ch = meta && meta.playData && meta.playData.characters ? meta.playData.characters : {};
    var ids = [ch.player, ch.opponent, ch.girlfriend].filter(Boolean).map(function (x) { return String(x).toLowerCase(); });
    var out = {};
    (idx.personajes || []).forEach(function (p) {
      var n = String(p.nombre).toLowerCase();
      if (ids.indexOf(n) >= 0) out[n] = p;
    });
    return { ids: ch, mapa: out };
  }

  async function metaDeCancion(mod, cancion) {
    try {
      if (cancion.metadata) return JSON.parse(await blobTexto(await leerArchivo(mod.id, cancion.metadata)));
      if (cancion.tipo === "fnfc") {
        var zip = await JSZip.loadAsync(await leerArchivo(mod.id, cancion.chart));
        var metaE = null;
        zip.forEach(function (rel, entry) {
          var b = nombreBase(rel).toLowerCase();
          if (!metaE && (b.indexOf("metadata") >= 0) && /\.json$/.test(b)) metaE = entry;
        });
        if (metaE) return JSON.parse(await metaE.async("string"));
      }
    } catch (e) {}
    return null;
  }

  async function cargarCancionEnCamaraCompleta(mod, cancion, camara) {
    var idx = await indiceValidado(mod);
    var meta = cancion ? await metaDeCancion(mod, cancion) : null;
    var extra = {};
    var st = buscarStageDeCancion(idx, meta);
    if (st) extra.stage = st;
    if (camara) extra.camara = camara;
    else if (cancion) {
      var nom = String(cancion.nombre || "").toLowerCase();
      var cam = (idx.camaras || []).find(function (c) { return String(c.nombre).toLowerCase().indexOf(nom) >= 0; });
      if (cam) extra.camara = cam;
    }
    await cargarEnCamara(mod, cancion, extra);
    // personajes de la canción
    if (meta && typeof ce !== "undefined") {
      var pj = buscarPersonajesDeCancion(idx, meta);
      var roles = [["player", pj.ids.player], ["opponent", pj.ids.opponent], ["girlfriend", pj.ids.girlfriend]];
      for (var i = 0; i < roles.length; i++) {
        var idp = roles[i][1] ? String(roles[i][1]).toLowerCase() : "";
        if (ce.pj && ce.pj[roles[i][0]] && ce.pj[roles[i][0]].pj) continue;
        var item = idp && pj.mapa[idp];
        if (!item) continue;
        try {
          var cj = await archivoModComoFile(mod, item.path);
          var sprites = [];
          var asset = idp;
          try {
            var dj = JSON.parse(await blobTexto(await leerArchivo(mod.id, item.path)));
            if (dj && dj.assetPath) asset = String(dj.assetPath).split("/").pop().toLowerCase();
          } catch (e) {}
          var lista = await archivosDelMod(mod);
          lista.forEach(function (a) {
            var low = a.path.toLowerCase();
            if (low.indexOf("/" + asset) >= 0 || nombreBase(low).indexOf(asset) === 0) sprites.push(a.path);
          });
          if (typeof ceArmarPjDeArchivos === "function" && sprites.length) {
            var files = [];
            for (var k = 0; k < sprites.length; k++) {
              var f = await archivoModComoFile(mod, sprites[k]);
              if (f) files.push(f);
            }
            var arm = await ceArmarPjDeArchivos(roles[i][0], files, cj);
            ce.pj[roles[i][0]] = { d: arm.d, pj: arm.pj };
          }
        } catch (e) { console.warn(e); }
      }
      if (typeof ceRecalc === "function") ceRecalc();
    }
  }

  function crearPropio(sec) {
    if (sec === "chart") {
      cerrarEditores("chart");
      if (typeof abrirModalNuevoChart === "function") abrirModalNuevoChart();
      else if (typeof inicializarWorkspace === "function") inicializarWorkspace();
    } else if (sec === "stage") {
      cerrarEditores("stage");
      if (typeof crearStageNuevo === "function") crearStageNuevo();
      else if (typeof abrirModalNuevoStage === "function") abrirModalNuevoStage();
    } else if (sec === "anim") {
      cerrarEditores("anim");
      if (typeof aeAbrir === "function") aeAbrir();
    } else if (sec === "cam") {
      cerrarEditores("cam");
      if (typeof ceNuevo === "function") ceNuevo();
    } else if (sec === "shd") {
      cerrarEditores("shd");
      if (typeof shdNuevo === "function") shdNuevo();
    }
    actualizarBarra();
  }

  async function abrirSeleccionarModificacion() {
    var id = modActivoId();
    var prev = document.getElementById("gcd-rw-selmod");
    if (prev) prev.remove();
    if (!id) {
      document.body.insertAdjacentHTML("beforeend",
        '<div class="gcd-rw-panel" id="gcd-rw-selmod"><div class="gcd-rw-panel-box">' +
        '<div class="gcd-rw-vista-head"><h2>Seleccionar modificación</h2><button type="button" data-s="cerrar">Cerrar</button></div>' +
        '<p class="gcd-rw-vacio">No hay una modificación asignada. Abre New Project para insertar un mod, o Your Projects para elegir uno guardado.</p>' +
        '<div class="gcd-rw-drop-acc"><button type="button" data-s="nuevo">New Project</button><button type="button" data-s="tuyos">Your Projects</button></div>' +
        '</div></div>');
      document.getElementById("gcd-rw-selmod").addEventListener("click", function (e) {
        var b = e.target.closest("[data-s]");
        if (e.target.id === "gcd-rw-selmod" || (b && b.getAttribute("data-s") === "cerrar")) {
          document.getElementById("gcd-rw-selmod").remove();
          return;
        }
        if (!b) return;
        var a = b.getAttribute("data-s");
        document.getElementById("gcd-rw-selmod").remove();
        if (a === "nuevo" || a === "tuyos") {
          volverAlMenu();
          if (a === "nuevo" && window.ModsReworkGCD) window.ModsReworkGCD.abrirNuevo();
          if (a === "tuyos" && window.ModsReworkGCD) window.ModsReworkGCD.abrirTusProyectos();
        }
      });
      return;
    }
    var mod = await leerMod(id);
    if (!mod) return;
    var idx = await indiceValidado(mod);

    function botonNombre(texto, attrs) {
      return '<button type="button" class="gcd-rw-sel-item" ' + attrs + '>' + escapar(texto) + '</button>';
    }

    function pintarPaso1() {
      var panel = document.getElementById("gcd-rw-selmod");
      if (!panel) return;
      panel.querySelector(".gcd-rw-panel-box").innerHTML =
        '<div class="gcd-rw-vista-head"><h2>Seleccionar modificación · ' + escapar(detectarVersionMod(mod.paths || [])) + '</h2><button type="button" data-s="cerrar">Cerrar</button></div>' +
        '<div class="gcd-rw-sel-lista">' +
          botonNombre("Chart Editor", 'data-s="paso" data-sec="chart"') +
          botonNombre("Stage Editor", 'data-s="paso" data-sec="stage"') +
          botonNombre("Animation Editor", 'data-s="paso" data-sec="anim"') +
          botonNombre("Camera Editor", 'data-s="paso" data-sec="cam"') +
          botonNombre("Shader Editor", 'data-s="paso" data-sec="shd"') +
        '</div>';
    }

    async function pintarPaso2(sec) {
      var panel = document.getElementById("gcd-rw-selmod");
      if (!panel) return;
      var titulos = { chart: "Chart Editor", stage: "Stage Editor", anim: "Animation Editor", cam: "Camera Editor", shd: "Shader Editor" };
      var items = [];
      if (sec === "chart" || sec === "cam") {
        for (var i = 0; i < (idx.canciones || []).length; i++) {
          items.push(botonNombre(await nombreCancionLimpio(mod, idx.canciones[i]), 'data-s="' + (sec === "chart" ? "chart" : "cam-song") + '" data-i="' + i + '"'));
        }
      }
      if (sec === "cam") {
        var nombresCancion = [];
        for (var nc = 0; nc < (idx.canciones || []).length; nc++) nombresCancion.push((await nombreCancionLimpio(mod, idx.canciones[nc])).toLowerCase());
        for (var c = 0; c < (idx.camaras || []).length; c++) {
          var nomCam = nombreLimpio(idx.camaras[c].nombre);
          if (nombresCancion.indexOf(nomCam.toLowerCase()) >= 0) continue;
          items.push(botonNombre(nomCam, 'data-s="cam-cam" data-i="' + c + '"'));
        }
      }
      if (sec === "stage") {
        for (var s = 0; s < (idx.stages || []).length; s++) {
          items.push(botonNombre(await nombreJsonLimpio(mod, idx.stages[s], "name"), 'data-s="stage" data-i="' + s + '"'));
        }
      }
      if (sec === "anim") {
        for (var p = 0; p < (idx.personajes || []).length; p++) {
          items.push(botonNombre(await nombreJsonLimpio(mod, idx.personajes[p], "name"), 'data-s="anim" data-i="' + p + '"'));
        }
      }
      if (sec === "shd") {
        for (var h = 0; h < (idx.shaders || []).length; h++) {
          items.push(botonNombre(nombreLimpio(idx.shaders[h].nombre), 'data-s="shd" data-i="' + h + '"'));
        }
      }
      panel.querySelector(".gcd-rw-panel-box").innerHTML =
        '<div class="gcd-rw-vista-head">' +
          '<button type="button" data-s="volver">← Volver</button>' +
          '<h2>' + titulos[sec] + '</h2>' +
          '<button type="button" data-s="crear" data-sec="' + sec + '">Crear</button>' +
          '<button type="button" data-s="cerrar">Cerrar</button>' +
        '</div>' +
        (items.length ? '<div class="gcd-rw-sel-lista">' + items.join("") + '</div>' : '<p class="gcd-rw-sel-vacio">No hay elementos en este mod.</p>');
    }

    document.body.insertAdjacentHTML("beforeend",
      '<div class="gcd-rw-panel" id="gcd-rw-selmod"><div class="gcd-rw-panel-box gcd-rw-sel-box"></div></div>');
    pintarPaso1();

    var panel = document.getElementById("gcd-rw-selmod");
    panel.addEventListener("click", async function (e) {
      var b = e.target.closest("[data-s]");
      if (e.target === panel || (b && b.getAttribute("data-s") === "cerrar")) {
        panel.remove();
        return;
      }
      if (!b) return;
      var a = b.getAttribute("data-s");
      var i = Number(b.getAttribute("data-i"));
      if (a === "paso") {
        await pintarPaso2(b.getAttribute("data-sec"));
        return;
      }
      if (a === "volver") {
        pintarPaso1();
        return;
      }
      if (a === "crear") {
        var sec = b.getAttribute("data-sec");
        panel.remove();
        crearPropio(sec);
        return;
      }
      panel.remove();
      if (a === "chart") await cargarCancionCompleta(mod, idx.canciones[i]);
      else if (a === "stage") await cargarStageMod(mod, idx.stages[i]);
      else if (a === "anim") await cargarPersonajeMod(mod, idx.personajes[i]);
      else if (a === "cam-song") await cargarCancionEnCamaraCompleta(mod, idx.canciones[i], null);
      else if (a === "cam-cam") {
        var cam = idx.camaras[i];
        var nom = String(cam.nombre || "").toLowerCase().replace(/-camera$/, "");
        var song = (idx.canciones || []).find(function (s) { return nom.indexOf(String(s.nombre).toLowerCase()) >= 0; }) || (idx.canciones || [])[0];
        await cargarCancionEnCamaraCompleta(mod, song, cam);
      }
      else if (a === "shd") await cargarShaderMod(mod, idx.shaders[i]);
      actualizarBarra();
    });
  }

  /* ---------- ocultar interfaz morada vieja ---------- */
  var PROYECTOS = { recientes: 1, stage: 1, anim: 1, cam: 1, shd: 1 };

  function ocultarProyectosViejos() {
    var main = document.getElementById("main-menu");
    if (!main || main.classList.contains("hidden")) return;
    if (editorActual()) return;
    var activo = main.querySelector(".content-panel.active");
    var id = activo && activo.id ? activo.id.replace("panel-", "") : "";
    if (main.classList.contains("gcd-screen-section") && PROYECTOS[id]) {
      mostrarMenuNuevo();
    }
    if (vista && !vista.hidden) return;
  }

  function engancharSwitchTab() {
    if (typeof window.switchTab !== "function" || window.switchTab._modsRw) return;
    var orig = window.switchTab;
    window.switchTab = function (tabId) {
      var r = orig.apply(this, arguments);
      if (PROYECTOS[tabId]) {
        var main = document.getElementById("main-menu");
        if (main && !main.classList.contains("hidden") && !editorActual()) mostrarMenuNuevo();
      }
      setTimeout(actualizarBarra, 0);
      return r;
    };
    window.switchTab._modsRw = true;
  }


  var omitirVolverChart = false;

  function hayEditorAbierto() {
    return !!editorActual();
  }

  function setupAbierto() {
    var ids = ["ce-setup", "shd-setup", "modal-nuevo-chart", "stg-modal-inicio"];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && !el.hidden && el.classList.contains("hidden") === false && getComputedStyle(el).display !== "none") return true;
    }
    return false;
  }

  function volverAlChartDesdeEditor() {
    if (omitirVolverChart) return;
    if (hayEditorAbierto()) return;
    if (setupAbierto()) return;
    var main = document.getElementById("main-menu");
    if (main) main.classList.add("hidden");
    var ws = document.getElementById("editor-workspace");
    if (ws && !ws.classList.contains("active") && typeof inicializarWorkspace === "function") inicializarWorkspace();
    else if (ws) ws.classList.add("active");
    actualizarBarra();
  }

  function envolverSalida(nombre, saltarSiSilencio) {
    var orig = window[nombre];
    if (typeof orig !== "function" || orig._gcdVuelveChart) return;
    var envuelta = function () {
      var silencio = saltarSiSilencio && arguments[0] === true;
      if (!silencio && !omitirVolverChart) {
        ["ce-setup", "shd-setup"].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.remove();
        });
      }
      var r = orig.apply(this, arguments);
      if (!silencio) {
        Promise.resolve(r).then(function () {
          setTimeout(volverAlChartDesdeEditor, 40);
        });
      }
      return r;
    };
    envuelta._gcdVuelveChart = true;
    window[nombre] = envuelta;
  }

  function engancharSalidasEditor() {
    envolverSalida("shdCerrar", false);
    envolverSalida("aeSalir", false);
    envolverSalida("salirStageEditor", false);
    envolverSalida("ceSalir", true);
  }


  async function personajesDelModActivo() {
    var id = modActivoId();
    if (!id) return [];
    var mod = await leerMod(id);
    if (!mod) return [];
    var idx = await indiceValidado(mod);
    var out = [];
    for (var i = 0; i < (idx.personajes || []).length; i++) {
      var p = idx.personajes[i];
      var nombre = p.nombre;
      try {
        var d = JSON.parse(await blobTexto(await leerArchivo(mod.id, p.path)));
        if (d && d.name) nombre = d.name;
      } catch (e) {}
      out.push({ nombre: nombre, path: p.path, mod: mod });
    }
    return out;
  }

  function limpiarAssetPath(asset) {
    return String(asset || "").replace(/\\/g, "/").replace(/^[a-z0-9_-]+:/i, "").replace(/^\/+/, "").replace(/\.(png|xml|json|astc|dbb|dds|ktx2?|webp|jpe?g)$/i, "").toLowerCase();
  }

  function rutasAssetPersonaje(datos, nombre) {
    var rutas = [];
    function add(a) {
      var lim = limpiarAssetPath(a);
      if (lim && rutas.indexOf(lim) < 0) rutas.push(lim);
    }
    if (datos) {
      add(datos.assetPath || datos.image || datos.name || nombre);
      (datos.animations || []).forEach(function (an) { if (an && an.assetPath) add(an.assetPath); });
    } else add(nombre);
    return rutas;
  }

  function archivoCoincideAsset(path, rutas) {
    var low = String(path || "").toLowerCase().replace(/\\/g, "/");
    var base = nombreBase(low);
    if (!/\.(png|webp|jpg|jpeg|xml|json|txt|astc|dbb|dds|ktx|ktx2)$/i.test(base)) return false;
    for (var i = 0; i < rutas.length; i++) {
      var r = rutas[i];
      if (!r) continue;
      if (low.indexOf("/" + r + "/") >= 0 || low.indexOf(r + "/") === 0) return true;
      if (low.indexOf("/" + r + ".") >= 0 || low === r || low.indexOf("/" + r + "/") < 0 && base.replace(/\.[^.]+$/, "") === r.split("/").pop()) return true;
      var hoja = r.split("/").pop();
      if (hoja && hoja.length > 1 && low.indexOf("/" + hoja + "/") >= 0) return true;
    }
    return false;
  }


  var githubAssetsDb = null;
  function abrirCacheGithub() {
    if (githubAssetsDb) return githubAssetsDb;
    githubAssetsDb = new Promise(function (ok, bad) {
      var r = indexedDB.open("gcd-fnf-github-assets", 1);
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains("fnfGithubAssets")) r.result.createObjectStore("fnfGithubAssets");
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { bad(r.error); };
    });
    return githubAssetsDb;
  }
  function cacheGithubGet(key) {
    return abrirCacheGithub().then(function (db) {
      return new Promise(function (ok) {
        var tx = db.transaction("fnfGithubAssets", "readonly");
        var q = tx.objectStore("fnfGithubAssets").get(key);
        q.onsuccess = function () { ok(q.result || null); };
        q.onerror = function () { ok(null); };
      });
    }).catch(function () { return null; });
  }
  function cacheGithubPut(key, blob) {
    return abrirCacheGithub().then(function (db) {
      return new Promise(function (ok) {
        var tx = db.transaction("fnfGithubAssets", "readwrite");
        tx.objectStore("fnfGithubAssets").put(blob, key);
        tx.oncomplete = function () { ok(); };
        tx.onerror = function () { ok(); };
      });
    }).catch(function () {});
  }
  var hxcAnalizadosMod = Object.create(null);

  async function autoImportarHxcMod(mod) {
    if (!mod || !mod.id) return null;
    if (hxcAnalizadosMod[mod.id]) return hxcAnalizadosMod[mod.id];
    var rutas = (mod.paths || []).filter(function (p) { return /\.(hxc|hx|hscript)$/i.test(p); });
    var entradas = [];
    for (var i = 0; i < rutas.length; i++) {
      try {
        var b = await leerArchivo(mod.id, rutas[i]);
        if (!b) continue;
        var txt = await blobTexto(b);
        if (!txt) continue;
        entradas.push({ path: rutas[i], texto: txt });
        var esNkRuta = /(^|\/)scripts\/(notekinds?|notes)\/|(^|\/)gameplay\/notekinds?\//i.test(rutas[i]);
        var esNkClase = /extends\s+[A-Za-z0-9_.]*NoteKind\b|\bScriptedNoteKind\b/.test(txt);
        if ((esNkRuta || esNkClase) && typeof window.nkImportarHxcDesdeMod === "function") {
          window.nkImportarHxcDesdeMod(txt, nombreBase(rutas[i]));
        }
        // rework-36: eventos definidos (SongEvent) o manejados (eventKind == '...') en cualquier .hxc del mod.
        if (typeof window.ieImportarHxcDesdeMod === "function") {
          try { window.ieImportarHxcDesdeMod(txt, nombreBase(rutas[i])); } catch (e) {}
        }
        if (/\bkind\b/.test(txt) && typeof window.nkImportarKindsManejadosDesdeMod === "function") {
          try { window.nkImportarKindsManejadosDesdeMod(txt, nombreBase(rutas[i])); } catch (e) {}
        }
      } catch (e) {}
    }
    var resumen = null;
    if (window.HxcVisualAnalyzer && typeof window.HxcVisualAnalyzer.analizarMod === "function") {
      resumen = window.HxcVisualAnalyzer.analizarMod(mod.id, entradas);
    }
    hxcAnalizadosMod[mod.id] = resumen || { total: entradas.length };
    return hxcAnalizadosMod[mod.id];
  }

  function esModPreview5(mod) {
    var paths = (mod && mod.paths) || [];
    return detectarVersionMod(paths) === "Preview 5";
  }

  async function descargarGithubAssetRama(branch, path) {
    var br = branch || "main";
    var key = (br === "main" ? "" : br + ":") + path;
    var cached = await cacheGithubGet(key);
    if (cached && cached.missing) return null;
    if (cached) return cached;
    try {
      var res = await fetch("https://raw.githubusercontent.com/FunkinCrew/funkin.assets/" + br + "/" + path);
      if (!res.ok) { await cacheGithubPut(key, { missing: true }); return null; }
      var blob = await res.blob();
      await cacheGithubPut(key, blob);
      return blob;
    } catch (e) {
      console.warn("GitHub assets", br, path, e);
      return null;
    }
  }

  function esJsonPatchVSlice(patch) {
    return Array.isArray(patch) && patch.length > 0 && patch.every(function (op) {
      return op && typeof op === "object" && typeof op.op === "string" && typeof op.path === "string";
    });
  }

  function partesRutaPatch(path) {
    if (path === "") return [];
    return String(path).split("/").slice(1).map(function (p) {
      return p.replace(/~1/g, "/").replace(/~0/g, "~");
    });
  }

  function leerRutaPatch(doc, partes) {
    var cur = doc;
    for (var i = 0; i < partes.length; i++) {
      if (cur == null) return undefined;
      cur = cur[partes[i]];
    }
    return cur;
  }

  function aplicarJsonPatchVSlice(base, ops) {
    var doc = base === undefined || base === null ? {} : JSON.parse(JSON.stringify(base));
    ops.forEach(function (op) {
      var kind = String(op.op || "").toLowerCase();
      if (kind === "test") return;
      var partes = partesRutaPatch(op.path);
      if (!partes.length) {
        if (kind === "remove") doc = {};
        else if (kind === "add" || kind === "replace") doc = JSON.parse(JSON.stringify(op.value));
        return;
      }
      var padre = doc;
      for (var i = 0; i < partes.length - 1; i++) {
        var k = partes[i];
        if (padre[k] == null || typeof padre[k] !== "object") padre[k] = /^\d+$/.test(partes[i + 1]) || partes[i + 1] === "-" ? [] : {};
        padre = padre[k];
      }
      var ultimo = partes[partes.length - 1];
      if (kind === "remove") {
        if (Array.isArray(padre)) {
          var ir = parseInt(ultimo, 10);
          if (Number.isFinite(ir)) padre.splice(ir, 1);
        } else if (padre && typeof padre === "object") delete padre[ultimo];
        return;
      }
      if (kind === "copy" || kind === "move") {
        var desde = partesRutaPatch(op.from || "");
        var valor = leerRutaPatch(doc, desde);
        if (kind === "move") {
          var pp = doc;
          for (var j = 0; j < desde.length - 1; j++) pp = pp && pp[desde[j]];
          if (Array.isArray(pp)) pp.splice(parseInt(desde[desde.length - 1], 10), 1);
          else if (pp) delete pp[desde[desde.length - 1]];
        }
        op = { op: "add", value: valor };
        kind = "add";
      }
      if (kind !== "add" && kind !== "replace") return;
      var copia = op.value === undefined ? null : JSON.parse(JSON.stringify(op.value));
      if (Array.isArray(padre)) {
        if (ultimo === "-") padre.push(copia);
        else {
          var ia = parseInt(ultimo, 10);
          if (!Number.isFinite(ia)) return;
          if (kind === "add") padre.splice(ia, 0, copia);
          else padre[ia] = copia;
        }
      } else if (padre && typeof padre === "object") {
        padre[ultimo] = copia;
      }
    });
    return doc;
  }

  function mergeJsonVSlice(base, patch) {
    if (patch === undefined || patch === null) return base;
    if (esJsonPatchVSlice(patch)) return aplicarJsonPatchVSlice(base, patch);
    if (base === undefined || base === null) return JSON.parse(JSON.stringify(patch));
    if (Array.isArray(base) && Array.isArray(patch)) {
      var soloStrings = base.every(function (x) { return typeof x === "string"; }) && patch.every(function (x) { return typeof x === "string"; });
      if (soloStrings) {
        var u = base.slice();
        patch.forEach(function (x) { if (u.indexOf(x) < 0) u.push(x); });
        return u;
      }
      return patch.length ? JSON.parse(JSON.stringify(patch)) : JSON.parse(JSON.stringify(base));
    }
    if (typeof base === "object" && typeof patch === "object" && !Array.isArray(base) && !Array.isArray(patch)) {
      var out = JSON.parse(JSON.stringify(base));
      Object.keys(patch).forEach(function (k) {
        if (k === "events" && Array.isArray(out[k]) && Array.isArray(patch[k])) {
          var vistos = new Set(out[k].map(function (ev) { return JSON.stringify(ev); }));
          patch[k].forEach(function (ev) {
            var s = JSON.stringify(ev);
            if (!vistos.has(s)) { vistos.add(s); out[k].push(ev); }
          });
        } else {
          out[k] = mergeJsonVSlice(out[k], patch[k]);
        }
      });
      return out;
    }
    return JSON.parse(JSON.stringify(patch));
  }

  async function descargarCancionBaseGithub(songId, variacion, preferP5) {
    var id = String(songId || "").trim().toLowerCase();
    if (!id) return null;
    var suf = variacion ? "-" + String(variacion).trim().toLowerCase() : "";
    var ramas = preferP5 ? ["preview/public-playtest", "main"] : ["main", "preview/public-playtest"];
    for (var i = 0; i < ramas.length; i++) {
      var br = ramas[i];
      var pref = br === "preview/public-playtest" ? ("gameplay/songs/" + id + "/") : ("preload/data/songs/" + id + "/");
      var prefAudio = br === "preview/public-playtest" ? ("gameplay/songs/" + id + "/") : ("songs/" + id + "/");
      var metaBlob = suf ? await descargarGithubAssetRama(br, pref + id + "-metadata" + suf + ".json") : null;
      if (!metaBlob) metaBlob = await descargarGithubAssetRama(br, pref + id + "-metadata.json");
      var chartBlob = suf ? await descargarGithubAssetRama(br, pref + id + "-chart" + suf + ".json") : null;
      if (!chartBlob) chartBlob = await descargarGithubAssetRama(br, pref + id + "-chart.json");
      if (metaBlob || chartBlob) {
        var meta = metaBlob ? await jsonSeguro(metaBlob) : null;
        var chart = chartBlob ? await jsonSeguro(chartBlob) : null;
        return { branch: br, prefAudio: prefAudio, meta: meta, chart: chart };
      }
    }
    return null;
  }

  async function descargarAudioCancionGithub(songId, variacion, meta, preferP5) {
    var id = String(songId || "").trim().toLowerCase();
    if (!id) return {};
    var suf = variacion ? "-" + String(variacion).trim().toLowerCase() : "";
    var ch = (meta && meta.playData && meta.playData.characters) || {};
    var pl = String(ch.player || "bf").toLowerCase();
    var op = String(ch.opponent || "dad").toLowerCase();
    var ramas = preferP5 ? ["preview/public-playtest", "main"] : ["main", "preview/public-playtest"];
    var out = { inst: null, player: null, opponent: null };
    for (var i = 0; i < ramas.length; i++) {
      var br = ramas[i];
      var pref = br === "preview/public-playtest" ? ("gameplay/songs/" + id + "/") : ("songs/" + id + "/");
      if (!out.inst) {
        var bInst = (suf && await descargarGithubAssetRama(br, pref + "Inst" + suf + ".ogg")) || await descargarGithubAssetRama(br, pref + "Inst.ogg");
        if (bInst) out.inst = archivoDesdeBlob(bInst, "Inst" + suf + ".ogg");
      }
      if (!out.player) {
        var bPl = (suf && await descargarGithubAssetRama(br, pref + "Voices-" + pl + suf + ".ogg"))
          || await descargarGithubAssetRama(br, pref + "Voices-" + pl + ".ogg")
          || (pl !== "bf" ? await descargarGithubAssetRama(br, pref + "Voices-bf.ogg") : null);
        if (bPl) out.player = archivoDesdeBlob(bPl, "Voices-" + pl + ".ogg");
      }
      if (!out.opponent) {
        var bOp = (suf && await descargarGithubAssetRama(br, pref + "Voices-" + op + suf + ".ogg"))
          || await descargarGithubAssetRama(br, pref + "Voices-" + op + ".ogg")
          || (op !== "dad" ? await descargarGithubAssetRama(br, pref + "Voices-dad.ogg") : null);
        if (bOp) out.opponent = archivoDesdeBlob(bOp, "Voices-" + op + ".ogg");
      }
      if (out.inst) break;
    }
    return out;
  }

  function reiniciarTiempoChartEditor() {
    try {
      if (typeof detenerPlayback === "function") detenerPlayback();
      else if (typeof isPlaying !== "undefined") isPlaying = false;
    } catch (e) {}
    try {
      var ws = document.getElementById("editor-workspace");
      if (ws) ws.scrollTop = 0;
    } catch (e) {}
    try {
      if (typeof audioInst !== "undefined" && audioInst) { audioInst.pause(); audioInst.currentTime = 0; }
      if (typeof audioVoice1 !== "undefined" && audioVoice1) { audioVoice1.pause(); audioVoice1.currentTime = 0; }
      if (typeof audioVoice2 !== "undefined" && audioVoice2) { audioVoice2.pause(); audioVoice2.currentTime = 0; }
    } catch (e) {}
    try {
      var td = document.getElementById("time-display");
      if (td) td.textContent = "00:00.00";
    } catch (e) {}
  }

  async function descargarGithubAsset(path) {
    var cached = await cacheGithubGet(path);
    if (cached && cached.missing) return null;
    if (cached) return cached;
    try {
      var res = await fetch("https://raw.githubusercontent.com/FunkinCrew/funkin.assets/main/" + path);
      if (!res.ok) { await cacheGithubPut(path, { missing: true }); return null; }
      var blob = await res.blob();
      await cacheGithubPut(path, blob);
      return blob;
    } catch (e) {
      console.warn("GitHub assets", path, e);
      return null;
    }
  }
  function basesGithubDeAsset(assetPath) {
    var raw = String(assetPath || "").replace(/\\/g, "/").trim();
    var lib = "";
    var m = raw.match(/^([a-z0-9_-]+):(?!\/)/i);
    var rest = raw;
    if (m) { lib = m[1]; rest = raw.slice(m[0].length); }
    rest = rest.replace(/^\/+/, "").replace(/\.(png|xml|json|astc|dbb|dds)$/i, "");
    var out = [];
    if (lib) out.push(lib + "/images/" + rest);
    else {
      out.push("shared/images/" + rest);
      out.push("preload/images/" + rest);
      if (rest.indexOf("images/") !== 0) out.push(rest);
    }
    return out;
  }
  function archivoGithub(blob, ruta) {
    return marcarRutaArchivo(archivoDesdeBlob(blob, nombreBase(ruta)), ruta);
  }
  async function archivosGithubDeAsset(assetPath) {
    var bases = basesGithubDeAsset(assetPath);
    for (var i = 0; i < bases.length; i++) {
      var base = bases[i];
      var anim = await descargarGithubAsset(base + "/Animation.json");
      if (anim) {
        var out = [archivoGithub(anim, base + "/Animation.json")];
        for (var n = 1; n <= 6; n++) {
          var sj = await descargarGithubAsset(base + "/spritemap" + n + ".json");
          if (!sj) break;
          out.push(archivoGithub(sj, base + "/spritemap" + n + ".json"));
          var sp = await descargarGithubAsset(base + "/spritemap" + n + ".png");
          if (!sp) sp = await descargarGithubAsset(base + "/spritemap" + n + ".astc");
          if (sp) out.push(archivoGithub(sp, base + "/spritemap" + n + (sp && /astc/i.test(sp.type || "") ? ".astc" : ".png")));
        }
        var meta = await descargarGithubAsset(base + "/metadata.json");
        if (meta) out.push(archivoGithub(meta, base + "/metadata.json"));
        return out;
      }
      var xml = await descargarGithubAsset(base + ".xml");
      if (xml) {
        var outx = [archivoGithub(xml, base + ".xml")];
        var imgName = "";
        try {
          var txt = await xml.text();
          var mm = txt.match(/imagePath="([^"]+)"/i);
          if (mm) imgName = mm[1].split("/").pop();
        } catch (e) {}
        var carpeta = base.split("/").slice(0, -1).join("/");
        var img = await descargarGithubAsset(base + ".png");
        var imgRuta = base + ".png";
        if (!img && imgName) {
          img = await descargarGithubAsset(carpeta + "/" + imgName);
          imgRuta = carpeta + "/" + imgName;
        }
        if (!img) {
          img = await descargarGithubAsset(base + ".astc");
          imgRuta = base + ".astc";
        }
        if (img) outx.push(archivoGithub(img, imgRuta));
        return outx;
      }
    }
    return [];
  }
  function rutaLocalDeAsset(paths, assetPath) {
    var lim = limpiarAssetPath(assetPath);
    if (!lim) return false;
    return (paths || []).some(function (p) {
      var low = String(p || "").toLowerCase().replace(/\\/g, "/");
      if (!/\.(png|webp|jpg|jpeg|xml|json|astc|dbb|dds|ktx|ktx2)$/i.test(low)) return false;
      if (/(^|\/)animation\.json$/.test(low) || /spritemap/i.test(nombreBase(low)) || /\.(png|xml|webp|jpg|jpeg|astc|dbb|dds)$/i.test(low)) {
        return low.indexOf("/" + lim + "/") >= 0 || low.indexOf(lim + "/") === 0 || low.indexOf("/" + lim + ".") >= 0;
      }
      return false;
    });
  }
  async function completarAssetsGithub(datos, files, pathsLocales) {
    if (!datos) return files;
    var pedidos = [];
    function add(a) { if (a && pedidos.indexOf(a) < 0) pedidos.push(a); }
    add(datos.assetPath || datos.image);
    (datos.animations || []).forEach(function (an) { if (an && an.assetPath) add(an.assetPath); });
    var rutasActuales = files.map(function (f) { return String(f._gcdRuta || f.webkitRelativePath || f.name || ""); });
    for (var i = 0; i < pedidos.length; i++) {
      if (rutaLocalDeAsset(pathsLocales || rutasActuales, pedidos[i]) || rutaLocalDeAsset(rutasActuales, pedidos[i])) continue;
      var extra = await archivosGithubDeAsset(pedidos[i]);
      extra.forEach(function (f) {
        var r = f._gcdRuta || f.name;
        if (!files.some(function (x) { return (x._gcdRuta || x.name) === r; })) files.push(f);
      });
    }
    return files;
  }
  // Personajes base de FNF bajo demanda (GitHub + caché IndexedDB gcd-fnf-github-assets).
  async function archivosPersonajeFnfGithub(id) {
    var key = String(id || "").toLowerCase();
    var blob = await jsonPersonajeGithub(key);
    if (!blob) return [];
    var datos = {};
    try { datos = JSON.parse(await blobTexto(blob)); } catch (e) { datos = {}; }
    if (datos && datos.character && typeof datos.character === "object" && !datos.animations) datos = datos.character;
    var files = [archivoGithub(blob, "preload/data/characters/" + key + ".json")];
    await completarAssetsGithub(datos, files, []);
    return files;
  }

  async function jsonPersonajeGithub(id) {
    var key = String(id || "").toLowerCase();
    if (!key) return null;
    var blob = await descargarGithubAsset("preload/data/characters/" + key + ".json");
    if (!blob) blob = await descargarGithubAsset("shared/data/characters/" + key + ".json");
    if (!blob) blob = await descargarGithubAsset("data/characters/" + key + ".json");
    return blob;
  }

  async function archivosDePersonajeMod(mod, pj) {
    var blob = await leerArchivo(mod.id, pj.path);
    var datos = {};
    try { datos = JSON.parse(await blobTexto(blob)); } catch (e) {}
    if (datos && datos.character && typeof datos.character === "object" && !datos.animations) datos = datos.character;
    var rutas = rutasAssetPersonaje(datos, pj.nombre);
    var lista = await archivosDelMod(mod);
    var files = [archivoNombrado(blob, pj.path)];
    var carpetaPj = carpetaDe(pj.path).toLowerCase();
    var nombreCarpeta = carpetaPj.split("/").pop();
    var junto = /(^|\/)characters\//.test(carpetaPj + "/") && nombreCarpeta && nombreCarpeta !== "characters";
    lista.forEach(function (a) {
      if (a.path === pj.path) return;
      var low = a.path.toLowerCase();
      var base = nombreBase(low);
      if (!/\.(png|webp|jpg|jpeg|xml|json|txt|astc|dbb|dds|ktx|ktx2)$/i.test(base)) return;
      var enCarpeta = junto && (carpetaDe(low) === carpetaPj || carpetaDe(low).indexOf(carpetaPj + "/") === 0);
      if (enCarpeta || archivoCoincideAsset(a.path, rutas)) files.push(archivoNombrado(a.blob, a.path));
    });
    var pathsLocales = lista.map(function (a) { return a.path; });
    if (junto && files.length > 1) return files;
    await completarAssetsGithub(datos, files, pathsLocales);
    return files;
  }

  function asegurarSelectorPersonajesMod() {
    ["opponent", "player"].forEach(function (lado) {
      var barra = document.querySelector("#char-window-" + lado + " .char-preview-toolbar");
      if (!barra || barra.querySelector(".gcd-rw-pj-mod")) return;
      var sel = document.createElement("select");
      sel.className = "char-anim-select gcd-rw-pj-mod";
      sel.title = "Personajes del mod";
      sel.innerHTML = '<option value="">Personajes del mod</option>';
      sel.addEventListener("focus", async function () {
        var lista = await personajesDelModActivo();
        var actual = sel.value;
        sel.innerHTML = '<option value="">Personajes del mod</option>' + lista.map(function (p, i) {
          return '<option value="' + i + '">' + escapar(p.nombre) + '</option>';
        }).join("");
        sel.value = actual;
        sel._lista = lista;
      });
      sel.addEventListener("change", async function () {
        var lista = sel._lista || await personajesDelModActivo();
        var i = Number(sel.value);
        if (!sel.value || !lista[i]) return;
        var item = lista[i];
        try {
          var files = await archivosDePersonajeMod(item.mod, item);
          var estado = typeof personajesGCD !== "undefined" ? personajesGCD[lado] : null;
          if (!estado || typeof procesarArchivosPersonaje !== "function") return;
          if (typeof abrirVisualizarPersonajes === "function") abrirVisualizarPersonajes();
          estado.importacion = { paso: 1, flujo: "sparrow", desc: null, jsonNombre: "", xmlNombre: "", pngNombre: "", fuentes: [], datos: {}, error: "", aviso: "" };
          await procesarArchivosPersonaje(lado, files);
        } catch (e) {
          console.warn(e);
          toast("No se pudo cargar el personaje del mod.");
        }
      });
      barra.insertBefore(sel, barra.firstChild);
    });
  }

  function init() {
    asegurarVista();
    asegurarBarra();
    engancharSwitchTab();
    engancharSalidasEditor();
    asegurarSelectorPersonajesMod();
    mostrarMenuNuevo();
    var id = modActivoId();
    if (id) window.GCDModActivo = { id: id };

    var obs = new MutationObserver(function () {
      engancharSwitchTab();
      ocultarProyectosViejos();
      actualizarBarra();
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: false });
    var main = document.getElementById("main-menu");
    if (main) obs.observe(main, { attributes: true, attributeFilter: ["class"] });
    var ws = document.getElementById("editor-workspace");
    if (ws) obs.observe(ws, { attributes: true, attributeFilter: ["class"] });
    ["stage-editor", "anim-editor"].forEach(function (eid) {
      var el = document.getElementById(eid);
      if (el) obs.observe(el, { attributes: true, attributeFilter: ["class", "hidden"] });
    });


  function gcdCerrarVistaCarpetaMod() {
    var p = document.getElementById("gcd-vista-carpeta");
    if (p) p.remove();
  }

  function gcdArbolDePaths(paths) {
    var raiz = { nombre: "", carpetas: {}, archivos: [] };
    (paths || []).forEach(function (raw) {
      var p = norm(raw);
      if (!p) return;
      var partes = p.split("/").filter(Boolean);
      var nodo = raiz;
      for (var i = 0; i < partes.length - 1; i++) {
        var n = partes[i];
        if (!nodo.carpetas[n]) nodo.carpetas[n] = { nombre: n, carpetas: {}, archivos: [] };
        nodo = nodo.carpetas[n];
      }
      nodo.archivos.push({ nombre: partes[partes.length - 1], path: p });
    });
    return raiz;
  }

  function gcdContarArchivos(nodo) {
    var n = nodo.archivos.length;
    Object.keys(nodo.carpetas).forEach(function (k) { n += gcdContarArchivos(nodo.carpetas[k]); });
    return n;
  }

  function gcdHtmlArbol(nodo, nivel) {
    var html = "";
    Object.keys(nodo.carpetas).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (k) {
      var c = nodo.carpetas[k];
      html += '<details class="gcd-vc-dir"' + (nivel < 1 ? " open" : "") + '><summary><i class="fa-solid fa-folder"></i> ' + escapar(c.nombre) + ' <small>' + gcdContarArchivos(c) + '</small></summary><div class="gcd-vc-hijos">' + gcdHtmlArbol(c, nivel + 1) + '</div></details>';
    });
    nodo.archivos.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); }).forEach(function (f) {
      html += '<button type="button" class="gcd-vc-file" data-path="' + escapar(f.path) + '"><i class="fa-solid fa-file"></i> ' + escapar(f.nombre) + '</button>';
    });
    return html;
  }

  async function gcdMostrarPreviewCarpeta(mod, path, caja) {
    if (!caja) return;
    caja.innerHTML = '<p class="gcd-vc-vacio">Cargando…</p>';
    var blob = await leerArchivo(mod.id, path);
    if (!blob) { caja.innerHTML = '<p class="gcd-vc-vacio">No se pudo leer el archivo.</p>'; return; }
    var base = nombreBase(path).toLowerCase();
    var titulo = '<div class="gcd-vc-prev-tit">' + escapar(path) + '</div>';
    if (/\.(png|webp|jpg|jpeg|gif|astc|dds|dbb|ktx|ktx2)$/i.test(base)) {
      try {
        var imgBlob = typeof normalizarImagenGCD === "function" ? await normalizarImagenGCD(blob) : blob;
        var url = URL.createObjectURL(imgBlob);
        caja.innerHTML = titulo + '<img class="gcd-vc-img" alt="">';
        var im = caja.querySelector("img");
        im.onload = function () { URL.revokeObjectURL(url); };
        im.onerror = function () { caja.innerHTML = titulo + '<p class="gcd-vc-vacio">No se pudo mostrar la imagen.</p>'; URL.revokeObjectURL(url); };
        im.src = url;
      } catch (e) {
        caja.innerHTML = titulo + '<p class="gcd-vc-vacio">No se pudo mostrar la imagen.</p>';
      }
      return;
    }
    if (/\.(ogg|mp3|wav|m4a|opus)$/i.test(base)) {
      var aurl = URL.createObjectURL(blob);
      caja.innerHTML = titulo + '<audio class="gcd-vc-audio" controls preload="none"></audio>';
      caja.querySelector("audio").src = aurl;
      return;
    }
    if (/\.(json|xml|frag|vert|glsl|txt|hx|hxc|fs|vs|lua|js|css)$/i.test(base)) {
      var texto = await blobTexto(blob);
      if (texto.length > 200000) texto = texto.slice(0, 200000) + "\n…";
      if (/\.json$/i.test(base)) {
        try { texto = JSON.stringify(JSON.parse(texto), null, 2); } catch (e) {}
      }
      caja.innerHTML = titulo + '<pre class="gcd-vc-pre"></pre>';
      caja.querySelector("pre").textContent = texto;
      return;
    }
    caja.innerHTML = titulo + '<p class="gcd-vc-vacio">Sin vista previa para este tipo de archivo.</p>';
  }

  async function gcdAbrirVistaCarpetaMod() {
    gcdCerrarVistaCarpetaMod();
    var panel = document.createElement("div");
    panel.id = "gcd-vista-carpeta";
    panel.innerHTML =
      '<div class="gcd-vc-box">' +
        '<div class="gcd-vc-head"><strong><i class="fa-solid fa-folder-open"></i> Carpeta</strong><span id="gcd-vc-meta"></span><button type="button" data-vc="cerrar">Cerrar</button></div>' +
        '<div class="gcd-vc-body"><div class="gcd-vc-tree" id="gcd-vc-tree"></div><div class="gcd-vc-prev" id="gcd-vc-prev"><p class="gcd-vc-vacio">Toca un archivo para verlo.</p></div></div>' +
      '</div>';
    document.body.appendChild(panel);
    panel.addEventListener("click", function (e) {
      if (e.target === panel || (e.target.closest && e.target.closest("[data-vc=cerrar]"))) gcdCerrarVistaCarpetaMod();
    });
    var id = modActivoId();
    var mod = id ? await leerMod(id) : null;
    var tree = document.getElementById("gcd-vc-tree");
    var meta = document.getElementById("gcd-vc-meta");
    if (!mod) {
      if (tree) tree.innerHTML = '<p class="gcd-vc-vacio">No hay mod importado.</p>';
      var prev = document.getElementById("gcd-vc-prev");
      if (prev) prev.innerHTML = '<p class="gcd-vc-vacio">No hay mod importado.</p>';
      return;
    }
    var paths = mod.paths || [];
    if (meta) meta.textContent = (mod.nombre || "Mod") + " · " + detectarVersionMod(paths);
    if (tree) tree.innerHTML = paths.length ? gcdHtmlArbol(gcdArbolDePaths(paths), 0) : '<p class="gcd-vc-vacio">El mod no tiene archivos.</p>';
    if (tree) tree.addEventListener("click", function (e) {
      var b = e.target.closest("[data-path]");
      if (!b) return;
      tree.querySelectorAll(".gcd-vc-file.on").forEach(function (x) { x.classList.remove("on"); });
      b.classList.add("on");
      gcdMostrarPreviewCarpeta(mod, b.getAttribute("data-path"), document.getElementById("gcd-vc-prev"));
    });
  }
  window.gcdAbrirVistaCarpetaMod = gcdAbrirVistaCarpetaMod;

  function gcdInstalarBotonCarpeta() {
    if (document.getElementById("gcd-vc-style")) return;
    var st = document.createElement("style");
    st.id = "gcd-vc-style";
    st.textContent = "#gcd-vista-carpeta{position:fixed;inset:0;z-index:12200;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:12px}" +
      "#gcd-vista-carpeta .gcd-vc-box{width:min(980px,96vw);height:min(680px,90vh);background:#16161d;color:#f2f2f5;border:1px solid #3a3a48;border-radius:12px;display:flex;flex-direction:column;overflow:hidden}" +
      "#gcd-vista-carpeta .gcd-vc-head{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #333}" +
      "#gcd-vista-carpeta .gcd-vc-head strong{flex:0 0 auto}" +
      "#gcd-vista-carpeta #gcd-vc-meta{flex:1;opacity:.8;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      "#gcd-vista-carpeta .gcd-vc-head button{margin-left:auto;background:#2a2a36;color:#fff;border:1px solid #555;border-radius:8px;padding:6px 10px}" +
      "#gcd-vista-carpeta .gcd-vc-body{flex:1;display:flex;min-height:0}" +
      "#gcd-vista-carpeta .gcd-vc-tree{width:42%;overflow:auto;border-right:1px solid #333;padding:8px}" +
      "#gcd-vista-carpeta .gcd-vc-prev{flex:1;overflow:auto;padding:10px}" +
      "#gcd-vista-carpeta .gcd-vc-dir>summary{cursor:pointer;padding:4px 2px}" +
      "#gcd-vista-carpeta .gcd-vc-dir small{opacity:.65;margin-left:4px}" +
      "#gcd-vista-carpeta .gcd-vc-hijos{padding-left:14px}" +
      "#gcd-vista-carpeta .gcd-vc-file{display:block;width:100%;text-align:left;background:transparent;color:inherit;border:0;padding:4px 6px;border-radius:6px;cursor:pointer}" +
      "#gcd-vista-carpeta .gcd-vc-file.on,#gcd-vista-carpeta .gcd-vc-file:hover{background:#2c3144}" +
      "#gcd-vista-carpeta .gcd-vc-img{max-width:100%;max-height:70vh;image-rendering:auto}" +
      "#gcd-vista-carpeta .gcd-vc-pre{white-space:pre-wrap;word-break:break-word;font-size:12px;margin:0}" +
      "#gcd-vista-carpeta .gcd-vc-audio{width:100%}" +
      "#gcd-vista-carpeta .gcd-vc-vacio{opacity:.75}" +
      "#gcd-vista-carpeta .gcd-vc-prev-tit{font-size:12px;opacity:.8;margin-bottom:8px;word-break:break-all}" +
      "@media (max-width:760px), (orientation:landscape) and (max-height:520px){#gcd-vista-carpeta .gcd-vc-body{flex-direction:column}#gcd-vista-carpeta .gcd-vc-tree{width:100%;max-height:42%;border-right:0;border-bottom:1px solid #333}}";
    document.head.appendChild(st);
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-gcd-carpeta]");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      gcdAbrirVistaCarpetaMod();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.getElementById("gcd-vista-carpeta")) {
        e.preventDefault();
        gcdCerrarVistaCarpetaMod();
      }
    });
  }

    gcdInstalarBotonCarpeta();
    async function obtenerContextoModActivo() {
      var id = modActivoId();
      if (!id) return null;
      var mods = await listarMods();
      var mod = mods.find(function (m) { return m.id === id; });
      if (!mod) return null;
      var archivos = await archivosDelMod(mod);
      return {
        id: mod.id,
        nombre: mod.nombre || mod.id,
        isPreview5: esModPreview5(mod),
        archivos: archivos || []
      };
    }

    function contextoLecturaMod(mod) {
      var originales = new Map();
      (mod.paths || []).forEach(function (path) { originales.set(norm(path), path); });
      return {
        id: mod.id,
        nombre: mod.nombre || mod.id,
        isPreview5: esModPreview5(mod),
        paths: Array.from(originales.keys()),
        rutaLocal: mod.rutaLocal || "",
        leerVarios: function (paths) {
          return abrirDB().then(function (db) {
            var st = db.transaction("files", "readonly").objectStore("files");
            return Promise.all(paths.map(function (path) {
              return reqDone(st.get(mod.id + "/" + (originales.has(path) ? originales.get(path) : path)));
            }));
          });
        },
        leer: function (path) {
          return leerArchivo(mod.id, originales.has(path) ? originales.get(path) : path);
        }
      };
    }

    async function obtenerContextoPruebaFNF() {
      var mods = await listarMods();
      var id = modActivoId();
      var activo = mods.find(function (m) { return m.id === id; });
      return {
        activo: activo ? contextoLecturaMod(activo) : null,
        otros: mods.filter(function (m) { return m.id !== id; }).map(contextoLecturaMod)
      };
    }

    window.ModsReworkGCD = {
      obtenerContextoPruebaFNF: obtenerContextoPruebaFNF,
      abrirNuevo: abrirNuevo,
      abrirTusProyectos: abrirTusProyectos,
      abrirMod: abrirMod,
      archivosPersonajeFnf: archivosPersonajeFnfGithub,
      obtenerContextoModActivo: obtenerContextoModActivo,
      volverAlMenu: volverAlMenu,
      listarMods: listarMods
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
