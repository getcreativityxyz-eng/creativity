// La moneda que se gana trabajando. Su nombre se cambia solo aquí.
import { idioma, marcar } from './idioma.js';
export const FICHA = 'Nova', UNA = 'nova', VARIAS = 'novas';
export const cifra = n => marcar(new Intl.NumberFormat(idioma, { maximumFractionDigits: 8 }).format(n));
export const fichas = n => marcar(new Intl.NumberFormat(idioma, { maximumFractionDigits: 8 }).format(n) + ' ' + (n == 1 ? UNA : VARIAS));
// Su símbolo: una estrella que se enciende.
export const SIMBOLO = '<svg class="simbolo" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#ffd84d"/><path fill="#111418" d="M12 3.6c.9 5.300 3.100 7.500 8.400 8.400-5.300.9-7.500 3.100-8.400 8.400-.9-5.300-3.100-7.500-8.400-8.400 5.300-.9 7.500-3.100 8.400-8.400z"/></svg>';
