# python-backend/app.py
import os

# ============================================================
# 🔧 FIX: Limitar threads ANTES de cualquier import pesado
# ============================================================
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
# ============================================================

from flask import Flask, request, jsonify
from flask_cors import CORS
import copy
import traceback
import seismic_analysis as sa
import math
import os
import json
from design.column_interaction import (
    compute_pmm_surface,
    beta1_from_fc,
    normalize_design_code,
)
from design.column_ratio import curva_radial, MARGEN_GRUESO, ratio_pmm, ratios_gruesos
from design.column_slenderness import magnify_nonsway, minimum_eccentricity_variants
from design.column_shear import column_shear_design
from design.wall_section import construir_seccion
from design.wall_interaction import MODOS as MODOS_SUPERFICIE, superficie_pmm
from design.wall_ratio import malla_de_superficie, ratio_de_demanda


def _dump_seismic_payload_if_enabled(data, nombre="last_seismic_payload.json"):
    """Vuelca el payload sísmico recibido a disco para pruebas controladas
    (calibración vs ETABS, etc.). OPT-IN: se activa con la env var
    DUMP_SEISMIC_PAYLOAD=1 al arrancar Flask; en uso normal NO hace nada.
    Escribe _debug_payloads/last_seismic_payload.json (gitignored).
    (Es código de servidor: NO afecta el navegador ni recarga la página.)
    """
    print(f">>>>> DEBUG DUMP_SEISMIC_PAYLOAD visto por el worker = {os.environ.get('DUMP_SEISMIC_PAYLOAD')!r} <<<<<")
    if os.environ.get("DUMP_SEISMIC_PAYLOAD", "").strip().lower() not in ("1", "true", "on", "yes"):
        return
    try:
        out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_debug_payloads")
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, nombre)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False)
        print(f"DUMP: payload sismico guardado en {path}")
    except Exception as exc:
        print(f"AVISO: no se pudo volcar el payload sismico: {exc}")


def _dump_seismic_result_if_enabled(data, result):
    """Depuración TEMPORAL (2026-07-31) para el caso MODULO 5: vuelca las
    ramas X/Y crudas del RSA (base_shear_fx/fy, momentos) junto con la
    combinación SRSS final (la MISMA fórmula que el frontend usa en
    _buildEtabsStyleBaseShearRows, results.js — sin factor 0.3 extra: ya
    viene incorporado en spectrum_x/spectrum_y por caso) para comparar
    directo contra las tablas "Base Reactions" que exporta ETABS.
    OPT-IN: misma env var DUMP_SEISMIC_PAYLOAD=1. Escribe
    _debug_payloads/last_seismic_result.json (gitignored) y también
    imprime un resumen en la consola de Flask.
    QUITAR cuando se cierre project_modulo5_period_calibration (ver memoria).
    """
    if os.environ.get("DUMP_SEISMIC_PAYLOAD", "").strip().lower() not in ("1", "true", "on", "yes"):
        return
    try:
        seismic = (result or {}).get("seismic") or {}
        rx = seismic.get("x") or {}
        ry = seismic.get("y") or {}

        def _srss(a, b):
            a = float(a or 0.0)
            b = float(b or 0.0)
            return (a * a + b * b) ** 0.5

        TONF = 9806.65  # 1 tonf = 9806.65 N (mismo factor usado en todo el proyecto)

        fx_N = _srss(rx.get("base_shear_fx"), ry.get("base_shear_fx"))
        fy_N = _srss(rx.get("base_shear_fy"), ry.get("base_shear_fy"))
        mx_Nm = _srss(rx.get("base_moment_mx"), ry.get("base_moment_mx"))
        my_Nm = _srss(rx.get("base_moment_my"), ry.get("base_moment_my"))
        mz_Nm = _srss(rx.get("base_moment_mz"), ry.get("base_moment_mz"))

        spectrum_x = data.get("spectrum_x") or []
        spectrum_y = data.get("spectrum_y") or []
        modal_modes = ((result or {}).get("modal") or {}).get("modes") or []

        summary = {
            "spectrum_x_sample": spectrum_x[:8],
            "spectrum_y_sample": spectrum_y[:8],
            "num_modes": data.get("num_modes"),
            "combination": data.get("combination"),
            "damping_ratio": data.get("damping_ratio"),
            "branch_x": {
                "base_shear_fx_N": rx.get("base_shear_fx"),
                "base_shear_fy_N": rx.get("base_shear_fy"),
                "base_moment_mx_Nm": rx.get("base_moment_mx"),
                "base_moment_my_Nm": rx.get("base_moment_my"),
                "base_moment_mz_Nm": rx.get("base_moment_mz"),
            },
            "branch_y": {
                "base_shear_fx_N": ry.get("base_shear_fx"),
                "base_shear_fy_N": ry.get("base_shear_fy"),
                "base_moment_mx_Nm": ry.get("base_moment_mx"),
                "base_moment_my_Nm": ry.get("base_moment_my"),
                "base_moment_mz_Nm": ry.get("base_moment_mz"),
            },
            "combined_srss_tonf_tonfm": {
                "FX": fx_N / TONF,
                "FY": fy_N / TONF,
                "MX": mx_Nm / TONF,
                "MY": my_Nm / TONF,
                "MZ": mz_Nm / TONF,
            },
            "first_5_periods": [m.get("period") for m in modal_modes[:5]],
        }

        out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_debug_payloads")
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, "last_seismic_result.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(summary, fh, ensure_ascii=False, indent=2)

        print("DUMP: resultado sismico (resumen) guardado en", path)
        print(
            "DUMP RESULT: Combinado SRSS -> "
            f"FX={summary['combined_srss_tonf_tonfm']['FX']:.4f} tonf  "
            f"FY={summary['combined_srss_tonf_tonfm']['FY']:.4f} tonf  "
            f"MX={summary['combined_srss_tonf_tonfm']['MX']:.4f} tonf-m  "
            f"MY={summary['combined_srss_tonf_tonfm']['MY']:.4f} tonf-m  "
            f"MZ={summary['combined_srss_tonf_tonfm']['MZ']:.4f} tonf-m"
        )
    except Exception as exc:
        print(f"AVISO: no se pudo volcar el resultado sismico: {exc}")


app = Flask(__name__)
CORS(app)

# Intentar importar OpenSeesPy (soporta ambas versiones)
try:
    import openseespywin.opensees as ops

    OPENSEES_AVAILABLE = True
    print("OK: OpenSeesPyWin cargado correctamente")
except ImportError:
    try:
        import openseespy.opensees as ops

        OPENSEES_AVAILABLE = True
        print("OK: OpenSeesPy cargado correctamente")
    except ImportError as e:
        OPENSEES_AVAILABLE = False
        print(f"AVISO: OpenSeesPy no disponible: {e}")
        print("   El servidor funcionara en modo simulacion")


@app.route("/health", methods=["GET"])
def health_check():
    return jsonify(
        {
            "status": "healthy",
            "engine": "Flask",
            "opensees_available": OPENSEES_AVAILABLE,
        }
    )


@app.route("/api/opensees/status", methods=["GET"])
def opensees_status():
    return jsonify(
        {
            "status": "online" if OPENSEES_AVAILABLE else "offline",
            "opensees_available": OPENSEES_AVAILABLE,
            "message": (
                "OpenSeesPy disponible"
                if OPENSEES_AVAILABLE
                else "OpenSeesPy no instalado"
            ),
        }
    )


@app.route("/api/zapata/shell-design", methods=["POST"])
def zapata_shell_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/api/zapata/shell-combined-design", methods=["POST"])
def zapata_shell_combined_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_combined_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/api/zapata/shell-trapezoidal-design", methods=["POST"])
def zapata_shell_trapezoidal_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_trapezoidal_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/api/zapata/shell-l-design", methods=["POST"])
def zapata_shell_l_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_l_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


def run_zapata_shell_design(data):
    """Momento (M11/M22/M12) Y cortante (V13/V23) de referencia para una
    zapata AISLADA rectangular, via elementos finitos reales, en UNA sola
    llamada -- replica el flujo que usa el cliente en ETABS: Csuelo
    uniforme + apoyo puntual en la columna, bordes libres (ver
    python-backend/zapata_shell_solver.py:calcular_zapata_shell_completo).

    AGREGADO (ver conversacion): antes eran 2 endpoints separados
    (/shell-moment a malla 20x20, /shell-shear a malla 50x50) -- 2 solves
    de OpenSeesPy y 2 peticiones HTTP por zapata aislada. Se fusionaron en
    uno: el cortante ya necesitaba la malla fina, y una malla fina nunca
    perjudica al momento, asi que ahora ambos salen de UN solo solve.
    Con el dev server de Windows corriendo single-threaded (ver
    conversacion), esto corta a la mitad la cola de peticiones por zapata.

    Es un VALOR DE REFERENCIA que se muestra junto al Mu/cortante del
    metodo rigido del CAD (footingMoments.js/footingShear.js) -- Bloque 6
    (cortante) lo prefiere cuando esta disponible; Bloque 5 sigue usando
    el metodo rigido para el acero.
    """
    from zapata_shell_solver_aisladas import calcular_zapata_shell_completo

    Lx = float(data["Lx"])
    Ly = float(data["Ly"])
    q = float(data["q"])
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    columna_x = float(data.get("columna_x", Lx / 2))
    columna_y = float(data.get("columna_y", Ly / 2))
    # SUPUESTO cuando la columna no tiene seccion asignada en el CAD -- ver
    # conversacion: sin el tamano real de columna, el momento/cortante
    # justo en el nodo de apoyo es una singularidad matematica sin sentido
    # fisico: se evalua en la CARA (momento) o seccion critica (cortante)
    # de una columna asumida (practica estandar ACI 318/E.060).
    columna_bx = float(data.get("columna_bx") or 0.30)
    columna_by = float(data.get("columna_by") or 0.30)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)  # ~ f'c 210 kg/cm2

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)  # Ec = 15000*sqrt(f'c), E.060
        E_tonf_m2 = Ec_kgf_cm2 * 10  # 1 kgf/cm2 = 10 Tonf/m2

    # 50x50 por defecto -- el cortante necesita esta malla fina para
    # converger (a 20x20 subestima la fuerza total ~15%); el momento sale
    # igual de bien o mejor con ella, asi que aplica a ambos.
    nx = int(data.get("nx") or 50)
    ny = int(data.get("ny") or 50)

    r = calcular_zapata_shell_completo(
        Lx=Lx, Ly=Ly, h=h, E=E_tonf_m2, nu=nu, q=q,
        columna_x=columna_x, columna_y=columna_y,
        fpc_mpa=fpc_mpa,
        columna_bx=columna_bx, columna_by=columna_by,
        recubrimiento=recubrimiento,
        nx=nx, ny=ny,
    )

    campo = {
        "x": r.pop("campo_x"), "y": r.pop("campo_y"),
        "Mx": r.pop("campo_mx"), "My": r.pop("campo_my"), "Mxy": r.pop("campo_mxy"),
        "V13": r.pop("campo_v13"), "V23": r.pop("campo_v23"),
        "MMax": r.pop("campo_mmax"), "MMin": r.pop("campo_mmin"), "VMax": r.pop("campo_vmax"),
    }

    advertencia = "Columna asumida ({:.0f}x{:.0f}cm) si el CAD no tenia seccion real asignada -- valor de referencia, no de diseno. Cortante validado solo para zapatas centradas (caso F8 4x2m: 2.4-4.6% vs ETABS real); zapatas descentradas sin validar.".format(
        columna_bx * 100, columna_by * 100
    )
    # AGREGADO (ver conversacion, "Region D en aisladas", caso real F19):
    # Mx_diseno/My_diseno vienen en None cuando esa columna esta cerca de
    # un borde libre (mismo criterio 2*d que la combinada) -- se avisa
    # explicitamente para que el usuario sepa que debe mirar el metodo
    # rigido en vez de asumir que "no hay dato" es un error.
    md = r["momento_diseno"]
    if md.get("Mx_region_d") or md.get("My_region_d"):
        ejes = ", ".join(
            eje for eje, flag in (("Mx", md.get("Mx_region_d")), ("My", md.get("My_region_d"))) if flag
        )
        advertencia += " La columna esta muy cerca de (o sobre) un borde libre (Region D, volado menor que el peralte efectivo) -- {} no tiene valor FEM confiable ahi, usar el metodo rigido (Bloque 3) para ese eje.".format(ejes)

    return {
        "success": True,
        "momentoDiseno": r["momento_diseno"],
        "cortanteDiseno": r["cortante_diseno"],
        "campo": campo,
        "advertencia": advertencia,
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # aislada rectangular, validada 8/8 componentes.
        "validadoEtabs": True,
    }


def run_zapata_shell_combined_design(data):
    """Momento (M11/M22) de referencia para una zapata COMBINADA (viga recta,
    2+ columnas alineadas), via elementos finitos reales -- ver
    python-backend/zapata_shell_solver.py:calcular_zapata_shell_combinada.

    AGREGADO (ver conversacion, caso real F12): a diferencia de la aislada,
    la cara de columna que queda cerca de un borde LIBRE (volado neto menor
    al peralte efectivo d) cae en una "region D" (ACI 318 R23.2.3) donde
    NINGUN elemento de placa (delgado o grueso, se probaron ambos, incluido
    un elemento de mayor orden ShellMITC9) da un valor confiable -- ver
    calcular_zapata_shell_combinada() para el detalle. Esas caras vienen con
    'Mx_cara_*_region_d': true y su momento en null; el llamador (CAD) debe
    usar el metodo rigido (computeContinuousBeamMoment, footingMoments.js)
    para esa cara puntual en vez de este valor FEM.
    """
    from zapata_shell_solver_combinadas import calcular_zapata_shell_combinada

    Lx = float(data["Lx"])
    Ly = float(data["Ly"])
    q = float(data["q"])
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)

    columnas = [
        {
            "x": float(c["x"]), "y": float(c["y"]),
            "bx": float(c.get("bx") or 0.30), "by": float(c.get("by") or 0.30),
        }
        for c in (data.get("columnas") or [])
    ]
    if len(columnas) < 2:
        return {"success": False, "error": "Se necesitan al menos 2 columnas para una zapata combinada."}

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)
        E_tonf_m2 = Ec_kgf_cm2 * 10

    nx = int(data.get("nx") or 50)
    ny = int(data.get("ny") or 50)

    r = calcular_zapata_shell_combinada(
        Lx=Lx, Ly=Ly, h=h, E=E_tonf_m2, nu=nu, q=q,
        columnas=columnas,
        nx=nx, ny=ny,
        recubrimiento=recubrimiento,
    )

    # AGREGADO (ver conversacion, "8 componentes en combinadas" 2026-08-31):
    # mismo formato de "campo" (arrays paralelos x/y/Mx/My/Mxy/V13/V23/
    # MMax/MMin/VMax) que ya usa run_zapata_shell_design() para aisladas --
    # `resultados` viene como lista de dicts (uno por nodo), se convierte
    # aca para que el frontend (zapataMomentLayer.js) pueda tratar ambos
    # tipos de zapata con el mismo codigo de lectura.
    resultados = r["resultados"]
    campo = {
        "x": [e["x"] for e in resultados], "y": [e["y"] for e in resultados],
        "Mx": [e["Mx"] for e in resultados], "My": [e["My"] for e in resultados],
        "Mxy": [e["Mxy"] for e in resultados],
        "V13": [e["V13"] for e in resultados], "V23": [e["V23"] for e in resultados],
        "MMax": [e["MMax"] for e in resultados], "MMin": [e["MMin"] for e in resultados],
        "VMax": [e["VMax"] for e in resultados],
    }

    return {
        "success": True,
        "momentosPorColumna": r["momentos_por_columna"],
        "mxHogging": r["Mx_hogging"],
        "myHogging": r["My_hogging"],
        "d": r["d"],
        "campo": campo,
        "advertencia": "Valor de referencia por elementos finitos (ShellDKGQ). Caras de columna cerca de un borde libre (volado < peralte efectivo) se marcan 'region_d' y no traen momento FEM -- usar el metodo rigido ahi. Lado del vano (hacia la columna vecina) puede diferir de ETABS 20-30% (limitacion conocida, ver documentacion del proyecto). El campo completo (M11/M22/M12/MMax/MMin/V13/V23/VMax) es una envolvente FEM para el Diagrama de Resultantes -- V23 (direccion transversal) es mas ruidoso que el resto en zapatas angostas, ver documentacion.",
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # combinada rectangular, re-confirmada precisa en los 8 componentes
        # contra F12/F10 (ver memoria del proyecto).
        "validadoEtabs": True,
    }


def run_zapata_shell_trapezoidal_design(data):
    """Momento (Mx/My) de referencia para zapata combinada TRAPEZOIDAL (2+
    columnas, ancho lineal entre B0 en x=0 y B1 en x=L) -- ver
    python-backend/zapata_shell_solver.py:calcular_zapata_shell_trapezoidal_combinada.

    Mismo principio y mismos umbrales de region D/vanos cortos/BPR que
    calcular_zapata_shell_combinada (ver esa funcion) -- adaptados a que el
    ancho ya no es constante via un cambio de variable (xi, eta)=(x, 2y/B(x))
    derivado analiticamente (ver conversacion), verificado exacto contra la
    version rectangular en el caso degenerado B0=B1.

    'columnas' llega con 'y' en el mismo sistema local CRUDO (sin restar
    ninguna linea central) que 'poligono' -- ver computeTrapezoidalFooting
    Geometry en footingMoments.js, que arma ese sistema local a partir de
    la geometria real del poligono antes de llamar a este endpoint.

    'poligono' (AGREGADO, ver conversacion "zapata trapezoidal ancho casi
    constante" 2026-09-05): [{x,y},...] opcional en ese mismo sistema
    local -- si se envia, el solver MUESTREA el ancho real ahi en vez de
    asumir B0+B'x (necesario para footings cuyo ancho no varia
    linealmente en toda la longitud, ver zapata_shell_solver.py).
    """
    from zapata_shell_solver_combinadas import calcular_zapata_shell_trapezoidal_combinada

    L = float(data["L"])
    B0 = float(data["B0"])
    B1 = float(data["B1"])
    q = float(data["q"])
    poligono_raw = data.get("poligono") or None
    poligono = None
    if poligono_raw:
        poligono = [
            (float(p["x"]), float(p["y"])) if isinstance(p, dict) else (float(p[0]), float(p[1]))
            for p in poligono_raw
        ]
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)

    columnas = [
        {
            "x": float(c["x"]), "y": float(c.get("y") or 0.0),
            "bx": float(c.get("bx") or 0.30), "by": float(c.get("by") or 0.30),
        }
        for c in (data.get("columnas") or [])
    ]
    if len(columnas) < 2:
        return {"success": False, "error": "Se necesitan al menos 2 columnas para una zapata combinada."}

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)
        E_tonf_m2 = Ec_kgf_cm2 * 10

    nx = int(data.get("nx") or 60)
    ny = int(data.get("ny") or 24)

    r = calcular_zapata_shell_trapezoidal_combinada(
        L=L, B0=B0, B1=B1, h=h, E=E_tonf_m2, nu=nu, q=q,
        columnas=columnas,
        nx=nx, ny=ny,
        recubrimiento=recubrimiento,
        poligono=poligono,
    )

    # AGREGADO (ver conversacion, "8 componentes"/"orientacion trapezoidal"
    # 2026-08-31): campo M11/M22/M12/MMax/MMin para el Diagrama de
    # Resultantes -- validado con datos reales de ETABS (F18: +4.6%/-4.3%/
    # -20.6% de mediana) DESPUES de encontrar y aplicar un ajuste de signo
    # (ver comentario en zapata_shell_solver.py, es un parche empirico
    # sobre una causa raiz no identificada del todo -- se sospecha una
    # limitacion de la libreria de elementos finitos con elementos
    # trapezoidales distorsionados, no un error de formula propio,
    # verificado con una derivacion matematica completa e independiente).
    #
    # AGREGADO (ver conversacion, "completar cortante trapezoidal"
    # 2026-09-06): V13/V23/VMax -- antes no resueltos para esta malla (ver
    # zapata_shell_solver.py para la derivacion completa: misma relacion
    # de equilibrio de placas ya validada en las demas formas, pasada por
    # la regla de la cadena xi/eta). Signo CONFIRMADO invertido contra
    # ETABS real (caso F2) y ya corregido en el solver.
    resultados = r["resultados"]
    campo = {
        "x": [e["x"] for e in resultados], "y": [e["y"] for e in resultados],
        "Mx": [e["Mx"] for e in resultados], "My": [e["My"] for e in resultados],
        "Mxy": [e["Mxy"] for e in resultados],
        "MMax": [e["MMax"] for e in resultados], "MMin": [e["MMin"] for e in resultados],
        "V13": [e["V13"] for e in resultados], "V23": [e["V23"] for e in resultados],
        "VMax": [e["VMax"] for e in resultados],
    }

    return {
        "success": True,
        "momentosPorColumna": r["momentos_por_columna"],
        "d": r["d"],
        "campo": campo,
        "advertencia": "Valor de referencia por elementos finitos (ShellDKGQ), zapata trapezoidal. Caras de columna cerca de un borde libre o de una columna vecina cercana ('region D'/'vano corto') no traen momento Mx FEM -- usar el metodo rigido ahi. My_bpr_diseno (franja efectiva de Bowles) esta disponible siempre. Validado contra un caso real de ETABS (F18 y F2): M11 dentro de -20% a +5% de mediana en la mayoria de puntos probados. Cortante (V13/V23/VMax) recien agregado y validado en signo contra un caso real (F2).",
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # este flag es lo que el frontend usa para decidir si mostrar el
        # badge verde o uno de "experimental" -- NO inferir desde el texto
        # de advertencia (fragil). Trapezoidal: validado contra F18 y F2.
        "validadoEtabs": True,
    }


def run_zapata_shell_l_design(data):
    """Momento (Mx/My) de referencia para zapata combinada en L -- ver
    python-backend/zapata_shell_solver.py:calcular_zapata_shell_L_combinada.

    Malla RECTANGULAR completa sobre el bounding box, sin crear elementos
    en el rincon faltante (mas simple que 2 mallas cosidas -- ver docstring
    de esa funcion). SIN region D/vanos cortos/BPR todavia (version base) --
    el rincon INTERIOR de la L es una singularidad de esfuerzo geometrica
    real (esquina reentrante), distinta a la de un borde recto, pendiente
    de investigar con datos reales antes de poder suprimirla como se hace
    con las demas formas.
    """
    from zapata_shell_solver_combinadas import calcular_zapata_shell_L_combinada

    Lx = float(data["Lx"])
    Ly = float(data["Ly"])
    notch_x = float(data["notchX"])
    notch_y = float(data["notchY"])
    notch_es_max_x = bool(data["notchEsMaxX"])
    notch_es_max_y = bool(data["notchEsMaxY"])
    q = float(data["q"])
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)

    columnas = [
        {
            "x": float(c["x"]), "y": float(c["y"]),
            "bx": float(c.get("bx") or 0.30), "by": float(c.get("by") or 0.30),
        }
        for c in (data.get("columnas") or [])
    ]
    if len(columnas) < 2:
        return {"success": False, "error": "Se necesitan al menos 2 columnas para una zapata combinada."}

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)
        E_tonf_m2 = Ec_kgf_cm2 * 10

    nx = int(data.get("nx") or 60)
    ny = int(data.get("ny") or 60)

    try:
        r = calcular_zapata_shell_L_combinada(
            Lx=Lx, Ly=Ly,
            notch_x=notch_x, notch_y=notch_y,
            notch_es_max_x=notch_es_max_x, notch_es_max_y=notch_es_max_y,
            h=h, E=E_tonf_m2, nu=nu, q=q,
            columnas=columnas,
            nx=nx, ny=ny,
            recubrimiento=recubrimiento,
        )
    except ValueError as e:
        return {"success": False, "error": str(e)}

    # AGREGADO (ver conversacion, "8 componentes"/"pendientes tecnicos"
    # 2026-08-31): campo M11/M22/M12/MMax/MMin/V13/V23/VMax completo --
    # esta forma SI tiene cortante resuelto (misma malla rectangular
    # uniforme que calcular_zapata_shell_combinada, sin ninguna
    # transformacion de coordenadas -- se aplico el mismo fix de signo de
    # M12 y la misma formula de Qx/Qy ya confirmados ahi, verificado con un
    # caso de control degenerado -- notch de area cero -- que da resultados
    # IDENTICOS a la funcion rectangular en Mx/My/Mxy/V13/V23). Sin
    # embargo, a diferencia de rectangular/trapezoidal, esta forma NUNCA se
    # comparo contra un caso real de ETABS -- el caso de control confirma
    # consistencia interna, no precision real contra ETABS.
    resultados = r["resultados"]
    campo = {
        "x": [e["x"] for e in resultados], "y": [e["y"] for e in resultados],
        "Mx": [e["Mx"] for e in resultados], "My": [e["My"] for e in resultados],
        "Mxy": [e["Mxy"] for e in resultados],
        "MMax": [e["MMax"] for e in resultados], "MMin": [e["MMin"] for e in resultados],
        "V13": [e["V13"] for e in resultados], "V23": [e["V23"] for e in resultados],
        "VMax": [e["VMax"] for e in resultados],
    }

    return {
        "success": True,
        "momentosPorColumna": r["momentos_por_columna"],
        "d": r["d"],
        "campo": campo,
        "advertencia": "Valor de referencia por elementos finitos (ShellDKGQ), zapata en L -- extension EXPERIMENTAL. Ya incluye region D (oculta el momento cuando una columna esta cerca de un borde libre O del vertice del rincon reentrante -- confirmado con pruebas propias que ese vertice no agrega una singularidad nueva, solo la misma de apoyo puntual cerca de borde libre, duplicada). Todavia SIN BPR para la columna de esquina (sin formula con respaldo de libro). El campo completo (incluido cortante) se valido con un caso de control interno (identico a la version rectangular en el caso degenerado). Comparado ademas contra un primer caso real de ETABS (F1): concordancia razonable en la zona de vano amplio, pero peor en un tramo pequeno (~4x4m) rodeado por 4 columnas -- todavia SIN alcanzar el nivel de validacion de rectangular/trapezoidal (F12/F10/F18/F2).",
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # False a proposito -- ver advertencia arriba, comparacion real
        # existe (F1) pero con zonas de acuerdo pobre, no llega al nivel de
        # las demas formas.
        "validadoEtabs": False,
    }


@app.route("/api/zapata/shell-poligono-design", methods=["POST"])
def zapata_shell_poligono_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_poligono_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


def run_zapata_shell_poligono_design(data):
    """Momento (Mx/My) de referencia para zapata AISLADA de forma NO
    rectangular (triangular, trapezoidal, poligono simple convexo) -- ver
    python-backend\\zapata_shell_solver.py:calcular_zapata_shell_poligono_aislado.

    Reemplaza al metodo rigido (Bloque 3, computeIsolatedFootingMoment en
    footingMoments.js) para estas formas -- se confirmo con datos reales
    (ver documentacion del proyecto) que el metodo rigido (2 voladizos
    independientes de ancho constante) da errores de 49% a 519% contra
    ETABS real en estas geometrias, porque el ancho de la zapata varia a
    lo largo del voladizo. El FEM (ShellDKGT, malla en abanico desde el
    primer vertice) valido contra los mismos casos reales: 1-16% de error.

    `puntos` debe venir en orden (poligono simple); se triangula "en
    abanico" desde `puntos[0]` -- valido para poligonos convexos (triangulo
    y trapecio real siempre lo son). Si la columna cae fuera de esa
    triangulacion (forma no convexa, o columna fuera de la zapata),
    devuelve success:False en vez de romper el pipeline.

    NO calcula cortante -- Bloque 6 sigue usando el metodo rigido para
    estas formas (misma decision ya tomada para la L combinada).
    """
    from zapata_shell_solver_aisladas import calcular_zapata_shell_poligono_aislado

    puntos = data.get("puntos") or []
    if len(puntos) < 3:
        return {"success": False, "error": "Se necesitan al menos 3 vertices."}

    # AGREGADO (ver conversacion, "zapatas recortadas", Etapa 2): huecos NO
    # soportados aca todavia -- la malla se arma en abanico desde puntos[0]
    # (ver docstring de calcular_zapata_shell_poligono_aislado), lo que
    # requiere que la forma sea convexa; un hueco interior vuelve el
    # poligono no-convexo desde CUALQUIER apice, asi que necesitaria una
    # retriangulacion distinta (ear-clipping con soporte de huecos), no
    # hecha todavia. Se avisa explicito en vez de ignorar el campo en
    # silencio y devolver un resultado sin el hueco.
    if data.get("huecos"):
        return {
            "success": False,
            "error": (
                "Zapatas aisladas (1 columna) con huecos todavia no estan soportadas -- "
                "la malla en abanico requiere un poligono convexo. Si la zapata tiene 2+ "
                "columnas, usa el endpoint combinado (si soporta huecos)."
            ),
        }

    columna_x = float(data["columnaX"])
    columna_y = float(data["columnaY"])
    columna_bx = float(data.get("columnaBx") or 0.30)
    columna_by = float(data.get("columnaBy") or 0.30)
    q = float(data["q"])
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)
    n = int(data.get("n") or 40)

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)
        E_tonf_m2 = Ec_kgf_cm2 * 10

    try:
        r = calcular_zapata_shell_poligono_aislado(
            puntos=puntos,
            columna_x=columna_x, columna_y=columna_y,
            columna_bx=columna_bx, columna_by=columna_by,
            h=h, E=E_tonf_m2, nu=nu, q=q,
            n=n,
            recubrimiento=recubrimiento,
        )
    except ValueError as e:
        return {"success": False, "error": str(e)}

    # AGREGADO (ver conversacion, "8 componentes" 2026-08-31): campo
    # M11/M22/M12/MMax/MMin (validado con datos reales de ETABS, F16:
    # -2% a 0% de mediana) para el Diagrama de Resultantes -- MISMO formato
    # que el endpoint rectangular.
    # RE-AGREGADO (ver conversacion, "calibrar los 8 componentes en
    # triangular aislada"): V13/V23/VMax se habian quitado antes porque un
    # primer intento contra F16 no dio un resultado confiable -- se
    # reactivan a pedido para poder recalibrarlos con casos reales nuevos
    # (mismo criterio ya usado en combinadas: exponer con advertencia clara
    # en vez de ocultar, y corregir con evidencia real en vez de a ciegas).
    campo = {
        "x": r["campo_x"], "y": r["campo_y"],
        "Mx": r["campo_mx"], "My": r["campo_my"], "Mxy": r["campo_mxy"],
        "MMax": r["campo_mmax"], "MMin": r["campo_mmin"],
        "V13": r["campo_v13"], "V23": r["campo_v23"], "VMax": r["campo_vmax"],
    }

    return {
        "success": True,
        "momentoDiseno": r["momento_diseno"],
        "d": r["d"],
        "campo": campo,
        "advertencia": "Valor de referencia por elementos finitos (ShellDKGT, malla en abanico), zapata aislada de forma no rectangular. Reemplaza al metodo rigido para esta forma (ya confirmado con datos reales que da errores grandes, 49-519%). M11/M22/M12/MMax/MMin validados con un caso real (F2, 224 puntos de la tabla cruda de ETABS): 0 errores de signo, -2.3% a 0.0% de mediana -- el flip de signo que tenia antes esta funcion se quito por ser incorrecto (copiado por analogia de otra funcion, nunca revalidado). V13/V23/VMax EN CALIBRACION: mejoraron mucho tras corregir el signo de M (V23 -5.6% de mediana, VMax -9.7%, ambos con signo mayormente correcto; V13 todavia subestima ~40% de forma consistente, sin explicacion confirmada) -- Bloque 6 (diseno) sigue usando el metodo rigido para el cortante hasta terminar de refinar V13.",
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # momento validado (F16); cortante todavia NO (ver advertencia) --
        # False a proposito, aunque el momento si este validado, para que
        # el badge no prometa mas de lo que hoy se puede confiar.
        "validadoEtabs": False,
    }


@app.route("/api/zapata/shell-poligono-combinada-design", methods=["POST"])
def zapata_shell_poligono_combinada_design_endpoint():
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no está disponible"}), 503

    try:
        result = run_zapata_shell_poligono_combinada_design(request.json or {})
        return jsonify(result)
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


def run_zapata_shell_poligono_combinada_design(data):
    """Momento (M11/M22/M12) de referencia para una LOSA DE CIMENTACION
    (zapata combinada con columnas en CUALQUIER posicion 2D, contorno
    poligonal arbitrario) -- ver python-backend/zapata_shell_solver.py:
    calcular_zapata_shell_poligono_combinada (FASE 1, ver docstring ahi
    para el detalle completo: apoyo SIEMPRE rigido, Region D solo oculta
    el momento de diseno -- no decide el apoyo, y soporte de carga NO
    uniforme via `qNube`).

    A diferencia de combinada/L (Lx/Ly + columnas relativas a un bounding
    box), esta recibe el contorno REAL en coordenadas GLOBALES (`puntos`)
    y columnas tambien GLOBALES -- el solver hace su propia localizacion
    interna (resta minX/minY), que se devuelve en la respuesta para que
    el llamador pueda volver a globalizar el campo (mismo patron que
    origin_x/origin_y en la L, pero calculado aca en vez de en el
    llamador, porque el poligono real no tiene un "origen de bounding
    box" natural como si lo tiene el rincon L).

    Carga no uniforme -- 2 fuentes posibles, en orden de prioridad (ver
    conversacion "investiga" 2026-09-05, tras confirmar en el navegador
    real que la nube aproximada por si sola no alcanza -- ver mas abajo):
      1. `qZonas` (la mas precisa): [{puntos:[...], q:...}, ...] -- UNA
         zona por cada pieza REAL del grupo (ej. cada AREA de "Divide
         Shells" que el usuario fusiono al calcular), con la carga de
         area REALMENTE asignada a ESA pieza en el modelo (import de
         .e2k: `AREALOAD ... LC "csuelo" FVAL ...`, ya guardado en
         `area.areaLoads[]` por el importador -- no hace falta que el
         usuario haga nada nuevo, el dato ya estaba ahi). Cada elemento
         de malla usa la zona que lo contiene (point-in-polygon exacto).
      2. `qNube` (respaldo, menos preciso): nube de presion {x:[...],
         y:[...], q:[...]} -- envolvente puntual de la presion de
         contacto ya calculada por el metodo rigido (P/A+-M*c/I,
         /zapatas2), usada por vecino mas cercano donde `qZonas` no cubre
         el punto (ej. una pieza sin carga de area asignada).
    Se probo primero SOLO con `qNube` contra un caso real (mat de 21
    piezas): dio buena precision (<8%) usando los valores REALES
    extraidos a mano del .e2k para validar, pero en el navegador real
    -- sin extraerlos a mano, solo con la presion RIGIDA automatica,
    casi uniforme porque la excentricidad de la carga es chica -- volvio
    a dar 15-25% de error, similar al caso sin corregir. La carga real
    del cliente varia harto por zona (4.33 a 6.52 Tn/m2) porque el
    metodo rigido no captura bien esa variacion en un mat grande e
    irregular -- por eso ahora se prioriza leer la carga YA ASIGNADA a
    cada pieza real (`qZonas`), en vez de solo la presion derivada.
    `q` sigue siendo obligatorio como valor de respaldo final (si NI
    `qZonas` NI `qNube` cubren un punto, y para mensajes).
    """
    from zapata_shell_solver_combinadas import calcular_zapata_shell_poligono_combinada, _punto_en_poligono

    puntos_in = data.get("puntos") or []
    if len(puntos_in) < 3:
        return {"success": False, "error": "Se necesitan al menos 3 vertices."}
    poligono = [
        (float(p["x"]), float(p["y"])) if isinstance(p, dict) else (float(p[0]), float(p[1]))
        for p in puntos_in
    ]

    columnas_in = data.get("columnas") or []
    # AGREGADO (ver conversacion, "zapata_1_columna", 2026-09-12): este
    # endpoint tambien atiende ahora la aislada de 1 columna CON hueco
    # (foundation.js la redirige aca -- el camino aislado normal, malla en
    # abanico, no soporta huecos). calcular_zapata_shell_poligono_combinada
    # (el solver) no tiene ningun supuesto de "2+ columnas" (Region D es
    # contra el CONTORNO, no contra otra columna) -- confirmado leyendo el
    # codigo antes de bajar este minimo de 2 a 1.
    if len(columnas_in) < 1:
        return {"success": False, "error": "Se necesita al menos 1 columna."}
    columnas = [
        {
            "x": float(c["x"]), "y": float(c["y"]),
            "bx": float(c.get("bx") or 0.30), "by": float(c.get("by") or 0.30),
        }
        for c in columnas_in
    ]

    # AGREGADO (ver conversacion, "zapatas recortadas", Etapa 2): huecos
    # opcionales, en coordenadas GLOBALES (mismo sistema que `puntos` y
    # `columnas`) -- [[{x,y},...], ...] o [[[x,y],...], ...]. Sin este
    # campo (o vacio) el comportamiento es identico a antes.
    huecos_in = data.get("huecos") or []
    huecos = [
        [
            (float(p["x"]), float(p["y"])) if isinstance(p, dict) else (float(p[0]), float(p[1]))
            for p in hueco
        ]
        for hueco in huecos_in
        if len(hueco) >= 3
    ]

    q = float(data["q"])
    h = float(data.get("h") or 0.40)
    nu = float(data.get("nu") or 0.2)
    recubrimiento = float(data.get("recubrimiento") or 0.075)
    fpc_mpa = float(data.get("fpcMPa") or 21.0)
    nx = int(data.get("nx") or 60)
    ny = int(data.get("ny") or 60)

    if data.get("E"):
        E_tonf_m2 = float(data["E"])
    else:
        fpc_kgf_cm2 = fpc_mpa * 10.19716
        Ec_kgf_cm2 = 15000 * (fpc_kgf_cm2 ** 0.5)
        E_tonf_m2 = Ec_kgf_cm2 * 10

    minX = min(p[0] for p in poligono)
    minY = min(p[1] for p in poligono)

    # PRIORIDAD 1 -- zonas exactas (carga REAL asignada a cada pieza, ver
    # docstring "Carga no uniforme").
    zonas = []
    for z in (data.get("qZonas") or []):
        puntos_zona = z.get("puntos") or []
        q_zona = z.get("q")
        if len(puntos_zona) < 3 or q_zona is None:
            continue
        poligono_zona = [
            (float(p["x"]), float(p["y"])) if isinstance(p, dict) else (float(p[0]), float(p[1]))
            for p in puntos_zona
        ]
        zonas.append((poligono_zona, float(q_zona)))

    # PRIORIDAD 2 -- nube aproximada (respaldo, ver docstring).
    nube = data.get("qNube") or {}
    nube_x, nube_y, nube_q = nube.get("x"), nube.get("y"), nube.get("q")
    tiene_nube = bool(nube_x and nube_y and nube_q and len(nube_x) == len(nube_y) == len(nube_q))
    if tiene_nube:
        nube_x = [float(v) for v in nube_x]
        nube_y = [float(v) for v in nube_y]
        nube_q = [float(v) for v in nube_q]

    q_por_elemento = None
    if zonas or tiene_nube:
        def q_por_elemento(xl, yl):
            xg, yg = xl + minX, yl + minY
            for poligono_zona, q_zona in zonas:
                if _punto_en_poligono(xg, yg, poligono_zona):
                    return q_zona
            if tiene_nube:
                mejor_i, mejor_d2 = 0, None
                for i in range(len(nube_x)):
                    d2 = (nube_x[i] - xg) ** 2 + (nube_y[i] - yg) ** 2
                    if mejor_d2 is None or d2 < mejor_d2:
                        mejor_i, mejor_d2 = i, d2
                if mejor_d2 is not None:
                    return nube_q[mejor_i]
            return q

    try:
        r = calcular_zapata_shell_poligono_combinada(
            poligono=poligono,
            h=h, E=E_tonf_m2, nu=nu, q=q,
            columnas=columnas,
            nx=nx, ny=ny,
            recubrimiento=recubrimiento,
            q_por_elemento=q_por_elemento,
            huecos=huecos,
        )
    except ValueError as e:
        return {"success": False, "error": str(e)}

    resultados = r["resultados"]
    campo = {
        "x": [e["x"] for e in resultados], "y": [e["y"] for e in resultados],
        "Mx": [e["Mx"] for e in resultados], "My": [e["My"] for e in resultados],
        "Mxy": [e["Mxy"] for e in resultados],
        "MMax": [e["MMax"] for e in resultados], "MMin": [e["MMin"] for e in resultados],
        "V13": [e["V13"] for e in resultados], "V23": [e["V23"] for e in resultados],
        "VMax": [e["VMax"] for e in resultados],
    }

    # AGREGADO (ver conversacion, "implementar solo con hueco" 2026-09-10):
    # cuando la zapata tiene hueco, el solver usa una malla CONFORME al
    # corte (triangulacion restringida + ShellDKGT) en vez de la grilla
    # estructurada -- distinto elemento y distinta extraccion, la
    # advertencia lo refleja.
    es_conforme = r.get("metodo") == "conforme"
    _shear = (
        "V13/V23/VMax son REFERENCIALES (rotulados '(ref.)' en el selector). Salen de un SEGUNDO "
        "analisis con ASDShellQ4 (cortante constitutivo del elemento, el mismo tipo que reporta "
        "ETABS -- se verifico que el V de ETABS NO es la divergencia de su propio M). Lejos de "
        "apoyos y cortes calzan bien (~0.5 de error mediano vs ETABS); dentro de ~0.7 m de una "
        "columna o de un vertice de corte el cortante de una placa Kirchhoff no reproduce el de la "
        "Mindlin de ETABS (singularidad real, ~2-10x). Para diseno de cortante gobierna el Bloque 6 "
        "(punzonamiento + unidireccional, metodo rigido validado), NO este campo."
    )
    if es_conforme:
        advertencia = (
            "Valor de referencia por elementos finitos, losa de cimentacion con columnas en cuadricula 2D. "
            "Momento (M11/M22/M12) de ShellDKGT sobre malla CONFORME al hueco (respeta el borde real del corte, "
            "no una escalera), extraido de un ajuste polinomico cubico local -- M11 mejora 2-4x cerca del hueco "
            "vs. la grilla estructurada, validado contra 2 casos reales de ETABS. Apoyo de columna SIEMPRE "
            "rigido. " + _shear + " Sin respaldo por metodo rigido tipo viga continua."
        )
    else:
        advertencia = (
            "Valor de referencia por elementos finitos (ShellDKGQ), losa de cimentacion con columnas en cuadricula 2D "
            "sobre un contorno arbitrario. Apoyo de columna SIEMPRE rigido (confirmado necesario contra un caso real "
            "-- no el modelo hibrido que usan combinada/L). Momento validado contra un caso real de ETABS (<8% de "
            "error) usando la presion de contacto real por zona, no uniforme. " + _shear + " Sin respaldo por "
            "metodo rigido tipo viga continua (no aplica a una cuadricula 2D)."
        )

    return {
        "success": True,
        "momentosPorColumna": r["momentos_por_columna"],
        "d": r["d"],
        "minX": r["minX"], "minY": r["minY"],
        "campo": campo,
        "metodo": r.get("metodo", "estructurada"),
        "advertencia": advertencia,
        # AGREGADO (ver conversacion, badge "Validado vs. ETABS" del modal):
        # validado <8% de error contra un caso real (ver advertencia).
        "validadoEtabs": True,
    }


@app.route("/api/analyze", methods=["POST"])
def analyze():
    """Endpoint principal de análisis"""

    if not OPENSEES_AVAILABLE:
        return (
            jsonify(
                {
                    "success": False,
                    "error": "OpenSeesPy no está disponible",
                    "message": "El servidor está en modo simulación",
                }
            ),
            503,
        )

    try:
        data = request.json
        print(f"\n📥 Análisis recibido:")
        print(f"   Nodos: {len(data.get('nodes', []))}")
        print(f"   Elementos: {len(data.get('elements', []))}")

        # Ejecutar análisis con OpenSees
        results = run_opensees_analysis(data)

        print(f"✅ Análisis completado exitosamente")
        return jsonify(results)

    except Exception as e:
        print(f"❌ Error en análisis: {e}")
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/api/analyze-3d", methods=["POST"])
def analyze_3d():
    """Análisis 3D completo con OpenSeesPy"""

    if not OPENSEES_AVAILABLE:
        return (
            jsonify({"success": False, "error": "OpenSeesPy no está disponible"}),
            503,
        )

    try:
        data = request.json
        print(f"\n📥 Análisis 3D recibido:")
        print(f"   Nodos: {len(data.get('nodes', []))}")
        print(f"   Elementos: {len(data.get('elements', []))}")

        results = run_opensees_3d_analysis(data)

        print(f"✅ Análisis 3D completado")
        return jsonify(results)

    except Exception as e:
        print(f"❌ Error en análisis 3D: {e}")
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


def run_opensees_3d_analysis(data):
    """Ejecuta análisis 3D con OpenSeesPy"""

    print("\n" + "=" * 60)
    print("🔍 ANÁLISIS 3D CON OPENSEES")
    print("=" * 60)

    ops.wipe()

    # ============================================================
    # 1. CONFIGURACIÓN DEL MODELO 3D
    # ============================================================
    # ndm = 3 (3 dimensiones), ndf = 6 (UX, UY, UZ, RX, RY, RZ)
    ops.model("basic", "-ndm", 3, "-ndf", 6)
    print("📐 Modelo 3D configurado (6 DOF por nodo)")

    # ============================================================
    # 2. CREAR NODOS 3D
    # ============================================================
    nodes = data.get("nodes", [])
    print("\n📍 NODOS 3D:")
    for node in nodes:
        node_id = node["id"]
        x = node.get("x", 0)
        y = node.get("y", 0)
        z = node.get("z", 0)  # ← Coordenada Z para altura
        ops.node(node_id, x, y, z)
        print(f"   Nodo {node_id}: ({x}, {y}, {z})")

    # ============================================================
    # 3. DEFINIR MATERIAL
    # ============================================================
    E = data.get("material", {}).get("E", 200e9)  # Módulo de elasticidad
    nu = data.get("material", {}).get("nu", 0.3)  # Coeficiente de Poisson
    G = E / (2 * (1 + nu))  # Módulo de corte

    print(f"\n🔧 MATERIAL:")
    print(f"   E = {E} Pa")
    print(f"   G = {G} Pa")

    ops.uniaxialMaterial("Elastic", 1, E)

    # ============================================================
    # 4. CREAR ELEMENTOS (Vigas 3D)
    # ============================================================
    elements = data.get("elements", [])
    print("\n🔗 ELEMENTOS 3D:")

    for elem in elements:
        elem_id = elem["id"]
        node_i = elem["node_i"]
        node_j = elem["node_j"]
        A = elem.get("area", 0.01)  # Área de sección (m²)
        Iz = elem.get("Iz", 0.0001)  # Momento inercia Z
        Iy = elem.get("Iy", 0.0001)  # Momento inercia Y
        J = elem.get("J", 1e-6)  # Constante de torsión

        # Elemento viga 3D elástica
        ops.element("elasticBeamColumn", elem_id, node_i, node_j, A, E, G, Iz, Iy, J)
        print(f"   Elemento {elem_id}: {node_i}→{node_j}, A={A} m²")

    # ============================================================
    # 5. APLICAR RESTRICCIONES (APOYOS 3D)
    # ============================================================
    supports = data.get("supports", [])
    print("\n🔒 APOYOS 3D:")

    for support in supports:
        node_id = support["node"]
        ux = support.get("ux", 0)  # Fijo en X
        uy = support.get("uy", 0)  # Fijo en Y
        uz = support.get("uz", 0)  # Fijo en Z
        rx = support.get("rx", 0)  # Fijo en rotación X
        ry = support.get("ry", 0)  # Fijo en rotación Y
        rz = support.get("rz", 0)  # Fijo en rotación Z

        ops.fix(node_id, ux, uy, uz, rx, ry, rz)
        print(
            f"   Nodo {node_id}: UX={ux}, UY={uy}, UZ={uz}, RX={rx}, RY={ry}, RZ={rz}"
        )

    # ============================================================
    # 6. APLICAR CARGAS 3D
    # ============================================================
    loads = data.get("loads", [])
    print("\n⬇️ CARGAS 3D:")

    ops.timeSeries("Linear", 1)
    ops.pattern("Plain", 1, 1)

    for load in loads:
        node_id = load["node"]
        fx = load.get("fx", 0)
        fy = load.get("fy", 0)
        fz = load.get("fz", 0)
        mx = load.get("mx", 0)
        my = load.get("my", 0)
        mz = load.get("mz", 0)

        if fx != 0 or fy != 0 or fz != 0 or mx != 0 or my != 0 or mz != 0:
            ops.load(node_id, fx, fy, fz, mx, my, mz)
            print(f"   Nodo {node_id}: FX={fx}, FY={fy}, FZ={fz}")

    # ============================================================
    # 7. EJECUTAR ANÁLISIS
    # ============================================================
    print("\n⚙️ EJECUTANDO ANÁLISIS 3D...")

    ops.constraints("Transformation")
    ops.numberer("RCM")
    ops.system("BandGeneral")
    ops.test("NormDispIncr", 1e-6, 6)
    ops.algorithm("Newton")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")

    result = ops.analyze(1)
    print(f"   Resultado analyze(): {result}")

    if result < 0:
        raise Exception(f"Análisis falló con código {result}")

    ops.reactions()

    # ============================================================
    # 8. EXTRAER RESULTADOS
    # ============================================================
    print("\n📊 RESULTADOS 3D:")

    displacements = {}
    reactions = {}
    forces = {}

    # Desplazamientos y reacciones
    for node in nodes:
        node_id = node["id"]
        disp = ops.nodeDisp(node_id)
        react = ops.nodeReaction(node_id)

        displacements[node_id] = {
            "dx": float(disp[0]),
            "dy": float(disp[1]),
            "dz": float(disp[2]),
            "rx": float(disp[3]),
            "ry": float(disp[4]),
            "rz": float(disp[5]),
        }
        reactions[node_id] = {
            "fx": float(react[0]),
            "fy": float(react[1]),
            "fz": float(react[2]),
            "mx": float(react[3]),
            "my": float(react[4]),
            "mz": float(react[5]),
        }

        print(f"\n   Nodo {node_id}:")
        print(
            f"      Desplazamiento: DX={disp[0]:.6f}, DY={disp[1]:.6f}, DZ={disp[2]:.6f}"
        )
        print(
            f"      Reacción:       FX={react[0]:.2f}, FY={react[1]:.2f}, FZ={react[2]:.2f}"
        )

    # Fuerzas en elementos
    for elem in elements:
        elem_id = elem["id"]
        try:
            force = ops.eleForce(elem_id)
            forces[elem_id] = {
                "axial": float(force[0]),
                "shear_y": float(force[1]),
                "shear_z": float(force[2]),
                "torsion": float(force[3]),
                "moment_y": float(force[4]),
                "moment_z": float(force[5]),
            }
            print(f"\n   Elemento {elem_id}: Axial={force[0]:.2f} N")
        except:
            forces[elem_id] = {
                "axial": 0,
                "shear_y": 0,
                "shear_z": 0,
                "torsion": 0,
                "moment_y": 0,
                "moment_z": 0,
            }

    ops.wipe()

    return {
        "success": True,
        "displacements": displacements,
        "reactions": reactions,
        "forces": forces,
        "message": "Análisis 3D completado",
    }


def run_opensees_analysis(data):
    """Ejecuta el análisis real con OpenSeesPy - Versión Truss"""

    print("\n" + "=" * 60)
    print("🔍 DEPURACIÓN - USANDO ELEMENTO TRUSS")
    print("=" * 60)

    ops.wipe()

    nodes = data.get("nodes", [])
    ndm = 2
    ndf = 2  # ← CAMBIADO: Solo 2 DOF para Truss (UX, UY)

    print(f"\n📐 Configurando modelo {ndm}D con {ndf} DOF (Truss)")
    ops.model("basic", "-ndm", ndm, "-ndf", ndf)

    # Nodos
    print("\n📍 NODOS CREADOS:")
    for node in nodes:
        node_id = node["id"]
        x = node["x"]
        y = node["y"]
        ops.node(node_id, x, y)
        print(f"   Nodo {node_id}: ({x}, {y})")

    # Material (uniaxial)
    E = 200e9
    print(f"\n🔧 MATERIAL:")
    print(f"   E = {E} Pa")
    ops.uniaxialMaterial("Elastic", 1, E)

    # Elementos Truss
    print("\n🔗 ELEMENTOS TRUSS CREADOS:")
    elements = data.get("elements", [])
    for element in elements:
        elem_id = element["id"]
        node_i = element["node_i"]
        node_j = element["node_j"]
        A_elem = element.get("area", 0.01)

        # Elemento Truss: ops.element('Truss', tag, node_i, node_j, A, material_tag)
        ops.element("Truss", elem_id, node_i, node_j, A_elem, 1)
        print(f"   Elemento {elem_id}: {node_i}→{node_j}, A={A_elem} m²")

    # Apoyos (solo UX, UY - sin RZ)
    print("\n🔒 APOYOS:")
    supports = data.get("supports", [])
    for support in supports:
        node_id = support["node"]
        ux = support.get("ux", 0)
        uy = support.get("uy", 0)
        ops.fix(node_id, ux, uy)
        print(f"   Nodo {node_id}: UX={ux}, UY={uy}")

    # Cargas
    print("\n⬇️ CARGAS:")
    ops.timeSeries("Linear", 1)
    ops.pattern("Plain", 1, 1)

    loads = data.get("loads", [])
    for load in loads:
        node_id = load["node"]
        fx = load.get("fx", 0)
        fy = load.get("fy", 0)

        if fx != 0 or fy != 0:
            ops.load(node_id, fx, fy)
            print(f"   Nodo {node_id}: FX={fx}, FY={fy}")

    # Análisis
    print("\n⚙️ EJECUTANDO ANÁLISIS...")

    ops.constraints("Plain")
    ops.numberer("RCM")
    ops.system("BandGeneral")
    ops.algorithm("Linear")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")

    result = ops.analyze(1)
    print(f"   Resultado analyze(): {result}")

    if result < 0:
        raise Exception(f"Análisis falló con código {result}")

    ops.reactions()

    # Extraer resultados
    print("\n📊 RESULTADOS:")
    displacements = {}
    reactions = {}
    forces = {}

    for node in nodes:
        node_id = node["id"]
        disp = ops.nodeDisp(node_id)
        react = ops.nodeReaction(node_id)

        print(f"\n   Nodo {node_id}:")
        print(f"      Desplazamiento: DX={disp[0]:.6f}, DY={disp[1]:.6f}")
        print(f"      Reacción:       RX={react[0]:.2f}, RY={react[1]:.2f}")

        displacements[node_id] = {
            "dx": float(disp[0]),
            "dy": float(disp[1]),
            "rot": 0.0,
        }
        reactions[node_id] = {"rx": float(react[0]), "ry": float(react[1]), "rm": 0.0}

    # Para Truss, la fuerza axial se obtiene de basicForce
    for element in elements:
        elem_id = element["id"]
        try:
            # Para Truss: basicForce o localForce
            force = ops.eleResponse(elem_id, "axialForce")
            forces[elem_id] = float(force[0])
            print(f"\n   Elemento {elem_id}: Axial={force[0]:.2f} N")
        except:
            # Alternativa
            forces[elem_id] = 0.0
            print(f"\n   Elemento {elem_id}: No se pudo leer fuerza")

    ops.wipe()

    return {
        "success": True,
        "forces": forces,
        "displacements": displacements,
        "reactions": reactions,
        "message": f"Análisis completado (Truss)",
    }


# ─────────────────────────────────────────────────────────────────────────────
#  ANÁLISIS SÍSMICO ESPECTRAL
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/seismic/parse-spectrum", methods=["POST"])
def parse_spectrum():
    """
    Parsea un archivo de espectro de respuesta.

    Acepta:
      - multipart/form-data  con campo 'file'   (TXT, CSV, XLS, XLSX)
      - application/json     con campo 'content' (texto plano) y 'filename'

    Retorna:
      { success, spectrum: [{T, Sa}], count, filename }
    """
    try:
        filename = "spectrum.txt"
        file_bytes = None

        if request.files and "file" in request.files:
            f = request.files["file"]
            filename = f.filename or filename
            file_bytes = f.read()
        elif request.is_json:
            payload = request.get_json()
            filename = payload.get("filename", filename)
            if payload.get("content_base64"):
                import base64

                file_bytes = base64.b64decode(payload["content_base64"])
            else:
                file_bytes = payload.get("content", "").encode("utf-8")
        else:
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Se requiere un archivo (form-data) o JSON con campo content",
                    }
                ),
                400,
            )

        data = sa.parse_spectrum_file(file_bytes, filename)

        spectrum = [{"T": float(t), "Sa": float(s)} for t, s in data]
        return jsonify(
            {
                "success": True,
                "spectrum": spectrum,
                "count": len(spectrum),
                "filename": filename,
            }
        )

    except Exception as e:
        return (
            jsonify(
                {"success": False, "error": str(e), "traceback": traceback.format_exc()}
            ),
            500,
        )


@app.route("/api/seismic/analyze", methods=["POST"])
def seismic_analyze():
    """
    Análisis sísmico espectral completo.

    Payload JSON:
    {
      "nodes":    [{ "id":1, "x":0, "y":0, "z":0, "mass_x":500, "mass_y":500 }],
      "elements": [{ "id":1, "node_i":1, "node_j":2, "A":0.01, "E":2e11,
                     "G":7.7e10, "Iz":1e-4, "Iy":1e-4, "J":1e-6 }],
      "supports": [{ "node":1, "ux":1,"uy":1,"uz":1,"rx":0,"ry":0,"rz":0 }],
      "loads":    [{ "node":2, "fz":-10000 }],         // cargas estáticas (opcional)
      "spectrum_x": [{"T":0.0,"Sa":0.4},{"T":0.5,"Sa":1.2},{"T":2.0,"Sa":0.3}],
      "spectrum_y": [...],                              // opcional, usa X si falta
      "num_modes":    6,
      "combination":  "CQC",                           // "SRSS" o "CQC"
      "damping_ratio": 0.05,
      "sa_in_g":  true,                                // true=g, false=m/s²
      "g":        9.81
    }

    Retorna:
    {
      "success": true,
      "modal": { "modes": [...], "num_modes_requested": 6 },
      "seismic": {
        "x": { "displacements": {}, "base_shear": 0, "modal_disps_detail": [] },
        "y": { ... }
      },
      "static": { "displacements": {}, "reactions": {}, "forces": {} },
      "envelope": { "by_node": {} }
    }
    """
    if not OPENSEES_AVAILABLE:
        return (
            jsonify(
                {
                    "success": False,
                    "error": "OpenSeesPy no está disponible",
                    "message": "Instala openseespywin o openseespy para habilitar el análisis sísmico",
                }
            ),
            503,
        )

    try:
        data = request.get_json()
        if not data:
            return jsonify({"success": False, "error": "Payload JSON requerido"}), 400

        _dump_seismic_payload_if_enabled(data)

        # Validaciones básicas
        if not data.get("nodes"):
            return (
                jsonify({"success": False, "error": "Se requiere al menos un nodo"}),
                400,
            )
        if not data.get("elements"):
            return (
                jsonify(
                    {"success": False, "error": "Se requiere al menos un elemento"}
                ),
                400,
            )
        if not data.get("spectrum_x") and not data.get("spectrum_y"):
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Se requiere al menos un espectro (spectrum_x o spectrum_y)",
                    }
                ),
                400,
            )

        # Convertir espectros de [{T, Sa}] → [(T, Sa)] si vienen como dicts
        for key in ("spectrum_x", "spectrum_y"):
            spec = data.get(key)
            if spec and isinstance(spec[0], dict):
                data[key] = [(float(p["T"]), float(p["Sa"])) for p in spec]

        result = sa.run_full_seismic_analysis(data)
        _dump_seismic_result_if_enabled(data, result)
        return jsonify(result)

    except Exception as e:
        return (
            jsonify(
                {
                    "success": False,
                    "error": str(e),
                    "traceback": traceback.format_exc(),
                }
            ),
            500,
        )


@app.route("/api/frame-forces", methods=["POST"])
def frame_forces():
    """
    FASE 1 — Diagramas de fuerzas internas por barra (P, V2, V3, T, M2, M3).
    Corre análisis estático lineal por caso de gravedad y devuelve el contrato
    `jhack_frame_force_results`. Aislado del pipeline sísmico.

    Payload: { nodes, elements, supports, loads, cases?, numStations? }
    """
    try:
        data = request.get_json(force=True) or {}
        # ES OTRO PAYLOAD, no el de /api/seismic/analyze. Este es el unico que
        # lleva `seismicCases` y `combos`, o sea el unico con el que se puede
        # reproducir offline de donde sale el M3 de una columna. El volcado de
        # antes solo cubria el sismico y por eso no servia para eso.
        _dump_seismic_payload_if_enabled(data, "last_frame_forces_payload.json")
        cases = data.get("cases") or None
        combos = data.get("combos") if "combos" in data else None
        seismic_cases = data.get("seismicCases") or data.get("seismic_cases") or None
        num_stations = data.get("numStations") or data.get("stations") or 5
        result = sa.run_frame_force_results(
            data,
            cases=cases,
            combos=combos,
            seismic_cases=seismic_cases,
            num_stations=num_stations,
        )
        return jsonify(result)
    except Exception as e:
        return (
            jsonify(
                {
                    "success": False,
                    "error": str(e),
                    "traceback": traceback.format_exc(),
                }
            ),
            500,
        )


# Malla de fibra para los CHEQUEOS de demanda (el ratio), mas gruesa que la de
# la superficie dibujada. Son ~44 chequeos por columna y cada uno hace ~100
# evaluaciones, asi que aca esta el 80% del tiempo del diseno.
#
# Medido en la C45x45 contra la malla de 60x60: 40x40 da 0.0069% de error,
# 30x30 da 0.0165% y 24x24 da 0.030%. Se toma 30 — un orden de magnitud por
# debajo del 0.03% con que la curva calza contra ETABS, y 3.4x mas rapido
# (0.169 s -> 0.050 s por chequeo).
#
# Esto SOLO es viable desde que las fibras entran con peso PARCIAL: antes el
# bloque de compresion se cuantizaba al tamano de celda y una malla gruesa
# metia varios por ciento de error (ver project-fiber-partial-weight).
_DEMAND_FIBER_GRID = 30

# Cache de superficies P-M-M por geometria. Todas las columnas de un modelo
# suelen compartir seccion (en el de referencia, las 9 son C45x45) y la
# superficie NO depende de la demanda: se recalculaba 9 veces la misma.
#
# Solo sirve en Windows/dev, donde el backend es un proceso largo; en produccion
# cada request es un subproceso nuevo. Igual es donde mas molesta la espera.
_SURFACE_CACHE = {}
_SURFACE_CACHE_MAX = 32


def _variantes_de_signo(pt):
    """Las OCHO combinaciones de signo del aporte espectral de un combo.

    La salida de un espectro es toda POSITIVA: es una magnitud (CQC/SRSS), no
    tiene signo fisico. Por eso ETABS chequea todas las combinaciones de signo
    del aporte espectral y disena para la PEOR — ocho para P, M2 y M3 en 3D
    (Shear Wall Design ACI 318-14, seccion 1.3.7). Antes se evaluaba un solo
    punto por variante de combo, o sea 2 de las 8 (las de signo uniforme).

    En una seccion simetrica da igual: la superficie se mapea sobre si misma y
    el peor de los ocho es el que ya se evaluaba. En una L o una T no.

    Ademas no basta con dar vuelta el total: el signo va sobre la PARTE
    ESPECTRAL, componente por componente. `firme` y `espectral` los separa el
    frontend a partir de la pareja _Max/_Min del mismo combo (ver
    `partirEspectral` en rcColumnDesign.js). Si no vienen —un caso suelto, un
    combo sin sismo, un payload viejo— se devuelve el punto tal cual y no
    cambia nada.

    Devuelve [(P, M2, M3, M2Top, M3Top, etiqueta)].
    """
    p_u = float(pt.get("P", 0.0))
    m2_u = float(pt.get("M2", 0.0))
    m3_u = float(pt.get("M3", 0.0))
    m2_top = float(pt.get("M2Top", m2_u))
    m3_top = float(pt.get("M3Top", m3_u))
    tal_cual = [(p_u, m2_u, m3_u, m2_top, m3_top, None)]

    firme, espectral = {}, {}
    for k in ("P", "M2", "M3"):
        f, e = pt.get(k + "Firm"), pt.get(k + "Spec")
        if f is None or e is None:
            return tal_cual
        firme[k], espectral[k] = float(f), abs(float(e))
    if not any(espectral[k] > 0 for k in espectral):
        return tal_cual

    # El otro extremo, para la esbeltez: se le aplica el MISMO signo, porque es
    # el mismo aporte espectral visto en la otra estacion. Si el frontend no
    # mando su reparto, el momento del otro extremo va sin tocar.
    firme_top, espectral_top = {}, {}
    hay_top = True
    for k in ("M2Top", "M3Top"):
        f, e = pt.get(k + "Firm"), pt.get(k + "Spec")
        if f is None or e is None:
            hay_top = False
            break
        firme_top[k], espectral_top[k] = float(f), abs(float(e))

    # Y ADEMAS EL CUADRANTE DE (M2, M3) — PARIDAD DELIBERADA CON ETABS.
    #
    # HAY DOS CONVENCIONES POSIBLES Y LAS DOS SE DEFIENDEN:
    #
    #   (a) FISICA: el signo va solo sobre el aporte espectral. Si la gravedad
    #       da M3 = +2.47 y lo espectral es ±2.56, los unicos M3 posibles son
    #       +5.03 y −0.09. Nunca negativo. Es lo que hacia esta funcion.
    #   (b) ETABS: barre las combinaciones de signo de las MAGNITUDES (Shear
    #       Wall Design ACI 318-14 §1.3.7), asi que evalua tambien cuadrantes
    #       que el combo no puede producir. Es mas CONSERVADOR.
    #
    # Se elige (b) A PROPOSITO. El criterio de aceptacion del cliente es
    # coincidir con ETABS dentro del 5-10 %, y medido en C2 de MODULO 01:
    #
    #     convencion fisica    0.2636 vs 0.301 de ETABS   −12.4 %   FUERA
    #     convencion ETABS     0.2919 vs 0.301            − 3.1 %   dentro
    #
    # NO se cambio porque la fisica sea otra: se cambio porque el entregable es
    # paridad con ETABS. La diferencia solo aparece en secciones ASIMETRICAS
    # (L, T) — en rectangular y circular la superficie es simetrica y las dos
    # convenciones dan identico. Y va del lado seguro: el barrido solo puede
    # SUBIR el ratio.
    #
    # El signo de P NO se barre, ni acá ni en ETABS: ahi el signo es fisico
    # (compresion/traccion) y cambiarlo mueve el punto a la otra mitad del
    # diagrama. `_peor_signo` en design/tests/test_column_ratio.py —el test que
    # reproduce el 0.301 de ETABS— tampoco lo barre.
    salida = []
    for sp in (1, -1):
        for s2 in (1, -1):
            for s3 in (1, -1):
                p = firme["P"] + sp * espectral["P"]
                m2 = firme["M2"] + s2 * espectral["M2"]
                m3 = firme["M3"] + s3 * espectral["M3"]
                if hay_top:
                    t2 = firme_top["M2Top"] + s2 * espectral_top["M2Top"]
                    t3 = firme_top["M3Top"] + s3 * espectral_top["M3Top"]
                else:
                    t2, t3 = m2_top, m3_top
                etq = "%sP%sM2%sM3" % ("+" if sp > 0 else "-",
                                       "+" if s2 > 0 else "-",
                                       "+" if s3 > 0 else "-")
                for q2 in (1, -1):
                    for q3 in (1, -1):
                        etq_q = etq if (q2 == 1 and q3 == 1) else "%s|%sM2%sM3" % (
                            etq, "+" if q2 > 0 else "-", "+" if q3 > 0 else "-")
                        # El momento del otro extremo acompaña el MISMO
                        # cuadrante: es la misma barra vista en la otra
                        # estacion, no un punto independiente.
                        salida.append((p, q2 * m2, q3 * m3, q2 * t2, q3 * t3, etq_q))
    return salida


def _refinar_las_que_gobiernan(candidatas, seccion):
    """
    (P, M2, M3, detalle, etiqueta, resultado) de las combinaciones que PUEDEN gobernar, en el orden
    en que llegan. Cada demanda trae hasta 64 (signos del espectro, cuadrantes y excentricidad
    minima) y refinarlas todas era el 85 % del tiempo del diseño. Se refina primero la de mayor
    ratio grueso y se descartan las que ni con MARGEN_GRUESO alcanzan a la mejor ya refinada: el
    maximo es el mismo que refinando todas (tests/test_poda_de_signos.py).
    """
    gruesos = ([None] * len(candidatas) if len(candidatas) <= 2
               else ratios_gruesos([(c[0], c[1], c[2]) for c in candidatas], **seccion))
    orden = sorted(range(len(candidatas)),
                   key=lambda i: -(gruesos[i] if gruesos[i] is not None else math.inf))
    hechas, mejor = {}, 0.0
    for i in orden:
        if gruesos[i] is not None and gruesos[i] * MARGEN_GRUESO < mejor:
            break
        p, m2, m3 = candidatas[i][:3]
        r = ratio_pmm(target_p=p, target_m2=m2, target_m3=m3, **seccion)
        if r is not None:
            hechas[i] = r
            mejor = max(mejor, r["ratio"])
    return [(*candidatas[i], hechas[i]) for i in sorted(hechas)]


def _run_column_interaction(data):
    """
    Diagrama de interacción P-M-M biaxial (ACI-318) para una columna
    rectangular con armado real (ver python-backend/design/column_interaction.py
    y el plan de columnas — Paso 2). Sin dependencia de OpenSeesPy, no
    requiere análisis previo: es geometría + materiales puros. Compartida
    entre el endpoint Flask (Windows) y cli_entry.py (Linux, subproceso).

    Payload (SI): { b, h, fc, fy, cover, barDiameter, n3, n2, barArea,
                     confineBarDiameter?, tied?, numAngles?, numC?,
                     demandPoints?: [{P, M2, M3}, ...] } — todo en metros/Pa.

    `cover` es el recubrimiento LIBRE hasta la superficie del estribo
    ("Clear Cover for Confinement Bars" en el diálogo de ETABS, exportado vía
    COVER) — `confineBarDiameter` (opcional, 0 si no hay armado transversal
    real) se resta aparte para ubicar el centro de la varilla longitudinal,
    ver generate_rect_bar_positions.

    `demandPoints` (opcional): además de la superficie de 24 curvas (útil
    como referencia visual), calcula el ratio P-M-M RADIAL en el ángulo real
    de cada punto de demanda (ver design/column_ratio.ratio_pmm) — el mismo D/C
    Ratio que reporta ETABS: distancia origen→demanda sobre origen→superficie
    en el espacio P-M2-M3, NO M_demanda/M_capacidad al mismo Pn (eso subestimaba
    la capacidad real por 5-6x en columnas livianas, ver project_pmm_ratio_gap
    en memoria — brecha cerrada, no era un error de capacidad ni de armado).
    Se devuelve en `demandChecks`, en el mismo orden que `demandPoints`.

    `slenderness` (opcional): { ec, lu, k?, betaD?, hasTransverseLoad? } —
    activa la magnificacion de momentos de 2do orden (E.060 10.12, ver
    design/column_slenderness.py). Cada punto de `demandPoints` debe traer
    entonces `M2Top`/`M3Top` (el momento del MISMO combo en el otro extremo
    del elemento), porque delta_ns depende de los DOS extremos, no de una
    estacion suelta. Los momentos ya magnificados son los que se verifican
    contra la superficie, y el detalle viaja en `demandChecks[i].slenderness`.
    """
    # FORMA de la seccion. Por defecto rectangular, que es lo unico que existia
    # antes: un payload viejo sigue funcionando igual. La circular necesita
    # `diameter` y `numBars` en vez de b/h/n2/n3 (ver design/column_circular.py).
    _forma = str(data.get("shape") or "").lower()
    if _forma.startswith("circ"):
        shape = "circular"
    elif _forma in ("l", "lconc"):
        shape = "L"
    elif _forma in ("tee", "t"):
        shape = "tee"
    else:
        shape = "rect"

    # Geometria de las formas POLIGONALES (L y T). `b`/`h` siguen siendo el ancho
    # y el peralte totales; lo que se agrega son los espesores de las patas y los
    # espejos, que en una L cambian DONDE queda el material respecto del nudo.
    flange_thick = data.get("flangeThick")
    web_thick = data.get("webThick")
    mirror2 = bool(data.get("mirror2"))
    mirror3 = bool(data.get("mirror3"))

    comunes = ["fc", "fy", "cover", "barDiameter", "barArea"]
    if shape == "circular":
        required = comunes + ["diameter", "numBars"]
    elif shape in ("L", "tee"):
        # ETABS arma la L y la T con el MISMO patron R-n2-n3 de una rectangular
        # (ver etabs_polygon_bar_positions), asi que pide n3/n2, no un total.
        required = comunes + ["b", "h", "flangeThick", "webThick", "n3", "n2"]
    else:
        required = comunes + ["b", "h", "n3", "n2"]
    missing = [k for k in required if data.get(k) is None]
    if missing:
        return {"success": False, "error": f"Faltan campos: {', '.join(missing)}"}

    diameter = float(data.get("diameter") or 0.0)
    num_bars = int(data.get("numBars") or 0)
    # En circular b/h no describen la geometria; se igualan al diametro para que
    # el resto (clave de cache, mensajes) tenga algo coherente.
    b = float(data.get("b") or diameter)
    h = float(data.get("h") or diameter)
    fc = float(data["fc"])
    fy = float(data["fy"])
    cover = float(data["cover"])
    bar_diameter = float(data["barDiameter"])
    n3 = int(data.get("n3") or 0)
    n2 = int(data.get("n2") or 0)
    bar_area = float(data["barArea"])
    # ESTRIBOS vs ESPIRAL: define el tope axial (0.80 vs 0.85 Po) y el phi de
    # compresion (0.65/0.70 vs 0.75). Por defecto lo decide la FORMA — una
    # circular va con espiral — pero el payload puede forzarlo, que es el caso
    # legitimo de una circular zunchada con estribos circulares.
    tied = bool(data["tied"]) if data.get("tied") is not None else (shape != "circular")
    confine_bar_diameter = float(data.get("confineBarDiameter") or 0.0)
    # Código de diseño: decide los φ (E.060 Art. 10.3.2 vs ACI 318 §21.2) y la
    # ley de transición. Default E.060 — ver DEFAULT_DESIGN_CODE.
    code = normalize_design_code(data.get("code"))
    beta1 = beta1_from_fc(fc)

    surf_key = (
        b, h, fc, fy, cover, bar_diameter, n3, n2, bar_area, tied,
        int(data.get("numAngles", 24)), int(data.get("numC", 21)),
        confine_bar_diameter, code,
        shape, diameter, num_bars,
        # Sin los espesores y los espejos, dos L de la misma caja compartian la superficie dibujada.
        flange_thick, web_thick, mirror2, mirror3,
    )
    surface = _SURFACE_CACHE.get(surf_key)
    if surface is None:
        surface = compute_pmm_surface(
            b=b, h=h, fc=fc, fy=fy, cover=cover, bar_diameter=bar_diameter,
            n3=n3, n2=n2, bar_area=bar_area, tied=tied,
            num_angles=surf_key[10],
            num_c=surf_key[11],
            confine_bar_diameter=confine_bar_diameter,
            code=code,
            shape=shape, diameter=diameter, num_bars=num_bars,
            flange_thick=flange_thick, web_thick=web_thick,
            mirror2=mirror2, mirror3=mirror3,
        )
        if surface is not None:
            if len(_SURFACE_CACHE) >= _SURFACE_CACHE_MAX:
                _SURFACE_CACHE.clear()
            _SURFACE_CACHE[surf_key] = surface

    if surface is None:
        return {"success": False, "error": "Geometría/patrón de armado inválido (no se pudo ubicar varilla)."}

    # Esbeltez (E.060 10.12): si llega la config, cada momento de demanda se
    # MAGNIFICA antes de verificar la seccion. Es un efecto de ELEMENTO (usa
    # los dos extremos del mismo combo), por eso el punto trae M2Top/M3Top.
    slender_cfg = data.get("slenderness") or None
    ec_slender = float(slender_cfg.get("ec", 0.0)) if slender_cfg else 0.0
    lu_slender = float(slender_cfg.get("lu", 0.0)) if slender_cfg else 0.0
    slender_on = bool(slender_cfg) and ec_slender > 0 and lu_slender > 0
    if shape in ("L", "tee"):
        # Ag e Ig REALES del poligono. Con las formulas rectangulares el radio de
        # giro saldria del rectangulo ENVOLVENTE, que en una L sobreestima
        # bastante el area y SUBESTIMA la esbeltez.
        from design.column_polygon import (l_section_vertices, polygon_area,
                                           tee_section_vertices)
        _v = (l_section_vertices(h, b, flange_thick, web_thick, mirror2, mirror3)
              if shape == "L" else tee_section_vertices(h, b, flange_thick, web_thick))
        ag_sec = polygon_area(_v) if _v else b * h
        ig_axis = {"M2": ag_sec * h * h / 12.0, "M3": ag_sec * b * b / 12.0}
        h_axis = {"M2": h, "M3": b}
    elif shape == "circular":
        # Ag e Ig REALES del disco. Con las formulas rectangulares y b=h=D el
        # radio de giro salia sqrt(D^2/12)=0.2887D en vez de D/4: un 15% de mas,
        # que SUBESTIMA la esbeltez (menos magnificacion de la que corresponde).
        ag_sec = math.pi * diameter ** 2 / 4.0
        ig_circ = math.pi * diameter ** 4 / 64.0
        ig_axis = {"M2": ig_circ, "M3": ig_circ}
        h_axis = {"M2": diameter, "M3": diameter}
    else:
        ag_sec = b * h
        # Ig por eje: flexion alrededor del eje 2 usa el peralte en 3 y viceversa.
        ig_axis = {"M2": b * h ** 3 / 12.0, "M3": h * b ** 3 / 12.0}
        h_axis = {"M2": h, "M3": b}

    def _magnify(component, m_bottom, m_top, p_u):
        """delta_ns para UN eje. Devuelve (momento_magnificado, detalle)."""
        if not slender_on:
            return m_bottom, None
        res = magnify_nonsway(
            pu=p_u, m_end_a=m_bottom, m_end_b=m_top,
            ec=ec_slender, ig=ig_axis[component], ag=ag_sec, lu=lu_slender,
            k=float(slender_cfg.get("k", 1.0) or 1.0),
            beta_d=float(slender_cfg.get("betaD", 0.0) or 0.0),
            has_transverse_load=bool(slender_cfg.get("hasTransverseLoad", False)),
            h_dim=h_axis[component],
        )
        if res["unstable"]:
            return m_bottom, m_bottom, res

        # QUE MOMENTO SE DISENA EN ESTA ESTACION.
        #
        # `res["m2"]` es el MAYOR de los dos extremos: eso es lo que pide ACI
        # 318 §6.6.4.5.2 para el caso ESBELTO, donde Mc = delta_ns * M2 aplica a
        # todo el elemento. Pero si la columna NO es esbelta no hay
        # magnificacion y cada seccion se disena con SU PROPIO momento; usar el
        # del otro extremo infla la estacion menos cargada.
        #
        # Medido contra el Column Element Details de ETABS (C7 Story1, base):
        # su `NonSway Mns` vale -0.3831, el momento de LA BASE, con delta_ns=1.
        # Nosotros llevabamos 1.42, que es el del TOPE — y eso rotaba el angulo
        # de la demanda de 254 a 42 grados.
        if res["applied"]:
            base_mom = res["m2"]                       # esbelta: el mayor extremo
            gobernante = m_bottom if abs(m_bottom) >= abs(m_top) else m_top
        else:
            base_mom = abs(m_bottom)                   # no esbelta: el propio
            gobernante = m_bottom if m_bottom else (m_top if m_top else 1.0)

        # El signo se conserva porque el ratio toma el angulo
        # atan2(M2, M3): perderlo rotaria la demanda a otro cuadrante.
        signo = -1.0 if gobernante < 0 else 1.0

        # Las DOS versiones: con el piso de excentricidad minima y sin el. Las
        # necesita el chequeo de e_min por eje, mas abajo.
        con_min = signo * max(base_mom, res["m2Min"]) * res["deltaNs"]
        sin_min = signo * base_mom * res["deltaNs"]
        return con_min, sin_min, res

    demand_checks = None
    demand_points = data.get("demandPoints")
    if isinstance(demand_points, list) and demand_points:
        demand_checks = []
        for pt in demand_points:
            # OCHO COMBINACIONES DE SIGNO del aporte espectral, y gana la peor
            # (ver _variantes_de_signo). Sin parte espectral esto devuelve un
            # solo punto y el resto del bloque queda igual que antes.
            result = None
            slender_detail = None
            p_u = m2_u = m3_u = 0.0
            signo_gana = None

            candidatas = []
            for p_s, m2_s, m3_s, t2_s, t3_s, etiqueta in _variantes_de_signo(pt):
                det_s = None
                variantes = [(m2_s, m3_s)]

                if slender_on:
                    m2_con, m2_sin, det2 = _magnify("M2", m2_s, t2_s, p_s)
                    m3_con, m3_sin, det3 = _magnify("M3", m3_s, t3_s, p_s)
                    det_s = {"M2": det2, "M3": det3}

                    # EXCENTRICIDAD MINIMA: UN EJE POR VEZ, no los dos a la vez.
                    #
                    # La excentricidad accidental que cubre el minimo de
                    # ACI 318 §6.6.4.5.4 / E.060 10.12.3.2 actua en UNA
                    # direccion, no simultaneamente en las dos. Aplicarla a los
                    # dos ejes inventa una demanda biaxial que no existe: en la
                    # C45x45 del modelo de referencia daba |M|=1.88 t-m donde
                    # ETABS usa 1.38.
                    #
                    # Verificado en el Column Element Details de ETABS (C7
                    # Story1): con Minimum M2 = Minimum M3 = 1.3294, su diseno
                    # usa Mu2 = -1.3294 (el minimo) y Mu3 = -0.3831 (el
                    # factorado).
                    #
                    # Se arman las dos variantes y gana la de mayor ratio; si el
                    # minimo no levanto ningun eje, las dos coinciden y se
                    # evalua una sola vez.
                    variantes = minimum_eccentricity_variants(
                        m2_con, m2_sin, m3_con, m3_sin)

                for v2, v3 in variantes:
                    candidatas.append((p_s, v2, v3, det_s, etiqueta))

            seccion = dict(
                b=b, h=h, fc=fc, fy=fy, cover=cover,
                bar_diameter=bar_diameter,
                n3=n3, n2=n2, bar_area=bar_area, beta1=beta1,
                confine_bar_diameter=confine_bar_diameter,
                code=code, tied=tied,
                nx=_DEMAND_FIBER_GRID, ny=_DEMAND_FIBER_GRID,
                shape=shape, diameter=diameter, num_bars=num_bars,
                flange_thick=flange_thick, web_thick=web_thick,
                mirror2=mirror2, mirror3=mirror3,
            )
            for p_s, v2, v3, det_s, etiqueta, r in _refinar_las_que_gobiernan(candidatas, seccion):
                # Un empate (variantes simétricas: mismo ratio salvo redondeo) se
                # lo queda la primera, sin depender del último bit.
                if result is None or r["ratio"] > result["ratio"] * (1 + 1e-9):
                    result = r
                    p_u, m2_u, m3_u = p_s, v2, v3
                    slender_detail = det_s
                    signo_gana = etiqueta

            if result is None:
                demand_checks.append({"error": "sin capacidad calculable"})
                continue
            cap = result["capacity"]
            phi_mn_cap = math.hypot(cap["phiM2n"], cap["phiM3n"])
            ratio = result["ratio"]
            # OJO CON thetaDeg. Sigue siendo el angulo del MOMENTO, que es lo
            # que siempre significo para el frontend (elige el plano del corte
            # que dibuja el diagrama). `ratio_pmm` devuelve en ese campo el
            # angulo del EJE NEUTRO, que es otra cosa y en una L difiere mas de
            # 100 grados: se publica aparte como `neutralAxisDeg`. Pisarlo
            # habria movido el corte del grafico a un plano que no contiene la
            # demanda.
            check = {
                "thetaDeg": math.degrees(math.atan2(m2_u, m3_u)) % 360.0,
                "neutralAxisDeg": result["thetaDeg"],
                "phi": result["phi"],
                "phiMnCap": phi_mn_cap,
                "muResultant": math.hypot(m2_u, m3_u),
                "ratio": ratio,
                "status": "OK" if ratio <= 1 else "NG",
            }
            if signo_gana is not None:
                # Que combinacion de signo del aporte espectral gobierna, y con
                # que fuerzas — el reporte de ETABS los muestra en POSITIVO
                # justamente porque el signo lo decide este barrido.
                check["signCombo"] = signo_gana
                check["PDesign"] = p_u
                check["M2Design"] = m2_u
                check["M3Design"] = m3_u
            if slender_detail is not None:
                # Momentos YA magnificados que se verificaron (para poder
                # auditar contra los del analisis, que quedan en el front).
                check["M2Design"] = m2_u
                check["M3Design"] = m3_u
                check["slenderness"] = slender_detail
            demand_checks.append(check)

    response = {"success": True, "code": code, **surface}
    if demand_checks is not None:
        response["demandChecks"] = demand_checks

    # CORTES RADIALES EXACTOS.
    #
    # El grafico armaba el corte interpolando el "anillo" de puntos del mismo
    # indice entre meridianas de EJE NEUTRO. En una L eso deja la curva 3.2 %
    # POR AFUERA de la superficie real con 24 meridianas, y no baja de ~0.6 %
    # ni con 144: el sesgo es estructural (el anillo mezcla puntos que estan a
    # distinto P) y va del lado NO conservador. Ademas el punto de capacidad
    # que reporta el D/C no caia sobre la curva dibujada.
    #
    # `curva_radial` barre el MISMO rayo que usa `ratio_pmm`, asi que la curva
    # pasa por el punto de capacidad por construccion (medido: 0.08 %, y lo que
    # queda es la interpolacion lineal entre los 61 puntos de la curva).
    #
    # Se calcula SOLO para los angulos que hacen falta —el de la demanda que
    # gobierna, mas los que pida el payload— porque cada corte cuesta ~1 s. Si
    # el usuario barre el angulo a mano, el frontend cae al metodo interpolado,
    # que para explorar alcanza.
    angulos = []
    if demand_checks:
        gobierna = max(
            (c for c in demand_checks if c.get("ratio") is not None),
            key=lambda c: c["ratio"], default=None)
        if gobierna is not None:
            angulos.append(float(gobierna["thetaDeg"]))
    for a in (data.get("cutAngles") or [])[:8]:
        try:
            angulos.append(float(a))
        except (TypeError, ValueError):
            continue

    cortes = []
    vistos = set()
    for ang in angulos:
        clave = round(((ang % 360) + 360) % 360, 3)
        if clave in vistos:
            continue
        vistos.add(clave)
        puntos = curva_radial(
            clave, b=b, h=h, fc=fc, fy=fy, cover=cover,
            bar_diameter=bar_diameter, n3=n3, n2=n2, bar_area=bar_area,
            beta1=beta1, confine_bar_diameter=confine_bar_diameter,
            code=code, tied=tied, shape=shape, diameter=diameter,
            num_bars=num_bars, flange_thick=flange_thick, web_thick=web_thick,
            mirror2=mirror2, mirror3=mirror3)
        if puntos:
            cortes.append({"angleDeg": clave, "points": puntos})
    if cortes:
        response["exactCuts"] = cortes

    return response


@app.route("/api/column-interaction", methods=["POST"])
def column_interaction():
    try:
        data = request.get_json(force=True) or {}
        response = _run_column_interaction(data)
        status = 200 if response.get("success") else 400
        return jsonify(response), status

    except Exception as e:
        return (
            jsonify({"success": False, "error": str(e), "traceback": traceback.format_exc()}),
            500,
        )


@app.route("/api/wall-interaction", methods=["POST"])
def wall_interaction():
    try:
        data = request.get_json(force=True) or {}
        response = _run_wall_interaction(data)
        status = 200 if response.get("success") else 400
        return jsonify(response), status

    except Exception as e:
        return (
            jsonify({"success": False, "error": str(e), "traceback": traceback.format_exc()}),
            500,
        )


def _run_wall_interaction(data):
    """
    Superficie P-M-M de una PLACA dibujada en el Section Designer de ETABS: las
    24 curvas x 11 puntos de la tabla "Curve Data" (ver design/wall_section.py y
    design/wall_interaction.py). Como la de columnas, es geometria + materiales
    puros: no necesita OpenSeesPy ni analisis previo. Compartida entre el
    endpoint Flask (Windows) y cli_entry.py (Linux, subproceso).

    Payload (SI: metros, Pa):
        {
          shapes: [...],          # las shapes de la SDSECTION, tal cual el .e2k
          rebarCatalog: {"#4": area, ...},   # de las REBARDEFINITION
          fc, fy,
          numCurves?: 24, numPoints?: 11, mesh?: 160,
          code?: "E060"|"ACI318", tied?: true,
          modes?: ["con_phi", "sin_phi", "sin_phi_fy_aumentado"]
        }

    Devuelve la seccion armada (contorno, varillas, Ag, As — lo que necesita el
    dibujo) y una superficie por modo pedido. Todo en SI: la conversion a
    tonf/tonf-m para mostrar es del frontend, igual que en columnas.
    """
    shapes = data.get("shapes") or []
    if not shapes:
        return {"success": False, "error": "Falta `shapes`: la seccion no tiene ninguna forma."}

    try:
        fc = float(data.get("fc"))
        fy = float(data.get("fy"))
    except (TypeError, ValueError):
        return {"success": False, "error": "`fc` y `fy` son obligatorios, en Pa."}
    if fc <= 0 or fy <= 0:
        return {"success": False, "error": "`fc` y `fy` tienen que ser positivos (en Pa)."}

    catalogo = data.get("rebarCatalog") or data.get("rebar_catalog") or {}
    malla = int(data.get("mesh") or 160)
    seccion = construir_seccion(shapes, catalogo, malla=malla)
    if not seccion.get("fibers"):
        return {"success": False,
                "error": "No se pudo armar la seccion.",
                "avisos": seccion.get("avisos", [])}
    if not seccion.get("bars"):
        # Sin varillas no hay superficie de interaccion posible: la profundidad
        # del eje neutro se mide hasta la varilla mas traccionada.
        return {"success": False,
                "error": "La seccion no tiene armado: no se puede calcular la "
                         "superficie de interaccion.",
                "avisos": seccion.get("avisos", [])}

    modos = data.get("modes") or [data.get("mode") or "con_phi"]
    superficies = {}
    for modo in modos:
        if modo not in MODOS_SUPERFICIE:
            return {"success": False,
                    "error": "Modo desconocido: %r (esperaba uno de %r)" % (modo, list(MODOS_SUPERFICIE))}
        superficies[modo] = superficie_pmm(
            seccion, fc, fy,
            num_curvas=int(data.get("numCurves") or 24),
            num_puntos=int(data.get("numPoints") or 11),
            code=data.get("code") or "E060",
            tied=bool(data.get("tied", True)),
            modo=modo,
        )

    # ── Demandas (opcional) ──────────────────────────────────────────────
    # El D/C sale de cortar un rayo contra la superficie TRIANGULADA, que se
    # arma una sola vez y se reusa para todas las filas: armarla cuesta ~6 s y
    # cada demanda contra ella ~11 ms. Si no vienen demandas, ni se arma.
    demandas = data.get("demands") or []
    verificaciones = []
    if demandas:
        malla = malla_de_superficie(
            seccion, fc, fy,
            code=data.get("code") or "E060",
            tied=bool(data.get("tied", True)),
            con_phi=True)
        for d in demandas:
            r = ratio_de_demanda(seccion, fc, fy, d, code=data.get("code") or "E060",
                                 tied=bool(data.get("tied", True)), malla=malla)
            verificaciones.append(dict(r or {"ratio": None}, name=d.get("name")))

    return {
        "success": True,
        "demandChecks": verificaciones,
        "section": {
            "Ag": seccion["Ag"],
            "As": seccion["As"],
            # A / I22 / I33 / I23, para poder cruzarlas contra las "Section
            # Properties" que muestra ETABS (verificado a 6 digitos en PL2).
            "props": seccion.get("props"),
            # `shape` = indice en la lista de shapes que mando el cliente, para
            # que el editor sepa que objeto se toco al hacer clic en el dibujo.
            "bars": [{"u": u, "v": v, "area": a, "shape": i}
                     for (u, v, a), i in zip(seccion["bars"], seccion["origen_barras"])],
            "pieces": [{"points": [{"u": u, "v": v} for u, v in p], "shape": i}
                       for p, i in zip(seccion["piezas"], seccion["origen_piezas"])],
            "centroid": {"u": seccion["centroide"][0], "v": seccion["centroide"][1]},
            "mirror2": seccion["mirror2"],
            "mirror3": seccion["mirror3"],
            "avisos": seccion["avisos"],
        },
        "surfaces": superficies,
    }


def _run_column_shear(data):
    """
    Corte por diseño de capacidad + confinamiento de una columna rectangular
    (estribos) o CIRCULAR (espiral, `shape: "circular"` + `diameter`/`numBars`)
    (ver python-backend/design/column_shear.py). Compartida entre el
    endpoint Flask (Windows) y cli_entry.py (Linux, subproceso) — mismo
    patrón que _run_column_interaction.

    Payload (SI): { b, h, fc, fy, cover, barDiameter, n3, n2, barArea,
                     confineFy, confineBarArea, confineBarDiameter,
                     confineBarSpacing, numConfineBars2, numConfineBars3,
                     clearHeight, axialMin, axialMax, vuAnalysis2, vuAnalysis3 }
    """
    # FORMA: circular = espiral (cambia Ag, el `d` de corte, las ramas y todo el
    # bloque de confinamiento a rho_s volumetrica). Default rectangular, o sea
    # un payload viejo entra por el mismo camino de antes.
    shape_shear = "circular" if str(data.get("shape") or "").lower().startswith("circ") else "rect"

    comunes = [
        "fc", "fy", "cover", "barDiameter", "barArea",
        "confineFy", "confineBarArea", "confineBarDiameter", "confineBarSpacing",
        "clearHeight", "axialMin", "axialMax", "vuAnalysis2", "vuAnalysis3",
    ]
    required = (comunes + ["diameter", "numBars"]) if shape_shear == "circular"         else (comunes + ["b", "h", "n3", "n2", "numConfineBars2", "numConfineBars3"])
    missing = [k for k in required if data.get(k) is None]
    if missing:
        return {"success": False, "error": f"Faltan campos: {', '.join(missing)}"}

    diameter_shear = float(data.get("diameter") or 0.0)

    result = column_shear_design(
        b=float(data.get("b") or diameter_shear), h=float(data.get("h") or diameter_shear), fc=float(data["fc"]), fy=float(data["fy"]),
        cover=float(data["cover"]), bar_diameter=float(data["barDiameter"]),
        n3=int(data.get("n3") or 0), n2=int(data.get("n2") or 0), bar_area=float(data["barArea"]),
        fyt=float(data["confineFy"]), confine_bar_area=float(data["confineBarArea"]),
        confine_bar_diameter=float(data["confineBarDiameter"]),
        confine_bar_spacing=float(data["confineBarSpacing"]),
        num_confine_bars2=int(data.get("numConfineBars2") or 0),
        num_confine_bars3=int(data.get("numConfineBars3") or 0),
        clear_height=float(data["clearHeight"]), axial_min=float(data["axialMin"]),
        axial_max=float(data["axialMax"]), vu_analysis2=float(data["vuAnalysis2"]),
        vu_analysis3=float(data["vuAnalysis3"]),
        code=normalize_design_code(data.get("code")),
        # Tope por resistencia de las vigas del nudo (ACI 318 18.7.6.1.1 in
        # fine) — opcional; sin el dato Ve queda gobernado por el Mpr de la
        # columna, que es lo conservador. Ver design/column_shear.py.
        joint_beam_moment=data.get("jointBeamMoment") or None,
        shape=shape_shear, diameter=diameter_shear,
        num_long_bars=int(data.get("numBars") or 0),
        # Convenciones de calculo seleccionables (nucleo confinado, area de Vc,
        # `d` del tope). Sin este campo van las de norma. Ver el bloque
        # CONVENCIONES en design/column_shear.py.
        conventions=data.get("conventions") or None,
    )
    return {"success": True, **result}


@app.route("/api/column-shear", methods=["POST"])
def column_shear():
    try:
        data = request.get_json(force=True) or {}
        response = _run_column_shear(data)
        status = 200 if response.get("success") else 400
        return jsonify(response), status

    except Exception as e:
        return (
            jsonify({"success": False, "error": str(e), "traceback": traceback.format_exc()}),
            500,
        )


_LOTE_MAXIMO = 60


def _run_lote(data, runner):
    """Varias columnas en UNA llamada (un solo proceso en el servidor): el CAD pide la
    interacción y el cortante de todas las columnas a la vez y, columna por columna,
    eran N procesos de Python peleando por la CPU del hosting y recalculando la misma
    superficie. Aquí las cachés de superficie y malla se reutilizan entre columnas de
    la misma sección. Un error en una columna no tumba a las demás."""
    items = data.get("items")
    if not isinstance(items, list) or not items:
        return {"success": False, "error": "Falta items (lista de payloads)."}
    if len(items) > _LOTE_MAXIMO:
        return {"success": False, "error": f"Máximo {_LOTE_MAXIMO} columnas por lote."}
    resultados = []
    for item in items:
        try:
            resultados.append(runner(item if isinstance(item, dict) else {}))
        except Exception as e:  # noqa: BLE001 — se informa por columna
            resultados.append({"success": False, "error": str(e)})
    return {"success": True, "results": resultados}


_CASOS_MAXIMO = 40


def _run_seismic_caso(data):
    """Un caso espectral (lo que hace `seismic-analyze`), con su validación."""
    if not OPENSEES_AVAILABLE:
        return {"success": False, "error": "OpenSeesPy no está disponible"}
    if not data.get("nodes"):
        return {"success": False, "error": "Se requiere al menos un nodo"}
    if not data.get("elements"):
        return {"success": False, "error": "Se requiere al menos un elemento"}
    if not data.get("spectrum_x") and not data.get("spectrum_y"):
        return {"success": False, "error": "Se requiere al menos un espectro (spectrum_x o spectrum_y)"}
    for key in ("spectrum_x", "spectrum_y"):
        spec = data.get(key)
        if spec and isinstance(spec[0], dict):
            data[key] = [(float(p["T"]), float(p["Sa"])) for p in spec]
    return sa.run_full_seismic_analysis(data)


def _run_seismic_lote(data):
    """Los casos espectrales de un modelo en UNA llamada: `comun` (el modelo, que viaja una vez) y en
    `items` lo propio de cada caso (espectros, nombre…). Un solo proceso, así que las respuestas por
    modo se calculan una vez (seismic/cache_modal.py). El error de un caso no tumba a los demás."""
    comun, items = data.get("comun") or {}, data.get("items")
    if not isinstance(comun, dict) or not isinstance(items, list) or not items:
        return {"success": False, "error": "Falta items (lista de casos)."}
    if len(items) > _CASOS_MAXIMO:
        return {"success": False, "error": f"Máximo {_CASOS_MAXIMO} casos por lote."}
    resultados = []
    for item in items:
        try:
            # El análisis escribe marcas en el payload: cada caso parte de su propia copia.
            caso = copy.deepcopy(comun)
            caso.update(item if isinstance(item, dict) else {})
            resultados.append(_run_seismic_caso(caso))
        except Exception as e:  # noqa: BLE001 — se informa por caso
            resultados.append({"success": False, "error": str(e), "traceback": traceback.format_exc()})
    return {"success": True, "results": resultados}


@app.route("/api/seismic/analyze-batch", methods=["POST"])
def seismic_analyze_batch():
    response = _run_seismic_lote(request.get_json(force=True) or {})
    return jsonify(response), 200 if response.get("success") else 400


@app.route("/api/column-interaction-batch", methods=["POST"])
def column_interaction_batch():
    response = _run_lote(request.get_json(force=True) or {}, _run_column_interaction)
    return jsonify(response), 200 if response.get("success") else 400


@app.route("/api/column-shear-batch", methods=["POST"])
def column_shear_batch():
    response = _run_lote(request.get_json(force=True) or {}, _run_column_shear)
    return jsonify(response), 200 if response.get("success") else 400


@app.route("/api/seismic/modal", methods=["POST"])
def modal_only():
    """
    Solo análisis modal (eigenvalue), sin aplicar espectro.
    Útil para verificar periodos y modos antes del RSA.

    Payload: mismos campos nodes, elements, supports (sin spectrum ni loads).
    Parámetro opcional: num_modes (default 6).
    """
    if not OPENSEES_AVAILABLE:
        return jsonify({"success": False, "error": "OpenSeesPy no disponible"}), 503

    try:
        data = request.get_json() or {}
        if not data.get("nodes") or not data.get("elements"):
            return (
                jsonify({"success": False, "error": "Se requieren nodes y elements"}),
                400,
            )

        num_modes = int(data.get("num_modes", 6))
        nodes, elements = sa.build_model_3d(data)
        num_modes = min(num_modes, max(1, len(nodes) * 2))
        modal = sa.run_modal_analysis(nodes, num_modes)

        return jsonify(
            {
                "success": True,
                "modes": modal["modal_info"],
                "num_modes": num_modes,
                "num_nodes": len(nodes),
            }
        )

    except Exception as e:
        return (
            jsonify(
                {"success": False, "error": str(e), "traceback": traceback.format_exc()}
            ),
            500,
        )


@app.route("/api/seismic/health", methods=["GET"])
def seismic_health_check():
    return jsonify(
        {
            "status": "ok",
            "service": "jhack-seismic-backend",
            "endpoint": "/api/seismic/analyze",
            "message": "Backend sísmico Flask disponible",
        }
    )


if __name__ == "__main__":
    print("\n" + "=" * 60)
    print("🚀 Servidor de Análisis Estructural")
    print("=" * 60)
    print(f"📡 OpenSeesPy disponible: {'✅ SI' if OPENSEES_AVAILABLE else '❌ NO'}")
    print("📍 Endpoints:")
    print("   - GET  /health")
    print("   - GET  /api/opensees/status")
    print("   - POST /api/analyze")
    print("   - GET/POST /api/analyze/modal-test")
    print("=" * 60)
    print("🌐 Servidor corriendo en http://localhost:5001")
    print("=" * 60 + "\n")

    app.run(debug=True, port=5001, host="0.0.0.0")
