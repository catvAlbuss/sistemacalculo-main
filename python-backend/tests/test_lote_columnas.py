"""Interacción y cortante de varias columnas en una sola llamada al motor (cli_entry *-batch)."""
import app


def _columna(**extra):
    base = {"b": 0.3, "h": 0.3, "fc": 20.6e6, "fy": 412e6, "cover": 0.04, "barDiameter": 0.0159,
            "n3": 3, "n2": 2, "barArea": 1.99e-4, "confineBarDiameter": 0.0095,
            "demandPoints": [{"P": 300e3, "M2": 10e3, "M3": 15e3}]}
    base.update(extra)
    return base


def test_lote_devuelve_un_resultado_por_columna_igual_que_una_por_una():
    items = [_columna(), _columna(b=0.4, h=0.4), _columna()]
    lote = app._run_lote({"items": items}, app._run_column_interaction)
    assert lote["success"] and len(lote["results"]) == 3
    for item, r in zip(items, lote["results"]):
        sola = app._run_column_interaction(item)
        assert r["success"] and sola["success"]
        assert abs(r["demandChecks"][0]["ratio"] - sola["demandChecks"][0]["ratio"]) < 1e-12


def test_un_error_en_una_columna_no_tumba_a_las_demas():
    lote = app._run_lote({"items": [_columna(), {"b": 0.3}]}, app._run_column_interaction)
    assert lote["success"]
    assert lote["results"][0]["success"] and not lote["results"][1]["success"]
    assert "Faltan campos" in lote["results"][1]["error"]


def test_lote_vacio_o_demasiado_grande():
    assert not app._run_lote({}, app._run_column_interaction)["success"]
    assert not app._run_lote({"items": [{}] * (app._LOTE_MAXIMO + 1)}, app._run_column_interaction)["success"]
