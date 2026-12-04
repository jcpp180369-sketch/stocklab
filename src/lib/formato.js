const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const entero = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const numero = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export const formatoSoles = (n) => soles.format(n);
export const formatoEntero = (n) => entero.format(n);
export const formatoNumero = (n) => numero.format(n);
export const formatoDias = (n) => (Number.isFinite(n) ? decimal.format(n) : '∞');
