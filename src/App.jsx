import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Plus, X, TrendingUp, TrendingDown, Search, Pencil, Download, Upload,
  Repeat, ChevronLeft, ChevronRight, Sun, Moon, Undo2, Wallet, AlertTriangle,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */
const LIGHT = {
  paper: "#F7F3EB",
  paperLine: "#E1D8C2",
  ink: "#1E293B",
  inkSoft: "#6B7280",
  inkFaint: "#9A9488",
  income: "#2F6B4F",
  incomeSoft: "#E4EEE7",
  expense: "#A63D2F",
  expenseSoft: "#F3E5E1",
  gold: "#B8923A",
  card: "#FFFDF8",
  margin: "#C24A3C",
};

const DARK = {
  paper: "#15181E",
  paperLine: "#2C323C",
  ink: "#EDE8DC",
  inkSoft: "#A3A9B5",
  inkFaint: "#707682",
  income: "#5FB68A",
  incomeSoft: "#1D2E26",
  expense: "#E07A6B",
  expenseSoft: "#34211E",
  gold: "#D4AE5A",
  card: "#1C2028",
  margin: "#C24A3C",
};

const CHART_COLORS = [
  "#B8923A", "#2F6B4F", "#A63D2F", "#3B6EA5", "#7A5195",
  "#D08C3C", "#4C9A9A", "#8C6D46", "#C2547A", "#6B7A3A", "#5A6C8F", "#9A9488",
];

/* ------------------------------------------------------------------ */
/* Constants & helpers                                                 */
/* ------------------------------------------------------------------ */
const INCOME_CATEGORIES = ["Salary", "Freelance", "Investment", "Gift"];
const EXPENSE_CATEGORIES = [
  "Food", "Transport", "Housing", "Utilities",
  "Entertainment", "Health", "Shopping", "Other",
];
const CATEGORIES = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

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

const fmtDate = (iso) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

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
    // ignore storage failure, keep working in-memory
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
  URL.revokeObjectURL(url);
};

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;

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
/* App                                                                 */
/* ------------------------------------------------------------------ */
const emptyForm = () => ({
  description: "",
  amount: "",
  type: "expense",
  category: "Food",
  date: localISO(),
  repeat: false,
});

export default function App() {
  const [entries, setEntries] = useState(null);
  const [budgets, setBudgets] = useState({});
  const [recurring, setRecurring] = useState([]);
  const [settings, setSettings] = useState({ currency: "USD", theme: "light" });
  const [loaded, setLoaded] = useState(false);

  const [tab, setTab] = useState("overview");
  const [period, setPeriod] = useState(currentMonthKey()); // "YYYY-MM" or "all"
  const [filterType, setFilterType] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [sortBy, setSortBy] = useState("date-desc");
  const [search, setSearch] = useState("");

  const [form, setForm] = useState(emptyForm());
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState("");

  const [toast, setToast] = useState(null); // { message, undo }
  const toastTimer = useRef(null);
  const fileInput = useRef(null);

  const T = settings.theme === "dark" ? DARK : LIGHT;

  const money = useMemo(() => {
    const nf = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: settings.currency,
    });
    return (n) => nf.format(n);
  }, [settings.currency]);

  /* ---------- fonts ---------- */
  useEffect(() => {
    const l1 = document.createElement("link");
    l1.rel = "stylesheet";
    l1.href =
      "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,700;0,9..144,900;1,9..144,500&family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600&display=swap";
    document.head.appendChild(l1);
    return () => {
      document.head.removeChild(l1);
    };
  }, []);

  /* ---------- load ---------- */
  useEffect(() => {
    setEntries(readStore("ledger-entries", null) || makeSeed());
    setBudgets(readStore("ledger-budgets", {}));
    setRecurring(readStore("ledger-recurring", []));
    const saved = readStore("ledger-settings", null);
    if (saved) setSettings((s) => ({ ...s, ...saved }));
    else if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      setSettings((s) => ({ ...s, theme: "dark" }));
    }
    setLoaded(true);
  }, []);

  /* ---------- persist ---------- */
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

  /* ---------- apply due recurring entries ---------- */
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

  const expenseByCategory = useMemo(() => {
    const map = {};
    inPeriod.forEach((e) => {
      if (e.type === "expense") map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map)
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
  }, [inPeriod]);

  const incomeByCategory = useMemo(() => {
    const map = {};
    inPeriod.forEach((e) => {
      if (e.type === "income") map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map)
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
  }, [inPeriod]);

  const trend = useMemo(() => {
    const end = period === "all" ? currentMonthKey() : period;
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(end, -i));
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
  }, [allEntries, period]);

  const budgetMonth = period === "all" ? currentMonthKey() : period;
  const spentThisBudgetMonth = useMemo(() => {
    const map = {};
    allEntries.forEach((e) => {
      if (e.type === "expense" && e.date.startsWith(budgetMonth)) {
        map[e.category] = (map[e.category] || 0) + e.amount;
      }
    });
    return map;
  }, [allEntries, budgetMonth]);

  const overBudget = useMemo(
    () =>
      Object.entries(budgets).filter(
        ([cat, limit]) => limit > 0 && (spentThisBudgetMonth[cat] || 0) > limit
      ),
    [budgets, spentThisBudgetMonth]
  );

  const visibleList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inPeriod
      .filter((e) => (filterType === "all" ? true : e.type === filterType))
      .filter((e) => (filterCategory === "all" ? true : e.category === filterCategory))
      .filter(
        (e) =>
          !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)
      );
    const sorters = {
      "date-desc": (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0),
      "date-asc": (a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0),
      "amount-desc": (a, b) => b.amount - a.amount,
      "amount-asc": (a, b) => a.amount - b.amount,
    };
    return [...list].sort(sorters[sortBy]);
  }, [inPeriod, filterType, filterCategory, search, sortBy]);

  const listTotal = useMemo(
    () => visibleList.reduce((s, e) => s + (e.type === "income" ? e.amount : -e.amount), 0),
    [visibleList]
  );

  /* ---------- actions ---------- */
  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormError("");
  };

  const submitEntry = (ev) => {
    ev.preventDefault();
    const amt = parseFloat(form.amount);
    if (!form.description.trim()) return setFormError("Give the entry a description.");
    if (!form.amount || isNaN(amt) || amt <= 0)
      return setFormError("Enter an amount greater than zero.");
    if (!form.date) return setFormError("Pick a date.");

    const data = {
      date: form.date,
      description: form.description.trim(),
      category: form.category,
      type: form.type,
      amount: Math.round(amt * 100) / 100,
    };

    if (editingId) {
      setEntries((prev) => prev.map((e) => (e.id === editingId ? { ...e, ...data } : e)));
      showToast("Entry updated.");
    } else if (form.repeat) {
      const template = {
        id: uid(),
        description: data.description,
        category: data.category,
        type: data.type,
        amount: data.amount,
        day: parseInt(data.date.slice(8, 10), 10),
        startMonth: data.date.slice(0, 7),
        lastApplied: null,
      };
      setRecurring((prev) => [...prev, template]);
      showToast("Recurring entry created.");
    } else {
      setEntries((prev) => [...(prev || []), { id: uid(), ...data }]);
    }
    resetForm();
  };

  const startEdit = (e) => {
    setEditingId(e.id);
    setForm({
      description: e.description,
      amount: String(e.amount),
      type: e.type,
      category: e.category,
      date: e.date,
      repeat: false,
    });
    setFormError("");
    setTab("transactions");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeEntry = (entry) => {
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    if (editingId === entry.id) resetForm();
    showToast(`Deleted "${entry.description}".`, () => {
      setEntries((prev) => [...prev, entry]);
      setToast(null);
    });
  };

  const setType = (t) =>
    setForm((f) => {
      const valid = (t === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).includes(f.category);
      return {
        ...f,
        type: t,
        category: valid ? f.category : t === "income" ? "Salary" : "Food",
      };
    });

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
        setEntries(clean);
        setBudgets(data.budgets && typeof data.budgets === "object" ? data.budgets : {});
        setRecurring(Array.isArray(data.recurring) ? data.recurring : []);
        if (data.settings) setSettings((s) => ({ ...s, ...data.settings }));
        showToast(`Restored ${clean.length} entries.`);
      } catch {
        showToast("That file isn't a valid Ledger backup.");
      }
    };
    reader.readAsText(file);
  };

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });

  /* ---------- shared style bits ---------- */
  const eyebrow = {
    margin: "0 0 14px",
    fontSize: 11,
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: T.inkSoft,
    fontWeight: 600,
  };
  const card = { background: T.card, border: `1px solid ${T.paperLine}`, padding: "20px 24px" };
  const iconBtn = {
    border: `1px solid ${T.paperLine}`,
    background: "transparent",
    color: T.inkSoft,
    borderRadius: 3,
    padding: "6px 10px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12.5,
    fontFamily: "'Inter', sans-serif",
  };

  const categoryOptions = form.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  /* ================================================================ */
  return (
    <div
      style={{
        fontFamily: "'Inter', sans-serif",
        background: T.paper,
        color: T.ink,
        minHeight: "100vh",
      }}
    >
      <style>{`
        .ledger-input, .ledger-select {
          background: transparent;
          border: none;
          border-bottom: 1.5px solid ${T.paperLine};
          padding: 8px 2px;
          font-family: 'Inter', sans-serif;
          font-size: 14px;
          color: ${T.ink};
          outline: none;
          width: 100%;
          transition: border-color 0.15s ease;
        }
        .ledger-input:focus, .ledger-select:focus { border-bottom-color: ${T.gold}; }
        .ledger-input::placeholder { color: ${T.inkFaint}; }
        .ledger-select { cursor: pointer; }
        .ledger-select option { background: ${T.card}; color: ${T.ink}; }
        .row-hover .row-actions { opacity: 0; transition: opacity 0.15s ease; }
        .row-hover:hover .row-actions, .row-hover:focus-within .row-actions { opacity: 1; }
        @media (hover: none) { .row-hover .row-actions { opacity: 1; } }
        .tab-btn, .type-btn, .filter-tab { cursor: pointer; transition: all 0.15s ease; font-family: 'Inter', sans-serif; }
        input[type="date"] { color-scheme: ${settings.theme}; }
        button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid ${T.gold}; outline-offset: 2px; }
        .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
      `}</style>

      <div style={{ maxWidth: 820, margin: "0 auto", padding: "40px 24px 100px" }}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderBottom: `2px solid ${T.ink}`,
            paddingBottom: 16,
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: "'Fraunces', serif",
                fontWeight: 700,
                fontSize: 34,
                letterSpacing: "-0.01em",
                margin: 0,
              }}
            >
              The Ledger
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: T.inkSoft }}>
              A running record of what comes in and what goes out.
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
            <p
              style={{
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 12,
                color: T.inkSoft,
                margin: 0,
              }}
            >
              {today}
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <select
                aria-label="Currency"
                value={settings.currency}
                onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}
                style={{ ...iconBtn, appearance: "auto", background: T.card, color: T.ink }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <button
                style={iconBtn}
                aria-label="Toggle dark mode"
                onClick={() =>
                  setSettings((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))
                }
              >
                {settings.theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              <button style={iconBtn} onClick={exportCSV} title="Download all entries as CSV">
                <Download size={14} /> CSV
              </button>
              <button style={iconBtn} onClick={exportBackup} title="Download a full backup">
                <Download size={14} /> Backup
              </button>
              <button style={iconBtn} onClick={() => fileInput.current?.click()} title="Restore a backup">
                <Upload size={14} /> Restore
              </button>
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

        {/* Period navigator */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            margin: "20px 0 4px",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              style={{ ...iconBtn, padding: 6 }}
              aria-label="Previous month"
              disabled={period === "all"}
              onClick={() => setPeriod((p) => shiftMonth(p, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <span
              style={{
                fontFamily: "'Fraunces', serif",
                fontSize: 20,
                fontWeight: 700,
                minWidth: 170,
                textAlign: "center",
              }}
            >
              {period === "all" ? "All time" : monthLabel(period)}
            </span>
            <button
              style={{ ...iconBtn, padding: 6 }}
              aria-label="Next month"
              disabled={period === "all"}
              onClick={() => setPeriod((p) => shiftMonth(p, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              style={iconBtn}
              onClick={() => setPeriod(currentMonthKey())}
              disabled={period === currentMonthKey()}
            >
              This month
            </button>
            <button
              style={{
                ...iconBtn,
                background: period === "all" ? T.ink : "transparent",
                color: period === "all" ? T.paper : T.inkSoft,
              }}
              onClick={() => setPeriod(period === "all" ? currentMonthKey() : "all")}
            >
              All time
            </button>
          </div>
        </div>

        {/* Balance strip */}
        <div
          style={{
            background: T.card,
            border: `1px solid ${T.paperLine}`,
            borderLeft: `4px solid ${T.margin}`,
            padding: "28px 28px 28px 32px",
            margin: "16px 0 20px",
            backgroundImage: `repeating-linear-gradient(${T.card} 0 35px, ${T.paperLine} 35px 36px)`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 20,
            }}
          >
            <div>
              <p style={{ ...eyebrow, margin: "0 0 6px" }}>Current balance (all time)</p>
              <p
                style={{
                  margin: 0,
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontWeight: 600,
                  fontSize: 38,
                  color: overall.balance >= 0 ? T.ink : T.expense,
                  lineHeight: 1,
                  background: T.card,
                  display: "inline-block",
                  padding: "2px 6px 2px 0",
                }}
              >
                {overall.balance < 0 ? "−" : ""}
                {money(Math.abs(overall.balance))}
              </p>
            </div>
            <div style={{ display: "flex", gap: 24, background: T.card, padding: "4px 8px" }}>
              <Stat
                T={T}
                icon={<TrendingUp size={15} />}
                label="Income"
                color={T.income}
                value={money(totals.income)}
              />
              <Stat
                T={T}
                icon={<TrendingDown size={15} />}
                label="Expense"
                color={T.expense}
                value={money(totals.expense)}
              />
              <Stat
                T={T}
                icon={<Wallet size={15} />}
                label="Net"
                color={totals.net >= 0 ? T.income : T.expense}
                value={`${totals.net < 0 ? "−" : ""}${money(Math.abs(totals.net))}`}
              />
            </div>
          </div>
        </div>

        {/* Over-budget alert */}
        {overBudget.length > 0 && (
          <div
            role="alert"
            style={{
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              background: T.expenseSoft,
              border: `1px solid ${T.expense}`,
              color: T.expense,
              padding: "10px 14px",
              marginBottom: 20,
              fontSize: 13,
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Over budget in {monthLabel(budgetMonth)}:{" "}
              {overBudget
                .map(([cat, limit]) => `${cat} (${money(spentThisBudgetMonth[cat])} of ${money(limit)})`)
                .join(", ")}
              .
            </span>
          </div>
        )}

        {/* Tabs */}
        <div
          role="tablist"
          style={{ display: "flex", gap: 2, borderBottom: `1px solid ${T.paperLine}`, marginBottom: 24, overflowX: "auto" }}
        >
          {[
            { key: "overview", label: "Overview" },
            { key: "transactions", label: "Transactions" },
            { key: "budgets", label: "Budgets" },
            { key: "recurring", label: `Recurring${recurring.length ? ` (${recurring.length})` : ""}` },
          ].map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className="tab-btn"
              onClick={() => setTab(t.key)}
              style={{
                border: "none",
                background: "transparent",
                padding: "10px 16px",
                fontSize: 13.5,
                fontWeight: 500,
                color: tab === t.key ? T.ink : T.inkSoft,
                borderBottom: `2px solid ${tab === t.key ? T.gold : "transparent"}`,
                marginBottom: -1,
                whiteSpace: "nowrap",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ================= OVERVIEW ================= */}
        {tab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div className="grid-2">
              <div style={card}>
                <p style={eyebrow}>Spending by category</p>
                {expenseByCategory.length === 0 ? (
                  <Empty T={T} text="No expenses in this period." />
                ) : (
                  <Donut T={T} data={expenseByCategory} money={money} />
                )}
              </div>

              <div style={card}>
                <p style={eyebrow}>Last 6 months</p>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 150 }}>
                  {trend.rows.map((r) => (
                    <div
                      key={r.month}
                      style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%" }}
                    >
                      <div
                        style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 3, width: "100%", justifyContent: "center" }}
                        title={`${monthLabel(r.month)} — Income ${money(r.income)}, Expense ${money(r.expense)}`}
                      >
                        <div
                          style={{
                            width: "40%",
                            maxWidth: 18,
                            height: `${(r.income / trend.max) * 100}%`,
                            minHeight: r.income ? 2 : 0,
                            background: T.income,
                            borderRadius: "2px 2px 0 0",
                          }}
                        />
                        <div
                          style={{
                            width: "40%",
                            maxWidth: 18,
                            height: `${(r.expense / trend.max) * 100}%`,
                            minHeight: r.expense ? 2 : 0,
                            background: T.expense,
                            borderRadius: "2px 2px 0 0",
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: r.month === budgetMonth ? T.ink : T.inkFaint, fontWeight: r.month === budgetMonth ? 600 : 400 }}>
                        {monthLabel(r.month, true)}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 16, marginTop: 12, fontSize: 11.5, color: T.inkSoft }}>
                  <Legend color={T.income} label="Income" />
                  <Legend color={T.expense} label="Expense" />
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div style={card}>
                <p style={eyebrow}>Snapshot</p>
                <Row T={T} label="Savings rate" value={totals.savingsRate === null ? "—" : `${totals.savingsRate.toFixed(0)}%`} />
                <Row T={T} label="Transactions" value={inPeriod.length} />
                <Row
                  T={T}
                  label="Largest expense"
                  value={(() => {
                    const ex = inPeriod.filter((e) => e.type === "expense");
                    if (!ex.length) return "—";
                    const big = ex.reduce((a, b) => (b.amount > a.amount ? b : a));
                    return `${big.description} · ${money(big.amount)}`;
                  })()}
                />
                <Row
                  T={T}
                  label="Top income source"
                  value={incomeByCategory[0] ? `${incomeByCategory[0].category} · ${money(incomeByCategory[0].total)}` : "—"}
                />
              </div>

              <div style={card}>
                <p style={eyebrow}>Recent activity</p>
                {inPeriod.length === 0 ? (
                  <Empty T={T} text="Nothing posted in this period." />
                ) : (
                  [...inPeriod]
                    .sort((a, b) => (a.date < b.date ? 1 : -1))
                    .slice(0, 5)
                    .map((e) => (
                      <div
                        key={e.id}
                        style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.paperLine}`, fontSize: 13.5 }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <span style={{ color: T.inkFaint, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, marginRight: 8 }}>
                            {fmtDate(e.date)}
                          </span>
                          {e.description}
                        </span>
                        <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: e.type === "income" ? T.income : T.expense, flexShrink: 0 }}>
                          {e.type === "income" ? "+" : "−"}{money(e.amount)}
                        </span>
                      </div>
                    ))
                )}
                <button
                  style={{ ...iconBtn, marginTop: 14 }}
                  onClick={() => setTab("transactions")}
                >
                  <Plus size={14} /> Add or view all
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TRANSACTIONS ================= */}
        {tab === "transactions" && (
          <>
            <form onSubmit={submitEntry} style={{ ...card, marginBottom: 24 }}>
              <p style={eyebrow}>{editingId ? "Edit entry" : "Post a new entry"}</p>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "0 20px" }}>
                <input
                  className="ledger-input"
                  placeholder="What was it for?"
                  aria-label="Description"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
                <input
                  className="ledger-input"
                  placeholder="0.00"
                  aria-label="Amount"
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                />
              </div>

              <div style={{ display: "flex", gap: 16, marginTop: 16, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 8 }}>
                  {["income", "expense"].map((t) => {
                    const active = form.type === t;
                    const col = t === "income" ? T.income : T.expense;
                    return (
                      <button
                        type="button"
                        key={t}
                        className="type-btn"
                        onClick={() => setType(t)}
                        style={{
                          border: `1.5px solid ${active ? col : T.paperLine}`,
                          background: active ? (t === "income" ? T.incomeSoft : T.expenseSoft) : "transparent",
                          color: active ? col : T.inkSoft,
                          borderRadius: 3,
                          padding: "7px 14px",
                          fontSize: 13,
                          fontWeight: 500,
                          textTransform: "capitalize",
                        }}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>

                <select
                  className="ledger-select"
                  aria-label="Category"
                  style={{ width: 150, flex: "0 0 auto" }}
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                <input
                  type="date"
                  aria-label="Date"
                  className="ledger-select"
                  style={{ width: 150, flex: "0 0 auto", fontFamily: "'IBM Plex Mono', monospace", fontSize: 13 }}
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />

                {!editingId && (
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: T.inkSoft, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={form.repeat}
                      onChange={(e) => setForm((f) => ({ ...f, repeat: e.target.checked }))}
                    />
                    <Repeat size={13} /> Repeat monthly
                  </label>
                )}

                <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      style={{ ...iconBtn, padding: "9px 14px" }}
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      background: T.ink,
                      color: T.paper,
                      border: "none",
                      borderRadius: 3,
                      padding: "9px 18px",
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: "pointer",
                    }}
                  >
                    {editingId ? (
                      <>Save changes</>
                    ) : (
                      <>
                        <Plus size={15} /> Post entry
                      </>
                    )}
                  </button>
                </div>
              </div>
              {formError && (
                <p role="alert" style={{ margin: "10px 0 0", fontSize: 12.5, color: T.expense }}>
                  {formError}
                </p>
              )}
            </form>

            {/* Filters */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, flexWrap: "wrap", gap: 12 }}>
              <div style={{ display: "flex", gap: 4 }}>
                {[
                  { key: "all", label: "All" },
                  { key: "income", label: "Income" },
                  { key: "expense", label: "Expense" },
                ].map((f) => (
                  <button
                    key={f.key}
                    className="filter-tab"
                    onClick={() => setFilterType(f.key)}
                    style={{
                      border: "none",
                      background: filterType === f.key ? T.ink : "transparent",
                      color: filterType === f.key ? T.paper : T.inkSoft,
                      borderRadius: 3,
                      padding: "6px 13px",
                      fontSize: 12.5,
                      fontWeight: 500,
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  className="ledger-select"
                  aria-label="Filter by category"
                  style={{ width: 130, fontSize: 13 }}
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                >
                  <option value="all">All categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  className="ledger-select"
                  aria-label="Sort"
                  style={{ width: 130, fontSize: 13 }}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="date-desc">Newest first</option>
                  <option value="date-asc">Oldest first</option>
                  <option value="amount-desc">Largest first</option>
                  <option value="amount-asc">Smallest first</option>
                </select>
                <div style={{ position: "relative", width: 170 }}>
                  <Search size={14} style={{ position: "absolute", left: 6, top: "50%", transform: "translateY(-50%)", color: T.inkFaint }} />
                  <input
                    className="ledger-input"
                    placeholder="Search entries"
                    aria-label="Search entries"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ paddingLeft: 24, fontSize: 13 }}
                  />
                </div>
              </div>
            </div>

            {/* List */}
            <div style={{ borderTop: `1px solid ${T.ink}`, marginTop: 8 }}>
              {visibleList.length === 0 && (
                <div style={{ padding: "40px 4px", textAlign: "center" }}>
                  <p style={{ fontFamily: "'Fraunces', serif", fontSize: 18, margin: "0 0 4px", color: T.inkSoft }}>
                    No entries here yet.
                  </p>
                  <p style={{ fontSize: 13, color: T.inkFaint, margin: 0 }}>
                    Post one above, or adjust the month and filters.
                  </p>
                </div>
              )}
              {visibleList.map((e) => (
                <div
                  key={e.id}
                  className="row-hover"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "13px 2px",
                    borderBottom: `1px solid ${T.paperLine}`,
                    background: editingId === e.id ? T.incomeSoft : "transparent",
                  }}
                >
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.inkFaint, width: 52, flexShrink: 0 }}>
                    {fmtDate(e.date)}
                  </span>
                  <span style={{ fontSize: 14, flexShrink: 1, minWidth: 0, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {e.description}
                    {e.recurringId && <Repeat size={11} style={{ marginLeft: 6, color: T.inkFaint, verticalAlign: "middle" }} aria-label="Recurring" />}
                  </span>
                  <span style={{ fontSize: 11, color: T.inkSoft, border: `1px solid ${T.paperLine}`, borderRadius: 3, padding: "2px 8px", flexShrink: 0 }}>
                    {e.category}
                  </span>
                  <span style={{ flexGrow: 1, borderBottom: `1px dotted ${T.paperLine}`, margin: "0 4px", minWidth: 12 }} />
                  <span
                    style={{
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: 14.5,
                      fontWeight: 500,
                      color: e.type === "income" ? T.income : T.expense,
                      flexShrink: 0,
                    }}
                  >
                    {e.type === "income" ? "+" : "\u2212"}{money(e.amount)}
                  </span>
                  <span className="row-actions" style={{ display: "flex", flexShrink: 0 }}>
                    <button
                      onClick={() => startEdit(e)}
                      aria-label={`Edit entry: ${e.description}`}
                      style={{ border: "none", background: "transparent", color: T.inkFaint, cursor: "pointer", padding: 4, display: "flex" }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => removeEntry(e)}
                      aria-label={`Delete entry: ${e.description}`}
                      style={{ border: "none", background: "transparent", color: T.inkFaint, cursor: "pointer", padding: 4, display: "flex" }}
                    >
                      <X size={14} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
            {visibleList.length > 0 && (
              <p style={{ textAlign: "right", margin: "12px 2px 0", fontSize: 12.5, color: T.inkSoft }}>
                {visibleList.length} {visibleList.length === 1 ? "entry" : "entries"} · net{" "}
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: listTotal >= 0 ? T.income : T.expense }}>
                  {listTotal < 0 ? "−" : ""}{money(Math.abs(listTotal))}
                </span>
              </p>
            )}
          </>
        )}

        {/* ================= BUDGETS ================= */}
        {tab === "budgets" && (
          <div style={card}>
            <p style={eyebrow}>Monthly budgets · {monthLabel(budgetMonth)}</p>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: T.inkSoft }}>
              Set a monthly limit per category. Leave blank for no limit.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {EXPENSE_CATEGORIES.map((cat) => {
                const limit = budgets[cat] || 0;
                const spent = spentThisBudgetMonth[cat] || 0;
                const pct = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
                const over = limit > 0 && spent > limit;
                const near = limit > 0 && !over && spent / limit >= 0.8;
                const barColor = over ? T.expense : near ? T.gold : T.income;
                return (
                  <div key={cat}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, width: 110, fontWeight: 500 }}>{cat}</span>
                      <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, color: over ? T.expense : T.inkSoft, flexGrow: 1 }}>
                        {money(spent)}
                        {limit > 0 && ` of ${money(limit)}`}
                        {over && ` · ${money(spent - limit)} over`}
                        {limit > 0 && !over && ` · ${money(limit - spent)} left`}
                      </span>
                      <input
                        className="ledger-input"
                        aria-label={`${cat} monthly budget`}
                        placeholder="No limit"
                        inputMode="decimal"
                        style={{ width: 100, fontFamily: "'IBM Plex Mono', monospace", textAlign: "right" }}
                        value={budgets[cat] ?? ""}
                        onChange={(ev) => {
                          const raw = ev.target.value;
                          const v = parseFloat(raw);
                          setBudgets((b) => {
                            const next = { ...b };
                            if (raw === "" || isNaN(v) || v <= 0) delete next[cat];
                            else next[cat] = v;
                            return next;
                          });
                        }}
                      />
                    </div>
                    {limit > 0 && (
                      <div style={{ height: 6, background: T.paperLine, borderRadius: 2, overflow: "hidden", marginTop: 8 }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: barColor, transition: "width 0.3s ease" }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= RECURRING ================= */}
        {tab === "recurring" && (
          <div style={card}>
            <p style={eyebrow}>Recurring entries</p>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: T.inkSoft }}>
              These post automatically each month on the chosen day. Create one by ticking
              “Repeat monthly” when you post a new entry.
            </p>
            {recurring.length === 0 ? (
              <Empty T={T} text="No recurring entries yet." />
            ) : (
              recurring.map((r) => (
                <div
                  key={r.id}
                  className="row-hover"
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 2px", borderBottom: `1px solid ${T.paperLine}`, flexWrap: "wrap" }}
                >
                  <Repeat size={14} color={T.inkFaint} />
                  <span style={{ fontSize: 14, flexGrow: 1 }}>
                    {r.description}
                    <span style={{ color: T.inkFaint, fontSize: 12, marginLeft: 8 }}>
                      {r.category} · day {r.day} of each month
                    </span>
                  </span>
                  <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: r.type === "income" ? T.income : T.expense }}>
                    {r.type === "income" ? "+" : "−"}{money(r.amount)}
                  </span>
                  <button
                    onClick={() => {
                      setRecurring((prev) => prev.filter((x) => x.id !== r.id));
                      showToast(`Stopped "${r.description}". Past entries are kept.`, () => {
                        setRecurring((prev) => [...prev, r]);
                        setToast(null);
                      });
                    }}
                    aria-label={`Stop recurring entry: ${r.description}`}
                    style={{ border: "none", background: "transparent", color: T.inkFaint, cursor: "pointer", padding: 4, display: "flex" }}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: T.ink,
            color: T.paper,
            padding: "10px 16px",
            borderRadius: 4,
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 14,
            boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
            maxWidth: "90vw",
            zIndex: 50,
          }}
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              onClick={toast.undo}
              style={{ border: "none", background: "transparent", color: T.gold, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontSize: 13 }}
            >
              <Undo2 size={13} /> Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small presentational components                                     */
/* ------------------------------------------------------------------ */
function Stat({ T, icon, label, color, value }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color }}>
        {icon}
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>
          {label}
        </span>
      </div>
      <p style={{ margin: "4px 0 0", fontFamily: "'IBM Plex Mono', monospace", fontSize: 16, fontWeight: 500, color }}>
        {value}
      </p>
    </div>
  );
}

function Row({ T, label, value }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: `1px solid ${T.paperLine}`, fontSize: 13.5 }}>
      <span style={{ color: T.inkSoft }}>{label}</span>
      <span style={{ fontFamily: "'IBM Plex Mono', monospace", textAlign: "right" }}>{value}</span>
    </div>
  );
}

function Empty({ T, text }) {
  return <p style={{ margin: "12px 0", fontSize: 13, color: T.inkFaint }}>{text}</p>;
}

function Legend({ color, label }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ width: 10, height: 10, background: color, borderRadius: 2, display: "inline-block" }} />
      {label}
    </span>
  );
}

function Donut({ T, data, money }) {
  const total = data.reduce((s, d) => s + d.total, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Spending by category">
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={R} fill="none" stroke={T.paperLine} strokeWidth="18" />
          {data.map((d, i) => {
            const len = (d.total / total) * C;
            const seg = (
              <circle
                key={d.category}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth="18"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return seg;
          })}
        </g>
        <text x="70" y="66" textAnchor="middle" fontSize="10" fill={T.inkSoft} fontFamily="Inter, sans-serif">
          SPENT
        </text>
        <text x="70" y="84" textAnchor="middle" fontSize="12" fontWeight="600" fill={T.ink} fontFamily="'IBM Plex Mono', monospace">
          {money(total)}
        </text>
      </svg>
      <div style={{ flex: 1, minWidth: 140, display: "flex", flexDirection: "column", gap: 6 }}>
        {data.slice(0, 6).map((d, i) => (
          <div key={d.category} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: CHART_COLORS[i % CHART_COLORS.length], flexShrink: 0 }} />
            <span style={{ flexGrow: 1, color: T.inkSoft }}>{d.category}</span>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
              {((d.total / total) * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
