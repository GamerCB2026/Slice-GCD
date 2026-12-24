/* V0.8.4 BugFix pg30 — Almacén de archivos grandes (playlist y wallpapers).
   Usa OPFS (Origin Private File System: archivos en el almacenamiento interno de la app
   en el APK) y, si no existe, IndexedDB con Blobs (también en disco, nunca localStorage).
   Metadatos pequeños en IndexedDB "gcd-almacen" (store "meta"). */
(function () {
  "use strict";
  var DB = "gcd-almacen", VER = 1;
  var _db = null, _opfs = null, _opfsProbado = false;
  function abrirDB() {
    if (_db) return Promise.resolve(_db);
    if (_abriendo) return _abriendo;
    _abriendo = abrirUnaVez().then(function (d) { _abriendo = null; return d; }, function (e) {
      // Reintento: la WebView a veces falla al abrir la base justo al arrancar.
      return new Promise(function (r) { setTimeout(r, 250); }).then(abrirUnaVez).then(
        function (d) { _abriendo = null; return d; },
        function (e2) { _abriendo = null; throw e2 || e; });
    });
    return _abriendo;
  }
  var _abriendo = null;
  function abrirUnaVez() {
    return new Promise(function (ok, bad) {
      if (!window.indexedDB) return bad(new Error("IndexedDB no disponible"));
      var r = indexedDB.open(DB, VER);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs");
        if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta");
      };
      r.onsuccess = function () { _db = r.result; _db.onversionchange = function () { try { _db.close(); } catch (e) {} _db = null; };
        _db.onclose = function () { _db = null; };
        ok(_db); };
      r.onblocked = function () { bad(new Error("IndexedDB bloqueada")); };
      r.onerror = function () { bad(r.error); };
    });
  }
  function tx(store, modo, fn) {
    return abrirDB().then(function (d) {
      return new Promise(function (ok, bad) {
        var t = d.transaction(store, modo), s = t.objectStore(store), res;
        var q = fn(s);
        if (q) q.onsuccess = function () { res = q.result; };
        t.oncomplete = function () { ok(res); };
        t.onerror = t.onabort = function () { bad(t.error || new Error("IDB")); };
      });
    });
  }
  function opfs() {
    if (_opfsProbado) return Promise.resolve(_opfs);
    _opfsProbado = true;
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return Promise.resolve(null);
      return navigator.storage.getDirectory().then(function (root) {
        return root.getDirectoryHandle("gcd", { create: true });
      }).then(function (dir) {
        // Prueba de escritura real (algunas WebView exponen getDirectory sin createWritable).
        return dir.getFileHandle("__probe", { create: true }).then(function (fh) {
          if (!fh.createWritable) throw new Error("sin createWritable");
          return fh.createWritable().then(function (w) { return w.write(new Blob(["ok"])).then(function () { return w.close(); }); });
        }).then(function () { _opfs = dir; return dir; });
      }).catch(function () { _opfs = null; return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  // Sin move(): si no se puede leer el temporal, el original queda intacto.
  function reemplazarCopiando(dir, tmp, fin) {
    return dir.getFileHandle(tmp).then(function (t) { return t.getFile(); }).then(function (f) { return f.arrayBuffer(); }).then(function (buf) {
      return dir.getFileHandle(fin, { create: true }).then(function (fh) {
        return fh.createWritable().then(function (w) { return w.write(buf).then(function () { return w.close(); }); });
      });
    }).then(function () { return dir.removeEntry(tmp).catch(function () {}); });
  }
  function nombreSeguro(ns, id) { return (ns + "__" + id).replace(/[^\w.-]/g, "_"); }
  function pedirPersistencia() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {} }

  // Copia de respaldo de metadatos pequeños (listas de wallpapers/playlists, sin archivos).
  function respaldoLeer(k) { try { var t = localStorage.getItem("gcd-meta-bak-" + k); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function respaldoGuardar(k, v) { try { localStorage.setItem("gcd-meta-bak-" + k, JSON.stringify(v)); } catch (e) {} }

  var Almacen = {
    uid: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
    put: function (ns, id, blob) {
      pedirPersistencia();
      return opfs().then(function (dir) {
        if (dir) {
          // Escritura atómica: se escribe un temporal y luego se reemplaza (move), así un fallo
          // (sin espacio, app cerrada) nunca deja el archivo original truncado o vacío.
          var fin = nombreSeguro(ns, id), tmp = fin + ".__tmp";
          return dir.getFileHandle(tmp, { create: true }).then(function (fh) {
            return fh.createWritable().then(function (w) {
              return w.write(blob).then(function () { return w.close(); }, function (e) { try { w.abort(); } catch (x) {} throw e; });
            }).then(function () {
              if (typeof fh.move === "function") return fh.move(fin).catch(function () { return reemplazarCopiando(dir, tmp, fin); });
              return reemplazarCopiando(dir, tmp, fin);
            });
          }).then(function () { return "opfs"; }, function (e) {
            return dir.removeEntry(tmp).catch(function () {}).then(function () { throw e; });
          });
        }
        return tx("blobs", "readwrite", function (s) { return s.put(blob, ns + "/" + id); }).then(function () { return "idb"; });
      });
    },
    get: function (ns, id) {
      return opfs().then(function (dir) {
        var deIdb = function () { return tx("blobs", "readonly", function (s) { return s.get(ns + "/" + id); }).then(function (b) { return b || null; }); };
        if (!dir) return deIdb();
        return dir.getFileHandle(nombreSeguro(ns, id)).then(function (fh) { return fh.getFile(); }).then(function (f) {
          if (f && f.size > 0) return f;
          return deIdb().then(function (b) { return b || f || null; });
        }).catch(deIdb);
      });
    },
    del: function (ns, id) {
      return opfs().then(function (dir) {
        var p = dir ? dir.removeEntry(nombreSeguro(ns, id)).catch(function () {}) : Promise.resolve();
        return p.then(function () { return tx("blobs", "readwrite", function (s) { return s.delete(ns + "/" + id); }).catch(function () {}); });
      });
    },
    metaGet: function (k, def) {
      return tx("meta", "readonly", function (s) { return s.get(k); }).then(function (v) {
        if (v != null) return v;
        var r = respaldoLeer(k);
        if (r != null) { tx("meta", "readwrite", function (s) { return s.put(r, k); }).catch(function () {}); return r; }
        return def;
      }, function (e) {
        // Error de lectura: usar la copia de respaldo si existe; si no, rechazar (nunca tratar como "vacío").
        var r = respaldoLeer(k);
        if (r != null) return r;
        throw e;
      });
    },
    metaSet: function (k, v) {
      var copia; try { copia = JSON.parse(JSON.stringify(v)); } catch (e) { copia = v; }
      return tx("meta", "readwrite", function (s) { return s.put(copia, k); }).then(function () { respaldoGuardar(k, copia); });
    },
    modo: function () { return opfs().then(function (d) { return d ? "opfs" : "idb"; }); }
  };
  window.AlmacenGCD = Almacen;
})();
