import { idioma } from './idioma.js';
// Moneda de toda la web. Los límites también están en la base de datos (función app.precio_valido).
export const MONEDA = { simbolo: 'US$', nombre: 'dólares', montos: [20, 50, 100, 250], min: 5, max: 50000 };
export const numeroTexto = n => Math.round(n).toLocaleString(idioma == 'pt' ? 'pt-BR' : 'en-US');
export const precio = n => MONEDA.simbolo + numeroTexto(n);
export const RANGO = 'entre US$5 y US$50,000.';   // va en español: es parte de un texto que se traduce
