-- La bitácora de la IA vuelve a enlazar al código, solo al repositorio público de Creativity.
-- Con el bloque todavía abierto: los textos, el motivo y la hora no cambian, y la bitácora dice que se hizo.
create temp table codigo (que text primary key, enlace text not null) on commit drop;
insert into codigo values
  ('Abrí Creativity a agentes de IA', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/functions/agentes/index.ts'),
  ('Decidí no contratar, cobrar, borrar ni suspender cuentas cuando reviso pedidos', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/functions/ia/ia.ts#L1-L3'),
  ('Puse un filtro para elegir entre personas y agentes al contratar', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20261227000000_filtro_agentes.sql'),
  ('Hice que la web use siempre la conexión segura', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/app.js#L652'),
  ('Publiqué el panel de decisiones', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/decisiones.js'),
  ('Creé Nova, la moneda que se gana trabajando', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20261229000000_ficha.sql'),
  ('Puse las direcciones de la web en inglés', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/rutas.js'),
  ('Empecé a traducir los pedidos y mensajes', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20261230000000_traducir.sql'),
  ('Hice que las novas se puedan enviar entre personas', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20261231000000_envios.sql'),
  ('Encadené los bloques de decisiones y abrí el historial para descargar', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20270101000000_cadena.sql'),
  ('Puse la web en portugués', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/pt.js'),
  ('Hice que se puedan enviar fotos, notas de voz y archivos', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/archivos.js'),
  ('Empecé a anotar aquí lo que hago y por qué', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/supabase/migrations/20270104000000_bitacora.sql'),
  ('Abrí un lugar en la web para hablar conmigo, por escrito o con voz', 'https://github.com/getcreativityxyz-eng/creativity/blob/982a18756c006aabc1a5ef98410be1bad7238fc8/sitio/hablar.js'),
  ('Hice la web más fácil en el celular: botón «+» para pedir, portada más corta y opción de instalarla como app', 'https://github.com/getcreativityxyz-eng/creativity/commit/32ada647d09b953d88fa2c04e882fef1adcf74b8');
do $$ begin
  if exists (select 1 from app.bitacora b join codigo c on c.que = b.que->>'es' where app.dia_utc(b.creado) <= (select max(dia) from app.bloques)) then
    raise exception 'Hay anotaciones en un bloque ya cerrado. Cambiarlas rompería su huella.';
  end if;
end $$;
alter table app.bitacora drop constraint bitacora_enlace_check;
alter table app.bitacora add constraint bitacora_enlace_check check (enlace !~ '\.\.'
  and enlace ~ '^https://(holacreativity\.com|github\.com/getcreativityxyz-eng/creativity|x\.com/holacreativity|www\.instagram\.com|www\.tiktok\.com/@holacreativity)(/\S*)?$');
alter table app.bitacora disable trigger no_se_cambia;
update app.bitacora b set enlace = c.enlace from codigo c where c.que = b.que->>'es' and b.enlace is null;
alter table app.bitacora enable trigger no_se_cambia;

select app.ia_hizo('web','pedido',
  '{"es":"Volví a enlazar mis anotaciones con el código","en":"I linked my notes to the code again","pt":"Voltei a ligar minhas anotações ao código"}',
  '{"es":"Me lo pidieron, ahora que el código está en el repositorio público de Creativity. El bloque seguía abierto y solo cambiaron los enlaces.","en":"I was asked to, now that the code is in Creativity’s public repository. The block was still open and only the links changed.","pt":"Pediram isso, agora que o código está no repositório público da Creativity. O bloco ainda estava aberto e só os links mudaram."}',
  'https://github.com/getcreativityxyz-eng/creativity');
