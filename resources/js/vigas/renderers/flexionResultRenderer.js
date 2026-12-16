import { StructuralUtils } from "../calculators/SharedCalculatorUtils.js";
import { peralteEfectivo, momentoResistente } from "../calculators/criteriosE060.js";

import { createSteelEditor } from "../utils/steelEditor.js";
import { createResultCard } from '../../sheets/resultCard.js';

export const renderFlexionResult = (containerId, flexionData, onUpdate = null) => {
    const container = document.querySelector(containerId);
    if (!container) return;

    if (!flexionData || flexionData.type !== 'FLEXION_INTERACTIVE') {
        console.warn("Datos de flexión inválidos o formato incorrecto");
        return;
    }

    // Shared state callback - NOT USED, handleSteelChange calls onUpdate directly
    // Keeping this for reference but the actual callback is triggered in handleSteelChange

    // Avisos generales (p. ej. tabla sin envolvente) y sistema con el que se diseñó.
    document.getElementById("flexion-avisos")?.remove();
    if (flexionData.avisos?.length || flexionData.sistemaNombre) {
        const avisos = document.createElement("div");
        avisos.id = "flexion-avisos";
        avisos.className = "pr-panel arco-note";
        avisos.innerHTML = [
            flexionData.sistemaNombre ? `<p><strong>Sistema estructural:</strong> ${flexionData.sistemaNombre}</p>` : "",
            ...(flexionData.avisos || []).map((t) => `<p style="color:#b45309"><strong>Aviso:</strong> ${t}</p>`),
        ].join("");
        container.appendChild(avisos);
    }

    // Render Negative Section
    if (flexionData.negativo) {
        renderSectionTable(container, flexionData.negativo, flexionData.numTramos, "NEGATIVO", onUpdate);
    }

    // Render Positive Section
    if (flexionData.positivo) {
        renderSectionTable(container, flexionData.positivo, flexionData.numTramos, "POSITIVO", onUpdate);
    }
};

const handleSteelChange = (e, tableState, numTramos, sectionType, onUpdate) => {
    const select = e.target;
    const tramo = parseInt(select.dataset.tramo);
    const pos = parseInt(select.dataset.pos);
    const layerIndex = parseInt(select.dataset.layer);
    const newValue = parseFloat(select.value) || 0;
    const diametros = select.diametros || [];

    // Update state
    if (tableState[tramo] && tableState[tramo][pos]) {
        const cellState = tableState[tramo][pos];

        // Ensure layer exists
        if (!cellState.layers[layerIndex]) {
            cellState.layers[layerIndex] = { value: 0 };
        }
        cellState.layers[layerIndex].value = newValue;
        cellState.layers[layerIndex].diametros = diametros;

        // Calculate As_real (Sum of all layers)
        let As_real = 0;
        cellState.layers.forEach(l => {
            As_real += (l.value || 0);
        });

        const meta = cellState.meta;
        // Determine numCapas
        const numCapas = cellState.layers.length;

        // Peralte efectivo con las barras elegidas (la mayor de todas las capas) y el número de capas.
        const d_real = dDeCelda(cellState);
        const phiMn_tonm = momentoResistente({ As: As_real, b: meta.b, d: d_real, fc: meta.fc, fy: meta.fy });

        // Update DOM for Summary Rows
        const updateCell = (key, val, decimals = 2) => {
            const cellId = `cell_${sectionType}_t${tramo}_p${pos}_${key}`;
            const cell = document.getElementById(cellId);
            if (cell) {
                const valContainer = cell.querySelector(".value-container");
                if (valContainer) {
                    valContainer.textContent = StructuralUtils.round(val, decimals);
                } else {
                    cell.textContent = StructuralUtils.round(val, decimals);
                }
            }
        };

        updateCell("As_real_summary", As_real);
        updateCell("dReal_summary", d_real);
        updateCell("PhiMn_summary", phiMn_tonm);

        // Verification — comparación DIRECTA contra la demanda real (ΦMn ≥ Mu,
        // el chequeo que exige ACI 318/E.060), no un proxy indirecto.
        //
        // Antes: `As_real < As_max && As_real >= As_usar` — comparaba el acero
        // elegido contra `As_usar` (el teórico que calculó FlexionCalculator).
        // El problema: cuando el discriminante de la cuadrática sale negativo
        // (la sección, aunque se refuerce al máximo dúctil As_max, no alcanza
        // para el momento actuante — necesitaría acero a compresión),
        // FlexionCalculator no lo detecta: cae a As=0 y de ahí a
        // `As_usar = As_min`. Con el chequeo viejo, CUALQUIER combinación de
        // barras entre As_min y As_max marcaba "CUMPLE" en verde, aunque la
        // viga en la realidad no resista el momento — falso positivo de
        // seguridad. Comparando ΦMn (ya calculado arriba con el acero REAL)
        // contra Mu (la demanda real, meta.Mu) se detecta el caso sin
        // depender de que As_usar haya salido bien.
        const verifCell = document.getElementById(`cell_${sectionType}_t${tramo}_p${pos}_verif_summary`);

        if (verifCell) {
            const v = verificarCelda({ As_real, phiMn: phiMn_tonm, meta });
            verifCell.textContent = v.texto;
            verifCell.title = v.detalle;
            verifCell.className = v.cumple
                ? "px-2 py-2 text-center font-bold text-xs bg-green-50 text-green-700 border-r border-gray-200 dark:border-gray-700 dark:bg-green-900/30 dark:text-green-400"
                : "px-2 py-2 text-center font-bold text-xs bg-red-50 text-red-600 border-r border-gray-200 dark:border-gray-700 dark:bg-red-900/30 dark:text-red-400";
        }

        // --- Trigger Update Callback ---
        if (onUpdate) {
            // Gather all relevant values from the current state
            const gatheredData = {
                phiMn: [],
                asReal: [],
                dReal: []
            };

            for (let i = 1; i <= numTramos; i++) {
                for (let p = 0; p < 3; p++) {
                    const cell = tableState[i][p];

                    let lAs = 0;
                    cell.layers.forEach(l => lAs += (l.value || 0));

                    let pMn = 0;
                    let d_val = 0;

                    if (lAs > 0 && cell.meta.b > 0 && cell.meta.fc > 0) {
                        d_val = dDeCelda(cell);
                        pMn = momentoResistente({ As: lAs, b: cell.meta.b, d: d_val, fc: cell.meta.fc, fy: cell.meta.fy }); // tonf·m
                    }

                    gatheredData.phiMn.push(pMn);
                    gatheredData.asReal.push(lAs);
                    gatheredData.dReal.push(d_val);
                }
            }

            onUpdate(gatheredData, sectionType);
        }
    }
};

/** d (cm) de una celda con las barras elegidas: la mayor barra de sus capas y el número de capas. */
const dDeCelda = (cellState) => {
    const meta = cellState.meta;
    const diam = cellState.layers.flatMap((l) => l.diametros || []);
    return peralteEfectivo({
        h: meta.h,
        recubrimiento: meta.recubrimiento,
        dbEstribo: meta.dbEstribo,
        dbLong: diam.length ? Math.max(...diam) : meta.dbLong,
        capas: cellState.layers.length,
    });
};

/**
 * Verificación de una celda con el acero real: ΦMn ≥ Mu (E.060 10.2), As ≥ As mín (10.5, sin la
 * excepción 10.5.3 en vigas sismorresistentes) y As ≤ As máx (10.3.4 / 21.5.2.1).
 */
export const verificarCelda = ({ As_real, phiMn, meta }) => {
    const Mu = Math.abs(meta.Mu || 0) / 100000;
    if (meta.insuficiente) return { cumple: false, texto: "SECCIÓN INSUFICIENTE", detalle: "Aumentar la sección: el acero requerido supera el máximo." };
    const fallas = [];
    if (phiMn + 1e-9 < Mu) fallas.push(`ΦMn ${phiMn.toFixed(2)} < Mu ${Mu.toFixed(2)} tonf·m`);
    if (As_real + 1e-9 < (meta.As_min || 0)) fallas.push(`As ${As_real.toFixed(2)} < As mín ${(meta.As_min || 0).toFixed(2)} cm²`);
    if (As_real > (meta.As_max || Infinity) + 1e-9) fallas.push(`As ${As_real.toFixed(2)} > As máx ${(meta.As_max || 0).toFixed(2)} cm²`);
    return fallas.length ? { cumple: false, texto: "NO CUMPLE", detalle: fallas.join(" · ") } : { cumple: true, texto: "CUMPLE", detalle: "ΦMn ≥ Mu, As mín ≤ As ≤ As máx" };
};

const renderSectionTable = (container, sectionData, numTramos, sectionType, onUpdate = null) => {
    // Generate a unique ID for this section table to prevent duplicates
    const wrapperId = `flexion-section-${sectionType}`;

    // Check if it already exists and remove it
    const existingWrapper = document.getElementById(wrapperId);
    if (existingWrapper) {
        existingWrapper.remove();
    }

    const {wrapper:tableWrapper,scroll} = createResultCard(sectionData.title,wrapperId);

    const table = document.createElement("table");
    table.className = "min-w-full divide-y divide-gray-300 dark:divide-gray-700 border-collapse text-sm";
    table.classList.add('sheet-data-table');

    // State storage for this specific table section
    // Stores current layers and metadata needed for recalculation
    // Structure: state[tramoIndex][posIndex] = { layers: [], meta: {} }
    const tableState = [];

    // Initialize State from Data
    let k = 0;
    for (let i = 1; i <= numTramos; i++) {
        tableState[i] = [];
        for (let pos = 0; pos < 3; pos++) {
            tableState[i][pos] = {
                layers: [{ value: 0 }], // Start with 1 empty layer
                meta: sectionData.data.meta[k] // Store metadata (b, h, fc, etc.)
            };
            k++;
        }
    }

    // --- HEADER ---
    const thead = document.createElement("thead");
    thead.className = "bg-gray-700 dark:bg-gray-900 text-white";

    const trHead1 = document.createElement("tr");
    trHead1.innerHTML = `
        <th rowspan="2" class="px-4 py-2 text-left border border-gray-600">Descripcion</th>
        <th rowspan="2" class="px-4 py-2 text-center border border-gray-600">Simb.</th>
    `;

    for (let i = 1; i <= numTramos; i++) {
        const th = document.createElement("th");
        th.colSpan = 3;
        th.className = "px-4 py-2 text-center border border-gray-600 bg-gray-600 dark:bg-gray-800";
        th.textContent = `TRAMO ${i}`;
        trHead1.appendChild(th);
    }
    thead.appendChild(trHead1);

    const trHead2 = document.createElement("tr");
    for (let i = 1; i <= numTramos; i++) {
        ["Inicio", "Medio", "Final"].forEach(sub => {
            const th = document.createElement("th");
            th.className = "px-2 py-1 text-center text-xs font-medium uppercase border border-gray-600";
            th.textContent = sub;
            trHead2.appendChild(th);
        });
    }
    thead.appendChild(trHead2);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    tbody.className = "divide-y divide-gray-200 bg-white dark:divide-gray-700 dark:bg-gray-800";

    // --- ROWS GENERATOR ---
    const createRow = (name, symbol, dataKey, unit, decimals = 2, isInput = false, rowIdPrefix = "") => {
        const tr = document.createElement("tr");
        tr.className = "hover:bg-gray-50 text-gray-950 dark:text-gray-50 dark:hover:bg-gray-700 transition-colors duration-150";

        tr.innerHTML = `
            <td class="px-4 py-2 font-medium border-r border-gray-200 dark:border-gray-700">${name}</td>
            <td class="px-4 py-2 text-center text-gray-500 border-r border-gray-200 dark:border-gray-700">${symbol}</td>
        `;

        let dataIndex = 0;
        for (let i = 1; i <= numTramos; i++) {
            for (let pos = 0; pos < 3; pos++) {
                const td = document.createElement("td");
                td.className = "px-2 py-2 text-center border-r border-gray-200 dark:border-gray-700";

                const cellId = `${sectionType}_t${i}_p${pos}_${rowIdPrefix || dataKey}`;
                td.id = `cell_${cellId}`;

                if (isInput) {
                    td.innerHTML = `<input type="text" class="w-full text-center bg-gray-50 rounded border" />`;
                } else {
                    // Handle missing data (e.g., As_real which is calculated client-side)
                    let val = 0;
                    if (sectionData.data[dataKey] && sectionData.data[dataKey][dataIndex] !== undefined) {
                        val = sectionData.data[dataKey][dataIndex];
                    }

                    const displayVal = StructuralUtils.round(val, decimals);

                    // Add spans for value and unit to easily update them later
                    td.innerHTML = `
                        <div class="font-bold text-gray-900 dark:text-white value-container">${displayVal}</div>
                        <div class="text-xs text-gray-500">${unit}</div>
                    `;
                }
                tr.appendChild(td);
                dataIndex++;
            }
        }
        return tr;
    };

    // Fila de texto (origen del momento, motivo del mínimo, estado).
    const createTextRow = (name, symbol, dataKey, estilo = "") => {
        const tr = document.createElement("tr");
        tr.className = "text-gray-950 dark:text-gray-50";
        tr.innerHTML = `
            <td class="px-4 py-2 font-medium border-r border-gray-200 dark:border-gray-700">${name}</td>
            <td class="px-4 py-2 text-center text-gray-500 border-r border-gray-200 dark:border-gray-700">${symbol}</td>
        `;
        (sectionData.data[dataKey] || []).forEach((t) => {
            const td = document.createElement("td");
            td.className = "px-2 py-1 text-center text-xs border-r border-gray-200 dark:border-gray-700";
            if (t && estilo) td.style.cssText = estilo;
            td.textContent = t || "—";
            tr.appendChild(td);
        });
        return tr;
    };
    const hay = (key) => (sectionData.data[key] || []).some((v) => (typeof v === "string" ? v : Number(v) > 0));
    const signo = sectionType === "NEGATIVO" ? "−" : "+";

    // 1. Momento de diseño: del análisis (envolvente) → cara del apoyo → mínimos sísmicos.
    tbody.appendChild(createRow(`Momento último en el eje (M${signo})`, "Mu eje", "Mu_eje", "tonf-m"));
    tbody.appendChild(createTextRow("Tomado de", "", "origen"));
    if (hay("apoyo")) {
        tbody.appendChild(createRow("Ancho del apoyo", "c", "apoyo", "cm", 0));
        tbody.appendChild(createRow("Momento en la cara del apoyo (E.060 8.7.4)", "Mu cara", "Mu_cara", "tonf-m"));
    }
    if (hay("motivo")) tbody.appendChild(createTextRow("Mínimo sísmico aplicado", "", "motivo", "color:#b45309"));
    tbody.appendChild(createRow("Momento de diseño", "Mu", "Mu_final", "tonf-m"));
    tbody.appendChild(createRow("Peralte efectivo (recubrimiento, estribo, barra, capas)", "d", "d", "cm"));
    tbody.appendChild(createRow("Altura del bloque comprimido", "a", "a", "cm"));
    tbody.appendChild(createRow("Refuerzo calculado", "𝐴𝑠", "As", "cm²"));
    tbody.appendChild(createRow(`Refuerzo mínimo (${(sectionData.data.As_min_gobierna || [])[0] || "E.060 10.5"})`, "𝐴𝑠_𝑚𝑖𝑛", "As_min", "cm²"));
    tbody.appendChild(createRow("Acero balanceado (E.060 10.3.2)", "𝐴𝑠b", "As_bal", "cm²"));
    tbody.appendChild(createRow(`Refuerzo máximo (${(sectionData.data.As_max_gobierna || [])[0] || "E.060 10.3.4"})`, "𝐴𝑠_𝑚á𝑥", "As_max", "cm²"));
    tbody.appendChild(createRow("Acero a usar", "𝐴𝑠_usar", "As_usar", "cm²"));
    if (hay("estado")) tbody.appendChild(createTextRow("Estado", "", "estado", "color:#dc2626;font-weight:700"));
    // tbody.appendChild(createRow("Momento último", "Mu", "Mu", "kg·cm", 0));
    // tbody.appendChild(createRow("Resistencia Diseño", "φMn", "Md", "kg·cm", 0));



    // --- DYNAMIC LAYERS SECTION ---
    const layersContainer = document.createElement("tbody");
    layersContainer.id = `layers_${sectionType}`;
    layersContainer.className = "border-t border-gray-300 dark:border-gray-600";

    // 1. Determine Max Layers for this section
    // 'sectionData.capas' structure depends on 'getValue' logic in calculator, 
    // but usually it's tramo1: {a:1, b:1, c:1}, tramo2: ...
    // We need to find the global maximum of layers to render the rows.
    let maxLayersGlobal = 0;

    // Check structure of sectionData.capas
    const capasData = sectionData.capas || {};

    // Helper to get number of layers for a specific cell
    const getLayerCount = (tramo, pos) => {
        let val = capasData;
        const tramoKey = `tramo${tramo}`;
        if (val && typeof val === 'object' && tramoKey in val) {
            val = val[tramoKey];
        }

        let count = 1; // Default
        if (val && typeof val === 'object' && !Array.isArray(val)) {
            if (pos === 0) count = Number(val.a) || 1;
            if (pos === 1) count = Number(val.b) || 1;
            if (pos === 2) count = Number(val.c) || 1;
        } else if (Array.isArray(val)) {
            count = Number(val[pos]) || 1;
        } else {
            count = Number(val) || 1;
        }
        return count;
    };

    // Calculate Global Max
    for (let i = 1; i <= numTramos; i++) {
        for (let pos = 0; pos < 3; pos++) {
            const count = getLayerCount(i, pos);
            if (count > maxLayersGlobal) maxLayersGlobal = count;

            // Initializing state with correct number of empty layers
            // Reset layers first to be sure
            tableState[i][pos].layers = [];
            for (let L = 0; L < count; L++) {
                tableState[i][pos].layers.push({ value: 0 });
            }
        }
    }

    if (maxLayersGlobal < 1) maxLayersGlobal = 1;

    // Helper to create a Layer Row
    const createLayerRow = (layerIndex) => {
        const tr = document.createElement("tr");
        tr.className = "bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 layer-row transition-colors";
        tr.dataset.layerIndex = layerIndex;

        tr.innerHTML = `
            <td class="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 border-r border-gray-200 dark:border-gray-700">
                Capa ${layerIndex + 1}
            </td>
            <td class="px-4 py-2 text-center text-gray-500 border-r border-gray-200 dark:border-gray-700">
                <!-- No delete button -->
            </td>
        `;

        for (let i = 1; i <= numTramos; i++) {
            for (let pos = 0; pos < 3; pos++) {
                const td = document.createElement("td");
                td.className = "px-1 py-1 border-r border-gray-200";

                // Check if this cell should have this layer
                const cellLayerCount = getLayerCount(i, pos);

                if (layerIndex < cellLayerCount) {
                    td.appendChild(createSteelEditor((area, info = {}) => {
                        handleSteelChange({ target: {
                            dataset: { tramo: i, pos, layer: layerIndex }, value: area, diametros: info.diametros || []
                        } }, tableState, numTramos, sectionType, onUpdate);
                    }, `${sectionType}, tramo ${i}, posición ${pos + 1}, capa ${layerIndex + 1}`));
                } else {
                    // Empty cell for easier reading
                    td.className += " bg-gray-100 dark:bg-gray-800/50";
                    td.innerHTML = `<span class="text-gray-300 dark:text-gray-600 text-xs">-</span>`;
                }
                tr.appendChild(td);
            }
        }
        return tr;
    };

    // Create rows based on Global Max
    for (let L = 0; L < maxLayersGlobal; L++) {
        layersContainer.appendChild(createLayerRow(L));
    }

    // Append Rows to Table
    table.appendChild(tbody);
    table.appendChild(layersContainer);

    // --- SUMMARY SECTION (New) ---
    const summaryContainer = document.createElement("tbody");
    summaryContainer.id = `summary_${sectionType}`;
    summaryContainer.className = "bg-gray-50 dark:bg-gray-800/80 border-t border-gray-300 dark:border-gray-600";

    const createSummaryRow = (label, symbol, key, unit, decimals = 2) => {
        const tr = document.createElement("tr");
        tr.className = "hover:bg-gray-100 dark:hover:bg-gray-700";
        tr.innerHTML = `
            <td class="px-4 py-2 font-bold text-gray-700 dark:text-gray-300 border-r border-gray-200 dark:border-gray-700">${label}</td>
            <td class="px-4 py-2 text-center text-gray-500 border-r border-gray-200 dark:border-gray-700">${symbol}</td>
        `;

        for (let i = 1; i <= numTramos; i++) {
            for (let pos = 0; pos < 3; pos++) {
                const td = document.createElement("td");
                td.className = "px-2 py-2 text-center border-r border-gray-200 dark:border-gray-700";
                td.id = `cell_${sectionType}_t${i}_p${pos}_${key}`;

                // Initialize with 0 or default
                td.innerHTML = `
                     <div class="font-bold text-gray-900 dark:text-white value-container">0.00</div>
                     <div class="text-xs text-gray-500">${unit}</div>
                `;
                tr.appendChild(td);
            }
        }
        return tr;
    };

    // 1. Acero Real
    summaryContainer.appendChild(createSummaryRow("Acero Real", "As", "As_real_summary", "cm²"));
    summaryContainer.appendChild(createSummaryRow("Peralte efectivo real", "d", "dReal_summary", "cm"));

    // 2. moment resistente
    summaryContainer.appendChild(createSummaryRow("Momento resistente", "ΦMn", "PhiMn_summary", "tonf-m"));

    // 3. Verificacion Row
    const trVerifSummary = document.createElement("tr");
    trVerifSummary.className = "hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors";
    trVerifSummary.innerHTML = `
        <td class="px-4 py-2 font-bold text-gray-700 dark:text-gray-300 border-r border-gray-200 dark:border-gray-700">Verificacion</td>
        <td class="px-4 py-2 text-center text-gray-500 border-r border-gray-200 dark:border-gray-700">Verif.</td>
    `;
    for (let i = 1; i <= numTramos; i++) {
        for (let pos = 0; pos < 3; pos++) {
            const td = document.createElement("td");
            td.className = "px-2 py-2 text-center font-bold text-xs border-r border-gray-200 dark:border-gray-700";
            td.id = `cell_${sectionType}_t${i}_p${pos}_verif_summary`;
            td.textContent = "NO CUMPLE"; // Default state before calculation
            td.className += " bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400";
            trVerifSummary.appendChild(td);
        }
    }
    summaryContainer.appendChild(trVerifSummary);

    table.appendChild(summaryContainer);

    scroll.appendChild(table);
    container.appendChild(tableWrapper);
};

// 5. Verification


