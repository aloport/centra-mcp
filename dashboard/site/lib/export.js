// Export a chart as SVG or PNG, with its title, its unit and the source, in
// the page's colours and with Fira Sans embedded so that it looks the same
// anywhere.
import { el, cssVar, download, ROOT } from "./core.js";

let FONTS = null;
async function fontFaces() {
  if (FONTS) return FONTS;
  const load = async (file, weight) => {
    const buf = await (await fetch(new URL(`fonts/${file}`, ROOT))).arrayBuffer();
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `@font-face{font-family:"Fira Sans";font-weight:${weight};src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2");}`;
  };
  FONTS = (await Promise.all([load("FiraSans-Regular.woff2", 400), load("FiraSans-Medium.woff2", 500), load("FiraSans-SemiBold.woff2", 600), load("FiraSans-Bold.woff2", 700)])).join("");
  return FONTS;
}

// The computed style of every element that the stylesheet paints, written
// inline, since a standalone SVG does not see the page's CSS.
const PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "fill-opacity", "stroke-opacity", "font-size", "font-weight", "text-anchor", "paint-order", "stroke-linejoin", "stroke-linecap", "visibility", "display"];
function inlineStyles(src, dst) {
  const a = [src, ...src.querySelectorAll("*")];
  const b = [dst, ...dst.querySelectorAll("*")];
  a.forEach((node, i) => {
    const cs = getComputedStyle(node);
    const style = PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
    b[i].setAttribute("style", `${style};font-family:'Fira Sans',sans-serif`);
  });
}

function wrap(text, max) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max) { if (line) lines.push(line); line = w; } else line = (line + " " + w).trim();
  }
  if (line) lines.push(line);
  return lines;
}

async function compose(info, source) {
  const { svg, title, subtitle, width, height } = info;
  const NS = "http://www.w3.org/2000/svg";
  const clone = svg.cloneNode(true);
  inlineStyles(svg, clone);
  clone.querySelectorAll(".hit, .cross").forEach((n) => n.remove());
  const pad = 24;
  const titleLines = wrap(title, Math.floor((width + 2 * pad) / 10));
  const subLines = subtitle ? wrap(subtitle, Math.floor((width + 2 * pad) / 7.5)) : [];
  const srcLines = wrap(source, Math.floor((width + 2 * pad) / 6.4));
  const top = pad + titleLines.length * 24 + subLines.length * 18 + 10;
  const bottom = srcLines.length * 15 + pad;
  const W = width + 2 * pad, H = height + top + bottom;
  const out = document.createElementNS(NS, "svg");
  out.setAttribute("xmlns", NS);
  out.setAttribute("width", W);
  out.setAttribute("height", H);
  out.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const style = document.createElementNS(NS, "style");
  style.textContent = await fontFaces().catch(() => "");
  out.append(style);
  const bg = document.createElementNS(NS, "rect");
  bg.setAttribute("width", W); bg.setAttribute("height", H); bg.setAttribute("fill", cssVar("--surface"));
  out.append(bg);
  const text = (y, s, size, weight, colour) => {
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", pad); t.setAttribute("y", y);
    t.setAttribute("style", `font-family:'Fira Sans',sans-serif;font-size:${size}px;font-weight:${weight};fill:${colour}`);
    t.textContent = s;
    out.append(t);
  };
  let y = pad + 16;
  for (const l of titleLines) { text(y, l, 19, 600, cssVar("--ink")); y += 24; }
  for (const l of subLines) { text(y, l, 13.5, 400, cssVar("--ink-2")); y += 18; }
  const g = document.createElementNS(NS, "g");
  g.setAttribute("transform", `translate(${pad},${top})`);
  clone.removeAttribute("style");
  clone.setAttribute("x", 0); clone.setAttribute("y", 0);
  g.append(clone);
  out.append(g);
  y = top + height + 18;
  for (const l of srcLines) { text(y, l, 11.5, 400, cssVar("--ink-2")); y += 15; }
  return { node: out, W, H };
}

export async function exportChart(box, format, source) {
  const info = box && box.exportInfo;
  if (!info) return;
  const { node, W, H } = await compose(info, source);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(node)}`;
  const name = `${info.name}`.replace(/[^a-z0-9_-]+/gi, "_");
  if (format === "svg") { download(`${name}.svg`, xml, "image/svg+xml"); return; }
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const scale = 2;
  const canvas = el("canvas", { width: W * scale, height: H * scale });
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, W, H);
  URL.revokeObjectURL(url);
  canvas.toBlob((blob) => download(`${name}.png`, blob), "image/png");
}

// The two export buttons for a chart that may be redrawn: they ask for the
// chart box when clicked.
export function exportButtons(getBox, source) {
  const go = (fmt) => async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    try { await exportChart(getBox(), fmt, source()); } finally { b.disabled = false; }
  };
  return [
    el("button", { type: "button", onclick: go("png"), text: "Descargar PNG" }),
    el("button", { type: "button", onclick: go("svg"), text: "Descargar SVG" }),
  ];
}
