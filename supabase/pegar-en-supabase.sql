-- Creativity: segunda parte de la base de datos (funciones y permisos).
-- Las tablas ya existen. Copia TODO el archivo, pégalo en el SQL Editor de Supabase y toca Run. Se ejecuta una sola vez.
begin;

-- ---------- ayudas internas ----------
create function app.norm(t text) returns text language sql immutable set search_path = '' as
$$ select lower(translate(coalesce(t,''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')) $$;

create function app.falla(m text) returns void language plpgsql set search_path = '' as
$$ begin raise exception '%', m using errcode = 'P0001'; end $$;

-- Perfil activo de quien llama; falla si no hay sesión, perfil o está suspendido.
create function app.yo() returns app.perfiles language plpgsql stable set search_path = '' as $$
declare p app.perfiles;
begin
  if auth.uid() is null then perform app.falla('Entra a tu cuenta para continuar.'); end if;
  select * into p from app.perfiles where id = auth.uid() and not borrado;
  if not found then perform app.falla('Completa tu perfil para continuar.'); end if;
  if p.suspendido then perform app.falla('Tu cuenta está suspendida.'); end if;
  return p;
end $$;

create function app.creador_json(p app.perfiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,'nombre',p.nombre,'ciudad',p.ciudad,'frase',p.frase,'sobre',p.sobre,
    'habilidades',p.habilidades,
    'estrellas',(select round(avg(estrellas),1) from app.resenas where creador = p.id),
    'resenas',(select count(*) from app.resenas where creador = p.id),
    'trabajos',(select count(*) from app.encargos e join app.ofertas o on o.id = e.oferta_id where e.estado='listo' and o.creador = p.id)) $$;

create function app.servicio_json(s app.servicios) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',s.id,'titulo',s.titulo,'detalle',s.detalle,'categoria',s.categoria,'precio',s.precio,'dias',s.dias,
    'creador',(select app.creador_json(p) from app.perfiles p where p.id = s.creador)) $$;

-- Resumen de un encargo. El precio acordado solo lo ven sus dos partes.
create function app.tarjeta(e app.encargos) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',e.id,'titulo',e.titulo,'categoria',e.categoria,'presupuesto',e.presupuesto,
    'dias',e.dias,'estado',e.estado,'creado',e.creado,
    'cliente',(select jsonb_build_object('id',p.id,'nombre',p.nombre) from app.perfiles p where p.id = e.cliente),
    'ofertas',(select count(*) from app.ofertas o where o.encargo_id = e.id),
    'rol',case when auth.uid() = e.cliente then 'cliente'
      when exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = auth.uid()) then 'creador'
      when exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = auth.uid()) then 'oferta' end,
    'servicio',e.servicio_id is not null,'invitado',e.invitado is not null and e.invitado = auth.uid(),
    'acuerdo',(select jsonb_build_object('precio',o.precio,'dias',o.dias,'creador',jsonb_build_object('id',p.id,'nombre',p.nombre))
      from app.ofertas o join app.perfiles p on p.id = o.creador
      where o.id = e.oferta_id and auth.uid() in (e.cliente, o.creador))) $$;

-- Bloquea el encargo y comprueba que quien llama tenga ese papel y el estado sea el esperado.
create function app.tomar(p_id bigint, p_papel text, p_estado text) returns app.encargos language plpgsql set search_path = '' as $$
declare e app.encargos; u uuid := (app.yo()).id;
begin
  select * into e from app.encargos where id = p_id for update;
  if not found or not coalesce(case p_papel
      when 'cliente' then e.cliente = u
      when 'creador' then exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = u)
      end, false)
  then perform app.falla('No puedes hacer eso en este pedido.'); end if;
  if e.estado <> p_estado then perform app.falla('Este pedido cambió. Actualiza la página.'); end if;
  return e;
end $$;

-- ---------- perfiles ----------
create function public.mi_perfil() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'nombre',nombre,'tipo',tipo,'ciudad',ciudad,'frase',frase,'sobre',sobre,
    'habilidades',habilidades,'suspendido',suspendido) from app.perfiles where id = auth.uid() and not borrado $$;

create function public.guardar_perfil(p_nombre text, p_tipo text, p_ciudad text, p_frase text, p_sobre text, p_habilidades text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h text[];
begin
  if auth.uid() is null then perform app.falla('Entra a tu cuenta para continuar.'); end if;
  if coalesce(p_tipo,'') not in ('cliente','creador') then perform app.falla('Elige el tipo de cuenta.'); end if;
  if btrim(coalesce(p_nombre,'')) = '' then perform app.falla('Escribe tu nombre.'); end if;
  select coalesce(array_agg(distinct x),'{}') into h from unnest(p_habilidades) x
    where x in ('imagen','video','audio','texto','auto','web','datos','otro');
  if p_tipo = 'creador' and h = '{}' then perform app.falla('Elige al menos una cosa que sepas hacer.'); end if;
  if exists (select 1 from app.perfiles where id = auth.uid() and (borrado or suspendido)) then
    perform app.falla('Esta cuenta no se puede editar.'); end if;
  insert into app.perfiles (id,nombre,tipo,ciudad,frase,sobre,habilidades)
  values (auth.uid(),btrim(p_nombre),p_tipo,btrim(coalesce(p_ciudad,'')),btrim(coalesce(p_frase,'')),btrim(coalesce(p_sobre,'')),h)
  on conflict (id) do update set nombre=excluded.nombre,tipo=excluded.tipo,ciudad=excluded.ciudad,
    frase=excluded.frase,sobre=excluded.sobre,habilidades=excluded.habilidades;
  return public.mi_perfil();
end $$;

create function public.listar_creadores(p_q text default '', p_categoria text default null, p_desde int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.creador_json(p)),'[]') from (
    select * from app.perfiles where tipo='creador' and not borrado and not suspendido
      and (p_categoria is null or p_categoria = any(habilidades))
      and strpos(app.norm(nombre||' '||ciudad||' '||frase||' '||sobre), app.norm(btrim(p_q))) > 0
    order by creado desc, id limit 24 offset greatest(p_desde,0)) p $$;

create function public.ver_creador(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select app.creador_json(p) || jsonb_build_object('servicios',(select coalesce(jsonb_agg(app.servicio_json(s) order by s.id desc),'[]')
    from app.servicios s where s.creador = p.id and s.activo)) from app.perfiles p where id = p_id and tipo='creador' and not borrado and not suspendido $$;

create function public.borrar_cuenta() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then perform app.falla('Entra a tu cuenta para continuar.'); end if;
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

-- ---------- servicios ----------
create function public.listar_servicios(p_q text default '', p_categoria text default null, p_desde int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.servicio_json(x.s) order by x.id desc),'[]') from (
    select s, s.id from app.servicios s join app.perfiles p on p.id = s.creador
    where s.activo and p.tipo='creador' and not p.borrado and not p.suspendido
      and (p_categoria is null or s.categoria = p_categoria)
      and strpos(app.norm(s.titulo||' '||s.detalle||' '||p.nombre), app.norm(btrim(p_q))) > 0
    order by s.id desc limit 24 offset greatest(p_desde,0)) x $$;

create function public.ver_servicio(p_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select app.servicio_json(s) from app.servicios s join app.perfiles p on p.id = s.creador
  where s.id = p_id and s.activo and p.tipo='creador' and not p.borrado and not p.suspendido $$;

create function public.publicar_servicio(p_titulo text, p_detalle text, p_categoria text, p_precio int, p_dias int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare u app.perfiles := app.yo(); n bigint;
begin
  if u.tipo <> 'creador' then perform app.falla('Completa tu perfil de creador para publicar un servicio.'); end if;
  if char_length(btrim(coalesce(p_titulo,''))) < 3 then perform app.falla('Escribe qué haces.'); end if;
  if coalesce(p_precio,0) not between 10000 and 100000000 then perform app.falla('Pon un precio entre $10.000 y $100.000.000.'); end if;
  if coalesce(p_dias,0) not between 1 and 90 then perform app.falla('Elige en cuánto tiempo lo entregas.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u.id::text,2));
  if (select count(*) from app.servicios where creador=u.id and activo) >= 20 then perform app.falla('Puedes tener hasta 20 servicios publicados.'); end if;
  insert into app.servicios (creador,titulo,detalle,categoria,precio,dias)
  values (u.id,btrim(p_titulo),btrim(coalesce(p_detalle,'')),p_categoria,p_precio,p_dias) returning id into n;
  return n;
end $$;

create function public.quitar_servicio(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id;
begin
  update app.servicios set activo=false where id=p_id and creador=u;
  if not found then perform app.falla('No encontramos ese servicio.'); end if;
end $$;

-- Contratar crea el encargo con el precio y plazo del servicio; el creador solo tiene que aceptar.
create function public.contratar(p_servicio bigint, p_detalle text) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; s app.servicios; n bigint; o bigint;
begin
  select x.* into s from app.servicios x join app.perfiles p on p.id=x.creador
    where x.id=p_servicio and x.activo and p.tipo='creador' and not p.borrado and not p.suspendido for update of x;
  if not found then perform app.falla('Este servicio ya no está disponible.'); end if;
  if s.creador = u then perform app.falla('No puedes contratar tu propio servicio.'); end if;
  if btrim(coalesce(p_detalle,'')) = '' then perform app.falla('Cuenta qué necesitas.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,1));
  if (select count(*) from app.encargos where cliente=u and creado > now()-interval '1 day') >= 20 then
    perform app.falla('Llegaste al límite de pedidos por hoy.'); end if;
  insert into app.encargos (cliente,titulo,detalle,categoria,presupuesto,dias,estado,servicio_id)
  values (u,s.titulo,btrim(p_detalle),s.categoria,s.precio,s.dias,'solicitado',s.id) returning id into n;
  insert into app.ofertas (encargo_id,creador,precio,dias,mensaje) values (n,s.creador,s.precio,s.dias,'Servicio contratado') returning id into o;
  update app.encargos set oferta_id=o where id=n;
  return n;
end $$;

create function public.responder_solicitud(p_id bigint, p_acepta boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.tomar(p_id,'creador','solicitado');
  update app.encargos set estado = case when p_acepta then 'curso' else 'cancelado' end where id=p_id;
end $$;

-- ---------- encargos ----------
create function public.listar_encargos(p_q text default '', p_categoria text default null, p_desde int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.tarjeta(x.e) order by x.id desc),'[]') from (
    select e, e.id from app.encargos e join app.perfiles c on c.id = e.cliente
    where e.estado='abierto' and not c.suspendido and e.cliente is distinct from auth.uid()
      and (p_categoria is null or e.categoria = p_categoria)
      and strpos(app.norm(e.titulo||' '||e.detalle), app.norm(btrim(p_q))) > 0
    order by e.id desc limit 24 offset greatest(p_desde,0)) x $$;

create function public.mis_encargos(p_como text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.tarjeta(x.e) order by x.id desc),'[]') from (
    select e, e.id from app.encargos e where auth.uid() is not null and case p_como
      when 'cliente' then e.cliente = auth.uid() and e.estado <> 'cancelado'
      when 'creador' then exists (select 1 from app.ofertas o where o.encargo_id=e.id and o.creador=auth.uid())
        or (e.invitado = auth.uid() and e.estado = 'abierto')
      else false end
    order by e.id desc limit 200) x $$;

create function public.ver_encargo(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e app.encargos; t jsonb; r text;
begin
  select * into e from app.encargos where id = p_id;
  if not found then return null; end if;
  t := app.tarjeta(e); r := t->>'rol';
  if r is null and (e.estado <> 'abierto' or exists (select 1 from app.perfiles where id=e.cliente and suspendido)) then return null; end if;
  t := t || jsonb_build_object('detalle',e.detalle,
    'lista',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'precio',o.precio,'dias',o.dias,'mensaje',o.mensaje,
        'creador',app.creador_json(p)) order by o.id),'[]')
      from app.ofertas o join app.perfiles p on p.id=o.creador
      where o.encargo_id=e.id and auth.uid() in (e.cliente, o.creador)));
  if r in ('cliente','creador') then
    t := t || jsonb_build_object(
      'entregas',(select coalesce(jsonb_agg(jsonb_build_object('texto',texto,'enlace',enlace,'cambios',cambios,'creado',creado) order by id),'[]') from app.entregas where encargo_id=e.id),
      'mensajes',(select coalesce(jsonb_agg(m order by (m->>'id')::bigint),'[]') from (
         select jsonb_build_object('id',id,'mio',autor=auth.uid(),'texto',texto,'creado',creado) m from app.mensajes where encargo_id=e.id order by id desc limit 200) s),
      'estrellas',(select estrellas from app.resenas where encargo_id=e.id));
  end if;
  return t;
end $$;

create function public.publicar_encargo(p_titulo text, p_detalle text, p_categoria text, p_presupuesto int, p_dias int, p_invitado uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; n bigint;
begin
  if char_length(btrim(coalesce(p_titulo,''))) < 3 then perform app.falla('Escribe qué necesitas.'); end if;
  if coalesce(p_presupuesto,0) not between 10000 and 100000000 then perform app.falla('Pon un presupuesto entre $10.000 y $100.000.000.'); end if;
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

create function public.cancelar_encargo(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  select estado into s from app.encargos where id=p_id;
  perform app.tomar(p_id,'cliente',case when s='solicitado' then s else 'abierto' end);
  update app.encargos set estado='cancelado' where id=p_id;
end $$;

create function public.ofertar(p_id bigint, p_precio int, p_dias int, p_mensaje text) returns void language plpgsql security definer set search_path = '' as $$
declare u app.perfiles := app.yo(); e app.encargos;
begin
  if u.tipo <> 'creador' then perform app.falla('Completa tu perfil de creador para ofertar.'); end if;
  select * into e from app.encargos where id=p_id for update;
  if not found or e.estado <> 'abierto' then perform app.falla('Este pedido ya no recibe ofertas.'); end if;
  if e.cliente = u.id then perform app.falla('No puedes ofertar en tu propio pedido.'); end if;
  if coalesce(p_precio,0) not between 10000 and 100000000 then perform app.falla('Pon un precio entre $10.000 y $100.000.000.'); end if;
  if coalesce(p_dias,0) not between 1 and 90 then perform app.falla('Pon un plazo entre 1 y 90 días.'); end if;
  if btrim(coalesce(p_mensaje,'')) = '' then perform app.falla('Cuenta brevemente cómo lo harías.'); end if;
  if exists (select 1 from app.ofertas where encargo_id=p_id and creador=u.id) then perform app.falla('Ya enviaste una oferta.'); end if;
  if (select count(*) from app.ofertas where creador=u.id and creado > now()-interval '1 day') >= 40 then
    perform app.falla('Llegaste al límite de ofertas por hoy.'); end if;
  insert into app.ofertas (encargo_id,creador,precio,dias,mensaje) values (p_id,u.id,p_precio,p_dias,btrim(p_mensaje));
end $$;

create function public.retirar_oferta(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; e app.encargos;
begin
  select * into e from app.encargos where id=p_id for update;
  if not found or e.estado <> 'abierto' then perform app.falla('Ya no puedes retirar esta oferta.'); end if;
  delete from app.ofertas where encargo_id=p_id and creador=u;
end $$;

create function public.elegir_oferta(p_id bigint, p_oferta bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.tomar(p_id,'cliente','abierto');
  if not exists (select 1 from app.ofertas o join app.perfiles p on p.id=o.creador
    where o.id=p_oferta and o.encargo_id=p_id and not p.suspendido and not p.borrado) then
    perform app.falla('Esa oferta ya no está disponible.'); end if;
  update app.encargos set estado='curso', oferta_id=p_oferta where id=p_id;
end $$;

create function public.entregar(p_id bigint, p_texto text, p_enlace text default '') returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.tomar(p_id,'creador','curso');
  if btrim(coalesce(p_texto,'')) = '' then perform app.falla('Explica qué entregas.'); end if;
  if btrim(coalesce(p_enlace,'')) not in ('') and btrim(p_enlace) !~ '^https://[^\s]+$' then perform app.falla('El enlace debe empezar por https://'); end if;
  insert into app.entregas (encargo_id,texto,enlace) values (p_id,btrim(p_texto),btrim(coalesce(p_enlace,'')));
  update app.encargos set estado='entregado' where id=p_id;
end $$;

create function public.pedir_cambios(p_id bigint, p_cambios text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.tomar(p_id,'cliente','entregado');
  if btrim(coalesce(p_cambios,'')) = '' then perform app.falla('Explica qué hay que cambiar.'); end if;
  update app.entregas set cambios=btrim(p_cambios) where id=(select max(id) from app.entregas where encargo_id=p_id);
  update app.encargos set estado='curso' where id=p_id;
end $$;

create function public.aprobar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.tomar(p_id,'cliente','entregado'); update app.encargos set estado='listo' where id=p_id; end $$;

create function public.calificar(p_id bigint, p_estrellas int) returns void language plpgsql security definer set search_path = '' as $$
declare e app.encargos := app.tomar(p_id,'cliente','listo');
begin
  if coalesce(p_estrellas,0) not between 1 and 5 then perform app.falla('Elige de 1 a 5 estrellas.'); end if;
  insert into app.resenas (encargo_id,creador,estrellas) select p_id,creador,p_estrellas from app.ofertas where id=e.oferta_id
  on conflict (encargo_id) do update set estrellas=excluded.estrellas;
end $$;

create function public.enviar_mensaje(p_id bigint, p_texto text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id;
begin
  if not exists (select 1 from app.encargos e join app.ofertas o on o.id=e.oferta_id where e.id=p_id and u in (e.cliente,o.creador)) then
    perform app.falla('No puedes escribir en este pedido.'); end if;
  if btrim(coalesce(p_texto,'')) = '' then perform app.falla('Escribe un mensaje.'); end if;
  if (select count(*) from app.mensajes where autor=u and creado > now()-interval '1 hour') >= 120 then
    perform app.falla('Vas muy rápido. Espera un momento.'); end if;
  insert into app.mensajes (encargo_id,autor,texto) values (p_id,u,btrim(p_texto));
end $$;

create function public.reportar(p_motivo text, p_encargo bigint default null, p_perfil uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id;
begin
  if char_length(btrim(coalesce(p_motivo,''))) < 3 then perform app.falla('Cuéntanos qué pasó.'); end if;
  if (select count(*) from app.reportes where autor=u and creado > now()-interval '1 day') >= 20 then
    perform app.falla('Llegaste al límite de reportes por hoy.'); end if;
  insert into app.reportes (autor,encargo_id,perfil,motivo) values (u,p_encargo,p_perfil,btrim(p_motivo));
end $$;

-- ---------- permisos ----------
-- Supabase concede EXECUTE por defecto: se quita todo y se abre solo lo necesario.
do $$ declare f record; begin
  for f in select p.oid::regprocedure n, s.nspname from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='app' or (s.nspname='public' and p.proname in ('mi_perfil','guardar_perfil','listar_creadores','ver_creador','borrar_cuenta',
      'listar_servicios','ver_servicio','publicar_servicio','quitar_servicio','contratar','responder_solicitud',
      'listar_encargos','mis_encargos','ver_encargo','publicar_encargo','cancelar_encargo','ofertar','retirar_oferta','elegir_oferta',
      'entregar','pedir_cambios','aprobar','calificar','enviar_mensaje','reportar'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.n);
    if f.nspname='public' then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop;
end $$;
grant execute on function public.listar_creadores(text,text,int), public.ver_creador(uuid),
  public.listar_servicios(text,text,int), public.ver_servicio(bigint),
  public.listar_encargos(text,text,int), public.ver_encargo(bigint) to anon;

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


-- Registro con correo y contraseña, sin servicio de correos.

-- Límite de cuentas nuevas. Se guarda un resumen de la dirección de internet, no la dirección.
create table app.registros (
  id bigint generated always as identity primary key,
  origen text not null,
  creado timestamptz not null default now()
);
create index on app.registros (creado);
alter table app.registros enable row level security;

create function public.permitir_registro(p_ip text) returns boolean language plpgsql security definer set search_path = '' as $$
declare o text := md5('creativity' || coalesce(p_ip,''));
begin
  perform pg_advisory_xact_lock(3);
  delete from app.registros where creado < now() - interval '1 day';
  if (select count(*) from app.registros where origen = o and creado > now() - interval '1 hour') >= 10
    or (select count(*) from app.registros where creado > now() - interval '1 hour') >= 200 then return false; end if;
  insert into app.registros (origen) values (o);
  return true;
end $$;
revoke all on function public.permitir_registro(text) from public, anon, authenticated;
grant execute on function public.permitir_registro(text) to service_role;

-- Una cuenta creada con un correo sin verificar no debe servir para entrar en la de su verdadero dueño:
-- cuando alguien demuestra con Google que el correo es suyo, se anulan la contraseña y las sesiones anteriores.
create function app.correo_verificado() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'google' and exists (select 1 from auth.users where id = new.user_id and raw_app_meta_data ? 'correo_sin_verificar') then
    update auth.users set encrypted_password = null, raw_app_meta_data = raw_app_meta_data - 'correo_sin_verificar' where id = new.user_id;
    delete from auth.sessions where user_id = new.user_id;
  end if;
  return new;
end $$;
revoke all on function app.correo_verificado() from public, anon, authenticated;
create trigger creativity_correo_verificado after insert on auth.identities for each row execute function app.correo_verificado();

commit;
select 'Listo: base de datos de Creativity completa' as resultado;
