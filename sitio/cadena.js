// Descarga y comprobación del historial de decisiones. Todo se calcula en este navegador.
import * as D from './datos.js';
import { tr } from './idioma.js';

const CERO = '0'.repeat(64);
export const huella = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function historial() {
  const bs = [];
  for (;;) { const n = await D.pedir('historial', { p_desde: bs.at(-1)?.numero || 0 }); bs.push(...n); if (n.length < 200) return bs; }
}
// Devuelve el número del primer bloque que no cuadra, o null si la cadena está completa.
export async function primeraFalla(bs) {
  let antes = CERO;
  for (const [i, b] of bs.entries()) {
    if (b?.numero !== i + 1 || typeof b.texto != 'string' || !b.texto.startsWith(`Creativity, bloque ${i + 1}\n`) || b.texto.split('\n')[2] !== 'Huella anterior: ' + antes || await huella(b.texto) !== b.huella) return i + 1;
    antes = b.huella;
  }
  return null;
}
export async function descargar() {
  const bs = await historial(), comprobar = tr('La huella de cada bloque es el SHA-256 de su texto en UTF-8. El texto incluye la huella del bloque anterior.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ web: 'https://holacreativity.com', comprobar, bloques: bs }, null, 1)], { type: 'application/json' }));
  a.download = `creativity-historial-${bs.length}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
// Resultado: { bien, n } o { mal: número del bloque }. Con una copia, además compara bloque por bloque.
export async function comprobar(archivo) {
  let copia = null;
  if (archivo) {
    try { copia = JSON.parse(await archivo.text()).bloques; } catch {}
    if (!Array.isArray(copia) || !copia.length || await primeraFalla(copia)) return { copiaMala: 1 };
  }
  const bs = await historial(), mal = await primeraFalla(bs); if (mal) return { mal };
  if (copia) { const i = copia.findIndex((b, i) => b.huella !== bs[i]?.huella); return i < 0 ? { bien: 1, n: copia.length, copia: 1 } : { mal: i + 1, copia: 1 }; }
  return { bien: 1, n: bs.length };
}
