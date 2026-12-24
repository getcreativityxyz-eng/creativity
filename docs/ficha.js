// La moneda que se gana trabajando. Su nombre se cambia solo aquí.
import { idioma, marcar } from './idioma.js';
export const FICHA = 'Nova', UNA = 'nova', VARIAS = 'novas';
export const cifra = n => marcar(new Intl.NumberFormat(idioma, { maximumFractionDigits: 8 }).format(n));
export const fichas = n => marcar(new Intl.NumberFormat(idioma, { maximumFractionDigits: 8 }).format(n) + ' ' + (n == 1 ? UNA : VARIAS));
