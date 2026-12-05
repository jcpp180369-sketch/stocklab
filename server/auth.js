// Control de acceso de StockLab. Se ejecuta en el servidor (middleware de Vercel
// y servidor de desarrollo de Vite), nunca en el navegador: las credenciales se
// leen de variables de entorno y no forman parte del código público.
//
// Variables de entorno:
//   STOCKLAB_USER            usuario permitido
//   STOCKLAB_PASSWORD        contraseña
//   STOCKLAB_SESSION_SECRET  secreto aleatorio para firmar la cookie de sesión
//
// Solo usa APIs web estándar (Request, Response, crypto.subtle), disponibles en
// el runtime Edge de Vercel y en Node 18+.

export const COOKIE_SESION = 'stocklab_sesion';
export const DURACION_SESION_S = 8 * 60 * 60; // 8 horas
export const RUTA_LOGIN = '/login.html';

const RUTAS_PUBLICAS = new Set([RUTA_LOGIN, '/favicon.ico', '/robots.txt']);
// Archivos de compilación (JS/CSS de la pantalla de login) y módulos del servidor de desarrollo.
const PREFIJOS_PUBLICOS = ['/assets/', '/@vite/', '/@react-refresh', '/@fs/', '/node_modules/', '/src/'];

const codificador = new TextEncoder();

function base64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(clave, texto) {
  const k = await crypto.subtle.importKey('raw', codificador.encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(await crypto.subtle.sign('HMAC', k, codificador.encode(texto)));
}

function igualesTiempoConstante(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Lee la configuración desde un objeto de entorno. Devuelve null si falta algo. */
export function leerConfig(env = {}) {
  const usuario = env.STOCKLAB_USER;
  const contrasena = env.STOCKLAB_PASSWORD;
  const secreto = env.STOCKLAB_SESSION_SECRET;
  if (!usuario || !contrasena || !secreto) return null;
  return { usuario, contrasena, secreto };
}

// La clave de firma incluye la contraseña: si se cambia la contraseña,
// todas las sesiones abiertas dejan de ser válidas.
const claveFirma = (cfg) => `${cfg.secreto}|${cfg.contrasena}`;

/** Compara usuario y contraseña sin filtrar información por tiempos de respuesta. */
export async function credencialesValidas(cfg, usuario, contrasena) {
  const k = claveFirma(cfg);
  const [u1, u2, c1, c2] = await Promise.all([
    hmac(k, 'u:' + String(usuario ?? '')),
    hmac(k, 'u:' + cfg.usuario),
    hmac(k, 'c:' + String(contrasena ?? '')),
    hmac(k, 'c:' + cfg.contrasena),
  ]);
  return igualesTiempoConstante(u1, u2) & igualesTiempoConstante(c1, c2) ? true : false;
}

/** Crea un token de sesión firmado: usuario.expira.firma */
export async function crearToken(cfg, ahoraMs = Date.now()) {
  const expira = Math.floor(ahoraMs / 1000) + DURACION_SESION_S;
  const datos = `${base64url(codificador.encode(cfg.usuario))}.${expira}`;
  return `${datos}.${await hmac(claveFirma(cfg), datos)}`;
}

/** Verifica firma y vigencia de un token. */
export async function tokenValido(cfg, token, ahoraMs = Date.now()) {
  if (typeof token !== 'string') return false;
  const partes = token.split('.');
  if (partes.length !== 3) return false;
  const [u, expira, firma] = partes;
  if (!/^\d+$/.test(expira) || Number(expira) * 1000 <= ahoraMs) return false;
  const esperada = await hmac(claveFirma(cfg), `${u}.${expira}`);
  return igualesTiempoConstante(firma, esperada);
}

export function leerCookie(request, nombre) {
  const cabecera = request.headers.get('cookie') || '';
  for (const parte of cabecera.split(';')) {
    const i = parte.indexOf('=');
    if (i > -1 && parte.slice(0, i).trim() === nombre) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

function cookieSesion(valor, maxAge, segura) {
  return [
    `${COOKIE_SESION}=${encodeURIComponent(valor)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    segura ? 'Secure' : null,
  ]
    .filter(Boolean)
    .join('; ');
}

const json = (cuerpo, estado = 200, cabeceras = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cabeceras },
  });

const redirigir = (destino) => new Response(null, { status: 302, headers: { location: destino, 'cache-control': 'no-store' } });

/** Solo permite redirecciones internas (evita redirecciones abiertas). */
export function destinoSeguro(valor) {
  return typeof valor === 'string' && /^\/(?![/\\])/.test(valor) && valor !== RUTA_LOGIN ? valor : '/';
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Decide qué hacer con una solicitud.
 * Devuelve una Response (login, logout, redirección o error) o null para dejarla pasar.
 * @param {Request} request
 * @param {object} env variables de entorno
 * @param {{ demoraFalloMs?: number }} [opciones]
 */
export async function controlarAcceso(request, env, { demoraFalloMs = 600 } = {}) {
  const url = new URL(request.url);
  const ruta = url.pathname;
  const segura = url.protocol === 'https:';
  const cfg = leerConfig(env);

  if (ruta === '/api/login') {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { allow: 'POST' });
    if (!cfg) return json({ error: 'El acceso no está configurado en el servidor. Revisa las variables de entorno.' }, 503);
    let datos = {};
    try {
      datos = await request.json();
    } catch {
      return json({ error: 'Solicitud no válida.' }, 400);
    }
    if (!(await credencialesValidas(cfg, datos.usuario, datos.contrasena))) {
      if (demoraFalloMs) await pausa(demoraFalloMs); // frena intentos repetidos
      return json({ error: 'Usuario o contraseña incorrectos.' }, 401);
    }
    return json({ ok: true }, 200, { 'set-cookie': cookieSesion(await crearToken(cfg), DURACION_SESION_S, segura) });
  }

  if (ruta === '/api/logout') {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { allow: 'POST' });
    return json({ ok: true }, 200, { 'set-cookie': cookieSesion('', 0, segura) });
  }

  const autenticado = cfg ? await tokenValido(cfg, leerCookie(request, COOKIE_SESION)) : false;

  if (ruta === RUTA_LOGIN) {
    return autenticado ? redirigir(destinoSeguro(url.searchParams.get('next'))) : null;
  }
  if (RUTAS_PUBLICAS.has(ruta) || PREFIJOS_PUBLICOS.some((p) => ruta.startsWith(p))) return null;
  if (autenticado) return null;

  const pideHtml = (request.headers.get('accept') || '').includes('text/html');
  if (request.method === 'GET' && pideHtml) {
    const next = ruta === '/' ? '' : `?next=${encodeURIComponent(ruta + url.search)}`;
    return redirigir(RUTA_LOGIN + next);
  }
  return json({ error: 'Debes iniciar sesión.' }, 401);
}
