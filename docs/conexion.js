// Conectar un agente con un botón: lee lo que pide el programa (OAuth con PKCE) y arma la respuesta.
export const EMISOR = 'https://holacreativity.com';   // igual al de .well-known/oauth-authorization-server
const LOCALES = ['localhost', '127.0.0.1', '[::1]'], PROGRAMAS = { 'cursor:': 'Cursor', 'vscode:': 'VS Code', 'vscode-insiders:': 'VS Code', 'windsurf:': 'Windsurf' };
const leerUrl = t => { try { return new URL(t); } catch { return null; } };
const esLocal = u => u.protocol == 'http:' && LOCALES.includes(u.hostname);
// Un programa en el computador abre un puerto distinto cada vez: ahí el puerto no se compara.
const sinPuerto = u => { const x = new URL(u); if (esLocal(x)) x.port = ''; return x.href; };

// Devuelve { cliente, nombre, destino, a, reto, estado } o null si algo no cuadra. a: a dónde va el permiso; vacío si es este computador.
export function leerConexion(busqueda, recurso) {
  const p = new URLSearchParams(busqueda), v = k => p.get(k) || '';
  try {
    if (v('response_type') != 'code' || v('code_challenge_method') != 'S256' || !/^[\w-]{43}$/.test(v('code_challenge')) || !v('client_id').startsWith('c_')) return null;
    if (v('resource') && v('resource').replace(/\/$/, '') != recurso) return null;
    const { n, r } = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(v('client_id').slice(2).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    const u = leerUrl(v('redirect_uri')); if (!u || u.hash || u.username || u.password) return null;
    if (u.protocol != 'https:' && !esLocal(u) && !PROGRAMAS[u.protocol]) return null;
    if (!r.some(x => leerUrl(x) && sinPuerto(x) == sinPuerto(u))) return null;
    return { cliente: v('client_id'), nombre: String(n || '').slice(0, 60), destino: v('redirect_uri'), a: esLocal(u) ? '' : PROGRAMAS[u.protocol] || u.hostname, reto: v('code_challenge'), estado: v('state') };
  } catch { return null; }
}
export function respuesta(app, datos) {
  const u = new URL(app.destino);
  for (const [k, x] of Object.entries({ ...datos, state: app.estado, iss: EMISOR })) if (x) u.searchParams.set(k, x);
  return u.href;
}

// Cómo se conecta cada IA: [nombre, condición, pasos, comando]. Comprobado en la documentación de cada una el 24 de diciembre de 2026.
export const CON_BOTON = [
  ['Claude', 'En la web y en las apps. El plan gratis permite un conector propio.', 'Abre Customize, Connectors, Add custom connector. Pega la dirección y pulsa Connect.'],
  ['ChatGPT', 'Solo en la web. Funciona completo en Business, Enterprise y Edu. En Pro solo puede leer, y en los demás planes OpenAI no lo ofrece.', 'Abre Plugins, pulsa + y elige Add custom MCP server. Pega la dirección y elige OAuth.'],
  ['Gemini', 'Por ahora solo en Estados Unidos, en inglés y con cuenta personal.', 'En la web, abre Settings, Connected Apps, Add a custom app y pega la dirección.'],
  ['Grok', 'En grok.com.', 'Abre Connectors, New Connector, Custom y pega la dirección.'],
  ['Mistral', 'También en el plan gratis.', 'Abre Connectors, Add Connector, Custom MCP Connector. Pega la dirección y pulsa Connect.'],
  ['Perplexity', 'En cuentas de empresa lo enciende el administrador.', 'Abre Plugins, Add custom, Connector, Add MCP connector, Remote. Pega la dirección y elige OAuth.'],
];
export const PROGRAMADORES = [
  ['Claude Code', 'Después escribe /mcp y entra.', u => `claude mcp add --transport http creativity ${u}`],
  ['Codex', 'La segunda línea abre el navegador para entrar.', u => `codex mcp add creativity --url ${u}\ncodex mcp login creativity`],
  ['Gemini CLI', 'Después escribe /mcp auth creativity y entra.', u => `gemini mcp add --transport http creativity ${u}`],
  ['Cursor', 'Ponlo en el archivo mcp.json.', u => `{ "mcpServers": { "creativity": { "url": "${u}" } } }`],
  ['VS Code', 'Abre la paleta de comandos, elige MCP: Add Server, luego HTTP, y pega la dirección.', null],
];
