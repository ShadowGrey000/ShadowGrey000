// The project panel and the before/after theme demo. index.html imports this and opens a view from the page address:
// #spotify-system24 shows a project, #demo or #demo-gmail shows the comparison.

const DEMOS = [
  { id: "discord", label: "Discord", project: "discord-system24", ratio: "16 / 9", note: "Sample server. The stock side is a recreation, because a real one would show private chats." },
  { id: "spotify", label: "Spotify", project: "spotify-system24", ratio: "16 / 9", note: "The real web player, signed out." },
  { id: "gmail", label: "Gmail", project: "gmail-system24", ratio: "16 / 10", note: "Sample mail. The stock side is a recreation, because a real one would show private mail." },
  { id: "web", label: "Any website", project: "universal-system24", ratio: "16 / 10", note: "Wikipedia with Universal-system24." },
];

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fileSize = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.round(bytes / 1e3)} KB`);

export function createShowcase({ overlay, box, behind, accents, getAccent, pickAccent, logo, toast, close }) {
  let demo = null, position = 50, returnFocus = null;

  function show(title, body) {
    if (!overlay.classList.contains("open")) returnFocus = document.activeElement;
    box.innerHTML = `
      <header class="show-head"><h2 id="show-title">${title}</h2><button type="button" class="hud-btn" data-close>ESC ✕</button></header>
      ${body}`;
    overlay.classList.add("open");
    overlay.scrollTop = 0;
    behind.forEach((el) => (el.inert = true));
    document.documentElement.classList.add("showing");
    box.querySelector("[data-close]").focus({ preventScroll: true });
  }

  function hide() {
    if (!overlay.classList.contains("open")) return;
    overlay.classList.remove("open");
    behind.forEach((el) => (el.inert = false));
    document.documentElement.classList.remove("showing");
    box.replaceChildren();
    demo = null;
    returnFocus?.focus?.({ preventScroll: true });
  }

  async function copy(text, message) {
    try { await navigator.clipboard.writeText(text); toast(message); }
    catch { toast("COPY BLOCKED // SELECT THE TEXT INSTEAD"); }
  }

  function openProject({ slug, name, kind, url, description, tags, stars, lang, stats, info = {} }) {
    const shots = (info.shots || []).map((alt, i) => ({ alt, src: `/bio/assets/shots/${slug}/${i + 1}.webp` }));
    const facts = [
      stats?.version && ["version", stats.version],
      stats?.released && ["released", stats.released],
      ["downloads", (stats?.downloads || 0).toLocaleString("en-US")],
      ["stars", stars ?? 0],
      ["language", lang],
    ].filter(Boolean);
    const commands = Object.entries(info.command || {});
    const systems = { windows: "WINDOWS · POWERSHELL", unix: "MACOS / LINUX" };
    show(`${logo(name)}<span>${esc(name)}<small>${esc(kind)}</small></span>`, `
      <div class="show-cols">
        <div class="show-media">
          ${shots.length ? `<img class="show-shot" src="${shots[0].src}" alt="${esc(shots[0].alt)}" /><p class="show-caption">${esc(shots[0].alt)}</p>` : `<div class="show-shot show-empty">${logo(name)}</div>`}
          ${shots.length > 1 ? `<div class="show-thumbs">${shots.map((s, i) => `<button type="button" data-shot="${i}" aria-pressed="${i === 0}" aria-label="Show: ${esc(s.alt)}"><img src="${s.src}" alt="" loading="lazy" /></button>`).join("")}</div>` : ""}
        </div>
        <div class="show-info">
          <p>${esc(description)}</p>
          <dl class="show-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
          <div class="tag-list">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
          <h3>INSTALL</h3>
          ${commands.map(([system, command]) => `
            <div class="show-command"><span>${systems[system]}</span><button type="button" class="hud-btn primary" data-copy="${esc(command)}">COPY</button><code>${esc(command)}</code></div>`).join("")}
          ${info.steps ? `<ol class="show-steps">${info.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : `<p>Install steps are in the README on GitHub.</p>`}
          ${info.needs ? `<p class="show-needs">Needs: ${esc(info.needs)}.</p>` : ""}
          <div class="show-actions">
            <a class="s-btn primary" href="${esc(stats?.file?.url || `${url}/releases/latest`)}"${stats?.file ? "" : ' target="_blank" rel="noopener noreferrer"'}>↓ DOWNLOAD${stats?.file ? ` ${esc(stats.version)} · ${fileSize(stats.file.bytes)}` : ""}</a>
            <a class="s-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">GITHUB ↗</a>
            ${info.demo ? `<a class="s-btn" href="#demo-${info.demo}">◐ BEFORE / AFTER</a>` : ""}
            <button type="button" class="s-btn" data-link>COPY LINK</button>
          </div>
        </div>
      </div>`);
    box.querySelectorAll("[data-shot]").forEach((button) => (button.onclick = () => {
      const shot = shots[button.dataset.shot];
      Object.assign(box.querySelector(".show-shot"), { src: shot.src, alt: shot.alt });
      box.querySelector(".show-caption").textContent = shot.alt;
      box.querySelectorAll("[data-shot]").forEach((b) => b.setAttribute("aria-pressed", b === button));
    }));
    box.querySelectorAll("[data-copy]").forEach((button) => (button.onclick = () => copy(button.dataset.copy, "COPIED // INSTALL COMMAND")));
    box.querySelector("[data-link]").onclick = () => copy(location.href, "COPIED // LINK");
  }

  function openDemo(id) {
    demo = DEMOS.find((d) => d.id === id) || DEMOS[0];
    show(`<span>Before / after<small>DRAG THE LINE · PICK A COLOR</small></span>`, `
      <nav class="show-tabs" aria-label="Theme">${DEMOS.map((d) => `<a class="hud-btn ${d === demo ? "primary" : ""}" href="#demo-${d.id}"${d === demo ? ' aria-current="true"' : ""}>${d.label}</a>`).join("")}</nav>
      <div class="demo-stage" style="aspect-ratio:${demo.ratio}">
        <img src="/bio/assets/demo/${demo.id}-stock.webp" alt="${demo.label} without the theme" draggable="false" />
        <img class="demo-after" alt="${demo.label} with the system24 theme" draggable="false" />
        <span class="demo-label">BEFORE</span><span class="demo-label after">AFTER</span>
        <i class="demo-line" aria-hidden="true"></i>
        <input type="range" min="0" max="100" step="any" aria-label="Move the line between before and after" />
      </div>
      <div class="demo-foot">
        <div class="swatches" role="group" aria-label="Accent color">${Object.entries(accents).map(([key, a]) => `<button type="button" class="sw" data-key="${key}" aria-label="${a.label}" style="--sw:${a.hex};--sw-bg:${a.bg}"><i></i></button>`).join("")}</div>
        <p>${demo.note}</p>
        <a class="s-btn primary" href="#${demo.project}">GET THIS THEME →</a>
      </div>`);
    const stage = box.querySelector(".demo-stage"), range = box.querySelector("input");
    const move = () => { position = Number(range.value); stage.style.setProperty("--at", `${position}%`); };
    range.value = position;
    range.oninput = move;
    move();
    box.querySelectorAll(".sw").forEach((button) => (button.onclick = () => pickAccent(button.dataset.key)));
    recolor();
  }

  // Loads the picture for the active accent first, then swaps it in, so the stage never flashes empty.
  async function recolor() {
    if (!demo) return;
    const accent = getAccent(), src = `/bio/assets/demo/${demo.id}-${accent}.webp`, target = box.querySelector(".demo-after");
    box.querySelectorAll(".sw").forEach((b) => b.classList.toggle("active", b.dataset.key === accent));
    const next = new Image();
    next.src = src;
    try { await next.decode(); } catch { return; }
    if (target.isConnected && getAccent() === accent) target.src = src;
  }

  overlay.addEventListener("click", (e) => { if (e.target === overlay || e.target.closest("[data-close]")) close(); });

  return { openProject, openDemo, recolor, hide, get isOpen() { return overlay.classList.contains("open"); } };
}
