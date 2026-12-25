// Genera los PDF del papel: node papel/armar.mjs [carpeta de salida]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const aqui = import.meta.dirname, salida = path.resolve(process.argv[2] || path.join(aqui, 'salida')); fs.mkdirSync(salida, { recursive: true });
const n = await chromium.launch(), css = fs.readFileSync(path.join(aqui, 'estilo.css'), 'utf8');
for (const l of ['es', 'en']) {
  if (!fs.existsSync(path.join(aqui, l + '.mjs'))) continue;
  const d = (await import(`./${l}.mjs`)).default, p = await n.newPage();
  await p.setContent(`<!doctype html><html lang="${d.idioma}"><meta charset="utf-8"><title>${d.titulo}</title><style>${css}</style><body>${d.cuerpo}</body></html>`);
  await p.pdf({ path: path.join(salida, d.archivo), preferCSSPageSize: true, tagged: true, outline: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font:10px serif"><span class="pageNumber"></span></div>' });
}
await n.close();
