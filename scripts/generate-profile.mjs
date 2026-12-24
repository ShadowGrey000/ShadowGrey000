import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ASSETS = path.join(ROOT, "assets");
const CONFIG_PATH = path.join(ROOT, "config.json");

fs.mkdirSync(ASSETS, { recursive: true });

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const ACCENT_ORDER = ["cyan", "red", "green", "purple", "amber"];

// Allow CLI override: node scripts/generate-profile.mjs --accent=purple
const cliAccentArg = process.argv.find((a) => a.startsWith("--accent="));
if (cliAccentArg) {
  const val = cliAccentArg.split("=")[1]?.trim().toLowerCase();
  if (config.accents[val]) {
    config.accent = val;
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n", "utf8");
  }
}

const activeKey = config.accents[config.accent] ? config.accent : "cyan";
const active = config.accents[activeKey];

const COLORS = {
  bg: "#0c0c0c",
  panel: "#141414",
  raised: "#1c1c1c",
  line: "#323232",
  lineDim: "#242424",
  text: "#cecece",
  muted: "#969696",
  dim: "#666666",
  accent: active.hex,
  accentBg: active.bg,
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fmtBytes(bytes) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchDataUri(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "image/png";
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${ct};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function loadGitHubData() {
  const ghHeaders = {
    Accept: "application/vnd.github+json",
    "User-Agent": "ShadowGrey000-system24-generator",
  };
  if (process.env.GITHUB_TOKEN) {
    ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const fallback = {
    totalStars: 11,
    publicRepos: 6,
    totalBytes: 5_630_000,
    reposByName: {
      CrackOrTrap: { stars: 4, lang: "Rust", bytes: 1_277_098, updated: "2026-12-10" },
      "T3-Model-Router": { stars: 2, lang: "Rust", bytes: 1_212_490, updated: "2026-12-22" },
      "wallpaper-creator": { stars: 1, lang: "Rust", bytes: 2_325_222, updated: "2026-12-23" },
      "yt-dlp-studio": { stars: 1, lang: "Rust", bytes: 602_799, updated: "2026-12-12" },
      "Discord-system24-And-Vertical-Servers-Theme-For-Browser": { stars: 2, lang: "CSS", bytes: 135_554, updated: "2026-11-27" },
      "YTMusic-system24-Theme-For-Browser": { stars: 1, lang: "CSS", bytes: 79_954, updated: "2026-11-29" },
    },
    languages: [
      { name: "Rust", pct: 79.1 },
      { name: "JS", pct: 9.0 },
      { name: "GLSL", pct: 6.4 },
      { name: "CSS", pct: 3.1 },
      { name: "PS/PY", pct: 1.5 },
      { name: "YARA", pct: 0.9 },
    ],
    recentPushes: [
      { date: "2026-12-23", repo: "wallpaper-creator", msg: "GLSL looks, clocks, weather & visual editor" },
      { date: "2026-12-22", repo: "T3-Model-Router", msg: "Rust desktop app, CLI & MCP model router" },
      { date: "2026-12-12", repo: "yt-dlp-studio", msg: "Local desktop UI & Chrome/Edge MV3 extension" },
    ],
  };

  try {
    const repos = await fetchJson(
      `https://api.github.com/users/${config.username}/repos?per_page=100&type=owner`,
      ghHeaders
    );
    const pubRepos = repos.filter((r) => !r.private && !r.fork && r.name.toLowerCase() !== config.username.toLowerCase());
    if (!pubRepos.length) return fallback;

    const langTotals = {};
    const reposByName = {};
    let totalStars = 0;
    let totalBytes = 0;

    for (const r of pubRepos) {
      totalStars += r.stargazers_count || 0;
      let repoBytes = 0;
      try {
        const langs = await fetchJson(r.languages_url, ghHeaders);
        for (const [k, v] of Object.entries(langs)) {
          repoBytes += v;
          totalBytes += v;
          langTotals[k] = (langTotals[k] || 0) + v;
        }
      } catch {
        repoBytes = (r.size || 0) * 1024;
      }
      reposByName[r.name] = {
        stars: r.stargazers_count || 0,
        lang: r.language || "Code",
        bytes: repoBytes,
        updated: (r.pushed_at || r.updated_at || "").slice(0, 10),
      };
    }

    const sortedLangs = Object.entries(langTotals).sort((a, b) => b[1] - a[1]);
    const labelMap = { JavaScript: "JS", PowerShell: "PS", Python: "PY", TypeScript: "TS", Batchfile: "BAT" };
    const topLangs = [];
    let otherBytes = 0;
    sortedLangs.forEach(([k, v], i) => {
      if (i < 5) topLangs.push({ name: labelMap[k] || k, pct: Number(((v / Math.max(totalBytes, 1)) * 100).toFixed(1)) });
      else otherBytes += v;
    });
    if (otherBytes > 0) {
      topLangs.push({ name: "YARA+", pct: Number(((otherBytes / Math.max(totalBytes, 1)) * 100).toFixed(1)) });
    }

    const recentPushes = [...pubRepos]
      .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
      .slice(0, 3)
      .map((r) => {
        const raw = r.description || "Updated repository";
        const msg = raw.length > 52 ? raw.slice(0, 52).replace(/\s+\S*$/, "") + "…" : raw;
        return {
          date: (r.pushed_at || "").slice(0, 10),
          repo: r.name,
          msg,
        };
      });

    return {
      totalStars,
      publicRepos: pubRepos.length,
      totalBytes: totalBytes || fallback.totalBytes,
      reposByName,
      languages: topLangs.length ? topLangs : fallback.languages,
      recentPushes: recentPushes.length ? recentPushes : fallback.recentPushes,
    };
  } catch (err) {
    console.warn("GitHub API fallback used:", err.message);
    return fallback;
  }
}

async function loadDiscordData() {
  const fallback = {
    displayName: config.discordDisplayName || "SHADOW",
    username: config.discordHandle || ".grey_shadow.",
    status: "online",
    platform: "DESKTOP",
    customStatus: "✨ Vibe Coding Everything ✨",
    activityTag: "SESSION // LIVE",
    activityTitle: `No active app — ${config.motto}`,
    activitySub: `github.com/${config.username} · ${config.location}`,
    avatarDataUri: null,
  };
  try {
    const json = await fetchJson(`https://api.lanyard.rest/v1/users/${config.discordId}`);
    if (!json.success || !json.data) return fallback;
    const d = json.data;
    const u = d.discord_user || {};
    const status = (d.discord_status || "offline").toLowerCase();
    const platform = d.active_on_discord_desktop
      ? "DESKTOP"
      : d.active_on_discord_web
      ? "WEB"
      : d.active_on_discord_mobile
      ? "MOBILE"
      : status === "offline"
      ? "OFFLINE"
      : "ACTIVE";

    const customAct = (d.activities || []).find((a) => a.type === 4);
    const customEmoji = customAct?.emoji?.name ? `${customAct.emoji.name} ` : "";
    const customStatus = customAct?.state
      ? `${customEmoji}${customAct.state}`
      : status === "offline"
      ? "Offline — leave a ping on Discord"
      : config.motto;

    let activityTag = status === "offline" ? "SESSION // STANDBY" : "SESSION // LIVE";
    let activityTitle = status === "offline" ? "Currently offline" : `No active app — ${config.motto}`;
    let activitySub = `github.com/${config.username} · ${config.location}`;

    if (d.listening_to_spotify && d.spotify) {
      activityTag = "AUDIO // SPOTIFY";
      activityTitle = `${d.spotify.song} — ${d.spotify.artist}`;
      activitySub = d.spotify.album || "Listening on Spotify";
    } else {
      const appAct = (d.activities || []).find((a) => a.type !== 4);
      if (appAct) {
        activityTag = `ACTIVITY // ${(appAct.name || "APP").toUpperCase().slice(0, 18)}`;
        activityTitle = appAct.details || appAct.name || config.motto;
        activitySub = appAct.state || `Active on Discord ${platform}`;
      }
    }

    const avatarUrl = u.avatar
      ? `https://cdn.discordapp.com/avatars/${config.discordId}/${u.avatar}.png?size=128`
      : null;
    const avatarDataUri = avatarUrl ? await fetchDataUri(avatarUrl) : null;

    return {
      displayName: u.global_name || u.display_name || u.username || fallback.displayName,
      username: u.username || fallback.username,
      status,
      platform,
      customStatus: customStatus.slice(0, 48),
      activityTag: activityTag.slice(0, 28),
      activityTitle: activityTitle.slice(0, 48),
      activitySub: activitySub.slice(0, 56),
      avatarDataUri,
    };
  } catch (err) {
    console.warn("Lanyard fallback used:", err.message);
    return fallback;
  }
}

function writeSvg(name, content) {
  fs.writeFileSync(path.join(ASSETS, name), content.trim() + "\n", "utf8");
}

function makeTopSessionSlices() {
  // Total row width = 396 + 5*62 + 124 = 830px, height = 32px
  writeSvg(
    "bar-left.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="396" height="32" viewBox="0 0 396 32">
      <rect width="396" height="32" fill="${COLORS.bg}"/>
      <line x1="0" y1="0.75" x2="396" y2="0.75" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="0.75" y1="0" x2="0.75" y2="32" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="0" y1="31.25" x2="396" y2="31.25" stroke="${COLORS.lineDim}" stroke-width="1"/>
      <text x="14" y="20" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">SESSION: <tspan fill="${COLORS.accent}" font-weight="700">${esc(config.username.toUpperCase())}</tspan>  <tspan fill="#444">│</tspan>  HOST: ${esc(config.location)}  <tspan fill="#444">│</tspan>  GPG: ssh-ok</text>
    </svg>`
  );

  for (const key of ACCENT_ORDER) {
    const a = config.accents[key];
    const isAct = key === activeKey;
    writeSvg(
      `swatch-${key}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="62" height="32" viewBox="0 0 62 32">
        <rect width="62" height="32" fill="${COLORS.bg}"/>
        <line x1="0" y1="0.75" x2="62" y2="0.75" stroke="${COLORS.line}" stroke-width="1.5"/>
        <line x1="0" y1="31.25" x2="62" y2="31.25" stroke="${COLORS.lineDim}" stroke-width="1"/>
        <rect x="2" y="5" width="58" height="22" fill="${isAct ? a.bg : COLORS.panel}" stroke="${isAct ? a.hex : COLORS.line}" stroke-width="${isAct ? "1.3" : "1"}"/>
        <rect x="7" y="12" width="7" height="7" fill="${a.hex}"/>
        <text x="18" y="19.5" fill="${isAct ? a.hex : COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="9.5" font-weight="${isAct ? "700" : "500"}">${esc(a.label)}</text>
      </svg>`
    );
  }

  writeSvg(
    "bar-right.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="124" height="32" viewBox="0 0 124 32">
      <style>
        @keyframes pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
        .p { animation: pulse 2s ease-in-out infinite; }
      </style>
      <rect width="124" height="32" fill="${COLORS.bg}"/>
      <line x1="0" y1="0.75" x2="124" y2="0.75" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="123.25" y1="0" x2="123.25" y2="32" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="0" y1="31.25" x2="124" y2="31.25" stroke="${COLORS.lineDim}" stroke-width="1"/>
      <circle cx="24" cy="16" r="4" fill="${COLORS.accent}" class="p"/>
      <text x="35" y="20" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11" font-weight="700">HIREABLE</text>
    </svg>`
  );
}

function makeHeaderMain(gh) {
  writeSvg(
    "header-main.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="122" viewBox="0 0 830 122">
      <defs>
        <pattern id="s24grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#161616" stroke-width="1"/>
        </pattern>
        <radialGradient id="s24glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0.22"/>
          <stop offset="60%" stop-color="${COLORS.accent}" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="beamR" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/>
          <stop offset="82%" stop-color="${COLORS.accent}" stop-opacity="0.65"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/>
        </linearGradient>
        <linearGradient id="beamL" x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/>
          <stop offset="82%" stop-color="${COLORS.accent}" stop-opacity="0.6"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/>
        </linearGradient>
        <clipPath id="hdrClip"><rect x="1.5" y="0" width="827" height="120.5"/></clipPath>
      </defs>
      <style>
        @keyframes blink { 0%,49% { opacity: 1; } 50%,100% { opacity: 0; } }
        @keyframes eq1 { 0%,100% { transform: scaleY(0.32); } 50% { transform: scaleY(1); } }
        @keyframes eq2 { 0%,100% { transform: scaleY(0.95); } 50% { transform: scaleY(0.28); } }
        @keyframes sweepR { 0% { transform: translateX(-180px); } 100% { transform: translateX(940px); } }
        @keyframes sweepL { 0% { transform: translateX(940px); } 100% { transform: translateX(-180px); } }
        @keyframes driftGlow { 0%,100% { transform: translate(0px, 0px); opacity: 0.75; } 50% { transform: translate(110px, -8px); opacity: 1; } }
        .blink { animation: blink 1s steps(1) infinite; }
        .e1 { transform-box: fill-box; transform-origin: bottom; animation: eq1 0.85s ease-in-out infinite; }
        .e2 { transform-box: fill-box; transform-origin: bottom; animation: eq2 1.05s ease-in-out infinite; }
        .b1 { animation: sweepR 4.8s linear infinite; }
        .b2 { animation: sweepL 6.4s linear infinite; }
        .b3 { animation: sweepR 3.9s linear infinite; }
        .gdrift { animation: driftGlow 9s ease-in-out infinite; }
      </style>
      <rect width="830" height="122" fill="${COLORS.bg}"/>
      <g clip-path="url(#hdrClip)">
        <rect width="830" height="122" fill="url(#s24grid)"/>
        <ellipse cx="220" cy="48" rx="220" ry="72" fill="url(#s24glow)" class="gdrift"/>
        <!-- Animated moving light beams racing across the TUI grid -->
        <g class="b1">
          <rect x="0" y="23.5" width="130" height="1.5" fill="url(#beamR)"/>
          <rect x="128" y="22.5" width="3.5" height="3.5" fill="${COLORS.accent}"/>
        </g>
        <g class="b2">
          <rect x="0" y="71.5" width="145" height="1.5" fill="url(#beamL)"/>
          <rect x="-1" y="70.5" width="3.5" height="3.5" fill="${COLORS.accent}"/>
        </g>
        <g class="b3">
          <rect x="0" y="89.5" width="115" height="1.6" fill="url(#beamR)"/>
          <rect x="113" y="88.5" width="3" height="3.2" fill="${COLORS.accent}"/>
        </g>
      </g>
      <line x1="0.75" y1="0" x2="0.75" y2="122" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="829.25" y1="0" x2="829.25" y2="122" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="0" y1="121.25" x2="830" y2="121.25" stroke="${COLORS.line}" stroke-width="1.5"/>
      <line x1="1" y1="90" x2="829" y2="90" stroke="#181818" stroke-width="1"/>

      <text x="18" y="48" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="34" font-weight="800" letter-spacing="3">${esc(config.displayName.toUpperCase())}</text>
      <rect x="296" y="21" width="14" height="29" fill="${COLORS.accent}" class="blink"/>
      <text x="18" y="74" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13">$ echo "<tspan fill="${COLORS.accent}" font-weight="700">${esc(config.motto)}</tspan>"  <tspan fill="#444">│</tspan>  rust · egui · glsl · ai · sec · system24</text>

      <!-- Signal & Lunar Widget -->
      <rect x="616" y="14" width="196" height="64" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1"/>
      <text x="628" y="29" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">SIGNAL // LIVE-BUILD</text>
      <g fill="${COLORS.accent}">
        <rect x="628" y="42" width="8" height="26" class="e1"/>
        <rect x="641" y="36" width="8" height="32" class="e2"/>
        <rect x="654" y="46" width="8" height="22" class="e1"/>
        <rect x="667" y="34" width="8" height="34" class="e2"/>
        <rect x="680" y="40" width="8" height="28" class="e1"/>
        <rect x="693" y="36" width="8" height="32" class="e2"/>
        <rect x="706" y="47" width="8" height="21" class="e1"/>
        <rect x="719" y="39" width="8" height="29" class="e2"/>
      </g>
      <circle cx="774" cy="50" r="18" fill="none" stroke="${COLORS.line}" stroke-dasharray="3 3"/>
      <circle cx="774" cy="50" r="10.5" fill="${COLORS.accent}" opacity="0.9"/>
      <circle cx="779" cy="46" r="9.5" fill="${COLORS.panel}"/>

      <!-- Bottom hotkey bar -->
      <text x="18" y="110" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11"><tspan fill="${COLORS.accent}">[1]</tspan> discord.live  <tspan fill="${COLORS.accent}">[2]</tspan> telemetry  <tspan fill="${COLORS.accent}">[3]</tspan> topology  <tspan fill="${COLORS.accent}">[4]</tspan> repos (${gh.publicRepos})  <tspan fill="${COLORS.accent}">[5]</tspan> snake  <tspan fill="${COLORS.accent}">[6]</tspan> uplinks</text>
      <text x="812" y="110" text-anchor="end" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5" font-weight="700">OPEN LIVE HUB ↗  <tspan fill="${COLORS.dim}" font-weight="400">│</tspan>  accent: ${esc(activeKey)}</text>
    </svg>`
  );
}

function makeDiscordSvg(dc) {
  const statusMap = {
    online: { label: "ONLINE", color: "#50c878" },
    idle: { label: "IDLE", color: "#ffab40" },
    dnd: { label: "DND", color: "#ff4545" },
    offline: { label: "OFFLINE", color: "#666666" },
  };
  const st = statusMap[dc.status] || statusMap.offline;
  const isLive = dc.status !== "offline";

  const avatarBlock = dc.avatarDataUri
    ? `<image href="${dc.avatarDataUri}" x="20" y="30" width="70" height="70" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect x="20" y="30" width="70" height="70" fill="${COLORS.panel}"/><text x="55" y="72" text-anchor="middle" fill="${COLORS.accent}" font-family="monospace" font-size="24" font-weight="800">SG</text>`;

  const eq = isLive
    ? `<g fill="${COLORS.accent}">
        <rect x="726" y="132" width="6" height="20" class="e1"/>
        <rect x="737" y="125" width="6" height="27" class="e2"/>
        <rect x="748" y="135" width="6" height="17" class="e1"/>
        <rect x="759" y="123" width="6" height="29" class="e2"/>
        <rect x="770" y="130" width="6" height="22" class="e1"/>
        <rect x="781" y="127" width="6" height="25" class="e2"/>
        <rect x="792" y="134" width="6" height="18" class="e1"/>
      </g>`
    : `<text x="724" y="144" fill="#555555" font-family="monospace" font-size="11">[STANDBY]</text>`;

  writeSvg(
    "discord-live.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="176" viewBox="0 0 830 176">
      <style>
        @keyframes pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
        @keyframes eq1 { 0%,100% { transform: scaleY(0.3); } 50% { transform: scaleY(1); } }
        @keyframes eq2 { 0%,100% { transform: scaleY(0.95); } 50% { transform: scaleY(0.25); } }
        .p { animation: pulse 2s ease-in-out infinite; }
        .e1 { transform-box: fill-box; transform-origin: bottom; animation: eq1 0.85s ease-in-out infinite; }
        .e2 { transform-box: fill-box; transform-origin: bottom; animation: eq2 1.05s ease-in-out infinite; }
      </style>
      <rect x="0.75" y="9" width="828.5" height="166" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1.5"/>
      <rect x="14" y="0" width="160" height="18" fill="${COLORS.bg}"/>
      <text x="22" y="13" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">02</text>
      <text x="42" y="13" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// discord.live</text>
      <rect x="662" y="0" width="154" height="18" fill="${COLORS.bg}"/>
      <text x="672" y="13" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">${esc(dc.platform.toLowerCase())} · lanyard</text>

      <!-- Square system24 Avatar -->
      <rect x="18" y="28" width="74" height="74" fill="${COLORS.bg}" stroke="${st.color}" stroke-width="1.8"/>
      ${avatarBlock}
      <rect x="78" y="88" width="14" height="14" fill="${COLORS.bg}"/>
      <rect x="81" y="91" width="8" height="8" fill="${st.color}" class="${isLive ? "p" : ""}"/>

      <!-- Handle & Status Pill -->
      <text x="110" y="52" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="22" font-weight="800" letter-spacing="1.2">${esc(dc.displayName)}</text>
      <text x="218" y="52" fill="#777777" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="14">${esc(dc.username)}</text>

      <rect x="676" y="30" width="136" height="28" fill="${COLORS.bg}" stroke="${st.color}" stroke-width="1.2"/>
      <rect x="688" y="40" width="8" height="8" fill="${st.color}" class="${isLive ? "p" : ""}"/>
      <text x="704" y="48.5" fill="${st.color}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12.5" font-weight="800">${st.label}</text>

      <text x="110" y="76" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13.5"><tspan fill="${COLORS.accent}">&gt;</tspan> ${esc(dc.customStatus)}</text>
      <text x="110" y="96" fill="#777777" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">CLIENT: ${esc(dc.platform)}  │  ID: ${esc(config.discordId)}  │  CLICK TO OPEN DISCORD</text>

      <!-- Activity Strip -->
      <rect x="18" y="112" width="794" height="52" fill="${COLORS.bg}" stroke="${COLORS.lineDim}" stroke-width="1"/>
      <text x="30" y="128" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5" font-weight="700">${esc(dc.activityTag)}</text>
      <text x="30" y="145" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13" font-weight="700">${esc(dc.activityTitle)}</text>
      <text x="30" y="158" fill="#888888" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">${esc(dc.activitySub)}</text>
      ${eq}
    </svg>`
  );
}

function makeTelemetrySvg(gh) {
  const rowsLeft = [
    ["handle", `@${config.username}`, true],
    ["location", `${config.location} (${config.coordinates})`, false],
    ["focus", "Rust Desktop · AI · Sec · TUI", false],
    ["public code", `${fmtBytes(gh.totalBytes)} · ${gh.publicRepos} repos · ${gh.totalStars} ★`, false],
    ["commits", "SSH-Signed · Active", false],
    ["status", `● ${config.motto} / Hireable`, true],
  ];

  const leftSvg = rowsLeft
    .map(([k, v, isAcc], i) => {
      const y = 45 + i * 22;
      return `
      <text x="16" y="${y}" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12">${esc(k)}</text>
      <text x="392" y="${y}" text-anchor="end" fill="${isAcc ? COLORS.accent : COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12" font-weight="700">${esc(v)}</text>
      ${i < rowsLeft.length - 1 ? `<line x1="16" y1="${y + 7}" x2="392" y2="${y + 7}" stroke="#242424" stroke-dasharray="2 3"/>` : ""}`;
    })
    .join("");

  const rightSvg = gh.languages
    .slice(0, 6)
    .map((l, i) => {
      const y = 45 + i * 22;
      const barW = Math.max(4, Math.round((Math.min(l.pct, 100) / 100) * 238));
      const op = i === 0 ? 1 : i === 1 ? 0.78 : i === 2 ? 0.62 : i === 3 ? 0.48 : 0.36;
      return `
      <text x="438" y="${y}" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12">${esc(l.name)}</text>
      <rect x="506" y="${y - 9}" width="238" height="10" fill="${COLORS.bg}" stroke="${COLORS.line}"/>
      <rect x="507" y="${y - 8}" width="${barW}" height="8" fill="${COLORS.accent}" opacity="${op}"/>
      <text x="814" y="${y}" text-anchor="end" fill="${i === 0 ? COLORS.accent : COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12" font-weight="${i === 0 ? "700" : "500"}">${l.pct.toFixed(1)}%</text>`;
    })
    .join("");

  writeSvg(
    "telemetry.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="178" viewBox="0 0 830 178">
      <defs>
        <linearGradient id="telBeam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/>
          <stop offset="80%" stop-color="${COLORS.accent}" stop-opacity="0.7"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/>
        </linearGradient>
        <clipPath id="telClipL"><rect x="1.5" y="10" width="405" height="166"/></clipPath>
        <clipPath id="telClipR"><rect x="423" y="10" width="405" height="166"/></clipPath>
      </defs>
      <style>
        @keyframes telSweep { 0% { transform: translateX(-110px); } 100% { transform: translateX(460px); } }
        .ts1 { animation: telSweep 5.5s linear infinite; }
        .ts2 { animation: telSweep 6.3s linear infinite; animation-delay: -2.4s; }
      </style>
      <!-- Left Box: neofetch -->
      <rect x="0.75" y="9" width="407" height="168" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1.5"/>
      <g clip-path="url(#telClipL)">
        <rect x="0" y="175" width="96" height="1.8" fill="url(#telBeam)" class="ts1"/>
      </g>
      <rect x="14" y="0" width="136" height="18" fill="${COLORS.bg}"/>
      <text x="22" y="13" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">03a</text>
      <text x="50" y="13" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// neofetch</text>
      <rect x="304" y="0" width="90" height="18" fill="${COLORS.bg}"/>
      <text x="312" y="13" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">id:131345343</text>
      ${leftSvg}

      <!-- Right Box: lang.telemetry -->
      <rect x="422.25" y="9" width="407" height="168" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1.5"/>
      <g clip-path="url(#telClipR)">
        <rect x="422" y="175" width="96" height="1.8" fill="url(#telBeam)" class="ts2"/>
      </g>
      <rect x="436" y="0" width="176" height="18" fill="${COLORS.bg}"/>
      <text x="444" y="13" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">03b</text>
      <text x="472" y="13" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// lang.telemetry</text>
      <rect x="726" y="0" width="90" height="18" fill="${COLORS.bg}"/>
      <text x="734" y="13" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">auto-action</text>
      ${rightSvg}
    </svg>`
  );
}

function makeTopologySvg() {
  writeSvg(
    "topology.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="148" viewBox="0 0 830 148">
      <style>
        @keyframes dashFlow { to { stroke-dashoffset: -36; } }
        .flow { stroke-dasharray: 6 6; animation: dashFlow 1.6s linear infinite; }
      </style>
      <rect x="0.75" y="9" width="828.5" height="138" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1.5"/>
      <rect x="14" y="0" width="184" height="18" fill="${COLORS.bg}"/>
      <text x="22" y="13" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">04</text>
      <text x="42" y="13" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// system.topology</text>
      <rect x="712" y="0" width="104" height="18" fill="${COLORS.bg}"/>
      <text x="720" y="13" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">animated-svg</text>

      <rect x="14" y="22" width="802" height="114" fill="${COLORS.bg}"/>
      <!-- Orthogonal system24 signal traces -->
      <path d="M 192 79 L 236 79 L 236 39 L 280 39" fill="none" stroke="${COLORS.accent}" stroke-width="1.5" class="flow"/>
      <path d="M 192 79 L 236 79 L 236 66 L 280 66" fill="none" stroke="${COLORS.accent}" stroke-width="1.5" class="flow"/>
      <path d="M 192 79 L 236 79 L 236 93 L 280 93" fill="none" stroke="${COLORS.accent}" stroke-width="1.5" class="flow"/>
      <path d="M 192 79 L 236 79 L 236 120 L 280 120" fill="none" stroke="${COLORS.accent}" stroke-width="1.5" class="flow"/>

      <line x1="504" y1="39" x2="544" y2="39" stroke="${COLORS.line}" stroke-width="1.3"/>
      <line x1="504" y1="66" x2="544" y2="66" stroke="${COLORS.line}" stroke-width="1.3"/>
      <line x1="504" y1="93" x2="544" y2="93" stroke="${COLORS.line}" stroke-width="1.3"/>
      <line x1="504" y1="120" x2="544" y2="120" stroke="${COLORS.line}" stroke-width="1.3"/>

      <!-- Core Node -->
      <rect x="26" y="44" width="166" height="70" fill="${COLORS.panel}" stroke="${COLORS.accent}" stroke-width="1.6"/>
      <text x="40" y="68" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12.5" font-weight="800">CORE // RUST</text>
      <text x="40" y="86" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12">${esc(config.username)}</text>
      <text x="40" y="103" fill="#777777" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">egui · tokio · mv3</text>

      <!-- Domain Nodes -->
      <rect x="280" y="27" width="224" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="292" y="42.5" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">[01] AI ROUTING</text>
      <rect x="544" y="27" width="260" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="556" y="42.5" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">T3-Model-Router · MCP · CLI</text>

      <rect x="280" y="54" width="224" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="292" y="69.5" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">[02] SEC &amp; RE LAB</text>
      <rect x="544" y="54" width="260" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="556" y="69.5" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">CrackOrTrap · YARA-X · VT · FLOSS</text>

      <rect x="280" y="81" width="224" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="292" y="96.5" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">[03] MEDIA &amp; GPU</text>
      <rect x="544" y="81" width="260" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="556" y="96.5" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">wallpaper-creator · GLSL · yt-dlp</text>

      <rect x="280" y="108" width="224" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="292" y="123.5" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">[04] SYSTEM24 TUI</text>
      <rect x="544" y="108" width="260" height="23" fill="${COLORS.panel}" stroke="${COLORS.line}"/>
      <text x="556" y="123.5" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">Discord &amp; YTMusic Browser Themes</text>
    </svg>`
  );
}

function makeSectionHeader(filename, num, title, rightLabel) {
  writeSvg(
    filename,
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="24" viewBox="0 0 830 24">
      <line x1="0" y1="12" x2="830" y2="12" stroke="${COLORS.line}" stroke-width="1.2"/>
      <rect x="12" y="3" width="${34 + title.length * 8 + 20}" height="18" fill="${COLORS.bg}"/>
      <text x="20" y="16" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">${esc(num)}</text>
      <text x="42" y="16" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// ${esc(title)}</text>
      <rect x="${818 - rightLabel.length * 7 - 16}" y="3" width="${rightLabel.length * 7 + 16}" height="18" fill="${COLORS.bg}"/>
      <text x="810" y="16" text-anchor="end" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">${esc(rightLabel)}</text>
    </svg>`
  );
}

function wrapText(str, maxChars) {
  const words = str.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length <= maxChars) cur = (cur + " " + w).trim();
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function makeRepoCards(gh) {
  makeSectionHeader("projects-header.svg", "05", "pinned.projects", "click any card to open repo");

  config.featuredRepos.forEach((repo, idx) => {
    const live = gh.reposByName[repo.name] || { stars: 0, lang: "Rust", bytes: 0 };
    const num = String(idx + 1).padStart(2, "0");
    const lines = wrapText(repo.desc, 48);
    const allTags = [...repo.tags, live.bytes ? fmtBytes(live.bytes) : null].filter(Boolean);

    let tagX = 14;
    const tagSvg = allTags
      .map((t) => {
        const tw = Math.max(40, t.length * 6.8 + 14);
        const el = `<rect x="${tagX}" y="86" width="${tw}" height="18" fill="${COLORS.panel}" stroke="${COLORS.line}"/><text x="${tagX + 7}" y="98.5" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">${esc(t)}</text>`;
        tagX += tw + 6;
        return el;
      })
      .join("");

    const starText = `★ ${live.stars} · ${live.lang}`;
    const starW = Math.max(76, starText.length * 7.2 + 16);

    writeSvg(
      `repo-${idx + 1}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="408" height="116" viewBox="0 0 408 116">
        <rect x="0.75" y="0.75" width="406.5" height="114.5" fill="${COLORS.bg}" stroke="${COLORS.line}" stroke-width="1.4"/>
        <rect x="0.75" y="0.75" width="3" height="114.5" fill="${COLORS.accent}"/>
        <text x="14" y="26" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13.5" font-weight="800">${num}/ ${esc(repo.short)}</text>
        <rect x="${394 - starW}" y="11" width="${starW}" height="21" fill="${COLORS.accentBg}" stroke="${COLORS.accent}" stroke-width="1"/>
        <text x="${394 - starW / 2}" y="25" text-anchor="middle" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5" font-weight="700">${esc(starText)}</text>
        <text x="14" y="51" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">${esc(lines[0] || "")}</text>
        <text x="14" y="68" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">${esc(lines[1] || "")}</text>
        ${tagSvg}
      </svg>`
    );
  });
}

function makeActivityLogSvg(gh) {
  makeSectionHeader("activity-header.svg", "06", "contribution.snake + live.log", "github-actions · daily");
  const lines = gh.recentPushes.slice(0, 3);
  const rows = lines
    .map((p, i) => {
      const y = 24 + i * 21;
      return `<text x="16" y="${y}" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5"><tspan fill="${COLORS.accent}" font-weight="700">${esc(p.date)}</tspan>  pushed to  <tspan fill="${COLORS.text}" font-weight="700">${esc(p.repo)}</tspan>  <tspan fill="#555">—</tspan>  ${esc(p.msg)}</text>`;
    })
    .join("");

  writeSvg(
    "activity-log.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="82" viewBox="0 0 830 82">
      <defs>
        <linearGradient id="logBeam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/>
          <stop offset="80%" stop-color="${COLORS.accent}" stop-opacity="0.7"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/>
        </linearGradient>
        <clipPath id="logClip"><rect x="1" y="1" width="828" height="80"/></clipPath>
      </defs>
      <style>
        @keyframes logSweep { 0% { transform: translateX(-160px); } 100% { transform: translateX(920px); } }
        .ls { animation: logSweep 5.8s linear infinite; }
      </style>
      <rect x="0.75" y="0.75" width="828.5" height="80.5" fill="${COLORS.bg}" stroke="${COLORS.line}" stroke-width="1.4"/>
      <g clip-path="url(#logClip)">
        <rect x="0" y="79.5" width="140" height="1.8" fill="url(#logBeam)" class="ls"/>
      </g>
      ${rows}
    </svg>`
  );
}

function makeUplinksAndStatusline(gh) {
  makeSectionHeader("uplinks-header.svg", "08", "uplinks", "clickable terminal dock");
  const links = [
    ["[01] GITHUB", config.username, `${gh.publicRepos} repos · ${gh.totalStars} ★`],
    ["[02] DISCORD", config.discordHandle, "● live lanyard feed"],
    ["[03] REPOS", "Browse All", "Rust · GLSL · CSS · MV3"],
    ["[04] PERSONAL HUB", "SHADOW Live ↗", "● interactive · HD cursor"],
  ];

  links.forEach(([k, v, sub], i) => {
    const isHub = i === 3;
    writeSvg(
      `uplink-${i + 1}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="62" viewBox="0 0 200 62">
        ${isHub ? `<defs><linearGradient id="hubBeam" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/><stop offset="75%" stop-color="${COLORS.accent}" stop-opacity="0.8"/><stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/></linearGradient><clipPath id="hubClip"><rect x="1" y="1" width="198" height="60"/></clipPath></defs><style>@keyframes hubSweep { 0% { transform: translateX(-80px); } 100% { transform: translateX(240px); } } .hb { animation: hubSweep 3.2s linear infinite; }</style>` : ""}
        <rect x="0.75" y="0.75" width="198.5" height="60.5" fill="${isHub ? COLORS.accentBg : COLORS.bg}" stroke="${isHub ? COLORS.accent : COLORS.line}" stroke-width="1.3"/>
        <rect x="0.75" y="0.75" width="198.5" height="2.5" fill="${COLORS.accent}"/>
        ${isHub ? `<g clip-path="url(#hubClip)"><rect x="0" y="59.5" width="76" height="2" fill="url(#hubBeam)" class="hb"/></g>` : ""}
        <text x="12" y="20" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10" font-weight="700">${esc(k)}</text>
        <text x="12" y="38" fill="${COLORS.text}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13" font-weight="800">${esc(v)}</text>
        <text x="12" y="53" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10">${esc(sub)}</text>
      </svg>`
    );
  });

  writeSvg(
    "statusline.svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="30" viewBox="0 0 830 30">
      <defs>
        <linearGradient id="stBeam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${COLORS.accent}" stop-opacity="0"/>
          <stop offset="80%" stop-color="${COLORS.accent}" stop-opacity="0.75"/>
          <stop offset="100%" stop-color="${COLORS.accent}" stop-opacity="1"/>
        </linearGradient>
        <clipPath id="stClip"><rect x="95" y="1" width="734" height="28"/></clipPath>
      </defs>
      <style>
        @keyframes stSweep { 0% { transform: translateX(-140px); } 100% { transform: translateX(860px); } }
        .st { animation: stSweep 5.2s linear infinite; }
      </style>
      <rect x="0.75" y="0.75" width="828.5" height="28.5" fill="${COLORS.panel}" stroke="${COLORS.line}" stroke-width="1.3"/>
      <g clip-path="url(#stClip)">
        <rect x="95" y="27.5" width="130" height="1.8" fill="url(#stBeam)" class="st"/>
      </g>
      <rect x="0.75" y="0.75" width="94" height="28.5" fill="${COLORS.accent}"/>
      <text x="47" y="19" text-anchor="middle" fill="${COLORS.bg}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="800">SYSTEM24</text>
      <text x="108" y="19" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">${esc(config.username)}/README.md</text>
      <line x1="286" y1="1" x2="286" y2="29" stroke="${COLORS.line}"/>
      <text x="298" y="19" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">accent:${esc(activeKey)}</text>
      <line x1="398" y1="1" x2="398" y2="29" stroke="${COLORS.line}"/>
      <text x="410" y="19" fill="${COLORS.dim}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">click top swatches to re-theme</text>
      <line x1="628" y1="1" x2="628" y2="29" stroke="${COLORS.line}"/>
      <text x="640" y="19" fill="${COLORS.muted}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">loc:${esc(config.location)}</text>
      <line x1="712" y1="1" x2="712" y2="29" stroke="${COLORS.line}"/>
      <text x="818" y="19" text-anchor="end" fill="${COLORS.accent}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11" font-weight="700">${esc(config.motto)}</text>
    </svg>`
  );
}

function buildReadme() {
  const vercelBase = (config.vercelUrl || "").replace(/\/+$/, "");
  const imgSrc = (part) => (vercelBase ? `${vercelBase}/api/svg?part=${part}` : `./assets/${part}.svg`);
  const swatchHref = (key) =>
    vercelBase
      ? `${vercelBase}/api/theme?set=${key}`
      : `https://github.com/${config.username}/${config.username}/issues/new?title=theme:${key}&body=Click+%22Create%22+to+switch+${config.username}%27s+system24+profile+accent+to+${key}+%28updates+automatically+in+~15s%29.`;

  const discordImgSrc = vercelBase
    ? `${vercelBase}/api/discord`
    : `./assets/discord-live.svg`;

  const snakeDarkSrc = vercelBase
    ? `${vercelBase}/api/svg?part=snake-dark`
    : `https://raw.githubusercontent.com/${config.username}/${config.username}/output/github-contribution-grid-snake-dark.svg`;

  const snakeLightSrc = vercelBase
    ? `${vercelBase}/api/svg?part=snake-light`
    : `https://raw.githubusercontent.com/${config.username}/${config.username}/output/github-contribution-grid-snake.svg`;

  const repoRows = [];
  for (let i = 0; i < config.featuredRepos.length; i += 2) {
    const r1 = config.featuredRepos[i];
    const r2 = config.featuredRepos[i + 1];
    const c1 = `<a href="https://github.com/${config.username}/${r1.name}"><img src="${imgSrc(`repo-${i + 1}`)}" width="49.2%" alt="${r1.short}" /></a>`;
    const c2 = r2
      ? `&nbsp;<a href="https://github.com/${config.username}/${r2.name}"><img src="${imgSrc(`repo-${i + 2}`)}" width="49.2%" alt="${r2.short}" /></a>`
      : "";
    repoRows.push(`<p align="center">${c1}${c2}</p>`);
  }

  const swatchesHtml = ACCENT_ORDER.map(
    (k) => `<a href="${swatchHref(k)}" title="Switch system24 accent to ${k}"><img src="${imgSrc(`swatch-${k}`)}" width="7.47%" alt="Accent ${k}" /></a>`
  ).join("");

  const hubUrl = vercelBase ? `${vercelBase}/` : "https://shadowgrey000.vercel.app/";
  const readme = `<!-- Auto-generated by scripts/generate-profile.mjs (system24 // default: ${activeKey}) -->
<!-- Anyone can switch the profile accent color live using the swatches in the top bar! -->

<p align="center"><img src="${imgSrc("bar-left")}" width="47.71%" alt="Session ShadowGrey000" />${swatchesHtml}<a href="https://discord.com/users/${config.discordId}" title="Hireable · Open on Discord"><img src="${imgSrc("bar-right")}" width="14.94%" alt="Hireable" /></a><br /><a href="${hubUrl}" title="Open Interactive SHADOW Personal Hub (HD cursor + moving lights)"><img src="${imgSrc("header-main")}" width="100%" alt="Grey Shadow — system24 (Click to open Live Personal Hub)" /></a></p>

<p align="center">
  <a href="https://discord.com/users/${config.discordId}">
    <img src="${discordImgSrc}" width="100%" alt="Live Discord Presence — ShadowGrey000" />
  </a>
</p>

<p align="center">
  <img src="${imgSrc("telemetry")}" width="100%" alt="Neofetch and Language Telemetry" />
</p>

<p align="center">
  <img src="${imgSrc("topology")}" width="100%" alt="System Architecture Topology" />
</p>

<p align="center">
  <img src="${imgSrc("projects-header")}" width="100%" alt="Pinned Projects" />
</p>

${repoRows.join("\n")}

<p align="center">
  <img src="${imgSrc("activity-header")}" width="100%" alt="Contribution Snake and Live Log" />
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${snakeDarkSrc}" />
    <source media="(prefers-color-scheme: light)" srcset="${snakeLightSrc}" />
    <img alt="Contribution Snake" src="${snakeDarkSrc}" width="100%" />
  </picture>
</p>

<p align="center">
  <img src="${imgSrc("activity-log")}" width="100%" alt="Recent Activity Log" />
</p>

<details open>
<summary><code>07 // cat ~/src/shadowgrey.rs</code> — <em>Rust profile manifest</em></summary>

\`\`\`rust
impl Developer for ShadowGrey000 {
    const DISPLAY_NAME: &'static str = "${config.displayName}";
    const LOCATION: &'static str = "${config.location}";
    const MOTTO: &'static str = "${config.motto}";
    const STACK: &[&str] = &["Rust", "egui", "GLSL", "MCP", "YARA-X", "FFmpeg", "system24 CSS"];

    fn build(&self) -> Output {
        Output::ship_fast_native_tools_and_clean_tuis()
    }
}
\`\`\`

</details>

<details>
<summary><code>cat ~/yara/shadowgrey.yar</code> — <em>CrackOrTrap signature nod</em></summary>

\`\`\`yara
rule ShadowGrey000_Signature {
    meta:
        author   = "${config.displayName}"
        location = "${config.location}"
        hireable = true
        accent   = "${activeKey}"
    strings:
        $a = "system24"
        $b = "egui"
        $c = "${config.motto}"
    condition:
        all of them
}
\`\`\`

</details>

<details>
<summary><code>cat ~/.config/system24/theme.toml</code> — <em>how visitors switch this profile's color</em></summary>

\`\`\`toml
[system24]
bg = "#0c0c0c"
panel = "#141414"
line = "#323232"
radius = "0px"
default_accent = "${activeKey}" # cyan | red | green | purple | amber
# Click any color swatch in the top session bar to re-theme the entire profile instantly!
\`\`\`

</details>

<p align="center">
  <img src="${imgSrc("uplinks-header")}" width="100%" alt="Uplinks" />
</p>

<p align="center"><a href="https://github.com/${config.username}"><img src="${imgSrc("uplink-1")}" width="24.2%" alt="GitHub" /></a>&nbsp;<a href="https://discord.com/users/${config.discordId}"><img src="${imgSrc("uplink-2")}" width="24.2%" alt="Discord" /></a>&nbsp;<a href="https://github.com/${config.username}?tab=repositories"><img src="${imgSrc("uplink-3")}" width="24.2%" alt="Repositories" /></a>&nbsp;<a href="${hubUrl}" title="Open Interactive SHADOW Personal Hub"><img src="${imgSrc("uplink-4")}" width="24.2%" alt="Personal Hub" /></a></p>

<p align="center">
  <img src="${imgSrc("statusline")}" width="100%" alt="system24 statusline" />
</p>
`;

  fs.writeFileSync(path.join(ROOT, "README.md"), readme, "utf8");
}

async function main() {
  console.log(`Generating system24 profile (accent: ${activeKey})...`);
  const [gh, dc] = await Promise.all([loadGitHubData(), loadDiscordData()]);
  makeTopSessionSlices();
  makeHeaderMain(gh);
  makeDiscordSvg(dc);
  makeTelemetrySvg(gh);
  makeTopologySvg();
  makeRepoCards(gh);
  makeActivityLogSvg(gh);
  makeUplinksAndStatusline(gh);
  buildReadme();
  console.log(`Done! Generated assets/ and README.md with accent=${activeKey}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
