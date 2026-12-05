import { useRef, useState } from 'react';
import {
  NIVELES_SERVICIO,
  NIVEL_POR_DEFECTO,
  DIAS_COBERTURA_POR_DEFECTO,
  parsearCSV,
  simular,
  esNombreCSV,
  filaVacia,
  generarCSVOrden,
  nombreArchivoOrden,
} from './lib/reposicion.js';
import { descargarTexto } from './lib/descarga.js';
import TablaEditable from './components/TablaEditable.jsx';
import Resultados from './components/Resultados.jsx';
import FilasRechazadas from './components/FilasRechazadas.jsx';

let siguienteId = 1;
const conId = (f) => ({ id: siguienteId++, ...f });

export default function App() {
  const [filas, setFilas] = useState([]);
  const [aviso, setAviso] = useState(null); // { tipo: 'error' | 'info', texto }
  const [nivel, setNivel] = useState(NIVEL_POR_DEFECTO);
  const [dias, setDias] = useState(String(DIAS_COBERTURA_POR_DEFECTO));
  const [presupuesto, setPresupuesto] = useState('');
  const [simulacion, setSimulacion] = useState(null);
  const [desactualizada, setDesactualizada] = useState(false);
  const inputArchivo = useRef(null);

  const marcarCambio = () => simulacion && setDesactualizada(true);

  function cargarTexto(texto, origen) {
    const { filas: leidas, error } = parsearCSV(texto);
    if (error) {
      setAviso({ tipo: 'error', texto: `${origen}: ${error}` });
      return;
    }
    setFilas(leidas.map(conId));
    setSimulacion(null);
    setDesactualizada(false);
    setAviso({ tipo: 'info', texto: `${origen}: ${leidas.length} filas cargadas. Revisa la tabla y pulsa "Simular reposición".` });
  }

  function alElegirArchivo(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    if (!esNombreCSV(archivo.name)) {
      setAviso({ tipo: 'error', texto: `"${archivo.name}" no es un archivo CSV. Exporta tu inventario como .csv e inténtalo de nuevo.` });
      return;
    }
    const lector = new FileReader();
    lector.onload = () => cargarTexto(String(lector.result), `Archivo "${archivo.name}"`);
    lector.onerror = () => setAviso({ tipo: 'error', texto: 'No se pudo leer el archivo.' });
    lector.readAsText(archivo, 'utf-8');
  }

  async function usarEjemplo() {
    try {
      const resp = await fetch('/inventario_ejemplo.csv');
      if (!resp.ok) throw new Error(resp.statusText);
      cargarTexto(await resp.text(), 'Datos de ejemplo');
    } catch {
      setAviso({ tipo: 'error', texto: 'No se pudieron cargar los datos de ejemplo.' });
    }
  }

  function actualizarFilas(nuevas) {
    setFilas(nuevas);
    marcarCambio();
  }

  const agregarFila = () => actualizarFilas([...filas, conId({ fila: null, datos: filaVacia() })]);

  function vaciarTabla() {
    if (filas.length && !window.confirm('¿Borrar todas las filas de la tabla?')) return;
    setFilas([]);
    setSimulacion(null);
    setDesactualizada(false);
    setAviso(null);
  }

  function ejecutar() {
    const entrada = filas.map((f, i) => ({
      fila: f.fila,
      etiqueta: f.fila != null ? `Fila ${f.fila} del CSV` : `Fila ${i + 1} de la tabla (agregada a mano)`,
      datos: f.datos,
    }));
    const res = simular(entrada, { nivelServicio: nivel, diasCobertura: dias, presupuesto });
    setDesactualizada(false);
    if (res.error && res.rechazadas.length === 0) {
      setSimulacion(null);
      setAviso({ tipo: 'error', texto: res.error });
      return;
    }
    setSimulacion(res);
    setAviso(res.error ? { tipo: 'error', texto: res.error } : null);
  }

  async function cerrarSesion() {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
    } finally {
      window.location.replace('/login.html');
    }
  }

  function exportarOrden() {
    if (!simulacion || desactualizada) return;
    descargarTexto(generarCSVOrden(simulacion.resultados), nombreArchivoOrden());
  }

  const motivoExportar = !simulacion
    ? ''
    : desactualizada
      ? 'Vuelve a simular antes de exportar: los datos o parámetros cambiaron.'
      : simulacion.resumen.lineasEnOrden === 0
        ? 'No hay líneas "En orden" para exportar.'
        : '';

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>StockLab</h1>
          <p>Simulador de reposición de inventario · componentes electrónicos</p>
        </div>
        <button type="button" className="secundario" onClick={cerrarSesion}>Cerrar sesión</button>
      </header>

      <section className="panel">
        <h2>1. Datos de inventario</h2>
        <div className="acciones">
          <button type="button" onClick={() => inputArchivo.current?.click()}>Cargar archivo CSV</button>
          <input ref={inputArchivo} type="file" accept=".csv,text/csv" hidden onChange={alElegirArchivo} />
          <button type="button" onClick={usarEjemplo}>Usar datos de ejemplo</button>
          <button type="button" onClick={agregarFila}>Agregar fila</button>
          <button type="button" className="secundario" onClick={vaciarTabla} disabled={!filas.length}>Vaciar tabla</button>
        </div>
        <p className="ayuda">
          Columnas: <code>sku, nombre, categoria, stock_actual, demanda_diaria, desv_demanda, lead_time_dias, costo_unitario</code>.
          Opcional: <code>unidad_empaque</code> (si falta o es ≤ 0 se usa 1). Las columnas adicionales se ignoran.
        </p>
        {aviso && <div className={`aviso aviso-${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>{aviso.texto}</div>}
        <TablaEditable filas={filas} onChange={actualizarFilas} />
      </section>

      <section className="panel">
        <h2>2. Parámetros</h2>
        <div className="parametros">
          <label>
            Nivel de servicio
            <select value={nivel} onChange={(e) => { setNivel(e.target.value); marcarCambio(); }}>
              {NIVELES_SERVICIO.map((n) => (
                <option key={n.valor} value={n.valor}>{n.etiqueta} (Z = {n.z})</option>
              ))}
            </select>
          </label>
          <label>
            Días de cobertura objetivo
            <input type="number" min="0" step="1" value={dias} onChange={(e) => { setDias(e.target.value); marcarCambio(); }} />
          </label>
          <label>
            Presupuesto máximo (S/)
            <input
              type="text"
              inputMode="decimal"
              placeholder="Sin límite"
              value={presupuesto}
              onChange={(e) => { setPresupuesto(e.target.value); marcarCambio(); }}
            />
          </label>
          <button type="button" className="primario" onClick={ejecutar}>Simular reposición</button>
        </div>
      </section>

      {simulacion && (
        <>
          {desactualizada && (
            <div className="aviso aviso-info">Cambiaste los datos o parámetros: pulsa "Simular reposición" para actualizar los resultados.</div>
          )}
          {simulacion.resultados.length > 0 && (
            <Resultados
              simulacion={simulacion}
              onExportar={exportarOrden}
              exportarDeshabilitado={Boolean(motivoExportar)}
              motivoExportar={motivoExportar}
            />
          )}
          <FilasRechazadas rechazadas={simulacion.rechazadas} advertencias={simulacion.advertencias} />
        </>
      )}

      <footer className="pie">
        SS = ⌈Z·σ·√LT⌉ · ROP = ⌈d·LT + SS⌉ · Stock objetivo = ⌈d·(LT + días) + SS⌉ · Todo se calcula en tu navegador.
      </footer>
    </div>
  );
}
