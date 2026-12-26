// Phone versions of the profile panels, written to assets/sm. The desktop panels are 830px wide, so on a
// phone their text shrinks to about 4px. These are drawn 340px wide, close to the width a phone gives them.

const W = 340;
const FONT = `font-family="'Cascadia Mono','DM Mono',Consolas,monospace"`;

export function makePhonePanels({ config, gh, accentKey, COLORS: C, esc, wrapText, isTheme, thumbUri, appIcon, writeSvg }) {
  const text = (x, y, str, { size = 13, fill = C.text, weight = 400, end = false } = {}) =>
    `<text x="${x}" y="${y}" fill="${fill}" ${FONT} font-size="${size}" font-weight="${weight}"${end ? ' text-anchor="end"' : ""}>${str}</text>`;
  const panel = (h, { y = 0.75, fill = C.panel } = {}) =>
    `<rect x="0.75" y="${y}" width="${W - 1.5}" height="${h - y - 0.75}" fill="${fill}" stroke="${C.line}" stroke-width="1.4"/>`;
  // The large width lets GitHub's max-width: 100% stretch the panel across the screen.
  const write = (name, h, body) =>
    writeSvg(`sm/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${h * 2}" viewBox="0 0 ${W} ${h}">${body}</svg>`);
  const cut = (str, max) => (str.length > max ? `${str.slice(0, max - 1).trimEnd()}…` : str);
  const dot = `<style>@keyframes pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } } .p { animation: pulse 2s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .p { animation: none; } }</style>`;

  write("bar-left", 34, `<rect width="${W}" height="34" fill="${C.bg}"/>${panel(34, { fill: C.bg })}
    ${text(14, 22, esc(config.username.toUpperCase()), { fill: C.accent, weight: 700 })}
    ${text(W - 14, 22, "tap a color ↓", { fill: C.muted, size: 12, end: true })}`);

  write("bar-right", 38, `${dot}<rect width="${W}" height="38" fill="${C.bg}"/>${panel(38, { fill: C.bg })}
    <circle cx="20" cy="19" r="4.5" fill="${C.accent}" class="p"/>
    ${text(34, 24, "HIREABLE", { size: 14, weight: 700 })}${text(W - 14, 24, "message me ↗", { size: 13, fill: C.accent, end: true })}`);

  write("header-main", 142, `<rect width="${W}" height="142" fill="${C.bg}"/>${panel(142, { fill: C.bg })}
    ${text(14, 44, esc(config.displayName.toUpperCase()), { size: 32, weight: 800 })}
    <rect x="${20 + config.displayName.length * 19.2}" y="19" width="13" height="28" fill="${C.accent}"/>
    ${text(14, 72, esc(config.motto), { size: 15, fill: C.accent, weight: 700 })}
    ${text(14, 92, "rust · egui · glsl · ai · system24", { fill: C.muted })}
    <rect x="14" y="104" width="${W - 28}" height="26" fill="${C.accentBg}" stroke="${C.accent}"/>
    ${text(24, 121.5, "OPEN LIVE HUB", { weight: 700, fill: C.accent })}${text(W - 24, 121.5, "↗", { weight: 700, fill: C.accent, end: true })}`);

  const facts = [
    ["location", config.location],
    ["repos", `${gh.publicRepos} public`],
    ["stars", String(gh.totalStars)],
    ["downloads", gh.totalDownloads.toLocaleString("en-US")],
    ["status", "● hireable"],
  ];
  const langs = gh.languages.slice(0, 5);
  const langTop = 38 + facts.length * 24 + 22;
  const telemetryHeight = langTop + 22 + langs.length * 24;
  write("telemetry", telemetryHeight, `<rect width="${W}" height="${telemetryHeight}" fill="${C.bg}"/>${panel(telemetryHeight)}
    ${text(14, 24, `<tspan fill="${C.accent}" font-weight="700">03</tspan> // about`, { fill: C.muted })}
    ${facts.map(([k, v], i) => `${text(14, 50 + i * 24, k, { size: 14, fill: C.muted })}${text(W - 14, 50 + i * 24, esc(v), { size: 14, weight: 700, end: true, fill: i === facts.length - 1 ? C.accent : C.text })}`).join("")}
    <line x1="14" y1="${langTop - 18}" x2="${W - 14}" y2="${langTop - 18}" stroke="${C.line}"/>
    ${langs.map((l, i) => {
      const y = langTop + 8 + i * 24;
      return `${text(14, y, esc(l.name), { size: 14 })}
        <rect x="118" y="${y - 10}" width="146" height="10" fill="${C.bg}" stroke="${C.line}"/>
        <rect x="119" y="${y - 9}" width="${Math.max(3, Math.round(l.pct * 1.44))}" height="8" fill="${C.accent}" opacity="${[1, 0.8, 0.64, 0.5, 0.4][i]}"/>
        ${text(W - 14, y, `${l.pct.toFixed(1)}%`, { size: 13, fill: i ? C.muted : C.accent, end: true })}`;
    }).join("")}`);

  const header = (name, num, title, right = "") =>
    write(name, 30, `<line x1="0" y1="15" x2="${W}" y2="15" stroke="${C.line}" stroke-width="1.2"/>
      <rect x="0" y="4" width="${title.length * 8.4 + 60}" height="22" fill="${C.bg}"/>
      ${text(8, 20, `<tspan fill="${C.accent}" font-weight="700">${num}</tspan> // ${esc(title)}`, { size: 14, fill: C.muted })}
      ${right ? `<rect x="${W - right.length * 7.8 - 16}" y="4" width="${right.length * 7.8 + 16}" height="22" fill="${C.bg}"/>${text(W - 8, 20, esc(right), { size: 13, fill: C.accent, end: true })}` : ""}`);
  header("projects-header", "04", "apps");
  header("suite-header", "05", "system24 themes", "before / after ↗");
  header("activity-header", "06", "activity");
  header("uplinks-header", "08", "links");

  config.featuredRepos.forEach((repo, idx) => {
    const live = gh.reposByName[repo.name] || {};
    const counts = `★ ${live.stars || 0}  ↓ ${live.downloads || 0}`;
    if (isTheme(repo)) {
      const thumb = thumbUri(repo);
      write(`repo-${idx + 1}`, 78, `<rect width="${W}" height="78" fill="${C.bg}"/>${panel(78, { fill: C.bg })}
        ${thumb ? `<image href="${thumb}" x="1.5" y="1.5" width="133" height="75" preserveAspectRatio="xMidYMid slice"/>` : `<rect x="1.5" y="1.5" width="133" height="75" fill="${C.panel}"/>`}
        <rect x="134" y="1.5" width="2.5" height="75" fill="${C.accent}"/>
        ${appIcon(repo, 147, 13.5, 21)}
        ${text(175, 29, esc(cut(repo.short, 19)), { size: 13.5, weight: 800 })}
        ${text(147, 54, counts, { fill: C.accent, weight: 700 })}${text(W - 12, 54, esc(live.version || ""), { fill: C.muted, end: true })}`);
      return;
    }
    const lines = wrapText(repo.desc, 38, 3);
    const h = 74 + lines.length * 19;
    write(`repo-${idx + 1}`, h, `<rect width="${W}" height="${h}" fill="${C.bg}"/>${panel(h, { fill: C.bg })}
      <rect x="0.75" y="0.75" width="3" height="${h - 1.5}" fill="${C.accent}"/>
      ${appIcon(repo, 16, 9, 26)}
      ${text(51, 28, esc(repo.short), { size: 17, weight: 800 })}
      ${lines.map((line, i) => text(16, 51 + i * 19, esc(line), { fill: C.muted, size: 13.5 })).join("")}
      ${text(16, h - 15, `${counts}  ${esc(live.lang || "")}`, { fill: C.accent, weight: 700 })}${text(W - 14, h - 15, esc(live.version || ""), { fill: C.muted, end: true })}`);
  });

  const pushes = gh.recentPushes.slice(0, 3);
  const logHeight = 14 + pushes.length * 44;
  write("activity-log", logHeight, `<rect width="${W}" height="${logHeight}" fill="${C.bg}"/>${panel(logHeight, { fill: C.bg })}
    ${pushes.map((p, i) => `${text(14, 26 + i * 44, esc(cut(p.short, 24)), { size: 14, weight: 700 })}${text(W - 14, 26 + i * 44, esc(p.date.slice(5)), { fill: C.accent, end: true })}${text(14, 44 + i * 44, esc(cut(p.msg, 38)), { fill: C.muted, size: 12.5 })}`).join("")}`);

  [["GITHUB", config.username], ["DISCORD", config.discordHandle], ["ALL REPOS", `${gh.publicRepos} public`], ["LIVE HUB", "open ↗"]].forEach(([k, v], i) => {
    const hub = i === 3;
    write(`uplink-${i + 1}`, 44, `<rect width="${W}" height="44" fill="${C.bg}"/>
      <rect x="0.75" y="0.75" width="${W - 1.5}" height="42.5" fill="${hub ? C.accentBg : C.bg}" stroke="${hub ? C.accent : C.line}" stroke-width="1.4"/>
      ${text(14, 27, k, { size: 14, weight: 700, fill: C.accent })}${text(W - 14, 27, esc(v), { size: 14, end: true })}`);
  });

  write("statusline", 34, `${panel(34)}<rect x="0.75" y="0.75" width="92" height="32.5" fill="${C.accent}"/>
    <text x="47" y="22" text-anchor="middle" fill="${C.bg}" ${FONT} font-size="13" font-weight="800">SYSTEM24</text>
    ${text(104, 22, `accent:${accentKey}`, { fill: C.muted })}${text(W - 12, 22, esc(config.motto), { fill: C.accent, size: 12, end: true })}`);
}
