"""Respuestas POR MODO con Sa = 1, reutilizables entre casos espectrales del mismo modelo.

Reacciones, fuerzas de pier y torsión accidental resuelven un estático por modo con la fuerza
F_n = Γ_n · Sa_n · M · φ_n (y, en la torsión, su momento e · ΣF). Todo es lineal en Sa_n: la
respuesta con Sa_n es Sa_n veces la respuesta con Sa = 1, y esa no depende del espectro. Los casos
de un mismo modelo (SDX, SDY, DER XX…) solo cambian el espectro, así que la respuesta unitaria se
calcula una vez y se escala. Medido en MODULO 15: el 75 % del tiempo de cada caso eran estos
estáticos por modo.

La caché vive en el proceso: sirve cuando varios casos corren en la misma llamada
(cli_entry `seismic-analyze-batch`) o en el Flask local. Guarda un solo modelo a la vez.
"""
import hashlib
import json

# Del payload, lo que NO cambia el modelo ni sus modos (cambia solo cómo se escala o combina).
_CLAVES_DEL_CASO = {
    "spectrum_x", "spectrum_y", "seismicCaseName", "caseName", "combination",
    "damping_ratio", "sa_in_g", "g", "direction",
}

_firma_actual = None
_respuestas = {}


def firma_modelo(data: dict) -> str:
    """Huella del modelo (todo el payload salvo lo propio del caso y las marcas internas `_…`)."""
    previa = data.get("_firma_modelo")
    if previa:
        return previa
    base = {k: v for k, v in data.items() if not str(k).startswith("_") and k not in _CLAVES_DEL_CASO}
    firma = hashlib.sha1(json.dumps(base, sort_keys=True, default=str).encode("utf-8")).hexdigest()
    data["_firma_modelo"] = firma
    return firma


def respuesta_unitaria(data: dict, clave: tuple, calcular):
    """La respuesta con Sa = 1 de `clave` para este modelo: de la caché, o `calcular()` y se guarda."""
    global _firma_actual
    firma = firma_modelo(data)
    if firma != _firma_actual:
        _respuestas.clear()
        _firma_actual = firma
    if clave not in _respuestas:
        _respuestas[clave] = calcular()
    return _respuestas[clave]


def limpiar():
    global _firma_actual
    _respuestas.clear()
    _firma_actual = None
