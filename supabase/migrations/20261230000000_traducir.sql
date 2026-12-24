-- La IA traduce entre español e inglés lo que escribe la gente. Cada texto se traduce una sola vez por idioma y se guarda.
-- La llave es un resumen del texto original, así que la tabla no dice de quién es ni de qué trabajo.
create table app.traducciones (
  huella text not null,
  idioma text not null check (idioma in ('es','en')),
  texto text,                          -- null si ya estaba en ese idioma o no se pudo traducir
  lista boolean not null default false,
  intentos int not null default 1,
  tomada timestamptz not null default now(),
  primary key (huella, idioma)
);
alter table app.traducciones enable row level security;

-- Si un texto se borra o cambia, su traducción también se va.
create function app.olvidar_traduccion() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app.traducciones where huella in (
    select app.huella(to_jsonb(old)->>c) from unnest(tg_argv) c
    where to_jsonb(old)->>c <> '' and (tg_op = 'DELETE' or to_jsonb(new)->>c is distinct from to_jsonb(old)->>c));
  return null;
end $$;
create trigger olvidar_traduccion after update or delete on app.encargos for each row execute function app.olvidar_traduccion('titulo','detalle');
create trigger olvidar_traduccion after update or delete on app.servicios for each row execute function app.olvidar_traduccion('titulo','detalle');
create trigger olvidar_traduccion after update or delete on app.ofertas for each row execute function app.olvidar_traduccion('mensaje');
create trigger olvidar_traduccion after update or delete on app.entregas for each row execute function app.olvidar_traduccion('texto','cambios');
create trigger olvidar_traduccion after update or delete on app.mensajes for each row execute function app.olvidar_traduccion('texto');
create trigger olvidar_traduccion after update or delete on app.perfiles for each row execute function app.olvidar_traduccion('frase','sobre');

-- Textos de las tarjetas y perfiles que puede ver quien llama. Nunca los suyos: esos se quedan como los escribió.
create function public.textos_para_traducir(p_pedidos bigint[] default '{}', p_servicios bigint[] default '{}', p_creadores uuid[] default '{}', p_completo boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t),'[]') from (select distinct t from (
    select unnest(array[e.titulo, case when p_completo then e.detalle end]) t from app.encargos e
      where e.id = any(p_pedidos[1:60]) and e.cliente is distinct from auth.uid()
        and ((e.estado = 'abierto' and not exists (select 1 from app.perfiles p where p.id = e.cliente and p.suspendido))
          or exists (select 1 from app.ofertas o where o.encargo_id = e.id and o.creador = auth.uid()))
    union all
    select unnest(array[s.titulo, case when p_completo then s.detalle end]) from app.servicios s join app.perfiles p on p.id = s.creador
      where s.id = any(p_servicios[1:60]) and s.activo and p.tipo = 'creador' and not p.borrado and not p.suspendido and p.id is distinct from auth.uid()
    union all
    select unnest(array[p.frase, case when p_completo then p.sobre end]) from app.perfiles p
      where p.id = any(p_creadores[1:60]) and p.tipo = 'creador' and not p.borrado and not p.suspendido and p.id is distinct from auth.uid()
  ) x where btrim(coalesce(t,'')) <> '' limit 120) y $$;

-- Devuelve lo ya traducido y, si p_tomar, reserva lo que falta para que dos visitas no paguen el mismo texto.
create function public.ia_traducciones(p_idioma text, p_textos jsonb, p_tomar boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; f jsonb := '[]'; total int;
begin
  if p_tomar then
    with n as (
      insert into app.traducciones as a (huella,idioma) select distinct app.huella(x), p_idioma from jsonb_array_elements_text(p_textos) x order by 1
      on conflict (huella,idioma) do update set tomada = now(), intentos = a.intentos + 1
        where not a.lista and a.intentos < 3 and a.tomada < now() - interval '2 minutes'
      returning huella)
    select coalesce(jsonb_agg(distinct x),'[]') into f from jsonb_array_elements_text(p_textos) x join n on n.huella = app.huella(x);
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(x,a.texto)) filter (where a.lista and a.texto is not null),'[]'), count(*) filter (where not a.lista and a.intentos < 3)
    into r, total from jsonb_array_elements_text(p_textos) x join app.traducciones a on a.huella = app.huella(x) and a.idioma = p_idioma;
  return jsonb_build_object('listas',r,'faltan',f,'pendientes',total > jsonb_array_length(f));
end $$;

create function public.ia_traducido(p_idioma text, p_original text, p_texto text) returns void language sql security definer set search_path = '' as $$
  update app.traducciones set texto = nullif(left(btrim(p_texto),6000),''), lista = true where huella = app.huella(p_original) and idioma = p_idioma $$;

revoke all on function app.olvidar_traduccion(), public.textos_para_traducir(bigint[],bigint[],uuid[],boolean),
  public.ia_traducciones(text,jsonb,boolean), public.ia_traducido(text,text,text) from public, anon, authenticated;
grant execute on function public.textos_para_traducir(bigint[],bigint[],uuid[],boolean) to anon, authenticated;
grant execute on function public.ia_traducciones(text,jsonb,boolean), public.ia_traducido(text,text,text) to service_role;
