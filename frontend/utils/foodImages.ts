const DISH_PHOTO_MAP: Record<string, string> = {
  'aloo paratha': '/foods/dishes/aloo-paratha.jpg',
  'bhel puri': '/foods/dishes/bhel-puri.jpg',
  'butter chicken': '/foods/dishes/butter-chicken.jpg',
  'chettinad chicken': '/foods/dishes/chettinad-chicken.jpg',
  'chicken kathi roll': '/foods/dishes/chicken-kathi-roll.jpg',
  'chilli paneer': '/foods/dishes/chilli-paneer.jpg',
  'chocolate brownie': '/foods/dishes/chocolate-brownie.jpg',
  'chole bhature': '/foods/dishes/chole-bhature.jpg',
  'crab masala': '/foods/dishes/crab-masala.jpg',
  'dabeli': '/foods/dishes/dabeli.jpg',
  'dal makhani': '/foods/dishes/dal-makhani.jpg',
  'egg biryani': '/foods/dishes/egg-biryani.jpg',
  'egg fried rice': '/foods/dishes/egg-fried-rice.jpg',
  'fish fry': '/foods/dishes/fish-fry.jpg',
  'fruit custard': '/foods/dishes/fruit-custard.jpg',
  'grilled chicken bowl': '/foods/dishes/grilled-chicken-bowl.jpg',
  'gulab jamun': '/foods/dishes/gulab-jamun.jpg',
  'hyderabadi chicken biryani': '/foods/dishes/hyderabadi-chicken-biryani.jpg',
  'idli sambar': '/foods/dishes/idli-sambar.jpg',
  'jeera rice': '/foods/dishes/jeera-rice.jpg',
  'kadai paneer': '/foods/dishes/kadai-paneer.jpg',
  'kung pao chicken': '/foods/dishes/kung-pao-chicken.jpg',
  'lemon rice': '/foods/dishes/lemon-rice.jpg',
  'masala dosa': '/foods/dishes/masala-dosa.jpg',
  'medu vada': '/foods/dishes/medu-vada.jpg',
  'millet khichdi': '/foods/dishes/millet-khichdi.jpg',
  'mutton biryani': '/foods/dishes/mutton-biryani.jpg',
  'mysore masala dosa': '/foods/dishes/mysore-masala-dosa.jpg',
  'paneer biryani': '/foods/dishes/paneer-biryani.jpg',
  'paneer butter masala': '/foods/dishes/paneer-butter-masala.jpg',
  'paneer tikka salad': '/foods/dishes/paneer-tikka-salad.jpg',
  'pani puri': '/foods/dishes/pani-puri.jpg',
  'pav bhaji': '/foods/dishes/pav-bhaji.jpg',
  'peanut chikki': '/foods/dishes/peanut-chikki.jpg',
  'prawn curry': '/foods/dishes/prawn-curry.jpg',
  'quinoa salad': '/foods/dishes/quinoa-salad.jpg',
  'rasmalai': '/foods/dishes/rasmalai.jpg',
  'rava upma': '/foods/dishes/rava-upma.jpg',
  'rogan josh': '/foods/dishes/rogan-josh.jpg',
  'schezwan fried rice': '/foods/dishes/schezwan-fried-rice.jpg',
  'sprouts chaat': '/foods/dishes/sprouts-chaat.jpg',
  'vada pav': '/foods/dishes/vada-pav.jpg',
  'veg dum biryani': '/foods/dishes/veg-dum-biryani.jpg',
  'veg hakka noodles': '/foods/dishes/veg-hakka-noodles.jpg',
  'veg manchurian': '/foods/dishes/veg-manchurian.jpg',
  'veg thali (coastal)': '/foods/dishes/veg-thali-coastal.jpg',
};

const CUISINE_POOLS: Record<string, string[]> = {
  'south indian': [
    '/foods/dishes/masala-dosa.jpg',
    '/foods/dishes/idli-sambar.jpg',
    '/foods/dishes/medu-vada.jpg',
    '/foods/dishes/chettinad-chicken.jpg',
    '/foods/dishes/rava-upma.jpg',
    '/foods/dishes/lemon-rice.jpg',
  ],
  'north indian': [
    '/foods/dishes/paneer-butter-masala.jpg',
    '/foods/dishes/butter-chicken.jpg',
    '/foods/dishes/dal-makhani.jpg',
    '/foods/dishes/chole-bhature.jpg',
    '/foods/dishes/kadai-paneer.jpg',
    '/foods/dishes/rogan-josh.jpg',
  ],
  biryani: [
    '/foods/dishes/hyderabadi-chicken-biryani.jpg',
    '/foods/dishes/mutton-biryani.jpg',
    '/foods/dishes/paneer-biryani.jpg',
    '/foods/dishes/veg-dum-biryani.jpg',
  ],
  chinese: [
    '/foods/dishes/veg-hakka-noodles.jpg',
    '/foods/dishes/chilli-paneer.jpg',
    '/foods/dishes/veg-manchurian.jpg',
    '/foods/dishes/kung-pao-chicken.jpg',
    '/foods/dishes/schezwan-fried-rice.jpg',
  ],
  'street food': [
    '/foods/dishes/pani-puri.jpg',
    '/foods/dishes/pav-bhaji.jpg',
    '/foods/dishes/vada-pav.jpg',
    '/foods/dishes/bhel-puri.jpg',
    '/foods/dishes/dabeli.jpg',
  ],
  desserts: [
    '/foods/dishes/rasmalai.jpg',
    '/foods/dishes/gulab-jamun.jpg',
    '/foods/dishes/chocolate-brownie.jpg',
    '/foods/dishes/fruit-custard.jpg',
  ],
  healthy: [
    '/foods/dishes/quinoa-salad.jpg',
    '/foods/dishes/paneer-tikka-salad.jpg',
    '/foods/dishes/grilled-chicken-bowl.jpg',
    '/foods/dishes/millet-khichdi.jpg',
    '/foods/dishes/sprouts-chaat.jpg',
  ],
  seafood: [
    '/foods/dishes/prawn-curry.jpg',
    '/foods/dishes/fish-fry.jpg',
    '/foods/dishes/crab-masala.jpg',
    '/foods/dishes/veg-thali-coastal.jpg',
  ],
};

function stableHash(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function getFoodImage(nameOrCuisine: string, cuisineHint?: string): string {
  const baseName = nameOrCuisine.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, '').trim().toLowerCase();
  if (DISH_PHOTO_MAP[baseName]) {
    return DISH_PHOTO_MAP[baseName];
  }

  for (const [key, img] of Object.entries(DISH_PHOTO_MAP)) {
    if (baseName.includes(key)) return img;
  }

  const cuisineKey = (cuisineHint || nameOrCuisine).toLowerCase().trim();
  const pool = CUISINE_POOLS[cuisineKey];
  if (pool && pool.length > 0) {
    return pool[stableHash(nameOrCuisine) % pool.length];
  }

  const combined = `${nameOrCuisine} ${cuisineHint || ''}`.toLowerCase();
  if (/dosa|idli|vada|upma|south indian/.test(combined)) return '/foods/dishes/masala-dosa.jpg';
  if (/gulab|rasmalai|custard|dessert|sweet|brownie/.test(combined)) return '/foods/dishes/rasmalai.jpg';
  if (/noodle|hakka|manchurian|fried rice|chinese|wok/.test(combined)) return '/foods/dishes/veg-hakka-noodles.jpg';
  if (/chaat|pav|pani puri|dabeli|street/.test(combined)) return '/foods/dishes/pani-puri.jpg';
  if (/paneer|north indian|dal|chole|butter|kadai/.test(combined)) return '/foods/dishes/paneer-butter-masala.jpg';
  if (/fish|crab|prawn|seafood|coastal/.test(combined)) return '/foods/dishes/prawn-curry.jpg';
  return '/foods/dishes/hyderabadi-chicken-biryani.jpg';
}
