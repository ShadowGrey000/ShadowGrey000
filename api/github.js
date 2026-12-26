// Vercel Serverless Function — Cached GitHub Profile, Repos & Activity Proxy
// Serves live @ShadowGrey000 data to the hub without tripping browser IP rate limits.

const GH_USER = "ShadowGrey000";
const CACHE_TTL_MS = 5 * 60 * 1000;
const REFRESH_TTL_MS = 60 * 1000; // the SYNC button

let memCache = null;
let memCacheAt = 0;

function ghHeaders() {
  const h = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "ShadowGrey000-system24-Hub/1.0",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");

  res.setHeader("Cache-Control", "no-store");

  // Every query string is a separate CDN entry, so any other one would skip the cache and spend the GitHub limit.
  const query = new URLSearchParams(req.query).toString();
  if (query && query !== "refresh=1") return res.status(400).json({ ok: false, error: "unknown_parameters" });
  const ttl = query ? REFRESH_TTL_MS : CACHE_TTL_MS;
  const cdnCache = `public, max-age=0, s-maxage=${ttl / 1000}`;

  const now = Date.now();
  if (memCache && now - memCacheAt < ttl) {
    res.setHeader("Cache-Control", cdnCache);
    return res.status(200).json({ ...memCache, cached: true });
  }

  try {
    const headers = ghHeaders();
    const [uRes, rRes, eRes] = await Promise.all([
      fetch(`https://api.github.com/users/${GH_USER}`, { headers }),
      fetch(`https://api.github.com/users/${GH_USER}/repos?per_page=100&sort=updated`, { headers }),
      fetch(`https://api.github.com/users/${GH_USER}/events/public?per_page=15`, { headers }),
    ]);

    if (!uRes.ok || !rRes.ok) {
      if (memCache) return res.status(200).json({ ...memCache, stale: true });
      return res.status(502).json({ ok: false, error: `github_${uRes.status}_${rRes.status}` });
    }

    const userRaw = await uRes.json();
    const reposRaw = await rRes.json();
    const eventsRaw = eRes.ok ? await eRes.json() : [];

    const payload = {
      ok: true,
      cached: false,
      fetchedAt: new Date().toISOString(),
      user: {
        login: userRaw.login,
        public_repos: userRaw.public_repos,
        followers: userRaw.followers,
        following: userRaw.following,
      },
      repos: (Array.isArray(reposRaw) ? reposRaw : [])
        .filter((r) => !r.fork)
        .map((r) => ({
          name: r.name,
          description: r.description,
          language: r.language,
          stargazers_count: r.stargazers_count,
          size: r.size,
          topics: r.topics || [],
          html_url: r.html_url,
          pushed_at: r.pushed_at,
        })),
      events: (Array.isArray(eventsRaw) ? eventsRaw : [])
        .filter((e) => e.type === "PushEvent")
        .slice(0, 5)
        .map((e) => ({
          type: e.type,
          repo: e.repo?.name || "",
          created_at: e.created_at,
          message: e.payload?.commits?.[0]?.message?.split("\n")[0] || "Pushed update",
        })),
    };

    memCache = payload;
    memCacheAt = now;
    res.setHeader("Cache-Control", cdnCache);
    return res.status(200).json(payload);
  } catch (err) {
    if (memCache) return res.status(200).json({ ...memCache, stale: true });
    return res.status(500).json({ ok: false, error: String(err?.message || "fetch_failed") });
  }
};
