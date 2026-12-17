/* =====================================================================
 * Proyectos — guardar varios proyectos de mapeo y cambiar entre ellos.
 * Se guardan en este navegador (IndexedDB). El proyecto actual se
 * guarda solo cada vez que editás. Requiere app.js (window.LED).
 * ===================================================================== */
(function () {
  "use strict";
  function boot() {
    if (window.__projectsMgr) return;
    window.__projectsMgr = true;
    const LED = window.LED;
    const { state, Persistence, HistoryEngine, UIController, RenderEngine, AnimationEngine } = LED;

    const DB_NAME = "led_grid_mapper_projects", STORE = "projects", CUR_KEY = "led_gm_current_project";
    const $ = (id) => document.getElementById(id);
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const uid = () => "p_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    /* ------------------------------ IndexedDB ------------------------------ */
    let dbp = null;
    function db() {
      if (!dbp) dbp = new Promise((res, rej) => {
        const rq = indexedDB.open(DB_NAME, 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: "id" });
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
      });
      return dbp;
    }
    const tx = async (mode, fn) => {
      const d = await db();
      return new Promise((res, rej) => {
        const t = d.transaction(STORE, mode), st = t.objectStore(STORE);
        const r = fn(st);
        t.oncomplete = () => res(r && r.result);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error);
      });
    };
    const dbAll = () => tx("readonly", (s) => s.getAll());
    const dbGet = (id) => tx("readonly", (s) => s.get(id));
    const dbPut = (rec) => tx("readwrite", (s) => s.put(rec));
    const dbDel = (id) => tx("readwrite", (s) => s.delete(id));

    /* ------------------------------ datos del proyecto ------------------------------ */
    function snapshot() {
      try { RenderEngine.computeCanvasBounds(); } catch (e) { /* noop */ }
      return {
        version: "2.0", appName: "LED Grid Mapper", timestamp: new Date().toISOString(),
        canvas: state.canvas, settings: state.settings, locations: state.locations,
        screens: state.screens, layers: state.layers, customFonts: state.customFonts
      };
    }
    function summary() {
      return { screens: (state.screens || []).length, w: state.canvas.computedWidth || 0, h: state.canvas.computedHeight || 0 };
    }
    let currentId = null, currentName = "";
    try { currentId = localStorage.getItem(CUR_KEY) || null; } catch (e) { /* noop */ }

    async function ensureCurrent() {
      if (currentId) {
        const r = await dbGet(currentId);
        if (r) { currentName = r.name; return r; }
      }
      const all = await dbAll();
      const rec = { id: uid(), name: `Proyecto ${all.length + 1}`, created: Date.now(), updated: Date.now(), data: clone(snapshot()), summary: summary() };
      await dbPut(rec);
      setCurrent(rec);
      return rec;
    }
    function setCurrent(rec) {
      currentId = rec.id; currentName = rec.name;
      try { localStorage.setItem(CUR_KEY, currentId); } catch (e) { /* noop */ }
      Persistence.projectName = rec.name;
      updateBtn();
    }

    /** Guarda el estado actual en el proyecto actual (se llama solo, tras cada edición). */
    let syncTimer = null, syncing = Promise.resolve();
    function scheduleSync(delay) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => { syncing = syncing.then(syncNow).catch((e) => console.warn("[Proyectos] no se pudo guardar", e)); }, delay);
    }
    async function syncNow() {
      const rec = await ensureCurrent();
      rec.data = clone(snapshot()); rec.summary = summary(); rec.updated = Date.now();
      await dbPut(rec);
    }
    // cada autoguardado de la app también actualiza el proyecto actual
    const origSave = Persistence.saveAuto;
    Persistence.saveAuto = function () { const r = origSave.apply(this, arguments); scheduleSync(1200); return r; };

    /* ------------------------------ cargar un proyecto en la app ------------------------------ */
    async function loadData(data, name) {
      const copy = clone(data);
      // que no se "filtren" ajustes de un proyecto al otro
      if (!copy.settings || !copy.settings.view3d) delete state.settings.view3d;
      if (!copy.settings || !copy.settings.animation) delete state.settings.animation;
      const ok = await Persistence.applyProjectData(copy);
      if (!ok) throw new Error("El proyecto no tiene un formato válido.");
      if (name) Persistence.projectName = name;
      const bgSel = $("canvas-bg-select"); if (bgSel && state.settings.canvasBg) bgSel.value = state.settings.canvasBg;
      const modeSel = $("canvas-mode-select"); if (modeSel) modeSel.value = state.canvas.mode;
      const md = $("manual-canvas-dimensions"); if (md) md.classList.toggle("hidden", state.canvas.mode !== "manual");
      const iw = $("canvas-width-input"); if (iw) iw.value = state.canvas.manualWidth;
      const ih = $("canvas-height-input"); if (ih) ih.value = state.canvas.manualHeight;
      UIController.renderLocationsList();
      UIController.updateScreensSelector();
      UIController.updateActiveScreenForm();
      UIController.updateLayersList();
      UIController.updateActiveLayerForm();
      UIController.updateFontTagsList();
      UIController.updateDisplayModeControls();
      AnimationEngine.stop();
      UIController.updateAnimationControls();
      UIController.updateSummaryTable();
      UIController.updateSelectionHint();
      RenderEngine.render();
      const fit = $("btn-zoom-fit"); if (fit) fit.click();
      HistoryEngine.reset();
      origSave.call(Persistence);
    }

    async function openProject(id) {
      if (id === currentId) { closeModal(); return; }
      const target = await dbGet(id);
      if (!target) { alert("No se encontró el proyecto."); return; }
      await syncNow();                       // guarda el actual antes de irse
      await loadData(target.data, target.name);
      setCurrent(target);
      closeModal();
    }

    /* ------------------------------ acciones ------------------------------ */
    async function newProject() {
      const name = prompt("Nombre del proyecto nuevo:", `Proyecto ${(await dbAll()).length + 1}`);
      if (!name) return;
      await syncNow();
      const base = window.DEFAULT_PROJECT && Array.isArray(window.DEFAULT_PROJECT.screens) && window.DEFAULT_PROJECT.screens.length
        ? window.DEFAULT_PROJECT : snapshot();
      const rec = { id: uid(), name: name.trim(), created: Date.now(), updated: Date.now(), data: clone(base), summary: { screens: base.screens.length, w: 0, h: 0 } };
      await dbPut(rec);
      await loadData(rec.data, rec.name);
      setCurrent(rec);
      await syncNow();
      closeModal();
    }
    async function saveAsNew() {
      const name = prompt("Guardar una copia del proyecto actual como:", `${currentName || "Proyecto"} (copia)`);
      if (!name) return;
      await syncNow();
      const rec = { id: uid(), name: name.trim(), created: Date.now(), updated: Date.now(), data: clone(snapshot()), summary: summary() };
      await dbPut(rec);
      setCurrent(rec);                       // pasás a trabajar sobre la copia
      render();
    }
    async function rename(id) {
      const r = await dbGet(id); if (!r) return;
      const name = prompt("Nuevo nombre:", r.name);
      if (!name) return;
      r.name = name.trim(); await dbPut(r);
      if (id === currentId) setCurrent(r);
      render();
    }
    async function duplicate(id) {
      if (id === currentId) await syncNow();
      const r = await dbGet(id); if (!r) return;
      const rec = { ...clone(r), id: uid(), name: r.name + " (copia)", created: Date.now(), updated: Date.now() };
      await dbPut(rec); render();
    }
    async function remove(id) {
      if (id === currentId) { alert("No se puede borrar el proyecto que está abierto. Abrí otro primero."); return; }
      const r = await dbGet(id); if (!r) return;
      if (!confirm(`¿Borrar el proyecto "${r.name}"? No se puede deshacer.`)) return;
      await dbDel(id); render();
    }
    function download(name, obj) {
      const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    }
    const safe = (s) => String(s).replace(/[^\w\-]+/g, "_");
    async function exportOne(id) {
      if (id === currentId) await syncNow();
      const r = await dbGet(id); if (r) download(`${safe(r.name)}.json`, r.data);
    }
    async function exportAll() {
      await syncNow();
      const all = await dbAll();
      download(`led_grid_mapper_backup_${new Date().toISOString().slice(0, 10)}.json`, { type: "led-grid-mapper-backup", version: 1, projects: all });
    }
    function pickFile(accept, cb) {
      const i = document.createElement("input"); i.type = "file"; i.accept = accept;
      i.onchange = () => { const f = i.files[0]; if (f) cb(f); };
      i.click();
    }
    function readJSON(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { try { res(JSON.parse(r.result)); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsText(f); }); }
    function importJSONAsProject() {
      pickFile(".json", async (f) => {
        try {
          const data = await readJSON(f);
          if (data && data.type === "led-grid-mapper-backup") {
            let n = 0;
            for (const p of data.projects || []) { if (p && p.data && Array.isArray(p.data.screens)) { await dbPut({ ...p, id: uid(), name: p.name || "Proyecto importado" }); n++; } }
            alert(`Se restauraron ${n} proyectos de la copia de seguridad.`); render(); return;
          }
          if (!data || !Array.isArray(data.screens)) throw new Error("El archivo no es un proyecto válido.");
          const name = prompt("Nombre del proyecto importado:", f.name.replace(/\.json$/i, ""));
          if (!name) return;
          const rec = { id: uid(), name: name.trim(), created: Date.now(), updated: Date.now(), data, summary: { screens: data.screens.length, w: 0, h: 0 } };
          await dbPut(rec); render();
        } catch (e) { alert("No se pudo importar: " + e.message); }
      });
    }

    /* ------------------------------ interfaz ------------------------------ */
    const css = document.createElement("style");
    css.textContent = `
      #pm-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:none;align-items:center;justify-content:center;font-family:inherit}
      #pm-overlay.open{display:flex}
      #pm-box{width:min(760px,94vw);max-height:86vh;overflow:auto;background:#17171d;color:#e6e6ee;border:1px solid #30303b;border-radius:12px;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
      #pm-box h3{margin:0 0 4px;font-size:18px} #pm-box .pm-sub{color:#8a8a9a;font-size:12px;margin-bottom:12px}
      #pm-box .pm-top{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
      #pm-box button{background:#26262f;color:#eee;border:1px solid #3a3a47;border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px}
      #pm-box button:hover{background:#33333f} #pm-box button.pri{background:#ffb000;color:#111;border-color:#ffb000;font-weight:600}
      #pm-box .pm-card{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #2b2b36;border-radius:8px;margin-bottom:6px;background:#1d1d25}
      #pm-box .pm-card.cur{border-color:#ffb000;background:#241f12}
      #pm-box .pm-info{flex:1;min-width:0} #pm-box .pm-name{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #pm-box .pm-meta{color:#8a8a9a;font-size:11px;margin-top:2px} #pm-box .pm-act{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}
      #pm-box .pm-badge{background:#ffb000;color:#111;border-radius:4px;font-size:10px;font-weight:700;padding:1px 6px;margin-left:6px}
      #pm-close{float:right}
    `;
    document.head.appendChild(css);

    const overlay = document.createElement("div");
    overlay.id = "pm-overlay";
    overlay.innerHTML = `<div id="pm-box"><button id="pm-close">✕ Cerrar</button><h3>Proyectos</h3>
      <div class="pm-sub">Cada proyecto guarda sus pantallas, capas, diseño de la grilla, animación y la disposición 3D. El que está abierto se guarda solo.</div>
      <div class="pm-top"><button class="pri" data-pm="new">+ Nuevo proyecto</button><button data-pm="saveas">Guardar copia del actual…</button><button data-pm="import">Importar JSON / copia de seguridad</button><button data-pm="exportall">Exportar copia de seguridad (todos)</button></div>
      <div id="pm-list"></div></div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });

    async function render() {
      const list = overlay.querySelector("#pm-list");
      const all = (await dbAll()).sort((a, b) => b.updated - a.updated);
      list.innerHTML = all.map((p) => `<div class="pm-card ${p.id === currentId ? "cur" : ""}">
        <div class="pm-info"><div class="pm-name">${esc(p.name)}${p.id === currentId ? '<span class="pm-badge">ABIERTO</span>' : ""}</div>
        <div class="pm-meta">${p.summary ? p.summary.screens + " pantallas" + (p.summary.w ? " · " + p.summary.w + "×" + p.summary.h + " px" : "") + " · " : ""}${new Date(p.updated).toLocaleString()}</div></div>
        <div class="pm-act">${p.id === currentId ? "" : `<button class="pri" data-pm="open" data-id="${p.id}">Abrir</button>`}
        <button data-pm="rename" data-id="${p.id}">Renombrar</button><button data-pm="dup" data-id="${p.id}">Duplicar</button>
        <button data-pm="exp" data-id="${p.id}">JSON</button><button data-pm="del" data-id="${p.id}">Borrar</button></div></div>`).join("") || '<div class="pm-sub">Todavía no hay proyectos.</div>';
    }
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    overlay.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.id === "pm-close") { closeModal(); return; }
      const a = b.dataset.pm, id = b.dataset.id;
      try {
        if (a === "new") await newProject();
        else if (a === "saveas") await saveAsNew();
        else if (a === "import") importJSONAsProject();
        else if (a === "exportall") await exportAll();
        else if (a === "open") await openProject(id);
        else if (a === "rename") await rename(id);
        else if (a === "dup") await duplicate(id);
        else if (a === "exp") await exportOne(id);
        else if (a === "del") await remove(id);
      } catch (err) { console.error(err); alert("Error: " + (err && err.message || err)); }
    });
    async function openModal() { await ensureCurrent(); await syncNow(); await render(); overlay.classList.add("open"); }
    function closeModal() { overlay.classList.remove("open"); }

    // botón en la barra superior
    const anchor = $("btn-save-json");
    const btn = document.createElement("button");
    btn.id = "btn-projects"; btn.className = "btn btn-secondary btn-sm";
    btn.title = "Guardar y cambiar entre proyectos de mapeo";
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor);
    else document.body.appendChild(btn);
    function updateBtn() { btn.innerHTML = "📁 Proyectos" + (currentName ? ` · <b>${esc(currentName.length > 18 ? currentName.slice(0, 17) + "…" : currentName)}</b>` : ""); }
    updateBtn();
    btn.addEventListener("click", () => openModal().catch((e) => alert("No se pudieron abrir los proyectos: " + e.message)));

    // al cargar: registra el proyecto actual (crea "Proyecto 1" si es la primera vez)
    setTimeout(() => ensureCurrent().then(updateBtn).catch((e) => console.warn("[Proyectos]", e)), 1500);
    window.PROJECTS = { openModal, syncNow, ensureCurrent, openProject, newProject: async (name) => { /* test */ const rec = { id: uid(), name, created: Date.now(), updated: Date.now(), data: clone(window.DEFAULT_PROJECT || snapshot()), summary: summary() }; await syncNow(); await dbPut(rec); await loadData(rec.data, rec.name); setCurrent(rec); await syncNow(); return rec.id; }, dbAll, current: () => currentId };
  }
  if (window.LED) boot(); else window.addEventListener("led-ready", boot);
})();
