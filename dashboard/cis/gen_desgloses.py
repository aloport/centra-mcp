"""Adds the CIS barometers to the breakdowns of the dashboard (specs/desgloses.json):
province, sex, age, education and ideology of their Andalusian respondents, in
the same groups as the Barómetro Andaluz. The CIS codes are the same in every
barometer of the panel (checked with export_labels.R): PROV are the INE codes,
SEXO 1 and 2, EDAD the age (99 or 999 for no answer), ESTUDIOS 1 to 7 and 9,
ESCIDEOL 1 to 10, 98 and 99. Party and size of town are left out: the CIS asks
other party questions, and its sizes of town (TAMUNI) cut at other limits.

Run from dashboard/: python3 -I cis/gen_desgloses.py <labels.json>
It replaces the CIS waves it wrote before, so it can be run again.
"""
import json
import sys

LABELS = json.load(open(sys.argv[1], encoding="utf-8"))
STUDIES = json.load(open("cis/estudios.json", encoding="utf-8"))["studies"]
NOTE = "Barómetro del CIS: sus entrevistados de Andalucía, con la ponderación autonómica del CIS."

PROV = {"4": "almeria", "11": "cadiz", "14": "cordoba", "18": "granada", "21": "huelva", "23": "jaen", "29": "malaga", "41": "sevilla"}
SEXO = {"1": "hombre", "2": "mujer"}
# Up to lower secondary, basic; upper secondary and vocational training, middle;
# university, higher; "Otros" cannot be placed.
ESTUDIOS = {"1": "basicos", "2": "basicos", "3": "basicos", "4": "medios", "5": "medios", "6": "superiores", "7": "nc", "9": "nc"}
IDEOLOGIA = {**{str(k): "izquierda" for k in range(1, 5)}, "5": "centro", "6": "centro", **{str(k): "derecha" for k in range(7, 11)}, "98": "ns", "99": "nc"}


def age_map(code):
    """Ages by the bands of the Barómetro; the code for no answer (99 or 999) as nc."""
    nc = None
    vals = (LABELS[code]["vars"].get("EDAD") or {}).get("values") or {}
    for lab, c in (vals.items() if isinstance(vals, dict) else []):
        if lab.strip().upper().startswith("N.C"):
            nc = c
    out = {}
    for a in range(16, 120):
        out[str(a)] = "18_29" if a <= 29 else "30_44" if a <= 44 else "45_64" if a <= 64 else "65_mas"
    if nc:
        out[nc] = "nc"
    return out


def present(code, var):
    return var in LABELS[code]["vars"]


specs = json.load(open("specs/desgloses.json", encoding="utf-8"))
codes = [str(s["code"]) for s in STUDIES]
added = 0
for ind in specs["indicators"]:
    waves = [w for w in ind["series"][0]["waves"] if not str(w.get("study", "")).startswith("cis-")]
    for code in codes:
        if code not in LABELS:
            continue
        study = f"cis-{code}"
        entry = None
        if ind["id"] == "desg_provincia" and present(code, "PROV"):
            entry = {"study": study, "variable": "PROV", "map": PROV}
        elif ind["id"] == "desg_sexo" and present(code, "SEXO"):
            entry = {"study": study, "variable": "SEXO", "map": SEXO}
        elif ind["id"] == "desg_edad" and present(code, "EDAD"):
            entry = {"study": study, "variable": "EDAD", "map": age_map(code)}
        elif ind["id"] == "desg_estudios" and present(code, "ESTUDIOS"):
            entry = {"study": study, "variable": "ESTUDIOS", "map": ESTUDIOS}
        elif ind["id"] == "desg_ideologia" and present(code, "ESCIDEOL"):
            entry = {"study": study, "variable": "ESCIDEOL", "map": IDEOLOGIA}
        if entry:
            entry.update({"weight": "PESOCCAA", "note": NOTE})
            waves.append(entry)
            added += 1
    ind["series"][0]["waves"] = waves
json.dump(specs, open("specs/desgloses.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"{added} CIS waves in the breakdowns")
