"""Aggregations of nominal answers, written into the specs as bands: the
problems in seven big themes, the parties in three blocs. The build gives each
band its share with its interval, by group and by source, like any answer.

Run from dashboard/: python3 -I tools/add_bands.py (idempotent).
"""
import json

PROBLEMS = [
    {"key": "economia_empleo", "label": "Economía y empleo", "keys": ["paro", "economia", "precios", "impuestos"]},
    {"key": "vivienda", "label": "Vivienda", "keys": ["vivienda"]},
    {"key": "servicios", "label": "Servicios públicos", "keys": ["sanidad", "educacion", "servicios_publicos", "infraestructuras"]},
    {"key": "politica", "label": "Política y territorio", "keys": ["politica_politicos", "territorial"]},
    {"key": "inmigracion_seguridad", "label": "Inmigración y seguridad", "keys": ["inmigracion", "seguridad", "convivencia"]},
    {"key": "social", "label": "Desigualdad y políticas sociales", "keys": ["desigualdad_pobreza", "politicas_sociales", "demografia"]},
    {"key": "ambiente", "label": "Medio ambiente y agua", "keys": ["sequia_agua", "medio_ambiente"]},
]
# Andalusianists on their own: the 2018 coalition and the later party are not the statewide left.
BLOCS = [
    {"key": "derecha", "label": "Derecha (PP, Vox, Cs, SALF)", "keys": ["pp", "vox", "cs", "salf"]},
    {"key": "izquierda", "label": "Izquierda estatal (PSOE, Por Andalucía, Podemos, IU, Sumar)", "keys": ["psoe", "por_andalucia", "podemos", "iu", "sumar"]},
    {"key": "andalucistas", "label": "Andalucistas (Adelante Andalucía)", "keys": ["aa", "aa_coalicion"]},
]
TARGETS = {
    "problemas": {"problema_andalucia": PROBLEMS, "problema_espana": PROBLEMS, "problema_personal": PROBLEMS},
    "partidos_intencion": {"intencion_voto": BLOCS, "cis_intencion_generales": BLOCS},
    "partidos_simpatia": {"simpatia_partido": BLOCS},
}
for name, inds in TARGETS.items():
    path = f"specs/{name}.json"
    spec = json.load(open(path, encoding="utf-8"))
    n = 0
    for ind in spec["indicators"]:
        if ind["id"] in inds:
            keys = {c["key"] for c in ind["categories"]}
            ind["bands"] = [b | {"keys": [k for k in b["keys"] if k in keys]} for b in inds[ind["id"]] if any(k in keys for k in b["keys"])]
            ind["band_kind"] = "bloques" if inds[ind["id"]] is BLOCS else "temas"
            n += 1
    json.dump(spec, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(path, n)
