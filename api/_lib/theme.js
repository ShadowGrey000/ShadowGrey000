// Shared Upstash Redis + system24 accent helpers (zero external deps)

import { createHash } from "node:crypto";

export const GH_USER = "ShadowGrey000";
export const DISCORD_ID = "534623987406340106";
export const REDIS_KEY = "system24:accent";
export const VIEWS_KEY = "system24:bio:views";

export const ACCENTS = {
  cyan:   { key: "cyan",   hex: "#79c7d6", bg: "#203338", label: "cyan" },
  red:    { key: "red",    hex: "#ff4545", bg: "#351c1c", label: "red" },
  green:  { key: "green",  hex: "#50c878", bg: "#183123", label: "green" },
  purple: { key: "purple", hex: "#b388ff", bg: "#281f38", label: "purple" },
  amber:  { key: "amber",  hex: "#ffab40", bg: "#362614", label: "amber" },
};

// Own keys only: ACCENTS["constructor"] is truthy too, and would be saved as an accent without a color.
export const isAccent = (key) => Object.hasOwn(ACCENTS, key);

function getRedisCreds() {
  const url =
    process.env.SYSTEM24_THEME_KV_REST_API_URL ||
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    "";
  const readToken =
    process.env.SYSTEM24_THEME_KV_REST_API_TOKEN ||
    process.env.SYSTEM24_THEME_KV_REST_API_READ_ONLY_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    "";
  const writeToken =
    process.env.SYSTEM24_THEME_KV_REST_API_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    "";
  return { url: url.replace(/\/+$/, ""), readToken, writeToken };
}

export async function getActiveAccent(queryOverride) {
  const q = String(queryOverride || "").trim().toLowerCase();
  if (isAccent(q)) return ACCENTS[q];

  const { url, readToken } = getRedisCreds();
  if (url && readToken) {
    try {
      const res = await fetch(`${url}/get/${encodeURIComponent(REDIS_KEY)}`, {
        headers: { Authorization: `Bearer ${readToken}` },
      });
      if (res.ok) {
        const json = await res.json();
        const val = String(json?.result || "").trim().toLowerCase();
        if (isAccent(val)) return ACCENTS[val];
      }
    } catch {
      // fall through to default cyan
    }
  }
  return ACCENTS.cyan;
}

export async function setActiveAccent(accentKey) {
  const k = String(accentKey || "").trim().toLowerCase();
  if (!isAccent(k)) return { ok: false, reason: "invalid" };

  const { url, writeToken } = getRedisCreds();
  if (!url || !writeToken) return { ok: false, reason: "no_redis" };

  try {
    const res = await fetch(`${url}/set/${encodeURIComponent(REDIS_KEY)}/${encodeURIComponent(k)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
    });
    return { ok: res.ok, accent: ACCENTS[k] };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

// True once per visitor per half hour, so reloading or a script cannot run the view counter up.
// Redis keeps only a keyed hash of the address, and drops it after that half hour.
export async function isNewVisit(ip) {
  const { url, writeToken } = getRedisCreds();
  if (!url || !writeToken || !ip) return false;
  const id = createHash("sha256").update(`${writeToken}:${ip}`).digest("hex").slice(0, 32);
  try {
    const res = await fetch(`${url}/set/${encodeURIComponent(`system24:bio:seen:${id}`)}/1/NX/EX/1800`, {
      method: "POST",
      headers: { Authorization: `Bearer ${writeToken}` },
    });
    return res.ok && (await res.json())?.result === "OK";
  } catch {
    return false;
  }
}

export async function incrementBioViews(shouldIncrement = true) {
  const { url, readToken, writeToken } = getRedisCreds();
  if (!url || !readToken) return null;

  try {
    const endpoint = shouldIncrement && writeToken ? "incr" : "get";
    const token = endpoint === "incr" ? writeToken : readToken;
    const res = await fetch(`${url}/${endpoint}/${encodeURIComponent(VIEWS_KEY)}`, {
      method: endpoint === "incr" ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const num = Number(json?.result);
    return Number.isFinite(num) ? num : null;
  } catch {
    return null;
  }
}

// ?w= and ?h= set the size an SVG asks for, so one drawing fits every width of the GitHub page.
export function resizeSvg(svg, query) {
  const w = Number.parseInt(query?.w, 10), h = Number.parseInt(query?.h, 10);
  if (!(w >= 10 && w <= 1700 && h >= 10 && h <= 1700)) return svg;
  return svg.replace(/<svg ([^>]*?)width="[\d.]+" height="[\d.]+"/, `<svg $1width="${w}" height="${h}" preserveAspectRatio="none"`);
}

export function setNoCacheSvgHeaders(res) {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}
