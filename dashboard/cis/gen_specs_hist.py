"""Takes the panel's CIS series back to 1979: the CIS's monthly barometers
since 1979 and its Andalusian studies since 1979 (Estatuto, regional
barometers, pre- and post-electoral studies of the Andalusian elections), read
on their Andalusian respondents. Uses the variables that export_hist.R found by
the CIS's standard labels, and maps each answer by its label, as gen_specs.py
does for the barometers since 2023.

Run from ~/mcp-servers/centra-mcp:
  python3 -I dashboard/cis/gen_specs_hist.py <export_hist.json> <studies list.json>
Adds the studies to dashboard/cis/estudios.json and their waves to the CIS
series of the specs, and the CIS waves of the breakdowns. Idempotent: it
replaces what it wrote before (studies older than the 2023 barometers).
"""
import json
import re
import sys
import unicodedata

H = json.load(open(sys.argv[1], encoding="utf-8"))
# A study with none of the variables comes as an empty list.
for _s in H.values():
    if not isinstance(_s.get("vars"), dict):
        _s["vars"] = {}
LIST = {s["code"]: s for s in json.load(open(sys.argv[2], encoding="utf-8"))}
SPECS = "dashboard/specs"
MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
FIRST_RECENT = 3413  # the barometers since July 2023 come from gen_specs.py
MIN_AND = 100  # fewer Andalusian respondents than this: left out


def fold(s):
    return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower().strip()


def label_map(values, rules, default=None):
    m = {}
    for lab, code in values.items():
        f = fold(lab)
        key = next((k for pat, k in rules if re.search(pat, f)), default)
        if key:
            m[str(code)] = key
    return m


ECO = [(r"^muy buena", "muy_buena"), (r"^buena", "buena"), (r"regular|ni buena ni mala", "ni_buena_ni_mala"), (r"^mala", "mala"), (r"^muy mala", "muy_mala"), (r"^n\.?s|no sabe", "ns"), (r"^n\.?c|no contesta", "nc")]
ECO_ESP = [(p, "regular" if k == "ni_buena_ni_mala" else k) for p, k in ECO]
# The problems, by the words of the CIS's codes (as in gen_specs.py, and the older wordings).
PROB = [
    (r"^n\.?s|^no sabe", "ns"), (r"^n\.?c|^no contesta", "nc"), (r"^ningun", "ninguno"), (r"^otras respuestas|^otros", "otros"),
    (r"covid|coronavirus|pandemia", "covid"),
    (r"\bparo\b|desempleo|calidad del empleo|reforma laboral|empleo", "paro"),
    (r"vivienda|desahucio|hipoteca", "vivienda"),
    (r"sanidad|salud", "sanidad"),
    (r"precios|inflacion|carestia|coste de la vida|tarifas", "precios"),
    (r"economi|bancos|modelo productivo|autonomos|agricultura|crisis", "economia"),
    (r"corrupcion|politicos|partidos|gobierno|politica|democracia|amnistia", "politica_politicos"),
    (r"inmigracion|refugiad", "inmigracion"),
    (r"educacion|ensenanza", "educacion"),
    (r"inseguridad|delincuencia|drogas|terrorismo|eta\b", "seguridad"),
    (r"desigualdad|pobreza|indole social|marginacion", "desigualdad_pobreza"),
    (r"pensiones|juventud|jubilacion|tercera edad", "politicas_sociales"),
    (r"impuestos|fraude fiscal", "impuestos"),
    (r"infraestructuras|transporte|carreteras", "infraestructuras"),
    (r"servicios publicos|justicia|funcionamiento de la administracion|recortes", "servicios_publicos"),
    (r"cataluna|nacionalismos|estatutos|financiacion|autonomias|territorial", "territorial"),
    (r"agua|sequia", "sequia_agua"),
    (r"medio ambiente|cambio climatico|catastrofes|incendios|contaminacion", "medio_ambiente"),
    (r"racismo|violencia de genero|violencia contra la mujer|mujer|crisis de valores|crispacion", "convivencia"),
    (r"despoblacion|espana vaciada|emigracion", "demografia"),
    (r"guerra|ucrania|otan", "guerra"),
]
# The parties of every period: AP and its coalitions are the PP's predecessors;
# the PCE is IU's; UCD, CDS and UPyD are the centre; the Partido Andalucista
# (PSA, PA) is not Adelante Andalucía.
PARTY = [
    (r"^n\.?s|no sabe|todavia no", "ns"), (r"^n\.?c|no contesta", "nc"),
    (r"en blanco|voto en blanco|^blanco", "blanco"), (r"nulo", "nulo"),
    (r"no votaria|no iria|no votare|abstencion|no voto", "no_votaria"),
    (r"adelante andalucia|adelante", "aa"),
    (r"se acabo la fiesta|salf", "salf"),
    (r"\bpsoe\b|socialista obrero|\bpsa?-psoe\b", "psoe"),
    (r"\bpsa\b|\bpa\b|partido andalucista|andalucista", "pa"),
    (r"\bucd\b|union de centro", "ucd"), (r"\bcds\b|centro democratico y social", "cds"), (r"upyd|union progreso", "upyd"),
    (r"\bvox\b", "vox"), (r"ciudadanos|\bcs\b|c's", "cs"),
    (r"\bpp\b|partido popular|\bap\b|alianza popular|coalicion popular|\bcp\b|\bpdp\b", "pp"),
    (r"podemos", "podemos"), (r"sumar", "sumar"), (r"por andalucia", "por_andalucia"),
    (r"\biu\b|izquierda unida|\bpce\b|partido comunista|iulv|\biu-ca\b", "iu"),
]
RELIG = [(r"no practicante|no muy practicante|poco practicante", "catolico_no_practicante"), (r"practicante", "catolico_practicante"),
         (r"otras? religion|creyente de otra", "otra_religion"), (r"agnostic", "agnostico"), (r"indiferente|no creyente", "indiferente"), (r"\bate", "ateo"), (r"^n\.?c", "nc")]
CLASE = [(r"alta|media-alta|media alta", "alta_media_alta"), (r"media-media|media media|^clase media$|media \(sin", "media_media"), (r"media-baja|media baja", "media_baja"),
         (r"trabajador|obrer|proletari", "trabajadora"), (r"baja|pobre", "baja"), (r"^n\.?s", "ns"), (r"^n\.?c", "nc")]
SEXO = [(r"hombre|varon", "hombre"), (r"mujer", "mujer")]
ESTUDIOS = [(r"sin estudios|analfabet|no sabe leer|primaria|primarios|egb|elemental|menos de 5", "basicos"),
            (r"bachiller|bup|cou|fp|formacion profesional|secundaria|eso\b|medios", "medios"),
            (r"universit|superior|licenciad|diplomad|doctor|grado|master", "superiores"), (r"^n\.?c", "nc")]
PROV = {"4": "almeria", "11": "cadiz", "14": "cordoba", "18": "granada", "21": "huelva", "23": "jaen", "29": "malaga", "41": "sevilla"}
IDEO = {**{str(k): "izquierda" for k in range(1, 5)}, "5": "centro", "6": "centro", **{str(k): "derecha" for k in range(7, 11)}, "98": "ns", "99": "nc"}
NOTE_B = "Barómetro del CIS: sus entrevistados de Andalucía."
NOTE_A = "Estudio andaluz del CIS: toda su muestra es de Andalucía."


def fix_year(x):
    # A year kept in two digits in the file ("0020-09-01" is 2020-09-01).
    y = int(x[:4])
    if y < 100:
        y += 2000 if y < 50 else 1900
    return f"{y:04d}{x[4:]}"


def wave_label(code, s):
    d = s.get("dates") or [LIST[code]["date"], LIST[code]["date"]]
    d = [fix_year(x) for x in d]
    # Interview dates far from the catalogue's are a misread: the catalogue's.
    from datetime import date
    cat = LIST[code]["date"]
    if cat and abs((date.fromisoformat(d[0]) - date.fromisoformat(cat)).days) > 90:
        d = [cat, cat]
    y, m, dd = int(d[0][:4]), int(d[0][5:7]), int(d[0][8:10])
    if dd >= 28:
        m += 1
        if m == 13:
            m, y = 1, y + 1
    return f"{MONTHS[m - 1]} {y}", d[0], d[1]


# ------------------------------------------------------------------ the studies
est = json.load(open("dashboard/cis/estudios.json", encoding="utf-8"))
recent = [s for s in est["studies"] if int(s["code"]) >= FIRST_RECENT]
hist = []
for code, s in H.items():
    if code not in LIST or int(code) >= FIRST_RECENT or s.get("n_andalucia", 0) < MIN_AND:
        continue
    label, start, end = wave_label(code, s)
    # The weight the estimates use (cis_sample in R/cis.R): the file's PESOCCAA,
    # else its PESO; null when the file has neither and the study goes unweighted.
    weight = s.get("weight") if isinstance(s.get("weight"), str) and s.get("weight") else None
    e = {"code": code, "id": f"cis-{code}", "label": label, "start": start, "end": end, "n": s["n_andalucia"], "weight": weight}
    if LIST[code]["kind"] == "andalucia":
        e["title"] = LIST[code]["title"]
    hist.append(e)
hist.sort(key=lambda x: x["start"])
est["studies"] = hist + recent
est["note"] = ("Estudios del CIS con microdatos en el ordenador de quien construye el panel: sus entrevistados de Andalucía (CCAA = 1, o las provincias andaluzas en los ficheros sin comunidad). "
               "weight es el peso que trae el fichero y que usan las estimaciones: la ponderación autonómica (PESOCCAA) o, si no la tiene, el peso general (PESO); null, sin ponderar. "
               "Los barómetros desde julio de 2023 (los de gen_specs.py) no lo llevan: todos traen PESOCCAA.")
json.dump(est, open("dashboard/cis/estudios.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
ids = {e["id"]: e for e in hist}
print(f"{len(hist)} historical CIS studies with at least {MIN_AND} Andalusian respondents")


def waves_for(target, build):
    out = []
    for e in hist:
        v = H[e["code"]]["vars"].get(target)
        if not v:
            continue
        # In the Andalusian studies "primer problema" may be Andalusia's: Spain's only if the label says so.
        if target == "problema" and "title" in e and "espana" not in fold(v["label"]):
            continue
        w = build(v)
        if not w:
            continue
        w.update({"study": e["id"], "variable": v["variable"], "weight": H[e["code"]].get("weight"),
                  "note": NOTE_A if "title" in e else NOTE_B})
        out.append(w)
    return out


def mapped(rules, need=3, default=None):
    def build(v):
        m = label_map(v["values"], rules, default)
        # Without a catch-all, every answer must have its key: one left out
        # shrinks the base and inflates the rest ("Católico" without its
        # practice, in the 2000s, would make atheists look many).
        if default is None:
            left = [lab for lab, code in v["values"].items() if str(code) not in m and not re.search(r"^n\.?[sc]\b|no sabe|no contesta|no procede", fold(lab))]
            if left:
                return None
        return {"map": m} if len(set(m.values()) - {"ns", "nc"}) >= need else None
    return build


def ideology(v):
    """A 1-10 scale with the left at 1: by "(1-10)" in its label or by its
    codes 1 and 10 (its ends labelled left and right, or the points unlabelled);
    never a 7-point or 0-10 scale, nor one with the right at 1."""
    lab = {str(c): fold(k) for k, c in v["values"].items()}
    nsnc = [int(c) for c, k in lab.items() if re.match(r"^n\.?[sc]", k)]
    if "0" in lab or re.search(r"derecha", lab.get("1", "")) or re.search(r"izquierda", lab.get("10", "")):
        return None
    points = [c for c, k in lab.items() if int(c) not in nsnc]
    ok = "(1-10)" in v["label"] or ("10" in lab and "1" in lab and not any(int(c) in range(2, 8) and re.search(r"derecha|izquierda|centro", k) for c, k in lab.items()))
    if not ok or any(int(c) > 10 for c in points):
        return None
    return {"valid": [1, 10], "exclude": nsnc or [98, 99]}


SERIES = {
    ("ideologia", "ideologia_media"): ("ideologia", ideology),
    ("economia", "economia_personal_actual"): ("eco_personal", mapped(ECO)),
    ("economia", "cis_economia_espana"): ("eco_espana", mapped(ECO_ESP)),
    ("problemas", "problema_espana"): ("problema", mapped(PROB, need=4, default="otros")),
    ("problemas", "problema_personal"): ("problema_personal", mapped(PROB, need=4, default="otros")),
    ("partidos_intencion", "cis_intencion_generales"): ("voto_generales", mapped(PARTY, need=2, default="otros")),
    ("partidos_intencion", "intencion_voto"): ("voto_andaluzas", mapped(PARTY, need=2, default="otros")),
    ("ideologia", "cis_religion"): ("religion", mapped(RELIG, need=3)),
    ("economia", "cis_clase_subjetiva"): ("clase", mapped(CLASE, need=3)),
}
NEW_CATS = {"ucd": "UCD", "cds": "CDS", "upyd": "UPyD", "pa": "Partido Andalucista (PSA, PA)", "iu": "IU (PCE hasta 1986)", "cs": "Ciudadanos"}

# Waves miscoded in the file for one indicator: PSOE 0,4 % and no PP in
# November 1981; "otros" 53,8 % and no PSOE or UCD in April 1981.
EXCLUDE = {"intencion_voto": ("cis-1294",), "cis_intencion_generales": ("cis-1279",)}
TELEFONO = ("El CIS pasa de la entrevista en persona a la telefónica en abril de 2020: la respuesta intermedia "
            "(«regular», «ni buena ni mala») cae de cerca del 40 % a poco más del 10 % y el saldo salta. No se compara "
            "a través de este cambio; la diferencia con el resto de España, medida en la misma encuesta, sí.")
CIS_BREAKS = {
    "economia_personal_actual": [{"study": ">=2020-04-01", "note": TELEFONO, "affects": ["*"]}],
    "cis_economia_espana": [{"study": ">=2020-04-01", "note": TELEFONO, "affects": ["*"]}],
    "cis_religion": [{"study": "cis-3247", "affects": ["indiferente", "ateo", "agnostico"],
                      "note": "Desde mayo de 2019 el CIS separa «agnóstico» y «ateo» de «indiferente, no creyente»; antes, todo no creyente iba en esta última."}],
}
est_dates = {e["id"]: e.get("start", "") for e in json.load(open("dashboard/cis/estudios.json", encoding="utf-8"))["studies"]}

for (fam, ind_id), (target, build) in SERIES.items():
    spec = json.load(open(f"{SPECS}/{fam}.json", encoding="utf-8"))
    ind = next(i for i in spec["indicators"] if i["id"] == ind_id)
    ws = waves_for(target, build)
    # The CIS series: "cis" beside the Barómetro's, or the only one of a CIS indicator.
    se = next((s for s in ind["series"] if s["key"] == "cis"), None) or (ind["series"][0] if ind.get("source") == "cis" else None)
    if se is None:
        se = {"key": "cis", "label": "CIS (andaluces del barómetro del CIS)", "source": "cis", "waves": []}
        ind["series"].append(se)
    se["waves"] = [w for w in se["waves"] if not (w["study"].startswith("cis-") and int(w["study"][4:]) < FIRST_RECENT)]
    se["waves"] = ws + se["waves"]
    # Waves whose file codes the question otherwise (checked by hand): out.
    se["waves"] = [w for w in se["waves"] if w["study"] not in EXCLUDE.get(ind_id, ())]
    # Breaks of the CIS series, written here so that a new run keeps them.
    ind["breaks"] = [b for b in (ind.get("breaks") or []) if b.get("auto") != "cis_hist"]
    for b in CIS_BREAKS.get(ind_id, []):
        study = b["study"]
        if study.startswith(">="):
            dates = sorted((est_dates.get(w["study"], ""), w["study"]) for w in se["waves"])
            study = next((sid for d, sid in dates if d >= study[2:]), None)
        if study:
            ind["breaks"].append({"study": study, "note": b["note"], "affects": b["affects"], "auto": "cis_hist"})
    # The parties of earlier periods.
    if target.startswith("voto"):
        have = {c["key"] for c in ind["categories"]}
        used = {k for w in ws for k in w["map"].values()}
        for k, lab in NEW_CATS.items():
            if k in used and k not in have:
                pos = next((i for i, c in enumerate(ind["categories"]) if c["key"] in ("otros", "blanco", "nulo")), len(ind["categories"]))
                ind["categories"].insert(pos, {"key": k, "label": lab})
        for b in ind.get("bands") or []:
            if b["key"] == "derecha":
                b["keys"] = sorted(set(b["keys"]) | ({"cs"} & used))
            if b["key"] == "izquierda":
                b["keys"] = sorted(set(b["keys"]) | ({"iu"} & used))
            if b["key"] == "andalucistas":
                b["keys"] = sorted(set(b["keys"]) | ({"pa"} & used))
                b["label"] = "Andalucistas (PA, Adelante Andalucía)" if "pa" in used else b["label"]
        if ind.get("bands") is not None and {"ucd", "cds", "upyd"} & used and not any(b["key"] == "centro" for b in ind["bands"]):
            ind["bands"].append({"key": "centro", "label": "Centro (UCD, CDS, UPyD)", "keys": sorted({"ucd", "cds", "upyd"} & used)})
    json.dump(spec, open(f"{SPECS}/{fam}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"{ind_id}: {len(ws)} historical CIS waves")

# ------------------------------------------------------------- the breakdowns
des = json.load(open(f"{SPECS}/desgloses.json", encoding="utf-8"))
GROUPS = {"desg_sexo": ("sexo", lambda v: label_map(v["values"], SEXO)), "desg_estudios": ("estudios", lambda v: label_map(v["values"], ESTUDIOS)),
          "desg_ideologia": ("ideologia", lambda v: IDEO), "desg_provincia": ("prov", None), "desg_edad": ("edad", None)}
for ind in des["indicators"]:
    if ind["id"] not in GROUPS:
        continue
    target, fn = GROUPS[ind["id"]]
    keep = [w for w in ind["series"][0]["waves"] if not (w["study"].startswith("cis-") and int(w["study"][4:]) < FIRST_RECENT)]
    add = []
    for e in hist:
        vs = H[e["code"]]["vars"]
        if target == "prov":
            add.append({"study": e["id"], "variable": "PROV", "map": PROV})
        elif target == "edad" and "edad" in vs:
            add.append({"study": e["id"], "variable": vs["edad"]["variable"], "map": {str(a): ("18_29" if a <= 29 else "30_44" if a <= 44 else "45_64" if a <= 64 else "65_mas") for a in range(16, 99)}})
        elif target in vs and fn:
            m = fn(vs[target])
            if m:
                add.append({"study": e["id"], "variable": vs[target]["variable"], "map": m})
    for w in add:
        w.update({"weight": H[w["study"][4:]].get("weight"), "note": NOTE_B})
    ind["series"][0]["waves"] = keep + add
    print(f"{ind['id']}: {len(add)} historical CIS waves")
json.dump(des, open(f"{SPECS}/desgloses.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
