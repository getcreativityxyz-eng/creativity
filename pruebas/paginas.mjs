// Las páginas para buscadores están al día, completas y bien enlazadas: node pruebas/paginas.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { armar, IDIOMAS, WEB } from '../paginas/armar.mjs';
import { idiomaDe } from '../sitio/rutas.js';
const raiz = path.join(import.meta.dirname, '..'), leer = f => fs.readFileSync(path.join(raiz, f), 'utf8'), salen = armar(), hay = new Set(Object.keys(salen));
const forma = x => Array.isArray(x) ? x.map(forma) : x && typeof x == 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ['cat', 'tipo'].includes(k) ? v : forma(v)])) : typeof x;
for (const d of IDIOMAS) { assert.deepEqual(forma(d), forma(IDIOMAS[0]), 'faltan textos en ' + d.idioma); for (const h of Object.values(d.ruta)) assert.equal(idiomaDe(h), d.idioma, h); }
const titulos = new Set(), textos = new Set();
for (const [f, t] of Object.entries(salen)) {
  for (const c of ['sitio/', 'docs/']) assert.equal(leer(c + f), t, `${c}${f} no está al día: npm run pagina`);
  if (!f.endsWith('.html')) continue;
  const titulo = t.match(/<title>(.*?)<\/title>/)[1], desc = t.match(/name="description" content="(.*?)"/)[1];
  assert(titulo.length <= 60, 'título largo: ' + titulo); assert(desc.length >= 70 && desc.length <= 160, `descripción de ${desc.length}: ${desc}`);
  assert(!titulos.has(titulo) && !textos.has(desc), 'repetido: ' + f); titulos.add(titulo); textos.add(desc);
  assert.equal(t.match(/<h1>/g).length, 1); assert(t.includes(`rel="canonical" href="${WEB}${f.replace('index.html', '')}"`)); JSON.parse(t.match(/ld\+json">(.*?)<\/script>/)[1]);
  for (const [, u] of t.matchAll(/hreflang="[a-z-]+" href="https:\/\/holacreativity\.com\/([^"]*)"/g)) { if (!u) continue; assert(salen[u + 'index.html']?.includes(`href="${WEB}${f.replace('index.html', '')}"`), `${u} no devuelve el enlace a ${f}`); }
  for (const [, u] of t.matchAll(/ href="(\.[^"#]*)/g)) { const r = path.posix.join(path.posix.dirname(f), u); assert(hay.has(path.posix.join(r, 'index.html')) || fs.existsSync(path.join(raiz, 'sitio', r)), `enlace roto en ${f}: ${u}`); }
}
assert.equal(salen['sitemap.xml'].match(/<loc>/g).length, titulos.size + 1); assert(leer('sitio/robots.txt').includes(WEB + 'sitemap.xml'));
console.log(`${titulos.size} páginas en ${IDIOMAS.length} idiomas`);
