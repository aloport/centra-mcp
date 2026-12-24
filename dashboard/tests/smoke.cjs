// Smoke test of the built dashboard, run before publishing it.
// Usage: node dashboard/tests/smoke.cjs http://127.0.0.1:8799/
// Needs puppeteer-core and Chrome (CHROME_PATH, or the default paths below).
// Visits every view and every indicator, and fails on a console error, a
// failed request, a chart path with NaN in it, an empty panel or a data
// contract that does not hold.
const puppeteer = require("puppeteer-core");
const fs = require("fs");

const base = process.argv[2] || "http://127.0.0.1:8799/";
const chrome = process.env.CHROME_PATH || ["/usr/bin/google-chrome", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => fs.existsSync(p));

(async () => {
  const problems = [];
  const browser = await puppeteer.launch({ executablePath: chrome, headless: "new", args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  let route = "";
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${route}: console error: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`${route}: page error: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${route}: HTTP ${r.status()} ${r.url()}`); });

  await page.goto(base, { waitUntil: "networkidle0" });
  const meta = await page.evaluate(async () => (await fetch("data/meta.json")).json());
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const indicators = arr(meta.indicators).filter((i) => arr(i.waves).length);
  const bar = arr(meta.waves).filter((w) => w.series === "barometro");
  if (bar.length < 25) problems.push(`contract: only ${bar.length} Barómetro waves`);
  if (indicators.length < 40) problems.push(`contract: only ${indicators.length} indicators with data`);
  if (!meta.checks || meta.checks.n < 3000) problems.push(`contract: ${meta.checks ? meta.checks.n : 0} checks`);
  if (meta.checks && meta.checks.reproducida / Math.max(1, meta.checks.reproducida + meta.checks.documentada + meta.checks.difiere) < 0.95) problems.push("contract: fewer than 95% of the published figures reproduced");
  if (arr(meta.explorer).length < 100) problems.push(`contract: only ${arr(meta.explorer).length} explorer questions`);
  if (!meta.noise || !meta.noise.hist || arr(meta.noise.hist.counts).length !== 40) problems.push("contract: the noise histogram is missing");
  const prov = await page.evaluate(async () => (await fetch("data/provincias.json")).json()).catch(() => null);
  if (!prov || arr(prov.items).length < 5) problems.push("contract: fewer than 5 province contrasts");
  const perf = await page.evaluate(async () => (await fetch("data/perfiles.json")).json()).catch(() => null);
  if (!perf || arr(perf.dims).length !== 3 || !perf.perfil || arr(perf.perfil.items).length < 30) problems.push("contract: the profiles are missing");
  const zon = await page.evaluate(async () => (await fetch("data/zonas.json")).json()).catch(() => null);
  if (!zon || arr(zon.items).length < 3) problems.push("contract: fewer than 3 town-size contrasts");
  if (indicators.filter((i) => i.form).length < 30) problems.push("contract: indicators without a form");
  // Every question of every study, for the search and the explorer.
  const preguntas = await page.evaluate(async () => { const r = await fetch("data/preguntas.json"); return r.ok ? r.json() : null; }).catch(() => null);
  if (!preguntas || preguntas.length < 2000) problems.push(`contract: only ${preguntas ? preguntas.length : 0} questions in the search index`);
  if (preguntas && !preguntas.some((e) => /vegetariano/i.test(e.answers || ""))) problems.push("contract: the search index has no answer labels");
  // Qué piensa: items, the rest of Spain beside the CIS's, the front page's needles.
  const pz = await page.evaluate(async () => { const r = await fetch("data/piensa.json"); return r.ok ? r.json() : null; }).catch(() => null);
  if (!pz || Object.keys(pz.items || {}).length < 1000) problems.push(`contract: piensa.json has ${pz ? Object.keys(pz.items || {}).length : 0} items (expected 1000 or more)`);
  else {
    const withResto = Object.values(pz.items).filter((it) => Object.values(it.k || {}).some((k) => k.cis)).length;
    if (withResto < 50) problems.push(`contract: only ${withResto} items of piensa.json are set against the rest of Spain`);
    const bad = Object.entries(pz.items).filter(([, it]) => it.top && !it.multiple && it.kind !== "multiple" && it.top.reduce((a, k) => a + ((it.k[k] || {}).now || [0])[0], 0) > 101);
    if (bad.length) problems.push(`contract: ${bad.length} items whose three answers add to more than 100 (${bad[0][0]})`);
    const claims = ((pz.lecturas || {}).temas || []).flatMap((t) => t.claims || []);
    if (claims.length && claims.filter((c) => c.ok).length < claims.length * 0.6) problems.push(`contract: only ${claims.filter((c) => c.ok).length} of ${claims.length} readings still hold`);
  }
  const pp = await page.evaluate(async () => { const r = await fetch("data/piensa_portada.json"); return r.ok ? r.json() : null; }).catch(() => null);
  if (!pp || (pp.agujas || []).length < 6) problems.push(`contract: the front page has ${pp ? (pp.agujas || []).length : 0} needles (expected 6 or more)`);
  const onePerSeries = preguntas ? ["barometro", "cis", "identidad", "electorales", "tendencias", "otros"].map((sr) => preguntas.find((e) => e.series === sr && e.waves.length === 1)).concat(preguntas.filter((e) => e.series === "cis" && e.waves.length >= 20).slice(0, 2)).filter(Boolean) : [];

  const routes = ["#/", "#/indicadores", "#/explorador", "#/cobertura", "#/oleadas", "#/metodo", "#/no-existe", "#/indicadores/no_existe",
    ...indicators.map((i) => `#/indicadores/${i.id}`),
    ...indicators.slice(0, 12).map((i) => `#/indicadores/${i.id}?vista=mapa`),
    ...indicators.slice(0, 8).map((i) => `#/indicadores/${i.id}?desglose=desg_provincia`),
    "#/indicadores/valoracion_lideres?vista=conocer", "#/indicadores/valoracion_lideres?medida=know",
    "#/indicadores/valoracion_lideres?desglose=desg_sexo&medida=know",
    ...indicators.filter((i) => i.saldo).slice(0, 6).map((i) => `#/indicadores/${i.id}?medida=saldo`),
    ...indicators.filter((i) => i.saldo).slice(0, 3).map((i) => `#/indicadores/${i.id}?medida=saldo&vista=mapa`),
    ...indicators.filter((i) => i.saldo).slice(0, 3).map((i) => `#/indicadores/${i.id}?medida=saldo&desglose=desg_provincia`),
    "#/indicadores/medios_informacion?medida=menciones", "#/indicadores/intencion_voto?vista=paneles",
    "#/indicadores/intencion_voto?desglose=desg_edad", "#/indicadores/ideologia_media?desglose=desg_ideologia",
    "#/temas", "#/temas/partidos", "#/temas/lideres", "#/temas/identidad", "#/territorio", "#/perfiles?vive=ciudad&ideologia=izquierda", "#/perfiles?edad=18_44&comparar=1&edad2=65_mas&ideologia2=derecha", "#/oleadas", "#/indicadores/problema_andalucia?vista=mapa", "#/territorio/jaen", "#/territorio/almeria",
    "#/perfiles", "#/perfiles?todos=1", "#/perfiles?edad=65_mas", "#/perfiles?edad=18_44&sexo=mujer&estudios=uni", "#/perfiles?sexo=hombre&estudios=no_uni",
    "#/territorio?ver=zonas", "#/territorio?ver=zonas&z=2", "#/territorio?ver=zonas&z=5",
    "#/indicadores/ideologia_media", "#/indicadores/economia_personal_actual?forma=saldo", "#/indicadores/economia_personal_actual?serie=cis",
    "#/indicadores/problema_espana?serie=cis", "#/indicadores/intencion_voto?serie=cis", "#/indicadores/cis_lideres_nacionales",
    "#/indicadores/cis_confianza_lideres", "#/indicadores/cis_economia_espana", "#/indicadores/cis_intencion_generales",
    "#/indicadores/sentimiento_pertenencia?desglose=desg_edad", "#/indicadores/orgullo_andaluz?desglose=desg_sexo", "#/indicadores/bandera_evoca?desglose=desg_partido",
    "#/cambios", "#/cambios?plazo=largo", "#/cambios?plazo=corto", "#/piensa",
    ...indicators.filter((i) => i.form && ["intensidad", "valorada", "bipolar", "escala_numerica"].includes(i.form.type)).slice(0, 12).map((i) => `#/indicadores/${i.id}?forma=respuestas`),
    "#/indicadores/religiosidad?desglose=desg_edad", "#/indicadores/gestion_moreno?forma=saldo&vista=mapa",
    // Joint index of two sources, the source picker, and the views of one question.
    "#/indicadores/problema_espana", "#/indicadores/problema_personal?serie=main", "#/indicadores/intencion_voto", "#/indicadores/ideologia_media?vista=paneles",
    "#/indicadores/ideologia_grupos", "#/indicadores/ideologia_escala", "#/indicadores/religiosidad", "#/indicadores/religiosidad?forma=reparto",
    "#/indicadores/identificacion_ideologica", "#/indicadores/problema_espana?desglose=desg_edad",
    ...arr(meta.explorer).slice(0, 10).map((e) => `#/explorador/${e.id}`),
    ...onePerSeries.map((e) => `#/explorador/${e.id}`)];
  for (const r of routes) {
    route = r;
    await page.goto(`${base}${r}`, { waitUntil: "networkidle0" });
    // Same-document navigations return at once: wait for the page's own signal
    // that this route has finished rendering.
    await page.waitForFunction((h) => document.body.dataset.rendered === (h || "#/"), { timeout: 20000 }, r.replace(/^#?/, "#")).catch(() => problems.push(`${r}: did not finish rendering in 20 s`));
    await new Promise((res) => setTimeout(res, 150));
    const check = await page.evaluate(() => {
      const nan = [...document.querySelectorAll("svg path, svg line, svg circle, svg rect")].filter((n) => /NaN/.test(n.getAttribute("d") || "") || ["cx", "cy", "x1", "x2", "y1", "y2", "x", "y", "width", "height"].some((a) => /NaN/.test(n.getAttribute(a) || ""))).length;
      const view = [...document.querySelectorAll(".view")].find((v) => !v.hidden);
      const text = view ? view.innerText.trim().length : 0;
      const err = document.querySelector(".error[role=alert]");
      return { nan, text, err: err ? err.textContent : null };
    });
    if (check.nan) problems.push(`${r}: ${check.nan} SVG elements with NaN`);
    if (check.text < 80) problems.push(`${r}: the view is (nearly) empty`);
    if (check.err && !/no_existe/.test(r)) problems.push(`${r}: ${check.err}`);
    // Where the two sources ask the same question, the joint index leads.
    if (/^#\/indicadores\/(ideologia_media|economia_personal_actual|problema_espana)$/.test(r) && !(await page.$(".chart .series.joint"))) problems.push(`${r}: no joint index line`);
  }
  await browser.close();
  console.log(`smoke test: ${routes.length} routes, ${problems.length} problems`);
  for (const p of problems) console.log(`  ${p}`);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
