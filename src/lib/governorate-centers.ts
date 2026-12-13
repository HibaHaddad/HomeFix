import type { tunisianGovernorates } from "./directory-filters";

type Governorate = (typeof tunisianGovernorates)[number];

// Governorate seats, in [latitude, longitude] order. Source: GeoNames (CC BY).
// https://www.geonames.org/TN/administrative-division-tunisia.html
const centers = {
  Ariana: [36.86012, 10.19337],
  Béja: [36.72564, 9.18169],
  "Ben Arous": [36.75452, 10.22167],
  Bizerte: [37.27442, 9.87391],
  Gabès: [33.88146, 10.0982],
  Gafsa: [34.425, 8.78417],
  Jendouba: [36.50114, 8.78024],
  Kairouan: [35.6781, 10.09633],
  Kasserine: [35.16758, 8.83651],
  Kébili: [33.70439, 8.96903],
  "Le Kef": [36.17424, 8.70486],
  Mahdia: [35.50472, 11.06222],
  "La Manouba": [36.81006, 10.09557],
  Médenine: [33.35495, 10.50548],
  Monastir: [35.77799, 10.82617],
  Nabeul: [36.45606, 10.73763],
  Sfax: [34.74056, 10.76028],
  "Sidi Bouzid": [35.03823, 9.48494],
  Siliana: [36.08497, 9.37082],
  Sousse: [35.82539, 10.63699],
  Tataouine: [32.92967, 10.45177],
  Tozeur: [33.91968, 8.13352],
  Tunis: [36.81897, 10.16579],
  Zaghouan: [36.40291, 10.14292],
} satisfies Record<Governorate, [number, number]>;

export function governorateCenter(name: string) {
  if (!Object.hasOwn(centers, name)) return undefined;
  const [latitude, longitude] = centers[name as Governorate];
  return { latitude: String(latitude), longitude: String(longitude) };
}
