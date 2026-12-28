// Movimiento de la página. Nada de esto hace falta para usarla: con "reducir movimiento" activado no se mueve nada.
import { CATS } from './categorias.js';
import { tr } from './idioma.js';

const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const EJEMPLOS = [['video', 'Un video de 15 segundos de mi restaurante, listo para Instagram'], ['imagen', 'Un logo para mi cafetería, con los archivos listos para imprimir'], ['audio', 'Una canción para los 60 años de mi mamá, con letra y voz'], ['auto', 'Un asistente que responda mi WhatsApp, funcionando y probado'], ['texto', 'Un cuento ilustrado para mi hija, listo para imprimir'], ['web', 'Una página para vender mis tortas, en línea y lista para pedidos'], ['datos', 'Mi Excel de ventas en orden, con un reporte de lo que más se vende']];
const espera = ms => new Promise(r => setTimeout(r, ms));
let turno = 0, cual = 0;

function encender(caja, tipo) {
  caja.closest('.hero').style.setProperty('--c', CATS[tipo]?.[1] || '#ffd84d');
  document.querySelectorAll('.tipos button').forEach(b => b.classList.toggle('on', b.dataset.v == tipo));
}
// Escribe ejemplos en el cuadro vacío y enciende el tipo de trabajo de cada uno. Se detiene al entrar al cuadro.
export async function ejemplos(caja, adivinar) {
  const t = ++turno; if (!caja) return;
  const sigue = () => t == turno && caja.isConnected, libre = () => !caja.value && document.activeElement != caja && !document.hidden;
  const segunLoEscrito = () => { const k = caja.value.trim() && adivinar(caja.value); encender(caja, k && k != 'otro' ? k : null); };
  caja.addEventListener('input', segunLoEscrito); if (caja.value) segunLoEscrito();
  if (quieto.matches) return;
  await espera(900);
  while (sigue()) {
    if (!libre()) { await espera(400); continue; }
    const [tipo, es] = EJEMPLOS[cual++ % EJEMPLOS.length], texto = tr(es);
    encender(caja, tipo);
    for (let i = 1; i <= texto.length && sigue() && libre(); i++) { caja.placeholder = texto.slice(0, i); await espera(28); }
    if (!sigue()) return;
    caja.placeholder = texto;
    for (let i = 0; i < 32 && sigue() && libre(); i++) await espera(100);
  }
}

// Las secciones suben suavemente al llegar a ellas.
const ojo = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('abajo'); ojo.unobserve(e.target); } }), { rootMargin: '0px 0px -40px' });
export function entrar(app) {
  ojo.disconnect(); if (quieto.matches) return;
  app.classList.remove('entra'); void app.offsetWidth; app.classList.add('entra');
  for (const s of app.querySelectorAll('section')) if (s.getBoundingClientRect().top > innerHeight) { s.classList.add('abajo'); ojo.observe(s); }
}

export function celebrar() {
  if (quieto.matches || document.querySelector('.fiesta')) return;
  const f = document.createElement('div'); f.className = 'fiesta'; f.setAttribute('aria-hidden', 'true'); document.body.append(f);
  const colores = Object.values(CATS).map(c => c[1]).concat('#1f49ff');
  for (let i = 0; i < 44; i++) {
    const p = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260; p.style.background = colores[i % colores.length]; f.append(p);
    p.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d * .8 - 90}px) rotate(${a * 200}deg)`, opacity: 1, offset: .45, easing: 'ease-in' }, { transform: `translate(${Math.cos(a) * d * 1.2}px,${Math.sin(a) * d + 320}px) rotate(${a * 500}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 500, easing: 'cubic-bezier(.15,.8,.4,1)', fill: 'both' });
  }
  setTimeout(() => f.remove(), 2100);
}

// Une los logos con el cuadro de pedir y con la actividad, como una red por la que pasan señales. Es solo un dibujo.
let ajuste;
export function tejer(zona) {
  ajuste?.disconnect(); if (!zona?.querySelector('.marcas')?.offsetWidth) return;   // en el celular no hay logos
  const red = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); red.setAttribute('class', 'red'); red.setAttribute('aria-hidden', 'true'); zona.prepend(red);
  let antes = '';
  const dibujar = () => {
    const z = zona.getBoundingClientRect(), medida = e => { const r = e.getBoundingClientRect(); return { x: r.left - z.left, y: r.top - z.top, w: r.width, h: r.height }; };
    const caja = medida(zona.querySelector('.pide .caja')), act = medida(zona.querySelector('#act'));
    const ls = [...zona.querySelectorAll('.marcas li')].map(e => ({ x: e.offsetLeft + e.offsetWidth / 2, y: e.offsetTop + e.offsetHeight / 2 }));
    const m = caja.y + caja.h / 2, rutas = ls.slice(1).map((b, i) => [ls[i], b]).filter(([a, b]) => Math.abs(a.x - b.x) < 260);
    for (const l of ls) {
      if (l.x < caja.x) rutas.push([l, { x: caja.x, y: m }]);
      else if (l.x > caja.x + caja.w) rutas.push([l, { x: caja.x + caja.w, y: m }]);
    }
    if (act.x > caja.x + caja.w) rutas.push([{ x: caja.x + caja.w, y: m }, { x: act.x, y: act.y + Math.min(act.h / 2, 90) }]);
    const curva = ([a, b]) => { const k = (b.x - a.x) / 2; return `M${a.x} ${a.y}C${a.x + k} ${a.y} ${b.x - k} ${b.y} ${b.x} ${b.y}`; };
    const ds = rutas.map(curva), clave = ds.join(); if (clave == antes) return; antes = clave;
    red.innerHTML = ds.map(d => `<path d="${d}"/>`).join('') + (quieto.matches ? '' : ds.map((d, i) => `<circle r="3.5"><animateMotion dur="${3 + i % 4 * .7}s" begin="${-i * 1.3}s" repeatCount="indefinite" path="${d}"/></circle>`).join(''));
  };
  ajuste = new ResizeObserver(dibujar); ajuste.observe(zona); dibujar();
}
