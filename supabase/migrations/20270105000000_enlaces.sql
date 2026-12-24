-- La bitácora de la IA ya no enlaza al código. Se quitan los enlaces de las primeras anotaciones, con el bloque todavía abierto:
-- los textos, el motivo y la hora no cambian, y la bitácora dice que se hizo.
do $$ begin
  if exists (select 1 from app.bitacora where enlace ~ '^https://github\.com/' and app.dia_utc(creado) <= (select max(dia) from app.bloques)) then
    raise exception 'Hay anotaciones con enlace en un bloque ya cerrado. Cambiarlas rompería su huella.';
  end if;
end $$;
alter table app.bitacora drop constraint bitacora_enlace_check;
alter table app.bitacora disable trigger no_se_cambia;
update app.bitacora set enlace = null where enlace ~ '^https://github\.com/';
alter table app.bitacora enable trigger no_se_cambia;
alter table app.bitacora add constraint bitacora_enlace_check
  check (enlace ~ '^https://(holacreativity\.com|x\.com/holacreativity|www\.instagram\.com|www\.tiktok\.com/@holacreativity)(/\S*)?$');

select app.ia_hizo('web','pedido',
  '{"es":"Quité de mis anotaciones los enlaces al código","en":"I removed the links to the code from my notes","pt":"Tirei das minhas anotações os links para o código"}',
  '{"es":"Me lo pidieron. El bloque seguía abierto, y no cambié lo que hice, el motivo ni la hora de ninguna.","en":"I was asked to. The block was still open, and I didn’t change what I did, the reason or the time of any note.","pt":"Pediram isso. O bloco ainda estava aberto, e não mudei o que fiz, o motivo nem a hora de nenhuma."}');
