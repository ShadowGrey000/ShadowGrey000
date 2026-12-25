// Vercel Serverless Function — IRT Music Resolver + Live YouTube Playlist Feed
// 1. /api/music?q=<song>+<artist> -> resolves YouTube videoId for live Spotify IRT sync
// 2. /api/music?playlist=<id>     -> fetches live public playlist tracks via YouTube RSS

const DEFAULT_PLAYLIST = "PLlZJDx3lGd1Ho-W182ARbeEnzPuXfUzcm";

const FALLBACK_ANGELCORE = [
  { id: "mROJbdVLIVo", title: "Angelcore mix // LONOWN, DJ Anemia, MitroWave", artist: "MitroWave" },
  { id: "BYJYAgsHtWI", title: "Deathwish", artist: "akiaura" },
  { id: "svOikjDWGsY", title: "coldshade (Slowed)", artist: "LONOWN" },
  { id: "CvG7IIBq2nA", title: "abandoned (Slowed)", artist: "ANGUISH" },
  { id: "ZTsS49zN3_A", title: "Collapse", artist: "Amotti" },
  { id: "oIGh6RCQAWA", title: "soul eater", artist: "Novulent" },
  { id: "FmtRm0z32ZA", title: "addiction (slowed & reverb)", artist: "LONOWN, Asenssia" },
  { id: "TpPhqbFu1Xc", title: "tower of memories x scars (slowed)", artist: "sn" },
  { id: "0G3xwKGlfoc", title: "addiction", artist: "LONOWN" },
  { id: "0Y0inFWyPdQ", title: "GLOW (Slowed)", artist: "MXZI" },
  { id: "mjBTXHrKvGE", title: "back to life (slowed)", artist: "bulletrain" },
  { id: "teO3V3Mb83Q", title: "snobbery (Super Slowed)", artist: "lonown" },
  { id: "bRva0Y6Tk98", title: "UNKNOWN (Super Slowed)", artist: "N!GHTvisiøn" },
  { id: "T7Z-VdEUdcY", title: "bleed", artist: "Amotti" },
];

function decodeXml(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function cleanArtist(name) {
  return decodeXml(name).replace(/\s*-\s*Topic$/i, "").trim();
}

async function fetchPlaylist(playlistId) {
  const safeId = String(playlistId || DEFAULT_PLAYLIST).replace(/[^a-zA-Z0-9_-]/g, "");
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(safeId)}`, {
      headers: { "User-Agent": "ShadowGrey000-system24/1.0" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const feedTitle = decodeXml(xml.match(/<title>([^<]+)<\/title>/)?.[1] || "Angelcore");
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
    const tracks = entries
      .map((m) => {
        const block = m[1];
        const id = block.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/)?.[1];
        const title = decodeXml(block.match(/<title>([^<]+)<\/title>/)?.[1] || "");
        const artist = cleanArtist(block.match(/<author>[\s\S]*?<name>([^<]+)<\/name>/)?.[1] || "");
        return id ? { id, title, artist } : null;
      })
      .filter(Boolean);
    if (tracks.length > 0) {
      return { ok: true, live: true, playlistId: safeId, title: feedTitle, tracks };
    }
  } catch {
    // fall through to baked-in Angelcore snapshot
  }
  return {
    ok: true,
    live: false,
    playlistId: safeId,
    title: "🎵 Angelcore",
    tracks: FALLBACK_ANGELCORE,
  };
}

function findFirstVideoRenderer(node) {
  if (!node || typeof node !== "object") return null;
  if (node.videoRenderer && typeof node.videoRenderer.videoId === "string") {
    return node.videoRenderer;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findFirstVideoRenderer(item);
      if (hit) return hit;
    }
    return null;
  }
  for (const key of Object.keys(node)) {
    const hit = findFirstVideoRenderer(node[key]);
    if (hit) return hit;
  }
  return null;
}

async function resolveSongVideoId(query) {
  const q = String(query || "").trim().slice(0, 140);
  if (!q) return null;

  // 1. Optional YouTube Data API v3 key if configured in Vercel env
  const apiKey = process.env.YOUTUBE_API_KEY || "";
  if (apiKey) {
    try {
      const r = await fetch(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=1&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`
      );
      if (r.ok) {
        const j = await r.json();
        const item = j?.items?.[0];
        if (item?.id?.videoId) {
          return {
            videoId: item.id.videoId,
            title: item.snippet?.title || q,
            author: item.snippet?.channelTitle || "",
          };
        }
      }
    } catch {}
  }

  // 2. Public YouTube InnerTube WEB search endpoint (no consent wall, JSON response)
  try {
    const r = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB",
            clientVersion: "2.20250101.00.00",
            hl: "en",
            gl: "US",
          },
        },
        query: q,
      }),
    });
    if (r.ok) {
      const json = await r.json();
      const vr = findFirstVideoRenderer(json);
      if (vr?.videoId) {
        const title = vr.title?.runs?.map((x) => x.text).join("") || q;
        const author = vr.ownerText?.runs?.[0]?.text || "";
        return { videoId: vr.videoId, title, author };
      }
    }
  } catch {}

  // 3. Fallback: YouTube HTML search scrape with English locale
  try {
    const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=US`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (r.ok) {
      const html = await r.text();
      const m = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
      if (m?.[1]) return { videoId: m[1], title: q, author: "" };
    }
  } catch {}

  return null;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");

  const q = req.query?.q;
  if (q) {
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    const hit = await resolveSongVideoId(q);
    if (hit) {
      res.status(200).json({ ok: true, ...hit, query: q });
    } else {
      res.status(404).json({ ok: false, query: q });
    }
    return;
  }

  res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
  const pl = await fetchPlaylist(req.query?.playlist || DEFAULT_PLAYLIST);
  res.status(200).json(pl);
}
