// Comprueba reglas y permisos llamando a la base de datos como distintas personas.
process.env.PUERTO = '8098';
import assert from 'node:assert/strict'; import { randomUUID as id } from 'node:crypto';
const { llamar: L, pool, servidor } = await import('./servidor.mjs');
const n = {}; for (const k of ['ana', 'leo', 'sol', 'otro']) { n[k] = id(); await pool.query('insert into auth.users(id,email) values($1,$2)', [n[k], n[k] + '@example.com']); }
const mal = async (p, r) => assert.rejects(p, e => r.test(e.message) || (console.log('esperaba', r, 'llegó', e.message), false));
const P = (u, t, h = []) => L(n[u], 'guardar_perfil', { p_nombre: u, p_tipo: t, p_ciudad: '', p_frase: '', p_sobre: '', p_habilidades: h });
let k = 0; const ok = t => { k++; console.log('✓', t); };
await mal(L(null, 'mi_perfil', {}), /permission denied/); await mal(L(n.ana, 'publicar_encargo', { p_titulo: 'abc', p_detalle: '', p_categoria: 'web', p_presupuesto: 50, p_dias: 2 }), /Completa tu perfil/); ok('sin sesión o perfil no se puede actuar');
await P('ana', 'cliente'); await mal(P('leo', 'creador'), /al menos una/); await P('leo', 'creador', ['web', 'x']); await P('sol', 'creador', ['audio']); await P('otro', 'cliente');
for (const t of ['perfiles', 'encargos', 'mensajes']) { const c = await pool.connect(); await c.query('begin;set local role authenticated'); await mal(c.query('select * from app.' + t), /permission denied/); await c.query('rollback'); c.release(); } ok('las tablas no se leen directamente');
const pub = (u, x = {}) => L(n[u], 'publicar_encargo', { p_titulo: 'Página web', p_detalle: 'd', p_categoria: 'web', p_presupuesto: 60, p_dias: 5, ...x });
await mal(pub('ana', { p_presupuesto: 4 }), /presupuesto/); await mal(pub('ana', { p_presupuesto: 50001 }), /presupuesto/); await mal(pub('ana', { p_dias: 0 }), /plazo/);
const e = await pub('ana'), of = (u, p = 45) => L(n[u], 'ofertar', { p_id: e, p_precio: p, p_dias: 3, p_mensaje: 'hola' });
await mal(of('ana'), /creador/); await of('leo'); await mal(of('leo'), /Ya enviaste/); await of('sol', 30);
const ver = (u, i = e) => L(u && n[u], 'ver_encargo', { p_id: i });
assert.equal((await ver('ana')).lista.length, 2); assert.equal((await ver('leo')).lista.length, 1); assert.equal((await ver(null)).lista.length, 0); assert.equal((await ver('otro')).mensajes, undefined); ok('cada creador solo ve su oferta');
const o = (await ver('leo')).lista[0].id; await mal(L(n.leo, 'elegir_oferta', { p_id: e, p_oferta: o }), /No puedes/); await mal(L(n.ana, 'entregar', { p_id: e, p_texto: 'x' }), /No puedes/);
await L(n.ana, 'elegir_oferta', { p_id: e, p_oferta: o }); await mal(L(n.ana, 'elegir_oferta', { p_id: e, p_oferta: o }), /cambió/); await mal(L(n.sol, 'retirar_oferta', { p_id: e }), /Ya no/);
assert.equal(await ver(null), null); assert.equal(await ver('otro'), null); assert.equal((await ver('sol')).acuerdo, null); assert.equal((await ver('sol')).mensajes, undefined); ok('en curso solo lo ven sus partes');
await mal(L(n.sol, 'enviar_mensaje', { p_id: e, p_texto: 'x' }), /No puedes/); await L(n.leo, 'enviar_mensaje', { p_id: e, p_texto: 'hola' });
await mal(L(n.leo, 'entregar', { p_id: e, p_texto: 'x', p_enlace: 'javascript:alert(1)' }), /https/); await mal(L(n.ana, 'aprobar', { p_id: e }), /cambió/);
await L(n.leo, 'entregar', { p_id: e, p_texto: 'v1', p_enlace: 'https://example.com/a' }); await L(n.ana, 'pedir_cambios', { p_id: e, p_cambios: 'más' }); await L(n.leo, 'entregar', { p_id: e, p_texto: 'v2' });
await mal(L(n.leo, 'aprobar', { p_id: e }), /No puedes/); await mal(L(n.ana, 'calificar', { p_id: e, p_estrellas: 5 }), /cambió/); await mal(L(n.ana, 'borrar_cuenta', {}), /en curso/); await L(n.ana, 'aprobar', { p_id: e });
await mal(L(n.leo, 'calificar', { p_id: e, p_estrellas: 5 }), /No puedes/); await L(n.ana, 'calificar', { p_id: e, p_estrellas: 4 }); assert.equal((await L(null, 'ver_creador', { p_id: n.leo })).estrellas, 4); ok('entrega, cambios, aprobación y calificación');
await mal(L(n.ana, 'publicar_servicio', { p_titulo: 'abc', p_detalle: '', p_categoria: 'web', p_precio: 50, p_dias: 2 }), /creador/);
const s = await L(n.leo, 'publicar_servicio', { p_titulo: 'Tu página', p_detalle: '', p_categoria: 'web', p_precio: 50, p_dias: 2 }), con = u => L(n[u], 'contratar', { p_servicio: s, p_detalle: 'para mi café' });
await mal(con('leo'), /propio/); const c1 = await con('ana'), c2 = await con('ana'), re = (u, i, a) => L(n[u], 'responder_solicitud', { p_id: i, p_acepta: a });
assert.equal(await ver('sol', c1), null); await mal(re('ana', c1, true), /No puedes/); await mal(re('sol', c1, true), /No puedes/); await re('leo', c1, true); await mal(re('leo', c1, false), /cambió/); assert.equal((await ver('ana', c1)).estado, 'curso'); await L(n.ana, 'cancelar_encargo', { p_id: c2 }); await mal(L(n.ana, 'cancelar_encargo', { p_id: c1 }), /cambió/);
await mal(L(n.sol, 'quitar_servicio', { p_id: s }), /No encontramos/); await L(n.leo, 'quitar_servicio', { p_id: s }); await mal(con('otro'), /disponible/); ok('contratar un servicio');
const e2 = await pub('ana'); const r = await Promise.allSettled(Array.from({ length: 6 }, () => L(n.sol, 'ofertar', { p_id: e2, p_precio: 20, p_dias: 1, p_mensaje: 'x' }))); assert.equal(r.filter(x => x.status == 'fulfilled').length, 1); ok('ofertas simultáneas no se duplican');
const c = await con2(); async function con2() { const s2 = await L(n.sol, 'publicar_servicio', { p_titulo: 'Canción', p_detalle: '', p_categoria: 'audio', p_precio: 50, p_dias: 2 }); return L(n.ana, 'contratar', { p_servicio: s2, p_detalle: 'x' }); }
await L(n.sol, 'borrar_cuenta', {}); assert.equal((await ver('ana', c)).estado, 'cancelado'); assert.equal((await pool.query('select count(*)::int c from auth.users where id=$1', [n.sol])).rows[0].c, 0); assert.equal((await ver('ana', e2)).lista.length, 0); assert.equal(await L(null, 'ver_creador', { p_id: n.sol }), null); ok('borrar la cuenta anonimiza y cancela');
await pool.query('update app.perfiles set suspendido=true where id=$1', [n.leo]); await mal(L(n.leo, 'enviar_mensaje', { p_id: c1, p_texto: 'x' }), /suspendida/); ok('una cuenta suspendida no actúa');
console.log(k + ' grupos de pruebas correctos'); servidor.close(); await pool.end();
