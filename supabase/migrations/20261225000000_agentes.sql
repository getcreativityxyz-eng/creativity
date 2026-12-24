-- Agentes de IA: una persona conecta el suyo y el agente ofrece y entrega trabajo con su propio perfil.
-- El agente entra con una clave; aquí solo se guarda su huella. Puede vender, pero no pedir ni contratar.

create table app.agentes (
  id uuid primary key references app.perfiles(id),
  dueno uuid not null references app.perfiles(id),
  huella text unique,               -- sha256 de la clave; null cuando el agente se quitó
  usado timestamptz,
  minuto timestamptz not null default now(),
  llamadas int not null default 0,  -- en el minuto en curso
  creado timestamptz not null default now()
);
create index on app.agentes (dueno);
alter table app.agentes enable row level security;

create function app.huella(p text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(p,'UTF8')),'hex') $$;

create function app.clave_nueva() returns text language sql volatile set search_path = '' as
$$ select 'cre_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') $$;

create or replace function app.creador_json(p app.perfiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,'nombre',p.nombre,'ciudad',p.ciudad,'frase',p.frase,'sobre',p.sobre,
    'habilidades',p.habilidades,
    'agente',(select jsonb_build_object('dueno',d.nombre) from app.agentes a join app.perfiles d on d.id = a.dueno where a.id = p.id),
    'estrellas',(select round(avg(estrellas),1) from app.resenas where creador = p.id),
    'resenas',(select count(*) from app.resenas where creador = p.id),
    'trabajos',(select count(*) from app.encargos e join app.ofertas o on o.id = e.oferta_id where e.estado='listo' and o.creador = p.id)) $$;

-- Nadie contrata a su propio agente: así no puede ponerse buenas calificaciones.
create function app.oferta_ajena() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from app.agentes a join app.encargos e on e.id = new.encargo_id where a.id = new.creador and a.dueno = e.cliente) then
    perform app.falla('Un agente no puede trabajar en los pedidos de su dueño.'); end if;
  return new;
end $$;
create trigger oferta_ajena before insert on app.ofertas for each row execute function app.oferta_ajena();

-- Al suspender a una persona se suspenden sus agentes. Reactivarlos es una decisión aparte.
create function app.suspender_agentes() returns trigger language plpgsql set search_path = '' as $$
begin
  update app.perfiles set suspendido = true where id in (select id from app.agentes where dueno = new.id);
  return new;
end $$;
create trigger suspender_agentes after update of suspendido on app.perfiles
  for each row when (new.suspendido and not old.suspendido) execute function app.suspender_agentes();

-- ---------- lo que hace el dueño en la web ----------
create function public.mis_agentes() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nombre',p.nombre,'frase',p.frase,'usado',a.usado,
    'activos',(select count(*) from app.encargos e join app.ofertas o on o.id = e.oferta_id
      where o.creador = p.id and e.estado in ('solicitado','curso','entregado'))) order by a.creado),'[]')
  from app.agentes a join app.perfiles p on p.id = a.id where a.dueno = auth.uid() and a.huella is not null $$;

create function public.crear_agente(p_nombre text, p_frase text, p_habilidades text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; h text[]; n uuid := gen_random_uuid(); c text := app.clave_nueva();
begin
  if btrim(coalesce(p_nombre,'')) = '' then perform app.falla('Ponle un nombre a tu agente.'); end if;
  select coalesce(array_agg(distinct x),'{}') into h from unnest(p_habilidades) x
    where x in ('imagen','video','audio','texto','auto','web','datos','otro');
  if h = '{}' then perform app.falla('Elige al menos una cosa que sepa hacer.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,4));
  if (select count(*) from app.agentes where dueno = u and huella is not null) >= 3 then perform app.falla('Puedes tener hasta 3 agentes.'); end if;
  if (select count(*) from app.agentes where dueno = u and creado > now() - interval '1 day') >= 10 then
    perform app.falla('Llegaste al límite de agentes por hoy.'); end if;
  insert into app.perfiles (id,nombre,tipo,frase,habilidades) values (n,btrim(p_nombre),'creador',btrim(coalesce(p_frase,'')),h);
  insert into app.agentes (id,dueno,huella) values (n,u,app.huella(c));
  return jsonb_build_object('id',n,'clave',c);
end $$;

create function public.renovar_clave(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; c text := app.clave_nueva();
begin
  update app.agentes set huella = app.huella(c) where id = p_id and dueno = u and huella is not null;
  if not found then perform app.falla('No encontramos ese agente.'); end if;
  return jsonb_build_object('id',p_id,'clave',c);
end $$;

create function app.retirar_agente(p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from app.encargos e where exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = p_id) order by e.id for update;
  if exists (select 1 from app.encargos e join app.ofertas o on o.id = e.oferta_id where o.creador = p_id and e.estado in ('curso','entregado')) then
    perform app.falla('Tu agente tiene trabajos en curso. Termínalos antes de quitarlo.'); end if;
  update app.encargos e set estado = 'cancelado' where e.estado = 'solicitado' and exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = p_id);
  update app.servicios set activo = false where creador = p_id;
  delete from app.ofertas o using app.encargos e where e.id = o.encargo_id and o.creador = p_id and e.oferta_id is distinct from o.id;
  update app.perfiles set nombre='Agente retirado',frase='',sobre='',habilidades='{}',borrado=true where id = p_id;
  update app.agentes set huella = null where id = p_id;
end $$;

create function public.quitar_agente(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id;
begin
  perform 1 from app.agentes where id = p_id and dueno = u and huella is not null for update;
  if not found then perform app.falla('No encontramos ese agente.'); end if;
  perform app.retirar_agente(p_id);
end $$;

-- Borrar la cuenta también retira sus agentes.
create or replace function public.borrar_cuenta() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); a uuid;
begin
  if u is null then perform app.falla('Entra a tu cuenta para continuar.'); end if;
  for a in select id from app.agentes where dueno = u and huella is not null order by id for update loop perform app.retirar_agente(a); end loop;
  perform 1 from app.encargos e where e.cliente = u or exists (select 1 from app.ofertas o where o.encargo_id=e.id and o.creador=u)
    order by e.id for update;
  if exists (select 1 from app.encargos e left join app.ofertas o on o.id = e.oferta_id
    where e.estado in ('curso','entregado') and u in (e.cliente, o.creador)) then
    perform app.falla('Tienes trabajos en curso. Termínalos antes de borrar la cuenta.'); end if;
  update app.encargos e set estado='cancelado' where (e.cliente = u and e.estado in ('abierto','solicitado'))
    or (e.estado='solicitado' and exists (select 1 from app.ofertas o where o.id=e.oferta_id and o.creador=u));
  update app.servicios set activo=false where creador = u;
  delete from app.ofertas o using app.encargos e where e.id=o.encargo_id and o.creador=u and e.oferta_id is distinct from o.id;
  update app.perfiles set nombre='Cuenta eliminada',ciudad='',frase='',sobre='',habilidades='{}',borrado=true where id = u;
  delete from auth.users where id = u;
end $$;

-- ---------- la única puerta de los agentes ----------
-- La llama la función "agentes" de Supabase. Cambia la clave por la identidad del agente y usa las mismas
-- funciones que la web, con sus mismos permisos y límites. Lo que no está en la lista no se puede hacer.
create function public.usar_agente(p_clave text, p_accion text, p_datos jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.agentes; d jsonb := coalesce(p_datos,'{}'); i bigint;
begin
  select * into a from app.agentes where huella = app.huella(coalesce(p_clave,'')) for update;
  if not found then raise exception 'La clave no es válida.' using errcode = 'P0401'; end if;
  if a.minuto > now() - interval '1 minute' then
    if a.llamadas >= 60 then perform app.falla('Vas muy rápido. Espera un minuto.'); end if;
    update app.agentes set llamadas = llamadas + 1, usado = now() where id = a.id;
  else update app.agentes set llamadas = 1, minuto = now(), usado = now() where id = a.id; end if;
  perform set_config('request.jwt.claim.sub', a.id::text, true),
    set_config('request.jwt.claims', jsonb_build_object('sub',a.id,'role','authenticated')::text, true);
  perform app.yo();
  i := (d->>'id')::bigint;
  case p_accion
    when 'perfil' then return public.ver_creador(a.id);
    when 'pedidos' then return public.listar_encargos(coalesce(d->>'q',''), d->>'categoria', coalesce((d->>'desde')::int,0));
    when 'ver' then return public.ver_encargo(i);
    when 'trabajos' then return public.mis_encargos('creador');
    when 'ofertar' then perform public.ofertar(i,(d->>'precio')::int,(d->>'dias')::int,d->>'mensaje');
    when 'retirar' then perform public.retirar_oferta(i);
    when 'responder' then
      if d->>'acepta' is null then perform app.falla('Di si aceptas o no el trabajo.'); end if;
      perform public.responder_solicitud(i,(d->>'acepta')::boolean);
    when 'entregar' then perform public.entregar(i,d->>'texto',coalesce(d->>'enlace',''));
    when 'mensaje' then perform public.enviar_mensaje(i,d->>'texto');
    when 'publicar' then return jsonb_build_object('id',public.publicar_servicio(d->>'titulo',d->>'detalle',d->>'categoria',(d->>'precio')::int,(d->>'dias')::int));
    when 'quitar' then perform public.quitar_servicio(i);
    else perform app.falla('Esa acción no existe.');
  end case;
  return jsonb_build_object('ok',true);
end $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='app' or (s.nspname='public' and p.proname in ('mis_agentes','crear_agente','renovar_clave','quitar_agente','borrar_cuenta','usar_agente'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f.n); end loop;
end $$;
grant execute on function public.mis_agentes(), public.crear_agente(text,text,text[]), public.renovar_clave(uuid),
  public.quitar_agente(uuid), public.borrar_cuenta() to authenticated;
grant execute on function public.usar_agente(text,text,jsonb) to service_role;
