/* ===========================================================================
 * Vista 3D — simulador de pantallas en el espacio (estilo visor de Blender)
 * Requiere: three.js (r147), OrbitControls y TransformControls (UMD) + window.LED (expuesto por app.js)
 *  - Las pantallas se ven con su textura real (la misma imagen del mapping, animada incluida).
 *  - Se sincroniza en vivo con el editor 2D (posición, tamaño, colores, animación…).
 *  - Mover / rotar con gizmos. Los desplazamientos 3D se guardan por pantalla (screen.view3d) y en el JSON.
 * =========================================================================== */
(function () {
  "use strict";
  if (!window.THREE) { console.warn("Vista 3D: three.js no se cargó (¿sin internet?)."); return; }
  if (window.LED) boot(); else window.addEventListener("led-ready", boot, { once: true });

  function boot() {
  const THREE = window.THREE;
  const LED = window.LED;
  const state = LED.state;

  const DEF = { grid: true, stage: true, labels: true, snap: false, moveStep: 0.1, rotStep: 15, ceilH: 4.5, texQ: 1024, fps: 24, magnet: true, magnetDist: 0.15, sym: false, axisShow: true };
  const STAGE = { w: 5, d: 3, h: 0.8, overhang: 1.5 };
  const deg = (r) => r * 180 / Math.PI;
  const rad = (d) => d * Math.PI / 180;
  const f2 = (n) => (Math.round(n * 100) / 100);

  /* ------------------------------ estilos ------------------------------ */
  const css = document.createElement("style");
  css.textContent = `
    #btn-view3d{cursor:pointer;border:1px solid #3a3a46;background:#16161c;color:#e8e8ee;font:inherit;font-weight:600;}
    #btn-view3d:hover{background:#22222b;}
    #v3d{position:absolute;inset:0;z-index:40;background:#000;display:none;}
    #v3d.open{display:block;}
    #v3d canvas.v3d-gl{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;}
    #v3d .v3d-panel{position:absolute;top:10px;right:10px;width:262px;max-height:calc(100% - 20px);overflow:auto;
      background:rgba(14,14,18,.92);border:1px solid #2c2c36;border-radius:8px;padding:10px 12px;color:#d8d8e0;font-size:12px;}
    #v3d h4{margin:10px 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#8a8a98;font-weight:600;}
    #v3d h4:first-child{margin-top:0;}
    #v3d .row{display:flex;gap:6px;align-items:center;margin:4px 0;flex-wrap:wrap;}
    #v3d .row label{flex:0 0 auto;color:#a8a8b6;}
    #v3d .row.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;}
    #v3d .row.grid3 span{display:block;color:#8a8a98;font-size:10px;margin-bottom:2px;}
    #v3d input[type=number]{width:100%;min-width:0;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px 5px;font:inherit;}
    #v3d button{background:#1b1b23;color:#e6e6ee;border:1px solid #33333f;border-radius:5px;padding:5px 8px;font:inherit;cursor:pointer;}
    #v3d button:hover{background:#262631;}
    #v3d button.on{background:#2f4fd8;border-color:#4a6bff;}
    #v3d .btns{display:flex;gap:6px;flex-wrap:wrap;}
    #v3d .chk{display:flex;gap:6px;align-items:center;cursor:pointer;margin:4px 0;}
    #v3d .v3d-top{position:absolute;top:10px;left:10px;display:flex;gap:8px;align-items:center;}
    #v3d .v3d-title{background:rgba(14,14,18,.92);border:1px solid #2c2c36;border-radius:8px;padding:6px 10px;color:#e8e8ee;font-size:12px;font-weight:600;}
    #v3d .v3d-hint{position:absolute;left:10px;bottom:10px;color:#777789;font-size:11px;background:rgba(14,14,18,.7);padding:4px 8px;border-radius:6px;}
    #v3d .v3d-sel{color:#ffb000;font-weight:600;margin-bottom:4px;}
    #v3d .v3d-none{color:#777789;}
  `;
  document.head.appendChild(css);

  /* ------------------------------ DOM ------------------------------ */
  const viewport = document.getElementById("canvas-viewport");
  const hudTop = viewport && viewport.querySelector(".viewport-hud-top");
  if (!viewport) return;

  const btn = document.createElement("button");
  btn.id = "btn-view3d";
  btn.className = "hud-pill";
  btn.textContent = "Vista 3D";
  btn.title = "Simulador 3D de las pantallas (V)";
  (hudTop || viewport).appendChild(btn);

  const root = document.createElement("div");
  root.id = "v3d";
  root.innerHTML = `
    <canvas class="v3d-gl" tabindex="0"></canvas>
    <div class="v3d-top">
      <button id="v3d-close">← Volver al lienzo 2D</button>
      <div class="v3d-title">Vista 3D · v9</div>
    </div>
    <div class="v3d-panel" id="v3d-panel"></div>
    <div class="v3d-vprog" style="display:none;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:320px;background:rgba(14,14,18,.96);border:1px solid #30303b;border-radius:10px;padding:14px;color:#ddd;font-size:13px;z-index:5">
      <div style="margin-bottom:8px;font-weight:600">Exportando video…</div>
      <div style="height:8px;background:#26262f;border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:0;background:#ffb000"></i></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span>—</span><button data-a="video-cancel" style="background:#26262f;color:#eee;border:1px solid #30303b;border-radius:5px;padding:3px 10px;cursor:pointer">Cancelar</button></div>
    </div>
    <div class="v3d-magnet" style="display:none;position:absolute;left:50%;top:48px;transform:translateX(-50%);background:rgba(255,200,0,.92);color:#111;font-size:12px;font-weight:600;padding:4px 10px;border-radius:6px;pointer-events:none"></div>
    <div class="v3d-hint">Clic izq: orbitar · Clic der / Shift: desplazar · Rueda: zoom · Clic: seleccionar (Shift suma) · W mover · E rotar · F encuadrar · Alt: sin imán</div>`;
  if (getComputedStyle(viewport).position === "static") viewport.style.position = "relative";
  viewport.appendChild(root);
  const glCanvas = root.querySelector("canvas.v3d-gl");
  const panel = root.querySelector("#v3d-panel");

  /* ------------------------------ three ------------------------------ */
  let renderer, scene, camera, orbit, transform, gridGroup, stageGroup;
  let inited = false;

  const V = {
    isOpen: false,
    dirty: true,
    sig: "",
    items: new Map(), // id -> { group, mesh, outline, label, tex, cv, ctx, tw, th, auto }
    full: null,
    fullCtx: null,
    selId: null,
    sel: [],
    pivot: null,
    tool: "translate",
    lastFrame: 0,
    raf: 0
  };

  const cfg = () => {
    if (!state.settings.view3d) state.settings.view3d = { ...DEF };
    return { ...DEF, ...state.settings.view3d };
  };
  const setCfg = (patch) => {
    state.settings.view3d = { ...cfg(), ...patch };
    LED.Persistence.saveAuto();
  };

  function init() {
    if (inited) return;
    inited = true;
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 1);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
    camera.position.set(6, 3.5, 9);

    orbit = new THREE.OrbitControls(camera, glCanvas);
    orbit.enableDamping = false;
    orbit.target.set(0, 1.5, 0);
    orbit.screenSpacePanning = true;
    orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    orbit.addEventListener("change", () => { V.needsDraw = true; });

    transform = new THREE.TransformControls(camera, glCanvas);
    transform.setSpace("local");
    transform.addEventListener("dragging-changed", (e) => { orbit.enabled = !e.value; V.dragging = e.value; if (!e.value) onGizmoEnd(); });
    transform.addEventListener("objectChange", onGizmoChange);
    scene.add(transform);

    buildEnvironment();
    bindPointer();
    new ResizeObserver(resize).observe(root);
    resize();
  }

  /* ------------------------------ entorno ------------------------------ */
  function buildEnvironment() {
    gridGroup = new THREE.Group();
    const minor = new THREE.GridHelper(60, 60, 0x4a4a4a, 0x2a2a2a);
    const major = new THREE.GridHelper(60, 12, 0x5a5a5a, 0x5a5a5a);
    major.position.y = 0.0005;
    [minor, major].forEach((g) => { g.material.transparent = true; g.material.opacity = 0.9; });
    // ejes estilo Blender: X rojo, Z azul
    const axis = (a, b, color) => {
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      return new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
    };
    const ax = axis(new THREE.Vector3(-30, 0.002, 0), new THREE.Vector3(30, 0.002, 0), 0xb04050);
    const az = axis(new THREE.Vector3(0, 0.002, -30), new THREE.Vector3(0, 0.002, 30), 0x4070c0);
    gridGroup.add(minor, major, ax, az);
    scene.add(gridGroup);

    // Escenario + cabina de DJ (frente hacia +Z, donde está el público)
    stageGroup = new THREE.Group();
    const box = (w, h, d, color, x, y, z, edge) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
      m.position.set(x, y, z);
      stageGroup.add(m);
      if (edge) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: edge }));
        e.position.copy(m.position);
        stageGroup.add(e);
      }
      return m;
    };
    const SW = 5, SD = 3, SH = 0.8;                       // escenario 5 × 3 m, 0,80 m de alto
    box(SW, SH, SD, 0x202026, 0, SH / 2, 0, 0x5a5a66);
    box(1.9, 0.8, 0.8, 0x2c2c34, 0, SH + 0.4, 0.15, 0x6a6a78);   // mesa de DJ (0,80 m)
    box(1.9, 0.06, 0.8, 0x3a3a46, 0, SH + 0.83, 0.15, 0x8a8a98); // tapa
    box(0.55, 0.05, 0.4, 0x14141a, -0.45, SH + 0.88, 0.15, 0x9a9aaa); // equipos
    box(0.55, 0.05, 0.4, 0x14141a, 0.45, SH + 0.88, 0.15, 0x9a9aaa);
    box(0.30, 0.05, 0.38, 0x14141a, 0, SH + 0.88, 0.15, 0x9a9aaa);
    scene.add(stageGroup);

  }

  /* ------------------------------ pantallas ------------------------------ */
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

  function visibleScreens() {
    return state.screens.filter((s) => s.visible !== false && s.widthPx > 0 && s.heightPx > 0 && s.widthM > 0 && s.heightM > 0);
  }

  function signature() {
    return visibleScreens().map((s) => [s.id, s.x, s.y, s.widthPx, s.heightPx, s.widthM, s.heightM, s.label, s.location, s.role3d || ""].join("|")).join(";");
  }

  /** Rol inicial de cada pantalla: "wall" = pared trasera detrás del DJ; "ceiling" = techo. */
  function roleOf(s) {
    if (s.role3d === "wall" || s.role3d === "ceiling") return s.role3d;
    // solo por la etiqueta (la "ubicación" puede ser "Central" en todas las pantallas)
    return /central|fondo|trasera|back/i.test(String(s.label || "")) ? "wall" : "ceiling";
  }

  /**
   * Disposición inicial a partir del lienzo 2D (metros según el pitch):
   *  - techo: planta (x→X, y→Z) a la altura ceilH, mirando hacia abajo.
   *  - pared: vertical, sobre el escenario, detrás del DJ y de cara al público.
   */
  function computeAuto(screens) {
    const c = cfg();
    const out = { k: 0.001, pos: new Map(), rot: new Map(), frontZ: 0 };
    if (!screens.length) return out;
    const ks = screens.map((s) => s.widthM / s.widthPx).sort((a, b) => a - b);
    const k = ks[Math.floor(ks.length / 2)];
    out.k = k;
    const ceil = screens.filter((s) => roleOf(s) === "ceiling");
    const wall = screens.filter((s) => roleOf(s) === "wall");
    const bbox = (arr) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      arr.forEach((s) => { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x + s.widthPx); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y + s.heightPx); });
      return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, maxY };
    };
    // techo
    let zBack = -2;
    if (ceil.length) {
      const B = bbox(ceil);
      zBack = Infinity;
      ceil.forEach((s) => {
        const z = (B.cy - (s.y + s.heightPx / 2)) * k;
        out.pos.set(s.id, new THREE.Vector3((s.x + s.widthPx / 2 - B.cx) * k, c.ceilH, z));
        out.rot.set(s.id, [90, 0, 0]);
        zBack = Math.min(zBack, z - s.heightM / 2);
      });
    }
    // el escenario entra bajo el techo; la pared va al fondo del escenario
    out.frontZ = zBack + STAGE.overhang;
    const wallZ = out.frontZ - STAGE.d + 0.15;
    if (wall.length) {
      const B = bbox(wall);
      wall.forEach((s) => {
        out.pos.set(s.id, new THREE.Vector3((s.x + s.widthPx / 2 - B.cx) * k, STAGE.h + 0.1 + (B.maxY - (s.y + s.heightPx / 2)) * k, wallZ));
        out.rot.set(s.id, [0, 0, 0]);
      });
    }
    return out;
  }

  /** Firma de los datos 3D guardados en las pantallas (para detectar cambios externos, como deshacer/rehacer). */
  function offsSig() {
    return visibleScreens().map((s) => JSON.stringify([s.view3d || null, s.role3d || null])).join(";");
  }
  function refsChanged() {
    const list = visibleScreens();
    if (!V.refs || V.refs.length !== list.length) return true;
    for (let i = 0; i < list.length; i++) if (V.refs[i] !== list[i]) return true;
    return false;
  }

  function disposeItem(it) {
    if (it.group.parent) it.group.parent.remove(it.group);
    it.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }

  function makeLabel(text) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 96;
    const x = c.getContext("2d");
    x.font = "600 44px Inter, Arial, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = "rgba(0,0,0,.55)";
    const w = Math.min(500, x.measureText(text).width + 40);
    x.fillRect((512 - w) / 2, 14, w, 68);
    x.fillStyle = "#e8e8ee";
    x.fillText(text, 256, 49);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.renderOrder = 10;
    sp.scale.set(1.3, 1.3 * 96 / 512, 1);
    return sp;
  }

  function rebuild() {
    const keepSel = V.sel.slice();
    transform.detach();
    if (V.pivot) { scene.remove(V.pivot); V.pivot = null; }
    V.items.forEach(disposeItem);
    V.items.clear();

    const screens = visibleScreens();
    const { pos, rot: autoRotMap, frontZ } = computeAuto(screens);
    V.stageFrontZ = frontZ;
    const maxSide = screens.reduce((m, s) => Math.max(m, s.widthPx, s.heightPx), 1);
    const q = Math.min(1, Math.min(cfg().texQ, renderer.capabilities.maxTextureSize || 4096) / maxSide);
    V.q = q;

    screens.forEach((s) => {
      const W = s.widthM, H = s.heightM, T = 0.03;
      const group = new THREE.Group();
      group.rotation.order = "YXZ";

      const tw = Math.max(1, Math.round(s.widthPx * q)), th = Math.max(1, Math.round(s.heightPx * q));
      const cv = document.createElement("canvas");
      cv.width = tw; cv.height = th;
      const tex = new THREE.CanvasTexture(cv);
      tex.encoding = THREE.sRGBEncoding;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 4;

      const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      face.position.z = T / 2 + 0.001;
      const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, T), new THREE.MeshBasicMaterial({ color: 0x15151a }));
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W + 0.02, H + 0.02, T + 0.02)),
        new THREE.LineBasicMaterial({ color: 0xffb000 }));
      edges.visible = false;
      const label = makeLabel(`${s.label || ""} ${s.location ? "· " + s.location : ""}`.trim() || "Pantalla");
      label.position.set(0, H / 2 + 0.16, 0);

      group.add(back, face, edges, label);
      group.userData.id = s.id;
      group.name = `Pantalla_${(s.label || s.id).toString().replace(/[^\w-]+/g, "_")}`;
      face.name = group.name + "_LED"; back.name = group.name + "_cuerpo";
      face.userData.id = s.id;
      back.userData.id = s.id;

      const auto = pos.get(s.id).clone();
      const v = s.view3d || {};
      group.position.set(auto.x + num(v.dx, 0), auto.y + num(v.dy, 0), auto.z + num(v.dz, 0));
      const R = Array.isArray(v.rot) ? v.rot : (autoRotMap.get(s.id) || [0, 0, 0]);
      group.rotation.set(rad(R[0]), rad(R[1]), rad(R[2]));
      scene.add(group);

      V.items.set(s.id, { group, face, back, outline: edges, label, tex, cv, ctx: cv.getContext("2d"), tw, th, auto, s });
    });

    V.sig = signature();
    V.refs = screens.slice();
    V.offSig = offsSig();
    V.dirty = true;
    applyEnvFlags();
    placeStage();
    select(keepSel, true);
    updateAxis();
  }

  function placeStage() {
    const frontZ = V.stageFrontZ || 0;
    stageGroup.position.set(0, 0, frontZ - STAGE.d / 2);
  }

  function applyEnvFlags() {
    const c = cfg();
    gridGroup.visible = !!c.grid;
    stageGroup.visible = !!c.stage;
    V.items.forEach((it) => { it.label.visible = !!c.labels; });
    transform.setTranslationSnap(c.snap ? c.moveStep : null);
    transform.setRotationSnap(c.snap ? rad(c.rotStep) : null);
  }

  /* ------------------------------ textura en vivo ------------------------------ */
  function refreshTextures() {
    if (!V.items.size) return;
    const R = LED.RenderEngine, A = LED.AnimationEngine, q = V.q || 1;
    R.computeCanvasBounds();
    const w = state.canvas.computedWidth, h = state.canvas.computedHeight;
    const fw = Math.max(1, Math.ceil(w * q)), fh = Math.max(1, Math.ceil(h * q));
    if (!V.full) { V.full = document.createElement("canvas"); V.fullCtx = V.full.getContext("2d"); }
    if (V.full.width !== fw || V.full.height !== fh) { V.full.width = fw; V.full.height = fh; }
    const isAnim = A.isActive(), fx = V.fullCtx;
    // se dibuja el cuadro directamente a tamaño reducido (mucho más liviano que dibujar a resolución completa)
    fx.setTransform(q, 0, 0, q, 0, 0);
    R.renderFrame(fx, w, h, isAnim ? A.currentTime : 0, { animate: isAnim, showOverlays: false, transparentBg: false });
    fx.setTransform(1, 0, 0, 1, 0, 0);
    V.items.forEach((it) => {
      it.ctx.imageSmoothingEnabled = true;
      it.ctx.drawImage(V.full, it.s.x * q, it.s.y * q, it.s.widthPx * q, it.s.heightPx * q, 0, 0, it.tw, it.th);
      it.tex.needsUpdate = true;
    });
  }

  /* ------------------------------ selección y gizmo ------------------------------ */
  /** Devuelve las pantallas del pivote múltiple a la escena (conservando su transformación) y, si se pide, guarda sus desplazamientos. */
  function releasePivot(write) {
    if (!V.pivot) return;
    V.sel.forEach((id) => {
      const it = V.items.get(id);
      if (!it) return;
      scene.attach(it.group);
      if (write) writeOffsets(it);
    });
    scene.remove(V.pivot);
    V.pivot = null;
  }

  /** Selecciona una o varias pantallas (ids). Con varias, el gizmo mueve/rota el conjunto. */
  function select(ids, silent) {
    ids = (Array.isArray(ids) ? ids : (ids ? [ids] : [])).filter((id, i, arr) => V.items.has(id) && arr.indexOf(id) === i);
    transform.detach();
    releasePivot(false);
    V.sel = ids;
    V.selId = ids.length ? ids[ids.length - 1] : null;
    V.items.forEach((it, k) => { it.outline.visible = ids.includes(k); });
    if (ids.length === 1) {
      transform.attach(V.items.get(ids[0]).group);
    } else if (ids.length > 1) {
      const c = new THREE.Vector3();
      ids.forEach((id) => c.add(V.items.get(id).group.position));
      c.multiplyScalar(1 / ids.length);
      V.pivot = new THREE.Object3D();
      V.pivot.position.copy(c);
      scene.add(V.pivot);
      V.pivot.updateMatrixWorld(true);
      ids.forEach((id) => V.pivot.attach(V.items.get(id).group));
      transform.attach(V.pivot);
    }
    if (ids.length) {
      transform.setMode(V.tool);
      transform.setSpace(V.tool === "translate" ? "world" : "local");
    }
    findPartner();
    if (!silent) {
      state.selectedScreenId = V.selId;
      state.selectedScreenIds = ids.slice();
    }
    V.needsDraw = true;
    renderPanel();
  }

  function writeOffsets(it) {
    const g = it.group;
    it.s.view3d = {
      dx: f2(g.position.x - it.auto.x), dy: f2(g.position.y - it.auto.y), dz: f2(g.position.z - it.auto.z),
      rot: [Math.round(deg(g.rotation.x) * 10) / 10, Math.round(deg(g.rotation.y) * 10) / 10, Math.round(deg(g.rotation.z) * 10) / 10]
    };
    V.offSig = offsSig();
  }

  /* ------------------------------ eje central y simetría ------------------------------ */
  /** X del eje central: centro de la(s) pantalla(s) de pared; si no hay, centro de todas. */
  function axisX() {
    const walls = Array.from(V.items.keys()).filter((id) => roleOf(V.items.get(id).s) === "wall");
    const ids = walls.length ? walls : Array.from(V.items.keys());
    if (!ids.length) return 0;
    const b = boxOf(ids);
    return (b.min.x + b.max.x) / 2;
  }
  function updateAxis() {
    if (V.axisGroup) {
      scene.remove(V.axisGroup);
      V.axisGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      V.axisGroup = null;
    }
    if (!cfg().axisShow || !V.items.size) { V.needsDraw = true; return; }
    const all = boxOf(Array.from(V.items.keys()));
    const cx = axisX(), z0 = all.min.z - 2.5, z1 = all.max.z + 2.5, top = Math.max(all.max.y, 0.5);
    const g = new THREE.Group();
    const mat = () => new THREE.LineDashedMaterial({ color: 0x00e5ff, dashSize: 0.25, gapSize: 0.12, transparent: true, opacity: 0.85 });
    const line = (a, b) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat()); l.computeLineDistances(); g.add(l); };
    line(new THREE.Vector3(cx, 0.012, z0), new THREE.Vector3(cx, 0.012, z1));      // en el piso
    line(new THREE.Vector3(cx, top, z0), new THREE.Vector3(cx, top, z1));          // arriba
    line(new THREE.Vector3(cx, 0.012, all.min.z - 0.05), new THREE.Vector3(cx, top, all.min.z - 0.05)); // vertical al fondo
    g.name = "EjeCentral";
    g.userData.ref = true;
    V.axisGroup = g; scene.add(g); V.needsDraw = true;
  }
  /** Calcula la pantalla "gemela" (simétrica respecto al eje) de la seleccionada, si hay una sola. */
  function findPartner() {
    V.partnerId = null; V.symCx = axisX();
    if (V.sel.length !== 1) return;
    const me = V.items.get(V.sel[0]); if (!me) return;
    const role = roleOf(me.s);
    const mx = 2 * V.symCx - me.group.position.x;
    let best = null;
    V.items.forEach((it, id) => {
      if (id === V.sel[0] || roleOf(it.s) !== role) return;
      const d = Math.hypot(it.group.position.x - mx, it.group.position.y - me.group.position.y, it.group.position.z - me.group.position.z);
      if (d < 3 && (!best || d < best.d)) best = { d, id };
    });
    if (best && Math.abs(me.group.position.x - V.symCx) > 0.05) V.partnerId = best.id;
  }
  function mirrorPartner() {
    if (!cfg().sym || !V.partnerId || V.sel.length !== 1) return;
    const me = V.items.get(V.sel[0]), pt = V.items.get(V.partnerId);
    if (!me || !pt) return;
    const g = me.group;
    pt.group.position.set(2 * V.symCx - g.position.x, g.position.y, g.position.z);
    pt.group.rotation.set(g.rotation.x, -g.rotation.y, -g.rotation.z);
    writeOffsets(pt);
  }
  /** Centra la selección (como conjunto) sobre el eje central. */
  function centerOnAxis() {
    if (!V.sel.length) return;
    const ids = V.sel.slice();
    const cx = axisX();
    releasePivot(false);
    const b = boxOf(ids);
    const d = cx - (b.min.x + b.max.x) / 2;
    ids.forEach((id) => { const it = V.items.get(id); if (it) { it.group.position.x += d; writeOffsets(it); } });
    placeStage(); LED.Persistence.saveAuto(); select(ids, true); updateAxis(); V.needsDraw = true;
  }

  /* ------------------------------ imán y alineación ------------------------------ */
  const AX = ["x", "y", "z"];
  function boxOf(ids) {
    const b = new THREE.Box3();
    ids.forEach((id) => { const it = V.items.get(id); if (it) { it.back.updateWorldMatrix(true, false); b.union(new THREE.Box3().setFromObject(it.back)); } });
    return b;
  }
  /** Desplaza el objeto que se arrastra para que sus bordes/centro coincidan con los de otras pantallas (a menos de magnetDist). */
  function applyMagnet(obj) {
    const c = cfg();
    V.altDown = V.altDown || false;
    if (!c.magnet || V.altDown || V.tool !== "translate") { setMagnetMsg(""); return; }
    const mine = boxOf(V.sel);
    if (mine.isEmpty()) return;
    const axisStr = String(V.forceAxis || transform.axis || "").toLowerCase();
    const others = Array.from(V.items.keys()).filter((id) => !V.sel.includes(id) && !(c.sym && id === V.partnerId));
    if (!others.length && !c.axisShow) return;
    const msgs = [];
    AX.forEach((ax) => {
      if (axisStr.indexOf(ax) < 0) return;
      const mv = [mine.min[ax], (mine.min[ax] + mine.max[ax]) / 2, mine.max[ax]];
      let best = null;
      others.forEach((id) => {
        const ob = boxOf([id]);
        const ov = [ob.min[ax], (ob.min[ax] + ob.max[ax]) / 2, ob.max[ax]];
        mv.forEach((m, i) => ov.forEach((o, j) => {
          const d = o - m;
          if (Math.abs(d) <= c.magnetDist && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, id, i, j };
        }));
      });
      if (ax === "x" && c.axisShow) {
        const cx = V.symCx != null ? V.symCx : axisX();
        mv.forEach((m, i) => { const d = cx - m; if (Math.abs(d) <= c.magnetDist && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, id: null, i, j: 1 }; });
      }
      if (best) {
        obj.position[ax] += best.d;
        const nm = ["borde −", "centro", "borde +"];
        const it = best.id ? V.items.get(best.id) : null;
        msgs.push(ax.toUpperCase() + ": " + nm[best.i] + " ↔ " + (it ? nm[best.j] + " de " + (it.s.label || best.id) : "eje central"));
      }
    });
    setMagnetMsg(msgs.join("  ·  "));
  }
  function setMagnetMsg(t) {
    if (!V.magnetEl) V.magnetEl = root.querySelector(".v3d-magnet");
    if (V.magnetEl) { V.magnetEl.textContent = t; V.magnetEl.style.display = t ? "block" : "none"; }
  }
  /** Alinea las pantallas seleccionadas con la primera seleccionada (referencia). axis: x|y|z · mode: min|mid|max */
  function alignSel(ax, mode) {
    if (V.sel.length < 2) return;
    const ids = V.sel.slice();
    releasePivot(false);
    const ref = boxOf([ids[0]]);
    const pick = (b) => (mode === "min" ? b.min[ax] : mode === "max" ? b.max[ax] : (b.min[ax] + b.max[ax]) / 2);
    const target = pick(ref);
    ids.slice(1).forEach((id) => {
      const it = V.items.get(id); if (!it) return;
      const d = target - pick(boxOf([id]));
      it.group.position[ax] += d;
      writeOffsets(it);
    });
    placeStage();
    LED.Persistence.saveAuto();
    select(ids, true);
    updatePanelValues();
    V.needsDraw = true;
  }
  /** Pega las demás pantallas contra la de referencia: su borde − queda en el borde + de la referencia (o al revés). */
  function abutSel(ax, side) {
    if (V.sel.length < 2) return;
    const ids = V.sel.slice();
    releasePivot(false);
    const ref = boxOf([ids[0]]);
    ids.slice(1).forEach((id) => {
      const it = V.items.get(id); if (!it) return;
      const b = boxOf([id]);
      const d = side === "after" ? ref.max[ax] - b.min[ax] : ref.min[ax] - b.max[ax];
      it.group.position[ax] += d;
      writeOffsets(it);
    });
    placeStage();
    LED.Persistence.saveAuto();
    select(ids, true);
    V.needsDraw = true;
  }
  root.querySelector("[data-a=\"video-cancel\"]").addEventListener("click", () => { V.vidCancel = true; });
  window.addEventListener("keydown", (e) => { if (e.key === "Alt") V.altDown = true; });
  window.addEventListener("keyup", (e) => { if (e.key === "Alt") V.altDown = false; });
  window.addEventListener("blur", () => { V.altDown = false; });

  function onGizmoChange() {
    if (V.dragging) applyMagnet(V.pivot || V.items.get(V.selId)?.group || { position: new THREE.Vector3() });
    if (V.pivot) { V.needsDraw = true; return; } // varias: se guarda al soltar
    const it = V.items.get(V.selId);
    if (!it) return;
    writeOffsets(it);
    mirrorPartner();
    placeStage();
    updatePanelValues();
    V.needsDraw = true;
  }
  function onGizmoEnd() {
    setMagnetMsg("");
    if (V.pivot) {
      const ids = V.sel.slice();
      releasePivot(true);
      select(ids, true);   // vuelve a armar el pivote en el nuevo centro
    }
    placeStage();
    findPartner();
    updateAxis();
    LED.Persistence.saveAuto();
  }

  /* ------------------------------ puntero ------------------------------ */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function bindPointer() {
    let down = null;
    glCanvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, axis: transform.axis }; });
    glCanvas.addEventListener("pointerup", (e) => {
      if (!down || V.dragging || down.axis) { down = null; return; }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 4 || e.button !== 0) return;
      const r = glCanvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const targets = [];
      V.items.forEach((it) => targets.push(it.face, it.back));
      const hit = ray.intersectObjects(targets, false)[0];
      const id = hit ? hit.object.userData.id : null;
      if (e.shiftKey) {
        if (id) select(V.sel.includes(id) ? V.sel.filter((x) => x !== id) : V.sel.concat(id));
      } else {
        select(id ? [id] : []);
      }
      syncSidebarSelection();
    });
  }

  function syncSidebarSelection() {
    // refresca la lista de pantallas del panel izquierdo (si la app lo expone)
    try { const U = LED.UIController; if (U) { U.updateActiveScreenForm && U.updateActiveScreenForm(); U.updateSelectionHint && U.updateSelectionHint(); U.updateScreensSelector && U.updateScreensSelector(); } } catch (e) { /* noop */ }
    try { LED.RenderEngine.render(); } catch (e) { /* noop */ }
  }

  /* ------------------------------ panel ------------------------------ */
  function renderPanel() {
    const c = cfg();
    const it = V.items.get(V.selId);
    const multi = V.sel.length > 1;
    const selHtml = multi ? `
      <div class="v3d-sel">${V.sel.length} pantallas seleccionadas</div>
      <div class="v3d-none" style="margin-bottom:4px">El gizmo las mueve o rota juntas.</div>
      <div class="row"><label>Montaje</label><select data-c="role" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px"><option value="">— mixto —</option><option value="ceiling">Techo</option><option value="wall">Pared detrás del DJ</option></select></div>
      <div class="btns" style="margin-top:6px"><button data-a="reset-one">Restaurar</button><button data-a="sel-none">Deseleccionar</button></div>
      <div class="btns" style="margin-top:4px"><button data-a="center-axis">Centrar conjunto en el eje</button></div>
      <h4>Alinear (referencia: ${(V.items.get(V.sel[0]).s.label) || "la 1ª seleccionada"})</h4>
      <div class="v3d-none" style="margin-bottom:4px">Las demás se mueven hasta coincidir con la primera que elegiste.</div>
      ${[["x", "Ancho X", "Izq", "Centro", "Der"], ["y", "Alto Y", "Abajo", "Centro", "Arriba"], ["z", "Prof. Z", "Fondo", "Centro", "Frente"]].map((r) => `<div class="row"><label style="min-width:56px">${r[1]}</label><div class="btns" style="flex:1"><button data-al="${r[0]}:min">${r[2]}</button><button data-al="${r[0]}:mid">${r[3]}</button><button data-al="${r[0]}:max">${r[4]}</button></div></div>`).join("")}
      <div class="row"><label style="min-width:56px">Pegar X</label><div class="btns" style="flex:1"><button data-ab="x:before">← a la izq.</button><button data-ab="x:after">a la der. →</button></div></div>` : it ? `
      <div class="v3d-sel">${it.s.label || ""} ${it.s.location ? "· " + it.s.location : ""} — ${f2(it.s.widthM)} × ${f2(it.s.heightM)} m</div>
      <div class="row grid3"><div><span>X (m)</span><input type="number" step="0.05" data-f="px"></div><div><span>Y (m)</span><input type="number" step="0.05" data-f="py"></div><div><span>Z (m)</span><input type="number" step="0.05" data-f="pz"></div></div>
      <div class="row grid3"><div><span>Rot X°</span><input type="number" step="5" data-f="rx"></div><div><span>Rot Y°</span><input type="number" step="5" data-f="ry"></div><div><span>Rot Z°</span><input type="number" step="5" data-f="rz"></div></div>
      <div class="row"><label>Montaje</label><select data-c="role" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px"><option value="ceiling" ${roleOf(it.s) === "ceiling" ? "selected" : ""}>Techo</option><option value="wall" ${roleOf(it.s) === "wall" ? "selected" : ""}>Pared detrás del DJ</option></select></div>
      <div class="btns" style="margin-top:6px"><button data-a="floor">Apoyar en piso</button><button data-a="center-axis">Centrar en el eje</button><button data-a="reset-one">Restaurar</button></div>`
      : `<div class="v3d-none">Hacé clic en una pantalla para moverla o rotarla. Shift + clic suma varias.</div>`;
    panel.innerHTML = `
      <h4>Historial</h4>
      <div class="btns"><button data-a="undo">↶ Deshacer (Ctrl+Z)</button><button data-a="redo">Rehacer (Ctrl+Y) ↷</button></div>
      <h4>Herramienta</h4>
      <div class="btns"><button data-a="tool-translate" class="${V.tool === "translate" ? "on" : ""}">Mover (W)</button><button data-a="tool-rotate" class="${V.tool === "rotate" ? "on" : ""}">Rotar (E)</button></div>
      <label class="chk"><input type="checkbox" data-c="sym" ${c.sym ? "checked" : ""}> Simetría: la gemela se mueve en espejo respecto al eje</label>
      <label class="chk"><input type="checkbox" data-c="axisShow" ${c.axisShow ? "checked" : ""}> Mostrar eje central (celeste)</label>
      <label class="chk"><input type="checkbox" data-c="magnet" ${c.magnet ? "checked" : ""}> Imán a bordes y centros de otras pantallas</label>
      <div class="row"><label>Alcance del imán</label><input type="number" data-c="magnetDist" step="0.05" min="0.02" value="${c.magnetDist}" style="width:64px"> <label>m</label></div>
      <label class="chk"><input type="checkbox" data-c="snap" ${c.snap ? "checked" : ""}> Ajuste por pasos</label>
      <div class="row"><label>Mover</label><input type="number" data-c="moveStep" step="0.05" min="0.01" value="${c.moveStep}" style="width:64px"> <label>m</label>
      <label style="margin-left:6px">Rotar</label><input type="number" data-c="rotStep" step="5" min="1" value="${c.rotStep}" style="width:56px"> <label>°</label></div>
      <h4>Pantalla seleccionada</h4>${selHtml}
      <h4>Vista</h4>
      <div class="btns"><button data-a="view-persp">Perspectiva</button><button data-a="view-front">Frente</button><button data-a="view-bottom">Desde abajo</button><button data-a="view-top">Arriba</button><button data-a="view-side">Lateral</button><button data-a="frame">Encuadrar (F)</button></div>
      <h4>Rendimiento</h4>
      <div class="row"><label>Calidad de imagen</label><select data-c="texQ" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px"><option value="512" ${c.texQ === 512 ? "selected" : ""}>Baja (512)</option><option value="1024" ${c.texQ === 1024 ? "selected" : ""}>Media (1024)</option><option value="2048" ${c.texQ === 2048 ? "selected" : ""}>Alta (2048)</option><option value="4096" ${c.texQ === 4096 ? "selected" : ""}>Máxima (4096)</option></select></div>
      <div class="row"><label>Cuadros por seg.</label><select data-c="fps" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px"><option value="12" ${c.fps === 12 ? "selected" : ""}>12</option><option value="15" ${c.fps === 15 ? "selected" : ""}>15</option><option value="24" ${c.fps === 24 ? "selected" : ""}>24</option><option value="30" ${c.fps === 30 ? "selected" : ""}>30</option></select></div>
      <h4>Techo</h4>
      <div class="row"><label>Altura del techo</label><input type="number" step="0.1" min="1" data-c="ceilH" value="${c.ceilH}" style="width:70px"> <label>m</label></div>
      <h4>Entorno</h4>
      <label class="chk"><input type="checkbox" data-c="grid" ${c.grid ? "checked" : ""}> Grilla de piso (1 m)</label>
      <label class="chk"><input type="checkbox" data-c="stage" ${c.stage ? "checked" : ""}> Escenario y cabina de DJ</label>
      <label class="chk"><input type="checkbox" data-c="labels" ${c.labels ? "checked" : ""}> Etiquetas de pantallas</label>
      <h4>Pantallas</h4>
      <div class="btns"><button data-a="sel-all">Seleccionar todas (A)</button><button data-a="reset-all">Restaurar layout del lienzo</button></div>
      <h4>Exportar</h4>
      <div class="btns"><button data-a="shot">Captura PNG</button><button data-a="glb">Escena 3D (.glb)</button></div>
      <h4>Video de la animación</h4>
      <div class="row"><label>Resolución</label><select data-v="res" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px">${Object.keys(VRES).map((k) => `<option value="${k}" ${V.vopt.res === k ? "selected" : ""}>${VRES[k]}</option>`).join("")}</select></div>
      <div class="row"><label>Cámara</label><select data-v="cam" style="flex:1;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px"><option value="fixed" ${V.vopt.cam === "fixed" ? "selected" : ""}>Fija (la vista actual)</option><option value="orbit" ${V.vopt.cam === "orbit" ? "selected" : ""}>Giro 360° alrededor</option><option value="sway" ${V.vopt.cam === "sway" ? "selected" : ""}>Vaivén suave</option></select></div>
      <div class="row"><label>Repeticiones del loop</label><select data-v="loops" style="width:70px;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px">${[1, 2, 3, 4, 6, 8].map((n) => `<option value="${n}" ${V.vopt.loops === n ? "selected" : ""}>${n}</option>`).join("")}</select>
      <label style="margin-left:6px">fps</label><select data-v="fps" style="width:60px;background:#0b0b0f;color:#eee;border:1px solid #30303b;border-radius:4px;padding:4px">${[24, 25, 30, 60].map((n) => `<option value="${n}" ${V.vopt.fps === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
      <div class="v3d-none v3d-vinfo" style="margin:2px 0 4px"></div>
      <div class="btns"><button data-a="video">● Exportar video (.mp4)</button></div>
      <div class="v3d-none" style="margin-top:4px">Se dibuja cuadro por cuadro (sin saltos aunque la PC vaya lenta). Usa la animación configurada en la pestaña Animación y la vista de cámara actual.</div>
      <div class="v3d-none" style="margin-top:4px">El .glb abre en Blender, TouchDesigner, Unity, etc. con tamaños reales en metros y la imagen actual en cada pantalla.</div>`;
    updatePanelValues();
    updateVideoInfo();
  }

  function updatePanelValues() {
    const it = V.items.get(V.selId);
    if (!it || V.sel.length !== 1) return;
    const set = (k, v) => { const el = panel.querySelector(`[data-f="${k}"]`); if (el && document.activeElement !== el) el.value = f2(v); };
    set("px", it.group.position.x); set("py", it.group.position.y); set("pz", it.group.position.z);
    set("rx", deg(it.group.rotation.x)); set("ry", deg(it.group.rotation.y)); set("rz", deg(it.group.rotation.z));
  }

  panel.addEventListener("input", (e) => {
    const f = e.target.dataset && e.target.dataset.f;
    if (f) {
      const it = V.items.get(V.selId); if (!it || V.sel.length !== 1) return;
      const v = parseFloat(e.target.value); if (!Number.isFinite(v)) return;
      const g = it.group;
      if (f === "px") g.position.x = v; else if (f === "py") g.position.y = v; else if (f === "pz") g.position.z = v;
      else if (f === "rx") g.rotation.x = rad(v); else if (f === "ry") g.rotation.y = rad(v); else if (f === "rz") g.rotation.z = rad(v);
      writeOffsets(it); mirrorPartner(); placeStage(); V.needsDraw = true;
      LED.Persistence.saveAuto();
    }
    const c = e.target.dataset && e.target.dataset.c;
    if (c === "magnetDist") { const v = parseFloat(e.target.value); if (v > 0) setCfg({ magnetDist: v }); }
    if (c && (c === "moveStep" || c === "rotStep")) {
      const v = parseFloat(e.target.value); if (v > 0) { setCfg({ [c]: v }); applyEnvFlags(); }
    }
    if (c === "ceilH") {
      const v = parseFloat(e.target.value); if (v >= 1 && v <= 30) { setCfg({ ceilH: v }); V.sig = ""; }
    }
  });
  panel.addEventListener("change", (e) => {
    const c = e.target.dataset && e.target.dataset.c;
    if (c && e.target.type === "checkbox") { setCfg({ [c]: e.target.checked }); applyEnvFlags(); if (c === "axisShow") updateAxis(); V.needsDraw = true; }
    const vk = e.target.dataset && e.target.dataset.v;
    if (vk) { V.vopt[vk] = vk === "res" || vk === "cam" ? e.target.value : parseInt(e.target.value, 10); updateVideoInfo(); }
    if (c === "texQ" || c === "fps") { setCfg({ [c]: parseInt(e.target.value, 10) }); if (c === "texQ") V.sig = ""; V.dirty = true; }
    if (c === "role") {
      if (e.target.value && V.sel.length) {
        V.sel.forEach((id) => { const it = V.items.get(id); if (it) { it.s.role3d = e.target.value; delete it.s.view3d; } });
        V.sig = ""; LED.Persistence.saveAuto();
      }
    }
  });
  panel.addEventListener("click", (e) => {
    const al = e.target.dataset && e.target.dataset.al, ab = e.target.dataset && e.target.dataset.ab;
    if (al) { const [ax, m] = al.split(":"); alignSel(ax, m); return; }
    if (ab) { const [ax, m] = ab.split(":"); abutSel(ax, m); return; }
    const a = e.target.dataset && e.target.dataset.a;
    if (!a) return;
    const it = V.items.get(V.selId);
    if (a === "center-axis") { centerOnAxis(); return; }
    if (a === "video") { exportVideo(); return; }
    if (a === "video-cancel") { V.vidCancel = true; return; }
    if (a === "undo") { LED.HistoryEngine.undo(); return; }
    if (a === "redo") { LED.HistoryEngine.redo(); return; }
    if (a === "tool-translate" || a === "tool-rotate") { setTool(a.slice(5)); }
    else if (a === "floor" && it && V.sel.length === 1) {
      const box = new THREE.Box3().setFromObject(it.back);
      it.group.position.y += -box.min.y; writeOffsets(it); LED.Persistence.saveAuto(); updatePanelValues(); V.needsDraw = true;
    } else if (a === "reset-one" && V.sel.length) {
      V.sel.forEach((id) => { const x = V.items.get(id); if (x) delete x.s.view3d; });
      LED.Persistence.saveAuto(); V.sig = ""; // fuerza reconstrucción
    } else if (a === "sel-all") {
      select(Array.from(V.items.keys())); syncSidebarSelection();
    } else if (a === "sel-none") {
      select([]); syncSidebarSelection();
    } else if (a === "reset-all") {
      state.screens.forEach((s) => { delete s.view3d; delete s.role3d; }); LED.Persistence.saveAuto(); V.sig = "";
    } else if (a === "frame") frameAll();
    else if (a.startsWith("view-")) setView(a.slice(5));
    else if (a === "shot") screenshot();
    else if (a === "glb") exportGLB();
  });

  function setTool(t) {
    V.tool = t;
    transform.setMode(t);
    transform.setSpace(t === "translate" ? "world" : "local");
    renderPanel();
    V.needsDraw = true;
  }

  /* ------------------------------ cámara ------------------------------ */
  function bounds() {
    const b = new THREE.Box3();
    V.items.forEach((it) => b.expandByObject(it.group));
    if (stageGroup && stageGroup.visible && !b.isEmpty()) b.expandByObject(stageGroup);
    if (b.isEmpty()) b.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
    return b;
  }
  function frameAll(dir) {
    if (!dir) { setView("persp"); return; }
    const b = bounds(), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z, 1) * 0.5;
    const dist = r / Math.tan(rad(camera.fov / 2)) * 1.25 + 1;
    const d = dir.clone().normalize();
    orbit.target.copy(c);
    camera.position.copy(c).addScaledVector(d, dist);
    camera.near = 0.05; camera.far = Math.max(500, dist * 20); camera.updateProjectionMatrix();
    orbit.update();
    V.needsDraw = true;
  }
  function setView(v) {
    const dirs = {
      persp: new THREE.Vector3(0.5, -0.02, 1),
      front: new THREE.Vector3(0, 0.0001, 1), top: new THREE.Vector3(0, 1, 0.0001),
      bottom: new THREE.Vector3(0, -1, 0.0001), side: new THREE.Vector3(1, 0.0001, 0)
    };
    frameAll(dirs[v] || dirs.persp);
  }

  function screenshot() {
    draw(true);
    glCanvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `vista3d_${Date.now()}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  }

  /* ------------------------------ exportar video ------------------------------ */
  V.vopt = { res: "1920x1080", cam: "fixed", loops: 1, fps: 30 };
  const VRES = { "1280x720": "HD 1280×720", "1920x1080": "Full HD 1920×1080", "2560x1440": "2K 2560×1440", "3840x2160": "4K 3840×2160", "1080x1920": "Vertical 1080×1920", "1080x1080": "Cuadrado 1080×1080" };

  function videoInfo() {
    const A = LED.AnimationEngine, o = V.vopt;
    let D = 1;
    try { D = A.getLoopDuration(); } catch (e) { /* noop */ }
    const sec = D * o.loops, frames = Math.max(1, Math.round(sec * o.fps));
    return { sec, frames };
  }
  function updateVideoInfo() {
    const el = panel.querySelector(".v3d-vinfo");
    if (el) { const i = videoInfo(); el.textContent = `Duración: ${i.sec.toFixed(1)} s · ${i.frames} cuadros`; }
  }

  async function exportVideo() {
    if (V.exporting) return;
    if (!V.items.size) { alert("No hay pantallas para exportar."); return; }
    const o = V.vopt, A = LED.AnimationEngine;
    const [W0, H0] = o.res.split("x").map(Number);
    const W = W0 - (W0 % 2), H = H0 - (H0 % 2), fps = o.fps;
    const { sec, frames } = videoInfo();
    if (frames > 2400 && !confirm(`El video tiene ${frames} cuadros (${sec.toFixed(0)} s) y puede tardar bastante. ¿Continuar?`)) return;

    const bar = root.querySelector(".v3d-vprog"), bfill = bar.querySelector("i"), btxt = bar.querySelector("span");
    const showProg = (pct, txt) => { bar.style.display = "block"; bfill.style.width = pct + "%"; btxt.textContent = txt; };
    V.exporting = true; V.vidCancel = false;
    showProg(0, "Preparando…");

    // estado a restaurar
    const prev = { status: A.status, time: A.currentTime, size: renderer.getSize(new THREE.Vector2()), pr: renderer.getPixelRatio(), cam: camera.position.clone(), aspect: camera.aspect };
    const hidden = [];
    const hide = (obj) => { if (obj) { hidden.push([obj, obj.visible]); obj.visible = false; } };
    V.items.forEach((it) => hide(it.outline));
    hide(transform); hide(V.axisGroup);
    let output = null, ok = false;
    try {
      A.pause();
      if (A.status === "stopped") A.status = "paused";   // fuerza a que el motor dibuje la animación en cada cuadro
      showProg(0, "Cargando librería de video…");
      const mb = V.mb || (V.mb = await import("https://cdn.jsdelivr.net/npm/mediabunny@1.62.1/dist/bundles/mediabunny.min.mjs"));
      const bitrate = Math.round(Math.max(6e6, Math.min(80e6, W * H * fps * 0.15)));
      let codec = "avc", ext = "mp4";
      try { if (mb.canEncodeVideo && !(await mb.canEncodeVideo("avc", { width: W, height: H, bitrate }))) { codec = "vp9"; ext = "webm"; } } catch (e) { codec = "vp9"; ext = "webm"; }
      if (codec === "vp9") {
        try { if (mb.canEncodeVideo && !(await mb.canEncodeVideo("vp9", { width: W, height: H, bitrate }))) throw new Error("sin codec"); }
        catch (e) { throw new Error("Este navegador no puede codificar video (probá Chrome o Edge actualizado, o bajá la resolución)."); }
      }

      // render a la resolución pedida
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      camera.aspect = W / H; camera.updateProjectionMatrix();
      const vc = document.createElement("canvas"); vc.width = W; vc.height = H;
      const vx = vc.getContext("2d", { alpha: false });

      output = new mb.Output({
        format: codec === "avc" ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
        target: new mb.BufferTarget()
      });
      const source = new mb.CanvasSource(vc, { codec, bitrate, keyFrameInterval: 2, latencyMode: "quality" });
      output.addVideoTrack(source, { frameRate: fps });
      await output.start();

      const D = A.getLoopDuration();
      const tgt = orbit.target.clone();
      const off = prev.cam.clone().sub(tgt);
      const Y = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < frames; i++) {
        if (V.vidCancel) break;
        const t = i / fps;
        A.currentTime = D > 0 ? t % D : 0;
        const u = i / frames;
        if (o.cam === "orbit") { camera.position.copy(tgt).add(off.clone().applyAxisAngle(Y, u * Math.PI * 2)); camera.lookAt(tgt); }
        else if (o.cam === "sway") { camera.position.copy(tgt).add(off.clone().applyAxisAngle(Y, Math.sin(u * Math.PI * 2) * 0.5)); camera.lookAt(tgt); }
        refreshTextures();
        renderer.render(scene, camera);
        vx.drawImage(glCanvas, 0, 0, W, H);            // copia inmediata: el buffer WebGL no se conserva
        await source.add(t, 1 / fps);
        if (i % 3 === 2 || i === frames - 1) { showProg(Math.round(((i + 1) / frames) * 100), `Cuadro ${i + 1} de ${frames}`); await new Promise((r) => setTimeout(r)); }
      }
      if (V.vidCancel) { await output.cancel(); output = null; }
      else {
        showProg(100, "Finalizando archivo…");
        await output.finalize();
        const buf = output.target.buffer;
        if (!buf || !buf.byteLength) throw new Error("El video resultó vacío.");
        ok = true;
        V.lastVideo = { bytes: buf.byteLength, ext, codec, frames, W, H };
        const blob = new Blob([buf], { type: ext === "mp4" ? "video/mp4" : "video/webm" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `vista3d_${W}x${H}_${fps}fps.${ext}`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch (err) {
      console.error("[Vista 3D · video]", err);
      V.lastVideoError = String(err && err.message || err);
      alert("No se pudo exportar el video: " + V.lastVideoError);
    } finally {
      hidden.forEach(([obj, v]) => { obj.visible = v; });
      renderer.setPixelRatio(prev.pr);
      resize();
      camera.position.copy(prev.cam); orbit.update();
      if (prev.status === "stopped") A.stop();
      else { A.status = "paused"; A.currentTime = prev.time; A.lastRenderedFrame = -1; if (prev.status === "playing") A.play(); }
      try { LED.UIController.syncAnimationPlaybackUI && LED.UIController.syncAnimationPlaybackUI(); } catch (e) { /* noop */ }
      bar.style.display = "none";
      V.exporting = false; V.dirty = true; V.needsDraw = true;
    }
    return ok;
  }

  function exportGLB() {
    if (!window.THREE.GLTFExporter || !V.items.size) { alert("No hay pantallas para exportar (o falta GLTFExporter)."); return; }
    refreshTextures();
    const restore = [];
    V.items.forEach((it) => [it.outline, it.label].forEach((o) => { restore.push([o, o.visible]); o.visible = false; }));
    const groups = Array.from(V.items.values()).map((it) => it.group);
    const finish = () => restore.forEach(([o, v]) => { o.visible = v; });
    try {
      new THREE.GLTFExporter().parse(groups, (buf) => {
        finish();
        const blob = new Blob([buf], { type: "model/gltf-binary" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `pantallas_3d_${Date.now()}.glb`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      }, (err) => { finish(); alert("No se pudo exportar el .glb: " + (err && err.message || err)); }, { binary: true, onlyVisible: true, maxTextureSize: 4096 });
    } catch (err) { finish(); alert("No se pudo exportar el .glb: " + err.message); }
  }

  /* ------------------------------ loop ------------------------------ */
  function resize() {
    const w = Math.max(10, root.clientWidth), h = Math.max(10, root.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    V.needsDraw = true;
  }

  function draw(force) {
    renderer.render(scene, camera);
    V.needsDraw = false;
  }

  function syncWithEditor() {
    // cambios hechos en el editor 2D (posición, tamaño, deshacer…) o selección
    if (!V.dragging && (signature() !== V.sig || refsChanged() || offsSig() !== V.offSig)) rebuild();
    const ids2d = (state.selectedScreenIds || []).filter((id) => V.items.has(id));
    const key2d = ids2d.join(",");
    if (key2d !== V.lastKey2d) {
      V.lastKey2d = key2d;
      if (key2d !== V.sel.join(",") && !V.dragging) select(ids2d, true);
    }
  }

  function tick(ts) {
    if (!V.isOpen) return;
    V.raf = requestAnimationFrame(tick);
    if (V.exporting) return;
    if (ts - (V.lastCheck || 0) > 150) { V.lastCheck = ts; syncWithEditor(); }

    // las texturas se actualizan como máximo a "fps" cuadros por segundo; la escena solo se redibuja si algo cambió
    const anim = LED.AnimationEngine.isActive();
    const interval = 1000 / (cfg().fps || 24);
    if (V.dirty && (!anim || ts - V.lastFrame >= interval)) {
      V.dirty = false; V.lastFrame = ts;
      refreshTextures();
      V.needsDraw = true;
    }
    if (V.needsDraw) draw();
  }

  function open() {
    init();
    V.isOpen = true;
    root.classList.add("open");
    resize();
    V.sig = "";
    rebuild();
    { const ids = (state.selectedScreenIds || []).filter((id) => V.items.has(id)); if (ids.length) select(ids, true); V.lastKey2d = ids.join(","); }
    if (!V.framed) { frameAll(); V.framed = true; }
    V.dirty = true;
    cancelAnimationFrame(V.raf);
    V.raf = requestAnimationFrame(tick);
    glCanvas.focus();
  }
  function close() {
    V.isOpen = false;
    root.classList.remove("open");
    cancelAnimationFrame(V.raf);
    try { origRender.call(LED.RenderEngine); } catch (e) { /* noop */ } // el 2D no se dibuja mientras la vista 3D está abierta
  }

  btn.addEventListener("click", () => (V.isOpen ? close() : open()));
  root.querySelector("#v3d-close").addEventListener("click", close);

  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if (typing) return;
    if (!V.isOpen) { if ((e.key === "v" || e.key === "V") && !e.ctrlKey && !e.metaKey && !e.altKey) open(); return; }
    if (e.key === "Escape") close();
    else if (e.key === "w" || e.key === "W") setTool("translate");
    else if (e.key === "e" || e.key === "E") setTool("rotate");
    else if (e.key === "f" || e.key === "F") frameAll();
    else if ((e.key === "a" || e.key === "A") && !e.ctrlKey && !e.metaKey) { select(Array.from(V.items.keys())); syncSidebarSelection(); }
  });

  // Cambios en el editor 2D (cualquier edición llama a RenderEngine.render): marcar para refrescar texturas
  // Mientras la Vista 3D está abierta, el lienzo 2D (oculto) no se dibuja: se ahorra el doble trabajo en cada cuadro.
  const origRender = LED.RenderEngine.render;
  LED.RenderEngine.render = function () {
    V.dirty = true;
    if (V.isOpen) return undefined;
    return origRender.apply(this, arguments);
  };

  // Utilidades para pruebas
  window.V3D = { exportVideo, videoOpts: V.vopt, _sym: () => ({ partner: V.partnerId, cx: V.symCx }), centerOnAxis, updateAxis, axisX, _magnet: (id, axis) => { V.forceAxis = axis; const g = V.items.get(id).group; applyMagnet(g); V.forceAxis = null; return g.position.toArray(); }, alignSel, abutSel, boxOf, _endDrag: () => onGizmoEnd(), project: (id) => { const it = V.items.get(id); const v = it.group.position.clone().project(camera); const r = glCanvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, exportGLB, open, close, select, setTool, frameAll, setView, state: V, renderOnce: () => { if (!inited) init(); refreshTextures(); draw(true); } };
  }
})();
