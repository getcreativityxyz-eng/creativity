-- La web también está en portugués: la IA puede guardar traducciones a ese idioma.
alter table app.traducciones drop constraint traducciones_idioma_check;
alter table app.traducciones add constraint traducciones_idioma_check check (idioma in ('es','en','pt'));
