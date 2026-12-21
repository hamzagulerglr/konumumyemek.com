if (
  location.protocol === "http:" &&
  location.hostname !== "localhost" &&
  location.hostname !== "127.0.0.1"
) {
  location.replace("https://" + location.host + location.pathname + location.search + location.hash);
}
const REAL_AUDIO = window.AudioContext || window.webkitAudioContext;
const START_M = 1400;
const ALARM_THRESHOLD_M = 500;
const SUPABASE_PROJECT_ID = "hetcihydnkgbuglsuzcs";
const SUPABASE_URL = window.KONUMUM_SUPABASE_URL || `https://${SUPABASE_PROJECT_ID}.supabase.co`;
const SUPABASE_ANON_KEY = window.KONUMUM_SUPABASE_ANON_KEY || "sb_publishable_Xh8V52jmvs1JFpKX7v8SuA_SFk1DA0Z";
const SUPABASE_SERVICE_ROLE_KEY = window.KONUMUM_SUPABASE_SERVICE_ROLE_KEY || "";
const SUPABASE_ACTIVE_KEY = SUPABASE_ANON_KEY || SUPABASE_SERVICE_ROLE_KEY;
const KONUMUM_JS_BUILD = "20261221-hqtabs";
/* capturePBranchFirst */

let sbClient = null;
let sbChannel = null;
if (window.supabase && typeof window.supabase.createClient === "function") {
  try {
    sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ACTIVE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } }
    });
  } catch { /* fallback */ }
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLon = toRad(Number(lon2) - Number(lon1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.max(0, Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))));
}

const $ = (id) => document.getElementById(id);
let soundMuted = localStorage.getItem("konumum.web.muted") === "1";
let audioCtx = null;
let screenWakeSentinel = null;
let wakeFallbackVideo = null;
let wakeFallbackTimer = null;
let keepAwake = localStorage.getItem("konumum.web.keepAwake") !== "0";

function getAudioCtx() {
  if (!REAL_AUDIO) return null;
  if (!audioCtx || audioCtx.state === "closed") {
    try { audioCtx = new REAL_AUDIO(); } catch { return null; }
  }
  return audioCtx;
}

function unlockAudio() {
  if (soundMuted) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") ctx.resume();
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* autoplay */ }
}

["pointerdown", "keydown", "touchstart", "click"].forEach((ev) => {
  document.addEventListener(ev, unlockAudio, { capture: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") applyKeepAwake();
  else releaseWakeLock();
});
window.addEventListener("pageshow", () => applyKeepAwake());

function playTones(freqs, wave = "triangle", ms = 180) {
  if (soundMuted || !REAL_AUDIO) return;
  try {
    unlockAudio();
    const ctx = getAudioCtx();
    if (!ctx) return;
    const master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ((i * (ms + 30) + ms) / 1000));
      osc.connect(gain);
      gain.connect(master);
      osc.start(ctx.currentTime + (i * (ms + 30)) / 1000);
      osc.stop(ctx.currentTime + (i * (ms + 30) + ms) / 1000);
    });
  } catch { /* autoplay */ }
}

function paintMute() {
  const btn = $("muteBtn");
  if (!btn) return;
  btn.textContent = soundMuted ? "🔇" : "🔊";
  btn.setAttribute("aria-label", soundMuted ? "Ses kapalı" : "Ses açık");
  btn.title = soundMuted ? "Ses kapalı · tıkla aç" : "Ses açık · tıkla kapat";
  btn.classList.toggle("muted", soundMuted);
  if (!soundMuted) unlockAudio();
}

function desiredKeepAwake() {
  const p = session ? profileOf(session.id) : null;
  if (p && typeof p.kdsKeepAwake === "boolean") return p.kdsKeepAwake;
  return keepAwake;
}

function paintKeepAwake() {
  const btn = $("keepAwakeBtn");
  if (!btn) return;
  const on = keepAwake;
  btn.textContent = on ? "🖥️" : "💤";
  btn.setAttribute("aria-label", on ? "Ekran uyanık" : "Ekran kapalı");
  btn.title = on ? "Ekran uyanık · tıkla kapat" : "Ekran kapalı · tıkla aç";
  btn.classList.toggle("muted", !on);
}

function bindKdsDeskIcons() {
  const muteBtn = $("muteBtn");
  if (muteBtn && muteBtn.dataset.bound !== "1") {
    muteBtn.dataset.bound = "1";
    muteBtn.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      soundMuted = !soundMuted;
      localStorage.setItem("konumum.web.muted", soundMuted ? "1" : "0");
      paintMute();
    };
  }
  const keepBtn = $("keepAwakeBtn");
  if (keepBtn && keepBtn.dataset.bound !== "1") {
    keepBtn.dataset.bound = "1";
    keepBtn.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      keepAwake = !keepAwake;
      localStorage.setItem("konumum.web.keepAwake", keepAwake ? "1" : "0");
      paintKeepAwake();
      if (session) {
        runtime.profiles = runtime.profiles || {};
        runtime.profiles[session.id] = Object.assign({}, profileOf(session.id), { kdsKeepAwake: keepAwake });
        persist().catch(() => {});
      }
      applyKeepAwake();
    };
  }
  paintMute();
  paintKeepAwake();
}

async function setKeepAwake(on) {
  keepAwake = Boolean(on);
  localStorage.setItem("konumum.web.keepAwake", keepAwake ? "1" : "0");
  paintKeepAwake();
  if (session) {
    runtime.profiles = runtime.profiles || {};
    runtime.profiles[session.id] = Object.assign({}, profileOf(session.id), { kdsKeepAwake: keepAwake });
    persist().catch(() => {});
  }
  await applyKeepAwake();
}

async function applyKeepAwake() {
  paintKeepAwake();
  if (!session || !keepAwake || document.visibilityState !== "visible") {
    releaseWakeLock();
    paintKeepAwake();
    return;
  }
  await requestWakeLock();
  paintKeepAwake();
}

async function requestWakeLock() {
  if (navigator.wakeLock && typeof navigator.wakeLock.request === "function") {
    try {
      if (screenWakeSentinel && !screenWakeSentinel.released) return;
      screenWakeSentinel = await navigator.wakeLock.request("screen");
      screenWakeSentinel.addEventListener("release", () => {
        screenWakeSentinel = null;
        if (desiredKeepAwake() && document.visibilityState === "visible" && session) {
          requestWakeLock();
        }
        paintKeepAwake();
      });
      stopWakeFallback();
      return;
    } catch { /* fallback below */ }
  }
  startWakeFallback();
}

function releaseWakeLock() {
  try {
    if (screenWakeSentinel) screenWakeSentinel.release();
  } catch { /* ignore */ }
  screenWakeSentinel = null;
  stopWakeFallback();
  paintKeepAwake();
}

function startWakeFallback() {
  if (wakeFallbackVideo) return;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 2, 2);
    const video = document.createElement("video");
    video.setAttribute("playsinline", "");
    video.setAttribute("muted", "");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.srcObject = canvas.captureStream(1);
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;bottom:0;left:0;z-index:0";
    document.body.appendChild(video);
    video.play().catch(() => {});
    wakeFallbackVideo = video;
    wakeFallbackTimer = setInterval(() => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, 2, 2);
    }, 12000);
  } catch { /* ignore */ }
}

function stopWakeFallback() {
  if (wakeFallbackTimer) {
    clearInterval(wakeFallbackTimer);
    wakeFallbackTimer = null;
  }
  if (wakeFallbackVideo) {
    try {
      wakeFallbackVideo.pause();
      wakeFallbackVideo.srcObject = null;
      wakeFallbackVideo.remove();
    } catch { /* ignore */ }
    wakeFallbackVideo = null;
  }
}

let seed = null;
let runtime = { menuExtras: {}, menus: {}, profiles: {}, campaigns: [], orders: [] };
let session = null;
let tab = "home";
let liveMenuFlash = "";
let menuEditIndex = null;
let poll = null;
let socket = null;
let orderFilter = "all";
const alarmed = new Set();
const seenTickets = new Set();
let dismissedOrderIds = new Set();
let boardClearedAt = Number(localStorage.getItem("konumum.web.clearedAt") || "0");
try {
  const savedDismissed = JSON.parse(localStorage.getItem("konumum.web.dismissed") || "[]");
  if (Array.isArray(savedDismissed)) dismissedOrderIds = new Set(savedDismissed.map(String));
} catch { /* ignore */ }

function sanitizeOrderIdentity(order) {
  if (!order) return order;
  const name = String(order.driverName || order.customer || "").trim();
  if (!name) {
    order.driverName = "Sürücü";
    order.customer = "Sürücü";
  } else {
    order.driverName = name;
    order.customer = name;
  }
  const plate = String(order.plate || "").trim();
  if (!plate) {
    order.plate = "";
  } else {
    order.plate = plate;
  }
  if (order.items) {
    order.items = String(order.items).replace(" · Canlı Simülasyon", "");
  }
  return order;
}

function filterActiveBoardOrders(orders) {
  return (orders || [])
    .filter((o) => o && !dismissedOrderIds.has(String(o.id)))
    .map(sanitizeOrderIdentity);
}

const rejectReasonById = {};
function kdsUserEditing() {
  const el = document.activeElement;
  if (!el || !el.closest) return false;
  return Boolean(el.closest("select, input, textarea, [data-rejsel]"));
}
function captureRejectReasons(root) {
  if (!root) return;
  root.querySelectorAll("[data-rejsel]").forEach((sel) => {
    const id = sel.getAttribute("data-rejsel");
    if (id && sel.value) rejectReasonById[id] = sel.value;
  });
}
function applyRejectReasons(root) {
  if (!root) return;
  root.querySelectorAll("[data-rejsel]").forEach((sel) => {
    const id = sel.getAttribute("data-rejsel");
    const saved = id && rejectReasonById[id];
    if (saved) sel.value = saved;
  });
}

const PHOTO_GROUPS = [
  { label: "Ana yemek", items: ["🍔", "🌯", "🥙", "🍕", "🌭", "🥩", "🍗", "🍖", "🥪", "🍝", "🍜", "🍲", "🍛", "🥟", "🍤", "🍳", "🍣", "🧆", "🌮"] },
  { label: "Pide / ekmek", items: ["🫓", "🍞", "🥖", "🥨", "🥯"] },
  { label: "Yan ürün", items: ["🍟", "🧅", "🥗", "🫘", "🧀"] },
  { label: "Tatlılar", items: ["🍰", "🧁", "🍮", "🍨", "🍦", "🍩", "🍪", "🍫", "🧇", "🥧", "🍯", "🥮"] },
  { label: "İçecek", items: ["🥤", "🧃", "🥛", "🍵", "🫖", "☕", "🧋"] },
  { label: "Genel", items: ["🍽️"] }
];
const PHOTOS = PHOTO_GROUPS.flatMap((g) => g.items);
const ALLERGENS = ["Gluten", "Süt", "Yumurta", "Susam", "Soya", "Fındık", "Ceviz", "Hardal"];
const STATUS_STEPS = ["iletildi", "kabul", "hazir", "teslim"];
function normalizeKitchenStatus(raw) {
  const s = String(raw || "").toLowerCase();
  if (s === "kapida" || s === "kapıda" || s === "yolda") return "hazir";
  if (["iletildi", "kabul", "hazir", "teslim", "iptal"].includes(s)) return s;
  return "";
}
function kitchenStatusRank(raw) {
  const n = normalizeKitchenStatus(raw);
  if (n === "iptal") return 99;
  const i = STATUS_STEPS.indexOf(n);
  return i < 0 ? -1 : i;
}
function pickKitchenStatus(orderStatus, trackingStatus, existingStatus) {
  const fromOrder = normalizeKitchenStatus(orderStatus);
  const fromTrack = normalizeKitchenStatus(trackingStatus);
  const fromExist = normalizeKitchenStatus(existingStatus);
  if (fromOrder === "iptal" || fromTrack === "iptal" || fromExist === "iptal") return "iptal";
  const ranks = [fromOrder, fromTrack, fromExist].map(kitchenStatusRank);
  const best = Math.max(-1, ...ranks);
  if (best < 0) return "iletildi";
  if (kitchenStatusRank(fromExist) === best && fromExist) return fromExist;
  if (kitchenStatusRank(fromOrder) === best && fromOrder) return fromOrder;
  if (kitchenStatusRank(fromTrack) === best && fromTrack) return fromTrack;
  return fromExist || fromOrder || fromTrack || "iletildi";
}
const STATUS_LABEL = {
  iletildi: "İletildi",
  kabul: "Mutfak kabul",
  hazir: "Hazır",
  teslim: "Teslim",
  iptal: "İptal"
};
const STAFF_TITLE = {
  yonetici: "Yönetici",
  mutfak: "Mutfak (KDS)",
  kasiyer: "Kasiyer / Cam Teslim"
};
let staffPick = "yonetici";
const COMMISSION = 0.12;
const CATS = ["Ana yemek", "Yan ürün", "Tatlılar", "İçecek"];
const BUSY_CYCLE = ["low", "mid", "high"];
const BUSY_LABEL = { low: "Düşük", mid: "Normal", high: "Yoğun" };

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function proximity(meters) {
  const m = Number(meters ?? START_M);
  if (m >= 1000) return { key: "far", color: "#3AF1D7", label: "Yeni sipariş · Yeşil (≥1000 m)" };
  if (m >= 500) return { key: "mid", color: "#FFD129", label: "Orta mesafe · Sarı (500–1000 m)" };
  return { key: "door", color: "#FF4272", label: "Kapıda · Kırmızı (<500 m)" };
}

function formatDistanceEta(meters) {
  const m = Math.max(0, Math.round(Number(meters ?? START_M)));
  if (m === 0) return "0 m · KAPIDA (0 sn)";
  const kmPart = Math.floor(m / 1000);
  const mPart = m % 1000;
  const totalSec = Math.max(3, Math.round(m / 10));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const etaText = min > 0
    ? (sec > 0 ? `${min} dk ${sec} sn` : `${min} dk`)
    : `${sec} sn`;
  return `${kmPart > 0 ? `${kmPart} km ${mPart} m` : `${m} m`} (${etaText})`;
}

function extrasFor(id) {
  return runtime.menuExtras[id] || [];
}

const DEMO_STORE_IDS = new Set(["mcd-samsun", "bk-samsun", "yusuf-samsun"]);

function isDemoStoreId(id) {
  return DEMO_STORE_IDS.has(String(id || ""));
}

function stripDemoStores() {
  ["profiles", "menus", "menuExtras"].forEach((k) => {
    const obj = runtime[k];
    if (!obj || typeof obj !== "object") return;
    Object.keys(obj).forEach((id) => {
      if (isDemoStoreId(id)) delete obj[id];
    });
  });
  if (Array.isArray(runtime.orders)) {
    runtime.orders = runtime.orders.filter((o) => o && !isDemoStoreId(o.restaurantId || o.restaurant_id));
  }
}

function restaurantById(id) {
  const fromSeed = (seed.restaurants || []).find((row) => row.id === id);
  if (fromSeed) return { ...fromSeed, ...((runtime.profiles || {})[id] || {}), id };
  const fromProf = (runtime.profiles || {})[id];
  if (fromProf) return { ...fromProf, id };
  return null;
}

function allRestaurants() {
  const map = new Map();
  (seed.restaurants || []).forEach((row) => {
    if (isDemoStoreId(row.id)) return;
    map.set(row.id, { ...row, ...((runtime.profiles || {})[row.id] || {}), id: row.id });
  });
  Object.entries(runtime.profiles || {}).forEach(([id, prof]) => {
    if (isDemoStoreId(id)) return;
    if (!map.has(id) && prof && prof.email && prof.password) {
      map.set(id, {
        id,
        bayiKodu: prof.bayiKodu || ("BY-" + id.slice(-4).toUpperCase()),
        officialTitle: prof.officialTitle || prof.branchTitle || "İşletme",
        branchTitle: prof.branchTitle || prof.officialTitle || "Restoran Şubesi",
        email: prof.email,
        password: prof.password,
        phone: prof.phone || "",
        taxNumber: prof.taxNumber || "",
        iban: prof.iban || "",
        address: prof.address || "",
        cuisine: prof.cuisine || "Restoran",
        hours: prof.hours || "09:00-23:00",
        logoMark: prof.logoMark || (prof.branchTitle || "R").slice(0, 2).toUpperCase(),
        logoBg: prof.logoBg || "#3AF1D7",
        logoFg: prof.logoFg || "#0B0F19",
        logoStyle: prof.logoStyle || "bold",
        logoImage: prof.logoImage || "",
        latitude: Number(prof.latitude || 41.3320),
        longitude: Number(prof.longitude || 36.2730),
        menu: (runtime.menus || {})[id] || []
      });
    }
  });
  return Array.from(map.values());
}

function menuOf(restaurant) {
  const cloud = (runtime.menus || {})[restaurant.id];
  if (cloud && cloud.length) return sortMenu(cloud);
  return sortMenu([...(restaurant.menu || []), ...extrasFor(restaurant.id)]);
}

function kitchenOrders() {
  if (!session) return [];
  return (runtime.orders || []).filter((o) =>
    o.restaurantId === session.id && !["teslim", "iptal"].includes(o.status)
  );
}

function liveOrders() {
  return kitchenOrders();
}

function deviceId() {
  let id = localStorage.getItem("konumum.deviceId");
  if (!id) {
    id = "dev-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem("konumum.deviceId", id);
  }
  return id;
}

function staffOf() {
  return session?.staffRole || "yonetici";
}

function canKitchen() {
  return ["yonetici", "mutfak"].includes(staffOf());
}

function canCash() {
  return ["yonetici", "kasiyer"].includes(staffOf());
}

function canManage() {
  return staffOf() === "yonetici";
}

function isSuperAdmin() {
  if (!session || !canManage()) return false;
  const em = String(session.email || "").trim().toLowerCase();
  if (
    em === "hamza_guler@hotmail.com" ||
    em === "admin@konumumyemek.com" ||
    em === "info@konumumyemek.com"
  ) {
    return true;
  }
  // HQ login sets this; kept when switching to a shop view.
  return Boolean(session.superAdmin);
}

function profileOf(id) {
  return (runtime.profiles || {})[id || session?.id] || {};
}

function isWithinHours(hoursStr) {
  const m = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/.exec(String(hoursStr || "").trim());
  if (!m) return true;
  const openMin = Number(m[1]) * 60 + Number(m[2]);
  const closeMin = Number(m[3]) * 60 + Number(m[4]);
  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();
  if (closeMin <= openMin) {
    return curMin >= openMin || curMin < closeMin;
  }
  return curMin >= openMin && curMin < closeMin;
}

function storeOpenState(id) {
  const p = profileOf(id || session?.id);
  const rest = restaurantById(id || session?.id) || {};
  const hours = p.hours || rest.hours || "10:00-23:00";
  const within = isWithinHours(hours);
  const manualOpen = p.open !== false;
  return {
    open: manualOpen,
    withinHours: within,
    effectiveOpen: manualOpen && within,
    hours,
    busy: p.busy || "mid"
  };
}

function dishVars(dish) {
  return (dish.variations && dish.variations.length)
    ? dish.variations
    : [{ id: "std", name: "Standart", priceDelta: 0 }];
}

function foldTr(value) {
  return String(value || "")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
}

function canonicalCat(raw, name) {
  const n = foldTr(raw).replace(/\s+/g, " ").trim();
  if (!n) return guessCat(name);
  if (n === "yan" || n === "yan urun" || n === "yanurun" || n === "side" || n === "sides") return "Yan ürün";
  if (n.startsWith("tatli") || n === "dessert" || n === "desserts" || n === "sweet") return "Tatlılar";
  if (n.startsWith("icecek") || n === "drink" || n === "drinks" || n === "beverage") return "İçecek";
  if (n.startsWith("ana") || n === "main" || n === "mains") return "Ana yemek";
  if (CATS.includes(String(raw || "").trim())) return String(raw).trim();
  return guessCat(name);
}

function catRank(cat) {
  const i = CATS.indexOf(cat);
  return i < 0 ? 99 : i;
}

function sortMenu(dishes) {
  const tagged = (dishes || []).map((d, i) => {
    const category = canonicalCat(d && d.category, d && d.name);
    const photo = (d && d.photo) || guessPhoto(d && d.name);
    return { d: { ...d, category, photo }, i };
  });
  tagged.sort((a, b) => {
    const r = catRank(a.d.category) - catRank(b.d.category);
    return r !== 0 ? r : a.i - b.i;
  });
  return tagged.map((x) => x.d);
}

function insertDishInCat(dishes, item) {
  const next = { ...item, category: canonicalCat(item.category, item.name), photo: item.photo || guessPhoto(item.name) };
  const sorted = sortMenu(dishes);
  const rank = catRank(next.category);
  let at = sorted.findIndex((d) => canonicalCat(d.category, d.name) === next.category);
  if (at < 0) {
    at = sorted.findIndex((d) => catRank(canonicalCat(d.category, d.name)) > rank);
    if (at < 0) return [...sorted, next];
  }
  return [...sorted.slice(0, at), next, ...sorted.slice(at)];
}

function guessCat(name) {
  const n = foldTr(name);
  if (
    n.includes("cola") || n.includes("kola") || n.includes("ayran") || n.includes("cay") ||
    n.includes("shake") || n.includes("smoothie") || n.includes("soda") || n.includes("gazoz") ||
    n.includes("fanta") || n.includes("sprite") || n.includes("kahve") || n.includes("espresso") ||
    n.includes("latte") || n.includes("limonata") || n.includes("salgam") || n.includes("enerji") ||
    n.includes("ice tea") || n.includes("icetea") || n.includes("meyve suyu") || n.includes("termos") ||
    n.includes("maden suyu") || n.includes("sise su") || n === "su" || n.startsWith("su ")
  ) return "İçecek";
  if (
    n.includes("tatli") || n.includes("kunefe") || n.includes("baklava") || n.includes("sutlac") ||
    n.includes("kazandibi") || n.includes("dondurma") || n.includes("waffle") || n.includes("cheesecake") ||
    n.includes("pasta") || n.includes("kek") || n.includes("lokma") || n.includes("tulumba") ||
    n.includes("kadayif") || n.includes("katmer") || n.includes("profiterol") || n.includes("muhallebi") ||
    n.includes("revani") || n.includes("irmik") || n.includes("asure") || n.includes("gullac") ||
    n.includes("sekerpare") || n.includes("tiramisu") || n.includes("brownie") || n.includes("sufle") ||
    n.includes("magnolia") || n.includes("kurabiye") || n.includes("donut")
  ) return "Tatlılar";
  if (
    n.includes("patates") || n.includes("halka") || n.includes("sos") || n.includes("tursu") ||
    n.includes("ezme") || n.includes("haydari") || n.includes("cacik") || n.includes("piyaz") ||
    n.includes("coleslaw") || n.includes("nugget") || n.includes("sogan") || n.includes("dip")
  ) return "Yan ürün";
  return "Ana yemek";
}

function guessPhoto(name) {
  const n = foldTr(name);
  if (n.includes("kunefe")) return "🥮";
  if (n.includes("baklava") || n.includes("sobiyet") || n.includes("kadayif") || n.includes("katmer")) return "🍯";
  if (n.includes("dondurma") || n.includes("ice cream")) return "🍨";
  if (n.includes("waffle")) return "🧇";
  if (n.includes("cheesecake") || n.includes("pasta") || n.includes("kek") || n.includes("sufle") || n.includes("tiramisu") || n.includes("brownie")) return "🍰";
  if (n.includes("sutlac") || n.includes("muhallebi") || n.includes("kazandibi") || n.includes("pudding") || n.includes("gullac")) return "🍮";
  if (n.includes("donut")) return "🍩";
  if (n.includes("kurabiye") || n.includes("cookie")) return "🍪";
  if (n.includes("cikolata") && !n.includes("sicak")) return "🍫";
  if (n.includes("tatli") || n.includes("lokma") || n.includes("tulumba") || n.includes("revani")) return "🧁";
  if (n.includes("pizza") || n.includes("margarita")) return "🍕";
  if (n.includes("lahmacun") || n.includes("pide") || n.includes("gozleme") || n.includes("lavas")) return "🫓";
  if (n.includes("simit")) return "🥯";
  if (n.includes("baget") || n.includes("ekmek")) return n.includes("tost") || n.includes("sandvic") ? "🥪" : "🍞";
  if (n.includes("tost") || n.includes("sandvic")) return "🥪";
  if (n.includes("doner") || n.includes("durum")) return "🌯";
  if (n.includes("cig kofte") || n.includes("cigkofte")) return "🥗";
  if (n.includes("kofte")) return "🥩";
  if (n.includes("spageti") || n.includes("spaghetti") || n.includes("makarna") || n.includes("penne") || n.includes("ravioli")) return "🍝";
  if (n.includes("corba")) return "🍜";
  if (n.includes("pilav") || n.includes("risotto")) return "🍛";
  if (n.includes("manti")) return "🥟";
  if (n.includes("patates") || n.includes("fries")) return "🍟";
  if (n.includes("halka") || n.includes("sogan")) return "🧅";
  if (n.includes("cola") || n.includes("kola") || n.includes("fanta") || n.includes("sprite") || n.includes("gazoz") || n.includes("soda")) return "🥤";
  if (n.includes("cay")) return n.includes("termos") ? "🫖" : "🍵";
  if (n.includes("termos")) return "🫖";
  if (n.includes("kahve") || n.includes("espresso") || n.includes("latte") || n.includes("americano")) return "☕";
  if (n.includes("ayran") || (n.includes("sut") && !n.includes("sutlac"))) return "🥛";
  if (n.includes("meyve suyu") || n.includes("juice") || n.includes("limonata")) return "🧃";
  if (n.includes("kanat") || n.includes("wing") || n.includes("tavuk") || n.includes("chicken") || n.includes("nugget")) return "🍗";
  if (n.includes("burger") || n.includes("hamburger") || n.includes("whopper") || /\bmac\b/.test(n)) return "🍔";
  if (n.includes("balik") || n.includes("fish")) return "🐟";
  if (n.includes("karides")) return "🍤";
  if (n.includes("kahvalti") || n.includes("omlet")) return "🍳";
  if (n.includes("salata") || n.includes("falafel")) return n.includes("falafel") ? "🧆" : "🥗";
  return "🍽️";
}

function mapSupabaseOrderRow(o = {}, tr = {}, existing = {}) {
  const lat = Number(tr.latitude ?? o.latitude ?? 41.3320);
  const lon = Number(tr.longitude ?? o.longitude ?? 36.2730);
  const restId = o.restaurant_id || tr.restaurant_id || o.restaurantId || (session && session.id) || "";
  let rawMeters = tr.distance_meters ?? tr.meters ?? o.distance_meters ?? o.meters;
  if (rawMeters === undefined || rawMeters === null) {
    const prof = (runtime && runtime.profiles && runtime.profiles[restId]) || {};
    const rLat = Number(prof.latitude ?? (session && session.id === restId ? session.latitude : null));
    const rLon = Number(prof.longitude ?? (session && session.id === restId ? session.longitude : null));
    if (Number.isFinite(rLat) && Number.isFinite(rLon) && Number.isFinite(lat) && Number.isFinite(lon)) {
      rawMeters = haversineMeters(lat, lon, rLat, rLon);
    } else {
      rawMeters = START_M;
    }
  }
  const meters = Math.max(0, Number(rawMeters));
  const status = pickKitchenStatus(
    o.order_status || o.status,
    tr.order_status || tr.status,
    existing.status
  );
  const active = !["teslim", "iptal"].includes(status);
  const resolvedId = String(o.id || tr.order_id || tr.id || "sim-live-1");
  return sanitizeOrderIdentity({
    id: resolvedId,
    restaurantId: restId,
    driverName: o.driver_name || o.driverName || tr.driver_name || tr.customer_name || o.customer_name || o.customer || "Sürücü",
    customer: o.customer_name || o.customer || tr.customer_name || o.driver_name || o.driverName || "Sürücü",
    plate: o.plate || tr.plate || tr.car_plate || "",
    items: (o.items || tr.items || "").replace(" · Canlı Simülasyon", ""),
    payment: o.payment_method || o.payment || "Metropol Card",
    total: Number(o.total_amount ?? o.total ?? tr.total ?? 340),
    status,
    cancelReason: o.cancel_reason || o.cancelReason || "",
    prepMinutes: Number(o.prep_minutes ?? o.prepMinutes ?? 0),
    lane: o.lane || "",
    stall: Number(o.stall ?? 0),
    speaker: Number(o.speaker ?? 0),
    speakerMatched: Boolean(o.speaker_matched ?? o.speakerMatched),
    atDoor: Boolean(o.at_door ?? tr.at_door ?? o.atDoor),
    seenCar: Boolean(o.seen_car ?? o.seenCar),
    source: o.source || "supabase-live",
    latitude: lat,
    longitude: lon,
    meters,
    distance_meters: meters,
    eta_seconds: Number(tr.eta_seconds ?? Math.max(0, Math.round(meters / 10))),
    trigger_alarm: Boolean(tr.trigger_alarm ?? (active && meters < ALARM_THRESHOLD_M)),
    createdAt: o.created_at || o.createdAt || tr.created_at || tr.createdAt || "",
    updatedAt: tr.updated_at || o.updated_at || o.updatedAt || new Date().toISOString()
  });
}

function orderPlacedMs(order) {
  const d = orderPlacedDate(order);
  return d ? d.getTime() : 0;
}

function orderPlacedDate(order) {
  const raw = order && (order.createdAt || order.created_at);
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const id = String((order && order.id) || "");
  const stamped = id.match(/^KY-(\d{12,})$/);
  if (stamped) {
    const d = new Date(Number(stamped[1]));
    if (!Number.isNaN(d.getTime()) && d.getFullYear() > 2020) return d;
  }
  return null;
}

function orderTimeMeta(order) {
  const d = orderPlacedDate(order);
  const tz = { timeZone: "Europe/Istanbul" };
  if (!d) {
    return { clock: "", age: "", badge: "", color: "rgba(255,255,255,.7)", html: "" };
  }
  const clock = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false, ...tz });
  const datePart = d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", ...tz });
  const todayPart = new Date().toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", ...tz });
  const dayLabel = datePart === todayPart ? "bugün" : datePart;
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  let age = "az önce";
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    age = m ? `${h} sa ${m} dk önce` : `${h} sa önce`;
  } else if (mins >= 1) {
    age = `${mins} dk önce`;
  }
  const open = !["teslim", "iptal"].includes(order.status);
  let badge = "";
  let color = "rgba(255,255,255,.82)";
  if (open && order.status === "iletildi") {
    if (mins < 3) {
      badge = "YENİ";
      color = "#3AF1D7";
    } else if (mins >= 5) {
      badge = "GECİKTİ · mutfağa alınmadı";
      color = "#FF4272";
    } else {
      badge = "BEKLİYOR";
      color = "#FFD129";
    }
  } else if (open) {
    const prep = Number(order.prepMinutes || 0) || 12;
    if (mins >= prep + 5) {
      badge = "HAZIRLIK UZADI";
      color = "#FF4272";
    }
  }
  const badgeHtml = badge
    ? ` · <b style="color:${color}">${esc(badge)}</b>`
    : "";
  return {
    clock,
    age,
    badge,
    color,
    html: `<div class="note" style="margin-top:6px;font-weight:800;font-size:13px;color:${color}">🕐 Sipariş ${esc(clock)} · ${esc(dayLabel)} · ${esc(age)}${badgeHtml}</div>`
  };
}

function profileUpdatedAtMs(prof) {
  const t = Date.parse(prof && prof.updatedAt ? prof.updatedAt : "");
  return Number.isFinite(t) ? t : 0;
}

let lastSavedBranch = null;
let profileFormSnap = null;
let profileSaveBusy = false;
let typedBranchLock = "";

function branchPinKey(id) {
  return "konumum.web.branchPin." + String(id || "");
}

function readStoredPin(id) {
  if (!id) return null;
  try {
    const rec = JSON.parse(localStorage.getItem(branchPinKey(id)) || "null");
    if (rec && rec.branchTitle) return rec;
  } catch { /* ignore */ }
  return null;
}

function persistBranchPin(id, title) {
  const name = String(title || "").trim();
  if (!id || !name) return;
  lastSavedBranch = { id, branchTitle: name, at: new Date().toISOString() };
  try {
    localStorage.setItem(branchPinKey(id), JSON.stringify(lastSavedBranch));
  } catch { /* ignore */ }
}

function applyAllStoredPins() {
  runtime.profiles = runtime.profiles || {};
  Object.keys(runtime.profiles).forEach((id) => {
    const rec = readStoredPin(id);
    if (rec && rec.branchTitle && runtime.profiles[id]) {
      runtime.profiles[id].branchTitle = rec.branchTitle;
      runtime.profiles[id].brandName = rec.branchTitle;
    }
  });
  if (session && session.id) {
    const rec = lastSavedBranch && lastSavedBranch.id === session.id ? lastSavedBranch : readStoredPin(session.id);
    if (rec && rec.branchTitle) {
      lastSavedBranch = rec;
      if (runtime.profiles[session.id]) {
        runtime.profiles[session.id].branchTitle = rec.branchTitle;
        runtime.profiles[session.id].brandName = rec.branchTitle;
      }
      session.branchTitle = rec.branchTitle;
      session.brandName = rec.branchTitle;
    }
  }
}

function storedBranchName() {
  if (!session) return "";
  return String(
    (lastSavedBranch && lastSavedBranch.id === session.id && lastSavedBranch.branchTitle) ||
    (runtime.profiles && runtime.profiles[session.id] && runtime.profiles[session.id].branchTitle) ||
    session.branchTitle ||
    ""
  ).trim();
}

function displayStoreName() {
  applyAllStoredPins();
  const name = storedBranchName() || String((session && session.brandName) || "").trim();
  return name;
}

function emailLocalPart(email) {
  return String(email || "").split("@")[0].trim();
}

function valOf(id) {
  const el = document.getElementById(id);
  return el ? String(el.value || "") : "";
}

function capturePBranchFirst() {
  const snap = captureProfileForm();
  profileFormSnap = snap;
  const live = String((snap && snap.pBranch) || "").trim();
  if (live) typedBranchLock = live;
  return snap;
}

function normHexColor(v, fallback) {
  const s = String(v || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return "#" + s.slice(1).toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  }
  return fallback || "#3AF1D7";
}

const liveLogoById = {};
const logoClearedIds = {};

function logoStoreKey(id) {
  return "konumum.web.logo." + String(id || "");
}

function readStoredLogo(id) {
  if (!id || logoClearedIds[id]) return "";
  if (liveLogoById[id]) return liveLogoById[id];
  try {
    const raw = localStorage.getItem(logoStoreKey(id)) || "";
    if (raw && raw.slice(0, 10) === "data:image") {
      liveLogoById[id] = raw;
      return raw;
    }
  } catch { /* ignore */ }
  const fromProf = runtime.profiles && runtime.profiles[id] && runtime.profiles[id].logoImage;
  return String(fromProf || "").slice(0, 10) === "data:image" ? String(fromProf) : "";
}

function writeStoredLogo(id, data) {
  if (!id) return;
  const img = String(data || "");
  if (img.slice(0, 10) === "data:image") {
    delete logoClearedIds[id];
    liveLogoById[id] = img;
    try { localStorage.setItem(logoStoreKey(id), img); } catch { /* quota */ }
    if (runtime.profiles && runtime.profiles[id]) runtime.profiles[id].logoImage = img;
    if (session && session.id === id) session.logoImage = img;
  } else {
    logoClearedIds[id] = true;
    delete liveLogoById[id];
    try { localStorage.removeItem(logoStoreKey(id)); } catch { /* ignore */ }
    if (runtime.profiles && runtime.profiles[id]) {
      runtime.profiles[id].logoImage = "";
      runtime.profiles[id].hasLogo = false;
    }
    if (session && session.id === id) session.logoImage = "";
  }
}

function hydrateLogosFromStorage() {
  Object.keys(runtime.profiles || {}).forEach((id) => {
    const img = readStoredLogo(id);
    if (img && runtime.profiles[id]) runtime.profiles[id].logoImage = img;
  });
  if (session && session.id) {
    const img = readStoredLogo(session.id);
    if (img) session.logoImage = img;
  }
}

function stripLogoImages(profiles) {
  const out = {};
  Object.entries(profiles || {}).forEach(([id, prof]) => {
    if (!prof || typeof prof !== "object") return;
    const copy = { ...prof };
    if (copy.logoImage && String(copy.logoImage).slice(0, 10) === "data:image") {
      copy.hasLogo = true;
      delete copy.logoImage;
    }
    out[id] = copy;
  });
  return out;
}

function compressLogoFile(file) {
  return new Promise((resolve, reject) => {
    const name = String((file && file.name) || "").toLowerCase();
    const type = String((file && file.type) || "").toLowerCase();
    const looksImage = type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/.test(name) || !type;
    if (!file || !looksImage) {
      reject(new Error("PNG, JPG veya WEBP resim seçin."));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error("Resim 12 MB’den küçük olmalı."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Resim okunamadı."));
    reader.onload = () => {
      const raw = String(reader.result || "");
      const finish = (data) => {
        if (!data || data.slice(0, 10) !== "data:image") {
          reject(new Error("Resim okunamadı."));
          return;
        }
        resolve(data);
      };
      const img = new Image();
      img.onload = () => {
        try {
          const max = 160;
          let w = img.naturalWidth || img.width || 1;
          let h = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, max / Math.max(w, h));
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let q = 0.7;
          let data = c.toDataURL("image/jpeg", q);
          while (data.length > 36000 && q > 0.35) {
            q -= 0.1;
            data = c.toDataURL("image/jpeg", q);
          }
          if (data.length <= 80000) finish(data);
          else if (raw.length <= 80000) finish(raw);
          else reject(new Error("Resim çok ağır, daha küçük bir kare deneyin."));
        } catch {
          if (raw.slice(0, 10) === "data:image" && raw.length <= 80000) finish(raw);
          else reject(new Error("Resim işlenemedi."));
        }
      };
      img.onerror = () => {
        if (raw.slice(0, 10) === "data:image" && raw.length <= 80000) finish(raw);
        else reject(new Error("Resim okunamadı."));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

async function persistLogoCloud(id) {
  if (!id) return false;
  const img = readStoredLogo(id);
  try {
    if (!img || logoClearedIds[id]) {
      await fetch(`${SUPABASE_URL}/rest/v1/restaurant_state?key=eq.${encodeURIComponent("logo:" + id)}`, {
        method: "DELETE",
        headers: supabaseHeaders("return=minimal")
      });
      return true;
    }
    const row = { key: "logo:" + id, payload: { logoImage: img }, updated_at: new Date().toISOString() };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/restaurant_state?on_conflict=key`, {
      method: "POST",
      headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify([row])
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function pullStoreLogo(id) {
  if (!id || logoClearedIds[id]) return "";
  const local = readStoredLogo(id);
  if (local) return local;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/restaurant_state?key=eq.${encodeURIComponent("logo:" + id)}&select=payload`,
      { headers: supabaseHeaders(), cache: "no-store" }
    );
    if (!res.ok) return "";
    const rows = await res.json();
    const img = rows && rows[0] && rows[0].payload && rows[0].payload.logoImage;
    if (String(img || "").slice(0, 10) === "data:image") {
      writeStoredLogo(id, img);
      return img;
    }
  } catch { /* ignore */ }
  return "";
}

function parseLogoStyle(v) {
  const s = String(v || "bold").toLowerCase();
  return {
    bold: s.includes("bold"),
    italic: s.includes("italic"),
    underline: s.includes("underline")
  };
}

function logoStyleFromToggles() {
  if (!$("pStyleBold")) return String((session && session.logoStyle) || "bold");
  return [
    $("pStyleBold")?.classList.contains("on") ? "bold" : "",
    $("pStyleItalic")?.classList.contains("on") ? "italic" : "",
    $("pStyleUnder")?.classList.contains("on") ? "underline" : ""
  ].filter(Boolean).join(" ") || "normal";
}

function storeLogoState() {
  const fromForm = Boolean($("pLogoBg") || $("pMark") || $("pLogoImage"));
  const bg = fromForm ? normHexColor($("pLogoBg")?.value, "#3AF1D7") : normHexColor(session && session.logoBg, "#3AF1D7");
  const fg = fromForm ? normHexColor($("pLogoFg")?.value, "#0B0F19") : normHexColor(session && session.logoFg, "#0B0F19");
  const mark = fromForm
    ? (($("pMark")?.value || "M").slice(0, 4) || "M")
    : String((session && session.logoMark) || "M").slice(0, 4);
  const img = (session && session.id && logoClearedIds[session.id])
    ? ""
    : ((session && session.id && readStoredLogo(session.id))
      || (fromForm ? valOf("pLogoImage") : "")
      || String((session && session.logoImage) || ""));
  const style = parseLogoStyle(fromForm ? logoStyleFromToggles() : (session && session.logoStyle));
  return { bg, fg, mark, img, style };
}

function paintStoreLogoBox(box, state) {
  if (!box) return;
  const st = state || storeLogoState();
  const sty = st.style || parseLogoStyle("bold");
  box.style.background = st.bg;
  box.style.color = st.fg;
  box.style.fontWeight = sty.bold ? "900" : "500";
  box.style.fontStyle = sty.italic ? "italic" : "normal";
  box.style.textDecoration = sty.underline ? "underline" : "none";
  box.replaceChildren();
  if (st.img) {
    const pic = document.createElement("img");
    pic.alt = "";
    pic.src = st.img;
    box.appendChild(pic);
  } else {
    box.textContent = st.mark || "M";
  }
}

function paintLogoPreview() {
  paintStoreLogoBox($("logoPreview"));
}

function logoPatchFromForm() {
  const snap = captureProfileForm();
  profileFormSnap = snap;
  return {
    logoMark: snap.pMark,
    logoBg: normHexColor(snap.pLogoBg, "#3AF1D7"),
    logoFg: normHexColor(snap.pLogoFg, "#0B0F19"),
    logoStyle: snap.pLogoStyle || "bold",
    logoImage: (session && session.id && logoClearedIds[session.id])
      ? ""
      : ((session && session.id && readStoredLogo(session.id)) || snap.pLogoImage || "")
  };
}

async function persistProfilePatch(patch, okMsg) {
  if (!session || !patch) return;
  runtime.profiles = runtime.profiles || {};
  if (Object.prototype.hasOwnProperty.call(patch, "logoImage")) {
    writeStoredLogo(session.id, patch.logoImage || "");
  }
  const next = Object.assign({}, profileOf(session.id), patch, {
    updatedAt: new Date().toISOString(),
    logoImage: logoClearedIds[session.id] ? "" : readStoredLogo(session.id)
  });
  runtime.profiles[session.id] = next;
  Object.assign(session, next);
  await persist(false, { pinBranch: true });
  Object.assign(session, next, { logoImage: readStoredLogo(session.id) });
  storeSession();
  paintLogoPreview();
  if (okMsg && $("profMsg")) {
    $("profMsg").className = "ok";
    $("profMsg").textContent = okMsg;
  }
}

function resetLocButtons() {
  const take = $("btnUseMyLoc");
  if (take) {
    take.disabled = false;
    take.textContent = "📍 Konumumu Al";
  }
  const refresh = $("btnRefreshLoc");
  if (refresh) refresh.disabled = false;
}

function captureProfileForm() {
  return {
    pBranch: valOf("pBranch").trim(),
    pTitle: valOf("pTitle").trim(),
    pEmail: valOf("pEmail").trim(),
    pPass: valOf("pPass"),
    pPhone: valOf("pPhone").trim(),
    pTaxOffice: valOf("pTaxOffice").trim(),
    pTax: valOf("pTax").replace(/\D/g, "").trim(),
    pIban: ibanForSave(valOf("pIban")),
    pAddr: valOf("pAddr").trim(),
    pCuisine: valOf("pCuisine").trim(),
    pHours: valOf("pHours").trim(),
    pMark: valOf("pMark").trim(),
    pLogoBg: valOf("pLogoBg").trim(),
    pLogoFg: valOf("pLogoFg").trim(),
    pLogoStyle: logoStyleFromToggles(),
    pLogoImage: valOf("pLogoImage").trim(),
    pLat: parseFloat(valOf("pLat")),
    pLng: parseFloat(valOf("pLng")),
    pKeepAwake: $("pKeepAwake") ? Boolean($("pKeepAwake").checked) : desiredKeepAwake()
  };
}

function resolveSavedBranchName(snap) {
  const stored = storedBranchName();
  const officialStored = String(
    (runtime.profiles && session && runtime.profiles[session.id] && runtime.profiles[session.id].officialTitle) ||
    (session && session.officialTitle) ||
    ""
  ).trim();
  const email = String((snap && snap.pEmail) || (session && session.email) || "").trim();
  const local = emailLocalPart(email).toLowerCase();
  const branch = String((snap && snap.pBranch) || "").trim();
  const title = String((snap && snap.pTitle) || "").trim();
  const locked = String(typedBranchLock || "").trim();
  if (locked && locked.toLowerCase() !== local) return locked;
  if (branch) return branch;
  if (locked) return locked;
  if (title && title !== officialStored) return title;
  if (title && title.toLowerCase() !== local) return title;
  return branch || title || stored;
}

function stampPinnedBranch() {
  if (!lastSavedBranch || !lastSavedBranch.id || !lastSavedBranch.branchTitle) {
    if (session && session.id) {
      const rec = readStoredPin(session.id);
      if (rec) lastSavedBranch = rec;
    }
  }
  if (!lastSavedBranch || !lastSavedBranch.id || !lastSavedBranch.branchTitle) return;
  const id = lastSavedBranch.id;
  const name = lastSavedBranch.branchTitle;
  runtime.profiles = runtime.profiles || {};
  runtime.profiles[id] = Object.assign({}, runtime.profiles[id] || {}, {
    branchTitle: name,
    brandName: name,
    updatedAt: lastSavedBranch.at || new Date().toISOString()
  });
  if (session && session.id === id) {
    session.branchTitle = name;
    session.brandName = name;
  }
}

document.addEventListener("input", (e) => {
  if (!e.target) return;
  if (e.target.id === "pBranch") {
    const v = String(e.target.value || "").trim();
    if (v) typedBranchLock = v;
    profileFormSnap = captureProfileForm();
  }
  if (e.target.id === "pTitle") {
    profileFormSnap = captureProfileForm();
  }
}, true);

document.addEventListener("pointerdown", (e) => {
  const btn = e.target && e.target.closest && e.target.closest("#saveProf");
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  capturePBranchFirst();
  saveProfile();
}, true);

document.addEventListener("mousedown", (e) => {
  const btn = e.target && e.target.closest && e.target.closest("#saveProf");
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  capturePBranchFirst();
  if (!window.PointerEvent) saveProfile();
}, true);

function pinLastSavedBranch(id, merged) {
  if (!merged || typeof merged !== "object") return merged;
  const rec = (lastSavedBranch && lastSavedBranch.id === id && lastSavedBranch.branchTitle)
    ? lastSavedBranch
    : readStoredPin(id);
  if (rec && rec.branchTitle) {
    merged.branchTitle = rec.branchTitle;
    merged.brandName = rec.branchTitle;
  }
  return merged;
}

function mergeProfilesSafe(target = {}, incoming = {}) {
  const out = { ...target };
  Object.entries(incoming || {}).forEach(([id, prof]) => {
    if (!prof || typeof prof !== "object") return;
    const cur = out[id] || {};
    const curTs = profileUpdatedAtMs(cur);
    const incTs = profileUpdatedAtMs(prof);
    const merged = incTs >= curTs ? { ...cur, ...prof } : { ...prof, ...cur };
    if (cur.password && !merged.password) merged.password = cur.password;
    if (cur.email && !merged.email) merged.email = cur.email;
    const keepImg = (s) => String(s || "").slice(0, 10) === "data:image";
    if (logoClearedIds[id]) merged.logoImage = "";
    else if (keepImg(prof.logoImage)) merged.logoImage = prof.logoImage;
    else if (keepImg(cur.logoImage)) merged.logoImage = cur.logoImage;
    else if (keepImg(readStoredLogo(id))) merged.logoImage = readStoredLogo(id);
    if (curTs > incTs && cur.branchTitle) merged.branchTitle = cur.branchTitle;
    else if (incTs > curTs && prof.branchTitle) merged.branchTitle = prof.branchTitle;
    else if (cur.branchTitle && !merged.branchTitle) merged.branchTitle = cur.branchTitle;
    out[id] = pinLastSavedBranch(id, merged);
  });
  return out;
}

function syncSessionFromProfile(id) {
  if (!session || !id || session.id !== id) return;
  const prof = (runtime.profiles || {})[id];
  if (!prof) return;
  const keep = {
    id: session.id,
    role: session.role,
    staffRole: session.staffRole,
    superAdmin: session.superAdmin,
    authToken: session.authToken || prof.password || session.password
  };
  Object.assign(session, prof, keep);
  const img = readStoredLogo(id);
  if (img) {
    session.logoImage = img;
    if (runtime.profiles[id]) runtime.profiles[id].logoImage = img;
  }
  stampPinnedBranch();
}

function supabaseHeaders(prefer) {
  const h = {
    "Content-Type": "application/json",
    apikey: SUPABASE_ACTIVE_KEY,
    Authorization: `Bearer ${SUPABASE_ACTIVE_KEY}`
  };
  if (prefer) h.Prefer = prefer;
  return h;
}

function mergeMenusSafe(base, incoming) {
  const out = { ...(base || {}) };
  Object.entries(incoming || {}).forEach(([id, dishes]) => {
    if (Array.isArray(dishes) && dishes.length) out[id] = dishes;
  });
  return out;
}

function menusForPersist() {
  const merged = mergeMenusSafe({}, runtime.menus);
  if (session && session.id) {
    const live = menuOf(session);
    if (live.length) {
      merged[session.id] = live;
      runtime.menus = runtime.menus || {};
      runtime.menus[session.id] = live;
    }
  }
  return merged;
}

function applyStateRecord(key, payload) {
  if (!key || !payload) return false;
  if (String(key).startsWith("logo:")) {
    const id = String(key).slice(5);
    const img = payload && payload.logoImage;
    if (id && String(img || "").slice(0, 10) === "data:image") {
      writeStoredLogo(id, img);
      return true;
    }
    return false;
  }
  if (key === "profiles") {
    runtime.profiles = mergeProfilesSafe(runtime.profiles, payload);
    if (session && session.id) syncSessionFromProfile(session.id);
    return true;
  }
  if (String(key).startsWith("account:") && payload.id) {
    runtime.profiles = mergeProfilesSafe(runtime.profiles, { [payload.id]: payload });
    syncSessionFromProfile(payload.id);
    return true;
  }
  if (["menus", "menuExtras"].includes(key)) {
    runtime[key] = mergeMenusSafe(runtime[key], payload);
    return true;
  }
  if (key === "campaigns" && Array.isArray(payload) && payload.length) {
    runtime.campaigns = payload;
    return true;
  }
  if (key === "supportTickets" && Array.isArray(payload)) {
    runtime.supportTickets = payload;
    return true;
  }
  return false;
}

function isSystemStateOrderRow(o) {
  if (!o) return false;
  const id = String(o.id || "");
  return id.startsWith("__state_") || o.source === "system_state" || o.restaurant_id === "__system__";
}

async function fetchDirectSupabaseState() {
  try {
    let stateRows = null;
    let ordRows = [];
    let trRows = [];

    const restFetch = fetch(`${SUPABASE_URL}/rest/v1/restaurant_state?select=key,payload`, {
      headers: supabaseHeaders(),
      cache: "no-store"
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

    const ordFetch = fetch(`${SUPABASE_URL}/rest/v1/orders?select=*&limit=250`, {
      headers: supabaseHeaders(),
      cache: "no-store"
    }).then((r) => (r.ok ? r.json() : [])).catch(() => []);

    const trFetch = fetch(`${SUPABASE_URL}/rest/v1/live_tracking?select=*`, {
      headers: supabaseHeaders(),
      cache: "no-store"
    }).then((r) => (r.ok ? r.json() : [])).catch(() => []);

    const timeout = new Promise((resolve) => setTimeout(() => resolve([null, [], []]), 7000));
    [stateRows, ordRows, trRows] = await Promise.race([
      Promise.all([restFetch, ordFetch, trFetch]),
      timeout
    ]);

    let gotState = false;
    (stateRows || []).forEach((item) => {
      if (item && applyStateRecord(item.key, item.payload)) gotState = true;
    });

    const safeTr = Array.isArray(trRows) ? trRows : [];
    const rawOrd = Array.isArray(ordRows) ? ordRows : [];
    const safeOrd = [];
    rawOrd.forEach((o) => {
      if (isSystemStateOrderRow(o)) {
        const key = String(o.id || "").replace(/^__state_/, "");
        try {
          const parsedPayload = typeof o.items === "string" ? JSON.parse(o.items) : o.items;
          if (applyStateRecord(key, parsedPayload)) gotState = true;
        } catch { /* ignore */ }
      } else {
        safeOrd.push(o);
      }
    });

    const trById = {};
    safeTr.forEach((tr) => {
      const key = tr && (tr.order_id || tr.id);
      if (key) trById[String(key)] = tr;
    });
    const existingById = {};
    (runtime.orders || []).forEach((row) => {
      if (row && row.id) existingById[String(row.id)] = row;
    });
    const merged = [];
    const seenIds = new Set();
    safeOrd.forEach((o) => {
      const key = String(o.id);
      seenIds.add(key);
      merged.push(mapSupabaseOrderRow(o, trById[key] || {}, existingById[key] || {}));
    });
    safeTr.forEach((tr) => {
      const key = String(tr.order_id || tr.id || "sim-live-1");
      if (!seenIds.has(key) && !String(key).startsWith("__state_")) {
        seenIds.add(key);
        merged.push(mapSupabaseOrderRow({}, tr, existingById[key] || {}));
      }
    });
    if (merged.length > 0) {
      const prevIds = new Set((runtime.orders || []).map((o) => String(o.id)));
      const existing = (runtime.orders || []).filter((o) => !seenIds.has(String(o.id)) && !isSystemStateOrderRow(o));
      runtime.orders = filterActiveBoardOrders([...merged, ...existing]);
      if (session) {
        merged.forEach((o) => {
          if (!prevIds.has(String(o.id))) ticketPing(o);
        });
      }
    }
    if (gotState) {
      hydrateLogosFromStorage();
      try {
        const slim = { ...runtime, profiles: stripLogoImages(runtime.profiles) };
        localStorage.setItem("konumum.web.runtime", JSON.stringify(slim));
      } catch { /* quota */ }
    }
    return gotState || merged.length > 0;
  } catch {
    return false;
  }
}

async function syncLocalAccountsToCloud() {
  /* Do not persist full localStorage profiles on boot: that rewrote GLRHMZ over a saved Şube adı. */
}

async function boot() {
  if (/(?:[?&]sifirla=1|#sifirla)/.test(location.search + location.hash)) {
    ["konumum.web.runtime", "konumum.web.session", "konumum.web.dismissed", "konumum.web.clearedAt"].forEach((k) => {
      localStorage.removeItem(k);
    });
    history.replaceState({}, "", location.pathname || "/");
  }
  seed = await (await fetch("data/seed.json", { cache: "no-store" })).json();
  try { runtime = await (await fetch("data/runtime.json?t=" + Date.now(), { cache: "no-store" })).json(); } catch { /* local */ }
  const local = localStorage.getItem("konumum.web.runtime");
  if (local) {
    try {
      const parsed = JSON.parse(local);
      runtime.menuExtras = { ...parsed.menuExtras, ...runtime.menuExtras };
      runtime.menus = mergeMenusSafe(runtime.menus, parsed.menus);
      runtime.profiles = mergeProfilesSafe(runtime.profiles, parsed.profiles);
      if (Array.isArray(parsed.orders)) {
        runtime.orders = parsed.orders;
      }
    } catch { /* ignore */ }
  }
  if (boardClearedAt > 0 && (!local || !JSON.parse(local || "{}").orders?.length)) {
    runtime.orders = [];
  }
  runtime.orders = filterActiveBoardOrders(runtime.orders);
  bindStaffChips();
  paintShell();
  paintMute();
  await fetchDirectSupabaseState();
  (runtime.orders || []).forEach((order) => {
    if (order.id) seenTickets.add(order.id);
  });
  stripDemoStores();
  hydrateLogosFromStorage();
  applyAllStoredPins();
  await syncLocalAccountsToCloud();
  const saved = localStorage.getItem("konumum.web.session");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.role === "customer" || !parsed.authToken) {
        localStorage.removeItem("konumum.web.session");
      } else {
        session = findRestaurant(parsed.email, parsed.authToken);
        if (session) {
          session.staffRole = parsed.staffRole || "yonetici";
          enter(false, session);
        } else {
          localStorage.removeItem("konumum.web.session");
        }
      }
    } catch {
      localStorage.removeItem("konumum.web.session");
    }
  }
  bindKdsDeskIcons();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => reg.unregister());
    }).catch(() => {});
  }
  const legalLink = $("openLegal");
  if (legalLink) legalLink.onclick = (event) => {
    event.preventDefault();
    const modal = $("legalModal");
    if (modal) modal.classList.toggle("hidden");
  };
}

function paintShell() {
  document.body.classList.remove("shop");
  document.body.classList.add("desk");
  document.querySelectorAll(".chrome").forEach((el) => el.remove());
}

function findRestaurant(identifier, password) {
  const key = String(identifier || "").trim().toLowerCase();
  const pin = String(password || "").trim();
  if (!key || !pin) return null;
  if (
    (key === "admin@konumumyemek.com" || key === "info@konumumyemek.com" || key === "hamza_guler@hotmail.com") &&
    (pin === "416800" || pin === "4126800")
  ) {
    const first = allRestaurants().find((r) => String(r.email || "").toLowerCase().includes("hamza")) || allRestaurants()[0] || {
      id: "hmzglr-9822",
      bayiKodu: "BY-9822",
      branchTitle: "Konumum Yemek Genel Merkez",
      officialTitle: "Konumum Yemek Platform Yönetimi",
      email: "admin@konumumyemek.com"
    };
    return {
      ...first,
      ...(runtime.profiles?.[first.id] || {}),
      id: first.id,
      email: "admin@konumumyemek.com",
      role: "restaurant",
      staffRole: "yonetici",
      superAdmin: true
    };
  }
  const r = allRestaurants().find((row) => {
    const emailMatch = String(row.email || "").toLowerCase() === key;
    const codeMatch = String(row.bayiKodu || "").toLowerCase() === key;
    const effectivePass = String((runtime.profiles?.[row.id]?.password) || row.password || "").trim();
    return (emailMatch || codeMatch) && effectivePass === pin;
  });
  if (r) return { ...r, ...(runtime.profiles[r.id] || {}), id: r.id, role: "restaurant" };
  return null;
}

function findRestaurantByEmail(identifier) {
  const key = String(identifier || "").trim().toLowerCase();
  if (!key) return null;
  const r = allRestaurants().find((row) =>
    String(row.email || "").toLowerCase() === key || String(row.bayiKodu || "").toLowerCase() === key
  );
  if (r) return { ...r, ...(runtime.profiles[r.id] || {}), id: r.id, role: "restaurant" };
  return null;
}

function formatTrIban(raw) {
  let clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean && !clean.startsWith("TR")) {
    clean = "TR" + clean.replace(/^[A-Z]+/, "");
  }
  if (clean.startsWith("TR")) {
    clean = "TR" + clean.slice(2).replace(/\D/g, "");
  }
  clean = clean.slice(0, 26);
  return clean.replace(/(.{4})/g, "$1 ").trim();
}

function isValidTrIban(raw) {
  const clean = String(raw || "").toUpperCase().replace(/\s+/g, "");
  return /^TR\d{24}$/.test(clean);
}

function isValidTaxOrTckn(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11;
}

function ibanForSave(raw) {
  const formatted = formatTrIban(raw || "");
  const compact = formatted.replace(/\s+/g, "");
  if (!compact || compact === "TR") return "";
  return formatted;
}

function flashSaveOk(msg) {
  const old = $("saveFlash");
  if (old) old.remove();
  const el = document.createElement("div");
  el.id = "saveFlash";
  el.textContent = msg;
  el.style.cssText = "position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:90;padding:12px 18px;border-radius:14px;background:#38F27A;color:#0B0F19;font-weight:800;box-shadow:0 10px 28px rgba(0,0,0,.4)";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

function resetRegisterForm() {
  ["regBranchTitle", "regOfficialTitle", "regTaxOffice", "regTaxNumber", "regIban", "regEmail", "regPhone", "regPassword", "regPassword2", "regCuisine", "regAddress"].forEach((id) => {
    const el = $(id);
    if (el) el.value = "";
  });
  if ($("regHours")) $("regHours").value = "09:00-23:00";
  if ($("regKvkkOk")) $("regKvkkOk").checked = false;
  if ($("regMerchantContractOk")) $("regMerchantContractOk").checked = true;
  if ($("regFoodSafetyOk")) $("regFoodSafetyOk").checked = true;
  if ($("regErr")) $("regErr").textContent = "";
  if ($("regOk")) $("regOk").textContent = "";
}

function resetAuthForms() {
  resetRegisterForm();
  if ($("email")) $("email").value = "";
  if ($("password")) $("password").value = "";
  if ($("err")) $("err").textContent = "";
  const modeLoginBtn = $("modeLoginBtn");
  const modeRegisterBtn = $("modeRegisterBtn");
  const loginFormPane = $("loginFormPane");
  const registerFormPane = $("registerFormPane");
  if (modeLoginBtn && modeRegisterBtn && loginFormPane && registerFormPane) {
    modeLoginBtn.classList.add("on");
    modeRegisterBtn.classList.remove("on");
    loginFormPane.classList.remove("hidden");
    registerFormPane.classList.add("hidden");
  }
}

function bindStaffChips() {
  [...document.querySelectorAll("#staffRoles [data-staff]")].forEach((btn) => {
    btn.onclick = () => {
      staffPick = btn.dataset.staff;
      [...document.querySelectorAll("#staffRoles [data-staff]")].forEach((el) => {
        el.classList.toggle("on", el === btn);
      });
    };
  });
  const modeLoginBtn = $("modeLoginBtn");
  const modeRegisterBtn = $("modeRegisterBtn");
  const loginFormPane = $("loginFormPane");
  const registerFormPane = $("registerFormPane");
  if (modeLoginBtn && modeRegisterBtn && loginFormPane && registerFormPane) {
    modeLoginBtn.onclick = () => {
      modeLoginBtn.classList.add("on");
      modeRegisterBtn.classList.remove("on");
      loginFormPane.classList.remove("hidden");
      registerFormPane.classList.add("hidden");
      if ($("err")) $("err").textContent = "";
    };
    modeRegisterBtn.onclick = () => {
      resetRegisterForm();
      modeRegisterBtn.classList.add("on");
      modeLoginBtn.classList.remove("on");
      registerFormPane.classList.remove("hidden");
      loginFormPane.classList.add("hidden");
    };
  }
  const regBtn = $("registerBtn");
  if (regBtn) regBtn.onclick = tryRegister;
  if ($("regIban")) {
    $("regIban").oninput = (e) => {
      e.target.value = formatTrIban(e.target.value);
    };
  }
  if ($("regTaxNumber")) {
    $("regTaxNumber").oninput = (e) => {
      e.target.value = String(e.target.value || "").replace(/\D/g, "").slice(0, 11);
    };
  }
  const openSupportBtn = $("openSupportBtn");
  const supportModal = $("supportModal");
  if (openSupportBtn && supportModal) {
    openSupportBtn.onclick = () => {
      supportModal.classList.toggle("hidden");
    };
  }
  const sendSupportBtn = $("sendSupportBtn");
  if (sendSupportBtn) {
    sendSupportBtn.onclick = submitSupportTicket;
  }
}

async function submitSupportTicket() {
  const errEl = $("supErr");
  const okEl = $("supOk");
  if (errEl) errEl.textContent = "";
  if (okEl) okEl.textContent = "";
  const name = String($("supName")?.value || "").trim();
  const contact = String($("supContact")?.value || "").trim();
  const msg = String($("supMsg")?.value || "").trim();
  if (!name || !contact || !msg) {
    if (errEl) errEl.textContent = "Lütfen adınızı/işletmenizi, iletişim bilginizi ve mesajınızı yazın.";
    return;
  }
  await fetchDirectSupabaseState();
  runtime.supportTickets = Array.isArray(runtime.supportTickets) ? runtime.supportTickets : [];
  runtime.supportTickets.unshift({
    id: "SUP-" + Date.now(),
    name,
    contact,
    message: msg,
    status: "bekliyor",
    createdAt: new Date().toISOString()
  });
  await persist();
  if ($("supName")) $("supName").value = "";
  if ($("supContact")) $("supContact").value = "";
  if ($("supMsg")) $("supMsg").value = "";
  if (okEl) okEl.textContent = "Talebiniz Konumum Genel Merkez'e ve info@konumumyemek.com sistemine iletildi. En kısa sürede dönüş yapılacaktır.";
}

function switchBranch(id, persistSession = true) {
  const row = restaurantById(id);
  if (!row || !session) return;
  const staffRole = session.staffRole || "yonetici";
  const keepSuper = Boolean(session.superAdmin || isSuperAdmin());
  session = { ...row, ...(runtime.profiles[row.id] || {}), id: row.id, role: "restaurant", staffRole, authToken: row.password, superAdmin: keepSuper };
  if (persistSession) storeSession();
  updateHeaderWho();
}

function updateHeaderWho() {
  if (!session || !$("who")) return;
  const roleLabel = STAFF_TITLE[session.staffRole || "yonetici"] || session.staffRole;
  const st = storeOpenState(session.id);
  const statusBadge = st.effectiveOpen
    ? `<span style="color:#38F27A;font-weight:800">● AÇIK (${esc(st.hours)})</span>`
    : `<span style="color:#FF4272;font-weight:800">● KAPALI (${st.open ? `Mesai Dışı · ${esc(st.hours)}` : `Manuel Kapalı · ${esc(st.hours)}`})</span>`;
  const whoName = displayStoreName();
  $("who").innerHTML = `${esc(whoName)} · ${esc(roleLabel)} · ${statusBadge}`;
}

$("login").onclick = tryLogin;
$("password").addEventListener("keydown", (event) => {
  if (event.key === "Enter") tryLogin();
});

async function tryLogin() {
  if (!$("kvkkOk")?.checked) {
    $("err").textContent = "Devam için KVKK ve işletme veri işleme onayı gerekli";
    return;
  }
  const emailVal = String($("email").value || "").trim();
  const passVal = String($("password").value || "").trim();
  if (!emailVal || !passVal) {
    $("err").textContent = "Lütfen kurumsal e-posta/bayi kodu ve şifrenizi eksiksiz girin.";
    return;
  }
  $("err").textContent = "";
  let user = findRestaurant(emailVal, passVal);
  if (!user) {
    try {
      const acctOrderKey = "__state_account:" + emailVal.toLowerCase();
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(acctOrderKey)}&select=id,items`,
        { headers: supabaseHeaders(), cache: "no-store" }
      );
      if (res.ok) {
        const rows = await res.json();
        (rows || []).forEach((item) => {
          if (item && item.items) {
            try {
              const parsed = JSON.parse(item.items);
              if (parsed && parsed.id) {
                runtime.profiles = mergeProfilesSafe(runtime.profiles, { [parsed.id]: parsed });
              }
            } catch { /* ignore */ }
          }
        });
      }
    } catch { /* fallback */ }
    await fetchDirectSupabaseState();
    user = findRestaurant(emailVal, passVal);
  }
  if (!user) {
    $("err").textContent = "Restoran e-posta/bayi kodu veya şifre hatalı.";
    return;
  }
  await persist();
  user.staffRole = staffPick;
  user.authToken = passVal;
  enter(true, user);
}

async function tryRegister() {
  const errEl = $("regErr");
  const okEl = $("regOk");
  if (errEl) errEl.textContent = "";
  if (okEl) okEl.textContent = "";

  if (!$("regKvkkOk")?.checked || !$("regMerchantContractOk")?.checked || !$("regFoodSafetyOk")?.checked) {
    if (errEl) errEl.textContent = "Devam için KVKK Aydınlatma, Üye İşyeri & IBAN Hakediş Sözleşmesi ve Gıda Güvenliği beyanlarının tamamını onaylamanız zorunludur.";
    return;
  }
  const branchTitle = String($("regBranchTitle")?.value || "").trim();
  const officialTitle = String($("regOfficialTitle")?.value || "").trim() || branchTitle;
  const taxOffice = String($("regTaxOffice")?.value || "").trim();
  const taxNumber = String($("regTaxNumber")?.value || "").replace(/\D/g, "").trim();
  const rawIban = String($("regIban")?.value || "").trim();
  const iban = rawIban ? formatTrIban(rawIban) : "";
  const email = String($("regEmail")?.value || "").trim().toLowerCase();
  const phone = String($("regPhone")?.value || "").trim();
  const password = String($("regPassword")?.value || "").trim();
  const password2 = String($("regPassword2")?.value || "").trim();
  const cuisine = String($("regCuisine")?.value || "").trim() || "Restoran & Mutfak";
  const hours = String($("regHours")?.value || "").trim() || "09:00-23:00";
  const address = String($("regAddress")?.value || "").trim();

  if (!branchTitle || !email || !password) {
    if (errEl) errEl.textContent = "Lütfen en azından Restoran / Şube Adı, Kurumsal E-posta ve Şifre alanlarını doldurun (diğer bilgileri üyelik sonrasında Restoran Profili sekmesinden tamamlayabilirsiniz).";
    return;
  }
  if (taxNumber && !isValidTaxOrTckn(taxNumber)) {
    if (errEl) errEl.textContent = "Vergi Kimlik No (10 hane) veya TCKN (11 hane) eksik/hatalı görünüyor. Şimdi boş bırakıp daha sonra Restoran Profili sekmesinden tamamlayabilirsiniz.";
    return;
  }
  if (iban && iban !== "TR" && !isValidTrIban(iban)) {
    if (errEl) errEl.textContent = "Girilen IBAN 26 haneli TR formatında değil. Şimdi boş bırakıp daha sonra Restoran Profili sekmesinden tamamlayabilirsiniz.";
    return;
  }
  if (password.length < 4) {
    if (errEl) errEl.textContent = "Şifreniz en az 4 karakter olmalıdır.";
    return;
  }
  if (password2 && password !== password2) {
    if (errEl) errEl.textContent = "Girdiğiniz şifreler birbiriyle eşleşmiyor.";
    return;
  }

  await fetchDirectSupabaseState();
  const existing = findRestaurantByEmail(email);

  const slug = branchTitle
    .toLowerCase()
    .replace(/[^a-z0-9ğüşıöç]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 18) || "isletme";
  const randCode = Math.floor(1000 + Math.random() * 9000);
  const id = (existing && existing.id) ? existing.id : `${slug}-${randCode}`;
  const bayiKodu = (existing && existing.bayiKodu) ? existing.bayiKodu : `BY-${randCode}`;
  const logoMark = branchTitle.slice(0, 2).toUpperCase();

  let regLat = Number((existing && existing.latitude) || 41.3320);
  let regLng = Number((existing && existing.longitude) || 36.2730);
  if (navigator.geolocation && (!existing || !existing.latitude)) {
    try {
      const pos = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
          enableHighAccuracy: true,
          timeout: 3500
        });
      });
      if (pos && pos.coords) {
        regLat = Number(pos.coords.latitude.toFixed(6));
        regLng = Number(pos.coords.longitude.toFixed(6));
      }
    } catch { /* fallback default */ }
  }

  const newProfile = {
    ...(existing || {}),
    id,
    bayiKodu,
    officialTitle,
    branchTitle,
    email,
    password,
    phone,
    taxOffice,
    taxNumber,
    iban,
    address,
    cuisine,
    hours,
    open: true,
    busy: "low",
    logoMark,
    logoBg: (existing && existing.logoBg) || "#3AF1D7",
    logoFg: (existing && existing.logoFg) || "#0B0F19",
    logoStyle: (existing && existing.logoStyle) || "bold",
    logoImage: (existing && existing.logoImage) || "",
    latitude: regLat,
    longitude: regLng,
    kvkkApprovedAt: new Date().toISOString(),
    merchantContractApprovedAt: new Date().toISOString(),
    foodSafetyApprovedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  runtime.profiles = runtime.profiles || {};
  runtime.profiles[id] = newProfile;
  runtime.menus = runtime.menus || {};
  if (!runtime.menus[id] || !runtime.menus[id].length) {
    runtime.menus[id] = [
      {
        id: `${id}-m1`,
        name: `${branchTitle} Özel Menü`,
        price: 220,
        photo: "🍔",
        photoBg: "#1a2433",
        kcal: 540,
        stock: 50,
        category: "Ana yemek",
        allergens: ["Gluten"],
        variations: [
          { id: "std", name: "Standart", priceDelta: 0 },
          { id: "buyuk", name: "Büyük Seçim", priceDelta: 45 }
        ],
        soldOut: false
      },
      {
        id: `${id}-m2`,
        name: "Büyük Boy Patates Kızartması",
        price: 75,
        photo: "🍟",
        photoBg: "#1a2433",
        kcal: 380,
        stock: 60,
        category: "Yan ürün",
        allergens: [],
        variations: [{ id: "std", name: "Standart", priceDelta: 0 }],
        soldOut: false
      },
      {
        id: `${id}-m3`,
        name: "Soğuk İçecek / Ayran",
        price: 45,
        photo: "🥤",
        photoBg: "#1a2433",
        kcal: 120,
        stock: 80,
        category: "İçecek",
        allergens: [],
        variations: [{ id: "std", name: "Standart", priceDelta: 0 }],
        soldOut: false
      }
    ];
  }

  await persist();

  if (okEl) {
    okEl.textContent = `Üyeliğiniz buluta taşındı! Bayi Kodunuz: ${bayiKodu}. Panele yönlendiriliyorsunuz...`;
  }

  const user = findRestaurant(email, password);
  resetRegisterForm();
  if (user) {
    user.staffRole = "yonetici";
    user.authToken = password;
    enter(true, user);
  }
}

function enter(persistSession, user = session) {
  unlockAudio();
  session = user;
  session.role = "restaurant";
  if (session.superAdmin) session.staffRole = "yonetici";
  keepAwake = desiredKeepAwake();
  localStorage.setItem("konumum.web.keepAwake", keepAwake ? "1" : "0");
  if (persistSession) storeSession();
  $("loginCard").classList.add("hidden");
  $("brandMark")?.classList.add("hidden");
  $("partnerHero")?.classList.add("hidden");
  $("companyLegal")?.classList.add("hidden");
  $("siteCopy")?.classList.add("hidden");
  $("app").classList.remove("hidden");
  paintShell();
  applyAllStoredPins();
  pullStoreLogo(session.id).then(() => updateHeaderWho());
  updateHeaderWho();
  connectRealtime();
  showTab(session.superAdmin ? "hq" : (!canKitchen() ? "orders" : "home"));
  applyKeepAwake();
}

function storeSession() {
  if (!session) return;
  localStorage.setItem("konumum.web.session", JSON.stringify({
    email: session.email,
    authToken: session.authToken || session.password || "",
    role: "restaurant",
    staffRole: session.staffRole || "yonetici",
    superAdmin: Boolean(session.superAdmin),
    branchId: session.id,
    deviceId: deviceId()
  }));
}

function doLogout() {
  releaseWakeLock();
  stopTimers();
  session = null;
  localStorage.removeItem("konumum.web.session");
  resetAuthForms();
  $("app").classList.add("hidden");
  $("loginCard").classList.remove("hidden");
  $("brandMark")?.classList.remove("hidden");
  $("partnerHero")?.classList.remove("hidden");
  $("companyLegal")?.classList.remove("hidden");
  $("siteCopy")?.classList.remove("hidden");
  paintShell();
}

function stopTimers() {
  if (poll) clearInterval(poll);
  poll = null;
  if (sbChannel && sbClient) {
    try { sbClient.removeChannel(sbChannel); } catch { /* ignore */ }
    sbChannel = null;
  }
  if (socket) {
    try { socket.close(); } catch { /* ignore */ }
    socket = null;
  }
}

function doorAlarm(order) {
  if (!order || alarmed.has(order.id)) return;
  if (order.status !== "hazir") return;
  if (Number(order.meters) !== 0 && !order.atDoor && !["kapıda", "kapida"].includes(order.status)) return;
  alarmed.add(order.id);
  const banner = $("doorAlarm");
  if (banner) {
    banner.textContent = `🚨 ARAÇ KAPIDA (0 m) · ${order.plate} · Paketi camdan teslim edin`;
    banner.classList.add("on");
    setTimeout(() => banner.classList.remove("on"), 5500);
  }
  playTones([880, 1175, 880], "square", 240);
}

function ticketPing(order) {
  if (!order || !order.id || !session) return;
  if (order.restaurantId !== session.id) return;
  if (["teslim", "iptal"].includes(order.status)) return;
  if (seenTickets.has(order.id)) return;
  seenTickets.add(order.id);
  const banner = $("ticketAlarm");
  if (banner) {
    banner.textContent = `🔔 Yeni araç siparişi · ${order.plate || ""} · ${formatDistanceEta(order.meters)}`;
    banner.classList.add("on");
    setTimeout(() => banner.classList.remove("on"), 4200);
  }
  playTones([523, 659, 784, 1046], "square", 220);
}

const sub500Alarmed = new Set();

function approach500Alarm(order) {
  if (!order || sub500Alarmed.has(order.id)) return;
  if (!session || order.restaurantId !== session.id) return;
  if (["teslim", "iptal"].includes(order.status)) return;
  sub500Alarmed.add(order.id);
  const banner = $("ticketAlarm");
  if (banner) {
    banner.textContent = `🚨 KAPI ÖNÜ YAKLAŞIM (<500 m) · ${order.plate || ""} · ${formatDistanceEta(order.meters)}`;
    banner.classList.add("on");
    setTimeout(() => banner.classList.remove("on"), 4500);
  }
  playTones([740, 987], "sawtooth", 180);
}

function applyCloudEvent(event) {
  if (!event || !event.type) return;
  if (event.type === "snapshot" && event.state) {
    const incoming = event.state;
    const keepProfiles = runtime.profiles;
    runtime = Object.assign(runtime, incoming);
    if (incoming.profiles) {
      runtime.profiles = mergeProfilesSafe(keepProfiles, incoming.profiles);
    }
    stampPinnedBranch();
    runtime.orders = filterActiveBoardOrders(runtime.orders);
    applyKeepAwake();
  }
  if (event.type === "order.upsert" && event.order) {
    dismissedOrderIds.delete(String(event.order.id));
    localStorage.setItem("konumum.web.dismissed", JSON.stringify([...dismissedOrderIds]));
    sanitizeOrderIdentity(event.order);
    if (event.trigger_alarm !== undefined) {
      event.order.trigger_alarm = Boolean(event.trigger_alarm);
    }
    const next = [];
    let found = false;
    (runtime.orders || []).forEach((row) => {
      if (String(row.id) === String(event.order.id)) {
        next.push({
          ...row,
          ...event.order,
          status: pickKitchenStatus(event.order.status, null, row.status),
          createdAt: event.order.createdAt || event.order.created_at || row.createdAt || row.created_at || ""
        });
        found = true;
      } else next.push(row);
    });
    if (!found) next.unshift(event.order);
    runtime.orders = next;
    if (Number(event.order.meters) === 0) doorAlarm(event.order);
    else if (event.trigger_alarm || event.order.trigger_alarm) approach500Alarm(event.order);
    ticketPing(event.order);
  }
  if (event.type === "order.door") doorAlarm(event.order);
  if (event.type === "menus" && event.menus) runtime.menus = event.menus;
  if (event.type === "campaigns" && event.campaigns) runtime.campaigns = event.campaigns;
  if (!session) return;
  updateHeaderWho();
  if (kdsUserEditing()) return;
  if (tab === "home") {
    bindOps();
    renderKds();
    renderLiveList();
    draw();
  }
  if (tab === "orders") renderOrders();
  if (tab === "liveMenu") renderLiveMenu();
  if (tab === "campaigns") renderCampaigns();
  if (tab === "reports") renderReports();
}

function connectRealtime() {
  const el = $("wsStatus");
  if (sbClient && !sbChannel) {
    sbChannel = sbClient
      .channel("konumum-kds-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_tracking" },
        (payload) => {
          const tr = payload.new || payload.old || {};
          const rowId = String(tr.order_id || tr.id || "sim-live-1");
          const existing = (runtime.orders || []).find((o) => String(o.id) === rowId) || {
            id: rowId,
            restaurant_id: tr.restaurant_id || (session && session.id) || "",
            plate: tr.plate || tr.car_plate || "34 KNM 55",
            order_status: tr.order_status || tr.status || "iletildi"
          };
          const mapped = mapSupabaseOrderRow(existing, tr, existing);
          sub500Alarmed.delete(mapped.id);
          applyCloudEvent({
            type: "order.upsert",
            order: mapped,
            trigger_alarm: mapped.trigger_alarm
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        (payload) => {
          if (payload.eventType === "DELETE" && payload.old?.id) {
            runtime.orders = (runtime.orders || []).filter((o) => o.id !== payload.old.id);
            applyCloudEvent({ type: "snapshot", state: runtime });
            return;
          }
          const ord = payload.new || {};
          if (!ord.id) return;
          if (isSystemStateOrderRow(ord)) {
            const key = String(ord.id).replace(/^__state_/, "");
            try {
              const parsed = typeof ord.items === "string" ? JSON.parse(ord.items) : ord.items;
              if (applyStateRecord(key, parsed)) {
                localStorage.setItem("konumum.web.runtime", JSON.stringify(runtime));
                applyCloudEvent({ type: "snapshot", state: runtime });
              }
            } catch { /* ignore */ }
            return;
          }
          const existing = (runtime.orders || []).find((o) => String(o.id) === String(ord.id)) || {};
          const mapped = mapSupabaseOrderRow(ord, {
            latitude: existing.latitude,
            longitude: existing.longitude,
            distance_meters: existing.meters ?? START_M,
            eta_seconds: existing.eta_seconds,
            trigger_alarm: existing.trigger_alarm,
            at_door: ord.at_door ?? existing.atDoor
          }, existing);
          applyCloudEvent({
            type: "order.upsert",
            order: mapped,
            trigger_alarm: mapped.trigger_alarm
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "restaurant_state" },
        (payload) => {
          const row = payload.new || {};
          if (row.key && ["menus", "menuExtras", "profiles", "campaigns"].includes(row.key) && row.payload) {
            if (row.key === "profiles") {
              applyStateRecord("profiles", row.payload);
            } else if (row.key === "menus" || row.key === "menuExtras") {
              applyStateRecord(row.key, row.payload);
            } else {
              runtime[row.key] = row.payload;
            }
            applyCloudEvent({ type: "snapshot", state: runtime });
          }
        }
      )
      .on("broadcast", { event: "order.upsert" }, (msg) => {
        if (msg && msg.payload) applyCloudEvent(msg.payload);
      })
      .subscribe((status) => {
        if (!el) return;
        if (status === "SUBSCRIBED") {
          el.textContent = "● Canlı Radar & Bulut Aktif";
          el.style.color = "#3AF1D7";
        }
      });
  }
  if (!socket || (socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING)) {
    const isLocalhost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (isLocalhost) {
      try {
        const proto = location.protocol === "https:" ? "wss" : "ws";
        socket = new WebSocket(`${proto}://${location.host}/ws`);
        socket.onmessage = (msg) => {
          try {
            const ev = JSON.parse(msg.data);
            if (ev && ev.order && ev.order.id) sub500Alarmed.delete(ev.order.id);
            applyCloudEvent(ev);
          } catch { /* ignore */ }
        };
        socket.onclose = () => { socket = null; };
      } catch { /* ignore */ }
    }
  }
  if (el) {
    el.textContent = "● Canlı Radar & Bulut Aktif";
    el.style.color = "#3AF1D7";
  }
  if (poll) clearInterval(poll);
  poll = setInterval(syncState, 2000);
}

async function syncState() {
  const ok = await fetchDirectSupabaseState();
  if (!ok) {
    const local = localStorage.getItem("konumum.web.runtime");
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed.orders)) runtime.orders = filterActiveBoardOrders(parsed.orders);
        runtime.menuExtras = { ...runtime.menuExtras, ...parsed.menuExtras };
        runtime.menus = mergeMenusSafe(runtime.menus, parsed.menus);
        runtime.campaigns = parsed.campaigns || runtime.campaigns;
        runtime.profiles = mergeProfilesSafe(runtime.profiles, parsed.profiles);
        if (session && session.id) syncSessionFromProfile(session.id);
      } catch { /* ignore */ }
    } else if (boardClearedAt === 0) {
      try {
        const fileData = await (await fetch("data/runtime.json?t=" + Date.now(), { cache: "no-store" })).json();
        if (fileData && Array.isArray(fileData.orders)) {
          runtime.orders = filterActiveBoardOrders(fileData.orders);
          runtime.menuExtras = { ...runtime.menuExtras, ...fileData.menuExtras };
          runtime.menus = mergeMenusSafe(runtime.menus, fileData.menus);
          runtime.campaigns = fileData.campaigns || runtime.campaigns;
          runtime.profiles = mergeProfilesSafe(runtime.profiles, fileData.profiles);
          if (session && session.id) syncSessionFromProfile(session.id);
        }
      } catch { /* ignore */ }
    }
  }
  runtime.orders = filterActiveBoardOrders(runtime.orders);
  (runtime.orders || []).forEach((order) => {
    if (Number(order.meters) === 0 || order.atDoor) doorAlarm(order);
    else if (Number(order.meters) > 0 && Number(order.meters) < ALARM_THRESHOLD_M) approach500Alarm(order);
    ticketPing(order);
  });
  if (!session) return;
  if (kdsUserEditing()) return;
  if (tab === "home") {
    renderKds();
    renderLiveList();
    draw();
  }
  if (tab === "orders") renderOrders();
  if (tab === "liveMenu") renderLiveMenu();
  if (tab === "hq") renderHq();
}

function renderTabs() {
  const items = [
    canKitchen() ? ["home", "Mutfak & Canlı Takip (KDS)"] : null,
    ["orders", "Gelen Siparişler"],
    canKitchen() ? ["menu", "Menü & Stok"] : null,
    canKitchen() ? ["liveMenu", "Canlı menü"] : null,
    canManage() && !isSuperAdmin() ? ["campaigns", "Kampanyalar"] : null,
    canManage() || canCash() ? ["reports", "Rapor & Hakediş"] : null,
    ["profile", "Restoran Profili"],
    ["legal", "Hukuk & KVKK"],
    isSuperAdmin() ? ["hq", "Yönetim"] : null
  ].filter(Boolean);
  if (!items.some(([id]) => id === tab) && !(tab === "hq" && isSuperAdmin())) {
    tab = canKitchen() ? "home" : "orders";
  }

  $("tabs").innerHTML = items.map(([id, title]) => {
    const ico = id === "home" ? `<span class="ico">🍳</span>` : "";
    const on = id === tab;
    return `<button type="button" data-tab="${id}" class="${on ? "on" : ""}">${ico}${title}</button>`;
  }).join("") + `
    <span class="tabs-end"><button class="logout" id="logout" type="button">Çıkış</button></span>
  `;
  [...$("tabs").querySelectorAll("button[data-tab]")].forEach((btn) => {
    btn.onclick = () => showTab(btn.dataset.tab);
  });
  bindKdsDeskIcons();
  const logoutBtn = $("logout");
  if (logoutBtn) logoutBtn.onclick = doLogout;
  applyKeepAwake();
}

function showTab(id) {
  if (id !== "liveMenu") liveMenuFlash = "";
  tab = id;
  renderTabs();
  const restaurantHome = id === "home";
  $("navPane").classList.toggle("hidden", !restaurantHome);
  ["orders", "menu", "liveMenu", "campaigns", "reports", "profile", "legal", "hq"].forEach((name) => {
    const pane = $(name + "Pane");
    if (pane) pane.classList.toggle("hidden", name !== id);
  });
  if (restaurantHome) {
    renderKds();
    renderLiveList();
    draw();
    bindOps();
  }
  if (id === "orders") renderOrders();
  if (id === "menu") renderMenu();
  if (id === "liveMenu") renderLiveMenu();
  if (id === "campaigns") renderCampaigns();
  if (id === "reports") renderReports();
  if (id === "profile") renderProfile();
  if (id === "legal") renderLegal();
  if (id === "hq") renderHq();
}

function statusRail(status, cancelReason) {
  if (status === "iptal") return `<span class="st bad">İptal Edildi${cancelReason ? " · " + esc(cancelReason) : ""}</span>`;
  return STATUS_STEPS.map((step) => {
    const on = status === step;
    const done = STATUS_STEPS.indexOf(step) < STATUS_STEPS.indexOf(status);
    return `<span class="st ${on ? "on" : done ? "done" : ""}">${STATUS_LABEL[step]}</span>`;
  }).join("");
}

function orderActions(order) {
  const status = order.status;
  const slip = canCash() ? `<button class="go" data-print="${esc(order.id)}">Adisyon Yazdır</button>` : "";
  if (status === "iletildi") {
    return `<div class="act" style="flex-wrap:wrap">
      <button type="button" class="go" data-st="kabul" data-oid="${esc(order.id)}">Mutfağa Al</button>
      <select data-rejsel="${esc(order.id)}" style="background:#0d1322;color:#FF4272;border:1px solid rgba(255,66,114,.55);border-radius:8px;padding:4px 6px;font-size:11px;font-weight:700">
        ${[["Yoğunluk nedeniyle reddedildi", "Red: Yoğunluk"], ["Ürün / malzeme tükendi (86)", "Red: Ürün Tükendi"], ["Şube kapanış saatinde", "Red: Kapanış Saati"]].map(([val, label]) => {
          const on = (rejectReasonById[order.id] || "Yoğunluk nedeniyle reddedildi") === val;
          return `<option value="${esc(val)}"${on ? " selected" : ""}>${esc(label)}</option>`;
        }).join("")}
      </select>
      <button type="button" class="stop" data-st="iptal" data-oid="${esc(order.id)}">Reddet</button>
    </div>`;
  }
  if (status === "kabul") {
    return `<div class="act"><button type="button" class="ok" data-st="hazir" data-oid="${esc(order.id)}">Paket Hazır</button>${slip}</div>`;
  }
  if (status === "hazir") {
    return `<div class="act">${slip}<button type="button" class="ok" data-st="teslim" data-oid="${esc(order.id)}">Camdan Teslim</button></div>`;
  }
  if (status === "teslim") return `<div class="act">${slip}</div>`;
  return "";
}

async function setOrderStatus(id, status, prep, cancelReason) {
  const row = (runtime.orders || []).find((o) => o.id === id);
  if (row) {
    row.status = status;
    row.updatedAt = new Date().toISOString();
    if (prep) row.prepMinutes = Number(prep);
    if (cancelReason) row.cancelReason = cancelReason;
  }
  localStorage.setItem("konumum.web.runtime", JSON.stringify(runtime));
  if (tab === "orders") renderOrders();
  if (tab === "home") {
    renderKds();
    renderLiveList();
    draw();
  }
  const nowIso = new Date().toISOString();
  const patch = {
    order_status: status,
    updated_at: nowIso
  };
  if (prep) patch.prep_minutes = Number(prep);
  if (cancelReason) patch.cancel_reason = cancelReason;
  const enc = encodeURIComponent(id);
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${enc}`, {
      method: "PATCH",
      headers: supabaseHeaders("return=minimal"),
      body: JSON.stringify(patch)
    });
    await fetch(`${SUPABASE_URL}/rest/v1/live_tracking?on_conflict=order_id`, {
      method: "POST",
      headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify({
        order_id: id,
        restaurant_id: (row && row.restaurantId) || (session && session.id) || "",
        plate: (row && row.plate) || "-",
        order_status: status,
        updated_at: nowIso,
        trigger_alarm: false,
        at_door: Boolean(row && row.atDoor)
      })
    });
    await fetch(`${SUPABASE_URL}/rest/v1/live_tracking?order_id=eq.${enc}`, {
      method: "PATCH",
      headers: supabaseHeaders("return=minimal"),
      body: JSON.stringify({ order_status: status, updated_at: nowIso })
    });
  } catch { /* ignore */ }
  if (sbClient) {
    try {
      await sbClient.from("orders").update(patch).eq("id", id);
      await sbClient.from("live_tracking").upsert({
        order_id: id,
        restaurant_id: (row && row.restaurantId) || (session && session.id) || "",
        plate: (row && row.plate) || "-",
        order_status: status,
        updated_at: nowIso,
        trigger_alarm: false
      }, { onConflict: "order_id" });
    } catch { /* ignore */ }
  }
  await persist();
}

function bindOrderActions(root) {
  [...root.querySelectorAll("[data-rejsel]")].forEach((sel) => {
    sel.onchange = () => {
      const id = sel.getAttribute("data-rejsel");
      if (id) rejectReasonById[id] = sel.value;
    };
  });
  [...root.querySelectorAll("[data-st]")].forEach((btn) => {
    btn.onclick = () => {
      const oid = btn.dataset.oid;
      const st = btn.dataset.st;
      let reason = "";
      if (st === "iptal") {
        const sel = [...root.querySelectorAll("[data-rejsel]")].find(
          (el) => el.getAttribute("data-rejsel") === oid
        );
        reason = (sel && sel.value) || rejectReasonById[oid] || "Yoğunluk nedeniyle reddedildi";
      }
      btn.disabled = true;
      setOrderStatus(oid, st, btn.dataset.prep, reason);
    };
  });
  [...root.querySelectorAll("[data-print]")].forEach((btn) => {
    btn.onclick = () => printSlip(btn.dataset.print);
  });
}

function driveNote(order) {
  if (["teslim", "iptal"].includes(order.status)) return "";
  const near = order.atDoor || Number(order.meters) <= 25;
  if (!near) return "";
  if (order.status === "hazir") {
    return "<div class='note' style='color:#FF4272;font-weight:800;margin-top:4px'>🚨 KAPIDA · Camdan teslim</div>";
  }
  return "<div class='note' style='color:#3AF1D7;font-weight:800;margin-top:4px'>📍 Araç restoranda · Mutfak henüz almadı</div>";
}

function ticketCard(order, isNew) {
  const p = proximity(order.meters);
  const open = !["teslim", "iptal"].includes(order.status);
  const kitchenReady = order.status === "hazir";
  const near = Number(order.meters) <= 25 || order.atDoor;
  const atDoor = kitchenReady && near;
  const col = atDoor ? "#FF4272" : p.color;
  return `<div class="ticket ${isNew ? "new" : ""}" style="${atDoor && open ? "border-color:#FF4272;box-shadow:0 0 16px rgba(255,66,114,.3)" : ""}">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
      <div class="plate" style="background:${open ? col : "#3AF1D7"}">${esc(order.plate)}</div>
      <span class="tag" style="cursor:default">₺${Number(order.total || 0)}</span>
    </div>
    <div class="note" style="margin-top:8px;font-weight:700;color:#fff">${esc(order.driverName || order.customer)}</div>
    ${orderTimeMeta(order).html}
    <div class="note" style="margin-top:2px">${esc(order.items)}</div>
    <div class="note" style="font-size:11px;margin-top:4px;opacity:.75">${esc(order.payment || "Kart")}</div>
    ${open ? `<div class="note" style="color:${col};font-weight:800;font-size:13px;margin-top:6px">📍 ${esc(formatDistanceEta(order.meters))}</div>` : ""}
    ${driveNote(order)}
    ${orderActions(order)}
  </div>`;
}

function ensureKdsTitleLegend() {
  const head = document.querySelector(".kds-head");
  if (!head) return;
  const h2 = head.querySelector("h2");
  if (!h2) return;
  const store = displayStoreName();
  h2.textContent = store ? `Mutfak · ${store}` : "Mutfak · Canlı Bilet Tahtası (KDS)";
  let row = head.querySelector(".kds-title-row");
  if (!row) {
    row = document.createElement("div");
    row.className = "kds-title-row";
    const wrap = h2.parentElement;
    if (wrap && wrap !== head) {
      wrap.parentNode.insertBefore(row, wrap);
    } else {
      head.insertBefore(row, head.firstChild);
    }
    row.appendChild(h2);
    if (wrap && wrap !== head && wrap !== row && !wrap.childElementCount) wrap.remove();
  } else if (h2.parentElement !== row) {
    row.insertBefore(h2, row.firstChild);
  }
  let legend = row.querySelector(":scope > .legend");
  if (!legend) {
    legend = document.createElement("p");
    legend.className = "legend note";
    row.appendChild(legend);
  }
  head.querySelectorAll(".legend").forEach((el) => {
    if (el !== legend) el.remove();
  });
  legend.innerHTML =
    '<span class="g">● Yeni Sipariş (≥1000 m)</span>' +
    '<span class="y">● Orta Mesafe (500–1000 m)</span>' +
    '<span class="r">● Kapı Önü (&lt;500 m · 0 m Sesli Alarm + Camdan Teslim)</span>';
}

function renderKds() {
  ensureKdsTitleLegend();
  const board = $("kdsBoard");
  if (!board) return;
  if (kdsUserEditing()) return;
  captureRejectReasons(board);
  const rows = (runtime.orders || []).filter((o) => o.restaurantId === session.id);
  const newCount = rows.filter((o) => o.status === "iletildi").length;
  const prepCount = rows.filter((o) => o.status === "kabul").length;
  const doorCount = rows.filter((o) => o.status === "hazir" && (Number(o.meters) <= 25 || o.atDoor)).length;
  const doneCount = rows.filter((o) => o.status === "teslim").length;

  const summary = $("kdsSummary");
  if (summary) {
    summary.innerHTML = `
      <div class="metric"><span class="note">Yeni Sipariş</span><b style="color:#3AF1D7">${newCount}</b></div>
      <div class="metric"><span class="note">Hazırlanıyor</span><b style="color:#FFD129">${prepCount}</b></div>
      <div class="metric"><span class="note">Kapıda Bekleyen (0 m)</span><b style="color:#FF4272">${doorCount}</b></div>
      <div class="metric"><span class="note">Teslim Edilen</span><b style="color:#38F27A">${doneCount}</b></div>
    `;
  }

  const col = (key, title, match) => {
    const items = rows.filter(match).sort((a, b) => orderPlacedMs(a) - orderPlacedMs(b));
    return `<div class="kds-col"><h3>${title} · ${items.length}</h3>${items.map((o) => ticketCard(o, o.status === "iletildi")).join("") || "<p class='note'>Boş</p>"}</div>`;
  };
  board.innerHTML =
    col("yeni", "Yeni", (o) => o.status === "iletildi") +
    col("prep", "Hazırlanıyor", (o) => o.status === "kabul") +
    col("thru", "Hazır", (o) => o.status === "hazir") +
    col("done", "Teslim Edildi", (o) => o.status === "teslim");
  bindOrderActions(board);
  applyRejectReasons(board);
}

function bindOps() {
  if (!session) return;
  const p = profileOf(session.id);
  const pick = $("branchPick");
  if (pick) {
    pick.classList.add("hidden");
    pick.innerHTML = "";
  }
  const busyBtn = $("busyToggle");
  if (busyBtn) {
    const busy = p.busy || "mid";
    busyBtn.textContent = "Yoğunluk · " + BUSY_LABEL[busy];
    busyBtn.onclick = async () => {
      const next = BUSY_CYCLE[(BUSY_CYCLE.indexOf(busy) + 1) % BUSY_CYCLE.length];
      runtime.profiles[session.id] = Object.assign({}, profileOf(session.id), { busy: next });
      await persist();
      bindOps();
    };
  }
  const clearDoneBtn = $("clearCompletedBtn");
  if (clearDoneBtn) {
    clearDoneBtn.onclick = () => clearOrders("completed");
  }
  const clearAllBtn = $("clearBoardBtn");
  if (clearAllBtn) {
    clearAllBtn.onclick = () => clearOrders("all");
  }
}

async function clearOrders(mode = "completed") {
  if (!session) return;
  if (mode === "all") {
    (runtime.orders || []).forEach((o) => {
      if (o.restaurantId === session.id && o.id) dismissedOrderIds.add(String(o.id));
    });
    runtime.orders = (runtime.orders || []).filter((o) => o.restaurantId !== session.id);
    alarmed.clear();
    sub500Alarmed.clear();
  } else {
    (runtime.orders || []).forEach((o) => {
      if (o.restaurantId === session.id && ["teslim", "iptal"].includes(o.status) && o.id) {
        dismissedOrderIds.add(String(o.id));
      }
    });
    runtime.orders = (runtime.orders || []).filter((o) =>
      o.restaurantId !== session.id || !["teslim", "iptal"].includes(o.status)
    );
  }
  boardClearedAt = Date.now();
  localStorage.setItem("konumum.web.clearedAt", String(boardClearedAt));
  localStorage.setItem("konumum.web.dismissed", JSON.stringify([...dismissedOrderIds]));
  localStorage.setItem("konumum.web.runtime", JSON.stringify(runtime));
  try {
    await fetch("/api/orders/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: session.id, mode })
    });
  } catch { /* ignore */ }
  if (sbClient) {
    try {
      if (mode === "all") {
        await sbClient.from("live_tracking").delete().eq("restaurant_id", session.id);
        await sbClient.from("orders").delete().eq("restaurant_id", session.id);
      } else {
        await sbClient.from("live_tracking").delete().eq("restaurant_id", session.id).in("order_status", ["teslim", "iptal"]);
        await sbClient.from("orders").delete().eq("restaurant_id", session.id).in("order_status", ["teslim", "iptal"]);
      }
    } catch { /* ignore */ }
  }
  await persist(true);
  if (tab === "home") {
    renderKds();
    renderLiveList();
    draw();
  }
  if (tab === "orders") renderOrders();
  if (tab === "reports") renderReports();
}

function renderLiveList() {
  const rows = liveOrders();
  const list = $("liveList");
  if (!list) return;
  list.innerHTML = rows.map((order) => {
    const p = proximity(order.meters);
    const atDoor = Number(order.meters) === 0 || order.atDoor || ["kapıda", "kapida"].includes(order.status);
    const col = atDoor ? "#FF4272" : p.color;
    return `<div class="row">
      <div>
        <div class="plate" style="background:${col}">${esc(order.plate)}</div>
        <div class="note" style="margin-top:4px">${esc(order.driverName || order.customer)} · ${esc(order.items)}</div>
        ${driveNote(order)}
      </div>
      <div style="color:${col};font-weight:800;text-align:right">📍 ${esc(formatDistanceEta(order.meters))}</div>
    </div>`;
  }).join("") || "<p class='note' style='margin-top:10px'>Şu an yaklaşan aktif araç yok. Mobil uygulamadan sipariş verildiğinde burada canlı görünür.</p>";
}

function draw() {
  const c = $("map");
  if (!c) return;
  const ctx = c.getContext("2d");
  const w = c.width, h = c.height;
  ctx.fillStyle = "#070b12";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h * 0.84);
  ctx.quadraticCurveTo(w * 0.46, h * 0.62, w * 0.82, h * 0.18);
  ctx.strokeStyle = "rgba(58,241,215,.22)";
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.strokeStyle = "#3AF1D7";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#FF4272";
  ctx.beginPath();
  ctx.arc(w * 0.82, h * 0.16, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "700 11px sans-serif";
  ctx.fillText("Camdan Teslim (0 m)", w * 0.82 - 58, h * 0.16 - 14);

  liveOrders().forEach((order, index) => {
    const m = Math.max(0, Math.min(START_M, Number(order.meters ?? START_M)));
    const t = 1 - m / START_M;
    const x = w * (0.1 + (0.82 - 0.1) * t);
    const y = h * (0.84 + (0.18 - 0.84) * t) + (index - 1) * 10;
    const p = proximity(order.meters);
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 16;
    ctx.fillRect(x - 11, y - 7, 22, 14);
    ctx.shadowBlur = 0;
    const label = order.plate;
    ctx.font = "800 11px ui-monospace, Menlo, monospace";
    const tw = ctx.measureText(label).width + 14;
    ctx.fillStyle = p.color;
    ctx.fillRect(x - tw / 2, y - 26, tw, 16);
    ctx.fillStyle = "#0B0F19";
    ctx.fillText(label, x - tw / 2 + 7, y - 14);
  });
}

function renderOrders() {
  if (kdsUserEditing()) return;
  captureRejectReasons($("ordersPane"));
  const allRows = (runtime.orders || []).filter((o) => o.restaurantId === session.id);
  const rows = allRows.filter((o) => {
    if (orderFilter === "active") return !["teslim", "iptal"].includes(o.status);
    if (orderFilter === "door") return !["teslim", "iptal"].includes(o.status) && (Number(o.meters) === 0 || o.atDoor || ["kapıda", "kapida"].includes(o.status));
    if (orderFilter === "done") return o.status === "teslim";
    if (orderFilter === "cancel") return o.status === "iptal";
    return true;
  });

  const filters = [
    ["all", `Tümü (${allRows.length})`],
    ["active", `Aktif (${allRows.filter((o) => !["teslim", "iptal"].includes(o.status)).length})`],
    ["door", `Kapıda 0 m (${allRows.filter((o) => !["teslim", "iptal"].includes(o.status) && (Number(o.meters) === 0 || o.atDoor)).length})`],
    ["done", `Teslim (${allRows.filter((o) => o.status === "teslim").length})`],
    ["cancel", `İptal (${allRows.filter((o) => o.status === "iptal").length})`]
  ];

  $("ordersPane").innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <h2 style="margin:0">Gelen Araç Siparişleri</h2>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <div class="chips" style="margin:0">
          ${filters.map(([k, label]) => `<button class="chip ${orderFilter === k ? "on" : ""}" data-of="${k}">${label}</button>`).join("")}
        </div>
        <button class="chip" id="ordClearDone" type="button" style="border-color:rgba(58,241,215,.55);color:#3AF1D7">Tamamlananları Temizle</button>
        <button class="chip" id="ordClearAll" type="button" style="border-color:rgba(255,66,114,.75);color:#FF4272">Tahtayı Temizle</button>
      </div>
    </div>
    ${rows.slice().sort((a, b) => orderPlacedMs(a) - orderPlacedMs(b)).map((o) => {
      const p = proximity(o.meters);
      const open = !["teslim", "iptal"].includes(o.status);
      return `<div class="row">
        <div>
          <span class="plate" style="background:${open ? p.color : "#3AF1D7"}">${esc(o.plate)}</span>
          <div class="note" style="margin-top:6px;color:#fff;font-weight:700">${esc(o.driverName || o.customer)} · ₺${Number(o.total || 0)} (${esc(o.payment)})</div>
          ${orderTimeMeta(o).html}
          <div class="note">${esc(o.items)}</div>
          ${open ? `<div class="note" style="color:${p.color};font-weight:800;margin-top:4px">📍 ${esc(formatDistanceEta(o.meters))}</div>` : ""}
          ${driveNote(o)}
          <div class="status-rail">${statusRail(o.status, o.cancelReason)}</div>
          ${orderActions(o)}
        </div>
        <div style="color:${open ? p.color : "#3AF1D7"};font-weight:800">${STATUS_LABEL[o.status] || o.status}</div>
      </div>`;
    }).join("") || "<p class='note'>Bu filtrede sipariş bulunmuyor.</p>"}
  </div>`;

  [...$("ordersPane").querySelectorAll("[data-of]")].forEach((btn) => {
    btn.onclick = () => {
      orderFilter = btn.dataset.of;
      renderOrders();
    };
  });
  const ordClearDone = $("ordClearDone");
  if (ordClearDone) ordClearDone.onclick = () => clearOrders("completed");
  const ordClearAll = $("ordClearAll");
  if (ordClearAll) ordClearAll.onclick = () => clearOrders("all");
  bindOrderActions($("ordersPane"));
  applyRejectReasons($("ordersPane"));
}

function dishFromForm() {
  const name = ($("dishName")?.value || "").trim();
  const price = Number($("dishPrice")?.value);
  if (!name || !price) return null;
  const editing = menuEditIndex != null ? menuOf(session)[menuEditIndex] : null;
  const allergens = [...(document.querySelectorAll("#dishAllergens .tag.on") || [])]
    .map((btn) => btn.dataset.a)
    .filter(Boolean);
  return {
    id: (editing && editing.id) || ("web-" + Date.now()),
    name,
    price,
    photo: ($("dishPhoto")?.value || "").trim() || (editing && editing.photo) || guessPhoto(name) || "🍽️",
    photoBg: (editing && editing.photoBg) || "#1a2433",
    kcal: Number($("dishKcal")?.value || 0),
    stock: Number($("dishStock")?.value || 40),
    category: canonicalCat($("dishCat")?.value, name),
    allergens,
    variations: parseVars($("dishVars")?.value || "Standart:0"),
    soldOut: Boolean($("dishSold")?.checked)
  };
}

function clearDishForm() {
  if ($("dishName")) $("dishName").value = "";
  if ($("dishPrice")) $("dishPrice").value = "";
  if ($("dishKcal")) $("dishKcal").value = "";
  if ($("dishStock")) $("dishStock").value = "40";
  if ($("dishCat")) $("dishCat").value = CATS[0];
  if ($("dishPhoto")) $("dishPhoto").value = "";
  if ($("dishVars")) $("dishVars").value = "Standart:0";
  if ($("dishSold")) $("dishSold").checked = false;
  [...(document.querySelectorAll("#dishAllergens .tag") || [])].forEach((btn) => btn.classList.remove("on"));
  [...(document.querySelectorAll("#newPhoto button") || [])].forEach((btn) => btn.classList.remove("on"));
}

function fillDishForm(d) {
  if (!d) {
    clearDishForm();
    return;
  }
  if ($("dishName")) $("dishName").value = d.name || "";
  if ($("dishPrice")) $("dishPrice").value = d.price ?? "";
  if ($("dishKcal")) $("dishKcal").value = d.kcal || 0;
  if ($("dishStock")) $("dishStock").value = d.stock ?? 40;
  if ($("dishCat")) $("dishCat").value = d.category || guessCat(d.name) || CATS[0];
  if ($("dishPhoto")) $("dishPhoto").value = d.photo || "";
  if ($("dishVars")) $("dishVars").value = dishVars(d).map((v) => v.name + ":" + (v.priceDelta || 0)).join(", ");
  if ($("dishSold")) $("dishSold").checked = Boolean(d.soldOut);
  const als = new Set(d.allergens || []);
  [...(document.querySelectorAll("#dishAllergens .tag") || [])].forEach((btn) => {
    btn.classList.toggle("on", als.has(btn.dataset.a));
  });
  [...(document.querySelectorAll("#newPhoto button") || [])].forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.newp === d.photo);
  });
}

function renderMenu() {
  const dishes = menuOf(session);
  const editing = menuEditIndex != null ? dishes[menuEditIndex] : null;
  const commitLabel = editing ? "Kaydet" : "Ekle";
  const grouped = CATS.map((cat) => ({
    cat,
    rows: dishes.map((d, i) => ({ d, i })).filter(({ d }) => canonicalCat(d.category, d.name) === cat)
  })).filter((g) => g.rows.length);
  $("menuPane").innerHTML = `<div class="card">
    <h2>Menü & Stok Yönetimi</h2>
    <p class="note">Sıra sabit: <b>Ana yemek → Yan ürün → Tatlılar → İçecek</b>. İçecek ana yemeğin üstüne çıkmaz. <b>⠿</b> ile yalnızca kendi grubunun içinde yer değiştirirsiniz. Telefon menüsü de bu gruplarla gelir.</p>
    <div id="dishList">${grouped.map((g) =>
      `<h3 class="menu-cat-head">${esc(g.cat)}</h3>` +
      g.rows.map(({ d, i }) =>
        `<div class="menu-card compact ${menuEditIndex === i ? "picked" : ""}" data-row="${i}" data-cat="${esc(g.cat)}">
          <div class="dish">
            <button type="button" class="drag-handle" data-drag="${i}" title="Sadece ${esc(g.cat)} içinde sıra" aria-label="Sürükle">⠿</button>
            <label class="toggle" style="margin:0;align-self:center">
              <input type="checkbox" data-pick="${i}" ${menuEditIndex === i ? "checked" : ""} />
            </label>
            <div class="dish-photo" style="background:${esc(d.photoBg || "#1a2433")}">${esc(d.photo || guessPhoto(d.name))}</div>
            <div class="dish-copy">
              <b>${esc(d.name)}</b>
              <div class="kcal">${esc(g.cat)} · ₺${Number(d.price || 0)}${d.kcal ? " · " + d.kcal + " kcal" : ""} · stok ${d.stock ?? 99}</div>
              ${d.soldOut || Number(d.stock ?? 99) <= 0 ? "<span class='sold-badge'>Tükendi (86)</span>" : ""}
            </div>
            <div class="qty-row">
              <button type="button" class="tiny edit" data-edit="${i}" title="Düzenle">✏️</button>
              <button type="button" class="tiny" data-del="${i}">Sil</button>
            </div>
          </div>
        </div>`
      ).join("")
    ).join("") || "<p class='note'>Henüz ürün yok. Aşağıdaki formdan ekleyin.</p>"}</div>
    <h3 style="margin-top:18px">${editing ? "Ürünü düzenle" : "Yeni ürün"}</h3>
    <div class="menu-compose">
      <div class="menu-compose-main">
        <div class="menu-compose-row">
          <div><label>YEMEK ADI</label><input id="dishName" placeholder="Yeni ürün adı" /></div>
          <div><label>FİYAT ₺</label><input id="dishPrice" type="number" placeholder="180" /></div>
          <button type="button" class="primary" id="commitDish">${commitLabel}</button>
        </div>
        <div class="grid2" style="margin-top:8px">
          <div><label>KATEGORİ</label><select id="dishCat">${CATS.map((c) => `<option>${c}</option>`).join("")}</select></div>
          <div><label>İKON / GÖRSEL</label><input id="dishPhoto" maxlength="4" placeholder="🍔" /></div>
          <div><label>KALORİ</label><input id="dishKcal" type="number" placeholder="450" /></div>
          <div><label>STOK</label><input id="dishStock" type="number" placeholder="40" value="40" /></div>
          <div><label>VARYASYON / MODIFIER (ad:fiyat)</label><input id="dishVars" value="Standart:0" /></div>
        </div>
        <div class="emoji-pick" id="newPhoto">${PHOTO_GROUPS.map((g) =>
          `<div class="emoji-group"><span>${esc(g.label)}</span>${g.items.map((p) => `<button type="button" data-newp="${p}">${p}</button>`).join("")}</div>`
        ).join("")}</div>
        <div class="tags" id="dishAllergens" style="margin-top:8px">
          ${ALLERGENS.map((a) => `<button type="button" class="tag" data-a="${esc(a)}">${esc(a)}</button>`).join("")}
        </div>
        <label class="toggle" style="margin-top:8px"><input type="checkbox" id="dishSold" /> 86 · Tükendi olarak işaretle</label>
        ${editing ? `<button type="button" class="ghost" id="cancelEdit" style="margin-top:10px">Vazgeç · yeni ürün</button>` : ""}
      </div>
    </div>
    <button class="primary" id="addDish" style="margin-top:16px">Menüye Ekle ve Mobil Uygulamaya Yayınla</button>
    <div class="ok" id="menuMsg"></div>
  </div>`;
  fillDishForm(editing || null);
  $("commitDish").onclick = () => commitDishToList();
  $("addDish").onclick = publishKitchenMenu;
  const cancelEdit = $("cancelEdit");
  if (cancelEdit) cancelEdit.onclick = () => {
    menuEditIndex = null;
    renderMenu();
  };
  [...$("newPhoto").querySelectorAll("button")].forEach((btn) => {
    btn.onclick = () => {
      $("dishPhoto").value = btn.dataset.newp;
      [...$("newPhoto").querySelectorAll("button")].forEach((b) => b.classList.toggle("on", b === btn));
    };
  });
  [...$("dishAllergens").querySelectorAll(".tag")].forEach((btn) => {
    btn.onclick = () => btn.classList.toggle("on");
  });
  [...$("dishList").querySelectorAll("[data-del]")].forEach((btn) => {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      removeDish(Number(btn.dataset.del));
    };
  });
  [...$("dishList").querySelectorAll("[data-edit]")].forEach((btn) => {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      startEditDish(Number(btn.dataset.edit));
    };
  });
  [...$("dishList").querySelectorAll("[data-pick]")].forEach((input) => {
    input.onchange = (ev) => {
      ev.stopPropagation();
      const i = Number(input.dataset.pick);
      if (input.checked) startEditDish(i);
      else {
        menuEditIndex = null;
        renderMenu();
      }
    };
  });
  [...$("dishList").querySelectorAll("[data-row]")].forEach((row) => {
    row.onclick = (ev) => {
      if (ev.target.closest("button, input, label")) return;
      startEditDish(Number(row.dataset.row));
    };
  });
  bindDishDrag();
}

function parseVars(text) {
  return String(text).split(",").map((part, i) => {
    const [name, delta] = part.split(":").map((s) => s.trim());
    if (!name) return null;
    return { id: "v" + i, name, priceDelta: Number(delta || 0) };
  }).filter(Boolean);
}

function writeSessionMenu(dishes) {
  runtime.menus = runtime.menus || {};
  runtime.menus[session.id] = sortMenu(dishes);
}

function startEditDish(index) {
  menuEditIndex = index;
  renderMenu();
  const form = $("dishName");
  if (form) form.focus();
}

function reorderDishes(from, to) {
  const dishes = menuOf(session).slice();
  if (from === to || from < 0 || to < 0 || from >= dishes.length || to >= dishes.length) return;
  const fromCat = canonicalCat(dishes[from].category, dishes[from].name);
  const toCat = canonicalCat(dishes[to].category, dishes[to].name);
  if (fromCat !== toCat) return;
  const [item] = dishes.splice(from, 1);
  dishes.splice(to, 0, item);
  if (menuEditIndex === from) menuEditIndex = to;
  else if (menuEditIndex != null) {
    if (from < menuEditIndex && to >= menuEditIndex) menuEditIndex -= 1;
    else if (from > menuEditIndex && to <= menuEditIndex) menuEditIndex += 1;
  }
  writeSessionMenu(dishes);
  persist();
  renderMenu();
}

function bindDishDrag() {
  const list = $("dishList");
  if (!list) return;
  let from = -1;
  list.querySelectorAll(".drag-handle").forEach((handle) => {
    handle.onpointerdown = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      from = Number(handle.dataset.drag);
      const row = handle.closest("[data-row]");
      if (row) row.classList.add("dragging");
      handle.setPointerCapture(ev.pointerId);
      handle.onpointermove = (move) => {
        const el = document.elementFromPoint(move.clientX, move.clientY);
        const over = el && el.closest("#dishList [data-row]");
        const sameCat = over && over.dataset.cat === handle.closest("[data-row]")?.dataset.cat;
        list.querySelectorAll("[data-row]").forEach((r) => r.classList.toggle("drag-over", r === over && sameCat && Number(over.dataset.row) !== from));
      };
      handle.onpointerup = (up) => {
        up.preventDefault();
        up.stopPropagation();
        handle.onpointermove = null;
        handle.onpointerup = null;
        list.querySelectorAll("[data-row]").forEach((r) => r.classList.remove("dragging", "drag-over"));
        const el = document.elementFromPoint(up.clientX, up.clientY);
        const over = el && el.closest("#dishList [data-row]");
        const sameCat = over && over.dataset.cat === handle.closest("[data-row]")?.dataset.cat;
        if (over && sameCat) reorderDishes(from, Number(over.dataset.row));
      };
    };
  });
}

async function commitDishToList() {
  const item = dishFromForm();
  const msg = $("menuMsg");
  if (!item) {
    if (msg) msg.textContent = "Yemek adı ve fiyat girin.";
    return false;
  }
  const current = menuOf(session);
  if (menuEditIndex != null && current[menuEditIndex]) {
    current[menuEditIndex] = { ...current[menuEditIndex], ...item };
    writeSessionMenu(current);
  } else {
    writeSessionMenu(insertDishInCat(current, item));
    const extra = extrasFor(session.id);
    extra.unshift(item);
    runtime.menuExtras[session.id] = extra;
  }
  menuEditIndex = null;
  await persist();
  renderMenu();
  if (msg) msg.textContent = "Listeye alındı. Mobil için aşağıdan yayınlayın.";
  return true;
}

async function publishKitchenMenu() {
  const name = ($("dishName")?.value || "").trim();
  const price = Number($("dishPrice")?.value);
  if (name && price) await commitDishToList();
  await publishMenu();
  liveMenuFlash = "Menü mobil uygulamaya yayınlandı.";
  menuEditIndex = null;
  showTab("liveMenu");
}

function renderLiveMenu() {
  const pane = $("liveMenuPane");
  if (!pane || !session) return;
  const dishes = menuOf(session);
  const flash = liveMenuFlash;
  const grouped = CATS.map((cat) => ({
    cat,
    rows: dishes.filter((d) => canonicalCat(d.category, d.name) === cat)
  })).filter((g) => g.rows.length);
  pane.innerHTML = `<div class="card">
    <h2>Canlı menü</h2>
    <p class="note">Mobil ile aynı gruplar: Ana yemek, Yan ürün, Tatlılar, İçecek. Fiyat ve ikon telefonda da böyledir. Sıra değiştirmek için <b>Menü &amp; Stok</b>.</p>
    ${flash ? `<div class="ok">${esc(flash)}</div>` : ""}
    ${grouped.map((g) =>
      `<h3 class="menu-cat-head">${esc(g.cat)}</h3>` +
      g.rows.map((d) =>
        `<div class="menu-card">
          <div class="dish ${d.soldOut || Number(d.stock ?? 99) <= 0 ? "sold" : ""}">
            <div class="dish-photo" style="background:${esc(d.photoBg || "#1a2433")}">${esc(d.photo || guessPhoto(d.name))}</div>
            <div class="dish-copy">
              <b>${esc(d.name)}</b>
              <div class="kcal">${esc(g.cat)} · ₺${Number(d.price || 0)}${d.kcal ? " · " + d.kcal + " kcal" : ""}</div>
              ${d.soldOut || Number(d.stock ?? 99) <= 0 ? "<span class='sold-badge'>Tükendi (86)</span>" : ""}
            </div>
            <div style="color:var(--neon);font-weight:800;white-space:nowrap">₺${Number(d.price || 0)}</div>
          </div>
        </div>`
      ).join("")
    ).join("") || "<p class='note'>Henüz yayınlanmış ürün yok. Menü &amp; Stok üzerinden ekleyin.</p>"}
  </div>`;
}

async function removeDish(index) {
  const dishes = menuOf(session).filter((_, i) => i !== index);
  writeSessionMenu(dishes);
  if (menuEditIndex === index) menuEditIndex = null;
  else if (menuEditIndex != null && menuEditIndex > index) menuEditIndex -= 1;
  await publishMenu();
  renderMenu();
}

async function publishMenu() {
  runtime.menus = runtime.menus || {};
  runtime.menus[session.id] = sortMenu(menuOf(session));
  await persist();
}

function renderCampaigns() {
  if (!session) return;
  const myCampaigns = (runtime.campaigns || []).filter((c) => c.restaurantId === session.id);
  $("campaignsPane").innerHTML = `<div class="card">
    <h2>Restoran Kampanyaları · ${esc(displayStoreName())}</h2>
    <p class="note">Yalnızca kendi işletmenize ait kampanyaları görür ve yönetirsiniz. Eklediğiniz kampanyalar mobil uygulamada yayınlanır.</p>
    <p class="note">Platformun kendi indirimi yok. Kampanya eklerseniz maliyet işletmenize aittir; mobil uygulamada yalnızca sizin yayınladığınız kodlar görünür.</p>
    ${myCampaigns.map((c) =>
      `<div class="row" style="align-items:center">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <b>${esc(c.title)}</b>
            <span class="tag on" style="cursor:default;font-family:ui-monospace,Menlo,monospace">${esc(c.code || "—")} · %${Number(c.discountPercent || 0)}</span>
          </div>
          <div class="note">${esc(c.detail)}</div>
        </div>
        <div class="act" style="margin:0">
          <button class="${c.active ? "ok" : "go"}" data-ctog="${esc(c.id)}">${c.active ? "Aktif" : "Pasif"}</button>
          <button class="stop" data-cdel="${esc(c.id)}">Sil</button>
        </div>
      </div>`
    ).join("") || "<p class='note'>İşletmenize ait henüz bir kampanya yok.</p>"}
    <div class="grid2" style="margin-top:14px">
      <div><label>KAMPANYA BAŞLIĞI *</label><input id="campTitle" placeholder="Örn: Araçta Teslim %20 İndirim" /></div>
      <div><label>KUPON KODU (MOBİL ÖDEMEDE GEÇERLİ) *</label><input id="campCode" placeholder="Örn: GLR20" style="text-transform:uppercase;font-family:ui-monospace,Menlo,monospace" /></div>
      <div><label>İNDİRİM ORANI (%)</label><input id="campPct" type="number" min="1" max="75" value="10" placeholder="10" /></div>
      <div><label>KAMPANYA DETAYI</label><input id="campDetail" placeholder="Örn: Tüm menülerde araç camından teslimde geçerli" /></div>
    </div>
    <button class="primary" id="addCamp">Kampanya Ekle ve Yayınla</button>
  </div>`;

  const add = $("addCamp");
  if (add) add.onclick = async () => {
    const title = $("campTitle").value.trim();
    const rawCode = String($("campCode")?.value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const code = rawCode;
    const discountPercent = Math.max(1, Math.min(75, Number($("campPct")?.value || 0)));
    const detail = $("campDetail").value.trim() || `${code} koduyla %${discountPercent} indirim`;
    if (!title || !code) return;
    const camp = {
      id: "c-" + Date.now(),
      restaurantId: session.id,
      branchTitle: displayStoreName(),
      title,
      detail,
      code,
      discountPercent,
      active: true
    };
    runtime.campaigns = runtime.campaigns || [];
    runtime.campaigns.unshift(camp);
    await persist();
    renderCampaigns();
  };

  [...$("campaignsPane").querySelectorAll("[data-ctog]")].forEach((btn) => {
    btn.onclick = async () => {
      const cid = btn.dataset.ctog;
      const target = (runtime.campaigns || []).find((c) => c.id === cid && c.restaurantId === session.id);
      if (target) {
        target.active = !target.active;
        await persist();
        renderCampaigns();
      }
    };
  });

  [...$("campaignsPane").querySelectorAll("[data-cdel]")].forEach((btn) => {
    btn.onclick = async () => {
      const cid = btn.dataset.cdel;
      runtime.campaigns = (runtime.campaigns || []).filter((c) => !(c.id === cid && c.restaurantId === session.id));
      await persist();
      renderCampaigns();
    };
  });
}

function renderProfile() {
  const p = Object.assign({}, session, runtime.profiles[session.id] || {});
  const rawHours = String(p.hours || session.hours || "10:00-23:00");
  const hm = /^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/.exec(rawHours.trim());
  const openTime = hm ? hm[1].padStart(5, "0") : "10:00";
  const closeTime = hm ? hm[2].padStart(5, "0") : "23:00";
  const st = storeOpenState(session.id);
  $("profilePane").innerHTML = `<div class="card"><h2>Restoran & Şube İşletme Profili</h2>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:12px 14px;margin-bottom:14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid ${st.effectiveOpen ? "rgba(56,242,122,.45)" : "rgba(255,66,114,.55)"}">
      <div>
        <div style="font-weight:800;font-size:15px;color:${st.effectiveOpen ? "#38F27A" : "#FF4272"}">
          ${st.effectiveOpen ? "🟢 Mağaza Şu Anda Siparişe AÇIK" : "🔴 Mağaza Şu Anda Siparişe KAPALI"}
        </div>
        <div class="note" style="margin-top:4px">
          Manuel Durum: <b>${st.open ? "Açık" : "Kapalı"}</b> · Çalışma Saatleri: <b>${esc(st.hours)}</b> (${st.withinHours ? "Mesai saatleri içinde" : "Mesai saatleri dışında"}) · Yoğunluk: <b>${esc(BUSY_LABEL[st.busy])}</b>
        </div>
        <label class="toggle" style="margin-top:10px">
          <input type="checkbox" id="pKeepAwake" ${p.kdsKeepAwake !== false ? "checked" : ""} />
          Mutfak ekranı uykuya geçmesin · ses ve sipariş kaçmasın (bu restoranın açık panelleri)
        </label>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button type="button" class="ghost" id="profToggleOpen" style="width:auto;margin:0;padding:0 14px;height:38px;border-color:${st.open ? "rgba(255,66,114,.85)" : "rgba(56,242,122,.85)"};color:${st.open ? "#FF4272" : "#38F27A"}">
          ${st.open ? "Mağazayı Kapat" : "Mağazayı Aç"}
        </button>
      </div>
    </div>
    <div class="grid2">
      <div><label>ŞUBE ADI (MUTFAK / UYGULAMA)</label><input id="pBranch" name="branch-title" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="${esc(displayStoreName() || p.branchTitle || "")}" placeholder="Örn: GLR Steak House" /></div>
      <div><label>RESMİ TİCARİ UNVAN (FATURA / HAKEDİŞ)</label><input id="pTitle" autocomplete="organization" value="${esc(p.officialTitle || "")}" placeholder="Örn: Lezzet Gıda İşletmeleri A.Ş." /></div>
      <div><label>VERGİ DAİRESİ</label><input id="pTaxOffice" value="${esc(p.taxOffice || "")}" placeholder="Örn: 19 Mayıs V.D. / Gaziler V.D." /></div>
      <div><label>VERGİ KİMLİK NO (VKN 10 / TCKN 11 HANE)</label><input id="pTax" maxlength="11" inputmode="numeric" value="${esc(p.taxNumber || "")}" placeholder="10 haneli VKN veya 11 haneli TCKN" /></div>
      <div style="grid-column:1 / -1"><label>HAKEDİŞ BANKA IBAN (TR · 26 KARAKTER)</label><input id="pIban" maxlength="32" value="${esc(formatTrIban(p.iban || ""))}" placeholder="TR00 0000 0000 0000 0000 0000 00" style="font-family:ui-monospace,Menlo,monospace;letter-spacing:.6px" /></div>
      <div><label>KURUMSAL E-POSTA</label><input id="pEmail" value="${esc(p.email || "")}" /></div>
      <div><label>PANEL ŞİFRESİ</label><input id="pPass" type="password" value="${esc(p.password || "")}" /></div>
      <div><label>ŞUBE TELEFONU</label><input id="pPhone" value="${esc(p.phone || "")}" /></div>
      <div><label>AÇIK ADRES (TESLİM NOKTASI)</label><input id="pAddr" value="${esc(p.address || "")}" /></div>
      <div><label>MUTFAK KATEGORİSİ</label><input id="pCuisine" value="${esc(p.cuisine || session.cuisine || "")}" placeholder="Burger, Döner, Pizza" /></div>
      <div>
        <label>ÇALIŞMA SAATLERİ (AÇILIŞ – KAPANIŞ)</label>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="pOpenTime" type="time" value="${esc(openTime)}" style="flex:1" />
          <span class="note">–</span>
          <input id="pCloseTime" type="time" value="${esc(closeTime)}" style="flex:1" />
          <input id="pHours" value="${esc(rawHours)}" placeholder="10:00-23:00" style="flex:1.2" />
        </div>
      </div>
      <div>
        <label>RESTORAN GPS KOORDİNATI (ENLEM / BOYLAM)</label>
        <div class="gps-row">
          <input id="pLat" type="number" step="0.00001" value="${esc(p.latitude ?? session.latitude ?? 41.3320)}" placeholder="41.3320" />
          <input id="pLng" type="number" step="0.00001" value="${esc(p.longitude ?? session.longitude ?? 36.2730)}" placeholder="36.2730" />
          <span class="gps-actions">
            <button type="button" class="ghost" id="btnUseMyLoc">📍 Konumumu Al</button>
            <button type="button" class="ghost loc-refresh-btn" id="btnRefreshLoc" title="Konumu yenile" aria-label="Konumu yenile">↻</button>
          </span>
        </div>
      </div>
    </div>
    <h3 style="margin-top:18px">Restoran Logosu (Mobil Uygulama Vitrini)</h3>
    <p class="note">Resim yükleyin ve zemin rengini seçin. Bu kare müşteri uygulamasındaki restoran listesinde görünür. Resim yoksa kısaltma kullanılır.</p>
    <div class="logo-edit">
      <div class="logo" id="logoPreview"></div>
      <div class="grid2" style="flex:1">
        <div style="grid-column:1 / -1">
          <label>LOGO RESMİ (SOLDAKİ KAREYE GELİR)</label>
          <input type="hidden" id="pLogoImage" value="" />
          <div class="logo-file-row">
            <label class="ghost logo-upload-btn">Resim Yükle
              <input type="file" id="pLogoFile" accept="image/*" />
            </label>
            <button type="button" class="ghost" id="btnClearLogo" style="width:auto;margin:0;padding:0 12px;height:40px">Resmi Kaldır</button>
          </div>
        </div>
        <div><label>KISALTMA / İŞARET</label><input id="pMark" maxlength="4" value="${esc(p.logoMark || session.logoMark || "")}" placeholder="M" /></div>
        <div>
          <label>ZEMİN RENGİ</label>
          <div class="logo-color-row">
            <input type="color" id="pLogoBgPick" value="${esc(normHexColor(p.logoBg || session.logoBg, "#3AF1D7"))}" />
            <input id="pLogoBg" value="${esc(normHexColor(p.logoBg || session.logoBg, "#3AF1D7"))}" maxlength="7" placeholder="#3AF1D7" />
          </div>
        </div>
        <div>
          <label>YAZI RENGİ</label>
          <div class="logo-color-row">
            <input type="color" id="pLogoFgPick" value="${esc(normHexColor(p.logoFg || session.logoFg, "#0B0F19"))}" />
            <input id="pLogoFg" value="${esc(normHexColor(p.logoFg || session.logoFg, "#0B0F19"))}" maxlength="7" placeholder="#0B0F19" />
          </div>
        </div>
        <div>
          <label>YAZI STİLİ</label>
          <div class="logo-style-row" id="pLogoStyles">
            <button type="button" class="logo-style-btn ${parseLogoStyle(p.logoStyle || session.logoStyle).bold ? "on" : ""}" id="pStyleBold" title="Kalın"><b>K</b></button>
            <button type="button" class="logo-style-btn ${parseLogoStyle(p.logoStyle || session.logoStyle).italic ? "on" : ""}" id="pStyleItalic" title="İtalik"><i>I</i></button>
            <button type="button" class="logo-style-btn ${parseLogoStyle(p.logoStyle || session.logoStyle).underline ? "on" : ""}" id="pStyleUnder" title="Altı çizili"><u>U</u></button>
          </div>
        </div>
      </div>
    </div>
    <button type="button" class="primary" id="saveProf">İşletme Bilgilerini Kaydet</button>
    <div class="ok" id="profMsg"></div>

    <div style="margin-top:26px;padding:16px;border-radius:14px;background:rgba(255,66,114,.06);border:1px solid rgba(255,66,114,.45)">
      <h3 style="margin:0 0 6px 0;color:#FF4272">Tehlikeli Bölge · Mağaza / İşletme Hesabını Kalıcı Olarak Sil</h3>
      <p class="note" style="margin:0 0 12px 0">
        6698 sayılı KVKK m.7 ve 6563 sayılı ETK kapsamında mağaza üyeliğinizi sonlandırabilirsiniz. Bu işlem mağaza profilinizi, menünüzü, kampanyalarınızı ve mobil uygulamadaki vitrin kaydınızı bulut sunucularımızdan <b>kalıcı olarak siler</b>.
      </p>
      <button type="button" class="ghost" id="btnShowDeleteStore" style="border-color:rgba(255,66,114,.85);color:#FF4272;font-weight:800">
        🗑️ Mağazamı ve İşletme Hesabımı Kalıcı Olarak Sil
      </button>
      <div id="deleteStoreConfirmBox" class="hidden" style="margin-top:12px;padding:14px;border-radius:12px;background:rgba(11,15,25,.85);border:1px solid rgba(255,66,114,.7)">
        <p style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#FF4272">
          ⚠️ DİKKAT: "${esc(p.branchTitle || session.branchTitle)}" mağazası, tüm menü ürünleri ve bulut kaydı kalıcı olarak silinecek ve mobil uygulamadan kaldırılacaktır. Onaylamak için aşağıya şube şifrenizi girin:
        </p>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input id="delStorePass" type="password" placeholder="Panel şifrenizi girin" style="flex:1;min-width:200px;margin:0" />
          <button type="button" class="stop" id="btnConfirmDeleteStore" style="width:auto;margin:0;padding:0 16px;height:42px;background:#FF4272;color:#0B0F19;font-weight:800;border:none;border-radius:10px;cursor:pointer">
            Kalıcı Olarak Sil ve Kapat
          </button>
          <button type="button" class="ghost" id="btnCancelDeleteStore" style="width:auto;margin:0;padding:0 14px;height:42px">
            Vazgeç
          </button>
        </div>
        <div class="err" id="delStoreErr" style="margin-top:8px"></div>
      </div>
    </div>
  </div>`;
  $("saveProf").onclick = (ev) => {
    if (ev) ev.preventDefault();
    if (!profileFormSnap) profileFormSnap = captureProfileForm();
    saveProfile();
  };
  if ($("pIban")) {
    $("pIban").oninput = (e) => {
      e.target.value = formatTrIban(e.target.value);
    };
  }
  if ($("pTax")) {
    $("pTax").oninput = (e) => {
      e.target.value = String(e.target.value || "").replace(/\D/g, "").slice(0, 11);
    };
  }
  if ($("btnShowDeleteStore")) {
    $("btnShowDeleteStore").onclick = () => {
      $("deleteStoreConfirmBox")?.classList.remove("hidden");
      $("delStorePass")?.focus();
    };
  }
  if ($("btnCancelDeleteStore")) {
    $("btnCancelDeleteStore").onclick = () => {
      $("deleteStoreConfirmBox")?.classList.add("hidden");
      if ($("delStoreErr")) $("delStoreErr").textContent = "";
    };
  }
  if ($("btnConfirmDeleteStore")) {
    $("btnConfirmDeleteStore").onclick = deleteStorePermanently;
  }
  const syncHoursInputs = () => {
    const o = $("pOpenTime")?.value;
    const c = $("pCloseTime")?.value;
    if (o && c && $("pHours")) $("pHours").value = `${o}-${c}`;
  };
  if ($("pOpenTime")) $("pOpenTime").onchange = syncHoursInputs;
  if ($("pCloseTime")) $("pCloseTime").onchange = syncHoursInputs;
  const takeRestaurantGps = (fromRefresh) => {
    if (!navigator.geolocation) {
      $("profMsg").className = "err";
      $("profMsg").textContent = "Tarayıcınız konum özelliğini desteklemiyor.";
      return;
    }
    const take = $("btnUseMyLoc");
    const refresh = $("btnRefreshLoc");
    if (take) take.disabled = true;
    if (refresh) refresh.disabled = true;
    if (take) take.textContent = "Alınıyor...";
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if ($("pLat")) $("pLat").value = String(lat);
        if ($("pLng")) $("pLng").value = String(lng);
        profileFormSnap = captureProfileForm();
        try {
          await persistProfilePatch(
            { latitude: lat, longitude: lng, locationPinned: true },
            fromRefresh ? "Konum yenilendi." : "Konum kaydedildi."
          );
        } catch {
          if ($("profMsg")) {
            $("profMsg").className = "err";
            $("profMsg").textContent = "Konum alınamadı, tekrar deneyin.";
          }
        }
        resetLocButtons();
      },
      () => {
        resetLocButtons();
        $("profMsg").className = "err";
        $("profMsg").textContent = "Konum izni alınamadı. Tarayıcıdan konum izni verin veya koordinatı elle girin.";
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };
  if ($("btnUseMyLoc")) $("btnUseMyLoc").onclick = () => takeRestaurantGps(false);
  if ($("btnRefreshLoc")) $("btnRefreshLoc").onclick = () => takeRestaurantGps(true);
  if ($("pKeepAwake")) {
    $("pKeepAwake").onchange = () => setKeepAwake($("pKeepAwake").checked);
  }
  if ($("profToggleOpen")) {
    $("profToggleOpen").onclick = async () => {
      const cur = storeOpenState(session.id);
      runtime.profiles[session.id] = Object.assign({}, profileOf(session.id), { open: !cur.open, paused: false });
      await persist();
      bindOps();
      updateHeaderWho();
      renderProfile();
    };
  }
  const bindColorPair = (textId, pickId) => {
    const text = $(textId);
    const pick = $(pickId);
    if (text) {
      text.oninput = () => {
        const hx = normHexColor(text.value, text.value);
        if (/^#[0-9A-F]{6}$/.test(hx) && pick) pick.value = hx;
        paintLogoPreview();
        profileFormSnap = captureProfileForm();
      };
    }
    if (pick) {
      pick.oninput = () => {
        if (text) text.value = pick.value.toUpperCase();
        paintLogoPreview();
        profileFormSnap = captureProfileForm();
      };
    }
  };
  bindColorPair("pLogoBg", "pLogoBgPick");
  bindColorPair("pLogoFg", "pLogoFgPick");
  const saveLogoNow = async (msg) => {
    paintLogoPreview();
    await persistProfilePatch(logoPatchFromForm(), msg);
  };
  if ($("pLogoBgPick")) $("pLogoBgPick").onchange = () => saveLogoNow("Zemin rengi kaydedildi.");
  if ($("pLogoFgPick")) $("pLogoFgPick").onchange = () => saveLogoNow("Yazı rengi kaydedildi.");
  if ($("pLogoBg")) $("pLogoBg").onchange = () => saveLogoNow("Zemin rengi kaydedildi.");
  if ($("pLogoFg")) $("pLogoFg").onchange = () => saveLogoNow("Yazı rengi kaydedildi.");
  ["pStyleBold", "pStyleItalic", "pStyleUnder"].forEach((id) => {
    const btn = $(id);
    if (!btn) return;
    btn.onclick = () => {
      btn.classList.toggle("on");
      saveLogoNow("Yazı stili kaydedildi.");
    };
  });
  if ($("pMark")) {
    $("pMark").oninput = () => {
      paintLogoPreview();
      profileFormSnap = captureProfileForm();
    };
    $("pMark").onchange = () => saveLogoNow("Logo işareti kaydedildi.");
  }
  if ($("pLogoFile")) {
    $("pLogoFile").onchange = async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const data = await compressLogoFile(file);
        if ($("pLogoImage")) $("pLogoImage").value = data;
        if (session && session.id) writeStoredLogo(session.id, data);
        paintLogoPreview();
        const cloudOk = session && session.id ? await persistLogoCloud(session.id) : false;
        await saveLogoNow(cloudOk ? "Logo kaydedildi." : "Logo bu cihazda kaydedildi.");
      } catch (err) {
        if ($("profMsg")) {
          $("profMsg").className = "err";
          $("profMsg").textContent = err.message || "Resim yüklenemedi.";
        }
      }
    };
  }
  if ($("btnClearLogo")) {
    $("btnClearLogo").onclick = async () => {
      if ($("pLogoImage")) $("pLogoImage").value = "";
      if ($("pLogoFile")) $("pLogoFile").value = "";
      if (session && session.id) writeStoredLogo(session.id, "");
      paintLogoPreview();
      if (session && session.id) await persistLogoCloud(session.id);
      await saveLogoNow("Logo resmi kaldırıldı.");
    };
  }
  if ($("pLogoImage")) {
    $("pLogoImage").value = readStoredLogo(session && session.id) || String(p.logoImage || session.logoImage || "");
  }
  paintLogoPreview();
  if (session && session.id && !logoClearedIds[session.id]) {
    pullStoreLogo(session.id).then((img) => {
      if (!img || logoClearedIds[session.id]) return;
      if ($("pLogoImage")) $("pLogoImage").value = img;
      paintLogoPreview();
    });
  }
}

function applySavedBranchTitle(id, savedName, extra = {}) {
  if (!id || !savedName) return;
  runtime.profiles = runtime.profiles || {};
  runtime.profiles[id] = Object.assign({}, runtime.profiles[id] || {}, extra, {
    id,
    branchTitle: savedName,
    brandName: savedName
  });
  persistBranchPin(id, savedName);
  if (extra.updatedAt) lastSavedBranch.at = extra.updatedAt;
  stampPinnedBranch();
}

async function saveProfile() {
  if (profileSaveBusy) return;
  const snap = capturePBranchFirst();
  const savedName = resolveSavedBranchName(snap);
  if (!savedName) {
    if ($("profMsg")) {
      $("profMsg").className = "err";
      $("profMsg").textContent = "Şube adı boş olamaz.";
    }
    return;
  }
  const latVal = snap.pLat;
  const lngVal = snap.pLng;
  const taxOfficeVal = snap.pTaxOffice;
  const taxVal = snap.pTax;
  const ibanVal = snap.pIban;
  const stored = profileOf(session.id);
  const storedTax = String(stored.taxNumber || "").replace(/\D/g, "");
  const storedIban = ibanForSave(stored.iban || "");
  const taxChanged = taxVal !== storedTax;
  const ibanChanged = ibanVal !== storedIban;
  const storedTaxOk = !storedTax || isValidTaxOrTckn(storedTax);
  const storedIbanOk = !storedIban || isValidTrIban(storedIban);
  if (taxVal && !isValidTaxOrTckn(taxVal) && (taxChanged || !storedTaxOk)) {
    $("profMsg").className = "err";
    $("profMsg").textContent = "Vergi Kimlik No 10 haneli (VKN) veya 11 haneli (TCKN) olmalıdır.";
    return;
  }
  if (ibanVal && !isValidTrIban(ibanVal) && (ibanChanged || !storedIbanOk)) {
    $("profMsg").className = "err";
    $("profMsg").textContent = "Lütfen TR ile başlayan 26 haneli geçerli bir IBAN girin.";
    return;
  }
  profileSaveBusy = true;
  const next = {
    officialTitle: snap.pTitle || savedName,
    branchTitle: savedName,
    brandName: savedName,
    email: snap.pEmail,
    password: snap.pPass,
    phone: snap.pPhone,
    taxOffice: taxOfficeVal,
    taxNumber: taxVal,
    iban: ibanVal,
    address: snap.pAddr,
    cuisine: snap.pCuisine,
    hours: snap.pHours,
    logoMark: snap.pMark,
    logoBg: normHexColor(snap.pLogoBg, "#3AF1D7"),
    logoFg: normHexColor(snap.pLogoFg, "#0B0F19"),
    logoStyle: snap.pLogoStyle || "bold",
    hasLogo: Boolean(readStoredLogo(session.id) || snap.pLogoImage || stored.logoImage),
    latitude: Number.isFinite(latVal) ? latVal : (session.latitude ?? 41.3320),
    longitude: Number.isFinite(lngVal) ? lngVal : (session.longitude ?? 36.2730),
    locationPinned: Boolean(stored.locationPinned),
    kdsKeepAwake: snap.pKeepAwake,
    updatedAt: new Date().toISOString()
  };
  const keepImg = logoClearedIds[session.id]
    ? ""
    : (readStoredLogo(session.id) || snap.pLogoImage || stored.logoImage || "");
  if (keepImg) {
    next.logoImage = keepImg;
    writeStoredLogo(session.id, keepImg);
  }
  applySavedBranchTitle(session.id, savedName, next);
  Object.assign(session, next, { branchTitle: savedName, brandName: savedName, logoImage: keepImg || session.logoImage });
  keepAwake = next.kdsKeepAwake !== false;
  localStorage.setItem("konumum.web.keepAwake", keepAwake ? "1" : "0");
  updateHeaderWho();
  try {
    await persist(false, { pinBranch: true });
  } finally {
    profileSaveBusy = false;
  }
  applySavedBranchTitle(session.id, savedName, next);
  Object.assign(session, next, { branchTitle: savedName, brandName: savedName, logoImage: readStoredLogo(session.id) || keepImg });
  stampPinnedBranch();
  storeSession();
  updateHeaderWho();
  applyKeepAwake();
  await persistLogoCloud(session.id);
  flashSaveOk("Kaydedildi · " + savedName);
  showTab(canKitchen() ? "home" : "orders");
}

async function deleteStorePermanently() {
  if (!session) return;
  const errEl = $("delStoreErr");
  if (errEl) errEl.textContent = "";
  const enteredPass = String($("delStorePass")?.value || "").trim();
  const actualPass = String((runtime.profiles?.[session.id]?.password) || session.password || "").trim();
  if (!enteredPass || enteredPass !== actualPass) {
    if (errEl) errEl.textContent = "Girilen şifre hatalı. Mağazayı silmek için mevcut panel şifrenizi doğru girmelisiniz.";
    return;
  }
  const storeId = session.id;
  const storeEmail = String(session.email || "").trim().toLowerCase();
  const storeBayi = String(session.bayiKodu || "").trim().toLowerCase();

  if (runtime.profiles) delete runtime.profiles[storeId];
  if (runtime.menus) delete runtime.menus[storeId];
  if (runtime.menuExtras) delete runtime.menuExtras[storeId];
  if (Array.isArray(runtime.campaigns)) {
    runtime.campaigns = runtime.campaigns.filter((c) => c.restaurantId !== storeId);
  }
  if (Array.isArray(runtime.orders)) {
    runtime.orders = runtime.orders.filter((o) => o.restaurantId !== storeId);
  }

  const keysToDelete = [];
  if (storeEmail) keysToDelete.push(`__state_account:${storeEmail}`);
  if (storeBayi) keysToDelete.push(`__state_account:${storeBayi}`);

  for (const k of keysToDelete) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/orders?id=eq.${encodeURIComponent(k)}`, {
        method: "DELETE",
        headers: supabaseHeaders("return=minimal")
      });
    } catch { /* ignore */ }
  }
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/orders?restaurant_id=eq.${encodeURIComponent(storeId)}`, {
      method: "DELETE",
      headers: supabaseHeaders("return=minimal")
    });
    await fetch(`${SUPABASE_URL}/rest/v1/live_tracking?restaurant_id=eq.${encodeURIComponent(storeId)}`, {
      method: "DELETE",
      headers: supabaseHeaders("return=minimal")
    });
  } catch { /* ignore */ }

  await persist(true);
  doLogout();
  if ($("err")) {
    $("err").style.color = "#3AF1D7";
    $("err").textContent = "Mağaza hesabınız, menünüz ve bulut verileriniz kalıcı olarak silindi.";
  }
}

function todayKey(iso) {
  const raw = iso ? new Date(iso) : new Date();
  if (Number.isNaN(raw.getTime())) return new Date().toISOString().slice(0, 10);
  return raw.toISOString().slice(0, 10);
}

function renderReports() {
  if (!session) return;
  const day = new Date().toISOString().slice(0, 10);
  const rows = (runtime.orders || []).filter((o) => o.restaurantId === session.id);
  const paidAll = rows.filter((o) => o.status !== "iptal");
  const today = paidAll.filter((o) => todayKey(o.updatedAt) === day);
  const sourceRows = today.length ? today : paidAll;
  const gmv = sourceRows.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const aov = sourceRows.length ? Math.round(gmv / sourceRows.length) : 0;
  const hours = {};
  sourceRows.forEach((o) => {
    const h = new Date(o.updatedAt || Date.now()).getHours();
    hours[h] = (hours[h] || 0) + 1;
  });
  const peak = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  const fee = Math.round(gmv * COMMISSION);

  const byPayment = {};
  sourceRows.forEach((o) => {
    const k = o.payment || "Diğer";
    byPayment[k] = (byPayment[k] || 0) + Number(o.total || 0);
  });

  $("reportsPane").innerHTML = `<div class="card">
    <h2>Vardiya & Hakediş Raporu · ${esc(displayStoreName())}</h2>
    <p class="note">İptal edilmeyen araç siparişleri üzerinden hesaplanır (Komisyon %${Math.round(COMMISSION * 100)}).</p>
    <div class="grid2" style="margin-top:12px">
      <div class="metric"><span class="note">Tamamlanan / Aktif Bilet</span><b>${sourceRows.length}</b></div>
      <div class="metric"><span class="note">Brüt Ciro (GMV)</span><b>₺${gmv}</b></div>
      <div class="metric"><span class="note">Ortalama Sepet (AOV)</span><b>₺${aov}</b></div>
      <div class="metric"><span class="note">Yoğun Saat</span><b>${peak ? peak[0] + ":00" : "—"}</b></div>
      <div class="metric"><span class="note">Platform Komisyonu (%${Math.round(COMMISSION * 100)})</span><b style="color:#FFD129">₺${fee}</b></div>
      <div class="metric"><span class="note">Restoran Net Hakediş (%${Math.round((1 - COMMISSION) * 100)})</span><b style="color:#3AF1D7">₺${gmv - fee}</b></div>
    </div>
    <div style="margin-top:16px;padding:12px 14px;border-radius:12px;background:rgba(58,241,215,.07);border:1px solid rgba(58,241,215,.28);font-size:12px;line-height:1.6">
      <b style="color:var(--neon)">🧾 Otomatik Komisyon Faturası &amp; Hakediş Aktarım Özeti:</b><br/>
      • <b>Komisyon e-Fatura / e-Arşiv No:</b> <span style="font-family:ui-monospace,Menlo,monospace">KY-${day.replace(/-/g, "")}-${esc((session.bayiKodu || session.id || "001").toUpperCase())}</span><br/>
      • <b>Tahsilat Dağılımı:</b> Brüt <b>₺${gmv}</b> tutar üzerinden <b>%${Math.round(COMMISSION * 100)} (₺${fee} KDV Dahil)</b> Konumum Yemek hizmet komisyonu otomatik mahsup edilir; kalan <b>₺${gmv - fee}</b> net hakediş kayıtlı TR IBAN hesabınıza aktarılır.
    </div>
    <h3 style="margin-top:20px">Yemek Kartı & Ödeme Dağılımı</h3>
    <div>
      ${Object.entries(byPayment).map(([method, sum]) =>
        `<div class="list-item"><span>${esc(method)}</span><b>₺${sum}</b></div>`
      ).join("") || "<p class='note'>Henüz ödeme kaydı yok.</p>"}
    </div>
  </div>`;
}

function renderHq() {
  const pane = $("hqPane");
  if (!pane || !session) return;
  const stores = allRestaurants();
  const allOrd = Array.isArray(runtime.orders) ? runtime.orders : [];
  const validOrd = allOrd.filter((o) => o && o.status !== "iptal" && !isSystemStateOrderRow(o));
  const totalGmv = validOrd.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const totalCommission = Math.round(totalGmv * COMMISSION);
  const totalNetToRestaurants = totalGmv - totalCommission;
  const approachingCars = validOrd.filter((o) => o.status !== "teslim" && Number(o.meters) >= 0).length;
  const tickets = Array.isArray(runtime.supportTickets) ? runtime.supportTickets : [];

  const byStore = {};
  stores.forEach((s) => {
    byStore[s.id] = { store: s, count: 0, gmv: 0, fee: 0, net: 0 };
  });
  validOrd.forEach((o) => {
    const rid = o.restaurantId || "unknown";
    if (!byStore[rid]) {
      byStore[rid] = { store: { id: rid, branchTitle: rid, bayiKodu: rid }, count: 0, gmv: 0, fee: 0, net: 0 };
    }
    const amt = Number(o.total || 0);
    byStore[rid].count += 1;
    byStore[rid].gmv += amt;
    byStore[rid].fee = Math.round(byStore[rid].gmv * COMMISSION);
    byStore[rid].net = byStore[rid].gmv - byStore[rid].fee;
  });

  const dayCode = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  pane.innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div>
        <h2 style="margin:0;color:#FFD129">👑 Konumum Yemek · Türkiye Genel Merkez (Patron Paneli)</h2>
        <p class="note" style="margin:4px 0 0 0">Tüm üye restoranlar, Türkiye geneli canlı ciro, %${Math.round(COMMISSION * 100)} net komisyon kasası, otomatik e-fatura mutabakatı ve gelen destek talepleri.</p>
      </div>
      <span style="padding:6px 12px;border-radius:999px;background:rgba(56,242,122,.14);border:1px solid rgba(56,242,122,.45);color:#38F27A;font-size:12px;font-weight:800">● CANLI BULUT SENKRON</span>
    </div>

    <div class="grid2" style="margin-top:14px">
      <div class="metric"><span class="note">Kayıtlı Üye Restoran / Şube</span><b>${stores.length}</b></div>
      <div class="metric"><span class="note">Aktif Sipariş / Yoldaki Araç</span><b style="color:#3AF1D7">${validOrd.length} Sipariş (${approachingCars} Yolda)</b></div>
      <div class="metric"><span class="note">Türkiye Geneli Brüt Ciro (GMV)</span><b>₺${totalGmv}</b></div>
      <div class="metric"><span class="note">👑 Konumum Yemek Net Komisyon (%${Math.round(COMMISSION * 100)})</span><b style="color:#38F27A;font-size:22px">₺${totalCommission}</b></div>
      <div class="metric"><span class="note">Restoranlara Ödenecek Net Hakediş (%${Math.round((1 - COMMISSION) * 100)})</span><b style="color:#FFD129">₺${totalNetToRestaurants}</b></div>
      <div class="metric"><span class="note">Kurumsal E-Posta &amp; Destek Kutusu</span><b style="font-size:14px;color:#3AF1D7">info@konumumyemek.com (${tickets.length} Talep)</b></div>
    </div>

    <h3 style="margin-top:22px;color:var(--neon)">🧾 Otomatik Komisyon (%${Math.round(COMMISSION * 100)}) &amp; e-Fatura Mutabakat Tablosu</h3>
    <p class="note">iyzico Pazaryeri (Split Payment) ve otomatik e-Fatura kesimi için şube bazlı anlık komisyon dağılımı.</p>
    <div style="margin-top:10px;display:grid;gap:8px">
      ${Object.values(byStore).map((row) => {
        const s = row.store;
        const invNo = `KYF-${dayCode}-${String(s.bayiKodu || s.id).toUpperCase()}`;
        const hasBilling = Boolean(s.taxNumber && s.iban && s.iban.length >= 10);
        return `<div class="list-item" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <b>${esc(s.branchTitle || s.id)}</b> <span class="note">(${esc(s.bayiKodu || s.id)})</span><br/>
            <span class="note" style="font-size:11px">Fatura No: <b>${esc(invNo)}</b> · VKN: ${esc(s.taxNumber || "Henüz Girilmedi")} · IBAN: ${esc(s.iban || "Henüz Girilmedi")}</span>
          </div>
          <div style="text-align:right">
            <span class="note">${row.count} Sipariş · Brüt ₺${row.gmv}</span><br/>
            <b style="color:#38F27A">Komisyon (%${Math.round(COMMISSION * 100)}): ₺${row.fee}</b> · <span style="color:#FFD129;font-weight:700">Restoran Net: ₺${row.net}</span>
            <span style="margin-left:8px;padding:3px 8px;border-radius:6px;font-size:10px;font-weight:800;background:${hasBilling ? "rgba(56,242,122,.15)" : "rgba(255,209,41,.15)"};color:${hasBilling ? "#38F27A" : "#FFD129"}">${hasBilling ? "✓ Fatura/IBAN Hazır" : "⏳ VKN/IBAN Bekleniyor"}</span>
          </div>
        </div>`;
      }).join("")}
    </div>

    <h3 style="margin-top:22px;color:var(--neon)">🏪 Kayıtlı Üye İşyerleri &amp; Doğrudan Yönetim (${stores.length} Mağaza)</h3>
    <p class="note">Instagram veya web üzerinden üye olan tüm restoranların iletişim, VKN, IBAN bilgileri ve tek tıkla mağaza görünümüne geçiş.</p>
    <div style="margin-top:10px;display:grid;gap:8px">
      ${stores.map((s) => {
        const st = storeOpenState(s.id);
        const complete = Boolean(s.taxNumber && s.iban && s.iban.length >= 10);
        return `<div class="list-item" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
          <div style="line-height:1.5">
            <b>${esc(s.branchTitle)}</b> <span style="color:var(--neon);font-family:ui-monospace,Menlo,monospace;font-size:12px">[${esc(s.bayiKodu || s.id)}]</span>
            ${st.effectiveOpen ? `<span style="color:#38F27A;font-size:11px;font-weight:800">● AÇIK</span>` : `<span style="color:#FF4272;font-size:11px;font-weight:800">● KAPALI</span>`}
            ${complete ? `<span style="color:#3AF1D7;font-size:11px;margin-left:6px">✓ Resmi Evrak Tamam</span>` : `<span style="color:#FFD129;font-size:11px;margin-left:6px">⚡ Hızlı Üye (VKN/IBAN Sonradan Girilecek)</span>`}<br/>
            <span class="note" style="font-size:11px">📧 ${esc(s.email || "—")} · 📞 ${esc(s.phone || "Belirtilmedi")} · 🏢 ${esc(s.officialTitle || "—")}</span><br/>
            <span class="note" style="font-size:11px">🏛️ Vergi Dairesi/VKN: ${esc(s.taxOffice || "—")} / ${esc(s.taxNumber || "—")} · 💳 IBAN: <span style="font-family:ui-monospace,Menlo,monospace">${esc(s.iban || "—")}</span></span>
          </div>
          <div>
            <button type="button" class="mini" data-hq-switch="${esc(s.id)}" style="border-color:var(--neon);color:var(--neon);font-weight:800">Mağazayı Denetle</button>
          </div>
        </div>`;
      }).join("")}
    </div>

    <h3 style="margin-top:22px;color:var(--neon)">💬 Web Sitesinden Gelen Destek &amp; İletişim Talepleri (info@konumumyemek.com)</h3>
    <div style="margin-top:10px;display:grid;gap:8px">
      ${tickets.length ? tickets.map((t, idx) => `
        <div class="list-item" style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
          <div>
            <b>${esc(t.name)}</b> <span class="note">(${esc(t.contact)})</span> · <span class="note" style="font-size:11px">${esc(new Date(t.createdAt || Date.now()).toLocaleString("tr-TR"))}</span>
            <div style="margin-top:4px;font-size:13px;color:var(--ink)">${esc(t.message)}</div>
          </div>
          <button type="button" class="mini" data-del-ticket="${idx}" style="color:#FF4272;border-color:rgba(255,66,114,.5)">Arşivle / Sil</button>
        </div>
      `).join("") : `<p class="note">Henüz web formundan gönderilmiş bir destek talebi yok. Restoranların veya müşterilerin <b>"💬 Bize Ulaşın / Destek Talebi"</b> butonundan yazdığı tüm mesajlar anında buraya düşer.</p>`}
    </div>
  </div>`;

  [...pane.querySelectorAll("[data-hq-switch]")].forEach((btn) => {
    btn.onclick = () => {
      switchBranch(btn.dataset.hqSwitch);
      showTab("home");
    };
  });
  [...pane.querySelectorAll("[data-del-ticket]")].forEach((btn) => {
    btn.onclick = async () => {
      const i = Number(btn.dataset.delTicket);
      if (Array.isArray(runtime.supportTickets)) {
        runtime.supportTickets.splice(i, 1);
        await persist();
        renderHq();
      }
    };
  });
}

function renderLegal() {
  const p = Object.assign({}, session || {}, (session && runtime.profiles?.[session.id]) || {});
  $("legalPane").innerHTML = `<div class="card legal">
    <h2>Restoran Üye İşyeri Sözleşmesi, Hakediş/IBAN ve KVKK Yasal Standartları</h2>
    <p class="note">konumumyemek.com tersine araç takip ve araç camından teslim (Drive-Thru / Curbside) platformu resmi hukuki metinleri.</p>
    <p><b>Veri sorumlusu ve aracı hizmet sağlayıcı:</b> Geomind Bilişim ve Yapay Zeka Teknolojileri Anonim Şirketi (VKN 3941446454). Marka: Konumum Yemek. İletişim: info@konumumyemek.com</p>

    <div style="margin:12px 0 16px 0;padding:12px 14px;border-radius:12px;background:rgba(58,241,215,.06);border:1px solid rgba(58,241,215,.3);font-size:12px;line-height:1.6">
      <b style="color:var(--neon)">Aktif Üye İşyeri Kayıt Özeti:</b><br/>
      • <b>Ticari Unvan / Şube:</b> ${esc(p.officialTitle || p.branchTitle || "—")} (${esc(p.bayiKodu || "—")})<br/>
      • <b>Vergi Dairesi &amp; VKN/TCKN:</b> ${esc(p.taxOffice || "Belirtilmedi")} / ${esc(p.taxNumber || "Belirtilmedi")}<br/>
      • <b>Kayıtlı Hakediş IBAN:</b> <span style="font-family:ui-monospace,Menlo,monospace">${esc(p.iban || "Belirtilmedi (Restoran Profili sekmesinden güncelleyiniz)")}</span>
    </div>

    <h3>1. 6698 Sayılı KVKK Aydınlatma Metni ve Veri İşleyen / Veri Sorumlusu Protokolü</h3>
    <p><b>Veri sorumlusu</b>, Konumum Yemek platformunu işleten <b>Geomind Bilişim ve Yapay Zeka Teknolojileri Anonim Şirketi</b>’dir. Üye restoran, mutfak ekranında (KDS) gördüğü plaka, ad-soyad ve yaklaşım verisi bakımından <b>veri işleyen</b> konumundadır. Müşterinin mobil uygulamadan verdiği siparişlerde <b>araç plakası</b>, <b>ad-soyad/iletişim bilgisi</b> ve <b>canlı GPS yaklaşım mesafesi</b>, 6698 sayılı KVKK m.5/2-c ("bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması") hukuki sebebine dayanarak yalnızca siparişin zamanında hazırlanması ve araç camından doğru araca teslim edilmesi için işlenir. Sipariş <b>"Camdan Teslim"</b> veya <b>"İptal"</b> olunca canlı konum akışı kesilir. Üye işyeri bu verileri üçüncü kişilerle paylaşamaz veya pazarlama amacıyla kullanamaz.</p>

    <h3>2. 6563 Sayılı ETK Kapsamında Aracı Hizmet Sağlayıcı &amp; Üye İşyeri Sözleşmesi</h3>
    <p><b>Geomind Bilişim ve Yapay Zeka Teknolojileri Anonim Şirketi</b> (marka: Konumum Yemek / konumumyemek.com), 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun kapsamında "Aracı Hizmet Sağlayıcı" sıfatıyla hareket eder. Üye İşyeri (Restoran), platformda satışa sunduğu gıda ve içecek ürünlerinin fiyat, içerik, gramaj bilgilerinin doğruluğundan, e-Arşiv / ÖKC fiş düzenleme yükümlülüğünden ve 213 sayılı Vergi Usul Kanunu uyarınca vergisel sorumluluklardan bizzat sorumludur.</p>

    <h3>3. 6493 Sayılı Kanun, Komisyon Oranı (%${Math.round(COMMISSION * 100)}) ve TR IBAN Hakediş Mutabakatı</h3>
    <p>Mobil uygulama üzerinden Kredi / Banka Kartları (Visa, Mastercard, Troy) ve Yemek Kartları (Sodexo/Pluxee, Multinet, Setcard, Metropol Card, Ticket Edenred) ile tahsil edilen sipariş tutarlarından <b>%${Math.round(COMMISSION * 100)} platform hizmet komisyonu (KDV dahil)</b> düşüldükten sonra kalan <b>Net Restoran Hakedişi</b>, Üye İşyerinin bildirdiği 26 haneli <b>TR IBAN</b> hesabına aktarılır. MASAK ve 6493 sayılı Ödeme Hizmetleri Kanunu gereğince IBAN alıcı ünvanı ile kayıtlı Vergi Kimlik Numarası (VKN/TCKN) sahibi birebir aynı tüzel veya gerçek kişi olmak zorundadır.</p>

    <h3>4. 6502 Sayılı TKHK &amp; Mesafeli Sözleşmeler Yönetmeliği m.15/1-c (İptal ve Cayma İstisnası)</h3>
    <p>Mesafeli Sözleşmeler Yönetmeliği m.15/1-c uyarınca <i>"çabuk bozulabilen veya son kullanma tarihi geçebilecek malların teslimine ilişkin sözleşmelerde"</i> hazırlık başladıktan sonra cayma hakkı kullanılamaz. Müşteri yalnızca sipariş <b>"İletildi"</b> aşamasındayken uygulama üzerinden ücretsiz iptal yapabilir. Restoran siparişi KDS ekranında <b>"Mutfağa Al"</b> olarak onayladıktan sonra gıda üretimi başladığından müşteri kaynaklı iptal yapılamaz.</p>

    <h3>5. 5996 Sayılı Gıda Güvenliği Kanunu, Alerjen ve Kalori Bildirimi</h3>
    <p>Üye İşyeri, Türk Gıda Kodeksi Etiketleme ve Tüketicileri Bilgilendirme Yönetmeliği uyarınca menüsündeki ürünlerin alerjen bilgilerini (Glüten, Süt/Laktoz, Yumurta, Fıstık, Susam, Soya, Deniz Ürünü vb.) ve kalori değerlerini "Menü &amp; Stok" sekmesinde doğru şekilde işaretlemekle ve tükenen ürünleri ("86 · Tükendi") anlık olarak kapatmakla yükümlüdür.</p>

    <h3>6. KVKK m.7 &amp; m.11 Kapsamında Mağaza Kapatma ve Veri İmha Prosedürü</h3>
    <p>Üye İşyeri dilediği zaman <b>Restoran Profili &gt; Mağazamı ve İşletme Hesabımı Kalıcı Olarak Sil</b> adımı üzerinden üyeliğini tek tıkla sonlandırabilir. Silme işlemi onaylandığında mağaza profili, menü, kampanya ve canlı takip kayıtları aktif bulut veritabanından derhal silinir ve mobil müşteri uygulamasından kaldırılır.</p>
  </div>`;
}

function printSlip(id) {
  const order = (runtime.orders || []).find((o) => o.id === id);
  if (!order) return;
  const when = orderTimeMeta(order);
  const slip = window.open("", "adisyon", "width=380,height=640");
  if (!slip) return;
  slip.document.write(`<!doctype html><title>Adisyon · ${esc(order.plate)}</title>
    <body style="font-family:ui-monospace,Menlo,monospace;padding:16px">
    <h2>konumumyemek.com</h2>
    <p><b>${esc(displayStoreName())}</b></p>
    <hr/>
    <p><b>ARAÇ PLAKA: ${esc(order.plate || "")}</b></p>
    <p>Sipariş saati: ${esc(when.clock || "—")} (${esc(when.age || "—")})</p>
    <p>Müşteri: ${esc(order.driverName || order.customer || "")}</p>
    <p>Kalemler: ${esc(order.items || "")}</p>
    <p>Ödeme: ${esc(order.payment || "")} · <b>₺${Number(order.total || 0)}</b></p>
    <hr/>
    <p>Teslimat: Araç camından teslim (0 m)</p>
    <script>window.onload=()=>window.print()<\/script>
    </body>`);
  slip.document.close();
}

async function persist(replaceOrders = false, opts = {}) {
  if (opts.pinBranch) {
    stampPinnedBranch();
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/restaurant_state?key=eq.profiles&select=payload`, {
        headers: supabaseHeaders(),
        cache: "no-store"
      });
      if (r.ok) {
        const cloudRows = await r.json();
        const cloud = cloudRows && cloudRows[0] && cloudRows[0].payload;
        if (cloud && typeof cloud === "object") {
          runtime.profiles = mergeProfilesSafe(cloud, runtime.profiles);
          stampPinnedBranch();
        }
      }
    } catch { /* keep local pin */ }
  }
  applyAllStoredPins();
  stampPinnedBranch();
  const profilesPayload = JSON.parse(JSON.stringify(runtime.profiles || {}));
  Object.keys(profilesPayload).forEach((id) => pinLastSavedBranch(id, profilesPayload[id]));
  if (lastSavedBranch && lastSavedBranch.id && lastSavedBranch.branchTitle) {
    const pid = lastSavedBranch.id;
    profilesPayload[pid] = Object.assign({}, profilesPayload[pid] || {}, {
      id: pid,
      branchTitle: lastSavedBranch.branchTitle,
      brandName: lastSavedBranch.branchTitle
    });
  }
  runtime.profiles = profilesPayload;
  Object.keys(runtime.profiles || {}).forEach((id) => {
    if (logoClearedIds[id]) {
      runtime.profiles[id].logoImage = "";
      runtime.profiles[id].hasLogo = false;
      return;
    }
    const img = readStoredLogo(id) || runtime.profiles[id].logoImage;
    if (img && String(img).slice(0, 10) === "data:image") {
      writeStoredLogo(id, img);
      runtime.profiles[id].logoImage = img;
    }
  });
  const slimProfiles = stripLogoImages(profilesPayload);
  try {
    localStorage.setItem("konumum.web.runtime", JSON.stringify({ ...runtime, profiles: slimProfiles }));
  } catch { /* quota */ }
  const nowIso = new Date().toISOString();
  const accountRows = [];
  Object.entries(slimProfiles).forEach(([id, prof]) => {
    if (prof && prof.email && prof.password) {
      const payload = { ...prof, id };
      const logoImg = readStoredLogo(id);
      if (logoImg) payload.logoImage = logoImg;
      else payload.logoImage = "";
      accountRows.push({
        key: "account:" + String(prof.email).trim().toLowerCase(),
        payload,
        updated_at: nowIso
      });
      if (prof.bayiKodu) {
        accountRows.push({
          key: "account:" + String(prof.bayiKodu).trim().toLowerCase(),
          payload,
          updated_at: nowIso
        });
      }
    }
  });
  const menusPayload = menusForPersist();
  const rows = [
    ...(Object.keys(menusPayload).length ? [{ key: "menus", payload: menusPayload, updated_at: nowIso }] : []),
    { key: "menuExtras", payload: runtime.menuExtras || {}, updated_at: nowIso },
    { key: "profiles", payload: slimProfiles, updated_at: nowIso },
    { key: "campaigns", payload: runtime.campaigns || [], updated_at: nowIso },
    { key: "supportTickets", payload: runtime.supportTickets || [], updated_at: nowIso },
    ...accountRows
  ];
  const orderStateRows = rows.map((r) => ({
    id: "__state_" + r.key,
    restaurant_id: "__system__",
    plate: "__SYS__",
    items: JSON.stringify(r.payload),
    order_status: "iptal",
    source: "system_state",
    updated_at: nowIso
  }));
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/orders?on_conflict=id`, {
      method: "POST",
      headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify(orderStateRows)
    });
  } catch { /* fallback */ }
  if (sbClient) {
    try {
      await sbClient.from("orders").upsert(orderStateRows, { onConflict: "id" });
    } catch { /* fallback */ }
  }
  try {
    const stateRes = await fetch(`${SUPABASE_URL}/rest/v1/restaurant_state?on_conflict=key`, {
      method: "POST",
      headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify(rows)
    });
    if (!stateRes.ok && sbClient) {
      await sbClient.from("restaurant_state").upsert(rows, { onConflict: "key" });
    }
  } catch {
    if (sbClient) {
      try { await sbClient.from("restaurant_state").upsert(rows, { onConflict: "key" }); } catch { /* local */ }
    }
  }
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
    try {
      await fetch("data/runtime.sync.json", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          menuExtras: runtime.menuExtras,
          menus: menusPayload,
          profiles: runtime.profiles,
          campaigns: runtime.campaigns,
          orders: runtime.orders,
          replaceOrders
        })
      });
    } catch { /* static */ }
  }
  const logoIds = new Set([...Object.keys(liveLogoById || {}), ...Object.keys(logoClearedIds || {})]);
  Object.keys(runtime.profiles || {}).forEach((id) => logoIds.add(id));
  for (const id of logoIds) {
    await persistLogoCloud(id);
  }
}

boot();
