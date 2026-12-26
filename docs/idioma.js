// Español es el texto original. Al dibujar, cada texto se busca en en.js o pt.js; lo que escribe la
// gente va entre marcas invisibles y nunca se traduce.
import { EN } from './en.js';
import { PT } from './pt.js';
import { direccion, idiomaDe } from './rutas.js';
import { idiomaDeZona } from './paises.js';
export const IDIOMAS = { es: 'Español', en: 'English', pt: 'Português' };
const TEXTOS = { en: EN, pt: PT };
const A = '\uE000', Z = '\uE001', MARCA = /\uE000([^\uE001]*)\uE001/g;
// Quien llega por una dirección en inglés o portugués ve la web así durante esa visita, sin cambiar el idioma que tenga elegido.
// Las direcciones en español no lo cambian: son las que ya se compartieron antes de haber otras.
let guardado; const llega = idiomaDe(location.hash.slice(1)), propio = llega && llega != 'es' ? llega : null;
try { if (propio) sessionStorage.setItem('creativity-idioma', propio); guardado = sessionStorage.getItem('creativity-idioma') || localStorage.getItem('creativity-idioma'); } catch {}
// Sin elección propia: español o portugués si el navegador está así; si no, el idioma del país. Muchos equipos vienen en inglés.
// El país se deduce de la zona horaria del equipo: no se consulta a nadie ni se guarda.
const navegador = (navigator.language || '').slice(0, 2).toLowerCase();
let zona = ''; try { zona = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch {}
const delPais = idiomaDeZona(zona), inicial = navegador == 'es' || navegador == 'pt' ? navegador : delPais || 'en';
export let idioma = propio || (Object.hasOwn(IDIOMAS, guardado || '') ? guardado : inicial);
export const cambiarIdioma = v => { idioma = v; try { sessionStorage.removeItem('creativity-idioma'); localStorage.setItem('creativity-idioma', v); } catch {} };
export const faltan = new Set();   // textos sin traducir, para las pruebas
export const limpio = s => String(s ?? '').replace(/[\uE000\uE001]/g, '');
export const marcar = s => A + limpio(s) + Z;
export function tr(s) {
  s = String(s);
  const datos = [], clave = s.replace(MARCA, (_, x) => { datos.push(x); return '{}'; }).replace(/\s+/g, ' ').trim();
  if (idioma == 'es' || !/\p{L}/u.test(clave)) return limpio(s);
  const textos = TEXTOS[idioma], otro = Object.hasOwn(textos, clave) ? textos[clave] : null;
  if (otro == null) { faltan.add(clave); return limpio(s); }
  let i = 0;
  return s.match(/^\s*/)[0] + otro.replace(/\{\}/g, () => datos[i++] ?? '') + s.match(/\s*$/)[0];
}
export function poner(el, html) {
  el.innerHTML = html;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n; n = w.nextNode();) {
    if (n.nodeType == 3) { if (n.data.trim()) n.data = tr(n.data); continue; }
    for (const a of n.attributes) {
      if (['placeholder', 'aria-label', 'title', 'alt'].includes(a.name)) a.value = tr(a.value);
      else if (a.value.includes(A)) a.value = limpio(a.value);
      if (a.name == 'href' && a.value[0] == '#') a.value = '#' + direccion(a.value.slice(1), idioma);
    }
  }
}
