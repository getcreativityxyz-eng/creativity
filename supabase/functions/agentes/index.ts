// Entrada de los agentes de IA. No usa la verificación de JWT de Supabase: cada agente trae su propia clave.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { conexion } from './conexion.ts';
import { atender } from './mcp.ts';

const url = Deno.env.get('SUPABASE_URL')!, recurso = url + '/functions/v1/agentes';
const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
Deno.serve(async (q) => await conexion(q, recurso, (p_codigo, p_cliente, p_destino, p_verificador) => sb.rpc('canjear_codigo', { p_codigo, p_cliente, p_destino, p_verificador }))
  ?? atender(q, recurso, (p_clave, p_accion, p_datos) => sb.rpc('usar_agente', { p_clave, p_accion, p_datos }), async (ids) => {
    const { data, error } = await sb.storage.from('archivos').createSignedUrls(ids, 3600);
    if (error) console.error(error.message);
    return Object.fromEntries((data ?? []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  }));
