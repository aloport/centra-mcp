// Little figures for the profiles: one body, with a dress for women, glasses
// for 45 to 64, a cane for 65 or more and a mortarboard for university
// graduates. They combine, so every profile has its own figure. Chrome, not
// data: the labels always say what each figure is.
const NS = "http://www.w3.org/2000/svg";

function node(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

export function figure({ age = null, sex = null, uni = null, size = 40, colour = "currentColor", title = "" } = {}) {
  // size is the height in pixels; the figure is 40 x 70 units.
  const svg = node("svg", { viewBox: "0 0 40 70", width: Math.round(size * 40 / 70), height: size, class: "picto" });
  if (!title) svg.setAttribute("aria-hidden", "true"); else svg.setAttribute("role", "img");
  if (title) svg.append(Object.assign(node("title", {}), { textContent: title }));
  const g = node("g", { fill: colour });
  svg.append(g);
  // Arms, legs and body.
  g.append(node("rect", { x: 8.5, y: 26, width: 4, height: 17, rx: 2 }), node("rect", { x: 27.5, y: 26, width: 4, height: 17, rx: 2 }));
  if (sex === "mujer") {
    g.append(node("rect", { x: 15.6, y: 45, width: 3.6, height: 21, rx: 1.8 }), node("rect", { x: 20.8, y: 45, width: 3.6, height: 21, rx: 1.8 }));
    g.append(node("path", { d: "M15.5 25h9q2.2 0 2.8 2.2l4.6 19.3h-23.8l4.6-19.3q.6-2.2 2.8-2.2z" }));
  } else {
    g.append(node("rect", { x: 14.2, y: 43, width: 5.2, height: 23, rx: 2.6 }), node("rect", { x: 20.6, y: 43, width: 5.2, height: 23, rx: 2.6 }));
    g.append(node("rect", { x: 13, y: 25, width: 14, height: 20.5, rx: 4 }));
  }
  g.append(node("circle", { cx: 20, cy: 17, r: 6.2 }));
  if (age === "45_64") {
    const s = { fill: "none", stroke: "var(--surface, #fff)", "stroke-width": 1.15 };
    svg.append(node("circle", { cx: 17.5, cy: 17.2, r: 2.1, ...s }), node("circle", { cx: 22.5, cy: 17.2, r: 2.1, ...s }), node("path", { d: "M19.6 17h.8", ...s }));
  }
  if (age === "65_mas") {
    svg.append(node("path", { d: "M30.2 42.5q0-3.4 3-3.4q2.4 0 2.4 2.4v25", fill: "none", stroke: colour, "stroke-width": 2.3, "stroke-linecap": "round" }));
  }
  if (uni === "uni") {
    g.append(node("path", { d: "M8.5 9.2L20 4l11.5 5.2L20 14.4z" }), node("path", { d: "M14 11.5v3.2q6 2.8 12 0v-3.2l-6 2.7z" }));
    svg.append(node("path", { d: "M30.2 9.6v6.2", fill: "none", stroke: colour, "stroke-width": 1.2, "stroke-linecap": "round" }), node("circle", { cx: 30.2, cy: 16.4, r: 1.2, fill: colour }));
  }
  return svg;
}

export const AGE = { "18_44": "18 a 44 años", "45_64": "45 a 64 años", "65_mas": "65 años o más" };
export const SEX = { mujer: "Mujeres", hombre: "Hombres" };
export const EDU = { uni: "Universitarios", no_uni: "Sin estudios universitarios" };

// "Mujeres de 18 a 44 años con estudios universitarios".
export function profileName({ age, sex, uni }) {
  const who = sex === "mujer" ? "Mujeres" : sex === "hombre" ? "Hombres" : "Andaluces";
  const ageText = age ? ` de ${AGE[age]}` : "";
  const edu = uni === "uni" ? " con estudios universitarios" : uni === "no_uni" ? " sin estudios universitarios" : "";
  return `${who}${ageText}${edu}`;
}

// Zones: a house for towns, a block for middle-sized towns, towers for big cities.
export const SIZE = { pueblo: "Pueblos", media: "Ciudades medias", grande: "Grandes ciudades" };
export const SIZE_LONG = { pueblo: "Pueblos de menos de 20.000 habitantes", media: "Ciudades de 20.000 a 100.000 habitantes", grande: "Ciudades de más de 100.000 habitantes" };
export function place(kind, { size = 28, colour = "currentColor" } = {}) {
  const svg = node("svg", { viewBox: "0 0 40 40", width: size, height: size, class: "picto place", "aria-hidden": "true" });
  const g = node("g", { fill: colour });
  svg.append(g);
  const hole = (x, y, w, h) => node("rect", { x, y, width: w, height: h, fill: "var(--surface, #fff)" });
  if (kind === "pueblo") {
    g.append(node("path", { d: "M6 21.5L20 9l14 12.5V35H6z" }));
    svg.append(hole(17.2, 26, 5.6, 9), hole(9.5, 24, 4.5, 4.5), hole(26, 24, 4.5, 4.5));
  } else if (kind === "media") {
    g.append(node("rect", { x: 9, y: 11, width: 22, height: 24, rx: 1.5 }));
    for (const y of [15, 21, 27]) for (const x of [12.5, 18, 23.5]) svg.append(hole(x, y, 4, 3.5));
  } else {
    g.append(node("rect", { x: 4, y: 17, width: 10, height: 18, rx: 1 }), node("rect", { x: 15, y: 5, width: 10, height: 30, rx: 1 }), node("rect", { x: 26, y: 12, width: 10, height: 23, rx: 1 }));
    for (const y of [9, 14, 19, 24]) svg.append(hole(17.5, y, 2, 2.5), hole(21, y, 2, 2.5));
    for (const y of [21, 26]) svg.append(hole(6.5, y, 2, 2.5), hole(10, y, 2, 2.5));
    for (const y of [16, 21, 26]) svg.append(hole(28.5, y, 2, 2.5), hole(32, y, 2, 2.5));
  }
  return svg;
}
