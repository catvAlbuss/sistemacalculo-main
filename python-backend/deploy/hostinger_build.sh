#!/bin/sh
# Instala (o repara) el motor Python/OpenSeesPy del servidor. Lo lanzan:
#   · PythonEngineController, en segundo plano, cuando una petición encuentra el motor faltante;
#   · `php artisan motor:instalar` (programado cada 10 min y a mano por SSH);
#   · el "Build command" de hPanel → Git, si está configurado.
# Idempotente: si el venv está al día con requirements.txt (marca .motor-ok) no hace nada.
#
# El venv vive FUERA de lo que despliega Git (el autodeploy de Hostinger borra lo no versionado
# de public_html): MOTOR_VENV, o por defecto <public_html>/../motor-python/venv. Ver
# app/Support/MotorPython.php.

set -e

cd "$(dirname "$0")/.."   # → python-backend/
MOTOR="$(pwd)"
VENV="${MOTOR_VENV:-$(cd "$MOTOR/../.." && pwd)/motor-python/venv}"
HUELLA="$(sha1sum requirements.txt | cut -d' ' -f1)"

if [ -x "$VENV/bin/python3" ] && [ -f "$VENV/.motor-ok" ] && [ "$(cat "$VENV/.motor-ok")" = "$HUELLA" ] && [ "$1" != "--forzar" ]; then
    echo "[motor] Al día: $VENV"
    exit 0
fi

# Una instalación a la vez (petición, programador y hPanel pueden coincidir). Candado viejo
# (más de 30 min: una instalación que murió) se descarta.
mkdir -p "$(dirname "$VENV")"
CANDADO="$VENV.instalando"
if [ -d "$CANDADO" ] && [ -n "$(find "$CANDADO" -maxdepth 0 -mmin +30 2>/dev/null)" ]; then rmdir "$CANDADO" 2>/dev/null || true; fi
if ! mkdir "$CANDADO" 2>/dev/null; then
    echo "[motor] Ya hay una instalación en curso ($CANDADO)."
    exit 75   # «en curso»: quien llamó no debe darlo por fallido
fi
trap 'rmdir "$CANDADO" 2>/dev/null || true' EXIT

# ── Localizar un intérprete Python 3 usable ──────────────────────────────
# En CloudLinux/Hostinger (hosting compartido) `python3` no está en el PATH;
# los intérpretes viven en /opt/alt/pythonXX/bin/python3. OpenSeesPy necesita
# 3.9–3.12 (wheels manylinux), así que se prefiere 3.11/3.12/3.10 y se
# descartan 3.7/3.8. PYTHON_BIN permite forzar una ruta si hiciera falta.
find_python() {
    if [ -n "$PYTHON_BIN" ] && [ -x "$PYTHON_BIN" ]; then
        echo "$PYTHON_BIN"; return 0
    fi
    for c in \
        /opt/alt/python311/bin/python3 \
        /opt/alt/python312/bin/python3 \
        /opt/alt/python310/bin/python3 \
        /opt/alt/python39/bin/python3 \
        "$(command -v python3 2>/dev/null || true)" \
        "$(command -v python 2>/dev/null || true)"
    do
        [ -n "$c" ] && [ -x "$c" ] && { echo "$c"; return 0; }
    done
    return 1
}

PYTHON="$(find_python)" || {
    echo "[motor] ERROR: no se encontró Python 3.9+ usable. Define PYTHON_BIN y reintenta." >&2
    exit 1
}
echo "[motor] Usando: $PYTHON ($("$PYTHON" --version 2>&1)) → $VENV"

# Un venv a medias (sin python o roto) se rehace desde cero.
if [ -d "$VENV" ] && ! "$VENV/bin/python3" -m pip --version >/dev/null 2>&1; then
    echo "[motor] venv dañado: se rehace."
    rm -rf "$VENV"
fi
if [ ! -x "$VENV/bin/python3" ]; then
    echo "[motor] Creando virtualenv..."
    "$PYTHON" -m venv "$VENV"
fi
rm -f "$VENV/.motor-ok"

echo "[motor] Instalando dependencias..."
# pip como módulo: no depende del permiso ejecutable de venv/bin/pip.
"$VENV/bin/python3" -m pip install --upgrade pip -q
"$VENV/bin/python3" -m pip install -q -r requirements.txt

# OpenSeesPy necesita libblas.so.3, que viene DENTRO del propio paquete pip
# (openseespylinux/lib/) pero no está en el LD_LIBRARY_PATH del sistema.
OPS_LIB="$(dirname "$(find "$VENV" -name 'libblas.so.3' -path '*openseespylinux*' 2>/dev/null | head -1)")"
if [ -n "$OPS_LIB" ] && [ "$OPS_LIB" != "." ]; then
    export LD_LIBRARY_PATH="$OPS_LIB${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi

echo "[motor] Verificando OpenSeesPy y cli_entry.py..."
"$VENV/bin/python3" -c "import openseespy.opensees; print('[motor] OpenSeesPy OK')"
echo '{}' | "$VENV/bin/python3" cli_entry.py health
echo
echo "$HUELLA" > "$VENV/.motor-ok"
echo "[motor] Listo: $VENV"
