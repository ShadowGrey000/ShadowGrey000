// WebGL2 engine behind the Mainframe overlay: a slow drive down a mountain valley at night, past
// one tower per public repo. Loaded on launch by index.html.
//
// Drawn like the rest of the site: flat near-black surfaces, 1px grey lines, one accent color.
//
// World space: x right, y up, z forward, camera at z = 0. Everything on the ground slides
// toward the camera, so `scroll` is only needed where a pattern repeats (grid, terrain).

const TERRAIN_PERIOD = 192, ROAD_EDGE = 6.2, VIEW_DISTANCE = 180;
const TOWER_GAP = 8, TOWER_WIDTH = 1.8;
const CODE_LINES = 48, FACE_PX = 512, CODE_PX = 1536;
const MAX_WAVES = 3, MAX_PARTICLES = 2400, PARTICLE_STRIDE = 13;
const CRUISE_SPEED = 2.6, OVERCLOCK = 2.6, EYE_HEIGHT = 2.15;
const SPARK = 0, GLYPH = 1, SQUARE = 2, STAR = 3;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const rand = (lo = 0, hi = 1) => lo + Math.random() * (hi - lo);

/* ------------------------------------------------------------------ shaders */

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform mat4 uVP; uniform vec3 uCam, uAccent; uniform float uTime, uScroll;
const vec3 BG = vec3(0.047), PANEL = vec3(0.071), LINE = vec3(0.196), TEXT = vec3(0.855);
vec3 fog(vec3 c, float d) { return mix(c, BG, smoothstep(30.0, 150.0, d)); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

// Sky shapes live on a plane one unit ahead of the camera, so they never come closer.
const SKY_VS = HEAD + `layout(location=0) in vec2 aPos; layout(location=1) in vec4 aLook; uniform vec2 uF, uBank; uniform float uShift, uPx; out vec4 vLook;
void main() { vec2 r = vec2(uBank.x * aPos.x - uBank.y * aPos.y, uBank.y * aPos.x + uBank.x * aPos.y); gl_Position = vec4(r * uF + vec2(0.0, uShift), 0.0, 1.0); gl_PointSize = abs(aLook.x) * uPx; vLook = aLook; }`;
// aLook: size (negative for a four-point star), brightness, accent share, twinkle phase.
const SKY_FS = HEAD + `in vec4 vLook; uniform float uPoints; out vec4 o; void main() {
  float a = vLook.y;
  if (uPoints > 0.5) {
    a *= 0.78 + 0.22 * sin(uTime * 1.1 + vLook.w);
    if (vLook.x < 0.0) { vec2 p = abs(gl_PointCoord * 2.0 - 1.0); a *= 1.0 - smoothstep(0.86, 1.0, sqrt(p.x) + sqrt(p.y)); }
  }
  o = vec4(mix(TEXT, uAccent, vLook.z), a); }`;

const TERRAIN_VS = HEAD + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aEdge; uniform float uSide, uOffset; out vec3 vP, vE; flat out vec3 vN;
void main() { vP = vec3(aPos.x * uSide, aPos.y, aPos.z + uOffset); vN = vec3(aNormal.x * uSide, aNormal.yz); vE = aEdge; gl_Position = uVP * vec4(vP, 1.0); }`;
const TERRAIN_FS = HEAD + `in vec3 vP, vE; flat in vec3 vN; out vec4 o; void main() {
  float light = max(dot(vN, normalize(vec3(-0.62, 0.55, -0.56))), 0.0), high = smoothstep(4.0, 16.0, vP.y);
  vec3 c = BG + vec3(0.012 + 0.115 * light * (0.5 + 0.5 * high)), px = fwidth(vE);
  float edge = 1.0 - min(min(smoothstep(px.x * 0.4, px.x * 1.4, vE.x), smoothstep(px.y * 0.4, px.y * 1.4, vE.y)), smoothstep(px.z * 0.4, px.z * 1.4, vE.z));
  c = mix(c, mix(LINE * 0.86, uAccent * 0.52, high), edge * 0.74);
  o = vec4(fog(c, length(vP - uCam)), 1.0); }`;

const GROUND_VS = HEAD + `out vec3 vP; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = vec3(mix(-60.0, 60.0, q.x), 0.0, mix(0.12, ${VIEW_DISTANCE}.0, q.y)); gl_Position = uVP * vec4(vP, 1.0); }`;
const GROUND_FS = HEAD + `in vec3 vP; uniform vec4 uWave[${MAX_WAVES}]; out vec4 o;
float line(float d, float w, float f) { return (1.0 - smoothstep(w, w + f, d)) * clamp(w * 2.0 / max(f, w * 2.0), 0.35, 1.0); }
void main() {
  vec2 px = max(fwidth(vP.xz), 1e-4); float ax = abs(vP.x), z = vP.z + uScroll; vec2 g = vec2(vP.x + 1.0, z) / 2.0, f = fwidth(g), q = abs(fract(g - 0.5) - 0.5);
  vec2 l = (1.0 - smoothstep(vec2(0.006), f + 0.006, q)) * clamp(0.55 / (f * 14.0 + 0.3), 0.0, 1.0); float grid = max(l.x, l.y);
  vec3 c = mix(BG, LINE, grid * 0.8);
  c = mix(c, uAccent, line(abs(ax - 5.9), 0.016, px.x) * 0.62);
  c = mix(c, uAccent, line(ax, 0.02, px.x) * step(0.5, fract(z / 4.0)) * 0.42);
  for (int i = 0; i < ${MAX_WAVES}; i++) { // a square ring that lights the grid as it passes
    vec2 away = abs(vP.xz - uWave[i].xz); float age = uWave[i].w, r = max(away.x, away.y), front = age * 11.0, fade = pow(max(1.0 - age / 2.4, 0.0), 1.6);
    float ring = line(abs(r - front), 0.03, away.x > away.y ? px.x : px.y), wake = (1.0 - smoothstep(0.0, 5.0, front - r)) * step(r, front);
    c = mix(c, uAccent, fade * max(ring * 0.95, grid * wake * 0.6));
  }
  o = vec4(fog(c, length(vP - uCam)), 1.0); }`;

// Shared by standing towers and by the pieces they break into.
const SKIN = `
uniform vec2 uSize; uniform float uLayer, uSeed, uLock; uniform sampler2DArray uHeadTex, uCodeTex;
float stroke(float d, float w) { float f = max(fwidth(d), 1e-5); return 1.0 - smoothstep(max(w, f) - f * 0.5, max(w, f) + f * 0.5, d); }
vec3 skin(vec3 l, vec3 n) {
  float w = uSize.x, h = uSize.y; l = clamp(l, vec3(-w * 0.5, 0.0, -w * 0.5), vec3(w * 0.5, h, w * 0.5)); // MSAA can extrapolate past a thin face
  vec3 frame = mix(LINE * 1.25, uAccent, uLock);
  if (abs(n.y) > 0.5) { vec2 q = w * 0.5 - abs(l.xz); return mix(PANEL * 1.35, frame, stroke(min(q.x, q.y), 0.014)); }
  bool front = abs(n.z) > 0.5; float x = (front ? -sign(n.z) * l.x : sign(n.x) * l.z) + w * 0.5, top = h - l.y;
  float face = front ? 0.0 : n.x > 0.0 ? 0.31 : 0.57, row = (top - w) / (w * 3.0) + face + uSeed + uTime * 0.007;
  vec2 gx = dFdx(vec2(x, top) / w), gy = dFdy(vec2(x, top) / w);
  vec4 code = textureGrad(uCodeTex, vec3(x / w, row, uLayer), gx / vec2(1.0, 3.0), gy / vec2(1.0, 3.0)), head = textureGrad(uHeadTex, vec3(x / w, top / w, uLayer), gx, gy);
  vec3 c = PANEL * (front ? 1.0 : 0.78); float body = step(w, top);
  float current = step(0.955, hash(vec2(floor(row * ${CODE_LINES}.0), floor(uTime * 0.45) + uSeed * 91.0))) * body;
  c = mix(c, uAccent, current * 0.13);
  vec3 ink = code.r * vec3(0.46) + code.g * uAccent * 0.82 + code.b * vec3(0.27);
  c += body * ink * (front ? 1.0 : 0.75) * (1.0 + current * 0.5);
  c = mix(c, head.rgb, head.a * (1.0 - body) * (front ? 1.0 : 0.8));
  float ex = min(x, w - x), ey = min(top, l.y), edge = max(stroke(ex, 0.011), stroke(ey, 0.011));
  c = mix(c, frame, max(edge, stroke(abs(top - w), 0.006)));
  // Accent brackets on two opposite corners, like the site's cards.
  float a = max(stroke(x, 0.026) * step(top, 0.3), stroke(top, 0.026) * step(x, 0.3)), b = max(stroke(w - x, 0.026) * step(l.y, 0.3), stroke(l.y, 0.026) * step(w - x, 0.3));
  return mix(c, uAccent, max(a, b) * 0.9);
}`;
const TOWER_VS = HEAD + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform vec3 uOrigin; uniform vec2 uSize; out vec3 vL, vN, vP;
void main() { vL = aPos * uSize.xyx; vN = aNormal; vP = uOrigin + vL; gl_Position = uVP * vec4(vP, 1.0); }`;
const TOWER_FS = HEAD + SKIN + `in vec3 vL, vN, vP; out vec4 o; void main() { o = vec4(fog(skin(vL, vN), length(vP - uCam)), 1.0); }`;

const PIECE_VS = HEAD + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 iPos; layout(location=3) in vec4 iTurn; layout(location=4) in vec4 iHome;
uniform vec3 uCell; uniform vec2 uSize; out vec3 vL, vN, vP, vQ; flat out float vOuter; out float vFresh;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 corner = (aPos - vec3(0.0, 0.5, 0.0)) * uCell, size = uSize.xyx * 0.5, c = iHome.xyz - vec3(0.0, size.y, 0.0);
  vL = iHome.xyz + corner; vN = aNormal; vQ = (aPos - vec3(0.0, 0.5, 0.0)) * 2.0; vFresh = iPos.w;
  vOuter = step(0.0, dot(aNormal, c) - (dot(abs(aNormal), size) - dot(abs(aNormal), uCell) * 0.6));
  vP = iPos.xyz + turn(iTurn, corner * iHome.w); gl_Position = uVP * vec4(vP, 1.0); }`;
const PIECE_FS = HEAD + SKIN + `in vec3 vL, vN, vP, vQ; flat in float vOuter; in float vFresh; out vec4 o; void main() {
  vec3 q = abs(vQ) * (1.0 - abs(vN)); float d = 1.0 - max(q.x, max(q.y, q.z)); vec3 c = vOuter > 0.5 ? skin(vL, vN) : PANEL * 0.9;
  o = vec4(fog(mix(c, mix(LINE * 1.7, uAccent, vFresh), stroke(d, 0.045)), length(vP - uCam)), 1.0); }`;

const MISSILE_VS = HEAD + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform vec3 uOrigin; uniform mat3 uBasis; out vec3 vN;
void main() { vN = uBasis * aNormal; gl_Position = uVP * vec4(uOrigin + uBasis * aPos, 1.0); }`;
const MISSILE_FS = HEAD + `in vec3 vN; out vec4 o; void main() { o = vec4(mix(uAccent * 0.55, TEXT, smoothstep(-0.2, 0.7, dot(normalize(vN), normalize(vec3(-0.5, 0.75, -0.4))))), 1.0); }`;

const PARTICLE_VS = HEAD + `layout(location=0) in vec3 iPos; layout(location=1) in vec3 iVel; layout(location=2) in vec2 iShape; layout(location=3) in vec3 iMeta; layout(location=4) in vec2 iInk; out vec2 vQ, vInk; flat out vec3 vM;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vQ = q; vM = iMeta; vInk = iInk; vec3 view = normalize(iPos - uCam), p;
  if (iMeta.x < 0.5) { vec3 dir = iVel - view * dot(iVel, view); float len = length(dir); dir = len > 0.001 ? dir / len : vec3(1, 0, 0); p = iPos + dir * q.x * (iShape.x + len * iMeta.z) + cross(view, dir) * q.y * max(iShape.x, length(iPos - uCam) * 0.0011); }
  else { vec3 right = normalize(cross(vec3(0, 1, 0), view)), up = cross(view, right); float c = cos(iShape.y), s = sin(iShape.y); vec2 r = mat2(c, s, -s, c) * q * iShape.x; p = iPos + right * r.x + up * r.y; }
  gl_Position = uVP * vec4(p, 1.0); }`;
const PARTICLE_FS = HEAD + `in vec2 vQ, vInk; flat in vec3 vM; uniform sampler2D uGlyphs; out vec4 o; void main() {
  float a = vInk.x;
  if (vM.x < 0.5) a *= smoothstep(-1.0, 1.0, vQ.x);
  else if (vM.x < 1.5) a *= texture(uGlyphs, (vec2(mod(vM.z, 8.0), floor(vM.z / 8.0)) + clamp(vQ * vec2(0.5, -0.5) + 0.5, 0.02, 0.98)) / 8.0).r;
  else if (vM.x > 2.5) { vec2 p = sqrt(abs(vQ)); a *= 1.0 - smoothstep(0.92, 1.0, p.x + p.y); }
  o = vec4(mix(TEXT, uAccent, vInk.y), a); }`;

/* ------------------------------------------------------------------ GL helpers */

function createProgram(gl, vs, fs) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return { program, at: new Map() };
}

function finishProgram(gl, name, p) {
  if (gl.getProgramParameter(p.program, gl.LINK_STATUS)) return;
  const logs = gl.getAttachedShaders(p.program).map((s) => gl.getShaderInfoLog(s)).join("\n");
  throw new Error(`Mainframe shader "${name}" failed: ${logs || gl.getProgramInfoLog(p.program)}`);
}

/* ------------------------------------------------------------------ tower artwork */

const FONT = "'Cascadia Mono', 'DM Mono', Consolas, monospace";
const KEYWORDS = new Set(("let mut fn pub use impl struct enum match if else for while loop return self Self const static async await move ref in as where trait mod crate Some None Ok Err true false " +
  "var function new typeof null undefined class import export default from this throw try catch of break continue").split(" "));

function newCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}

// Channels: red plain text, green keywords (tinted with the accent in the shader), blue comments and punctuation.
function paintCode(lines) {
  const canvas = newCanvas(FACE_PX, CODE_PX), ctx = canvas.getContext("2d"), step = CODE_PX / CODE_LINES;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, FACE_PX, CODE_PX);
  ctx.font = `500 22px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.globalCompositeOperation = "lighter";
  const advance = ctx.measureText("0").width;
  for (let row = 0; row < CODE_LINES; row++) {
    const line = lines[row % lines.length] || "", y = (row + 0.5) * step;
    ctx.fillStyle = "#00f"; ctx.fillText(String(row + 1).padStart(2, "0"), 20, y);
    const comment = line.search(/\/\/|\/\*|^\s*\*|^\s*#(?!\[)/);
    for (const m of line.matchAll(/"[^"]*"?|'[^']*'?|`[^`]*`?|[A-Za-z_][\w-]*|\d[\w.]*|[^\sA-Za-z_\d]/g)) {
      const word = m[0], first = word[0];
      if (comment >= 0 && m.index >= comment) ctx.fillStyle = "#00f";
      else if (KEYWORDS.has(word) || /\d/.test(first) || word.startsWith("--")) ctx.fillStyle = "#0f0";
      else if (/["'`]/.test(first)) ctx.fillStyle = "#0b0";
      else if (/[A-Za-z_]/.test(first)) ctx.fillStyle = "#f00";
      else ctx.fillStyle = "#00f";
      ctx.fillText(word, 62 + m.index * advance, y);
    }
  }
  return canvas;
}

function wrapName(ctx, name, maxWidth) {
  for (let size = 56; ; size -= 2) {
    ctx.font = `700 ${size}px ${FONT}`;
    if (ctx.measureText(name).width <= maxWidth) return { size, lines: [name] };
    if (size > 50) continue;
    const parts = name.split(/(?<=[-_ ])/), lines = [""];
    for (const part of parts) {
      if (lines.at(-1) && ctx.measureText(lines.at(-1) + part).width > maxWidth) lines.push(part);
      else lines[lines.length - 1] += part;
    }
    if (size <= 26 || (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxWidth))) return { size, lines };
  }
}

function paintHeader(repo, icon, accentHex) {
  const S = FACE_PX, canvas = newCanvas(S, S), ctx = canvas.getContext("2d");
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const { size, lines } = wrapName(ctx, repo.name, S - 64), tile = lines.length > 1 ? 220 : 244, left = (S - tile) / 2, top = 60;
  ctx.fillStyle = "#0c0c0c"; ctx.fillRect(left, top, tile, tile);
  ctx.strokeStyle = "#424242"; ctx.lineWidth = 4; ctx.strokeRect(left + 2, top + 2, tile - 4, tile - 4);
  if (icon) {
    // Icons are white masks; tint them with the current accent.
    const glyph = tile * 0.56, art = newCanvas(256, 256), pen = art.getContext("2d");
    pen.drawImage(icon, 0, 0, 256, 256); pen.globalCompositeOperation = "source-in"; pen.fillStyle = accentHex; pen.fillRect(0, 0, 256, 256);
    ctx.imageSmoothingQuality = "high"; ctx.drawImage(art, (S - glyph) / 2, top + (tile - glyph) / 2, glyph, glyph);
  } else {
    ctx.fillStyle = accentHex; ctx.font = `700 ${tile * 0.4}px ${FONT}`;
    ctx.fillText(repo.name.split(/[-_ ]/).map((p) => p[0]).join("").slice(0, 2).toUpperCase(), S / 2, top + tile / 2 + 4);
  }
  ctx.font = `700 ${size}px ${FONT}`; ctx.fillStyle = "#dadada";
  const middle = top + tile + (S - top - tile) / 2 - 4;
  lines.forEach((line, i) => ctx.fillText(line, S / 2, middle + (i - (lines.length - 1) / 2) * size * 1.14));
  return canvas;
}

// Stand-in for repos published after mainframe-data.json was generated.
function codeFromRepo(repo) {
  const words = `${repo.desc || ""} ${(repo.tags || []).join(" ")}`.toLowerCase().match(/[a-z]{3,}/g) || ["system24"];
  const id = repo.name.replace(/\W+/g, "_").toLowerCase();
  return Array.from({ length: CODE_LINES }, (_, i) => {
    const a = words[i % words.length], b = words[(i * 7 + 3) % words.length];
    return [`fn ${a}_${b}() {`, `  let ${b} = ${id};`, `  if ${a}.ready() {`, `    return "${b}";`, "  }", "}", ""][i % 7];
  });
}

const loadImage = (src) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = src;
});

/* ------------------------------------------------------------------ geometry */

function boxGeometry() {
  const out = [];
  const face = (n, u, v) => {
    const at = (a, b) => out.push(...[0, 1, 2].map((i) => (n[i] + u[i] * a + v[i] * b) * 0.5 + (i === 1 ? 0.5 : 0)), ...n);
    at(-1, -1); at(1, -1); at(1, 1); at(-1, -1); at(1, 1); at(-1, 1);
  };
  face([0, 0, -1], [1, 0, 0], [0, 1, 0]); face([0, 0, 1], [-1, 0, 0], [0, 1, 0]);
  face([1, 0, 0], [0, 0, 1], [0, 1, 0]); face([-1, 0, 0], [0, 0, -1], [0, 1, 0]);
  face([0, 1, 0], [1, 0, 0], [0, 0, 1]); face([0, -1, 0], [1, 0, 0], [0, 0, -1]);
  return new Float32Array(out);
}

// A square dart: four long faces, a blunt tail and two crossed fins.
function missileGeometry() {
  const out = [], nose = [0, 0, 0.55], tail = [[-0.07, -0.07, -0.4], [0.07, -0.07, -0.4], [0.07, 0.07, -0.4], [-0.07, 0.07, -0.4]];
  const tri = (a, b, c, n) => { for (const p of [a, b, c]) out.push(...p, ...n); };
  [[0, -1, 0.15], [1, 0, 0.15], [0, 1, 0.15], [-1, 0, 0.15]].forEach((n, i) => tri(tail[i], tail[(i + 1) % 4], nose, n));
  tri(tail[0], tail[1], tail[2], [0, 0, -1]); tri(tail[0], tail[2], tail[3], [0, 0, -1]);
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tri([x * 0.05, y * 0.05, -0.12], [x * 0.22, y * 0.22, -0.48], [x * 0.05, y * 0.05, -0.4], [y, x, 0]);
  return new Float32Array(out);
}

// One loop of low-poly mountains. Rows wrap, so the last strip joins the first.
function terrainGeometry() {
  const cell = (i, j, per) => { let n = Math.imul(i + 1000, 374761393) ^ Math.imul((((j % per) + per) % per) + 1000, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const noise = (x, z, per) => {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return mix(mix(cell(i, j, per), cell(i + 1, j, per), u), mix(cell(i, j + 1, per), cell(i + 1, j + 1, per), u), v);
  };
  const height = (w, z) => {
    let ridge = 0, amp = 0.55, scale = 1 / 16;
    for (let o = 0; o < 4; o++) { const r = 1 - Math.abs(2 * noise(w * scale + o * 9.3, z * scale, TERRAIN_PERIOD * scale) - 1); ridge += r * r * amp; amp *= 0.5; scale *= 2; }
    const rise = clamp(w / 26, 0, 1), massif = 0.65 + 0.7 * noise(w / 48 + 40, z / 48, TERRAIN_PERIOD / 48);
    return clamp(w / 3, 0, 1) * ridge * 1.1 + rise * rise * (3 - 2 * rise) * massif * (2.5 + 19 * ridge * ridge);
  };
  const columns = [0, 1.8, 4.2, 7, 10.2, 13.8, 17.8, 22.2, 27, 32.5, 39, 47, 57, 70, 88], step = 3, rows = TERRAIN_PERIOD / step;
  const point = (r, c) => {
    const row = r % rows, gap = c ? columns[c] - columns[c - 1] : 0, w = columns[c] + (cell(c, row + 500, 9999) - 0.5) * gap * 0.6, z = row * step + (c ? (cell(c + 50, row, 9999) - 0.5) * step * 0.7 : 0);
    return [ROAD_EDGE + w, height(Math.max(0, w), z) - 0.06, z + (r - row) * step];
  };
  const out = [], tri = (a, b, c) => {
    const u = b.map((v, i) => v - a[i]), v = c.map((k, i) => k - a[i]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) * (n[1] < 0 ? -1 : 1) || 1; n = n.map((k) => k / len);
    out.push(...a, ...n, 1, 0, 0, ...b, ...n, 0, 1, 0, ...c, ...n, 0, 0, 1);
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns.length - 1; c++) {
    const a = point(r, c), b = point(r, c + 1), d = point(r + 1, c), e = point(r + 1, c + 1);
    if ((r + c) % 2) { tri(a, b, d); tri(b, e, d); } else { tri(a, b, e); tri(a, e, d); }
  }
  return new Float32Array(out);
}

// Square dots, a few four-point stars joined into constellations, and a ringed planet in outline.
function skyGeometry() {
  const points = [], lines = [], dot = (x, y, size, alpha, accent) => points.push(x, y, size, alpha, accent, rand(0, 6.3));
  const line = (a, b, alpha, accent) => lines.push(...a, 1, alpha, accent, 0, ...b, 1, alpha, accent, 0);
  const planet = { x: 0.42, y: 0.315, r: 0.052 }, clear = (x, y) => Math.hypot(x - planet.x, y - planet.y) > planet.r * 1.02;
  for (let i = 0; i < 2100; i++) {
    let x = rand(-1.1, 1.1), y = rand(0.01, 0.9);
    if (i % 5 < 2) { const along = rand(-1.1, 1.1), across = (Math.random() + Math.random() + Math.random() - 1.5) * 0.13; x = along * 0.87 - across * 0.5; y = Math.abs(0.27 + along * 0.5 + across * 0.87); } // a band of dust
    if (clear(x, y)) dot(x, y, i % 9 ? 1.4 : 2.3, rand(0.2, 0.72), i % 4 ? 0 : 1);
  }
  for (let i = 0; i < 26; i++) { const x = rand(-0.95, 0.95), y = rand(0.14, 0.8); if (clear(x, y)) dot(x, y, -rand(6, 10), rand(0.4, 0.8), i % 2); }
  const constellations = [
    [[-0.60, 0.36], [-0.52, 0.41], [-0.43, 0.385], [-0.36, 0.43], [-0.40, 0.33], [-0.30, 0.31]],
    [[-0.13, 0.29], [-0.05, 0.345], [0.045, 0.33], [0.11, 0.385], [0.07, 0.26]],
    [[0.57, 0.40], [0.65, 0.43], [0.71, 0.375], [0.79, 0.40]],
    [[-0.22, 0.52], [-0.10, 0.57], [0.02, 0.53], [0.13, 0.60], [0.22, 0.55]],
  ], extra = [[0, 2, 4], [1, 2, 4], null, null];
  constellations.forEach((stars, n) => {
    stars.forEach((s, i) => dot(...s, -(9 + (i * 5 + n) % 7), 0.9, 1));
    for (let i = 0; i < stars.length - 1; i++) line(stars[i], stars[i + 1], 0.22, 1);
    if (extra[n]) line(stars[extra[n][1]], stars[extra[n][2]], 0.22, 1);
  });
  const { x, y, r } = planet, tilt = -0.32, arc = (from, to, steps, at, alpha, hide) => {
    for (let i = 0; i < steps; i++) { const a = at(mix(from, to, i / steps)), b = at(mix(from, to, (i + 1) / steps)); if (!hide || !hide(a, mix(from, to, i / steps))) line(a, b, alpha, 0); }
  };
  const tilted = (px, py) => [x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt)], turn = Math.PI * 2;
  arc(0, turn, 72, (a) => [x + Math.cos(a) * r, y + Math.sin(a) * r], 0.62);
  for (const lat of [-0.62, -0.3, 0.34, 0.66]) { const half = Math.sqrt(1 - lat * lat) * r; arc(Math.PI, turn, 26, (a) => tilted(Math.cos(a) * half, lat * r + Math.sin(a) * half * 0.24), 0.2); }
  for (const [k, alpha] of [[1.5, 0.3], [1.95, 0.55], [2.1, 0.3]]) arc(0, turn, 110, (a) => tilted(Math.cos(a) * r * k, Math.sin(a) * r * k * 0.24), alpha, (p, a) => Math.sin(a) > 0 && !clear(...p));
  return { points: new Float32Array(points), lines: new Float32Array(lines) };
}

/* ------------------------------------------------------------------ sound */

// Everything is synthesised in layers, varies a little each time, and shares one valley-sized echo.
function createSound() {
  let ctx = null, dry = null, echo = null, noise = null;
  const vary = (v, by = 0.1) => v * rand(1 - by, 1 + by);
  const ready = () => {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const rate = ctx.sampleRate, limiter = ctx.createDynamicsCompressor(), volume = ctx.createGain(), drive = ctx.createWaveShaper();
      limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 14; limiter.attack.value = 0.002; limiter.release.value = 0.22;
      volume.gain.value = 0.85; drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2)); // grit on the loud parts
      dry = ctx.createGain(); dry.gain.value = 0.6; dry.connect(drive).connect(limiter).connect(volume).connect(ctx.destination);
      noise = ctx.createBuffer(1, rate * 2, rate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const room = ctx.createBuffer(2, Math.floor(rate * 2.6), rate), convolver = ctx.createConvolver();
      for (let c = 0; c < 2; c++) {
        const wall = room.getChannelData(c); let soft = 0;
        for (let i = 0; i < wall.length; i++) { const t = i / wall.length; soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.42 * t); wall[i] = soft * (1 - t) ** 3.2; } // darker as it fades
        for (const [at, level] of [[0.11, 0.7], [0.19, 0.5], [0.31, 0.35]]) { const from = Math.floor((at + c * 0.017) * rate); for (let i = 0; i < 500; i++) wall[from + i] += (Math.random() * 2 - 1) * level * (1 - i / 500); } // slaps off the mountains
      }
      convolver.buffer = room; echo = ctx.createGain(); echo.connect(convolver).connect(limiter);
    }
    if (ctx.state === "suspended") ctx.resume();
  };
  const voice = (source, { at, length, level, attack = 0.002, pan = 0, wet = 0 }) => {
    const gain = ctx.createGain(), side = ctx.createStereoPanner(), t = ctx.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(level, t + attack); gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    side.pan.value = clamp(pan, -1, 1); source.connect(gain).connect(side).connect(dry);
    if (wet) { const send = ctx.createGain(); send.gain.value = wet; side.connect(send).connect(echo); }
    return t;
  };
  const hiss = (type, from, to, length, level, { at = 0, q = 0.7, sweep = length, ...rest } = {}) => {
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), t = voice(filter, { at, length, level, ...rest });
    src.buffer = noise; src.loop = true; filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + sweep);
    src.connect(filter); src.start(t, Math.random()); src.stop(t + length + 0.05);
  };
  const tone = (from, to, length, level, { type = "sine", at = 0, sweep = length * 0.6, ...rest } = {}) => {
    const osc = ctx.createOscillator(), t = voice(osc, { at, length, level, ...rest });
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + sweep);
    osc.start(t); osc.stop(t + length + 0.05);
  };
  return {
    enabled: true, ready,
    // A rifle crack with a chest thump, then the missile tearing away for as long as it flies.
    launch(pan, flight) {
      if (!this.enabled) return; ready();
      hiss("highpass", vary(2600), 1400, 0.09, 2.6, { attack: 0.0008, pan: pan * 0.5, wet: 0.5 });
      hiss("lowpass", vary(3800), 260, 0.3, 2.4, { pan: pan * 0.5, wet: 0.4 });
      tone(vary(210), 44, 0.24, 1.3, { sweep: 0.09, wet: 0.15 });
      hiss("bandpass", vary(1900), 420, flight * 1.3, 1.1, { at: 0.03, q: 1.3, attack: flight * 0.25, pan, wet: 0.25 });
      tone(vary(330), 95, flight, 0.09, { type: "sawtooth", at: 0.03, attack: 0.05, sweep: flight, pan });
    },
    // Crack, two booms, a long sub drop and rumble, then the pieces landing. Far towers lose their top end.
    blast(pan, near) {
      if (!this.enabled) return; ready();
      const bright = 0.25 + 0.75 * near;
      hiss("highpass", vary(1800), 900, 0.09, 1.5 * near * near, { attack: 0.0008, pan, wet: 0.5 });
      hiss("lowpass", vary(7000) * bright, 130, 1.1, 1.7 * near, { sweep: 0.7, pan, wet: 0.55 });
      hiss("lowpass", vary(1500) * bright, 70, 1.5, 1.2 * near, { at: vary(0.1, 0.25), attack: 0.012, pan: -pan * 0.5, wet: 0.4 });
      tone(vary(125), 27, 1.7, 1.7 * near, { sweep: 0.5, wet: 0.1 });
      hiss("lowpass", 170, 45, 3.2, 1.3 * near, { at: 0.08, attack: 0.18 });
      for (let i = 0; i < 26; i++) {
        const at = 0.25 + Math.random() ** 1.5 * 2.1, level = rand(0.05, 0.22) * near * (1 - at * 0.3), side = pan + rand(-0.6, 0.6);
        if (i % 3) hiss("bandpass", rand(500, 2600), rand(300, 900), rand(0.03, 0.09), level * 1.8, { at, q: 3, pan: side, wet: 0.35 });
        else tone(rand(900, 2600), rand(700, 1500), rand(0.05, 0.14), level * 0.35, { type: "triangle", at, pan: side, wet: 0.5 });
      }
    },
    close() { ctx?.close(); },
  };
}

/* ------------------------------------------------------------------ engine */

export async function createMainframe({ canvas, hud, radar, onImpact }) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("WebGL2 is unavailable");
  const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hudCtx = hud.getContext("2d"), radarCtx = radar.getContext("2d");

  const sources = { sky: [SKY_VS, SKY_FS], terrain: [TERRAIN_VS, TERRAIN_FS], ground: [GROUND_VS, GROUND_FS], tower: [TOWER_VS, TOWER_FS], piece: [PIECE_VS, PIECE_FS], missile: [MISSILE_VS, MISSILE_FS], particle: [PARTICLE_VS, PARTICLE_FS] };
  const programs = {};
  for (const [name, [vs, fs]] of Object.entries(sources)) programs[name] = createProgram(gl, vs, fs);
  for (const [name, p] of Object.entries(programs)) finishProgram(gl, name, p);

  let current = null;
  const loc = (name) => { if (!current.at.has(name)) current.at.set(name, gl.getUniformLocation(current.program, name)); return current.at.get(name); };
  const f1 = (name, v) => gl.uniform1f(loc(name), v), f2 = (name, a, b) => gl.uniform2f(loc(name), a, b), f3 = (name, v) => gl.uniform3f(loc(name), v[0], v[1], v[2]);
  const tex = (name, unit, target, texture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, texture); gl.uniform1i(loc(name), unit); };

  const attributes = (sizes, divisor = 0, first = 0) => {
    const stride = sizes.reduce((a, b) => a + b, 0) * 4; let offset = 0;
    sizes.forEach((size, i) => { gl.enableVertexAttribArray(first + i); gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(first + i, divisor); offset += size * 4; });
  };
  const mesh = (data, sizes, { usage = gl.STATIC_DRAW, divisor = 0 } = {}) => {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage); attributes(sizes, divisor);
    return { vao, buffer, count: data.length / sizes.reduce((a, b) => a + b, 0) };
  };
  const sky = skyGeometry(), particleData = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE);
  const box = mesh(boxGeometry(), [3, 3]), dart = mesh(missileGeometry(), [3, 3]), terrain = mesh(terrainGeometry(), [3, 3, 3]);
  const stars = mesh(sky.points, [2, 4]), skyLines = mesh(sky.lines, [2, 4]), dust = mesh(particleData, [3, 3, 2, 3, 2], { usage: gl.DYNAMIC_DRAW, divisor: 1 }), emptyVao = gl.createVertexArray();

  const createTexture = (target, wrapT) => {
    const texture = gl.createTexture(); gl.bindTexture(target, texture);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrapT);
    if (anisotropy) gl.texParameterf(target, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return texture;
  };
  const glyphTex = (() => {
    const c = newCanvas(512, 512), ctx = c.getContext("2d"), chars = "{}[]()<>;:=+-*/&|!?#$%@01234567890xABCDEFfnletuseifmutpubself~^";
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 512, 512); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `600 50px ${FONT}`;
    for (let i = 0; i < 64; i++) ctx.fillText(chars[i % chars.length], (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34);
    const texture = createTexture(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  })();

  /* ---------- state ---------- */
  const sound = createSound();
  const cam = { x: 0, y: EYE_HEIGHT, bank: 0, shift: -0.16, jx: 0, jy: 0 };
  let speedNow = CRUISE_SPEED, W = 1, H = 1, scale = 1, fx = 1, fy = 1;
  let scroll = 0, time = 0, sinceImpact = 9, trauma = 0, slowFrames = 0, side = 1, cometWait = 3;
  let accent = "", accentRgb = [0.47, 0.78, 0.84], accentCss = "121, 199, 214";
  let towers = [], art = null, artJob = 0, aimed = null, dataPromise = null;
  const missiles = [], wrecks = [], particles = [], waves = Array.from({ length: MAX_WAVES }, () => ({ x: 0, z: -50, age: 99 }));

  const loadData = () => (dataPromise ??= fetch("/bio/mainframe-data.json").then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d || { logos: {}, code: {} }));

  // Stars and the last 30 days of commits make a tower taller, measured against the busiest repo.
  const activity = (repo) => 2 * (repo.stars || 0) + (repo.commits || 0);

  async function setRepos(repos) {
    const job = ++artJob, data = await loadData();
    const icons = await Promise.all(repos.map((r) => (data.logos[r.name] ? loadImage(`/bio/assets/logos/${data.logos[r.name]}`) : null)));
    await document.fonts?.ready;
    if (job !== artJob) return;
    const previous = new Map(towers.map((t) => [t.repo.name, t])), span = Math.max(repos.length * TOWER_GAP, 88), busiest = Math.max(1, ...repos.map(activity));
    towers = repos.map((repo, i) => {
      const old = previous.get(repo.name), lane = i % 2 ? 1 : -1;
      const height = TOWER_WIDTH * (1.9 + 2.5 * (activity(repo) / busiest) ** 0.7);
      return { repo, layer: i, icon: icons[i], seed: ((i * 37 + 13) % 97) / 97, x: lane * (3.15 + ((i * 2) % 3) * 0.85), z: old ? old.z : 11 + i * (span / repos.length), span, w: TOWER_WIDTH, h: old ? old.h : height, height, alive: old ? old.alive : true, doomed: old ? old.doomed : false, kills: old ? old.kills : 0, lock: 0, box: null };
    });
    for (const m of missiles) m.target = towers.find((t) => t.repo.name === m.target.repo.name) || m.target;
    for (const r of wrecks) r.layer = towers.find((t) => t.repo.name === r.tower.repo.name)?.layer ?? 0;
    if (art) { gl.deleteTexture(art.head); gl.deleteTexture(art.code); }
    const layers = (w, h, wrapT) => {
      const texture = createTexture(gl.TEXTURE_2D_ARRAY, wrapT);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h, Math.max(1, repos.length));
      return texture;
    };
    art = { code: layers(FACE_PX, CODE_PX, gl.REPEAT), head: layers(FACE_PX, FACE_PX, gl.CLAMP_TO_EDGE), headAccent: "" };
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, art.code);
    repos.forEach((repo, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, FACE_PX, CODE_PX, 1, gl.RGBA, gl.UNSIGNED_BYTE, paintCode(data.code[repo.name] || codeFromRepo(repo))));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    if (!previous.size) warmUp();
  }

  function paintHeaders(accentHex) {
    art.headAccent = accentHex;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, art.head);
    for (const t of towers) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, t.layer, FACE_PX, FACE_PX, 1, gl.RGBA, gl.UNSIGNED_BYTE, paintHeader(t.repo, t.icon, accentHex));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  function resize() {
    W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2), k = Math.min(dpr, Math.sqrt(6e6 / (W * H))) * scale;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    hud.width = Math.round(W * dpr); hud.height = Math.round(H * dpr); hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const aspect = W / H;
    if (aspect > 1.15) { fx = 1.3; fy = fx * aspect; } else { fy = 1.75; fx = fy / aspect; }
  }

  /* ---------- camera ---------- */
  const vp = new Float32Array(16);
  function updateMatrix() {
    const n = 0.15, f = 260, A = (f + n) / (f - n), B = (-2 * f * n) / (f - n), c = Math.cos(cam.bank), s = Math.sin(cam.bank), ex = cam.x + cam.jx, ey = cam.y + cam.jy;
    vp.set([fx * c, fy * s, 0, 0, -fx * s, fy * c, 0, 0, 0, cam.shift, A, 1, -fx * (c * ex - s * ey), -fy * (s * ex + c * ey), B, 0]);
  }
  function project(x, y, z) {
    if (z < 0.2) return null;
    return [((vp[0] * x + vp[4] * y + vp[12]) / z * 0.5 + 0.5) * W, (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / z * 0.5) * H];
  }

  /* ---------- particles ---------- */
  function emit(kind, x, y, z, vx, vy, vz, life, size, tint, alpha = 1, extra = {}) {
    if (particles.length >= MAX_PARTICLES) particles.splice(0, 60);
    particles.push({ kind, x, y, z, vx, vy, vz, life, age: 0, size, tint, alpha, gravity: 0, drag: 0, rot: 0, spin: 0, meta: kind === SPARK ? 0.03 : Math.floor(rand(0, 64)), ...extra });
  }

  function updateParticles(dt, moved) {
    let live = 0;
    for (const p of particles) {
      p.age += dt;
      if (p.age >= p.life || p.z < 0.25) continue;
      const slow = Math.exp(-p.drag * dt); p.vx *= slow; p.vy = p.vy * slow - p.gravity * dt; p.vz *= slow;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt - moved; p.rot += p.spin * dt;
      if (p.gravity && p.y < 0.03) { p.y = 0.03; p.vy = Math.abs(p.vy) * 0.42; p.vx *= 0.7; p.vz *= 0.7; }
      particles[live++] = p;
    }
    particles.length = live;
  }

  function packParticles() {
    let k = 0;
    for (const p of particles) {
      const t = p.age / p.life;
      particleData[k++] = p.x; particleData[k++] = p.y; particleData[k++] = p.z; particleData[k++] = p.vx; particleData[k++] = p.vy; particleData[k++] = p.vz;
      particleData[k++] = p.size; particleData[k++] = p.rot; particleData[k++] = p.kind; particleData[k++] = t; particleData[k++] = p.meta; particleData[k++] = p.alpha * (1 - t * t); particleData[k++] = p.tint;
    }
    return particles.length;
  }

  /* ---------- combat ---------- */
  function fire(tower) {
    if (!tower || !tower.alive || tower.doomed) return false;
    tower.doomed = true; side = -side;
    const from = [cam.x + side * 0.62, cam.y - 0.62, 1.5], dist = Math.max(4, tower.z);
    missiles.push({ target: tower, t: 0, length: 0.62 + dist * 0.021, from, bend: [from[0] + side * 1.5, from[1] + 0.9, from[2] + dist * 0.38], pos: [...from], dir: [0, 0, 1], roll: 0 });
    sound.launch(side * 0.35, missiles.at(-1).length);
    return true;
  }

  function flyMissile(m, dt, moved) {
    const { target } = m, before = [...m.pos], aim = [target.x, target.h * 0.56, target.z - target.w * 0.5];
    m.t += dt / m.length; m.roll += dt * 4;
    const u = Math.pow(clamp(m.t, 0, 1), 1.55), v = 1 - u, dive = [aim[0] - Math.sign(aim[0] - m.from[0]) * 0.6, aim[1] + 1.5, mix(m.from[2], aim[2], 0.72)];
    for (let i = 0; i < 3; i++) m.pos[i] = v * v * v * m.from[i] + 3 * v * v * u * m.bend[i] + 3 * v * u * u * dive[i] + u * u * u * aim[i];
    const d = m.pos.map((p, i) => p - before[i] + (i === 2 ? moved : 0)), len = Math.hypot(...d);
    if (len > 1e-4) m.dir = d.map((c) => c / len);
    // The trail is one thin line, laid down as short dashes that fade in place.
    const mid = before.map((b, i) => (b + m.pos[i]) / 2 - m.dir[i] * 0.4);
    emit(SPARK, ...mid, ...m.dir, 0.75, 0.007, 1, 0.8, { meta: len * 0.55 });
    if (Math.random() < dt * 26) emit(SQUARE, ...mid, rand(-0.5, 0.5), rand(-0.5, 0.2), rand(-0.5, 0.5), rand(0.4, 0.9), 0.022, 1, 0.7);
    return m.t >= 1;
  }

  function detonate(tower) {
    const { x, z, w, h } = tower, hit = [x, h * 0.56, z - w * 0.4], near = clamp(1.25 - z / 70, 0.35, 1);
    tower.alive = false; tower.doomed = false; tower.kills++;
    Object.assign(waves.reduce((a, b) => (b.age > a.age ? b : a)), { x, z, age: 0 });
    sinceImpact = 0; trauma = Math.min(1, trauma + 0.6 * near);

    const cells = [5, Math.round((h / w) * 5), 5], cell = [w / cells[0], h / cells[1], w / cells[2]], pieces = [];
    for (let i = 0; i < cells[0]; i++) for (let j = 0; j < cells[1]; j++) for (let k = 0; k < cells[2]; k++) {
      if (i > 0 && k > 0 && i < cells[0] - 1 && k < cells[2] - 1 && j < cells[1] - 1) continue; // only the shell is ever seen
      const home = [(i + 0.5) * cell[0] - w / 2, (j + 0.5) * cell[1], (k + 0.5) * cell[2] - w / 2];
      const d = [x + home[0] - hit[0], home[1] - hit[1], z + home[2] - hit[2]], r = Math.hypot(...d) + 0.25, push = (rand(5, 12) / (0.55 + r * 0.42)) * (0.8 + 0.4 * Math.random());
      const axis = [rand(-1, 1), rand(-1, 1), rand(-1, 1)], al = Math.hypot(...axis) || 1;
      pieces.push({ home, p: [x + home[0], home[1], z + home[2]], v: [(d[0] / r) * push + rand(-1.2, 1.2), (d[1] / r) * push * 0.8 + rand(1.5, 5), (d[2] / r) * push * 0.55 + rand(-2.8, 1.2)], q: [0, 0, 0, 1], axis: axis.map((a) => a / al), spin: rand(1, 9), size: rand(0.6, 1.1), lit: Math.random() < 0.16 ? 1 : 0 });
    }
    const vao = gl.createVertexArray(), instances = new Float32Array(pieces.length * 12), buffer = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, box.buffer); attributes([3, 3]); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW); attributes([4, 4, 4], 1, 2);
    wrecks.push({ tower, layer: tower.layer, seed: tower.seed, w, h, cell, pieces, vao, instances, buffer, age: 0 });

    const burst = (speed) => { const a = rand(0, 6.283), e = Math.asin(rand(-0.35, 1)); return [Math.cos(a) * Math.cos(e) * speed, Math.sin(e) * speed, Math.sin(a) * Math.cos(e) * speed]; };
    for (let i = 0; i < 90; i++) { const v = burst(rand(6, 20)); emit(SPARK, ...hit, v[0], v[1] + 1, v[2], rand(0.35, 1.1), 0.007, i % 3 ? 1 : 0, 0.85, { gravity: 5, drag: 1.2 }); }
    for (let i = 0; i < 170; i++) { const v = burst(rand(2, 11)); emit(GLYPH, x + rand(-w, w) * 0.5, rand(0.2, h), z - rand(0, w) * 0.5, v[0], v[1] * 0.8 + 2, v[2] - 1.2, rand(1.4, 3.4), rand(0.07, 0.15), i % 3 ? 1 : 0, 0.95, { gravity: 2.6, drag: 1.1, rot: rand(-0.4, 0.4), spin: rand(-2, 2) }); }
    for (let i = 0; i < 60; i++) { const v = burst(rand(2, 13)); emit(SQUARE, ...hit, v[0], v[1] + 1.5, v[2], rand(0.8, 2.4), rand(0.018, 0.04), i % 2, 0.8, { gravity: 6, drag: 0.8 }); }
    for (let i = 0; i < 14; i++) { const v = burst(rand(3, 9)); emit(STAR, ...hit, v[0], v[1] + 1, v[2], rand(0.6, 1.2), rand(0.14, 0.32), 1, 0.95, { drag: 2.4, spin: rand(-1.5, 1.5) }); }

    sound.blast(clamp(x / 8, -0.8, 0.8), near);
    onImpact?.(tower.repo);
  }

  function updateWrecks(dt, moved) {
    for (let n = wrecks.length - 1; n >= 0; n--) {
      const wreck = wrecks[n], data = wreck.instances; wreck.age += dt; let k = 0;
      const flash = Math.exp(-wreck.age * 5) * 0.8, glow = Math.exp(-wreck.age * 0.3), // every edge lights on impact, then most go back to grey
         shrink = clamp((7 - wreck.age) / 1.5, 0, 1), settle = clamp(wreck.age * 4, 0, 1), floor = wreck.cell[1] * 0.32;
      for (const s of wreck.pieces) {
        s.v[1] -= 10.5 * dt;
        for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt;
        s.p[2] -= moved;
        if (s.p[1] < floor) { s.p[1] = floor; const hard = Math.abs(s.v[1]); s.v[1] = hard > 1.2 ? hard * 0.34 : 0; s.v[0] *= 0.62; s.v[2] *= 0.62; s.spin *= hard > 1.2 ? 0.6 : 0; }
        if (s.spin) {
          const a = s.spin * dt * 0.5, sn = Math.sin(a), [ax, ay, az] = s.axis, bx = ax * sn, by = ay * sn, bz = az * sn, bw = Math.cos(a), [qx, qy, qz, qw] = s.q;
          s.q = [bw * qx + bx * qw + by * qz - bz * qy, bw * qy - bx * qz + by * qw + bz * qx, bw * qz + bx * qy - by * qx + bz * qw, bw * qw - bx * qx - by * qy - bz * qz];
        }
        data[k++] = s.p[0]; data[k++] = s.p[1]; data[k++] = s.p[2]; data[k++] = Math.max(flash, s.lit * glow); data.set(s.q, k); k += 4; data[k++] = s.home[0]; data[k++] = s.home[1]; data[k++] = s.home[2]; data[k++] = mix(1, s.size, settle) * shrink;
      }
      if (wreck.age > 7) { gl.deleteVertexArray(wreck.vao); gl.deleteBuffer(wreck.buffer); wrecks.splice(n, 1); }
    }
  }

  /* ---------- targeting ---------- */
  function pickTarget(pointer) {
    let best = null, bestScore = Infinity;
    for (const t of towers) {
      t.box = null;
      if (!t.alive || t.doomed || t.z < 3 || t.z > 78) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const cx of [-0.5, 0.5]) for (const cz of [-0.5, 0.5]) for (const y of [0, t.h]) {
        const p = project(t.x + cx * t.w, y, t.z + cz * t.w);
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
      }
      t.box = { x0, x1, y0, y1 };
      if (!pointer) continue;
      const gap = Math.hypot(Math.max(x0 - pointer.x, 0, pointer.x - x1), Math.max(y0 - pointer.y, 0, pointer.y - y1));
      const score = gap * 100 + t.z; // the tower under the pointer wins, nearest first
      if (gap < 34 && score < bestScore) { best = t; bestScore = score; }
    }
    return best;
  }

  /* ---------- simulation ---------- */
  function update(realDt, input) {
    const rate = calm || sinceImpact > 0.7 ? 1 : mix(0.35, 1, clamp((sinceImpact - 0.15) / 0.55, 0, 1));
    sinceImpact += realDt;
    const dt = realDt * rate, speed = CRUISE_SPEED * (input.overclock ? OVERCLOCK : 1) * (1 + 0.6 * Math.max(0, input.throttle) + 0.65 * Math.min(0, input.throttle));
    speedNow = mix(speedNow, speed, 1 - Math.exp(-realDt * 1.6));
    const moved = speedNow * dt; time += dt; scroll = (scroll + moved) % TERRAIN_PERIOD;

    const goalX = clamp(input.steerX * 1.5 + input.strafe * 1.7, -2, 2), lastX = cam.x;
    cam.x += (goalX - cam.x) * (1 - Math.exp(-realDt * 1.35));
    const goalBank = clamp(((cam.x - lastX) / Math.max(realDt, 0.004)) * 0.02, -0.035, 0.035);
    cam.bank += (goalBank - cam.bank) * (1 - Math.exp(-realDt * 2.4));
    cam.shift += (-0.16 + input.steerY * 0.085 - cam.shift) * (1 - Math.exp(-realDt * 1.8));
    trauma = Math.max(0, trauma - realDt * 1.4);
    const shake = calm ? 0 : trauma * trauma, wob = performance.now() * 0.001;
    cam.jx = shake * 0.1 * (Math.sin(wob * 47) + Math.sin(wob * 71 + 2)); cam.jy = shake * 0.07 * (Math.sin(wob * 53 + 1) + Math.sin(wob * 83)) + Math.sin(time * 0.5) * 0.03;

    for (const t of towers) { t.h += (t.height - t.h) * (1 - Math.exp(-dt * 1.6)); t.z -= moved; if (t.z < -2) { t.z += t.span; t.alive = true; } }
    for (const w of waves) { w.age += dt; w.z -= moved; }
    for (let i = missiles.length - 1; i >= 0; i--) if (flyMissile(missiles[i], dt, moved)) detonate(missiles.splice(i, 1)[0].target);
    updateWrecks(dt, moved); updateParticles(dt, moved);
    // Light running along the grid lines, like the site's wallpaper.
    if (Math.random() < dt * (input.overclock ? 5 : 1.8)) emit(SPARK, Math.floor(rand(-3, 3)) * 2 + 1, 0.02, 80, 0, 0, -rand(5, 9) * (input.overclock ? 2 : 1), 16, 0.009, 1, 0.9, { meta: 0.2 });
    if ((cometWait -= realDt) < 0) { cometWait = rand(5, 12); emit(SPARK, rand(-50, 50), rand(48, 66), 170, rand(24, 40) * (Math.random() < 0.5 ? -1 : 1), -rand(6, 12), 0, 1.3, 0.05, 0, 0.6, { meta: 0.16 }); }

    updateMatrix(); aimed = pickTarget(input.pointer);
    for (const t of towers) t.lock += ((t === aimed || t.doomed ? 1 : 0) - t.lock) * (1 - Math.exp(-realDt * 12));
  }

  /* ---------- drawing ---------- */
  function begin(name) {
    current = programs[name]; gl.useProgram(current.program);
    gl.uniformMatrix4fv(loc("uVP"), false, vp); gl.uniform3f(loc("uCam"), cam.x + cam.jx, cam.y + cam.jy, 0); f3("uAccent", accentRgb); f1("uTime", time); f1("uScroll", scroll);
  }

  function render() {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.047, 0.047, 0.047, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    begin("sky"); f2("uF", fx, fy); f2("uBank", Math.cos(cam.bank), Math.sin(cam.bank)); f1("uShift", cam.shift); f1("uPx", (canvas.width / W) * 1.0);
    f1("uPoints", 0); gl.bindVertexArray(skyLines.vao); gl.drawArrays(gl.LINES, 0, skyLines.count);
    f1("uPoints", 1); gl.bindVertexArray(stars.vao); gl.drawArrays(gl.POINTS, 0, stars.count);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);

    begin("ground"); gl.uniform4fv(loc("uWave[0]"), waves.flatMap((w) => [w.x, 0, w.z, w.age])); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    begin("terrain"); gl.bindVertexArray(terrain.vao);
    for (const s of [-1, 1]) {
      const at = (scroll + (s > 0 ? 71 : 0)) % TERRAIN_PERIOD; f1("uSide", s);
      for (const k of [0, 1]) { f1("uOffset", k * TERRAIN_PERIOD - at); gl.drawArrays(gl.TRIANGLES, 0, terrain.count); }
    }

    if (art) {
      const skin = () => { tex("uHeadTex", 0, gl.TEXTURE_2D_ARRAY, art.head); tex("uCodeTex", 1, gl.TEXTURE_2D_ARRAY, art.code); };
      begin("tower"); skin(); gl.bindVertexArray(box.vao);
      for (const t of towers) if (t.alive && t.z > -1.5) { gl.uniform3f(loc("uOrigin"), t.x, 0, t.z); f2("uSize", t.w, t.h); f1("uLayer", t.layer); f1("uSeed", t.seed); f1("uLock", t.lock); gl.drawArrays(gl.TRIANGLES, 0, box.count); }
      if (wrecks.length) {
        begin("piece"); skin(); f1("uLock", 0);
        for (const r of wrecks) {
          gl.bindVertexArray(r.vao); gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, r.instances);
          f3("uCell", r.cell); f2("uSize", r.w, r.h); f1("uLayer", r.layer); f1("uSeed", r.seed); gl.drawArraysInstanced(gl.TRIANGLES, 0, box.count, r.pieces.length);
        }
      }
    }
    if (missiles.length) {
      begin("missile"); gl.bindVertexArray(dart.vao);
      for (const m of missiles) {
        const f = m.dir, rl = Math.hypot(f[2], f[0]) || 1, r = [f[2] / rl, 0, -f[0] / rl], u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], c = Math.cos(m.roll), s = Math.sin(m.roll), k = 0.8;
        gl.uniformMatrix3fv(loc("uBasis"), false, [...r.map((v, i) => (v * c + u[i] * s) * k), ...u.map((v, i) => (v * c - r[i] * s) * k), ...f.map((v) => v * k)]); f3("uOrigin", m.pos); gl.drawArrays(gl.TRIANGLES, 0, dart.count);
      }
    }

    const count = packParticles();
    if (count) {
      gl.enable(gl.BLEND); gl.depthMask(false); begin("particle"); tex("uGlyphs", 0, gl.TEXTURE_2D, glyphTex);
      gl.bindVertexArray(dust.vao); gl.bindBuffer(gl.ARRAY_BUFFER, dust.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData, 0, count * PARTICLE_STRIDE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
  }

  // The driver finishes compiling a program on its first draw, so do that before the first shot needs it.
  function warmUp() {
    const nothing = { x: 0, z: -50, w: 1, h: 3, seed: 0, layer: 0 };
    updateMatrix(); missiles.push({ pos: [0, 0, -50], dir: [0, 0, 1], roll: 0 }); emit(SQUARE, 0, 0, -50, 0, 0, 0, 1, 0.01, 1);
    const vao = gl.createVertexArray(), buffer = gl.createBuffer(), instances = new Float32Array(12);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, box.buffer); attributes([3, 3]); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW); attributes([4, 4, 4], 1, 2);
    wrecks.push({ ...nothing, cell: [1, 1, 1], pieces: [0], vao, instances, buffer }); render();
    missiles.length = particles.length = wrecks.length = 0; gl.deleteVertexArray(vao); gl.deleteBuffer(buffer);
  }

  function drawHud() {
    const c = hudCtx, ink = (a) => `rgba(${accentCss}, ${a})`; c.clearRect(0, 0, W, H);
    c.font = `700 11px ${FONT}`; c.lineWidth = 1.5;
    const corners = (x0, y0, x1, y1, n) => { c.beginPath(); for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { c.moveTo(x + sx * n, y); c.lineTo(x, y); c.lineTo(x, y + sy * n); } c.stroke(); };
    if (aimed?.box) {
      const { x0, x1, y0, y1 } = aimed.box, pad = 9 + (1 - aimed.lock) * 22; c.strokeStyle = ink(0.3 + 0.7 * aimed.lock); corners(x0 - pad, y0 - pad, x1 + pad, y1 + pad, clamp((x1 - x0) * 0.2, 8, 22));
      const { stars, commits, lang } = aimed.repo, recent = commits == null ? "" : ` · ${commits} commit${commits === 1 ? "" : "s"}/30d`;
      const stats = `★ ${stars ?? 0}${recent} · ${lang || "Code"} · ${Math.round(aimed.z * 4)}m`, width = Math.max(c.measureText(aimed.repo.name).width, c.measureText(stats).width) + 18;
      const right = x1 + pad + 12 + width < W, lx = right ? x1 + pad + 12 : x0 - pad - 12 - width, ly = clamp(y0 - pad, 130, H - 150);
      c.globalAlpha = aimed.lock; c.fillStyle = "#141414"; c.fillRect(lx, ly, width, 38); c.strokeStyle = "#323232"; c.lineWidth = 1; c.strokeRect(lx + 0.5, ly + 0.5, width - 1, 37);
      c.fillStyle = "#dadada"; c.fillText(aimed.repo.name, lx + 9, ly + 16); c.fillStyle = ink(1); c.fillText(stats, lx + 9, ly + 30); c.globalAlpha = 1;
    }
    for (const m of missiles) {
      const t = m.target, p = project(t.x, t.h * 0.56, t.z); if (!p) continue;
      const r = 14 + (1 - clamp(m.t, 0, 1)) * 40; c.strokeStyle = "#dadada"; c.lineWidth = 1.5; corners(p[0] - r, p[1] - r, p[0] + r, p[1] + r, r * 0.45);
    }
  }

  function drawRadar(accentHex) {
    const c = radarCtx, w = radar.width, h = radar.height, near = h - 14, x = (v) => w / 2 + v * 5.4, y = (z) => near - (z / 88) * (near - 6); c.clearRect(0, 0, w, h);
    c.strokeStyle = "#242424"; c.lineWidth = 1; c.beginPath();
    for (const lane of [-ROAD_EDGE, 0, ROAD_EDGE]) { c.moveTo(x(lane), 0); c.lineTo(x(lane), h); } for (let i = 1; i < 4; i++) { c.moveTo(0, (h / 4) * i); c.lineTo(w, (h / 4) * i); } c.stroke();
    for (const t of towers) {
      if (t.z < 0 || t.z > 88) continue; const px = x(t.x), py = y(t.z);
      if (!t.alive) { c.strokeStyle = "#666666"; c.beginPath(); c.moveTo(px - 2.5, py - 2.5); c.lineTo(px + 2.5, py + 2.5); c.moveTo(px + 2.5, py - 2.5); c.lineTo(px - 2.5, py + 2.5); c.stroke(); }
      else { c.fillStyle = t === aimed ? "#dadada" : accentHex; c.fillRect(px - 2, py - 2, 4, 4); }
    }
    c.fillStyle = "#dadada"; for (const m of missiles) c.fillRect(x(m.pos[0]) - 1, y(m.pos[2]) - 2, 2, 4);
    c.fillStyle = accentHex; c.beginPath(); c.moveTo(x(cam.x), near - 2); c.lineTo(x(cam.x) - 5, near + 8); c.lineTo(x(cam.x) + 5, near + 8); c.fill();
  }

  // Drops the internal resolution when the machine cannot hold a smooth rate.
  function watchSpeed(realDt) {
    slowFrames = realDt > 0.024 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
    if (slowFrames > 70 && scale > 0.5) { scale = Math.max(0.5, scale * 0.82); slowFrames = 0; resize(); }
  }

  resize();
  sound.ready(); // building the echo takes a moment, so not on the first shot
  return {
    sound, setRepos, resize, fire,
    get aimed() { return aimed; },
    get stats() { return { downed: towers.filter((t) => t.kills > 0).length, total: towers.length, speed: speedNow, scale }; },
    get towers() { return towers; },
    frame(realDt, input, look) {
      if (gl.isContextLost()) return false;
      if (look.hex !== accent) { accent = look.hex; accentCss = look.rgb; accentRgb = look.rgb.split(",").map((v) => Number(v) / 255); }
      if (art && art.headAccent !== accent) paintHeaders(accent);
      watchSpeed(realDt); update(Math.min(realDt, 0.05), input); render(); drawHud(); drawRadar(accent);
      return true;
    },
    dispose() { sound.close(); gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
