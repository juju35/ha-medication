// ── Header ───────────────────────────────────────────────────────────────────
// A bathroom shelf (a bottle, a blister pack, a plant) over the week's pillbox and a glass of water. A day done with
// has its lid open, today's compartment is ringed until then, a missed day is ringed in red; the blister pack empties
// when a stock runs low.
export const mdScene = (days, today, low, night, animate) => {
  const line = night ? "#235059" : "#c3e2e4";
  const wood = night ? "#5b3f2c" : "#c39a6b";
  // The tiles run on under the title, up to a wide card's left edge.
  const tiles = [-6, 12, 30, 48, 66].map((y, r) => `M-900 ${y}H380${Array.from({ length: 43 }, (_, i) => `M${375 - (r % 2) * 15 - i * 30} ${y}v18`).join("")}`).join("");
  const pills = [0, 1].flatMap((r) => [0, 1, 2, 3].map((c) => `<ellipse cx="${(279 + c * 8.6).toFixed(1)}" cy="${27 + r * 9}" rx="3" ry="2.7" fill="${low ? (r === 1 && c === 3 ? "#ff8b6b" : "#8a99a3") : r === 0 && c < 2 ? "#8a99a3" : "#ff8b6b"}"/>`)).join("");
  const box = days
    .map((s, i) => {
      const x = 229.5 + i * 16.6;
      const open = s === "taken" || s === "skipped";
      const fill = open ? "#1d5a63" : s === "missed" ? "#ffe0db" : i === today ? "#fff6dc" : "#d8f3f5";
      const base = `<rect x="${x.toFixed(1)}" y="65" width="15" height="16" rx="2" fill="${fill}"/>`;
      if (s === "empty") return base;
      if (open) return `${base}<path d="M${x.toFixed(1)} 63l1.500 -10h12l1.500 10Z" fill="#8fd6de" opacity=".9"/><path d="M${(x + 4.2).toFixed(1)} 73l2.500 2.500l4.300 -5" stroke="#9fe8c0" stroke-width="1.700" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      const pulse = animate && s === "due" ? '<animate attributeName="opacity" values="1;.25;1" dur="2s" repeatCount="indefinite"/>' : "";
      const ring = s === "missed" || i === today ? `<rect class="ring" x="${(x - 0.6).toFixed(1)}" y="64.4" width="16.2" height="17.2" rx="2.5" fill="none" stroke="${s === "missed" ? "#d93a2b" : "#f0a020"}" stroke-width="2">${pulse}</rect>` : "";
      return `${base}<circle cx="${(x + 4.8).toFixed(1)}" cy="76.5" r="2.3" fill="#ff8b6b"/><ellipse cx="${(x + 10.2).toFixed(1)}" cy="76.5" rx="3" ry="1.9" fill="#fff" stroke="#9fb4bb" stroke-width=".6"/><circle cx="${(x + 7.5).toFixed(1)}" cy="71.5" r="2" fill="#e7b93d"/>${ring}`;
    })
    .join("");
  const svg = `<path d="${tiles}" stroke="${line}" stroke-width=".7" fill="none"/>
    <rect x="238" y="42" width="94" height="4" rx="1" fill="${wood}"/><path d="M248 46V50M322 46V50" stroke="${wood}" stroke-width="3"/>
    <rect x="246" y="19" width="19" height="23" rx="2.5" fill="#d9822b"/><rect x="244.5" y="12" width="22" height="7" rx="1.5" fill="${night ? "#dfe6ea" : "#fff"}" stroke="#a9b6bd" stroke-width=".7"/><rect x="246" y="25" width="19" height="11" fill="#fff8ea"/><path d="M249 28.500H262M249 32H257" stroke="#b46a1e" stroke-width="1.200"/>
    <g transform="rotate(-8 292 32)"><rect x="273" y="22" width="38" height="19" rx="2.5" fill="#b9c5cd" stroke="#93a2ac" stroke-width=".7"/>${pills}</g>
    <path d="M318 42L316.500 34H327.500L326 42Z" fill="#c9774a"/><path d="M322 34Q314 29 313 21Q321 24 322 31Q323 21 331 18Q331 28 322 34" fill="#4f9a5a"/>
    <rect x="226" y="62" width="122" height="22" rx="3" fill="${night ? "#2f7f8a" : "#3a9aa6"}"/>${box}
    <path d="M353 54H372L370 84H355Z" fill="#fff" opacity=".55"/><path d="M353.700 63H371.400L370 84H355Z" fill="#6fc3e8" opacity=".8"/><path d="M353 54H372L370 84H355Z" fill="none" stroke="#a9d3e6"/>`;
  return { svg, sky: night ? ["#12303a", "#1b3f47"] : ["#d9f0f1", "#f1fafa"], ground: night ? ["#4c3b2e", "#3a2d23"] : ["#d3b48c", "#b7966c"] };
};
