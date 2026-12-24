-- Bloques encadenados del panel de decisiones. Cada día con decisiones, en hora universal (UTC), se cierra en un bloque
-- que guarda la huella (SHA-256) de su texto, y el texto incluye la huella del bloque anterior.
-- Las huellas se comprueban contra el texto que sale de app.decisiones en ese momento: si algo viejo cambia, no coinciden.
-- Límite: quien maneja la base podría rehacer toda la cadena. Eso solo se nota comparando con una copia descargada antes.

create table app.bloques (
  numero int primary key check (numero > 0),
  dia date not null unique,
  anterior text not null,            -- huella del bloque anterior; 64 ceros en el primero
  huella text not null,
  creado timestamptz not null default now()
);
alter table app.bloques enable row level security;

create function app.dia_utc(t timestamptz) returns date language sql immutable set search_path = '' as $$ select (t at time zone 'UTC')::date $$;
create index on app.decisiones (app.dia_utc(creado));

-- Lo que se firma con la huella. Cambiar este formato rompe la comprobación de todo lo ya cerrado.
create function app.bloque_texto(p_numero int, p_dia date, p_anterior text) returns text language sql stable set search_path = '' as $$
  select 'Creativity, bloque ' || p_numero || E'\nDía: ' || to_char(p_dia,'YYYY-MM-DD') || E'\nHuella anterior: ' || p_anterior || coalesce((
    select string_agg(E'\n' || concat_ws(' ', d.id, to_char(d.creado at time zone 'UTC','YYYY-MM-DD"T"HH24:MI"Z"'), d.quien, d.que, d.categoria), '' order by d.id)
    from app.decisiones d where app.dia_utc(d.creado) = p_dia),'') $$;

-- Cierra los días que ya terminaron. Se puede llamar las veces que sea.
create function app.cerrar_bloques() returns void language plpgsql security definer set search_path = '' as $$
declare u app.bloques; d date; a text;
begin
  perform pg_advisory_xact_lock(8);
  loop
    select * into u from app.bloques order by numero desc limit 1;
    -- Diez minutos de espera, para lo que se estuviera guardando justo a medianoche.
    select min(app.dia_utc(creado)) into d from app.decisiones
      where app.dia_utc(creado) < app.dia_utc(now() - interval '10 minutes') and (u.dia is null or app.dia_utc(creado) > u.dia);
    exit when d is null;
    a := coalesce(u.huella, repeat('0',64));
    insert into app.bloques (numero,dia,anterior,huella)
      values (coalesce(u.numero,0) + 1, d, a, encode(sha256(convert_to(app.bloque_texto(coalesce(u.numero,0) + 1, d, a),'UTF8')),'hex'));
  end loop;
end $$;

-- Una decisión que llega tarde entra en el día abierto, no en uno cerrado.
create function app.decision_a_tiempo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app.dia_utc(new.creado) <= (select max(dia) from app.bloques) then new.creado := clock_timestamp(); end if;
  return new;
end $$;
create trigger decision_a_tiempo before insert on app.decisiones for each row execute function app.decision_a_tiempo();

-- Evita cambios por error. El vínculo con el pedido no forma parte del bloque y sí puede quedar vacío.
create function app.no_se_cambia() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'El historial de decisiones no se cambia ni se borra.'; end $$;
create trigger no_se_cambia before update of id, quien, que, categoria, creado or delete on app.decisiones for each row execute function app.no_se_cambia();
create trigger no_se_vacia before truncate on app.decisiones for each statement execute function app.no_se_cambia();
create trigger no_se_cambia before update or delete on app.bloques for each row execute function app.no_se_cambia();
create trigger no_se_vacia before truncate on app.bloques for each statement execute function app.no_se_cambia();

-- ---------- lo que ve la gente: lo mismo que el panel, sin nombres, precios ni textos ----------
create function public.bloques_decisiones() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('numero',numero,'dia',dia,'anterior',anterior,'huella',huella) order by numero desc),'[]')
  from (select * from app.bloques order by numero desc limit 300) b $$;

create function public.historial(p_desde int default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('numero',numero,'huella',huella,'texto',app.bloque_texto(numero,dia,anterior)) order by numero),'[]')
  from (select * from app.bloques where numero > p_desde order by numero limit 200) b $$;

revoke all on function app.dia_utc(timestamptz), app.bloque_texto(int,date,text), app.cerrar_bloques(), app.decision_a_tiempo(), app.no_se_cambia(),
  public.bloques_decisiones(), public.historial(int) from public, anon, authenticated;
grant execute on function public.bloques_decisiones(), public.historial(int) to anon, authenticated;

select app.cerrar_bloques();
do $$ begin
  if to_regnamespace('cron') is not null then perform cron.schedule('bloques', '12 * * * *', 'select app.cerrar_bloques()'); end if;
end $$;
