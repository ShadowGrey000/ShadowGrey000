// Vercel Serverless Function — Instant <1s Live Accent Switcher via Upstash Redis!
// Clicking any swatch writes the new accent to Redis and redirects right back to github.com/ShadowGrey000.

import { GH_USER, isAccent, setActiveAccent } from "./_lib/theme.js";

export default async function handler(req, res) {
  const accent = String(req.query?.set || "cyan").trim().toLowerCase();
  if (!isAccent(accent)) {
    res.redirect(302, `https://github.com/${GH_USER}`);
    return;
  }

  const saved = await setActiveAccent(accent);
  if (saved.ok) {
    // Cache-busting query string on GitHub profile URL encourages browser reload with fresh images
    res.setHeader("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
    res.redirect(302, `https://github.com/${GH_USER}?theme=${accent}`);
    return;
  }

  // Redis is not configured or did not answer: go back without a change
  res.redirect(302, `https://github.com/${GH_USER}`);
}
