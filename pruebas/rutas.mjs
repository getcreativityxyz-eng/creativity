// Las direcciones en cada idioma llevan a la misma página, y los tres idiomas tienen los mismos textos: node pruebas/rutas.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { direccion, enEspanol, idiomaDe } from '../sitio/rutas.js';
import { idiomaDeZona } from '../sitio/paises.js';
import { EN } from '../sitio/en.js';
import { PT } from '../sitio/pt.js';
import { EJEMPLOS_EN } from '../demo/ejemplos-en.js';
import { EJEMPLOS_PT } from '../demo/ejemplos-pt.js';
const app = fs.readFileSync(new URL('../sitio/app.js', import.meta.url), 'utf8'), id = '00000001-0000-4000-8000-000000000001';
const paginas = [...app.slice(app.indexOf('const V = {')).matchAll(/^  '?([a-z-]+)'?: \{/gm)].map(m => m[1]).filter(p => app.includes(`#${p}`) || p == 'colaborar');
const todas = [...paginas.filter(p => !['encargo', 'creador', 'contratar', 'enviar', 'clave', 'confirmar', 'avisos'].includes(p)), 'encargo-12', 'contratar-3', 'creador-' + id, 'enviar-' + id, 'avisos-' + id, ...['clave-', 'confirmar-'].map(p => p + 'a1'.repeat(28))], idiomas = ['es', 'en', 'pt'];
assert(todas.length > 15);
const vistas = new Set();
for (const p of todas) for (const a of idiomas) {
  const d = direccion(p, a);
  assert(!vistas.has(d), 'dirección repetida: ' + d); vistas.add(d);
  assert.equal(idiomaDe(d), a, d); assert.equal(enEspanol(d), p); for (const b of idiomas) assert.equal(direccion(d, b), direccion(p, b));
}
for (const x of ['', 'nada', 'constructor', 'hire-x', 'coin-3', 'moeda-3']) assert(idiomaDe(x) == null && enEspanol(x) == x && direccion(x, 'pt') == x);
for (const [z, i] of Object.entries({ 'America/Bogota': 'es', 'America/Argentina/Ushuaia': 'es', 'America/Buenos_Aires': 'es', 'Europe/Madrid': 'es', 'America/Sao_Paulo': 'pt', 'America/Bahia': 'pt', 'America/Bahia_Banderas': 'es', 'Europe/Lisbon': 'pt', 'America/New_York': null, 'Europe/Paris': null, 'America/': null, UTC: null, '': null })) assert.equal(idiomaDeZona(z), i, z);
const huecos = t => t.split('{}').length;
for (const [uno, otro] of [[EN, PT], [EJEMPLOS_EN, EJEMPLOS_PT]]) {
  assert.deepEqual(Object.keys(otro).filter(k => !Object.hasOwn(uno, k)), [], 'sobran en portugués'); assert.deepEqual(Object.keys(uno).filter(k => !Object.hasOwn(otro, k)), [], 'faltan en portugués');
  for (const k in uno) assert(uno[k] && otro[k] && huecos(k) == huecos(uno[k]) && huecos(k) == huecos(otro[k]), 'datos distintos: ' + k);
}
console.log(`${todas.length} direcciones y ${Object.keys(EN).length} textos en tres idiomas`);
