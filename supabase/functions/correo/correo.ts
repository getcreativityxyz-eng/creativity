// Correos de Creativity: avisos de lo que espera a cada persona, recuperar la contraseña y confirmar el correo.
// Los límites, la cola y las preferencias están en la base; aquí se escribe y se envía. index.ts conecta los servicios.
type R<T = any> = Promise<{ data: T; error: any }>;
export type Partes = {
  servicio: (f: string, d?: Record<string, unknown>) => R;
  cuenta: (token: string) => Promise<{ id: string; correo: string; comprobado: boolean } | null>;   // quien tiene la sesión
  enlace: (tipo: 'recovery' | 'magiclink', correo: string) => Promise<string | null>;                 // huella de un solo uso
  canjear: (tipo: 'recovery' | 'magiclink', huella: string) => Promise<{ id: string; correo: string } | null>;
  clave: (id: string, clave: string) => Promise<boolean>;
  enviar: (c: Correo) => Promise<boolean>;
  despues: (p: Promise<unknown>) => void;
  url: string;      // dirección de esta función
  web: string;
  origenes: string[];
  pausa?: number;   // milisegundos entre envíos
};
export type Correo = { to: string; subject: string; html: string; text: string; headers?: Record<string, string>; id: string };
type Idioma = 'es' | 'en' | 'pt';
type Aviso = { tipo: string; encargo: number; titulo: string };

// [asunto, explicación]. {} es el título del pedido.
const AVISOS: Record<string, Record<Idioma, [string, string]>> = {
  oferta: { es: ['Tienes ofertas nuevas', 'Tu pedido «{}» recibió ofertas. Míralas y elige.'], en: ['You have new offers', 'Your request “{}” got offers. Take a look and choose one.'], pt: ['Você tem novas ofertas', 'Seu pedido “{}” recebeu ofertas. Veja e escolha uma.'] },
  contrato: { es: ['Te contrataron', 'Te contrataron para «{}». Falta que aceptes el trabajo.'], en: ['You’ve been hired', 'You’ve been hired for “{}”. You still need to accept the job.'], pt: ['Contrataram você', 'Contrataram você para “{}”. Falta você aceitar o trabalho.'] },
  invitacion: { es: ['Te invitaron a un pedido', 'Alguien quiere que hagas «{}». Envíale tu oferta.'], en: ['You’ve been invited to a request', 'Someone wants you to do “{}”. Send them your offer.'], pt: ['Convidaram você para um pedido', 'Alguém quer que você faça “{}”. Envie sua oferta.'] },
  elegida: { es: ['Eligieron tu oferta', 'Tu oferta para «{}» fue elegida. Ya puedes empezar.'], en: ['Your offer was chosen', 'Your offer for “{}” was chosen. You can start now.'], pt: ['Escolheram sua oferta', 'Sua oferta para “{}” foi escolhida. Você já pode começar.'] },
  aceptado: { es: ['Aceptaron tu pedido', 'Ya están trabajando en «{}».'], en: ['Your request was accepted', 'Work on “{}” has started.'], pt: ['Aceitaram seu pedido', 'Já estão trabalhando em “{}”.'] },
  rechazado: { es: ['No pudieron tomar tu pedido', 'No pudieron hacer «{}». Puedes pedírselo a alguien más.'], en: ['Your request couldn’t be taken', 'They couldn’t do “{}”. You can ask someone else.'], pt: ['Não puderam aceitar seu pedido', 'Não puderam fazer “{}”. Você pode pedir a outra pessoa.'] },
  entrega: { es: ['Tu entrega está lista', 'Ya entregaron «{}». Revísala: puedes aprobarla o pedir cambios.'], en: ['Your delivery is ready', '“{}” has been delivered. Review it: you can approve it or ask for changes.'], pt: ['Sua entrega está pronta', 'Já entregaram “{}”. Confira: você pode aprovar ou pedir mudanças.'] },
  cambios: { es: ['Te pidieron cambios', 'Te pidieron cambios en «{}».'], en: ['Changes requested', 'You were asked for changes on “{}”.'], pt: ['Pediram mudanças', 'Pediram mudanças em “{}”.'] },
  aprobado: { es: ['Aprobaron tu trabajo', 'Aprobaron tu entrega de «{}».'], en: ['Your work was approved', 'Your delivery of “{}” was approved.'], pt: ['Aprovaram seu trabalho', 'Aprovaram sua entrega de “{}”.'] },
  mensaje: { es: ['Tienes mensajes nuevos', 'Te escribieron en «{}».'], en: ['You have new messages', 'Someone wrote to you about “{}”.'], pt: ['Você tem novas mensagens', 'Escreveram para você em “{}”.'] },
  pausa: { es: ['Tu pedido está en pausa', '«{}» quedó en pausa por una revisión. Mira el motivo; si es un error, puedes pedir que lo revise una persona.'], en: ['Your request is on hold', '“{}” was put on hold by a review. See why; if it’s a mistake, you can ask for a person to check it.'], pt: ['Seu pedido está em pausa', '“{}” ficou em pausa por uma revisão. Veja o motivo; se for um erro, você pode pedir que uma pessoa confira.'] },
};
const T: Record<Idioma, Record<string, string>> = {
  es: { ver: 'Ver pedido', varias: 'Tienes {} novedades en Creativity', suyo: 'uno de tus pedidos', pie: 'Recibes este correo porque tienes una cuenta en Creativity. No respondas aquí: escribe dentro del pedido.', baja: 'Dejar de recibir avisos',
    clave: 'Cambia tu contraseña', claveTexto: 'Pediste cambiar tu contraseña de Creativity. El enlace sirve una vez y vence en una hora.', claveBoton: 'Crear una contraseña nueva', claveNo: 'Si no lo pediste, ignora este correo: tu contraseña sigue igual.',
    confirma: 'Confirma tu correo', confirmaTexto: 'Confirma este correo para recibir los avisos de tus pedidos y trabajos. El enlace sirve una vez y vence en una hora.', confirmaBoton: 'Confirmar mi correo', confirmaNo: 'Si no tienes una cuenta en Creativity, ignora este correo.' },
  en: { ver: 'View request', varias: 'You have {} updates on Creativity', suyo: 'one of your requests', pie: 'You’re getting this email because you have a Creativity account. Please don’t reply here: write inside the request.', baja: 'Stop getting these emails',
    clave: 'Change your password', claveTexto: 'You asked to change your Creativity password. The link works once and expires in one hour.', claveBoton: 'Create a new password', claveNo: 'If you didn’t ask for this, ignore this email: your password hasn’t changed.',
    confirma: 'Confirm your email', confirmaTexto: 'Confirm this email to get updates about your requests and jobs. The link works once and expires in one hour.', confirmaBoton: 'Confirm my email', confirmaNo: 'If you don’t have a Creativity account, ignore this email.' },
  pt: { ver: 'Ver pedido', varias: 'Você tem {} novidades na Creativity', suyo: 'um dos seus pedidos', pie: 'Você recebe este e-mail porque tem uma conta na Creativity. Não responda aqui: escreva dentro do pedido.', baja: 'Parar de receber avisos',
    clave: 'Mude sua senha', claveTexto: 'Você pediu para mudar sua senha da Creativity. O link funciona uma vez e vence em uma hora.', claveBoton: 'Criar uma nova senha', claveNo: 'Se não foi você, ignore este e-mail: sua senha continua a mesma.',
    confirma: 'Confirme seu e-mail', confirmaTexto: 'Confirme este e-mail para receber os avisos dos seus pedidos e trabalhos. O link funciona uma vez e vence em uma hora.', confirmaBoton: 'Confirmar meu e-mail', confirmaNo: 'Se você não tem uma conta na Creativity, ignore este e-mail.' },
};
// Las mismas direcciones de sitio/rutas.js: abren la página en el idioma del correo.
export const RUTAS: Record<string, Record<Idioma, string>> = {
  encargo: { es: 'encargo', en: 'request', pt: 'pedido' }, clave: { es: 'clave', en: 'password', pt: 'senha' },
  confirmar: { es: 'confirmar', en: 'confirm', pt: 'confirme' }, avisos: { es: 'avisos', en: 'emails', pt: 'alertas' },
};
const idiomaDe = (x: unknown): Idioma => (x === 'en' || x === 'pt' ? x : 'es');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// El título lo escribe la gente: si parece traer un enlace, no sale en el correo.
const titulo = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); return /:\/\/|www\.|[\p{L}\d]\.\p{L}{2,}|@/iu.test(t) ? null : t; };

type Bloque = { texto: string; boton: string; href: string };
function carta(i: Idioma, asunto: string, bloques: Bloque[], notas: string[], baja?: string) {
  const p = 'margin:0 0 16px;font-size:16px;line-height:1.5;color:#111';
  const html = `<!DOCTYPE html><html lang="${i}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(asunto)}</title></head><body style="margin:0;background:#fff;font-family:Onest,-apple-system,'Segoe UI',Roboto,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><p style="margin:0 0 28px;font-size:20px;font-weight:800;color:#111">Creativity</p><h1 style="margin:0 0 20px;font-size:26px;line-height:1.2;color:#111">${esc(asunto)}</h1>${bloques.map((b) => `<p style="${p}">${esc(b.texto)}</p><p style="margin:0 0 28px"><a href="${esc(b.href)}" style="display:inline-block;background:#1f49ff;color:#fff;text-decoration:none;font-size:16px;font-weight:600;padding:13px 22px;border-radius:999px">${esc(b.boton)}</a></p>`).join('')}<div style="border-top:1px solid #e5e5e5;padding-top:16px;font-size:13px;line-height:1.5;color:#666">${notas.map((n) => `<p style="margin:0 0 8px">${esc(n)}</p>`).join('')}${baja ? `<p style="margin:0"><a href="${esc(baja)}" style="color:#666">${esc(T[i].baja)}</a></p>` : ''}</div></div></body></html>`;
  const text = ['Creativity', asunto, ...bloques.map((b) => `${b.texto}\n${b.boton}: ${b.href}`), ...notas, ...(baja ? [`${T[i].baja}: ${baja}`] : [])].join('\n\n');
  return { subject: asunto, html, text };
}
export function cartaAvisos(web: string, idioma: unknown, avisos: Aviso[], baja: string) {
  const i = idiomaDe(idioma), uno = avisos.length === 1;
  const bloques = avisos.slice(0, 6).map((a) => {
    const [asunto, frase] = AVISOS[a.tipo][i], t = titulo(a.titulo);
    return { texto: (uno ? '' : asunto + '. ') + (t ? frase.replace('{}', () => t) : frase.replace(/[«“]\{\}[»”]/, () => T[i].suyo).replace(/^\p{L}/u, (c) => c.toUpperCase())), boton: T[i].ver, href: `${web}/#${RUTAS.encargo[i]}-${a.encargo}` };
  });
  return carta(i, uno ? AVISOS[avisos[0].tipo][i][0] : T[i].varias.replace('{}', String(avisos.length)), bloques, [T[i].pie], `${web}/#${RUTAS.avisos[i]}-${baja}`);
}
export const cartaClave = (web: string, idioma: unknown, h: string) => { const i = idiomaDe(idioma), t = T[i]; return carta(i, t.clave, [{ texto: t.claveTexto, boton: t.claveBoton, href: `${web}/#${RUTAS.clave[i]}-${h}` }], [t.claveNo]); };
export const cartaConfirmar = (web: string, idioma: unknown, h: string) => { const i = idiomaDe(idioma), t = T[i]; return carta(i, t.confirma, [{ texto: t.confirmaTexto, boton: t.confirmaBoton, href: `${web}/#${RUTAS.confirmar[i]}-${h}` }], [t.confirmaNo]); };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, HUELLA = /^[0-9a-f]{56,64}$/;

export function crear(x: Partes) {
  const base = async (f: string, d?: Record<string, unknown>) => { const { data, error } = await x.servicio(f, d); if (error) throw new Error(f + ': ' + error.message); return data; };
  async function avisos() {
    for (let n = 0; n < 20; n++) {
      const d = await base('correo_tomar'); if (!d) return;
      const c = cartaAvisos(x.web, d.idioma, d.avisos, d.baja);
      const bien = await x.enviar({ to: d.correo, ...c, id: 'aviso-' + d.ids.join('-'), headers: { 'List-Unsubscribe': `<${x.url}?baja=${d.baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
      if (!bien) return;   // la base lo intenta otra vez más tarde
      await base('correo_hecho', { p_ids: d.ids });
      await new Promise((r) => setTimeout(r, x.pausa ?? 600));
    }
  }
  const acciones: Record<string, (d: any, q: Request) => Promise<string>> = {
    // La llama la base cada minuto si hay algo listo. No recibe datos: quien la llame de más no cambia nada.
    async avisos() { x.despues(avisos().catch((e) => console.error(e.message))); return 'ok'; },
    // Responde lo mismo haya o no una cuenta con ese correo.
    async recuperar(d, q) {
      const correo = typeof d.correo === 'string' ? d.correo.trim().toLowerCase() : '';
      if (correo.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return 'invalido';
      const p = await base('correo_permiso', { p_clase: 'recuperar', p_correo: correo, p_ip: ip(q) }); if (p !== 'ok') return p;
      x.despues((async () => {
        if (!(await base('correo_cuenta', { p_correo: correo }))) return;
        const h = await x.enlace('recovery', correo); if (h) await x.enviar({ to: correo, ...cartaClave(x.web, d.idioma, h), id: 'clave-' + h.slice(0, 32) });
      })().catch((e) => console.error(e.message)));
      return 'ok';
    },
    async cambiar(d) {
      const clave = typeof d.clave === 'string' ? d.clave : '';
      if (clave.length < 8 || new TextEncoder().encode(clave).length > 72) return 'invalido';
      const u = HUELLA.test(d.huella) ? await x.canjear('recovery', d.huella) : null; if (!u) return 'vencido';
      if (!(await x.clave(u.id, clave))) return 'invalido';
      await base('correo_comprobado', { p_id: u.id, p_cerrar: true });
      return 'ok:' + u.correo;
    },
    async confirmar(d, q) {
      const u = await x.cuenta(sesion(q)); if (!u) return 'entrar'; if (u.comprobado) return 'listo';
      const p = await base('correo_permiso', { p_clase: 'confirmar', p_correo: u.correo, p_ip: ip(q) }); if (p !== 'ok') return p;
      const h = await x.enlace('magiclink', u.correo);
      return h && (await x.enviar({ to: u.correo, ...cartaConfirmar(x.web, d.idioma, h), id: 'confirmar-' + h.slice(0, 32) })) ? 'ok' : 'error';
    },
    // Exige la sesión de esa misma cuenta: nadie confirma por error una cuenta que otro creó con su correo.
    async comprobar(d, q) {
      const u = await x.cuenta(sesion(q)); if (!u) return 'entrar'; if (u.comprobado) return 'listo';
      const c = HUELLA.test(d.huella) ? await x.canjear('magiclink', d.huella) : null; if (!c || c.id !== u.id) return 'vencido';
      await base('correo_comprobado', { p_id: u.id, p_cerrar: false });
      return 'listo';
    },
    async baja(d) { return UUID.test(d.baja) && (await base('correo_baja', { p_baja: d.baja })) ? 'ok' : 'vencido'; },
  };
  const ip = (q: Request) => q.headers.get('cf-connecting-ip') ?? q.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
  const sesion = (q: Request) => (q.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');

  return async (q: Request): Promise<Response> => {
    const origen = q.headers.get('origin') ?? '';
    const cabeceras = { 'access-control-allow-origin': x.origenes.includes(origen) ? origen : x.origenes[0], 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS', 'content-type': 'application/json', vary: 'origin' };
    const responder = (o: object, n = 200) => new Response(JSON.stringify(o), { status: n, headers: cabeceras });
    if (q.method === 'OPTIONS') return new Response('ok', { headers: cabeceras });
    const deBaja = new URL(q.url).searchParams.get('baja');
    if (q.method === 'GET' && deBaja && UUID.test(deBaja)) return new Response(null, { status: 302, headers: { location: `${x.web}/#avisos-${deBaja}` } });
    if (q.method !== 'POST') return responder({ estado: 'error' }, 405);
    try {
      // Botón de baja del programa de correo (RFC 8058).
      if (deBaja) return responder({ estado: await acciones.baja({ baja: deBaja }, q) });
      const d = await q.json().catch(() => null);
      if (!d || typeof d.accion !== 'string' || !Object.hasOwn(acciones, d.accion)) return responder({ estado: 'error' }, 400);
      const [estado, correo] = (await acciones[d.accion](d, q)).split(/:(.*)/s);
      return responder(correo ? { estado, correo } : { estado });
    } catch (e) { console.error((e as Error).message); return responder({ estado: 'error' }, 500); }
  };
}
