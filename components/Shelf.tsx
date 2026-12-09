"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { clockLabel, filterVendors, sampleCategories, sampleVendors, statusWord, visibleItems, type ShelfItem, type ShelfVendor, type StockStatus } from "../lib/shelf";
import "./Shelf.css";

type StockInfo = {
  minutes: number;
  clamped: "before" | "after" | null;
  forecastStart: number;
  forecastEnd: number;
  stock: { left: number; total: number; status: "in_stock" | "low" | "sold_out"; soldOutAt: number | null; perMin: number };
  slot: { deferred: number; slotsLeft: number | null; queue: number; servedPerMin: number };
  timeline: { minutes: number; left: number }[];
  label: string;
};

function ProductIcon({ name, category }: { name: string; category: number }) {
  const n = name.toLowerCase();
  let paths;
  if (/water|juice/.test(n)) paths = <path d="M12 3.5c3 3.6 5.5 6.4 5.5 9a5.5 5.5 0 0 1-11 0c0-2.6 2.5-5.4 5.5-9z" />;
  else if (category === 0 || /tea|mug/.test(n)) paths = <><path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8zM16 9h1.5a2.5 2.5 0 0 1 0 5H16M8 5.5c0-1 1-1.2 1-2.2M12 5.5c0-1 1-1.2 1-2.2" /></>;
  else if (/bag|pouch|basket/.test(n)) paths = <><path d="M5 8h14l-1 12H6L5 8zM9 9V6a3 3 0 0 1 6 0v3" /></>;
  else if (category === 1) paths = <path d="m8 4-5 4 3 4 2-2v10h8V10l2 2 3-4-5-4c-1 3-7 3-8 0z" />;
  else if (category === 2) paths = <><rect x="7" y="8" width="10" height="13" rx="2" /><path d="M9 8V4h6v4M9 14h6M12 1v3" /></>;
  else if (category === 3) paths = <><rect x="4" y="8" width="16" height="12" rx="2" /><path d="M8 8V4h3v4M14 8V4h3v4M8 14h2M14 14h2" /></>;
  else if (/candle/.test(n)) paths = <><rect x="7" y="10" width="10" height="11" rx="2" /><path d="M12 10V8c-5-1-2-5 0-7 2 2 5 6 0 7" /></>;
  else if (category === 4) paths = <><path d="M4 9h16v4H4zM6 13h12v8H6zM12 9v12M12 9C2 8 7 1 12 9c5-8 10-1 0 0" /></>;
  else if (category === 5) paths = <><path d="m3 11 9-8 9 8M6 9v12h12V9M10 21v-7h4v7" /></>;
  else if (/cable/.test(n)) paths = <path d="M6 3v6h4V3M8 9v7a4 4 0 0 0 8 0v-4M14 7h4v5h-4z" />;
  else if (/headphone|earbud/.test(n)) paths = <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="12" width="4" height="8" rx="2" /><rect x="17" y="12" width="4" height="8" rx="2" /></>;
  else if (category === 6) paths = <><rect x="6" y="2" width="12" height="20" rx="2" /><path d="M10 5h4M11 19h2" /></>;
  else if (category === 7) paths = <><path d="M3 12h18a9 9 0 0 1-18 0zM8 21h8M8 9V6M12 9V3M16 9V6" /></>;
  else paths = <><path d="m3 7 9-4 9 4v12l-9 3-9-3V7zM3 7l9 4 9-4M12 11v11M8 5l9 4" /></>;
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
}

function ShelfMark() {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 22c5 0 6-12 11-12s6 12 11 12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /><circle cx="5" cy="22" r="2.5" fill="currentColor" /><circle cx="27" cy="22" r="2.5" fill="currentColor" /><path d="M16 4v6M13 7h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" strokeLinecap="round" /></svg>;
}

type Availability = "all" | "available" | "low" | "out";
type SortOrder = "recommended" | "name" | "most";

function ProductTile({ item, category, sample }: { item: ShelfItem; category: number; sample: boolean }) {
  const pct = item.total ? Math.max(0, Math.min(100, Math.round(item.left / item.total * 100))) : 0;
  return <div className={`sh-tile ${item.status}`} title={`${item.name} — ${item.left} of ${item.total} left (${sample ? "sample" : "simulation forecast"})`}>
    <div className="sh-pic"><ProductIcon name={item.name} category={category} /></div>
    <div className="sh-name">{item.name}</div>
    <div className="sh-count"><b>{item.left}</b><span>{item.status === "out" ? "sold out" : `of ${item.total} left`}</span></div>
    <div className={`sh-bar ${item.status}`} role="meter" aria-label={`${item.name} stock remaining`} aria-valuemin={0} aria-valuemax={item.total} aria-valuenow={item.left}><i style={{ width: `${pct}%` }} /></div>
    <span className={`sh-product-status ${item.status}`}><i />{statusWord(item.status)}</span>
  </div>;
}

export default function Shelf({ embedded = false, minutes }: { embedded?: boolean; minutes?: number }) {
  const [source, setSource] = useState<"market" | "launch">("market");
  const [category, setCategory] = useState("");
  const [vendor, setVendor] = useState("");
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState<Availability>("all");
  const [sort, setSort] = useState<SortOrder>("recommended");
  const [refreshKey, setRefreshKey] = useState(0);
  const [stock, setStock] = useState<StockInfo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [queryMinutes, setQueryMinutes] = useState<number | undefined>();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!embedded) {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("minutes");
      if (raw !== null && raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0 && Number(raw) < 1440) setQueryMinutes(Number(raw));
      const isLaunch = params.get("source") === "launch";
      if (isLaunch) setSource("launch");
      const cat = params.get("cat");
      const v = params.get("vendor") || "";
      if (!isLaunch) {
        const row = sampleVendors.find((r) => r.booth === v);
        if (row) { setCategory(String(row.category)); setVendor(row.booth); }
        else if (cat !== null && cat !== "" && sampleCategories[Number(cat)]) setCategory(cat);
      }
      setSearch(params.get("q") || "");
      const stockFilter = params.get("stock");
      if (stockFilter === "available" || stockFilter === "low" || stockFilter === "out") setAvailability(stockFilter);
    }
    setReady(true);
  }, [embedded]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const controller = new AbortController();
    async function refresh() {
      if (!cancelled) setLoading(true);
      try {
        let target = minutes ?? queryMinutes;
        if (target === undefined) {
          const stateRes = await fetch("/api/state", { signal: controller.signal, cache: "no-store" });
          if (!stateRes.ok) throw new Error("Simulation clock unavailable.");
          target = (await stateRes.json()).simMinutes;
        }
        const response = await fetch(`/api/stock?minutes=${target}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Launch stock forecast unavailable.");
        const data: StockInfo = await response.json();
        if (!cancelled) { setStock(data); setError(""); }
      } catch (e) {
        if (!cancelled) { setStock(null); setError(e instanceof Error ? e.message : "Stock unavailable."); }
      } finally { if (!cancelled) setLoading(false); }
    }
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => { cancelled = true; controller.abort(); clearInterval(interval); };
  }, [minutes, queryMinutes, ready, refreshKey]);

  const forecastStatus: StockStatus = stock?.stock.status === "sold_out" ? "out" : stock?.stock.status === "low" ? "low" : "ok";
  const launchRows: ShelfVendor[] = stock ? [{ category: 0, booth: "LAUNCH", vendor: "LaluanIQ launch counter", sample: false, status: forecastStatus, items: [{ name: "Launch item (aggregate stock)", left: stock.stock.left, total: stock.stock.total, status: forecastStatus }] }] : [];
  const rows = source === "market" ? sampleVendors : launchRows;
  const categories = source === "market" ? sampleCategories : [{ name: "Launch inventory", color: "#2fa3c4" }];
  const options = rows.filter((r) => category === "" || r.category === Number(category));
  const hasFilters = !!(category || vendor || search.trim() || availability !== "all");
  const matchesStock = (item: ShelfItem) => availability === "all" || (availability === "available" ? item.left > 0 : item.status === availability);
  const itemsFor = (row: ShelfVendor) => {
    const items = visibleItems(row, vendor, search).filter(matchesStock);
    if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "most") items.sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));
    return items;
  };
  const filtered = filterVendors(rows, categories, category, vendor, search).filter((r) => itemsFor(r).length > 0);
  if (sort === "name") filtered.sort((a, b) => a.category - b.category || a.vendor.localeCompare(b.vendor));
  if (sort === "most") filtered.sort((a, b) => a.category - b.category || Math.max(...itemsFor(b).map((i) => i.left)) - Math.max(...itemsFor(a).map((i) => i.left)));
  const preview = embedded && !hasFilters && source === "market";
  const shown = preview ? filtered.slice(0, 4) : filtered;
  const products = rows.flatMap((r) => r.items);
  const low = products.filter((i) => i.status === "low").length;
  const out = products.filter((i) => i.status === "out").length;
  const resultCount = shown.reduce((n, row) => n + itemsFor(row).length, 0);
  const requested = minutes ?? queryMinutes;
  const params = new URLSearchParams();
  if (requested !== undefined) params.set("minutes", String(requested));
  if (source === "launch") params.set("source", "launch");
  if (category) params.set("cat", category);
  if (vendor) params.set("vendor", vendor);
  if (search.trim()) params.set("q", search.trim());
  if (availability !== "all") params.set("stock", availability);
  const shelfHref = `/shelf${params.size ? `?${params.toString()}` : ""}`;
  const warning = stock?.clamped === "after" ? `Your selected time is outside the forecast (${clockLabel(stock.forecastStart)}–${clockLabel(stock.forecastEnd)}). Showing the final recorded stock, not a prediction beyond the data.`
    : stock?.clamped === "before" ? `Selected time is before the forecast starts. Showing opening data at ${clockLabel(stock.forecastStart)}.` : "";

  function clearFilters() { setCategory(""); setVendor(""); setSearch(""); setAvailability("all"); setSort("recommended"); }
  function changeSource(next: "market" | "launch") { setSource(next); clearFilters(); }
  function refreshStock() { setRefreshKey((key) => key + 1); }
  const statusFilters: { value: Availability; label: string; count: number }[] = [
    { value: "all", label: "All stock", count: products.length },
    { value: "available", label: "Available", count: products.length - out },
    { value: "low", label: "Running low", count: low },
    { value: "out", label: "Sold out", count: out },
  ];

  return <section className={`shelf-ui ${embedded ? "sh-embedded" : "sh-page"}`} aria-label="Product shelf checker">
    <div className="sh-wrap">
      <header className="sh-header">
        <a className="sh-brand" href={embedded ? shelfHref : "/shelf"} aria-label="LaluanIQ shelf home"><span className="sh-brand-mark"><ShelfMark /></span><span>Laluan<span className="sh-brand-accent">IQ</span><small>THE VISITOR COMPANION</small></span></a>
        <a className="sh-ticket" href={embedded ? shelfHref : "/timed-entry"}>{embedded ? "Full shelf view" : "My ticket"} <span aria-hidden="true">↗</span></a>
      </header>

      <div className="sh-hero">
        <div className="sh-hero-copy"><span className="sh-eyebrow"><i />BROWSE BEFORE YOU WALK OVER</span><h1>What&apos;s left<br />on the shelves<span className="sh-hero-dot">.</span></h1><p>Find what you came for.<br className="sh-phone-break" /> Check the stock, then plan your next stop.</p></div>
        <div className="sh-hero-art" aria-hidden="true"><div className="sh-art-tile"><ProductIcon name="Iced latte" category={0} /></div><div className="sh-art-tile"><ProductIcon name="Tote bag" category={1} /></div><div className="sh-art-tile"><ProductIcon name="Launch item" category={-1} /></div><div className="sh-art-base" /></div>
      </div>

      <div className={`sh-card sh-forecast ${stock ? forecastStatus : ""}`}>
        <div className="sh-forecast-icon" aria-hidden="true"><ProductIcon name="Launch item" category={-1} /></div>
        <div className="sh-forecast-body">
          <div className="sh-head"><b>Launch stock <span className="sh-forecast-label">SIMULATED</span></b>{stock && <span className={`sh-pill ${forecastStatus}`}>{statusWord(forecastStatus)}</span>}</div>
          {loading && !stock && <p className="sh-muted" role="status">Loading launch stock…</p>}
          {error && <p className="sh-warning" role="alert">{error} Sample counts are not launch stock. <button type="button" onClick={refreshStock} disabled={loading}>Retry</button></p>}
          {stock && <>
            <p className="sh-muted"><strong>{stock.stock.left} / {stock.stock.total} units</strong> at {clockLabel(stock.minutes)}{requested !== undefined && requested !== stock.minutes ? ` · selected ${clockLabel(requested)}` : ""}</p>
            {warning && <p className="sh-warning">{warning}</p>}
            <details className="sh-assumptions"><summary>What this means for your visit</summary><p>Stock is not reserved by your timed-entry booking. {stock.stock.soldOutAt !== null ? `Predicted sell-out: ${clockLabel(stock.stock.soldOutAt)}.` : "No sell-out appears within this forecast."} This is a simulation, not live store inventory.</p></details>
          </>}
        </div>
        <button className="sh-refresh" type="button" onClick={refreshStock} disabled={loading} aria-label="Refresh launch stock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" /></svg></button>
      </div>

      <div className="sh-sources" role="group" aria-label="Inventory source">
        <button type="button" aria-label="Sample market · 120 products" aria-pressed={source === "market"} onClick={() => changeSource("market")}><span>Market shelves</span><small>120 products · SAMPLE</small></button>
        <button type="button" aria-label="Launch stock · data-backed" aria-pressed={source === "launch"} onClick={() => changeSource("launch")}><span>Launch inventory</span><small>Simulation data</small></button>
      </div>

      <div className="sh-summary" aria-live="polite">
        <div className="sh-stats"><div><b>{products.length - low - out}</b><span><i className="ok" />In stock</span></div><div><b>{low}</b><span><i className="low" />Running low</span></div><div><b>{out}</b><span><i className="out" />Sold out</span></div><div><b>{rows.length}</b><span>Vendors</span></div></div>
        <div className="sh-provenance"><span className="sh-sample">{source === "market" ? "SAMPLE DATA" : "SIMULATED"}</span><p>{source === "market" ? <>All 40 stalls show fixed sample figures, not live vendor counts. Launch stock is tracked separately.</> : <>One aggregate launch item from the simulation. No per-product or vendor breakdown is available.</>}</p></div>
      </div>

      <div className="sh-list-card">
        <div className="sh-browse-tools">
          <label className="sh-search"><SearchIcon /><input type="search" aria-label="Find a product or a vendor" placeholder="Find a product, vendor or stall…" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" /></label>
          <div className="sh-category-chips" role="group" aria-label="Browse categories">
            <button type="button" aria-pressed={category === ""} onClick={() => { setCategory(""); setVendor(""); }}>All categories</button>
            {categories.map((c, i) => <button key={c.name} type="button" aria-pressed={category === String(i)} onClick={() => { setCategory(String(i)); setVendor(""); }}><span style={{ background: c.color }} />{c.name}</button>)}
          </div>
          <div className="sh-filters">
            <label><span>Category</span><select aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setVendor(""); }}>
              <option value="">All categories ({rows.length})</option>
              {categories.map((c, i) => <option key={c.name} value={i}>{c.name} ({rows.filter((r) => r.category === i).length})</option>)}
            </select></label>
            <label><span>Vendor</span><select aria-label="Vendor" value={vendor} onChange={(e) => setVendor(e.target.value)}>
              <option value="">All vendors ({options.length})</option>
              {options.map((r) => <option key={r.booth} value={r.booth}>{r.vendor}{r.sample ? " (sample)" : ""}</option>)}
            </select></label>
            <label className="sh-sort"><span>Sort by</span><select aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value as SortOrder)}><option value="recommended">Availability first</option><option value="name">Name A–Z</option><option value="most">Most stock left</option></select></label>
          </div>
          <div className="sh-stock-filters" role="group" aria-label="Filter by stock status">{statusFilters.map((filter) => <button key={filter.value} type="button" aria-pressed={availability === filter.value} onClick={() => setAvailability(filter.value)}><i className={filter.value} />{filter.label}<span>{filter.count}</span></button>)}</div>
        </div>
        <div className="sh-results-header"><p aria-live="polite"><strong>{resultCount} products</strong> across {shown.length} vendors{preview ? " · preview" : ""}</p>{(hasFilters || sort !== "recommended") && <button className="sh-clear" type="button" onClick={clearFilters}>Clear filters</button>}</div>
        {categories.map((c, i) => {
          const group = shown.filter((r) => r.category === i);
          if (!group.length) return null;
          return <div className="sh-group" key={c.name} style={{ "--sh-category": c.color } as CSSProperties}>
            <h3><span />{c.name}<small>{group.length} vendors</small></h3>
            <div className="sh-stalls-grid">{group.map((r) => {
              const items = itemsFor(r);
              return <article className="sh-stall" key={r.booth} data-booth={r.booth}>
                <div className="sh-top"><div className="sh-vendor-icon" aria-hidden="true"><ProductIcon name={r.vendor} category={source === "market" ? r.category : -1} /></div><div className="sh-vendor-info"><div className="sh-vendor">{r.vendor}</div><div className="sh-sub"><span>Stall {r.booth}</span> · {items.length} product{items.length !== 1 ? "s" : ""}</div></div><span className={`sh-pill ${r.status}`}>{statusWord(r.status)}</span></div>
                <div className="sh-grid">{items.map((item) => <ProductTile key={item.name} item={item} category={source === "market" ? r.category : -1} sample={r.sample} />)}</div>
                <div className="sh-stall-note"><span className="sh-sample">{r.sample ? "Sample" : "Simulated"}</span><span>{r.sample ? "Reference counts · not live inventory" : `Forecast snapshot · ${clockLabel(stock!.minutes)}`}</span></div>
              </article>;
            })}</div>
          </div>;
        })}
        {!shown.length && <div className="sh-empty" role="status"><SearchIcon /><h3>{rows.length ? "No products found" : "No launch counts available"}</h3><p>{rows.length ? `Nothing matches ${search.trim() ? `“${search.trim()}”` : "these filters"}. Try another category or stock status.` : "The simulation feed is unavailable. Sample market counts are not a substitute."}</p>{hasFilters && <button type="button" onClick={clearFilters}>Show all products</button>}</div>}
        {preview && <div className="sh-preview"><p className="sh-muted">Showing 4 of 40 sample vendors. Search or filter to find any product.</p><a className="sh-full" href={shelfHref}>Browse all 40 vendors <span aria-hidden="true">→</span></a></div>}
        <div className="sh-legend"><span><i className="ok" />In stock</span><span><i className="low" />Running low</span><span><i className="out" />Sold out</span></div>
      </div>

      {source === "launch" && stock && <div className="sh-card sh-details">
        <h2>How the shelf empties</h2>
        <div className="sh-timeline">{stock.timeline.map((t) => <div key={t.minutes}><div className={`sh-timeline-bar ${t.left ? "ok" : "out"}`} style={{ height: Math.max(3, t.left / Math.max(1, stock.stock.total) * 54) }} /><b>{t.left}</b><span>{clockLabel(t.minutes)}</span></div>)}</div>
        <dl><div><dt>Selling rate at snapshot</dt><dd>{stock.stock.perMin} units/min</dd></div><div><dt>People holding return slots</dt><dd>{stock.slot.deferred}</dd></div><div><dt>Slots left in simulation</dt><dd>{stock.slot.slotsLeft ?? "Not available"}</dd></div></dl>
        <p className="sh-muted">A guide, not a promise — stock can run out before you walk over.</p>
      </div>}
      {!embedded && <footer className="sh-footer">LaluanIQ · Sample market + simulated launch forecast. No real purchases or stock reservations.</footer>}
    </div>
  </section>;
}
