/* =====================================================================
   HxcVisualAnalyzer.js — Motor ligero y determinista de analisis .hxc
   Analiza scripts Haxe (.hxc) del mod una sola vez al cargarlo (sin eval)
   para reflejar efectos visuales en Chart Editor, Animation Editor,
   Stage Editor y Camera Editor.
   ===================================================================== */
(function () {
  "use strict";

  var cacheMods = Object.create(null);
  var modActivoId = null;

  var DIRS_CANTO = ["singLEFT", "singDOWN", "singUP", "singRIGHT"];

  // Notekinds nativos de FNF V-Slice (v0.8.7 + Preview 5 / v0.9)
  var NATIVOS = {
    noanim: { cancelar: true },
    alt: { sufijo: "-alt" },
    mom: { sufijo: "-mom", fallbackSufijo: "-alt" },
    hey: { anim: "hey" },
    cheer: { anim: "cheer" },
    censor: { sufijo: "-censor", anim: "censor" },
    ugh: { anim: "ugh" },
    hehprettygood: { anim: "hehPrettyGood" },
    "weekend-1-cockgun": { anim: "cock" },
    "weekend-1-firegun": { anim: "shoot" },
    "weekend-1-lightcan": { anim: "lightCan" },
    "weekend-1-kickcan": { anim: "kickCan" },
    "weekend-1-kneecan": { anim: "kneeCan" },
    "weekend-1-picoburst": { anim: "burpShit" },
    "weekend-1-blockhigh": { anim: "blockHigh" },
    "weekend-1-blocklow": { anim: "blockLow" },
    "weekend-1-blockspin": { anim: "blockSpin" },
    "weekend-1-dodgelow": { anim: "dodgeLow" },
    "weekend-1-dodgespin": { anim: "dodgeSpin" },
    "weekend-1-fakeout": { anim: "fakeout" },
    "weekend-1-hithigh": { anim: "hitHigh" },
    "weekend-1-hitlow": { anim: "hitLow" },
    "weekend-1-hitspin": { anim: "hitSpin" },
    "weekend-1-idle": { anim: "idle" },
    "weekend-1-punchhigh": { anim: "punchHigh1" },
    "weekend-1-punchlow": { anim: "punchLow1" },
    "weekend-1-taunt": { anim: "taunt" },
    "weekend-1-tauntforce": { anim: "taunt" }
  };

  function limpiarComentarios(src) {
    return String(src || "")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1 ");
  }

  function nombreBaseSinExt(path) {
    return String(path || "").replace(/\\/g, "/").split("/").pop().replace(/\.[^.]+$/, "");
  }

  function extraerBloque(texto, inicio) {
    var i = texto.indexOf("{", inicio);
    if (i < 0) return "";
    var nivel = 0;
    for (var j = i; j < texto.length; j++) {
      var ch = texto[j];
      if (ch === "{") nivel++;
      else if (ch === "}") {
        nivel--;
        if (nivel === 0) return texto.slice(i + 1, j);
      }
    }
    return texto.slice(i + 1);
  }

  function extraerFuncion(texto, nombreFn) {
    var re = new RegExp("function\\s+" + nombreFn + "\\s*\\([^)]*\\)", "i");
    var m = re.exec(texto);
    if (!m) return "";
    return extraerBloque(texto, m.index + m[0].length);
  }

  function leerNum(s, def) {
    var n = parseFloat(s);
    return Number.isFinite(n) ? n : def;
  }

  function leerColorHex(raw) {
    var m = String(raw || "").match(/0x([0-9a-f]{6,8})/i);
    if (!m) return null;
    var hex = m[1];
    if (hex.length === 8) hex = hex.slice(2);
    return "#" + hex.toUpperCase();
  }

  function analizarNoteKind(texto, path) {
    var res = [];
    var classRe = /class\s+([A-Za-z0-9_]+)\s+extends\s+([A-Za-z0-9_.]+)/g;
    var m;
    var encontrados = [];
    while ((m = classRe.exec(texto)) !== null) {
      var padre = m[2].split(".").pop();
      if (/NoteKind$/i.test(padre)) {
        encontrados.push({ nombre: m[1], padre: padre, cuerpo: extraerBloque(texto, m.index + m[0].length) });
      }
    }
    if (!encontrados.length && /notekinds?\//i.test(path)) {
      encontrados.push({ nombre: nombreBaseSinExt(path), padre: "NoteKind", cuerpo: texto });
    }
    encontrados.forEach(function (cl) {
      var c = cl.cuerpo || texto;
      var sup = /super\s*\(\s*['"]([^'"]+)['"]([^)]*)\)/.exec(c);
      var id = sup ? sup[1].trim() : "";
      if (!id) {
        var nkProp = /noteKind\s*=\s*['"]([^'"]+)['"]/.exec(c);
        if (nkProp) id = nkProp[1].trim();
      }
      if (!id) id = nombreBaseSinExt(path);
      var regla = {
        id: id,
        path: path,
        clase: cl.nombre,
        cancelar: false,
        miss: false,
        sufijo: "",
        anim: "",
        ladoObjetivo: ""
      };
      if (sup && sup[2]) {
        var args = sup[2].split(",").map(function (x) { return x.trim(); });
        if (args[4] === "true") regla.cancelar = true;
        if (args[5] && /^['"][^'"]+['"]$/.test(args[5])) regla.sufijo = args[5].slice(1, -1);
      }
      var fnHit = extraerFuncion(c, "onNoteHit") || extraerFuncion(c, "onNoteIncoming") || c;
      if (/\bevent\s*\.\s*cancelEvent\s*\(|\bevent\s*\.\s*cancel\s*\(|\bnoAnim\s*=\s*true|\bcancelAnim\s*=\s*true/i.test(fnHit)) {
        regla.cancelar = true;
      }
      if (/playSingAnimation\s*\([^,)]+,\s*true\b/i.test(fnHit) || (/miss/i.test(id) && /playSingAnimation|playAnimation/i.test(fnHit))) {
        regla.miss = true;
      }
      var mAnim = /playAnimation\s*\(\s*['"]([^'"]+)['"]/i.exec(fnHit);
      if (mAnim) {
        regla.anim = mAnim[1];
        if (/miss$/i.test(mAnim[1])) regla.miss = true;
      }
      if (/playAnimation\s*\([^)]*['"]miss['"]/i.test(fnHit) || /sing[A-Z]+\s*\+\s*['"]miss['"]/i.test(fnHit)) {
        regla.miss = true;
      }
      var mSuf = /(?:animationSuffix|suffix|animSuffix)\s*=\s*['"]([^'"]+)['"]/i.exec(fnHit);
      if (mSuf) regla.sufijo = mSuf[1];
      if (/['"]-alt['"]/.test(fnHit) && !regla.sufijo) regla.sufijo = "-alt";
      if (/\bopponent\b|\bgetOpponent\s*\(/i.test(fnHit)) regla.ladoObjetivo = "opponent";
      else if (/\bplayer\b|\bgetBoyfriend\s*\(/i.test(fnHit)) regla.ladoObjetivo = "player";
      else if (/\bgirlfriend\b|\bgetGirlfriend\s*\(/i.test(fnHit)) regla.ladoObjetivo = "girlfriend";
      if (regla.anim || regla.miss || regla.sufijo) regla.cancelar = false;
      res.push(regla);
    });
    return res;
  }

  function analizarPersonaje(texto, path) {
    var m = /class\s+([A-Za-z0-9_]+)\s+extends\s+([A-Za-z0-9_.]+)/.exec(texto);
    var padre = m ? m[2].split(".").pop() : "";
    var esChar = /Character$/i.test(padre) || /(^|\/)characters\//i.test(path);
    if (!esChar) return null;
    var sup = /super\s*\(\s*['"]([^'"]+)['"]/.exec(texto);
    var id = (sup ? sup[1] : nombreBaseSinExt(path)).trim().toLowerCase();
    var ov = {
      id: id,
      path: path,
      alpha: null,
      scale: null,
      flipX: null,
      color: null,
      singTime: null,
      animationSuffix: "",
      animInicial: "",
      porKind: Object.create(null)
    };
    var mAlpha = /(?:this\.)?alpha\s*=\s*([0-9]*\.?[0-9]+)/.exec(texto);
    if (mAlpha) ov.alpha = Math.max(0, Math.min(1, leerNum(mAlpha[1], 1)));
    var mScaleSet = /(?:this\.)?scale\.set\s*\(\s*([0-9]*\.?[0-9]+)(?:\s*,\s*([0-9]*\.?[0-9]+))?\s*\)/.exec(texto);
    if (mScaleSet) ov.scale = leerNum(mScaleSet[1], 1);
    else {
      var mScale = /(?:this\.)?scale\s*=\s*([0-9]*\.?[0-9]+)/.exec(texto);
      if (mScale) ov.scale = leerNum(mScale[1], 1);
    }
    var mFlip = /(?:this\.)?flipX\s*=\s*(true|false)/.exec(texto);
    if (mFlip) ov.flipX = mFlip[1] === "true";
    var mColor = /(?:this\.)?color\s*=\s*(0x[0-9a-f]{6,8})/i.exec(texto);
    if (mColor) ov.color = leerColorHex(mColor[1]);
    var mSing = /(?:this\.)?singTime\s*=\s*([0-9]*\.?[0-9]+)/.exec(texto);
    if (mSing) ov.singTime = leerNum(mSing[1], null);
    var mSuf = /(?:this\.)?animationSuffix\s*=\s*['"]([^'"]+)['"]/.exec(texto);
    if (mSuf) ov.animationSuffix = mSuf[1];
    var fnCreate = extraerFuncion(texto, "onCreate") || extraerFuncion(texto, "new");
    var mInit = /playAnimation\s*\(\s*['"]([^'"]+)['"]/i.exec(fnCreate);
    if (mInit) ov.animInicial = mInit[1];

    var fnHit = extraerFuncion(texto, "onNoteHit") || "";
    var kindRe = /kind\s*==\s*['"]([^'"]+)['"][^{]*\{([^}]*)\}/g;
    var km;
    while ((km = kindRe.exec(fnHit)) !== null) {
      var kId = km[1].trim().toLowerCase();
      var body = km[2];
      var ma = /playAnimation\s*\(\s*['"]([^'"]+)['"]/i.exec(body);
      var cancel = /cancelEvent|cancel\s*\(/i.test(body);
      var miss = /playSingAnimation\s*\([^,)]+,\s*true/i.test(body);
      ov.porKind[kId] = { anim: ma ? ma[1] : "", cancelar: cancel && !ma && !miss, miss: miss };
    }
    return ov;
  }

  function analizarStage(texto, path) {
    var m = /class\s+([A-Za-z0-9_]+)\s+extends\s+([A-Za-z0-9_.]+)/.exec(texto);
    var padre = m ? m[2].split(".").pop() : "";
    var esStage = /Stage$/i.test(padre) || /(^|\/)stages\//i.test(path);
    if (!esStage) return null;
    var sup = /super\s*\(\s*['"]([^'"]+)['"]/.exec(texto);
    var id = (sup ? sup[1] : nombreBaseSinExt(path)).trim().toLowerCase();
    var props = Object.create(null);
    var shaders = [];

    function getProp(nombre) {
      var key = String(nombre || "").trim();
      if (!key) return null;
      if (!props[key]) props[key] = {};
      return props[key];
    }

    var alias = Object.create(null);
    var aliasRe = /(?:var\s+)?([A-Za-z0-9_]+)\s*=\s*getNamedProp\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    var am;
    while ((am = aliasRe.exec(texto)) !== null) {
      alias[am[1]] = am[2];
    }

    function aplicarAsignaciones(patronObj, resolverNombre) {
      var reProp = new RegExp(patronObj + "\\.([A-Za-z0-9_]+)(?:\\.set)?\\s*(?:=\\s*([^;\\n]+)|\\(([^)]*)\\))", "g");
      var pm;
      while ((pm = reProp.exec(texto)) !== null) {
        var target = resolverNombre(pm);
        var pr = getProp(target);
        if (!pr) continue;
        var campo = pm[2];
        var val = (pm[3] || pm[4] || "").trim();
        if (campo === "alpha") {
          var al = leerNum(val, null);
          if (al !== null) pr.alpha = Math.max(0, Math.min(1, al));
        } else if (campo === "visible") {
          if (val === "false" || val === "true") pr.visible = val === "true";
        } else if (campo === "zIndex") {
          var zi = leerNum(val, null);
          if (zi !== null) pr.zIndex = zi;
        } else if (campo === "color") {
          var col = leerColorHex(val);
          if (col) pr.color = col;
        } else if (campo === "blend") {
          var mb = /['"]?([A-Za-z0-9_]+)['"]?/.exec(val);
          if (mb) pr.blend = mb[1].toUpperCase();
        } else if (campo === "scale" || campo === "scrollFactor") {
          var parts = val.split(",").map(function (x) { return leerNum(x.trim(), null); }).filter(function (x) { return x !== null; });
          if (parts.length) {
            if (campo === "scale") pr.scale = [parts[0], parts.length > 1 ? parts[1] : parts[0]];
            else pr.scroll = [parts[0], parts.length > 1 ? parts[1] : parts[0]];
          }
        } else if (campo === "playAnimation") {
          var ma = /['"]([^'"]+)['"]/.exec(val);
          if (ma) pr.anim = ma[1];
        } else if (campo === "shader") {
          var ms = /FlxRuntimeShader\s*\(\s*['"]([^'"]+)['"]|new\s+([A-Za-z0-9_]+Shader)/i.exec(val);
          if (ms) {
            pr.shader = ms[1] || ms[2];
            if (shaders.indexOf(pr.shader) < 0) shaders.push(pr.shader);
          }
        }
      }
    }

    aplicarAsignaciones("getNamedProp\\s*\\(\\s*['\"]([^'\"]+)['\"]\\s*\\)", function (pm) { return pm[1]; });
    Object.keys(alias).forEach(function (v) {
      aplicarAsignaciones("\\b(" + v + ")\\b", function () { return alias[v]; });
    });

    var shRe = /new\s+(?:FlxRuntimeShader\s*\(\s*['"]([^'"]+)['"]|([A-Za-z0-9_]+Shader))/g;
    var sm;
    while ((sm = shRe.exec(texto)) !== null) {
      var sn = sm[1] || sm[2];
      if (sn && shaders.indexOf(sn) < 0) shaders.push(sn);
    }

    return { id: id, path: path, props: props, shaders: shaders };
  }

  function analizarCancionOEvento(texto, path) {
    var m = /class\s+([A-Za-z0-9_]+)\s+extends\s+([A-Za-z0-9_.]+)/.exec(texto);
    var padre = m ? m[2].split(".").pop() : "";
    if (!/(Song|SongEvent|ScriptedSongEvent)$/i.test(padre) && !/(^|\/)(songs|events)\//i.test(path)) return null;
    var sup = /super\s*\(\s*['"]([^'"]+)['"]/.exec(texto);
    var id = (sup ? sup[1] : nombreBaseSinExt(path)).trim().toLowerCase();
    var anims = [];
    var anRe = /playAnimation\s*\(\s*['"]([^'"]+)['"]/g;
    var am;
    while ((am = anRe.exec(texto)) !== null) {
      if (anims.indexOf(am[1]) < 0) anims.push(am[1]);
    }
    return { id: id, path: path, tipo: /Event/i.test(padre) ? "event" : "song", anims: anims };
  }

  function analizarMod(modId, entradas) {
    if (!modId) return null;
    var data = {
      modId: modId,
      notekinds: Object.create(null),
      characters: Object.create(null),
      stages: Object.create(null),
      songs: Object.create(null),
      total: 0
    };
    (entradas || []).forEach(function (e) {
      if (!e || !e.texto) return;
      var limpio = limpiarComentarios(e.texto);
      var path = String(e.path || "");
      data.total++;

      var nks = analizarNoteKind(limpio, path);
      nks.forEach(function (nk) {
        data.notekinds[nk.id.toLowerCase()] = nk;
      });

      var ch = analizarPersonaje(limpio, path);
      if (ch) data.characters[ch.id] = ch;

      var st = analizarStage(limpio, path);
      if (st) data.stages[st.id] = st;

      var sg = analizarCancionOEvento(limpio, path);
      if (sg) data.songs[sg.id] = sg;
    });
    cacheMods[modId] = data;
    modActivoId = modId;
    return data;
  }

  function obtenerResumen(modId) {
    var id = modId || modActivoId;
    return (id && cacheMods[id]) || null;
  }

  function tieneAnim(anims, nombre) {
    if (!anims || !nombre) return false;
    if (typeof anims.has === "function") return anims.has(nombre);
    return !!anims[nombre];
  }

  function resolverAnimacionNota(kind, direccion, lado, personajeNombre, animsDisponibles) {
    var base = DIRS_CANTO[direccion] || "singLEFT";
    var kRaw = String(kind || "").trim();
    var kLow = kRaw.toLowerCase();
    var res = obtenerResumen();

    var chOv = obtenerOverridesPersonaje(personajeNombre);
    if (chOv && kLow && chOv.porKind && chOv.porKind[kLow]) {
      var ck = chOv.porKind[kLow];
      if (ck.cancelar) return { cancelar: true, anim: null };
      if (ck.anim && (!animsDisponibles || tieneAnim(animsDisponibles, ck.anim))) return { cancelar: false, anim: ck.anim };
      if (ck.miss) {
        var cm = base + "miss";
        return { cancelar: false, anim: (!animsDisponibles || tieneAnim(animsDisponibles, cm)) ? cm : base, miss: true };
      }
    }

    if (!kLow || kLow === "normal") {
      if (chOv && chOv.animationSuffix) {
        var conSuf = base + chOv.animationSuffix;
        if (!animsDisponibles || tieneAnim(animsDisponibles, conSuf)) return { cancelar: false, anim: conSuf };
      }
      return { cancelar: false, anim: base };
    }

    var nk = res && res.notekinds[kLow];
    if (nk) {
      if (nk.cancelar) return { cancelar: true, anim: null };
      if (nk.miss) {
        var mAnim = base + "miss";
        if (!animsDisponibles || tieneAnim(animsDisponibles, mAnim)) return { cancelar: false, anim: mAnim, miss: true };
        var mAnimAlt = base + "Miss";
        if (animsDisponibles && tieneAnim(animsDisponibles, mAnimAlt)) return { cancelar: false, anim: mAnimAlt, miss: true };
      }
      if (nk.anim && (!animsDisponibles || tieneAnim(animsDisponibles, nk.anim))) {
        return { cancelar: false, anim: nk.anim };
      }
      if (nk.sufijo) {
        var sAnim = base + nk.sufijo;
        if (!animsDisponibles || tieneAnim(animsDisponibles, sAnim)) return { cancelar: false, anim: sAnim };
      }
      return { cancelar: false, anim: base };
    }

    var nat = NATIVOS[kLow];
    if (nat) {
      if (nat.cancelar) return { cancelar: true, anim: null };
      if (nat.anim && (!animsDisponibles || tieneAnim(animsDisponibles, nat.anim))) {
        return { cancelar: false, anim: nat.anim };
      }
      if (nat.sufijo) {
        var nAnim = base + nat.sufijo;
        if (!animsDisponibles || tieneAnim(animsDisponibles, nAnim)) return { cancelar: false, anim: nAnim };
        if (nat.fallbackSufijo) {
          var fb = base + nat.fallbackSufijo;
          if (tieneAnim(animsDisponibles, fb)) return { cancelar: false, anim: fb };
        }
      }
    }

    return { cancelar: false, anim: base };
  }

  function obtenerOverridesPersonaje(nombrePersonaje) {
    var res = obtenerResumen();
    if (!res || !nombrePersonaje) return null;
    var key = String(nombrePersonaje).trim().toLowerCase().replace(/\.json$/i, "");
    return res.characters[key] || null;
  }

  function obtenerOverridesStage(nombreStage) {
    var res = obtenerResumen();
    if (!res || !nombreStage) return null;
    var key = String(nombreStage).trim().toLowerCase().replace(/\.json$/i, "");
    return res.stages[key] || null;
  }

  function aplicarOverridesStage(data, nombreStage) {
    if (!data || !Array.isArray(data.props)) return data;
    var ov = obtenerOverridesStage(nombreStage || data.name);
    if (!ov || !ov.props) return data;
    var copia = JSON.parse(JSON.stringify(data));
    copia.props.forEach(function (pr) {
      if (!pr || !pr.name) return;
      var modP = ov.props[pr.name] || ov.props[String(pr.name).toLowerCase()];
      if (!modP) return;
      if (typeof modP.alpha === "number") pr.alpha = modP.alpha;
      if (typeof modP.visible === "boolean") pr.visible = modP.visible;
      if (typeof modP.zIndex === "number") pr.zIndex = modP.zIndex;
      if (modP.color) pr.color = modP.color;
      if (modP.blend) pr.blend = modP.blend;
      if (Array.isArray(modP.scale)) pr.scale = modP.scale.slice();
      if (Array.isArray(modP.scroll)) pr.scroll = modP.scroll.slice();
      if (modP.anim) pr.startingAnimation = modP.anim;
      if (modP.shader) pr._hxcShader = modP.shader;
    });
    if (ov.shaders && ov.shaders.length) copia._hxcShaders = ov.shaders.slice();
    return copia;
  }

  window.HxcVisualAnalyzer = {
    analizarMod: analizarMod,
    obtenerResumen: obtenerResumen,
    resolverAnimacionNota: resolverAnimacionNota,
    obtenerOverridesPersonaje: obtenerOverridesPersonaje,
    obtenerOverridesStage: obtenerOverridesStage,
    aplicarOverridesStage: aplicarOverridesStage
  };
})();
