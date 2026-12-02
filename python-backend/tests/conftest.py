"""Cada prueba empieza sin lo que otra dejó en la caché por modelo (seismic/cache_modal.py): en producción
cada análisis es un proceso nuevo."""
import pytest

from seismic import cache_modal


@pytest.fixture(autouse=True)
def _cache_modal_limpia():
    cache_modal.limpiar()
    yield
    cache_modal.limpiar()
