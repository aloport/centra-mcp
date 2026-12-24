// Search everything from anywhere: Ctrl+K, Cmd+K or "/" opens a dialog that
// finds indicators, every question of every study (by its words and its
// answers: "vegetariano" finds the question on eating habits), waves and sections.
import { el, state, fold, makeMatcher, waveIndex, loadQuestions, askedWhere } from "./core.js";
import { classify } from "./taxonomy.js";

let dialog = null;

function entries(questions) {
  const m = state.meta;
  const out = [];
  for (const i of m.indicators) {
    if (!i.waves || !i.waves.length) continue;
    out.push({ kind: "Indicador", title: i.title, sub: i.family_title, href: `#/indicadores/${i.id}`, text: `${i.title} ${i.family_title} ${i.question || ""} ${(i.categories || []).map((c) => c.label).join(" ")} ${(i.series || []).map((s) => s.label).join(" ")}` });
  }
  for (const e of questions || m.explorer) out.push({ kind: e.waves.length > 1 ? "Pregunta repetida" : "Pregunta", title: e.title, sub: `${classify(e).subTitle} · ${askedWhere(e)}`, href: `#/explorador/${e.id}`,
    text: `${e.title} ${e.wording || ""} ${e.answers || ""} ${(e.variables || []).join(" ")} ${e.source || ""}` });
  for (const w of waveIndex().values()) out.push({ kind: "Oleada", title: w.series === "barometro" ? `Barómetro, ${w.label}` : w.label, sub: w.n ? `${w.n} entrevistas` : "", href: `#/oleadas`, text: `${w.label} ${w.id}` });
  for (const [title, href] of [["Portada", "#/"], ["Indicadores", "#/indicadores"], ["Qué está cambiando", "#/cambios"], ["Todas las preguntas", "#/explorador"], ["Qué se preguntó y cuándo", "#/cobertura"], ["Oleadas", "#/oleadas"], ["Método y fuentes", "#/metodo"]]) {
    out.push({ kind: "Sección", title, sub: "", href, text: title });
  }
  return out.map((e) => ({ ...e, folded: fold(e.text) }));
}

function score(e, words, match) {
  const m = match(e.folded);
  if (!m) return -1;
  let s = m;
  const t = fold(e.title);
  for (const w of words) s += t.includes(w) ? (t.startsWith(w) ? 3 : 1.5) : 0;
  return s + (e.kind === "Indicador" ? 1.5 : e.kind === "Sección" ? 1 : e.kind === "Pregunta repetida" ? 0.5 : 0);
}

export function openPalette() {
  if (!state.meta) return;
  if (!dialog) {
    let all = entries();
    const input = el("input", { type: "search", placeholder: "Busca un indicador, una pregunta, un líder, una oleada…", "aria-label": "Buscar", autocomplete: "off", role: "combobox", "aria-expanded": "true", "aria-controls": "palette-list" });
    const list = el("ul", { id: "palette-list", role: "listbox" });
    let items = [];
    let active = 0;
    const paint = () => {
      if (!items.length) { list.replaceChildren(el("li", { class: "empty", role: "option", "aria-disabled": "true", text: `Sin resultados para «${input.value}»` })); return; }
      list.replaceChildren(...items.map((e, k) => el("li", { role: "option", id: `pal-${k}`, "aria-selected": k === active ? "true" : "false" },
        el("a", { href: e.href, onclick: () => dialog.close() }, el("span", { class: "k", text: e.kind }), el("span", { class: "t", text: e.title }), e.sub ? el("span", { class: "s", text: e.sub }) : null))));
      input.setAttribute("aria-activedescendant", items.length ? `pal-${active}` : "");
      const cur = list.children[active];
      if (cur) cur.scrollIntoView({ block: "nearest" });
    };
    const update = () => {
      const words = fold(input.value).split(/\s+/).filter(Boolean);
      const match = makeMatcher(input.value);
      items = words.length && match ? all.map((e) => ({ e, s: score(e, words, match) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.e)
        : all.filter((e) => e.kind === "Indicador").slice(0, 12);
      active = 0;
      paint();
    };
    input.addEventListener("input", update);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") { ev.preventDefault(); active = Math.min(items.length - 1, active + 1); paint(); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); active = Math.max(0, active - 1); paint(); }
      else if (ev.key === "Enter" && items[active]) { ev.preventDefault(); location.hash = items[active].href; dialog.close(); }
    });
    dialog = el("dialog", { class: "palette", "aria-label": "Buscar en el panel" },
      el("div", { class: "palette-box" }, input, list, el("p", { class: "hint", text: "Flechas para moverte, Intro para abrir, Esc para cerrar." })));
    dialog.addEventListener("click", (ev) => { if (ev.target === dialog) dialog.close(); });
    document.body.append(dialog);
    dialog.update = update;
    dialog.input = input;
    // Every question, with its answers, once loaded.
    loadQuestions().then((qs) => { all = entries(qs); if (dialog.open && input.value) update(); });
  }
  dialog.input.value = "";
  dialog.update();
  dialog.showModal();
  dialog.input.focus();
}

export function setupPalette() {
  document.addEventListener("keydown", (ev) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if ((ev.key === "k" && (ev.metaKey || ev.ctrlKey)) || (ev.key === "/" && !typing)) {
      ev.preventDefault();
      openPalette();
    }
  });
}
