import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { controlarAcceso } from './server/auth.js';

const raiz = (archivo) => fileURLToPath(new URL(archivo, import.meta.url));

// En desarrollo aplica el mismo control de acceso que el middleware de Vercel,
// leyendo las credenciales de .env.local (que no se sube a Git).
function accesoEnDesarrollo(env) {
  return {
    name: 'stocklab-acceso',
    configureServer(server) {
      server.middlewares.use(async (req, res, siguiente) => {
        try {
          const url = `http://${req.headers.host || 'localhost'}${req.url}`;
          const cuerpo =
            req.method === 'GET' || req.method === 'HEAD'
              ? undefined
              : await new Promise((ok, mal) => {
                  const partes = [];
                  req.on('data', (p) => partes.push(p));
                  req.on('end', () => ok(Buffer.concat(partes)));
                  req.on('error', mal);
                });
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
          const respuesta = await controlarAcceso(new Request(url, { method: req.method, headers, body: cuerpo }), env);
          if (!respuesta) return siguiente();
          res.statusCode = respuesta.status;
          respuesta.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await respuesta.arrayBuffer()));
        } catch (e) {
          siguiente(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'STOCKLAB_');
  return {
    plugins: [react(), accesoEnDesarrollo(env)],
    build: {
      rollupOptions: {
        input: { main: raiz('./index.html'), login: raiz('./login.html') },
      },
    },
    test: {
      environment: 'node',
    },
  };
});
