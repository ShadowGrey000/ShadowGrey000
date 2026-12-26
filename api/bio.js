// Vercel Serverless Function — Live Bio-Link State (Active Accent + Persistent Views)
// Uses the same Upstash Redis instance as the GitHub profile theme switcher.

import { getActiveAccent, incrementBioViews, isNewVisit } from "./_lib/theme.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
  res.setHeader("Access-Control-Allow-Origin", "*");

  // Vercel sets x-real-ip itself, so a caller cannot choose it.
  const shouldHit = req.query?.hit === "1" && (await isNewVisit(req.headers["x-real-ip"]));
  const [accent, views] = await Promise.all([
    getActiveAccent(req.query?.accent),
    incrementBioViews(shouldHit),
  ]);

  res.status(200).json({
    accent: accent.key,
    hex: accent.hex,
    bg: accent.bg,
    views,
  });
}
