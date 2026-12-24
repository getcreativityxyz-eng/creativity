// La IA de Creativity en persona: su cara, el micrófono y la voz. Todo lo hace el navegador, sin costo:
// el micrófono convierte la voz en texto y solo ese texto llega a la IA; la respuesta la lee el navegador.
export const cara = (id = '') => `<svg ${id && `id="${id}"`} class="cara" viewBox="-130 -130 260 260" aria-hidden="true"><g class="cuerpo"><rect x="-112" y="-104" width="224" height="216" rx="74" fill="#1f49ff"/><path d="M-60-78Q0-94 60-78" stroke="#6f8bff" stroke-width="12" stroke-linecap="round" fill="none"/><g class="ojos"><rect x="-58" y="-42" width="38" height="66" rx="19" fill="#fff"/><rect x="20" y="-42" width="38" height="66" rx="19" fill="#fff"/></g><path class="boca" d="M-18 52Q0 66 18 52" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/><ellipse class="abre" cx="0" cy="58" rx="19" ry="15" fill="#fff"/></g></svg>`;

const Oido = window.SpeechRecognition || window.webkitSpeechRecognition, voces = window.speechSynthesis;
const LENGUA = { es: 'es-419', en: 'en-US', pt: 'pt-BR' };
export const puedeOir = !!Oido, puedeHablar = !!voces && 'SpeechSynthesisUtterance' in window;

// ---------- oír ----------
let escucha = null;
// parcial(texto) mientras se habla; fin(texto, error) una sola vez, con '' si no se entendió nada.
export function oir(idioma, parcial, fin) {
  callar(); dejarDeOir();
  const r = new Oido(); let dicho = '', falla = '';
  r.lang = idioma == 'es' ? (/^es-/.test(navigator.language) ? navigator.language : 'es-CO') : LENGUA[idioma]; r.interimResults = true; r.maxAlternatives = 1;
  r.onresult = e => { dicho = [...e.results].map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); if (escucha == r) parcial(dicho); };
  r.onerror = e => { falla = e.error; };
  r.onend = () => { if (escucha != r) return; escucha = null; fin(dicho, falla); };
  escucha = r;
  try { r.start(); } catch (e) { escucha = null; fin('', 'start'); }
}
export const terminarDeOir = () => escucha?.stop();   // entrega lo que alcanzó a oír
export function dejarDeOir() { const r = escucha; escucha = null; r?.abort(); }

// ---------- hablar ----------
let turno = 0, vivas = [];   // se guardan las frases: algunos navegadores las olvidan a medio leer
// El iPhone solo deja hablar si la primera vez ocurre dentro de un toque.
export function preparar() { if (puedeHablar && !voces.speaking) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; voces.speak(u); } }
export function callar() { turno++; vivas = []; if (puedeHablar) voces.cancel(); }
const mejor = idioma => voces.getVoices().filter(v => v.lang.replace('_', '-').slice(0, 2) == idioma)
  .map(v => [(/natural|premium|enhanced|mejorada/i.test(v.name) ? 4 : 0) + (/google|siri/i.test(v.name) ? 2 : 0) + (/^(es-(419|CO|MX|US)|en-US|pt-BR)$/.test(v.lang.replace('_', '-')) ? 3 : 0), v]).sort((a, b) => b[0] - a[0])[0]?.[1];
// Lee frase por frase: los textos largos se cortan en algunos navegadores.
export function decir(texto, idioma, alEmpezar, alTerminar) {
  callar(); if (!puedeHablar) return alTerminar();
  const mio = turno, voz = mejor(idioma), frases = texto.replace(/https?:\/\/\S+/g, '').match(/[^.!?…\n]+[.!?…]*/g)?.map(f => f.trim()).filter(Boolean) || [];
  if (!frases.length) return alTerminar();
  let quedan = frases.length; const listo = () => { if (mio == turno && !--quedan) { vivas = []; alTerminar(); } };
  vivas = frases.map(f => { const u = new SpeechSynthesisUtterance(f); u.lang = voz?.lang || LENGUA[idioma]; if (voz) u.voice = voz; u.rate = 1.04; u.onstart = () => mio == turno && alEmpezar(); u.onend = u.onerror = listo; return u; });
  vivas.forEach(u => voces.speak(u));
}
if (puedeHablar) voces.getVoices();   // la lista de voces se carga con la primera consulta
