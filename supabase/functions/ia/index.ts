// Une la IA con Supabase y con la API de Anthropic. Secretos: ANTHROPIC_API_KEY (obligatorio) e IA_MODELO (opcional).
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { crear } from './ia.ts';

const url = Deno.env.get('SUPABASE_URL')!, sin = { auth: { persistSession: false } };
const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sin);
const publico = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, sin);
const atender = crear({
  servicio: (f, d) => sb.rpc(f, d),
  persona: (token) => ({
    id: async () => (token.split('.').length === 3 ? (await sb.auth.getUser(token)).data.user?.id ?? null : null),
    rpc: (f, d) => createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...sin, global: { headers: { Authorization: 'Bearer ' + token } } }).rpc(f, d),
  }),
  publico: (f, d) => publico.rpc(f, d),
  claude: new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') ?? 'falta', timeout: 40_000, maxRetries: 1 }),
  modelo: Deno.env.get('IA_MODELO') || 'claude-opus-5-6',
  origenes: ['https://holacreativity.com', 'https://getcreativityxyz-eng.github.io'],
  // @ts-ignore EdgeRuntime existe en Supabase
  despues: (p) => EdgeRuntime.waitUntil(p),
});
Deno.serve(atender);
