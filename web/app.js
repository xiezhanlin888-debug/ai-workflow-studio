"use strict";

/* ================================================================== 规格 */

const SPECS = {
  prompt: {
    title: "提示词", color: "#5AA9FF", w: 166, h: 120, icon: "text",
    inputs: [], outputs: [{ id: "text", type: "text", label: "文本" }],
  },
  params: {
    title: "生成参数", color: "#A78BFA", w: 166, h: 136, icon: "sliders",
    inputs: [], outputs: [{ id: "params", type: "params", label: "参数" }],
  },
  llm: {
    title: "AI 文本", color: "#F5B84B", w: 166, h: 122, icon: "spark",
    inputs: [{ id: "text", type: "text", label: "文本" }],
    outputs: [{ id: "text", type: "text", label: "文本" }],
  },
  generate: {
    title: "图像生成", color: "#4CE0A5", w: 166, h: 152, icon: "image",
    inputs: [
      { id: "text", type: "text", label: "提示词" },
      { id: "negative", type: "text", label: "负面" },
      { id: "params", type: "params", label: "参数" },
    ],
    outputs: [{ id: "image", type: "image", label: "图片" }],
  },
  video: {
    title: "视频生成", color: "#FF9F45", w: 166, h: 150, icon: "video",
    inputs: [
      { id: "text", type: "text", label: "提示词" },
      { id: "params", type: "params", label: "参数" },
    ],
    outputs: [{ id: "video", type: "video", label: "视频" }],
  },
  preview: {
    title: "预览输出", color: "#FF7AB6", w: 166, h: 196, icon: "photo",
    inputs: [
      { id: "image", type: "image", label: "图片" },
      { id: "video", type: "video", label: "视频" },
    ],
    outputs: [],
  },
};

const KIND_ORDER = ["prompt", "llm", "params", "generate", "video", "preview"];
const PORT_COLOR = { text: "#5AA9FF", params: "#A78BFA", image: "#4CE0A5", video: "#FF9F45" };
const GEN_SIZES = ["1024x1024", "1024x1536", "1536x1024", "768x768", "512x512"];
const LLM_MODES = [
  { key: "expand", label: "扩写" },
  { key: "translate", label: "中译英" },
  { key: "polish", label: "润色" },
];

const PROVIDERS = [
  { key: "siliconflow", name: "硅基流动", baseUrl: "https://api.siliconflow.cn/v1", chatModel: "Qwen/Qwen2.5-7B-Instruct", imageModel: "Kwai-Kolors/Kolors", note: "国内直连，图像 + 文本模型齐全" },
  { key: "zhipu", name: "智谱 BigModel", baseUrl: "https://open.bigmodel.cn/api/paas/v4", chatModel: "glm-4-flash", imageModel: "cogview-3-flash", note: "有免费额度，适合先试通" },
  { key: "dashscope", name: "阿里云百炼", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", chatModel: "qwen-plus", imageModel: "wanx2.1-t2i-turbo", note: "通义千问 + 通义万相，兼容模式" },
  { key: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", chatModel: "gpt-4o-mini", imageModel: "gpt-image-1", note: "需要海外网络" },
  { key: "custom", name: "自定义", baseUrl: "https://", chatModel: "", imageModel: "", note: "任何 OpenAI 兼容网关" },
];

const VIDEO_PRESETS = [
  { key: "zhipu", name: "智谱 CogVideoX", model: "cogvideox-flash", submit: "https://open.bigmodel.cn/api/paas/v4/videos/generations", status: "https://open.bigmodel.cn/api/paas/v4/async-result/{id}", note: "提交任务后轮询状态，使用同一个 API 密钥" },
  { key: "custom", name: "自定义异步接口", model: "", submit: "https://", status: "https://.../{id}", note: "状态地址里用 {id} 占位任务号" },
];

const LS = {
  settings: "aiflow.web.settings.v1",
  workflow: "aiflow.web.workflow.v1",
  models: "aiflow.web.models.v1",
};

const DEFAULT_SETTINGS = {
  provider: "siliconflow",
  baseUrl: "https://api.siliconflow.cn/v1",
  apiKey: "",
  chatModel: "Qwen/Qwen2.5-7B-Instruct",
  imageModel: "Kwai-Kolors/Kolors",
  textBaseUrl: "",
  textApiKey: "",
  imageBaseUrl: "",
  imageApiKey: "",
  videoProvider: "zhipu",
  videoModel: "cogvideox-flash",
  videoSubmitUrl: "https://open.bigmodel.cn/api/paas/v4/videos/generations",
  videoStatusUrl: "https://open.bigmodel.cn/api/paas/v4/async-result/{id}",
};

/* ================================================================== 工具 */

const $ = sel => document.querySelector(sel);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = p => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (s, n) => (s && s.length > n ? s.slice(0, n) + "…" : s || "");
const sleep = ms => new Promise(r => setTimeout(r, ms));

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

/* ================================================================== 状态 */

const state = {
  settings: Object.assign({}, DEFAULT_SETTINGS, readJSON(LS.settings, {})),
  models: readJSON(LS.models, []),
  workflow: readJSON(LS.workflow, null),
  view: { pan: { x: 0, y: 0 }, zoom: 1 },
  selection: null,
  runtimes: {},
  logs: [],
  running: false,
  fetched: [],
};

function defaultWorkflow() {
  const nodes = [
    { id: "n_prompt", kind: "prompt", x: 24, y: 40, text: "一只趴在窗台上晒太阳的橘猫，水彩插画风格，柔和光线" },
    { id: "n_llm", kind: "llm", x: 214, y: 40, mode: "expand", instruction: "扩写成英文提示词，包含主体、风格、光线、镜头" },
    { id: "n_params", kind: "params", x: 214, y: 220, size: "1024x1024", count: 1 },
    { id: "n_gen", kind: "generate", x: 404, y: 150, model: "" },
    { id: "n_preview", kind: "preview", x: 594, y: 130 },
  ];
  const edges = [
    { id: "e1", from: "n_prompt", fromPort: "text", to: "n_llm", toPort: "text" },
    { id: "e2", from: "n_llm", fromPort: "text", to: "n_gen", toPort: "text" },
    { id: "e3", from: "n_params", fromPort: "params", to: "n_gen", toPort: "params" },
    { id: "e4", from: "n_gen", fromPort: "image", to: "n_preview", toPort: "image" },
  ];
  return { name: "窗台橘猫 · 水彩", nodes, edges };
}

if (!state.workflow || !Array.isArray(state.workflow.nodes) || state.workflow.nodes.length === 0) {
  state.workflow = defaultWorkflow();
}

function saveWorkflow() {
  state.workflow.nodes.forEach(n => { if (n.kind === "preview") delete n._x; });
  writeJSON(LS.workflow, state.workflow);
}
function saveSettings() { writeJSON(LS.settings, state.settings); }
function saveModels() { writeJSON(LS.models, state.models); }

function nodeById(id) { return state.workflow.nodes.find(n => n.id === id); }
function edgeInto(id, port) { return state.workflow.edges.find(e => e.to === id && e.toPort === port); }
function portY(kind, dir, index) { return dir === "out" ? 68 : 56 + index * 26; }
function specOf(node) { return SPECS[node.kind]; }

/* ================================================================== 图标 */

const ICONS = {
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h12M4 18h8"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2"/><circle cx="10" cy="16" r="2"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6"/></svg>',
};

/* ================================================================== 渲染 */

const viewport = $("#viewport");
const stage = $("#stage");
const nodesEl = $("#nodes");
const wiresEl = $("#wires");
const gridEl = $("#grid");

function applyTransform() {
  const { pan, zoom } = state.view;
  stage.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  gridEl.style.backgroundSize = `${28 * zoom}px ${28 * zoom}px`;
  gridEl.style.backgroundPosition = `${pan.x}px ${pan.y}px`;
  $("#zoomLabel").textContent = `${Math.round(zoom * 100)}%`;
}

function render() {
  applyTransform();
  nodesEl.innerHTML = state.workflow.nodes.map(nodeHTML).join("");
  drawWires();
  updateTop();
  saveWorkflow();
}

function updateTop() {
  const wf = state.workflow;
  $("#nameBtn").textContent = wf.name;
  const hasImageKey = !!imageConf().apiKey;
  $("#subtitle").textContent = `${wf.nodes.length} 节点 · ${wf.edges.length} 连线 · ${hasImageKey ? (state.settings.imageModel || "未选模型") : "未配置图像接口"}`;
  const pill = $("#statusPill");
  const label = pill.querySelector("span");
  pill.classList.remove("ok", "warn", "run");
  if (state.running) { pill.classList.add("run"); label.textContent = "运行中"; }
  else if (!hasImageKey) { pill.classList.add("warn"); label.textContent = "待配置"; }
  else { pill.classList.add("ok"); label.textContent = "云端"; }
  $("#banner").classList.toggle("show", !hasImageKey);
  $("#bottombar button[data-action=run]").disabled = state.running;
  $("#bottombar button[data-action=run]").innerHTML = state.running
    ? "<b>■</b><span>取消</span>"
    : "<b>▶</b><span>运行</span>";
}

function bodyHTML(node) {
  const run = state.runtimes[node.id] || {};
  if (node.kind === "prompt") {
    return `<div class="clip" style="color:${node.text ? "var(--text)" : "var(--faint)"}">${esc(node.text || "点一下，填写画面描述…")}</div>`;
  }
  if (node.kind === "params") {
    return `
      <div class="row"><span>尺寸</span><b>${esc(node.size || "1024x1024")}</b></div>
      <div class="row"><span>数量</span><b>${node.count || 1} 张</b></div>
      <div class="row"><span>接口</span><b>按服务商</b></div>`;
  }
  if (node.kind === "llm") {
    const mode = LLM_MODES.find(m => m.key === (node.mode || "expand"));
    return `
      <div class="row-between">
        <span class="badge" style="background:rgba(245,184,75,.14);color:var(--amber)">${esc(mode ? mode.label : "扩写")}</span>
        <span class="faint" style="font-size:8.5px">${esc(run.message || "待运行")}</span>
      </div>
      <div class="clip" style="margin-top:5px;font-size:9px;color:${run.text ? "var(--sub)" : "var(--faint)"}">${esc(short(run.text || node.instruction || "", 80))}</div>`;
  }
  if (node.kind === "generate") {
    return `
      <div class="row" style="height:26px"><span style="color:var(--blue)">提示词</span><b>${esc(node.model || "默认模型")}</b></div>
      <div class="row" style="height:26px"><span style="color:var(--blue)">负面</span></div>
      <div class="row" style="height:26px"><span style="color:var(--violet)">参数</span><b style="color:${run.status === "ok" ? "var(--mint)" : run.status === "error" ? "var(--red)" : "var(--faint)"}">${esc(run.message || "待运行")}</b></div>`;
  }
  if (node.kind === "video") {
    return `
      <div class="row" style="height:26px"><span style="color:var(--blue)">提示词</span><b>${esc(node.model || "默认视频模型")}</b></div>
      <div class="row" style="height:26px"><span style="color:var(--violet)">参数</span></div>
      <div class="row" style="height:26px"><span class="faint">${esc(run.message || "待运行")}</span></div>`;
  }
  // preview
  if (run.video) {
    return `<video class="thumb" src="${esc(run.video)}" controls playsinline style="height:118px;object-fit:cover"></video>
      <div class="faint" style="font-size:8.5px;text-align:center;margin-top:4px">点节点可保存视频</div>`;
  }
  if (run.image) {
    return `<img class="thumb" src="${esc(run.image)}" alt="" style="height:118px;object-fit:cover" />
      <div class="faint" style="font-size:8.5px;text-align:center;margin-top:4px">点节点可保存图片</div>`;
  }
  return `<div class="placeholder">运行后在此显示</div>
    <div class="faint" style="font-size:8.5px;text-align:center;margin-top:4px">接上图片口或视频口</div>`;
}

function nodeHTML(node) {
  const spec = specOf(node);
  const run = state.runtimes[node.id] || {};
  const selected = state.selection === node.id;
  const portsIn = spec.inputs.map((p, i) =>
    `<div class="port in" data-node="${node.id}" data-port="${p.id}" data-type="${p.type}" data-dir="in" style="top:${portY(node.kind, "in", i)}px;background:${PORT_COLOR[p.type]}"></div>`
  ).join("");
  const portsOut = spec.outputs.map((p, i) =>
    `<div class="port out" data-node="${node.id}" data-port="${p.id}" data-type="${p.type}" data-dir="out" style="top:${portY(node.kind, "out", i)}px;background:${PORT_COLOR[p.type]}"></div>`
  ).join("");
  return `<div class="node${selected ? " selected" : ""}" data-id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${spec.w}px;height:${spec.h}px;--accent:${spec.color}">
    <div class="node-head">
      <span class="node-icon" style="color:${spec.color}">${ICONS[spec.icon]}</span>
      <span class="node-title">${spec.title}</span>
      <span class="node-dot ${run.status || ""}"></span>
    </div>
    <div class="node-body">${bodyHTML(node)}</div>
    ${portsIn}${portsOut}
  </div>`;
}

function drawWires() {
  const parts = [];
  state.workflow.edges.forEach(edge => {
    const from = nodeById(edge.from);
    const to = nodeById(edge.to);
    if (!from || !to) return;
    const fs = specOf(from);
    const ts = specOf(to);
    const oi = Math.max(0, fs.outputs.findIndex(p => p.id === edge.fromPort));
    const ii = Math.max(0, ts.inputs.findIndex(p => p.id === edge.toPort));
    const type = (fs.outputs[oi] || {}).type || "text";
    const x1 = from.x + fs.w;
    const y1 = from.y + portY(from.kind, "out", oi);
    const x2 = to.x;
    const y2 = to.y + portY(to.kind, "in", ii);
    const dx = Math.max(46, Math.abs(x2 - x1) * 0.5);
    parts.push(`<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" stroke="${PORT_COLOR[type]}" stroke-width="2" fill="none" opacity="0.55"/>`);
    parts.push(`<circle cx="${x1}" cy="${y1}" r="3" fill="${PORT_COLOR[type]}"/><circle cx="${x2}" cy="${y2}" r="3" fill="${PORT_COLOR[type]}"/>`);
  });
  if (wire.temp) {
    const t = wire.temp;
    const dx = Math.max(46, Math.abs(t.x2 - t.x1) * 0.5);
    parts.push(`<path d="M${t.x1},${t.y1} C${t.x1 + dx},${t.y1} ${t.x2 - dx},${t.y2} ${t.x2},${t.y2}" stroke="${PORT_COLOR[t.type]}" stroke-width="2.2" fill="none" stroke-dasharray="6 6" opacity="0.9"/>`);
    parts.push(`<circle cx="${t.x2}" cy="${t.y2}" r="5" fill="${PORT_COLOR[t.type]}"/>`);
  }
  wiresEl.innerHTML = parts.join("");
}

/* ================================================================== 交互 */

let pointers = new Map();
let drag = null;
let pinch = null;
const wire = { temp: null, from: null };

function viewportRect() { return viewport.getBoundingClientRect(); }
function toCanvas(clientX, clientY) {
  const r = viewportRect();
  return { x: (clientX - r.left - state.view.pan.x) / state.view.zoom, y: (clientY - r.top - state.view.pan.y) / state.view.zoom };
}
function toScreen(x, y) {
  const r = viewportRect();
  return { x: x * state.view.zoom + state.view.pan.x + r.left, y: y * state.view.zoom + state.view.pan.y + r.top };
}
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

function setZoom(next, centerClient) {
  const r = viewportRect();
  const cx = (centerClient ? centerClient.x : r.left + r.width / 2) - r.left;
  const cy = (centerClient ? centerClient.y : r.top + r.height / 2) - r.top;
  const z0 = state.view.zoom;
  const z1 = clamp(next, 0.4, 2.2);
  const px = (cx - state.view.pan.x) / z0;
  const py = (cy - state.view.pan.y) / z0;
  state.view.zoom = z1;
  state.view.pan = { x: cx - px * z1, y: cy - py * z1 };
  applyTransform();
}

function startNodeDrag(node, clientX, clientY) {
  drag = {
    kind: "node",
    id: node.id,
    startX: clientX,
    startY: clientY,
    nodeX: node.x,
    nodeY: node.y,
    moved: 0,
  };
}

function startWire(node, port) {
  const spec = specOf(node);
  const dir = port.dir;
  const list = dir === "in" ? spec.inputs : spec.outputs;
  const index = Math.max(0, list.findIndex(p => p.id === port.port));
  const x = dir === "in" ? node.x : node.x + spec.w;
  const y = node.y + portY(node.kind, dir, index);
  wire.from = { nodeId: node.id, port: port.port, type: port.type, dir, x, y };
  wire.temp = { type: port.type, x1: x, y1: y, x2: x, y2: y };
  drawWires();
}

function endWire(clientX, clientY) {
  const from = wire.from;
  const temp = wire.temp;
  wire.from = null;
  wire.temp = null;
  drawWires();
  if (!from || !temp) return;
  const moved = Math.hypot(temp.x2 - temp.x1, temp.y2 - temp.y1);
  if (moved < 6) {
    if (from.dir === "in") {
      const existing = edgeInto(from.nodeId, from.port);
      if (existing) {
        state.workflow.edges = state.workflow.edges.filter(e => e.id !== existing.id);
        render();
        toast("已断开这条连线");
      } else {
        toast("从输出圆点拖到输入口");
      }
    } else {
      toast("按住圆点拖到目标输入口");
    }
    return;
  }
  const target = findPort(clientX, clientY, from.type, from.dir === "out" ? "in" : "out");
  if (!target || target.nodeId === from.nodeId) {
    toast("没对上端口，再靠近一点");
    return;
  }
  if (from.dir === "out") connect(from.nodeId, from.port, target.nodeId, target.portId);
  else connect(target.nodeId, target.portId, from.nodeId, from.port);
}

function findPort(clientX, clientY, type, dir) {
  let best = null;
  for (const node of state.workflow.nodes) {
    const spec = specOf(node);
    const list = dir === "in" ? spec.inputs : spec.outputs;
    for (let i = 0; i < list.length; i++) {
      if (list[i].type !== type) continue;
      const x = dir === "in" ? node.x : node.x + spec.w;
      const y = node.y + portY(node.kind, dir, i);
      const s = toScreen(x, y);
      const d = Math.hypot(s.x - clientX, s.y - clientY);
      if (d < 44 && (!best || d < best.d)) best = { d, nodeId: node.id, portId: list[i].id };
    }
  }
  return best;
}

function connect(fromId, fromPort, toId, toPort) {
  state.workflow.edges = state.workflow.edges.filter(e => !(e.to === toId && e.toPort === toPort));
  state.workflow.edges.push({ id: uid("e"), from: fromId, fromPort, to: toId, toPort });
  render();
  toast("已连接");
}

viewport.addEventListener("pointerdown", e => {
  if (e.target.closest(".port")) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  viewport.setPointerCapture(e.pointerId);

  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    pinch = { d0: dist(pts[0], pts[1]), z0: state.view.zoom, pan0: { ...state.view.pan }, mid0: mid(pts[0], pts[1]) };
    drag = null;
    return;
  }
  if (pointers.size > 2) return;

  const nodeEl = e.target.closest(".node");
  if (nodeEl) {
    const node = nodeById(nodeEl.dataset.id);
    if (node) startNodeDrag(node, e.clientX, e.clientY);
  } else {
    drag = { kind: "pan", startX: e.clientX, startY: e.clientY, panX: state.view.pan.x, panY: state.view.pan.y };
    state.selection = null;
    nodesEl.querySelectorAll(".node.selected").forEach(el => el.classList.remove("selected"));
  }
});

nodesEl.addEventListener("pointerdown", e => {
  const portEl = e.target.closest(".port");
  if (!portEl) return;
  e.stopPropagation();
  e.preventDefault();
  const node = nodeById(portEl.dataset.node);
  if (!node) return;
  viewport.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  startWire(node, {
    port: portEl.dataset.port,
    type: portEl.dataset.type,
    dir: portEl.dataset.dir,
  });
});

window.addEventListener("pointermove", e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pinch && pointers.size >= 2) {
    const pts = [...pointers.values()];
    const d = dist(pts[0], pts[1]);
    if (pinch.d0 > 0) {
      const next = clamp(pinch.z0 * (d / pinch.d0), 0.4, 2.2);
      const c = mid(pts[0], pts[1]);
      const r = viewportRect();
      const c0 = pinch.mid0;
      const px = (c0.x - r.left - pinch.pan0.x) / pinch.z0;
      const py = (c0.y - r.top - pinch.pan0.y) / pinch.z0;
      state.view.zoom = next;
      state.view.pan = { x: c.x - r.left - px * next, y: c.y - r.top - py * next };
      applyTransform();
    }
    return;
  }

  if (wire.from && wire.temp) {
    const p = toCanvas(e.clientX, e.clientY);
    wire.temp.x2 = p.x;
    wire.temp.y2 = p.y;
    drawWires();
    return;
  }

  if (drag && drag.kind === "pan") {
    state.view.pan = { x: drag.panX + (e.clientX - drag.startX), y: drag.panY + (e.clientY - drag.startY) };
    applyTransform();
    return;
  }

  if (drag && drag.kind === "node") {
    const node = nodeById(drag.id);
    if (!node) return;
    const dx = (e.clientX - drag.startX) / state.view.zoom;
    const dy = (e.clientY - drag.startY) / state.view.zoom;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY));
    node.x = drag.nodeX + dx;
    node.y = drag.nodeY + dy;
    const el = nodesEl.querySelector(`.node[data-id="${node.id}"]`);
    if (el) { el.style.left = node.x + "px"; el.style.top = node.y + "px"; }
    drawWires();
  }
});

window.addEventListener("pointerup", e => {
  pointers.delete(e.pointerId);

  if (wire.from) {
    endWire(e.clientX, e.clientY);
    return;
  }
  if (pointers.size < 2) pinch = null;

  if (drag && drag.kind === "node") {
    saveWorkflow();
    if (drag.moved < 6) {
      state.selection = drag.id;
      nodesEl.querySelectorAll(".node").forEach(el => el.classList.toggle("selected", el.dataset.id === drag.id));
      openInspector(drag.id);
    }
    drag = null;
    return;
  }
  if (drag && drag.kind === "pan") {
    saveWorkflow();
    drag = null;
  }
});

window.addEventListener("pointercancel", e => {
  pointers.delete(e.pointerId);
  pinch = null;
  drag = null;
  wire.from = null;
  wire.temp = null;
  drawWires();
});

$("#zoombar").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const action = btn.dataset.zoom;
  if (action === "in") setZoom(state.view.zoom + 0.15);
  if (action === "out") setZoom(state.view.zoom - 0.15);
  if (action === "reset") {
    state.view.zoom = 1;
    state.view.pan = { x: 0, y: 0 };
    applyTransform();
  }
});

$("#viewport").addEventListener("wheel", e => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(state.view.zoom * (e.deltaY < 0 ? 1.08 : 0.92), { x: e.clientX, y: e.clientY });
}, { passive: false });

/* ================================================================== 操作 */

function addNode(kind) {
  const spec = SPECS[kind];
  const r = viewportRect();
  const p = toCanvas(r.left + r.width / 2, r.top + r.height / 2);
  const count = state.workflow.nodes.length;
  const node = {
    id: uid(kind),
    kind,
    x: Math.round(p.x - spec.w / 2 + (count % 3) * 18),
    y: Math.round(p.y - spec.h / 2 + (count % 4) * 18),
  };
  if (kind === "prompt") node.text = "";
  if (kind === "params") { node.size = "1024x1024"; node.count = 1; }
  if (kind === "llm") { node.mode = "expand"; node.instruction = "扩写成英文提示词，包含主体、风格、光线、镜头"; }
  if (kind === "generate" || kind === "video") node.model = "";
  state.workflow.nodes.push(node);
  closeSheet();
  render();
  state.selection = node.id;
  toast(`已添加「${spec.title}」`);
}

function deleteNode(id) {
  state.workflow.nodes = state.workflow.nodes.filter(n => n.id !== id);
  state.workflow.edges = state.workflow.edges.filter(e => e.from !== id && e.to !== id);
  delete state.runtimes[id];
  state.selection = null;
  closeSheet();
  render();
  toast("节点已删除");
}

function arrange() {
  const depth = new Map();
  const visiting = new Set();
  function visit(id) {
    if (depth.has(id)) return depth.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const ins = state.workflow.edges.filter(e => e.to === id);
    const d = ins.length === 0 ? 0 : Math.max(...ins.map(e => visit(e.from) + 1));
    depth.set(id, d);
    return d;
  }
  state.workflow.nodes.forEach(n => visit(n.id));
  const rows = new Map();
  state.workflow.nodes.forEach(n => {
    const d = depth.get(n.id) || 0;
    const row = rows.get(d) || 0;
    rows.set(d, row + 1);
    n.x = 20 + d * 194;
    n.y = 24 + row * 176;
  });
  state.view.pan = { x: 0, y: 0 };
  render();
  toast("已自动整理");
}

/* ================================================================== 接口 */

function joinUrl(base, path) { return String(base || "").replace(/\/+$/, "") + path; }
function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${(state.settings.apiKey || "").trim()}` };
}

/** 文本接口：可单独指定，留空回退到主接口 */
function textConf() {
  const s = state.settings;
  return {
    baseUrl: (s.textBaseUrl || s.baseUrl || "").trim(),
    apiKey: (s.textApiKey || s.apiKey || "").trim(),
  };
}

/** 图像接口：可单独指定，留空回退到主接口 */
function imageConf() {
  const s = state.settings;
  return {
    baseUrl: (s.imageBaseUrl || s.baseUrl || "").trim(),
    apiKey: (s.imageApiKey || s.apiKey || "").trim(),
  };
}

function headersOf(conf) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${conf.apiKey}` };
}

async function errText(res) {
  let text = "";
  try { text = await res.text(); } catch (e) {}
  try {
    const j = JSON.parse(text);
    const m = (j && j.error && (j.error.message || j.error)) || j.message || j.msg;
    if (m) return typeof m === "string" ? m : JSON.stringify(m);
  } catch (e) {}
  return text.slice(0, 300) || `HTTP ${res.status}`;
}

async function apiChat(messages, temperature) {
  const s = state.settings;
  const conf = textConf();
  if (!conf.apiKey) throw new Error("还没有填写文本接口密钥");
  if (!s.chatModel) throw new Error("还没有填写文本模型");
  const res = await fetch(joinUrl(conf.baseUrl, "/chat/completions"), {
    method: "POST",
    headers: headersOf(conf),
    body: JSON.stringify({ model: s.chatModel, messages, temperature: temperature == null ? 0.7 : temperature, max_tokens: 600 }),
  });
  if (!res.ok) throw new Error(await errText(res));
  const json = await res.json();
  const content = json && json.choices && json.choices[0] && (json.choices[0].message ? json.choices[0].message.content : json.choices[0].text);
  if (!content) throw new Error("文本模型没有返回内容");
  return String(content).trim();
}

const SYSTEM = {
  expand: "你是 AI 绘画提示词专家。把用户给的描述扩写成信息密度高的提示词：主体、动作、构图、风格、光线、色彩、镜头、画质词。只输出提示词，用英文逗号分隔，不要解释。",
  translate: "你是 AI 绘画提示词翻译器。把输入翻译成英文 tag（Danbooru 风格），保留风格与画质词。只输出结果，用英文逗号分隔。",
  polish: "你是 AI 绘画提示词编辑。不改变画面意图，润色提示词，补充风格与光线。只输出结果。",
};

async function aiRewrite(mode, text, instruction) {
  const modeLabel = (LLM_MODES.find(m => m.key === mode) || {}).label || "扩写";
  const user = [`任务：${modeLabel}`, instruction ? `额外要求：${instruction}` : "", `原文：${text}`].filter(Boolean).join("\n");
  const out = await apiChat([{ role: "system", content: SYSTEM[mode] || SYSTEM.expand }, { role: "user", content: user }], 0.8);
  return out.replace(/^["“]|["”]$/g, "").replace(/\s+/g, " ").trim();
}

function pickItems(json) {
  if (Array.isArray(json.data)) return json.data;
  if (Array.isArray(json.images)) return json.images;
  if (json.output && Array.isArray(json.output.results)) return json.output.results;
  if (json.result && Array.isArray(json.result.data)) return json.result.data;
  return [];
}

async function apiImage({ prompt, negative, size, count, model }) {
  const s = state.settings;
  const conf = imageConf();
  if (!conf.apiKey) throw new Error("还没有填写图像接口密钥");
  const useModel = (model || s.imageModel || "").trim();
  if (!useModel) throw new Error("还没有选择图像模型");
  const finalPrompt = negative && negative.trim() ? `${prompt}\n\nAvoid these elements: ${negative.trim()}` : prompt;
  const res = await fetch(joinUrl(conf.baseUrl, "/images/generations"), {
    method: "POST",
    headers: headersOf(conf),
    body: JSON.stringify({ model: useModel, prompt: finalPrompt, n: clamp(count || 1, 1, 4), size }),
  });
  if (!res.ok) throw new Error(await errText(res));
  const json = await res.json();
  const items = pickItems(json);
  if (!items.length) throw new Error("接口没有返回图片：" + JSON.stringify(json).slice(0, 160));
  const out = [];
  for (const item of items) {
    const b64 = item.b64_json || item.b64 || item.base64;
    if (b64) { out.push("data:image/png;base64," + String(b64).replace(/^data:image\/\w+;base64,/, "")); continue; }
    const url = item.url || item.image_url;
    if (url) out.push(url);
  }
  if (!out.length) throw new Error("无法识别返回格式");
  return out;
}

async function apiVideo(prompt, model, onProgress) {
  const s = state.settings;
  if (!s.apiKey) throw new Error("还没有填写 API 密钥");
  const submit = (s.videoSubmitUrl || "").trim();
  const statusTpl = (s.videoStatusUrl || "").trim();
  if (!submit || !statusTpl) throw new Error("还没有配置视频接口地址");
  const useModel = (model || s.videoModel || "").trim();
  if (!useModel) throw new Error("还没有填写视频模型");

  onProgress && onProgress("正在提交视频任务…");
  const res = await fetch(submit, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ model: useModel, prompt }),
  });
  if (!res.ok) throw new Error(await errText(res));
  const json = await res.json();
  const id = json.id || json.task_id || json.request_id || (json.output && json.output.task_id) || (json.data && json.data.task_id);
  if (!id) throw new Error("视频接口没有返回任务 id：" + JSON.stringify(json).slice(0, 160));

  const statusUrl = statusTpl.replace("{id}", String(id));
  const started = Date.now();
  for (let i = 0; i < 90; i++) {
    await sleep(4000);
    onProgress && onProgress(`任务 ${String(id).slice(0, 8)} · 生成中 ${Math.round((Date.now() - started) / 1000)}s`);
    const r = await fetch(statusUrl, { method: "GET", headers: authHeaders() });
    if (!r.ok) throw new Error(await errText(r));
    const sj = await r.json();
    const status = String(sj.task_status || sj.status || (sj.output && sj.output.task_status) || (sj.data && sj.data.status) || "").toLowerCase();
    if (status.includes("success") || status.includes("succeed") || status.includes("complete")) {
      const url = (sj.video_result && sj.video_result[0] && sj.video_result[0].url) || (sj.output && (sj.output.video_url || sj.output.video_url)) || (sj.data && sj.data.video_url) || sj.video_url || sj.url;
      if (url) return url;
      throw new Error("任务完成但没有视频地址");
    }
    if (status.includes("fail") || status.includes("error")) {
      throw new Error((sj.error && sj.error.message) || sj.message || "视频任务失败");
    }
  }
  throw new Error("视频生成超时（约 6 分钟）");
}

async function listModels() {
  const s = state.settings;
  const conf = imageConf();
  if (!conf.apiKey) throw new Error("还没有填写图像接口密钥");
  const res = await fetch(joinUrl(conf.baseUrl, "/models"), { method: "GET", headers: headersOf(conf) });
  if (!res.ok) throw new Error(await errText(res));
  const json = await res.json();
  const arr = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : Array.isArray(json) ? json : [];
  return arr.map(m => typeof m === "string" ? { id: m, ownedBy: "" } : { id: m.id || m.model || m.name || "", ownedBy: m.owned_by || m.provider || "" })
    .filter(m => m.id)
    .sort((a, b) => a.id.localeCompare(b.id));
}

function classifyModel(id) {
  const lower = String(id).toLowerCase();
  const hints = ["image", "kolors", "cogview", "wanx", "dall-e", "gpt-image", "flux", "diffusion", "sdxl", "sd3", "seedream", "imagen", "draw", "paint"];
  return hints.some(h => lower.includes(h)) ? "image" : "text";
}

/* ================================================================== 运行 */

function pushLog(level, text) {
  state.logs.push({ t: Date.now(), level, text });
  if (sheetName === "logs") renderLogsSheet();
}

async function resolveText(nodeId, depth) {
  depth = depth || 0;
  if (depth > 8) throw new Error("连线层级过深，可能有环");
  const node = nodeById(nodeId);
  if (!node) return "";
  if (node.kind === "prompt") return (node.text || "").trim();
  if (node.kind === "llm") {
    const src = edgeInto(node.id, "text");
    if (!src) throw new Error("「AI 文本」还没有接输入");
    const input = await resolveText(src.from, depth + 1);
    if (!input) throw new Error("「AI 文本」的输入是空的");
    const modeLabel = (LLM_MODES.find(m => m.key === (node.mode || "expand")) || {}).label || "扩写";
    setRuntime(node.id, { status: "running", message: `${modeLabel}中…` });
    pushLog("info", `调用文本模型 ${state.settings.chatModel} · ${modeLabel}`);
    const out = await aiRewrite(node.mode || "expand", input, node.instruction || "");
    setRuntime(node.id, { status: "ok", text: out, message: `${out.length} 字` });
    pushLog("ok", `AI 文本完成 · ${out.length} 字`);
    return out;
  }
  throw new Error("该节点不能当作文本输入");
}

function setRuntime(id, patch) {
  state.runtimes[id] = Object.assign({}, state.runtimes[id] || {}, patch);
  const el = nodesEl.querySelector(`.node[data-id="${id}"]`);
  if (!el) return;
  const dot = el.querySelector(".node-dot");
  if (dot) dot.className = `node-dot ${state.runtimes[id].status || ""}`;
  const body = el.querySelector(".node-body");
  const node = nodeById(id);
  if (body && node) body.innerHTML = bodyHTML(node);
}

let runToken = 0;

async function runWorkflow() {
  if (state.running) {
    runToken++;
    state.running = false;
    updateTop();
    pushLog("warn", "已取消");
    return;
  }
  if (!state.settings.apiKey) {
    openSettings();
    toast("先配置云端接口密钥");
    return;
  }
  state.running = true;
  state.logs = [];
  state.runtimes = {};
  render();
  updateTop();
  const token = ++runToken;

  try {
    const generators = state.workflow.nodes.filter(n => n.kind === "generate" || n.kind === "video");
    if (!generators.length) throw new Error("工作流里还没有「图像生成」或「视频生成」节点");
    pushLog("info", `云端模式 · ${state.workflow.nodes.length} 个节点 / ${state.workflow.edges.length} 条连线`);
    let produced = 0;

    for (const gen of generators) {
      if (token !== runToken) return;
      const promptSrc = edgeInto(gen.id, "text");
      if (!promptSrc) throw new Error("「生成」节点没有接提示词");
      const negativeSrc = edgeInto(gen.id, "negative");
      const paramsSrc = edgeInto(gen.id, "params");

      setRuntime(gen.id, { status: "running", message: "准备中…" });
      const prompt = await resolveText(promptSrc.from);
      if (!prompt) throw new Error("提示词为空");
      const negative = negativeSrc ? await resolveText(negativeSrc.from) : "";
      const paramsNode = paramsSrc ? nodeById(paramsSrc.from) : null;
      const size = (paramsNode && paramsNode.size) || "1024x1024";
      const count = clamp((paramsNode && paramsNode.count) || 1, 1, 4);

      if (gen.kind === "video") {
        const model = (gen.model || "").trim() || state.settings.videoModel;
        pushLog("info", `提交视频任务 · ${model}`);
        const started = Date.now();
        const url = await apiVideo(prompt, model, msg => setRuntime(gen.id, { status: "running", message: msg }));
        const took = Date.now() - started;
        setRuntime(gen.id, { status: "ok", video: url, message: `${Math.round(took / 1000)}s · 点预览播放` });
        pushLog("ok", `视频完成 · ${(took / 1000).toFixed(1)} 秒`);
        const targets = state.workflow.edges.filter(e => e.from === gen.id);
        targets.forEach(edge => {
          const target = nodeById(edge.to);
          if (target && target.kind === "preview") setRuntime(target.id, { status: "ok", video: url });
        });
        produced++;
        continue;
      }

      const model = (gen.model || "").trim() || state.settings.imageModel;
      pushLog("info", `开始出图 · ${count} 张 · ${size} · ${model}`);
      setRuntime(gen.id, { status: "running", message: "云端生成中…" });
      const started = Date.now();
      const images = await apiImage({ prompt, negative, size, count, model });
      if (token !== runToken) return;
      const took = Date.now() - started;
      setRuntime(gen.id, { status: "ok", image: images[0], message: `${images.length} 张 · ${(took / 1000).toFixed(1)}s` });
      pushLog("ok", `出图完成 · ${images.length} 张 · ${(took / 1000).toFixed(1)} 秒`);
      const targets = state.workflow.edges.filter(e => e.from === gen.id);
      if (!targets.length) pushLog("warn", "还没有接「预览输出」节点");
      targets.forEach(edge => {
        const target = nodeById(edge.to);
        if (target && target.kind === "preview") setRuntime(target.id, { status: "ok", image: images[0] });
      });
      produced += images.length;
    }

    pushLog("ok", `全部完成 · ${produced} 张 · ${state.workflow.name}`);
    toast("运行完成");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    pushLog("err", msg);
    toast(msg);
  } finally {
    if (token === runToken) {
      state.running = false;
      updateTop();
      render();
    }
  }
}

/* ================================================================== 弹层 */

let sheetName = null;
const sheetsEl = $("#sheets");

function openSheet(name, html, subtitle) {
  sheetName = name;
  sheetsEl.innerHTML = `
    <div class="sheet-dim" data-act="close"></div>
    <div class="sheet-panel">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div style="flex:1;min-width:0">
          <h2>${html.title}</h2>
          ${html.sub ? `<div class="sub">${esc(html.sub)}</div>` : ""}
        </div>
        <button class="sheet-close" data-act="close">关闭</button>
      </div>
      <div class="sheet-body">${html.body}</div>
    </div>`;
  sheetsEl.classList.add("open");
}

function closeSheet() {
  sheetName = null;
  sheetsEl.classList.remove("open");
  sheetsEl.innerHTML = "";
}

function openPalette() {
  const items = KIND_ORDER.map(kind => {
    const s = SPECS[kind];
    const desc = {
      prompt: "一段画面描述，可接正向或负面输入",
      params: "尺寸与张数，接到生成节点",
      llm: "扩写 / 翻译 / 润色提示词",
      generate: "调用云端图像模型，真实出图",
      video: "文生视频，异步任务轮询",
      preview: "查看图片或视频，保存到本地",
    }[kind];
    return `<button class="card" data-act="addNode" data-kind="${kind}" style="text-align:left;border:1px solid var(--line);background:var(--panel)">
      <div class="row-between">
        <div style="display:flex;gap:9px;align-items:center">
          <span class="node-icon" style="width:36px;height:36px;border-radius:9px;color:${s.color}">${ICONS[s.icon]}</span>
          <span>
            <span class="title">${s.title}</span><br />
            <span class="meta">${desc}</span>
          </span>
        </div>
        <span style="color:var(--mint);font-size:18px">＋</span>
      </div>
    </button>`;
  }).join("");
  openSheet("palette", {
    title: "添加节点",
    sub: "点一下加入画布，再拖动节点上的圆点连线",
    body: items + `<div class="note">连接规则：文本口接文本口，参数口接参数口，图片/视频口一一对应；同一个输入口只保留一条线。</div>`,
  });
}

function openInspector(id) {
  const node = nodeById(id);
  if (!node) return;
  const spec = specOf(node);
  let body = "";

  if (node.kind === "prompt") {
    body = `
      <div class="field">
        <label>提示词内容</label>
        <textarea data-nodefield="text" placeholder="例如：雨夜的便利店门口，一只橘猫在屋檐下躲雨">${esc(node.text || "")}</textarea>
        <div class="hint">可以写中文；接「AI 文本」节点可自动扩写或翻译成英文 tag。</div>
      </div>
      <div class="chips">
        <button class="chip" data-append="masterpiece, best quality">masterpiece</button>
        <button class="chip" data-append="ultra detailed, 8k">ultra detailed</button>
        <button class="chip" data-append="cinematic lighting">cinematic lighting</button>
        <button class="chip" data-append="soft light, depth of field">soft light</button>
      </div>`;
  } else if (node.kind === "params") {
    body = `
      <div class="kicker">输出尺寸</div>
      <div class="chips">${GEN_SIZES.map(s => `<button class="chip violet ${node.size === s ? "active" : ""}" data-setfield="size" data-value="${s}">${s.replace("x", " × ")}</button>`).join("")}</div>
      <div class="kicker">生成数量</div>
      <div class="chips">${[1, 2, 3, 4].map(n => `<button class="chip violet ${(node.count || 1) === n ? "active" : ""}" data-setfield="count" data-value="${n}">${n} 张</button>`).join("")}</div>
      <div class="note">张数越多越慢、消耗额度越多。</div>`;
  } else if (node.kind === "llm") {
    body = `
      <div class="kicker">处理方式</div>
      <div class="chips">${LLM_MODES.map(m => `<button class="chip amber ${(node.mode || "expand") === m.key ? "active" : ""}" data-setfield="mode" data-value="${m.key}">${m.label}</button>`).join("")}</div>
      <div class="field">
        <label>额外要求（可选）</label>
        <textarea data-nodefield="instruction" placeholder="例如：保留颜色与天气">${esc(node.instruction || "")}</textarea>
      </div>
      <div class="note">当前文本模型：${esc(state.settings.chatModel || "未设置")}</div>`;
  } else if (node.kind === "generate") {
    body = `
      <div class="field">
        <label>本次使用的图像模型（留空用默认）</label>
        <input data-nodefield="model" value="${esc(node.model || "")}" placeholder="${esc(state.settings.imageModel || "Kwai-Kolors/Kolors")}" />
        <div class="hint">可在「模型库」里从云端列表挑选并写入默认模型。</div>
      </div>`;
  } else if (node.kind === "video") {
    body = `
      <div class="field">
        <label>本次使用的视频模型（留空用默认）</label>
        <input data-nodefield="model" value="${esc(node.model || "")}" placeholder="${esc(state.settings.videoModel || "cogvideox-flash")}" />
        <div class="hint">视频接口在「设置」里配置；生成通常 1~3 分钟。</div>
      </div>`;
  } else {
    const run = state.runtimes[node.id] || {};
    if (run.video) {
      body = `
        <video src="${esc(run.video)}" controls playsinline style="width:100%;border-radius:10px;background:#000"></video>
        <button class="btn primary" data-act="saveVideo" data-id="${node.id}">保存视频</button>`;
    } else if (run.image) {
      body = `
        <img src="${esc(run.image)}" alt="" style="width:100%;border-radius:10px" />
        <button class="btn primary" data-act="saveImage" data-id="${node.id}">保存图片</button>`;
    } else {
      body = `<div class="note">还没有结果。把图片口或视频口拖到这里的对应入口，运行后就会显示。</div>`;
    }
  }

  openSheet("inspector", {
    title: `编辑 · ${spec.title}`,
    sub: { prompt: "一段画面描述", params: "尺寸与张数", llm: "由大模型处理文本", generate: "调用云端图像模型", video: "调用云端视频接口", preview: "查看与保存结果" }[node.kind],
    body: body + `<button class="btn danger" data-act="delNode" data-id="${node.id}">删除这个节点</button>`,
  });
}

function openSettings() {
  const s = state.settings;
  const masked = s.apiKey ? `${s.apiKey.slice(0, 5)}••••${s.apiKey.slice(-4)}` : "未设置";
  const body = `
    <div class="kicker">服务商</div>
    <div class="chips">${PROVIDERS.map(p => `<button class="chip ${s.provider === p.key ? "active" : ""}" data-act="provider" data-key="${p.key}">${p.name}</button>`).join("")}</div>
    <div class="note">${esc((PROVIDERS.find(p => p.key === s.provider) || {}).note || "")}</div>

    <div class="card">
      <div class="row-between">
        <div>
          <div class="kicker">API 密钥</div>
          <div style="font-size:11px;color:${s.apiKey ? "var(--text)" : "var(--red)"}">${esc(masked)}</div>
        </div>
        <button class="btn" style="width:90px" data-act="editKey">${s.apiKey ? "修改" : "填写"}</button>
      </div>
      <div class="note warn">密钥只保存在本机浏览器 localStorage；网页版请使用自己的密钥，勿在公共设备保存。</div>
    </div>

    <div class="field" style="margin-top:10px">
      <label>接口地址 Base URL</label>
      <input data-bind="baseUrl" value="${esc(s.baseUrl)}" placeholder="https://api.example.com/v1" />
      <div class="hint">填到 /v1 为止；程序会拼接 /chat/completions、/images/generations、/models。</div>
    </div>
    <div class="field"><label>文本模型</label><input data-bind="chatModel" value="${esc(s.chatModel)}" /></div>
    <div class="field"><label>图像模型</label><input data-bind="imageModel" value="${esc(s.imageModel)}" /></div>

    <div class="kicker" style="margin-top:10px">文本接口（可选，留空用上面）</div>
    <div class="note">用于「AI 文本」节点。想用 DeepSeek：地址填 https://api.deepseek.com/v1，密钥填 DeepSeek 的 Key，上面的文本模型填 deepseek-chat。</div>
    <div class="chips"><button class="chip blue" data-act="useDeepseek">一键填 DeepSeek 地址</button></div>
    <div class="field"><label>文本接口地址</label><input data-bind="textBaseUrl" value="${esc(s.textBaseUrl)}" placeholder="留空 = 用上面的地址" /></div>
    <div class="field"><label>文本接口密钥</label><input data-bind="textApiKey" type="password" value="${esc(s.textApiKey)}" placeholder="留空 = 用上面的密钥" /></div>

    <div class="kicker" style="margin-top:10px">图像接口（可选，留空用上面）</div>
    <div class="note">用于出图。DeepSeek 没有图像模型，出图请指向智谱 / 硅基流动 / 百炼等。</div>
    <div class="field"><label>图像接口地址</label><input data-bind="imageBaseUrl" value="${esc(s.imageBaseUrl)}" placeholder="留空 = 用上面的地址" /></div>
    <div class="field"><label>图像接口密钥</label><input data-bind="imageApiKey" type="password" value="${esc(s.imageApiKey)}" placeholder="留空 = 用上面的密钥" /></div>

    <div class="kicker" style="margin-top:10px">视频接口</div>
    <div class="chips">${VIDEO_PRESETS.map(p => `<button class="chip amber ${s.videoProvider === p.key ? "active" : ""}" data-act="videoPreset" data-key="${p.key}">${p.name}</button>`).join("")}</div>
    <div class="note">${esc((VIDEO_PRESETS.find(p => p.key === s.videoProvider) || {}).note || "")}</div>
    <div class="field"><label>视频模型</label><input data-bind="videoModel" value="${esc(s.videoModel)}" /></div>
    <div class="field"><label>提交任务地址</label><input data-bind="videoSubmitUrl" value="${esc(s.videoSubmitUrl)}" /></div>
    <div class="field"><label>查询状态地址（{id} 占位）</label><input data-bind="videoStatusUrl" value="${esc(s.videoStatusUrl)}" /></div>

    <div class="btn-row" style="margin-top:10px">
      <button class="btn" data-act="test">测试连接</button>
      <button class="btn" data-act="openModels">模型库</button>
    </div>
    <div id="testResult" class="note"></div>
    <div class="note warn" style="margin-top:8px">DeepSeek 只有文本能力（deepseek-chat / deepseek-reasoner），不能出图、不能出视频。</div>`;
  openSheet("settings", { title: "接口设置", sub: "OpenAI 兼容接口 · 密钥只存本机", body });
}

async function fetchModelsToSheet() {
  const target = document.getElementById("modelList");
  if (target) target.innerHTML = `<div class="note">正在拉取…</div>`;
  try {
    state.fetched = await listModels();
    renderModelsSheet();
    toast(`已拉取 ${state.fetched.length} 个模型`);
  } catch (e) {
    if (target) target.innerHTML = `<div class="note warn">${esc(e.message)}</div>`;
    toast(e.message);
  }
}

function openModels() {
  openSheet("models", {
    title: "模型库",
    sub: "自主拉取云端模型并选用",
    body: `
      <div class="btn-row"><button class="btn primary" data-act="fetchModels">拉取云端模型列表</button></div>
      <div class="note warn">先在设置里填写密钥；部分服务商不提供 /models 接口。</div>
      <div class="field"><label>搜索</label><input id="modelSearch" placeholder="搜索模型名" /></div>
      <div class="chips">
        <button class="chip active" data-filter="all">全部</button>
        <button class="chip" data-filter="image">图像</button>
        <button class="chip" data-filter="text">文本</button>
      </div>
      <div class="kicker">本机收藏</div>
      <div id="favList">${favHTML()}</div>
      <div class="kicker">云端模型</div>
      <div id="modelList">${modelListHTML()}</div>`,
  });
}

function favHTML() {
  if (!state.models.length) return `<div class="note">还没有收藏模型。</div>`;
  return state.models.map(m => `
    <div class="card">
      <div class="row-between">
        <div class="title">${esc(m.id)}</div>
        <span class="meta">${m.kind === "image" ? "图像" : "文本"}</span>
      </div>
      <div class="btn-row">
        <button class="btn" data-act="useImage" data-id="${esc(m.id)}">设为图像</button>
        <button class="btn" data-act="useText" data-id="${esc(m.id)}">设为文本</button>
        <button class="btn danger" data-act="unfav" data-id="${esc(m.id)}">移除</button>
      </div>
    </div>`).join("");
}

let modelFilter = "all";
let modelQuery = "";

function modelListHTML() {
  const list = state.fetched.filter(m => {
    if (modelQuery && !m.id.toLowerCase().includes(modelQuery.toLowerCase())) return false;
    if (modelFilter === "all") return true;
    return classifyModel(m.id) === modelFilter;
  });
  if (!state.fetched.length) return `<div class="note">还没有拉取。点上面的按钮读取服务商模型清单。</div>`;
  if (!list.length) return `<div class="note">没有匹配的模型。</div>`;
  return list.slice(0, 60).map(m => {
    const kind = classifyModel(m.id);
    return `<div class="card">
      <div class="row-between">
        <div style="min-width:0">
          <div class="title" style="font-size:10.5px;word-break:break-all">${esc(m.id)}</div>
          <div class="meta">${esc(m.ownedBy || "未知提供方")} · ${kind === "image" ? "图像" : "文本"}</div>
        </div>
        <button class="chip" data-act="fav" data-id="${esc(m.id)}">收藏</button>
      </div>
      <div class="btn-row">
        <button class="btn" data-act="useImage" data-id="${esc(m.id)}">设为图像</button>
        <button class="btn" data-act="useText" data-id="${esc(m.id)}">设为文本</button>
      </div>
    </div>`;
  }).join("");
}

function renderModelsSheet() {
  const fav = document.getElementById("favList");
  const list = document.getElementById("modelList");
  if (fav) fav.innerHTML = favHTML();
  if (list) list.innerHTML = modelListHTML();
}

function renderLogsSheet() {
  const box = document.getElementById("logList");
  if (box) {
    box.innerHTML = state.logs.length
      ? state.logs.map(l => `<div class="l"><span class="t">${new Date(l.t).toLocaleTimeString("zh-CN", { hour12: false })}</span><span class="${l.level}">${esc(l.text)}</span></div>`).join("")
      : `<div class="note">还没有运行记录。</div>`;
  }
  const res = document.getElementById("resultList");
  if (res) {
    const imgs = [];
    Object.keys(state.runtimes).forEach(k => {
      const r = state.runtimes[k];
      if (r.image) imgs.push(`<img src="${esc(r.image)}" data-save="${esc(r.image)}" alt="" />`);
      if (r.video) imgs.push(`<video src="${esc(r.video)}" controls playsinline></video>`);
    });
    res.innerHTML = imgs.slice(0, 4).join("") || "";
  }
}

function openLogs() {
  openSheet("logs", {
    title: "运行日志",
    sub: state.running ? "正在运行…" : `${state.logs.length} 条记录`,
    body: `<div class="results" id="resultList"></div><div class="logs" id="logList"></div><div class="note">点结果图片可保存。</div>`,
  });
  renderLogsSheet();
}

/* ================================================================== 事件分发 */

sheetsEl.addEventListener("click", e => {
  if (e.target.dataset && e.target.dataset.save) {
    downloadURL(e.target.dataset.save, `ai-image-${Date.now()}.png`);
    return;
  }
  const el = e.target.closest("[data-act],[data-filter],[data-append],[data-setfield]");
  if (!el) return;
  const act = el.dataset.act;
  if (el.dataset.append != null) {
    const node = nodeById(state.selection);
    if (node) {
      node.text = (node.text || "").trim() ? `${node.text.trim()}, ${el.dataset.append}` : el.dataset.append;
      saveWorkflow();
      openInspector(node.id);
    }
    return;
  }
  if (el.dataset.setfield != null) {
    const node = nodeById(state.selection);
    if (node) {
      const f = el.dataset.setfield;
      node[f] = f === "count" ? Number(el.dataset.value) : el.dataset.value;
      saveWorkflow();
      render();
      openInspector(node.id);
    }
    return;
  }
  if (el.dataset.filter != null) {
    modelFilter = el.dataset.filter;
    sheetsEl.querySelectorAll("[data-filter]").forEach(x => x.classList.toggle("active", x === el));
    renderModelsSheet();
    return;
  }

  if (act === "close") closeSheet();
  else if (act === "addNode") addNode(el.dataset.kind);
  else if (act === "delNode") deleteNode(el.dataset.id);
  else if (act === "saveImage") {
    const r = state.runtimes[el.dataset.id];
    if (r && r.image) downloadURL(r.image, `ai-image-${Date.now()}.png`);
  } else if (act === "saveVideo") {
    const r = state.runtimes[el.dataset.id];
    if (r && r.video) downloadURL(r.video, `ai-video-${Date.now()}.mp4`);
  } else if (act === "provider") {
    const p = PROVIDERS.find(x => x.key === el.dataset.key);
    if (p) {
      state.settings = Object.assign({}, state.settings, { provider: p.key, baseUrl: p.baseUrl, chatModel: p.chatModel, imageModel: p.imageModel });
      saveSettings();
      openSettings();
      updateTop();
    }
  } else if (act === "videoPreset") {
    const p = VIDEO_PRESETS.find(x => x.key === el.dataset.key);
    if (p) {
      state.settings = Object.assign({}, state.settings, { videoProvider: p.key, videoModel: p.model, videoSubmitUrl: p.submit, videoStatusUrl: p.status });
      saveSettings();
      openSettings();
    }
  } else if (act === "editKey") {
    const value = prompt("填写 API 密钥（只保存在本机）", state.settings.apiKey || "");
    if (value != null) {
      state.settings.apiKey = value.trim();
      saveSettings();
      openSettings();
      updateTop();
    }
  } else if (act === "test") {
    (async () => {
      const box = document.getElementById("testResult");
      if (box) box.textContent = "测试中…";
      try {
        const reply = await apiChat([{ role: "system", content: "只回复四个字：连接成功" }, { role: "user", content: "测试" }], 0);
        if (box) box.textContent = `连接成功 · ${reply.slice(0, 30)}`;
      } catch (err) {
        if (box) box.textContent = `失败：${err.message}`;
      }
    })();
  } else if (act === "useDeepseek") {
    state.settings.textBaseUrl = "https://api.deepseek.com/v1";
    state.settings.chatModel = "deepseek-chat";
    saveSettings();
    openSettings();
    toast("已填 DeepSeek 地址，接着填文本接口密钥");
  } else if (act === "openModels") openModels();
  else if (act === "fetchModels") fetchModelsToSheet();
  else if (act === "useImage") {
    state.settings.imageModel = el.dataset.id;
    saveSettings();
    updateTop();
    toast(`图像模型：${el.dataset.id}`);
    renderModelsSheet();
  } else if (act === "useText") {
    state.settings.chatModel = el.dataset.id;
    saveSettings();
    updateTop();
    toast(`文本模型：${el.dataset.id}`);
    renderModelsSheet();
  } else if (act === "fav") {
    const id = el.dataset.id;
    if (!state.models.some(m => m.id === id)) {
      state.models.unshift({ id, kind: classifyModel(id), savedAt: Date.now() });
      saveModels();
      toast("已收藏");
      renderModelsSheet();
    }
  } else if (act === "unfav") {
    state.models = state.models.filter(m => m.id !== el.dataset.id);
    saveModels();
    renderModelsSheet();
  }
});

sheetsEl.addEventListener("input", e => {
  const bind = e.target.dataset.bind;
  if (bind) {
    state.settings[bind] = e.target.value;
    saveSettings();
    updateTop();
    return;
  }
  const field = e.target.dataset.nodefield;
  if (field) {
    const node = nodeById(state.selection);
    if (node) {
      node[field] = e.target.value;
      saveWorkflow();
      const el = nodesEl.querySelector(`.node[data-id="${node.id}"] .node-body`);
      if (el) el.innerHTML = bodyHTML(node);
    }
    return;
  }
  if (e.target.id === "modelSearch") {
    modelQuery = e.target.value;
    const list = document.getElementById("modelList");
    if (list) list.innerHTML = modelListHTML();
  }
});

function downloadURL(url, filename) {
  (async () => {
    const saver = window.AndroidSaver;
    if (saver) {
      try {
        if (/^https?:/i.test(url)) {
          if (saver.saveUrl(url, filename, "")) return;
        }
        const res = await fetch(url);
        const blob = await res.blob();
        const b64 = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
        if (b64 && saver.saveBase64(filename, blob.type || "application/octet-stream", b64)) return;
      } catch (e) {}
    }
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("download failed");
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = obj;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(obj), 5000);
    } catch (e) {
      window.open(url, "_blank", "noopener");
    }
  })();
}

/* ================================================================== 顶栏 / 底栏 */

$("#settingsBtn").addEventListener("click", openSettings);
$("#modelsBtn").addEventListener("click", openModels);
$("#bannerBtn").addEventListener("click", openSettings);
$("#nameBtn").addEventListener("click", () => {
  const name = prompt("工作流名称", state.workflow.name);
  if (name && name.trim()) {
    state.workflow.name = name.trim();
    render();
  }
});

$("#bottombar").addEventListener("click", e => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === "palette") openPalette();
  if (action === "arrange") arrange();
  if (action === "logs") openLogs();
  if (action === "run") runWorkflow();
});

/* ================================================================== 启动 */

render();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
