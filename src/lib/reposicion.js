// Lógica de StockLab: lectura de CSV, validación, cálculo de reposición,
// asignación de presupuesto y exportación de la orden de compra.
// Todas las funciones exportadas son puras (no tocan el DOM ni estado global).
import Papa from 'papaparse';

export const COLUMNAS_REQUERIDAS = [
  'sku',
  'nombre',
  'categoria',
  'stock_actual',
  'demanda_diaria',
  'desv_demanda',
  'lead_time_dias',
  'costo_unitario',
];

/** Columnas que se leen si existen; si faltan se usa un valor por defecto con advertencia. */
export const COLUMNAS_OPCIONALES = ['unidad_empaque'];

/** Columnas que muestra la tabla editable. */
export const COLUMNAS_TABLA = [...COLUMNAS_REQUERIDAS, ...COLUMNAS_OPCIONALES];

export const CAMPOS_NUMERICOS = [
  'stock_actual',
  'demanda_diaria',
  'desv_demanda',
  'lead_time_dias',
  'costo_unitario',
];

export const ETIQUETAS = {
  sku: 'SKU',
  nombre: 'Nombre',
  categoria: 'Categoría',
  stock_actual: 'Stock actual',
  demanda_diaria: 'Demanda diaria',
  desv_demanda: 'Desv. demanda',
  lead_time_dias: 'Lead time (días)',
  costo_unitario: 'Costo unitario',
  unidad_empaque: 'Unidad de empaque',
};

export const NIVELES_SERVICIO = [
  { valor: '90', etiqueta: '90 %', z: 1.28 },
  { valor: '95', etiqueta: '95 %', z: 1.65 },
  { valor: '99', etiqueta: '99 %', z: 2.33 },
];

export const NIVEL_POR_DEFECTO = '95';
export const DIAS_COBERTURA_POR_DEFECTO = 30;

export const ESTADOS = { CRITICO: 'Crítico', REORDENAR: 'Reordenar', OK: 'OK' };
const ORDEN_ESTADO = { [ESTADOS.CRITICO]: 0, [ESTADOS.REORDENAR]: 1, [ESTADOS.OK]: 2 };

export const ESTADOS_ORDEN = { EN_ORDEN: 'En orden', PENDIENTE: 'Pendiente por presupuesto' };

export function zPorNivel(nivel) {
  const n = NIVELES_SERVICIO.find((x) => x.valor === String(nivel));
  return n ? n.z : null;
}

/** Fila vacía para la tabla editable. */
export function filaVacia() {
  return Object.fromEntries(COLUMNAS_TABLA.map((c) => [c, '']));
}

/** ¿El nombre de archivo parece un CSV? */
export function esNombreCSV(nombre) {
  return typeof nombre === 'string' && /\.csv$/i.test(nombre.trim());
}

const normalizarEncabezado = (h) =>
  String(h ?? '')
    .replace(/^﻿/, '')
    .trim()
    .toLowerCase();

/**
 * Convierte el texto de un CSV en filas con su número de fila
 * (el encabezado es la fila 1). Ignora columnas adicionales y líneas vacías.
 * @returns {{ filas: {fila:number, datos:object}[], error: string|null }}
 */
export function parsearCSV(texto) {
  if (typeof texto !== 'string' || texto.trim() === '') {
    return { filas: [], error: 'El archivo está vacío: no hay datos que simular.' };
  }
  if (texto.includes('\u0000')) {
    return { filas: [], error: 'El archivo no es un CSV de texto válido.' };
  }

  const { data } = Papa.parse(texto.replace(/^﻿/, ''), { skipEmptyLines: false });
  const encabezado = (data[0] || []).map(normalizarEncabezado);
  const faltantes = COLUMNAS_REQUERIDAS.filter((c) => !encabezado.includes(c));
  if (faltantes.length > 0) {
    return {
      filas: [],
      error:
        'El archivo no tiene el formato esperado. Faltan columnas obligatorias: ' +
        faltantes.join(', ') +
        '.',
    };
  }

  const indices = Object.fromEntries(COLUMNAS_TABLA.map((c) => [c, encabezado.indexOf(c)]));
  const filas = [];
  for (let i = 1; i < data.length; i++) {
    const celdas = data[i];
    if (!celdas || celdas.every((c) => String(c ?? '').trim() === '')) continue;
    const datos = {};
    for (const c of COLUMNAS_TABLA) {
      datos[c] = indices[c] === -1 ? '' : String(celdas[indices[c]] ?? '').trim();
    }
    filas.push({ fila: i + 1, datos });
  }

  if (filas.length === 0) {
    return { filas: [], error: 'El archivo solo tiene encabezado: no hay filas de datos.' };
  }
  return { filas, error: null };
}

/** Convierte texto a número. Acepta coma decimal ("0,25"). Devuelve null si no es numérico. */
export function aNumero(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let s = String(valor ?? '').trim();
  if (s === '') return null;
  if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lee la unidad de empaque. Si falta o no es un entero > 0, usa 1 y devuelve una advertencia.
 * @returns {{ valor: number, advertencia: string|null }}
 */
export function leerUnidadEmpaque(crudo) {
  const s = String(crudo ?? '').trim();
  if (s === '') return { valor: 1, advertencia: 'Unidad de empaque vacía: se usa 1' };
  const n = aNumero(s);
  if (n === null) return { valor: 1, advertencia: `Unidad de empaque no es numérica ("${s}"): se usa 1` };
  if (n <= 0) return { valor: 1, advertencia: `Unidad de empaque ≤ 0 (${s}): se usa 1` };
  if (!Number.isInteger(n)) return { valor: 1, advertencia: `Unidad de empaque no es un número entero (${s}): se usa 1` };
  return { valor: n, advertencia: null };
}

/**
 * Valida una fila. Devuelve el ítem listo para calcular (con posibles advertencias)
 * o la lista de motivos de rechazo.
 * @returns {{ ok: true, item: object, advertencias: string[] } | { ok: false, motivos: string[] }}
 */
export function validarFila(datos) {
  const motivos = [];
  const sku = String(datos?.sku ?? '').trim();
  if (sku === '') motivos.push('SKU vacío');

  const valores = {};
  for (const campo of CAMPOS_NUMERICOS) {
    const crudo = String(datos?.[campo] ?? '').trim();
    if (crudo === '') {
      motivos.push(`${ETIQUETAS[campo]} vacío`);
      continue;
    }
    const n = aNumero(crudo);
    if (n === null) {
      motivos.push(`${ETIQUETAS[campo]} no es numérico ("${crudo}")`);
      continue;
    }
    valores[campo] = n;
  }

  if (valores.stock_actual !== undefined && valores.stock_actual < 0)
    motivos.push('Stock actual negativo');
  if (valores.demanda_diaria !== undefined && valores.demanda_diaria < 0)
    motivos.push('Demanda diaria negativa');
  if (valores.desv_demanda !== undefined && valores.desv_demanda < 0)
    motivos.push('Desviación de la demanda negativa');
  if (valores.lead_time_dias !== undefined && valores.lead_time_dias <= 0)
    motivos.push('Lead time debe ser mayor que 0');
  if (valores.costo_unitario !== undefined && valores.costo_unitario <= 0)
    motivos.push('Costo unitario debe ser mayor que 0');

  if (motivos.length > 0) return { ok: false, motivos };

  const empaque = leerUnidadEmpaque(datos.unidad_empaque);
  return {
    ok: true,
    item: {
      sku,
      nombre: String(datos.nombre ?? '').trim(),
      categoria: String(datos.categoria ?? '').trim() || 'Sin categoría',
      ...valores,
      unidad_empaque: empaque.valor,
    },
    advertencias: empaque.advertencia ? [empaque.advertencia] : [],
  };
}

// Redondea a 6 decimales antes del techo para evitar que el ruido de coma
// flotante (p. ej. 70.00000000001) sume una unidad de más.
const techo = (x) => Math.ceil(Number(x.toFixed(6)));
const redondear = (x, decimales) => {
  const f = 10 ** decimales;
  return Math.round((x + Number.EPSILON) * f) / f;
};
const aCentimos = (soles) => Math.round(soles * 100);

/** Redondea una cantidad hacia arriba al múltiplo de la unidad de empaque. */
export function redondearAEmpaque(cantidad, empaque) {
  if (cantidad <= 0) return 0;
  const e = empaque > 0 ? empaque : 1;
  return techo(cantidad / e) * e;
}

/** Calcula la reposición de un ítem válido. */
export function calcularFila(item, z, diasCobertura) {
  const { stock_actual: stock, demanda_diaria: d, desv_demanda: s, lead_time_dias: lt } = item;
  const empaque = item.unidad_empaque > 0 ? item.unidad_empaque : 1;
  const demandaLT = d * lt;
  const ss = techo(z * s * Math.sqrt(lt));
  const rop = techo(demandaLT + ss);
  const stockObjetivo = techo(d * (lt + diasCobertura) + ss);
  const cantidadNecesaria = stock <= rop ? Math.max(0, techo(stockObjetivo - stock)) : 0;
  const cantidad = redondearAEmpaque(cantidadNecesaria, empaque);
  const cobertura = d > 0 ? redondear(stock / d, 1) : Infinity;

  let estado = ESTADOS.OK;
  if (stock < demandaLT) estado = ESTADOS.CRITICO;
  else if (stock <= rop) estado = ESTADOS.REORDENAR;

  return {
    ...item,
    unidad_empaque: empaque,
    ss,
    rop,
    stockObjetivo,
    cantidadNecesaria,
    cantidad,
    cobertura,
    estado,
    costoLinea: redondear(cantidad * item.costo_unitario, 2),
  };
}

/** Orden: Crítico → Reordenar → OK; dentro de cada estado, menos días de cobertura primero. */
export function compararResultados(a, b) {
  return (
    ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] ||
    (a.cobertura === b.cobertura ? 0 : a.cobertura < b.cobertura ? -1 : 1) ||
    a.sku.localeCompare(b.sku)
  );
}

/**
 * Asigna prioridad (1, 2, 3…) a las líneas con pedido > 0 y las marca
 * "En orden" si la línea completa cabe en el presupuesto restante, o
 * "Pendiente por presupuesto" si no. presupuesto = null significa sin límite.
 * Las líneas sin pedido quedan con prioridad y estadoOrden en null.
 */
export function asignarPresupuesto(resultados, presupuesto = null) {
  const sinLimite = presupuesto === null || presupuesto === undefined;
  let restante = sinLimite ? Infinity : aCentimos(presupuesto);
  const ordenadas = [...resultados].sort(compararResultados);
  const asignacion = new Map();
  let prioridad = 0;
  for (const r of ordenadas) {
    if (r.cantidad <= 0) continue;
    prioridad++;
    const costo = aCentimos(r.costoLinea);
    const cabe = costo <= restante;
    if (cabe) restante -= costo;
    asignacion.set(r, { prioridad, estadoOrden: cabe ? ESTADOS_ORDEN.EN_ORDEN : ESTADOS_ORDEN.PENDIENTE });
  }
  return resultados.map((r) => ({ ...r, ...(asignacion.get(r) ?? { prioridad: null, estadoOrden: null }) }));
}

export function resumir(resultados) {
  const r = {
    criticos: 0,
    reordenar: 0,
    ok: 0,
    costoTotal: 0, // costo del pedido completo (todas las líneas con pedido)
    unidadesTotales: 0,
    costoOrden: 0, // costo de las líneas "En orden"
    unidadesOrden: 0,
    lineasEnOrden: 0,
    lineasPendientes: 0,
  };
  let totalC = 0;
  let ordenC = 0;
  for (const x of resultados) {
    if (x.estado === ESTADOS.CRITICO) r.criticos++;
    else if (x.estado === ESTADOS.REORDENAR) r.reordenar++;
    else r.ok++;
    totalC += aCentimos(x.costoLinea);
    r.unidadesTotales += x.cantidad;
    if (x.estadoOrden === ESTADOS_ORDEN.EN_ORDEN) {
      ordenC += aCentimos(x.costoLinea);
      r.unidadesOrden += x.cantidad;
      r.lineasEnOrden++;
    } else if (x.estadoOrden === ESTADOS_ORDEN.PENDIENTE) {
      r.lineasPendientes++;
    }
  }
  r.costoTotal = totalC / 100;
  r.costoOrden = ordenC / 100;
  return r;
}

/**
 * Interpreta el presupuesto: vacío = sin límite (null).
 * @returns {{ valor: number|null, error: string|null }}
 */
export function leerPresupuesto(valor) {
  if (valor === null || valor === undefined || String(valor).trim() === '') return { valor: null, error: null };
  const n = aNumero(valor);
  if (n === null) return { valor: null, error: `El presupuesto máximo debe ser un número ("${String(valor).trim()}" no es válido).` };
  if (n < 0) return { valor: null, error: 'El presupuesto máximo no puede ser negativo.' };
  return { valor: n, error: null };
}

/**
 * Ejecuta la simulación completa.
 * @param {{fila:number|null, etiqueta?:string, datos:object}[]} filas
 * @param {{nivelServicio:string, diasCobertura:number|string, presupuesto?:number|string|null}} params
 */
export function simular(
  filas,
  { nivelServicio = NIVEL_POR_DEFECTO, diasCobertura = DIAS_COBERTURA_POR_DEFECTO, presupuesto = null } = {}
) {
  const vacio = { resultados: [], rechazadas: [], advertencias: [], resumen: resumir([]), presupuesto: null };
  if (!Array.isArray(filas) || filas.length === 0) {
    return { ...vacio, error: 'No hay datos: carga un CSV, usa los datos de ejemplo o agrega filas a la tabla.' };
  }
  const z = zPorNivel(nivelServicio);
  if (z === null) return { ...vacio, error: 'Nivel de servicio no válido.' };
  const dias = aNumero(diasCobertura);
  if (dias === null || dias < 0) {
    return { ...vacio, error: 'Los días de cobertura objetivo deben ser un número mayor o igual a 0.' };
  }
  const pres = leerPresupuesto(presupuesto);
  if (pres.error) return { ...vacio, error: pres.error };

  const calculados = [];
  const rechazadas = [];
  const advertencias = [];
  for (const f of filas) {
    const etiqueta = f.etiqueta ?? (f.fila != null ? `Fila ${f.fila}` : 'Fila manual');
    const sku = String(f.datos?.sku ?? '').trim();
    const v = validarFila(f.datos);
    if (v.ok) {
      calculados.push(calcularFila(v.item, z, dias));
      for (const a of v.advertencias) advertencias.push({ fila: f.fila ?? null, etiqueta, sku, motivo: a });
    } else {
      rechazadas.push({ fila: f.fila ?? null, etiqueta, sku, motivo: v.motivos.join('; ') });
    }
  }
  calculados.sort(compararResultados);
  const resultados = asignarPresupuesto(calculados, pres.valor);
  const resumen = resumir(resultados);

  return {
    resultados,
    rechazadas,
    advertencias,
    resumen,
    presupuesto:
      pres.valor === null
        ? null
        : { maximo: pres.valor, usado: resumen.costoOrden, restante: (aCentimos(pres.valor) - aCentimos(resumen.costoOrden)) / 100 },
    error: resultados.length === 0 ? 'Ninguna fila es válida: revisa el panel "Filas rechazadas y advertencias".' : null,
  };
}

export function categoriasDe(resultados) {
  return [...new Set(resultados.map((r) => r.categoria))].sort((a, b) => a.localeCompare(b, 'es'));
}

export function filtrarPorCategoria(resultados, categoria) {
  if (!categoria) return resultados;
  return resultados.filter((r) => r.categoria === categoria);
}

export const COLUMNAS_ORDEN_CSV = ['sku', 'nombre', 'cantidad', 'unidad_empaque', 'costo_unitario', 'costo_linea'];

/** Líneas "En orden", en orden de prioridad. */
export function lineasEnOrden(resultados) {
  return resultados
    .filter((r) => r.estadoOrden === ESTADOS_ORDEN.EN_ORDEN)
    .sort((a, b) => a.prioridad - b.prioridad);
}

/** Texto CSV de la orden de compra (solo líneas "En orden"). Punto decimal, separador coma. */
export function generarCSVOrden(resultados) {
  const data = lineasEnOrden(resultados).map((r) => [
    r.sku,
    r.nombre,
    r.cantidad,
    r.unidad_empaque,
    r.costo_unitario,
    r.costoLinea.toFixed(2),
  ]);
  return Papa.unparse({ fields: COLUMNAS_ORDEN_CSV, data }, { newline: '\r\n' });
}

/** Nombre de archivo para la orden: orden_compra_AAAA-MM-DD.csv */
export function nombreArchivoOrden(fecha = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `orden_compra_${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}.csv`;
}
