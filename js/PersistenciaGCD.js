/* Slice GCD V0.9.0 B2 — Persistencia permanente (IndexedDB mirror + storage.persist + protección contra pérdida/cuota). */
(function () {
  "use strict";
  var DB_NAME = "gcd-persistencia-v1";
  var STORE = "kv";
  var dbProm = null;
  var memFallback = Object.create(null);
  var pending = Object.create(null);
  var flushTimer = 0;

  // Pedir almacenamiento persistente al navegador / WebView para evitar limpieza automática.
  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      navigator.storage.persist().catch(function () {});
    }
  } catch (e) {}

  function esClaveImportante(k) {
    if (!k || typeof k !== "string") return false;
    if (k.indexOf("__") === 0) return false;
    return /^(fnf_|gcd[_-]|stg[_-]|ae[_-]|ce[_-]|shd[_-]|stage|anim|camera|shader|theme|lang|idioma|eventos|notas|nk_|chart)/i.test(k);
  }

  function openDB() {
    if (dbProm) return dbProm;
    dbProm = new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error("Sin IndexedDB"));
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { dbProm = null; reject(req.error); };
    });
    return dbProm;
  }

  function flushPending() {
    flushTimer = 0;
    var keys = Object.keys(pending);
    if (!keys.length) return;
    var batch = pending;
    pending = Object.create(null);
    openDB().then(function (db) {
      var tx = db.transaction(STORE, "readwrite");
      var st = tx.objectStore(STORE);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], entry = batch[k];
        if (entry.del) st.delete(k);
        else st.put({ v: entry.v, t: Date.now() }, k);
      }
    }).catch(function () {});
  }

  function scheduleMirror(k, v, del) {
    if (!esClaveImportante(k)) return;
    pending[k] = del ? { del: true } : { v: v, del: false };
    if (!flushTimer) flushTimer = setTimeout(flushPending, 120);
  }

  // Interceptar localStorage para respaldo automático en IndexedDB y protección ante QuotaExceededError.
  try {
    var origSet = Storage.prototype.setItem;
    var origGet = Storage.prototype.getItem;
    var origRem = Storage.prototype.removeItem;

    Storage.prototype.setItem = function (k, v) {
      var str = String(v);
      if (this === window.localStorage && esClaveImportante(k)) {
        memFallback[k] = str;
        scheduleMirror(k, str, false);
      }
      try {
        return origSet.call(this, k, str);
      } catch (err) {
        // Cuota llena: ya quedó guardado en IndexedDB + memoria sin romper el editor.
        if (this === window.localStorage && esClaveImportante(k)) {
          console.warn("[PersistenciaGCD] localStorage lleno para " + k + "; respaldado en IndexedDB.");
          flushPending();
          return;
        }
        throw err;
      }
    };

    Storage.prototype.getItem = function (k) {
      var val = null;
      try { val = origGet.call(this, k); } catch (e) {}
      if (val !== null) return val;
      if (this === window.localStorage && Object.prototype.hasOwnProperty.call(memFallback, k)) {
        return memFallback[k];
      }
      return null;
    };

    Storage.prototype.removeItem = function (k) {
      if (this === window.localStorage && esClaveImportante(k)) {
        delete memFallback[k];
        scheduleMirror(k, "", true);
      }
      try { return origRem.call(this, k); } catch (e) {}
    };

    // Al arrancar: restaurar claves que el sistema/navegador haya borrado de localStorage
    // y respaldar claves existentes que aún no estaban en IndexedDB.
    openDB().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(STORE, "readonly");
        var st = tx.objectStore(STORE);
        var restored = 0;
        var req = st.openCursor();
        req.onsuccess = function () {
          var cur = req.result;
          if (!cur) { resolve(restored); return; }
          var k = cur.key, rec = cur.value;
          if (typeof k === "string" && rec && typeof rec.v === "string") {
            var actual = null;
            try { actual = origGet.call(window.localStorage, k); } catch (e) {}
            var vacioActual = actual === null || actual === "" || actual === "[]" || actual === "{}";
            var tieneDatos = rec.v && rec.v !== "[]" && rec.v !== "{}";
            if (actual === null || (vacioActual && tieneDatos)) {
              memFallback[k] = rec.v;
              try { origSet.call(window.localStorage, k, rec.v); } catch (e) {}
              restored++;
            }
          }
          cur.continue();
        };
        req.onerror = function () { resolve(restored); };
      });
    }).then(function (restored) {
      // Sembrar en IDB cualquier clave importante que ya exista en localStorage
      try {
        for (var i = 0; i < window.localStorage.length; i++) {
          var k = window.localStorage.key(i);
          if (esClaveImportante(k)) {
            var v = origGet.call(window.localStorage, k);
            if (typeof v === "string" && v.length) scheduleMirror(k, v, false);
          }
        }
      } catch (e) {}
      if (restored > 0) {
        try { window.dispatchEvent(new CustomEvent("gcd-persistencia-restaurada", { detail: { count: restored } })); } catch (e) {}
        if (typeof window.renderizarProyectosArchivados === "function") {
          try { window.renderizarProyectosArchivados(); } catch (e) {}
        }
      }
    }).catch(function () {});

    window.addEventListener("pagehide", flushPending);
    document.addEventListener("visibilitychange", function () { if (document.hidden) flushPending(); });
  } catch (e) {
    console.warn("[PersistenciaGCD]", e);
  }
})();
