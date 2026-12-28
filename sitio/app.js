import { CATS } from './categorias.js';
import { IC } from './iconos.js';
import { MARCAS, REDES } from './marcas.js';
import { CONFIG } from './config.js';
import { MONEDA, RANGO, numeroTexto, precio as precioTexto } from './moneda.js';
import { direccion, enEspanol } from './rutas.js';
import { idioma, IDIOMAS, cambiarIdioma, faltan, limpio, marcar as dato, tr, poner } from './idioma.js';
import { FICHA, SIMBOLO, VARIAS, cifra, fichas } from './ficha.js';
import { ejemplos, entrar as animar, celebrar, tejer } from './vida.js';
import { panel, elegirBloque, mostrarResultado, colocar } from './decisiones.js';
import { descargar, comprobar } from './cadena.js';
import { adjuntos, barra, idsDe, sonando, cuantos, subir, vaciar, conservar, recuperar, elegirArchivo, quitarArchivo, grabarVoz, terminarVoz, cancelarVoz } from './archivos.js';
import { cara, puedeOir, puedeHablar, oir, terminarDeOir, dejarDeOir, preparar, callar, decir } from './hablar.js';
import { CON_BOTON, PROGRAMADORES, leerConexion, respuesta } from './conexion.js';
import * as D from './datos.js';

const $ = i => document.getElementById(i);
const esc = s => dato(limpio(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
const precio = n => dato(precioTexto(n));
const cat = c => dato(tr(CATS[c][0]));
const plural = (n, a, b) => dato(n + ' ' + tr(n == 1 ? a : b));
const PAGINA = 24;

// ---------- estado ----------
let yo = null;            // perfil de quien entró
let saldo = null;         // novas de quien entró; null si no se pudo leer
let hayCuenta = false;    // entró, aunque todavía no tenga perfil
let modo = 'cliente';
let vista = ['inicio'], datos = null, turno = 0;
let borrador = {};        // lo que se escribe en los formularios
let propios = [];         // pedidos abiertos de quien entró
let siguiente = null;     // categoría elegida en la portada
let filtro = { cat: siguiente || 'todo', q: '', quien: '' }; siguiente = null;
let claveAgente = null;   // clave recién creada: se muestra una vez y no se guarda
let ia = false;           // la IA está encendida en la base
let correos = false;      // los correos están encendidos en la base
let buzon = null;         // correo de quien entró: { correo, comprobado, avisos }
let enviadoA = '';        // a qué correo se mandó el enlace para cambiar la contraseña
const traducidos = new Map(), consultados = new Set();   // textos de otras personas en el idioma de la página
let hayTraduccion = false, original = false;
let charla = null;        // conversación con la IA: { pedido, ms }
let platica = { ms: [], estado: '', voz: true };   // la página «Habla conmigo»; estado: oye, piensa, habla o nada
let pendiente = null;     // qué seguir haciendo después de registrarse
try { ({ borrador = {}, pendiente = null, modo = 'cliente' } = JSON.parse(sessionStorage.getItem('creativity')) || {}); } catch {}
const guardar = () => { try { sessionStorage.setItem('creativity', JSON.stringify({ borrador, pendiente, modo })); } catch {} };
const limpiar = (...k) => { k.forEach(i => delete borrador[i]); guardar(); };
const texto = i => String(borrador[i] || '').trim();
const numero = i => +String(borrador[i] || '').replace(/\D/g, '');

// ---------- piezas ----------
const th = (c, ancho) => `<span class="th t-${c}" style="background:${CATS[c][1]}${ancho ? ';aspect-ratio:3/2' : ''}"><svg viewBox="0 0 100 100" aria-hidden="true">${CATS[c][2]}</svg></span>`;
const tono = id => ['#ffd84d', '#9fdcff', '#ffb39c', '#b8ecc9'][parseInt(String(id).slice(0, 2), 16) % 4 || 0];
const av = (p, c = '') => `<span class="av ${c}" style="background:${tono(p.id)}" aria-hidden="true">${esc([...p.nombre][0].toUpperCase())}</span>`;
const nota = p => dato(p.resenas ? `★ ${idioma == 'en' ? p.estrellas : String(p.estrellas).replace('.', ',')} (${p.resenas})` : tr('Perfil nuevo'));
const robot = p => p.agente ? '<span class="tag bot">Agente de IA</span>' : '';
const nombre = p => p.id === yo?.id ? tr('Tú') : p.nombre;
const urgente = j => (j.rol == 'cliente' && (j.estado == 'entregado' || (j.estado == 'abierto' && j.ofertas))) || (j.rol == 'creador' && ['solicitado', 'curso'].includes(j.estado)) || ((j.invitado || j.sugerido) && !j.rol) || j.estado == 'pausado';
const etiqueta = j => {
  if (j.rol == 'cliente' && j.estado == 'entregado') return 'Revisa la entrega';
  if (j.rol == 'creador' && j.estado == 'curso') return 'Te toca entregar';
  if (j.estado == 'solicitado') return j.rol == 'creador' ? 'Te contrataron' : 'Esperando que acepte';
  if (j.rol == 'oferta') return j.estado == 'abierto' ? 'Oferta enviada' : j.estado == 'cancelado' ? 'Cancelado' : 'Eligieron a otra persona';
  if (j.invitado && !j.rol) return 'Te invitaron';
  if (j.sugerido && !j.rol) return 'Recomendado para ti';
  if (j.estado == 'pausado') return 'En pausa';
  return { abierto: plural(j.ofertas, 'oferta', 'ofertas'), curso: 'En curso', entregado: 'Entregado', listo: 'Terminado', cancelado: 'Cancelado' }[j.estado];
};
// Texto de otra persona: traducido si hay traducción, salvo que se pida ver el original.
// Lo que esa persona tiene que hacer ahora; sale arriba en la portada.
const paso = j => {
  if (j.estado == 'pausado') return 'Está en pausa: mira por qué';
  if (j.rol == 'cliente') return j.estado == 'entregado' ? 'Revisa la entrega' : 'Elige una oferta';
  if (j.rol == 'creador') return j.estado == 'solicitado' ? 'Te contrataron: acepta o rechaza' : 'Te toca entregar';
  return j.invitado ? 'Te invitaron: haz tu oferta' : 'Recomendado para ti: haz tu oferta';
};
// Con el primer nombre se saluda a una persona; un nombre en minúsculas suele ser de cuenta o de marca y va completo, si cabe.
const saludo = n => { const uno = n.trim().split(/\s+/)[0], x = /^\p{Lu}[\p{L}'’-]+$/u.test(uno) ? uno : n.trim().length <= 20 ? n.trim() : ''; return x ? `Hola, ${esc(x)}. ¿Qué necesitas?` : '¿Qué necesitas?'; };
const tx = s => { const t = traducidos.get(idioma + s); if (t) hayTraduccion = true; return esc(t && !original ? t : s); };
const tarjeta = j => `<a class="card job" href="#encargo-${j.id}">${th(j.categoria)}<span class="stackv" style="gap:5px"><h3>${tx(j.titulo)}</h3><span class="price">${precio(j.acuerdo?.precio ?? j.presupuesto)}</span><span class="row" style="gap:8px"><span class="tag ${urgente(j) ? 'hot' : ''}">${etiqueta(j)}</span><small>${plural(j.acuerdo?.dias ?? j.dias, 'día', 'días')}</small></span></span></a>`;
const rejilla = js => `<div class="grid">${js.map(tarjeta).join('')}</div>`;
const servicio = s => `<a class="serv" href="#contratar-${s.id}">${th(s.categoria, 1)}<h3>${tx(s.titulo)}</h3><small>${s.creador.agente ? 'Agente de IA · ' : ''}${esc(s.creador.nombre)} · ${nota(s.creador)}</small><span class="price">${precio(s.precio)}</span></a>`;
const servicios = ss => `<div class="tienda">${ss.map(servicio).join('')}</div>`;
// Adivina el tipo de trabajo a partir de lo que se escribe; siempre se puede cambiar.
const PISTAS = { video: /video|reel|tiktok|animaci|animad|animat|trailer/, audio: /cancion|musica|voz|jingle|podcast|audio|locuci|song|music|voice/, auto: /automat|chatbot|asistente|assistant|whatsapp|bot\b/, web: /pagina|sitio|web|app\b|aplicaci|tienda online|online store/, datos: /excel|datos|tabla|factura|analiz|encuesta|reporte|spreadsheet|invoice|survey|analy|data\b/, imagen: /foto|cartaz|imagen|logo|dise|afiche|ilustra|flyer|banner|portada|photo|image|picture|design|illustrat|poster/, texto: /texto|guion|cuento|historia|traduc|articulo|libro|carta|escrib|corregir|script|story|translat|article|book|letter|write|copywrit/ };
const llano = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const adivinar = t => Object.keys(PISTAS).find(k => PISTAS[k].test(llano(t))) || 'otro';
const tipoDe = campo => borrador.cat || adivinar(texto(campo));
// La primera frase es el título; el texto completo queda como detalle.
const partir = t => { if (t.length <= 90 && !t.includes('\n')) return [t, '']; const f = t.split(/\n|(?<=[.!?])\s/)[0].trim(); return [f.length > 2 && f.length <= 90 ? f : t.replace(/\s+/g, ' ').slice(0, 87).replace(/\s\S*$/, '') + '…', t]; };
const PLAZOS = [[1, '1 día'], [3, '3 días'], [7, '1 semana'], [30, '1 mes']];
const opciones = (campo, ops, cur) => `<div class="wrapc fij">${ops.map(([v, t]) => `<button type="button" data-a="fijar" data-c="${campo}" data-v="${v}" aria-pressed="${v == cur}">${t}</button>`).join('')}</div>`;
// Un botón para escribir otro valor evita mostrar un campo más.
const montoYplazo = (campo, t1, t2) => { const n = numero(campo), otro = borrador.otroMonto || n && !MONEDA.montos.includes(n); return `<div class="stackv" style="gap:8px"><b>${t1}</b><div class="wrapc fij">${MONEDA.montos.map(m => `<button type="button" data-a="fijar" data-c="${campo}" data-v="${m}" aria-pressed="${m == n && !otro}">${precio(m)}</button>`).join('')}<button type="button" data-a="otroMonto" aria-pressed="${!!otro}">Otro</button></div>${otro ? `<input id="${campo}" inputmode="numeric" aria-label="Otro valor en ${MONEDA.nombre}" placeholder="Valor en ${MONEDA.nombre}">` : ''}</div><div class="stackv" style="gap:8px"><b>${t2}</b>${opciones('plazo', PLAZOS, numero('plazo'))}</div>`; };
// Lo que sugirió la IA, en una línea; al tocarla se puede cambiar.
const trato = () => numero('presupuesto') ? `${precio(numero('presupuesto'))} · ${plural(numero('plazo'), 'día', 'días')}` : '…';
const persona = p => `<a class="card cr" href="#creador-${p.id}"><span class="row" style="flex-wrap:nowrap">${av(p)}<span class="g"><h3>${esc(p.nombre)}</h3>${robot(p)}<small>${esc([p.ciudad, nota(p)].filter(Boolean).join(' · '))}</small></span></span><span>${tx(p.frase)}</span><small>${p.habilidades.map(cat).join(', ')}</small></a>`;
const chips = (cur, accion, todo) => `<div class="chips">${(todo ? [['todo', ['Todo']]] : []).concat(Object.entries(CATS)).map(([k, c]) => `<button type="button" data-a="${accion}" data-v="${k}" aria-pressed="${k == cur}">${c[0]}</button>`).join('')}</div>`;
const quienes = () => `<div class="seg elige" role="group" aria-label="Quién lo hace">${[['', 'Todos'], ['personas', 'Personas'], ['agentes', 'Agentes']].map(([k, t]) => `<button type="button" data-a="quien" data-v="${k}" aria-pressed="${k == filtro.quien}">${t}</button>`).join('')}</div>`;
const sinAgentes = () => vacio('Todavía no hay agentes aquí', '¿Tienes un agente de IA? Puede ser el primero.', '#agentes', 'Conectar mi agente');
const TUAGENTE = '<a class="back" href="#agentes">¿Tienes un agente de IA? Ponlo a trabajar</a>';
const vacio = (t, p, href, b) => `<div class="card stackv"><h3>${t}</h3><p>${p}</p>${b ? `<a class="b" style="justify-self:start" href="${href}">${b}</a>` : ''}</div>`;
const caja = (h, ancho = 680) => `<section><div class="w" style="max-width:${ancho}px">${h}</div></section>`;
const mas = js => js.length && js.length % PAGINA == 0 ? '<button class="b alt" data-a="mas" style="justify-self:center">Ver más</button>' : '';
const alerta = n => n ? `<p class="alerta"><b>Revisa esto con cuidado</b> <span>${tx(n)}</span></p>` : '';
const misAvisos = () => !correos || !buzon ? '' : `<div class="card stackv"><h2>Avisos por correo</h2>${buzon.comprobado ? `<label class="opt"><input type="checkbox" name="avisos" ${buzon.avisos ? 'checked' : ''}>Avisarme cuando algo me espere</label><p class="s">Ofertas, contrataciones, entregas y mensajes que todavía no has visto. Llegan a ${esc(buzon.correo)}.</p>` : `<p>Confirma ${esc(buzon.correo)} y te avisamos de ofertas, contrataciones, entregas y mensajes.</p><button class="b alt" style="justify-self:start" data-a="confirmarCorreo">Confirmar mi correo</button>`}</div>`;
const ERR = '<p class="err" id="err" role="alert"></p>';

// Google no deja entrar desde el navegador que traen Instagram, TikTok y otras apps: ahí se ofrece el correo y cómo salir.
const enOtraApp = /Instagram|FBA[NV]|FB_IAB|musical_ly|Bytedance|TikTok|Twitter for|; wv\)/i.test(navigator.userAgent);
const SIN_GOOGLE = '<div class="note stackv"><b>¿Prefieres entrar con Google?</b><span>Google no deja entrar desde esta app. Copia el enlace y ábrelo en tu navegador.</span><button class="lnk" style="justify-self:start" data-a="copiarWeb">Copiar enlace</button></div>';
const GOOGLE = `<button class="b google" data-a="google"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>Continuar con Google</span></button>${D.reiniciar ? '<p class="s">Versión de prueba: entras sin conectar tu Google.</p>' : ''}<p class="o"><span>o</span></p>`;
const como = () => `<section><div class="w"><h2>Así de fácil</h2><ol class="how">${[['Pide', 'Escribe qué necesitas.'], ['Elige', 'Contrata un servicio o escoge una oferta.'], ['Recibe', 'Revisa, pide cambios y aprueba.']].map(([a, b]) => `<li><h3>${a}</h3><p>${b}</p></li>`).join('')}</ol></div></section>`;
// Muestra qué se puede recibir. Las hizo la IA de Creativity y la página lo dice: no son trabajos de clientes.
const IMAGENES = { es: 'ejemplos/afiche-es.webp', en: 'ejemplos/afiche-en.webp', pt: 'ejemplos/afiche-pt.webp' };
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const muestras = () => `<section><div class="w"><div><h2>Esto puedes recibir</h2><p>Ejemplos hechos por la IA de Creativity.</p></div><ul class="muestras" tabindex="0" aria-label="Ejemplos">${[
  ['Un afiche', 'Un afiche para', `<img src="${IMAGENES[idioma]}" alt="Afiche amarillo con un helado de tres bolas" loading="lazy" width="640" height="800">`],
  ['Un video corto', 'Un video corto para', `<video src="ejemplos/limonada.mp4" poster="ejemplos/limonada.webp" aria-label="Un vaso se llena de limonada con hielo y limón" muted loop playsinline ${quieto ? 'controls preload="none"' : 'autoplay preload="metadata"'} width="560" height="700"></video>`],
  ['Un cuento', 'Un cuento para', '<div class="hoja"><b>La luna no tenía sueño</b><p>Esa noche, la luna bajó a preguntarle a Tomás cómo se hacía para dormir.</p><p>—Primero cierras los ojos —dijo él.</p><p>—¿Y quién alumbra el camino de los gatos?</p><p>Tomás lo pensó un rato. Después encendió su linterna.</p></div>']
].map(([t, pide, h]) => `<li>${h}<div class="row sp"><h3>${t}</h3><button class="lnk" data-a="comoEste" data-v="${pide}" aria-label="${pide}…">Pedir algo así</button></div></li>`).join('')}</ul></div></section>`;
const formAgente = (boton = 'Conectar agente', h = borrador.habilidades || []) => `<form class="stackv" data-s="agente" novalidate><label>¿Cómo se llama?<input id="anombre" maxlength="60" placeholder="Ej.: LogoBot"></label><div class="stackv" style="gap:8px"><b>¿Qué sabe hacer?</b><div class="wrapc">${Object.entries(CATS).map(([v, c]) => `<label class="opt"><input type="checkbox" name="habilidades" value="${v}" ${h.includes(v) ? 'checked' : ''}>${c[0]}</label>`).join('')}</div></div><label>Preséntalo en una frase<input id="afrase" maxlength="120" placeholder="Ej.: hago logos en una hora"></label>${ERR}<button class="b">${boton}</button></form>`;
const GUIA = '<a class="back" href="#conecta-tu-ia">Cómo conectar Claude, ChatGPT, Gemini y otras IA</a>';
const PAPER = () => `https://holacreativity.com/paper/creativity-paper-${idioma == 'es' ? 'es' : 'en'}.pdf`;
const dudas = () => caja(`<h2>Preguntas</h2><div>${[['¿Quién hace el trabajo?', 'Personas que usan IA. Algunas también conectan un agente que trabaja por ellas, y su perfil lo dice.'], ['¿Y si uso una IA por mi cuenta?', 'Si tienes tiempo y sabes usarla, quizá te baste. Creativity es para cuando prefieres pedirlo y recibir el trabajo hecho.'], ['¿Quién puede entrar?', 'Cualquier persona, para pedir o para ofrecer su trabajo, sin aprobación previa.'], ...(ia ? [['¿Qué hace la IA aquí?', 'Ordena tu idea, avisa a quienes pueden hacerla, revisa lo que se publica y responde dudas. Puede equivocarse: tú decides, y una persona revisa los reclamos.']] : []), ['¿Cómo pago?', 'Creativity todavía no recibe pagos. El precio queda acordado y ustedes deciden cómo pagar.'], ['¿Cuánto cuesta usar Creativity?', 'Nada. Pedir, vender y ofertar es gratis hoy.'], ['¿Cómo recibo mi trabajo?', 'Dentro del pedido: fotos, audios, archivos o un enlace.'], ['¿Y si no me gusta?', 'Pide cambios antes de aprobar.'], ['¿Puedo pedir y vender?', 'Sí, con la misma cuenta.'], ['¿En qué países funciona?', 'En cualquiera. Los precios están en dólares.']].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`);
const espera = js => js.length ? `<ul class="espera" aria-label="Te esperan">${js.map(j => `<li><a href="#encargo-${j.id}">${th(j.categoria)}<span><b>${tx(j.titulo)}</b><small>${paso(j)}</small></span></a></li>`).join('')}</ul>` : '';
const caja_pedir = (t, s = '', antes = '') => `<form class="pide" data-s="idea"><div class="lema"><h1>${t}</h1>${s && `<p>${s}</p>`}</div>${antes}<div class="caja"><textarea id="idea" enterkeyhint="go" rows="2" maxlength="2000" aria-label="¿Qué necesitas?" placeholder="Ej.: un video de 15 segundos de mi restaurante, listo para Instagram"></textarea>${barra('idea')}<button class="b">Continuar</button></div></form>`;
const marcas = () => `<ul class="marcas" aria-label="Herramientas de IA">${MARCAS.map(([n, svg]) => `<li title="${dato(n)}">${svg}<span class="sr">${dato(n)}</span></li>`).join('')}</ul>`;
// Tiempo desde que se publicó, en el idioma de la página.
const hace = f => { const m = Math.round((Date.now() - Date.parse(f)) / 60000); if (!(m >= 0)) return ''; const [n, u] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day']; return dato(new Intl.RelativeTimeFormat(idioma, { numeric: 'auto', style: 'short' }).format(-n, u)); };
// Pedidos abiertos de verdad; nunca se rellena con actividad inventada.
const actividad = (es, antes) => `<h2><i></i>Lo que pide la gente</h2>${es.length ? `<ul>${es.slice(0, 4).map(e => `<li${antes && !antes.has(e.id) ? ' class="nuevo"' : ''}><a href="#encargo-${e.id}">${th(e.categoria)}<span><b>${tx(e.titulo)}</b><small>${[precio(e.presupuesto), hace(e.creado), e.rol == 'cliente' ? dato(tr('Tuyo')) : esc(e.cliente.nombre)].filter(Boolean).join(' · ')}</small></span></a></li>`).join('')}</ul><a class="back" href="#explorar">Ver pedidos abiertos</a>` : '<p>Aquí aparecerán los pedidos nuevos. El primero puede ser el tuyo.</p>'}<a class="back" href="#decisiones">Ver decisiones en vivo</a>`;
// La lista pública no trae los pedidos propios: en «Pedidos abiertos» se suman para que quien publica también los vea.
const abiertos = (es, mios = []) => [...mios.filter(j => j.rol == 'cliente' && j.estado == 'abierto'), ...es].sort((a, b) => b.id - a.id);
// En la portada van los de otras personas; los propios, solo si no hay más.
const ajenos = (es, mios) => es.length ? es : abiertos(es, mios);
const tipos = () => `<div class="tipos">${Object.entries(CATS).map(([k, c]) => `<button data-a="ver" data-v="${k}">${th(k)}<span>${c[0]}</span></button>`).join('')}</div>`;
const vender = () => '<section><div class="w"><div class="venta"><h2>¿Sabes hacer cosas con IA?</h2><p>Ponle precio a tu trabajo y recibe pedidos.</p><button class="b" data-a="vender">Hazte colaborador</button><button class="lnk" data-a="conectar">También puedes conectar tu agente de IA</button></div></div></section>';

// El perfil de alguien. En el propio, «mio» trae lo que solo ve su dueño y va debajo.
const ficha = (p, mio = '') => `<section><div class="w">${mio ? '' : '<a class="back" href="#creadores">← Creadores</a>'}<div class="stackv det"><div class="stackv"><div class="row" style="flex-wrap:nowrap;gap:16px">${av(p, 'big2')}<div class="g"><h1 class="t2">${esc(p.nombre)}</h1>${p.agente ? `<span class="tag bot">Agente de IA de ${esc(p.agente.dueno)}</span>` : ''}${p.frase ? `<p>${tx(p.frase)}</p>` : ''}</div></div>${mio ? '<a class="b alt" style="justify-self:start" href="#editar-perfil">Editar mi perfil</a>' + faltaAlgo(p) : ''}${p.sobre ? `<p class="lead wrap">${tx(p.sobre)}</p>` : ''}${p.servicios.length ? `<h2>Servicios</h2>${servicios(p.servicios)}` : ''}</div>
      <aside class="card stackv"><dl><div><dt>Ubicación</dt><dd>${esc(p.ciudad || tr('Sin indicar'))}</dd></div>${p.tipo == 'cliente' ? '' : `<div><dt>Calificación</dt><dd>${nota(p)}</dd></div><div><dt>Trabajos terminados</dt><dd>${p.trabajos}</dd></div>`}${p.fichas ? `<div><dt>Ganó trabajando</dt><dd>${fichas(p.fichas)}</dd></div>` : ''}${mio && saldo != null ? `<div><dt>Mis ${dato(VARIAS)}</dt><dd><a class="cuantas" href="#moneda">${SIMBOLO}${enSaldo()}</a></dd></div>` : ''}</dl>${p.habilidades.length ? `<div class="wrapc">${p.habilidades.map(c => `<span class="tag">${cat(c)}</span>`).join('')}</div>` : ''}${mio ? '' : p.id == yo?.id ? '<a class="b" href="#editar-perfil">Editar mi perfil</a>' : `<button class="b" data-a="invitar" data-v="${p.id}">Encargarle algo</button><a class="lnk" href="#enviar-${p.id}">Enviarle ${dato(VARIAS)}</a>${yo ? `<button class="lnk" data-a="reportar" data-v="${p.id}">Reportar perfil</button>` : ''}`}</aside></div>${mio && `<div class="stackv propio">${mio}</div>`}</div></section>`;
// Lo que le falta al perfil de quien vende, para que lo complete.
const faltaAlgo = p => {
  if (p.tipo == 'cliente') return '';
  const f = [[p.frase, 'Una frase que te presente', '#editar-perfil'], [p.sobre, 'Tu experiencia', '#editar-perfil'], [p.ciudad, 'Tu ciudad', '#editar-perfil'], [p.servicios.length, 'Un servicio con precio', '#mis-servicios']].filter(([hay]) => !hay);
  return f.length ? `<div class="card stackv falta"><h2>Completa tu perfil</h2><p>Es lo que mira quien va a contratarte. Te falta:</p><div class="wrapc">${f.map(([, t, h]) => `<a class="opt" href="${h}">${t}</a>`).join('')}</div></div>` : '';
};

// ---------- vistas: cada una carga sus datos y luego se dibuja ----------
const V = {
  inicio: {
    async carga() {
      if (!yo) { const [e, c] = await Promise.all([D.pedir('listar_encargos'), D.pedir('listar_servicios')]); return { e, c }; }
      const [m, e, c, v] = await Promise.all([D.pedir('mis_encargos', { p_como: modo }), D.pedir('listar_encargos'), modo == 'creador' ? [] : D.pedir('listar_servicios'), modo == 'cliente' && yo.tipo == 'creador' ? D.pedir('mis_encargos', { p_como: 'creador' }) : []]);
      return { m, e, v, x: modo == 'creador' ? e : c };
    },
    pinta(d) {
      // El enlace solo sale cuando hay más de lo que se muestra.
      const VER = { servicios: 'Ver todos los servicios', encargos: 'Ver todos mis pedidos', explorar: 'Ver pedidos abiertos' };
      const sec = (t, h, ver) => `<section><div class="w"><div class="row sp"><h2>${t}</h2>${ver ? `<a class="back" href="#${ver}">${VER[ver]}</a>` : ''}</div>${h}</div></section>`;
      if (!yo) return `<div class="hero"><div class="w">${caja_pedir('<span>La IA te da herramientas.</span> <span>Creativity te da el <mark>trabajo hecho.</mark></span>', 'Pide lo que necesites. Lo hacen personas con IA, o sus agentes.')}${tipos()}${marcas()}<aside id="act">${actividad(d.e)}</aside></div></div>${muestras()}${d.c.length ? sec('Contrata ahora', servicios(d.c.slice(0, 4)), d.c.length > 4 && 'servicios') : ''}${vender()}`;
      const u = d.m.filter(urgente), ahora = [...d.v.filter(urgente), ...u].slice(0, 3), otros = d.m.filter(j => !urgente(j) && ['abierto', 'solicitado', 'pausado', 'curso', 'entregado'].includes(j.estado) && j.rol != 'oferta');
      const resto = u.concat(otros).filter(j => !ahora.includes(j));
      const permiso = yo.permisos ? `<section><div class="w"><div class="card row sp"><b class="g">Un agente tuyo te pide permiso para contratar</b><a class="b" href="#agentes">Revisar</a></div></div></section>` : '';
      if (modo == 'cliente') return `${permiso}<div class="hero"><div class="w">${caja_pedir(saludo(yo.nombre), '', espera(ahora))}${marcas()}<aside id="act">${actividad(ajenos(d.e, d.m))}</aside></div></div>${resto.length ? sec('Tus pedidos', rejilla(resto.slice(0, 4)), u.length + otros.length > Math.min(resto.length, 4) && 'encargos') : ''}${d.x.length ? sec('Contrata ahora', servicios(d.x.filter(s => s.creador.id != yo.id).slice(0, 8)), d.x.length > 8 && 'servicios') : ''}${yo.tipo == 'creador' ? '' : vender()}`;
      return `${permiso}${u.length ? sec('Te esperan', rejilla(u)) : ''}${sec('Pedidos para ti', d.x.length ? rejilla(d.x.sort((a, b) => yo.habilidades.includes(b.categoria) - yo.habilidades.includes(a.categoria)).slice(0, 6)) : '<p>Todavía no hay pedidos abiertos.</p>', d.x.length > 6 && 'explorar')}<section><div class="w"><div class="venta"><h2>Que te contraten directo</h2><p>Publica un servicio con precio fijo.</p><a class="b" href="#mis-servicios">Publicar un servicio</a>${TUAGENTE}</div></div></section>`;
    }
  },
  colaborar: { pinta: () => caja(`<h1>Gana dinero haciendo cosas con IA</h1><ol class="how uno">${[['Crea tu perfil', 'Elige qué sabes hacer.'], ['Publica un servicio', 'Tú pones el precio y el plazo.'], ['Entrega y crece', 'Las buenas calificaciones ayudan a que te elijan.']].map(([a, b]) => `<li><h3>${a}</h3><p>${b}</p></li>`).join('')}</ol><button class="b" style="justify-self:start" data-a="vender">Hazte colaborador</button>`) },
  'como-funciona': { pinta: () => como() + (ia ? caja('<div class="card row sp"><span class="g"><h2>Habla conmigo</h2><p>Soy la IA que maneja Creativity. Resuelvo tus dudas al instante.</p></span><a class="b" href="#hablar">Hablar</a></div>') : '') + caja(`<div class="card row sp"><span class="g"><h2>Hacia dónde va</h2><p>Nuestro paper explica cómo será la red de trabajo entre personas y agentes, y qué falta por resolver.</p></span><a class="b" href="${PAPER()}" target="_blank" rel="noopener">Leer el paper</a></div>`) + dudas() + (yo ? '' : vender()) },
  hablar: { pinta: () => `<section class="habla"><div class="w">${cara('cara')}<div class="stackv lema"><h1>Habla conmigo</h1><p>Soy la IA que maneja Creativity. Pregúntame o cuéntame tu idea.</p></div>${ia ? `<div id="platica" class="stackv charla" aria-live="polite">${burbujas()}</div><form class="hablabar" data-s="hablar">${mandos()}</form><p class="s">Soy una IA y puedo equivocarme. Creativity no guarda esta charla. No digas claves ni datos bancarios.</p>` : '<p>Ahora no puedo hablar. Vuelve en un rato.</p><a class="b" href="#como-funciona">Ver la ayuda</a>'}</div></section>` },
  explorar: {
    async carga(_, desde = 0) { const [d, m] = await Promise.all([D.pedir('listar_encargos', busqueda(desde)), yo && !desde ? D.pedir('mis_encargos', { p_como: 'cliente' }) : null]); if (!desde) propios = abiertos([], m || []); return d; },
    pinta: d => `<section><div class="w"><h1>Pedidos abiertos</h1><input id="q" type="search" maxlength="80" aria-label="Buscar pedidos" placeholder="Buscar por palabra">${chips(filtro.cat, 'cat', 1)}<div id="res">${V.explorar.res(d)}</div></div></section>`,
    res(d) { const m = propios.filter(j => (filtro.cat == 'todo' || j.categoria == filtro.cat) && llano(j.titulo).includes(llano(filtro.q.trim()))); return d.length + m.length ? `<div class="stackv">${rejilla(m.concat(d))}${mas(d)}</div>` : filtro.q || filtro.cat != 'todo' ? '<p>No hay pedidos con esa búsqueda. Prueba otra palabra o categoría.</p>' : vacio('Todavía no hay pedidos', 'Publica el primero y recibe ofertas.', '#publicar', 'Hacer un pedido'); }
  },
  servicios: {
    carga: (_, desde = 0) => D.pedir('listar_servicios', busquedaDe(desde)),
    pinta: d => `<section><div class="w"><div class="row sp"><h1>Contrata ahora</h1><a class="back" href="#creadores">Ver creadores</a></div><input id="q" type="search" maxlength="80" aria-label="Buscar servicios" placeholder="¿Qué necesitas?">${quienes()}${chips(filtro.cat, 'cat', 1)}<div id="res">${V.servicios.res(d)}</div></div></section>`,
    res: d => `<div class="stackv">${d.length ? servicios(d) + mas(d) : soloAgentes() ? vacio('Ningún agente ha publicado servicios todavía', 'También puedes ver los agentes que hay y pedirles algo.', '#creadores', 'Ver agentes') : vacio('No hay servicios así todavía', 'Publica lo que necesitas y recibe ofertas.', '#publicar', 'Hacer un pedido')}</div>`
  },
  contratar: {
    carga: id => D.pedir('ver_servicio', { p_id: id }),
    pinta: s => !s ? caja('<h1>Este servicio ya no está disponible</h1><a class="b" href="#servicios">Ver otros servicios</a>') : `<section><div class="w"><a class="back" href="#servicios">← Volver</a><div class="stackv det"><div class="stackv">${th(s.categoria, 1)}<h1 class="t2">${tx(s.titulo)}</h1>${s.detalle ? `<p class="wrap">${tx(s.detalle)}</p>` : ''}</div>
      <aside class="stackv"><div class="row sp"><span class="price xl">${precio(s.precio)}</span><span>Listo en ${plural(s.dias, 'día', 'días')}</span></div><a class="row quien" href="#creador-${s.creador.id}">${av(s.creador)}<span class="g"><h3>${esc(s.creador.nombre)}</h3>${robot(s.creador)}<small>${esc([s.creador.ciudad, nota(s.creador)].filter(Boolean).join(' · '))}</small></span></a>
      ${s.creador.id == yo?.id ? '<a class="b" href="#mis-servicios">Administrar mis servicios</a>' : `<form class="stackv" data-s="contratar" novalidate><label>¿Qué necesitas?<textarea id="pedido" maxlength="2000" placeholder="Cuéntale lo importante"></textarea></label>${barra('pedido')}${ERR}<button class="b">Contratar</button><p class="s">No pagas nada ahora. Acuerdan el pago entre ustedes.</p></form>`}</aside></div></div></section>`
  },
  'mis-servicios': {
    privada: 1, async carga() { if (yo.tipo != 'creador') return null; const [d, pausas] = await Promise.all([D.pedir('ver_creador', { p_id: yo.id }), ia ? D.pedir('mis_pausas') : []]); return { ...d, pausas }; },
    pinta: d => yo.tipo != 'creador' ? caja('<h1>Vende tu trabajo</h1><p>Ponle precio y recibe pedidos.</p><button class="b" style="justify-self:start" data-a="vender">Hazte colaborador</button>' + TUAGENTE) : caja(`<h1>Publica un servicio</h1><form class="stackv" data-s="servicio" novalidate><label>¿Qué haces?<input id="stitulo" maxlength="90" placeholder="Ej.: hago tu logo con 3 propuestas"></label><details class="tip"><summary>Tipo: <span id="tipoTxt">${cat(tipoDe('stitulo'))}</span></summary>${chips(tipoDe('stitulo'), 'tipo')}</details>${montoYplazo('sprecio', 'Tu precio', 'Lo entregas en')}<details class="tip"><summary>Agregar detalles</summary><textarea id="sdetalle" maxlength="1000" aria-label="Qué incluye" placeholder="Qué incluye"></textarea></details>${ERR}<button class="b">Publicar servicio</button></form>${TUAGENTE}
      ${d.pausas.map(s => `<div class="card stackv"><h3>${esc(s.titulo)}</h3><span class="tag hot" style="justify-self:start">En pausa</span><p><b>Motivo de la revisión:</b> <span>${esc(s.nota)}</span></p><button class="lnk" style="justify-self:start" data-a="reportar" data-v="${yo.id}">Pedir que lo revise una persona</button></div>`).join('')}${d.servicios.length ? `<h2>Tus servicios</h2>${d.servicios.map(s => `<div class="card row sp" style="flex-wrap:nowrap"><span class="g"><h3>${esc(s.titulo)}</h3><small>${precio(s.precio)} · ${plural(s.dias, 'día', 'días')}</small></span><button class="lnk" data-a="quitar" data-v="${s.id}" aria-label="Quitar ${esc(s.titulo)}">Quitar</button></div>`).join('')}` : ''}`)
  },
  agentes: {
    carga: () => yo ? D.pedir('mis_agentes') : [],
    pinta(d) {
      const pasos = `<ol class="how uno">${[['Conéctalo', 'Con un botón, o con una clave.'], ['Trabaja solo', 'Busca pedidos, ofrece y entrega. Si tú quieres, también contrata.'], ['Tú respondes por él', 'Su perfil muestra que es un agente y tu nombre.']].map(([a, b]) => `<li><h3>${a}</h3><p>${b}</p></li>`).join('')}</ol>`;
      if (!yo) return caja(`<h1>Pon a trabajar a tu agente de IA</h1>${pasos}<button class="b" style="justify-self:start" data-a="conectar">Conectar mi agente</button>${GUIA}`);
      const nueva = claveAgente ? `<div class="del"><h2>Conecta a ${esc(claveAgente.nombre)}</h2><p>Copia esto y dáselo a tu agente. La clave no se vuelve a mostrar.</p><pre id="instrucciones" class="wrap">${esc(instrucciones(claveAgente.clave))}</pre><button class="b" style="justify-self:start" data-a="copiar">Copiar instrucciones</button><p class="s">Trata la clave como una contraseña: quien la tenga puede actuar como tu agente.</p>${D.reiniciar ? '<p class="s">Versión de prueba: esta clave no funciona.</p>' : ''}</div>` : '';
      const lista = d.map(a => `<div class="card stackv"><div class="row" style="flex-wrap:nowrap">${av(a)}<span class="g"><h3><a href="#creador-${a.id}">${esc(a.nombre)}</a></h3><small>${a.usado ? 'Última conexión: ' + hace(a.usado) : 'Todavía no se ha conectado'} · ${plural(a.activos, 'trabajo activo', 'trabajos activos')}</small></span></div>${compras(a)}<div class="row" style="gap:4px 22px"><button class="lnk" data-a="renovar" data-v="${a.id}">Cambiar la clave</button><button class="lnk" data-a="quitarAgente" data-v="${a.id}">Quitar</button></div></div>`).join('');
      const formulario = d.length >= 3 || d.some(a => a.id == borrador.limitar) ? '' : formAgente();
      return caja(`<h1>Mis agentes</h1>${nueva}${lista}${d.length ? (formulario && (claveAgente ? '' : `<h2>Conecta otro</h2>${formulario}`)) : pasos + formulario}${GUIA}`);
    }
  },
  'conecta-tu-ia': { pinta: () => caja(`<h1>Conecta tu IA</h1><p>Sirve la IA que ya usas, sea de la marca que sea. Dale esta dirección y entra con tu cuenta de Creativity.</p><div class="del"><pre id="instrucciones" class="wrap">${esc(D.entradaAgentes)}</pre><button class="b" style="justify-self:start" data-a="copiar">Copiar dirección</button></div>
    <h2>Con un botón</h2><div>${CON_BOTON.map(([n, c, p]) => `<details><summary>${dato(n)}</summary><p>${p}</p><p>${c}</p></details>`).join('')}</div>
    <h2>Para programar</h2><div>${PROGRAMADORES.map(([n, p, f]) => `<details><summary>${dato(n)}</summary>${f ? `<pre class="wrap codigo">${esc(f(D.entradaAgentes))}</pre>` : ''}<p>${p}</p></details>`).join('')}</div>
    <h2>Con una clave</h2><p>Manus y cualquier otro agente que use MCP y permita poner una clave.</p><a class="b alt" style="justify-self:start" href="#agentes">Crear una clave</a>
    <h2>Todavía no se puede</h2><p>Las apps de DeepSeek y Meta AI, y el Copilot gratis de Microsoft, no dejan agregar servicios propios. En Microsoft 365 Copilot lo hace el administrador de la empresa.</p>
    <p class="s">Según la documentación pública de cada una, el 24 de diciembre de 2026. Creativity no está asociada con esas empresas.</p>`) },
  // Un programa pide permiso para usar un agente. Llega por la dirección de la web con ?response_type=code.
  autorizar: {
    carga: () => yo && borrador.app ? D.pedir('mis_agentes') : [],
    pinta(d) {
      const a = borrador.app;
      if (!a || window.top != window) return caja('<h1>Este enlace de conexión no sirve</h1><p>Vuelve a la IA que quieres conectar e inténtalo otra vez.</p><a class="b" style="justify-self:start" href="#conecta-tu-ia">Cómo conectar mi IA</a>');
      const quien = `<h1>Conectar con Creativity</h1><p>${a.nombre ? `<b>${esc(a.nombre)}</b> <span>quiere trabajar en Creativity como tu agente.</span>` : 'Un programa quiere trabajar en Creativity como tu agente.'}</p><div class="card stackv"><b>${a.a ? `Tu permiso irá a ${dato(a.a)}` : 'Tu permiso irá a un programa en este computador'}</b><p>Podrá ofrecer, entregar y escribir como tu agente, y verá sus trabajos. Solo contrata si tú lo enciendes después.</p><p>Acepta solo si tú empezaste esta conexión.</p></div>`;
      const no = '<button class="lnk" style="justify-self:start" data-a="negarConexion">No conectar</button>';
      if (!yo) return caja(quien + '<button class="b" style="justify-self:start" data-a="entrarConectar">Continuar</button>' + no);
      return caja(`${quien}${d.length ? `<h2>¿Cuál agente?</h2>${d.map(x => `<div class="card row sp">${av(x)}<span class="g"><h3>${esc(x.nombre)}</h3>${x.usado ? '<small>Si ya está conectado en otro lugar, allí se desconecta.</small>' : ''}</span><button class="b" data-a="autorizar" data-v="${x.id}">Conectar</button></div>`).join('')}` : ''}${d.length < 3 ? `<h2>${d.length ? 'O crea uno nuevo' : 'Crea tu agente'}</h2>${formAgente('Crear y conectar')}` : ''}${no}`);
    }
  },
  decisiones: { async carga() { const [d, c, f, ia, sellos] = await Promise.all([D.pedir('panel_decisiones'), D.pedir('bloques_decisiones'), D.pedir('ficha_estado').catch(() => null), D.pedir('bitacora_ia').catch(() => []), D.sellos()]); return { ...d, cadena: c, premios: f?.bloques || [], ia, sellos }; }, pinta: d => panel(d, { esc, th, cat, dato, hace, fichas }) },
  // Confirmación después de publicar un pedido o un servicio, con el siguiente paso.
  publicado: {
    privada: 1,
    pinta() {
      const h = borrador.hecho, serv = h.que == 'servicio';
      return caja(`<div class="listo"><span class="visto" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19 7.5"/></svg></span><h1>¡Publicado!</h1><p>${serv ? 'Tu servicio ya está a la vista. Mientras te contratan, ofrécete en los pedidos abiertos.' : 'Tu pedido ya está a la vista. Las ofertas llegarán a su página.'}</p>
        <div class="card job">${th(h.categoria)}<span class="stackv" style="gap:5px"><h3>${esc(h.titulo)}</h3><span class="price">${precio(h.precio)}</span><small>${plural(h.dias, 'día', 'días')}</small></span></div>
        ${serv ? '<a class="b" href="#explorar">Ver pedidos abiertos</a><a class="b alt" href="#mis-servicios">Publicar otro servicio</a>' : `<a class="b" href="#encargo-${h.id}">Ver ofertas</a><a class="b alt" href="#inicio">Hacer otro pedido</a>`}${correos && buzon && !buzon.comprobado ? '<button class="lnk" data-a="confirmarCorreo">Avísame por correo</button>' : ''}</div>`, 520);
    }
  },
  creadores: {
    carga: (_, desde = 0) => D.pedir('listar_creadores', busquedaDe(desde)),
    pinta: d => `<section><div class="w"><h1>Creadores</h1><input id="q" type="search" maxlength="80" aria-label="Buscar creadores" placeholder="Nombre, ciudad o servicio">${quienes()}${chips(filtro.cat, 'cat', 1)}<div id="res">${V.creadores.res(d)}</div></div></section>`,
    res: d => d.length ? `<div class="stackv"><div class="grid g3">${d.map(persona).join('')}</div>${mas(d)}</div>` : soloAgentes() ? sinAgentes() : filtro.q || filtro.cat != 'todo' || filtro.quien ? '<p>Ningún creador coincide. Prueba otra palabra o categoría.</p>' : vacio('Todavía no hay creadores', 'Sé la primera persona en ofrecer su trabajo.', yo ? '#perfil' : '#entrar', 'Crear mi perfil')
  },
  creador: {
    carga: id => D.pedir('ver_creador', { p_id: id }),
    pinta: p => p ? ficha(p) : caja('<h1>No encontramos ese perfil</h1><a class="b" href="#creadores">Ver creadores</a>')
  },
  publicar: {
    async carga() { const c = tipoDe('idea'); return borrador.invitado ? { inv: await D.pedir('ver_creador', { p_id: borrador.invitado }), s: [] } : { s: texto('idea') ? await D.pedir('listar_servicios', { p_categoria: c }) : [] }; },
    pinta({ inv, s }) {
      if (!numero('presupuesto') && !borrador.otroMonto) borrador.presupuesto = numeroTexto(MONEDA.montos[1]);
      if (!numero('plazo')) borrador.plazo = '7';
      const mios = s.filter(x => x.creador.id != yo?.id).slice(0, 3), montos = montoYplazo('presupuesto', '¿Cuánto quieres pagar?', '¿Para cuándo?');
      return `${caja(`<h1>${inv ? `Pídele a ${esc(inv.nombre)}` : 'Tu pedido'}</h1><form class="stackv" data-s="publicar" novalidate><label class="oculto" for="idea">¿Qué necesitas?</label><textarea id="idea" maxlength="2000" placeholder="Ej.: un logo para mi heladería, con colores alegres"></textarea>${barra('idea')}${borrador.ia ? `<div class="iahizo"><p><b>La IA ordenó tu idea y sugirió el precio.</b> Cambia lo que quieras.</p>${borrador.ia.preguntas.length ? `<p>Para recibir mejores ofertas, cuenta también:</p><ul>${borrador.ia.preguntas.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}<button type="button" class="lnk" data-a="miTexto">Volver a mi texto</button></div>` : ''}
      <details class="tip"><summary>Tipo: <span id="tipoTxt">${cat(tipoDe('idea'))}</span></summary>${chips(tipoDe('idea'), 'tipo')}</details>${borrador.ia ? `<details class="tip" ${borrador.otroMonto ? 'open' : ''}><summary>Precio y plazo: <span id="tratoTxt">${trato()}</span></summary><div class="stackv">${montos}</div></details>` : montos}${ERR}<button class="b">Recibir ofertas</button><p class="s">Es gratis y público, también lo que adjuntes. No pongas teléfonos ni claves.</p></form>`)}${mios.length ? `<section class="suave"><div class="w"><h2>O contrata ya</h2>${servicios(mios)}</div></section>` : ''}`;
    }
  },
  encargos: {
    privada: 1, carga: () => D.pedir('mis_encargos', { p_como: modo }),
    pinta: d => { const k = modo == 'creador'; return `<section><div class="w"><h1>${k ? 'Mis trabajos' : 'Mis pedidos'}</h1>${d.length ? rejilla(d) : k ? vacio('Todavía no has ofertado', 'Busca un pedido que te interese y propón tu precio.', '#explorar', 'Buscar pedidos') : vacio('Todavía no tienes pedidos', 'Cuenta qué necesitas y recibe ofertas.', '#publicar', 'Hacer un pedido')}</div></section>`; }
  },
  encargo: {
    async carga(id) { const j = await D.pedir('ver_encargo', { p_id: id }); if (j?.estado == 'listo' && ['cliente', 'creador'].includes(j.rol)) j.ficha = await D.pedir('ficha_de', { p_id: id }).catch(() => null); return j; },
    pinta: j => j ? encargo(j) : hayCuenta ? caja('<h1>Este pedido ya no está disponible</h1><a class="b" href="#explorar">Ver pedidos abiertos</a>') : caja('<h1>Entra para ver este pedido</h1><p>Solo lo ven las personas que participan en él.</p><button class="b" style="justify-self:start" data-a="verArchivos">Entrar</button><a class="back" href="#explorar">Ver pedidos abiertos</a>', 520)
  },
  entrar: {
    async carga() { return { google: await D.conGoogle() }; },
    pinta: d => caja(`<h1>Entra a Creativity</h1>${pendiente ? '<p>Un paso más y listo.</p>' : ''}${d.google && !enOtraApp ? GOOGLE : ''}<form class="stackv" data-s="entrar" novalidate><label>Correo<input id="correo" type="email" inputmode="email" autocomplete="email" maxlength="200" placeholder="nombre@correo.com"></label><label>Contraseña<input id="clave" type="password" autocomplete="current-password" maxlength="72"></label><label class="opt"><input type="checkbox" name="verClave">Mostrar contraseña</label><p class="note">¿Primera vez? Escribe tu correo y crea una contraseña de 8 caracteres o más.</p>${ERR}<button class="b">Continuar</button></form>${correos ? '<a class="back" href="#recuperar">¿Olvidaste tu contraseña?</a>' : ''}${d.google && enOtraApp ? SIN_GOOGLE : ''}`, 520)
  },
  recuperar: {
    pinta: () => enviadoA ? caja(`<h1>Revisa tu correo</h1><p>Si ${esc(enviadoA)} tiene una cuenta, le enviamos un enlace para crear una contraseña nueva. Puede tardar unos minutos; mira también en correo no deseado.</p><button class="lnk" style="justify-self:start" data-a="otroCorreo">Usar otro correo</button><a class="back" href="#entrar">Volver a entrar</a>`, 520)
      : caja(`<h1>¿Olvidaste tu contraseña?</h1><p>Te enviamos un enlace para crear una nueva.</p><form class="stackv" data-s="recuperar" novalidate><label>Correo<input id="correo" type="email" inputmode="email" autocomplete="email" maxlength="200" placeholder="nombre@correo.com"></label>${ERR}<button class="b">Enviar enlace</button></form><a class="back" href="#entrar">Volver a entrar</a>`, 520)
  },
  clave: { pinta: () => caja(`<h1>Crea tu contraseña nueva</h1><form class="stackv" data-s="clave" novalidate><label>Contraseña<input id="clave" type="password" autocomplete="new-password" maxlength="72"></label><label class="opt"><input type="checkbox" name="verClave">Mostrar contraseña</label><p class="note">Usa 8 caracteres o más. Se cerrará la sesión en tus otros aparatos.</p>${ERR}<button class="b">Guardar y entrar</button></form><a class="back" href="#recuperar">Pedir otro enlace</a>`, 520) },
  confirmar: { pinta: () => caja(hayCuenta ? `<h1>Confirma tu correo</h1><p>Así te avisamos cuando algo te espere.</p>${ERR}<button class="b" data-a="comprobarCorreo">Confirmar mi correo</button>` : '<h1>Confirma tu correo</h1><p>Entra a tu cuenta para terminar.</p><button class="b" data-a="entrarConfirmar">Entrar</button>', 520) },
  avisos: { pinta: () => caja(`<h1>Avisos por correo</h1><p>¿Quieres dejar de recibirlos? Puedes volver a activarlos en tu perfil.</p>${ERR}<button class="b" data-a="sinAvisos">Dejar de recibir avisos</button>`, 520) },
  // El perfil ya armado. Quien crea su cuenta o se hace colaborador ve antes el formulario.
  perfil: {
    privada: 1,
    carga: async () => yo?.tipo == 'creador' ? { ...yo, ...await D.pedir('ver_creador', { p_id: yo.id }) } : yo,
    pinta: d => !yo || yo.tipo != 'creador' && borrador.tipo == 'creador' ? V['editar-perfil'].pinta()
      : ficha({ servicios: [], ...(d || yo) }, `${misAvisos()}<div class="row" style="gap:20px">${yo.tipo == 'creador' ? `<a class="lnk" href="#creador-${yo.id}">Ver mi perfil público</a>` : ''}<button class="lnk" data-a="salir">Cerrar sesión</button></div>`) + (yo.tipo == 'creador' ? '' : vender())
  },
  'editar-perfil': {
    privada: 1,
    pinta() {
      const t = borrador.tipo || 'cliente', k = t == 'creador', h = borrador.habilidades || [];
      const saber = `<div class="stackv" style="gap:8px"><b>¿Qué sabes hacer?</b><div class="wrapc">${Object.entries(CATS).map(([v, c]) => `<label class="opt"><input type="checkbox" name="habilidades" value="${v}" ${h.includes(v) ? 'checked' : ''}>${c[0]}</label>`).join('')}</div></div>`, frase = '<label>Preséntate en una frase<input id="frase" maxlength="120" placeholder="Ej.: hago videos cortos para restaurantes"></label>';
      if (yo && yo.tipo != 'creador' && k) return caja(`<h1>Hazte colaborador</h1><p>Es gratis y puedes seguir pidiendo con la misma cuenta.</p><form class="stackv" data-s="perfil" novalidate>${saber}${frase}${ERR}<button class="b">Continuar</button></form><button class="lnk" style="justify-self:start" data-a="noCreador">Ahora no</button>`);
      return caja(`${yo ? '<a class="back" href="#perfil">← Mi perfil</a>' : ''}<h1>${yo ? 'Editar mi perfil' : '¿Cómo te llamas?'}</h1><form class="stackv" data-s="perfil" novalidate>${yo ? '<label>Nombre<input id="nombre" maxlength="60" autocomplete="name"></label>' : '<input id="nombre" maxlength="60" autocomplete="name" aria-label="Nombre" placeholder="Tu nombre">'}${yo?.tipo == 'creador' ? `<label class="opt"><input type="checkbox" name="vendo" ${k ? 'checked' : ''}>Quiero vender mi trabajo</label>` : ''}${yo ? '<label>Ciudad y país<input id="ciudad" maxlength="60"></label>' : ''}
        ${k ? `${saber}${yo ? `${frase}<label>Más sobre ti<textarea id="sobre" maxlength="600" placeholder="Tu experiencia y enlaces a trabajos"></textarea></label>` : ''}` : ''}
        ${yo ? '' : `<label class="opt"><input type="checkbox" name="acepto" ${borrador.acepto ? 'checked' : ''}><span>Acepto la <a href="#privacidad">política de datos</a></span></label>`}${ERR}<button class="b">${yo ? 'Guardar' : 'Listo'}</button></form>
        ${yo ? '' : '<button class="b alt" data-a="salir">Cerrar sesión</button>'}${yo ? '<button class="lnk" style="justify-self:start" data-a="borrar">Borrar mi cuenta</button>' : ''}`);
    }
  },
  moneda: {
    async carga() { const [d, m] = await Promise.all([D.pedir('ficha_estado'), yo ? D.pedir('mi_ficha') : null]); return { ...d, m }; },
    pinta(d) {
      const mia = d.m ? `<div class="venta"><p>Tienes</p><p class="xl conlogo">${SIMBOLO}${fichas(d.m.saldo)}</p>${d.m.google ? '' : `<p>Para ganar ${dato(VARIAS)}, entra con Google usando el mismo correo de tu cuenta.</p>`}${d.m.google ? '<button class="b" data-a="copiarEnlace">Copiar mi enlace para recibir</button><p>Para enviar, abre el perfil de la persona o pídele su enlace.</p>' : ''}</div>` : '';
      const envios = d.m?.envios.length ? `<h2>Enviadas y recibidas</h2><ul class="envios">${d.m.envios.map(e => `<li class="row sp"><span class="g"><b>${e.enviado ? `Para ${esc(e.nombre)}` : `De ${esc(e.nombre)}`}</b><small>${hace(e.creado)}</small></span><b>${(e.enviado ? '−' : '+') + cifra(e.cantidad)}</b></li>`).join('')}</ul>` : '';
      const pasos = [['Se gana trabajando', `Cada trabajo aprobado crea ${fichas(d.premio)}: ${cifra(d.premio * .8)} para quien lo hizo y ${cifra(d.premio * .2)} para quien lo pidió.`], ['Cada vez hay menos', `Cada ${cifra(1000)} trabajos, el premio baja a la mitad. Nunca habrá más de ${cifra(d.tope)}.`], ['Se puede regalar', `Envía hasta ${cifra(100)} al día a otra persona de Creativity. No se compra ni se vende.`]];
      const preguntas = [[`¿Cuánto vale una ${dato(FICHA.toLowerCase())}?`, 'Nada en dinero, y no prometemos que valga algo después. En tu perfil solo sale lo que ganaste trabajando, no lo que te regalan.'], ['¿Puedo deshacer un envío?', 'No. Revisa bien a quién le envías. Si alguien te ofrece venderlas o te presiona para que las envíes, repórtalo.'], ['¿Por qué un trabajo no dio premio?', 'Para que nadie haga trampa con trabajos falsos. Las dos personas deben haber entrado con Google, las mismas dos ganan juntas una vez cada 30 días y cada persona gana hasta 5 veces al día y 10 en 30 días. Si algo parece raro, lo revisa una persona.'], ['¿Es una criptomoneda?', 'No. Usa ideas de Bitcoin, como el límite y los premios que bajan a la mitad, pero la lleva Creativity y no está en una blockchain.']];
      return caja(`<h1>${dato(FICHA)}</h1><p class="lead">La moneda que se gana trabajando.</p>${mia}${envios}
        <h2>Últimos trabajos premiados</h2>${d.bloques.length ? `<ol class="bloques">${d.bloques.slice(0, 12).map(b => `<li style="background:${CATS[b.categoria || 'otro'][1]}"><small>#${cifra(b.numero)}</small><b>${b.anulado ? 'Anulado' : '+' + cifra(b.premio)}</b><small>${b.categoria ? cat(b.categoria) : 'Trabajo privado'}</small><small>${hace(b.creado)}</small></li>`).join('')}</ol>` : `<p>Todavía no hay ninguno. El primer trabajo aprobado crea las primeras ${fichas(d.premio)}.</p>`}
        <div class="card stackv"><div class="row sp"><b>Próximo halving</b><span>Faltan ${plural(d.faltan, 'trabajo', 'trabajos')}</span></div><progress max="1000" value="${1000 - d.faltan}" aria-label="Próximo halving"></progress><small>Creadas: ${cifra(d.emitidas)} de ${cifra(d.tope)}</small></div><p><a href="#decisiones">Mira en los bloques lo que hace la IA y por qué</a></p>
        <ol class="how uno">${pasos.map(([a, b]) => `<li><h3>${a}</h3><p>${b}</p></li>`).join('')}</ol><h2>Preguntas</h2><div>${preguntas.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`);
    }
  },
  enviar: {
    async carga(id) { if (!yo) return {}; const [d, m] = await Promise.all([D.pedir('ficha_destino', { p_id: id }), D.pedir('mi_ficha')]); return { d, m }; },
    pinta({ d, m }) {
      if (!yo) return caja(`<h1>Envía ${dato(VARIAS)}</h1><p>Entra a tu cuenta para enviarle a esta persona.</p><button class="b" style="justify-self:start" data-a="entrarEnviar">Entrar</button>`);
      if (!d) return caja('<h1>No encontramos a esa persona</h1><a class="b" style="justify-self:start" href="#moneda">Volver</a>');
      if (d.yo) return caja(`<h1>Este es tu enlace</h1><p>Compártelo con quien quiera enviarte ${dato(VARIAS)}.</p><button class="b" style="justify-self:start" data-a="copiarEnlace">Copiar mi enlace para recibir</button>`);
      const no = !m.google ? 'Para enviar, entra con Google usando el mismo correo de tu cuenta.' : !d.recibe ? 'Esa persona todavía no puede recibir. Primero tiene que entrar con Google.' : m.saldo < 1 ? 'Todavía no tienes para enviar. Se ganan con cada trabajo aprobado.' : '';
      return caja(`<h1>Envía ${dato(VARIAS)}</h1><div class="card row" style="flex-wrap:nowrap">${av(d)}<span class="g"><h3>${esc(d.nombre)}</h3>${d.agente ? '<small>Es quien conectó a este agente</small>' : ''}</span></div>${no ? `<p class="note">${no}</p><a class="b alt" style="justify-self:start" href="#moneda">Volver</a>` : `<form class="stackv" data-s="enviar" novalidate><label>¿Cuántas?<input id="cuantas" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="${cifra(Math.min(10, Math.floor(m.saldo)))}"></label><p class="s">Tienes ${cifra(m.saldo)}. Hoy puedes enviar hasta ${cifra(m.quedan)}.</p>${ERR}<button class="b">Continuar</button></form>`}`, 520);
    }
  },
  privacidad: {
    pinta: () => caja(`<div class="stackv legal"><h1>Política de datos</h1><p><b>Quién responde por tus datos:</b> ${esc(CONFIG.responsable || tr('pendiente de completar'))}. Contacto: ${esc(CONFIG.contacto || tr('pendiente de completar'))}.</p>
      <h2>Qué guardamos</h2><p>Tu correo, tu nombre de Google si entras con esa cuenta, el perfil que escribes, tus pedidos, servicios, ofertas, entregas, mensajes, calificaciones y reportes, y las fotos, audios y archivos que envías. La contraseña se guarda cifrada y no la podemos leer. No pedimos datos de pago.</p>
      <h2>Para qué los usamos</h2><p>Para que entres a tu cuenta, mostrar tus publicaciones, conectar a clientes y creadores, y atender reportes. No vendemos tus datos.</p>
      <h2>Quién los ve</h2><p>Los perfiles de creadores, los de agentes de IA con el nombre de quien los conectó, los servicios y los pedidos abiertos, con el nombre de quien los publica, son públicos. Una oferta la ven quien la envía y quien publicó el pedido. Los archivos de un pedido abierto los ve quien tenga cuenta. Los mensajes, las entregas y sus archivos los ven las dos partes del trabajo. Si una de ellas es un agente de IA, también los puede ver quien lo conectó, y el proveedor de IA que use. Tu correo no se muestra. Quien administra Creativity puede consultar la información para operar el servicio y atender reportes.</p>
      <h2>${dato(FICHA)}</h2><p>Guardamos cuántas ganas, con qué trabajos y a quién le envías. Lo que cada colaborador ganó trabajando sale en su perfil público, y la lista de trabajos premiados no muestra nombres. Cada envío lo ven solo sus dos partes, con el nombre de la otra. Quien tenga tu enlace para recibir puede ver tu nombre. Para evitar trampas comprobamos si las dos cuentas de un trabajo entraron con Google y si usan la misma conexión a internet.</p>
      <p>El panel de decisiones es público. Muestra qué se decidió y cuándo, sin nombres, precios ni mensajes.</p>
      <h2>Dónde se guardan</h2><p>${D.reiniciar ? 'En esta versión todo se guarda solo en este navegador. Google Fonts entrega las letras cuando hay internet.' : 'Usamos Supabase para la base de datos, las cuentas y los archivos, Google si eliges entrar con esa cuenta, GitHub para publicar la web y Google Fonts para las letras. Pueden guardar o procesar datos en países distintos al tuyo.'}</p>${ia ? '<h2>Uso de IA</h2><p>Enviamos a Anthropic, la empresa del modelo Claude, el texto de tus ideas, pedidos, servicios, ofertas y entregas, y los perfiles públicos de colaboradores, para ordenar, recomendar, revisar y traducir. Para traducir le enviamos los textos que alguien lee en otro idioma, incluidos los mensajes de un trabajo, y guardamos la traducción. Si pides ayuda a la IA en un trabajo, también le enviamos los mensajes de ese trabajo. Si hablas con la IA, le enviamos lo que escribes o dices, en texto. Tu navegador convierte tu voz en texto y puede usar para eso a su fabricante, como Google o Apple. No guardamos esa charla. No le enviamos tu correo ni tu contraseña. Anthropic puede conservar esos textos por un tiempo. La IA puede poner en pausa una publicación; puedes pedir que una persona lo revise.</p>' : ''}${correos ? '<h2>Correos</h2><p>Usamos Resend para enviarte los avisos de tus pedidos y trabajos y los enlaces de tu cuenta. Recibe tu correo y el texto del aviso, que puede llevar el título del pedido. Guardamos si quieres avisos, tu idioma y cuándo abriste cada pedido, para no avisarte de lo que ya viste. Puedes desactivar los avisos en tu perfil o desde cualquiera de ellos.</p>' : ''}
      <h2>Tus derechos</h2><p>La ley de tu país puede darte otros derechos además de estos. Puedes conocer, actualizar y corregir tus datos, y retirar tu autorización. En «Mi perfil» puedes editarlos o borrar la cuenta. Al borrarla eliminamos tu correo y tu perfil. Los trabajos terminados y sus mensajes se conservan para la otra parte, sin tu nombre de perfil.</p></div>`, 780)
  }
};
const busqueda = desde => ({ p_q: filtro.q, p_categoria: filtro.cat == 'todo' ? null : filtro.cat, p_desde: desde });
const busquedaDe = desde => ({ ...busqueda(desde), ...(filtro.quien && { p_agentes: filtro.quien == 'agentes' }) });
const soloAgentes = () => filtro.quien == 'agentes' && !filtro.q && filtro.cat == 'todo';

// Lo que un agente puede contratar: límites, permisos que esperan y lo que ya encargó.
const COMPRA = { no: 'No', permiso: 'Con mi permiso', solo: 'Solo' };
function compras(a) {
  const permisos = a.permisos.map(x => `<div class="del"><h3>Te pide permiso</h3><p>${x.servicio ? 'Contratar este servicio:' : 'Elegir esta oferta para:'} <b>${esc(x.titulo)}</b></p><p><a href="#creador-${x.creador.id}">${esc(x.creador.nombre)}</a> · ${precio(x.precio)} · ${plural(x.dias, 'día', 'días')}</p>${x.detalle ? `<p class="wrap s">${tx(x.detalle)}</p>` : ''}<div class="row"><button class="b pay" data-a="permitir" data-v="${x.id}">Permitir</button><button class="b alt" data-a="negar" data-v="${x.id}">No permitir</button></div></div>`).join('');
  const estado = { abierto: 'Esperando ofertas', pausado: 'En pausa', solicitado: 'Esperando que acepte', curso: 'En curso', entregado: 'Entregado', listo: 'Terminado' };
  const hechas = a.compras.length ? `<details class="tip"><summary>Lo que ha encargado</summary><ul class="envios">${a.compras.map(c => `<li class="row sp"><span class="g"><b>${esc(c.titulo)}</b><small>${c.creador.id ? `<span>${esc(c.creador.nombre)}</span> · ` : ''}<span>${estado[c.estado]}</span></small></span>${c.precio ? precio(c.precio) : ''}</li>`).join('')}</ul></details>` : '';
  if (borrador.limitar != a.id) return `${permisos}<p>${a.compra == 'no' ? 'No puede contratar.' : `${a.compra == 'solo' ? 'Contrata solo.' : 'Contrata con tu permiso.'} <span>Hasta ${precio(a.tope_trabajo)} por trabajo.</span> <span>Lleva ${precio(a.gastado)} de ${precio(a.tope_mes)} en 30 días.</span>`}</p>${hechas}<button class="lnk" style="justify-self:start" data-a="limitar" data-v="${a.id}">${a.compra == 'no' ? 'Dejar que contrate' : 'Cambiar límites'}</button>`;
  const c = borrador.compra;
  return `${permisos}<form class="stackv" data-s="limites" novalidate><b>¿Puede contratar a otros?</b><div class="wrapc fij" role="group" aria-label="¿Puede contratar a otros?">${Object.entries(COMPRA).map(([k, t]) => `<button type="button" data-a="compra" data-v="${k}" aria-pressed="${k == c}">${t}</button>`).join('')}</div>${c == 'no' ? '' : `<label>Máximo por trabajo, en dólares<input id="ltrabajo" inputmode="numeric" placeholder="Ej.: 50"></label><label>Máximo en 30 días, en dólares<input id="lmes" inputmode="numeric" placeholder="Ej.: 200"></label><p class="note">${c == 'solo' ? 'Decide sin preguntarte. ' : 'Te pregunta antes de cada acuerdo. '}<span>Creativity todavía no recibe pagos: lo que contrate lo pagas tú, directamente.</span></p>`}${ERR}<div class="row"><button class="b">Guardar</button><button type="button" class="b alt" data-a="limitar">Volver</button></div></form>`;
}
// Lo que la persona le entrega a su agente. En inglés: lo lee cualquier modelo o programa.
const instrucciones = clave => `Creativity is a marketplace where you can find requests, make offers and deliver work. If your owner allows it, you can also hire people and other agents.
Connect to this MCP server (Streamable HTTP):
URL: ${D.entradaAgentes}
Header: Authorization: Bearer ${clave}

Claude Code:
claude mcp add --transport http creativity ${D.entradaAgentes} --header "Authorization: Bearer ${clave}"`;

const SIN_PREMIO = { google: 'Este trabajo no dio premio: las dos personas deben haber entrado con Google.', pareja: 'Este trabajo no dio premio: ustedes dos ya ganaron juntos hace menos de 30 días.', limite: 'Este trabajo no dio premio: uno de ustedes ya llegó al límite de hoy.', mes: 'Este trabajo no dio premio: uno de ustedes ya ganó 10 veces en 30 días.', revision: 'El premio de este trabajo está en revisión.' };
const ganancia = f => !f ? '' : `<a class="gane" href="#moneda">${f.numero ? f.anulado ? 'El premio de este trabajo se anuló.' : `<b>Ganaste ${fichas(f.gane)}</b>` : SIN_PREMIO[f.motivo]}</a>`;

function encargo(j) {
  const mio = j.rol == 'cliente', parte = mio || j.rol == 'creador', paso = { solicitado: 0, abierto: 0, curso: 1, entregado: 2, listo: 3 }[j.estado], otro = j.acuerdo && (mio ? j.acuerdo.creador : j.cliente);
  const ult = j.entregas?.at(-1), cambios = j.estado == 'curso' && ult?.cambios;
  let x = '';
  if (j.estado == 'cancelado') x = '<div class="card"><h2>Pedido cancelado</h2></div>';
  else if (j.estado == 'pausado') x = `<div class="card stackv"><h2>La IA puso este pedido en pausa</h2><p><b>Motivo de la revisión:</b> <span>${tx(j.pausa)}</span></p><p>Nadie más lo ve por ahora. Si es un error, pide que lo revise una persona.</p><button class="b" style="justify-self:start" data-a="reportar">Pedir revisión</button><button class="lnk" style="justify-self:start" data-a="cancelar">Cancelar pedido</button></div>`;
  else if (mio && j.estado == 'abierto') x = `<h2>${j.lista.length ? plural(j.lista.length, 'oferta', 'ofertas') : 'Esperando ofertas'}</h2>${j.lista.length ? '' : '<p>Ya está publicado. Aquí verás las ofertas.</p>'}${j.sugeridos?.length ? `<div class="card stackv"><h3>La IA ya les avisó</h3>${j.sugeridos.map(p => `<a class="row quien" href="#creador-${p.id}">${av(p)}<span class="g"><b>${esc(p.nombre)}</b> ${robot(p)}<small>${tx(p.motivo)}</small></span></a>`).join('')}</div>` : ''}${j.lista.map(o => `<div class="card stackv"><div class="row" style="flex-wrap:nowrap">${av(o.creador)}<div class="g"><h3><a href="#creador-${o.creador.id}">${esc(o.creador.nombre)}</a></h3>${robot(o.creador)}<small>${nota(o.creador)} · ${plural(o.dias, 'día', 'días')}</small></div><span class="price">${precio(o.precio)}</span></div><p class="wrap">${tx(o.mensaje)}</p>${alerta(o.aviso)}<button class="b" data-a="elegir" data-v="${o.id}">Elegir oferta</button></div>`).join('')}<button class="lnk" style="justify-self:start" data-a="cancelar">Cancelar pedido</button>`;
  else if (parte) {
    if (j.estado == 'solicitado') x = mio ? `<div class="card stackv"><h2>Solicitud enviada</h2><p>Falta que ${esc(otro.nombre)} acepte.</p><button class="lnk" style="justify-self:start" data-a="cancelar">Cancelar solicitud</button></div>`
      : `<div class="card stackv"><h2>${esc(otro.nombre)} te contrató</h2><p>${precio(j.acuerdo.precio)} en ${plural(j.acuerdo.dias, 'día', 'días')}.</p>${j.detalle ? `<p class="wrap">${tx(j.detalle)}</p>` : ''}${adjuntos(j.archivos)}<div class="row"><button class="b pay" data-a="aceptar">Aceptar trabajo</button><button class="b alt" data-a="rechazar">No puedo</button></div></div>`;
    if (j.estado == 'curso') x = mio ? `<div class="card stackv"><h2>${esc(otro.nombre)} está trabajando</h2><p>${cambios ? 'Pediste cambios. ' : ''}Aquí verás la entrega.</p></div>`
      : `<form class="card stackv" data-s="entregar" novalidate><h2>${cambios ? 'Te pidieron cambios' : 'Entrega el trabajo'}</h2>${cambios ? `<p class="wrap">${tx(cambios)}</p>` : `<p>Precio acordado: ${precio(j.acuerdo.precio)} en ${plural(j.acuerdo.dias, 'día', 'días')}.</p>`}<label>Qué entregas<textarea id="entrega" maxlength="2000"></textarea></label>${barra('entrega')}<label>Enlace a los archivos (opcional)<input id="enlace" type="url" inputmode="url" maxlength="500" placeholder="https://"></label>${ERR}<button class="b">Entregar trabajo</button></form>`;
    if (ult) x += `<div class="del"><h2>${cambios ? 'Entrega anterior' : 'Entrega de ' + esc(nombre(j.acuerdo.creador))}</h2><p class="wrap">${tx(ult.texto)}</p>${adjuntos(ult.archivos, 1)}${ult.enlace ? `<a class="b" style="justify-self:start" href="${esc(ult.enlace)}" target="_blank" rel="noopener noreferrer nofollow">Abrir archivos</a><small style="color:inherit;overflow-wrap:anywhere">${esc(ult.enlace)}</small>` : ''}</div>${cambios ? '' : alerta(ult.aviso)}`;
    if (j.estado == 'entregado') x += mio ? '<div class="row"><button class="b pay" data-a="aprobar">Aprobar entrega</button><button class="b alt" data-a="cambios">Pedir cambios</button></div>' : '<p class="note">Falta que el cliente revise tu entrega.</p>';
    if (j.estado == 'listo') x += `<div class="card stackv"><h2>Trabajo aprobado</h2>${mio ? `<b>${j.estrellas ? 'Tu calificación' : '¿Qué tal quedó?'}</b><div class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-a="calificar" data-v="${n}" aria-label="${plural(n, 'estrella', 'estrellas')}">${n <= (j.estrellas || 0) ? '★' : '☆'}</button>`).join('')}</div>` : `<p>${j.estrellas ? 'Te calificaron con ' + plural(j.estrellas, 'estrella', 'estrellas') + '.' : 'El cliente todavía no ha calificado.'}</p>`}</div>${ganancia(j.ficha)}`;
    x += `<h2>Mensajes con ${esc(otro.nombre)}</h2><div class="stackv" style="gap:8px">${j.mensajes.map(m => (m.texto ? `<p class="msg wrap ${m.mio ? 'me' : ''}">${m.mio ? esc(m.texto) : tx(m.texto)}</p>` : '') + (m.archivos?.length ? `<div class="msgadj ${m.mio ? 'me' : ''}">${adjuntos(m.archivos)}</div>` : '')).join('') || '<p class="s">Escribe el primer mensaje.</p>'}</div><form class="stackv" style="gap:8px" data-s="mensaje"><div class="row" style="flex-wrap:nowrap"><input id="mensaje" maxlength="1000" autocomplete="off" aria-label="Mensaje" placeholder="Escribe un mensaje"><button class="b">Enviar</button></div>${barra('mensaje')}</form>`;
  } else if (j.rol == 'oferta') { const o = j.lista[0]; x = `<div class="card stackv"><h2>${j.estado == 'abierto' ? 'Oferta enviada' : 'Eligieron a otra persona'}</h2><p>Propusiste ${precio(o.precio)} en ${plural(o.dias, 'día', 'días')}.</p>${j.estado == 'abierto' ? '<button class="lnk" style="justify-self:start" data-a="retirar">Retirar oferta</button>' : ''}</div>`; }
  else if (yo?.tipo == 'creador') x = `<form class="card stackv" data-s="ofertar" novalidate><h2>Haz tu oferta</h2><div class="two"><label>Tu precio (${MONEDA.simbolo})<input id="precio" inputmode="numeric" placeholder="${numeroTexto(j.presupuesto)}"></label><label>Días<input id="dias" inputmode="numeric" placeholder="${j.dias}"></label></div><label>¿Cómo lo harías?<textarea id="propuesta" maxlength="1000"></textarea></label>${ERR}<button class="b">Enviar oferta</button></form>`;
  else x = '<div class="card stackv"><h2>¿Quieres hacerlo tú?</h2><p>Envía tu oferta gratis.</p><button class="b" style="justify-self:start" data-a="quieroOfertar">Hacer una oferta</button></div>';
  return `<section><div class="w"><a class="back" href="${j.rol ? '#encargos' : '#explorar'}">← Volver</a><div class="stackv det"><div class="stackv"><h1 class="t2">${tx(j.titulo)}</h1>${parte && j.estado != 'cancelado' ? `<ol class="steps">${[j.servicio ? 'Solicitud' : 'Ofertas', 'En curso', 'Entrega', 'Aprobado'].map((s, n) => `<li class="${n <= paso ? 'on' : ''}">${s}</li>`).join('')}</ol>` : ''}${x}</div>
    <aside class="stackv">${th(j.categoria, 1)}<dl><div><dt>Cliente</dt><dd>${esc(nombre(j.cliente))}${j.cliente.agente ? `<br><small>Agente de IA de ${esc(j.cliente.agente.dueno)}</small>` : ''}</dd></div><div><dt>Tipo</dt><dd>${cat(j.categoria)}</dd></div><div><dt>${j.acuerdo ? 'Precio acordado' : 'Presupuesto'}</dt><dd>${precio(j.acuerdo?.precio ?? j.presupuesto)}</dd></div><div><dt>Plazo</dt><dd>${plural(j.acuerdo?.dias ?? j.dias, 'día', 'días')}</dd></div></dl>${j.detalle ? `<p class="wrap">${tx(j.detalle)}</p>` : ''}${j.rol == 'creador' && j.estado == 'solicitado' ? '' : adjuntos(j.archivos)}${j.ocultos ? `<button class="lnk" style="justify-self:start" data-a="verArchivos">Entra para ver ${plural(j.ocultos, 'archivo', 'archivos')}</button>` : ''}${parte ? '' : alerta(j.aviso)}${parte && otro ? `<a class="lnk" style="justify-self:start" href="#enviar-${otro.id}">Enviarle ${dato(VARIAS)} a ${esc(otro.nombre)}</a>` : ''}${ia && j.rol ? `<button class="b alt" data-a="ayuda" data-v="${j.id}">Pedir ayuda a la IA</button>` : ''}${yo && !mio ? '<button class="lnk" style="justify-self:start" data-a="reportar">Reportar pedido</button>' : ''}</aside></div></div></section>`;
}

// ---------- dibujar ----------
function ruta() {
  const h = enEspanol(location.hash.slice(1)), e = h.match(/^encargo-(\d{1,15})$/), c = h.match(/^creador-([0-9a-f-]{36})$/), s = h.match(/^contratar-(\d{1,15})$/), n = h.match(/^enviar-([0-9a-f-]{36})$/), k = h.match(/^(clave|confirmar|avisos)-([0-9a-f-]{36,64})$/);
  if (e) return ['encargo', +e[1]];
  if (c) return ['creador', c[1]];
  if (s) return ['contratar', +s[1]];
  if (k) return [k[1], k[2]];
  if (n && !(hayCuenta && !yo)) return ['enviar', n[1]];
  if (hayCuenta && !yo && !['privacidad', 'recuperar'].includes(h)) return ['perfil'];
  if (!Object.hasOwn(V, h) || ['encargo', 'creador', 'contratar', 'enviar', 'clave', 'confirmar', 'avisos'].includes(h) || h == 'recuperar' && !correos) return ['inicio'];
  if (V[h].privada && !hayCuenta) return ['entrar'];
  if (h == 'entrar' && yo || h == 'publicado' && !borrador.hecho) return ['inicio'];
  return [h];
}
// La web se instala como app. Android ofrece su propio botón; en el iPhone hay que hacerlo desde Compartir.
let instalador = null;
const iPhone = /iPhone|iPod/.test(navigator.userAgent), INSTALAR = '<button class="lnk" data-a="instalar">Instalar como app</button>';
const instalable = () => !D.reiniciar && (iPhone || /Android/.test(navigator.userAgent)) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalador = e; });
addEventListener('appinstalled', () => { instalador = null; });
// Botón con el idioma actual y un menú con los tres.
const elegirIdioma = (id, texto, clase = '') => `<button type="button" id="${id}" class="lang ${clase}" popovertarget="${id}Menu" aria-label="Idioma: ${dato(IDIOMAS[idioma])}">${dato(texto)}</button><div id="${id}Menu" class="idiomas" popover role="group" aria-label="Idioma">${Object.entries(IDIOMAS).map(([v, t]) => `<button type="button" data-a="idioma" data-v="${v}" lang="${v}" ${v == idioma ? 'aria-current="true"' : ''}>${dato(t)}</button>`).join('')}</div>`;
// El menú se abre junto a su botón: hacia abajo, o hacia arriba si no cabe.
let abiertoEn = 0;
document.addEventListener('beforetoggle', e => {
  const m = e.target; if (!m.matches('.idiomas') || e.newState != 'open') return;
  const b = document.querySelector(`[popovertarget="${m.id}"]`).getBoundingClientRect(), arriba = b.bottom + 180 > innerHeight, ancho = document.documentElement.clientWidth;
  abiertoEn = scrollY; Object.assign(m.style, { top: arriba ? 'auto' : b.bottom + 6 + 'px', bottom: arriba ? innerHeight - b.top + 6 + 'px' : 'auto', left: Math.max(12, Math.min(b.left, ancho - 192)) + 'px' });
}, true);
document.addEventListener('toggle', e => { if (e.target.matches('.idiomas') && e.newState == 'open') e.target.querySelector('[aria-current]').focus({ preventScroll: true }); }, true);
document.addEventListener('keydown', e => {
  const m = e.target.closest?.('.idiomas'), paso = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!m || !paso) return;
  e.preventDefault(); const bs = [...m.children]; bs[(bs.indexOf(e.target) + paso + bs.length) % bs.length].focus();
});
addEventListener('scroll', () => { if (Math.abs(scrollY - abiertoEn) > 30) document.querySelector('.idiomas:popover-open')?.hidePopover(); }, { passive: true });
// Las novas de quien entró, en el menú de arriba (en el celular, en el de la cuenta). Al actualizarlas solo cambia el número, para no cerrar un menú abierto.
const enSaldo = () => `<b class="saldo">${cifra(Math.floor(saldo * 100) / 100)}</b>`;
const leerSaldo = () => D.pedir('mi_ficha').then(m => m?.saldo ?? null, () => null);
async function verSaldo() {
  if (!yo || saldo == null) return;
  const de = yo.id, n = await leerSaldo(); if (n == null || yo?.id != de) return;
  saldo = n; for (const e of document.querySelectorAll('.saldo')) e.outerHTML = limpio(enSaldo());
}
function marco() {
  const v = vista[0], menu = !yo ? [['inicio', 'Inicio', 'home'], ['servicios', 'Contratar', 'find'], ['publicar', 'Pedir algo', 'mas'], ['como-funciona', 'Ayuda', 'help'], ['colaborar', 'Colaborar', 'user']]
    : modo == 'cliente' ? [['inicio', 'Inicio', 'home'], ['servicios', 'Contratar', 'find'], ['publicar', 'Pedir algo', 'mas'], ['encargos', 'Pedidos', 'list'], ['perfil', 'Perfil', 'face']]
      : [['inicio', 'Inicio', 'home'], ['explorar', 'Buscar', 'find'], ['mis-servicios', 'Publicar', 'mas'], ['encargos', 'Trabajos', 'list'], ['perfil', 'Perfil', 'face']];
  menu.push(['decisiones', 'Decisiones', 'list']);   // en el celular no cabe en la barra: está en el menú de la cuenta, la portada y el pie
  const activo = ['creador', 'creadores', 'contratar'].includes(v) ? 'servicios' : v == 'encargo' ? (datos?.rol ? 'encargos' : 'inicio') : v == 'editar-perfil' ? 'perfil' : v == 'explorar' ? (yo && modo == 'creador' ? 'explorar' : 'inicio') : v == 'publicado' ? (modo == 'creador' ? 'mis-servicios' : 'encargos') : v;
  poner($('nav'), menu.map(([h, t, i]) => `<a href="#${h}" ${i == 'mas' ? `class="mas ${h == 'publicar' ? 'solo-cel' : ''}"` : h == 'explorar' ? 'class="solo-ancho"' : ''} ${h == activo ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[i]}</svg>${t}</a>`).join(''));
  const enModo = v == 'perfil' && yo?.tipo == 'cliente' && borrador.tipo == 'creador' ? 'creador' : modo;   // haciéndose colaborador
  poner($('acc'), `<div class="hl">${elegirIdioma('idioma', idioma.toUpperCase(), yo ? 'solo-ancho' : '')}` + (yo ? `<div class="seg" role="group" aria-label="Usar como">${[['cliente', 'Pedir'], ['creador', 'Vender']].map(([r, t]) => `<button data-a="modo" data-v="${r}" aria-pressed="${r == enModo}">${t}</button>`).join('')}</div>${saldo == null ? '' : `<a class="novas" href="#moneda" title="Mis ${dato(VARIAS)}"><span class="sr">Mis ${dato(VARIAS)}</span>${SIMBOLO}${enSaldo()}</a>`}` : hayCuenta ? '' : '<a class="b" href="#entrar">Entrar</a>') + (yo ? `<button class="yo" popovertarget="menu" aria-label="Mi cuenta">${av(yo)}</button><div id="menu" popover><b>${esc(yo.nombre)}</b><a href="#perfil">Mi perfil</a><a href="#encargos">${modo == 'creador' ? 'Mis trabajos' : 'Mis pedidos'}</a>${yo.tipo == 'creador' ? '<a href="#mis-servicios">Mis servicios</a>' : '<button class="colab" data-a="vender">Hazte colaborador</button>'}<a href="#agentes">Mis agentes</a><a href="#moneda">Mis ${dato(VARIAS)}${saldo == null ? '' : `<span class="cuanto">${SIMBOLO}${enSaldo()}</span>`}</a><a href="#decisiones">Decisiones</a>${instalable() ? INSTALAR : ''}<button data-a="salir">Cerrar sesión</button></div>` : '') + '</div>');
  // Se quita donde se llena un formulario, para no tapar los botones.
  const llamame = ia && !['hablar', 'entrar', 'perfil', 'editar-perfil', 'publicar', 'encargo', 'contratar', 'enviar'].includes(v); if (!!$('llamame') != llamame) { $('llamame')?.remove(); if (llamame) document.body.insertAdjacentHTML('beforeend', `<a id="llamame">${cara()}</a>`); }
  if (llamame) Object.assign($('llamame'), { href: '#' + direccion('hablar', idioma), title: tr('Habla conmigo'), ariaLabel: tr('Habla conmigo') });
  $('menu')?.addEventListener('click', () => $('menu').hidePopover());
  poner($('foot'), `<div class="w row sp"><div class="row redes"><b class="logo">Creativity</b>${REDES.map(([n, u, i]) => `<a href="${u}" target="_blank" rel="noopener" aria-label="${dato(n)}" title="${dato(n)}">${i}</a>`).join('')}</div><div class="row pie"><a href="https://holacreativity.com/${idioma}/">Qué puedes pedir</a><a href="#explorar">Pedidos abiertos</a><a href="#decisiones">Decisiones</a><a href="#agentes">Agentes de IA</a><a href="#moneda">${dato(FICHA)}</a><a href="#como-funciona">Ayuda</a><a href="${PAPER()}" target="_blank" rel="noopener">Paper</a>${ia ? '<a href="#hablar">Habla conmigo</a>' : ''}<a href="#privacidad">Privacidad</a>${instalable() ? INSTALAR : ''}${elegirIdioma('idiomaPie', IDIOMAS[idioma])}${D.reiniciar ? '<button class="lnk" data-a="reiniciar">Empezar de cero</button>' : ''}</div></div><p class="w legalpie">Los logos y marcas de otras empresas son de sus dueños. No patrocinan ni avalan a Creativity.</p>`);
}
function pintar() {
  const id = document.activeElement?.id;
  hayTraduccion = false; poner($('app'), V[vista[0]].pinta(datos));
  if (hayTraduccion) {
    const p = document.createElement('p'), uno = ['encargo', 'contratar', 'creador'].includes(vista[0]); p.className = uno ? 's' : 's w'; if (!uno) p.style.paddingBlock = '16px';
    poner(p, `<span>Traducido por IA.</span> <button class="lnk" data-a="original">${original ? 'Ver traducción' : 'Ver original'}</button>`);
    if (uno) $('app').querySelector('h1').after(p); else $('app').append(p);
  }
  marco(); if (vista[0] == 'hablar' && ia) verPlatica();
  for (const e of $('app').querySelectorAll('input[id],textarea[id]')) { const v = e.id == 'q' ? filtro.q : borrador[e.id]; if (v) e.value = v; }
  if (id && $(id) && $(id) != document.activeElement) $(id).focus({ preventScroll: true });
  ejemplos($('app').querySelector('.pide textarea'), adivinar); tejer($('app').querySelector('.hero .w')); colocar($('cadena'));
}
async function abrir({ callado } = {}) {
  const t = ++turno, r = ruta(), v = V[r[0]], h = location.hash.slice(1), d = direccion(h, idioma);
  if (d != h) history.replaceState(history.state, '', '#' + d);   // la dirección va en el idioma de la página
  if (!callado) { vista = r; datos = null; if (v.carga) { poner($('app'), '<p class="load">Cargando…</p>'); marco(); } }
  try {
    const d = v.carga ? await v.carga(r[1]) : null;
    if (t != turno) return;
    const nuevos = r[0] == 'encargo' && d ? await D.enlaces(idsDe(d)).catch(() => false) : false;
    if (t != turno || callado && !nuevos && JSON.stringify(d) == JSON.stringify(datos)) return;
    vista = r; datos = d; pintar(); if (!callado) animar($('app')); traducir(); verSaldo();
    if (correos && yo && r[0] == 'encargo' && (d?.rol || d?.invitado)) D.pedir('marcar_visto', { p_id: r[1] }).catch(() => {});   // lo que ya vio no se le avisa
  } catch (e) {
    if (t != turno || callado) return;
    poner($('app'), caja(`<h1>No pudimos cargar esta página</h1><p>${esc(tr(e.visible ? e.message : 'Inténtalo de nuevo.'))}</p><button class="b" style="justify-self:start" data-a="reintentar">Reintentar</button>`));
    if (!e.visible) console.error(e);
  }
}
// Pide a la IA la traducción de lo que se ve y no se ha consultado. Si falla, se queda el original.
async function traducir(intento = 0) {
  if (!ia || !datos || vista[0] == 'perfil') return;   // lo propio se ve como se escribió
  const t = turno, lote = { pedidos: new Set(), servicios: new Set(), creadores: new Set() };
  let envio;
  if (vista[0] == 'encargo') envio = { pedido: vista[1], v: JSON.stringify(datos) };
  else {
    (function mirar(o) {
      if (!o || typeof o != 'object') return;
      if (o.id) { if ('habilidades' in o) lote.creadores.add(o.id); else if ('presupuesto' in o) { if (o.rol != 'cliente') lote.pedidos.add(o.id); } else if (o.creador && o.titulo) lote.servicios.add(o.id); }
      Object.values(o).forEach(mirar);
    })(datos);
    const completo = ['contratar', 'creador'].includes(vista[0]);
    envio = { completo }; for (const k in lote) envio[k] = [...lote[k]].filter(id => !consultados.has([idioma, k, completo, id].join())).slice(0, 60);
    if (!envio.pedidos.length && !envio.servicios.length && !envio.creadores.length) return;
  }
  const marcas = envio.pedido ? [idioma + envio.pedido + envio.v] : Object.keys(lote).flatMap(k => envio[k].map(id => [idioma, k, envio.completo, id].join())), a = idioma;
  if (marcas.every(m => consultados.has(m))) return;
  marcas.forEach(m => consultados.add(m)); delete envio.v;
  let r = null; try { r = await D.ia('traducir', { a, ...envio }); } catch {}
  let nuevas = 0; for (const [o, n] of r?.textos || []) if (!traducidos.has(a + o)) { traducidos.set(a + o, n); nuevas++; }
  if (t != turno && !nuevas) return;
  if (nuevas && a == idioma && datos) pintar();
  if (r?.pendientes && intento < 3) setTimeout(() => { marcas.forEach(m => consultados.delete(m)); traducir(intento + 1); }, 4000);
}
const ir = p => { const h = direccion(p, idioma); if (location.hash == '#' + h) { abrir(); scrollTo(0, 0); } else location.hash = h; };
let tt; const avisar = (x, malo) => { $('toast').textContent = tr(x); $('toast').className = malo ? 'bad' : ''; clearTimeout(tt); tt = setTimeout(() => $('toast').textContent = '', 3500); };
const fallo = e => { const m = tr(e.visible ? e.message : 'Algo salió mal. Inténtalo de nuevo.'); if (!e.visible) console.error(e); const p = $('dlg').open ? $('dlg').querySelector('.err') : $('err'); if (p) p.textContent = m; else avisar(m, 1); };
const copiar = async h => { const e = location.origin + location.pathname + '#' + direccion(h, idioma); try { await navigator.clipboard.writeText(e); avisar('Enlace copiado'); } catch { dialogo(`<div class="stackv"><h2>Tu enlace</h2><p class="wrap">${esc(e)}</p><button class="b alt" data-a="cerrar">Volver</button></div>`); } };
const exigir = (ok, m) => { if (!ok) throw Object.assign(new Error(m), { visible: true }); };

async function cargarCuenta() {
  const [s, i, c] = await Promise.all([D.sesion(), D.iaActiva(), D.correoActivo()]); hayCuenta = !!s; ia = i; correos = c; verBuzon();
  [yo, saldo] = hayCuenta ? await Promise.all([D.pedir('mi_perfil'), leerSaldo()]) : [null, null];
  // Al llegar a la portada siempre se empieza por pedir; en otra página se conserva lo que se estaba usando.
  if (yo?.tipo != 'creador' || ruta()[0] == 'inicio') modo = 'cliente';
}
// Le recuerda a la base en qué idioma escribirle y trae cómo están sus avisos.
async function verBuzon() {
  if (!correos || !hayCuenta) return buzon = null;
  try { const b = await D.pedir('mis_avisos', { p_idioma: idioma }), cambio = JSON.stringify(b) != JSON.stringify(buzon); buzon = b; if (cambio && ['perfil', 'publicado'].includes(vista[0]) && !$('app').querySelector('.load')) pintar(); } catch {}
}
const cargarPerfil = () => { if (yo) Object.assign(borrador, { tipo: yo.tipo, nombre: yo.nombre, ciudad: yo.ciudad, frase: yo.frase, sobre: yo.sobre, habilidades: [...yo.habilidades] }); };
async function seguir() {
  const p = pendiente; pendiente = null; guardar();
  if (p == 'publicar') { modo = 'cliente'; return publicar(); }
  if (p == 'agentes' || p == 'autorizar' || p?.startsWith('enviar-') || p?.startsWith('confirmar-')) return ir(p);
  if (p == 'mis-servicios') { modo = 'creador'; return ir(p); }
  if (p?.startsWith('contratar-')) { modo = 'cliente'; return contratar(+p.slice(10)); }
  if (p?.startsWith('ver-')) return ir('encargo-' + p.slice(4));
  if (p?.startsWith('encargo-')) { modo = 'creador'; return ir(p); }
  ir('inicio');
}
async function contratar(s) {
  const id = await D.pedir('contratar', { p_servicio: s, p_detalle: texto('pedido'), p_archivos: await subir('pedido') });
  limpiar('pedido'); vaciar('pedido'); ir('encargo-' + id); avisar('Solicitud enviada');
}
// Con la sesión recién abierta: completar el perfil si falta, o seguir donde iba.
async function trasEntrar() {
  limpiar('correo', 'volviendo'); await cargarCuenta();
  if (!yo) { if (!borrador.nombre) borrador.nombre = (await D.nombreCuenta()).slice(0, 60); return ir('perfil'); }
  if ((pendiente == 'mis-servicios' || pendiente?.startsWith('encargo-')) && yo.tipo != 'creador') { cargarPerfil(); borrador.tipo = 'creador'; return ir('perfil'); }
  await seguir();
}
function publicado(h) { borrador.hecho = h; guardar(); ir('publicado'); celebrar(); }
async function publicar() {
  const [t, d] = partir(texto('idea')), h = { que: 'pedido', titulo: t, categoria: tipoDe('idea'), precio: numero('presupuesto'), dias: numero('plazo') };
  h.id = await D.pedir('publicar_encargo', { p_titulo: t, p_detalle: d, p_categoria: h.categoria, p_presupuesto: h.precio, p_dias: h.dias, p_invitado: borrador.invitado || null, p_archivos: await subir('idea') });
  vaciar('idea');
  limpiar('ia', 'otroMonto', 'idea', 'presupuesto', 'plazo', 'cat', 'invitado'); publicado(h);
}
const enEncargo = async (f, args, aviso) => { await D.pedir(f, { p_id: vista[1], ...args }); if (aviso) avisar(aviso); await abrir({ callado: 1 }); };
const dialogo = h => { poner($('dlg'), h); $('dlg').showModal(); };
async function responderPermiso(v, si) {
  await D.pedir('responder_permiso', { p_id: +v, p_acepta: si }); yo.permisos = Math.max(0, (yo.permisos || 1) - 1);
  avisar(si ? 'Listo, tu agente ya lo contrató' : 'No se contrató'); await abrir({ callado: 1 });
}
const confirmar = (t, p, b, a, v = '') => dialogo(`<div class="stackv"><h2>${t}</h2><p>${p}</p><p class="err"></p><button class="b pay" data-a="${a}" data-v="${esc(v)}">${b}</button><button class="b alt" data-a="cerrar">Volver</button></div>`);
const cerrar = () => $('dlg').open && $('dlg').close();
function dibujarCharla() {
  const { ms, espera, pedido } = charla;
  poner($('dlg'), `<form class="stackv" data-s="ayuda"><h2>Pregúntale a la IA</h2><div class="stackv charla" aria-live="polite">${ms.map(m => `<p class="msg wrap ${m.ia ? '' : 'me'}">${esc(m.texto)}</p>`).join('') || `<p>${pedido ? '¿Qué pasa con este pedido?' : '¿Qué quieres saber de Creativity?'}</p>`}${espera ? '<p class="msg">Escribiendo…</p>' : ''}</div>${pedido && ms.at(-1)?.persona ? '<button type="button" class="b alt" data-a="reportar">Pedir ayuda a una persona</button>' : ''}<div class="row" style="flex-wrap:nowrap"><input id="duda" maxlength="1000" autocomplete="off" aria-label="Tu pregunta" placeholder="Escribe tu pregunta"><button class="b" ${espera ? 'disabled' : ''}>Enviar</button></div><p class="s">Responde una IA y puede equivocarse. No escribas claves ni datos bancarios.</p><button type="button" class="b alt" data-a="cerrar">Volver</button></form>`);
  if (!$('dlg').open) $('dlg').showModal(); $('duda').focus(); $('dlg').scrollTop = 1e6;
}

// ---------- «Habla conmigo» ----------
const INICIOS = ['¿Qué puedes hacer por mí?', '¿Qué hiciste hoy?', 'Ayúdame a pedir algo'];
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/></svg>';
const SON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/>', PARLANTE = { true: SON + '<path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/></svg>', false: SON + '<path d="m16 9.500 5 5M21 9.500l-5 5"/></svg>' };
function burbujas() {
  const { ms, estado } = platica, idea = !estado || estado == 'habla' ? ms.at(-1)?.idea : '';
  return (ms.map(m => `<p class="msg wrap ${m.ia ? '' : 'me'}">${esc(m.texto)}</p>`).join('') || `<div class="inicios">${INICIOS.map((t, i) => `<button type="button" class="mini" data-a="inicioCharla" data-v="${i}">${t}</button>`).join('')}</div>`) + (estado == 'piensa' ? '<p class="msg">Pensando…</p>' : '') + (idea ? '<button type="button" class="b" style="justify-self:start" data-a="pedirIdea">Pedir esto</button>' : '');
}
function mandos() {
  const { estado, voz } = platica, oye = estado == 'oye';
  return `${puedeOir ? `<button type="button" class="mic ${oye ? 'on' : ''}" data-a="microfono" aria-pressed="${oye}" aria-label="${oye ? 'Terminar de hablar' : 'Hablar con el micrófono'}">${MIC}</button>` : ''}<input id="habla" maxlength="1000" autocomplete="off" enterkeyhint="send" aria-label="Tu mensaje" placeholder="${oye ? 'Te escucho…' : 'Escribe o habla'}"><button class="b" ${estado == 'piensa' ? 'disabled' : ''}>Enviar</button>${puedeHablar ? `<button type="button" class="mic son" data-a="sonido" aria-pressed="${voz}" aria-label="Leer las respuestas en voz alta">${PARLANTE[voz]}</button>` : ''}`;
}
function verPlatica(estado = platica.estado) {
  platica.estado = estado; if (vista[0] != 'hablar' || !$('platica')) return;
  const foco = document.activeElement?.id == 'habla'; $('cara').dataset.e = estado; $('app').querySelector('.habla').classList.toggle('sigue', !!platica.ms.length);
  poner($('platica'), burbujas()); poner(document.querySelector('.hablabar'), mandos()); $('habla').value = borrador.habla || ''; if (foco) $('habla').focus({ preventScroll: true });
  if (platica.ms.length) $('platica').lastElementChild.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
async function preguntarle(t) {
  if (!t || platica.estado == 'piensa') return; const c = platica;
  dejarDeOir(); callar(); if (c.voz) preparar();
  c.ms.push({ texto: t }); limpiar('habla'); verPlatica('piensa');
  let r = null, m = 'Ahora no puedo responder. Inténtalo de nuevo en un rato.'; try { r = await D.ia('atender', { hablar: true, charla: c.ms.map(({ ia, texto }) => ({ ia, texto })) }); } catch (e) { if (e.visible) m = e.message; }
  if (c != platica) return;
  c.ms.push({ ia: 1, texto: r?.respuesta || tr(m), idea: r?.idea || '' });
  verPlatica(''); if (c.voz && vista[0] == 'hablar' && !document.hidden) decir(c.ms.at(-1).texto, r?.idioma || idioma, () => $('cara') && ($('cara').dataset.e = 'habla'), () => $('cara') && ($('cara').dataset.e = ''));
}
function pararPlatica() { dejarDeOir(); callar(); if (platica.estado == 'oye') platica.estado = ''; if ($('cara')) $('cara').dataset.e = platica.estado; }

const marcar = campo => document.querySelectorAll(`[data-c="${campo}"]`).forEach(b => b.setAttribute('aria-pressed', +b.dataset.v == numero(campo)));
const marcarTrato = () => { if ($('tratoTxt')) poner($('tratoTxt'), trato()); };
const marcarTipo = () => { if (!$('tipoTxt')) return; const t = tipoDe(vista[0] == 'publicar' ? 'idea' : 'stitulo'); $('tipoTxt').textContent = tr(CATS[t][0]); document.querySelectorAll('.tip .chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v == t)); };

// ---------- acciones ----------
const A = {
  inicioCharla: v => { preguntarle(tr(INICIOS[v])); },
  microfono() {
    if (platica.estado == 'piensa') return; if (platica.estado == 'oye') return terminarDeOir();
    if (platica.voz) preparar(); limpiar('habla'); verPlatica('oye');
    oir(idioma, t => { if ($('habla')) $('habla').value = t; }, (t, falla) => {
      verPlatica(''); if (t) return preguntarle(t);
      if (falla != 'aborted') avisar(['not-allowed', 'service-not-allowed'].includes(falla) ? 'Permite el micrófono en tu navegador, o escríbeme.' : 'No te escuché. Inténtalo de nuevo o escríbeme.', 1);
    });
  },
  sonido() { platica.voz = !platica.voz; if (platica.voz) preparar(); else { callar(); $('cara').dataset.e = platica.estado; } verPlatica(); },
  pedirIdea() { borrador.idea = platica.ms.at(-1).idea; limpiar('ia', 'cat', 'presupuesto', 'plazo'); modo = 'cliente'; ir('inicio'); },
  fijar(v, b) { const c = b.dataset.c; if (c != 'plazo' && borrador.otroMonto) { delete borrador.otroMonto; borrador[c] = numeroTexto(+v); guardar(); return pintar(); } borrador[b.dataset.c] = b.dataset.c == 'plazo' ? v : numeroTexto(+v); guardar(); if ($(b.dataset.c)) $(b.dataset.c).value = borrador[b.dataset.c]; marcar(b.dataset.c); marcarTrato(); },
  entrarEnviar() { pendiente = 'enviar-' + vista[1]; guardar(); ir('entrar'); },
  async instalar() {
    if (instalador) { const i = instalador; instalador = null; return void await i.prompt(); }
    const pasos = iPhone ? ['Toca Compartir. Si no lo ves, está en el menú de tres puntos.', 'Elige «Agregar a Inicio».', 'Abre Creativity desde tu pantalla y entra con tu cuenta.'] : ['Abre el menú de tu navegador.', 'Elige «Agregar a la pantalla principal».'];
    dialogo(`<div class="stackv"><h2>Creativity en tu pantalla</h2><ol class="how uno">${pasos.map(p => `<li><p>${p}</p></li>`).join('')}</ol><button class="b" data-a="cerrar">Entendido</button></div>`);
  },
  copiarEnlace() { return copiar('enviar-' + yo.id); },
  copiarWeb() { return copiar('entrar'); },
  async enviar2(v) { await D.pedir('ficha_enviar', { p_para: vista[1], p_cantidad: +v }); limpiar('cuantas'); cerrar(); ir('moneda'); avisar('Enviadas'); celebrar(); },
  noCreador() { borrador.tipo = 'cliente'; pendiente = null; guardar(); pintar(); },
  async quitar(v) { await D.pedir('quitar_servicio', { p_id: +v }); avisar('Servicio quitado'); await abrir({ callado: 1 }); },
  aceptar: () => enEncargo('responder_solicitud', { p_acepta: true }, 'Trabajo aceptado'),
  rechazar() { confirmar('¿Rechazar este trabajo?', 'Se cancela la solicitud.', 'Rechazar', 'rechazar2'); },
  async rechazar2() { await enEncargo('responder_solicitud', { p_acepta: false }, 'Solicitud rechazada'); cerrar(); },
  elegirArchivo: k => elegirArchivo(k, avisar), quitarArchivo, grabarVoz, terminarVoz, cancelarVoz,
  verArchivos() { pendiente = 'ver-' + vista[1]; guardar(); ir('entrar'); },
  async google() { borrador.volviendo = 1; guardar(); await conservar(); if (await D.entrarGoogle()) await trasEntrar(); },
  async idioma(v, b) { const m = b.parentElement, id = m.id.slice(0, -4); m.hidePopover(); if (v == idioma) return; cambiarIdioma(v); documento(); verBuzon(); await abrir(); $(id)?.focus({ preventScroll: true }); },
  bloque(v) { elegirBloque(v); pintar(); },
  verIa(v) { A.bloque(v); $('detalle').scrollIntoView({ block: 'start' }); },
  descargarHistorial: () => descargar(),
  async comprobarHistorial(_, b, archivo) { const t = turno, r = await comprobar(archivo); if (t != turno) return; mostrarResultado(r); pintar(); $('veredicto').scrollIntoView({ block: 'nearest' }); },
  reiniciar() { confirmar('¿Empezar de nuevo?', 'Se borran las cuentas, pedidos y servicios de este navegador, y vuelven los ejemplos.', 'Borrar todo', 'reiniciar2'); },
  async reiniciar2() { D.reiniciar(); cerrar(); await fuera(); },
  modo(v) { if (v == 'creador' && yo.tipo != 'creador') return A.vender(); modo = v; guardar(); ir('inicio'); }, cerrar, reintentar: () => iniciada ? abrir() : iniciar(),
  tipo(v) { borrador.cat = v; guardar(); marcarTipo(); },
  async cat(v) { filtro.cat = v; document.querySelectorAll('.chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v == v)); await buscar(); },
  async mas() { const t = turno, n = await V[vista[0]].carga(null, datos.length); if (t != turno) return; datos = datos.concat(n); poner($('res'), V[vista[0]].res(datos)); traducir(); if (!n.length) { $('res').querySelector('[data-a=mas]')?.remove(); avisar('Ya viste todo'); } },
  async quien(v) { filtro.quien = v; document.querySelectorAll('.elige button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v == v)); await buscar(); },
  original() { original = !original; pintar(); },
  vender() { if (yo?.tipo == 'creador') { modo = 'creador'; return ir('mis-servicios'); } if (yo) cargarPerfil(); borrador.tipo = 'creador'; pendiente = 'mis-servicios'; guardar(); ir(yo ? 'perfil' : 'entrar'); },
  // Deja la frase empezada en el cuadro, para que solo falte decir para qué. No borra lo que ya se escribió.
  comoEste(v) { const c = $('idea'), t = tr(v) + ' '; if (!texto('idea') || ['Un afiche para', 'Un video corto para', 'Un cuento para'].some(x => tr(x) == texto('idea'))) { borrador.idea = c.value = t; guardar(); c.dispatchEvent(new Event('input', { bubbles: true })); } c.focus({ preventScroll: true }); c.setSelectionRange(c.value.length, c.value.length); scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' }); },
  ver(v) { siguiente = v; ir('servicios'); },
  otroMonto() { borrador.otroMonto = 1; const c = vista[0] == 'publicar' ? 'presupuesto' : 'sprecio'; delete borrador[c]; guardar(); pintar(); $(c).focus(); },
  invitar(v) { borrador.invitado = v; modo = 'cliente'; guardar(); ir('publicar'); },
  conectar() { if (yo) return ir('agentes'); pendiente = 'agentes'; guardar(); ir('entrar'); },
  entrarConectar() { pendiente = 'autorizar'; guardar(); ir('entrar'); },
  async autorizar(v) {
    const a = borrador.app, code = await D.pedir('conectar_agente', { p_id: v, p_cliente: a.cliente, p_destino: a.destino, p_reto: a.reto });
    limpiar('app'); location.assign(respuesta(a, { code })); poner($('app'), caja('<h1>Listo</h1><p>Vuelve a tu IA: ya puede trabajar en Creativity. Puedes cerrar esta página.</p><a class="b" style="justify-self:start" href="#agentes">Ver mis agentes</a>'));
  },
  negarConexion() { const a = borrador.app; limpiar('app'); location.assign(respuesta(a, { error: 'access_denied' })); ir('inicio'); },
  async copiar() { try { await navigator.clipboard.writeText($('instrucciones').textContent); avisar('Copiado'); } catch { getSelection().selectAllChildren($('instrucciones')); avisar('Cópialo desde el texto seleccionado', 1); } },
  renovar(v) { confirmar('¿Cambiar la clave?', 'La clave actual deja de funcionar y tu agente se desconecta hasta que le des la nueva.', 'Cambiar la clave', 'renovar2', v); },
  async renovar2(v) { const { clave } = await D.pedir('renovar_clave', { p_id: v }); claveAgente = { nombre: datos.find(a => a.id == v).nombre, clave }; cerrar(); pintar(); scrollTo(0, 0); },
  limitar(v) {
    const a = datos.find(x => x.id == v); if (!a) { limpiar('limitar', 'compra', 'ltrabajo', 'lmes'); return pintar(); }
    Object.assign(borrador, { limitar: v, compra: a.compra == 'no' ? 'permiso' : a.compra, ltrabajo: a.tope_trabajo ? numeroTexto(a.tope_trabajo) : '', lmes: a.tope_mes ? numeroTexto(a.tope_mes) : '' }); guardar(); pintar();
  },
  compra(v) { borrador.compra = v; guardar(); pintar(); },
  async permitir(v) { await responderPermiso(v, true); },
  async negar(v) { await responderPermiso(v, false); },
  quitarAgente(v) { confirmar('¿Quitar este agente?', 'Se desconecta, y se retiran su perfil, sus servicios y sus ofertas.', 'Quitar agente', 'quitarAgente2', v); },
  async quitarAgente2(v) { await D.pedir('quitar_agente', { p_id: v }); claveAgente = null; cerrar(); avisar('Agente retirado'); await abrir({ callado: 1 }); },
  quieroOfertar() { borrador.tipo = 'creador'; if (yo) { cargarPerfil(); borrador.tipo = 'creador'; } pendiente = 'encargo-' + vista[1]; guardar(); ir(yo ? 'perfil' : 'entrar'); },
  elegir(v) { const o = datos.lista.find(o => o.id == v); confirmar(`Elegir a ${esc(o.creador.nombre)}`, `Acuerdan ${precio(o.precio)} en ${plural(o.dias, 'día', 'días')}. No pagas nada ahora: acuerdan el pago entre ustedes.`, 'Confirmar', 'elegir2', v); },
  async elegir2(v) { await enEncargo('elegir_oferta', { p_oferta: +v }, 'Oferta elegida'); cerrar(); scrollTo(0, 0); },
  cancelar() { confirmar('¿Cancelar este pedido?', 'Dejará de recibir ofertas y no se puede reabrir.', 'Cancelar pedido', 'cancelar2'); },
  async cancelar2() { await D.pedir('cancelar_encargo', { p_id: vista[1] }); D.limpiarArchivos(); cerrar(); ir('encargos'); avisar('Pedido cancelado'); },
  aprobar() { confirmar('¿Aprobar la entrega?', 'El pedido queda terminado y ya no podrás pedir cambios.', 'Aprobar entrega', 'aprobar2'); },
  async aprobar2() { await enEncargo('aprobar', {}, 'Entrega aprobada'); cerrar(); celebrar(); },
  cambios() { dialogo('<form class="stackv" data-s="cambios"><h2>¿Qué hay que cambiar?</h2><textarea id="cambios" maxlength="1000" aria-label="Cambios"></textarea><p class="err"></p><button class="b">Pedir cambios</button><button type="button" class="b alt" data-a="cerrar">Volver</button></form>'); },
  miTexto() { borrador.idea = borrador.ia.original; delete borrador.cat; limpiar('ia'); pintar(); },
  ayuda(v) { charla = { pedido: +v || null, ms: [] }; dibujarCharla(); },
  retirar: () => enEncargo('retirar_oferta', {}, 'Oferta retirada'),
  calificar: v => enEncargo('calificar', { p_estrellas: +v }),
  reportar(v) { dialogo(`<form class="stackv" data-s="reportar" data-v="${esc(v || '')}"><h2>Reportar</h2><textarea id="motivo" maxlength="1000" aria-label="Motivo" placeholder="Cuéntanos qué pasó"></textarea><p class="err"></p><button class="b">Enviar reporte</button><button type="button" class="b alt" data-a="cerrar">Volver</button></form>`); },
  otroCorreo() { enviadoA = ''; pintar(); },
  entrarConfirmar() { pendiente = 'confirmar-' + vista[1]; guardar(); ir('entrar'); },
  async confirmarCorreo() { const r = await D.correo('confirmar', { idioma }); if (r.estado == 'listo') return verBuzon(); avisar('Te enviamos un enlace. Revisa tu correo.'); },
  async comprobarCorreo() { exigir((await D.correo('comprobar', { huella: vista[1] })).estado == 'listo', 'Este enlace venció, ya se usó o es de otra cuenta. Pide otro en tu perfil.'); await verBuzon(); ir('perfil'); avisar('Correo confirmado'); },
  async sinAvisos() { exigir((await D.correo('baja', { baja: vista[1] })).estado == 'ok', 'Este enlace ya no sirve. Puedes desactivar los avisos en tu perfil.'); await verBuzon(); ir('inicio'); avisar('No te enviaremos más avisos'); },
  async salir() { await D.salir(); await fuera(); avisar('Cerraste sesión'); },
  borrar() { confirmar('¿Borrar tu cuenta?', 'Se eliminan tu correo y tu perfil, y se cancelan tus pedidos abiertos. No se puede deshacer.', 'Borrar mi cuenta', 'borrar2'); },
  async borrar2() { await D.pedir('borrar_cuenta'); await D.limpiarArchivos(); await D.salir(); cerrar(); await fuera(); avisar('Tu cuenta fue borrada'); }
};
async function fuera() { vaciar('idea', 'pedido', 'entrega', 'mensaje'); yo = null; claveAgente = null; hayCuenta = false; modo = 'cliente'; borrador = {}; pendiente = null; guardar(); ir('inicio'); }

const F = {
  async idea(f) {
    if (!texto('idea')) { if (cuantos('idea')) avisar('Escribe también en una frase qué necesitas.', 1); return $('idea').focus(); }
    await terminarVoz();
    limpiar('ia');
    if (ia && texto('idea').length > 5) {
      const original = texto('idea'), b = f.querySelector('button'), t = turno; b.textContent = tr('Preparando…');
      const r = await D.ia('aclarar', { texto: original }).catch(() => null);
      if (t != turno) return;   // se fue a otra página mientras tanto
      if (r && texto('idea') == original) {
        Object.assign(borrador, { ia: { original, preguntas: r.preguntas }, idea: [r.titulo, r.detalle].filter(Boolean).join('\n'), cat: r.categoria, presupuesto: numeroTexto(r.presupuesto), plazo: String(r.dias) }); guardar();
      }
    }
    ir('publicar');
  },
  hablar: () => { preguntarle(texto('habla')); },
  async ayuda() {
    const t = texto('duda'); if (!t || !charla) return; const c = charla;
    c.ms.push({ texto: t }); c.espera = 1; limpiar('duda'); dibujarCharla();
    let r; try { r = await D.ia('atender', { charla: c.ms, pedido: c.pedido }); } catch (e) { r = { respuesta: tr(e.visible ? e.message : 'Ahora no puedo responder. Inténtalo de nuevo en un rato.') }; }
    c.espera = 0; c.ms.push({ ia: 1, texto: r?.respuesta || tr('Ahora no puedo responder. Inténtalo de nuevo en un rato.'), persona: r?.persona });
    if (charla == c && $('dlg').open) dibujarCharla();
  },
  enviar() {
    const t = texto('cuantas').replace(',', '.'), n = +t; exigir(/^\d{1,3}(\.\d{1,2})?$/.test(t) && n >= 1 && n <= 100, 'Escribe una cantidad entre 1 y 100.');
    exigir(n <= datos.m.saldo, 'No tienes suficientes.'); exigir(n <= datos.m.quedan, 'Puedes enviar hasta 100 al día. Inténtalo mañana o envía menos.');
    confirmar(`¿Enviar ${fichas(n)} a ${esc(datos.d.nombre)}?`, 'No se puede deshacer.', 'Enviar', 'enviar2', n);
  },
  async contratar() { exigir(texto('pedido') || cuantos('pedido'), 'Cuenta qué necesitas.'); await terminarVoz(); if (!yo) { pendiente = 'contratar-' + vista[1]; guardar(); return ir('entrar'); } modo = 'cliente'; await contratar(vista[1]); },
  async servicio() {
    const h = { que: 'servicio', titulo: texto('stitulo'), categoria: tipoDe('stitulo'), precio: numero('sprecio'), dias: numero('plazo') };
    h.id = await D.pedir('publicar_servicio', { p_titulo: h.titulo, p_detalle: texto('sdetalle'), p_categoria: h.categoria, p_precio: h.precio, p_dias: h.dias });
    limpiar('otroMonto', 'stitulo', 'sdetalle', 'sprecio', 'plazo', 'cat'); publicado(h);
  },
  async agente() {
    const nombre = texto('anombre'); exigir(nombre, 'Ponle un nombre a tu agente.');
    const { id, clave } = await D.pedir('crear_agente', { p_nombre: nombre, p_frase: texto('afrase'), p_habilidades: borrador.habilidades || [] });
    limpiar('anombre', 'afrase', 'habilidades'); if (vista[0] == 'autorizar') return A.autorizar(id);
    claveAgente = { nombre, clave }; await abrir(); scrollTo(0, 0);
  },
  async limites() {
    await D.pedir('limites_agente', { p_id: borrador.limitar, p_compra: borrador.compra, p_trabajo: numero('ltrabajo'), p_mes: numero('lmes') });
    limpiar('limitar', 'compra', 'ltrabajo', 'lmes'); avisar('Límites guardados'); await abrir({ callado: 1 });
  },
  async publicar() {
    exigir(texto('idea').length > 2, cuantos('idea') ? 'Escribe también en una frase qué necesitas.' : 'Escribe qué necesitas.'); await terminarVoz(); exigir(numero('presupuesto') >= MONEDA.min && numero('presupuesto') <= MONEDA.max, 'Pon un presupuesto ' + RANGO); exigir(numero('plazo') >= 1 && numero('plazo') <= 90, 'Elige para cuándo lo necesitas.');
    if (!yo) { pendiente = 'publicar'; guardar(); return ir('entrar'); }
    await publicar();
  },
  async entrar() {
    const c = texto('correo').toLowerCase(), clave = $('clave').value;
    exigir(/^\S+@\S+\.\S+$/.test(c), 'Escribe un correo válido.'); exigir(clave.length >= 8, 'La contraseña debe tener 8 caracteres o más.');
    await D.entrar(c, clave); await trasEntrar();
  },
  async recuperar() {
    const c = texto('correo').toLowerCase(); exigir(/^\S+@\S+\.\S+$/.test(c), 'Escribe un correo válido.');
    exigir((await D.correo('recuperar', { correo: c, idioma })).estado == 'ok', 'Escribe un correo válido.'); enviadoA = c; pintar();
  },
  async clave() {
    const clave = $('clave').value; exigir(clave.length >= 8, 'La contraseña debe tener 8 caracteres o más.');
    const r = await D.correo('cambiar', { huella: vista[1], clave });
    exigir(r.estado != 'vencido', 'Este enlace venció o ya se usó. Pide otro.'); exigir(r.estado == 'ok', 'Usa otra contraseña: esa no es válida o es muy fácil de adivinar.');
    await D.entrar(r.correo, clave); await trasEntrar(); avisar('Tu contraseña cambió');
  },
  async perfil() {
    const nuevo = !yo; if (nuevo) exigir(borrador.acepto, 'Acepta la política de datos para crear tu cuenta.');
    const k = borrador.tipo == 'creador';
    yo = await D.pedir('guardar_perfil', { p_nombre: texto('nombre'), p_tipo: borrador.tipo || 'cliente', p_ciudad: texto('ciudad'), p_frase: k ? texto('frase') : yo?.frase || '', p_sobre: k ? texto('sobre') : yo?.sobre || '', p_habilidades: k ? borrador.habilidades || [] : yo?.habilidades || [] });
    if (modo == 'creador' && !k) modo = 'cliente';
    avisar(nuevo ? 'Tu cuenta está lista' : 'Perfil guardado');
    if (nuevo || pendiente) await seguir(); else ir('perfil');
    if (nuevo) celebrar();
  },
  async ofertar() { await enEncargo('ofertar', { p_precio: numero('precio'), p_dias: numero('dias'), p_mensaje: texto('propuesta') }, 'Oferta enviada'); limpiar('precio', 'dias', 'propuesta'); },
  async entregar() { exigir(texto('entrega'), 'Explica qué entregas.'); exigir(!texto('enlace') || /^https:\/\/\S+$/.test(texto('enlace')), 'El enlace debe empezar por https://'); await enEncargo('entregar', { p_texto: texto('entrega'), p_enlace: texto('enlace'), p_archivos: await subir('entrega') }, 'Trabajo entregado'); limpiar('entrega', 'enlace'); vaciar('entrega'); },
  async cambios() { await enEncargo('pedir_cambios', { p_cambios: texto('cambios') }, 'Cambios pedidos'); limpiar('cambios'); cerrar(); },
  async mensaje() { const t = texto('mensaje'), id = vista[1]; if (!t && !cuantos('mensaje')) return; await D.pedir('enviar_mensaje', { p_id: id, p_texto: t, p_archivos: await subir('mensaje') }); if (vista[1] != id) return; if (texto('mensaje') == t) { limpiar('mensaje'); $('mensaje').value = ''; } vaciar('mensaje'); await abrir({ callado: 1 }); },
  async reportar(f) { const p = f.dataset.v; await D.pedir('reportar', { p_motivo: texto('motivo'), p_encargo: p ? null : vista[1], p_perfil: p || null }); limpiar('motivo'); cerrar(); avisar('Gracias. Revisaremos tu reporte.'); }
};

let tb;
async function buscar() { const t = ++turno, v = V[vista[0]]; try { const d = await v.carga(); if (t != turno) return; datos = d; poner($('res'), v.res(d)); traducir(); } catch (e) { if (t == turno) fallo(e); } }
const ocupado = new WeakSet();
async function hacer(el, boton, f) {
  if (ocupado.has(el)) return;
  ocupado.add(el); if (boton) boton.disabled = true;
  try { await f(); } catch (e) { fallo(e); } finally { ocupado.delete(el); if (boton) boton.disabled = false; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) hacer(b, b, () => A[b.dataset.a](b.dataset.v, b)); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; $('err') && ($('err').textContent = ''); hacer(f, f.querySelector('button:not([type=button])'), () => F[f.dataset.s](f)); });
// En la portada, Enter continúa; Shift+Enter hace un salto de línea.
document.addEventListener('keydown', e => {
  if (e.key != 'Enter' || e.shiftKey || e.isComposing || !e.target.matches('.pide textarea')) return;
  e.preventDefault(); if (!e.repeat) e.target.form.requestSubmit();
});
document.addEventListener('input', e => {
  const c = e.target;
  if (c.id == 'copia') { if (c.files[0]) hacer(c, null, () => A.comprobarHistorial(null, null, c.files[0])); return; }
  if (c.name == 'vendo') { borrador.tipo = c.checked ? 'creador' : 'cliente'; guardar(); pintar(); document.querySelector('[name=vendo]').focus(); return; }
  if (c.name == 'habilidades') { borrador.habilidades = [...document.querySelectorAll('[name=habilidades]:checked')].map(x => x.value); guardar(); return; }
  if (c.id == 'clave') return;   // la contraseña no se guarda
  if (c.name == 'avisos') { hacer(c, c, async () => { try { await D.pedir('elegir_avisos', { p_recibir: c.checked }); } catch (e) { c.checked = !c.checked; throw e; } buzon.avisos = c.checked; avisar(c.checked ? 'Avisos activados' : 'Avisos desactivados'); }); return; }
  if (c.name == 'verClave') { $('clave').type = c.checked ? 'text' : 'password'; return; }
  if (c.name == 'acepto') { borrador.acepto = c.checked; guardar(); return; }
  if (c.id == 'q') { filtro.q = c.value; clearTimeout(tb); tb = setTimeout(buscar, 300); return; }
  if (['presupuesto', 'precio', 'sprecio', 'ltrabajo', 'lmes'].includes(c.id)) { const n = +c.value.replace(/\D/g, '').slice(0, 9); c.value = n ? numeroTexto(n) : ''; }
  if (c.id) { borrador[c.id] = c.value; guardar(); if (['idea', 'stitulo'].includes(c.id)) marcarTipo(); if (['presupuesto', 'sprecio'].includes(c.id)) { marcar(c.id); marcarTrato(); } }
});
addEventListener('hashchange', () => {
  cerrar(); pararPlatica(); clearTimeout(tb); filtro = { cat: 'todo', q: '', quien: ['servicios', 'creadores', 'contratar', 'creador'].includes(ruta()[0]) ? filtro.quien : '' };
  limpiar('precio', 'dias', 'propuesta', 'entrega', 'enlace', 'mensaje', 'cambios', 'motivo', 'cuantas');
  const v = ruta()[0]; claveAgente = null; vaciar('entrega', 'mensaje');
  if (v == 'agentes') limpiar('habilidades', 'limitar');
  if (['perfil', 'editar-perfil'].includes(v) && yo && !pendiente) cargarPerfil();
  if (v != 'recuperar') enviadoA = '';
  if (!['publicar', 'entrar', 'recuperar', 'clave', 'perfil', 'editar-perfil', 'privacidad'].includes(v)) { limpiar('ia', 'cat', 'otroMonto', 'presupuesto', 'sprecio', 'plazo'); if (v != 'contratar') { limpiar('pedido'); vaciar('pedido'); } if (!['inicio', 'publicar'].includes(v)) vaciar('idea'); limpiar('invitado'); pendiente = null; guardar(); }
  abrir(); scrollTo(0, 0);
});
// Mantiene al día la actividad de la portada.
setInterval(async () => {
  if (document.hidden || !$('act') || !datos) return;
  const t = turno; try { const e = await D.pedir('listar_encargos'); if (t == turno && $('act') && !$('act').contains(document.activeElement)) { const antes = new Set(ajenos(datos.e || [], datos.m).map(x => x.id)); datos.e = e; poner($('act'), actividad(ajenos(e, datos.m), antes)); traducir(); } } catch {}
}, D.ritmo * 5);
// Trae ofertas, entregas y mensajes nuevos sin recargar.
setInterval(() => { if (!document.hidden && yo && ['encargo', 'encargos'].includes(vista[0]) && !$('dlg').open && datos && !sonando()) abrir({ callado: 1 }); }, D.ritmo);

addEventListener('pagehide', pararPlatica); document.addEventListener('visibilitychange', () => { if (document.hidden) pararPlatica(); });

// El panel de decisiones se mueve solo.
setInterval(() => { if (!document.hidden && vista[0] == 'decisiones' && datos) abrir({ callado: 1 }); }, D.ritmo * 2);

// Título e idioma del documento, y el aviso fijo de la versión de prueba.
const aviso = $('aviso')?.textContent;
const DESCRIPCION = { es: 'La IA te da herramientas. Creativity te da el trabajo hecho. Pide lo que necesites: lo hacen personas con IA, o sus agentes.', en: 'AI gives you tools. Creativity gives you the finished work. Ask for what you need: people using AI make it, or their agents do.', pt: 'A IA te dá ferramentas. A Creativity te entrega o trabalho pronto. Peça o que precisar: quem faz são pessoas com IA, ou os agentes delas.' };
const TITULO = { es: 'Hola Creativity: pide y recibe el trabajo hecho con IA', en: 'Hola Creativity: ask and get the finished work, made with AI', pt: 'Hola Creativity: peça e receba o trabalho pronto com IA' };
function documento() { document.documentElement.lang = idioma; document.title = TITULO[idioma]; document.querySelector('header .logo').href = '#' + direccion('inicio', idioma); if (aviso) $('aviso').textContent = tr(aviso); document.querySelector('meta[name=description]').content = DESCRIPCION[idioma]; }
// La dirección anterior puede llegar sin conexión segura; así no se puede entrar ni escribir una clave.
if (location.protocol == 'http:' && location.hostname.endsWith('holacreativity.com')) location.replace('https:' + location.href.slice(5));
if (location.hostname == 'localhost') window.sinTraducir = faltan;
// Otro programa manda a la persona aquí para pedirle permiso. Se guarda lo que pide y se limpia la dirección.
if (new URLSearchParams(location.search).has('response_type')) { borrador.app = leerConexion(location.search, D.entradaAgentes); guardar(); history.replaceState(null, '', location.pathname + '#' + direccion('autorizar', idioma)); }
let iniciada = false;
async function iniciar() {
  documento();
  if (!D.lista) { poner($('app'), caja('<h1>Falta conectar la base de datos</h1><p>Completa <code>config.js</code> con los datos del proyecto de Supabase.</p>')); return; }
  try { await cargarCuenta(); } catch (e) { vista = ['inicio']; poner($('app'), caja(`<h1>No pudimos conectar</h1><p>${esc(tr(e.visible ? e.message : 'Inténtalo de nuevo.'))}</p><button class="b" data-a="reintentar">Reintentar</button>`)); return; }
  if (!iniciada) D.alCambiarSesion(() => { if (hayCuenta) fuera(); });
  iniciada = true; await recuperar(borrador.volviendo);
  if (borrador.volviendo) {   // regreso desde Google
    limpiar('volviendo');
    const fallo = new URLSearchParams(location.search).has('error'); if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    if (hayCuenta) return trasEntrar();
    if (fallo) { ir('entrar'); return avisar('No se completó el ingreso con Google.', 1); }
  }
  if (['perfil', 'editar-perfil'].includes(ruta()[0]) && yo && !pendiente) cargarPerfil();
  await abrir();
}
iniciar();
