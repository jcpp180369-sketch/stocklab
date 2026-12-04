import { COLUMNAS_TABLA, CAMPOS_NUMERICOS, ETIQUETAS } from '../lib/reposicion.js';

export default function TablaEditable({ filas, onChange }) {
  if (filas.length === 0) {
    return <p className="vacio">La tabla está vacía. Carga un CSV, usa los datos de ejemplo o agrega filas a mano.</p>;
  }

  const editar = (id, campo, valor) =>
    onChange(filas.map((f) => (f.id === id ? { ...f, datos: { ...f.datos, [campo]: valor } } : f)));
  const borrar = (id) => onChange(filas.filter((f) => f.id !== id));

  return (
    <div className="tabla-scroll">
      <table className="tabla editable">
        <thead>
          <tr>
            <th title="Fila del CSV (encabezado = 1)">Fila</th>
            {COLUMNAS_TABLA.map((c) => <th key={c}>{ETIQUETAS[c]}</th>)}
            <th aria-label="Acciones" />
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <td className="num-fila">{f.fila ?? 'nueva'}</td>
              {COLUMNAS_TABLA.map((c) => {
                const numerico = CAMPOS_NUMERICOS.includes(c) || c === 'unidad_empaque';
                return (
                  <td key={c}>
                    <input
                      type="text"
                      inputMode={numerico ? 'decimal' : 'text'}
                      className={numerico ? 'celda-num' : c === 'nombre' ? 'celda-ancha' : ''}
                      value={f.datos[c]}
                      aria-label={ETIQUETAS[c]}
                      onChange={(e) => editar(f.id, c, e.target.value)}
                    />
                  </td>
                );
              })}
              <td>
                <button type="button" className="borrar" title="Borrar fila" aria-label="Borrar fila" onClick={() => borrar(f.id)}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
