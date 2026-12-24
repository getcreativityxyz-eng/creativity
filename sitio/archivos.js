// Fotos, archivos y notas de voz: lo que se elige o graba antes de enviarlo, y cómo se muestra lo recibido.
import { idioma, marcar as dato, limpio, tr, poner } from './idioma.js';
import * as D from './datos.js';

const MAX = 6, TOPE = 20971520, MINUTOS = 5;
const falla = m => { throw Object.assign(new Error(m), { visible: true }); };
const esc = s => dato(limpio(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
const FOTO = /^image\/(jpeg|png|webp|gif|avif)$/, AUDIO = /^audio\//, VIDEO = /^video\/(mp4|webm|quicktime)$/;
const peso = n => dato(new Intl.NumberFormat(idioma, { maximumFractionDigits: 1 }).format(Math.max(.1, n / 1048576)) + ' MB');
const reloj = s => dato(Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'));
const ICONO = { clip: '<path d="m20 11-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700L9.300 17a1.700 1.700 0 0 1-2.400-2.400L14.500 7"/>', voz: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>', hoja: '<path d="M6 3h8l5 5v13H6ZM14 3v5h5"/>' };
const svg = i => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONO[i]}</svg>`;

// ---------- lo recibido ----------
// bajar: muestra también un botón para guardar el original.
export const adjuntos = (lista, bajar) => lista?.length ? `<div class="adjs">${lista.map(a => {
  const u = D.enlace(a.id), baja = u && esc(D.descarga(a.id, a.nombre)), boton = `<a class="arch" ${u ? `href="${baja}" download="${esc(a.nombre)}"` : ''}>${svg('hoja')}<span><b>${esc(a.nombre)}</b><small>${peso(a.tamano)}</small></span></a>`;
  const ver = !u ? '' : FOTO.test(a.tipo) ? `<a class="foto" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="${esc(a.nombre)}"></a>` : AUDIO.test(a.tipo) ? `<audio controls preload="metadata" src="${esc(u)}" aria-label="Nota de voz"></audio>` : VIDEO.test(a.tipo) ? `<video controls playsinline preload="metadata" src="${esc(u)}"></video>` : '';
  return ver && !bajar ? ver : ver + boton;
}).join('')}</div>` : '';
export const idsDe = j => [j, ...(j?.entregas || []), ...(j?.mensajes || [])].flatMap(x => x?.archivos || []).map(a => a.id);
export const sonando = () => [...document.querySelectorAll('audio,video')].some(m => !m.paused);

// ---------- lo que se va a enviar ----------
const cola = { idea: [], pedido: [], entrega: [], mensaje: [] };
let voz = null, subiendo = null;
export const cuantos = k => cola[k].length + (voz?.k == k ? 1 : 0);
export const barra = k => `<div class="adj" data-k="${k}">${dentro(k)}</div>`;
function dentro(k) {
  const lista = cola[k].map((a, i) => `<li>${FOTO.test(a.file.type) ? `<img src="${a.url}" alt="${esc(a.file.name)}">` : AUDIO.test(a.file.type) ? `<audio controls src="${a.url}" aria-label="Nota de voz"></audio>` : `<span class="arch">${svg('hoja')}<span><b>${esc(a.file.name)}</b><small>${peso(a.file.size)}</small></span></span>`}${subiendo ? '' : `<button type="button" class="fuera" data-a="quitarArchivo" data-k="${k}" data-v="${i}" aria-label="Quitar ${esc(a.file.name)}">×</button>`}</li>`).join('');
  const pie = subiendo?.k == k ? `<p class="s" role="status">Subiendo ${dato(subiendo.n)} de ${dato(cola[k].length)}…</p>`
    : voz?.k == k ? `<div class="botones"><span class="graba"><i></i><span class="reloj">${reloj((Date.now() - voz.desde) / 1000)}</span></span><button type="button" class="mini on" data-a="terminarVoz">Listo</button><button type="button" class="mini" data-a="cancelarVoz">Cancelar</button></div>`
      : cola[k].length < MAX ? `<div class="botones"><button type="button" class="mini" data-a="elegirArchivo" data-v="${k}">${svg('clip')}Foto o archivo</button><button type="button" class="mini" data-a="grabarVoz" data-v="${k}">${svg('voz')}Voz</button></div>` : '';
  return (lista && `<ul>${lista}</ul>`) + pie;
}
const pintar = k => document.querySelectorAll(`.adj[data-k="${k}"]`).forEach(e => poner(e, dentro(k)));
function sumar(k, file) { cola[k].push({ file, url: URL.createObjectURL(file) }); }
export function vaciar(...ks) { for (const k of ks) { if (voz?.k == k) cancelarVoz(); cola[k].forEach(a => URL.revokeObjectURL(a.url)); cola[k] = []; pintar(k); } }
export function quitarArchivo(i, b) { const k = b.dataset.k, [a] = cola[k].splice(+i, 1); if (a) URL.revokeObjectURL(a.url); pintar(k); }

// Las fotos se achican para que suban rápido. Al rehacerlas también se borra el lugar donde se tomaron.
// Las entregas van como están: ahí importa el original.
async function preparar(f, original) {
  if (original || !/^image\/(jpeg|png|webp|avif|hei[cf])$/.test(f.type) || f.type == 'image/png' && f.size < 1500000) return f;
  const url = URL.createObjectURL(f);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const e = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * e); c.height = Math.round(img.naturalHeight * e);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    return b ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; } finally { URL.revokeObjectURL(url); }
}
// Un solo selector para toda la página: si la página se redibuja mientras se elige la foto, no se pierde.
const selector = document.createElement('input'); selector.type = 'file'; selector.multiple = true; selector.hidden = true; selector.setAttribute('aria-hidden', 'true'); document.body.append(selector);
export function elegirArchivo(k, avisar) {
  selector.value = '';
  selector.onchange = async () => {
    const fs = [...selector.files]; let mal = '';
    for (const f of fs) {
      if (cuantos(k) >= MAX) { mal = 'Puedes enviar hasta 6 archivos a la vez.'; break; }
      const p = await preparar(f, k == 'entrega');
      if (p.size > TOPE) mal = 'Cada archivo puede pesar hasta 20 MB. Si es más grande, comparte un enlace.'; else if (!p.size) mal = 'Ese archivo está vacío.'; else sumar(k, p);
    }
    pintar(k); if (mal) avisar(mal, 1);
  };
  selector.click();
}

// ---------- notas de voz ----------
export async function grabarVoz(k) {
  if (voz) return;
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { falla(e.name == 'NotAllowedError' ? 'Permite el micrófono en tu navegador para grabar.' : 'No pudimos usar el micrófono.'); }
  const soltar = () => s.getTracks().forEach(t => t.stop());
  if (voz || !document.querySelector(`.adj[data-k="${k}"]`)) return soltar();   // se fue a otra página mientras daba permiso
  const tipo = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4'].find(t => window.MediaRecorder?.isTypeSupported(t));
  let rec; try { rec = new MediaRecorder(s, { mimeType: tipo, audioBitsPerSecond: 64000 }); } catch { soltar(); falla('No pudimos usar el micrófono.'); }
  const v = voz = { k, rec, desde: Date.now(), partes: [] };
  v.fin = new Promise(listo => {
    rec.ondataavailable = e => v.partes.push(e.data);
    // También llega aquí si el teléfono corta la grabación, por ejemplo con una llamada.
    rec.onstop = () => {
      clearInterval(v.cada); soltar(); if (voz == v) voz = null;
      const t = (rec.mimeType || 'audio/webm').split(';')[0], b = new Blob(v.partes, { type: t });
      if (!v.no && b.size) sumar(k, new File([b], tr('nota-de-voz') + (t == 'audio/mp4' ? '.m4a' : t == 'audio/ogg' ? '.ogg' : '.webm'), { type: t }));
      pintar(k); listo();
    };
  });
  v.cada = setInterval(() => { const seg = (Date.now() - v.desde) / 1000; document.querySelectorAll('.reloj').forEach(e => e.textContent = limpio(reloj(seg))); if (seg >= MINUTOS * 60) terminarVoz(); }, 500);
  rec.start(); pintar(k); document.querySelector('[data-a=terminarVoz]')?.focus();
}
export async function terminarVoz() { const v = voz; if (!v) return; if (v.rec.state != 'inactive') v.rec.stop(); await v.fin; }
export function cancelarVoz() { if (voz) { voz.no = 1; return terminarVoz(); } }

// Sube lo pendiente y devuelve sus ids. Lo que ya subió no se repite si hay que reintentar.
export async function subir(k) {
  await terminarVoz(); if (!cola[k].length) return [];
  const ids = [];
  try {
    for (const a of cola[k]) {
      subiendo = { k, n: ids.length + 1 }; pintar(k);
      if (!a.id || Date.now() - a.subido > 18e5) { a.id = await D.subirArchivo(a.file); a.subido = Date.now(); }
      ids.push(a.id);
    }
  } finally { subiendo = null; pintar(k); }
  return ids;
}

// Entrar con Google sale de la página: lo elegido se guarda en el navegador y se recupera al volver.
const base = () => new Promise((si, no) => { const r = indexedDB.open('creativity', 1); r.onupgradeneeded = () => r.result.createObjectStore('cosas'); r.onsuccess = () => si(r.result); r.onerror = () => no(r.error); });
export async function almacen(modo, f) { const b = await base(); try { return await new Promise((si, no) => { const t = b.transaction('cosas', modo), r = f(t.objectStore('cosas')); t.oncomplete = () => si(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { b.close(); } }
export async function conservar() { await terminarVoz(); try { await almacen('readwrite', o => o.put({ idea: cola.idea.map(a => a.file), pedido: cola.pedido.map(a => a.file) }, 'pendientes')); } catch (e) { console.error(e); } }
export async function recuperar(usar) {
  try { const g = usar && await almacen('readonly', o => o.get('pendientes')); for (const k in g || {}) if (!cola[k].length) g[k].forEach(f => sumar(k, f)); await almacen('readwrite', o => o.delete('pendientes')); } catch (e) { console.error(e); }
}
