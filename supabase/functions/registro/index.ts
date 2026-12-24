// Crea una cuenta con correo y contraseña. Todavía no hay servicio de correos, así que
// el correo no se verifica: la cuenta queda marcada con "correo_sin_verificar".
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGENES = ['https://holacreativity.com', 'https://getcreativityxyz-eng.github.io'];

Deno.serve(async (q) => {
  const origen = q.headers.get('origin') ?? '';
  const cabeceras = {
    'access-control-allow-origin': ORIGENES.includes(origen) ? origen : ORIGENES[0],
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-type': 'application/json',
    vary: 'origin',
  };
  const responder = (estado: string, n = 200) => new Response(JSON.stringify({ estado }), { status: n, headers: cabeceras });
  if (q.method === 'OPTIONS') return new Response('ok', { headers: cabeceras });
  if (q.method !== 'POST') return responder('error', 405);

  const d = await q.json().catch(() => null);
  const correo = typeof d?.correo === 'string' ? d.correo.trim().toLowerCase() : '';
  const clave = typeof d?.clave === 'string' ? d.clave : '';
  if (correo.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || clave.length < 8 || new TextEncoder().encode(clave).length > 72) return responder('invalido');

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const ip = q.headers.get('cf-connecting-ip') ?? q.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
  const { data: puede, error: e1 } = await sb.rpc('permitir_registro', { p_ip: ip });
  if (e1) { console.error(e1.message); return responder('error', 500); }
  if (!puede) return responder('espera');

  const { error } = await sb.auth.admin.createUser({ email: correo, password: clave, email_confirm: true, app_metadata: { correo_sin_verificar: true } });
  if (!error) return responder('creada');
  if (error.code === 'email_exists') return responder('existe');
  if (error.code === 'weak_password') return responder('invalido');
  console.error(error.code, error.message);
  return responder('error', 500);
});
