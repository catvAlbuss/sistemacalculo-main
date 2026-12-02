"""Los casos espectrales en una llamada dan lo mismo que cada uno por separado (cli seismic-analyze-batch)."""
import copy
import json
from pathlib import Path

import pytest

import app
from seismic import cache_modal

AQUI = Path(__file__).parent
PAYLOADS = [AQUI / "payload_seismic.json", AQUI / "regresion" / "payloads" / "c23_muros.json"]
# Ruido propio del motor entre dos corridas del mismo caso (signo de los modos): se compara en valor
# absoluto y sin las formas modales.
IGNORAR = {"seismic_animation", "etabs_results", "modal"}


def _cargar(p):
    return json.loads(p.read_text(encoding="utf-8"))


def _diferencias(a, b, ruta="", out=None):
    out = [] if out is None else out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in a.keys() & b.keys():
            if not ruta and k in IGNORAR:
                continue
            _diferencias(a[k], b[k], f"{ruta}.{k}", out)
    elif isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        for i, (x, y) in enumerate(zip(a, b)):
            _diferencias(x, y, f"{ruta}[{i}]", out)
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        e, m = abs(abs(a) - abs(b)), max(abs(a), abs(b))
        if e > 1e-6 * m and e > 1e-3:
            out.append((ruta, a, b))
    return out


def _escalado(espectro, f):
    return [{"T": p["T"] if isinstance(p, dict) else p[0], "Sa": f * (p["Sa"] if isinstance(p, dict) else p[1])} for p in espectro]


def _casos(d):
    """Tres casos del mismo modelo, como los de ETABS: X e Y, solo X a otra escala, solo Y."""
    sx = d["spectrum_x"]
    sy = d.get("spectrum_y") or sx
    return [
        {"seismicCaseName": "SDX", "spectrum_x": sx, "spectrum_y": _escalado(sy, 0.3)},
        {"seismicCaseName": "DER XX", "spectrum_x": _escalado(sx, 4.5), "spectrum_y": []},
        {"seismicCaseName": "DER YY", "spectrum_x": [], "spectrum_y": _escalado(sy, 4.5)},
    ]


@pytest.mark.parametrize("ruta", PAYLOADS, ids=lambda p: p.stem)
def test_el_lote_da_lo_mismo_que_cada_caso_por_separado(ruta):
    d = _cargar(ruta)
    casos = _casos(d)
    comun = {k: v for k, v in d.items() if k not in ("spectrum_x", "spectrum_y", "seismicCaseName")}
    solos = []
    for c in casos:
        cache_modal.limpiar()
        solos.append(app._run_seismic_caso({**copy.deepcopy(comun), **copy.deepcopy(c)}))
    cache_modal.limpiar()
    lote = app._run_seismic_lote({"comun": comun, "items": copy.deepcopy(casos)})
    assert lote["success"] and len(lote["results"]) == len(casos)
    for caso, solo, junto in zip(casos, solos, lote["results"]):
        assert solo["success"] and junto["success"], (solo.get("error"), junto.get("error"))
        dif = _diferencias(solo, junto)
        assert not dif, (caso["seismicCaseName"], len(dif), dif[:5])


def test_dos_modelos_distintos_en_el_mismo_proceso_no_se_contaminan():
    a = _cargar(PAYLOADS[0])
    b = copy.deepcopy(a)
    for n in b["nodes"]:
        n["mass_x"] = float(n.get("mass_x") or 0) + 900.0
        n["mass_y"] = float(n.get("mass_y") or 0) + 900.0
    cache_modal.limpiar()
    solo_b = app._run_seismic_caso(copy.deepcopy(b))
    cache_modal.limpiar()
    solo_a = app._run_seismic_caso(copy.deepcopy(a))
    junto_b = app._run_seismic_caso(copy.deepcopy(b))  # con la caché llena de A
    otra_a = app._run_seismic_caso(copy.deepcopy(a))
    assert solo_a["seismic"]["x"]["base_shear"] != pytest.approx(solo_b["seismic"]["x"]["base_shear"], rel=1e-3)
    assert not _diferencias(solo_b, junto_b)
    assert not _diferencias(solo_a, otra_a)


def test_la_firma_no_viaja_en_el_payload_ni_la_heredan_las_variantes():
    """La torsión por CM desplazado hace dict(data) y cambia las masas: no puede heredar la firma."""
    d = {"nodes": [{"id": 1, "mass_x": 1.0}], "elements": []}
    f = cache_modal.firma_modelo(d)
    assert not any(str(k).startswith("_firma") for k in d)
    variante = dict(d)
    variante["nodes"] = [{"id": 1, "mass_x": 2.0}]
    assert cache_modal.firma_modelo(variante) != f
    d["nodes"][0]["_effective_mass_x"] = 5.0  # marca interna que reescribe cada build
    assert cache_modal.firma_modelo(d) == f


def test_un_modo_que_cambio_se_recalcula_aunque_coincida_la_clave():
    cache_modal.limpiar()
    c1 = cache_modal.cargas_modales(2.0, [1, 1], [1, 1], [0.6, 0.8], [0, 0])
    assert cache_modal.respuesta_unitaria("f", ("r", 0), c1, lambda: "uno") == "uno"
    # El mismo modo con el signo cambiado (Γ y φ a la vez): es la misma carga, se reutiliza.
    igual = cache_modal.cargas_modales(-2.0, [1, 1], [1, 1], [-0.6, -0.8], [0, 0])
    assert cache_modal.respuesta_unitaria("f", ("r", 0), igual, lambda: "dos") == "uno"
    rotado = cache_modal.cargas_modales(2.0, [1, 1], [1, 1], [0.8, 0.6], [0, 0])
    assert cache_modal.respuesta_unitaria("f", ("r", 0), rotado, lambda: "tres") == "tres"
    cache_modal.limpiar()


def test_error_de_un_caso_y_lote_invalido():
    d = _cargar(PAYLOADS[0])
    comun = {k: v for k, v in d.items() if k not in ("spectrum_x", "spectrum_y")}
    lote = app._run_seismic_lote({"comun": comun, "items": [{"spectrum_x": [], "spectrum_y": []}, {"spectrum_x": d["spectrum_x"]}]})
    assert [r["success"] for r in lote["results"]] == [False, True]
    assert "espectro" in lote["results"][0]["error"]
    assert not app._run_seismic_lote({})["success"]
    assert not app._run_seismic_lote({"items": [{}] * (app._CASOS_MAXIMO + 1)})["success"]


def test_los_modos_y_los_estaticos_se_resuelven_una_vez_para_todo_el_lote(monkeypatch):
    """Con 6 casos el motor resolvía los autovalores 12 veces (la mitad del tiempo): no dependen del espectro."""
    from seismic import pipeline, solver
    d = _cargar(PAYLOADS[1])
    casos = _casos(d)
    comun = {k: v for k, v in d.items() if k not in ("spectrum_x", "spectrum_y", "seismicCaseName")}
    cuenta = {"eigen": 0, "estatico": 0}
    eigen = solver.ops.eigen

    def contar_eigen(*a):
        cuenta["eigen"] += 1
        return eigen(*a)

    estatico = pipeline.run_static_analysis

    def contar_estatico(*a, **k):
        cuenta["estatico"] += 1
        return estatico(*a, **k)

    monkeypatch.setattr(solver.ops, "eigen", contar_eigen)
    monkeypatch.setattr(pipeline, "run_static_analysis", contar_estatico)
    lote = app._run_seismic_lote({"comun": comun, "items": copy.deepcopy(casos)})
    assert lote["success"] and all(r["success"] for r in lote["results"]) and len(casos) >= 3
    assert cuenta == {"eigen": 1, "estatico": 1}
    # Cada caso lleva sus formas modales para la animación, aunque no haya resuelto los modos.
    assert all(r.get("modal_shapes") == lote["results"][0]["modal_shapes"] and r["modal_shapes"] for r in lote["results"])
    # Otro modelo no usa lo guardado del anterior.
    otro = copy.deepcopy(comun)
    for n in otro["nodes"]:
        n["mass_x"] = float(n.get("mass_x") or 0) + 500.0
    app._run_seismic_caso({**otro, **copy.deepcopy(casos[0])})
    assert cuenta["eigen"] == 2
