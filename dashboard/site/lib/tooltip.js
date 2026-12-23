// One tooltip for the whole page.
import { $, el } from "./core.js";

const tip = () => $("#tooltip");

// rows: [{colour, value, label, ci, note, dashed, hollow}]
export function showTip(x, y, head, when, rows, foot, preferLeft = false) {
  const t = tip();
  t.replaceChildren(
    el("div", { class: "head", text: head }),
    when ? el("div", { class: "when", text: when }) : null,
    ...rows.map((r) => el("div", { class: "row" },
      el("span", { class: `key${r.hollow ? " hollow" : ""}`, style: r.hollow ? `border-color:${r.colour}` : `background:${r.colour}` }),
      el("span", { class: "v", text: r.value }),
      el("span", { class: "l", text: r.label }),
      r.ci ? el("span", { class: "ci", text: r.ci }) : null,
      r.note ? el("span", { class: "ci", text: r.note }) : null)),
    foot ? el("div", { class: "foot", text: foot }) : null);
  t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  let left = preferLeft ? x - w - 16 : x + 16, top = y + 12;
  if (left + w > window.innerWidth - 8) left = x - w - 16;
  if (left < 8) left = x + 16;
  if (top + h > window.innerHeight - 8) top = window.innerHeight - h - 8;
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${Math.max(8, top)}px`;
}

export const hideTip = () => { const t = tip(); if (t) t.hidden = true; };

document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
