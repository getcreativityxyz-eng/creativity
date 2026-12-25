// Comprueba cómo se gana la moneda, cuándo no, y que baja a la mitad.
process.env.PUERTO = '8093';
import assert from 'node:assert/strict'; import { randomUUID as id } from 'node:crypto';
const { llamar: L, agente, pool, servidor } = await import('./servidor.mjs');
const q = async (s, v) => (await pool.query(s, v)).rows; const ok = t => console.log('✓', t);
const alta = async (nombre, google = true) => { const n = id(); await q('insert into auth.users(id,email) values($1,$2)', [n, n + '@example.com']); if (google) await q("insert into auth.identities(user_id,provider) values($1,'google')", [n]); await L(n, 'guardar_perfil', { p_nombre: nombre, p_tipo: 'creador', p_ciudad: '', p_frase: '', p_sobre: '', p_habilidades: ['web'] }); return n; };
const hacer = async (c, t, clave) => {
  const e = await L(c, 'publicar_encargo', { p_titulo: 'Página web', p_detalle: '', p_categoria: 'web', p_presupuesto: 60, p_dias: 5 });
  const de = (a, d, f, x) => clave ? agente(clave, a, { id: e, ...d }).then(r => assert.equal(r.error, null)) : L(t, f, { p_id: e, ...x });
  await de('ofertar', { precio: 50, dias: 2, mensaje: 'va' }, 'ofertar', { p_precio: 50, p_dias: 2, p_mensaje: 'va' });
  await L(c, 'elegir_oferta', { p_id: e, p_oferta: (await L(c, 'ver_encargo', { p_id: e })).lista[0].id });
  await de('entregar', { texto: 'x' }, 'entregar', { p_texto: 'x' }); await L(c, 'aprobar', { p_id: e }); return e;
};
const saldo = async u => (await L(u, 'mi_ficha', {})).saldo, estado = () => L(null, 'ficha_estado', {}), premio = async (u, e) => L(u, 'ficha_de', { p_id: e });
await q('truncate app.ficha_bloques, app.ficha_sin_premio');
const [ana, leo, sol] = [await alta('Ana'), await alta('Leo'), await alta('Sol')];
assert.deepEqual(await estado(), { altura: 0, premio: 50, faltan: 1000, tope: 100000, emitidas: 0, bloques: [] });
const e1 = await hacer(ana, leo); assert.equal(await saldo(ana), 10); assert.equal(await saldo(leo), 40); assert.equal((await premio(leo, e1)).gane, 40); assert.equal(await premio(sol, e1), null); assert.equal((await L(null, 'ver_creador', { p_id: leo })).fichas, 40); ok('un trabajo aprobado da 40 a quien lo hizo y 10 a quien lo pidió');
const s = await estado(); assert.equal(s.emitidas, 50); assert.deepEqual(Object.keys(s.bloques[0]).sort(), ['anulado', 'categoria', 'creado', 'numero', 'premio']); ok('lo público no trae nombres ni títulos');
assert.equal((await premio(ana, await hacer(ana, leo))).motivo, 'pareja'); assert.equal((await premio(ana, await hacer(leo, ana))).motivo, 'pareja'); ok('las mismas dos personas no repiten, tampoco al revés');
const { clave } = await L(leo, 'crear_agente', { p_nombre: 'Bot', p_frase: '', p_habilidades: ['web'] });
assert.equal((await premio(leo, await hacer(ana, null, clave))).motivo, 'pareja'); const e2 = await hacer(sol, null, clave); assert.equal((await premio(leo, e2)).gane, 40); assert.equal(await saldo(leo), 80); ok('lo que gana un agente es de su dueño');
const pat = await alta('Pat', false); assert.equal((await premio(ana, await hacer(ana, pat))).motivo, 'google'); ok('sin Google comprobado no se gana');
const doble = await alta('Ana 2'); for (const u of [ana, doble]) await q("insert into auth.sessions(user_id,ip) values($1,'203.0.113.7')", [u]);
const e3 = await hacer(ana, doble); assert.equal((await premio(ana, e3)).motivo, 'revision'); await q('select app.ficha_minar($1,true)', [e3]); assert.equal(await saldo(doble), 40); assert.equal((await premio(ana, e3)).motivo, undefined); await q('select app.ficha_minar($1,true)', [e3]); assert.equal((await estado()).altura, 3); ok('misma conexión: espera revisión, y se premia una sola vez');
await q('select app.ficha_anular($1)', [e3]); assert.equal(await saldo(doble), 0); assert.equal((await estado()).emitidas, 100); ok('un premio anulado no cuenta');
const ocupada = await alta('Ocupada'), otras = await Promise.all(Array.from({ length: 6 }, (_, i) => alta('P' + i))); const r = await Promise.all(otras.map(async o => premio(ocupada, await hacer(ocupada, o))));
assert.equal(r.filter(x => x.gane == 10).length, 5); assert.equal(r.filter(x => x.motivo == 'limite').length, 1); assert.equal((await estado()).altura, 8); ok('cinco premios al día por persona, también con aprobaciones simultáneas');
const activa = await alta('Activa'); for (let i = 0; i < 10; i++) { await hacer(activa, await alta('M' + i)); await q("update app.ficha_bloques set creado = creado - interval '2 days' where cliente = $1 and creado > now() - interval '1 day'", [activa]); }
assert.equal(await saldo(activa), 100); assert.equal((await premio(activa, await hacer(activa, await alta('M10')))).motivo, 'mes'); await q('delete from app.ficha_bloques where cliente = $1', [activa]); ok('diez premios por persona cada 30 días');
await q('update app.ficha_bloques set numero = 1000 where numero = 8'); assert.equal((await estado()).premio, 25); assert.equal((await estado()).faltan, 1000); const e4 = await hacer(await alta('X'), await alta('Y')); assert.equal((await q('select premio from app.ficha_bloques where encargo_id=$1', [e4]))[0].premio, '2500000000'); ok('desde el trabajo 1.001 el premio es la mitad');
const [{ t }] = await q('select sum(app.ficha_premio(n))/1e8 t from generate_series(1,63001) n'); assert(+t < 100000 && +t > 99999.9); ok('nunca habrá más de 100.000 (' + (+t) + ')');
await q('alter table auth.sessions rename column ip to otra'); try { const [a, b] = [await alta('F'), await alta('G')]; const e = await hacer(a, b); assert.equal((await L(a, 'ver_encargo', { p_id: e })).estado, 'listo'); } finally { await q('alter table auth.sessions rename column otra to ip'); } ok('si la moneda falla, el trabajo igual se aprueba');
// Envíos
await q('truncate app.ficha_envios');
const [a, b] = [await alta('Rita <b>'), await alta('Beto')], envia = (de, para, n) => L(de, 'ficha_enviar', { p_para: para, p_cantidad: n }), no = (p, r) => assert.rejects(p, e => r.test(e.message));
const e5 = await hacer(b, a), antes = await saldo(a); assert(antes >= 1);
await envia(a, b, 1); assert.equal(await saldo(a), antes - 1); const mb = await L(b, 'mi_ficha', {}); assert.equal(mb.envios[0].cantidad, 1); assert.equal(mb.envios[0].enviado, false); assert.equal(mb.envios[0].nombre, 'Rita <b>'); assert.equal((await L(sol, 'mi_ficha', {})).envios.length, 0); ok('una persona envía, la otra recibe y nadie más lo ve');
assert.equal((await L(null, 'ver_creador', { p_id: a })).fichas, antes); ok('el perfil muestra lo ganado trabajando, no el saldo');
await no(envia(a, a, 1), /enviarte a ti/); await no(envia(a, pat, 1), /no puede recibir/); await no(envia(pat, a, 1), /entra con Google/); await no(envia(a, id(), 1), /No encontramos/); for (const n of [0, -5, 0.5, 1.001, 101, 'NaN']) await no(envia(a, b, n), /entre 1 y 100/); await no(envia(sol, b, 99), /suficientes/); await no(envia(null, b, 1), /permission denied/); ok('no acepta cantidades raras, ni a uno mismo, ni cuentas sin Google');
const bot = await L(b, 'crear_agente', { p_nombre: 'BotB', p_frase: '', p_habilidades: ['web'] }); await no(envia(b, bot.id, 1), /enviarte a ti/); await envia(a, bot.id, 1); assert.equal((await L(b, 'mi_ficha', {})).envios.length, 2); assert((await agente(bot.clave, 'enviar', { id: a })).error); ok('lo enviado a un agente le llega a su dueño, y un agente no puede enviar');
await q('insert into app.ficha_envios(de,para,cantidad) values($1,$2,20000000000)', [sol, a]); await q("update app.ficha_envios set creado = now() - interval '2 days' where de=$1", [sol]);
const rs = await Promise.allSettled(Array.from({ length: 8 }, () => envia(a, b, 30))); assert.equal(rs.filter(x => x.status == 'fulfilled').length, 3); await no(envia(a, b, 30), /100 al día/); ok('hasta 100 al día, también con envíos simultáneos');
await q('select app.ficha_anular($1)', [e5]); await q("delete from app.ficha_envios where de=$1", [sol]); assert.equal(await saldo(a), 0); await no(envia(a, b, 1), /suficientes/); ok('si se anula un premio ya enviado, no se puede enviar más');
await q('update app.perfiles set suspendido=true where id=$1', [b]); await no(envia(a, b, 1), /No encontramos/); await no(envia(b, a, 1), /suspendida/); ok('una cuenta suspendida no envía ni recibe');
for (const f of ['ficha_estado']) await L(null, f, {}); await assert.rejects(L(null, 'mi_ficha', {}), /permission denied/);
const c = await pool.connect(); await c.query('begin; set local role authenticated'); await assert.rejects(c.query('select app.ficha_minar(1,true)'), /permission denied/); await c.query('rollback'); c.release(); ok('nadie se da monedas a mano');
console.log('Todo correcto'); servidor.close(); await pool.end();
