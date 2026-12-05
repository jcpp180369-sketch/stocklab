import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function destino() {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}

function Login() {
  const [usuario, setUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function ingresar(e) {
    e.preventDefault();
    if (!usuario.trim() || !contrasena) {
      setError('Escribe tu usuario y tu contraseña.');
      return;
    }
    setEnviando(true);
    setError('');
    try {
      const resp = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ usuario: usuario.trim(), contrasena }),
        credentials: 'same-origin',
      });
      if (resp.ok) {
        window.location.replace(destino());
        return;
      }
      const datos = await resp.json().catch(() => ({}));
      setError(datos.error || 'No se pudo iniciar sesión.');
      setContrasena('');
    } catch {
      setError('No hay conexión con el servidor. Inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="login">
      <form className="login-tarjeta" onSubmit={ingresar} noValidate>
        <h1>StockLab</h1>
        <p className="login-sub">Simulador de reposición de inventario</p>
        <label>
          Usuario
          <input autoFocus autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </label>
        <label>
          Contraseña
          <input type="password" autoComplete="current-password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} />
        </label>
        {error && <div className="aviso aviso-error" role="alert">{error}</div>}
        <button type="submit" className="primario" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Login />
  </React.StrictMode>
);
