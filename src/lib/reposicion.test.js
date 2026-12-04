import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  parsearCSV,
  validarFila,
  calcularFila,
  simular,
  aNumero,
  zPorNivel,
  esNombreCSV,
  categoriasDe,
  filtrarPorCategoria,
  leerUnidadEmpaque,
  redondearAEmpaque,
  leerPresupuesto,
  generarCSVOrden,
  lineasEnOrden,
  nombreArchivoOrden,
} from './reposicion.js';

const csvEjemplo = readFileSync(
  fileURLToPath(new URL('../../data/inventario_ejemplo.csv', import.meta.url)),
  'utf8'
);
const ENC = 'sku,nombre,categoria,stock_actual,demanda_diaria,desv_demanda,lead_time_dias,costo_unitario';

const simularEjemplo = (params) => simular(parsearCSV(csvEjemplo).filas, params);
const porSku = (res, sku) => res.resultados.find((r) => r.sku === sku);

describe('datos de ejemplo (95 %, 30 días)', () => {
  const res = simularEjemplo({ nivelServicio: '95', diasCobertura: 30 });

  it('lee las 14 filas y no rechaza ninguna', () => {
    expect(res.error).toBeNull();
    expect(res.resultados).toHaveLength(14);
    expect(res.rechazadas).toHaveLength(0);
  });

  it('CI-LM7805: SS=10, ROP=70, pedido necesario=190 → 200 (bolsas de 25), Crítico', () => {
    const r = porSku(res, 'CI-LM7805');
    expect(r).toMatchObject({ ss: 10, rop: 70, stockObjetivo: 190, cantidadNecesaria: 190, cantidad: 200, unidad_empaque: 25, estado: 'Crítico', cobertura: 0 });
    expect(r.costoLinea).toBe(140);
  });

  it('RES-220: Reordenar; 1836 necesarias → 1900 (bolsas de 100)', () => {
    expect(porSku(res, 'RES-220')).toMatchObject({ ss: 66, rop: 486, stockObjetivo: 2286, cantidadNecesaria: 1836, cantidad: 1900, estado: 'Reordenar', cobertura: 7.5, costoLinea: 95 });
  });

  it('DIO-1N4007: 331 necesarias → 350 (bolsas de 50)', () => {
    expect(porSku(res, 'DIO-1N4007')).toMatchObject({ cantidadNecesaria: 331, cantidad: 350, costoLinea: 42 });
  });

  it('TRA-IRF540: 85 ya es múltiplo de 5, no cambia', () => {
    expect(porSku(res, 'TRA-IRF540')).toMatchObject({ cantidadNecesaria: 85, cantidad: 85, costoLinea: 153 });
  });

  it('TRA-2N2222: OK y sin pedido (stock 180 > ROP 177)', () => {
    expect(porSku(res, 'TRA-2N2222')).toMatchObject({ ss: 27, rop: 177, cantidad: 0, estado: 'OK', costoLinea: 0, prioridad: null, estadoOrden: null });
  });

  it('CI-ATMEGA: demanda fraccionaria, cobertura con 1 decimal', () => {
    expect(porSku(res, 'CI-ATMEGA')).toMatchObject({ ss: 8, rop: 53, stockObjetivo: 98, cantidadNecesaria: 48, cantidad: 50, estado: 'Reordenar', cobertura: 33.3 });
  });

  it('cada cantidad a pedir es múltiplo de su empaque y ≥ la necesaria', () => {
    for (const r of res.resultados) {
      expect(r.cantidad % r.unidad_empaque).toBe(0);
      expect(r.cantidad).toBeGreaterThanOrEqual(r.cantidadNecesaria);
      expect(r.cantidad - r.cantidadNecesaria).toBeLessThan(r.unidad_empaque);
    }
  });

  it('resumen sin presupuesto: 5 críticos, 4 a reordenar, 5 OK; todo en orden por S/ 1001.25', () => {
    expect(res.resumen).toMatchObject({ criticos: 5, reordenar: 4, ok: 5, lineasEnOrden: 9, lineasPendientes: 0 });
    expect(res.resumen.costoTotal).toBe(1001.25);
    expect(res.resumen.costoOrden).toBe(1001.25);
    expect(res.presupuesto).toBeNull();
    expect(res.advertencias).toHaveLength(0);
  });

  it('ordena por estado y luego por días de cobertura', () => {
    expect(res.resultados.map((r) => r.sku)).toEqual([
      'CI-LM7805', 'LED-RGB', 'DIO-1N4007', 'TRA-IRF540', 'CI-NE555',
      'RES-220', 'CAP-100U', 'IND-10U', 'CI-ATMEGA',
      'TRA-2N2222', 'LED-R5', 'CAP-104', 'RES-10K', 'DIO-ZEN5V1',
    ]);
  });

  it('lee unidad_empaque e ignora columnas adicionales', () => {
    const { filas } = parsearCSV(csvEjemplo.replace('unidad_empaque', 'unidad_empaque,proveedor').replace('0.05,100', '0.05,100,ACME'));
    expect(filas[0].datos.unidad_empaque).toBe('100');
    expect(filas[0].datos).not.toHaveProperty('proveedor');
  });

  it('filtra por categoría', () => {
    expect(categoriasDe(res.resultados)).toHaveLength(7);
    const ci = filtrarPorCategoria(res.resultados, 'Circuitos integrados');
    expect(ci.map((r) => r.sku)).toEqual(['CI-LM7805', 'CI-NE555', 'CI-ATMEGA']);
    expect(filtrarPorCategoria(res.resultados, '')).toHaveLength(14);
  });
});

describe('parámetros', () => {
  it('Z según nivel de servicio', () => {
    expect(zPorNivel('90')).toBe(1.28);
    expect(zPorNivel('95')).toBe(1.65);
    expect(zPorNivel('99')).toBe(2.33);
    expect(zPorNivel('80')).toBeNull();
  });

  it('99 % sube el stock de seguridad de CI-LM7805', () => {
    // 2.33 × 1.5 × √15 = 13.54 → 14
    expect(porSku(simularEjemplo({ nivelServicio: '99', diasCobertura: 30 }), 'CI-LM7805').ss).toBe(14);
  });

  it('rechaza días de cobertura negativos o no numéricos', () => {
    expect(simularEjemplo({ nivelServicio: '95', diasCobertura: -1 }).error).toMatch(/días de cobertura/);
    expect(simularEjemplo({ nivelServicio: '95', diasCobertura: 'abc' }).error).toMatch(/días de cobertura/);
  });

  it('demanda 0: cobertura infinita y sin pedido si el stock supera el ROP', () => {
    const item = { sku: 'X', nombre: '', categoria: 'A', stock_actual: 10, demanda_diaria: 0, desv_demanda: 0, lead_time_dias: 5, costo_unitario: 1 };
    expect(calcularFila(item, 1.65, 30)).toMatchObject({ ss: 0, rop: 0, cantidad: 0, estado: 'OK', cobertura: Infinity });
  });
});

describe('validación', () => {
  const base = { sku: 'A1', nombre: 'n', categoria: 'c', stock_actual: '10', demanda_diaria: '2', desv_demanda: '1', lead_time_dias: '5', costo_unitario: '0.5' };
  const motivos = (cambios) => validarFila({ ...base, ...cambios }).motivos?.join('; ') ?? '';

  it('acepta una fila correcta', () => {
    expect(validarFila(base).ok).toBe(true);
  });

  it.each([
    [{ sku: '  ' }, /SKU vacío/],
    [{ stock_actual: '' }, /Stock actual vacío/],
    [{ demanda_diaria: 'diez' }, /Demanda diaria no es numérico/],
    [{ stock_actual: '-5' }, /Stock actual negativo/],
    [{ demanda_diaria: '-1' }, /Demanda diaria negativa/],
    [{ lead_time_dias: '0' }, /Lead time debe ser mayor que 0/],
    [{ lead_time_dias: '-3' }, /Lead time debe ser mayor que 0/],
    [{ costo_unitario: '0' }, /Costo unitario debe ser mayor que 0/],
    [{ costo_unitario: '12abc' }, /Costo unitario no es numérico/],
  ])('rechaza %o', (cambios, esperado) => {
    expect(motivos(cambios)).toMatch(esperado);
  });

  it('reúne varios motivos en una fila', () => {
    expect(validarFila({ ...base, sku: '', costo_unitario: '-1' }).motivos).toHaveLength(2);
  });

  it('aNumero acepta coma decimal y rechaza texto', () => {
    expect(aNumero('0,25')).toBe(0.25);
    expect(aNumero(' 12 ')).toBe(12);
    expect(aNumero('1e2')).toBe(100);
    expect(aNumero('12abc')).toBeNull();
    expect(aNumero('')).toBeNull();
  });

  it('procesa las válidas y reporta las rechazadas con su número de fila (encabezado = fila 1)', () => {
    const csv = [
      ENC,
      'OK-1,Uno,A,10,2,1,5,0.5',
      ',Sin sku,A,10,2,1,5,0.5',
      '',
      'BAD-LT,Lead,A,10,2,1,0,0.5',
      'BAD-NUM,Num,A,diez,2,1,5,0.5',
      'OK-2,Dos,B,100,2,1,5,0.5',
    ].join('\n');
    const { filas, error } = parsearCSV(csv);
    expect(error).toBeNull();
    const res = simular(filas, { nivelServicio: '95', diasCobertura: 30 });
    expect(res.resultados.map((r) => r.sku).sort()).toEqual(['OK-1', 'OK-2']);
    expect(res.rechazadas.map((r) => r.fila)).toEqual([3, 5, 6]);
    expect(res.rechazadas[0].motivo).toMatch(/SKU vacío/);
    expect(res.rechazadas[1].motivo).toMatch(/Lead time/);
    expect(res.rechazadas[2].motivo).toMatch(/Stock actual no es numérico/);
  });
});

describe('archivos no válidos', () => {
  it('archivo vacío', () => {
    expect(parsearCSV('   \n ').error).toMatch(/vacío/);
  });

  it('solo encabezado', () => {
    expect(parsearCSV(ENC + '\n').error).toMatch(/no hay filas/);
  });

  it('faltan columnas obligatorias', () => {
    expect(parsearCSV('sku,nombre\nA,B').error).toMatch(/Faltan columnas obligatorias: categoria/);
  });

  it('contenido binario o que no es CSV', () => {
    expect(parsearCSV('PK\u0003\u0004\u0000\u0000xl/workbook.xml').error).toMatch(/no es un CSV/);
    expect(parsearCSV('{"sku": "A1"}').error).toMatch(/Faltan columnas/);
  });

  it('acepta separador punto y coma y BOM', () => {
    const csv = '﻿' + ENC.replaceAll(',', ';') + '\nA1;Uno;A;10;2;1;5;0,5';
    const { filas, error } = parsearCSV(csv);
    expect(error).toBeNull();
    expect(validarFila(filas[0].datos).item.costo_unitario).toBe(0.5);
  });

  it('no simula sin datos', () => {
    expect(simular([], {}).error).toMatch(/No hay datos/);
  });

  it('esNombreCSV', () => {
    expect(esNombreCSV('inventario.CSV')).toBe(true);
    expect(esNombreCSV('inventario.xlsx')).toBe(false);
  });
});

describe('presupuesto y prioridad', () => {
  const con = (presupuesto) => simularEjemplo({ nivelServicio: '95', diasCobertura: 30, presupuesto });

  it('S/ 400 a 95 %: en orden CI-LM7805, LED-RGB, DIO-1N4007 y RES-220; usado 389.50, restante 10.50', () => {
    const res = con(400);
    expect(res.error).toBeNull();
    expect(lineasEnOrden(res.resultados).map((r) => r.sku)).toEqual(['CI-LM7805', 'LED-RGB', 'DIO-1N4007', 'RES-220']);
    expect(res.presupuesto).toEqual({ maximo: 400, usado: 389.5, restante: 10.5 });
    expect(res.resumen).toMatchObject({ costoOrden: 389.5, lineasEnOrden: 4, lineasPendientes: 5, costoTotal: 1001.25 });
  });

  it('S/ 400: prioridades 1..9 (Crítico primero, luego menos cobertura) y pendientes marcadas', () => {
    const res = con('400');
    const conPedido = res.resultados.filter((r) => r.prioridad !== null).sort((a, b) => a.prioridad - b.prioridad);
    expect(conPedido.map((r) => [r.prioridad, r.sku, r.estadoOrden])).toEqual([
      [1, 'CI-LM7805', 'En orden'],
      [2, 'LED-RGB', 'En orden'],
      [3, 'DIO-1N4007', 'En orden'],
      [4, 'TRA-IRF540', 'Pendiente por presupuesto'],
      [5, 'CI-NE555', 'Pendiente por presupuesto'],
      [6, 'RES-220', 'En orden'],
      [7, 'CAP-100U', 'Pendiente por presupuesto'],
      [8, 'IND-10U', 'Pendiente por presupuesto'],
      [9, 'CI-ATMEGA', 'Pendiente por presupuesto'],
    ]);
  });

  it('una línea que cabe exacta entra (sin errores de coma flotante)', () => {
    const res = con('140');
    expect(lineasEnOrden(res.resultados).map((r) => r.sku)).toEqual(['CI-LM7805']);
    expect(res.presupuesto.restante).toBe(0);
  });

  it('presupuesto 0: todo pendiente', () => {
    const res = con(0);
    expect(res.resumen).toMatchObject({ lineasEnOrden: 0, lineasPendientes: 9, costoOrden: 0 });
    expect(res.presupuesto).toEqual({ maximo: 0, usado: 0, restante: 0 });
  });

  it('vacío = sin límite', () => {
    expect(con('').presupuesto).toBeNull();
    expect(con('  ').resumen.lineasPendientes).toBe(0);
  });

  it('negativo o texto: error y no simula', () => {
    for (const p of ['-1', 'mucho', '400 soles']) {
      const res = con(p);
      expect(res.error).toMatch(/presupuesto/i);
      expect(res.resultados).toHaveLength(0);
    }
  });

  it('leerPresupuesto acepta coma decimal', () => {
    expect(leerPresupuesto('400,50')).toEqual({ valor: 400.5, error: null });
  });
});

describe('unidad de empaque', () => {
  it('redondearAEmpaque', () => {
    expect(redondearAEmpaque(190, 25)).toBe(200);
    expect(redondearAEmpaque(200, 25)).toBe(200);
    expect(redondearAEmpaque(1, 100)).toBe(100);
    expect(redondearAEmpaque(0, 100)).toBe(0);
    expect(redondearAEmpaque(7, 0)).toBe(7);
  });

  it.each([
    ['', /vacía/],
    ['0', /≤ 0/],
    ['-10', /≤ 0/],
    ['bolsa', /no es numérica/],
    ['2.5', /no es un número entero/],
  ])('empaque %j: usa 1 y advierte', (valor, esperado) => {
    const r = leerUnidadEmpaque(valor);
    expect(r.valor).toBe(1);
    expect(r.advertencia).toMatch(esperado);
  });

  it('advierte sin rechazar la fila y conserva el número de fila', () => {
    const csv = [
      ENC + ',unidad_empaque',
      'A1,Uno,A,0,2,1,5,0.5,0',
      'A2,Dos,A,0,2,1,5,0.5,10',
      'A3,Tres,A,0,2,1,5,0.5,',
    ].join('\n');
    const res = simular(parsearCSV(csv).filas, { nivelServicio: '95', diasCobertura: 30 });
    expect(res.resultados).toHaveLength(3);
    expect(res.rechazadas).toHaveLength(0);
    expect(res.advertencias.map((a) => [a.fila, a.sku])).toEqual([[2, 'A1'], [4, 'A3']]);
    expect(res.resultados.find((r) => r.sku === 'A1').unidad_empaque).toBe(1);
    expect(res.resultados.find((r) => r.sku === 'A2').cantidad % 10).toBe(0);
  });

  it('CSV sin columna unidad_empaque: todas las filas con advertencia, empaque 1', () => {
    const res = simular(parsearCSV(ENC + '\nA1,Uno,A,0,2,1,5,0.5').filas, {});
    expect(res.advertencias).toHaveLength(1);
    expect(res.resultados[0]).toMatchObject({ unidad_empaque: 1, cantidad: res.resultados[0].cantidadNecesaria });
  });

  it('una fila rechazada no genera además advertencia de empaque', () => {
    const res = simular(parsearCSV(ENC + ',unidad_empaque\n,Sin sku,A,0,2,1,5,0.5,0').filas, {});
    expect(res.rechazadas).toHaveLength(1);
    expect(res.advertencias).toHaveLength(0);
  });
});

describe('exportar orden de compra', () => {
  it('solo líneas "En orden", en orden de prioridad, con las columnas pedidas', () => {
    const res = simularEjemplo({ nivelServicio: '95', diasCobertura: 30, presupuesto: 400 });
    expect(generarCSVOrden(res.resultados).split('\r\n')).toEqual([
      'sku,nombre,cantidad,unidad_empaque,costo_unitario,costo_linea',
      'CI-LM7805,Regulador LM7805,200,25,0.7,140.00',
      'LED-RGB,LED RGB 5mm catodo comun,250,25,0.45,112.50',
      'DIO-1N4007,Diodo rectificador 1N4007,350,50,0.12,42.00',
      'RES-220,Resistencia 220 ohm 1/4W,1900,100,0.05,95.00',
    ]);
  });

  it('entrecomilla nombres con comas', () => {
    const res = simular(parsearCSV(ENC + ',unidad_empaque\nA1,"Cable, rojo",A,0,2,1,5,0.5,10').filas, {});
    expect(generarCSVOrden(res.resultados).split('\r\n')[1]).toMatch(/^A1,"Cable, rojo",/);
  });

  it('nombre de archivo con fecha', () => {
    expect(nombreArchivoOrden(new Date(2026, 11, 4))).toBe('orden_compra_2026-12-04.csv');
  });
});
