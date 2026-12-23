// Vercel Serverless Function — Instant <1s Live Accent Switcher via Upstash Redis!
// Clicking any swatch writes the new accent to Redis and redirects right back to github.com/ShadowGrey000.

import { ACCENTS, GH_USER, setActiveAccent } from "./_lib/theme.js";

export default async function handler(req, res) {
  const accent = String(req.query?.set || "cyan").trim().toLowerCase();
  if (!ACCENTS[accent]) {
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

  // Fallback to GitHub Issue trigger only if Redis is not configured
  const issueUrl = `https://github.com/${GH_USER}/${GH_USER}/issues/new?title=theme:${accent}&body=Click+%22Create%22+to+switch+${GH_USER}%27s+system24+profile+accent+to+${accent}+%28updates+automatically+in+~15s%29.`;
  res.redirect(302, issueUrl);
}
