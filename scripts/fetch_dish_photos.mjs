import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'foods', 'dishes');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 46 base dishes -> [slug, wikipediaTitle, fallbackCommonsQuery]
const DISHES = [
  ['aloo-paratha', 'Aloo paratha', 'Aloo paratha'],
  ['bhel-puri', 'Bhelpuri', 'Bhelpuri'],
  ['butter-chicken', 'Butter chicken', 'Butter chicken'],
  ['chettinad-chicken', 'Chicken Chettinad', 'Chicken Chettinad'],
  ['chicken-kathi-roll', 'Kati roll', 'Kathi roll'],
  ['chilli-paneer', 'Chilli paneer', 'Chilli paneer'],
  ['chocolate-brownie', 'Chocolate brownie', 'Chocolate brownie'],
  ['chole-bhature', 'Chole bhature', 'Chole bhature'],
  ['crab-masala', 'Crab curry', 'Indian crab curry'],
  ['dabeli', 'Dabeli', 'Dabeli'],
  ['dal-makhani', 'Dal makhani', 'Dal makhani'],
  ['egg-biryani', 'Biryani', 'Egg biryani'],
  ['egg-fried-rice', 'Fried rice', 'Egg fried rice'],
  ['fish-fry', 'Fish fry', 'Indian fish fry'],
  ['fruit-custard', 'Custard', 'Fruit custard'],
  ['grilled-chicken-bowl', 'Buddha bowl', 'Grilled chicken salad bowl'],
  ['gulab-jamun', 'Gulab jamun', 'Gulab jamun'],
  ['hyderabadi-chicken-biryani', 'Hyderabadi biryani', 'Hyderabadi chicken biryani'],
  ['idli-sambar', 'Idli', 'Idli sambar'],
  ['jeera-rice', 'Jeera rice', 'Jeera rice'],
  ['kadai-paneer', 'Kadai paneer', 'Kadai paneer'],
  ['kung-pao-chicken', 'Kung Pao chicken', 'Kung Pao chicken'],
  ['lemon-rice', 'Chitranna', 'Lemon rice India'],
  ['masala-dosa', 'Masala dosa', 'Masala dosa'],
  ['medu-vada', 'Medu vada', 'Medu vada'],
  ['millet-khichdi', 'Khichdi', 'Khichdi'],
  ['mutton-biryani', 'Mutton biryani', 'Mutton biryani'],
  ['mysore-masala-dosa', 'Masala dosa', 'Mysore masala dosa'],
  ['paneer-biryani', 'Biryani', 'Paneer biryani'],
  ['paneer-butter-masala', 'Paneer butter masala', 'Paneer butter masala'],
  ['paneer-tikka-salad', 'Paneer tikka', 'Paneer tikka'],
  ['pani-puri', 'Panipuri', 'Pani puri'],
  ['pav-bhaji', 'Pav bhaji', 'Pav bhaji'],
  ['peanut-chikki', 'Chikki', 'Peanut chikki'],
  ['prawn-curry', 'Shrimp curry', 'Prawn curry'],
  ['quinoa-salad', 'Quinoa', 'Quinoa salad'],
  ['rasmalai', 'Ras malai', 'Rasmalai'],
  ['rava-upma', 'Upma', 'Rava upma'],
  ['rogan-josh', 'Rogan josh', 'Rogan josh'],
  ['schezwan-fried-rice', 'Fried rice', 'Schezwan fried rice'],
  ['sprouts-chaat', 'Chaat', 'Sprouts chaat'],
  ['vada-pav', 'Vada pav', 'Vada pav'],
  ['veg-dum-biryani', 'Tehri (dish)', 'Veg biryani'],
  ['veg-hakka-noodles', 'Chow mein', 'Hakka noodles'],
  ['veg-manchurian', 'Manchurian (dish)', 'Veg manchurian'],
  ['veg-thali-coastal', 'Thali', 'South Indian thali'],
];

const UA = 'TwiggyGenie/1.0 (https://github.com/RahulRavulakolu/twiggy-genie)';

async function fetchWikiThumb(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const data = await res.json();
  const src = data?.thumbnail?.source;
  if (!src || /logo|icon|\.svg/i.test(src)) return null;
  // Request 960px HD thumbnail (or originalimage if smaller/unavailable)
  const hd = src.replace(/\/\d+px-/, '/960px-');
  return { hd, fallback: data?.originalimage?.source || src };
}

async function fetchCommonsThumb(query) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    query + ' filetype:bitmap'
  )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (
      info?.thumburl &&
      info.mime === 'image/jpeg' &&
      !/logo|icon/i.test(info.thumburl) &&
      (info.width || 0) >= 600
    ) {
      return { hd: info.thumburl, fallback: info.url || info.thumburl };
    }
  }
  return null;
}

async function downloadFile(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000) return false;
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function main() {
  let ok = 0;
  let failed = [];
  const force = process.argv.includes('--force');
  for (const [slug, wikiTitle, commonsQuery] of DISHES) {
    const dest = path.join(OUT_DIR, `${slug}.jpg`);
    if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 50000) {
      ok++;
      continue;
    }
    let img = await fetchWikiThumb(wikiTitle);
    if (!img) img = await fetchCommonsThumb(commonsQuery);
    await new Promise((r) => setTimeout(r, 120));
    if (img) {
      let bytes = await downloadFile(img.hd, dest);
      if (!bytes && img.fallback && img.fallback !== img.hd) {
        bytes = await downloadFile(img.fallback, dest);
      }
      if (bytes) {
        console.log(`OK ${slug} (${Math.round(bytes / 1024)} KB)`);
        ok++;
        continue;
      }
    }
    failed.push(slug);
    console.log(`MISS ${slug}`);
  }
  console.log(`\nDone: ${ok}/${DISHES.length} downloaded. Failed: ${failed.join(', ') || 'none'}`);
}

main();
