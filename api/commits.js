// Vercel Serverless Function — commits per public repo over the last 30 days (sets the Mainframe tower heights).
// It costs one GitHub call per repo, so the CDN keeps the answer for an hour, across cold starts too.

const GH_USER = "ShadowGrey000";
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  // Every query string is a separate CDN entry, so an extra one would skip the cache and spend the GitHub limit.
  if (Object.keys(req.query || {}).length) return res.status(400).json({ ok: false, error: "no_parameters" });

  const headers = { "Accept": "application/vnd.github+json", "User-Agent": "system24-hub" };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  try {
    const list = await fetch(`https://api.github.com/users/${GH_USER}/repos?per_page=100`, { headers });
    if (!list.ok) return res.status(502).json({ ok: false, error: `github_${list.status}` });
    const repos = (await list.json()).filter((r) => !r.fork && r.name !== GH_USER);
    // Whole days keep the window steady between calls.
    const since = new Date(Math.floor((Date.now() - WINDOW_MS) / 86400000) * 86400000);

    const counts = await Promise.all(repos.map(async (r) => {
      if (new Date(r.pushed_at) < since) return [r.name, 0];
      const c = await fetch(`https://api.github.com/repos/${GH_USER}/${r.name}/commits?per_page=1&since=${since.toISOString()}`, { headers });
      if (!c.ok) throw new Error(`github_${c.status}`);
      // One commit per page, so the number of the last page is the number of commits.
      const last = /[?&]page=(\d+)>; rel="last"/.exec(c.headers.get("link") || "");
      return [r.name, last ? Number(last[1]) : (await c.json()).length];
    }));

    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({ ok: true, days: 30, commits: Object.fromEntries(counts) });
  } catch (err) {
    return res.status(502).json({ ok: false, error: String(err?.message || "fetch_failed") });
  }
}
