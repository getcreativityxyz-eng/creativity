// Genera las páginas que leen los buscadores (sitio/es, sitio/en, sitio/pt) y sitio/sitemap.xml: node paginas/armar.mjs
// La aplicación usa direcciones con #, que Google no guarda por separado; estas son páginas de verdad, sin JavaScript.
import fs from 'node:fs'; import path from 'node:path';
import { CATS } from '../sitio/categorias.js';
import es from './es.mjs'; import en from './en.mjs'; import pt from './pt.mjs';
export const WEB = 'https://holacreativity.com/', IDIOMAS = [es, en, pt];
const FECHA = '2026-12-25';   // último cambio de los textos: actualizarla al editarlos
const sitio = path.join(import.meta.dirname, '../sitio');
const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const ruta = (d, p) => d.idioma + '/' + (p ? p.slug + '/' : '');
const COLOR = { vender: '#ffd84d', agentes: '#d9ccff' };
const dibujo = p => { const [, color, svg] = CATS[p.cat || (p.tipo == 'agentes' ? 'auto' : 'otro')]; return `<span class="th" style="background:${COLOR[p.tipo] || color}"><svg viewBox="0 0 100 100" aria-hidden="true">${svg}</svg></span>`; };

function pagina(d, p, n) {
  const x = p || d.portada, u = d.ui, raiz = p ? '../../' : '../', yo = WEB + ruta(d, p), en = i => IDIOMAS[i].paginas[n];
  const app = h => raiz + '#' + d.ruta[h], vende = p?.tipo, boton = p?.boton || u.pedir, destino = app(vende || 'pedir');
  const otras = d.paginas.filter(o => o != p), pares = IDIOMAS.map((o, i) => [o, ruta(o, p && en(i))]);
  const datos = [{ '@type': 'Organization', '@id': WEB + '#organizacion', name: 'Creativity', alternateName: 'Hola Creativity', url: WEB, logo: WEB + 'icono-512.png', sameAs: ['https://x.com/holacreativity', 'https://www.instagram.com/holacreativity/', 'https://www.tiktok.com/@holacreativity'] },
    { '@type': 'WebPage', '@id': yo, url: yo, name: x.titulo, description: x.desc, inLanguage: d.idioma, publisher: { '@id': WEB + '#organizacion' } },
    ...(p ? [{ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Creativity', item: WEB + ruta(d) }, { '@type': 'ListItem', position: 2, name: p.corto }] }] : [])];
  const llamada = `<div class="row"><a class="b" href="${destino}">${esc(boton)}</a><small>${esc(p?.nota || u.gratis)}</small></div>`;
  const lista = `<ul class="temas">${otras.map(o => `<li><a href="${raiz}${ruta(d, o)}">${dibujo(o)}<b>${esc(o.corto)}</b></a></li>`).join('')}</ul>`;
  const cuerpo = p ? `<section><div class="w"><h2>${esc(p.t1 || u.ejemplos)}</h2><div class="grid">${p.ejemplos.map(([a, b]) => `<div class="card"><h3>${esc(a)}</h3><p>${esc(b)}</p></div>`).join('')}</div></div></section>
<section><div class="w"><h2>${esc(p.t2 || u.contar)}</h2><ul class="puntos">${p.contar.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${p.tipo == 'agentes' ? `<p><a href="${app('guia')}">${esc(p.t2)}: Claude, ChatGPT, Gemini</a></p>` : ''}</div></section>`
    : `<section><div class="w"><h2>${esc(u.ejemplos)}</h2>${lista}</div></section>
<section><div class="w"><h2>${esc(x.como[0])}</h2><ol class="how">${x.como[1].map(([a, b]) => `<li><h3>${esc(a)}</h3><p>${esc(b)}</p></li>`).join('')}</ol></div></section>`;
  return `<!DOCTYPE html>
<html lang="${d.idioma}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(x.titulo)}</title>
<meta name="description" content="${esc(x.desc)}">
<link rel="canonical" href="${yo}">
${pares.map(([o, r]) => `<link rel="alternate" hreflang="${o.idioma}" href="${WEB}${r}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${p ? WEB + pares[1][1] : WEB}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Creativity">
<meta property="og:locale" content="${d.region}">
<meta property="og:title" content="${esc(x.titulo)}">
<meta property="og:description" content="${esc(x.desc)}">
<meta property="og:url" content="${yo}">
<meta property="og:image" content="${WEB}compartir.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${raiz}icono.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${raiz}icono-180.png">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="${raiz}estilos.css">
<link rel="stylesheet" href="${raiz}paginas.css">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': datos }).replace(/</g, '\\u003c')}</script>
</head><body class="lee">
<header><div class="w"><a class="logo" href="${p ? '../' : './'}">Creativity</a><a class="b" href="${raiz}">${esc(u.abrir)}</a></div></header>
<main>
<section><div class="w">${p ? dibujo(p) : ''}<h1>${esc(x.h1)}</h1><p class="intro">${esc(x.intro)}</p>${llamada}</div></section>
${cuerpo}
<section><div class="w"><h2>${esc(u.preguntas)}</h2><div>${x.preguntas.map(([a, b]) => `<h3>${esc(a)}</h3><p>${esc(b)}</p>`).join('')}</div>${llamada}</div></section>
${p ? `<section><div class="w"><h2>${esc(u.mas)}</h2>${lista}</div></section>\n` : ''}</main>
<footer><div class="w"><p>${esc(u.pie)}</p><nav class="row pie" aria-label="${esc(u.idiomas)}">${pares.filter(([o]) => o != d).map(([o, r]) => `<a href="${raiz}${r}" hreflang="${o.idioma}" lang="${o.idioma}">${o.nombre}</a>`).join('')}<a href="${app('privacidad')}">${esc(u.privacidad)}</a></nav></div></footer>
</body></html>
`;
}

export function armar() {
  const salen = {}, mapa = [`<url><loc>${WEB}</loc></url>`];
  [null, ...es.paginas].forEach((_, i) => {
    const n = i - 1, alternas = IDIOMAS.map(d => `<xhtml:link rel="alternate" hreflang="${d.idioma}" href="${WEB}${ruta(d, d.paginas[n])}"/>`).join('');
    for (const d of IDIOMAS) { const r = ruta(d, d.paginas[n]); salen[r + 'index.html'] = pagina(d, d.paginas[n], n); mapa.push(`<url><loc>${WEB}${r}</loc><lastmod>${FECHA}</lastmod>${alternas}</url>`); }
  });
  salen['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${mapa.join('\n')}\n</urlset>\n`;
  return salen;
}
if (process.argv[1] == import.meta.filename) {
  for (const d of IDIOMAS) fs.rmSync(path.join(sitio, d.idioma), { recursive: true, force: true });
  const s = armar();
  for (const [f, t] of Object.entries(s)) { const a = path.join(sitio, f); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, t); }
  console.log(Object.keys(s).length - 1 + ' páginas y sitemap.xml');
}
