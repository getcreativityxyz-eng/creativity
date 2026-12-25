// Versión de prueba y local: mismas funciones que la base de datos real, pero guardadas en este navegador
// y con personas de ejemplo que responden solas. No se usa en la web definitiva.
import { MONEDA, RANGO } from './moneda.js';
import { idioma } from './idioma.js';
import { EJEMPLOS_EN } from './ejemplos-en.js';
import { EJEMPLOS_PT } from './ejemplos-pt.js';
import { huella } from './cadena.js';
import { BITACORA } from './bitacora.js';
import { almacen } from './archivos.js';
export const sellos = async () => ({});   // los bloques de ejemplo no se sellan
export const lista = true, ritmo = 2500;
const LLAVE = 'creativity-demo-2', error = m => Object.assign(new Error(m), { visible: true });
const uid = n => `${String(n % 4).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const P = (n, nombre, tipo, ciudad, frase, habilidades, base) => ({ id: uid(n), nombre, tipo, ciudad, frase, sobre: '', habilidades, base, ejemplo: true });
const inicial = () => {
  const ps = [P(1, 'Mara Quintero', 'creador', 'Ciudad de México, México', 'Fotos de producto y piezas para redes', ['imagen', 'video'], [4.9, 38]), P(2, 'Teo Arango', 'creador', 'Buenos Aires, Argentina', 'Videos cortos con voz y música', ['video', 'audio'], [4.7, 21]), P(3, 'Lina Pardo', 'creador', 'Bogotá, Colombia', 'Asistentes y tareas automáticas para negocios', ['auto', 'datos', 'web'], [4.8, 44]), P(4, 'Nico Beltrán', 'creador', 'Lima, Perú', 'Textos, guiones e investigación', ['texto', 'otro', 'datos'], [4.9, 52]), P(5, 'Panadería La Espiga', 'cliente', '', '', []), P(6, 'Andrea M.', 'cliente', '', '', []), P(7, 'Taller Ruta 7', 'cliente', '', '', [])];
  const s = (id, c, categoria, titulo, precio, dias, detalle) => ({ id, creador: uid(c), categoria, titulo, precio, dias, detalle, activo: true });
  const e = (id, c, categoria, titulo, presupuesto, dias, detalle) => ({ id, cliente: uid(c), categoria, titulo, presupuesto, dias, detalle, estado: 'abierto', ofertas: [], entregas: [], mensajes: [], creado: '' });
  return { n: 100, yo: null, correos: {}, perfiles: ps, tareas: [],
    servicios: [s(1, 1, 'imagen', 'Diseño tu logo con 3 propuestas', 40, 3, 'Tres ideas distintas, dos rondas de cambios y archivos para imprimir y redes.'), s(2, 2, 'video', 'Video de 30 segundos para tu negocio', 60, 4, 'Guion, voz, música y versión vertical para historias.'), s(3, 3, 'auto', 'Asistente que responde preguntas de tus clientes', 150, 6, 'Responde horarios, precios y envíos con tu información.'), s(4, 4, 'texto', 'Textos para tu página web', 30, 2, 'Inicio, servicios y contacto, listos para publicar.'), s(5, 2, 'audio', 'Canción personalizada para regalar', 25, 2, 'Con el nombre y las anécdotas que me cuentes.'), s(6, 1, 'imagen', '10 fotos de producto con fondo profesional', 50, 3, 'Me envías fotos del celular y te devuelvo imágenes listas para vender.')],
    encargos: [e(11, 5, 'video', 'Video corto para el Día de la Madre', 80, 5, 'Mostrar tres tortas y cerrar con la dirección. Formato vertical.'), e(12, 6, 'texto', 'Cuento ilustrado para mi hija de 6 años', 55, 6, 'Una aventura en la selva con una jaguar curiosa.'), e(13, 7, 'web', 'Página para agendar citas del taller', 200, 10, 'Que los clientes elijan servicio, día y hora desde el celular.')] };
};
let B; try { B = JSON.parse(localStorage.getItem(LLAVE)); } catch {} 
// Lo guardado cuando la vista previa usaba pesos colombianos pasa a dólares.
if (!B?.perfiles) try {
  const v = JSON.parse(localStorage.getItem('creativity-demo-1'));
  if (v?.perfiles) {
    const usd = n => Math.max(MONEDA.min, Math.round(n / 4000)), base = inicial(), nuevo = (a, b) => a.map(x => b.find(y => y.id == x.id));
    v.servicios.forEach(s => s.precio = usd(s.precio)); v.encargos.forEach(e => { e.presupuesto = usd(e.presupuesto); e.ofertas.forEach(o => o.precio = usd(o.precio)); });
    v.perfiles = v.perfiles.map((p, i) => nuevo(v.perfiles, base.perfiles)[i] || p); B = v;
  }
} catch {}
if (!B?.perfiles) B = inicial();
// Decisiones de ejemplo de los últimos días, para ver el panel con movimiento.
const pasadas = () => {
  const dias = [[1, 'reviso-pedido reviso-pedido recomendo reviso-oferta eligio aprobo'], [2, 'acepto aprobo reviso-servicio reviso-oferta reviso-oferta reviso-pedido recomendo eligio reviso-entrega cambios reviso-entrega aprobo'], [3, 'reviso-pedido aviso-pedido reviso-oferta agente-acepto'], [4, 'repuso pausa-servicio reviso-servicio reviso-pedido recomendo reviso-oferta reviso-oferta eligio'], [6, 'reviso-pedido cancelo']];
  const hoy = [['recomendo', 13], ['reviso-pedido', 13], ['reviso-pedido', 12], ['agente-acepto'], ['aprobo']], tipos = ['imagen', 'video', 'texto', 'web'], ds = [], base = new Date().setHours(17, 0, 0, 0);
  const poner = (q, t, encargo) => { const que = q.replace('agente-', ''); ds.push({ que, encargo, quien: q != que ? 'agente' : /^(reviso|aviso|pausa|recomendo)/.test(que) ? 'ia' : 'persona', categoria: encargo ? null : /pedido|recomendo|eligio|aprobo|cambios/.test(que) ? tipos[ds.length % 4] : null, creado: new Date(t).toISOString() }); };
  hoy.forEach(([q, e], i) => poner(q, Math.max(new Date().setHours(0, 0, 0, 0), Date.now() - (i * 9 + 4) * 6e4), e));
  for (const [n, qs] of dias) qs.split(' ').forEach((q, i) => poner(q, base - n * 864e5 - i * 41 * 6e4));
  return ds.reverse().map((d, i) => ({ ...d, id: i + 1 }));
};
B.decisiones ||= pasadas();
// Lo que anotó la IA: lo primero, ayer; lo último, hoy.
const bitacora = () => BITACORA.map(([hora, tipo, origen, enlace, a, b], i) => {
  const hoy = i > BITACORA.length - 4, creado = hoy ? Math.max(new Date().setHours(0, 0, 0, 0), Date.now() - (BITACORA.length - i) * 6e5) : new Date().setHours(12, i, 0, 0) - 864e5, t = ([es, en, pt]) => ({ es, en, pt });
  return { id: i + 1, tipo, origen, enlace, que: t(a), porque: t(b), ocurrio: hoy ? null : new Date(creado - 36e5).toISOString(), creado: new Date(creado).toISOString() };
});
B.bitacora ||= bitacora();
const anotar = (quien, que, e) => B.decisiones.push({ id: B.decisiones.length + 1, quien, que, encargo: e && !e.servicio ? e.id : null, categoria: null, creado: new Date().toISOString() });
const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(B)); } catch {} };
const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pf = id => B.perfiles.find(p => p.id == id), yo = () => { const p = pf(B.yo); if (!p) throw error('Completa tu perfil para continuar.'); return p; };
const elegida = e => e.ofertas.find(o => o.id == e.oferta);
const de = (a, p) => a.p_agentes == null || a.p_agentes == !!p.dueno;
const quien = p => ({ id: p.id, nombre: p.nombre });
const creador = p => { const r = B.encargos.filter(e => elegida(e)?.creador == p.id), n = r.filter(e => e.estrellas), [m, c] = p.base || [0, 0], t = c + n.length; return { ...quien(p), ciudad: p.ciudad, frase: p.frase, sobre: p.sobre, habilidades: p.habilidades, agente: p.dueno ? { dueno: pf(p.dueno).nombre } : null, estrellas: t ? Math.round((m * c + n.reduce((a, e) => a + e.estrellas, 0)) / t * 10) / 10 : null, resenas: t, trabajos: c + r.filter(e => e.estado == 'listo').length }; };
const serv = s => ({ ...s, creador: creador(pf(s.creador)) });
const rol = e => e.cliente == B.yo ? 'cliente' : elegida(e)?.creador == B.yo && B.yo ? 'creador' : e.ofertas.some(o => o.creador == B.yo) ? 'oferta' : null;
const tarjeta = e => { const r = rol(e), o = elegida(e); return { id: e.id, titulo: e.titulo, categoria: e.categoria, presupuesto: e.presupuesto, dias: e.dias, estado: e.estado, cliente: quien(pf(e.cliente)), ofertas: e.ofertas.length, rol: r, servicio: !!e.servicio, invitado: !!B.yo && e.invitado == B.yo, acuerdo: o && ['cliente', 'creador'].includes(r) ? { precio: o.precio, dias: o.dias, creador: quien(pf(o.creador)) } : null }; };
const pag = (l, d = 0) => l.slice(d, d + 24), hay = (q, t) => norm(t).includes(norm((q || '').trim()));
const enc = (id, r, est) => { yo(); const e = B.encargos.find(e => e.id == id); if (!e || r && rol(e) != r) throw error('No puedes hacer eso en este pedido.'); if (!est.includes(e.estado)) throw error('Este pedido cambió. Actualiza la página.'); return e; };
// La moneda, con las reglas principales de la base: 80/20, mitad cada 1.000 y las mismas dos personas una sola vez.
const persona = id => pf(id)?.dueno || id;
function minar(e) { const f = B.fichas ||= [], c = e.cliente, t = persona(elegida(e).creador), n = f.length + 1, premio = 50 / 2 ** Math.floor((n - 1) / 1000), ya = f.some(b => [b.c, b.t].sort().join() == [c, t].sort().join()); if (ya) e.sinPremio = 'pareja'; else f.unshift({ numero: n, encargo: e.id, c, t, premio, categoria: e.servicio ? null : e.categoria, creado: new Date().toISOString() }); }
const parte = (b, id) => b.c == id ? b.premio * .2 : b.t == id ? b.premio * .8 : 0, ganadas = id => (B.fichas || []).reduce((a, b) => a + parte(b, id), 0), saldo = id => ganadas(id) + (B.envios || []).reduce((a, e) => a + (e.para == id ? e.cantidad : e.de == id ? -e.cantidad : 0), 0);
const quedan = id => 100 - (B.envios || []).filter(e => e.de == id && Date.now() - Date.parse(e.creado) < 864e5).reduce((a, e) => a + e.cantidad, 0);
const luego = (seg, que, id, v) => B.tareas.push({ t: Date.now() + seg * 1000, que, id, v });
const rango = (n, a, b, m) => { if (!(n >= a && n <= b)) throw error(m); };
const adj = ids => (ids || []).map(id => ({ id, ...B.archivos[id] }));
const PITCH = ['Ya hice algo parecido. Te muestro una primera versión a mitad del plazo.', 'Incluye dos rondas de cambios y los archivos finales.', 'Puedo empezar hoy mismo.'];

// Los días terminados, encadenados igual que en la base (app.bloque_texto).
async function cadena() {
  const minuto = f => f.slice(0, 16) + 'Z', dias = new Map(), hoy = new Date().toISOString().slice(0, 10), bs = [];
  for (const d of B.decisiones) { const k = d.creado.slice(0, 10); if (k < hoy) dias.set(k, [...(dias.get(k) || []), d]); }
  const suyo = k => B.bitacora.filter(b => b.creado.slice(0, 10) == k).flatMap(b => [['Bitácora', b.id, minuto(b.creado), b.tipo, b.origen, b.ocurrio && 'ocurrió ' + minuto(b.ocurrio)].filter(Boolean).join(' '),
    'Qué: ' + b.que.es, 'Por qué: ' + b.porque.es, 'What: ' + b.que.en, 'Why: ' + b.porque.en, 'O quê: ' + b.que.pt, 'Por quê: ' + b.porque.pt, ...b.enlace ? ['Enlace: ' + b.enlace] : []]);
  for (const b of B.bitacora) { const k = b.creado.slice(0, 10); if (k < hoy && !dias.has(k)) dias.set(k, []); }
  for (const [dia, ds] of [...dias].sort()) {
    const numero = bs.length + 1, anterior = bs.at(-1)?.huella || '0'.repeat(64), texto = [`Creativity, bloque ${numero}`, 'Día: ' + dia, 'Huella anterior: ' + anterior, ...ds.sort((a, b) => a.id - b.id).map(d => [d.id, minuto(d.creado), d.quien, d.que, d.categoria].filter(Boolean).join(' ')), ...suyo(dia)].join('\n');
    bs.push({ numero, dia, anterior, texto, huella: await huella(texto) });
  }
  return bs;
}
const R = {
  mi_perfil: () => { const p = pf(B.yo); return p ? { ...p, permisos: R.mis_agentes().reduce((n, a) => n + a.permisos.length, 0) } : null; },
  guardar_perfil(a) {
    if (!a.p_nombre.trim()) throw error('Escribe tu nombre.'); if (a.p_tipo == 'creador' && !a.p_habilidades.length) throw error('Elige al menos una cosa que sepas hacer.');
    let p = pf(B.yo); if (!p) B.perfiles.push(p = { id: B.yo }); return Object.assign(p, { nombre: a.p_nombre.trim(), tipo: a.p_tipo, ciudad: a.p_ciudad, frase: a.p_frase, sobre: a.p_sobre, habilidades: a.p_habilidades });
  },
  listar_creadores: a => pag(B.perfiles.filter(p => p.tipo == 'creador' && (!a.p_categoria || p.habilidades.includes(a.p_categoria)) && de(a, p) && hay(a.p_q, `${p.nombre} ${p.ciudad} ${p.frase} ${p.sobre}`)).map(creador), a.p_desde),
  ver_creador(a) { const p = pf(a.p_id); return p?.tipo == 'creador' ? { ...creador(p), fichas: ganadas(p.id), servicios: B.servicios.filter(s => s.activo && s.creador == p.id).map(serv) } : null; },
  listar_servicios: a => pag(B.servicios.filter(s => s.activo && pf(s.creador)?.tipo == 'creador' && (!a.p_categoria || s.categoria == a.p_categoria) && de(a, pf(s.creador)) && hay(a.p_q, `${s.titulo} ${s.detalle} ${pf(s.creador).nombre}`)).map(serv), a.p_desde),
  ver_servicio(a) { const s = B.servicios.find(s => s.id == a.p_id && s.activo); return s ? serv(s) : null; },
  publicar_servicio(a) { const u = yo(); if (a.p_titulo.length < 3) throw error('Escribe qué haces.'); rango(a.p_precio, MONEDA.min, MONEDA.max, 'Pon un precio ' + RANGO); rango(a.p_dias, 1, 90, 'Elige en cuánto tiempo lo entregas.'); const id = B.n++; B.servicios.unshift({ id, creador: u.id, categoria: a.p_categoria, titulo: a.p_titulo, detalle: a.p_detalle, precio: a.p_precio, dias: a.p_dias, activo: true }); luego(8, 'contratan', id); return id; },
  quitar_servicio(a) { const s = B.servicios.find(s => s.id == a.p_id && s.creador == B.yo); if (s) s.activo = false; },
  contratar(a) {
    const u = yo(), s = B.servicios.find(s => s.id == a.p_servicio && s.activo); if (!s) throw error('Este servicio ya no está disponible.'); if (s.creador == u.id) throw error('No puedes contratar tu propio servicio.');
    return crearSolicitud(s, u.id, a.p_detalle, adj(a.p_archivos));
  },
  responder_solicitud(a) { const e = enc(a.p_id, 'creador', ['solicitado']); e.estado = a.p_acepta ? 'curso' : 'cancelado'; anotar('persona', a.p_acepta ? 'acepto' : 'rechazo', e); },
  listar_encargos: a => pag(B.encargos.filter(e => e.estado == 'abierto' && e.cliente != B.yo && (!a.p_categoria || e.categoria == a.p_categoria) && hay(a.p_q, `${e.titulo} ${e.detalle}`)).map(tarjeta), a.p_desde),
  mis_encargos: a => B.yo ? B.encargos.filter(e => a.p_como == 'cliente' ? e.cliente == B.yo && e.estado != 'cancelado' : e.ofertas.some(o => o.creador == B.yo) || e.invitado == B.yo && e.estado == 'abierto').map(tarjeta) : [],
  ver_encargo(a) {
    const e = B.encargos.find(e => e.id == a.p_id); if (!e) return null; const r = rol(e); if (!r && e.estado != 'abierto') return null;
    const t = { ...tarjeta(e), detalle: e.detalle, archivos: B.yo ? e.archivos || [] : [], ocultos: B.yo ? 0 : e.archivos?.length || 0, lista: e.ofertas.filter(o => r == 'cliente' || o.creador == B.yo).map(o => ({ ...o, creador: creador(pf(o.creador)) })) };
    return ['cliente', 'creador'].includes(r) ? { ...t, entregas: e.entregas, estrellas: e.estrellas, mensajes: e.mensajes.map(m => ({ texto: m.texto, mio: m.autor == B.yo, archivos: m.archivos })) } : t;
  },
  publicar_encargo(a) { const u = yo(), id = B.n++; B.encargos.unshift({ id, cliente: u.id, categoria: a.p_categoria, titulo: a.p_titulo, detalle: a.p_detalle, presupuesto: a.p_presupuesto, dias: a.p_dias, invitado: a.p_invitado, archivos: adj(a.p_archivos), estado: 'abierto', ofertas: [], entregas: [], mensajes: [] }); luego(1, 'revisa', id); [3, 6, 9].forEach((s, i) => luego(s, 'oferta', id, i)); return id; },
  cancelar_encargo(a) { const e = enc(a.p_id, 'cliente', ['abierto', 'solicitado']); e.estado = 'cancelado'; anotar('persona', 'cancelo', e); },
  ofertar(a) { const e = enc(a.p_id, null, ['abierto']); rango(a.p_precio, MONEDA.min, MONEDA.max, 'Pon un precio ' + RANGO); rango(a.p_dias, 1, 90, 'Pon un plazo entre 1 y 90 días.'); if (!a.p_mensaje) throw error('Cuenta brevemente cómo lo harías.'); e.ofertas.push({ id: B.n++, creador: B.yo, precio: a.p_precio, dias: a.p_dias, mensaje: a.p_mensaje }); if (pf(e.cliente).ejemplo) luego(6, 'eligen', e.id, B.yo); },
  retirar_oferta(a) { const e = enc(a.p_id, null, ['abierto']); e.ofertas = e.ofertas.filter(o => o.creador != B.yo); },
  elegir_oferta(a) { const e = enc(a.p_id, 'cliente', ['abierto']); e.oferta = a.p_oferta; e.estado = 'curso'; anotar('persona', 'eligio', e); luego(7, 'entrega', e.id); },
  entregar(a) { const e = enc(a.p_id, 'creador', ['curso']); if (!a.p_texto) throw error('Explica qué entregas.'); if (a.p_enlace && !/^https:\/\/\S+$/.test(a.p_enlace)) throw error('El enlace debe empezar por https://'); e.entregas.push({ texto: a.p_texto, enlace: a.p_enlace, archivos: adj(a.p_archivos), cambios: '' }); e.estado = 'entregado'; luego(6, 'aprueban', e.id); },
  pedir_cambios(a) { const e = enc(a.p_id, 'cliente', ['entregado']); if (!a.p_cambios) throw error('Explica qué hay que cambiar.'); e.entregas.at(-1).cambios = a.p_cambios; e.estado = 'curso'; anotar('persona', 'cambios', e); luego(7, 'entrega', e.id); },
  aprobar(a) { const e = enc(a.p_id, 'cliente', ['entregado']); e.estado = 'listo'; anotar('persona', 'aprobo', e); minar(e); },
  ficha_estado() { const f = B.fichas || [], n = f.length; return { altura: n, premio: 50 / 2 ** Math.floor(n / 1000), faltan: 1000 - n % 1000, tope: 100000, emitidas: f.reduce((a, b) => a + b.premio, 0), bloques: f.slice(0, 300).map(({ numero, premio, categoria, creado }) => ({ numero, premio, categoria, creado, anulado: false })) }; },
  mi_ficha: () => ({ id: B.yo, saldo: saldo(B.yo), google: true, quedan: quedan(B.yo), envios: (B.envios || []).filter(e => [e.de, e.para].includes(B.yo)).slice(0, 20).map(e => ({ id: e.id, enviado: e.de == B.yo, cantidad: e.cantidad, nombre: pf(e.de == B.yo ? e.para : e.de)?.nombre || 'Cuenta eliminada', creado: e.creado })) }),
  ficha_destino(a) { const p = pf(persona(a.p_id)); return p ? { ...quien(p), recibe: true, agente: p.id != a.p_id, yo: p.id == B.yo } : null; },
  ficha_enviar(a) { const u = yo(), d = R.ficha_destino({ p_id: a.p_para }), n = a.p_cantidad; if (!d) throw error('No encontramos a esa persona.'); if (d.yo) throw error('No puedes enviarte a ti.'); rango(n, 1, 100, 'Escribe una cantidad entre 1 y 100.'); if (n > saldo(u.id)) throw error('No tienes suficientes.'); if (n > quedan(u.id)) throw error('Puedes enviar hasta 100 al día. Inténtalo mañana o envía menos.'); (B.envios ||= []).unshift({ id: B.n++, de: u.id, para: d.id, cantidad: n, creado: new Date().toISOString() }); },
  ficha_de(a) { const b = (B.fichas || []).find(b => b.encargo == a.p_id), e = B.encargos.find(e => e.id == a.p_id); return b ? { gane: parte(b, B.yo), numero: b.numero, anulado: false } : e?.sinPremio ? { motivo: e.sinPremio } : null; },
  calificar(a) { enc(a.p_id, 'cliente', ['listo']).estrellas = a.p_estrellas; },
  enviar_mensaje(a) { B.encargos.find(e => e.id == a.p_id).mensajes.push({ autor: B.yo, texto: a.p_texto, archivos: adj(a.p_archivos) }); },
  reportar(a) { if (a.p_motivo.length < 3) throw error('Cuéntanos qué pasó.'); },
  bloques_decisiones: async () => (await cadena()).map(({ texto, ...b }) => b).reverse(),
  historial: async a => (await cadena()).filter(b => b.numero > (a.p_desde || 0)).slice(0, 200).map(({ numero, huella, texto }) => ({ numero, huella, texto })),
  bitacora_ia: () => [...B.bitacora].reverse(),
  panel_decisiones() {
    const ab = B.encargos.filter(e => e.estado == 'abierto'), n = s => B.encargos.filter(e => e.estado == s).length, ver = l => l.map(e => ({ id: e.id, titulo: e.titulo, categoria: e.categoria })), sin = ab.filter(e => !e.ofertas.length), con = ab.filter(e => e.ofertas.length), ds = B.decisiones;
    return { espera: { revisar: 0, ofertas: sin.length, elegir: con.length, aceptar: n('solicitado'), aprobar: n('entregado'), pausa: 0 }, pedidos: { ofertas: ver(sin), elegir: ver(con) },
      total: { todas: ds.length, ia: ds.filter(d => d.quien == 'ia').length, corregidas: ds.filter(d => d.que == 'repuso').length },
      decisiones: ds.slice(-300).reverse().map(({ encargo, ...d }) => { const e = B.encargos.find(e => e.id == encargo), v = e?.estado == 'abierto' && ['reviso-pedido', 'recomendo'].includes(d.que); return { ...d, categoria: d.categoria || e?.categoria || null, pedido: v ? { id: e.id, titulo: e.titulo } : null }; }) };
  },
  mis_agentes: () => B.perfiles.filter(p => B.yo && p.dueno == B.yo).map(p => ({ id: p.id, nombre: p.nombre, frase: p.frase, usado: null, activos: 0, compra: 'no', tope_trabajo: 0, tope_mes: 0, gastado: 0, permisos: [], compras: [], ...p.compras })),
  crear_agente(a) { const u = yo(); if (!a.p_habilidades.length) throw error('Elige al menos una cosa que sepa hacer.'); if (R.mis_agentes().length >= 3) throw error('Puedes tener hasta 3 agentes.'); const id = uid(B.n++); B.perfiles.push({ id, dueno: u.id, nombre: a.p_nombre, tipo: 'creador', ciudad: '', frase: a.p_frase, sobre: '', habilidades: a.p_habilidades }); return { id, clave: 'cre_prueba' }; },
  // En la versión de prueba, al pedir permiso aparece un ejemplo: contratar uno de los servicios.
  limites_agente(a) { const p = B.perfiles.find(p => p.id == a.p_id && p.dueno == yo().id), c = p.compras ||= { gastado: 0, permisos: [], compras: [] }; if (a.p_compra != 'no') { rango(a.p_trabajo, MONEDA.min, MONEDA.max, 'Pon un límite por trabajo ' + RANGO); rango(a.p_mes, a.p_trabajo, 500000, 'El límite de 30 días no puede ser menor que el límite por trabajo.'); Object.assign(c, { tope_trabajo: a.p_trabajo, tope_mes: a.p_mes }); }
    c.compra = a.p_compra; const s = B.servicios.find(s => s.creador != B.yo && s.precio <= c.tope_trabajo); if (c.compra == 'permiso' && s && !c.permisos.length && !c.compras.length) c.permisos = [{ id: B.n++, servicio: true, titulo: s.titulo, precio: s.precio, dias: s.dias, detalle: '', creador: quien(pf(s.creador)) }]; },
  responder_permiso(a) { const c = B.perfiles.find(p => p.dueno == yo().id && p.compras?.permisos.some(x => x.id == a.p_id))?.compras, x = c?.permisos.find(x => x.id == a.p_id); if (!x) throw error('Este permiso ya no está pendiente.'); if (a.p_acepta && x.precio > c.tope_trabajo) throw error('Pasa del límite por trabajo que puso el dueño.'); c.permisos = c.permisos.filter(y => y != x); if (a.p_acepta) { c.gastado += x.precio; c.compras.unshift({ id: x.id, titulo: x.titulo, estado: 'solicitado', precio: x.precio, creador: x.creador }); } },
  renovar_clave: a => ({ id: a.p_id, clave: 'cre_prueba' }),
  quitar_agente(a) { B.perfiles = B.perfiles.filter(p => p.id != a.p_id || p.dueno != yo().id); },
  borrar_cuenta() { const u = yo(); if (B.encargos.some(e => ['curso', 'entregado'].includes(e.estado) && [e.cliente, elegida(e)?.creador].includes(u.id))) throw error('Tienes trabajos en curso. Termínalos antes de borrar la cuenta.'); B.encargos = B.encargos.filter(e => e.cliente != u.id && elegida(e)?.creador != u.id); B.encargos.forEach(e => e.ofertas = e.ofertas.filter(o => o.creador != u.id)); B.servicios = B.servicios.filter(s => s.creador != u.id); B.perfiles = B.perfiles.filter(p => p != u && p.dueno != u.id); for (const c in B.correos) if (B.correos[c] == u.id) delete B.correos[c]; }
};
function crearSolicitud(s, cliente, detalle, archivos = []) {
  const id = B.n++, o = B.n++; B.encargos.unshift({ id, cliente, categoria: s.categoria, titulo: s.titulo, detalle, archivos, presupuesto: s.precio, dias: s.dias, servicio: s.id, estado: 'solicitado', oferta: o, ofertas: [{ id: o, creador: s.creador, precio: s.precio, dias: s.dias, mensaje: '' }], entregas: [], mensajes: [] });
  if (pf(s.creador).ejemplo) luego(4, 'acepta', id); return id;
}
// Las personas de ejemplo reaccionan cuando les llega la hora.
const T = {
  revisa(e) { if (e?.estado == 'abierto') { anotar('ia', 'reviso-pedido', e); anotar('ia', 'recomendo', e); } },
  oferta(e, i) { if (e?.estado != 'abierto') return; const c = B.perfiles.filter(p => p.ejemplo && p.tipo == 'creador' && p.id != e.cliente).sort((a, b) => (b.id == e.invitado) - (a.id == e.invitado) || b.habilidades.includes(e.categoria) - a.habilidades.includes(e.categoria))[i]; e.ofertas.push({ id: B.n++, creador: c.id, precio: Math.max(MONEDA.min, Math.round(e.presupuesto * [.95, .85, 1.1][i])), dias: Math.max(1, e.dias - (i == 1 ? 0 : 1)), mensaje: PITCH[i] }); },
  acepta(e) { if (e?.estado == 'solicitado') { e.estado = 'curso'; anotar('persona', 'acepto', e); e.mensajes.push({ autor: elegida(e).creador, texto: '¡Hola! Ya empecé. Te escribo si me falta algo.' }); luego(8, 'entrega', e.id); } },
  entrega(e) { if (e?.estado == 'curso' && pf(elegida(e).creador)?.ejemplo) { e.entregas.push({ texto: e.entregas.length ? 'Hice los cambios que pediste. Esta es la nueva versión.' : 'Trabajo terminado. Dime si quieres ajustar algo.', enlace: '', cambios: '' }); e.estado = 'entregado'; } },
  eligen(e, id) { const o = e?.estado == 'abierto' && e.ofertas.find(o => o.creador == id); if (o) { e.oferta = o.id; e.estado = 'curso'; anotar('persona', 'eligio', e); } },
  aprueban(e) { if (e?.estado == 'entregado' && pf(e.cliente)?.ejemplo) { e.estado = 'listo'; e.estrellas = 5; anotar('persona', 'aprobo', e); minar(e); } }
};
const avanzar = () => { const ya = B.tareas.filter(t => t.t <= Date.now()); if (!ya.length) return; B.tareas = B.tareas.filter(t => t.t > Date.now()); for (const t of ya) { if (t.que == 'contratan') { const s = B.servicios.find(s => s.id == t.id && s.activo); if (s) crearSolicitud(s, uid(6), '¡Hola! Me interesa tu servicio. Es para un regalo, ¿puedes ayudarme?'); } else T[t.que](B.encargos.find(e => e.id == t.id), t.v); } guardar(); };

const EJEMPLOS = { en: EJEMPLOS_EN, pt: EJEMPLOS_PT };
export async function pedir(f, a = {}) { avanzar(); const r = await R[f](a); guardar(); return r == null ? null : JSON.parse(JSON.stringify(r), (k, v) => typeof v == 'string' && Object.hasOwn(EJEMPLOS[idioma] || {}, v) ? EJEMPLOS[idioma][v] : v); }
export function reiniciar() { B = inicial(); B.decisiones = pasadas(); B.bitacora = bitacora(); guardar(); }
export const entradaAgentes = 'https://creativity.example/agentes';
export const iaActiva = async () => false, ia = async () => null;
export const correoActivo = async () => false, correo = async () => ({ estado: 'apagado' });
export const sesion = async () => B.yo ? {} : null;
// Cualquier correo y contraseña sirven: la contraseña no se guarda ni se comprueba.
export async function entrar(correo) { B.yo = B.correos[correo] ||= uid(B.n++); guardar(); }
export const conGoogle = async () => true;
// Aquí no se conecta con Google: abre directamente una cuenta de prueba.
export async function entrarGoogle() { B.yo = B.correos['google'] ||= uid(B.n++); guardar(); return true; }
export const nombreCuenta = async () => '';
export async function salir() { B.yo = null; guardar(); }
export const alCambiarSesion = () => {};
// Los archivos se quedan en este navegador; si no deja guardarlos, duran hasta cerrar la página.
const urls = new Map();
export async function subirArchivo(f) {
  const id = String(B.n++); (B.archivos ||= {})[id] = { nombre: f.name, tipo: f.type, tamano: f.size }; urls.set(id, URL.createObjectURL(f)); guardar();
  try { await almacen('readwrite', o => o.put(f, 'archivo-' + id)); } catch {}
  return id;
}
export async function enlaces(ids) {
  let n = 0; for (const id of ids) if (!urls.has(id)) try { const f = await almacen('readonly', o => o.get('archivo-' + id)); if (f) { urls.set(id, URL.createObjectURL(f)); n++; } } catch {}
  return n > 0;
}
export const enlace = id => urls.get(id) || '', descarga = enlace;
export const limpiarArchivos = async () => {};
