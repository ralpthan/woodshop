/* ==========================================================================
   Woodshop PWA — Application Controller
   - Network-first sync for pushed repo JSON plans (projects/index.json)
   - Safe localStorage persistence keyed by stable item IDs
   - Cut List, 2D Sheet Map, Shopping List + Cost Tracker, Build Instructions
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'woodshop_state_v1';
  const CHECK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  const DEFAULT_STATE = {
    activeProjectId: null,
    activeTab: 'cuts',
    theme: 'light',
    cutGroupBy: 'material',
    cutFilter: 'all',
    shopFilter: 'all',
    stepFilter: 'all',
    sheetMode: 'final',
    activeSlice: 'all',
    showKerf: true,
    showGrain: true,
    dimCut: true,
    lastSyncedAt: null,
    projects: {},
  };

  let state = loadState();
  let catalog = null;
  let activeProject = null;
  let cutSearch = '';
  let shopSearch = '';
  let selectedPlacementId = null;
  let activeRenderId = null;
  let renderViewMode = 'blueprint'; // 'blueprint' | 'photo'
  let explodeFactor = 1.0;
  let showPaperGhosts = true;
  let asmZoomed = false;
  let sheetFit = window.innerWidth <= 720;
  let selectedAsmPartId = null;
  let editingPriceId = null;
  let collapsedPhases = new Set();
  let openNoteSteps = new Set();
  let toastTimer = null;

  // --------------------------------------------------------------------------
  // State Persistence
  // --------------------------------------------------------------------------

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        projects: parsed.projects || {},
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist Woodshop state:', err);
    }
  }

  function getProjectState(projectId) {
    if (!state.projects[projectId]) {
      state.projects[projectId] = {
        cuts: {},       // cutId -> number (qty cut)
        shopping: {},   // itemId -> { bought: bool, actualCost: number|null }
        transport: {},  // transportItemId -> bool
        steps: {},      // stepId -> { done: bool, note: string }
        tools: {},      // toolId -> bool
        scratchpad: '',
      };
    }
    if (!state.projects[projectId].transport) {
      state.projects[projectId].transport = {};
    }
    return state.projects[projectId];
  }

  // --------------------------------------------------------------------------
  // DOM Helpers & Toast
  // --------------------------------------------------------------------------

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const toast = $('toast');
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
  }

  function formatMoney(n) {
    if (typeof n !== 'number' || Number.isNaN(n)) return '—';
    return `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
  }

  function formatTimestamp(iso) {
    if (!iso) return 'Not synced yet';
    try {
      const d = new Date(iso);
      return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch {
      return iso;
    }
  }

  // --------------------------------------------------------------------------
  // Theme & Connection Status
  // --------------------------------------------------------------------------

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.theme === 'dark' ? '#141210' : '#1E1B18');
    }
    saveState();
  }

  function updateConnectionDot() {
    const dot = $('connection-dot');
    const online = navigator.onLine !== false;
    dot.classList.toggle('offline', !online);
    dot.title = online ? 'Online — tap Sync to fetch latest repo plans' : 'Offline — using cached workshop plans';
  }

  // --------------------------------------------------------------------------
  // Network-First Plan Loader & Sync Engine
  // --------------------------------------------------------------------------

  async function fetchJsonFresh(path, forceFresh = false) {
    const url = forceFresh ? `${path}${path.includes('?') ? '&' : '?'}ts=${Date.now()}` : path;
    const res = await fetch(url, { cache: forceFresh ? 'no-store' : 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
    return res.json();
  }

  async function loadCatalogAndProject(forceFresh = false) {
    const syncBtn = $('sync-btn');
    syncBtn.classList.add('syncing');

    try {
      const prevRev = activeProject?.revision;
      catalog = await fetchJsonFresh('./projects/index.json', forceFresh);

      const list = catalog.projects || [];
      if (!list.length) throw new Error('No projects found in projects/index.json');

      const targetId =
        list.some((p) => p.id === state.activeProjectId)
          ? state.activeProjectId
          : list[0].id;

      state.activeProjectId = targetId;
      populateProjectSelect(list, targetId);

      const entry = list.find((p) => p.id === targetId) || list[0];
      activeProject = await fetchJsonFresh(`./projects/${entry.file}`, forceFresh);

      state.lastSyncedAt = new Date().toISOString();
      saveState();

      // Default select first sheet placement if none selected
      const sheet = getActiveSheet();
      if (sheet && sheet.placements?.length && !sheet.placements.some((p) => p.placementId === selectedPlacementId)) {
        selectedPlacementId = sheet.placements[0].placementId;
      }

      renderAll();

      if (forceFresh) {
        if (prevRev && prevRev !== activeProject.revision) {
          showToast(`Updated ${activeProject.title} → ${activeProject.revision}`);
        } else {
          showToast(`Plans synced — ${activeProject.title} (${activeProject.revision})`);
        }
        // Also ping SW update check in background
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistration().then((reg) => reg && reg.update()).catch(() => {});
        }
      }
    } catch (err) {
      console.error('Failed loading plans:', err);
      showToast(forceFresh ? 'Offline — keeping cached plans' : 'Could not load project plans');
    } finally {
      syncBtn.classList.remove('syncing');
      updateSyncMeta();
    }
  }

  function populateProjectSelect(list, selectedId) {
    const sel = $('project-select');
    sel.innerHTML = list
      .map((p) => `<option value="${escapeHtml(p.id)}"${p.id === selectedId ? ' selected' : ''}>${escapeHtml(p.title)}</option>`)
      .join('');
  }

  function updateSyncMeta() {
    const el = $('last-sync-info');
    if (el) {
      el.textContent = `Last synced: ${formatTimestamp(state.lastSyncedAt)}`;
    }
  }

  // --------------------------------------------------------------------------
  // Calculations & Cut Helpers
  // --------------------------------------------------------------------------

  function getCutQtyDone(cutItem) {
    if (!activeProject) return 0;
    const pState = getProjectState(activeProject.id);
    const val = pState.cuts[cutItem.id] || 0;
    return Math.min(cutItem.qty || 1, Math.max(0, val));
  }

  function setCutQtyDone(cutId, newQty) {
    if (!activeProject) return;
    const item = activeProject.cutList.find((c) => c.id === cutId);
    if (!item) return;
    const maxQty = item.qty || 1;
    const pState = getProjectState(activeProject.id);
    pState.cuts[cutId] = Math.min(maxQty, Math.max(0, newQty));
    saveState();
    renderProgress();
    renderCutList();
    renderSheetTab();
  }

  function isPlacementCut(placement) {
    if (!activeProject) return false;
    const item = activeProject.cutList.find((c) => c.id === placement.cutId);
    if (!item) return false;
    const done = getCutQtyDone(item);
    return done > (placement.instanceIndex || 0);
  }

  function togglePlacementCut(placement) {
    const item = activeProject.cutList.find((c) => c.id === placement.cutId);
    if (!item) return;
    const done = getCutQtyDone(item);
    const idx = placement.instanceIndex || 0;
    const nextQty = done > idx ? idx : Math.max(done, idx + 1);
    setCutQtyDone(item.id, nextQty);
  }

  function getActiveSheet() {
    if (!activeProject || !activeProject.sheets?.length) return null;
    const sheet = activeProject.sheets[0];
    if ((!sheet.placements || !sheet.placements.length) && activeProject.cutList?.length) {
      const sheetCuts = activeProject.cutList.filter((c) => c.material === sheet.material);
      sheet.placements = window.WoodshopVisualizer.autoPackSheet(sheet.width, sheet.height, sheetCuts, sheet.kerf || 0.125);
    }
    return sheet;
  }

  // --------------------------------------------------------------------------
  // Render Everything
  // --------------------------------------------------------------------------

  function hasPlywoodSheet() {
    return Boolean(activeProject?.sheets?.length);
  }

  function renderAll() {
    if (!activeProject) return;
    const hasSheets = hasPlywoodSheet();
    const trTab = $('tab-transport');
    if (trTab) trTab.hidden = !hasSheets;
    const sliceGroupBtn = $('group-slice-btn');
    if (sliceGroupBtn) sliceGroupBtn.hidden = !hasSheets;
    if (!hasSheets && state.cutGroupBy === 'slice') {
      state.cutGroupBy = 'material';
      document.querySelectorAll('[data-cut-group]').forEach((b) =>
        b.classList.toggle('active', b.dataset.cutGroup === state.cutGroupBy)
      );
    }

    renderMasthead();
    renderProgress();
    renderCutList();
    renderSheetTab();
    renderShoppingTab();
    if (hasSheets) renderTransportTab();
    renderBuildTab();
    const nextTab = !hasSheets && state.activeTab === 'transport' ? 'cuts' : state.activeTab;
    applyActiveTab(nextTab, false);
  }

  function renderMasthead() {
    const p = activeProject;
    const pState = getProjectState(p.id);

    $('project-title').textContent = p.title;
    $('project-subtitle').textContent = p.subtitle || '';
    $('project-rev-badge').textContent = p.revision || 'v1.0';
    $('project-updated').textContent = `Updated ${p.updatedAt || '—'}`;

    const src = $('project-source-link');
    if (p.sourceUrl) {
      src.href = p.sourceUrl;
      src.hidden = false;
    } else {
      src.hidden = true;
    }

    // Spec cards
    const specsCards = $('specs-cards');
    specsCards.innerHTML = (p.specs || [])
      .map(
        (s) => `
        <div class="spec-card">
          <div class="spec-card-label">${escapeHtml(s.label)}</div>
          <div class="spec-card-value">${escapeHtml(s.value)}</div>
          ${s.note ? `<div class="spec-card-note">${escapeHtml(s.note)}</div>` : ''}
        </div>`
      )
      .join('');

    // Tier stack table if present
    const tierWrap = $('tier-stack-wrap');
    if (p.tierStack?.length) {
      tierWrap.hidden = false;
      tierWrap.innerHTML = `
        <table class="tier-table">
          <thead>
            <tr>
              <th>Tier</th>
              <th>Reveal</th>
              <th>Elevation</th>
              <th>Setup &amp; Clearance</th>
            </tr>
          </thead>
          <tbody>
            ${p.tierStack
              .map(
                (t) => `
                <tr>
                  <td><strong>${escapeHtml(t.tier)}</strong></td>
                  <td class="mono">${escapeHtml(t.allocation)}</td>
                  <td class="mono">${escapeHtml(t.elevation)}</td>
                  <td>${escapeHtml(t.setup)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    } else {
      tierWrap.hidden = true;
    }

    $('project-scratchpad').value = pState.scratchpad || '';
  }

  function renderProgress() {
    const p = activeProject;
    const pState = getProjectState(p.id);

    // Cuts total pieces
    const totalCutPieces = (p.cutList || []).reduce((acc, c) => acc + (c.qty || 1), 0);
    const doneCutPieces = (p.cutList || []).reduce((acc, c) => acc + getCutQtyDone(c), 0);
    const remCuts = totalCutPieces - doneCutPieces;

    // Shopping total items
    const totalShop = (p.shoppingList || []).length;
    const doneShop = (p.shoppingList || []).filter((s) => pState.shopping[s.id]?.bought).length;
    const remShop = totalShop - doneShop;

    // Build steps
    const allSteps = (p.phases || []).flatMap((ph) => ph.steps || []);
    const totalSteps = allSteps.length;
    const doneSteps = allSteps.filter((st) => pState.steps[st.id]?.done).length;
    const remSteps = totalSteps - doneSteps;

    // Transport checklist
    const transportItems = p.transportChecklist || [];
    const doneTransport = transportItems.filter((t) => pState.transport[t.id]).length;
    const remTransport = transportItems.length - doneTransport;

    $('stat-cuts').textContent = `${doneCutPieces}/${totalCutPieces}`;
    $('bar-cuts').style.width = totalCutPieces ? `${Math.round((doneCutPieces / totalCutPieces) * 100)}%` : '0%';
    $('badge-cuts').textContent = remCuts > 0 ? String(remCuts) : '✓';

    $('stat-shop').textContent = `${doneShop}/${totalShop}`;
    $('bar-shop').style.width = totalShop ? `${Math.round((doneShop / totalShop) * 100)}%` : '0%';
    $('badge-shop').textContent = remShop > 0 ? String(remShop) : '✓';

    const badgeTr = $('badge-transport');
    if (badgeTr) {
      badgeTr.textContent = transportItems.length ? (remTransport > 0 ? String(remTransport) : '✓') : '—';
    }

    $('stat-steps').textContent = `${doneSteps}/${totalSteps}`;
    $('bar-steps').style.width = totalSteps ? `${Math.round((doneSteps / totalSteps) * 100)}%` : '0%';
    $('badge-steps').textContent = remSteps > 0 ? String(remSteps) : '✓';
  }

  // --------------------------------------------------------------------------
  // Tab 1: Cut List
  // --------------------------------------------------------------------------

  function renderCutList() {
    const p = activeProject;
    const alertsEl = $('cut-alerts');
    alertsEl.innerHTML = (p.cutAlerts || [])
      .map(
        (a) => `
        <div class="alert-banner">
          <span><strong>${escapeHtml(a.title)}:</strong> ${escapeHtml(a.body)}</span>
        </div>`
      )
      .join('');

    const q = cutSearch.trim().toLowerCase();
    const filtered = (p.cutList || []).filter((item) => {
      const done = getCutQtyDone(item);
      const isComplete = done >= (item.qty || 1);
      if (state.cutFilter === 'remaining' && isComplete) return false;
      if (state.cutFilter === 'done' && !isComplete) return false;
      if (q) {
        const hay = `${item.code} ${item.name} ${item.material} ${item.subassembly} ${item.cutSize} ${item.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = $('cut-list-container');
    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">No cut items match this filter.</div>';
      return;
    }

    // Group items
    const groups = new Map();
    filtered.forEach((item) => {
      let key;
      let subtitle = '';
      let dotColor = '#9F6229';

      if (state.cutGroupBy === 'material') {
        key = item.material;
        subtitle = item.thickness ? `Nominal thickness: ${item.thickness}` : '';
        dotColor = item.material.includes('3/4') ? '#9F6229' : item.material.includes('1/8') ? '#355C7D' : '#6A6156';
      } else if (state.cutGroupBy === 'subassembly') {
        key = item.subassembly;
        dotColor = window.WoodshopVisualizer.getGroupStyle(item.group).stroke;
      } else {
        key = item.slice ? `Slice ${item.slice} — ${item.sliceTitle || ''}` : 'Non-Sheet Cuts (Edging & Scrap Cleats)';
        dotColor = item.slice ? '#9F6229' : '#6A6156';
      }

      if (!groups.has(key)) groups.set(key, { key, subtitle, dotColor, items: [] });
      groups.get(key).items.push(item);
    });

    const sheet = getActiveSheet();
    const sheetCutIds = new Set((sheet?.placements || []).map((pl) => pl.cutId));

    container.innerHTML = Array.from(groups.values())
      .map((grp) => {
        const totalQty = grp.items.reduce((a, c) => a + (c.qty || 1), 0);
        const doneQty = grp.items.reduce((a, c) => a + getCutQtyDone(c), 0);

        return `
          <article class="group-card">
            <div class="group-header">
              <div class="group-header-left">
                <span class="group-dot" style="background:${grp.dotColor}"></span>
                <div>
                  <h2 class="group-title">${escapeHtml(grp.key)}</h2>
                  ${grp.subtitle ? `<div class="group-sub">${escapeHtml(grp.subtitle)}</div>` : ''}
                </div>
              </div>
              <span class="group-count">${doneQty}/${totalQty} pcs</span>
            </div>
            <div>
              ${grp.items
                .map((item) => {
                  const qty = item.qty || 1;
                  const done = getCutQtyDone(item);
                  const allDone = done >= qty;
                  const partial = done > 0 && done < qty;
                  const onSheet = sheetCutIds.has(item.id);
                  const codeCls = `code-${item.group || 'cabinet'}`;

                  return `
                    <div class="cut-row${allDone ? ' is-done' : ''}" data-cut-id="${escapeHtml(item.id)}">
                      <button class="check-btn${allDone ? ' checked' : partial ? ' partial' : ''}" type="button" data-action="toggle-cut" data-cut-id="${escapeHtml(item.id)}" aria-label="Mark ${escapeHtml(item.name)} cut">
                        ${allDone ? CHECK_SVG : partial ? `${done}/${qty}` : CHECK_SVG}
                      </button>

                      <div class="cut-main">
                        <div class="cut-title-line">
                          <span class="code-chip ${codeCls}">${escapeHtml(item.code)}</span>
                          <span class="cut-name">${escapeHtml(item.name)}</span>
                          ${qty > 1 ? `<span class="meta-chip mono">${qty}×</span>` : ''}
                        </div>
                        <div class="cut-dims-line">
                          <span class="dim-badge">${escapeHtml(item.cutSize)}</span>
                          ${item.finishedSize ? `<span class="meta-chip mono">Final: ${escapeHtml(item.finishedSize)}</span>` : ''}
                          ${item.slice ? `<span class="meta-chip">Slice ${item.slice}</span>` : ''}
                          ${item.grain === 'horizontal' ? `<span class="meta-chip">↔ Horizontal Grain</span>` : ''}
                        </div>
                        ${item.notes ? `<p class="cut-note">${escapeHtml(item.notes)}</p>` : ''}
                      </div>

                      <div class="cut-actions">
                        ${
                          qty > 1
                            ? `<div class="qty-stepper" aria-label="Quantity cut for ${escapeHtml(item.name)}">
                                <button type="button" data-action="dec-cut" data-cut-id="${escapeHtml(item.id)}" aria-label="Decrease cut count">−</button>
                                <span>${done}/${qty}</span>
                                <button type="button" data-action="inc-cut" data-cut-id="${escapeHtml(item.id)}" aria-label="Increase cut count">+</button>
                              </div>`
                            : ''
                        }
                        ${
                          onSheet
                            ? `<button class="sheet-jump-btn" type="button" data-action="jump-sheet" data-cut-id="${escapeHtml(item.id)}">Blueprint →</button>`
                            : ''
                        }
                      </div>
                    </div>`;
                })
                .join('')}
            </div>
          </article>`;
      })
      .join('');
  }

  // --------------------------------------------------------------------------
  // Tab 2: Blueprints (Component Renderings + 2D Sheet Cut-Layout Visualizer)
  // --------------------------------------------------------------------------

  function renderComponentRenders() {
    const container = $('component-renders-container');
    if (!container) return;

    const renders = activeProject?.renderings || [];
    if (!renders.length) {
      container.innerHTML = '';
      return;
    }

    if (!renders.some((r) => r.id === activeRenderId)) {
      activeRenderId = renders[0].id;
    }

    const active = renders.find((r) => r.id === activeRenderId) || renders[0];
    const hasBlueprint = Boolean(window.WoodshopBlueprints?.ASSEMBLIES?.[active.id]);
    const effectiveMode = hasBlueprint ? renderViewMode : 'photo';

    const sheet = getActiveSheet();
    const sheetCutIds = new Set((sheet?.placements || []).map((pl) => pl.cutId));
    const cutMap = new Map((activeProject.cutList || []).map((c) => [c.id, c]));

    const asm = hasBlueprint ? window.WoodshopBlueprints.ASSEMBLIES[active.id] : null;
    if (asm && !asm.parts.some((pt) => pt.id === selectedAsmPartId)) {
      selectedAsmPartId = asm.parts.find((pt) => pt.code === 'T6' || pt.code === 'M1' || pt.code === 'T-SLED')?.id || asm.parts[0]?.id || null;
    }
    const selectedAsmPart = asm ? asm.parts.find((pt) => pt.id === selectedAsmPartId) : null;

    const partChips = (active.cutIds || [])
      .map((cid) => cutMap.get(cid))
      .filter(Boolean)
      .map((c) => {
        const isAsmActive = effectiveMode === 'blueprint' && selectedAsmPart?.cutId === c.id;
        return `<button class="render-part-chip${isAsmActive ? ' active' : ''}" type="button" data-action="render-jump-part" data-cut-id="${escapeHtml(c.id)}" title="${effectiveMode === 'blueprint' ? 'Highlight in 3D blueprint (click again for 2D sheet)' : 'Highlight on 2D sheet map below'}"><span>${escapeHtml(c.code)}</span><span>·</span><span>${escapeHtml(c.cutSize.split('(')[0].trim())}</span></button>`;
      })
      .join('');

    const leftStageHtml =
      effectiveMode === 'blueprint'
        ? `
          <div class="blueprint-stage-wrap">
            <div class="assembly-controls">
              <div class="explode-slider-wrap">
                <button class="ghost-btn" type="button" data-action="set-explode" data-val="0">Assembled</button>
                <label for="explode-range" class="sr-only">Explode assembly view</label>
                <input id="explode-range" class="explode-range" type="range" min="0" max="100" value="${Math.round(explodeFactor * 100)}">
                <button class="ghost-btn" type="button" data-action="set-explode" data-val="100">Exploded</button>
              </div>
              <div class="assembly-controls-right">
                ${
                  asm.parts.some((pt) => pt.ghost)
                    ? `<label class="toggle-pill" for="toggle-paper-ghosts">
                        <input id="toggle-paper-ghosts" type="checkbox"${showPaperGhosts ? ' checked' : ''}>
                        <span>Paper Ref</span>
                      </label>`
                    : ''
                }
                <button class="ghost-btn" type="button" data-action="toggle-asm-zoom" aria-pressed="${asmZoomed}">${asmZoomed ? 'Fit Screen' : 'Zoom ↔'}</button>
              </div>
            </div>

            <div id="assembly-svg-stage" class="assembly-svg-stage${asmZoomed ? ' is-zoomed' : ''}"></div>

            <div id="assembly-inspector" class="assembly-inspector">
              ${
                selectedAsmPart
                  ? `<div class="assembly-inspector-head">
                      <div class="assembly-inspector-title">
                        <span class="mono-tag">${escapeHtml(selectedAsmPart.code)}</span>
                        <span>${escapeHtml(selectedAsmPart.name)}</span>
                        <span class="meta-chip mono">${escapeHtml(selectedAsmPart.dim)}</span>
                      </div>
                      ${
                        selectedAsmPart.cutId && sheetCutIds.has(selectedAsmPart.cutId)
                          ? `<button class="sheet-jump-btn" type="button" data-action="asm-jump-sheet" data-cut-id="${escapeHtml(selectedAsmPart.cutId)}">Locate on 2D Sheet →</button>`
                          : ''
                      }
                    </div>
                    <p class="assembly-inspector-note">${escapeHtml(selectedAsmPart.joinery || '')}</p>`
                  : '<p class="assembly-inspector-note">Tap any labeled piece on the 3D blueprint above to inspect exact dimensions and joinery.</p>'
              }
            </div>
          </div>`
        : `
          <button class="render-media-btn" type="button" data-action="open-lightbox" data-render-id="${escapeHtml(active.id)}" aria-label="Zoom ${escapeHtml(active.title)}">
            <img class="render-img" src="${escapeHtml(active.image)}" alt="${escapeHtml(active.title)}" loading="eager">
            <span class="render-zoom-pill">Tap to Zoom ⤢</span>
          </button>`;

    container.innerHTML = `
      <article class="group-card">
        <div class="group-header">
          <div class="group-header-left">
            <span class="group-dot" style="background:#9F6229"></span>
            <div>
              <h2 class="group-title">Component Blueprints &amp; Renderings</h2>
              <div class="group-sub">${effectiveMode === 'blueprint' ? 'Labeled 3D assembly — drag Exploded slider or tap any part badge to inspect joinery' : 'Photorealistic visual reference — tap image to zoom'}</div>
            </div>
          </div>
          ${
            hasBlueprint
              ? `<div class="segmented-group" role="group" aria-label="Visual display mode">
                  <button class="seg-btn${effectiveMode === 'blueprint' ? ' active' : ''}" type="button" data-action="set-render-mode" data-mode="blueprint" id="mode-blueprint-btn">Labeled Blueprint</button>
                  <button class="seg-btn${effectiveMode === 'photo' ? ' active' : ''}" type="button" data-action="set-render-mode" data-mode="photo" id="mode-photo-btn">Photo Render</button>
                </div>`
              : `<span class="group-count">${renders.length} views</span>`
          }
        </div>

        <div class="render-tabs" role="tablist" aria-label="Component views">
          ${renders
            .map(
              (r) => `
              <button class="render-tab-btn${r.id === active.id ? ' active' : ''}" type="button" role="tab" aria-selected="${r.id === active.id}" data-action="select-render" data-render-id="${escapeHtml(r.id)}">
                ${escapeHtml(r.tabLabel || r.title)}
              </button>`
            )
            .join('')}
        </div>

        <div class="render-stage">
          ${leftStageHtml}

          <div class="render-details">
            <div class="render-head-row">
              <h3 class="render-title">${escapeHtml(active.title)}</h3>
              ${active.dims ? `<span class="mono-tag">${escapeHtml(active.dims)}</span>` : ''}
            </div>
            ${active.description ? `<p class="render-desc">${escapeHtml(active.description)}</p>` : ''}
            ${
              active.highlights?.length
                ? `<ul class="render-highlights">
                    ${active.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
                  </ul>`
                : ''
            }
            ${
              partChips
                ? `<div class="render-parts-block">
                    <div class="render-parts-label">${effectiveMode === 'blueprint' ? 'Parts in This Assembly (Tap to Inspect / Highlight)' : sheet ? 'Key Parts (Tap to Highlight on 2D Sheet)' : 'Key Parts in This Assembly (Tap to View in Cut List)'}</div>
                    <div class="render-parts-row">${partChips}</div>
                  </div>`
                : ''
            }
          </div>
        </div>
      </article>`;

    // Mount live 3D SVG when in Labeled Blueprint mode
    if (effectiveMode === 'blueprint') {
      const svgStage = $('assembly-svg-stage');
      if (svgStage && window.WoodshopBlueprints) {
        window.WoodshopBlueprints.renderAssemblySVG(svgStage, {
          assemblyId: active.id,
          explodeFactor,
          showGhosts: showPaperGhosts,
          selectedPartId: selectedAsmPartId,
          isCutDone: (cid) => {
            const c = cutMap.get(cid);
            return c ? getCutQtyDone(c) >= (c.qty || 1) : false;
          },
          onSelectPart: (part) => {
            selectedAsmPartId = part.id;
            renderComponentRenders();
          },
        });
      }

      const rangeEl = $('explode-range');
      if (rangeEl) {
        rangeEl.addEventListener('input', (ev) => {
          explodeFactor = Number(ev.target.value) / 100;
          if (svgStage && window.WoodshopBlueprints) {
            window.WoodshopBlueprints.renderAssemblySVG(svgStage, {
              assemblyId: active.id,
              explodeFactor,
              showGhosts: showPaperGhosts,
              selectedPartId: selectedAsmPartId,
              isCutDone: (cid) => {
                const c = cutMap.get(cid);
                return c ? getCutQtyDone(c) >= (c.qty || 1) : false;
              },
              onSelectPart: (part) => {
                selectedAsmPartId = part.id;
                renderComponentRenders();
              },
            });
          }
        });
      }

      const ghostToggle = $('toggle-paper-ghosts');
      if (ghostToggle) {
        ghostToggle.addEventListener('change', (ev) => {
          showPaperGhosts = ev.target.checked;
          renderComponentRenders();
        });
      }
    }
  }

  function renderSheetTab() {
    renderComponentRenders();

    const sheet = getActiveSheet();
    const sheetSection = $('sheet-map-section');
    const stage = $('sheet-svg-stage');
    stage.classList.toggle('is-fit', sheetFit);

    if (sheetSection) sheetSection.hidden = !sheet;
    if (!sheet) {
      stage.innerHTML = '';
      return;
    }

    const roughBtn = $('sheet-mode-rough');
    const hasRough = Array.isArray(sheet.roughSlices) && sheet.roughSlices.length > 0;
    roughBtn.hidden = !hasRough;
    if (!hasRough && state.sheetMode === 'rough') state.sheetMode = 'final';

    document.querySelectorAll('[data-sheet-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sheetMode === state.sheetMode);
    });

    $('sheet-title').textContent =
      state.sheetMode === 'rough'
        ? `${sheet.name} — Rough Store Transport Cuts`
        : `${sheet.name} — Sequenced Kreg ACS Layout`;

    $('sheet-subtitle').textContent =
      state.sheetMode === 'rough'
        ? (sheet.roughSubtitle || 'Ask the lumber yard / Home Depot panel saw for these rough breakdown cuts (leaves safety trim margin on each slice).')
        : 'Tap any piece on the sheet to inspect dimensions, joinery notes, or mark it cut.';

    // Slice Filter Bar (Final mode only)
    const sliceBar = $('slice-filter-bar');
    const callout = $('slice-callout');
    if (state.sheetMode === 'final' && sheet.slices?.length) {
      sliceBar.hidden = false;
      sliceBar.innerHTML = [
        `<button class="slice-pill${state.activeSlice === 'all' ? ' active' : ''}" type="button" data-slice="all">All Slices (1–${sheet.slices.length})</button>`,
        ...sheet.slices.map(
          (sl) =>
            `<button class="slice-pill${String(state.activeSlice) === String(sl.id) ? ' active' : ''}" type="button" data-slice="${sl.id}">Slice ${sl.id} <span class="mono">${escapeHtml(sl.widthLabel)}</span></button>`
        ),
      ].join('');

      const focused = sheet.slices.find((sl) => String(sl.id) === String(state.activeSlice));
      if (focused) {
        callout.hidden = false;
        callout.innerHTML = `<strong>Slice ${focused.id} (${escapeHtml(focused.dimLabel || `${focused.widthLabel} × 48"`)}):</strong> ${escapeHtml(focused.instruction)}`;
      } else {
        callout.hidden = false;
        callout.innerHTML = `<strong>Kreg ACS Order:</strong> ${escapeHtml(sheet.cutOrderSummary || 'Square one 48" factory edge first, then break into 4 crosscut slices from left to right.')}`;
      }
    } else if (state.sheetMode === 'rough') {
      sliceBar.hidden = true;
      callout.hidden = false;
      callout.innerHTML = `<strong>Transport Warning:</strong> ${escapeHtml(sheet.roughNote || 'Panel saws can drift 1/8"–1/4" and chip oak veneer — leave 1" extra per slice and trim to final dimensions at home on your Kreg ACS.')}`;
    } else {
      sliceBar.hidden = true;
      callout.hidden = true;
    }

    // Legend
    const usedGroups = Array.from(new Set((sheet.placements || []).map((pl) => pl.group)));
    $('sheet-legend').innerHTML = usedGroups
      .map((g) => {
        const st = window.WoodshopVisualizer.getGroupStyle(g);
        return `<span class="legend-item"><span class="legend-swatch" style="background:${st.fill};border:1px solid ${st.stroke}"></span>${escapeHtml(st.label)}</span>`;
      })
      .join('');

    // Render SVG
    window.WoodshopVisualizer.renderSheetSVG(stage, {
      sheet,
      mode: state.sheetMode,
      activeSlice: state.activeSlice,
      showKerf: state.showKerf,
      showGrain: state.showGrain,
      dimCut: state.dimCut,
      selectedPlacementId,
      isPlacementCut,
      onSelectPiece: (pl) => {
        selectedPlacementId = pl.placementId;
        renderSheetTab();
      },
    });

    // Inspector Card
    renderPartInspector(sheet);

    // Sheet Utilization Metrics
    const totalAreaSqIn = (sheet.width || 96) * (sheet.height || 48);
    const usedAreaSqIn = (sheet.placements || []).reduce((acc, pl) => acc + pl.w * pl.h, 0);
    const offcutAreaSqIn = (sheet.offcuts || []).reduce((acc, o) => acc + o.w * o.h, 0);
    const usedSqFt = (usedAreaSqIn / 144).toFixed(1);
    const totalSqFt = (totalAreaSqIn / 144).toFixed(0);
    const offcutSqFt = (offcutAreaSqIn / 144).toFixed(1);
    const efficiency = Math.round((usedAreaSqIn / totalAreaSqIn) * 100);
    const sheetCutDone = (sheet.placements || []).filter((pl) => isPlacementCut(pl)).length;
    const sheetTotalPcs = (sheet.placements || []).length;

    $('sheet-metrics').innerHTML = `
      <div class="metric-card">
        <div class="metric-label">Sheet Pieces Cut</div>
        <div class="metric-val">${sheetCutDone} / ${sheetTotalPcs}</div>
        <div class="metric-sub">${Math.round((sheetCutDone / Math.max(1, sheetTotalPcs)) * 100)}% complete</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Sheet Utilization</div>
        <div class="metric-val">${efficiency}%</div>
        <div class="metric-sub">${usedSqFt} of ${totalSqFt} sq ft net parts</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Clean Backup Stock</div>
        <div class="metric-val">${offcutSqFt} sq ft</div>
        <div class="metric-sub">Saved offcuts + divider stock</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Saw Kerf Allowance</div>
        <div class="metric-val">${window.WoodshopVisualizer.formatInches(sheet.kerf || 0.125)}</div>
        <div class="metric-sub">Kreg ACS straight through-cuts</div>
      </div>
    `;
  }

  function renderPartInspector(sheet) {
    const inspector = $('part-inspector');
    if (state.sheetMode === 'rough') {
      const summaryItems = (sheet.roughSlices || [])
        .map((rs) => `${escapeHtml(rs.label)} = <span class="mono">${escapeHtml(rs.roughDim)}</span>`)
        .join(' · ');
      inspector.innerHTML = `<p class="inspector-placeholder"><strong>Rough Cut Checklist:</strong> ${summaryItems}. Inspect veneer grain in person before cutting!</p>`;
      return;
    }

    const pl = (sheet.placements || []).find((p) => p.placementId === selectedPlacementId);
    if (!pl) {
      inspector.innerHTML = '<p class="inspector-placeholder">Tap any piece on the plywood sheet above to view exact cut dimensions, joinery notes, and mark it cut.</p>';
      return;
    }

    const cutItem = activeProject.cutList.find((c) => c.id === pl.cutId);
    const done = isPlacementCut(pl);
    const codeCls = `code-${pl.group || 'cabinet'}`;

    inspector.innerHTML = `
      <div class="inspector-grid">
        <div class="inspector-info">
          <div class="inspector-head">
            <span class="code-chip ${codeCls}">${escapeHtml(pl.code)}</span>
            <span class="inspector-name">${escapeHtml(pl.name)}</span>
            ${pl.slice ? `<span class="meta-chip">Slice ${pl.slice}</span>` : ''}
            ${pl.grainMatch ? `<span class="meta-chip">↔ Grain Matched</span>` : ''}
          </div>
          <div class="inspector-dims">
            Cut Size: <strong>${escapeHtml(pl.dimLabel || `${window.WoodshopVisualizer.formatInches(pl.w)} × ${window.WoodshopVisualizer.formatInches(pl.h)}`)}</strong>
            ${cutItem?.finishedSize ? ` &nbsp;·&nbsp; Finished: <strong>${escapeHtml(cutItem.finishedSize)}</strong>` : ''}
          </div>
          ${cutItem?.notes ? `<p class="inspector-note">${escapeHtml(cutItem.notes)}</p>` : ''}
        </div>
        <button class="primary-btn${done ? ' is-done-btn' : ''}" type="button" id="inspector-toggle-cut-btn">
          ${done ? 'Cut ✓ (Undo)' : 'Mark Piece Cut'}
        </button>
      </div>`;

    const btn = $('inspector-toggle-cut-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        togglePlacementCut(pl);
        showToast(isPlacementCut(pl) ? `Marked ${pl.code} cut` : `Unmarked ${pl.code}`);
      });
    }
  }

  // --------------------------------------------------------------------------
  // Tab 3: Shopping List & Budget Tracker
  // --------------------------------------------------------------------------

  function renderShoppingTab() {
    const p = activeProject;
    const pState = getProjectState(p.id);
    const items = p.shoppingList || [];

    // Budget calculations
    let estTotal = 0;
    let spentTotal = 0;
    let boughtCount = 0;

    items.forEach((it) => {
      const s = pState.shopping[it.id] || {};
      const est = typeof it.estCost === 'number' ? it.estCost : 0;
      estTotal += est;
      if (s.bought) {
        boughtCount += 1;
        spentTotal += typeof s.actualCost === 'number' ? s.actualCost : est;
      } else if (typeof s.actualCost === 'number') {
        spentTotal += s.actualCost;
      }
    });

    const remainingEst = Math.max(0, estTotal - spentTotal);

    $('budget-bar').innerHTML = `
      <div class="metric-card">
        <div class="metric-label">Estimated Total</div>
        <div class="metric-val">${formatMoney(estTotal)}</div>
        <div class="metric-sub">${escapeHtml(p.budgetNote || 'Approximate retail prices')}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Spent So Far</div>
        <div class="metric-val">${formatMoney(spentTotal)}</div>
        <div class="metric-sub">Tap any price pill to log receipt</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Remaining Est.</div>
        <div class="metric-val">${formatMoney(remainingEst)}</div>
        <div class="metric-sub">${items.length - boughtCount} of ${items.length} items left</div>
      </div>
    `;

    const q = shopSearch.trim().toLowerCase();
    const filtered = items.filter((it) => {
      const bought = !!pState.shopping[it.id]?.bought;
      if (state.shopFilter === 'remaining' && bought) return false;
      if (state.shopFilter === 'done' && !bought) return false;
      if (q) {
        const hay = `${it.name} ${it.category} ${it.spec || ''} ${it.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = $('shopping-list-container');
    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">No shopping items match this filter.</div>';
    } else {
      const groups = new Map();
      filtered.forEach((it) => {
        const cat = it.category || 'Other';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push(it);
      });

      const catDots = {
        'Lumber & Sheet Goods': '#9F6229',
        'Slides & Hardware': '#355C7D',
        'Fasteners & Adhesives': '#A84A32',
        'Finishing & Accessories': '#2D6A4F',
      };

      container.innerHTML = Array.from(groups.entries())
        .map(([cat, list]) => {
          const catDone = list.filter((i) => pState.shopping[i.id]?.bought).length;
          const catSub = list.reduce((acc, i) => {
            const actual = pState.shopping[i.id]?.actualCost;
            return acc + (typeof actual === 'number' ? actual : i.estCost || 0);
          }, 0);

          return `
            <article class="group-card">
              <div class="group-header">
                <div class="group-header-left">
                  <span class="group-dot" style="background:${catDots[cat] || '#6A6156'}"></span>
                  <div>
                    <h2 class="group-title">${escapeHtml(cat)}</h2>
                    <div class="group-sub">Category est. ${formatMoney(catSub)}</div>
                  </div>
                </div>
                <span class="group-count">${catDone}/${list.length}</span>
              </div>
              <div>
                ${list
                  .map((it) => {
                    const s = pState.shopping[it.id] || {};
                    const bought = !!s.bought;
                    const hasActual = typeof s.actualCost === 'number';
                    const isEditing = editingPriceId === it.id;

                    return `
                      <div class="shop-row${bought ? ' is-done' : ''}">
                        <button class="check-btn${bought ? ' checked' : ''}" type="button" data-action="toggle-shop" data-shop-id="${escapeHtml(it.id)}" aria-label="Mark ${escapeHtml(it.name)} bought">
                          ${CHECK_SVG}
                        </button>
                        <div>
                          <div class="shop-name">${escapeHtml(it.name)}</div>
                          <div class="shop-meta">
                            <span class="meta-chip mono">${escapeHtml(it.qty)}</span>
                            ${it.spec ? `<span class="meta-chip mono">${escapeHtml(it.spec)}</span>` : ''}
                            ${it.optional ? `<span class="meta-chip">Optional</span>` : ''}
                          </div>
                          ${it.notes ? `<p class="shop-note">${escapeHtml(it.notes)}</p>` : ''}
                        </div>
                        <div class="price-col">
                          ${
                            isEditing
                              ? `<div class="price-editor">
                                  <input class="price-input" type="number" step="0.01" min="0" id="price-input-${escapeHtml(it.id)}" value="${hasActual ? s.actualCost : it.estCost || ''}" placeholder="0.00" aria-label="Actual cost in dollars">
                                  <button class="ghost-btn" type="button" data-action="save-price" data-shop-id="${escapeHtml(it.id)}">Save</button>
                                </div>`
                              : `<button class="price-pill-btn${hasActual ? ' has-actual' : ''}" type="button" data-action="edit-price" data-shop-id="${escapeHtml(it.id)}" title="Tap to enter actual cost paid">
                                  ${hasActual ? formatMoney(s.actualCost) : it.estCost ? `~${formatMoney(it.estCost)}` : 'Add $'}
                                </button>
                                <span class="price-caption">${hasActual ? 'Actual' : 'Est.'}</span>`
                          }
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>
            </article>`;
        })
        .join('');
    }

  }

  // --------------------------------------------------------------------------
  // Tab 4: Transport & Pickup
  // --------------------------------------------------------------------------

  function renderTransportTab() {
    const p = activeProject;
    const pState = getProjectState(p.id);
    const sheet = getActiveSheet();

    // 1. Store / Yard Rough Cut Card
    const roughCardEl = $('transport-rough-card');
    if (sheet?.roughSlices?.length) {
      roughCardEl.innerHTML = `
        <article class="group-card">
          <div class="group-header">
            <div class="group-header-left">
              <span class="group-dot" style="background:#B8422B"></span>
              <div>
                <h2 class="group-title">Store / Yard Panel Saw Cut Card</h2>
                <div class="group-sub">3 rough crosscuts across 48" width (+1" safety trim margin on each slice)</div>
              </div>
            </div>
            <button class="sheet-jump-btn" type="button" id="open-rough-map-btn">2D Rough Map →</button>
          </div>
          <div class="rough-cut-grid">
            ${sheet.roughSlices
              .map(
                (rs) => `
                <div class="rough-cut-tile">
                  <div class="rough-cut-label">${escapeHtml(rs.label)}</div>
                  <div class="rough-cut-dim">${escapeHtml(rs.roughDim)}</div>
                  <div class="rough-cut-sub">${escapeHtml(rs.finalNote)}</div>
                </div>`
              )
              .join('')}
          </div>
          ${sheet.roughNote ? `<div class="rough-cut-footer">${escapeHtml(sheet.roughNote)}</div>` : ''}
        </article>`;

      const roughJump = $('open-rough-map-btn');
      if (roughJump) {
        roughJump.addEventListener('click', () => {
          state.sheetMode = 'rough';
          saveState();
          renderSheetTab();
          applyActiveTab('sheet');
          const anchor = $('sheet-map-anchor');
          if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    } else {
      roughCardEl.innerHTML = '';
    }

    // 2. Interactive Pre-Trip Vehicle & Kit Checklist
    const checklistEl = $('transport-checklist-container');
    const checks = p.transportChecklist || [];
    if (checks.length) {
      const doneCount = checks.filter((c) => pState.transport[c.id]).length;
      checklistEl.innerHTML = `
        <article class="group-card">
          <div class="group-header">
            <div class="group-header-left">
              <span class="group-dot" style="background:#2D6A4F"></span>
              <div>
                <h2 class="group-title">Vehicle &amp; Pickup Prep Checklist</h2>
                <div class="group-sub">Stage cargo space, protection &amp; backup tools before heading out</div>
              </div>
            </div>
            <span class="group-count">${doneCount}/${checks.length}</span>
          </div>
          <div>
            ${checks
              .map((item) => {
                const done = !!pState.transport[item.id];
                return `
                  <div class="shop-row${done ? ' is-done' : ''}">
                    <button class="check-btn${done ? ' checked' : ''}" type="button" data-action="toggle-transport" data-transport-id="${escapeHtml(item.id)}" aria-label="Mark ${escapeHtml(item.title)} ready">
                      ${CHECK_SVG}
                    </button>
                    <div>
                      <div class="shop-name">${escapeHtml(item.title)}</div>
                      ${item.detail ? `<p class="shop-note">${escapeHtml(item.detail)}</p>` : ''}
                    </div>
                    ${item.tag ? `<span class="meta-chip mono">${escapeHtml(item.tag)}</span>` : ''}
                  </div>`;
              })
              .join('')}
          </div>
        </article>`;
    } else {
      checklistEl.innerHTML = '';
    }

    // 3. Transport, Handling & Acclimation Notes
    const notesEl = $('transport-notes-container');
    if (p.transportNotes?.length) {
      notesEl.innerHTML = `
        <article class="group-card">
          <div class="group-header">
            <div class="group-header-left">
              <span class="group-dot" style="background:#355C7D"></span>
              <div>
                <h2 class="group-title">Transport, Veneer Protection &amp; Acclimation</h2>
                <div class="group-sub">Key sizing, loading, and storage rules for 3/4" white oak sheet goods</div>
              </div>
            </div>
          </div>
          <div class="supplier-grid">
            ${p.transportNotes
              .map(
                (tn) => `
                <div class="supplier-card">
                  <div class="supplier-top">
                    <span class="supplier-name">${escapeHtml(tn.title)}</span>
                    ${tn.badge ? `<span class="meta-chip mono">${escapeHtml(tn.badge)}</span>` : ''}
                  </div>
                  <p class="supplier-note">${escapeHtml(tn.body)}</p>
                </div>`
              )
              .join('')}
          </div>
        </article>`;
    } else {
      notesEl.innerHTML = '';
    }

    // 4. Local Lumber Yards & Sourcing
    const supEl = $('suppliers-container');
    if (p.suppliers?.length) {
      supEl.innerHTML = `
        <article class="group-card">
          <div class="group-header">
            <div class="group-header-left">
              <span class="group-dot" style="background:#9F6229"></span>
              <div>
                <h2 class="group-title">Local Lumber Yards &amp; Sourcing</h2>
                <div class="group-sub">Call ahead to confirm 3/4" rift-cut white oak ply stock &amp; rough breakdown cuts</div>
              </div>
            </div>
          </div>
          <div class="supplier-grid">
            ${p.suppliers
              .map(
                (sup) => `
                <div class="supplier-card">
                  <div class="supplier-top">
                    <span class="supplier-name">${escapeHtml(sup.name)}</span>
                    ${sup.rating ? `<span class="supplier-rating">${escapeHtml(sup.rating)}</span>` : ''}
                  </div>
                  <div class="supplier-hours">${escapeHtml(sup.location)} · ${escapeHtml(sup.hours)}</div>
                  <p class="supplier-note">${escapeHtml(sup.notes)}</p>
                </div>`
              )
              .join('')}
          </div>
        </article>`;
    } else {
      supEl.innerHTML = '';
    }
  }

  // --------------------------------------------------------------------------
  // Tab 4: Build Instructions & Tools Staging
  // --------------------------------------------------------------------------

  function renderBuildTab() {
    const p = activeProject;
    const pState = getProjectState(p.id);

    // Tools Staging Card
    const toolsEl = $('tools-staging-card');
    if (p.tools?.length) {
      const stagedCount = p.tools.filter((t) => pState.tools[t.id]).length;
      toolsEl.hidden = false;
      toolsEl.innerHTML = `
        <div class="tools-header">
          <h2 class="tools-title">Bench &amp; Tool Staging</h2>
          <span class="group-count">${stagedCount}/${p.tools.length} ready</span>
        </div>
        <div class="tools-grid">
          ${p.tools
            .map((t) => {
              const ready = !!pState.tools[t.id];
              return `<button class="tool-pill${ready ? ' staged' : ''}" type="button" data-action="toggle-tool" data-tool-id="${escapeHtml(t.id)}">${ready ? '✓ ' : ''}${escapeHtml(t.name)}</button>`;
            })
            .join('')}
        </div>`;
    } else {
      toolsEl.hidden = true;
    }

    // Build Phases
    const phasesEl = $('build-phases-container');
    const renderedPhases = (p.phases || [])
      .map((phase, idx) => {
        const steps = phase.steps || [];
        const doneCount = steps.filter((s) => pState.steps[s.id]?.done).length;
        const visibleSteps = steps.filter((s) => {
          const done = !!pState.steps[s.id]?.done;
          if (state.stepFilter === 'remaining' && done) return false;
          if (state.stepFilter === 'done' && !done) return false;
          return true;
        });

        if (!visibleSteps.length) return '';
        const isCollapsed = collapsedPhases.has(phase.id);

        return `
          <article class="group-card">
            <button class="phase-header-btn${isCollapsed ? ' collapsed' : ''}" type="button" data-action="toggle-phase" data-phase-id="${escapeHtml(phase.id)}" aria-expanded="${!isCollapsed}">
              <div class="group-header-left">
                <span class="phase-num">Phase ${idx + 1}</span>
                <div>
                  <h2 class="group-title">${escapeHtml(phase.title)}</h2>
                  ${phase.summary ? `<div class="group-sub">${escapeHtml(phase.summary)}</div>` : ''}
                </div>
              </div>
              <span class="group-count">${doneCount}/${steps.length}</span>
            </button>
            ${
              isCollapsed
                ? ''
                : `<div>
                    ${visibleSteps
                      .map((st) => {
                        const stState = pState.steps[st.id] || {};
                        const done = !!stState.done;
                        const note = stState.note || '';
                        const noteOpen = openNoteSteps.has(st.id) || !!note;

                        return `
                          <div class="step-row${done ? ' is-done' : ''}">
                            <button class="check-btn${done ? ' checked' : ''}" type="button" data-action="toggle-step" data-step-id="${escapeHtml(st.id)}" aria-label="Mark step ${escapeHtml(st.title)} complete">
                              ${CHECK_SVG}
                            </button>
                            <div>
                              <h3 class="step-title">${escapeHtml(st.title)}</h3>
                              <p class="step-body">${escapeHtml(st.body)}</p>
                              ${
                                st.measurements?.length || st.warning
                                  ? `<div class="step-tags">
                                      ${(st.measurements || []).map((m) => `<span class="tag-measure">${escapeHtml(m)}</span>`).join('')}
                                      ${st.warning ? `<span class="tag-warn">⚠ ${escapeHtml(st.warning)}</span>` : ''}
                                    </div>`
                                  : ''
                              }
                              <button class="step-note-toggle" type="button" data-action="toggle-step-note" data-step-id="${escapeHtml(st.id)}">
                                ${note ? 'Shop Note (saved)' : noteOpen ? 'Hide Note' : '+ Add Shop Note'}
                              </button>
                              ${
                                noteOpen
                                  ? `<div class="step-note-box">
                                      <textarea class="step-note-area" data-step-note="${escapeHtml(st.id)}" placeholder="Record actual measurements, shim thickness, or adjustments…">${escapeHtml(note)}</textarea>
                                    </div>`
                                  : ''
                              }
                            </div>
                          </div>`;
                      })
                      .join('')}
                  </div>`
            }
          </article>`;
      })
      .filter(Boolean);

    phasesEl.innerHTML = renderedPhases.length
      ? renderedPhases.join('')
      : '<div class="empty-state">No build steps match this filter.</div>';

    // Operational & Care Notes
    const opsEl = $('operational-notes-container');
    if (p.operationalNotes?.length) {
      opsEl.innerHTML = `
        <article class="group-card">
          <div class="group-header">
            <div class="group-header-left">
              <span class="group-dot" style="background:#355C7D"></span>
              <div>
                <h2 class="group-title">Shop Commissioning &amp; Daily Care Notes</h2>
                <div class="group-sub">Key reminders once the build is installed</div>
              </div>
            </div>
          </div>
          <ul class="ops-list">
            ${p.operationalNotes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}
          </ul>
        </article>`;
    } else {
      opsEl.innerHTML = '';
    }
  }

  // --------------------------------------------------------------------------
  // Navigation & Event Wiring
  // --------------------------------------------------------------------------

  function applyActiveTab(tabName, persist = true) {
    if (tabName === 'transport' && !hasPlywoodSheet()) {
      tabName = 'cuts';
    }
    state.activeTab = tabName;
    if (persist) saveState();

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const active = panel.id === `panel-${tabName}`;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
    });
  }

  function wireEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyActiveTab(btn.dataset.tab));
    });

    // Progress tile quick jumps
    document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => applyActiveTab(btn.dataset.jumpTab));
    });

    // Project selector
    $('project-select').addEventListener('change', (e) => {
      state.activeProjectId = e.target.value;
      selectedPlacementId = null;
      saveState();
      loadCatalogAndProject(false);
    });

    // Sync button
    $('sync-btn').addEventListener('click', () => loadCatalogAndProject(true));

    // Theme toggle
    $('theme-toggle-btn').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    // Specs drawer toggle
    $('specs-toggle-btn').addEventListener('click', () => {
      const btn = $('specs-toggle-btn');
      const drawer = $('specs-drawer');
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      drawer.hidden = open;
    });

    // Project Scratchpad auto-save
    let scratchTimer = null;
    $('project-scratchpad').addEventListener('input', (e) => {
      if (!activeProject) return;
      const pState = getProjectState(activeProject.id);
      pState.scratchpad = e.target.value;
      $('scratchpad-saved').textContent = 'Saving…';
      clearTimeout(scratchTimer);
      scratchTimer = setTimeout(() => {
        saveState();
        $('scratchpad-saved').textContent = 'Saved locally';
      }, 250);
    });

    // Cut list controls
    document.querySelectorAll('[data-cut-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cutGroupBy = btn.dataset.cutGroup;
        document.querySelectorAll('[data-cut-group]').forEach((b) => b.classList.toggle('active', b === btn));
        saveState();
        renderCutList();
      });
    });

    document.querySelectorAll('[data-cut-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cutFilter = btn.dataset.cutFilter;
        document.querySelectorAll('[data-cut-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        saveState();
        renderCutList();
      });
    });

    $('cut-search').addEventListener('input', (e) => {
      cutSearch = e.target.value;
      renderCutList();
    });

    // Cut list delegated clicks
    $('cut-list-container').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || !activeProject) return;
      const cutId = target.dataset.cutId;
      const item = activeProject.cutList.find((c) => c.id === cutId);
      if (!item) return;

      const action = target.dataset.action;
      if (action === 'toggle-cut') {
        const cur = getCutQtyDone(item);
        const qty = item.qty || 1;
        setCutQtyDone(cutId, cur >= qty ? 0 : qty);
      } else if (action === 'inc-cut') {
        setCutQtyDone(cutId, getCutQtyDone(item) + 1);
      } else if (action === 'dec-cut') {
        setCutQtyDone(cutId, getCutQtyDone(item) - 1);
      } else if (action === 'jump-sheet') {
        const sheet = getActiveSheet();
        const pl = sheet?.placements?.find((p) => p.cutId === cutId);
        if (pl) {
          state.sheetMode = 'final';
          state.activeSlice = 'all';
          selectedPlacementId = pl.placementId;
          saveState();
          renderSheetTab();
          applyActiveTab('sheet');
          const anchor = $('sheet-map-anchor');
          if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });

    // Component Renderings & 3D Labeled Blueprint controls + zoom lightbox
    const lightbox = $('render-lightbox');
    function jumpToSheetPart(cid) {
      const sheet = getActiveSheet();
      const pl = sheet?.placements?.find((p) => p.cutId === cid);
      if (pl) {
        state.sheetMode = 'final';
        state.activeSlice = 'all';
        selectedPlacementId = pl.placementId;
        saveState();
        renderSheetTab();
        const anchor = $('sheet-map-anchor');
        if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast(`Highlighted ${pl.code} on 2D sheet`);
      } else {
        applyActiveTab('cuts');
        const row = document.querySelector(`[data-cut-id="${CSS.escape(cid)}"]`);
        if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    $('component-renders-container').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || !activeProject) return;
      const action = target.dataset.action;

      if (action === 'select-render') {
        activeRenderId = target.dataset.renderId;
        selectedAsmPartId = null;
        renderComponentRenders();
      } else if (action === 'set-render-mode') {
        renderViewMode = target.dataset.mode === 'photo' ? 'photo' : 'blueprint';
        renderComponentRenders();
      } else if (action === 'set-explode') {
        explodeFactor = Number(target.dataset.val) / 100;
        renderComponentRenders();
      } else if (action === 'toggle-asm-zoom') {
        asmZoomed = !asmZoomed;
        renderComponentRenders();
      } else if (action === 'open-lightbox') {
        const r = (activeProject.renderings || []).find((item) => item.id === target.dataset.renderId);
        if (r && lightbox) {
          $('lightbox-title').textContent = r.title;
          $('lightbox-dims').textContent = r.dims || '';
          $('lightbox-img').src = r.image;
          $('lightbox-img').alt = r.title;
          $('lightbox-caption').textContent = r.description || '';
          lightbox.showModal();
        }
      } else if (action === 'asm-jump-sheet') {
        jumpToSheetPart(target.dataset.cutId);
      } else if (action === 'render-jump-part') {
        const cid = target.dataset.cutId;
        const asm = window.WoodshopBlueprints?.ASSEMBLIES?.[activeRenderId];
        if (renderViewMode === 'blueprint' && asm) {
          const matchingPart = asm.parts.find((pt) => pt.cutId === cid);
          if (matchingPart && matchingPart.id !== selectedAsmPartId) {
            selectedAsmPartId = matchingPart.id;
            renderComponentRenders();
            return;
          }
        }
        jumpToSheetPart(cid);
      }
    });

    if (lightbox) {
      $('close-lightbox-btn').addEventListener('click', () => lightbox.close());
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) lightbox.close();
      });
    }

    // Sheet visualizer controls
    document.querySelectorAll('[data-sheet-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sheetMode = btn.dataset.sheetMode;
        saveState();
        renderSheetTab();
      });
    });

    $('toggle-kerf').checked = state.showKerf;
    $('toggle-kerf').addEventListener('change', (e) => {
      state.showKerf = e.target.checked;
      saveState();
      renderSheetTab();
    });

    $('toggle-grain').checked = state.showGrain;
    $('toggle-grain').addEventListener('change', (e) => {
      state.showGrain = e.target.checked;
      saveState();
      renderSheetTab();
    });

    $('toggle-dim-cut').checked = state.dimCut;
    $('toggle-dim-cut').addEventListener('change', (e) => {
      state.dimCut = e.target.checked;
      saveState();
      renderSheetTab();
    });

    const sheetFitEl = $('toggle-sheet-fit');
    if (sheetFitEl) {
      sheetFitEl.checked = sheetFit;
      sheetFitEl.addEventListener('change', (e) => {
        sheetFit = e.target.checked;
        renderSheetTab();
      });
    }

    $('slice-filter-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-slice]');
      if (!btn) return;
      state.activeSlice = btn.dataset.slice;
      saveState();
      renderSheetTab();
    });

    // Shopping list controls
    document.querySelectorAll('[data-shop-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shopFilter = btn.dataset.shopFilter;
        document.querySelectorAll('[data-shop-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        saveState();
        renderShoppingTab();
      });
    });

    $('shop-search').addEventListener('input', (e) => {
      shopSearch = e.target.value;
      renderShoppingTab();
    });

    $('shopping-list-container').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || !activeProject) return;
      const shopId = target.dataset.shopId;
      const pState = getProjectState(activeProject.id);
      if (!pState.shopping[shopId]) pState.shopping[shopId] = { bought: false, actualCost: null };

      const action = target.dataset.action;
      if (action === 'toggle-shop') {
        pState.shopping[shopId].bought = !pState.shopping[shopId].bought;
        saveState();
        renderProgress();
        renderShoppingTab();
      } else if (action === 'edit-price') {
        editingPriceId = shopId;
        renderShoppingTab();
        const inp = $(`price-input-${shopId}`);
        if (inp) {
          inp.focus();
          inp.select();
        }
      } else if (action === 'save-price') {
        const inp = $(`price-input-${shopId}`);
        const val = inp ? parseFloat(inp.value) : NaN;
        pState.shopping[shopId].actualCost = Number.isFinite(val) ? val : null;
        editingPriceId = null;
        saveState();
        renderShoppingTab();
      }
    });

    $('shopping-list-container').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.classList.contains('price-input') && editingPriceId) {
        e.preventDefault();
        const pState = getProjectState(activeProject.id);
        const val = parseFloat(e.target.value);
        if (!pState.shopping[editingPriceId]) pState.shopping[editingPriceId] = { bought: false, actualCost: null };
        pState.shopping[editingPriceId].actualCost = Number.isFinite(val) ? val : null;
        editingPriceId = null;
        saveState();
        renderShoppingTab();
      }
    });

    // Transport checklist controls
    $('transport-checklist-container').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="toggle-transport"]');
      if (!btn || !activeProject) return;
      const pState = getProjectState(activeProject.id);
      const tid = btn.dataset.transportId;
      pState.transport[tid] = !pState.transport[tid];
      saveState();
      renderProgress();
      renderTransportTab();
    });

    // Build Instructions controls
    $('tools-staging-card').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="toggle-tool"]');
      if (!btn || !activeProject) return;
      const pState = getProjectState(activeProject.id);
      const tid = btn.dataset.toolId;
      pState.tools[tid] = !pState.tools[tid];
      saveState();
      renderBuildTab();
    });

    document.querySelectorAll('[data-step-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.stepFilter = btn.dataset.stepFilter;
        document.querySelectorAll('[data-step-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        saveState();
        renderBuildTab();
      });
    });

    $('expand-all-phases-btn').addEventListener('click', () => {
      collapsedPhases.clear();
      renderBuildTab();
    });

    $('collapse-done-phases-btn').addEventListener('click', () => {
      if (!activeProject) return;
      const pState = getProjectState(activeProject.id);
      (activeProject.phases || []).forEach((ph) => {
        const allDone = (ph.steps || []).every((s) => pState.steps[s.id]?.done);
        if (allDone) collapsedPhases.add(ph.id);
      });
      renderBuildTab();
    });

    $('build-phases-container').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || !activeProject) return;
      const pState = getProjectState(activeProject.id);
      const action = target.dataset.action;

      if (action === 'toggle-phase') {
        const pid = target.dataset.phaseId;
        if (collapsedPhases.has(pid)) collapsedPhases.delete(pid);
        else collapsedPhases.add(pid);
        renderBuildTab();
      } else if (action === 'toggle-step') {
        const sid = target.dataset.stepId;
        if (!pState.steps[sid]) pState.steps[sid] = { done: false, note: '' };
        pState.steps[sid].done = !pState.steps[sid].done;
        saveState();
        renderProgress();
        renderBuildTab();
      } else if (action === 'toggle-step-note') {
        const sid = target.dataset.stepId;
        if (openNoteSteps.has(sid)) openNoteSteps.delete(sid);
        else openNoteSteps.add(sid);
        renderBuildTab();
      }
    });

    $('build-phases-container').addEventListener('input', (e) => {
      const sid = e.target.dataset?.stepNote;
      if (!sid || !activeProject) return;
      const pState = getProjectState(activeProject.id);
      if (!pState.steps[sid]) pState.steps[sid] = { done: false, note: '' };
      pState.steps[sid].note = e.target.value;
      saveState();
    });

    // Settings / Backup Modal
    const dialog = $('settings-dialog');
    $('settings-btn').addEventListener('click', () => {
      updateSyncMeta();
      dialog.showModal();
    });
    $('close-settings-btn').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });

    $('export-progress-btn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `woodshop-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported progress backup JSON');
    });

    $('import-progress-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || typeof parsed !== 'object' || !parsed.projects) {
            throw new Error('Invalid backup format');
          }
          state = { ...structuredClone(DEFAULT_STATE), ...parsed };
          saveState();
          applyTheme(state.theme);
          renderAll();
          dialog.close();
          showToast('Restored workshop progress backup');
        } catch {
          showToast('Could not import backup — invalid JSON file');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('reset-project-btn').addEventListener('click', () => {
      if (!activeProject) return;
      if (!window.confirm(`Reset all cut checkoffs, shopping checkboxes, and notes for "${activeProject.title}"?`)) return;
      delete state.projects[activeProject.id];
      saveState();
      renderAll();
      dialog.close();
      showToast(`Reset progress for ${activeProject.title}`);
    });

    // Online/Offline listeners
    window.addEventListener('online', updateConnectionDot);
    window.addEventListener('offline', updateConnectionDot);
  }

  // --------------------------------------------------------------------------
  // Bootstrap & Service Worker
  // --------------------------------------------------------------------------

  function init() {
    applyTheme(state.theme);
    updateConnectionDot();

    // Sync initial toolbar button states
    document.querySelectorAll('[data-cut-group]').forEach((b) =>
      b.classList.toggle('active', b.dataset.cutGroup === state.cutGroupBy)
    );
    document.querySelectorAll('[data-cut-filter]').forEach((b) =>
      b.classList.toggle('active', b.dataset.cutFilter === state.cutFilter)
    );
    document.querySelectorAll('[data-shop-filter]').forEach((b) =>
      b.classList.toggle('active', b.dataset.shopFilter === state.shopFilter)
    );
    document.querySelectorAll('[data-step-filter]').forEach((b) =>
      b.classList.toggle('active', b.dataset.stepFilter === state.stepFilter)
    );

    wireEvents();
    loadCatalogAndProject(false);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
