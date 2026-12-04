import { useState } from 'react';
import { categoriasDe, filtrarPorCategoria, resumir, ESTADOS, ESTADOS_ORDEN } from '../lib/reposicion.js';
import { formatoSoles, formatoEntero, formatoNumero, formatoDias } from '../lib/formato.js';

const CLASE_ESTADO = { [ESTADOS.CRITICO]: 'critico', [ESTADOS.REORDENAR]: 'reordenar', [ESTADOS.OK]: 'ok' };
const CLASE_ORDEN = { [ESTADOS_ORDEN.EN_ORDEN]: 'en-orden', [ESTADOS_ORDEN.PENDIENTE]: 'pendiente' };

export default function Resultados({ simulacion, onExportar, exportarDeshabilitado, motivoExportar }) {
  const [categoria, setCategoria] = useState('');
  const categorias = categoriasDe(simulacion.resultados);
  const cat = categorias.includes(categoria) ? categoria : '';
  const visibles = filtrarPorCategoria(simulacion.resultados, cat);
  const resumen = cat ? resumir(visibles) : simulacion.resumen;
  const global = simulacion.resumen;
  const pres = simulacion.presupuesto;

  return (
    <section className="panel">
      <h2>3. Resultados</h2>

      <div className="tarjetas">
        <div className="tarjeta critico"><span>Críticos</span><strong>{global.criticos}</strong></div>
        <div className="tarjeta reordenar"><span>A reordenar</span><strong>{global.reordenar}</strong></div>
        <div className="tarjeta ok"><span>OK</span><strong>{global.ok}</strong></div>
        <div className="tarjeta total">
          <span>Orden de compra ({global.lineasEnOrden} líneas)</span>
          <strong>{formatoSoles(global.costoOrden)}</strong>
          <small>Pedido completo: {formatoSoles(global.costoTotal)}</small>
        </div>
        <div className="tarjeta presupuesto">
          <span>Presupuesto</span>
          {pres ? (
            <>
              <strong>{formatoSoles(pres.restante)}</strong>
              <small>restante · usado {formatoSoles(pres.usado)} de {formatoSoles(pres.maximo)}</small>
              <div className="barra" aria-hidden="true">
                <div style={{ width: `${pres.maximo > 0 ? Math.min(100, (pres.usado / pres.maximo) * 100) : 0}%` }} />
              </div>
            </>
          ) : (
            <>
              <strong>Sin límite</strong>
              <small>usado {formatoSoles(global.costoOrden)}</small>
            </>
          )}
        </div>
      </div>

      {global.lineasPendientes > 0 && (
        <div className="aviso aviso-pendiente">
          {global.lineasPendientes} {global.lineasPendientes === 1 ? 'línea queda pendiente' : 'líneas quedan pendientes'} por presupuesto
          ({formatoSoles(global.costoTotal - global.costoOrden)} sin comprar).
        </div>
      )}

      <div className="barra-herramientas">
        <label className="filtro">
          Filtrar por categoría
          <select value={cat} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas ({simulacion.resultados.length})</option>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <div className="exportar">
          <button type="button" className="primario" onClick={onExportar} disabled={exportarDeshabilitado} title={motivoExportar || ''}>
            Exportar orden de compra (CSV)
          </button>
          {motivoExportar && <small>{motivoExportar}</small>}
        </div>
      </div>

      <div className="tabla-scroll">
        <table className="tabla resultados">
          <thead>
            <tr>
              <th className="n" title="Orden de compra según estado y días de cobertura">Prioridad</th>
              <th>Estado</th><th>SKU</th><th>Nombre</th><th>Categoría</th>
              <th className="n">Stock</th><th className="n">Demanda/día</th><th className="n">Lead time</th>
              <th className="n">Cobertura (días)</th><th className="n">SS</th><th className="n">ROP</th>
              <th className="n">Stock objetivo</th><th className="n">Necesario</th><th className="n">Empaque</th>
              <th className="n">A pedir</th><th className="n">Costo unit.</th><th className="n">Costo línea</th>
              <th>Orden</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((r, i) => (
              <tr key={`${r.sku}-${i}`} className={`fila-${CLASE_ESTADO[r.estado]} ${r.estadoOrden === ESTADOS_ORDEN.PENDIENTE ? 'fila-pendiente' : ''}`}>
                <td className="n fuerte">{r.prioridad ?? '—'}</td>
                <td><span className={`etiqueta ${CLASE_ESTADO[r.estado]}`}>{r.estado}</span></td>
                <td className="mono">{r.sku}</td>
                <td>{r.nombre}</td>
                <td>{r.categoria}</td>
                <td className="n">{formatoNumero(r.stock_actual)}</td>
                <td className="n">{formatoNumero(r.demanda_diaria)}</td>
                <td className="n">{formatoNumero(r.lead_time_dias)}</td>
                <td className="n">{formatoDias(r.cobertura)}</td>
                <td className="n">{formatoEntero(r.ss)}</td>
                <td className="n">{formatoEntero(r.rop)}</td>
                <td className="n">{formatoEntero(r.stockObjetivo)}</td>
                <td className="n">{r.cantidadNecesaria ? formatoEntero(r.cantidadNecesaria) : '—'}</td>
                <td className="n">{formatoEntero(r.unidad_empaque)}</td>
                <td className="n fuerte">{r.cantidad ? formatoEntero(r.cantidad) : '—'}</td>
                <td className="n">{formatoSoles(r.costo_unitario)}</td>
                <td className="n fuerte">{r.costoLinea ? formatoSoles(r.costoLinea) : '—'}</td>
                <td>{r.estadoOrden ? <span className={`etiqueta ${CLASE_ORDEN[r.estadoOrden]}`}>{r.estadoOrden}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={14}>En orden {cat ? `(${cat})` : ''}</td>
              <td className="n fuerte">{formatoEntero(resumen.unidadesOrden)}</td>
              <td />
              <td className="n fuerte">{formatoSoles(resumen.costoOrden)}</td>
              <td />
            </tr>
            {resumen.lineasPendientes > 0 && (
              <tr className="pie-pendiente">
                <td colSpan={14}>Pedido completo, incluidas las pendientes {cat ? `(${cat})` : ''}</td>
                <td className="n">{formatoEntero(resumen.unidadesTotales)}</td>
                <td />
                <td className="n">{formatoSoles(resumen.costoTotal)}</td>
                <td />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
      {cat && <p className="ayuda">El filtro solo cambia lo que se ve: la prioridad y el presupuesto se calculan con todas las categorías.</p>}
    </section>
  );
}
