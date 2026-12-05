import { describe, it, expect } from 'vitest';
import {
  controlarAcceso,
  crearToken,
  tokenValido,
  credencialesValidas,
  leerConfig,
  destinoSeguro,
  COOKIE_SESION,
  DURACION_SESION_S,
} from './auth.js';

// Credenciales solo de prueba (las reales viven en variables de entorno).
const ENV = { STOCKLAB_USER: 'usuario-prueba', STOCKLAB_PASSWORD: 'clave-prueba', STOCKLAB_SESSION_SECRET: 'secreto-prueba' };
const CFG = leerConfig(ENV);
const BASE = 'https://stocklab.test';
const SIN_DEMORA = { demoraFalloMs: 0 };

const pedir = (ruta, init = {}) => controlarAcceso(new Request(BASE + ruta, init), init.env ?? ENV, SIN_DEMORA);
const html = { headers: { accept: 'text/html' } };
const login = (usuario, contrasena, env) =>
  pedir('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, contrasena }), env });
const cookieDe = (resp) => resp.headers.get('set-cookie').split(';')[0];

describe('credenciales y token', () => {
  it('valida solo el par exacto', async () => {
    expect(await credencialesValidas(CFG, 'usuario-prueba', 'clave-prueba')).toBe(true);
    expect(await credencialesValidas(CFG, 'usuario-prueba', 'otra')).toBe(false);
    expect(await credencialesValidas(CFG, 'Usuario-Prueba', 'clave-prueba')).toBe(false);
    expect(await credencialesValidas(CFG, undefined, undefined)).toBe(false);
  });

  it('token válido, alterado y vencido', async () => {
    const ahora = Date.now();
    const t = await crearToken(CFG, ahora);
    expect(await tokenValido(CFG, t, ahora)).toBe(true);
    expect(await tokenValido(CFG, t.slice(0, -2) + 'xx', ahora)).toBe(false);
    expect(await tokenValido(CFG, t, ahora + (DURACION_SESION_S + 1) * 1000)).toBe(false);
    expect(await tokenValido(CFG, 'basura', ahora)).toBe(false);
  });

  it('cambiar la contraseña invalida las sesiones abiertas', async () => {
    const t = await crearToken(CFG);
    expect(await tokenValido({ ...CFG, contrasena: 'nueva' }, t)).toBe(false);
  });

  it('falta configuración → null', () => {
    expect(leerConfig({ STOCKLAB_USER: 'a', STOCKLAB_PASSWORD: 'b' })).toBeNull();
  });

  it('destinoSeguro evita redirecciones externas', () => {
    expect(destinoSeguro('/?x=1')).toBe('/?x=1');
    expect(destinoSeguro('//evil.com')).toBe('/');
    expect(destinoSeguro('https://evil.com')).toBe('/');
    expect(destinoSeguro('/login.html')).toBe('/');
  });
});

describe('control de acceso', () => {
  it('sin sesión, la app redirige al login', async () => {
    const r = await pedir('/', html);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/login.html');
  });

  it('sin sesión, otras rutas redirigen con next o responden 401', async () => {
    expect((await pedir('/index.html', html)).headers.get('location')).toBe('/login.html?next=%2Findex.html');
    expect((await pedir('/inventario_ejemplo.csv')).status).toBe(401);
  });

  it('la pantalla de login y sus archivos son públicos', async () => {
    expect(await pedir('/login.html', html)).toBeNull();
    expect(await pedir('/assets/login-abc.js')).toBeNull();
  });

  it('login correcto entrega cookie HttpOnly y Secure que abre la app', async () => {
    const r = await login('usuario-prueba', 'clave-prueba');
    expect(r.status).toBe(200);
    const sc = r.headers.get('set-cookie');
    expect(sc).toMatch(new RegExp(`^${COOKIE_SESION}=`));
    expect(sc).toMatch(/HttpOnly/);
    expect(sc).toMatch(/Secure/);
    expect(sc).toMatch(/SameSite=Lax/);
    const conSesion = { headers: { accept: 'text/html', cookie: cookieDe(r) } };
    expect(await pedir('/', conSesion)).toBeNull();
    expect(await pedir('/inventario_ejemplo.csv', conSesion)).toBeNull();
    // Con sesión, /login.html lleva a la app
    expect((await pedir('/login.html?next=%2F%3Fa%3D1', conSesion)).headers.get('location')).toBe('/?a=1');
  });

  it('login incorrecto → 401 con mensaje en español y sin cookie', async () => {
    const r = await login('usuario-prueba', 'mala');
    expect(r.status).toBe(401);
    expect(r.headers.get('set-cookie')).toBeNull();
    expect((await r.json()).error).toBe('Usuario o contraseña incorrectos.');
  });

  it('cookie falsificada no da acceso', async () => {
    expect((await pedir('/', { headers: { accept: 'text/html', cookie: `${COOKIE_SESION}=a.9999999999.b` } })).status).toBe(302);
  });

  it('logout borra la cookie', async () => {
    const r = await pedir('/api/logout', { method: 'POST' });
    expect(r.headers.get('set-cookie')).toMatch(/Max-Age=0/);
  });

  it('sin variables de entorno el acceso queda cerrado', async () => {
    expect((await login('usuario-prueba', 'clave-prueba', {})).status).toBe(503);
    expect((await pedir('/', { ...html, env: {} })).status).toBe(302);
  });

  it('/api/login solo acepta POST', async () => {
    expect((await pedir('/api/login')).status).toBe(405);
  });
});
