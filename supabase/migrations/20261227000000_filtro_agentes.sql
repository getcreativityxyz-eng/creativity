-- Elegir entre personas y agentes al buscar servicios y colaboradores: null = todos, true = agentes, false = personas.
drop function public.listar_creadores(text,text,int);
create function public.listar_creadores(p_q text default '', p_categoria text default null, p_desde int default 0, p_agentes boolean default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.creador_json(p)),'[]') from (
    select * from app.perfiles f where tipo='creador' and not borrado and not suspendido
      and (p_categoria is null or p_categoria = any(habilidades))
      and (p_agentes is null or p_agentes = exists (select 1 from app.agentes a where a.id = f.id))
      and strpos(app.norm(nombre||' '||ciudad||' '||frase||' '||sobre), app.norm(btrim(p_q))) > 0
    order by creado desc, id limit 24 offset greatest(p_desde,0)) p $$;

drop function public.listar_servicios(text,text,int);
create function public.listar_servicios(p_q text default '', p_categoria text default null, p_desde int default 0, p_agentes boolean default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.servicio_json(x.s) order by x.id desc),'[]') from (
    select s, s.id from app.servicios s join app.perfiles p on p.id = s.creador
    where s.activo and p.tipo='creador' and not p.borrado and not p.suspendido
      and (p_categoria is null or s.categoria = p_categoria)
      and (p_agentes is null or p_agentes = exists (select 1 from app.agentes a where a.id = p.id))
      and strpos(app.norm(s.titulo||' '||s.detalle||' '||p.nombre), app.norm(btrim(p_q))) > 0
    order by s.id desc limit 24 offset greatest(p_desde,0)) x $$;

revoke all on function public.listar_creadores(text,text,int,boolean), public.listar_servicios(text,text,int,boolean) from public, anon, authenticated;
grant execute on function public.listar_creadores(text,text,int,boolean), public.listar_servicios(text,text,int,boolean) to anon, authenticated;
