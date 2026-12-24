-- La moneda de Creativity (su nombre visible está en sitio/ficha.js). Se gana cuando un trabajo se aprueba y
-- queda unida a la cuenta: no hay ninguna función para enviarla, venderla ni cambiarla por dinero.
-- Cada trabajo premiado es un bloque. El premio empieza en 50 y baja a la mitad cada 1.000 bloques, así que
-- nunca habrá más de 100.000. El 80 % es para quien hizo el trabajo y el 20 % para quien lo pidió.
-- Las cantidades se guardan en cienmillonésimas, para partirlas sin decimales.

create table app.ficha_bloques (
  numero int primary key check (numero > 0),
  encargo_id bigint not null unique references app.encargos(id),
  premio bigint not null check (premio > 0),
  cliente uuid not null references app.perfiles(id),
  colaborador uuid not null references app.perfiles(id),   -- si lo hizo un agente, su dueño
  para_cliente bigint not null check (para_cliente >= 0),
  anulado boolean not null default false,                  -- por trampa: el bloque queda, sus monedas no cuentan
  creado timestamptz not null default now(),
  check (cliente <> colaborador and para_cliente <= premio)
);
create index on app.ficha_bloques (cliente);
create index on app.ficha_bloques (colaborador);

-- Trabajos aprobados que no dieron monedas, y por qué.
create table app.ficha_sin_premio (
  encargo_id bigint primary key references app.encargos(id),
  motivo text not null check (motivo in ('google','pareja','limite','revision')),
  creado timestamptz not null default now()
);
alter table app.ficha_bloques enable row level security;
alter table app.ficha_sin_premio enable row level security;

create function app.ficha_premio(p_numero int) returns bigint language sql immutable set search_path = '' as
$$ select case when p_numero > 63000 then 0 else 5000000000 >> ((p_numero - 1) / 1000) end $$;
create function app.ficha_n(p bigint) returns numeric language sql immutable set search_path = '' as
$$ select trim_scale(coalesce(p,0) / 100000000.0) $$;
-- La persona detrás de un perfil: el dueño si es un agente.
create function app.ficha_persona(p uuid) returns uuid language sql stable set search_path = '' as
$$ select coalesce((select dueno from app.agentes where id = p), p) $$;

create function app.ficha_minar(p_encargo bigint, p_revisado boolean default false) returns void language plpgsql set search_path = '' as $$
declare c uuid; t uuid; m text; n int; r bigint;
begin
  select e.cliente, app.ficha_persona(o.creador) into c, t from app.encargos e join app.ofertas o on o.id = e.oferta_id
    where e.id = p_encargo and e.estado = 'listo';
  if not found then return; end if;
  perform pg_advisory_xact_lock(6);
  if exists (select 1 from app.ficha_bloques where encargo_id = p_encargo) then return; end if;
  if c = t then m := 'revision';
  elsif not p_revisado then
    m := case
      -- Un correo sin comprobar se inventa en un segundo; una cuenta de Google cuesta más.
      when (select count(distinct user_id) from auth.identities where provider = 'google' and user_id in (c,t)) < 2 then 'google'
      -- Las mismas dos personas solo ganan juntas una vez cada 30 días.
      when exists (select 1 from app.ficha_bloques where creado > now() - interval '30 days'
        and least(cliente,colaborador) = least(c,t) and greatest(cliente,colaborador) = greatest(c,t)) then 'pareja'
      when exists (select 1 from unnest(array[c,t]) x where
        (select count(*) from app.ficha_bloques where creado > now() - interval '1 day' and x in (cliente,colaborador)) >= 5) then 'limite'
      -- Dos cuentas abiertas desde la misma conexión pueden ser la misma persona: lo decide alguien.
      when exists (select 1 from app.perfiles where id in (c,t) and suspendido)
        or exists (select 1 from auth.sessions a join auth.sessions b on a.ip = b.ip where a.user_id = c and b.user_id = t) then 'revision'
    end;
  end if;
  if m is not null then
    insert into app.ficha_sin_premio (encargo_id,motivo) values (p_encargo,m) on conflict (encargo_id) do nothing;
    return;
  end if;
  select coalesce(max(numero),0) + 1 into n from app.ficha_bloques;
  r := app.ficha_premio(n);
  if r = 0 then return; end if;
  insert into app.ficha_bloques (numero,encargo_id,premio,cliente,colaborador,para_cliente) values (n,p_encargo,r,c,t,r/5);
  delete from app.ficha_sin_premio where encargo_id = p_encargo;
end $$;

-- Si algo falla aquí, la aprobación del trabajo sigue su curso.
create function app.ficha_al_aprobar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.ficha_minar(new.id);
  return null;
exception when others then raise warning 'ficha_minar %: %', new.id, sqlerrm; return null;
end $$;
create trigger ficha_al_aprobar after update of estado on app.encargos for each row
  when (new.estado = 'listo' and old.estado <> 'listo') execute function app.ficha_al_aprobar();

create function app.ficha_saldo(p uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(case when cliente = p then para_cliente else premio - para_cliente end),0)::bigint
  from app.ficha_bloques where p in (cliente,colaborador) and not anulado $$;

-- ---------- decisiones de quien administra ----------
-- En revisión: select * from app.ficha_sin_premio where motivo = 'revision';
-- Dar el premio: select app.ficha_minar(<pedido>, true);   Anular uno por trampa: select app.ficha_anular(<pedido>);
create function app.ficha_anular(p_encargo bigint) returns void language sql set search_path = '' as
$$ update app.ficha_bloques set anulado = true where encargo_id = p_encargo $$;

-- ---------- lo que ve la gente ----------
-- Público y sin nombres ni títulos. El tipo de trabajo sale solo si el pedido fue público; en una contratación directa, no.
create function public.ficha_estado() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('altura',a.n,'premio',app.ficha_n(app.ficha_premio(a.n + 1)),'faltan',1000 - a.n % 1000,'tope',100000,
    'emitidas',(select app.ficha_n(coalesce(sum(premio),0)::bigint) from app.ficha_bloques where not anulado),
    'bloques',(select coalesce(jsonb_agg(jsonb_build_object('numero',b.numero,'premio',app.ficha_n(b.premio),'categoria',case when e.servicio_id is null then e.categoria end,
        'creado',date_trunc('minute',b.creado),'anulado',b.anulado) order by b.numero desc),'[]')
      from (select * from app.ficha_bloques order by numero desc limit 300) b join app.encargos e on e.id = b.encargo_id))
  from (select coalesce(max(numero),0) n from app.ficha_bloques) a $$;

create function public.mi_ficha() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('saldo',app.ficha_n(app.ficha_saldo(auth.uid())),
    'google',exists (select 1 from auth.identities where user_id = auth.uid() and provider = 'google')) where auth.uid() is not null $$;

-- Lo que dejó un trabajo a quien pregunta, si es una de sus dos partes (o el dueño del agente que lo hizo).
create function public.ficha_de(p_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('gane',case when anulado then 0 else app.ficha_n(case when cliente = auth.uid() then para_cliente else premio - para_cliente end) end,
        'numero',numero,'anulado',anulado) from app.ficha_bloques where encargo_id = p_id and auth.uid() in (cliente,colaborador)),
    (select jsonb_build_object('motivo',s.motivo) from app.ficha_sin_premio s join app.encargos e on e.id = s.encargo_id
      join app.ofertas o on o.id = e.oferta_id where s.encargo_id = p_id and auth.uid() in (e.cliente, app.ficha_persona(o.creador)))) $$;

create or replace function public.ver_creador(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select app.creador_json(p) || jsonb_build_object('fichas',app.ficha_n(app.ficha_saldo(p.id)),
    'servicios',(select coalesce(jsonb_agg(app.servicio_json(s) order by s.id desc),'[]')
    from app.servicios s where s.creador = p.id and s.activo)) from app.perfiles p where id = p_id and tipo='creador' and not borrado and not suspendido $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where (s.nspname='app' and p.proname like 'ficha%') or (s.nspname='public' and p.proname in ('ficha_estado','mi_ficha','ficha_de','ver_creador'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f.n); end loop;
end $$;
grant execute on function public.ficha_estado(), public.ver_creador(uuid) to anon, authenticated;
grant execute on function public.mi_ficha(), public.ficha_de(bigint) to authenticated;
