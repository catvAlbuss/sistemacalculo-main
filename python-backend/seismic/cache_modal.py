"""Respuestas POR MODO con Sa = 1, reutilizables entre casos espectrales del mismo modelo.

Reacciones, fuerzas de pier y torsión accidental resuelven un estático por modo con la fuerza
F_n = Γ_n · Sa_n · M · φ_n. Todo es lineal en Sa_n: la respuesta con Sa = 1 no depende del espectro,
se calcula una vez por modelo y cada caso (SDX, SDY, DER XX…) la escala.

Dos resguardos para no servir nunca la respuesta de otro modelo:
  · la firma se calcula del contenido en cada rutina y NO se guarda en el payload: las variantes
    (p. ej. torsión por CM desplazado) se arman con `dict(data)` y heredarían una firma ajena;
  · cada entrada guarda el vector de cargas con que se calculó y solo sirve si coincide. No depende
    del signo del modo (Γ·φ), y si dos modos casi iguales rotan entre corridas se recalcula.

Vive en el proceso: sirve cuando varios casos corren en la misma llamada (`seismic-analyze-batch`).
"""
import copy
import hashlib
import json

import numpy as np

# Del payload, lo que NO cambia el modelo ni sus modos (solo cómo se escala o combina).
_CLAVES_DEL_CASO = {
    "spectrum_x", "spectrum_y", "seismicCaseName", "caseName", "combination",
    "damping_ratio", "sa_in_g", "g", "direction",
}

_firma_actual = None
_respuestas = {}


def _sin_marcas(v):
    """Sin las marcas internas `_…` que cada build reescribe en el payload y en sus nudos."""
    if isinstance(v, dict):
        return {str(k): _sin_marcas(x) for k, x in v.items() if not str(k).startswith("_")}
    if isinstance(v, (list, tuple)):
        return [_sin_marcas(x) for x in v]
    return v


def firma_modelo(data: dict) -> str:
    base = {k: v for k, v in data.items() if k not in _CLAVES_DEL_CASO}
    return hashlib.sha1(json.dumps(_sin_marcas(base), sort_keys=True, default=str).encode("utf-8")).hexdigest()


def cargas_modales(gamma, m_x, m_y, phi_x, phi_y) -> np.ndarray:
    """Cargas del modo con Sa = 1 (Γ·M·φ): identifican la respuesta, sin importar el signo de φ."""
    g = float(gamma)
    return np.array([g * float(m) * float(p) for m, p in zip(m_x, phi_x)]
                    + [g * float(m) * float(p) for m, p in zip(m_y, phi_y)])


def respuesta_unitaria(firma: str, clave: tuple, cargas: np.ndarray, calcular):
    global _firma_actual
    if firma != _firma_actual:
        _respuestas.clear()
        _firma_actual = firma
    previa = _respuestas.get(clave)
    if previa is not None:
        usadas, valor = previa
        escala = max(float(np.max(np.abs(cargas), initial=0.0)), 1e-12)
        if usadas.shape == cargas.shape and float(np.max(np.abs(usadas - cargas), initial=0.0)) <= 1e-8 * escala:
            return valor
    valor = calcular()
    _respuestas[clave] = (cargas, valor)
    return valor


# Modos del modelo (periodos, formas, participación) y sus formas para la animación: no dependen del
# espectro. Cada caso espectral resolvía los autovalores dos veces (una para el análisis y otra para
# restaurar el estado tras la torsión accidental): con 6 casos, 12 veces lo mismo y la mitad del tiempo.
_modal = {}


def modal_guardado(firma: str, clave: tuple):
    return copy.deepcopy(_modal.get((firma,) + tuple(clave)))


def guardar_modal(firma: str, clave: tuple, valor):
    for k in [k for k in _modal if k[0] != firma]:
        del _modal[k]
    _modal[(firma,) + tuple(clave)] = copy.deepcopy(valor)


def limpiar():
    global _firma_actual
    _modal.clear()
    _respuestas.clear()
    _firma_actual = None
