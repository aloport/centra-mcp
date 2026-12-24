"""Composite indices: several questions read as one, from 0 to 10.

Each answer is scored from 0 (the worst end) to 10 (the best end), with the
middle answer at 5; "no sabe" and "no contesta" count as not answered. The
build takes each respondent's mean over the questions they answered (at least
half of them) and estimates its weighted mean with its interval, by group,
province and profile, like any mean. An index uses only the surveys that ask
all its questions, so that it means the same in every wave.

Run from dashboard/: python3 -I tools/gen_indices.py  (writes specs/indices.json)
"""
import glob
import json

SCORES = {
    # Good to bad, five points.
    "muy_buena": 10, "buena": 7.5, "ni_buena_ni_mala": 5, "regular": 5, "mala": 2.5, "muy_mala": 0,
    # Better or worse.
    "mucho_mejor": 10, "mejor": 7.5, "ni_mejor_ni_peor": 5, "peor": 2.5, "mucho_peor": 0,
    "mejorara": 10, "mejorado": 10, "igual": 5, "empeorara": 0, "empeorado": 0,
    # Andalusian and Spanish.
    "solo_andaluz": 10, "mas_andaluz": 7.5, "tan_andaluz_como_espanol": 5, "mas_espanol": 2.5, "solo_espanol": 0,
    # Pride.
    "muy": 10, "bastante": 7.5, "ni_mucho_ni_poco": 5, "poco": 2.5, "nada": 0,
}
THREE = {"mejor": 10, "igual": 5, "peor": 0}  # better-same-worse on three points

INDICES = [
    {"id": "indice_economia_personal", "family": "economia", "title": "Índice de la economía personal",
     "components": ["economia_personal_actual", "economia_personal_pasado", "economia_personal_futuro"],
     "description": "Cómo ven los andaluces su economía personal, en una cifra: cómo está ahora, si ha mejorado en el último año y si mejorará en el próximo."},
    {"id": "indice_economia_andaluza", "family": "economia", "title": "Índice de la economía andaluza",
     "components": ["economia_andalucia_actual", "economia_andalucia_pasado", "economia_andalucia_futuro"],
     "description": "La situación económica de Andalucía, ahora, frente a hace un año y dentro de un año, en una cifra."},
    {"id": "indice_clima_politico", "family": "politica", "title": "Índice del clima político andaluz",
     "components": ["politica_andalucia_actual", "politica_andalucia_pasado", "politica_andalucia_futuro"],
     "description": "Cómo se ve la situación política de Andalucía, ahora, frente a hace un año y dentro de un año, en una cifra."},
    {"id": "indice_gobierno_andaluz", "family": "politica", "title": "Índice de valoración del Gobierno andaluz",
     "components": ["gestion_junta", "gestion_moreno"],
     "description": "La gestión de la Junta de Andalucía y la de su presidente, Juanma Moreno, en una cifra."},
    {"id": "indice_identidad_andaluza", "family": "identidad", "title": "Índice de identidad andaluza",
     "components": ["sentimiento_pertenencia", "orgullo_andaluz"],
     "description": "Cuán andaluz se siente cada uno frente a español y cuánto orgullo siente de ser andaluz, en una cifra."},
]

specs = {}
for f in glob.glob("specs/*.json"):
    if f.endswith("indices.json"):
        continue
    s = json.load(open(f, encoding="utf-8"))
    for ind in s["indicators"]:
        specs[ind["id"]] = ind


def scores_for(ind, wave):
    """Code -> score for one wave of a component, from its answer map."""
    three = all(k in ("mejor", "igual", "peor") for k in wave["map"].values() if k not in ("ns", "nc"))
    table = THREE if three else SCORES
    return {code: table[key] for code, key in wave["map"].items() if key in table}


out = []
for idx in INDICES:
    comps = [specs[c] for c in idx["components"]]
    by_study = []
    for c in comps:
        waves = {}
        for se in c["series"]:
            if se.get("source") == "cis" or se["key"] == "cis":
                continue
            for w in se["waves"]:
                if w.get("variable") and w.get("map"):
                    waves[w["study"]] = w
        by_study.append(waves)
    studies = sorted(set.intersection(*[set(w) for w in by_study]))
    waves = []
    for st in studies:
        parts = [(c, ws[st]) for c, ws in zip(comps, by_study)]
        waves.append({
            "study": st, "variable": parts[0][1]["variable"],
            "components": [{"variable": w["variable"], "scores": scores_for(c, w)} for c, w in parts],
            "wording": "Índice de 0 a 10: media de las respuestas de cada persona a estas preguntas: " + "; ".join(f"«{c['title']}»" for c, w in parts) + ".",
        })
    out.append({
        "id": idx["id"], "title": idx["title"], "kind": "mean", "unit": "índice de 0 a 10",
        "question": "Índice que junta " + ", ".join(f"«{c['title'].lower()}»" for c in comps) + ". Cada respuesta vale de 0 (el extremo peor) a 10 (el mejor), con la respuesta intermedia en 5; la cifra es la media de las respuestas de cada persona.",
        "description": idx["description"], "components": idx["components"], "index_family": idx["family"],
        "series": [{"key": "main", "label": idx["title"], "waves": waves}],
    })
    print(f"{idx['id']}: {len(waves)} waves")

json.dump({"id": "indices", "family": "Índices", "title": "Índices que juntan varias preguntas",
           "description": "Varias preguntas leídas como una: la economía personal, la economía andaluza, el clima político, el Gobierno andaluz y la identidad andaluza, cada una en un índice de 0 a 10.",
           "indicators": out}, open("specs/indices.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
