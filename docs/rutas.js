// Cada página tiene su dirección en español, que usa el código, en inglés y en portugués. Todas abren siempre.
// Ninguna se repite entre idiomas: por la dirección se sabe en qué idioma se compartió.
const RUTAS = {
  inicio: ['home', 'pagina-inicial'], servicios: ['hire', 'servicos'], contratar: ['hire', 'servico'], creadores: ['creators', 'criadores'], creador: ['creator', 'criador'],
  explorar: ['requests', 'pedidos'], encargo: ['request', 'pedido'], publicar: ['post', 'pedir'], publicado: ['posted', 'pronto'], encargos: ['orders', 'meus-pedidos'],
  'mis-servicios': ['my-services', 'meus-servicos'], colaborar: ['collaborate', 'colabore'], perfil: ['profile', 'meu-perfil'], 'editar-perfil': ['edit-profile', 'edite-seu-perfil'], entrar: ['login', 'acessar'],
  agentes: ['agents', 'agentes-de-ia'], 'conecta-tu-ia': ['connect-your-ai', 'conecte-sua-ia'], autorizar: ['authorize', 'autorize'], decisiones: ['decisions', 'decisoes'], moneda: ['coin', 'moeda'], enviar: ['send', 'envie'],
  recuperar: ['recover', 'recupere'], clave: ['password', 'senha'], confirmar: ['confirm', 'confirme'], avisos: ['emails', 'alertas'],
  hablar: ['talk', 'converse'], 'como-funciona': ['how-it-works', 'ajuda'], privacidad: ['privacy', 'privacidade'],
};
const IDIOMAS = ['es', 'en', 'pt'], CON_ID = ['contratar', 'creador', 'encargo', 'enviar', 'clave', 'confirmar', 'avisos'], TODAS = Object.entries(RUTAS).map(([es, r]) => [es, ...r]);
const partir = h => h.match(/^([a-z]+)-(\d{1,15}|[0-9a-f-]{36}|[0-9a-f]{56,64})$/)?.slice(1) || [h, ''];
const buscar = h => { const [p, id] = partir(h), par = TODAS.find(r => CON_ID.includes(r[0]) == !!id && r.includes(p)); return par && { par, id, n: par.indexOf(p) }; };
export const idiomaDe = h => { const r = buscar(h); return r ? IDIOMAS[r.n] : null; };   // null si no es una dirección conocida
export const direccion = (h, idioma) => { const r = buscar(h); return r ? r.par[IDIOMAS.indexOf(idioma)] + (r.id && '-' + r.id) : h; };
export const enEspanol = h => direccion(h, 'es');
