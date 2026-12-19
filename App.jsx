import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Plus, X, TrendingUp, TrendingDown, Search, Download, Upload, Repeat,
  ChevronLeft, ChevronRight, Sun, Moon, Monitor, Undo2, Wallet, AlertTriangle,
  Home, List, PiggyBank, Settings, Trash2, Smartphone,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Constants & helpers                                                 */
/* ------------------------------------------------------------------ */
const THEME_COLORS = { light: "#F7F3EB", dark: "#15181E" };

const CHART_COLORS = [
  "#B8923A", "#2F6B4F", "#A63D2F", "#3B6EA5", "#7A5195",
  "#D08C3C", "#4C9A9A", "#8C6D46", "#C2547A", "#6B7A3A", "#5A6C8F", "#9A9488",
];

const INCOME_CATEGORIES = ["Salary", "Freelance", "Investment", "Gift"];
const EXPENSE_CATEGORIES = [
  "Food", "Transport", "Housing", "Utilities",
  "Entertainment", "Health", "Shopping", "Other",
];
const CATEGORIES = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];
const catColor = (cat) =>
  CHART_COLORS[Math.max(0, CATEGORIES.indexOf(cat)) % CHART_COLORS.length];

const CURRENCIES = ["USD", "EUR", "GBP", "ZAR", "NGN", "KES", "INR", "JPY", "CAD", "AUD"];

const uid = () => Math.random().toString(36).slice(2, 10);
const pad = (n) => String(n).padStart(2, "0");
const localISO = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const currentMonthKey = () => localISO().slice(0, 7);

const shiftMonth = (key, delta) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

const monthLabel = (key, short = false) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: short ? "short" : "long",
    year: short ? undefined : "numeric",
  });
};

const dayLabel = (iso) => {
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (iso === localISO()) return "Today";
  if (iso === localISO(yest)) return "Yesterday";
  return new Date(iso + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short",
  });
};

const shortDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

const parseAmount = (s) => parseFloat(String(s).replace(",", "."));

const makeSeed = () => {
  const mk = currentMonthKey();
  const d = (day) => `${mk}-${pad(day)}`;
  return [
    { id: uid(), date: d(1), description: "Rent", category: "Housing", type: "expense", amount: 980 },
    { id: uid(), date: d(1), description: "Monthly salary", category: "Salary", type: "income", amount: 3200 },
    { id: uid(), date: d(3), description: "Dividend payout", category: "Investment", type: "income", amount: 128.4 },
    { id: uid(), date: d(6), description: "Train pass", category: "Transport", type: "expense", amount: 45 },
    { id: uid(), date: d(8), description: "Electricity bill", category: "Utilities", type: "expense", amount: 61.5 },
    { id: uid(), date: d(9), description: "Design contract, phase 2", category: "Freelance", type: "income", amount: 650 },
    { id: uid(), date: d(10), description: "Grocery run", category: "Food", type: "expense", amount: 84.32 },
  ];
};

const readStore = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeStore = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: keep working in memory
  }
};

const downloadFile = (filename, content, mime) => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;

const vibrate = (ms = 10) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // not supported
  }
};

/* Create entries for any recurring templates that are due. */
function applyRecurring(templates) {
  const todayStr = localISO();
  const curKey = todayStr.slice(0, 7);
  const newEntries = [];
  let changed = false;

  const updated = templates.map((t) => {
    let lastApplied = t.lastApplied;
    let key = lastApplied ? shiftMonth(lastApplied, 1) : t.startMonth;
    while (key <= curKey) {
      const [y, m] = key.split("-").map(Number);
      const dim = new Date(y, m, 0).getDate();
      const date = `${key}-${pad(Math.min(t.day, dim))}`;
      if (date > todayStr) break;
      newEntries.push({
        id: uid(),
        date,
        description: t.description,
        category: t.category,
        type: t.type,
        amount: t.amount,
        recurringId: t.id,
      });
      lastApplied = key;
      key = shiftMonth(key, 1);
    }
    if (lastApplied !== t.lastApplied) changed = true;
    return { ...t, lastApplied };
  });

  return { newEntries, updated, changed };
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */
const CSS = `
.app {
  --paper:#F7F3EB; --line:#E1D8C2; --ink:#1E293B; --soft:#6B7280; --faint:#8A8478;
  --income:#2F6B4F; --income-soft:#E4EEE7; --expense:#A63D2F; --expense-soft:#F3E5E1;
  --gold:#B8923A; --card:#FFFDF8; --margin:#C24A3C; --shadow:0 6px 20px rgba(30,41,59,.18);
  font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
  background:var(--paper); color:var(--ink);
  min-height:100vh; min-height:100dvh;
  -webkit-tap-highlight-color:transparent;
}
.app[data-theme="dark"] {
  --paper:#15181E; --line:#2C323C; --ink:#EDE8DC; --soft:#A3A9B5; --faint:#8B919D;
  --income:#5FB68A; --income-soft:#1D2E26; --expense:#E07A6B; --expense-soft:#34211E;
  --gold:#D4AE5A; --card:#1C2028; --margin:#C24A3C; --shadow:0 6px 20px rgba(0,0,0,.5);
}
.app *, .app *::before, .app *::after { box-sizing:border-box; }
.app button, .app input, .app select { font-family:inherit; color:inherit; }
.app button { cursor:pointer; touch-action:manipulation; -webkit-user-select:none; user-select:none; }
.app button:disabled { opacity:.4; cursor:default; }
.app :focus-visible { outline:2px solid var(--gold); outline-offset:2px; }
.mono { font-family:'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace; }
.serif { font-family:'Fraunces',Georgia,serif; }

/* top bar */
.topbar { position:sticky; top:0; z-index:20; background:var(--paper);
  border-bottom:1px solid var(--line);
  padding:calc(env(safe-area-inset-top) + 8px) max(16px, env(safe-area-inset-right)) 8px max(16px, env(safe-area-inset-left)); }
.topbar-inner { max-width:820px; margin:0 auto; display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:44px; }
.brand h1 { margin:0; font-family:'Fraunces',Georgia,serif; font-weight:700; font-size:22px; letter-spacing:-.01em; line-height:1.1; }
.brand p { margin:2px 0 0; font-size:11.5px; color:var(--soft); display:none; }
.month-nav { display:flex; align-items:center; }
.month-label { min-width:118px; text-align:center; background:transparent; border:none; padding:10px 4px;
  font-family:'Fraunces',Georgia,serif; font-weight:700; font-size:17px; border-radius:8px; }
.icon-btn { width:44px; height:44px; display:inline-flex; align-items:center; justify-content:center;
  background:transparent; border:none; border-radius:50%; color:var(--soft); }
.icon-btn:active:not(:disabled) { background:var(--line); }

/* content */
.content { max-width:820px; margin:0 auto;
  padding:16px max(16px, env(safe-area-inset-right)) calc(150px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.stack { display:flex; flex-direction:column; gap:16px; }
.grid-2 { display:grid; grid-template-columns:repeat(auto-fit, minmax(290px,1fr)); gap:16px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px; }
.eyebrow { margin:0 0 12px; font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--soft); font-weight:600; }
.muted { color:var(--soft); font-size:13px; }
.empty { margin:10px 0; font-size:13px; color:var(--faint); }

.chips { display:flex; gap:8px; overflow-x:auto; scrollbar-width:none; padding:2px 0; -webkit-overflow-scrolling:touch; }
.chips::-webkit-scrollbar { display:none; }
.chip { flex:0 0 auto; min-height:36px; padding:0 14px; border-radius:999px; border:1px solid var(--line);
  background:transparent; color:var(--soft); font-size:13px; font-weight:500; display:inline-flex; align-items:center; gap:6px; }
.chip.active { background:var(--ink); border-color:var(--ink); color:var(--paper); }
.chip .dot { width:8px; height:8px; border-radius:50%; }

/* hero */
.hero { background:var(--card); border:1px solid var(--line); border-left:4px solid var(--margin); border-radius:12px; padding:20px 18px; }
.hero-balance { margin:0; font-family:'IBM Plex Mono',ui-monospace,monospace; font-weight:600; font-size:clamp(28px,9vw,40px); line-height:1.1; word-break:break-word; }
.hero-balance.neg { color:var(--expense); }
.stats { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-top:18px; padding-top:16px; border-top:1px dashed var(--line); }
.stat-label { display:flex; align-items:center; gap:5px; font-size:10.5px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
.stat-value { margin:4px 0 0; font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:clamp(12.5px,3.6vw,16px); font-weight:500; word-break:break-word; }

.alert { display:flex; gap:10px; align-items:flex-start; background:var(--expense-soft); border:1px solid var(--expense);
  color:var(--expense); border-radius:10px; padding:10px 12px; font-size:13px; }

/* rows */
.kv { display:flex; justify-content:space-between; gap:12px; padding:10px 0; border-bottom:1px solid var(--line); font-size:13.5px; }
.kv:last-child { border-bottom:none; }
.kv span:first-child { color:var(--soft); }
.kv span:last-child { text-align:right; }
.group-head { display:flex; justify-content:space-between; align-items:baseline; padding:14px 4px 6px; font-size:12px; color:var(--soft); font-weight:600; letter-spacing:.04em; text-transform:uppercase; }
.tx-list { background:var(--card); border:1px solid var(--line); border-radius:12px; overflow:hidden; }
.tx { width:100%; display:flex; align-items:center; gap:12px; padding:12px 14px; min-height:60px; text-align:left;
  background:transparent; border:none; border-bottom:1px solid var(--line); }
.tx:last-child { border-bottom:none; }
.tx:active { background:var(--line); }
.avatar { flex:0 0 auto; width:38px; height:38px; border-radius:50%; display:flex; align-items:center; justify-content:center;
  color:#fff; font-weight:600; font-size:14px; }
.tx-main { flex:1; min-width:0; }
.tx-title { font-size:14.5px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tx-sub { font-size:12px; color:var(--soft); margin-top:2px; display:flex; align-items:center; gap:6px; }
.tx-amt { flex:0 0 auto; font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:14.5px; font-weight:500; }
.income { color:var(--income); }
.expense { color:var(--expense); }

/* inputs */
.field { width:100%; min-height:48px; padding:10px 12px; font-size:16px; background:transparent;
  border:1.5px solid var(--line); border-radius:10px; color:var(--ink); outline:none; }
.field:focus { border-color:var(--gold); }
.field::placeholder { color:var(--faint); }
select.field { appearance:auto; }
.field-row { display:flex; gap:10px; flex-wrap:wrap; }
.field-row > * { flex:1 1 140px; }
.search-wrap { position:relative; flex:1 1 180px; }
.search-wrap svg { position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--faint); pointer-events:none; }
.search-wrap .field { padding-left:38px; }

.seg { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:4px; background:var(--line); padding:4px; border-radius:12px; }
.seg button { min-height:40px; border:none; border-radius:9px; background:transparent; color:var(--soft); font-weight:500; font-size:14px;
  display:flex; align-items:center; justify-content:center; gap:6px; }
.seg button.active { background:var(--card); color:var(--ink); box-shadow:0 1px 3px rgba(0,0,0,.15); }
.seg button.active.is-income { color:var(--income); }
.seg button.active.is-expense { color:var(--expense); }

.btn { min-height:48px; padding:0 18px; border-radius:12px; border:1.5px solid var(--line); background:transparent;
  font-size:15px; font-weight:600; display:inline-flex; align-items:center; justify-content:center; gap:8px; }
.btn-primary { background:var(--ink); border-color:var(--ink); color:var(--paper); width:100%; }
.btn-primary.is-income { background:var(--income); border-color:var(--income); color:#fff; }
.btn-primary.is-expense { background:var(--expense); border-color:var(--expense); color:#fff; }
.btn-danger { color:var(--expense); border-color:var(--expense); }
.btn-block { width:100%; justify-content:flex-start; font-weight:500; }

.toggle-row { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:48px; cursor:pointer; }
.switch { position:relative; width:46px; height:28px; border-radius:999px; background:var(--line); border:none; padding:0; flex:0 0 auto; transition:background .15s; }
.switch::after { content:""; position:absolute; top:3px; left:3px; width:22px; height:22px; border-radius:50%; background:#fff; transition:transform .15s; box-shadow:0 1px 3px rgba(0,0,0,.3); }
.switch[aria-checked="true"] { background:var(--income); }
.switch[aria-checked="true"]::after { transform:translateX(18px); }

/* budgets */
.progress { height:8px; background:var(--line); border-radius:999px; overflow:hidden; margin-top:10px; }
.progress > div { height:100%; border-radius:999px; transition:width .3s ease; }
.budget-top { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.budget-input { width:110px; min-height:40px; text-align:right; padding:6px 10px; font-size:16px; }

/* chart */
.bars { display:flex; align-items:flex-end; gap:8px; height:150px; }
.bar-col { flex:1; display:flex; flex-direction:column; align-items:center; gap:6px; height:100%; }
.bar-pair { flex:1; display:flex; align-items:flex-end; gap:3px; width:100%; justify-content:center; }
.bar { width:40%; max-width:18px; border-radius:2px 2px 0 0; }
.legend { display:flex; gap:16px; margin-top:12px; font-size:11.5px; color:var(--soft); }
.legend span { display:flex; align-items:center; gap:6px; }
.legend i { width:10px; height:10px; border-radius:2px; display:inline-block; }

/* navigation */
.bottom-nav { position:fixed; left:0; right:0; bottom:0; z-index:30; background:var(--card); border-top:1px solid var(--line);
  padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.bottom-nav-inner { max-width:560px; margin:0 auto; display:grid; grid-template-columns:repeat(4,1fr); }
.nav-btn { min-height:60px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px;
  background:transparent; border:none; font-size:11px; font-weight:500; color:var(--faint); position:relative; }
.nav-btn[aria-current="page"] { color:var(--ink); }
.nav-btn[aria-current="page"]::before { content:""; position:absolute; top:0; width:28px; height:3px; border-radius:0 0 3px 3px; background:var(--gold); }
.fab { position:fixed; z-index:31; right:max(18px, calc(50% - 392px)); bottom:calc(78px + env(safe-area-inset-bottom));
  width:58px; height:58px; border-radius:50%; border:none; background:var(--ink); color:var(--paper);
  display:flex; align-items:center; justify-content:center; box-shadow:var(--shadow); }
.fab:active { transform:scale(.94); }

/* sheet */
.backdrop { position:fixed; inset:0; z-index:60; background:rgba(0,0,0,.5); display:flex; align-items:flex-end; justify-content:center; animation:fadeIn .18s ease-out; }
.sheet { width:100%; max-width:520px; max-height:94vh; max-height:94dvh; overflow-y:auto; overscroll-behavior:contain;
  background:var(--card); border-radius:20px 20px 0 0; padding:6px 20px calc(20px + env(safe-area-inset-bottom));
  animation:slideUp .22s ease-out; box-shadow:var(--shadow); }
.sheet-handle { padding:10px 0 8px; display:flex; justify-content:center; touch-action:none; }
.sheet-handle i { width:40px; height:5px; border-radius:3px; background:var(--line); display:block; }
.sheet-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; }
.sheet-head h2 { margin:0; font-family:'Fraunces',Georgia,serif; font-size:20px; }
.amount-wrap { display:flex; align-items:baseline; justify-content:center; gap:6px; padding:14px 0 10px; }
.amount-sym { font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:22px; color:var(--soft); }
.amount-input { width:100%; max-width:260px; border:none; background:transparent; outline:none; text-align:center;
  font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:40px; font-weight:600; padding:0; min-width:0; }
.amount-input::placeholder { color:var(--line); }
.cat-grid { display:flex; flex-wrap:wrap; gap:8px; }
.sheet label.lbl { display:block; margin:16px 0 8px; font-size:11px; letter-spacing:.1em; text-transform:uppercase; color:var(--soft); font-weight:600; }
.form-error { margin:12px 0 0; font-size:13px; color:var(--expense); }

/* toast */
.toast { position:fixed; z-index:70; left:50%; transform:translateX(-50%); bottom:calc(88px + env(safe-area-inset-bottom));
  background:var(--ink); color:var(--paper); padding:12px 16px; border-radius:12px; font-size:13.5px; display:flex; align-items:center; gap:14px;
  max-width:calc(100vw - 32px); box-shadow:var(--shadow); animation:fadeIn .15s ease-out; }
.toast button { background:transparent; border:none; color:var(--gold); font-weight:600; display:flex; align-items:center; gap:4px; font-size:13.5px; min-height:32px; padding:0 4px; }
.app[data-theme="dark"] .toast button { color:#8a6a1f; }

@keyframes fadeIn { from { opacity:0 } to { opacity:1 } }
@keyframes slideUp { from { transform:translateY(40px); opacity:.6 } to { transform:none; opacity:1 } }

@media (min-width:760px) {
  .brand p { display:block; }
  .backdrop { align-items:center; }
  .sheet { border-radius:16px; }
  .month-label { font-size:19px; min-width:170px; }
}
@media (prefers-reduced-motion:reduce) {
  .app *, .app *::before, .app *::after { animation:none !important; transition:none !important; }
}
`;

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */
export default function App() {
  const [entries, setEntries] = useState(null);
  const [budgets, setBudgets] = useState({});
  const [recurring, setRecurring] = useState([]);
  const [settings, setSettings] = useState({ currency: "USD", theme: "system" });
  const [loaded, setLoaded] = useState(false);

  const [tab, setTab] = useState("home");
  const [period, setPeriod] = useState(currentMonthKey()); // "YYYY-MM" or "all"
  const [filterType, setFilterType] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [sortBy, setSortBy] = useState("date-desc");
  const [search, setSearch] = useState("");

  const [sheet, setSheet] = useState(null); // null | { entry: Entry | null }
  const [toast, setToast] = useState(null); // { message, undo }
  const [installEvt, setInstallEvt] = useState(null);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  );

  const toastTimer = useRef(null);
  const fileInput = useRef(null);

  const resolvedTheme = settings.theme === "system" ? (systemDark ? "dark" : "light") : settings.theme;

  const money = useMemo(() => {
    const nf = new Intl.NumberFormat(undefined, { style: "currency", currency: settings.currency });
    return (n) => nf.format(n);
  }, [settings.currency]);

  const currencySymbol = useMemo(() => {
    try {
      const parts = new Intl.NumberFormat(undefined, {
        style: "currency", currency: settings.currency,
      }).formatToParts(0);
      return parts.find((p) => p.type === "currency")?.value || settings.currency;
    } catch {
      return settings.currency;
    }
  }, [settings.currency]);

  /* ---------- theme plumbing ---------- */
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const h = (e) => setSystemDark(e.matches);
    mq.addEventListener?.("change", h);
    return () => mq.removeEventListener?.("change", h);
  }, []);

  useEffect(() => {
    const bg = THEME_COLORS[resolvedTheme];
    document.documentElement.style.backgroundColor = bg;
    document.documentElement.style.colorScheme = resolvedTheme;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", bg);
  }, [resolvedTheme]);

  /* ---------- install prompt ---------- */
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");

  const installApp = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try {
      await installEvt.userChoice;
    } finally {
      setInstallEvt(null);
    }
  };

  /* ---------- load / persist ---------- */
  useEffect(() => {
    setEntries(readStore("ledger-entries", null) || makeSeed());
    setBudgets(readStore("ledger-budgets", {}));
    setRecurring(readStore("ledger-recurring", []));
    const saved = readStore("ledger-settings", null);
    if (saved) {
      setSettings((s) => ({
        currency: CURRENCIES.includes(saved.currency) ? saved.currency : s.currency,
        theme: ["system", "light", "dark"].includes(saved.theme) ? saved.theme : s.theme,
      }));
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded && entries !== null) writeStore("ledger-entries", entries);
  }, [entries, loaded]);
  useEffect(() => {
    if (loaded) writeStore("ledger-budgets", budgets);
  }, [budgets, loaded]);
  useEffect(() => {
    if (loaded) writeStore("ledger-recurring", recurring);
  }, [recurring, loaded]);
  useEffect(() => {
    if (loaded) writeStore("ledger-settings", settings);
  }, [settings, loaded]);

  /* ---------- apply due recurring entries (also when the app is reopened) ---------- */
  useEffect(() => {
    if (!loaded || recurring.length === 0) return;
    const { newEntries, updated, changed } = applyRecurring(recurring);
    if (newEntries.length) {
      setEntries((prev) => {
        const list = prev || [];
        const seen = new Set(list.map((e) => `${e.recurringId}|${e.date}`));
        const add = newEntries.filter((n) => !seen.has(`${n.recurringId}|${n.date}`));
        return add.length ? [...list, ...add] : list;
      });
    }
    if (changed) setRecurring(updated);
  }, [recurring, loaded]);

  /* ---------- toast ---------- */
  const showToast = useCallback((message, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ message, undo });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* ---------- lock page scroll while the sheet is open ---------- */
  useEffect(() => {
    if (!sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheet]);

  /* ---------- derived data ---------- */
  const allEntries = entries || [];

  const overall = useMemo(() => {
    let income = 0, expense = 0;
    allEntries.forEach((e) => (e.type === "income" ? (income += e.amount) : (expense += e.amount)));
    return { income, expense, balance: income - expense };
  }, [allEntries]);

  const inPeriod = useMemo(
    () => (period === "all" ? allEntries : allEntries.filter((e) => e.date.startsWith(period))),
    [allEntries, period]
  );

  const totals = useMemo(() => {
    let income = 0, expense = 0;
    inPeriod.forEach((e) => (e.type === "income" ? (income += e.amount) : (expense += e.amount)));
    const net = income - expense;
    return { income, expense, net, savingsRate: income > 0 ? (net / income) * 100 : null };
  }, [inPeriod]);

  const sumBy = useCallback(
    (type) => {
      const map = {};
      inPeriod.forEach((e) => {
        if (e.type === type) map[e.category] = (map[e.category] || 0) + e.amount;
      });
      return Object.entries(map)
        .map(([category, total]) => ({ category, total }))
        .sort((a, b) => b.total - a.total);
    },
    [inPeriod]
  );
  const expenseByCategory = useMemo(() => sumBy("expense"), [sumBy]);
  const incomeByCategory = useMemo(() => sumBy("income"), [sumBy]);

  const budgetMonth = period === "all" ? currentMonthKey() : period;

  const trend = useMemo(() => {
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(budgetMonth, -i));
    const rows = months.map((m) => {
      let income = 0, expense = 0;
      allEntries.forEach((e) => {
        if (e.date.startsWith(m)) {
          if (e.type === "income") income += e.amount;
          else expense += e.amount;
        }
      });
      return { month: m, income, expense };
    });
    const max = rows.reduce((mx, r) => Math.max(mx, r.income, r.expense), 0) || 1;
    return { rows, max };
  }, [allEntries, budgetMonth]);

  const spentByCat = useMemo(() => {
    const map = {};
    allEntries.forEach((e) => {
      if (e.type === "expense" && e.date.startsWith(budgetMonth)) {
        map[e.category] = (map[e.category] || 0) + e.amount;
      }
    });
    return map;
  }, [allEntries, budgetMonth]);

  const overBudget = useMemo(
    () => Object.entries(budgets).filter(([cat, limit]) => limit > 0 && (spentByCat[cat] || 0) > limit),
    [budgets, spentByCat]
  );

  const budgetSummary = useMemo(() => {
    let limit = 0, spent = 0;
    Object.entries(budgets).forEach(([cat, l]) => {
      if (l > 0) {
        limit += l;
        spent += spentByCat[cat] || 0;
      }
    });
    return { limit, spent };
  }, [budgets, spentByCat]);

  const visibleList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inPeriod
      .filter((e) => filterType === "all" || e.type === filterType)
      .filter((e) => filterCategory === "all" || e.category === filterCategory)
      .filter((e) => !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q));
    const sorters = {
      "date-desc": (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0),
      "date-asc": (a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0),
      "amount-desc": (a, b) => b.amount - a.amount,
      "amount-asc": (a, b) => a.amount - b.amount,
    };
    return [...list].sort(sorters[sortBy]);
  }, [inPeriod, filterType, filterCategory, search, sortBy]);

  const groups = useMemo(() => {
    if (!sortBy.startsWith("date")) return [{ key: "all", label: null, items: visibleList }];
    const out = [];
    visibleList.forEach((e) => {
      const last = out[out.length - 1];
      if (last && last.key === e.date) last.items.push(e);
      else out.push({ key: e.date, label: dayLabel(e.date), items: [e] });
    });
    return out;
  }, [visibleList, sortBy]);

  const recent = useMemo(
    () => [...inPeriod].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5),
    [inPeriod]
  );

  /* ---------- actions ---------- */
  const openNew = () => {
    vibrate();
    setSheet({ entry: null });
  };
  const openEdit = (entry) => setSheet({ entry });
  const closeSheet = useCallback(() => setSheet(null), []);

  const removeEntry = (entry) => {
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    showToast(`Deleted "${entry.description}".`, () => {
      setEntries((prev) => [...prev, entry]);
      setToast(null);
    });
  };

  const saveFromSheet = (data, repeat) => {
    if (sheet?.entry) {
      setEntries((prev) => prev.map((e) => (e.id === sheet.entry.id ? { ...e, ...data } : e)));
      showToast("Entry updated.");
    } else if (repeat) {
      setRecurring((prev) => [
        ...prev,
        {
          id: uid(),
          description: data.description,
          category: data.category,
          type: data.type,
          amount: data.amount,
          day: parseInt(data.date.slice(8, 10), 10),
          startMonth: data.date.slice(0, 7),
          lastApplied: null,
        },
      ]);
      showToast("Recurring entry created.");
    } else {
      setEntries((prev) => [...(prev || []), { id: uid(), ...data }]);
      showToast(`Added ${data.type === "income" ? "income" : "expense"}.`);
    }
    // make sure the saved entry is visible
    if (period !== "all" && !data.date.startsWith(period)) setPeriod(data.date.slice(0, 7));
    vibrate(15);
    closeSheet();
  };

  const exportCSV = () => {
    const header = ["Date", "Description", "Category", "Type", "Amount"];
    const rows = [...allEntries]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((e) => [e.date, e.description, e.category, e.type, e.amount.toFixed(2)]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
    downloadFile(`ledger-${localISO()}.csv`, csv, "text/csv;charset=utf-8");
  };

  const exportBackup = () => {
    downloadFile(
      `ledger-backup-${localISO()}.json`,
      JSON.stringify({ version: 1, entries: allEntries, budgets, recurring, settings }, null, 2),
      "application/json"
    );
  };

  const importBackup = (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.entries)) throw new Error("bad file");
        const clean = data.entries
          .filter(
            (e) =>
              e && typeof e.description === "string" && typeof e.date === "string" &&
              (e.type === "income" || e.type === "expense") && Number.isFinite(e.amount)
          )
          .map((e) => ({ ...e, id: e.id || uid() }));
        if (!window.confirm(`Replace all current data with ${clean.length} entries from this backup?`)) return;
        setEntries(clean);
        setBudgets(data.budgets && typeof data.budgets === "object" ? data.budgets : {});
        setRecurring(Array.isArray(data.recurring) ? data.recurring : []);
        showToast(`Restored ${clean.length} entries.`);
      } catch {
        showToast("That file isn't a valid Ledger backup.");
      }
    };
    reader.readAsText(file);
  };

  const eraseAll = () => {
    if (!window.confirm("Erase all entries, budgets and recurring items on this device? This can't be undone.")) return;
    setEntries([]);
    setBudgets({});
    setRecurring([]);
    showToast("All data erased.");
  };

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });

  const signed = (n) => `${n < 0 ? "\u2212" : ""}${money(Math.abs(n))}`;
  const periodTitle = period === "all" ? "All time" : monthLabel(period);

  const NAV = [
    { key: "home", label: "Home", Icon: Home },
    { key: "activity", label: "Activity", Icon: List },
    { key: "budgets", label: "Budgets", Icon: PiggyBank },
    { key: "more", label: "More", Icon: Settings },
  ];

  const periodChips = (
    <div className="chips" role="group" aria-label="Period">
      <button
        className={`chip${period === currentMonthKey() ? " active" : ""}`}
        onClick={() => setPeriod(currentMonthKey())}
      >
        This month
      </button>
      <button className={`chip${period === "all" ? " active" : ""}`} onClick={() => setPeriod("all")}>
        All time
      </button>
    </div>
  );

  const alertBanner = overBudget.length > 0 && (
    <div className="alert" role="alert">
      <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>
        Over budget in {monthLabel(budgetMonth)}:{" "}
        {overBudget
          .map(([cat, limit]) => `${cat} (${money(spentByCat[cat])} of ${money(limit)})`)
          .join(", ")}
        .
      </span>
    </div>
  );

  /* ================================================================ */
  return (
    <div className="app" data-theme={resolvedTheme}>
      <style>{CSS}</style>

      {/* Top bar */}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <h1>The Ledger</h1>
            <p>{today}</p>
          </div>
          <div className="month-nav">
            <button
              className="icon-btn"
              aria-label="Previous month"
              disabled={period === "all"}
              onClick={() => setPeriod((p) => shiftMonth(p, -1))}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className="month-label"
              aria-label={period === "all" ? "Showing all time. Tap to show this month" : "Tap to show all time"}
              onClick={() => setPeriod((p) => (p === "all" ? currentMonthKey() : "all"))}
            >
              {period === "all" ? "All time" : monthLabel(period, true) + " " + period.slice(0, 4)}
            </button>
            <button
              className="icon-btn"
              aria-label="Next month"
              disabled={period === "all"}
              onClick={() => setPeriod((p) => shiftMonth(p, 1))}
            >
              <ChevronRight size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="content">
        {/* ================= HOME ================= */}
        {tab === "home" && (
          <div className="stack">
            {periodChips}

            <section className="hero">
              <p className="eyebrow" style={{ marginBottom: 6 }}>Balance · all time</p>
              <p className={`hero-balance${overall.balance < 0 ? " neg" : ""}`}>{signed(overall.balance)}</p>
              <div className="stats" aria-label={`Totals for ${periodTitle}`}>
                <div>
                  <div className="stat-label income"><TrendingUp size={13} /> Income</div>
                  <p className="stat-value income">{money(totals.income)}</p>
                </div>
                <div>
                  <div className="stat-label expense"><TrendingDown size={13} /> Expense</div>
                  <p className="stat-value expense">{money(totals.expense)}</p>
                </div>
                <div>
                  <div className={`stat-label ${totals.net >= 0 ? "income" : "expense"}`}><Wallet size={13} /> Net</div>
                  <p className={`stat-value ${totals.net >= 0 ? "income" : "expense"}`}>{signed(totals.net)}</p>
                </div>
              </div>
            </section>

            {alertBanner}

            <div className="grid-2">
              <div className="card">
                <p className="eyebrow">Spending by category</p>
                {expenseByCategory.length === 0 ? (
                  <p className="empty">No expenses in this period.</p>
                ) : (
                  <Donut data={expenseByCategory} money={money} />
                )}
              </div>

              <div className="card">
                <p className="eyebrow">Last 6 months</p>
                <div className="bars">
                  {trend.rows.map((r) => (
                    <div className="bar-col" key={r.month}>
                      <div
                        className="bar-pair"
                        title={`${monthLabel(r.month)}: income ${money(r.income)}, expense ${money(r.expense)}`}
                      >
                        <div
                          className="bar"
                          style={{ height: `${(r.income / trend.max) * 100}%`, minHeight: r.income ? 2 : 0, background: "var(--income)" }}
                        />
                        <div
                          className="bar"
                          style={{ height: `${(r.expense / trend.max) * 100}%`, minHeight: r.expense ? 2 : 0, background: "var(--expense)" }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: r.month === budgetMonth ? "var(--ink)" : "var(--faint)", fontWeight: r.month === budgetMonth ? 600 : 400 }}>
                        {monthLabel(r.month, true)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="legend">
                  <span><i style={{ background: "var(--income)" }} /> Income</span>
                  <span><i style={{ background: "var(--expense)" }} /> Expense</span>
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <p className="eyebrow">Snapshot · {periodTitle}</p>
                <div className="kv">
                  <span>Savings rate</span>
                  <span className="mono">{totals.savingsRate === null ? "—" : `${totals.savingsRate.toFixed(0)}%`}</span>
                </div>
                <div className="kv"><span>Transactions</span><span className="mono">{inPeriod.length}</span></div>
                <div className="kv">
                  <span>Largest expense</span>
                  <span className="mono">
                    {(() => {
                      const ex = inPeriod.filter((e) => e.type === "expense");
                      if (!ex.length) return "—";
                      const big = ex.reduce((a, b) => (b.amount > a.amount ? b : a));
                      return `${big.description} · ${money(big.amount)}`;
                    })()}
                  </span>
                </div>
                <div className="kv">
                  <span>Top income</span>
                  <span className="mono">
                    {incomeByCategory[0] ? `${incomeByCategory[0].category} · ${money(incomeByCategory[0].total)}` : "—"}
                  </span>
                </div>
              </div>

              <div className="card" style={{ padding: "18px 0 6px" }}>
                <p className="eyebrow" style={{ padding: "0 18px" }}>Recent activity</p>
                {recent.length === 0 ? (
                  <p className="empty" style={{ padding: "0 18px" }}>Nothing posted in this period.</p>
                ) : (
                  recent.map((e) => (
                    <button key={e.id} className="tx" style={{ borderRadius: 0 }} onClick={() => openEdit(e)}>
                      <span className="avatar" style={{ background: catColor(e.category) }}>{e.category[0]}</span>
                      <span className="tx-main">
                        <div className="tx-title">{e.description}</div>
                        <div className="tx-sub">{shortDate(e.date)} · {e.category}</div>
                      </span>
                      <span className={`tx-amt ${e.type}`}>
                        {e.type === "income" ? "+" : "\u2212"}{money(e.amount)}
                      </span>
                    </button>
                  ))
                )}
                <div style={{ padding: "8px 14px 12px" }}>
                  <button className="chip" onClick={() => setTab("activity")}>See all activity</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ACTIVITY ================= */}
        {tab === "activity" && (
          <div className="stack">
            {periodChips}

            <div className="chips" role="group" aria-label="Type">
              {[
                { key: "all", label: "All" },
                { key: "income", label: "Income" },
                { key: "expense", label: "Expense" },
              ].map((f) => (
                <button
                  key={f.key}
                  className={`chip${filterType === f.key ? " active" : ""}`}
                  onClick={() => setFilterType(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="field-row">
              <div className="search-wrap">
                <Search size={16} />
                <input
                  className="field"
                  type="search"
                  placeholder="Search entries"
                  aria-label="Search entries"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="field"
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="all">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="field"
                aria-label="Sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="date-desc">Newest first</option>
                <option value="date-asc">Oldest first</option>
                <option value="amount-desc">Largest first</option>
                <option value="amount-asc">Smallest first</option>
              </select>
            </div>

            {visibleList.length === 0 ? (
              <div className="card" style={{ textAlign: "center", padding: "36px 18px" }}>
                <p className="serif" style={{ fontSize: 18, margin: "0 0 4px", color: "var(--soft)" }}>No entries here yet.</p>
                <p className="muted" style={{ margin: "0 0 16px" }}>Tap + to post one, or change the month and filters.</p>
                <button className="btn" onClick={openNew}><Plus size={16} /> New entry</button>
              </div>
            ) : (
              <div>
                {groups.map((g) => {
                  const net = g.items.reduce((s, e) => s + (e.type === "income" ? e.amount : -e.amount), 0);
                  return (
                    <div key={g.key}>
                      {g.label && (
                        <div className="group-head">
                          <span>{g.label}</span>
                          <span className="mono">{signed(net)}</span>
                        </div>
                      )}
                      <div className="tx-list" style={{ marginBottom: g.label ? 0 : 0 }}>
                        {g.items.map((e) => (
                          <button key={e.id} className="tx" onClick={() => openEdit(e)} aria-label={`Edit ${e.description}`}>
                            <span className="avatar" style={{ background: catColor(e.category) }}>{e.category[0]}</span>
                            <span className="tx-main">
                              <div className="tx-title">{e.description}</div>
                              <div className="tx-sub">
                                {!g.label && <span>{shortDate(e.date)} ·</span>}
                                <span>{e.category}</span>
                                {e.recurringId && <Repeat size={11} aria-label="Recurring" />}
                              </div>
                            </span>
                            <span className={`tx-amt ${e.type}`}>
                              {e.type === "income" ? "+" : "\u2212"}{money(e.amount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <p className="muted" style={{ textAlign: "right", margin: "12px 4px 0" }}>
                  {visibleList.length} {visibleList.length === 1 ? "entry" : "entries"} · net{" "}
                  <span className={`mono ${visibleList.reduce((s, e) => s + (e.type === "income" ? e.amount : -e.amount), 0) >= 0 ? "income" : "expense"}`}>
                    {signed(visibleList.reduce((s, e) => s + (e.type === "income" ? e.amount : -e.amount), 0))}
                  </span>
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= BUDGETS ================= */}
        {tab === "budgets" && (
          <div className="stack">
            {alertBanner}
            <div className="card">
              <p className="eyebrow">Monthly budgets · {monthLabel(budgetMonth)}</p>
              {budgetSummary.limit > 0 ? (
                <>
                  <div className="budget-top">
                    <span className="mono" style={{ fontSize: 15 }}>
                      {money(budgetSummary.spent)} <span className="muted">of {money(budgetSummary.limit)}</span>
                    </span>
                    <span className={`mono ${budgetSummary.spent > budgetSummary.limit ? "expense" : "income"}`} style={{ fontSize: 13 }}>
                      {budgetSummary.spent > budgetSummary.limit
                        ? `${money(budgetSummary.spent - budgetSummary.limit)} over`
                        : `${money(budgetSummary.limit - budgetSummary.spent)} left`}
                    </span>
                  </div>
                  <div className="progress">
                    <div
                      style={{
                        width: `${Math.min((budgetSummary.spent / budgetSummary.limit) * 100, 100)}%`,
                        background: budgetSummary.spent > budgetSummary.limit ? "var(--expense)" : "var(--income)",
                      }}
                    />
                  </div>
                </>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  Set a monthly limit for any category below. Leave it blank for no limit.
                </p>
              )}
            </div>

            {EXPENSE_CATEGORIES.map((cat) => {
              const limit = budgets[cat] || 0;
              const spent = spentByCat[cat] || 0;
              const pct = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
              const over = limit > 0 && spent > limit;
              const near = limit > 0 && !over && spent / limit >= 0.8;
              const barColor = over ? "var(--expense)" : near ? "var(--gold)" : "var(--income)";
              return (
                <div className="card" key={cat} style={{ padding: "14px 16px" }}>
                  <div className="budget-top">
                    <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 500 }}>
                      <span className="avatar" style={{ background: catColor(cat), width: 30, height: 30, fontSize: 12 }}>{cat[0]}</span>
                      {cat}
                    </span>
                    <input
                      className="field budget-input mono"
                      aria-label={`${cat} monthly budget`}
                      placeholder="No limit"
                      inputMode="decimal"
                      value={budgets[cat] ?? ""}
                      onChange={(ev) => {
                        const raw = ev.target.value.replace(/[^0-9.,]/g, "");
                        const v = parseAmount(raw);
                        setBudgets((b) => {
                          const next = { ...b };
                          if (raw === "" || isNaN(v) || v <= 0) delete next[cat];
                          else next[cat] = v;
                          return next;
                        });
                      }}
                    />
                  </div>
                  <p className={`mono ${over ? "expense" : ""}`} style={{ margin: "10px 0 0", fontSize: 12.5, color: over ? undefined : "var(--soft)" }}>
                    {money(spent)}
                    {limit > 0 && ` of ${money(limit)}`}
                    {over && ` · ${money(spent - limit)} over`}
                    {limit > 0 && !over && ` · ${money(limit - spent)} left`}
                  </p>
                  {limit > 0 && (
                    <div className="progress">
                      <div style={{ width: `${pct}%`, background: barColor }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ================= MORE ================= */}
        {tab === "more" && (
          <div className="stack">
            <div className="card">
              <p className="eyebrow">Appearance</p>
              <div className="seg" role="group" aria-label="Theme">
                {[
                  { key: "system", label: "Auto", Icon: Monitor },
                  { key: "light", label: "Light", Icon: Sun },
                  { key: "dark", label: "Dark", Icon: Moon },
                ].map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    className={settings.theme === key ? "active" : ""}
                    aria-pressed={settings.theme === key}
                    onClick={() => setSettings((s) => ({ ...s, theme: key }))}
                  >
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
              <p className="eyebrow" style={{ margin: "18px 0 8px" }}>Currency</p>
              <select
                className="field"
                aria-label="Currency"
                value={settings.currency}
                onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="card">
              <p className="eyebrow">Recurring entries</p>
              <p className="muted" style={{ margin: "0 0 8px" }}>
                These post automatically each month. Create one by switching on “Repeat monthly” when you add an entry.
              </p>
              {recurring.length === 0 ? (
                <p className="empty">No recurring entries yet.</p>
              ) : (
                recurring.map((r) => (
                  <div key={r.id} className="kv" style={{ alignItems: "center" }}>
                    <span style={{ color: "var(--ink)", display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <Repeat size={14} style={{ flexShrink: 0, color: "var(--faint)" }} />
                      <span style={{ minWidth: 0 }}>
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.description}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{r.category} · day {r.day} each month</div>
                      </span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span className={`mono ${r.type}`}>{r.type === "income" ? "+" : "\u2212"}{money(r.amount)}</span>
                      <button
                        className="icon-btn"
                        aria-label={`Stop recurring entry: ${r.description}`}
                        onClick={() => {
                          setRecurring((prev) => prev.filter((x) => x.id !== r.id));
                          showToast(`Stopped "${r.description}". Past entries are kept.`, () => {
                            setRecurring((prev) => [...prev, r]);
                            setToast(null);
                          });
                        }}
                      >
                        <X size={16} />
                      </button>
                    </span>
                  </div>
                ))
              )}
            </div>

            {!isStandalone && (installEvt || isIOS) && (
              <div className="card">
                <p className="eyebrow">Install</p>
                {installEvt ? (
                  <>
                    <p className="muted" style={{ margin: "0 0 12px" }}>
                      Add The Ledger to your home screen to open it like a normal app, even offline.
                    </p>
                    <button className="btn btn-block" onClick={installApp}><Smartphone size={18} /> Install app</button>
                  </>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>
                    On iPhone or iPad: tap the Share button in Safari, then choose “Add to Home Screen”.
                  </p>
                )}
              </div>
            )}

            <div className="card">
              <p className="eyebrow">Your data</p>
              <p className="muted" style={{ margin: "0 0 12px" }}>
                Everything is stored on this device only. Make a backup before switching phones or clearing browser data.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <button className="btn btn-block" onClick={exportCSV}><Download size={18} /> Export entries (CSV)</button>
                <button className="btn btn-block" onClick={exportBackup}><Download size={18} /> Save full backup</button>
                <button className="btn btn-block" onClick={() => fileInput.current?.click()}><Upload size={18} /> Restore from backup</button>
                <button className="btn btn-block btn-danger" onClick={eraseAll}><Trash2 size={18} /> Erase all data</button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/json,.json"
                  onChange={importBackup}
                  style={{ display: "none" }}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Floating add button */}
      {!sheet && (tab === "home" || tab === "activity") && (
        <button className="fab" onClick={openNew} aria-label="Add entry">
          <Plus size={26} />
        </button>
      )}

      {/* Bottom navigation */}
      <nav className="bottom-nav" aria-label="Main">
        <div className="bottom-nav-inner">
          {NAV.map(({ key, label, Icon }) => (
            <button
              key={key}
              className="nav-btn"
              aria-current={tab === key ? "page" : undefined}
              onClick={() => {
                setTab(key);
                window.scrollTo({ top: 0 });
              }}
            >
              <Icon size={22} strokeWidth={tab === key ? 2.4 : 1.8} />
              {label}
            </button>
          ))}
        </div>
      </nav>

      {/* Entry sheet */}
      {sheet && (
        <EntrySheet
          key={sheet.entry ? sheet.entry.id : "new"}
          entry={sheet.entry}
          currencySymbol={currencySymbol}
          onSave={saveFromSheet}
          onDelete={
            sheet.entry
              ? () => {
                  removeEntry(sheet.entry);
                  closeSheet();
                }
              : null
          }
          onClose={closeSheet}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button onClick={toast.undo}><Undo2 size={14} /> Undo</button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add / edit sheet                                                    */
/* ------------------------------------------------------------------ */
function EntrySheet({ entry, currencySymbol, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() =>
    entry
      ? {
          description: entry.description,
          amount: String(entry.amount),
          type: entry.type,
          category: entry.category,
          date: entry.date,
          repeat: false,
        }
      : { description: "", amount: "", type: "expense", category: "Food", date: localISO(), repeat: false }
  );
  const [error, setError] = useState("");
  const [dragY, setDragY] = useState(0);
  const startY = useRef(null);
  const amountRef = useRef(null);

  useEffect(() => {
    if (entry) return;
    const t = setTimeout(() => amountRef.current?.focus(), 250);
    return () => clearTimeout(t);
  }, [entry]);

  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const setType = (t) =>
    setForm((f) => {
      const list = t === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      return { ...f, type: t, category: list.includes(f.category) ? f.category : list[0] };
    });

  const submit = (ev) => {
    ev.preventDefault();
    const amt = parseAmount(form.amount);
    if (!form.amount || isNaN(amt) || amt <= 0) return setError("Enter an amount greater than zero.");
    if (!form.description.trim()) return setError("Give the entry a description.");
    if (!form.date) return setError("Pick a date.");
    onSave(
      {
        date: form.date,
        description: form.description.trim(),
        category: form.category,
        type: form.type,
        amount: Math.round(amt * 100) / 100,
      },
      form.repeat
    );
  };

  const onTouchStart = (e) => {
    startY.current = e.touches[0].clientY;
  };
  const onTouchMove = (e) => {
    if (startY.current === null) return;
    setDragY(Math.max(0, e.touches[0].clientY - startY.current));
  };
  const onTouchEnd = () => {
    if (dragY > 90) onClose();
    setDragY(0);
    startY.current = null;
  };

  const categories = form.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={entry ? "Edit entry" : "New entry"}
        onSubmit={submit}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined}
      >
        <div className="sheet-handle" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <i />
        </div>
        <div className="sheet-head">
          <h2>{entry ? "Edit entry" : "New entry"}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="seg" role="group" aria-label="Type">
          {["expense", "income"].map((t) => (
            <button
              type="button"
              key={t}
              className={`${form.type === t ? "active" : ""} is-${t}`}
              aria-pressed={form.type === t}
              onClick={() => setType(t)}
              style={{ textTransform: "capitalize" }}
            >
              {t === "income" ? <TrendingUp size={15} /> : <TrendingDown size={15} />} {t}
            </button>
          ))}
        </div>

        <div className="amount-wrap">
          <span className="amount-sym">{currencySymbol}</span>
          <input
            ref={amountRef}
            className={`amount-input ${form.type}`}
            inputMode="decimal"
            placeholder="0.00"
            aria-label="Amount"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^0-9.,]/g, "") }))}
          />
        </div>

        <input
          className="field"
          placeholder="What was it for?"
          aria-label="Description"
          autoComplete="off"
          enterKeyHint="done"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />

        <label className="lbl">Category</label>
        <div className="cat-grid" role="group" aria-label="Category">
          {categories.map((c) => (
            <button
              type="button"
              key={c}
              className={`chip${form.category === c ? " active" : ""}`}
              aria-pressed={form.category === c}
              onClick={() => setForm((f) => ({ ...f, category: c }))}
            >
              <span className="dot" style={{ background: catColor(c) }} />
              {c}
            </button>
          ))}
        </div>

        <label className="lbl" htmlFor="entry-date">Date</label>
        <input
          id="entry-date"
          type="date"
          className="field mono"
          value={form.date}
          onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
        />

        {!entry && (
          <div className="toggle-row" style={{ marginTop: 8 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14.5 }}>
              <Repeat size={16} color="var(--soft)" /> Repeat monthly
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={form.repeat}
              aria-label="Repeat monthly"
              className="switch"
              onClick={() => setForm((f) => ({ ...f, repeat: !f.repeat }))}
            />
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 18 }}>
          <button type="submit" className={`btn btn-primary is-${form.type}`}>
            {entry ? "Save changes" : form.repeat ? "Create recurring entry" : "Add entry"}
          </button>
          {onDelete && (
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              <Trash2 size={16} /> Delete entry
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Donut chart                                                         */
/* ------------------------------------------------------------------ */
function Donut({ data, money }) {
  const total = data.reduce((s, d) => s + d.total, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
      <svg width="148" height="148" viewBox="0 0 140 140" role="img" aria-label="Spending by category">
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={R} fill="none" style={{ stroke: "var(--line)" }} strokeWidth="18" />
          {data.map((d) => {
            const len = (d.total / total) * C;
            const seg = (
              <circle
                key={d.category}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={catColor(d.category)}
                strokeWidth="18"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return seg;
          })}
        </g>
        <text x="70" y="64" textAnchor="middle" fontSize="9" style={{ fill: "var(--soft)" }} letterSpacing="1">
          SPENT
        </text>
        <text
          x="70"
          y="82"
          textAnchor="middle"
          fontSize={money(total).length > 10 ? 10 : 12}
          fontWeight="600"
          style={{ fill: "var(--ink)", fontFamily: "'IBM Plex Mono', monospace" }}
        >
          {money(total)}
        </text>
      </svg>
      <div style={{ flex: "1 1 140px", minWidth: 140, display: "flex", flexDirection: "column", gap: 8 }}>
        {data.slice(0, 6).map((d) => (
          <div key={d.category} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: catColor(d.category), flexShrink: 0 }} />
            <span style={{ flexGrow: 1, color: "var(--soft)" }}>{d.category}</span>
            <span className="mono">{((d.total / total) * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
