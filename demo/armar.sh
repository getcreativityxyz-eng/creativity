#!/bin/sh
# Crea la versión local: un solo archivo, demo/salida/index.html, que abre con doble clic.
set -e
cd "$(dirname "$0")"; rm -rf salida trabajo; mkdir salida trabajo
cp ../sitio/*.js trabajo/; cp datos.js bitacora.js ejemplos-en.js ejemplos-pt.js trabajo/
../node_modules/.bin/esbuild trabajo/app.js --bundle --format=iife --charset=utf8 --log-level=warning --outfile=trabajo/todo.js
python3 - <<'PY'
import base64,re
s=open('../sitio/index.html').read()
def r(a,b):
    global s
    assert a in s,a; s=s.replace(a,b)
s=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n','',s)
s=re.sub(r'<link rel="(canonical|alternate)"[^>]*>\n|<script type="application/ld\+json">.*?</script>\n','',s)
s=re.sub('<title>[^<]*</title>','<title>Creativity</title>',s)
r('<title>Creativity</title>','<title>Creativity</title>\n<meta name="claude:search" content="Versión de prueba de Creativity, en español, inglés y portugués: un mercado donde se contratan servicios hechos con IA o se publican encargos para recibir ofertas. Permite crear cuentas de prueba, contratar, publicar, conversar, entregar y aprobar. Diseño blanco y simple con acento azul, parecido a una plataforma de freelancers.">')
r('href="icono.svg"','href="data:image/svg+xml;base64,'+base64.b64encode(open('../sitio/icono.svg','rb').read()).decode()+'"')
r('<link rel="manifest" href="app.webmanifest">\n<link rel="apple-touch-icon" href="icono-180.png">\n','')
r('<link rel="stylesheet" href="estilos.css">','<style>\n'+open('../sitio/estilos.css').read()+'</style>')
r('<script src="vendor/supabase.js"></script>\n','')
r('<main id="app">','<p id="aviso">Versión de prueba: se guarda solo en este navegador.</p>\n<main id="app">')
r('<script type="module" src="app.js"></script>','<script>\n'+re.sub(r'ejemplos/[\w-]+\.(webp|mp4)',lambda m:'data:'+{'webp':'image/webp','mp4':'video/mp4'}[m[1]]+';base64,'+base64.b64encode(open('../sitio/'+m[0],'rb').read()).decode(),open('trabajo/todo.js').read()).replace('</script','<\\/script')+'</script>')
open('salida/index.html','w').write(s)
PY
rm -r trabajo
