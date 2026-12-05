// Middleware de Vercel: se ejecuta en el servidor antes de entregar cualquier
// archivo. Exige sesión iniciada para ver StockLab.
import { next } from '@vercel/functions';
import { controlarAcceso } from './server/auth.js';

export const config = {
  matcher: '/:path*',
};

export default async function middleware(request) {
  const respuesta = await controlarAcceso(request, process.env);
  return respuesta ?? next();
}
