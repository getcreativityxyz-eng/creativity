// Une los correos con Supabase y con Resend. Secreto: RESEND_API_KEY, con permiso solo para enviar.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { crear } from './correo.ts';

const url = Deno.env.get('SUPABASE_URL')!, sin = { auth: { persistSession: false, autoRefreshToken: false } };
const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sin);
Deno.serve(crear({
  servicio: (f, d) => sb.rpc(f, d),
  cuenta: async (token) => {
    const u = token.split('.').length === 3 ? (await sb.auth.getUser(token)).data.user : null;
    return u?.email ? { id: u.id, correo: u.email, comprobado: !u.app_metadata?.correo_sin_verificar } : null;
  },
  enlace: async (type, email) => {
    const { data, error } = await sb.auth.admin.generateLink({ type, email }); if (error) console.error('enlace', error.code);
    return data?.properties?.hashed_token ?? null;
  },
  canjear: async (type, token_hash) => {
    const c = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, sin), { data } = await c.auth.verifyOtp({ type, token_hash });
    if (!data.user?.email) return null;
    await c.auth.signOut({ scope: 'local' });   // el canje abre una sesión que aquí no se usa
    return { id: data.user.id, correo: data.user.email };
  },
  clave: async (id, password) => { const { error } = await sb.auth.admin.updateUserById(id, { password }); if (error) console.error('clave', error.code); return !error; },
  enviar: async ({ id, ...c }) => {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { authorization: 'Bearer ' + (Deno.env.get('RESEND_API_KEY') ?? ''), 'content-type': 'application/json', 'idempotency-key': id },
      body: JSON.stringify({ from: 'Creativity <avisos@holacreativity.com>', ...c }),
    }).catch((e) => { console.error('resend', e.name); return null; });
    if (r && !r.ok) console.error('resend', r.status, (await r.json().catch(() => ({}))).name);   // sin el correo de nadie
    return !!r?.ok;
  },
  // @ts-ignore EdgeRuntime existe en Supabase
  despues: (p) => EdgeRuntime.waitUntil(p),
  url: url + '/functions/v1/correo', web: 'https://holacreativity.com',
  origenes: ['https://holacreativity.com', 'https://getcreativityxyz-eng.github.io'],
}));
