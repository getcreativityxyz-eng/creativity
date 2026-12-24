// Única puerta entre la web y Supabase: sesión y funciones de la base de datos.
import { CONFIG } from './config.js';

export const ritmo = 12000; // cada cuánto se buscan novedades, en milisegundos
export const lista = !!(CONFIG.supabaseUrl && CONFIG.supabaseClave);
const sb = lista ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseClave, { auth: { flowType: 'pkce' } }) : null;

const SIN_CONEXION = 'No pudimos completar esto. Revisa tu conexión e inténtalo de nuevo.';
const error = m => Object.assign(new Error(m), { visible: true });

export async function pedir(funcion, args = {}) {
  const { data, error: e } = await sb.rpc(funcion, args);
  if (e) {
    // P0001 son los avisos escritos para la persona dentro de la base de datos.
    if (e.code === 'P0001') throw error(e.message);
    console.error(funcion, e);
    throw error(SIN_CONEXION);
  }
  return data;
}
// Los sellos en Bitcoin de los bloques cerrados: los guarda sellar/sellar.py junto a la web.
export const sellos = async () => { try { const r = await fetch('bloques/sellos.json'); return r.ok ? await r.json() : {}; } catch { return {}; } };
export const entradaAgentes = CONFIG.supabaseUrl + '/functions/v1/agentes';
// La IA. Si está apagada o falla, devuelve null y la web sigue funcionando sin ella.
export const iaActiva = async () => { try { return !!(await sb.rpc('ia_activa')).data; } catch { return false; } };
export async function ia(accion, datos) {
  const limite = new Promise(r => setTimeout(r, 25000, {})), { data } = await Promise.race([sb.functions.invoke('ia', { body: { accion, ...datos } }), limite]);
  if (data?.estado === 'espera') throw error('Hiciste muchas preguntas seguidas. Espera un rato e inténtalo otra vez.');
  return data?.estado === 'ok' ? data : null;
}
export const correoActivo = async () => { try { return !!(await sb.rpc('correo_activo')).data; } catch { return false; } };
// Correos de la cuenta: recuperar y cambiar la contraseña, confirmar el correo y dejar los avisos.
export async function correo(accion, datos) {
  const { data, error: e } = await sb.functions.invoke('correo', { body: { accion, ...datos } });
  if (e || data?.estado == 'error') { console.error(e); throw error(SIN_CONEXION); }
  if (data.estado == 'espera') throw error('Hiciste varios intentos seguidos. Espera unos minutos e inténtalo otra vez.');
  if (data.estado == 'apagado') throw error('Ahora no podemos enviar correos. Inténtalo más tarde.');
  if (data.estado == 'entrar') throw error('Entra a tu cuenta para continuar.');
  return data;
}
export const sesion = async () => (await sb.auth.getSession()).data.session;
// Entra con correo y contraseña; si el correo no tiene cuenta, la crea.
export async function entrar(email, password) {
  const intentar = () => sb.auth.signInWithPassword({ email, password });
  const revisar = e => { if (e.status === 429) throw error('Hiciste varios intentos seguidos. Espera unos minutos e inténtalo otra vez.'); if (e.code !== 'invalid_credentials') { console.error(e); throw error(SIN_CONEXION); } };
  let { error: e } = await intentar();
  if (!e) return;
  revisar(e);
  const { data, error: f } = await sb.functions.invoke('registro', { body: { correo: email, clave: password } });
  if (f) { console.error(f); throw error(SIN_CONEXION); }
  if (data.estado === 'existe') throw error('La contraseña no es correcta.');
  if (data.estado === 'espera') throw error('Hiciste varios intentos seguidos. Espera unos minutos e inténtalo otra vez.');
  if (data.estado !== 'creada') throw error('Usa un correo válido y una contraseña de 8 caracteres o más.');
  ({ error: e } = await intentar());
  if (e) { revisar(e); throw error(SIN_CONEXION); }
}
// El botón de Google aparece solo cuando está activado en Supabase.
export async function conGoogle() {
  try { const r = await fetch(CONFIG.supabaseUrl + '/auth/v1/settings', { headers: { apikey: CONFIG.supabaseClave } }); return !!(await r.json()).external?.google; } catch { return false; }
}
// Lleva a la página de Google y vuelve aquí con la sesión abierta.
export async function entrarGoogle() {
  const { error: e } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (e) { console.error(e); throw error('No pudimos abrir Google. Inténtalo de nuevo o usa tu correo.'); }
  return false;   // la página se va a Google; el ingreso termina al volver
}
export const nombreCuenta = async () => (await sesion())?.user?.user_metadata?.full_name || '';
export const salir = () => sb.auth.signOut({ scope: 'local' });
export const alCambiarSesion = f => sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') setTimeout(f, 0); });

// ---------- archivos: privados, en Supabase Storage. Se ven con enlaces que vencen en una hora ----------
const caja = () => sb.storage.from('archivos'), firmas = new Map();
export async function subirArchivo(f) {
  const id = await pedir('reservar_archivo', { p_nombre: f.name, p_tamano: f.size });
  const { error: e } = await caja().upload(id, f, { contentType: f.type || 'application/octet-stream' });
  if (e) { console.error(e); throw error('No pudimos subir el archivo. Revisa tu conexión e inténtalo de nuevo.'); }
  return id;
}
// Prepara los enlaces que faltan o están por vencer. Devuelve si cambió alguno.
export async function enlaces(ids) {
  const faltan = ids.filter(i => !(firmas.get(i)?.hasta > Date.now())); if (!faltan.length) return false;
  const { data, error: e } = await caja().createSignedUrls(faltan, 3600); if (e) { console.error(e); return false; }
  const bien = data.filter(x => x.signedUrl); bien.forEach(x => firmas.set(x.path, { url: x.signedUrl, hasta: Date.now() + 3e6 }));
  return bien.length > 0;
}
export const enlace = id => firmas.get(id)?.url || '';
export const descarga = (id, nombre) => enlace(id) + '&download=' + encodeURIComponent(nombre);
// Borra lo propio que ya no sirve: lo que no se envió y lo de pedidos cancelados. Si falla, se borra la próxima vez.
export async function limpiarArchivos() { try { const ids = await pedir('archivos_sobrantes'); if (ids.length) await caja().remove(ids); } catch (e) { console.error(e); } }
