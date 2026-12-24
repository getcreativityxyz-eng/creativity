-- Enviar la moneda entre personas. Es un regalo dentro de Creativity: no hay precio, venta ni retiro.
-- Cada envío queda anotado y solo lo ven sus dos partes. Lo que se ganó trabajando se cuenta aparte del saldo,
-- para que nadie mejore su perfil con monedas recibidas.

create table app.ficha_envios (
  id bigint generated always as identity primary key,
  de uuid not null references app.perfiles(id),
  para uuid not null references app.perfiles(id),
  cantidad bigint not null check (cantidad >= 100000000),
  creado timestamptz not null default now(),
  check (de <> para)
);
create index on app.ficha_envios (de, creado);
create index on app.ficha_envios (para, creado);
alter table app.ficha_envios enable row level security;

-- Lo ganado con trabajo. El saldo puede quedar bajo cero si se anula un premio que ya se envió: se muestra 0 y no deja enviar.
create function app.ficha_ganadas(p uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(case when cliente = p then para_cliente else premio - para_cliente end),0)::bigint
  from app.ficha_bloques where p in (cliente,colaborador) and not anulado $$;
create or replace function app.ficha_saldo(p uuid) returns bigint language sql stable set search_path = '' as $$
  select app.ficha_ganadas(p) + coalesce((select sum(case when para = p then cantidad else -cantidad end) from app.ficha_envios where p in (de,para)),0)::bigint $$;
create function app.ficha_google(p uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select 1 from auth.identities where user_id = p and provider = 'google') $$;
-- Hasta 100 al día por persona.
create function app.ficha_quedan_hoy(p uuid) returns bigint language sql stable set search_path = '' as
$$ select greatest(0, 10000000000 - coalesce(sum(cantidad),0))::bigint from app.ficha_envios where de = p and creado > now() - interval '1 day' $$;

-- A quién le llega: la persona, o el dueño si el perfil es de un agente.
create function public.ficha_destino(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',p.id,'nombre',p.nombre,'recibe',app.ficha_google(p.id),'agente',p.id <> p_id,'yo',p.id = auth.uid())
  from app.perfiles p where p.id = app.ficha_persona(p_id) and not p.borrado and not p.suspendido
    and not exists (select 1 from app.perfiles x where x.id = p_id and (x.borrado or x.suspendido)) $$;

create function public.ficha_enviar(p_para uuid, p_cantidad numeric) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; d jsonb := public.ficha_destino(p_para); n bigint;
begin
  if d is null then perform app.falla('No encontramos a esa persona.'); end if;
  if (d->>'yo')::boolean then perform app.falla('No puedes enviarte a ti.'); end if;
  if not app.ficha_google(u) then perform app.falla('Para enviar, entra con Google usando el mismo correo de tu cuenta.'); end if;
  if not (d->>'recibe')::boolean then perform app.falla('Esa persona todavía no puede recibir. Primero tiene que entrar con Google.'); end if;
  if p_cantidad is null or p_cantidad not between 1 and 100 or p_cantidad <> round(p_cantidad,2) then
    perform app.falla('Escribe una cantidad entre 1 y 100.'); end if;
  n := p_cantidad * 100000000;
  perform pg_advisory_xact_lock(hashtextextended(u::text,7));
  if n > app.ficha_saldo(u) then perform app.falla('No tienes suficientes.'); end if;
  if n > app.ficha_quedan_hoy(u) then perform app.falla('Puedes enviar hasta 100 al día. Inténtalo mañana o envía menos.'); end if;
  insert into app.ficha_envios (de,para,cantidad) values (u,(d->>'id')::uuid,n);
end $$;

create or replace function public.mi_ficha() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',auth.uid(),'saldo',app.ficha_n(greatest(0,app.ficha_saldo(auth.uid()))),'google',app.ficha_google(auth.uid()),
    'quedan',app.ficha_n(app.ficha_quedan_hoy(auth.uid())),
    'envios',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'enviado',e.de = auth.uid(),'cantidad',app.ficha_n(e.cantidad),'nombre',p.nombre,'creado',e.creado) order by e.id desc),'[]')
      from (select * from app.ficha_envios where auth.uid() in (de,para) order by id desc limit 20) e
      join app.perfiles p on p.id = case when e.de = auth.uid() then e.para else e.de end)) where auth.uid() is not null $$;

create or replace function public.ver_creador(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select app.creador_json(p) || jsonb_build_object('fichas',app.ficha_n(app.ficha_ganadas(p.id)),
    'servicios',(select coalesce(jsonb_agg(app.servicio_json(s) order by s.id desc),'[]')
    from app.servicios s where s.creador = p.id and s.activo)) from app.perfiles p where id = p_id and tipo='creador' and not borrado and not suspendido $$;

revoke all on function app.ficha_ganadas(uuid), app.ficha_google(uuid), app.ficha_quedan_hoy(uuid),
  public.ficha_destino(uuid), public.ficha_enviar(uuid,numeric) from public, anon, authenticated;
grant execute on function public.ficha_destino(uuid), public.ficha_enviar(uuid,numeric) to authenticated;
