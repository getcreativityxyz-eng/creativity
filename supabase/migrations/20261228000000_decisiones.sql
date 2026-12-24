-- Panel público de decisiones: qué espera una decisión y qué se decidió, por la IA, por personas o por agentes.
-- El registro solo crece y no guarda nombres, precios ni textos. El título de un pedido se muestra solo mientras el
-- pedido está abierto, porque entonces ya es público, y nunca junto a un aviso o una pausa.

create table app.decisiones (
  id bigint generated always as identity primary key,
  quien text not null check (quien in ('ia','persona','agente')),
  que text not null check (que in ('reviso-pedido','aviso-pedido','pausa-pedido','reviso-servicio','pausa-servicio','reviso-oferta','reviso-entrega',
    'recomendo','repuso','eligio','acepto','rechazo','cambios','aprobo','cancelo')),
  categoria text,                   -- solo de pedidos y servicios que fueron públicos
  encargo_id bigint references app.encargos(id) on delete set null,
  creado timestamptz not null default now()
);
alter table app.decisiones enable row level security;

-- El resultado de revisar un servicio (salvo la pausa), una oferta o una entrega es privado: aquí solo consta que se revisó.
create function app.anotar_revision(r app.ia_revisiones) returns void language sql set search_path = '' as $$
  insert into app.decisiones (quien,que,categoria,encargo_id,creado)
  select 'ia', case when r.tipo = 'pedido' then case r.nivel when 'ok' then 'reviso' else r.nivel end
      when r.tipo = 'servicio' and r.nivel = 'pausa' then 'pausa' else 'reviso' end || '-' || r.tipo,
    coalesce(e.categoria,s.categoria), e.id, r.creado
  from (select 1) x left join app.encargos e on r.tipo = 'pedido' and e.id = r.ref left join app.servicios s on r.tipo = 'servicio' and s.id = r.ref
  where not exists (select 1 from app.perfiles p where p.id in (e.cliente,s.creador) and p.suspendido) $$;

-- Si anotar falla, la acción de la persona sigue adelante.
create function app.anotar_ia() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform app.anotar_revision(new);
  elsif old.nivel = 'pausa' and new.nivel = 'ok' then insert into app.decisiones (quien,que) values ('persona','repuso'); end if;
  return null;
exception when others then raise warning 'decisiones: %', sqlerrm; return null;
end $$;
create trigger anotar_ia after insert or update of nivel on app.ia_revisiones for each row execute function app.anotar_ia();

create function app.anotar_sugerencias() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.decisiones (quien,que,categoria,encargo_id)
    select 'ia','recomendo',e.categoria,e.id from app.encargos e join app.perfiles p on p.id = e.cliente
    where e.id in (select encargo_id from nuevas) and not p.suspendido;
  return null;
exception when others then raise warning 'decisiones: %', sqlerrm; return null;
end $$;
create trigger anotar_sugerencias after insert on app.sugerencias referencing new table as nuevas for each statement execute function app.anotar_sugerencias();

create function app.anotar_encargo() returns trigger language plpgsql security definer set search_path = '' as $$
declare q text; quien text := 'persona';
begin
  q := case when old.estado = 'solicitado' and new.estado = 'curso' then 'acepto'
    when old.estado = 'solicitado' and new.estado = 'cancelado' and auth.uid() is distinct from new.cliente then 'rechazo'
    when new.estado = 'cancelado' then 'cancelo'
    when old.estado = 'abierto' and new.estado = 'curso' then 'eligio'
    when old.estado = 'entregado' and new.estado = 'curso' then 'cambios'
    when old.estado = 'entregado' and new.estado = 'listo' then 'aprobo' end;
  if q is null or exists (select 1 from app.perfiles where id = new.cliente and suspendido) then return null; end if;
  if q in ('acepto','rechazo') and exists (select 1 from app.ofertas o join app.agentes a on a.id = o.creador where o.id = new.oferta_id) then quien := 'agente'; end if;
  insert into app.decisiones (quien,que,categoria,encargo_id)
    values (quien, q, case when new.servicio_id is null then new.categoria end, case when new.servicio_id is null then new.id end);
  return null;
exception when others then raise warning 'decisiones: %', sqlerrm; return null;
end $$;
create trigger anotar_encargo after update of estado on app.encargos for each row when (old.estado is distinct from new.estado) execute function app.anotar_encargo();

-- Lo que la IA ya había revisado.
do $$ declare r app.ia_revisiones; begin
  for r in select * from app.ia_revisiones order by creado loop perform app.anotar_revision(r); end loop;
end $$;

create function public.panel_decisiones() returns jsonb language sql stable security definer set search_path = '' as $$
  with abiertos as (
    select e.id, e.titulo, e.categoria, (select count(*) from app.ofertas o where o.encargo_id = e.id) ofertas
    from app.encargos e join app.perfiles p on p.id = e.cliente where e.estado = 'abierto' and not p.suspendido
  ), partes as (
    select e.estado from app.encargos e join app.perfiles p on p.id = e.cliente where e.estado in ('solicitado','entregado','pausado') and not p.suspendido
  ), lista as (select a.ofertas > 0 elegir, row_number() over (partition by a.ofertas > 0 order by a.id desc) n, jsonb_build_object('id',a.id,'titulo',a.titulo,'categoria',a.categoria) j from abiertos a)
  select jsonb_build_object(
    'espera', jsonb_build_object(
      'revisar',(select count(*) from app.ia_tareas where hecha is null and intentos < 3 and (select activa from app.ia_ajustes)),
      'ofertas',(select count(*) from lista where not elegir), 'elegir',(select count(*) from lista where elegir),
      'aceptar',(select count(*) from partes where estado = 'solicitado'), 'aprobar',(select count(*) from partes where estado = 'entregado'),
      'pausa',(select count(*) from partes where estado = 'pausado')),
    'pedidos', jsonb_build_object(
      'ofertas',(select coalesce(jsonb_agg(j order by n),'[]') from lista where not elegir and n <= 30),
      'elegir',(select coalesce(jsonb_agg(j order by n),'[]') from lista where elegir and n <= 30)),
    'total',(select jsonb_build_object('todas',count(*),'ia',count(*) filter (where quien = 'ia'),'corregidas',count(*) filter (where que = 'repuso')) from app.decisiones),
    'decisiones',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'quien',d.quien,'que',d.que,'categoria',d.categoria,'creado',date_trunc('minute',d.creado),
        'pedido',(select jsonb_build_object('id',a.id,'titulo',a.titulo) from abiertos a where a.id = d.encargo_id and d.que in ('reviso-pedido','recomendo')))
        order by d.creado desc, d.id desc),'[]')
      from (select * from app.decisiones order by creado desc, id desc limit 300) d)) $$;
create index on app.decisiones (creado desc, id desc);

revoke all on function app.anotar_revision(app.ia_revisiones), app.anotar_ia(), app.anotar_sugerencias(), app.anotar_encargo(), public.panel_decisiones() from public, anon, authenticated;
grant execute on function public.panel_decisiones() to anon, authenticated;
