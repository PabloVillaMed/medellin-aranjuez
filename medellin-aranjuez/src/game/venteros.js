// Venteros ambulantes (v3.22.0): las carretas de la calle (sim/cityLayout.js,
// utilería `vendor`) venden de verdad. A pie junto a la carreta, E abre el
// mismo menú de pedido de los locales, con los precios de la calle en pesos.

/** Lo que vende cada carreta, por su `kind`. `cosa`: no se come (sim/interiors.js MENUS_COMERCIO). */
export const MENU_VENTERO = {
  minutos: {
    name: 'Minutos a celular',
    menu: [
      { id: 'v-minuto', name: 'Un minuto a celular', price: 300, cosa: true, desc: 'A cualquier operador, para llamar a la cucha' },
      { id: 'v-chicle', name: 'Chicle de menta', price: 200, heal: 1, desc: 'Del frasco de la mesa' },
      { id: 'v-bombon', name: 'Bombón', price: 500, heal: 2, desc: 'De fresa, con chicle adentro' },
    ],
  },
  frutas: {
    name: 'Carreta de frutas',
    menu: [
      { id: 'v-fruta', name: 'Vaso de fruta picada', price: 4000, heal: 12, desc: 'Papaya, piña, mango y sandía' },
      { id: 'v-salpicon', name: 'Salpicón', price: 5000, heal: 14, desc: 'Con jugo de sandía y helado de vainilla' },
      { id: 'v-naranja', name: 'Jugo de naranja', price: 3000, heal: 8, desc: 'Exprimido ahí mismo' },
    ],
  },
  mangos: {
    name: 'Mango biche',
    menu: [
      { id: 'v-biche', name: 'Mango biche con sal y limón', price: 3000, heal: 8, desc: 'En tiras, en bolsita' },
      { id: 'v-maduro', name: 'Mango maduro', price: 2500, heal: 8, desc: 'Pelado y en palito' },
    ],
  },
  arepas: {
    name: 'Arepas',
    menu: [
      { id: 'v-arepa', name: 'Arepa con queso', price: 4000, heal: 15, desc: 'Asada en la parrilla, con mantequilla' },
      { id: 'v-chocolo', name: 'Arepa de chócolo con quesito', price: 6000, heal: 20, desc: 'Dulcecita, de maíz tierno' },
      { id: 'v-chorizo', name: 'Chorizo con arepa', price: 6000, heal: 20, desc: 'Con limón' },
    ],
  },
  helados: {
    name: 'Helados',
    menu: [
      { id: 'v-bolis', name: 'Bolis', price: 1000, heal: 4, desc: 'De mora o de mango' },
      { id: 'v-paleta', name: 'Paleta de agua', price: 2000, heal: 5, desc: 'De limón o de maracuyá' },
      { id: 'v-cono', name: 'Cono', price: 3500, heal: 8, desc: 'Vainilla, fresa o chocolate' },
    ],
  },
  dulces: {
    name: 'Dulces',
    menu: [
      { id: 'v-mani', name: 'Bolsa de maní', price: 2000, heal: 5, desc: 'Salado o con sal y limón' },
      { id: 'v-chocolatina', name: 'Chocolatina', price: 2000, heal: 5, desc: 'Con leche' },
      { id: 'v-oblea', name: 'Oblea con arequipe', price: 3000, heal: 8, desc: 'Con queso rallado, si quiere' },
    ],
  },
};

/** Distancia (m) desde la carreta a la que se le puede comprar. */
export const RADIO_VENTERO = 2.6;

/** La carreta (utilería `vendor`) más cercana a (x, z) dentro de `r`, o null. */
export function venteroCerca(venteros, x, z, r = RADIO_VENTERO) {
  let best = null;
  let bd = r * r;
  for (const v of venteros) {
    const d = (v.x - x) ** 2 + (v.z - z) ** 2;
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** El "local" de una carreta, para el menú de pedido (Game.openShop / shopItems). Siempre el mismo objeto por carreta. */
export function puestoDe(v, cache = new WeakMap()) {
  let p = cache.get(v);
  if (!p) {
    const m = MENU_VENTERO[v.kind] ?? MENU_VENTERO.dulces;
    p = { id: `ventero-${Math.round(v.x)}-${Math.round(v.z)}`, type: 'ventero', name: m.name, kicker: 'Ventero ambulante', menu: m.menu, x: v.x, z: v.z, radius: RADIO_VENTERO };
    cache.set(v, p);
  }
  return p;
}
