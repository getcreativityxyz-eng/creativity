"""Guarda cada bloque cerrado de Creativity en sitio/bloques y lo sella en la red de Bitcoin con OpenTimestamps.

El archivo N.txt es el texto exacto del bloque N: su SHA-256 es la huella que muestra la web. N.txt.ots es su sello.
Un bloque guardado nunca se reemplaza: si la base entrega otro texto, el programa se detiene y avisa.

Uso: python sellar/sellar.py            guarda, sella y completa los sellos pendientes
     python sellar/sellar.py --prueba   comprueba que los servicios responden, sin guardar nada
"""
import hashlib, json, re, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from opentimestamps.core.notary import BitcoinBlockHeaderAttestation
from opentimestamps.core.op import OpSHA256
from opentimestamps.core.serialize import StreamDeserializationContext
from opentimestamps.core.timestamp import DetachedTimestampFile

RAIZ = Path(__file__).resolve().parent.parent
BLOQUES = RAIZ / 'sitio/bloques'
EXPLORADORES = ['https://blockstream.info/api', 'https://mempool.space/api']   # cualquiera de los dos sirve para leer Bitcoin


def leer(url, datos=None, cabeceras={}):
    for intento in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, datos, {'User-Agent': 'creativity-sellos', **cabeceras}), timeout=30) as r:
                return r.read()
        except OSError:
            if intento == 2: raise
            time.sleep(5)


def historial():
    config = (RAIZ / 'sitio/config.js').read_text()
    url, clave = (re.search(rf"{k}: '([^']+)'", config)[1] for k in ('supabaseUrl', 'supabaseClave'))
    bloques = []
    while True:
        pagina = json.loads(leer(f'{url}/rest/v1/rpc/historial', json.dumps({'p_desde': bloques[-1]['numero'] if bloques else 0}).encode(),
                                 {'apikey': clave, 'Content-Type': 'application/json'}))
        bloques += pagina
        if len(pagina) < 200: return bloques


def revisar(bloques, carpeta):
    """La cadena cuadra y lo que ya estaba guardado sigue igual."""
    antes = '0' * 64
    for i, b in enumerate(bloques, 1):
        texto = b['texto'].encode()
        lineas = b['texto'].split('\n')
        if b['numero'] != i or lineas[0] != f'Creativity, bloque {i}' or lineas[2] != f'Huella anterior: {antes}' or hashlib.sha256(texto).hexdigest() != b['huella']:
            sys.exit(f'El bloque {i} no cuadra.')
        guardado = carpeta / f'{i}.txt'
        if guardado.exists() and guardado.read_bytes() != texto: sys.exit(f'El bloque {i} ya no es igual al guardado.')
        antes = b['huella']
    if any(int(f.stem) > len(bloques) for f in carpeta.glob('*.txt')): sys.exit('Faltan bloques que ya estaban guardados.')


def en_bitcoin(texto, sello):
    """El bloque de Bitcoin más antiguo que contiene el sello, comprobado contra la red; None si todavía no entró."""
    with sello.open('rb') as f: d = DetachedTimestampFile.deserialize(StreamDeserializationContext(f))
    if not isinstance(d.file_hash_op, OpSHA256) or d.file_digest != hashlib.sha256(texto.read_bytes()).digest(): sys.exit(f'{sello.name} no es el sello de {texto.name}.')
    for altura, raiz in sorted((a.height, msg) for msg, a in d.timestamp.all_attestations() if isinstance(a, BitcoinBlockHeaderAttestation)):
        for explorador in EXPLORADORES:
            try: b = json.loads(leer(f'{explorador}/block/' + leer(f'{explorador}/block-height/{altura}').decode().strip()))
            except (OSError, ValueError) as e: print(explorador, e); continue
            if b['height'] == altura and bytes.fromhex(b['merkle_root'])[::-1] == raiz: return {'bitcoin': altura, 'hora': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime(b['timestamp']))}
            sys.exit(f'{sello.name} no está en el bloque {altura} de Bitcoin.')
    return None


def ots(*args):
    r = subprocess.run(['ots', *map(str, args)], capture_output=True, text=True)
    print(*args, r.stderr.strip(), sep='\n')
    return r.returncode == 0


def sellar():
    bloques = historial()
    BLOQUES.mkdir(exist_ok=True)
    revisar(bloques, BLOQUES)
    indice = BLOQUES / 'sellos.json'
    sellos = json.loads(indice.read_text()) if indice.exists() else {}
    fallas = 0
    for b in bloques:
        n, texto = str(b['numero']), BLOQUES / f"{b['numero']}.txt"
        sello = BLOQUES / f'{texto.name}.ots'
        if not texto.exists(): texto.write_bytes(b['texto'].encode())
        if sellos.get(n, {}).get('bitcoin'): continue
        if not sello.exists() and not ots('stamp', texto): fallas += 1; continue   # se intenta otra vez en la próxima corrida
        ots('upgrade', sello)   # tarda unas horas en entrar en Bitcoin; mientras tanto no cambia nada
        (BLOQUES / f'{sello.name}.bak').unlink(missing_ok=True)
        sellos[n] = {'huella': b['huella'], 'bitcoin': None, **(en_bitcoin(texto, sello) or {})}
    indice.write_text(json.dumps(sellos, indent=1) + '\n')
    print(f"{len(bloques)} bloques, {sum(1 for s in sellos.values() if s['bitcoin'])} sellados en Bitcoin, {fallas} sin sello")


def probar():
    revisar(historial(), BLOQUES)
    ejemplo = 'https://raw.githubusercontent.com/opentimestamps/opentimestamps-client/master/examples/hello-world.txt'
    with tempfile.TemporaryDirectory() as t:
        nuevo, viejo = Path(t) / 'nuevo.txt', Path(t) / 'viejo.txt'
        nuevo.write_text('Prueba de Creativity')
        assert ots('stamp', nuevo) and en_bitcoin(nuevo, Path(f'{nuevo}.ots')) is None
        viejo.write_bytes(leer(ejemplo)); Path(f'{viejo}.ots').write_bytes(leer(ejemplo + '.ots'))
        assert en_bitcoin(viejo, Path(f'{viejo}.ots'))['bitcoin'] == 358391
    print('Todo correcto')


if __name__ == '__main__': probar() if '--prueba' in sys.argv else sellar()
