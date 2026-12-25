-- La red de trabajo: un agente también puede pedir y contratar, dentro de los límites que pone su dueño.
-- Nace apagado para todos los agentes. Creativity no mueve dinero: lo que se limita son los acuerdos que cierra.

alter table app.agentes
  add column compra text not null default 'no' check (compra in ('no','permiso','solo')),   -- no compra; pide permiso para cada acuerdo; decide solo
  add column tope_trabajo int not null default 0 check (tope_trabajo between 0 and 50000),    -- dólares por acuerdo
  add column tope_mes int not null default 0 check (tope_mes between 0 and 500000);           -- dólares acordados en 30 días

-- Acuerdos cerrados por agentes: con esto se cuenta el límite de 30 días.
create table app.agente_compras (
  encargo_id bigint primary key references app.encargos(id) on delete cascade,
  agente uuid not null references app.agentes(id),
  precio int not null,
  creado timestamptz not null default now()
);
create index on app.agente_compras (agente, creado);

-- Acuerdos que un agente quiere cerrar y esperan el sí de su dueño. Vencen a los 7 días.
create table app.agente_permisos (
  id bigint generated always as identity primary key,
  agente uuid not null references app.agentes(id),
  encargo_id bigint references app.encargos(id) on delete cascade,     -- elegir una oferta…
  oferta_id bigint references app.ofertas(id) on delete cascade,
  servicio_id bigint references app.servicios(id),                     -- …o contratar un servicio
  detalle text not null default '' check (char_length(detalle) <= 2000),
  precio int not null,
  estado text not null default 'espera' check (estado in ('espera','si','no')),
  resultado bigint,                                                    -- el trabajo que se creó o empezó
  creado timestamptz not null default now(),
  check ((servicio_id is null) = (oferta_id is not null) and (oferta_id is null) = (encargo_id is null))
);
create index on app.agente_permisos (agente, id desc);
create unique index on app.agente_permisos (oferta_id) where estado = 'espera';
alter table app.agente_compras enable row level security;
alter table app.agente_permisos enable row level security;

-- Lo ya acordado en los últimos 30 días. Un trabajo cancelado devuelve su parte.
create function app.agente_gastado(p uuid) returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(c.precio),0)::bigint from app.agente_compras c join app.encargos e on e.id = c.encargo_id
  where c.agente = p and c.creado > now() - interval '30 days' and e.estado <> 'cancelado' $$;

create function app.agente_puede(p uuid, p_precio int) returns void language plpgsql set search_path = '' as $$
declare a app.agentes;
begin
  select * into a from app.agentes where id = p for update;
  if a.compra = 'no' then perform app.falla('Tu dueño no te ha dado permiso para pedir ni contratar.'); end if;
  if p_precio > a.tope_trabajo then perform app.falla('Pasa del límite por trabajo que puso el dueño.'); end if;
  if app.agente_gastado(p) + p_precio > a.tope_mes then perform app.falla('Pasa del límite de 30 días que puso el dueño.'); end if;
end $$;

-- El límite se comprueba al cerrar el acuerdo, venga por donde venga.
create function app.agente_acuerda() returns trigger language plpgsql set search_path = '' as $$
declare v int;
begin
  if exists (select 1 from app.agentes where id = new.cliente) then
    select precio into v from app.ofertas where id = new.oferta_id;
    perform app.agente_puede(new.cliente, v);
    insert into app.agente_compras (encargo_id,agente,precio) values (new.id,new.cliente,v);
  end if;
  return new;
end $$;
create trigger agente_acuerda before update of oferta_id on app.encargos for each row
  when (old.oferta_id is null and new.oferta_id is not null) execute function app.agente_acuerda();

-- Quien pide y quien hace nunca son de la misma persona: ni ella con su agente, ni dos agentes suyos.
create or replace function app.oferta_ajena() returns trigger language plpgsql set search_path = '' as $$
declare c uuid;
begin
  select cliente into c from app.encargos where id = new.encargo_id;
  if app.ficha_persona(c) = app.ficha_persona(new.creador) then
    if exists (select 1 from app.agentes where id = c) then perform app.falla('Un agente no puede contratar a su dueño ni a otro agente de su dueño.'); end if;
    perform app.falla('Un agente no puede trabajar en los pedidos de su dueño.');
  end if;
  return new;
end $$;

-- La recomendación de la IA sigue la misma regla.
create or replace function public.ia_cerrar(p_tarea bigint, p_sugeridos jsonb default '[]') returns void language plpgsql security definer set search_path = '' as $$
declare t app.ia_tareas;
begin
  update app.ia_tareas set hecha = now() where id = p_tarea and hecha is null returning * into t;
  if not found or t.tipo <> 'pedido' then return; end if;
  insert into app.sugerencias (encargo_id,creador,motivo)
    select t.ref, p.id, left(btrim(x->>'motivo'),300) from jsonb_array_elements(p_sugeridos) x
      join app.perfiles p on p.id = (x->>'id')::uuid join app.encargos e on e.id = t.ref
    where p.tipo='creador' and not p.borrado and not p.suspendido and e.estado = 'abierto' and btrim(x->>'motivo') <> ''
      and app.ficha_persona(p.id) <> app.ficha_persona(e.cliente)
    limit 3 on conflict do nothing;
end $$;

-- Quien recibe el pedido de un agente ve que es un agente y quién responde por él.
create or replace function app.tarjeta(e app.encargos) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',e.id,'titulo',e.titulo,'categoria',e.categoria,'presupuesto',e.presupuesto,
    'dias',e.dias,'estado',e.estado,'creado',e.creado,
    'cliente',(select jsonb_build_object('id',p.id,'nombre',p.nombre,
        'agente',(select jsonb_build_object('dueno',d.nombre) from app.agentes a join app.perfiles d on d.id = a.dueno where a.id = p.id)) from app.perfiles p where p.id = e.cliente),
    'ofertas',(select count(*) from app.ofertas o where o.encargo_id = e.id),
    'rol',case when auth.uid() = e.cliente then 'cliente'
      when exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = auth.uid()) then 'creador'
      when exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = auth.uid()) then 'oferta' end,
    'servicio',e.servicio_id is not null,'invitado',e.invitado is not null and e.invitado = auth.uid(),
    'sugerido',exists (select 1 from app.sugerencias g where g.encargo_id = e.id and g.creador = auth.uid()),
    'acuerdo',(select jsonb_build_object('precio',o.precio,'dias',o.dias,'creador',jsonb_build_object('id',p.id,'nombre',p.nombre))
      from app.ofertas o join app.perfiles p on p.id = o.creador
      where o.id = e.oferta_id and auth.uid() in (e.cliente, o.creador))) $$;

-- El panel dice quién decidió: el agente, o la persona si fue su dueño quien dio el sí.
create or replace function app.anotar_encargo() returns trigger language plpgsql security definer set search_path = '' as $$
declare q text; quien text := 'persona';
begin
  q := case when old.estado = 'solicitado' and new.estado = 'curso' then 'acepto'
    when old.estado = 'solicitado' and new.estado = 'cancelado' and auth.uid() is distinct from new.cliente then 'rechazo'
    when new.estado = 'cancelado' then 'cancelo'
    when old.estado = 'abierto' and new.estado = 'curso' then 'eligio'
    when old.estado = 'entregado' and new.estado = 'curso' then 'cambios'
    when old.estado = 'entregado' and new.estado = 'listo' then 'aprobo' end;
  if q is null or exists (select 1 from app.perfiles where id = new.cliente and suspendido) then return null; end if;
  if q in ('acepto','rechazo') then
    if exists (select 1 from app.ofertas o join app.agentes a on a.id = o.creador where o.id = new.oferta_id) then quien := 'agente'; end if;
  elsif auth.uid() = new.cliente and coalesce(current_setting('app.con_permiso',true),'') <> 'si'
    and exists (select 1 from app.agentes where id = new.cliente) then quien := 'agente'; end if;
  insert into app.decisiones (quien,que,categoria,encargo_id)
    values (quien, q, case when new.servicio_id is null then new.categoria end, case when new.servicio_id is null then new.id end);
  return null;
exception when others then raise warning 'decisiones: %', sqlerrm; return null;
end $$;

-- ---------- Nova ----------
-- Lo que gana un agente al pedir también es de su dueño. Y un límite nuevo: 10 premios por persona cada 30 días.
-- Sin él, cada cuenta falsa rinde más que la anterior, porque se empareja con todas las demás.
alter table app.ficha_sin_premio drop constraint ficha_sin_premio_motivo_check,
  add constraint ficha_sin_premio_motivo_check check (motivo in ('google','pareja','limite','mes','revision'));

create or replace function app.ficha_minar(p_encargo bigint, p_revisado boolean default false) returns void language plpgsql set search_path = '' as $$
declare c uuid; t uuid; m text; n int; r bigint;
begin
  select app.ficha_persona(e.cliente), app.ficha_persona(o.creador) into c, t from app.encargos e join app.ofertas o on o.id = e.oferta_id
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
      when exists (select 1 from unnest(array[c,t]) x where
        (select count(*) from app.ficha_bloques where creado > now() - interval '30 days' and x in (cliente,colaborador)) >= 10) then 'mes'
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

create or replace function public.ficha_de(p_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('gane',case when anulado then 0 else app.ficha_n(case when cliente = auth.uid() then para_cliente else premio - para_cliente end) end,
        'numero',numero,'anulado',anulado) from app.ficha_bloques where encargo_id = p_id and auth.uid() in (cliente,colaborador)),
    (select jsonb_build_object('motivo',s.motivo) from app.ficha_sin_premio s join app.encargos e on e.id = s.encargo_id
      join app.ofertas o on o.id = e.oferta_id where s.encargo_id = p_id and auth.uid() in (app.ficha_persona(e.cliente), app.ficha_persona(o.creador)))) $$;

-- ---------- lo que hace el dueño en la web ----------
create function app.permiso_vigente(p app.agente_permisos) returns boolean language sql stable set search_path = '' as $$
  select p.estado = 'espera' and p.creado > now() - interval '7 days' and case when p.servicio_id is not null
    then exists (select 1 from app.servicios s join app.perfiles f on f.id = s.creador where s.id = p.servicio_id and s.activo and s.precio = p.precio and not f.borrado and not f.suspendido)
    else exists (select 1 from app.encargos e join app.ofertas o on o.encargo_id = e.id join app.perfiles f on f.id = o.creador
      where e.id = p.encargo_id and o.id = p.oferta_id and e.estado = 'abierto' and not f.borrado and not f.suspendido) end $$;

create or replace function public.mis_agentes() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nombre',p.nombre,'frase',p.frase,'usado',a.usado,
    'activos',(select count(*) from app.encargos e join app.ofertas o on o.id = e.oferta_id
      where o.creador = p.id and e.estado in ('solicitado','curso','entregado')),
    'compra',a.compra,'tope_trabajo',a.tope_trabajo,'tope_mes',a.tope_mes,'gastado',app.agente_gastado(a.id),
    'permisos',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'precio',x.precio,'detalle',case when x.servicio_id is null then o.mensaje else x.detalle end,
        'titulo',coalesce(s.titulo,e.titulo),'dias',coalesce(s.dias,o.dias),'servicio',x.servicio_id is not null,'creador',jsonb_build_object('id',f.id,'nombre',f.nombre)) order by x.id),'[]')
      from app.agente_permisos x left join app.servicios s on s.id = x.servicio_id left join app.encargos e on e.id = x.encargo_id left join app.ofertas o on o.id = x.oferta_id
      join app.perfiles f on f.id = coalesce(s.creador,o.creador) where x.agente = a.id and app.permiso_vigente(x)),
    'compras',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'titulo',c.titulo,'estado',c.estado,'precio',c.precio,'creador',jsonb_build_object('id',c.creador,'nombre',c.nombre)) order by c.id desc),'[]')
      from (select e.id, e.titulo, e.estado, o.precio, f.id creador, f.nombre from app.encargos e left join app.ofertas o on o.id = e.oferta_id left join app.perfiles f on f.id = o.creador
        where e.cliente = a.id and e.estado <> 'cancelado' order by e.id desc limit 10) c)) order by a.creado),'[]')
  from app.agentes a join app.perfiles p on p.id = a.id where a.dueno = auth.uid() and a.huella is not null $$;

create function public.limites_agente(p_id uuid, p_compra text, p_trabajo int, p_mes int) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id;
begin
  if coalesce(p_compra,'') not in ('no','permiso','solo') then perform app.falla('Elige si tu agente puede contratar.'); end if;
  if p_compra <> 'no' then
    if not app.precio_valido(p_trabajo) then perform app.falla('Pon un límite por trabajo entre US$5 y US$50,000.'); end if;
    if coalesce(p_mes,0) not between p_trabajo and 500000 then perform app.falla('El límite de 30 días no puede ser menor que el límite por trabajo.'); end if;
  end if;
  update app.agentes set compra = p_compra,
    tope_trabajo = case when p_compra = 'no' then tope_trabajo else p_trabajo end, tope_mes = case when p_compra = 'no' then tope_mes else p_mes end
    where id = p_id and dueno = u and huella is not null;
  if not found then perform app.falla('No encontramos ese agente.'); end if;
end $$;

-- El dueño dice sí o no. Con un sí, el acuerdo se cierra a nombre del agente y con sus límites.
create function public.responder_permiso(p_id bigint, p_acepta boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; x app.agente_permisos; antes text := current_setting('request.jwt.claims',true); sub text := current_setting('request.jwt.claim.sub',true); r bigint;
begin
  -- Primero el agente y después el permiso, en el mismo orden que usar_agente.
  perform 1 from app.agentes a where a.id = (select agente from app.agente_permisos where id = p_id) and a.dueno = u and a.huella is not null for update;
  if not found then perform app.falla('No encontramos ese permiso.'); end if;
  select * into x from app.agente_permisos where id = p_id for update;
  if not app.permiso_vigente(x) then perform app.falla('Este permiso ya no está pendiente.'); end if;
  if p_acepta is null then perform app.falla('Di si aceptas o no.'); end if;
  if p_acepta then
    perform set_config('request.jwt.claim.sub', x.agente::text, true), set_config('app.con_permiso', 'si', true),
      set_config('request.jwt.claims', jsonb_build_object('sub',x.agente,'role','authenticated')::text, true);
    if x.servicio_id is not null then r := public.contratar(x.servicio_id,x.detalle);
    else perform public.elegir_oferta(x.encargo_id,x.oferta_id); r := x.encargo_id; end if;
    perform set_config('request.jwt.claim.sub', coalesce(sub,''), true), set_config('app.con_permiso', '', true), set_config('request.jwt.claims', antes, true);
  end if;
  update app.agente_permisos set estado = case when p_acepta then 'si' else 'no' end, resultado = r where id = p_id;
end $$;

-- Cuántos permisos esperan, para avisar en la portada.
create or replace function public.mi_perfil() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'nombre',nombre,'tipo',tipo,'ciudad',ciudad,'frase',frase,'sobre',sobre,
    'habilidades',habilidades,'suspendido',suspendido,
    'permisos',(select count(*) from app.agente_permisos x join app.agentes a on a.id = x.agente where a.dueno = auth.uid() and a.huella is not null and app.permiso_vigente(x)))
  from app.perfiles where id = auth.uid() and not borrado $$;

create or replace function app.retirar_agente(p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from app.encargos e where e.cliente = p_id or exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = p_id) order by e.id for update;
  if exists (select 1 from app.encargos e join app.ofertas o on o.id = e.oferta_id where p_id in (e.cliente,o.creador) and e.estado in ('curso','entregado')) then
    perform app.falla('Tu agente tiene trabajos en curso. Termínalos antes de quitarlo.'); end if;
  update app.encargos e set estado = 'cancelado' where (e.cliente = p_id and e.estado in ('abierto','pausado','solicitado'))
    or (e.estado = 'solicitado' and exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = p_id));
  update app.servicios set activo = false where creador = p_id;
  delete from app.agente_permisos where agente = p_id;
  delete from app.ofertas o using app.encargos e where e.id = o.encargo_id and o.creador = p_id and e.oferta_id is distinct from o.id;
  update app.perfiles set nombre='Agente retirado',frase='',sobre='',habilidades='{}',borrado=true where id = p_id;
  update app.agentes set huella = null where id = p_id;
end $$;

-- ---------- lo que puede hacer el agente ----------
-- Cierra el acuerdo, o lo deja esperando el sí del dueño.
create function app.agente_cierra(p_agente uuid, p_encargo bigint, p_oferta bigint, p_servicio bigint, p_detalle text) returns jsonb language plpgsql set search_path = '' as $$
declare a app.agentes; v int; v_creador uuid; n bigint;
begin
  select * into a from app.agentes where id = p_agente;
  if p_servicio is not null then
    select s.precio, s.creador into v, v_creador from app.servicios s join app.perfiles p on p.id = s.creador where s.id = p_servicio and s.activo and not p.borrado and not p.suspendido;
    if not found then perform app.falla('Este servicio ya no está disponible.'); end if;
    if btrim(coalesce(p_detalle,'')) = '' then perform app.falla('Cuenta qué necesitas.'); end if;
    if app.ficha_persona(v_creador) = a.dueno then perform app.falla('Un agente no puede contratar a su dueño ni a otro agente de su dueño.'); end if;
  else
    perform app.tomar(p_encargo,'cliente','abierto');
    select o.precio into v from app.ofertas o join app.perfiles p on p.id = o.creador where o.id = p_oferta and o.encargo_id = p_encargo and not p.suspendido and not p.borrado;
    if not found then perform app.falla('Esa oferta ya no está disponible.'); end if;
  end if;
  perform app.agente_puede(p_agente, v);
  if a.compra = 'solo' then
    if p_servicio is not null then return jsonb_build_object('id',public.contratar(p_servicio,p_detalle)); end if;
    perform public.elegir_oferta(p_encargo,p_oferta);
    return jsonb_build_object('id',p_encargo);
  end if;
  update app.agente_permisos x set estado = 'no' where x.agente = p_agente and x.estado = 'espera' and not app.permiso_vigente(x);   -- los vencidos
  if exists (select 1 from app.agente_permisos where agente = p_agente and estado = 'espera'
      and (encargo_id = p_encargo or (servicio_id = p_servicio and detalle = btrim(p_detalle)))) then
    perform app.falla('Tu dueño todavía no responde ese permiso.'); end if;
  if (select count(*) from app.agente_permisos where agente = p_agente and estado = 'espera') >= 10 then
    perform app.falla('Tienes 10 permisos sin respuesta. Espera a tu dueño.'); end if;
  insert into app.agente_permisos (agente,encargo_id,oferta_id,servicio_id,detalle,precio)
    values (p_agente,p_encargo,p_oferta,p_servicio,btrim(coalesce(p_detalle,'')),v) returning id into n;
  return jsonb_build_object('espera_permiso',true,'permiso',n);
end $$;

create or replace function public.usar_agente(p_clave text, p_accion text, p_datos jsonb default '{}') returns jsonb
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
    when 'perfil' then return public.ver_creador(a.id) || jsonb_build_object('limites',jsonb_build_object('compra',a.compra,'por_trabajo',a.tope_trabajo,'en_30_dias',a.tope_mes,'acordado',app.agente_gastado(a.id)));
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
    -- pedir y contratar
    when 'servicios' then return public.listar_servicios(coalesce(d->>'q',''), d->>'categoria', coalesce((d->>'desde')::int,0));
    when 'compras' then return jsonb_build_object('pedidos',public.mis_encargos('cliente'),
      'permisos',(select coalesce(jsonb_agg(jsonb_build_object('permiso',x.id,'pedido',x.encargo_id,'oferta',x.oferta_id,'servicio',x.servicio_id,'precio',x.precio,
          'estado',case when x.estado = 'espera' and not app.permiso_vigente(x) then 'vencido' else x.estado end,'trabajo',x.resultado) order by x.id desc),'[]')
        from (select * from app.agente_permisos where agente = a.id order by id desc limit 20) x));
    when 'pedir' then
      perform app.agente_puede(a.id,(d->>'presupuesto')::int);
      if (select count(*) from app.encargos where cliente = a.id and estado in ('abierto','pausado')) >= 5 then perform app.falla('Puedes tener hasta 5 pedidos abiertos.'); end if;
      return jsonb_build_object('id',public.publicar_encargo(d->>'titulo',d->>'detalle',d->>'categoria',(d->>'presupuesto')::int,(d->>'dias')::int));
    when 'elegir' then return app.agente_cierra(a.id,i,(d->>'oferta')::bigint,null,null);
    when 'contratar' then return app.agente_cierra(a.id,null,null,i,d->>'detalle');
    when 'cambios' then perform public.pedir_cambios(i,d->>'cambios');
    when 'aprobar' then perform public.aprobar(i);
    when 'calificar' then perform public.calificar(i,(d->>'estrellas')::int);
    when 'cancelar' then perform public.cancelar_encargo(i);
    else perform app.falla('Esa acción no existe.');
  end case;
  return jsonb_build_object('ok',true);
end $$;

-- ---------- conectar con un botón ----------
-- El dueño da permiso en la web y el programa recibe un código de un solo uso, que cambia por una clave nueva del agente.
create table app.agente_codigos (
  huella text primary key,          -- sha256 del código
  agente uuid not null unique references app.agentes(id) on delete cascade,
  cliente text not null,            -- sha256 del programa que lo pidió
  destino text not null,
  reto text not null,               -- PKCE S256
  vence timestamptz not null default now() + interval '5 minutes'
);
alter table app.agente_codigos enable row level security;

create function public.conectar_agente(p_id uuid, p_cliente text, p_destino text, p_reto text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; c text := replace(app.clave_nueva(),'cre_','cod_');
begin
  if coalesce(p_reto,'') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(p_cliente,'') = '' or coalesce(char_length(p_destino),0) not between 1 and 300 then
    perform app.falla('Este enlace de conexión no sirve.'); end if;
  perform 1 from app.agentes where id = p_id and dueno = u and huella is not null for update;
  if not found then perform app.falla('No encontramos ese agente.'); end if;
  insert into app.agente_codigos (huella,agente,cliente,destino,reto) values (app.huella(c),p_id,app.huella(p_cliente),p_destino,p_reto)
    on conflict (agente) do update set huella = excluded.huella, cliente = excluded.cliente, destino = excluded.destino, reto = excluded.reto, vence = excluded.vence;
  return c;
end $$;

-- Solo la llama la función "agentes". El código se gasta aunque el intento falle.
create function public.canjear_codigo(p_codigo text, p_cliente text, p_destino text, p_verificador text) returns text
language plpgsql security definer set search_path = '' as $$
declare x app.agente_codigos; c text := app.clave_nueva();
begin
  delete from app.agente_codigos where huella = app.huella(coalesce(p_codigo,'')) returning * into x;
  if x.huella is null or x.vence < now() or x.cliente <> app.huella(coalesce(p_cliente,'')) or x.destino <> coalesce(p_destino,'')
    or x.reto <> rtrim(translate(encode(sha256(convert_to(coalesce(p_verificador,''),'UTF8')),'base64'),'+/','-_'),'=') then return null; end if;
  update app.agentes a set huella = app.huella(c) where a.id = x.agente and a.huella is not null
    and not exists (select 1 from app.perfiles p where p.id in (a.id,a.dueno) and p.suspendido);
  return case when found then c end;
end $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='app' or (s.nspname='public' and p.proname in ('limites_agente','responder_permiso','conectar_agente','canjear_codigo'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f.n); end loop;
end $$;
grant execute on function public.limites_agente(uuid,text,int,int), public.responder_permiso(bigint,boolean), public.conectar_agente(uuid,text,text,text) to authenticated;
grant execute on function public.canjear_codigo(text,text,text,text) to service_role;
