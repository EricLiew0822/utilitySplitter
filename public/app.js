/**
 * UtilitySplit — 4-Page Integrated House Utility Bill Calculator Engine
 * Syncs Calculator & Splitter, Bill History & Trends, Tenant & Room Directory, and Guide.
 */

const DEFAULT_STATE = {
  electricDate: "",
  waterStartDate: "",
  waterEndDate: "",
  electricAmount: "",
  prevBalance: "",
  totalKwh: "",
  waterAmount: "",
  rateMode: "ceil",
  manualRate: "",
  cycleDays: 30,
  rooms: [
    { id: "room_1", name: "", prevMeter: "", currMeter: "", tenants: [""] }
  ],
  tenantMeta: {}
};

const SAMPLE_REFERENCE_STATE = {
  electricDate: "2026-08-12",
  waterStartDate: "2026-05-01",
  waterEndDate: "2026-07-31",
  electricAmount: 157.15,
  prevBalance: 2.42,
  totalKwh: 477.0,
  waterAmount: 7.0,
  rateMode: "ceil",
  manualRate: 0.33,
  cycleDays: 30,
  rooms: [
    { id: "room_1", name: "Master", prevMeter: 5574, currMeter: 5774, tenants: ["Bryan", "Lim"] },
    { id: "room_2", name: "Middle", prevMeter: 4693, currMeter: 4693, tenants: ["Eric"] },
    { id: "room_3", name: "Small", prevMeter: 4255, currMeter: 4312, tenants: ["Honger"] }
  ],
  tenantMeta: {
    "Bryan": { phone: "+60 12-491 8820", method: "DuitNow QR", paid: true },
    "Lim": { phone: "+60 16-832 9401", method: "Maybank Instant", paid: true },
    "Eric": { phone: "+60 17-219 0455", method: "Touch 'n Go eWallet", paid: false },
    "Honger": { phone: "+60 19-332 5012", method: "DuitNow QR", paid: true }
  }
};

const STORAGE_KEY = "utility_calculator_user_data";
const HISTORY_KEY = "utility_calculator_bill_history";

let appState = normalizeState(loadSavedState() || JSON.parse(JSON.stringify(SAMPLE_REFERENCE_STATE)));
let billHistory = loadBillHistory();
let historyChartInstance = null;
let latestFormattedReport = "";
let latestSummaryMetrics = null;

// --- DOM Elements ---
const elElectricDate = document.getElementById("electricDate");
const elWaterStartDate = document.getElementById("waterStartDate");
const elWaterEndDate = document.getElementById("waterEndDate");
const elElectricAmount = document.getElementById("electricAmount");
const elPrevBalance = document.getElementById("prevBalance");
const elTotalKwh = document.getElementById("totalKwh");
const elWaterAmount = document.getElementById("waterAmount");
const elCycleDays = document.getElementById("cycleDays");
const elWarningsPanel = document.getElementById("warningsPanel");
const elRateMode = document.getElementById("rateMode");
const elManualRate = document.getElementById("manualRate");
const elManualRateGroup = document.getElementById("manualRateGroup");
const elRoomsContainer = document.getElementById("roomsContainer");

// Action Buttons
const elBtnAddRoom = document.getElementById("btnAddRoom");
const elBtnResetAll = document.getElementById("btnResetAll");
const elBtnLoadSample = document.getElementById("btnLoadSample");
const elBtnRollForward = document.getElementById("btnRollForward");
const elBtnHeaderSample = document.getElementById("btnHeaderSample");
const elBtnHeaderPdf = document.getElementById("btnHeaderPdf");
const elBtnHeaderRollForward = document.getElementById("btnHeaderRollForward");
const elBtnCopyReport = document.getElementById("btnCopyReport");
const elBtnShareWa = document.getElementById("btnShareWa");
const elBtnOpenPdf = document.getElementById("btnOpenPdf");
const elBtnDownloadImg = document.getElementById("btnDownloadImg");
const elBtnSaveHistory = document.getElementById("btnSaveHistory");
const elPdfPreviewWrapper = document.getElementById("pdfPreviewWrapper");

// Display Elements (Page 1)
const elDispCycleHeader = document.getElementById("dispCycleHeader");
const elDispHeaderOccupancyPill = document.getElementById("dispHeaderOccupancyPill");
const elKpiElectricRm = document.getElementById("kpiElectricRm");
const elKpiElectricKwh = document.getElementById("kpiElectricKwh");
const elKpiWaterRm = document.getElementById("kpiWaterRm");
const elKpiWaterPerPax = document.getElementById("kpiWaterPerPax");
const elKpiPrevCarry = document.getElementById("kpiPrevCarry");
const elDispNetElectric = document.getElementById("dispNetElectric");
const elDispUnitRate = document.getElementById("dispUnitRate");
const elKpiRateModeLabel = document.getElementById("kpiRateModeLabel");
const elKpiNextSurplus = document.getElementById("kpiNextSurplus");
const elBannerRateText = document.getElementById("bannerRateText");
const elDispCommonKwh = document.getElementById("dispCommonKwh");
const elDispCommonPerPerson = document.getElementById("dispCommonPerPerson");
const elDispWaterPerPerson = document.getElementById("dispWaterPerPerson");
const elDispTotalTenants = document.getElementById("dispTotalTenants");
const elTenantTableBody = document.getElementById("tenantTableBody");
const elDispCollected = document.getElementById("dispCollected");
const elDispActual = document.getElementById("dispActual");
const elDispBalance = document.getElementById("dispBalance");
const elWaLivePreviewBox = document.getElementById("waLivePreviewBox");

// Residual Allocation Bar Elements
const elDispResidualHeader = document.getElementById("dispResidualHeader");
const elGridAllocationBar = document.getElementById("gridAllocationBar");
const elGridAllocationLegend = document.getElementById("gridAllocationLegend");
const elDispResidualFormula = document.getElementById("dispResidualFormula");

// Mini PDF Preview Elements
const elMiniDocPeriod = document.getElementById("miniDocPeriod");
const elMiniDocRate = document.getElementById("miniDocRate");
const elMiniDocGrid = document.getElementById("miniDocGrid");
const elMiniDocWater = document.getElementById("miniDocWater");
const elMiniDocBalance = document.getElementById("miniDocBalance");
const elMiniTenantRows = document.getElementById("miniTenantRows");

// Toast
const elToast = document.getElementById("toast");

// --- Initialization ---
function init() {
  initNavigation();
  initMobileLayout();
  bindFormInputs();
  renderRooms();
  attachEventListeners();
  recalculate();
  initGuideSimulator();
}

function normalizeState(state) {
  if (!state || typeof state !== "object") {
    return JSON.parse(JSON.stringify(SAMPLE_REFERENCE_STATE));
  }
  if (!Array.isArray(state.rooms) || state.rooms.length === 0) {
    state.rooms = [{ id: "room_1", name: "", prevMeter: "", currMeter: "", tenants: [""] }];
  } else {
    state.rooms.forEach(r => {
      if (typeof r.tenants === "string") {
        r.tenants = r.tenants.split(",").map(t => t.trim());
      } else if (Array.isArray(r.tenants)) {
        r.tenants = r.tenants.map(t => (typeof t === "object" && t !== null ? (t.name || "") : String(t || "")));
      } else {
        r.tenants = [""];
      }
      if (r.tenants.length === 0) r.tenants = [""];
      syncAdjustArray(r);
      if (r.vacantPolicy !== "landlord") r.vacantPolicy = "shared";
      r.meterReplaced = !!r.meterReplaced;
    });
  }
  if (!UtilityEngine.hasVal(state.cycleDays)) state.cycleDays = UtilityEngine.DEFAULT_CYCLE_DAYS;
  if (!state.tenantMeta || typeof state.tenantMeta !== "object") {
    state.tenantMeta = {};
  }
  return state;
}

// Per-tenant adjustments live in room.adjust[], parallel to room.tenants[].
function syncAdjustArray(room) {
  if (!Array.isArray(room.adjust)) room.adjust = [];
  room.adjust = room.tenants.map((_, i) => Object.assign(UtilityEngine.emptyAdjust(), room.adjust[i] || {}));
}

function hasActiveAdjust(adj) {
  return !!adj && (UtilityEngine.hasVal(adj.days) || adj.waterExempt || (UtilityEngine.hasVal(adj.extra) && parseFloat(adj.extra) !== 0));
}

function getTenantMeta(name) {
  const key = (name || "").trim();
  if (!key) return { phone: "+60 12-000 0000", method: "DuitNow QR", paid: false };
  if (!appState.tenantMeta[key]) {
    appState.tenantMeta[key] = {
      phone: "+60 12-345 6789",
      method: "DuitNow QR",
      paid: false
    };
  }
  return appState.tenantMeta[key];
}

// --- 4-Page SPA Navigation ---
function initNavigation() {
  const navBtns = document.querySelectorAll("[data-nav]");
  navBtns.forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const target = btn.getAttribute("data-nav");
      switchPage(target);
    });
  });
}

// --- Phone/tablet layout: Bill / Rooms / Split steps, ⋯ menu, action bar ---
let currentStep = "bill";

function setStep(step, scroll = true) {
  currentStep = step;
  const view = document.getElementById("view-calculator");
  if (view) view.dataset.step = step;
  document.querySelectorAll("[data-step-tab]").forEach(tab => {
    tab.setAttribute("aria-selected", String(tab.dataset.stepTab === step));
  });
  document.querySelectorAll("#mobileActionBar [data-bar]").forEach(bar => {
    bar.classList.toggle("hidden", bar.dataset.bar !== step);
  });
  if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

function closeMobileMenu() {
  const menu = document.getElementById("mobileMenu");
  const btn = document.getElementById("btnMobileMenu");
  if (menu) menu.classList.add("hidden");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function initMobileLayout() {
  // Open on the split when a bill is already filled in, otherwise on the bill step.
  const hasBill = UtilityEngine.hasVal(appState.electricAmount) && appState.rooms.some(r => r.tenants.some(t => String(t || "").trim()));
  setStep(hasBill ? "split" : "bill", false);

  document.querySelectorAll("[data-step-tab]").forEach(tab => {
    tab.addEventListener("click", () => setStep(tab.dataset.stepTab));
  });
  document.querySelectorAll("[data-goto-step]").forEach(btn => {
    btn.addEventListener("click", () => setStep(btn.dataset.gotoStep));
  });

  const openPdf = () => { saveInputState(); window.open("invoice.html", "_blank"); };
  const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("click", fn); };
  bind("btnBarPdf", openPdf);
  bind("btnBarCopy", copyReportToClipboard);
  bind("btnBarShare", shareViaWhatsApp);
  bind("btnMobileRollForward", rollForwardNextMonth);

  const menuBtn = document.getElementById("btnMobileMenu");
  const menu = document.getElementById("mobileMenu");
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle("hidden") === false;
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target)) closeMobileMenu();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMobileMenu(); });
    menu.querySelectorAll("[data-menu-action]").forEach(item => {
      item.addEventListener("click", () => {
        closeMobileMenu();
        const action = item.dataset.menuAction;
        if (action === "pdf") openPdf();
        else if (action === "image") { switchPage("calculator"); setStep("split", false); setTimeout(downloadBreakdownImage, 50); }
        else if (action === "history") { saveCurrentBillToHistory(); showToast("Saved to history"); }
        else if (action === "sample") loadSampleData();
        else if (action === "reset") resetAllInputs();
      });
    });
  }
}

function switchPage(pageKey) {
  const pages = ["calculator", "history", "directory", "guide"];
  pages.forEach(p => {
    const view = document.getElementById(`view-${p}`);
    if (view) {
      if (p === pageKey) {
        view.classList.remove("hidden");
      } else {
        view.classList.add("hidden");
      }
    }
  });

  document.querySelectorAll(".nav-tab-btn").forEach(btn => {
    const navTarget = btn.getAttribute("data-nav");
    if (navTarget === pageKey) {
      btn.classList.add("active", "text-primary");
      btn.classList.remove("text-on-surface-variant");
    } else {
      btn.classList.remove("active", "text-primary");
      btn.classList.add("text-on-surface-variant");
    }
  });

  const actionBar = document.getElementById("mobileActionBar");
  if (actionBar) actionBar.classList.toggle("hidden", pageKey !== "calculator");

  if (pageKey === "history") {
    renderHistoryPage();
  } else if (pageKey === "directory") {
    renderDirectoryPage();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// --- Form Binding & Listeners ---
function bindFormInputs() {
  if (elElectricDate) elElectricDate.value = appState.electricDate || "";
  if (elWaterStartDate) elWaterStartDate.value = appState.waterStartDate || "";
  if (elWaterEndDate) elWaterEndDate.value = appState.waterEndDate || "";
  elElectricAmount.value = (appState.electricAmount !== null && appState.electricAmount !== undefined) ? appState.electricAmount : "";
  elPrevBalance.value = (appState.prevBalance !== null && appState.prevBalance !== undefined) ? appState.prevBalance : "";
  elTotalKwh.value = (appState.totalKwh !== null && appState.totalKwh !== undefined) ? appState.totalKwh : "";
  elWaterAmount.value = (appState.waterAmount !== null && appState.waterAmount !== undefined) ? appState.waterAmount : "";
  if (elCycleDays) elCycleDays.value = UtilityEngine.hasVal(appState.cycleDays) ? appState.cycleDays : UtilityEngine.DEFAULT_CYCLE_DAYS;
  elRateMode.value = appState.rateMode || "ceil";
  elManualRate.value = (appState.manualRate !== null && appState.manualRate !== undefined) ? appState.manualRate : "";
  syncStrategyButtons(appState.rateMode || "ceil");
}

function syncStrategyButtons(mode) {
  document.querySelectorAll(".strategy-btn").forEach(btn => {
    const s = btn.getAttribute("data-strategy");
    if (s === mode) {
      btn.classList.add("bg-primary", "text-white", "shadow-sm");
      btn.classList.remove("bg-white", "text-on-surface-variant");
    } else {
      btn.classList.remove("bg-primary", "text-white", "shadow-sm");
      btn.classList.add("bg-white", "text-on-surface-variant");
    }
  });
  if (mode === "manual") {
    elManualRateGroup.classList.remove("hidden");
  } else {
    elManualRateGroup.classList.add("hidden");
  }
}

function attachEventListeners() {
  const inputs = [
    elElectricDate, elWaterStartDate, elWaterEndDate,
    elElectricAmount, elPrevBalance, elTotalKwh, elWaterAmount, elManualRate, elCycleDays
  ];

  inputs.forEach(input => {
    if (input) {
      input.addEventListener("input", () => {
        saveInputState();
        recalculate();
      });
      input.addEventListener("change", () => {
        saveInputState();
        recalculate();
      });
    }
  });

  document.querySelectorAll(".strategy-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const strategy = btn.getAttribute("data-strategy");
      elRateMode.value = strategy;
      syncStrategyButtons(strategy);
      saveInputState();
      recalculate();
    });
  });

  if (elBtnAddRoom) {
    elBtnAddRoom.addEventListener("click", addNewRoom);
  }

  const btnDirAddRoom = document.getElementById("btnDirAddRoom");
  if (btnDirAddRoom) {
    btnDirAddRoom.addEventListener("click", () => {
      addNewRoom();
      switchPage("calculator");
      setStep("rooms", false);
      showToast("Room added. Enter its readings.");
    });
  }

  const btnDirGoCalc = document.getElementById("btnDirGoCalc");
  if (btnDirGoCalc) {
    btnDirGoCalc.addEventListener("click", () => switchPage("calculator"));
  }

  const btnDirBroadcastWa = document.getElementById("btnDirBroadcastWa");
  if (btnDirBroadcastWa) {
    btnDirBroadcastWa.addEventListener("click", shareViaWhatsApp);
  }

  if (elBtnResetAll) elBtnResetAll.addEventListener("click", resetAllInputs);

  const loadSampleHandler = loadSampleData;
  if (elBtnLoadSample) elBtnLoadSample.addEventListener("click", loadSampleHandler);
  if (elBtnHeaderSample) elBtnHeaderSample.addEventListener("click", loadSampleHandler);

  if (elBtnRollForward) elBtnRollForward.addEventListener("click", rollForwardNextMonth);
  if (elBtnHeaderRollForward) elBtnHeaderRollForward.addEventListener("click", rollForwardNextMonth);

  if (elBtnCopyReport) elBtnCopyReport.addEventListener("click", copyReportToClipboard);
  if (elBtnShareWa) elBtnShareWa.addEventListener("click", shareViaWhatsApp);
  if (elBtnDownloadImg) elBtnDownloadImg.addEventListener("click", downloadBreakdownImage);

  const openPdfHandler = () => {
    saveInputState();
    window.open("invoice.html", "_blank");
  };
  if (elBtnOpenPdf) elBtnOpenPdf.addEventListener("click", openPdfHandler);
  if (elBtnHeaderPdf) elBtnHeaderPdf.addEventListener("click", openPdfHandler);
  if (elPdfPreviewWrapper) elPdfPreviewWrapper.addEventListener("click", openPdfHandler);

  const saveHistHandler = () => {
    saveCurrentBillToHistory();
    showToast("Saved to history");
  };
  if (elBtnSaveHistory) elBtnSaveHistory.addEventListener("click", saveHistHandler);
  const btnSaveCurrentFromHistory = document.getElementById("btnSaveCurrentFromHistory");
  if (btnSaveCurrentFromHistory) btnSaveCurrentFromHistory.addEventListener("click", saveHistHandler);

  // History Page Listeners
  const btnExportJson = document.getElementById("btnExportHistoryJson");
  if (btnExportJson) btnExportJson.addEventListener("click", exportHistoryToJson);

  const btnImportJson = document.getElementById("btnImportHistoryJson");
  const inputImportFile = document.getElementById("inputImportHistoryFile");
  if (btnImportJson && inputImportFile) {
    btnImportJson.addEventListener("click", () => inputImportFile.click());
    inputImportFile.addEventListener("change", importHistoryFromJson);
  }

  const btnClearHistory = document.getElementById("btnClearHistory");
  if (btnClearHistory) {
    btnClearHistory.addEventListener("click", () => {
      if (confirm("Delete all saved bills?\n\nThis removes every saved bill from this browser. This can't be undone.")) {
        billHistory = [];
        localStorage.setItem(HISTORY_KEY, JSON.stringify(billHistory));
        renderHistoryPage();
        updateHistoryBadge();
        showToast("Saved bills deleted");
      }
    });
  }

  const historySearchInput = document.getElementById("historySearchInput");
  if (historySearchInput) {
    historySearchInput.addEventListener("input", () => renderHistoryPage());
  }

  const btnPrintCharter = document.getElementById("btnPrintCharter");
  if (btnPrintCharter) {
    btnPrintCharter.addEventListener("click", () => window.print());
  }
}

function addNewRoom() {
  const newId = "room_" + Date.now();
  appState.rooms.push({
    id: newId,
    name: "",
    prevMeter: "",
    currMeter: "",
    tenants: [""],
    adjust: [UtilityEngine.emptyAdjust()],
    vacantPolicy: "shared",
    meterReplaced: false
  });
  expandedRooms.add(newId);
  renderRooms();
  saveInputState();
  recalculate();
}

function loadSampleData() {
  appState = normalizeState(JSON.parse(JSON.stringify(SAMPLE_REFERENCE_STATE)));
  expandedRooms.clear();
  if (appState.rooms[0]) expandedRooms.add(appState.rooms[0].id);
  bindFormInputs();
  renderRooms();
  saveInputState();
  recalculate();
  showToast("Sample bill loaded");
}

function resetAllInputs() {
  if (confirm("Clear all bill amounts and readings?\n\nRoom and tenant names stay. This can't be undone.")) {
    const keep = appState;
    appState = normalizeState(JSON.parse(JSON.stringify(DEFAULT_STATE)));
    appState.rooms = keep.rooms.map(r => ({
      id: r.id,
      name: r.name,
      prevMeter: "",
      currMeter: "",
      tenants: r.tenants.slice(),
      adjust: r.tenants.map(() => UtilityEngine.emptyAdjust()),
      vacantPolicy: r.vacantPolicy,
      meterReplaced: false
    }));
    appState.tenantMeta = keep.tenantMeta || {};
    Object.keys(appState.tenantMeta).forEach(k => { appState.tenantMeta[k].paid = false; });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    bindFormInputs();
    renderRooms();
    recalculate();
    setStep("bill");
    showToast("Values cleared");
  }
}

function saveInputState() {
  appState.electricDate = elElectricDate ? elElectricDate.value : "";
  appState.waterStartDate = elWaterStartDate ? elWaterStartDate.value : "";
  appState.waterEndDate = elWaterEndDate ? elWaterEndDate.value : "";
  appState.electricAmount = elElectricAmount.value !== "" ? parseFloat(elElectricAmount.value) : "";
  appState.prevBalance = elPrevBalance.value !== "" ? parseFloat(elPrevBalance.value) : "";
  appState.totalKwh = elTotalKwh.value !== "" ? parseFloat(elTotalKwh.value) : "";
  appState.waterAmount = elWaterAmount.value !== "" ? parseFloat(elWaterAmount.value) : "";
  if (elCycleDays) appState.cycleDays = elCycleDays.value !== "" ? parseInt(elCycleDays.value, 10) : "";
  appState.rateMode = elRateMode.value;
  appState.manualRate = elManualRate.value !== "" ? parseFloat(elManualRate.value) : "";

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    console.warn("Could not persist state:", e);
  }
}

function loadSavedState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    return null;
  }
}

// --- Room Rendering (Page 1) ---
// Tenant adjustment panels the user has expanded (not persisted).
const openAdjustPanels = new Set();
// Room cards expanded on phones/tablets (desktop always shows every room in full).
const expandedRooms = new Set();
let expandedRoomsInitialised = false;

function meterVal(v) {
  return (v !== "" && v !== null && v !== undefined) ? v : "";
}

function adjustSummaryText(adj, cycleDays) {
  if (!hasActiveAdjust(adj)) return "";
  const parts = [];
  if (UtilityEngine.hasVal(adj.days)) parts.push(`${parseFloat(adj.days)}/${cycleDays} days`);
  if (adj.waterExempt) parts.push("no water");
  if (UtilityEngine.hasVal(adj.extra) && parseFloat(adj.extra) !== 0) {
    const x = parseFloat(adj.extra);
    parts.push(`${x > 0 ? "+" : "−"}RM ${Math.abs(x).toFixed(2)}`);
  }
  return parts.join(" · ");
}

function renderRooms() {
  elRoomsContainer.innerHTML = "";
  if (!expandedRoomsInitialised && appState.rooms[0]) {
    expandedRooms.add(appState.rooms[0].id);
    expandedRoomsInitialised = true;
  }
  const sampleNames = ["Master", "Middle", "Small", "Studio", "Room 5"];
  const sampleTenants = ["Bryan", "Lim", "Eric", "Honger", "Alex"];
  const cycleDays = Math.max(1, parseInt(appState.cycleDays, 10) || UtilityEngine.DEFAULT_CYCLE_DAYS);

  appState.rooms.forEach((room, roomIndex) => {
    syncAdjustArray(room);
    const roomEl = document.createElement("div");
    const expanded = expandedRooms.has(room.id);
    roomEl.className = `room-card ${expanded ? "" : "room-collapsed"} p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-3 transition-all`;

    const kwhUsed = UtilityEngine.roomUsage(room).kwh;

    const tenantInputsHtml = room.tenants.map((tName, tIndex) => {
      const placeholderTenant = sampleTenants[tIndex % sampleTenants.length] || `Tenant ${tIndex + 1}`;
      const adj = room.adjust[tIndex];
      const panelKey = `${room.id}:${tIndex}`;
      const open = openAdjustPanels.has(panelKey);
      const summary = adjustSummaryText(adj, cycleDays);
      return `
        <div class="tenant-input-row flex flex-col gap-1.5" data-tindex="${tIndex}">
          <div class="flex items-center gap-1.5">
            <div class="relative flex-1">
              <span class="material-symbols-outlined text-[16px] text-on-surface-variant absolute left-2.5 top-2">person</span>
              <input type="text" class="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-outline-variant text-xs font-medium tenant-name-input focus:outline-none focus:ring-2 focus:ring-primary" value="${escapeHtml(tName || '')}" placeholder="${placeholderTenant}" aria-label="Tenant name" />
            </div>
            <button type="button" class="btn-toggle-adjust inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold ${summary ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-outline-variant text-on-surface-variant hover:text-primary-dark'}" title="Partial stay, water exemption, extra charge or credit" aria-expanded="${open}">
              <span class="material-symbols-outlined text-[16px]">tune</span>
              <span class="adjust-summary">${summary ? escapeHtml(summary) : 'Adjust'}</span>
            </button>
            ${room.tenants.length > 1 ? `<button type="button" class="px-2 py-1.5 rounded-lg bg-white border border-error-container text-error hover:bg-error-container text-xs btn-remove-tenant" title="Remove tenant" aria-label="Remove tenant"><span class="material-symbols-outlined text-[16px]">close</span></button>` : ''}
          </div>
          <div class="adjust-panel ${open ? '' : 'hidden'} grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-white border border-dashed border-outline-variant">
            <div>
              <label class="block text-[10px] font-semibold text-on-surface-variant mb-0.5">Days stayed</label>
              <input type="number" min="0" max="${cycleDays}" step="1" class="w-full px-2 py-1 rounded-md bg-surface-container-low border border-outline-variant font-mono text-xs adjust-input" data-adjust="days" value="${escapeHtml(meterVal(adj.days))}" placeholder="${cycleDays} (full)" />
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-on-surface-variant mb-0.5">Extra / credit (RM)</label>
              <input type="number" step="0.01" class="w-full px-2 py-1 rounded-md bg-surface-container-low border border-outline-variant font-mono text-xs adjust-input" data-adjust="extra" value="${escapeHtml(meterVal(adj.extra))}" placeholder="+5 or -5" />
            </div>
            <div class="col-span-2 sm:col-span-1">
              <label class="block text-[10px] font-semibold text-on-surface-variant mb-0.5">Reason</label>
              <input type="text" class="w-full px-2 py-1 rounded-md bg-surface-container-low border border-outline-variant text-xs adjust-input" data-adjust="note" value="${escapeHtml(adj.note || '')}" placeholder="Own fridge" />
            </div>
            <label class="flex items-center gap-1.5 text-[11px] font-semibold text-on-surface-variant self-end pb-1 cursor-pointer">
              <input type="checkbox" class="adjust-input accent-primary" data-adjust="waterExempt" ${adj.waterExempt ? 'checked' : ''} />
              Exempt from water
            </label>
            <p class="col-span-2 sm:col-span-4 text-[10px] text-on-surface-variant leading-snug">Days stayed scales this tenant's shared, water, and AC share. Extras (+) and credits (−) are balanced against everyone's shared usage, so the house still collects the full bill.</p>
          </div>
        </div>
      `;
    }).join("");

    const placeholderRoomName = sampleNames[roomIndex % sampleNames.length] || `Room ${roomIndex + 1}`;
    const hasNamedTenant = room.tenants.some(t => String(t || "").trim());

    roomEl.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-1 min-w-0">
          <div class="w-7 h-7 shrink-0 rounded-lg bg-primary text-white font-mono font-bold text-xs flex items-center justify-center">${roomIndex + 1}</div>
          <input type="text" class="min-w-0 flex-1 xl:flex-none px-2.5 py-1 rounded-lg bg-white border border-outline-variant font-headline font-bold text-sm text-primary-dark room-name-input xl:w-48 focus:outline-none focus:ring-2 focus:ring-primary" value="${escapeHtml(room.name || '')}" placeholder="${placeholderRoomName}" data-field="name" aria-label="Room name" />
        </div>
        <button type="button" class="xl:hidden shrink-0 inline-flex items-center gap-1 px-2.5 rounded-lg bg-white border border-outline-variant text-primary-dark text-xs font-semibold btn-toggle-room" aria-expanded="${expanded}">
          <span class="room-collapsed-summary font-mono room-kwh-mini">${kwhUsed.toFixed(0)} kWh</span>
          <span class="material-symbols-outlined text-[20px]">${expanded ? "expand_less" : "expand_more"}</span>
          <span class="sr-only">${expanded ? "Hide" : "Show"} room details</span>
        </button>
        ${appState.rooms.length > 1 ? `<button type="button" class="room-body-inline p-1.5 rounded-lg bg-white border border-error-container text-error hover:bg-error-container btn-remove-room" title="Remove room" aria-label="Remove room"><span class="material-symbols-outlined text-[16px]">delete</span></button>` : ''}
      </div>
      <p class="room-collapsed-summary xl:hidden text-xs text-on-surface-variant truncate room-tenants-mini">${escapeHtml(room.tenants.map(t => String(t || "").trim()).filter(Boolean).join(", ") || "No tenants")}</p>

      <div class="room-body space-y-3">

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-[11px] font-semibold text-on-surface-variant mb-1">Last reading (kWh)</label>
          <input type="number" step="1" class="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant font-mono text-xs font-semibold room-meter-input" value="${meterVal(room.prevMeter)}" placeholder="0" data-field="prevMeter" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-on-surface-variant mb-1 curr-meter-label">${room.meterReplaced ? 'New meter reading (kWh)' : 'This reading (kWh)'}</label>
          <input type="number" step="1" class="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant font-mono text-xs font-bold text-primary room-meter-input" value="${meterVal(room.currMeter)}" placeholder="0" data-field="currMeter" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-on-surface-variant mb-1">AC usage</label>
          <div class="px-3 py-1.5 rounded-lg bg-primary-fixed border border-outline-variant font-mono text-xs font-bold text-primary-dark text-center room-kwh-badge">${kwhUsed.toFixed(0)} kWh</div>
        </div>
      </div>

      <div class="space-y-2">
        <label class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-on-surface-variant cursor-pointer">
          <input type="checkbox" class="accent-primary room-replaced-toggle" ${room.meterReplaced ? 'checked' : ''} />
          Meter replaced or reset this cycle
        </label>
        <div class="meter-replaced-fields ${room.meterReplaced ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-2 gap-3 p-2.5 rounded-lg bg-white border border-dashed border-outline-variant">
          <div>
            <label class="block text-[10px] font-semibold text-on-surface-variant mb-0.5">Old meter final reading</label>
            <input type="number" step="1" class="w-full px-2 py-1 rounded-md bg-surface-container-low border border-outline-variant font-mono text-xs room-meter-input" value="${meterVal(room.oldMeterFinal)}" placeholder="Reading when removed" data-field="oldMeterFinal" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-on-surface-variant mb-0.5">New meter starting reading</label>
            <input type="number" step="1" class="w-full px-2 py-1 rounded-md bg-surface-container-low border border-outline-variant font-mono text-xs room-meter-input" value="${meterVal(room.newMeterStart)}" placeholder="0" data-field="newMeterStart" />
          </div>
          <p class="sm:col-span-2 text-[10px] text-on-surface-variant">Usage = (old final − previous) + (new current − new start).</p>
        </div>
      </div>

      <div class="vacant-policy ${hasNamedTenant ? 'hidden' : ''} flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900">
        <span class="material-symbols-outlined text-[16px]">door_open</span>
        <span class="font-semibold">No tenants. AC cost paid by:</span>
        <select class="px-2 py-1 rounded-md bg-white border border-amber-300 text-[11px] font-semibold room-vacant-policy">
          <option value="shared" ${room.vacantPolicy !== 'landlord' ? 'selected' : ''}>Everyone (shared usage)</option>
          <option value="landlord" ${room.vacantPolicy === 'landlord' ? 'selected' : ''}>Landlord</option>
        </select>
      </div>

      <div class="pt-2 border-t border-outline-variant">
        <div class="flex items-center justify-between mb-2">
          <span class="text-[11px] font-semibold text-on-surface-variant">Tenants (${room.tenants.length})</span>
          <button type="button" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-outline-variant text-primary font-bold text-[11px] hover:bg-primary-fixed btn-add-tenant">
            <span class="material-symbols-outlined text-[14px]">person_add</span> Add tenant
          </button>
        </div>
        <div class="flex flex-col gap-2">
          ${tenantInputsHtml}
        </div>
      </div>
      </div>
    `;

    const refreshKwhBadge = () => {
      const kwhText = `${UtilityEngine.roomUsage(room).kwh.toFixed(0)} kWh`;
      const badge = roomEl.querySelector(".room-kwh-badge");
      if (badge) badge.textContent = kwhText;
      const mini = roomEl.querySelector(".room-kwh-mini");
      if (mini) mini.textContent = kwhText;
    };

    roomEl.querySelector(".btn-toggle-room").addEventListener("click", (e) => {
      const nowExpanded = roomEl.classList.toggle("room-collapsed") === false;
      if (nowExpanded) expandedRooms.add(room.id); else expandedRooms.delete(room.id);
      const btn = e.currentTarget;
      btn.setAttribute("aria-expanded", String(nowExpanded));
      btn.querySelector(".material-symbols-outlined").textContent = nowExpanded ? "expand_less" : "expand_more";
      btn.querySelector(".sr-only").textContent = `${nowExpanded ? "Hide" : "Show"} room details`;
    });

    // Bind Room Inputs
    roomEl.querySelectorAll(".room-meter-input, .room-name-input").forEach(input => {
      input.addEventListener("input", (e) => {
        const field = e.target.dataset.field;
        const val = e.target.value;
        if (field === "name") {
          room[field] = val;
        } else {
          room[field] = val !== "" ? parseFloat(val) : "";
          refreshKwhBadge();
        }
        saveInputState();
        recalculate();
      });
    });

    roomEl.querySelector(".room-replaced-toggle").addEventListener("change", (e) => {
      room.meterReplaced = e.target.checked;
      roomEl.querySelector(".meter-replaced-fields").classList.toggle("hidden", !room.meterReplaced);
      roomEl.querySelector(".curr-meter-label").textContent = room.meterReplaced ? "New meter reading (kWh)" : "This reading (kWh)";
      refreshKwhBadge();
      saveInputState();
      recalculate();
    });

    roomEl.querySelector(".room-vacant-policy").addEventListener("change", (e) => {
      room.vacantPolicy = e.target.value === "landlord" ? "landlord" : "shared";
      saveInputState();
      recalculate();
    });

    const removeRoomBtn = roomEl.querySelector(".btn-remove-room");
    if (removeRoomBtn) {
      removeRoomBtn.addEventListener("click", () => {
        appState.rooms.splice(roomIndex, 1);
        renderRooms();
        saveInputState();
        recalculate();
      });
    }

    roomEl.querySelector(".btn-add-tenant").addEventListener("click", () => {
      room.tenants.push("");
      room.adjust.push(UtilityEngine.emptyAdjust());
      renderRooms();
      saveInputState();
      recalculate();
    });

    roomEl.querySelectorAll(".tenant-input-row").forEach(row => {
      const tIdx = parseInt(row.dataset.tindex, 10);
      const panelKey = `${room.id}:${tIdx}`;

      row.querySelector(".tenant-name-input").addEventListener("input", (e) => {
        room.tenants[tIdx] = e.target.value;
        roomEl.querySelector(".vacant-policy").classList.toggle("hidden", room.tenants.some(t => String(t || "").trim()));
        roomEl.querySelector(".room-tenants-mini").textContent = room.tenants.map(t => String(t || "").trim()).filter(Boolean).join(", ") || "No tenants";
        saveInputState();
        recalculate();
      });

      row.querySelector(".btn-toggle-adjust").addEventListener("click", (e) => {
        const panel = row.querySelector(".adjust-panel");
        const nowOpen = panel.classList.toggle("hidden") === false;
        if (nowOpen) openAdjustPanels.add(panelKey); else openAdjustPanels.delete(panelKey);
        e.currentTarget.setAttribute("aria-expanded", String(nowOpen));
      });

      row.querySelectorAll(".adjust-input").forEach(inp => {
        const evt = inp.type === "checkbox" ? "change" : "input";
        inp.addEventListener(evt, (e) => {
          const key = e.target.dataset.adjust;
          const adj = room.adjust[tIdx];
          if (key === "waterExempt") adj.waterExempt = e.target.checked;
          else if (key === "note") adj.note = e.target.value;
          else adj[key] = e.target.value !== "" ? parseFloat(e.target.value) : "";

          const summary = adjustSummaryText(adj, cycleDays);
          const btn = row.querySelector(".btn-toggle-adjust");
          btn.querySelector(".adjust-summary").textContent = summary || "Adjust";
          btn.classList.toggle("bg-amber-50", !!summary);
          btn.classList.toggle("border-amber-300", !!summary);
          btn.classList.toggle("text-amber-900", !!summary);
          btn.classList.toggle("bg-white", !summary);
          btn.classList.toggle("border-outline-variant", !summary);
          btn.classList.toggle("text-on-surface-variant", !summary);
          saveInputState();
          recalculate();
        });
      });

      const remBtn = row.querySelector(".btn-remove-tenant");
      if (remBtn) {
        remBtn.addEventListener("click", () => {
          room.tenants.splice(tIdx, 1);
          room.adjust.splice(tIdx, 1);
          openAdjustPanels.clear();
          renderRooms();
          saveInputState();
          recalculate();
        });
      }
    });

    elRoomsContainer.appendChild(roomEl);
  });
}

// --- Core Calculation Engine (see engine.js) ---
function renderWarnings(warnings) {
  if (!elWarningsPanel) return;
  if (!warnings || warnings.length === 0) {
    elWarningsPanel.classList.add("hidden");
    elWarningsPanel.innerHTML = "";
    return;
  }
  const styles = {
    error: { box: "bg-error-container border-error text-on-error-container", icon: "error" },
    warn: { box: "bg-amber-50 border-amber-300 text-amber-900", icon: "warning" },
    info: { box: "bg-primary-fixed border-outline-variant text-primary-dark", icon: "info" }
  };
  elWarningsPanel.classList.remove("hidden");
  elWarningsPanel.innerHTML = warnings.map(w => {
    const st = styles[w.level] || styles.info;
    return `<div class="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${st.box}" role="${w.level === 'info' ? 'status' : 'alert'}">
      <span class="material-symbols-outlined text-[18px] shrink-0">${st.icon}</span>
      <span>${escapeHtml(w.text)}</span>
    </div>`;
  }).join("");
}

function balanceText(n) {
  if (n < 0) return `RM ${Math.abs(n).toFixed(2)} short`;
  return `RM ${n.toFixed(2)} left over`;
}

function formatSignedRm(n) {
  return `${n < 0 ? "−" : "+"}RM ${Math.abs(n).toFixed(2)}`;
}

function tenantNoteText(t, cycleDays) {
  if (t.isLandlord) return t.extraNote;
  const parts = [];
  if (t.partial) parts.push(`${t.days}/${cycleDays} days`);
  if (t.waterExempt) parts.push("no water");
  if (t.extra !== 0) parts.push(`${t.extra > 0 ? "+" : "−"}RM ${Math.abs(t.extra).toFixed(2)}${t.extraNote ? " " + t.extraNote : ""}`);
  return parts.join(" · ");
}

function recalculate() {
  // Read the live form values so the engine sees exactly what's on screen.
  const stateForCalc = Object.assign({}, appState, {
    electricAmount: elElectricAmount.value,
    prevBalance: elPrevBalance.value,
    totalKwh: elTotalKwh.value,
    waterAmount: elWaterAmount.value,
    rateMode: elRateMode.value || "ceil",
    manualRate: elManualRate.value,
    cycleDays: elCycleDays ? elCycleDays.value : appState.cycleDays
  });
  const result = UtilityEngine.computeSplit(stateForCalc);
  const {
    electricAmount, prevBalance, totalKwh, waterAmount, rateMode, cycleDays,
    netElectric, rawRate, unitRate, commonKwh, commonCostPerPerson, waterCostPerPerson,
    totalHeadcount, roomCalculations, totalCollected, actualPayable, nextMonthBalance
  } = result;
  const tenantRows = result.tenantRows.map(t => Object.assign(t, { paid: !!getTenantMeta(t.tenant).paid }));

  const electricFormattedDate = formatElectricDate(elElectricDate ? elElectricDate.value : "");
  const waterFormattedPeriod = formatWaterPeriod(
    elWaterStartDate ? elWaterStartDate.value : "",
    elWaterEndDate ? elWaterEndDate.value : ""
  );

  renderWarnings(result.warnings);

  // 4. Update Top KPIs & Page 1 Displays
  const rateDecimals = rateMode === "exact" ? 4 : 2;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const paxLabel = result.anyPartial ? `${plural(totalHeadcount, "tenant")} (${result.totalWeight.toFixed(2)} full shares)` : plural(totalHeadcount, "tenant");
  const occupancyText = `${plural(roomCalculations.length, "room")} · ${paxLabel}`;
  if (elDispCycleHeader) elDispCycleHeader.textContent = elElectricDate && elElectricDate.value ? `Bill due ${electricFormattedDate}` : "Enter this month's bills and readings.";
  if (elDispHeaderOccupancyPill) elDispHeaderOccupancyPill.textContent = occupancyText;

  // Phone/tablet summary card
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText("mSumCollected", `RM ${totalCollected.toFixed(2)}`);
  setText("mSumRate", `RM ${unitRate.toFixed(rateDecimals)}/kWh`);
  setText("mSumLine", `${occupancyText} · ${balanceText(nextMonthBalance)}`);

  if (elKpiElectricRm) elKpiElectricRm.textContent = `RM ${electricAmount.toFixed(2)}`;
  if (elKpiElectricKwh) elKpiElectricKwh.textContent = `${totalKwh.toFixed(0)} kWh`;
  if (elKpiWaterRm) elKpiWaterRm.textContent = `RM ${waterAmount.toFixed(2)}`;
  if (elKpiWaterPerPax) elKpiWaterPerPax.textContent = `RM ${round2(waterCostPerPerson).toFixed(2)} each · ${plural(result.waterPayerCount, "tenant")}`;
  if (elKpiPrevCarry) elKpiPrevCarry.textContent = prevBalance < 0 ? `+RM ${Math.abs(prevBalance).toFixed(2)}` : `-RM ${prevBalance.toFixed(2)}`;
  if (elDispNetElectric) elDispNetElectric.textContent = `Electric after this: RM ${netElectric.toFixed(2)}`;
  if (elDispUnitRate) elDispUnitRate.textContent = `RM ${unitRate.toFixed(rateDecimals)}/kWh`;
  if (elKpiRateModeLabel) {
    elKpiRateModeLabel.textContent = rateMode === "manual" ? "Fixed rate" : (rateMode === "exact" ? `Exact (${rawRate.toFixed(4)})` : `Rounded up from ${rawRate.toFixed(4)}`);
  }
  if (elKpiNextSurplus) {
    elKpiNextSurplus.textContent = formatSignedRm(nextMonthBalance);
    elKpiNextSurplus.classList.toggle("text-error", nextMonthBalance < 0);
    elKpiNextSurplus.classList.toggle("text-tertiary", nextMonthBalance >= 0);
    const note = document.getElementById("kpiNextSurplusNote");
    if (note) note.textContent = nextMonthBalance < 0 ? "Short, added to next month" : "Left over for next month";
  }

  if (elBannerRateText) elBannerRateText.textContent = `Rate: RM ${unitRate.toFixed(rateDecimals)}/kWh`;
  if (elDispCommonKwh) elDispCommonKwh.textContent = `Shared usage: ${commonKwh.toFixed(0)} kWh ÷ ${plural(totalHeadcount, "tenant")}`;
  if (elDispCommonPerPerson) elDispCommonPerPerson.textContent = `RM ${round2(commonCostPerPerson).toFixed(2)}`;
  if (elDispWaterPerPerson) elDispWaterPerPerson.textContent = `RM ${round2(waterCostPerPerson).toFixed(2)}`;
  if (elDispTotalTenants) elDispTotalTenants.textContent = plural(totalHeadcount, "tenant");

  // Render Sub-Meter vs Common Residual Bar
  renderResidualAllocationBar(roomCalculations, commonKwh, totalKwh, totalHeadcount, result.anyPartial);

  // Render Settlement Table Rows with Interactive Paid/Unpaid Status
  const showAdjCol = tenantRows.some(t => t.extra !== 0);
  document.querySelectorAll(".adj-col").forEach(el => el.classList.toggle("hidden", !showAdjCol));

  elTenantTableBody.innerHTML = "";
  tenantRows.forEach(t => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-surface-container-low/50 transition-colors";
    const statusBadge = t.paid
      ? `<button type="button" class="toggle-paid-btn px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[11px] font-bold" data-tenant="${escapeHtml(t.tenant)}" aria-pressed="true">Paid</button>`
      : `<button type="button" class="toggle-paid-btn px-2.5 py-0.5 rounded-full bg-surface-container-highest text-primary-dark text-[11px] font-semibold" data-tenant="${escapeHtml(t.tenant)}" aria-pressed="false">Not paid</button>`;
    const note = tenantNoteText(t, cycleDays);

    tr.innerHTML = `
      <td class="py-3 px-3 font-bold text-primary-dark">${escapeHtml(t.tenant)}${note ? `<span class="block text-[10px] font-medium text-amber-800">${escapeHtml(note)}</span>` : ""}</td>
      <td class="py-3 px-2 text-center"><span class="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant text-[11px] font-semibold">${escapeHtml(t.room)}</span></td>
      <td class="py-3 px-2 text-right font-mono">RM ${round2(t.common).toFixed(2)}</td>
      <td class="py-3 px-2 text-right font-mono text-primary font-semibold">RM ${round2(t.roomAc).toFixed(2)}</td>
      <td class="py-3 px-2 text-right font-mono text-secondary">RM ${round2(t.water).toFixed(2)}</td>
      <td class="py-3 px-2 text-right font-mono adj-col ${showAdjCol ? "" : "hidden"}">${t.extra !== 0 ? `${t.extra > 0 ? "+" : "−"}RM ${Math.abs(t.extra).toFixed(2)}` : "–"}</td>
      <td class="py-3 px-3 text-right"><span class="font-mono font-extrabold px-2.5 py-1 rounded bg-amber-100 text-amber-900 border border-amber-300">RM ${round2(t.total).toFixed(2)}</span></td>
      <td class="py-3 px-2 text-center">${statusBadge}</td>
    `;
    elTenantTableBody.appendChild(tr);
  });

  // Phone/tablet: one card per tenant
  const elCardList = document.getElementById("tenantCardList");
  if (elCardList) {
    elCardList.innerHTML = tenantRows.map(t => {
      const note = tenantNoteText(t, cycleDays);
      const parts = [`Shared ${round2(t.common).toFixed(2)}`, `AC ${round2(t.roomAc).toFixed(2)}`, `Water ${round2(t.water).toFixed(2)}`];
      if (t.extra !== 0) parts.push(`Adj ${t.extra > 0 ? "+" : "−"}${Math.abs(t.extra).toFixed(2)}`);
      return `
        <div class="rounded-xl border border-outline-variant p-3.5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <span class="font-bold text-primary-dark text-base">${escapeHtml(t.tenant)}</span>
              <span class="text-on-surface-variant text-sm"> · ${escapeHtml(t.room)}</span>
              ${note ? `<span class="block text-xs font-medium text-amber-800 mt-0.5">${escapeHtml(note)}</span>` : ""}
            </div>
            <span class="font-mono font-extrabold text-lg text-primary-dark shrink-0">RM ${round2(t.total).toFixed(2)}</span>
          </div>
          <div class="flex items-center justify-between gap-3 mt-1.5">
            <span class="text-xs text-on-surface-variant font-mono">${escapeHtml(parts.join(" · "))}</span>
            <button type="button" class="toggle-paid-btn shrink-0 px-3.5 rounded-full text-xs font-bold ${t.paid ? "bg-tertiary-fixed text-on-tertiary-fixed" : "bg-surface-container-highest text-primary-dark"}" data-tenant="${escapeHtml(t.tenant)}" aria-pressed="${t.paid}">${t.paid ? "Paid" : "Not paid"}</button>
          </div>
        </div>`;
    }).join("");
  }

  document.querySelectorAll("#tenantTableBody .toggle-paid-btn, #tenantCardList .toggle-paid-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tName = btn.getAttribute("data-tenant");
      const meta = getTenantMeta(tName);
      meta.paid = !meta.paid;
      saveInputState();
      recalculate();
    });
  });

  elDispCollected.textContent = `RM ${totalCollected.toFixed(2)}`;
  elDispActual.textContent = `RM ${actualPayable.toFixed(2)}`;
  elDispBalance.textContent = balanceText(nextMonthBalance);

  // Update Miniature PDF Preview
  if (elMiniDocPeriod) elMiniDocPeriod.textContent = electricFormattedDate;
  if (elMiniDocRate) elMiniDocRate.textContent = `RM ${unitRate.toFixed(rateDecimals)}/kWh`;
  if (elMiniDocGrid) elMiniDocGrid.textContent = `${totalKwh.toFixed(0)} kWh`;
  if (elMiniDocWater) elMiniDocWater.textContent = `RM ${round2(waterCostPerPerson).toFixed(2)} each`;
  if (elMiniDocBalance) elMiniDocBalance.textContent = formatSignedRm(nextMonthBalance);

  if (elMiniTenantRows) {
    elMiniTenantRows.innerHTML = "";
    tenantRows.forEach(t => {
      const row = document.createElement("div");
      row.className = "flex justify-between py-1.5 px-2 text-xs";
      row.innerHTML = `
        <span class="font-semibold text-on-surface w-1/2">${escapeHtml(t.tenant)}</span>
        <span class="text-on-surface-variant w-1/4">${escapeHtml(t.room)}</span>
        <span class="font-mono font-bold text-primary w-1/4 text-right">RM ${round2(t.total).toFixed(2)}</span>
      `;
      elMiniTenantRows.appendChild(row);
    });
  }

  latestSummaryMetrics = Object.assign({}, result, {
    electricPeriod: electricFormattedDate,
    waterPeriod: waterFormattedPeriod,
    tenantRows
  });

  generateFormattedReport(latestSummaryMetrics);
  if (elWaLivePreviewBox) elWaLivePreviewBox.textContent = latestFormattedReport;
  updateHistoryBadge();
}

function renderResidualAllocationBar(roomCalculations, commonKwh, totalKwh, totalHeadcount, byDays = false) {
  if (!elGridAllocationBar || !elGridAllocationLegend) return;
  const colors = ["#0d47a1", "#1976d2", "#42a5f5", "#64b5f6", "#008378"];
  const safeTotal = totalKwh > 0 ? totalKwh : 1;
  const roomSum = roomCalculations.reduce((s, r) => s + r.kwh, 0);

  if (elDispResidualHeader) elDispResidualHeader.textContent = `${commonKwh.toFixed(0)} kWh shared`;
  if (elDispResidualFormula) {
    elDispResidualFormula.textContent = `Main meter ${totalKwh.toFixed(0)} kWh − room meters ${roomSum.toFixed(0)} kWh = ${commonKwh.toFixed(0)} kWh, shared ${byDays ? "by days stayed" : "equally"} by ${totalHeadcount} tenant${totalHeadcount === 1 ? "" : "s"}.`;
  }

  let barsHtml = "";
  let legendHtml = "";

  roomCalculations.forEach((r, idx) => {
    const pct = Math.min(100, Math.max(0, (r.kwh / safeTotal) * 100));
    const color = colors[idx % colors.length];
    barsHtml += `<div class="h-full transition-all duration-300" style="width: ${pct.toFixed(1)}%; background-color: ${color};" title="${escapeHtml(r.name)} (${r.kwh.toFixed(0)} kWh)"></div>`;
    legendHtml += `<span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full inline-block" style="background-color: ${color};"></span>${escapeHtml(r.name)} (${r.kwh.toFixed(0)} kWh)</span>`;
  });

  const commonPct = Math.min(100, Math.max(0, (commonKwh / safeTotal) * 100));
  barsHtml += `<div class="h-full transition-all duration-300" style="width: ${commonPct.toFixed(1)}%; background-color: #bbdefb;" title="Shared usage (${commonKwh.toFixed(0)} kWh)"></div>`;
  legendHtml += `<span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full inline-block" style="background-color: #90caf9;"></span>Shared (${commonKwh.toFixed(0)} kWh)</span>`;

  elGridAllocationBar.innerHTML = barsHtml;
  elGridAllocationLegend.innerHTML = legendHtml;
}

function generateFormattedReport(data) {
  const roomKwhString = data.roomCalculations.map(r => `${r.kwh.toFixed(0)}`).join(" – ");
  const rate = data.unitRate.toFixed(2);
  const prevLabel = data.prevBalance < 0
    ? `${data.electricAmount.toFixed(2)} + ${Math.abs(data.prevBalance).toFixed(2)} shortfall`
    : `${data.electricAmount.toFixed(2)} - ${data.prevBalance.toFixed(2)}`;

  const lines = [
    `*Electric Bill ${data.electricPeriod}*`,
    `(RM (${prevLabel}) / ${data.totalKwh.toFixed(0)} kWh) = ${data.rawRate.toFixed(4)} ≈ RM ${rate} per kWh\n`,
    `*Common Usage (${data.totalKwh.toFixed(0)} – ${roomKwhString} = ${data.commonKwh.toFixed(0)} kWh)*`
  ];

  const poolAdjusted = data.vacantSharedCost > 0 || data.adjustmentsTotal !== 0;
  if (!poolAdjusted && !data.anyPartial) {
    lines.push(`(${data.commonKwh.toFixed(0)} kWh × RM${rate}) / ${data.totalHeadcount} = *RM ${round2(data.commonCostPerPerson).toFixed(2)}*\n`);
  } else {
    let poolExpr = `${data.commonKwh.toFixed(0)} kWh × RM${rate}`;
    if (data.vacantSharedCost > 0) poolExpr += ` + RM ${data.vacantSharedCost.toFixed(2)} vacant room`;
    if (data.adjustmentsTotal > 0) poolExpr += ` − RM ${data.adjustmentsTotal.toFixed(2)} extras paid`;
    if (data.adjustmentsTotal < 0) poolExpr += ` + RM ${Math.abs(data.adjustmentsTotal).toFixed(2)} credits given`;
    const shares = data.anyPartial ? `${data.totalWeight.toFixed(2)} full shares (by days stayed)` : `${data.totalHeadcount}`;
    lines.push(`(${poolExpr}) = RM ${data.commonPool.toFixed(2)} / ${shares} = *RM ${round2(data.commonCostPerPerson).toFixed(2)}* per full share\n`);
  }

  lines.push(`*Water Bill for ${data.waterPeriod}*`);
  if (data.anyPartial || data.anyExempt) {
    lines.push(`RM ${data.waterAmount.toFixed(2)} split across ${data.waterPayerCount} pax${data.anyPartial ? " by days stayed" : ""} = *RM ${round2(data.waterCostPerPerson).toFixed(2)}* per full share\n`);
  } else {
    lines.push(`RM (${data.waterAmount.toFixed(2)} / ${data.totalHeadcount}) = *RM ${round2(data.waterCostPerPerson).toFixed(2)}*\n`);
  }

  data.roomCalculations.forEach(r => {
    lines.push(`------*${r.name}*------`);
    if (r.meterReplaced) {
      lines.push(`AC Usage (meter replaced): (${(r.oldMeterFinal || 0).toFixed(0)} - ${r.prevMeter.toFixed(0)}) + (${r.currMeter.toFixed(0)} - ${(r.newMeterStart || 0).toFixed(0)}) = ${r.kwh.toFixed(0)} kWh`);
    } else {
      lines.push(`AC Usage: (${r.currMeter.toFixed(0)} - ${r.prevMeter.toFixed(0)}) kWh = ${r.kwh.toFixed(0)} kWh`);
    }

    if (r.vacant) {
      const payer = r.vacantPolicy === "landlord" ? "paid by Landlord" : "added to common usage";
      lines.push(`(${r.kwh.toFixed(0)} * ${rate}) = RM ${r.roomCost.toFixed(2)} ➔ vacant room, ${payer}`);
    } else if (r.weightedSplit) {
      lines.push(`(${r.kwh.toFixed(0)} * ${rate}) = RM ${r.roomCost.toFixed(2)} split by days stayed\n`);
    } else {
      lines.push(`(${r.kwh.toFixed(0)} * ${rate}) = RM ${r.roomCost.toFixed(2)} / ${r.tenants.length} ≈ RM ${r.perTenantAc.toFixed(2)} per person\n`);
    }

    r.tenants.forEach(t => {
      const row = data.tenantRows.find(item => item.tenant === t && item.room === r.name);
      if (row) {
        const extraPart = row.extra !== 0 ? ` ${row.extra > 0 ? "+" : "-"} ${Math.abs(row.extra).toFixed(2)}` : "";
        const note = tenantNoteText(row, data.cycleDays);
        lines.push(`${padRight(t, 8)} : RM (${round2(row.common).toFixed(2)} + ${round2(row.roomAc).toFixed(2)} + ${round2(row.water).toFixed(2)}${extraPart}) ≈ *RM ${round2(row.total).toFixed(2)}*${note ? `  _(${note})_` : ""}`);
      }
    });
    lines.push("");
  });

  const landlord = data.tenantRows.find(t => t.isLandlord);
  if (landlord) {
    lines.push(`${padRight("Landlord", 8)} : RM ${round2(landlord.total).toFixed(2)} (vacant: ${landlord.room})\n`);
  }

  const sumParts = data.tenantRows.map(t => `${round2(t.total).toFixed(2)}`).join(" + ");
  lines.push(`Total : RM (${sumParts}) = ${data.totalCollected.toFixed(2)}`);
  lines.push(`Actual : RM ${data.actualPayable.toFixed(2)}`);
  lines.push(`Collected : RM ${data.totalCollected.toFixed(2)}`);
  if (data.nextMonthBalance < 0) {
    lines.push(`\n*Shortfall : RM ${Math.abs(data.nextMonthBalance).toFixed(2)}* ➔ *add to next month bill before calculation.*`);
  } else {
    lines.push(`\n*Balance : RM ${data.nextMonthBalance.toFixed(2)}* ➔ *use for next month bill deduction before calculation.*`);
  }

  latestFormattedReport = lines.join("\n");
}

// --- PAGE 2: BILL HISTORY & TRENDS ---
function loadBillHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function updateHistoryBadge() {
  const badge = document.getElementById("navHistoryCount");
  if (badge) badge.textContent = billHistory.length;
}

function saveCurrentBillToHistory() {
  if (!latestSummaryMetrics) return;
  const entry = {
    id: "hist_" + Date.now(),
    savedAt: new Date().toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" }),
    periodLabel: latestSummaryMetrics.electricPeriod,
    electricAmount: latestSummaryMetrics.electricAmount,
    waterAmount: latestSummaryMetrics.waterAmount,
    totalCollected: latestSummaryMetrics.totalCollected,
    actualPayable: latestSummaryMetrics.actualPayable,
    nextMonthBalance: latestSummaryMetrics.nextMonthBalance,
    totalKwh: latestSummaryMetrics.totalKwh,
    unitRate: latestSummaryMetrics.unitRate,
    totalHeadcount: latestSummaryMetrics.totalHeadcount,
    stateSnapshot: JSON.parse(JSON.stringify(appState))
  };
  billHistory.unshift(entry);
  if (billHistory.length > 24) billHistory.pop();
  localStorage.setItem(HISTORY_KEY, JSON.stringify(billHistory));
  updateHistoryBadge();
  renderHistoryPage();
}

function renderHistoryPage() {
  updateHistoryBadge();

  const records = billHistory.length > 0 ? billHistory : (latestSummaryMetrics ? [{
    id: "live_preview",
    savedAt: "Not saved yet",
    periodLabel: latestSummaryMetrics.electricPeriod,
    electricAmount: latestSummaryMetrics.electricAmount,
    waterAmount: latestSummaryMetrics.waterAmount,
    totalCollected: latestSummaryMetrics.totalCollected,
    actualPayable: latestSummaryMetrics.actualPayable,
    nextMonthBalance: latestSummaryMetrics.nextMonthBalance,
    totalKwh: latestSummaryMetrics.totalKwh,
    unitRate: latestSummaryMetrics.unitRate,
    totalHeadcount: latestSummaryMetrics.totalHeadcount,
    stateSnapshot: appState
  }] : []);

  const avgBill = records.length > 0 ? records.reduce((s, r) => s + (r.actualPayable || 0), 0) / records.length : 0;
  const avgKwh = records.length > 0 ? records.reduce((s, r) => s + (r.totalKwh || 0), 0) / records.length : 0;

  const elAvgBill = document.getElementById("histMetricAvgBill");
  const elAvgKwh = document.getElementById("histMetricAvgKwh");
  const elCount = document.getElementById("histMetricCount");
  const elCarry = document.getElementById("histMetricCarryover");
  const elPeakRoom = document.getElementById("histMetricPeakRoom");
  const elPeakKwh = document.getElementById("histMetricPeakKwh");

  if (elAvgBill) elAvgBill.textContent = `RM ${avgBill.toFixed(2)}`;
  if (elAvgKwh) elAvgKwh.textContent = `${avgKwh.toFixed(0)} kWh avg`;
  if (elCount) elCount.textContent = `${billHistory.length}`;
  if (elCarry && latestSummaryMetrics) elCarry.textContent = balanceText(latestSummaryMetrics.nextMonthBalance);

  // Peak AC room & Load Bars
  if (latestSummaryMetrics && latestSummaryMetrics.roomCalculations.length > 0) {
    const sortedRooms = [...latestSummaryMetrics.roomCalculations].sort((a, b) => b.kwh - a.kwh);
    if (elPeakRoom) elPeakRoom.textContent = sortedRooms[0].name;
    if (elPeakKwh) elPeakKwh.textContent = `${sortedRooms[0].kwh.toFixed(0)} kWh`;

    const roomLoadContainer = document.getElementById("histRoomLoadList");
    if (roomLoadContainer) {
      const totalSubKwh = latestSummaryMetrics.roomCalculations.reduce((s, r) => s + r.kwh, 0) || 1;
      roomLoadContainer.innerHTML = latestSummaryMetrics.roomCalculations.map(r => {
        const pct = Math.round((r.kwh / totalSubKwh) * 100);
        return `
          <div>
            <div class="flex justify-between items-baseline mb-1 text-xs">
              <span class="font-bold text-primary-dark">${escapeHtml(r.name)} (${escapeHtml(r.vacant ? "Vacant" : r.tenants.join(", "))})</span>
              <span class="font-mono font-semibold text-primary">${r.kwh.toFixed(0)} kWh <span class="text-on-surface-variant font-normal">(${pct}%)</span></span>
            </div>
            <div class="w-full bg-surface-container-low rounded-full h-2.5 overflow-hidden border border-outline-variant">
              <div class="bg-primary h-full rounded-full" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      }).join("");
    }
  }

  // Render Chart.js
  renderHistoryTrendChart(records);

  // Render Archive Table
  const tbody = document.getElementById("historyArchiveTableBody");
  const searchVal = (document.getElementById("historySearchInput")?.value || "").toLowerCase();
  if (tbody) {
    if (billHistory.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-8 text-center text-on-surface-variant">
            <strong class="block text-primary-dark">No saved bills yet</strong>
            Save this month's bill to start your history.
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = "";
      billHistory.forEach((item, idx) => {
        if (searchVal && !String(item.periodLabel).toLowerCase().includes(searchVal)) return;
        const tr = document.createElement("tr");
        tr.className = "hover:bg-surface-container-low/50 transition-colors";
        tr.innerHTML = `
          <td class="py-3 px-4">
            <span class="font-bold text-primary-dark block">${escapeHtml(item.periodLabel)}</span>
            <span class="text-[11px] text-on-surface-variant">Saved ${escapeHtml(item.savedAt)}</span>
          </td>
          <td class="py-3 px-4 font-mono">
            <strong class="text-on-surface">RM ${(item.electricAmount || 0).toFixed(2)}</strong>
            <span class="block text-[11px] text-on-surface-variant">${(item.totalKwh || 0).toFixed(0)} kWh</span>
          </td>
          <td class="py-3 px-4 font-mono">RM ${(item.waterAmount || 0).toFixed(2)}</td>
          <td class="py-3 px-4 font-mono text-primary font-semibold">RM ${(item.unitRate || 0).toFixed(2)}/kWh</td>
          <td class="py-3 px-4 text-center font-mono">${item.totalHeadcount || 1} Pax</td>
          <td class="py-3 px-4 font-mono font-bold ${(item.nextMonthBalance || 0) < 0 ? "text-error" : "text-tertiary"}">${formatSignedRm(item.nextMonthBalance || 0)}</td>
          <td class="py-3 px-4 text-right font-mono font-bold text-primary-dark">RM ${(item.totalCollected || 0).toFixed(2)}</td>
          <td class="py-3 px-4 text-right">
            <div class="inline-flex items-center gap-1">
              <button type="button" class="p-1.5 rounded-lg bg-primary-fixed text-primary hover:bg-primary hover:text-white transition-all btn-hist-restore" data-idx="${idx}" title="Open in calculator" aria-label="Open in calculator">
                <span class="material-symbols-outlined text-[16px]">restore</span>
              </button>
              <button type="button" class="p-1.5 rounded-lg bg-error-container text-error hover:opacity-80 transition-all btn-hist-delete" data-idx="${idx}" title="Delete bill" aria-label="Delete bill">
                <span class="material-symbols-outlined text-[16px]">delete</span>
              </button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });

      tbody.querySelectorAll(".btn-hist-restore").forEach(btn => {
        btn.addEventListener("click", () => {
          const i = parseInt(btn.getAttribute("data-idx"), 10);
          const rec = billHistory[i];
          if (rec && rec.stateSnapshot) {
            appState = normalizeState(JSON.parse(JSON.stringify(rec.stateSnapshot)));
            bindFormInputs();
            renderRooms();
            saveInputState();
            recalculate();
            switchPage("calculator");
            showToast(`Opened the ${rec.periodLabel} bill`);
          }
        });
      });

      tbody.querySelectorAll(".btn-hist-delete").forEach(btn => {
        btn.addEventListener("click", () => {
          const i = parseInt(btn.getAttribute("data-idx"), 10);
          billHistory.splice(i, 1);
          localStorage.setItem(HISTORY_KEY, JSON.stringify(billHistory));
          renderHistoryPage();
          showToast("Bill deleted");
        });
      });
    }
  }

  // Storage Quota Display
  const quotaEl = document.getElementById("dispStorageQuota");
  if (quotaEl) {
    const bytes = new Blob([localStorage.getItem(STORAGE_KEY) || "", localStorage.getItem(HISTORY_KEY) || ""]).size;
    quotaEl.textContent = `${(bytes / 1024).toFixed(2)} KB`;
  }
}

function renderHistoryTrendChart(records) {
  const canvas = document.getElementById("historyTrendChart");
  if (!canvas || typeof Chart === "undefined") return;

  const chronological = [...records].slice(0, 8).reverse();
  const labels = chronological.map(r => r.periodLabel || "Cycle");
  const rmData = chronological.map(r => round2(r.actualPayable || 0));
  const kwhData = chronological.map(r => Math.round(r.totalKwh || 0));

  if (historyChartInstance) {
    historyChartInstance.destroy();
  }

  historyChartInstance = new Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          type: "bar",
          label: "Total Bill (RM)",
          data: rmData,
          backgroundColor: "rgba(25, 118, 210, 0.8)",
          borderColor: "#0d47a1",
          borderWidth: 1,
          borderRadius: 6,
          yAxisID: "yRm",
          order: 2
        },
        {
          type: "line",
          label: "Grid Usage (kWh)",
          data: kwhData,
          borderColor: "#008378",
          backgroundColor: "#008378",
          borderWidth: 2.5,
          pointRadius: 4,
          tension: 0.3,
          yAxisID: "yKwh",
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        yRm: {
          type: "linear",
          position: "left",
          beginAtZero: true,
          ticks: { callback: v => `RM ${v}` }
        },
        yKwh: {
          type: "linear",
          position: "right",
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          ticks: { callback: v => `${v} kWh` }
        }
      }
    }
  });
}

// --- PAGE 3: TENANT & ROOM DIRECTORY ---
function renderDirectoryPage() {
  if (!latestSummaryMetrics) recalculate();
  const data = latestSummaryMetrics;

  const elOcc = document.getElementById("dirMetricOccupancy");
  const elMeters = document.getElementById("dirMetricMeters");
  const elTotalAc = document.getElementById("dirMetricTotalAcKwh");
  const elPaidCount = document.getElementById("dirMetricPaidCount");
  const elPaidBar = document.getElementById("dirPaidProgressBar");
  const elPaidPct = document.getElementById("dirPaidPercent");
  const elAvatarStack = document.getElementById("dirAvatarStack");
  const elZonesBadge = document.getElementById("dirZonesBadge");

  const paidTenants = data.tenantRows.filter(t => t.paid);
  const paidRmSum = paidTenants.reduce((s, t) => s + round2(t.total), 0);
  const totalCount = data.tenantRows.length || 1;
  const pct = Math.round((paidTenants.length / totalCount) * 100);
  const totalAcKwh = data.roomCalculations.reduce((s, r) => s + r.kwh, 0);

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (elOcc) elOcc.textContent = `${plural(data.roomCalculations.length, "room")} · ${plural(data.totalHeadcount, "tenant")}`;
  if (elMeters) elMeters.textContent = `${totalAcKwh.toFixed(0)} kWh`;
  if (elTotalAc) elTotalAc.textContent = `across ${plural(data.roomCalculations.length, "room meter")}`;
  if (elPaidCount) elPaidCount.textContent = `${paidTenants.length} of ${data.tenantRows.length} paid`;
  if (elPaidBar) elPaidBar.style.width = `${pct}%`;
  if (elPaidPct) elPaidPct.textContent = `${pct}%`;
  if (elZonesBadge) elZonesBadge.textContent = plural(data.roomCalculations.length, "room");

  if (elAvatarStack) {
    elAvatarStack.innerHTML = data.tenantRows.map(t => {
      const initials = t.tenant.slice(0, 2).toUpperCase();
      return `<div class="w-7 h-7 rounded-full bg-primary text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white" title="${escapeHtml(t.tenant)}">${escapeHtml(initials)}</div>`;
    }).join("");
  }

  // Render Room Cards Grid
  const roomsGrid = document.getElementById("directoryRoomsGrid");
  if (roomsGrid) {
    roomsGrid.innerHTML = data.roomCalculations.map((r, idx) => {
      const splitRule = r.vacant
        ? (r.vacantPolicy === "landlord" ? "No tenants, landlord pays" : "No tenants, shared by everyone")
        : (r.weightedSplit ? "By days stayed" : (r.tenants.length > 1 ? `Split equally by ${r.tenants.length}` : "One tenant"));
      return `
        <div class="bg-white rounded-2xl p-5 shadow-sm border border-outline-variant flex flex-col justify-between space-y-4">
          <div class="space-y-3">
            <div class="flex items-start justify-between">
              <div>
                <h3 class="font-headline font-bold text-lg text-primary-dark mt-1">${escapeHtml(r.name)}</h3>
                <p class="text-xs text-on-surface-variant font-medium">${escapeHtml(r.vacant ? "Vacant" : r.tenants.join(" & "))}</p>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-surface-container-low text-primary-dark font-mono text-xs font-bold border border-outline-variant">${plural(r.tenantCount, "tenant")}</span>
            </div>

            <div class="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant space-y-1">
              <div class="flex justify-between text-xs text-on-surface-variant">
                <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[15px] text-primary">ac_unit</span> AC meter</span>
              </div>
              <div class="flex items-baseline justify-between pt-1">
                <span class="text-xs text-on-surface-variant">Readings</span>
                <span class="font-mono text-base font-bold text-primary-dark">${r.meterReplaced ? `${r.prevMeter} → ${r.oldMeterFinal} | ${r.newMeterStart} → ${r.currMeter}` : `${r.prevMeter} → ${r.currMeter}`} kWh</span>
              </div>
              <div class="flex justify-between text-[11px] font-mono pt-1 text-tertiary font-semibold">
                <span>Used ${r.kwh.toFixed(0)} kWh</span>
                <span>AC cost RM ${r.roomCost.toFixed(2)}</span>
              </div>
            </div>

            <div class="flex justify-between text-xs">
              <span class="text-on-surface-variant">AC split</span>
              <strong class="text-primary-dark">${splitRule}</strong>
            </div>
          </div>

          <button type="button" class="w-full py-2 px-3 rounded-xl bg-white border border-outline-variant text-primary-dark hover:bg-surface-container-low font-semibold text-xs flex items-center justify-center gap-1.5 dir-wa-room-btn" data-room="${escapeHtml(r.name)}">
            <span class="material-symbols-outlined text-[16px]">send</span>
            <span>Share bill on WhatsApp</span>
          </button>
        </div>
      `;
    }).join("");

    roomsGrid.querySelectorAll(".dir-wa-room-btn").forEach(btn => {
      btn.addEventListener("click", shareViaWhatsApp);
    });
  }

  // Render Tenant Directory Ledger Table
  const ledgerBody = document.getElementById("directoryLedgerTableBody");
  if (ledgerBody) {
    ledgerBody.innerHTML = "";
    const methods = ["DuitNow QR", "Touch 'n Go eWallet", "Bank Transfer"];

    data.tenantRows.forEach(t => {
      const meta = getTenantMeta(t.tenant);
      const initials = t.tenant.slice(0, 2).toUpperCase();
      const tr = document.createElement("tr");
      tr.className = "hover:bg-surface-container-low/40 transition-colors";

      const methodOptions = methods.map(m => `<option value="${m}" ${meta.method === m ? "selected" : ""}>${m}</option>`).join("");

      tr.innerHTML = `
        <td class="py-3 px-4">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-full bg-primary text-white font-bold text-xs flex items-center justify-center">${escapeHtml(initials)}</div>
            <div>
              <strong class="text-primary-dark block">${escapeHtml(t.tenant)}</strong>
              <span class="text-[11px] text-on-surface-variant">${escapeHtml(t.room)}</span>
            </div>
          </div>
        </td>
        <td class="py-3 px-3">
          <input type="text" class="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant font-mono text-xs w-40 dir-phone-input" data-tenant="${escapeHtml(t.tenant)}" value="${escapeHtml(meta.phone)}" />
        </td>
        <td class="py-3 px-3">
          <select class="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant font-mono text-xs dir-method-select" data-tenant="${escapeHtml(t.tenant)}">
            ${methodOptions}
          </select>
        </td>
        <td class="py-3 px-3 font-mono">${t.roomKwhShare.toFixed(1)} kWh (RM ${round2(t.roomAc).toFixed(2)})</td>
        <td class="py-3 px-3 text-right font-mono font-bold text-primary-dark">RM ${round2(t.total).toFixed(2)}</td>
        <td class="py-3 px-3 text-center">
          <button type="button" class="dir-status-btn px-3 py-1 rounded-full text-xs font-bold ${meta.paid ? 'bg-tertiary-fixed text-on-tertiary-fixed' : 'bg-surface-container-highest text-primary-dark'}" data-tenant="${escapeHtml(t.tenant)}" aria-pressed="${!!meta.paid}">
            ${meta.paid ? 'Paid' : 'Not paid'}
          </button>
        </td>
      `;
      ledgerBody.appendChild(tr);
    });

    ledgerBody.querySelectorAll(".dir-phone-input").forEach(inp => {
      inp.addEventListener("input", (e) => {
        const meta = getTenantMeta(e.target.getAttribute("data-tenant"));
        meta.phone = e.target.value;
        saveInputState();
      });
    });

    ledgerBody.querySelectorAll(".dir-method-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const meta = getTenantMeta(e.target.getAttribute("data-tenant"));
        meta.method = e.target.value;
        saveInputState();
      });
    });

    ledgerBody.querySelectorAll(".dir-status-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const meta = getTenantMeta(btn.getAttribute("data-tenant"));
        meta.paid = !meta.paid;
        saveInputState();
        recalculate();
        renderDirectoryPage();
      });
    });
  }
}

// --- PAGE 4: INTERACTIVE GUIDE SANDBOX ---
function initGuideSimulator() {
  const simInputs = document.querySelectorAll(".sim-input");
  simInputs.forEach(inp => inp.addEventListener("input", runGuideSimulator));

  document.querySelectorAll(".sim-preset-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const preset = btn.getAttribute("data-sim-preset");
      if (preset === "standard") {
        document.getElementById("simBillTotal").value = "184.50";
        document.getElementById("simTotalKwh").value = "520";
        document.getElementById("simCarryover").value = "0.84";
        document.getElementById("simR1").value = "145";
        document.getElementById("simR2").value = "115";
        document.getElementById("simR3").value = "40";
      } else if (preset === "heavy") {
        document.getElementById("simBillTotal").value = "340.20";
        document.getElementById("simTotalKwh").value = "820";
        document.getElementById("simCarryover").value = "1.20";
        document.getElementById("simR1").value = "290";
        document.getElementById("simR2").value = "240";
        document.getElementById("simR3").value = "90";
      } else if (preset === "away") {
        document.getElementById("simBillTotal").value = "130.00";
        document.getElementById("simTotalKwh").value = "380";
        document.getElementById("simCarryover").value = "2.10";
        document.getElementById("simR1").value = "160";
        document.getElementById("simR2").value = "0";
        document.getElementById("simR3").value = "50";
      }
      runGuideSimulator();
    });
  });

  runGuideSimulator();
}

function runGuideSimulator() {
  const bill = parseFloat(document.getElementById("simBillTotal")?.value) || 0;
  const kwh = parseFloat(document.getElementById("simTotalKwh")?.value) || 1;
  const carry = parseFloat(document.getElementById("simCarryover")?.value) || 0;
  const r1 = parseFloat(document.getElementById("simR1")?.value) || 0;
  const r2 = parseFloat(document.getElementById("simR2")?.value) || 0;
  const r3 = parseFloat(document.getElementById("simR3")?.value) || 0;

  const net = Math.max(0, bill - carry);
  const rawRate = net / kwh;
  const ceilRate = Math.ceil(rawRate * 100) / 100;

  const commonKwh = Math.max(0, kwh - (r1 + r2 + r3));
  const commonCostEach = (commonKwh / 3) * ceilRate;

  const r1Ac = r1 * ceilRate;
  const r2Ac = r2 * ceilRate;
  const r3Ac = r3 * ceilRate;

  const r1Tot = r1Ac + commonCostEach;
  const r2Tot = r2Ac + commonCostEach;
  const r3Tot = r3Ac + commonCostEach;
  const surplus = (r1Tot + r2Tot + r3Tot) - net;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setTxt("simOutRateCeil", `RM ${ceilRate.toFixed(2)} / kWh`);
  setTxt("simOutRateRaw", `RM ${rawRate.toFixed(5)} / kWh`);
  setTxt("simOutR1Ac", `RM ${r1Ac.toFixed(2)}`);
  setTxt("simOutR1Com", `RM ${commonCostEach.toFixed(2)}`);
  setTxt("simOutR1Tot", `RM ${r1Tot.toFixed(2)}`);
  setTxt("simOutR2Ac", `RM ${r2Ac.toFixed(2)}`);
  setTxt("simOutR2Com", `RM ${commonCostEach.toFixed(2)}`);
  setTxt("simOutR2Tot", `RM ${r2Tot.toFixed(2)}`);
  setTxt("simOutR3Ac", `RM ${r3Ac.toFixed(2)}`);
  setTxt("simOutR3Com", `RM ${commonCostEach.toFixed(2)}`);
  setTxt("simOutR3Tot", `RM ${r3Tot.toFixed(2)}`);
  setTxt("simOutSurplus", surplus >= 0 ? `RM ${surplus.toFixed(2)} left over` : `RM ${Math.abs(surplus).toFixed(2)} short`);
}

// --- Roll Forward, Export, Backup & Helpers ---
function rollForwardNextMonth() {
  const currentBalance = latestSummaryMetrics ? latestSummaryMetrics.nextMonthBalance : 0;
  const balanceMsg = currentBalance > 0
    ? `carries RM ${currentBalance.toFixed(2)} left over into next month's bill`
    : (currentBalance < 0
      ? `adds the RM ${Math.abs(currentBalance).toFixed(2)} shortfall to next month's bill`
      : "starts next month with no balance");
  let thisMonth = "this bill", nextMonth = "next month's bill";
  if (elElectricDate && elElectricDate.value) {
    const [y, m] = elElectricDate.value.split("-").map(Number);
    thisMonth = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long" });
    nextMonth = `the ${new Date(y, m, 1).toLocaleDateString("en-US", { month: "long" })} bill`;
  }

  if (confirm(`Start ${nextMonth}?\n\nThis saves ${thisMonth} to history, moves this month's readings to "Last reading", and ${balanceMsg}.\n\nDays stayed, extras, and replaced-meter details are cleared. Water exemptions stay.`)) {
    saveCurrentBillToHistory();

    appState.prevBalance = currentBalance !== 0 ? currentBalance.toFixed(2) : "";
    appState.electricAmount = "";
    appState.waterAmount = "";
    appState.totalKwh = "";

    appState.rooms.forEach(r => {
      if (r.currMeter !== "" && r.currMeter !== null && r.currMeter !== undefined) {
        r.prevMeter = r.currMeter;
      }
      r.currMeter = "";
      // One-off cases don't carry into the next cycle; standing water exemptions do.
      r.meterReplaced = false;
      r.oldMeterFinal = "";
      r.newMeterStart = "";
      syncAdjustArray(r);
      r.adjust = r.adjust.map(a => Object.assign(UtilityEngine.emptyAdjust(), { waterExempt: !!a.waterExempt }));
    });
    openAdjustPanels.clear();

    Object.keys(appState.tenantMeta || {}).forEach(k => {
      appState.tenantMeta[k].paid = false;
    });

    bindFormInputs();
    renderRooms();
    saveInputState();
    recalculate();
    setStep("bill");
    showToast("Saved to history. Enter next month's bills.");
  }
}

function exportHistoryToJson() {
  const backupPayload = {
    version: "2.0",
    exportedAt: new Date().toISOString(),
    currentState: appState,
    billHistory: billHistory
  };
  const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const dateStamp = new Date().toISOString().split("T")[0];
  link.href = url;
  link.download = `utilitysplit-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast("Backup downloaded");
}

function importHistoryFromJson(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      const importedHistory = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed.billHistory) ? parsed.billHistory : null);

      if (importedHistory && importedHistory.length > 0) {
        const existingIds = new Set(billHistory.map(item => item.id));
        const newRecords = importedHistory.filter(item => item && item.id && !existingIds.has(item.id));
        billHistory = [...newRecords, ...billHistory].slice(0, 24);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(billHistory));
      }

      if (parsed.currentState && typeof parsed.currentState === "object") {
        appState = normalizeState(parsed.currentState);
        bindFormInputs();
        renderRooms();
        saveInputState();
        recalculate();
      }

      renderHistoryPage();
      showToast("Backup restored");
    } catch (err) {
      showToast("That file isn't a UtilitySplit backup. Choose a .json backup file.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

function shareViaWhatsApp() {
  if (!latestFormattedReport) {
    showToast("Enter a bill first to share it.");
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(latestFormattedReport)}`, "_blank");
}

function downloadBreakdownImage() {
  const target = document.getElementById("captureBreakdownCard");
  if (!target || typeof html2canvas === "undefined") {
    showToast("Still loading. Try again in a moment.");
    return;
  }
  showToast("Creating image…");
  html2canvas(target, { scale: 2, backgroundColor: "#ffffff" }).then(canvas => {
    const link = document.createElement("a");
    const periodSlug = (elElectricDate && elElectricDate.value) ? elElectricDate.value : "statement";
    link.download = `utility-bill-${periodSlug}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("Image saved");
  });
}

function copyReportToClipboard() {
  if (!latestFormattedReport) return;
  navigator.clipboard.writeText(latestFormattedReport).then(() => {
    showToast("Message copied");
  });
}

function formatElectricDate(dateStr) {
  if (!dateStr) return "Current Period";
  try {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    if (isNaN(date.getTime())) return dateStr;
    return `${day} ${date.toLocaleDateString("en-US", { month: "long" })} ${year}`;
  } catch (e) {
    return dateStr;
  }
}

function formatWaterPeriod(startStr, endStr) {
  if (!startStr && !endStr) return "Current Period";
  try {
    if (startStr && !endStr) {
      const [y, m, d] = startStr.split("-").map(Number);
      return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }
    if (startStr && endStr) {
      const [y1, m1, d1] = startStr.split("-").map(Number);
      const [y2, m2, d2] = endStr.split("-").map(Number);
      const mName1 = new Date(y1, m1 - 1, d1).toLocaleDateString("en-US", { month: "long" });
      const mName2 = new Date(y2, m2 - 1, d2).toLocaleDateString("en-US", { month: "long" });
      if (y1 === y2) {
        return m1 === m2 ? `${mName1} ${y1}` : `${mName1} to ${mName2} ${y1}`;
      }
      return `${mName1} ${y1} to ${mName2} ${y2}`;
    }
    return "Current Period";
  } catch (e) {
    return `${startStr} to ${endStr}`;
  }
}

function round2(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function padRight(str, len) {
  return String(str).padEnd(len, " ");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  if (!elToast) return;
  elToast.textContent = msg;
  elToast.classList.add("show");
  setTimeout(() => {
    elToast.classList.remove("show");
  }, 2600);
}

document.addEventListener("DOMContentLoaded", init);