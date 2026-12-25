// Imita la API de Supabase (cuentas y funciones) sobre un Postgres local, solo para pruebas.
import http from 'node:http'; import { randomBytes } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import pg from 'pg';
import { atender } from '../supabase/functions/agentes/mcp.ts'; import { conexion } from '../supabase/functions/agentes/conexion.ts'; import { crear } from '../supabase/functions/ia/ia.ts'; import { crear as crearCorreo } from '../supabase/functions/correo/correo.ts'; import Anthropic from '@anthropic-ai/sdk';
const raiz = path.resolve(import.meta.dirname, '../sitio'), puerto = +process.env.PUERTO || 8099;
export const pool = new pg.Pool({ database: process.env.PGDATABASE || 'crea' });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const tipos = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const usuario = r => { try { return JSON.parse(Buffer.from(r.headers.authorization.split('.')[1], 'base64url')).sub || null; } catch { return null; } };
export const llamar = async (sub, fn, args) => {
  if (!/^\w+$/.test(fn)) throw new Error('nombre');
  const c = await pool.connect();
  try {
    await c.query('begin'); await c.query(`set local role ${sub ? 'authenticated' : 'anon'}`);
    await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub })]);
    const k = Object.keys(args), r = await c.query(`select public.${fn}(${k.map((x, i) => `${x.replace(/\W/g, '')} => $${i + 1}`)}) v`, Object.values(args));
    await c.query('commit'); return /^\d+$/.test(r.rows[0].v) && typeof r.rows[0].v == 'string' ? +r.rows[0].v : r.rows[0].v;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
};
// Los agentes entran con su clave: la función de Supabase llama a la base con el papel de servicio.
export const agente = async (clave, accion, datos) => {
  const c = await pool.connect();
  try { await c.query('begin'); await c.query('set local role service_role'); const r = await c.query('select public.usar_agente($1,$2,$3) v', [clave, accion, JSON.stringify(datos)]); await c.query('commit'); return { data: r.rows[0].v, error: null }; }
  catch (e) { await c.query('rollback'); return { data: null, error: { code: e.code, message: e.message } }; } finally { c.release(); }
};
// La IA usa el SDK de verdad contra un modelo de mentira: cada prueba pone en modelo.responder lo que contestaría.
export const modelo = { responder: () => ({}), pedidos: [] }, pendientes = [];
const servicio = async (f, d = {}) => { const c = await pool.connect(); try { await c.query('begin'); await c.query('set local role service_role'); const k = Object.keys(d), r = await c.query(`select public.${f}(${k.map((x, i) => `${x} => $${i + 1}`)}) v`, Object.values(d).map(x => Array.isArray(x) ? JSON.stringify(x) : x)); await c.query('commit'); return { data: r.rows[0].v, error: null }; } catch (e) { await c.query('rollback'); return { data: null, error: e }; } finally { c.release(); } };
const falso = async (_, o) => { const p = JSON.parse(o.body); modelo.pedidos.push(p); const r = await modelo.responder(p); return new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: p.model, stop_reason: r.parar || 'end_turn', stop_sequence: null, content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(r) }], usage: { input_tokens: 1000, output_tokens: 100 } }), { headers: { 'content-type': 'application/json' } }); };
export const ia = crear({ servicio, publico: async (f, d) => { try { return { data: await llamar(null, f, d), error: null }; } catch (e) { return { data: null, error: e }; } }, modelo: 'claude-opus-5-6', origenes: ['http://localhost'], claude: new Anthropic({ apiKey: 'prueba', maxRetries: 0, fetch: falso }), despues: p => pendientes.push(p),
  persona: t => { const sub = t.split('.').length == 3 ? usuario({ headers: { authorization: 'Bearer ' + t } }) : null; return { id: async () => sub, rpc: async (f, d) => { try { return { data: await llamar(sub, f, d), error: null }; } catch (e) { return { data: null, error: e }; } } }; } });
// Los correos no salen: quedan en buzon.mensajes. Las huellas de un solo uso imitan a las de Supabase.
export const buzon = { mensajes: [], falla: false }; const huellas = new Map();
export const correo = crearCorreo({ servicio, web: `http://localhost:${puerto}`, url: `http://localhost:${puerto}/functions/v1/correo`, origenes: ['http://localhost'], pausa: 0, despues: p => pendientes.push(p),
  cuenta: async t => { const sub = usuario({ headers: { authorization: 'Bearer ' + t } }), u = sub && (await pool.query('select * from auth.users where id=$1', [sub])).rows[0]; return u ? { id: u.id, correo: u.email, comprobado: !u.raw_app_meta_data.correo_sin_verificar } : null; },
  enlace: async (tipo, c) => { const h = randomBytes(28).toString('hex'); huellas.set(h, { tipo, c }); return h; },
  canjear: async (tipo, h) => { const x = huellas.get(h); huellas.delete(h); return x?.tipo == tipo ? (await pool.query('select id, email correo from auth.users where email=$1', [x.c])).rows[0] ?? null : null; },
  clave: async (id, c) => c != 'contraseña-debil' && !!(await pool.query('update auth.users set encrypted_password=$2 where id=$1', [id, c])).rowCount,
  enviar: async c => { if (buzon.falla) return false; buzon.mensajes.push(c); return true; } });
// Storage: las reglas son las de la migración; el contenido queda en memoria.
const guardados = new Map();
export const comoPersona = async (sub, sql, datos) => { const c = await pool.connect(); try { await c.query('begin'); await c.query(`set local role ${sub ? 'authenticated' : 'anon'}`); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub })]); const r = await c.query(sql, datos); await c.query('commit'); return r.rows; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); } };
async function almacen(q, s, u, crudo, json) {
  const p = u.pathname.slice(11), sub = usuario(q);
  if (q.method == 'GET') { const g = guardados.get(p.split('/').pop()); if (!g) return json(404, {}); s.writeHead(200, { 'content-type': g.tipo, 'content-length': g.b.length, ...(u.searchParams.has('download') && { 'content-disposition': 'attachment; filename="x"' }) }); return s.end(g.b); }
  if (p == '/object/sign/archivos') { const hay = (await comoPersona(sub, "select name from storage.objects where bucket_id='archivos'")).map(r => r.name); return json(200, JSON.parse(crudo).paths.map(path => hay.includes(path) ? { path, error: null, signedURL: `/object/sign/archivos/${path}?token=x` } : { path, error: 'no', signedURL: null })); }
  if (q.method == 'DELETE') { const r = await comoPersona(sub, "delete from storage.objects where bucket_id='archivos' and name = any($1) returning name", [JSON.parse(crudo).prefixes]); r.forEach(x => guardados.delete(x.name)); return json(200, r); }
  const f = [...(await new Response(crudo, { headers: { 'content-type': q.headers['content-type'] } }).formData()).values()].find(x => x instanceof Blob), b = Buffer.from(await f.arrayBuffer()), n = p.split('/').pop();
  await comoPersona(sub, "insert into storage.objects(bucket_id,name,owner_id,metadata) values('archivos',$1,$2,$3)", [n, sub, { size: b.length, mimetype: f.type }]); guardados.set(n, { b, tipo: f.type }); json(200, { Id: n, Key: 'archivos/' + n });
}
export const negar = { si: false };
export const servidor = http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), json = (n, o) => { s.writeHead(n, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
  const trozos = []; for await (const x of q) trozos.push(x); const crudo = Buffer.concat(trozos);
  if (u.pathname.startsWith('/storage/v1/')) return almacen(q, s, u, crudo, json).catch(e => json(e.code == '42501' ? 403 : 400, { statusCode: '400', error: e.code, message: e.message }));
  const cuerpo = crudo.toString();
  if (/^\/functions\/v1\/agentes(\/|$)/.test(u.pathname)) { const p = new Request(u, { method: q.method, headers: q.headers, body: q.method == 'POST' ? cuerpo : undefined }), recurso = `http://localhost:${puerto}/functions/v1/agentes`, r = await conexion(p, recurso, (p_codigo, p_cliente, p_destino, p_verificador) => servicio('canjear_codigo', { p_codigo, p_cliente, p_destino, p_verificador })) ?? await atender(p, recurso, agente, async ids => Object.fromEntries(ids.map(i => [i, `http://localhost:${puerto}/storage/v1/object/sign/archivos/${i}?token=x`]))); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text()); }
  if (u.pathname == '/functions/v1/ia') { const r = await ia(new Request(u, { method: q.method, headers: q.headers, body: q.method == 'POST' ? cuerpo : undefined })); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text()); }
  if (u.pathname == '/functions/v1/correo') { const r = await correo(new Request(u, { method: q.method, headers: q.headers, body: q.method == 'POST' ? cuerpo : undefined })); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text()); }
  const d = cuerpo ? JSON.parse(cuerpo) : {};
  try {
    if (u.pathname == '/functions/v1/registro') {
      if (!(await pool.query('select public.permitir_registro($1) v', [String(Math.random())])).rows[0].v) return json(200, { estado: 'espera' });
      const r = await pool.query('insert into auth.users(email,encrypted_password,raw_app_meta_data) values($1,$2,$3) on conflict do nothing', [d.correo, d.clave, { correo_sin_verificar: true }]);
      return json(200, { estado: r.rowCount ? 'creada' : 'existe' });
    }
    if (u.pathname == '/auth/v1/settings') return json(200, { external: { google: true } });
    if (u.pathname == '/auth/v1/token' && u.searchParams.get('grant_type') == 'password') {
      const x = (await pool.query('select id,email from auth.users where email=$1 and encrypted_password=$2', [d.email, d.password])).rows[0], exp = Math.floor(Date.now() / 1000) + 3600;
      if (!x) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return json(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: x.id, exp })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: x.id, email: x.email, aud: 'authenticated' } });
    }
    if (u.pathname == '/auth/v1/authorize') { s.writeHead(302, { location: u.searchParams.get('redirect_to') + (negar.si ? '?error=access_denied' : '?code=abc') }); return s.end(); }
    if (u.pathname == '/auth/v1/token' && u.searchParams.get('grant_type') == 'pkce') {
      const correo = `google${Date.now()}@example.com`, x = (await pool.query('insert into auth.users(email) values($1) returning id', [correo])).rows[0], exp = Math.floor(Date.now() / 1000) + 3600;
      return json(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: x.id, exp })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: x.id, email: correo, aud: 'authenticated', user_metadata: { full_name: 'Gabi Google' } } });
    }
    if (u.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (u.pathname.startsWith('/rest/v1/rpc/')) { try { return json(200, await llamar(usuario(q), u.pathname.slice(13), d)); } catch (e) { return json(e.code == '42501' ? 403 : 400, { code: e.code, message: e.message }); } }
    if (u.pathname == '/config.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(`export const CONFIG={supabaseUrl:'http://localhost:${puerto}',supabaseClave:'prueba',responsable:'Prueba',contacto:'prueba@example.com'}`); }
    const f = path.join(raiz, u.pathname == '/' ? 'index.html' : path.normalize(u.pathname)); if (!f.startsWith(raiz) || !fs.existsSync(f)) return json(404, {});
    s.writeHead(200, { 'content-type': tipos[f.split('.').pop()] || 'text/plain' }); s.end(f.endsWith('index.html') ? fs.readFileSync(f, 'utf8').replaceAll('https://*.supabase.co', 'http://localhost:*') : fs.readFileSync(f));
  } catch (e) { console.error(e); json(500, {}); }
}).listen(puerto);
