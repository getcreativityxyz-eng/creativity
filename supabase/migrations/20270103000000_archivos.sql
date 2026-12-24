-- Fotos, notas de voz y archivos en pedidos, mensajes y entregas.
-- Los archivos están en un espacio privado de Supabase Storage; aquí se decide quién sube, ve y borra cada uno.
-- El nombre en Storage es el id: así nadie sabe de quién es ni cómo se llama.
insert into storage.buckets (id,name,public,file_size_limit) values ('archivos','archivos',false,20971520);

create table app.archivos (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references app.perfiles(id),
  nombre text not null check (char_length(nombre) between 1 and 120),
  tipo text not null default '',
  tamano bigint not null default 0,
  encargo_id bigint references app.encargos(id) on delete cascade,   -- null mientras no se envía
  donde text check (donde in ('pedido','mensaje','entrega')),
  ref bigint,                                                        -- id del pedido, mensaje o entrega
  creado timestamptz not null default clock_timestamp()
);
create index on app.archivos (encargo_id, donde, ref);
create index on app.archivos (dueno, creado);
alter table app.archivos enable row level security;

-- Un pedido abierto lo ve cualquiera con cuenta; lo demás, solo las dos partes del trabajo.
create function app.ve_archivo(a app.archivos) returns boolean language sql stable set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from app.encargos e where e.id = a.encargo_id and e.estado <> 'cancelado' and (
    e.cliente = auth.uid()
    or exists (select 1 from app.ofertas o where o.id = e.oferta_id and o.creador = auth.uid())
    or (a.donde = 'pedido' and e.estado = 'abierto'
      and exists (select 1 from app.perfiles p where p.id = auth.uid() and not p.borrado and not p.suspendido)
      and not exists (select 1 from app.perfiles p where p.id = e.cliente and p.suspendido)))) $$;

-- Lo que ya no sirve: se subió y no se envió, o el pedido se canceló.
create function app.archivo_sobra(a app.archivos) returns boolean language sql stable set search_path = '' as $$
  select case when a.encargo_id is null then a.creado < now() - interval '1 hour' or exists (select 1 from app.perfiles p where p.id = a.dueno and p.borrado)
    else exists (select 1 from app.encargos e where e.id = a.encargo_id and e.estado = 'cancelado') end $$;

create function app.archivos_json(p_encargo bigint, p_donde text, p_ref bigint) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nombre',a.nombre,'tipo',a.tipo,'tamano',a.tamano) order by a.creado, a.id),'[]')
  from app.archivos a where a.encargo_id = p_encargo and a.donde = p_donde and a.ref = p_ref and app.ve_archivo(a) $$;

-- La consultan las reglas de Storage, con la identidad de quien pide el archivo.
create function public.archivo_permitido(p_id text, p_que text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.archivos a where a.id::text = p_id and case p_que
    when 'subir' then a.dueno = auth.uid() and a.encargo_id is null and a.creado > now() - interval '1 hour'
    when 'ver' then app.ve_archivo(a) or a.dueno = auth.uid() and (a.encargo_id is null or app.archivo_sobra(a))
    when 'borrar' then a.dueno = auth.uid() and app.archivo_sobra(a)
    else false end) $$;

create policy "archivos: subir lo reservado" on storage.objects for insert to authenticated
  with check (bucket_id = 'archivos' and public.archivo_permitido(name,'subir'));
create policy "archivos: ver" on storage.objects for select to authenticated
  using (bucket_id = 'archivos' and public.archivo_permitido(name,'ver'));
create policy "archivos: borrar lo que sobra" on storage.objects for delete to authenticated
  using (bucket_id = 'archivos' and public.archivo_permitido(name,'borrar'));

-- Primero se pide permiso para subir. El plan gratis de Supabase guarda 1 GB: se deja de recibir antes de llenarlo.
create function public.reservar_archivo(p_nombre text, p_tamano bigint) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; n uuid; t bigint; m text := right(btrim(regexp_replace(coalesce(p_nombre,''),'[[:cntrl:]/\\]','','g')),120);
begin
  if coalesce(p_tamano,0) not between 1 and 20971520 then perform app.falla('Cada archivo puede pesar hasta 20 MB. Si es más grande, comparte un enlace.'); end if;
  if m ~* '\.(exe|msi|bat|cmd|com|scr|pif|vbs|ps1|jar|apk|dmg|pkg|lnk|hta)$' then perform app.falla('Ese tipo de archivo no se puede subir.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,5));
  if (select count(*) from app.archivos where dueno = u and creado > now() - interval '1 day') >= 40 then
    perform app.falla('Llegaste al límite de archivos por hoy.'); end if;
  select coalesce(sum((o.metadata->>'size')::bigint),0) into t from app.archivos a join storage.objects o on o.bucket_id = 'archivos' and o.name = a.id::text where a.dueno = u;
  if t + p_tamano > 157286400 then perform app.falla('Ya usaste tu espacio para archivos. Comparte un enlace.'); end if;
  select coalesce(sum((metadata->>'size')::bigint),0) into t from storage.objects where bucket_id = 'archivos';
  if t + p_tamano > 943718400 then perform app.falla('Por ahora no podemos recibir más archivos. Comparte un enlace.'); end if;
  insert into app.archivos (dueno,nombre) values (u,coalesce(nullif(m,''),'archivo')) returning id into n;
  return n;
end $$;

-- Une lo subido al pedido, mensaje o entrega. El tipo y el peso son los que midió Storage, no los que dice el navegador.
create function app.adjuntar(p_archivos uuid[], p_encargo bigint, p_donde text, p_ref bigint) returns void language plpgsql set search_path = '' as $$
declare n int; c int := coalesce(cardinality(p_archivos),0);
begin
  if c = 0 then return; end if;
  if c > 6 then perform app.falla('Puedes enviar hasta 6 archivos a la vez.'); end if;
  update app.archivos a set encargo_id = p_encargo, donde = p_donde, ref = p_ref,
      tipo = coalesce(o.metadata->>'mimetype',''), tamano = coalesce((o.metadata->>'size')::bigint,0)
    from storage.objects o where a.id = any(p_archivos) and a.dueno = auth.uid() and a.encargo_id is null and o.bucket_id = 'archivos' and o.name = a.id::text;
  get diagnostics n = row_count;
  if n <> c then perform app.falla('No pudimos adjuntar los archivos. Inténtalo de nuevo.'); end if;
end $$;

-- Devuelve los archivos propios que la web debe borrar de Storage, y olvida los que ya no están.
create function public.archivos_sobrantes() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from app.archivos a where a.dueno = auth.uid() and app.archivo_sobra(a)
    and a.creado < now() - interval '1 day'   -- los de hoy cuentan para el límite diario
    and not exists (select 1 from storage.objects o where o.bucket_id = 'archivos' and o.name = a.id::text);
  return (select coalesce(jsonb_agg(a.id),'[]') from app.archivos a join storage.objects o on o.bucket_id = 'archivos' and o.name = a.id::text
    where a.dueno = auth.uid() and app.archivo_sobra(a));
end $$;

-- ---------- las funciones de siempre, ahora con archivos ----------
-- Un mensaje puede ser solo una foto o una nota de voz.
alter table app.mensajes drop constraint mensajes_texto_check;
alter table app.mensajes add constraint mensajes_texto_check check (char_length(texto) <= 1000);

create or replace function public.ver_encargo(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e app.encargos; t jsonb; r text;
begin
  select * into e from app.encargos where id = p_id;
  if not found then return null; end if;
  t := app.tarjeta(e); r := t->>'rol';
  if r is null and (e.estado <> 'abierto' or exists (select 1 from app.perfiles where id=e.cliente and suspendido)) then return null; end if;
  t := t || jsonb_build_object('detalle',e.detalle,
    'archivos',app.archivos_json(e.id,'pedido',e.id),
    'ocultos',case when auth.uid() is null then (select count(*) from app.archivos where encargo_id=e.id and donde='pedido') else 0 end,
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
      'entregas',(select coalesce(jsonb_agg(jsonb_build_object('texto',texto,'enlace',enlace,'cambios',cambios,'creado',creado,'archivos',app.archivos_json(e.id,'entrega',n.id),
         'aviso',(select nota from app.ia_revisiones v where v.tipo='entrega' and v.ref=n.id and v.nivel='aviso' and r='cliente')) order by id),'[]') from app.entregas n where encargo_id=e.id),
      'mensajes',(select coalesce(jsonb_agg(m order by (m->>'id')::bigint),'[]') from (
         select jsonb_build_object('id',id,'mio',autor=auth.uid(),'texto',texto,'creado',creado,'archivos',app.archivos_json(e.id,'mensaje',id)) m from app.mensajes where encargo_id=e.id order by id desc limit 200) s),
      'estrellas',(select estrellas from app.resenas where encargo_id=e.id));
  end if;
  return t;
end $$;

drop function public.publicar_encargo(text,text,text,int,int,uuid);
create function public.publicar_encargo(p_titulo text, p_detalle text, p_categoria text, p_presupuesto int, p_dias int, p_invitado uuid default null, p_archivos uuid[] default '{}')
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
  perform app.adjuntar(p_archivos,n,'pedido',n);
  return n;
end $$;

drop function public.contratar(bigint,text);
create function public.contratar(p_servicio bigint, p_detalle text, p_archivos uuid[] default '{}') returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; s app.servicios; n bigint; o bigint;
begin
  select x.* into s from app.servicios x join app.perfiles p on p.id=x.creador
    where x.id=p_servicio and x.activo and p.tipo='creador' and not p.borrado and not p.suspendido for update of x;
  if not found then perform app.falla('Este servicio ya no está disponible.'); end if;
  if s.creador = u then perform app.falla('No puedes contratar tu propio servicio.'); end if;
  if btrim(coalesce(p_detalle,'')) = '' and coalesce(cardinality(p_archivos),0) = 0 then perform app.falla('Cuenta qué necesitas.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,1));
  if (select count(*) from app.encargos where cliente=u and creado > now()-interval '1 day') >= 20 then
    perform app.falla('Llegaste al límite de pedidos por hoy.'); end if;
  insert into app.encargos (cliente,titulo,detalle,categoria,presupuesto,dias,estado,servicio_id)
  values (u,s.titulo,btrim(coalesce(p_detalle,'')),s.categoria,s.precio,s.dias,'solicitado',s.id) returning id into n;
  insert into app.ofertas (encargo_id,creador,precio,dias,mensaje) values (n,s.creador,s.precio,s.dias,'Servicio contratado') returning id into o;
  update app.encargos set oferta_id=o where id=n;
  perform app.adjuntar(p_archivos,n,'pedido',n);
  return n;
end $$;

drop function public.entregar(bigint,text,text);
create function public.entregar(p_id bigint, p_texto text, p_enlace text default '', p_archivos uuid[] default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  perform app.tomar(p_id,'creador','curso');
  if btrim(coalesce(p_texto,'')) = '' then perform app.falla('Explica qué entregas.'); end if;
  if btrim(coalesce(p_enlace,'')) not in ('') and btrim(p_enlace) !~ '^https://[^\s]+$' then perform app.falla('El enlace debe empezar por https://'); end if;
  insert into app.entregas (encargo_id,texto,enlace) values (p_id,btrim(p_texto),btrim(coalesce(p_enlace,''))) returning id into n;
  perform app.adjuntar(p_archivos,p_id,'entrega',n);
  update app.encargos set estado='entregado' where id=p_id;
end $$;

drop function public.enviar_mensaje(bigint,text);
create function public.enviar_mensaje(p_id bigint, p_texto text, p_archivos uuid[] default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (app.yo()).id; n bigint;
begin
  if not exists (select 1 from app.encargos e join app.ofertas o on o.id=e.oferta_id where e.id=p_id and u in (e.cliente,o.creador)) then
    perform app.falla('No puedes escribir en este pedido.'); end if;
  if btrim(coalesce(p_texto,'')) = '' and coalesce(cardinality(p_archivos),0) = 0 then perform app.falla('Escribe un mensaje.'); end if;
  if (select count(*) from app.mensajes where autor=u and creado > now()-interval '1 hour') >= 120 then
    perform app.falla('Vas muy rápido. Espera un momento.'); end if;
  insert into app.mensajes (encargo_id,autor,texto) values (p_id,u,btrim(coalesce(p_texto,''))) returning id into n;
  perform app.adjuntar(p_archivos,p_id,'mensaje',n);
end $$;

-- ---------- permisos ----------
revoke all on function app.ve_archivo(app.archivos), app.archivo_sobra(app.archivos), app.archivos_json(bigint,text,bigint), app.adjuntar(uuid[],bigint,text,bigint),
  public.archivo_permitido(text,text), public.reservar_archivo(text,bigint), public.archivos_sobrantes(),
  public.publicar_encargo(text,text,text,int,int,uuid,uuid[]), public.contratar(bigint,text,uuid[]), public.entregar(bigint,text,text,uuid[]), public.enviar_mensaje(bigint,text,uuid[]) from public, anon, authenticated;
grant execute on function public.archivo_permitido(text,text), public.reservar_archivo(text,bigint), public.archivos_sobrantes(),
  public.publicar_encargo(text,text,text,int,int,uuid,uuid[]), public.contratar(bigint,text,uuid[]), public.entregar(bigint,text,text,uuid[]), public.enviar_mensaje(bigint,text,uuid[]) to authenticated;
