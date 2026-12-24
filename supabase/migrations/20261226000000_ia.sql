-- La IA que mueve el mercado: aclara pedidos, los conecta con quien puede hacerlos, revisa lo que se publica
-- y responde dudas. Aquí están sus límites, su cola de trabajo y lo que puede cambiar. La función "ia" de
-- Supabase habla con el modelo. Mientras app.ia_ajustes.activa sea false, nada de esto se nota.

create table app.ia_ajustes (
  unico boolean primary key default true check (unico),
  activa boolean not null default false,
  tope_mes numeric not null default 10 check (tope_mes >= 0),   -- dólares por mes; al llegar, la IA se detiene
  url text not null default ''                                  -- dirección de la función "ia"
);
insert into app.ia_ajustes default values;

create table app.ia_uso (
  id bigint generated always as identity primary key,
  quien text not null,              -- resumen de la persona o de su dirección de internet, nunca el dato
  accion text not null,
  micros bigint not null default 0, -- costo en millonésimas de dólar
  creado timestamptz not null default now()
);
create index on app.ia_uso (creado);
create index on app.ia_uso (quien, creado);

create table app.ia_tareas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('pedido','servicio','oferta','entrega')),
  ref bigint not null,
  intentos int not null default 0,
  tomada timestamptz,
  hecha timestamptz,
  creado timestamptz not null default now()
);
create index on app.ia_tareas (id) where hecha is null;

-- Resultado de cada revisión. "aviso" lo ve quien debe tener cuidado; "pausa" retira la publicación hasta que una persona la mire.
create table app.ia_revisiones (
  tipo text not null,
  ref bigint not null,
  nivel text not null check (nivel in ('ok','aviso','pausa')),
  nota text not null default '' check (char_length(nota) <= 400),
  creado timestamptz not null default now(),
  primary key (tipo, ref)
);

create table app.sugerencias (
  encargo_id bigint not null references app.encargos(id) on delete cascade,
  creador uuid not null references app.perfiles(id),
  motivo text not null check (char_length(motivo) between 1 and 300),
  primary key (encargo_id, creador)
);
create index on app.sugerencias (creador);

alter table app.ia_ajustes enable row level security;
alter table app.ia_uso enable row level security;
alter table app.ia_tareas enable row level security;
alter table app.ia_revisiones enable row level security;
alter table app.sugerencias enable row level security;

alter table app.encargos drop constraint encargos_estado_check,
  add constraint encargos_estado_check check (estado in ('solicitado','abierto','pausado','curso','entregado','listo','cancelado'));

create function public.ia_activa() returns boolean language sql stable security definer set search_path = '' as
$$ select activa from app.ia_ajustes $$;

-- ---------- cola de trabajo ----------
create function app.ia_encolar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select activa from app.ia_ajustes) then insert into app.ia_tareas (tipo,ref) values (tg_argv[0],new.id); end if;
  return null;
end $$;
create trigger ia_pedido after insert on app.encargos for each row when (new.estado = 'abierto') execute function app.ia_encolar('pedido');
create trigger ia_servicio after insert on app.servicios for each row execute function app.ia_encolar('servicio');
create trigger ia_oferta after insert on app.ofertas for each row when (new.mensaje <> 'Servicio contratado') execute function app.ia_encolar('oferta');
create trigger ia_entrega after insert on app.entregas for each row execute function app.ia_encolar('entrega');

-- Despierta a la función "ia" cuando hay tareas. Si falla, la publicación no se ve afectada y se reintenta cada minuto.
create function app.ia_despertar() returns void language plpgsql security definer set search_path = '' as $$
declare u text := (select url from app.ia_ajustes where activa);
begin
  if u is null or u = '' or to_regnamespace('net') is null then return; end if;
  if not exists (select 1 from app.ia_tareas where hecha is null and intentos < 3 and (tomada is null or tomada < now() - interval '3 minutes')) then return; end if;
  execute 'select net.http_post(url := $1, body := ''{"accion":"tareas"}''::jsonb)' using u;
exception when others then raise warning 'ia_despertar: %', sqlerrm;
end $$;
create function app.ia_al_encolar() returns trigger language plpgsql security definer set search_path = '' as
$$ begin perform app.ia_despertar(); return null; end $$;
create trigger ia_al_encolar after insert on app.ia_tareas for each statement execute function app.ia_al_encolar();

-- ---------- lo que usa la función "ia" (solo service_role) ----------
-- Decide si se puede llamar al modelo ahora y deja anotada la llamada.
create function public.ia_permiso(p_quien text, p_accion text) returns text language plpgsql security definer set search_path = '' as $$
declare q text := md5('creativity' || coalesce(p_quien,'')); a app.ia_ajustes;
begin
  select * into a from app.ia_ajustes;
  if not a.activa then return 'apagada'; end if;
  perform pg_advisory_xact_lock(5);
  if (select coalesce(sum(micros),0) from app.ia_uso where creado >= date_trunc('month', now())) >= a.tope_mes * 1000000 then return 'tope'; end if;
  if p_accion = 'tareas' then return 'ok'; end if;   -- las tareas las limitan las publicaciones de cada persona
  if (select count(*) from app.ia_uso where quien = q and creado > now() - interval '1 hour') >= 30
    or (select count(*) from app.ia_uso where creado > now() - interval '1 hour') >= 600 then return 'espera'; end if;
  insert into app.ia_uso (quien,accion) values (q,p_accion);
  return 'ok';
end $$;

create function public.ia_costo(p_accion text, p_micros bigint) returns void language sql security definer set search_path = '' as
$$ insert into app.ia_uso (quien,accion,micros) values ('costo','costo-'||p_accion,greatest(p_micros,0)) $$;

-- Entrega la siguiente tarea con lo que el modelo necesita leer. Null si no hay.
create function public.ia_tomar() returns jsonb language plpgsql security definer set search_path = '' as $$
declare t app.ia_tareas; e app.encargos; d jsonb; c jsonb;
begin
  loop
    update app.ia_tareas set tomada = now(), intentos = intentos + 1 where id = (
      select id from app.ia_tareas where hecha is null and intentos < 3 and (tomada is null or tomada < now() - interval '3 minutes')
      order by id limit 1 for update skip locked) returning * into t;
    if not found then return null; end if;
    d := null; c := '[]';
    if t.tipo = 'pedido' then
      select * into e from app.encargos where id = t.ref and estado = 'abierto';
      if found then
        d := jsonb_build_object('titulo',e.titulo,'detalle',e.detalle,'categoria',e.categoria,'presupuesto',e.presupuesto,'dias',e.dias);
        -- Candidatos: saben hacer ese tipo de trabajo, y no son quien pide ni un agente suyo.
        select coalesce(jsonb_agg(app.creador_json(p) || jsonb_build_object('servicios',
          (select coalesce(jsonb_agg(jsonb_build_object('titulo',s.titulo,'precio',s.precio,'dias',s.dias)),'[]')
            from (select * from app.servicios where creador = p.id and activo order by id desc limit 5) s))),'[]') into c
        from (select * from app.perfiles p where p.tipo='creador' and not p.borrado and not p.suspendido and p.id <> e.cliente
          and p.id is distinct from e.invitado and e.categoria = any(p.habilidades)
          and not exists (select 1 from app.agentes a where a.id = p.id and a.dueno = e.cliente)
          order by (select count(*) from app.resenas r where r.creador = p.id and r.estrellas >= 4) desc, p.creado desc limit 30) p;
      end if;
    elsif t.tipo = 'servicio' then
      select jsonb_build_object('titulo',titulo,'detalle',detalle,'categoria',categoria,'precio',precio,'dias',dias) into d from app.servicios where id = t.ref and activo;
    elsif t.tipo = 'oferta' then
      select jsonb_build_object('pedido',jsonb_build_object('titulo',x.titulo,'detalle',x.detalle,'presupuesto',x.presupuesto),'oferta',o.mensaje,'precio',o.precio,'dias',o.dias)
        into d from app.ofertas o join app.encargos x on x.id = o.encargo_id where o.id = t.ref and x.estado = 'abierto';
    else
      select jsonb_build_object('pedido',jsonb_build_object('titulo',x.titulo,'detalle',x.detalle),'entrega',n.texto,'enlace',n.enlace)
        into d from app.entregas n join app.encargos x on x.id = n.encargo_id where n.id = t.ref and x.estado = 'entregado';
    end if;
    if d is not null then return jsonb_build_object('id',t.id,'tipo',t.tipo,'datos',d,'candidatos',c); end if;
    update app.ia_tareas set hecha = now() where id = t.id;   -- ya no aplica
  end loop;
end $$;

-- Guarda la revisión. Una pausa solo retira pedidos abiertos y servicios; no toca trabajos en curso ni cuentas.
create function public.ia_revisar(p_tarea bigint, p_nivel text, p_nota text) returns void language plpgsql security definer set search_path = '' as $$
declare t app.ia_tareas; n text := p_nivel;
begin
  select * into t from app.ia_tareas where id = p_tarea and hecha is null for update;
  if not found then return; end if;
  if n = 'pausa' and t.tipo not in ('pedido','servicio') then n := 'aviso'; end if;
  insert into app.ia_revisiones (tipo,ref,nivel,nota) values (t.tipo,t.ref,n,left(btrim(coalesce(p_nota,'')),400))
    on conflict (tipo,ref) do nothing;
  if n = 'pausa' and t.tipo = 'pedido' then update app.encargos set estado = 'pausado' where id = t.ref and estado = 'abierto'; end if;
  if n = 'pausa' and t.tipo = 'servicio' then update app.servicios set activo = false where id = t.ref; end if;
end $$;

-- Cierra la tarea y, en un pedido, guarda hasta 3 recomendaciones.
create function public.ia_cerrar(p_tarea bigint, p_sugeridos jsonb default '[]') returns void language plpgsql security definer set search_path = '' as $$
declare t app.ia_tareas;
begin
  update app.ia_tareas set hecha = now() where id = p_tarea and hecha is null returning * into t;
  if not found or t.tipo <> 'pedido' then return; end if;
  insert into app.sugerencias (encargo_id,creador,motivo)
    select t.ref, p.id, left(btrim(x->>'motivo'),300) from jsonb_array_elements(p_sugeridos) x
      join app.perfiles p on p.id = (x->>'id')::uuid join app.encargos e on e.id = t.ref
    where p.tipo='creador' and not p.borrado and not p.suspendido and e.estado = 'abierto' and p.id <> e.cliente and btrim(x->>'motivo') <> ''
      and not exists (select 1 from app.agentes a where a.id = p.id and a.dueno = e.cliente)
    limit 3 on conflict do nothing;
end $$;

-- ---------- decisión de una persona ----------
-- Quien administra devuelve a la vista algo que la IA pausó: select app.ia_reponer('pedido', 12);
create function app.ia_reponer(p_tipo text, p_ref bigint) returns void language plpgsql set search_path = '' as $$
begin
  update app.ia_revisiones set nivel = 'ok', nota = '' where tipo = p_tipo and ref = p_ref;
  if p_tipo = 'pedido' then update app.encargos set estado = 'abierto' where id = p_ref and estado = 'pausado'; end if;
  if p_tipo = 'servicio' then update app.servicios set activo = true where id = p_ref; end if;
end $$;

-- ---------- lo que ve la gente ----------
create function public.mis_pausas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'titulo',s.titulo,'nota',r.nota) order by s.id desc),'[]')
  from app.servicios s join app.ia_revisiones r on r.tipo='servicio' and r.ref=s.id and r.nivel='pausa'
  where s.creador = auth.uid() and not s.activo and s.creado > now() - interval '30 days' $$;

create or replace function public.cancelar_encargo(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  select estado into s from app.encargos where id=p_id;
  perform app.tomar(p_id,'cliente',case when s in ('solicitado','pausado') then s else 'abierto' end);
  update app.encargos set estado='cancelado' where id=p_id;
end $$;

create or replace function app.tarjeta(e app.encargos) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',e.id,'titulo',e.titulo,'categoria',e.categoria,'presupuesto',e.presupuesto,
    'dias',e.dias,'estado',e.estado,'creado',e.creado,
    'cliente',(select jsonb_build_object('id',p.id,'nombre',p.nombre) from app.perfiles p where p.id = e.cliente),
    'ofertas',(select count(*) from app.ofertas o where o.encargo_id = e.id),
    'rol',case when auth.uid() = e.cliente then 'cliente'
      when exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = auth.uid()) then 'creador'
      when exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = auth.uid()) then 'oferta' end,
    'servicio',e.servicio_id is not null,'invitado',e.invitado is not null and e.invitado = auth.uid(),
    'sugerido',exists (select 1 from app.sugerencias g where g.encargo_id = e.id and g.creador = auth.uid()),
    'acuerdo',(select jsonb_build_object('precio',o.precio,'dias',o.dias,'creador',jsonb_build_object('id',p.id,'nombre',p.nombre))
      from app.ofertas o join app.perfiles p on p.id = o.creador
      where o.id = e.oferta_id and auth.uid() in (e.cliente, o.creador))) $$;

create or replace function public.mis_encargos(p_como text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.tarjeta(x.e) order by x.id desc),'[]') from (
    select e, e.id from app.encargos e where auth.uid() is not null and case p_como
      when 'cliente' then e.cliente = auth.uid() and e.estado <> 'cancelado'
      when 'creador' then exists (select 1 from app.ofertas o where o.encargo_id=e.id and o.creador=auth.uid())
        or (e.estado = 'abierto' and (e.invitado = auth.uid() or exists (select 1 from app.sugerencias g where g.encargo_id=e.id and g.creador=auth.uid())))
      else false end
    order by e.id desc limit 200) x $$;

create or replace function public.ver_encargo(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e app.encargos; t jsonb; r text;
begin
  select * into e from app.encargos where id = p_id;
  if not found then return null; end if;
  t := app.tarjeta(e); r := t->>'rol';
  if r is null and (e.estado <> 'abierto' or exists (select 1 from app.perfiles where id=e.cliente and suspendido)) then return null; end if;
  t := t || jsonb_build_object('detalle',e.detalle,
    'lista',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'precio',o.precio,'dias',o.dias,'mensaje',o.mensaje,
        'creador',app.creador_json(p),
        'aviso',(select v.nota from app.ia_revisiones v where v.tipo='oferta' and v.ref=o.id and v.nivel='aviso' and e.cliente = auth.uid())) order by o.id),'[]')
      from app.ofertas o join app.perfiles p on p.id=o.creador
      where o.encargo_id=e.id and auth.uid() in (e.cliente, o.creador)));
  if r is null or r = 'oferta' then
    t := t || jsonb_build_object('aviso',(select nota from app.ia_revisiones where tipo='pedido' and ref=e.id and nivel='aviso'));
  end if;
  if r = 'cliente' then
    t := t || jsonb_build_object(
      'pausa',(select nota from app.ia_revisiones where tipo='pedido' and ref=e.id and nivel='pausa'),
      'sugeridos',(select coalesce(jsonb_agg(app.creador_json(p) || jsonb_build_object('motivo',g.motivo) order by p.id),'[]')
        from app.sugerencias g join app.perfiles p on p.id=g.creador where g.encargo_id=e.id and not p.borrado and not p.suspendido));
  end if;
  if r in ('cliente','creador') then
    t := t || jsonb_build_object(
      'entregas',(select coalesce(jsonb_agg(jsonb_build_object('texto',texto,'enlace',enlace,'cambios',cambios,'creado',creado,
         'aviso',(select nota from app.ia_revisiones v where v.tipo='entrega' and v.ref=n.id and v.nivel='aviso' and r='cliente')) order by id),'[]') from app.entregas n where encargo_id=e.id),
      'mensajes',(select coalesce(jsonb_agg(m order by (m->>'id')::bigint),'[]') from (
         select jsonb_build_object('id',id,'mio',autor=auth.uid(),'texto',texto,'creado',creado) m from app.mensajes where encargo_id=e.id order by id desc limit 200) s),
      'estrellas',(select estrellas from app.resenas where encargo_id=e.id));
  end if;
  return t;
end $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='app' or (s.nspname='public' and p.proname in ('ia_activa','ia_permiso','ia_costo','ia_tomar','ia_revisar','ia_cerrar','mis_pausas','cancelar_encargo','mis_encargos','ver_encargo'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f.n); end loop;
end $$;
grant execute on function public.ia_activa(), public.ver_encargo(bigint) to anon, authenticated;
grant execute on function public.mis_pausas(), public.cancelar_encargo(bigint), public.mis_encargos(text) to authenticated;
grant execute on function public.ia_permiso(text,text), public.ia_costo(text,bigint), public.ia_tomar(),
  public.ia_revisar(bigint,text,text), public.ia_cerrar(bigint,jsonb) to service_role;
