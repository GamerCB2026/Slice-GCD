/* =====================================================================
 * Slice GCD V0.9.1 — MenuReworkGCD.js
 * Nuevo menú principal horizontal organizado por catálogo de spritemaps.
 *
 * Mapeo exacto de estados de cada spritemap (Interfaz/Fondos/Iconos):
 *   - up    (o "idle" en Dow) : Estado normal en reposo (referente visual).
 *   - right                   : Al pasar el mouse por encima (hover).
 *   - down                    : Al presionar / hacer clic, y luego vuelve a up.
 *
 * CERO LAG:
 *   - Cada spritemap se carga una sola vez y solo redibuja su <canvas>
 *     cuando cambia de estado (sin loop rAF ocioso).
 *   - Las animaciones de entrada (splash) usan únicamente transform/opacity.
 * ===================================================================== */
(function () {
  "use strict";

  var MENU_REWORK_CONFIG = {
    versionTexto: "Slice GCD | Rework v0.9.1",
    fondoVideo: "Interfaz/Fondos/Menu.mp4",
    rutaIconos: "Interfaz/Fondos/Iconos/",
    duracionClickMs: 150,
    duracionSplashMs: 850
  };

  var IS_APK = !!(window.GCDAndroid || document.documentElement.classList.contains("gcd-apk"));

  // Catálogo organizado de todos los elementos del nuevo menú

  // Coordenadas ya parseadas de Animation.json + spritemap1.json.
  // Sin fetch(): en file:// el navegador bloquea fetch de JSON locales (CORS),
  // y los botones quedaban invisibles. El PNG se carga con <img>, que sí funciona en file://.
  var SPRITE_FRAMES = {
    SliceGCD: { up: { x: 0, y: 0, w: 583, h: 966 }, down: { x: 0, y: 968, w: 577, h: 954 } },
    NewP: { up: { x: 0, y: 0, w: 564, h: 1112 }, right: { x: 566, y: 0, w: 575, h: 1134 }, down: { x: 0, y: 1136, w: 548, h: 1078 } },
    YourP: { up: { x: 0, y: 0, w: 558, h: 1100 }, right: { x: 560, y: 0, w: 572, h: 1127 }, down: { x: 0, y: 1129, w: 536, h: 1053 } },
    Help: { up: { x: 0, y: 0, w: 455, h: 615 }, right: { x: 457, y: 0, w: 473, h: 640 }, down: { x: 0, y: 642, w: 452, h: 609 } },
    Config: { up: { x: 0, y: 0, w: 606, h: 603 }, right: { x: 0, y: 605, w: 634, h: 631 }, down: { x: 0, y: 1238, w: 592, h: 589 } },
    Credits: { up: { x: 0, y: 0, w: 656, h: 553 }, right: { x: 0, y: 555, w: 682, h: 575 }, down: { x: 0, y: 1132, w: 656, h: 553 } },
    Report: { up: { x: 0, y: 0, w: 611, h: 608 }, right: { x: 0, y: 610, w: 628, h: 625 }, down: { x: 0, y: 1237, w: 588, h: 584 } },
    Dow: { idle: { x: 0, y: 0, w: 524, h: 636 }, up: { x: 0, y: 0, w: 524, h: 636 }, right: { x: 0, y: 638, w: 546, h: 663 }, down: { x: 0, y: 1303, w: 502, h: 606 } },
    Len: { up: { x: 0, y: 0, w: 583, h: 587 }, right: { x: 0, y: 589, w: 616, h: 621 }, down: { x: 0, y: 1212, w: 554, h: 555 } },
    DJ: { up: { x: 0, y: 0, w: 417, h: 1080 }, down: { x: 419, y: 0, w: 413, h: 1081 } }
  };

  var MENU_REWORK_CATALOGO = {
    logo: {
      carpeta: "SliceGCD",
      clase: "gcd-rw-btn gcd-rw-logo",
      zona: "top",
      rotateDeg: 90,
      estadoBase: "up",
      estadoHover: null,
      estadoClick: "down",
      etiqueta: { es: "Slice GCD", en: "Slice GCD", "pt-BR": "Slice GCD" },
      accion: "logo"
    },
    newProject: {
      carpeta: "NewP",
      clase: "gcd-rw-btn gcd-rw-btn-newp",
      zona: "main",
      rotateDeg: 90,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Nuevo Proyecto", en: "New Project", "pt-BR": "Novo Projeto" },
      accion: "newProject"
    },
    yourProjects: {
      carpeta: "YourP",
      clase: "gcd-rw-btn gcd-rw-btn-yourp",
      zona: "main",
      rotateDeg: 90,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Tus Proyectos", en: "Your Projects", "pt-BR": "Seus Projetos" },
      accion: "yourProjects"
    },
    help: {
      carpeta: "Help",
      clase: "gcd-rw-btn gcd-rw-btn-help",
      zona: "left",
      rotateDeg: 0,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Ayuda", en: "Help", "pt-BR": "Ajuda" },
      accion: "help"
    },
    config: {
      carpeta: "Config",
      clase: "gcd-rw-btn gcd-rw-btn-config",
      zona: "left",
      rotateDeg: 0,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Ajustes", en: "Settings", "pt-BR": "Configurações" },
      accion: "config"
    },
    credits: {
      carpeta: "Credits",
      clase: "gcd-rw-btn gcd-rw-btn-credits",
      zona: "left",
      rotateDeg: 0,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Créditos", en: "Credits", "pt-BR": "Créditos" },
      accion: "credits"
    },
    report: {
      carpeta: "Report",
      clase: "gcd-rw-btn gcd-rw-btn-report",
      zona: "right",
      rotateDeg: 0,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Reportar errores", en: "Report bugs", "pt-BR": "Reportar erros" },
      accion: "report"
    },
    downloads: {
      carpeta: "Dow",
      clase: "gcd-rw-btn gcd-rw-btn-dow",
      zona: "right",
      rotateDeg: 0,
      estadoBase: "idle", // En Dow/Animation.json el estado base se llama "idle"
      estadoHover: "right",
      estadoClick: "down",
      ocultarEnApk: true,
      etiqueta: { es: "Descargas", en: "Downloads", "pt-BR": "Downloads" },
      accion: "downloads"
    },
    language: {
      carpeta: "Len",
      clase: "gcd-rw-btn gcd-rw-btn-len",
      zona: "right",
      rotateDeg: 0,
      estadoBase: "up",
      estadoHover: "right",
      estadoClick: "down",
      etiqueta: { es: "Idioma", en: "Language", "pt-BR": "Idioma" },
      accion: "language"
    },
    dj: {
      carpeta: "DJ",
      clase: "gcd-rw-btn gcd-rw-dj",
      zona: "bottom",
      rotateDeg: 90,
      estadoBase: "up",
      estadoHover: null,
      estadoClick: "down",
      etiqueta: { es: "Música / DJ", en: "Music / DJ", "pt-BR": "Música / DJ" },
      accion: "dj"
    }
  };

  var EDITORES_CATALOGO = [
    {
      id: "recientes",
      color: "#8E27F5",
      img: "Interfaz/Iconos/ProjectsChartEditor.png",
      nombre: { es: "Chart Editor", en: "Chart Editor", "pt-BR": "Chart Editor" },
      nuevoSub: { es: "Crear o importar un chart", en: "Create or import a chart", "pt-BR": "Criar ou importar um chart" },
      proySub: { es: "Ver charts archivados", en: "View archived charts", "pt-BR": "Ver charts arquivados" },
      crear: function () {
        if (typeof window.abrirModalNuevoChart === "function") window.abrirModalNuevoChart();
        else abrirSeccion("recientes");
      }
    },
    {
      id: "stage",
      color: "#2795F5",
      img: "Icons/Stage Editor/IconArchivar.png",
      nombre: { es: "Stage Editor", en: "Stage Editor", "pt-BR": "Stage Editor" },
      nuevoSub: { es: "Crear o importar un stage", en: "Create or import a stage", "pt-BR": "Criar ou importar um stage" },
      proySub: { es: "Ver stages archivados", en: "View archived stages", "pt-BR": "Ver stages arquivados" },
      crear: function () {
        if (typeof window.abrirModalNuevoStage === "function") window.abrirModalNuevoStage();
        else abrirSeccion("stage");
      }
    },
    {
      id: "anim",
      color: "#707070",
      img: "Icons/Animation Editor/IconArchivar.png",
      nombre: { es: "Animation Editor", en: "Animation Editor", "pt-BR": "Animation Editor" },
      nuevoSub: { es: "Crear animación / sprites", en: "Create animation / sprites", "pt-BR": "Criar animação / sprites" },
      proySub: { es: "Ver animaciones archivadas", en: "View archived animations", "pt-BR": "Ver animações arquivadas" },
      crear: function () {
        if (typeof window.aeAbrir === "function") window.aeAbrir();
        else abrirSeccion("anim");
      }
    },
    {
      id: "cam",
      color: "#06CF18",
      img: "Icons/Camera Editor/IconArchivar.png",
      nombre: { es: "Camera Editor", en: "Camera Editor", "pt-BR": "Camera Editor" },
      nuevoSub: { es: "Crear proyecto de cámara", en: "Create camera project", "pt-BR": "Criar projeto de câmera" },
      proySub: { es: "Ver cámaras archivadas", en: "View archived cameras", "pt-BR": "Ver câmeras arquivadas" },
      crear: function () {
        if (typeof window.ceNuevo === "function") window.ceNuevo();
        else abrirSeccion("cam");
      }
    },
    {
      id: "shd",
      color: "#F70808",
      img: "Icons/Shader Editor/IconShaderEditor.png",
      nombre: { es: "Shader Editor", en: "Shader Editor", "pt-BR": "Shader Editor" },
      nuevoSub: { es: "Crear proyecto de shader", en: "Create shader project", "pt-BR": "Criar projeto de shader" },
      proySub: { es: "Ver shaders archivados", en: "View archived shaders", "pt-BR": "Ver shaders arquivados" },
      crear: function () {
        if (typeof window.shdNuevo === "function") window.shdNuevo();
        else abrirSeccion("shd");
      }
    }
  ];

  var TEXTOS = {
    es: { newProject: "Nuevo Proyecto", yourProjects: "Tus Proyectos", cerrar: "Cerrar" },
    en: { newProject: "New Project", yourProjects: "Your Projects", cerrar: "Close" },
    "pt-BR": { newProject: "Novo Projeto", yourProjects: "Seus Projetos", cerrar: "Fechar" }
  };

  function idiomaActual() {
    var l = typeof window.gcdIdioma === "function" ? window.gcdIdioma() : "es";
    return TEXTOS[l] ? l : "es";
  }

  function textoDe(mapa) {
    if (!mapa) return "";
    var l = idiomaActual();
    return mapa[l] || mapa.es || "";
  }

  function abrirSeccion(id) {
    if (window.GCDMenuShell && typeof window.GCDMenuShell.openSection === "function") {
      window.GCDMenuShell.openSection(id, null, false);
    } else if (typeof window.switchTab === "function") {
      window.switchTab(id);
    }
  }

  function playPump() {
    if (window.GCDAudio && typeof window.GCDAudio.pump === "function") window.GCDAudio.pump();
  }

  function playEnter() {
    if (window.GCDAudio) {
      if (typeof window.GCDAudio.enter === "function") window.GCDAudio.enter();
      if (typeof window.GCDAudio.sync === "function") window.GCDAudio.sync();
    }
  }

  /* ---------- Lector y dibujante ligero de spritemap Animate ---------- */
  function resolverFramesPorEtiqueta(animJson, mapJson) {
    var spritesPorNombre = Object.create(null);
    var listaSprites = (mapJson && mapJson.ATLAS && mapJson.ATLAS.SPRITES) || [];
    for (var i = 0; i < listaSprites.length; i++) {
      var sp = listaSprites[i] && (listaSprites[i].SPRITE || listaSprites[i]);
      if (sp && sp.name != null) spritesPorNombre[String(sp.name)] = sp;
    }

    var simbolos = Object.create(null);
    var listaSim = (animJson && animJson.SD && animJson.SD.S) || [];
    for (var s = 0; s < listaSim.length; s++) {
      var sym = listaSim[s];
      if (!sym || !sym.SN) continue;
      var l0 = sym.TL && sym.TL.L && sym.TL.L[0];
      var f0 = l0 && l0.FR && l0.FR[0];
      var e0 = f0 && f0.E && f0.E[0];
      var asi = e0 && e0.ASI;
      if (asi && asi.N != null) simbolos[sym.SN] = String(asi.N);
    }

    var capas = (animJson && animJson.AN && animJson.AN.TL && animJson.AN.TL.L) || [];
    var capaEtiquetas = capas[0] && capas[0].FR ? capas[0].FR : [];
    var capaPartes = capas[1] && capas[1].FR ? capas[1].FR : [];

    var frames = Object.create(null);
    for (var k = 0; k < capaEtiquetas.length; k++) {
      var fr = capaEtiquetas[k];
      if (!fr || !fr.N) continue;
      var nombre = String(fr.N).toLowerCase();
      var idxFrame = fr.I || 0;
      var spriteNombre = null;

      for (var p = 0; p < capaPartes.length; p++) {
        var pf = capaPartes[p];
        if (!pf) continue;
        var ini = pf.I || 0;
        var dur = pf.DU || 1;
        if (idxFrame >= ini && idxFrame < ini + dur) {
          var si = pf.E && pf.E[0] && pf.E[0].SI;
          if (si && si.SN && simbolos[si.SN] != null) {
            spriteNombre = simbolos[si.SN];
          }
          break;
        }
      }

      if (spriteNombre == null && listaSprites[k]) {
        var fallbackSp = listaSprites[k].SPRITE || listaSprites[k];
        if (fallbackSp && fallbackSp.name != null) spriteNombre = String(fallbackSp.name);
      }

      if (spriteNombre != null && spritesPorNombre[spriteNombre]) {
        frames[nombre] = spritesPorNombre[spriteNombre];
      }
    }

    return frames;
  }

  function crearIconoAtlas(clave, def) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = def.clase;
    btn.setAttribute("data-rw-id", clave);
    btn.setAttribute("aria-label", textoDe(def.etiqueta));
    btn.title = textoDe(def.etiqueta);

    var canvas = document.createElement("canvas");
    btn.appendChild(canvas);

    var estado = {
      clave: clave,
      def: def,
      btn: btn,
      canvas: canvas,
      ctx: canvas.getContext("2d"),
      img: null,
      frames: null,
      maxW: 0,
      maxH: 0,
      actual: def.estadoBase,
      presionando: false,
      timerClick: 0
    };

    function obtenerFrame(nombreEstado) {
      if (!estado.frames) return null;
      var n = String(nombreEstado || "").toLowerCase();
      if (estado.frames[n]) return estado.frames[n];
      if (n === "up" && estado.frames.idle) return estado.frames.idle;
      var base = String(def.estadoBase || "up").toLowerCase();
      return estado.frames[base] || estado.frames.up || estado.frames.idle || null;
    }

    function dibujar(nombreEstado) {
      if (!estado.img || !estado.frames || !estado.ctx) return;
      var sp = obtenerFrame(nombreEstado);
      if (!sp) return;
      estado.actual = nombreEstado;
      btn.setAttribute("data-rw-state", String(nombreEstado || ""));

      var ctx = estado.ctx;
      var cw = estado.canvas.width;
      var ch = estado.canvas.height;
      ctx.clearRect(0, 0, cw, ch);

      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      if (def.rotateDeg === 90) {
        ctx.rotate(Math.PI / 2);
      }
      ctx.drawImage(
        estado.img,
        sp.x, sp.y, sp.w, sp.h,
        -sp.w / 2, -sp.h / 2, sp.w, sp.h
      );
      ctx.restore();
    }

    function cargar() {
      var base = MENU_REWORK_CONFIG.rutaIconos + def.carpeta + "/";
      estado.frames = SPRITE_FRAMES[def.carpeta] || null;
      var im = new Image();
      im.decoding = "async";
      im.onload = function () {
        estado.img = im;
        if (!estado.frames) return;

        // Calcular tamaño máximo entre todos los estados para evitar saltos de recorte
        var maxW = 0, maxH = 0;
        Object.keys(estado.frames).forEach(function (k) {
          var sp = estado.frames[k];
          var dw = def.rotateDeg === 90 ? sp.h : sp.w;
          var dh = def.rotateDeg === 90 ? sp.w : sp.h;
          if (dw > maxW) maxW = dw;
          if (dh > maxH) maxH = dh;
        });
        estado.maxW = Math.max(1, maxW);
        estado.maxH = Math.max(1, maxH);
        estado.canvas.width = estado.maxW;
        estado.canvas.height = estado.maxH;

        // Referente inicial: estado up (o idle en Dow)
        dibujar(def.estadoBase);
      };
      im.onerror = function () {
        console.warn("[MenuReworkGCD] No se pudo cargar el PNG:", def.carpeta);
      };
      im.src = base + "spritemap1.png";
    }

    // Interacciones exactas: up = reposo, right = hover, down = click -> vuelve a up
    btn.addEventListener("pointerenter", function (e) {
      if (e.pointerType !== "mouse") return;
      if (estado.presionando) return;
      if (def.estadoHover) {
        dibujar(def.estadoHover);
        playPump();
      }
    });

    btn.addEventListener("pointerleave", function () {
      if (estado.presionando) return;
      if (estado.actual !== def.estadoBase) {
        dibujar(def.estadoBase);
      }
    });

    btn.addEventListener("click", function () {
      if (estado.timerClick) clearTimeout(estado.timerClick);
      estado.presionando = true;
      if (def.estadoClick) dibujar(def.estadoClick);

      if (def.accion === "logo" || def.accion === "dj") {
        playPump();
      } else {
        playEnter();
      }

      estado.timerClick = setTimeout(function () {
        estado.presionando = false;
        dibujar(def.estadoBase); // Siempre vuelve a up tras reproducir down
        ejecutarAccion(def.accion);
      }, MENU_REWORK_CONFIG.duracionClickMs);
    });

    cargar();
    estado.dibujar = dibujar;
    return estado;
  }

  /* ---------- Modal selector limpio para New Project / Your Projects ---------- */
  var pickerEl = null;
  var pickerModo = null;

  function asegurarPicker() {
    if (pickerEl) return pickerEl;
    pickerEl = document.createElement("div");
    pickerEl.id = "gcd-rw-picker";
    pickerEl.className = "gcd-rw-picker";
    pickerEl.setAttribute("role", "dialog");
    pickerEl.setAttribute("aria-modal", "true");
    pickerEl.setAttribute("data-no-i18n", "");
    pickerEl.innerHTML =
      '<div class="gcd-rw-picker-box">' +
        '<div class="gcd-rw-picker-head">' +
          '<h2 class="gcd-rw-picker-title" id="gcd-rw-picker-title"></h2>' +
          '<button type="button" class="gcd-rw-picker-close" id="gcd-rw-picker-close" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div class="gcd-rw-picker-grid" id="gcd-rw-picker-grid"></div>' +
      '</div>';
    document.body.appendChild(pickerEl);

    pickerEl.addEventListener("click", function (e) {
      if (e.target === pickerEl) cerrarPicker();
    });
    pickerEl.querySelector("#gcd-rw-picker-close").addEventListener("click", cerrarPicker);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && pickerEl && pickerEl.classList.contains("active")) {
        e.preventDefault();
        cerrarPicker();
      }
    });
    return pickerEl;
  }

  function cerrarPicker() {
    if (!pickerEl) return;
    pickerEl.classList.remove("active");
    pickerModo = null;
  }

  function abrirPicker(modo) {
    var el = asegurarPicker();
    pickerModo = modo;
    var t = TEXTOS[idiomaActual()] || TEXTOS.es;
    el.querySelector("#gcd-rw-picker-title").textContent = modo === "new" ? t.newProject : t.yourProjects;
    var grid = el.querySelector("#gcd-rw-picker-grid");
    grid.innerHTML = "";

    EDITORES_CATALOGO.forEach(function (ed) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "gcd-rw-editor-card";
      card.style.setProperty("--ed-accent", ed.color);
      card.innerHTML =
        '<span class="gcd-rw-editor-ico"><img src="' + encodeURI(ed.img) + '" alt="" draggable="false"></span>' +
        '<span class="gcd-rw-editor-info">' +
          '<span class="gcd-rw-editor-name">' + textoDe(ed.nombre) + '</span>' +
          '<span class="gcd-rw-editor-sub">' + textoDe(modo === "new" ? ed.nuevoSub : ed.proySub) + '</span>' +
        '</span>';
      card.addEventListener("click", function () {
        playEnter();
        cerrarPicker();
        if (modo === "new") ed.crear();
        else abrirSeccion(ed.id);
      });
      grid.appendChild(card);
    });

    el.classList.add("active");
  }

  /* ---------- Acciones reales conectadas a Slice GCD ---------- */
  function ejecutarAccion(accion) {
    switch (accion) {
      case "newProject":
        if (window.ModsReworkGCD) window.ModsReworkGCD.abrirNuevo();
        break;
      case "yourProjects":
        if (window.ModsReworkGCD) window.ModsReworkGCD.abrirTusProyectos();
        break;
      case "help":
        if (typeof window.abrirVentanaHelp === "function") {
          window.abrirVentanaHelp();
        } else {
          var hw = document.getElementById("help-window");
          if (hw) {
            hw.classList.add("active");
            hw.setAttribute("aria-hidden", "false");
          }
        }
        break;
      case "config":
        abrirSeccion("ajustes");
        break;
      case "credits":
        abrirSeccion("creditos");
        break;
      case "report":
        if (typeof window.gcdAbrirSoporte === "function") window.gcdAbrirSoporte();
        break;
      case "downloads":
        abrirSeccion("descargas");
        break;
      case "language":
        abrirSeccion("idioma");
        break;
      case "dj":
        if (window.PlaylistGCD && window.PlaylistGCD.apk && typeof window.abrirPlaylistGCD === "function") {
          window.abrirPlaylistGCD();
        } else if (window.GCDAudio && typeof window.GCDAudio.sync === "function") {
          window.GCDAudio.sync();
        }
        break;
      case "logo":
        break;
    }
  }

  /* ---------- Construcción y ciclo de vida del menú ---------- */
  var stageEl = null;
  var iconosInstanciados = [];
  var splashTimer = 0;

  function reproducirSplash() {
    if (!stageEl) return;
    if (splashTimer) clearTimeout(splashTimer);
    stageEl.classList.remove("is-splashing");
    // Forzar reflow una sola vez al entrar para disparar la animación splash
    void stageEl.offsetWidth;
    stageEl.classList.add("is-splashing");
    splashTimer = setTimeout(function () {
      if (stageEl) stageEl.classList.remove("is-splashing");
    }, MENU_REWORK_CONFIG.duracionSplashMs);
  }

  function refrescarIdioma() {
    iconosInstanciados.forEach(function (ic) {
      var lbl = textoDe(ic.def.etiqueta);
      ic.btn.setAttribute("aria-label", lbl);
      ic.btn.title = lbl;
    });
    if (pickerEl && pickerEl.classList.contains("active") && pickerModo) {
      abrirPicker(pickerModo);
    }
  }

  function iniciarMenuRework() {
    var main = document.getElementById("main-menu");
    if (!main) return;
    var menuSection = main.querySelector(".gcd-menu");
    if (!menuSection || menuSection.querySelector(".gcd-rw-stage")) return;

    main.classList.add("gcd-rework-active");

    stageEl = document.createElement("div");
    stageEl.className = "gcd-rw-stage";
    stageEl.setAttribute("data-no-i18n", "");

    // Fondo animado Menu.mp4
    var video = document.createElement("video");
    video.className = "gcd-rw-bg-video";
    video.src = MENU_REWORK_CONFIG.fondoVideo;
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("preload", "auto");
    video.setAttribute("aria-hidden", "true");
    stageEl.appendChild(video);

    // Texto de versión superior izquierda
    var ver = document.createElement("div");
    ver.className = "gcd-rw-version";
    ver.textContent = MENU_REWORK_CONFIG.versionTexto;
    stageEl.appendChild(ver);

    // Capa de botones
    var layout = document.createElement("div");
    layout.className = "gcd-rw-layout";

    var mainRow = document.createElement("div");
    mainRow.className = "gcd-rw-main-row";

    var colLeft = document.createElement("nav");
    colLeft.className = "gcd-rw-col gcd-rw-col-left";
    colLeft.setAttribute("aria-label", "Menu izquierda");

    var colRight = document.createElement("nav");
    colRight.className = "gcd-rw-col gcd-rw-col-right";
    colRight.setAttribute("aria-label", "Menu derecha");

    Object.keys(MENU_REWORK_CATALOGO).forEach(function (clave) {
      var def = MENU_REWORK_CATALOGO[clave];
      if (def.ocultarEnApk && IS_APK) return;
      var inst = crearIconoAtlas(clave, def);
      iconosInstanciados.push(inst);

      if (def.zona === "main") mainRow.appendChild(inst.btn);
      else if (def.zona === "left") colLeft.appendChild(inst.btn);
      else if (def.zona === "right") colRight.appendChild(inst.btn);
      else layout.appendChild(inst.btn);
    });

    layout.appendChild(colLeft);
    layout.appendChild(mainRow);
    layout.appendChild(colRight);
    stageEl.appendChild(layout);
    menuSection.appendChild(stageEl);

    // Asegurar reproducción silenciosa del video de fondo
    var playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(function () {});
    }

    // Reproducir splash al entrar al menú
    reproducirSplash();

    // Pausar video cuando el menú no esté visible (ahorra GPU/batería en editores)
    var obs = new MutationObserver(function () {
      var visible = !main.classList.contains("hidden") && main.classList.contains("gcd-screen-menu");
      if (visible) {
        if (video.paused) {
          var p = video.play();
          if (p && p.catch) p.catch(function () {});
        }
      } else {
        if (!video.paused) video.pause();
      }
    });
    obs.observe(main, { attributes: true, attributeFilter: ["class"] });

    window.addEventListener("gcd-idioma", refrescarIdioma);

    window.MenuReworkGCD = {
      catalogo: MENU_REWORK_CATALOGO,
      reproducirSplash: reproducirSplash,
      abrirNuevoProyecto: function () { abrirPicker("new"); },
      abrirTusProyectos: function () { abrirPicker("projects"); }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarMenuRework);
  } else {
    iniciarMenuRework();
  }
})();
