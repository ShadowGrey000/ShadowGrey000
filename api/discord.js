// Vercel Serverless Function — Method 2 Custom Native system24 Live Discord SVG
// Reads live accent from Upstash Redis + live presence from Lanyard!

import { DISCORD_ID, GH_USER, getActiveAccent, resizeSvg, setNoCacheSvgHeaders } from "./_lib/theme.js";

const STATUS_MAP = {
  online: { label: "ONLINE", color: "#50c878" },
  idle: { label: "IDLE", color: "#ffab40" },
  dnd: { label: "DND", color: "#ff4545" },
  offline: { label: "OFFLINE", color: "#666666" },
};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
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

// Phone version: 340px wide, the same facts stacked with larger text.
function renderSmall({ accent, st, isLive, avatarDataUri, displayName, username, customStatus, activityTag, activityTitle, activitySub, progress }) {
  const font = `font-family="'Cascadia Mono','DM Mono',Consolas,monospace"`;
  const cut = (s, max) => { const c = [...String(s ?? "")]; return esc(c.length > max ? `${c.slice(0, max - 1).join("").trimEnd()}…` : c.join("")); };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="352" viewBox="0 0 340 176">
    <style>
      @keyframes pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
      .p { animation: pulse 2s ease-in-out infinite; }
      @media (prefers-reduced-motion: reduce) { .p { animation: none; } }
    </style>
    <rect x="0.75" y="0.75" width="338.5" height="174.5" fill="#141414" stroke="#323232" stroke-width="1.4"/>
    <rect x="13" y="13" width="64" height="64" fill="#0c0c0c" stroke="${st.color}" stroke-width="1.8"/>
    ${avatarDataUri ? `<image href="${avatarDataUri}" x="15" y="15" width="60" height="60" preserveAspectRatio="xMidYMid slice"/>` : `<text x="45" y="53" text-anchor="middle" fill="${accent.hex}" ${font} font-size="22" font-weight="800">SG</text>`}
    <text x="90" y="33" fill="#cecece" ${font} font-size="20" font-weight="800">${cut(displayName, 12)}</text>
    <text x="90" y="53" fill="#969696" ${font} font-size="13">${cut(username, 28)}</text>
    <rect x="90" y="64" width="9" height="9" fill="${st.color}" class="${isLive ? "p" : ""}"/>
    <text x="106" y="73" fill="${st.color}" ${font} font-size="13" font-weight="700">${st.label}</text>
    <text x="326" y="73" text-anchor="end" fill="#969696" ${font} font-size="12">message ↗</text>
    <text x="14" y="98" fill="#cecece" ${font} font-size="13"><tspan fill="${accent.hex}">&gt;</tspan> ${cut(customStatus, 36)}</text>
    <rect x="12" y="109" width="316" height="56" fill="#0c0c0c" stroke="#242424"/>
    <text x="21" y="125" fill="${accent.hex}" ${font} font-size="11.5" font-weight="700">${cut(activityTag, 28)}</text>
    <text x="21" y="142" fill="#cecece" ${font} font-size="13" font-weight="700">${cut(activityTitle, 37)}</text>
    <text x="21" y="156" fill="#969696" ${font} font-size="11.5">${cut(activitySub, 42)}</text>
    ${progress === null ? "" : `<rect x="12" y="162" width="316" height="3" fill="#1c1c1c"/><rect x="12" y="162" width="${Math.round(316 * progress)}" height="3" fill="${accent.hex}"/>`}
  </svg>`;
}

export default async function handler(req, res) {
  const accent = await getActiveAccent(req.query?.accent);

  let displayName = "SHADOW";
  let username = ".grey_shadow.";
  let statusKey = "offline";
  let platform = "OFFLINE";
  let customStatus = "Vibe Coding ^_^";
  let activityTag = "SESSION // STANDBY";
  let activityTitle = "Currently offline";
  let activitySub = `github.com/${GH_USER} · moon`;
  let progress = null;
  let avatarDataUri = null;

  try {
    const r = await fetch(`https://api.lanyard.rest/v1/users/${DISCORD_ID}`);
    if (r.ok) {
      const json = await r.json();
      if (json.success && json.data) {
        const d = json.data;
        const u = d.discord_user || {};
        displayName = u.global_name || u.display_name || u.username || displayName;
        username = u.username || username;
        statusKey = (d.discord_status || "offline").toLowerCase();
        platform = d.active_on_discord_desktop
          ? "DESKTOP"
          : d.active_on_discord_web
          ? "WEB"
          : d.active_on_discord_mobile
          ? "MOBILE"
          : statusKey === "offline"
          ? "OFFLINE"
          : "ACTIVE";

        const customAct = (d.activities || []).find((a) => a.type === 4);
        const emoji = customAct?.emoji?.name ? `${customAct.emoji.name} ` : "";
        customStatus = customAct?.state
          ? `${emoji}${customAct.state}`
          : statusKey === "offline"
          ? "Offline — leave a ping on Discord"
          : "Vibe Coding ^_^";

        if (d.listening_to_spotify && d.spotify) {
          activityTag = "AUDIO // SPOTIFY";
          activityTitle = `${d.spotify.song} — ${d.spotify.artist}`;
          activitySub = d.spotify.album || "Listening on Spotify";
          const start = d.spotify.timestamps?.start;
          const end = d.spotify.timestamps?.end;
          if (start && end && end > start) {
            progress = Math.max(0, Math.min(1, (Date.now() - start) / (end - start)));
          }
        } else {
          const appAct = (d.activities || []).find((a) => a.type !== 4);
          if (appAct) {
            activityTag = `ACTIVITY // ${(appAct.name || "APP").toUpperCase().slice(0, 18)}`;
            activityTitle = appAct.details || appAct.name || "Active session";
            activitySub = appAct.state || `Active on Discord ${platform}`;
          } else if (statusKey !== "offline") {
            activityTag = "SESSION // LIVE";
            activityTitle = "No active app — Vibe Coding ^_^";
            activitySub = `github.com/${GH_USER} · moon`;
          }
        }

        if (u.avatar) {
          avatarDataUri = await fetchDataUri(
            `https://cdn.discordapp.com/avatars/${DISCORD_ID}/${u.avatar}.png?size=128`
          );
        }
      }
    }
  } catch {
    // graceful fallback
  }

  const st = STATUS_MAP[statusKey] || STATUS_MAP.offline;
  const isLive = statusKey !== "offline";

  if (req.query?.size === "sm") {
    setNoCacheSvgHeaders(res);
    res.status(200).send(renderSmall({ accent, st, isLive, avatarDataUri, displayName, username, customStatus, activityTag, activityTitle, activitySub, progress }));
    return;
  }

  const avatarBlock = avatarDataUri
    ? `<image href="${avatarDataUri}" x="20" y="30" width="70" height="70" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect x="20" y="30" width="70" height="70" fill="#141414"/><text x="55" y="72" text-anchor="middle" fill="${accent.hex}" font-family="monospace" font-size="24" font-weight="800">SG</text>`;

  const eq = isLive
    ? `<g fill="${accent.hex}">
        <rect x="726" y="132" width="6" height="20" class="e1"/>
        <rect x="737" y="125" width="6" height="27" class="e2"/>
        <rect x="748" y="135" width="6" height="17" class="e1"/>
        <rect x="759" y="123" width="6" height="29" class="e2"/>
        <rect x="770" y="130" width="6" height="22" class="e1"/>
        <rect x="781" y="127" width="6" height="25" class="e2"/>
        <rect x="792" y="134" width="6" height="18" class="e1"/>
      </g>`
    : `<text x="724" y="144" fill="#555555" font-family="monospace" font-size="11">[STANDBY]</text>`;

  const progBar =
    progress !== null
      ? `<rect x="30" y="160" width="670" height="3" fill="#1c1c1c"/><rect x="30" y="160" width="${Math.round(670 * progress)}" height="3" fill="${accent.hex}"/>`
      : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="830" height="176" viewBox="0 0 830 176">
    <style>
      @keyframes pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
      @keyframes eq1 { 0%,100% { transform: scaleY(0.3); } 50% { transform: scaleY(1); } }
      @keyframes eq2 { 0%,100% { transform: scaleY(0.95); } 50% { transform: scaleY(0.25); } }
      .p { animation: pulse 2s ease-in-out infinite; }
      .e1 { transform-box: fill-box; transform-origin: bottom; animation: eq1 0.85s ease-in-out infinite; }
      .e2 { transform-box: fill-box; transform-origin: bottom; animation: eq2 1.05s ease-in-out infinite; }
    </style>
    <rect x="0.75" y="9" width="828.5" height="166" fill="#141414" stroke="#323232" stroke-width="1.5"/>
    <rect x="14" y="0" width="160" height="18" fill="#0c0c0c"/>
    <text x="22" y="13" fill="${accent.hex}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5" font-weight="700">02</text>
    <text x="42" y="13" fill="#969696" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11.5">// discord.live</text>
    <rect x="662" y="0" width="154" height="18" fill="#0c0c0c"/>
    <text x="672" y="13" fill="#666666" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">${esc(platform.toLowerCase())} · live-api</text>

    <rect x="18" y="28" width="74" height="74" fill="#0c0c0c" stroke="${st.color}" stroke-width="1.8"/>
    ${avatarBlock}
    <rect x="78" y="88" width="14" height="14" fill="#0c0c0c"/>
    <rect x="81" y="91" width="8" height="8" fill="${st.color}" class="${isLive ? "p" : ""}"/>

    <text x="110" y="52" fill="#cecece" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="22" font-weight="800" letter-spacing="1.2">${esc(displayName.slice(0, 20))}</text>
    <text x="218" y="52" fill="#777777" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="14">${esc(username.slice(0, 24))}</text>

    <rect x="676" y="30" width="136" height="28" fill="#0c0c0c" stroke="${st.color}" stroke-width="1.2"/>
    <rect x="688" y="40" width="8" height="8" fill="${st.color}" class="${isLive ? "p" : ""}"/>
    <text x="704" y="48.5" fill="${st.color}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="12.5" font-weight="800">${st.label}</text>

    <text x="110" y="76" fill="#cecece" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13.5"><tspan fill="${accent.hex}">&gt;</tspan> ${esc(customStatus.slice(0, 48))}</text>
    <text x="110" y="96" fill="#777777" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="11">CLIENT: ${esc(platform)}  │  ID: ${DISCORD_ID}  │  CLICK TO OPEN DISCORD</text>

    <rect x="18" y="112" width="794" height="52" fill="#0c0c0c" stroke="#242424" stroke-width="1"/>
    <text x="30" y="128" fill="${accent.hex}" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5" font-weight="700">${esc(activityTag.slice(0, 28))}</text>
    <text x="30" y="145" fill="#cecece" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="13" font-weight="700">${esc(activityTitle.slice(0, 48))}</text>
    <text x="30" y="157" fill="#888888" font-family="'Cascadia Mono','DM Mono',Consolas,monospace" font-size="10.5">${esc(activitySub.slice(0, 56))}</text>
    ${progBar}
    ${eq}
  </svg>`;

  setNoCacheSvgHeaders(res);
  res.status(200).send(resizeSvg(svg, req.query));
}
