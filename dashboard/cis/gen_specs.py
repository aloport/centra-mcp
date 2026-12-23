"""Adds the CIS barometers (Andalusian subsample) to the dashboard specs.

Run from ~/mcp-servers/centra-mcp: python3 -I gen_specs.py <labels.json>
Writes dashboard/cis/estudios.json and edits dashboard/specs/*.json in place.
Idempotent: removes earlier CIS series and indicators before adding them.
"""
import json, re, sys, unicodedata, os

L = json.load(open(sys.argv[1], encoding="utf-8"))
SPECS = "dashboard/specs"
MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


def fold(s):
    return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()


def fix_date(d):
    y, m, dd = d.split("-")
    y = int(y)
    if y < 100:
        y += 2000
    return f"{y:04d}-{m}-{dd}"


# ------------------------------------------------------------------ the studies
studies = []
for code in sorted(L, key=int):
    v = L[code]
    start, end = fix_date(v["start"]), fix_date(v["end"])
    y, m = int(start[:4]), int(start[5:7])
    # A barometer whose fieldwork starts on the last days of a month is that of the next one.
    if int(start[8:10]) >= 28:
        m += 1
        if m == 13:
            m, y = 1, y + 1
    studies.append({"code": code, "id": f"cis-{code}", "label": f"{MONTHS[m - 1]} {y}", "start": start, "end": end, "n": v["n_andalucia"]})
os.makedirs("dashboard/cis", exist_ok=True)
json.dump({"note": "Barómetros del CIS con microdatos en el ordenador de quien construye el panel; submuestra de Andalucía (CCAA = 1), peso PESOCCAA.",
           "studies": studies}, open("dashboard/cis/estudios.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def values(code, var):
    x = L[code]["vars"].get(var)
    return {} if not x else {lab: c for lab, c in x["values"].items()}


def label_map(var, rules, default=None):
    """{study: map code -> key} by the labels of each study."""
    out = {}
    for code in L:
        m = {}
        for lab, c in values(code, var).items():
            f = fold(lab)
            key = None
            for pat, k in rules:
                if re.search(pat, f):
                    key = k
                    break
            if key is None:
                key = default
            if key:
                m[c] = key
        if m:
            out[code] = m
    return out


ECO = [(r"^muy buena", "muy_buena"), (r"^buena", "buena"), (r"regular", "ni_buena_ni_mala"), (r"^mala", "mala"), (r"^muy mala", "muy_mala"), (r"^n\.s", "ns"), (r"^n\.c", "nc")]
ECO_ESP = [(p, "regular" if k == "ni_buena_ni_mala" else k) for p, k in ECO]
PROB = [
    (r"^n\.s|^no sabe", "ns"), (r"^n\.c|^no contesta", "nc"), (r"^ningun", "ninguno"), (r"^otras respuestas", "otros"),
    (r"covid|coronavirus|enclaustrad|avituallamiento|mascarilla|vacunacion|limitaciones en las relaciones|falta de movilidad|cambios de habitos|derivados de la pandemia", "covid"),
    (r"\bparo\b|calidad del empleo|reforma laboral", "paro"),
    (r"vivienda|desahucio|hipoteca", "vivienda"),
    (r"sanidad|salud propia|sobre su salud", "sanidad"),
    (r"tarifas energeticas|precios|inflacion", "precios"),
    (r"crisis economica|indole economica|los bancos|modelo productivo|autonomos|agricultura|materias primas", "economia"),
    (r"corrupcion|comportamiento de los/as politicos|gobierno y partidos|lo que hacen los partidos|problemas politicos|falta de acuerdos|confianza en los/las politicos|extremismos|funcionamiento de la democracia|amnistia|gobierno, partidos o politicos/as de la c|gestion del gobierno autonomico", "politica_politicos"),
    (r"inmigracion|refugiad", "inmigracion"),
    (r"educacion", "educacion"),
    (r"inseguridad ciudadana|drogas|terrorismo|excarcelaciones|ciberseguridad", "seguridad"),
    (r"desigualdad|indole social|pobreza", "desigualdad_pobreza"),
    (r"pensiones|juventud", "politicas_sociales"),
    (r"impuestos|fraude fiscal", "impuestos"),
    (r"infraestructuras", "infraestructuras"),
    (r"servicios publicos|administracion de justicia|recortes", "servicios_publicos"),
    (r"cataluna|nacionalismos|estatutos|financiacion|relacion del gobierno central|desequilibrios administrativos|abandono institucional", "territorial"),
    (r"agua|sequia", "sequia_agua"),
    (r"medio ambiente|cambio climatico|catastrofes|incendios", "medio_ambiente"),
    (r"racismo|violencia de genero|relacionados con la mujer|crisis de valores|conciencia ciudadana|crispacion|odio", "convivencia"),
    (r"despoblacion|espana vaciada|emigracion", "demografia"),
    (r"guerra|ucrania", "guerra"),
]

W = {
    "ECOPER": "Cambiando de tema, ¿cómo calificaría Ud. su situación económica personal en la actualidad: muy buena, buena, mala o muy mala?",
    "ECOESP": "Refiriéndonos a la situación económica general de España actualmente, ¿cómo la calificaría Ud.: muy buena, buena, mala o muy mala?",
    "PESPANNA1": "¿Cuál es, a su juicio, el principal problema que existe actualmente en España? ¿Y el segundo? ¿Y el tercero? (RESPUESTA ESPONTÁNEA). (MULTIRRESPUESTA). Se cuenta la primera respuesta.",
    "PPERSONAL1": "¿Y cuál es el problema que a Ud., personalmente, le afecta más? ¿Y el segundo? ¿Y el tercero? (RESPUESTA ESPONTÁNEA). (MULTIRRESPUESTA). Se cuenta la primera respuesta.",
    "PREFPTE": "De los/as principales líderes políticos/as, ¿quién preferiría que fuese el/la presidente/a del Gobierno en estos momentos? (RESPUESTA ESPONTÁNEA).",
    "INTENCIONG": "Y en unas próximas elecciones al Parlamento español, ¿a qué partido votaría Ud.? (RESPUESTA ESPONTÁNEA).",
    "INTENCIONA": "Y en unas próximas elecciones a su comunidad autónoma, ¿a qué partido votaría Ud.? (RESPUESTA ESPONTÁNEA).",
    "LIDERES": "A continuación, voy a mencionarle los nombres de algunos/as líderes políticos/as y nos gustaría que nos dijera si los/las conoce. […] Por otra parte, ¿qué valoración le merece cada uno/a de ellos/as? Puntúelos/as de 1 a 10, sabiendo que el 1 significa que lo/a valora 'muy mal' y el 10 que lo/a valora 'muy bien'.",
    "CONFIANZAPTE": "El presidente del Gobierno, Pedro Sánchez, ¿le inspira a Ud., mucha confianza, bastante confianza, poca o ninguna confianza?",
    "CONFIANZAOPOSIC": "¿Y el líder del principal partido de la oposición, Alberto Núñez Feijóo, le inspira, personalmente, mucha confianza, bastante, poca o ninguna confianza?",
    "ESCIDEOL": "En general, cuando se habla de política se utilizan normalmente las expresiones izquierda y derecha. Situándonos en una escala que va del 1 al 10, en la que 1 significa 'lo más a la izquierda' y 10 […]",
    "RELIGION": "¿Cómo se define Ud. en materia religiosa: católico/a practicante, católico/a no practicante, creyente de otra religión, agnóstico/a, indiferente o no creyente, o ateo/a?",
    "CLASESUB": "¿A qué clase social diría Ud. que pertenece? (RESPUESTA ESPONTÁNEA). Agrupada por el CIS en «identificación subjetiva de clase».",
}

note_cis = "Barómetro del CIS: entrevistados de Andalucía (unos 700 por barómetro), con la ponderación autonómica del CIS (PESOCCAA)."


def cis_waves(var, maps, extra=None):
    ws = []
    for s in studies:
        m = maps.get(s["code"])
        if not m:
            continue
        w = {"study": s["id"], "variable": var, "map": m, "weight": "PESOCCAA", "wording": W.get(var), "note": note_cis}
        if extra:
            w.update(extra)
        ws.append(w)
    return ws


def mean_waves(var, valid, exclude):
    return [{"study": s["id"], "variable": var, "valid": valid, "exclude": exclude, "weight": "PESOCCAA", "wording": W.get(var), "note": note_cis} for s in studies if var in L[s["code"]]["vars"]]


def load(name):
    return json.load(open(f"{SPECS}/{name}.json", encoding="utf-8"))


def save(name, s):
    json.dump(s, open(f"{SPECS}/{name}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)


def strip_cis(s):
    s["indicators"] = [i for i in s["indicators"] if not i["id"].startswith("cis_")]
    for i in s["indicators"]:
        i["series"] = [x for x in i["series"] if x.get("source") != "cis"]
    return s


CIS_SERIES = {"key": "cis", "label": "CIS (andaluces del barómetro del CIS)", "source": "cis"}

# ------------------------------------------------- the same question, second source
ideo = strip_cis(load("ideologia"))
for i in ideo["indicators"]:
    if i["id"] == "ideologia_media":
        i["series"].append({**CIS_SERIES, "waves": mean_waves("ESCIDEOL", [1, 10], [98, 99])})
ideo["indicators"].append({
    "id": "cis_religion", "title": "Religiosidad (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["RELIGION"],
    "description": "Cómo se definen en materia religiosa los andaluces entrevistados en los barómetros mensuales del CIS.",
    "categories": [{"key": "catolico_practicante", "label": "Católico practicante"}, {"key": "catolico_no_practicante", "label": "Católico no practicante"},
                   {"key": "otra_religion", "label": "Creyente de otra religión"}, {"key": "agnostico", "label": "Agnóstico"},
                   {"key": "indiferente", "label": "Indiferente, no creyente"}, {"key": "ateo", "label": "Ateo"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "main", "label": "Andalucía (CIS)", "source": "cis", "waves": cis_waves("RELIGION", label_map("RELIGION", [
        (r"catolico/a practicante", "catolico_practicante"), (r"no practicante", "catolico_no_practicante"), (r"otra religion", "otra_religion"),
        (r"agnostico", "agnostico"), (r"indiferente", "indiferente"), (r"ateo", "ateo"), (r"^n\.c", "nc")]))}],
    "not_asked": [], "breaks": [], "caveats": [note_cis]})
save("ideologia", ideo)

eco = strip_cis(load("economia"))
for i in eco["indicators"]:
    if i["id"] == "economia_personal_actual":
        i["series"].append({**CIS_SERIES, "waves": cis_waves("ECOPER", label_map("ECOPER", ECO))})
eco["indicators"].append({
    "id": "cis_economia_espana", "title": "Situación económica de España (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["ECOESP"],
    "description": "Cómo ven los andaluces la economía de España, en los barómetros mensuales del CIS.",
    "categories": [{"key": "muy_buena", "label": "Muy buena"}, {"key": "buena", "label": "Buena"}, {"key": "regular", "label": "Regular"},
                   {"key": "mala", "label": "Mala"}, {"key": "muy_mala", "label": "Muy mala"}, {"key": "ns", "label": "No sabe"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "main", "label": "Andalucía (CIS)", "source": "cis", "waves": cis_waves("ECOESP", label_map("ECOESP", ECO_ESP))}],
    "not_asked": [], "breaks": [], "caveats": [note_cis]})
eco["indicators"].append({
    "id": "cis_clase_subjetiva", "title": "Clase social con la que se identifica (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["CLASESUB"],
    "description": "La clase social con la que se identifican los andaluces, en los barómetros mensuales del CIS.",
    "categories": [{"key": "alta_media_alta", "label": "Alta y media alta"}, {"key": "media_media", "label": "Media-media"}, {"key": "media_baja", "label": "Media-baja"},
                   {"key": "trabajadora", "label": "Trabajadora u obrera"}, {"key": "baja", "label": "Baja o pobre"}, {"key": "otras", "label": "Otras"},
                   {"key": "ns", "label": "No sabe"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "main", "label": "Andalucía (CIS)", "source": "cis", "waves": cis_waves("CLASESUB", label_map("CLASESUB", [
        (r"alta y media alta", "alta_media_alta"), (r"media-media", "media_media"), (r"media-baja", "media_baja"), (r"trabajadora", "trabajadora"),
        (r"baja/pobre", "baja"), (r"^otras", "otras"), (r"^n\.s", "ns"), (r"^n\.c", "nc")]))}],
    "not_asked": [], "breaks": [], "caveats": [note_cis]})
save("economia", eco)

prob = strip_cis(load("problemas"))
for i in prob["indicators"]:
    if i["id"] == "problema_espana":
        i["series"].append({**CIS_SERIES, "waves": cis_waves("PESPANNA1", label_map("PESPANNA1", PROB, default="otros"))})
    if i["id"] == "problema_personal":
        i["series"].append({**CIS_SERIES, "waves": cis_waves("PPERSONAL1", label_map("PPERSONAL1", PROB, default="otros"))})
save("problemas", prob)

# ------------------------------------------------------------- new CIS questions
lid = strip_cis(load("lideres"))
LEADERS = [("sanchez", "Pedro Sánchez", 1), ("feijoo", "Alberto Núñez Feijóo", 2), ("diaz", "Yolanda Díaz", 3), ("abascal", "Santiago Abascal", 4)]
lid["indicators"].append({
    "id": "cis_lideres_nacionales", "title": "Valoración de líderes nacionales (CIS)", "kind": "rating", "unit": "media (1-10)", "source": "cis",
    "question": W["LIDERES"],
    "description": "Cuántos andaluces conocen a los principales líderes nacionales y qué nota les ponen quienes los conocen, en los barómetros mensuales del CIS.",
    "series": [{"key": k, "label": name, "source": "cis", "waves": [{"study": s["id"], "variable": f"VALORALIDERES_{n}", "valid": [1, 10], "exclude": [0, 98, 99],
                "know_variable": f"LIDERESCONOCE_{n}", "know_code": 1, "weight": "PESOCCAA", "wording": W["LIDERES"], "note": note_cis} for s in studies if f"VALORALIDERES_{n}" in L[s["code"]]["vars"]]}
               for k, name, n in LEADERS],
    "not_asked": [], "breaks": [], "caveats": [note_cis]})
CONF = [(r"^mucha", "mucha"), (r"^bastante", "bastante"), (r"^poca", "poca"), (r"^ninguna", "ninguna"), (r"^n\.s", "ns"), (r"^n\.c", "nc")]
lid["indicators"].append({
    "id": "cis_confianza_lideres", "title": "Confianza en el presidente del Gobierno y en el líder de la oposición (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["CONFIANZAPTE"],
    "description": "Cuánto confían los andaluces en Pedro Sánchez y en Alberto Núñez Feijóo, en los barómetros mensuales del CIS.",
    "categories": [{"key": "mucha", "label": "Mucha confianza"}, {"key": "bastante", "label": "Bastante confianza"}, {"key": "poca", "label": "Poca confianza"},
                   {"key": "ninguna", "label": "Ninguna confianza"}, {"key": "ns", "label": "No sabe"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "sanchez", "label": "Pedro Sánchez", "source": "cis", "waves": cis_waves("CONFIANZAPTE", label_map("CONFIANZAPTE", CONF))},
               {"key": "feijoo", "label": "Alberto Núñez Feijóo", "source": "cis", "waves": cis_waves("CONFIANZAOPOSIC", label_map("CONFIANZAOPOSIC", CONF))}],
    "series_label": "Líder", "not_asked": [], "breaks": [], "caveats": [note_cis]})
lid["indicators"].append({
    "id": "cis_preferencia_presidente", "title": "Preferencia como presidente del Gobierno (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["PREFPTE"],
    "description": "A quién prefieren los andaluces como presidente del Gobierno de España, en los barómetros mensuales del CIS.",
    "categories": [{"key": "sanchez", "label": "Pedro Sánchez"}, {"key": "feijoo", "label": "Alberto Núñez Feijóo"}, {"key": "abascal", "label": "Santiago Abascal"},
                   {"key": "diaz", "label": "Yolanda Díaz"}, {"key": "moreno", "label": "Juanma Moreno"}, {"key": "ayuso", "label": "Isabel Díaz Ayuso"},
                   {"key": "alvise", "label": "Alvise Pérez"}, {"key": "otros", "label": "Otros"}, {"key": "ninguno", "label": "Ninguno"}, {"key": "ns", "label": "No sabe"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "main", "label": "Andalucía (CIS)", "source": "cis", "waves": cis_waves("PREFPTE", label_map("PREFPTE", [
        (r"sanchez", "sanchez"), (r"feijoo", "feijoo"), (r"abascal", "abascal"), (r"yolanda diaz", "diaz"), (r"moreno", "moreno"), (r"ayuso", "ayuso"),
        (r"alvise", "alvise"), (r"^ningun", "ninguno"), (r"^n\.s", "ns"), (r"^n\.c", "nc")], default="otros"))}],
    "not_asked": [], "breaks": [], "caveats": [note_cis]})
save("lideres", lid)

part = strip_cis(load("partidos_intencion"))
for i in part["indicators"]:
    if i["id"] == "intencion_voto":
        i["series"].append({**CIS_SERIES, "waves": cis_waves("INTENCIONA", label_map("INTENCIONA", [
            (r"^psoe$", "psoe"), (r"^pp$", "pp"), (r"^vox$", "vox"), (r"por andalucia|^sumar$|^iu$|podemos", "por_andalucia"), (r"adelante andalucia", "aa"),
            (r"acabo la fiesta", "salf"), (r"en blanco", "blanco"), (r"nulo", "nulo"), (r"no votaria", "no_votaria"), (r"no sabe", "ns"), (r"^n\.c", "nc")], default="otros"))})
part["indicators"].append({
    "id": "cis_intencion_generales", "title": "Intención de voto en unas generales (CIS)", "kind": "categorical", "unit": "% de entrevistados", "source": "cis",
    "question": W["INTENCIONG"],
    "description": "A qué partido votarían los andaluces si mañana hubiera elecciones generales (intención directa), en los barómetros mensuales del CIS.",
    "categories": [{"key": "psoe", "label": "PSOE"}, {"key": "pp", "label": "PP"}, {"key": "vox", "label": "Vox"}, {"key": "sumar", "label": "Sumar"},
                   {"key": "podemos", "label": "Podemos"}, {"key": "salf", "label": "Se Acabó La Fiesta"}, {"key": "aa", "label": "Adelante Andalucía"},
                   {"key": "otros", "label": "Otros partidos"}, {"key": "blanco", "label": "En blanco"}, {"key": "nulo", "label": "Nulo"},
                   {"key": "no_votaria", "label": "No votaría"}, {"key": "ns", "label": "No sabe todavía"}, {"key": "nc", "label": "No contesta"}],
    "series": [{"key": "main", "label": "Andalucía (CIS)", "source": "cis", "waves": cis_waves("INTENCIONG", label_map("INTENCIONG", [
        (r"^psoe$", "psoe"), (r"^pp$", "pp"), (r"^vox$", "vox"), (r"^sumar$", "sumar"), (r"podemos", "podemos"), (r"acabo la fiesta", "salf"),
        (r"adelante andalucia", "aa"), (r"en blanco", "blanco"), (r"nulo", "nulo"), (r"no votaria", "no_votaria"), (r"no sabe", "ns"), (r"^n\.c", "nc")], default="otros"))}],
    "not_asked": [], "breaks": [], "caveats": [note_cis, "«Podemos» reúne Podemos y Unidas Podemos; Sumar va aparte."]})
save("partidos_intencion", part)
print("CIS studies:", len(studies), "| first", studies[0]["label"], "last", studies[-1]["label"])
