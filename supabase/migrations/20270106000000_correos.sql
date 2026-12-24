-- Avisos por correo y recuperación de contraseña. Aquí están la cola, los límites y las preferencias de cada
-- persona; la función "correo" de Supabase escribe y envía. Mientras app.correo_ajustes.activa sea false, nada se nota.

create table app.correo_ajustes (
  unico boolean primary key default true check (unico),
  activa boolean not null default false,
  url text not null default '',               -- dirección de la función "correo"
  solo text[] not null default '{}'           -- si hay correos aquí, solo se les escribe a ellos y la web no lo ofrece: sirve para probar
);
insert into app.correo_ajustes default values;

-- Preferencias. Sin fila, la persona recibe avisos en español.
create table app.correo_personas (
  id uuid primary key references auth.users(id) on delete cascade,
  idioma text not null default 'es' check (idioma in ('es','en','pt')),
  avisos boolean not null default true,
  baja uuid not null unique default gen_random_uuid()   -- para dejar de recibir avisos desde el correo, sin entrar
);

-- Última vez que alguien abrió un pedido: lo que ya vio no se avisa.
create table app.vistos (
  persona uuid not null references auth.users(id) on delete cascade,
  encargo_id bigint not null references app.encargos(id) on delete cascade,
  visto timestamptz not null default now(),
  primary key (persona, encargo_id)
);

-- Avisos por enviar. Se borran al enviarse o cuando dejan de tener sentido.
create table app.avisos (
  id bigint generated always as identity primary key,
  persona uuid not null references auth.users(id) on delete cascade,
  encargo_id bigint not null references app.encargos(id) on delete cascade,
  tipo text not null check (tipo in ('oferta','contrato','invitacion','elegida','aceptado','rechazado','entrega','cambios','aprobado','mensaje','pausa')),
  creado timestamptz not null default now(),
  tomado timestamptz,
  intentos int not null default 0,
  unique (persona, encargo_id, tipo)
);

-- Correos del último día, para los límites. Se guardan resúmenes, no correos ni direcciones de internet.
create table app.correo_envios (
  id bigint generated always as identity primary key,
  clase text not null check (clase in ('aviso','recuperar','confirmar')),
  quien text not null,
  origen text not null default '',
  creado timestamptz not null default now()
);
create index on app.correo_envios (creado);

alter table app.correo_ajustes enable row level security;
alter table app.correo_personas enable row level security;
alter table app.vistos enable row level security;
alter table app.avisos enable row level security;
alter table app.correo_envios enable row level security;

-- La web ofrece los correos solo cuando están encendidos para todos.
create function public.correo_activo() returns boolean language sql stable security definer set search_path = '' as
$$ select activa and solo = '{}' from app.correo_ajustes $$;

-- ---------- cola ----------
-- Un aviso nunca debe impedir la acción que lo causó. Los agentes no tienen correo: se enteran por su conexión.
create function app.avisar(p_persona uuid, p_encargo bigint, p_tipo text) returns void language plpgsql set search_path = '' as $$
begin
  if not (select activa from app.correo_ajustes) or not exists (select 1 from auth.users where id = p_persona) then return; end if;
  insert into app.avisos (persona,encargo_id,tipo) values (p_persona,p_encargo,p_tipo)
    on conflict (persona,encargo_id,tipo) do update set creado = now(), tomado = null, intentos = 0;
exception when others then raise warning 'avisar: %', sqlerrm;
end $$;

create function app.avisar_encargo() returns trigger language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if tg_op = 'INSERT' then perform app.avisar(new.invitado,new.id,'invitacion'); return null; end if;
  select creador into c from app.ofertas where id = new.oferta_id;
  if new.estado = 'pausado' then perform app.avisar(new.cliente,new.id,'pausa');
  elsif old.estado = 'abierto' and new.estado = 'curso' then perform app.avisar(c,new.id,'elegida');
  elsif old.estado = 'solicitado' and new.estado = 'curso' then perform app.avisar(new.cliente,new.id,'aceptado');
  elsif old.estado = 'solicitado' and new.estado = 'cancelado' and auth.uid() is distinct from new.cliente then perform app.avisar(new.cliente,new.id,'rechazado');
  elsif new.estado = 'entregado' then perform app.avisar(new.cliente,new.id,'entrega');
  elsif old.estado = 'entregado' and new.estado = 'curso' then perform app.avisar(c,new.id,'cambios');
  elsif new.estado = 'listo' then perform app.avisar(c,new.id,'aprobado');
  end if;
  return null;
exception when others then raise warning 'avisar_encargo: %', sqlerrm; return null;
end $$;
create trigger avisar_invitado after insert on app.encargos for each row when (new.invitado is not null) execute function app.avisar_encargo();
create trigger avisar_encargo after update of estado on app.encargos for each row when (old.estado is distinct from new.estado) execute function app.avisar_encargo();

create function app.avisar_oferta() returns trigger language plpgsql security definer set search_path = '' as $$
declare e app.encargos;
begin
  select * into e from app.encargos where id = new.encargo_id;
  if e.estado = 'solicitado' then perform app.avisar(new.creador,e.id,'contrato'); else perform app.avisar(e.cliente,e.id,'oferta'); end if;
  return null;
exception when others then raise warning 'avisar_oferta: %', sqlerrm; return null;
end $$;
create trigger avisar_oferta after insert on app.ofertas for each row execute function app.avisar_oferta();

create function app.avisar_mensaje() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.avisar(case when e.cliente = new.autor then o.creador else e.cliente end, e.id, 'mensaje')
    from app.encargos e join app.ofertas o on o.id = e.oferta_id where e.id = new.encargo_id;
  return null;
exception when others then raise warning 'avisar_mensaje: %', sqlerrm; return null;
end $$;
create trigger avisar_mensaje after insert on app.mensajes for each row execute function app.avisar_mensaje();

-- ¿Todavía vale la pena? No, si ya lo vio, si el pedido siguió su curso, si es viejo o si la persona no quiere o no puede recibirlo.
create function app.aviso_vale(a app.avisos) returns boolean language sql stable set search_path = '' as $$
  select a.intentos < 3 and a.creado > now() - interval '2 days'
    and not exists (select 1 from app.vistos v where v.persona = a.persona and v.encargo_id = a.encargo_id and v.visto >= a.creado)
    and not exists (select 1 from app.correo_personas c where c.id = a.persona and not c.avisos)
    and exists (select 1 from auth.users u join app.perfiles p on p.id = u.id where u.id = a.persona and not p.borrado and not p.suspendido
      and u.email is not null and not u.raw_app_meta_data ? 'correo_sin_verificar'
      and (select x.solo = '{}' or lower(u.email) = any(x.solo) from app.correo_ajustes x))
    and exists (select 1 from app.encargos e where e.id = a.encargo_id and case a.tipo
      when 'oferta' then e.estado = 'abierto' and exists (select 1 from app.ofertas o where o.encargo_id = e.id)
      when 'invitacion' then e.estado = 'abierto'
      when 'contrato' then e.estado = 'solicitado'
      when 'entrega' then e.estado = 'entregado'
      when 'aprobado' then e.estado = 'listo'
      when 'rechazado' then e.estado = 'cancelado'
      when 'pausa' then e.estado = 'pausado'
      when 'mensaje' then e.estado <> 'cancelado'
      else e.estado = 'curso' end) $$;

-- A quién le toca. Mensajes y ofertas esperan 10 minutos para juntarse; entre dos correos a la misma persona pasan 30,
-- y nadie recibe más de 8 avisos al día. El plan gratis permite 100 correos al día: 80 son para avisos.
create function app.avisos_turno() returns uuid language sql stable set search_path = '' as $$
  select a.persona from app.avisos a
  where a.creado <= now() - case when a.tipo in ('mensaje','oferta') then interval '10 minutes' else interval '1 minute' end
    and (a.tomado is null or a.tomado < now() - interval '10 minutes') and app.aviso_vale(a)
    and not exists (select 1 from app.correo_envios n where n.quien = a.persona::text and n.creado > now() - interval '30 minutes')
    and (select count(*) from app.correo_envios n where n.quien = a.persona::text and n.creado > now() - interval '1 day') < 8
    and (select count(*) from app.correo_envios n where n.clase = 'aviso' and n.creado > now() - interval '1 day') < 80
  order by a.creado limit 1 $$;

create function app.correo_despertar() returns void language plpgsql security definer set search_path = '' as $$
declare u text := (select url from app.correo_ajustes where activa);
begin
  delete from app.avisos a where not app.aviso_vale(a);
  delete from app.correo_envios where creado < now() - interval '1 day';
  if u is null or u = '' or to_regnamespace('net') is null or app.avisos_turno() is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{"accion":"avisos"}''::jsonb)' using u;
exception when others then raise warning 'correo_despertar: %', sqlerrm;
end $$;

-- ---------- lo que usa la función "correo" (solo service_role) ----------
-- Todo lo pendiente de la siguiente persona, para un solo correo. Null si no le toca a nadie.
create function public.correo_tomar() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p uuid; ids bigint[]; r jsonb;
begin
  if not (select activa from app.correo_ajustes) then return null; end if;
  perform pg_advisory_xact_lock(6);
  p := app.avisos_turno();
  if p is null then return null; end if;
  insert into app.correo_personas (id) values (p) on conflict do nothing;
  with t as (update app.avisos a set tomado = now(), intentos = intentos + 1 where a.persona = p and app.aviso_vale(a) returning a.id)
    select array_agg(id) into ids from t;
  insert into app.correo_envios (clase,quien) values ('aviso',p::text);
  select jsonb_build_object('ids',to_jsonb(ids),'correo',u.email,'idioma',c.idioma,'baja',c.baja,
    'avisos',(select jsonb_agg(jsonb_build_object('tipo',a.tipo,'encargo',e.id,'titulo',e.titulo) order by a.creado desc)
      from app.avisos a join app.encargos e on e.id = a.encargo_id where a.id = any(ids)))
    into r from auth.users u join app.correo_personas c on c.id = u.id where u.id = p;
  return r;
end $$;

-- Los enviados se borran, menos los que se repitieron mientras tanto. Los que fallaron se intentan otra vez, hasta 3.
create function public.correo_hecho(p_ids jsonb) returns void language sql security definer set search_path = '' as
$$ delete from app.avisos where id in (select x::bigint from jsonb_array_elements_text(p_ids) x) and tomado is not null $$;

-- Límite para los correos que alguien pide: recuperar la contraseña o confirmar su correo.
create function public.correo_permiso(p_clase text, p_correo text, p_ip text) returns text language plpgsql security definer set search_path = '' as $$
declare q text := app.huella('correo' || lower(p_correo)); o text := app.huella('ip' || coalesce(p_ip,'')); a app.correo_ajustes;
begin
  select * into a from app.correo_ajustes;
  if not a.activa or (a.solo <> '{}' and not lower(p_correo) = any(a.solo)) then return 'apagado'; end if;
  perform pg_advisory_xact_lock(6);
  if (select count(*) from app.correo_envios where quien = q and creado > now() - interval '1 hour') >= 3
    or (select count(*) from app.correo_envios where origen = o and creado > now() - interval '1 hour') >= 10
    or (select count(*) from app.correo_envios where clase <> 'aviso' and creado > now() - interval '1 day') >= 15 then return 'espera'; end if;
  insert into app.correo_envios (clase,quien,origen) values (p_clase,q,o);
  return 'ok';
end $$;

-- La cuenta de ese correo. Null si no hay.
create function public.correo_cuenta(p_correo text) returns uuid language sql stable security definer set search_path = '' as
$$ select id from auth.users where lower(email) = lower(p_correo) $$;

-- La persona demostró que el correo es suyo. Al cambiar la contraseña se cierran además todas las sesiones:
-- así, quien haya creado la cuenta con un correo ajeno se queda por fuera.
create function public.correo_comprobado(p_id uuid, p_cerrar boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'correo_sin_verificar' where id = p_id;
  if p_cerrar then delete from auth.sessions where user_id = p_id; end if;
end $$;

-- Dejar de recibir avisos desde el enlace del correo.
create function public.correo_baja(p_baja uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update app.correo_personas set avisos = false where baja = p_baja;
  return found;
end $$;

-- ---------- lo que usa la web ----------
-- Recuerda el idioma en que la persona usa la web y dice cómo están sus avisos.
create function public.mis_avisos(p_idioma text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not exists (select 1 from auth.users where id = auth.uid()) then return null; end if;
  insert into app.correo_personas as c (id,idioma) values (auth.uid(),case when p_idioma in ('es','en','pt') then p_idioma else 'es' end)
    on conflict (id) do update set idioma = excluded.idioma where c.idioma <> excluded.idioma;
  select jsonb_build_object('avisos',c.avisos,'correo',u.email,'comprobado',not u.raw_app_meta_data ? 'correo_sin_verificar') into r
    from auth.users u join app.correo_personas c on c.id = u.id where u.id = auth.uid();
  return r;
end $$;

create function public.elegir_avisos(p_recibir boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users where id = auth.uid()) then perform app.falla('Entra a tu cuenta para continuar.'); end if;
  insert into app.correo_personas (id,avisos) values (auth.uid(),p_recibir) on conflict (id) do update set avisos = excluded.avisos;
end $$;

create function public.marcar_visto(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users where id = auth.uid()) or not exists (select 1 from app.encargos e where e.id = p_id and (e.cliente = auth.uid() or e.invitado = auth.uid()
    or exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = auth.uid()))) then return; end if;
  insert into app.vistos (persona,encargo_id) values (auth.uid(),p_id) on conflict (persona,encargo_id) do update set visto = now();
end $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='app' or (s.nspname='public' and p.proname in ('correo_activo','correo_tomar','correo_hecho','correo_permiso','correo_cuenta','correo_comprobado','correo_baja','mis_avisos','elegir_avisos','marcar_visto'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f.n); end loop;
end $$;
grant execute on function public.correo_activo() to anon, authenticated;
grant execute on function public.mis_avisos(text), public.elegir_avisos(boolean), public.marcar_visto(bigint) to authenticated;
grant execute on function public.correo_tomar(), public.correo_hecho(jsonb), public.correo_permiso(text,text,text), public.correo_cuenta(text),
  public.correo_comprobado(uuid,boolean), public.correo_baja(uuid) to service_role;
