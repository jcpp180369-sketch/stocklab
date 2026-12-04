export default function FilasRechazadas({ rechazadas, advertencias = [] }) {
  if (rechazadas.length === 0 && advertencias.length === 0) return null;
  const filas = [
    ...rechazadas.map((r) => ({ ...r, tipo: 'Rechazada' })),
    ...advertencias.map((a) => ({ ...a, tipo: 'Advertencia' })),
  ].sort((a, b) => (a.fila ?? Infinity) - (b.fila ?? Infinity));

  return (
    <section className="panel rechazadas">
      <h2>
        Filas rechazadas y advertencias ({rechazadas.length} rechazadas · {advertencias.length} advertencias)
      </h2>
      <p className="ayuda">
        Las filas <strong>rechazadas</strong> no se procesaron. Las <strong>advertencias</strong> sí se procesaron con un valor
        por defecto. Corrígelas en la tabla y vuelve a simular. El encabezado del CSV cuenta como fila 1.
      </p>
      <div className="tabla-scroll">
        <table className="tabla">
          <thead>
            <tr><th>Tipo</th><th>Fila</th><th>SKU</th><th>Motivo</th></tr>
          </thead>
          <tbody>
            {filas.map((r, i) => (
              <tr key={i}>
                <td><span className={`etiqueta ${r.tipo === 'Rechazada' ? 'critico' : 'advertencia'}`}>{r.tipo}</span></td>
                <td>{r.etiqueta}</td>
                <td className="mono">{r.sku || '—'}</td>
                <td>{r.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
