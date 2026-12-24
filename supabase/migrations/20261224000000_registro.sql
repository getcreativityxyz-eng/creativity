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
