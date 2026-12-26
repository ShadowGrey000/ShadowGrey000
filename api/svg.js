import fs from "node:fs";
import path from "node:path";
import { ACCENTS, GH_USER, getActiveAccent, setNoCacheSvgHeaders } from "./_lib/theme.js";

const ALLOWED_PARTS = new Set([
  "bar-left",
  "bar-right",
  "swatch-cyan",
  "swatch-red",
  "swatch-green",
  "swatch-purple",
  "swatch-amber",
  "header-main",
  "telemetry",
  "topology",
  "projects-header",
  "repo-1",
  "repo-2",
  "repo-3",
  "repo-4",
  "repo-5",
  "repo-6",
  "repo-7",
  "repo-8",
  "activity-header",
  "activity-log",
  "uplinks-header",
  "uplink-1",
  "uplink-2",
  "uplink-3",
  "uplink-4",
  "statusline",
  "snake-dark",
  "snake-light",
]);

const snakeCache = new Map();
const SNAKE_TTL_MS = 10 * 60 * 1000;

function renderSwatchSvg(swatchKey, activeKey) {
  const a = ACCENTS[swatchKey];
  const isAct = swatchKey === activeKey;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="62" height="32" viewBox="0 0 62 32">
  <rect width="62" height="32" fill="#0c0c0c"/>
  <line x1="0" y1="0.75" x2="62" y2="0.75" stroke="#323232" stroke-width="1.5"/>
  <line x1="0" y1="31.25" x2="62" y2="31.25" stroke="#242424" stroke-width="1"/>
  <rect x="2" y="5" width="58" height="22" fill="${isAct ? a.bg : "#141414"}" stroke="${isAct ? a.hex : "#323232"}" stroke-width="${isAct ? "1.3" : "1"}"/>
  <rect x="7" y="12" width="7" height="7" fill="${a.hex}"/>
  <text x="18" y="19.5" fill="${isAct ? a.hex : "#969696"}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="9.5" font-weight="${isAct ? "700" : "500"}">${a.label}</text>
</svg>`;
}

async function loadAssetSvg(part) {
  const filePath = path.join(process.cwd(), "assets", `${part}.svg`);
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    const res = await fetch(`https://raw.githubusercontent.com/${GH_USER}/${GH_USER}/main/assets/${part}.svg`);
    if (!res.ok) throw new Error(`Missing asset ${part}`);
    return res.text();
  }
}

async function loadSnakeSvg(variant) {
  const now = Date.now();
  const cached = snakeCache.get(variant);
  if (cached && now - cached.ts < SNAKE_TTL_MS) return cached.svg;

  const file = variant === "snake-light" ? "github-contribution-grid-snake.svg" : "github-contribution-grid-snake-dark.svg";
  const res = await fetch(`https://raw.githubusercontent.com/${GH_USER}/${GH_USER}/output/${file}`);
  if (!res.ok) throw new Error(`Missing snake ${variant}`);
  const svg = await res.text();
  snakeCache.set(variant, { ts: now, svg });
  return svg;
}

function recolorSystem24Svg(svg, active) {
  // Single-pass replacement so no accent color ever collides with another preset
  const hexRegex = /#(?:79c7d6|ff4545|50c878|b388ff|ffab40)/gi;
  const bgRegex = /#(?:203338|351c1c|183123|281f38|362614)/gi;
  let out = svg.replace(hexRegex, active.hex).replace(bgRegex, active.bg);
  out = out.replace(/accent:(\s*)(cyan|red|green|purple|amber)/gi, `accent:$1${active.key}`);
  return out;
}

export default async function handler(req, res) {
  const part = String(req.query?.part || "").trim().toLowerCase();
  if (!ALLOWED_PARTS.has(part)) {
    res.status(400).send("Invalid SVG part");
    return;
  }

  const active = await getActiveAccent(req.query?.accent);
  setNoCacheSvgHeaders(res);

  if (part.startsWith("swatch-")) {
    const swatchKey = part.slice("swatch-".length);
    res.status(200).send(renderSwatchSvg(swatchKey, active.key));
    return;
  }

  try {
    if (part === "snake-dark" || part === "snake-light") {
      const rawSnake = await loadSnakeSvg(part);
      const tinted = recolorSystem24Svg(rawSnake, active);
      res.status(200).send(tinted);
      return;
    }

    const raw = await loadAssetSvg(part);
    const tinted = recolorSystem24Svg(raw, active);
    res.status(200).send(tinted);
  } catch (err) {
    res.status(404).send(`SVG error: ${err.message}`);
  }
}
