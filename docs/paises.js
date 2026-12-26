// Zonas horarias de los países donde se habla español o portugués. Las demás dan null.
// La parte de América va sin «America/».
const ES = `Bogota Mexico_City Cancun Merida Monterrey Matamoros Mazatlan Chihuahua Ciudad_Juarez Ojinaga Hermosillo Tijuana Ensenada Santa_Isabel Bahia_Banderas Guatemala El_Salvador Tegucigalpa Managua Costa_Rica Panama
 Havana Santo_Domingo Puerto_Rico Caracas Guayaquil Lima La_Paz Asuncion Montevideo Santiago Punta_Arenas Coyhaique Buenos_Aires Catamarca Cordoba Jujuy Mendoza Rosario`.split(/\s+/),
  PT = `Sao_Paulo Rio_Branco Porto_Acre Manaus Cuiaba Campo_Grande Porto_Velho Boa_Vista Belem Santarem Fortaleza Recife Maceio Bahia Araguaina Noronha`.split(/\s+/);
const OTRAS = { es: ['Europe/Madrid', 'Atlantic/Canary', 'Africa/Ceuta', 'Africa/Malabo', 'Pacific/Galapagos', 'Pacific/Easter'], pt: ['Europe/Lisbon', 'Atlantic/Azores', 'Atlantic/Madeira', 'Atlantic/Cape_Verde', 'Africa/Luanda', 'Africa/Maputo', 'Africa/Bissau', 'Africa/Sao_Tome'] };
export const idiomaDeZona = z => {
  const [region, ...resto] = String(z).split('/'), ciudad = resto.join('/'), en = l => region == 'America' && l.includes(ciudad) && !!ciudad;
  return en(ES) || z.startsWith('America/Argentina/') || OTRAS.es.includes(z) ? 'es' : en(PT) || OTRAS.pt.includes(z) ? 'pt' : null;
};
