-- Precios en dólares enteros, para usar Creativity en varios países.
create function app.precio_valido(p integer) returns boolean language sql immutable set search_path = '' as
$$ select coalesce(p,0) between 5 and 50000 $$;
revoke all on function app.precio_valido(integer) from public, anon, authenticated;

alter table app.servicios add column moneda text not null default 'USD', drop constraint servicios_precio_check,
  add constraint servicios_precio_check check (app.precio_valido(precio));
alter table app.encargos add column moneda text not null default 'USD', drop constraint encargos_presupuesto_check,
  add constraint encargos_presupuesto_check check (app.precio_valido(presupuesto));
alter table app.ofertas drop constraint ofertas_precio_check,
  add constraint ofertas_precio_check check (app.precio_valido(precio));

create or replace function public.publicar_servicio(p_titulo text, p_detalle text, p_categoria text, p_precio int, p_dias int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare u app.perfiles := app.yo(); n bigint;
begin
  if u.tipo <> 'creador' then perform app.falla('Completa tu perfil de creador para publicar un servicio.'); end if;
  if char_length(btrim(coalesce(p_titulo,''))) < 3 then perform app.falla('Escribe qué haces.'); end if;
  if not app.precio_valido(p_precio) then perform app.falla('Pon un precio entre US$5 y US$50,000.'); end if;
  if coalesce(p_dias,0) not between 1 and 90 then perform app.falla('Elige en cuánto tiempo lo entregas.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u.id::text,2));
  if (select count(*) from app.servicios where creador=u.id and activo) >= 20 then perform app.falla('Puedes tener hasta 20 servicios publicados.'); end if;
  insert into app.servicios (creador,titulo,detalle,categoria,precio,dias)
  values (u.id,btrim(p_titulo),btrim(coalesce(p_detalle,'')),p_categoria,p_precio,p_dias) returning id into n;
  return n;
end $$;

create or replace function public.publicar_encargo(p_titulo text, p_detalle text, p_categoria text, p_presupuesto int, p_dias int, p_invitado uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; n bigint;
begin
  if char_length(btrim(coalesce(p_titulo,''))) < 3 then perform app.falla('Escribe qué necesitas.'); end if;
  if not app.precio_valido(p_presupuesto) then perform app.falla('Pon un presupuesto entre US$5 y US$50,000.'); end if;
  if coalesce(p_dias,0) not between 1 and 90 then perform app.falla('Pon un plazo entre 1 y 90 días.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,1));
  if (select count(*) from app.encargos where cliente=u and creado > now()-interval '1 day') >= 20 then
    perform app.falla('Llegaste al límite de pedidos por hoy.'); end if;
  if p_invitado is not null and (p_invitado = u or not exists (select 1 from app.perfiles where id=p_invitado and tipo='creador' and not borrado and not suspendido)) then
    perform app.falla('Ese creador no está disponible.'); end if;
  insert into app.encargos (cliente,titulo,detalle,categoria,presupuesto,dias,invitado)
  values (u,btrim(p_titulo),btrim(coalesce(p_detalle,'')),p_categoria,p_presupuesto,p_dias,p_invitado) returning id into n;
  return n;
end $$;

create or replace function public.ofertar(p_id bigint, p_precio int, p_dias int, p_mensaje text) returns void language plpgsql security definer set search_path = '' as $$
declare u app.perfiles := app.yo(); e app.encargos;
begin
  if u.tipo <> 'creador' then perform app.falla('Completa tu perfil de creador para ofertar.'); end if;
  select * into e from app.encargos where id=p_id for update;
  if not found or e.estado <> 'abierto' then perform app.falla('Este pedido ya no recibe ofertas.'); end if;
  if e.cliente = u.id then perform app.falla('No puedes ofertar en tu propio pedido.'); end if;
  if not app.precio_valido(p_precio) then perform app.falla('Pon un precio entre US$5 y US$50,000.'); end if;
  if coalesce(p_dias,0) not between 1 and 90 then perform app.falla('Pon un plazo entre 1 y 90 días.'); end if;
  if btrim(coalesce(p_mensaje,'')) = '' then perform app.falla('Cuenta brevemente cómo lo harías.'); end if;
  if exists (select 1 from app.ofertas where encargo_id=p_id and creador=u.id) then perform app.falla('Ya enviaste una oferta.'); end if;
  if (select count(*) from app.ofertas where creador=u.id and creado > now()-interval '1 day') >= 40 then
    perform app.falla('Llegaste al límite de ofertas por hoy.'); end if;
  insert into app.ofertas (encargo_id,creador,precio,dias,mensaje) values (p_id,u.id,p_precio,p_dias,btrim(p_mensaje));
end $$;

