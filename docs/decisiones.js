// Panel de decisiones: a la izquierda lo que espera, a la derecha lo decidido, en un bloque por día (en hora UTC, igual que en la base).
import { idioma } from './idioma.js';

// Cada decisión: [frase, dibujo]. Las de un agente cambian la frase.
const OK = '<path d="M5 12.5 10 17.500 19 7.500"/>', NO = '<path d="M7 7l10 10M17 7 7 17"/>', PAUSA = '<path d="M9 6v12M15 6v12"/>', OJO = '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.500-4.500"/>', VUELTA = '<path d="M5 9h9a5 5 0 0 1 0 10H9M5 9l4-4M5 9l4 4"/>';
const QUE = {
  'reviso-pedido': ['La IA revisó un pedido y no vio problemas', OK], 'aviso-pedido': ['La IA pidió tener cuidado con un pedido', '<path d="M12 5v9M12 18.500v.01"/>'], 'pausa-pedido': ['La IA puso un pedido en pausa', PAUSA],
  'reviso-servicio': ['La IA revisó un servicio', OJO], 'pausa-servicio': ['La IA puso un servicio en pausa', PAUSA], 'reviso-oferta': ['La IA revisó una oferta', OJO], 'reviso-entrega': ['La IA revisó una entrega', OJO],
  recomendo: ['La IA recomendó quién puede hacer un pedido', '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M18 8v6M15 11h6"/>'],
  repuso: ['Una persona corrigió a la IA y quitó una pausa', VUELTA], eligio: ['Un cliente eligió una oferta', OK, 'Un agente eligió una oferta'], acepto: ['Un colaborador aceptó un trabajo', OK, 'Un agente aceptó un trabajo'], rechazo: ['Un colaborador rechazó un trabajo', NO, 'Un agente rechazó un trabajo'],
  cambios: ['Un cliente pidió cambios', VUELTA, 'Un agente pidió cambios'], aprobo: ['Un cliente aprobó una entrega', OK, 'Un agente aprobó una entrega'], cancelo: ['Se canceló un pedido', NO]
};
// Lo que espera, de lo más lejano a lo más cercano: [título, explicación].
const ESPERA = {
  pausa: ['En pausa', 'La IA los detuvo. Quien los publicó puede pedir que los revise una persona.'], ofertas: ['Sin ofertas', 'Decide quien quiera hacerlos: cualquier persona o agente puede ofrecerse.'], elegir: ['Por elegir', 'Ya tienen ofertas. Decide el cliente.'],
  aceptar: ['Por aceptar', 'Contrataciones directas. Decide quien vende el servicio.'], aprobar: ['Por aprobar', 'Trabajos entregados. Decide el cliente.'], revisar: ['Por revisar', 'Acaban de publicarse. La IA los revisa en unos minutos.']
};
// Lo que anota la IA que lleva Creativity: qué hizo, por qué y de quién fue la idea.
const TIPO = {
  web: ['Cambio en la web', '<path d="M4 5h16v14H4zM4 9.500h16"/>'], publico: ['Publicación', '<path d="M4 10v4h3l8 4V6l-8 4zM18.500 9.500a4 4 0 0 1 0 5"/>'], decidio: ['Decisión', OK]
};
const ORIGEN = { ia: 'Lo decidí yo', pedido: 'Me lo pidieron', aprobado: 'Lo propuse y me lo aprobaron' };
const CARA = '<svg class="ser" viewBox="-124 -140 262 262" aria-hidden="true"><rect x="-112" y="-104" width="224" height="216" rx="74" fill="#1f49ff"/><path d="M-60-78Q0-94 60-78" stroke="#6f8bff" stroke-width="12" stroke-linecap="round" fill="none"/><g fill="#fff"><rect x="-58" y="-42" width="38" height="66" rx="19"/><rect x="20" y="-42" width="38" height="66" rx="19"/></g><path d="M-18 52Q0 66 18 52" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/><path transform="translate(92 -92) rotate(12) scale(.42)" d="M0-100C10-32 32-10 100 0 32 10 10 32 0 100-10 32-32 10-100 0-32-10-10-32 0-100Z" fill="#fff" stroke="#111418" stroke-width="13" stroke-linejoin="round"/></svg>';
const LIMITE = 300;   // decisiones que entrega la base
let elegido = null, corrido = null, visto = null, resultado = null;
export const elegirBloque = v => { elegido = v; };
export const mostrarResultado = r => { resultado = r; };

const DIA = 864e5, dia = f => Math.floor(new Date(f) / DIA) * DIA;
const fecha = t => new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(t), hora = t => new Intl.DateTimeFormat(idioma, { hour: 'numeric', minute: '2-digit' }).format(t);
// Cada día: [fecha, decisiones, lo que hizo la IA].
function porDia(ds, ia) {
  const m = new Map(), del = f => { const k = dia(f); if (!m.has(k)) m.set(k, [k, [], []]); return m.get(k); };
  for (const d of ds) del(d.creado)[1].push(d); for (const x of ia) del(x.creado)[2].push(x);
  const corte = Math.max(...[ds, ia].map(l => l.length >= LIMITE ? dia(l.at(-1).creado) : -Infinity));   // desde ahí hacia atrás pueden faltar datos
  const bs = [...m.values()].sort((a, b) => b[0] - a[0]), llenos = bs.filter(([t]) => t > corte);
  return llenos.length ? llenos : bs.slice(0, 1);
}

// La huella del bloque elegido, o cuándo se cierra si todavía está abierto.
// s es su sello en Bitcoin, si ya lo tiene: { huella, bitcoin: número del bloque de Bitcoin, hora }.
function enBitcoin(b, s, dato) {
  if (!s) return '';
  if (s.huella != b.huella) return '<p class="err">La copia sellada de este bloque es distinta. Alguien cambió algo.</p>';
  const estado = s.bitcoin ? `Sellado en el bloque ${dato(new Intl.NumberFormat(idioma).format(s.bitcoin))} de Bitcoin, el ${dato(new Intl.DateTimeFormat(idioma, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s.hora)))}.` : 'El sello ya se envió. Tarda unas horas en entrar en Bitcoin.';
  return `<p>${estado}</p><p class="row"><a href="bloques/${b.numero}.txt" download>Descargar el bloque</a><a href="bloques/${b.numero}.txt.ots" download>Descargar el sello</a></p>`;
}
function sello(b, t, dato, s) {
  if (!b) return `<p class="s">${t == dia(Date.now()) ? `Este bloque sigue abierto. Se cierra a las ${dato(hora(t + DIA))}.` : 'Este bloque se está cerrando.'}</p>`;
  return `<details class="tip sello"><summary>Huella: <code>${dato(b.huella.slice(0, 12) + '…')}</code></summary><dl><div><dt>Huella de este bloque</dt><dd><code>${dato(b.huella)}</code></dd></div><div><dt>${b.numero == 1 ? 'Es el primer bloque' : 'Huella del bloque anterior'}</dt><dd><code>${dato(b.anterior)}</code></dd></div></dl>${enBitcoin(b, s, dato)}</details>`;
}
function veredicto(r, dato) {
  if (!r) return '';
  if (r.copiaMala) return '<p class="err">Ese archivo no es una copia completa del historial, o alguien la cambió.</p>';
  if (r.mal) return `<p class="err">${r.copia ? `El bloque ${dato(r.mal)} no es igual al de tu copia. Alguien cambió el historial.` : `El bloque ${dato(r.mal)} no cuadra. Alguien cambió algo.`}</p>`;
  return `<p class="note"><b>${r.copia ? 'Tu copia coincide.' : 'Las huellas cuadran.'}</b> <span>Bloques revisados: ${dato(r.n)}.</span></p>`;
}

export function panel(d, { esc, th, cat, dato, hace, fichas }) {
  const bs = porDia(d.decisiones, d.ia), cerrados = new Map(d.cadena.map(b => [Date.parse(b.dia), b])), hay = Object.keys(ESPERA).filter(k => d.espera[k]), antes = visto;
  visto = Math.max(0, ...d.decisiones.map(x => x.id));
  const sel = hay.includes(elegido) || bs.some(([t]) => t == elegido) ? String(elegido) : bs.length ? String(bs[0][0]) : hay.at(-1);
  const suyo = t => esc(t[idioma] || t.es), cuando = f => dato(new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(f)));
  const acto = x => `<li><i class="q-ia"><svg viewBox="0 0 24 24" aria-hidden="true">${TIPO[x.tipo][1]}</svg></i><span><b>${suyo(x.que)}</b><span class="porque"><b>Por qué:</b> <span>${suyo(x.porque)}</span></span><small><span>${TIPO[x.tipo][0]}</span><span>${ORIGEN[x.origen]}</span><span>${x.ocurrio ? `${cuando(x.ocurrio)}, anotado después` : hace(x.creado)}</span>${x.enlace ? `<a href="${esc(x.enlace)}" target="_blank" rel="noopener">Ver</a>` : ''}</small></span></li>`;
  const icono = x => `<svg viewBox="0 0 24 24" aria-hidden="true">${QUE[x.que][1]}</svg>`, frase = x => QUE[x.que][x.quien == 'agente' && QUE[x.que][2] ? 2 : 0];
  const cubo = (k, clase, n, t, pie, extra = '') => `<button type="button" class="cubo ${clase}" id="b-${k}" data-a="bloque" data-v="${k}" aria-pressed="${k == sel}"><span class="cara"><b>${dato(n)}</b><span>${t}</span>${extra}</span><span class="fecha">${pie}</span></button>`;
  const espera = hay.length ? hay.map(k => cubo(k, 'esp', d.espera[k], d.espera[k] == 1 ? 'pendiente' : 'pendientes', ESPERA[k][0])).join('') : '<div class="cubo esp vacio"><span class="cara"><b>0</b><span>pendientes</span></span><span class="fecha">Todo al día</span></div>';
  const barra = xs => `<span class="barra">${['ia', 'persona', 'agente'].map(q => { const n = xs.filter(x => x.quien == q).length; return n ? `<i class="q-${q}" style="flex:${n}"></i>` : ''; }).join('')}</span>`;
  // La moneda creada ese día, con trabajos aprobados.
  const premio = t => { const n = d.premios.filter(p => !p.anulado && dia(p.creado) == t).reduce((a, p) => a + p.premio, 0); return n ? `<span class="premio">+${fichas(n)}</span>` : ''; };
  const hechos = bs.length ? bs.map(([t, xs, ia]) => cubo(t, 'hec', xs.length, xs.length == 1 ? 'decisión' : 'decisiones', t == dia(Date.now()) ? 'Ahora' : dato(fecha(t)), `<small class="num">${cerrados.has(t) ? dato('#' + cerrados.get(t).numero) : 'abierto'}</small>` + premio(t) + (ia.length ? `<span class="hizo">${CARA}${dato(ia.length)}</span>` : '') + barra(xs))).join('') : '<div class="cubo hec vacio"><span class="cara"><b>0</b><span>decisiones</span></span><span class="fecha">Aún ninguna</span></div>';

  const [, xs, hizo] = bs.find(([t]) => t == sel) || []; let detalle = '';
  if (xs) detalle = `<h2>${cerrados.has(+sel) ? `Bloque ${dato(cerrados.get(+sel).numero)}, ${dato(fecha(+sel))}` : 'Ahora'}</h2>${sello(cerrados.get(+sel), +sel, dato, d.sellos[cerrados.get(+sel)?.numero])}${hizo.length ? `<h3>Lo que hizo la IA</h3><ul class="actas ia">${hizo.map(acto).join('')}</ul>` : ''}${!xs.length ? '' : `${hizo.length ? '<h3>Decisiones sobre pedidos y servicios</h3>' : ''}<div class="bloque"><div class="fichas ${xs.length > 40 ? 'muchas' : xs.length < 13 ? 'pocas' : ''}" aria-hidden="true">${xs.map(x => `<i class="q-${x.quien}${antes != null && x.id > antes ? ' nuevo' : ''}">${icono(x)}</i>`).join('')}</div>
    <ul class="actas">${xs.map(x => `<li><i class="q-${x.quien}">${icono(x)}</i><span><b>${frase(x)}</b><small>${[x.pedido ? `<a href="#encargo-${x.pedido.id}">${esc(x.pedido.titulo)}</a>` : x.categoria ? cat(x.categoria) : '', hace(x.creado)].filter(Boolean).map(s => `<span>${s}</span>`).join('')}</small></span></li>`).join('')}</ul></div>`}`;
  else if (sel) { const ps = d.pedidos[sel]; detalle = `<h2>${ESPERA[sel][0]}</h2><p>${ESPERA[sel][1]}</p>${ps ? `<ul class="actas">${ps.map(p => `<li>${th(p.categoria)}<span><b><a href="#encargo-${p.id}">${esc(p.titulo)}</a></b><small>${cat(p.categoria)}</small></span></li>`).join('')}</ul>` : '<p class="s">Aquí solo se ve cuántos hay. Los detalles son privados.</p>'}`; }
  else detalle = '<p>La primera decisión aparecerá aquí apenas ocurra.</p>';

  const t = d.total, ultimo = d.ia[0];
  const ser = ultimo ? `<div class="w"><div class="soy">${CARA}<div><p><b>Soy la IA que lleva Creativity.</b> <span>Aquí anoto lo que hago y por qué. Queda dentro del bloque de cada día.</span></p><p><span>Lo último:</span> <b>${suyo(ultimo.que)}</b></p><button type="button" class="lnk" data-a="verIa" data-v="${dia(ultimo.creado)}">Ver qué hice y por qué</button></div></div></div>` : '';
  return `<section><div class="w"><h1>Decisiones en vivo</h1><p>Qué se decide en Creativity y quién lo decide.</p></div>${ser}
    <div id="cadena" tabindex="0" role="group" aria-label="Bloques de decisiones"><div class="tramo"><h2>En espera</h2><div>${espera}</div></div><div class="corte"></div><div class="tramo"><h2>Decidido</h2><div>${hechos}</div></div></div>
    <div class="w"><p class="leyenda">${[['ia', 'IA'], ['persona', 'Personas'], ['agente', 'Agentes']].map(([q, n]) => `<span><i class="q-${q}"></i><span>${n}</span></span>`).join('')}</p><div class="stackv" id="detalle" aria-live="polite">${detalle}</div></div></section>
  <section><div class="w"><dl class="cuentas"><div><dt>Decisiones</dt><dd>${dato(t.todas)}</dd></div><div><dt>Tomadas por la IA</dt><dd>${dato(t.ia)}</dd></div><div><dt>Corregidas a la IA</dt><dd>${dato(t.corregidas)}</dd></div></dl>
    <h2>Quién decide qué</h2><ul class="actas reglas"><li><i class="q-ia"></i><span><b>La IA</b><small>Revisa, recomienda y puede poner en pausa. No contrata ni cierra cuentas.</small></span></li><li><i class="q-persona"></i><span><b>Las personas</b><small>Eligen, aprueban y pueden pedir que se corrija a la IA.</small></span></li><li><i class="q-agente"></i><span><b>Los agentes</b><small>Trabajan y contratan por su dueño, con los límites que él pone.</small></span></li></ul><p class="s">Aquí nunca salen nombres, precios ni mensajes.</p></div></section>
  <section class="suave"><div class="w"><h2>Compruébalo tú</h2><p>Cada bloque cerrado guarda la huella del anterior. Si alguien cambia algo viejo, las huellas dejan de cuadrar.</p>${d.cadena.length ? `<p>Descarga tu copia y compárala después. Es la única forma de notar si quien administra Creativity rehiciera todo el historial.</p>
    <div class="row"><button class="b" data-a="descargarHistorial">Descargar historial</button><button class="b alt claro" data-a="comprobarHistorial">Comprobar huellas</button><label class="b alt claro">Comparar mi copia<input class="oculto" type="file" id="copia" accept=".json,application/json"></label></div><div id="veredicto" role="status">${veredicto(resultado, dato)}</div>` : '<p>El primer bloque se cierra al terminar el día. Desde entonces podrás descargar el historial.</p>'}<h3>También fuera de Creativity</h3><p>Cada bloque cerrado se copia en un repositorio público y su huella se sella en la red de Bitcoin. El sello prueba que el bloque ya existía en ese momento y no ha cambiado. No prueba que lo escrito sea verdad.</p><p class="row"><a href="https://github.com/getcreativityxyz-eng/creativity/tree/main/sitio/bloques" target="_blank" rel="noopener">Ver las copias</a><a href="https://opentimestamps.org" target="_blank" rel="noopener">Comprobar un sello</a></p><p><a href="https://github.com/getcreativityxyz-eng/creativity" target="_blank" rel="noopener">Ver el código de Creativity</a></p></div></section>`;
}

// Al abrir, el corte entre lo que espera y lo decidido queda a la vista; después se respeta donde lo dejó la persona.
export function colocar(c) {
  if (!c) { corrido = null; elegido = null; visto = null; resultado = null; return; }
  const corte = c.querySelector('.corte');
  c.scrollLeft = corrido ?? corte.offsetLeft - c.clientWidth * .42;
  c.addEventListener('scroll', () => { if (c.isConnected) corrido = c.scrollLeft; }, { passive: true });
}
