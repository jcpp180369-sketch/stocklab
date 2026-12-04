/** Descarga un texto como archivo CSV (con BOM UTF-8 para que Excel lea bien las tildes). */
export function descargarTexto(texto, nombreArchivo) {
  const blob = new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
