#!/bin/sh
# Uso: sh armar-web.sh URL CLAVE_PUBLISHABLE RESPONSABLE CORREO  -> para-subir/2-web.zip
set -e
cd "$(dirname "$0")"
case "$1" in https://*.supabase.co) ;; *) echo "La URL debe ser https://….supabase.co"; exit 1;; esac
case "$2" in sb_secret_*|"") echo "Usa la clave publishable, nunca la secreta"; exit 1;; esac
[ -n "$3" ] && [ -n "$4" ] || { echo "Faltan responsable y correo"; exit 1; }
T=$(mktemp -d); cp -r sitio/. "$T"
python3 - "$T/config.js" "$@" <<'PY'
import sys,json
f,*v=sys.argv[1:]
open(f,'w').write('export const CONFIG = '+json.dumps(dict(zip(['supabaseUrl','supabaseClave','responsable','contacto'],v)),ensure_ascii=False,indent=2)+';\n')
PY
mkdir -p para-subir; rm -f para-subir/2-web.zip; python3 - "$T" para-subir/2-web.zip <<'PY'
import sys,os,zipfile
z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
for d,_,fs in os.walk(sys.argv[1]):
    for f in fs: p=os.path.join(d,f); z.write(p,os.path.relpath(p,sys.argv[1]))
z.close(); print(*z.namelist())
PY
rm -r "$T"
