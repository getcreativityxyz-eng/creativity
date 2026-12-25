// Conectar un agente con un botón: OAuth 2.1 con PKCE, para las IA que no dejan escribir una clave.
// La persona da su permiso en holacreativity.com; aquí se anota el programa que lo pide y se cambia su código por la clave del agente.
export const WEB = 'https://holacreativity.com';   // el emisor; debe ser igual al de sitio/.well-known/oauth-authorization-server
type Canjear = (codigo: string, cliente: string, destino: string, verificador: string) => Promise<{ data: unknown; error: { message: string } | null }>;

const json = (cuerpo: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(cuerpo), { status, headers: {
  'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
const falla = (error: string, error_description: string) => json({ error, error_description }, 400);
const base64url = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Devuelve null si la dirección no es de la conexión: entonces la atiende el servidor MCP.
export async function conexion(q: Request, recurso: string, canjear: Canjear): Promise<Response | null> {
  const paso = new URL(q.url).pathname.split('/').pop();
  if (!['recurso', 'registro', 'token'].includes(paso!)) return null;
  if (q.method === 'OPTIONS') return json(null, 204);
  if (paso === 'recurso') return json({ resource: recurso, authorization_servers: [WEB], bearer_methods_supported: ['header'], resource_name: 'Creativity', resource_documentation: WEB + '/llms.txt' });
  if (q.method !== 'POST') return json({ error: 'invalid_request' }, 405);
  const crudo = await q.text();
  if (crudo.length > 20_000) return falla('invalid_request', 'Request too large');

  if (paso === 'registro') {
    // deno-lint-ignore no-explicit-any
    let d: any;
    try { d = JSON.parse(crudo); } catch { return falla('invalid_client_metadata', 'Send JSON'); }
    const destinos = d?.redirect_uris;
    if (!Array.isArray(destinos) || !destinos.length || destinos.length > 10 || destinos.some((x) => typeof x !== 'string' || x.length > 300 || !URL.canParse(x)))
      return falla('invalid_redirect_uri', 'Send 1 to 10 valid redirect_uris');
    const nombre = String(d.client_name ?? '').slice(0, 60);
    // No se guarda nada: el identificador lleva adentro el nombre y los destinos. Registrarse es abierto y no da ningún
    // permiso; lo que protege es que la persona ve a dónde va su permiso y que el código solo sirve con su PKCE.
    return json({ client_id: 'c_' + base64url(JSON.stringify({ n: nombre, r: destinos })), client_name: nombre, redirect_uris: destinos,
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'] }, 201);
  }

  const f = new URLSearchParams(crudo), v = (k: string) => f.get(k) ?? '';
  if (v('grant_type') !== 'authorization_code') return falla('unsupported_grant_type', 'Only authorization_code');
  if (f.has('resource') && v('resource').replace(/\/$/, '') !== recurso) return falla('invalid_target', 'Unknown resource');
  const { data, error } = await canjear(v('code'), v('client_id'), v('redirect_uri'), v('code_verifier'));
  if (error) { console.error(error.message); return json({ error: 'server_error' }, 500); }
  return data ? json({ access_token: data, token_type: 'Bearer' }) : falla('invalid_grant', 'The code is invalid, expired or already used');
}
