#!/bin/sh
# Instala (o repara) el motor Python/OpenSeesPy del servidor. Lo lanzan:
#   · PythonEngineController, al terminar la petición que encontró el motor faltante;
#   · `php artisan motor:instalar` (programado cada 10 min y a mano por SSH);
#   · el "Build command" de hPanel → Git, si está configurado.
# Idempotente: si un motor está al día con requirements.txt (marca .motor-ok) no hace nada.
#
# DÓNDE: fuera de lo que despliega Git (el autodeploy de Hostinger borra lo no versionado de
# public_html). Se prueban carpetas en orden:
#   MOTOR_VENV=<ruta>          → solo esa (la que fija PYTHON_ENGINE_VENV en .env);
#   MOTOR_VENVS=<a>:<b>:<c>    → esas, en orden (las que calcula app/Support/MotorPython.php);
#   sin nada                   → ~/motor-python/venv, <sitio>/motor-python/venv, python-backend/venv.
#
# CÓMO: un venv normal; si el hosting no deja crearlo (2026-11-28, Python 3.11.18 de CloudLinux:
# «Unable to symlink … Permission denied» al enlazar o copiar el ejecutable), un ENVOLTORIO: las
# librerías con `pip install --target` en <ruta>/lib/pythonX.Y/site-packages y <ruta>/bin/python3
# como un script de texto que ejecuta el Python del sistema con esa carpeta. No copia ni enlaza el
# binario, y para PHP es igual que un venv (misma ruta del ejecutable, misma carpeta de librerías).

set -e

cd "$(dirname "$0")/.."   # → python-backend/
MOTOR="$(pwd)"
HUELLA="$(sha1sum requirements.txt | cut -d' ' -f1)"
INICIO="${HOME:-$(cd ~ 2>/dev/null && pwd)}"
FORZAR=""; [ "$1" = "--forzar" ] && FORZAR=1
if [ -n "$MOTOR_VENV" ]; then
    CANDIDATAS="$MOTOR_VENV"
elif [ -n "$MOTOR_VENVS" ]; then
    CANDIDATAS="$MOTOR_VENVS"
else
    CANDIDATAS="$INICIO/motor-python/venv:$(cd "$MOTOR/../.." && pwd)/motor-python/venv:$MOTOR/venv"
fi

# ¿Alguno ya está al día? Entonces no hay nada que hacer.
if [ -z "$FORZAR" ]; then
    IFS=:
    for c in $CANDIDATAS; do
        if [ -x "$c/bin/python3" ] && [ -f "$c/.motor-ok" ] && [ "$(cat "$c/.motor-ok")" = "$HUELLA" ]; then
            echo "[motor] Al día: $c"
            exit 0
        fi
    done
    unset IFS
fi

# Una instalación a la vez (petición, programador y hPanel pueden coincidir). El candado vive en
# storage/ del sitio. Candado viejo (más de 30 min: una instalación que murió) se descarta.
CANDADO="${MOTOR_CANDADO:-$MOTOR/../storage/app/motor-python-build.lock}"
mkdir -p "$(dirname "$CANDADO")"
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
VER="$("$PYTHON" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
echo "[motor] Usando: $PYTHON ($("$PYTHON" --version 2>&1))"

# pip del sistema para el envoltorio: el del intérprete; si no trae, ensurepip o get-pip en ~/.local.
# PIP_BREAK_SYSTEM_PACKAGES: solo instala en la carpeta del motor o en ~/.local, nunca en el sistema
# (algunos Python marcan su entorno como gestionado externamente, PEP 668).
export PIP_BREAK_SYSTEM_PACKAGES=1
pip_del_sistema() {
    "$PYTHON" -m pip --version >/dev/null 2>&1 && return 0
    echo "[motor] El Python del sistema no trae pip: lo instalo para el usuario."
    "$PYTHON" -m ensurepip --user >/dev/null 2>&1 && "$PYTHON" -m pip --version >/dev/null 2>&1 && return 0
    T="$(mktemp -d)"
    if command -v curl >/dev/null 2>&1 && curl -fsSL https://bootstrap.pypa.io/get-pip.py -o "$T/get-pip.py"; then
        "$PYTHON" "$T/get-pip.py" --user -q >/dev/null 2>&1 || true
    fi
    rm -rf "$T"
    "$PYTHON" -m pip --version >/dev/null 2>&1
}

# Envoltorio en $1: librerías en lib/pythonX.Y/site-packages y bin/python3 de texto.
crear_envoltorio() {
    c="$1"
    SITE="$c/lib/python$VER/site-packages"
    rm -rf "$c" 2>/dev/null || true
    mkdir -p "$c/bin" "$SITE" || return 1
    cat > "$c/bin/python3" <<ENVOLTORIO
#!/bin/sh
# Motor de cálculo: Python del sistema con las librerías de esta carpeta (sin venv: el hosting no
# deja enlazar ni copiar el ejecutable). Generado por python-backend/deploy/hostinger_build.sh.
PYTHONPATH="$SITE\${PYTHONPATH:+:\$PYTHONPATH}" PYTHONNOUSERSITE=1 exec "$PYTHON" "\$@"
ENVOLTORIO
    chmod +x "$c/bin/python3" || return 1
    echo "$SITE" > "$c/.envoltorio"
    "$c/bin/python3" -c "import sys" >/dev/null 2>&1
}

# ── Elegir la carpeta y la forma (venv; si no se puede, envoltorio) ──
VENV=""
IFS=:
for c in $CANDIDATAS; do
    unset IFS
    if [ -z "$FORZAR" ] && [ -x "$c/bin/python3" ] && { [ -f "$c/.envoltorio" ] || "$c/bin/python3" -m pip --version >/dev/null 2>&1; }; then
        VENV="$c"; echo "[motor] Uso el existente: $c"; break
    fi
    [ -d "$c" ] && { echo "[motor] Motor dañado o incompleto en $c: se rehace."; rm -rf "$c" 2>/dev/null || true; }
    if ! mkdir -p "$(dirname "$c")" 2>/dev/null; then echo "[motor] No puedo crear $(dirname "$c"): sigo con la siguiente."; IFS=:; continue; fi
    echo "[motor] Creando virtualenv en $c ..."
    if "$PYTHON" -m venv "$c" 2>&1 && "$c/bin/python3" -m pip --version >/dev/null 2>&1; then
        VENV="$c"; break
    fi
    echo "[motor] El hosting no deja crear el venv en $c: uso un envoltorio del Python del sistema."
    if pip_del_sistema && crear_envoltorio "$c"; then
        VENV="$c"; break
    fi
    echo "[motor] Tampoco el envoltorio en $c: sigo con la siguiente."
    rm -rf "$c" 2>/dev/null || true
    IFS=:
done
unset IFS
if [ -z "$VENV" ]; then
    echo "[motor] ERROR: no pude preparar el motor en ninguna carpeta ($CANDIDATAS)." >&2
    exit 1
fi
rm -f "$VENV/.motor-ok"

echo "[motor] Instalando dependencias en $VENV ..."
if [ -f "$VENV/.envoltorio" ]; then
    # pip del sistema, a la carpeta del envoltorio (no toca el Python del sistema).
    "$PYTHON" -m pip install -q --upgrade --target "$(cat "$VENV/.envoltorio")" -r requirements.txt
else
    # pip como módulo: no depende del permiso ejecutable de venv/bin/pip.
    "$VENV/bin/python3" -m pip install --upgrade pip -q
    "$VENV/bin/python3" -m pip install -q -r requirements.txt
fi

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
