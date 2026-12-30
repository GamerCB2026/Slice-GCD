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
    DJ: { up: { x: 0, y: 0, w: 417, h: 1080 }, down: { x: 419, y: 0, w: 413, h: 1081 } },
    Cuadro: {
      estac: { x: 0, y: 0, w: 821, h: 920, texto: { x: 0, y: 942, w: 734, h: 821, dx: 45, dy: 33 } },
      pressma: { x: 823, y: 0, w: 839, h: 940, texto: { x: 736, y: 942, w: 757, h: 847, dx: 39, dy: 34 } }
    },
    Mas: { estac: { x: 0, y: 0, w: 495, h: 495 }, pressma: { x: 0, y: 497, w: 539, h: 539 }, press0: { x: 0, y: 1038, w: 486, h: 486 } },
    Retro: { estac: { x: 0, y: 0, w: 616, h: 584 }, pressma: { x: 0, y: 586, w: 652, h: 618 }, press0: { x: 0, y: 1206, w: 528, h: 502 } }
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
    var btn = document.createElement(def.panel ? "div" : "button");
    if (!def.panel) btn.type = "button";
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
      // El contenedor compartido aplica la escala del cuadro a todo su contenido.
      if (def.nuevo && def.panel) ctx.scale(cw / sp.w, ch / sp.h);
      ctx.drawImage(
        estado.img,
        sp.x, sp.y, sp.w, sp.h,
        -sp.w / 2, -sp.h / 2, sp.w, sp.h
      );
      if (sp.texto) {
        var tx = sp.texto;
        ctx.drawImage(estado.img, tx.x, tx.y, tx.w, tx.h,
          -sp.w / 2 + tx.dx, -sp.h / 2 + tx.dy, tx.w, tx.h);
      }
      ctx.restore();
    }

    function cargar() {
      var base = (def.ruta || MENU_REWORK_CONFIG.rutaIconos) + def.carpeta + "/";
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
        dibujar(def.nuevo ? estado.actual : def.estadoBase);
      };
      im.onerror = function () {
        console.warn("[MenuReworkGCD] No se pudo cargar el PNG:", def.carpeta);
      };
      im.src = base + "spritemap1.png";
    }

    // Interacciones exactas: up = reposo, right = hover, down = click -> vuelve a up
    btn.addEventListener("pointerenter", function (e) {
      if (def.agrupado || e.pointerType !== "mouse") return;
      estado.encima = true;
      if (estado.presionando) return;
      if (def.estadoHover) {
        dibujar(def.estadoHover);
        playPump();
      }
    });

    if (def.nuevo) {
      btn.addEventListener("pointerdown", function (e) {
        if (def.agrupado || e.button !== 0 || estado.presionando) return;
        if (def.panel && e.target !== btn && e.target !== canvas) return;
        estado.retenido = true;
        dibujar(def.estadoClick || def.estadoBase);
      });
      var soltar = function () {
        if (!estado.retenido) return;
        estado.retenido = false;
        if (!estado.presionando) dibujar(estado.encima && def.estadoHover ? def.estadoHover : def.estadoBase);
      };
      btn.addEventListener("pointercancel", soltar);
      btn.addEventListener("pointerleave", soltar);
      btn.addEventListener("pointerup", function () {
        // El evento click llega inmediatamente después y mantiene Press0.
        if (estado.retenido) setTimeout(soltar, 0);
      });
    }

    btn.addEventListener("pointerleave", function () {
      if (def.agrupado) return;
      estado.encima = false;
      if (estado.presionando) return;
      if (estado.actual !== def.estadoBase) {
        dibujar(def.estadoBase);
      }
    });

    btn.addEventListener("click", function (e) {
      if (def.agrupado) return;
      if (!def.nuevo && salidaMenu) return;
      if (def.nuevo) {
        if (estado.presionando) return;
        if (def.panel && e.target !== btn && e.target !== canvas) return;
        estado.retenido = false;
      }
      if (estado.timerClick) clearTimeout(estado.timerClick);
      estado.presionando = true;
      if (def.estadoClick) dibujar(def.estadoClick);

      if (def.accion === "logo" || def.accion === "dj") {
        playPump();
      } else if (!def.panel) {
        playEnter();
      }

      estado.timerClick = setTimeout(function () {
        estado.presionando = false;
        dibujar(def.estadoBase); // Siempre vuelve a up tras reproducir down
        if (def.alAccionar) def.alAccionar();
        else if (!def.nuevo) ejecutarAccionDesdeMenu(def.accion);
      }, MENU_REWORK_CONFIG.duracionClickMs);
    });

    cargar();
    estado.dibujar = dibujar;
    return estado;
  }

  /* ---------- Pantalla New Project con el mismo sistema de spritemaps ---------- */
  var nuevos = null;
  var accionesNuevo = null;
  var grupoNuevo = null;
  var videoNuevo = null;
  var marcaVideo = null;
  var vistaNuevo = null;
  var timerSalidaNuevo = 0;
  var timerRegresoNuevo = 0;

  function limpiarRegresoNuevo() {
    clearTimeout(timerRegresoNuevo);
    timerRegresoNuevo = 0;
    if (stageEl) stageEl.classList.remove("gcd-np-regreso");
  }

  // El panel y el + comparten una sola zona y los mismos estados.
  function agruparNuevoProyecto() {
    var panel = nuevos.cuadro;
    var mas = nuevos.mas;
    var area = panel.btn;
    grupoNuevo = document.createElement("div");
    grupoNuevo.className = "gcd-np-grupo";
    area.appendChild(grupoNuevo);
    grupoNuevo.appendChild(panel.canvas);

    function opciones() {
      var acc = area.querySelector(".gcd-np-acc");
      return acc && !acc.hidden;
    }
    function dibujarAmbos(estado) {
      var cuadroEstado = estado;
      if (estado === "press0" && !(panel.frames && panel.frames.press0)) cuadroEstado = "pressma";
      panel.dibujar(cuadroEstado);
      mas.dibujar(estado);
      area.classList.toggle("gcd-np-presionado", estado === "press0");
    }
    function reposo() {
      dibujarAmbos(panel.encima ? "pressma" : "estac");
    }
    function esOpcion(e) {
      return !!(e.target.closest && e.target.closest(".gcd-np-acc"));
    }

    area.addEventListener("pointerenter", function (e) {
      if (e.pointerType !== "mouse") return;
      panel.encima = true;
      if (!panel.presionando) {
        reposo();
        playPump();
      }
    });
    area.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || panel.presionando || esOpcion(e) || opciones() || timerSalidaNuevo) return;
      panel.retenido = true;
      dibujarAmbos("press0");
    });
    function soltar() {
      if (!panel.retenido) return;
      panel.retenido = false;
      if (!panel.presionando) reposo();
    }
    area.addEventListener("pointercancel", soltar);
    area.addEventListener("pointerup", function () {
      if (panel.retenido) setTimeout(soltar, 0);
    });
    area.addEventListener("pointerleave", function () {
      panel.encima = false;
      panel.retenido = false;
      if (!panel.presionando) reposo();
    });
    area.addEventListener("click", function (e) {
      if (esOpcion(e) || timerSalidaNuevo) return;
      if (opciones()) {
        // El manejador existente de la vista vuelve a mostrar el +.
        clearTimeout(panel.timerClick);
        panel.presionando = false;
        panel.retenido = false;
        if (e.pointerType !== "touch") panel.encima = area.matches(":hover");
        reposo();
        return;
      }
      if (panel.presionando) return;
      panel.retenido = false;
      panel.presionando = true;
      if (e.detail === 0) panel.encima = area.matches(":hover");
      dibujarAmbos("press0");
      playEnter();
      panel.timerClick = setTimeout(function () {
        panel.timerClick = 0;
        panel.presionando = false;
        reposo();
        if (accionesNuevo) accionesNuevo.agregar();
      }, MENU_REWORK_CONFIG.duracionClickMs);
    });
  }

  function reiniciarOpcionesNuevo() {
    if (!nuevos) return;
    var cuadro = nuevos.cuadro.btn;
    cuadro.classList.remove("gcd-np-presionado");
    Array.prototype.slice.call(cuadro.querySelectorAll(".gcd-np-acc")).forEach(function (acc) {
      acc.hidden = true;
      acc.remove();
    });
    nuevos.mas.btn.classList.remove("gcd-np-oculto");
    Object.keys(nuevos).forEach(function (k) {
      var ic = nuevos[k];
      clearTimeout(ic.timerClick);
      ic.timerClick = 0;
      ic.presionando = false;
      ic.retenido = false;
      ic.encima = false;
      ic.actual = "estac";
      ic.dibujar("estac");
    });
  }

  function cancelarAnimacionesNuevo() {
    if (!nuevos) return;
    Object.keys(nuevos).forEach(function (k) {
      (k === "cuadro" && grupoNuevo ? [nuevos[k].btn, nuevos[k].canvas, grupoNuevo] : [nuevos[k].btn, nuevos[k].canvas]).forEach(function (el) {
        if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); });
      });
    });
  }

  function desmontarNuevoProyecto() {
    if (!nuevos) return;
    clearTimeout(timerSalidaNuevo);
    timerSalidaNuevo = 0;
    if (vistaNuevo) {
      vistaNuevo.classList.remove("gcd-np-entrando", "gcd-np-saliendo");
      vistaNuevo = null;
    }
    reiniciarOpcionesNuevo();
    cancelarAnimacionesNuevo();
    if (videoNuevo && stageEl) {
      var v = videoNuevo;
      videoNuevo = null;
      v.classList.remove("gcd-np-video");
      if (marcaVideo && marcaVideo.parentNode) {
        marcaVideo.parentNode.replaceChild(v, marcaVideo);
      } else stageEl.insertBefore(v, stageEl.firstChild);
      marcaVideo = null;
      var main = document.getElementById("main-menu");
      if (main && !main.classList.contains("hidden") && main.classList.contains("gcd-screen-menu")) {
        if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      } else if (!v.paused) v.pause();
    }
    accionesNuevo = null;
  }

  function montarNuevoProyecto(contenedor, drop, acciones) {
    if (!stageEl) return;
    accionesNuevo = acciones;
    if (!nuevos) {
      var crear = function (clave, carpeta, clase, panel, etiqueta, accion) {
        return crearIconoAtlas(clave, {
          carpeta: carpeta,
          ruta: "Interfaz/Fondos/NewProject/",
          clase: clase,
          panel: panel,
          nuevo: true,
          agrupado: carpeta === "Cuadro" || carpeta === "Mas",
          rotateDeg: 0,
          estadoBase: "estac",
          estadoHover: "pressma",
          estadoClick: panel ? null : "press0",
          etiqueta: etiqueta,
          alAccionar: accion ? function () { if (accionesNuevo) accionesNuevo[accion](); } : null
        });
      };
      nuevos = {
        retro: crear("npRetro", "Retro", "gcd-np-sprite gcd-np-retro", false,
          { es: "Volver", en: "Back", "pt-BR": "Voltar" }, "volver"),
        cuadro: crear("npCuadro", "Cuadro", "gcd-np-sprite gcd-np-cuadro", true,
          { es: "Agrega tu mod", en: "Add your Mod!", "pt-BR": "Adicione seu mod" }, null),
        mas: crear("npMas", "Mas", "gcd-np-sprite gcd-np-mas", false,
          { es: "Agregar mod ZIP o carpeta", en: "Add ZIP or folder mod", "pt-BR": "Adicionar mod ZIP ou pasta" }, "agregar")
      };
      agruparNuevoProyecto();
    }
    limpiarRegresoNuevo();
    vistaNuevo = contenedor;
    contenedor.classList.remove("gcd-np-saliendo");
    contenedor.classList.add("gcd-np-entrando");
    accionesNuevo = {
      agregar: acciones.agregar,
      volver: function () {
        if (timerSalidaNuevo) return;
        // Mantener lo visible hasta terminar la salida; se reinicia al desmontar.
        Object.keys(nuevos).forEach(function (k) {
          clearTimeout(nuevos[k].timerClick);
          nuevos[k].timerClick = 0;
        });
        cancelarAnimacionesNuevo();
        contenedor.classList.remove("gcd-np-entrando");
        contenedor.classList.add("gcd-np-saliendo");
        var reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        timerSalidaNuevo = setTimeout(function () {
          timerSalidaNuevo = 0;
          acciones.volver();
          if (!reducido && stageEl) {
            reproducirSplash();
            stageEl.classList.add("gcd-np-regreso");
            timerRegresoNuevo = setTimeout(limpiarRegresoNuevo, MENU_REWORK_CONFIG.duracionSplashMs);
          }
        }, reducido ? 0 : 220);
      }
    };
    reiniciarOpcionesNuevo();
    cancelarAnimacionesNuevo();
    var choices = drop.querySelector(".gcd-np-acc");
    choices.hidden = true;
    drop.appendChild(nuevos.cuadro.btn);
    nuevos.cuadro.btn.appendChild(nuevos.mas.btn);
    grupoNuevo.appendChild(choices);
    contenedor.appendChild(nuevos.retro.btn);

    Object.keys(nuevos).forEach(function (k) {
      var ic = nuevos[k];
      var lbl = textoDe(ic.def.etiqueta);
      ic.btn.setAttribute("aria-label", lbl);
      ic.btn.removeAttribute("title");
    });

    // Reutilizar el mismo video del menú: un solo decodificador.
    videoNuevo = stageEl.querySelector(".gcd-rw-bg-video");
    if (videoNuevo) {
      marcaVideo = document.createComment("");
      stageEl.insertBefore(marcaVideo, videoNuevo);
      videoNuevo.classList.add("gcd-np-video");
      contenedor.insertBefore(videoNuevo, contenedor.firstChild);
      var p = videoNuevo.play();
      if (p && p.catch) p.catch(function () {});
    }
  }

  /* ---------- Fondo de Your Projects: mismo video del menú ---------- */
  var videoProyectos = null;
  var marcaVideoProyectos = null;

  function montarFondoTusProyectos(contenedor) {
    desmontarFondoTusProyectos();
    if (!stageEl) return;
    var v = stageEl.querySelector(".gcd-rw-bg-video");
    if (!v) return;
    videoProyectos = v;
    marcaVideoProyectos = document.createComment("");
    stageEl.insertBefore(marcaVideoProyectos, v);
    contenedor.insertBefore(v, contenedor.firstChild);
    v.muted = true;
    v.loop = true;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  function desmontarFondoTusProyectos() {
    if (!videoProyectos || !stageEl) return;
    var v = videoProyectos;
    videoProyectos = null;
    if (marcaVideoProyectos && marcaVideoProyectos.parentNode) {
      marcaVideoProyectos.parentNode.replaceChild(v, marcaVideoProyectos);
    } else stageEl.insertBefore(v, stageEl.firstChild);
    marcaVideoProyectos = null;
    var main = document.getElementById("main-menu");
    if (main && !main.classList.contains("hidden") && main.classList.contains("gcd-screen-menu")) {
      if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    } else if (!v.paused) v.pause();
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
        var crearEditor = function () {
          if (modo === "new") ed.crear();
          else abrirSeccion(ed.id);
        };
        if (!salidaMenu && inicioDisponible()) salirMenu(crearEditor);
        else if (salidaMenu && !salidaMenu.pendiente) {
          // El selector ya estaba abierto: continuar desde el menú oculto.
          ejecutandoSalidaMenu = true;
          try { crearEditor(); } finally { ejecutandoSalidaMenu = false; }
        } else crearEditor();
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

  /* ---------- Salida animada del menú de inicio ---------- */
  var salidaMenu = null;
  var ejecutandoSalidaMenu = false;
  var DURACION_SALIDA_MENU = 240;

  function movimientoReducidoMenu() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function destinosMenu() {
    var res = [];
    function porId(id) { return document.getElementById(id); }
    ["gcd-rw-vista", "cam-editor", "shd-editor"].forEach(function (id) {
      var el = porId(id);
      if (el && !el.hidden && !el.classList.contains("hidden") && el.style.display !== "none") res.push(el);
    });
    ["help-window", "gcd-rw-picker", "modal-nuevo-chart", "stg-modal-inicio", "editor-workspace"].forEach(function (id) {
      var el = porId(id);
      if (el && el.classList.contains("active") && !(id === "help-window" && el.classList.contains("minimized"))) res.push(el);
    });
    ["stage-editor", "anim-editor"].forEach(function (id) {
      var el = porId(id);
      if (el && !el.classList.contains("hidden") && !el.hidden) res.push(el);
    });
    ["ce-setup", "shd-setup"].forEach(function (id) {
      var el = porId(id);
      if (el && !el.hidden) res.push(el);
    });
    var pl = document.querySelector(".gcd-pl-modal");
    if (pl && !pl.hidden) res.push(pl);
    return res;
  }

  function inicioDisponible() {
    var main = document.getElementById("main-menu");
    if (!stageEl || !main) return false;
    if (main.classList.contains("hidden") || !main.classList.contains("gcd-screen-menu")) return false;
    if (document.body.classList.contains("ce-abierto") || document.body.classList.contains("shd-abierto") ||
        document.body.classList.contains("stage-editor-abierto") || document.body.classList.contains("anim-editor-abierto")) return false;
    return destinosMenu().length === 0;
  }

  function limpiarSalidaMenu() {
    if (!salidaMenu) return;
    clearTimeout(salidaMenu.timer);
    if (salidaMenu.obs) salidaMenu.obs.disconnect();
    salidaMenu = null;
    if (stageEl) stageEl.classList.remove("is-saliendo");
  }

  function animarEntradaDestino(destinos) {
    if (movimientoReducidoMenu()) return;
    function tieneAnimacion(el) {
      return !!(el && el.getAnimations && el.getAnimations().some(function (a) {
        return a.playState === "running" || a.pending;
      }));
    }
    destinos.forEach(function (el) {
      if (el.id === "gcd-rw-vista" && el.classList.contains("gcd-np")) return;
      var elementos = el.id === "gcd-rw-vista" ? Array.prototype.slice.call(el.children) : [el];
      elementos.forEach(function (item) {
        if (el.id === "gcd-rw-vista" && el.classList.contains("gcd-yp") && item.classList.contains("gcd-rw-bg-video")) return;
        if (!item.animate || tieneAnimacion(item)) return;
        if (tieneAnimacion(el.querySelector(".stg-modal-box, .modal-window, .ce-modal, .shd-modal, .gcd-pl-caja"))) return;
        item.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out", fill: "backwards" });
      });
    });
  }

  function vigilarRegresoMenu(s) {
    function revisar() {
      if (salidaMenu !== s || s.pendiente || s.cargando) return;
      if (inicioDisponible()) {
        limpiarSalidaMenu();
        reproducirSplash();
        limpiarRegresoNuevo();
        stageEl.classList.add("gcd-np-regreso");
        timerRegresoNuevo = setTimeout(limpiarRegresoNuevo, MENU_REWORK_CONFIG.duracionSplashMs);
      }
    }

    var obs = new MutationObserver(function (mutaciones) {
      if (salidaMenu !== s) return;
      if (mutaciones.some(function (m) { return m.type === "childList"; })) conectar();
      revisar();
    });
    s.obs = obs;

    function conectar() {
      var elementos = [document.body, document.documentElement];
      ["main-menu", "gcd-rw-vista", "help-window", "gcd-rw-picker", "modal-nuevo-chart",
       "stg-modal-inicio", "editor-workspace", "stage-editor", "anim-editor",
       "cam-editor", "shd-editor", "ce-setup", "shd-setup"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) elementos.push(el);
      });
      var pl = document.querySelector(".gcd-pl-modal");
      if (pl) elementos.push(pl);
      elementos.forEach(function (el) {
        obs.observe(el, {
          attributes: true,
          attributeFilter: ["class", "hidden", "style"],
          childList: el === document.body || el === document.documentElement
        });
      });
    }
    conectar();
    revisar();
  }

  function salirMenu(abrir) {
    if (!stageEl) { abrir(); return false; }
    if (salidaMenu) return false;
    var reducido = movimientoReducidoMenu();
    var s = { pendiente: true, cargando: false, timer: 0, obs: null };
    salidaMenu = s;
    clearTimeout(splashTimer);
    splashTimer = 0;
    stageEl.classList.remove("is-splashing");
    limpiarRegresoNuevo();
    if (!reducido) stageEl.classList.add("is-saliendo");

    function terminarCarga() {
      if (salidaMenu !== s) return;
      s.cargando = false;
      animarEntradaDestino(destinosMenu());
      vigilarRegresoMenu(s);
    }

    function continuar() {
      if (salidaMenu !== s) return;
      s.timer = 0;
      s.pendiente = false;
      s.cargando = true;
      var resultado;
      ejecutandoSalidaMenu = true;
      try {
        resultado = abrir();
      } catch (e) {
        limpiarSalidaMenu();
        throw e;
      } finally {
        ejecutandoSalidaMenu = false;
      }
      if (resultado && typeof resultado.then === "function") {
        resultado.then(terminarCarga, function () { terminarCarga(); });
      } else {
        terminarCarga();
      }
    }

    if (reducido) continuar();
    else s.timer = setTimeout(continuar, DURACION_SALIDA_MENU);
    return true;
  }

  function ejecutarAccionDesdeMenu(accion) {
    if (salidaMenu) return;
    if (accion === "logo" || accion === "report" ||
        (accion === "dj" && !(window.PlaylistGCD && window.PlaylistGCD.apk && typeof window.abrirPlaylistGCD === "function"))) {
      ejecutarAccion(accion);
      return;
    }
    if ((accion === "config" || accion === "credits" || accion === "downloads" || accion === "language") &&
        window.GCDMenuShell && typeof window.GCDMenuShell.openSection === "function") {
      ejecutarAccion(accion);
      return;
    }
    if (!inicioDisponible()) {
      ejecutarAccion(accion);
      return;
    }
    salirMenu(function () {
      if (accion === "yourProjects" && window.ModsReworkGCD) return window.ModsReworkGCD.abrirTusProyectos();
      ejecutarAccion(accion);
    });
  }

  /* ---------- Construcción y ciclo de vida del menú ---------- */
  var stageEl = null;
  var iconosInstanciados = [];
  var splashTimer = 0;

  function reproducirSplash() {
    if (!stageEl) return;
    if (salidaMenu && !salidaMenu.pendiente && !salidaMenu.cargando) limpiarSalidaMenu();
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
    if (nuevos) Object.keys(nuevos).forEach(function (k) {
      nuevos[k].btn.setAttribute("aria-label", textoDe(nuevos[k].def.etiqueta));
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
      var visible = (!main.classList.contains("hidden") && main.classList.contains("gcd-screen-menu")) || !!videoProyectos;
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
      salir: salirMenu,
      inicioDisponible: inicioDisponible,
      estaFuera: function () { return !!salidaMenu; },
      enPasoSalida: function () { return ejecutandoSalidaMenu; },
      montarNuevoProyecto: montarNuevoProyecto,
      desmontarNuevoProyecto: desmontarNuevoProyecto,
      montarFondoTusProyectos: montarFondoTusProyectos,
      desmontarFondoTusProyectos: desmontarFondoTusProyectos,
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
