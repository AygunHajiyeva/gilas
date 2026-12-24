// The stylist: builds outfits from the wardrobe, scores them and explains each pick.
const EVENTS = {
  'Class': { dressy: 1.2, walk: 1 },
  'Work': { dressy: 2.1, walk: 1 },
  'Café': { dressy: 1.6, walk: 0 },
  'Walk': { dressy: 1, walk: 3 },
  'Birthday': { dressy: 2.8, walk: 0 },
  'Date': { dressy: 2.4, walk: 0 }
};
const STYLES = ['Relaxed', 'Elegant', 'Classic', 'Minimal', 'Sporty', 'Streetwear', 'Romantic', 'Bold colour', 'Quiet colour'];
// styles that are about the kind of clothes, recognised by the words in a piece's name
const SUITS = {
  Classic: /blazer|\bcoat|trench|(^|\s)shirt|trousers|chinos|loafer|brogue|oxford|roll-?neck|turtleneck|pumps|cardigan/i,
  Sporty: /sneaker|trainer|running|hoodie|sweatshirt|jogger|track|legging|puffer|varsity|polo|\bshorts/i,
  Streetwear: /hoodie|sweatshirt|jeans|denim|leather jacket|biker|bomber|varsity|cargo|puffer|sneaker|boots|graphic/i,
  Romantic: /skirt|\bdress$|blouse|satin|silk|lace|floral|flower|ruffle|heels|slingback|pumps|ballet/i
};

const avg = list => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const lower = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
// an open shoe is a light one: sandals, slingbacks, heels
const isOpen = shoe => shoe.warm === 1;

function scoreLook(look, { weather, event, style, colour, tone, likes, recent }) {
  const e = EVENTS[event], items = look.items, clothes = items.filter(i => !['bag', 'extra'].includes(i.type));
  let s = 0;

  // dress code
  s -= 2.4 * Math.abs(avg(clothes.map(i => i.dressy)) - e.dressy);
  if (e.walk === 3 && look.shoes) s -= isOpen(look.shoes) ? 4 : 0;

  // each event has its own clothes; pieces you added yourself have no list and fit anywhere
  s -= 3 * clothes.filter(i => i.events && !i.events.includes(event)).length;

  // weather
  const cold = weather.temp < 6 ? 3 : weather.temp < 14 ? 2.3 : weather.temp < 21 ? 1.6 : 1;
  s -= 1.8 * Math.abs(avg([look.outer, look.top || look.dress, look.bottom].filter(Boolean).map(i => i.warm)) - cold);
  if (look.top && look.top.warm === 1 && look.top.dressy < 3 && weather.temp < 12) s -= 2.5;
  if (look.shoes && isOpen(look.shoes)) s -= weather.sky === 'snow' ? 6 : weather.sky === 'rain' ? 4 : weather.temp < 10 ? 1.6 : 0;
  if (look.shoes && look.shoes.warm === 3 && weather.temp > 22) s -= 3;

  // colour: one or two accents over a quiet base, and no fighting pairs
  const accents = [...new Set(clothes.map(i => i.colour).filter(c => !NEUTRAL.includes(c)))];
  const likesStyle = name => (style || '').split(',').includes(name);   // several styles can be chosen
  const wanted = 1 + likesStyle('Bold colour') - likesStyle('Quiet colour');
  s -= Math.abs(accents.length - wanted) * 1.1;
  if (accents.includes('red') && accents.includes('green')) s -= 1.4;
  if (accents.includes('yellow') && accents.includes('red')) s -= 1;
  if (FLATTERS[tone]?.includes((look.top || look.dress).colour)) s += .6;

  // pieces that belong together: one print at most, no big jump between relaxed and festive
  if (clothes.filter(i => PRINT.includes(i.id)).length > 1) s -= 4;
  const dressiness = clothes.map(i => i.dressy);
  if (Math.max(...dressiness) - Math.min(...dressiness) > 1) s -= 1.6;
  if (items.some(i => i.wear === 'women') && items.some(i => i.wear === 'men')) s -= 5;
  if (likesStyle('Relaxed')) s -= avg(clothes.map(i => i.dressy)) * .8;
  if (likesStyle('Elegant')) s += avg(clothes.map(i => i.dressy)) * .9;
  for (const [name, words] of Object.entries(SUITS)) if (likesStyle(name)) s += 3 * avg(clothes.map(i => words.test(i.name) ? 1 : 0));
  if (likesStyle('Minimal')) s -= accents.length * .9 + clothes.filter(i => PRINT.includes(i.id) || /print|strip|floral|check|dot/i.test(i.name)).length * 1.5;
  if (colour) s += items.some(i => i.colour === colour) ? 4 : -4;

  // taste learned from earlier choices, and a rest for clothes worn lately
  s += Math.min(1.5, .25 * items.reduce((a, i) => a + (likes[i.id] || 0) + .3 * (likes['colour:' + i.colour] || 0), 0));
  s -= .9 * clothes.filter(i => recent.includes(i.id)).length;
  return s;
}

// Every top and bottom (or dress), coat and shoes that could go together, with a score, best first.
function allLooks(wardrobe, ask) {
  const fits = i => !i.events || i.events.includes(ask.event) || i.colour === ask.colour;
  const of = type => {
    const all = wardrobe.filter(i => i.type === type), right = all.filter(fits);
    const kept = i => !!ask.keep?.includes(i.id);   // for a trip: clothes already in the suitcase always take part
    return (right.length > 1 || ask.keep ? all.filter(i => right.includes(i) || kept(i)) : all).sort(() => Math.random() - .5).sort((a, b) => kept(b) - kept(a)).slice(0, ask.keep ? 9 : 14);
  };
  const must = wardrobe.find(i => i.id === ask.must);
  const pick = type => must && must.type === type ? [must] : of(type);
  const bases = [];
  if (!must || must.type !== 'dress') for (const top of pick('top')) for (const bottom of pick('bottom')) bases.push({ top, bottom });
  if (!must || !['top', 'bottom'].includes(must.type)) for (const dress of pick('dress')) bases.push({ dress });
  const needsCoat = ask.weather.temp < 18 || (must && must.type === 'outer');
  const coats = needsCoat && pick('outer').length ? pick('outer') : [null];
  const shoes = pick('shoes').length ? pick('shoes') : [null];

  const all = [];
  for (const base of bases) for (const outer of coats) for (const shoe of shoes) {
    const look = { ...base, outer, shoes: shoe };
    look.items = [look.outer, look.top, look.dress, look.bottom, look.shoes].filter(Boolean);
    look.score = scoreLook(look, ask) + Math.random() * .8;
    all.push(look);
  }
  return all.sort((a, b) => b.score - a.score);
}

// Returns up to three different looks, best first.
function makeLooks(wardrobe, ask) {
  const all = allLooks(wardrobe, ask), must = wardrobe.find(i => i.id === ask.must), chosen = [], usedBags = [];
  while (chosen.length < 3 && all.length) {
    // each further look should share as little as possible with the ones before it
    const shared = l => chosen.reduce((a, c) => a + l.items.filter(i => c.items.includes(i) && i !== must).length * 2.6
      + ((l.top && l.top === c.top && l.bottom === c.bottom) || (l.dress && l.dress === c.dress) ? 9 : 0), 0);
    let best = all[0], bestScore = -Infinity;
    for (const l of all) { const v = l.score - shared(l); if (v > bestScore) { best = l; bestScore = v; } }
    if (chosen.some(c => c.top === best.top && c.bottom === best.bottom && c.dress === best.dress && c.outer === best.outer && c.shoes === best.shoes)) break;
    all.splice(all.indexOf(best), 1);
    addFinish(best, wardrobe, ask, usedBags, must);
    chosen.push(finish(best, { ...ask, n: chosen.length }));
  }
  return chosen;
}

// One look for one day of a trip. Coats, shoes and bags come back on several days, tops change, so the suitcase stays small.
function tripLook(wardrobe, ask, others, not) {
  const worn = {}, count = i => worn[i?.id] || 0;
  others.flat().forEach(i => worn[i.id] = count(i) + 1);
  const packed = wardrobe.filter(count), of = type => packed.filter(i => i.type === type), key = items => items.map(i => i.id).sort().join();
  const main = items => key(items.filter(i => !['bag', 'extra'].includes(i.type))), before = others.map(main);
  let best = null, top = -Infinity;
  for (const l of allLooks(wardrobe, { ...ask, keep: packed.map(i => i.id) })) {
    let s = l.score;
    if (l.outer && of('outer').length) s += count(l.outer) ? 1.4 : -1.2 * of('outer').length ** 2;
    if (l.shoes && of('shoes').length) s += count(l.shoes) ? 1.2 : -(of('shoes').length ** 2);
    if (l.bottom && count(l.bottom)) s += count(l.bottom) < 3 ? 1.5 : -2;
    s -= 4 * count(l.top) + 7 * count(l.dress);
    if (before.includes(main(l.items))) s -= 12;
    if (not && main(l.items) === not) s -= 40;
    for (const w of ['women', 'men']) if (packed.some(i => i.wear === w) && l.items.some(i => i.wear && i.wear !== w && i.wear !== 'both')) s -= 5;
    if (s > top) { best = l; top = s; }
  }
  if (!best) return null;
  const rest = type => of(type).length ? of(type) : wardrobe.filter(i => i.type === type);
  addFinish(best, [...rest('bag'), ...rest('extra')], ask, []);
  return finish(best, ask);
}

const ORDER = ['outer', 'top', 'dress', 'bottom', 'shoes', 'bag', 'extra'];
// names and explains a look; also used after you change a piece yourself
function finish(look, ask) {
  look.items = ORDER.map(t => look[t]).filter(Boolean);
  look.why = explain(look, ask);
  look.name = look.dress ? look.dress.name : `${look.top.name}, ${lower(look.bottom.name)}`;
  return look;
}

function addFinish(look, wardrobe, ask, usedBags, must) {
  const colours = look.items.map(i => i.colour);
  const fit = i => (i === must ? 50 : 0) + (i.colour === ask.colour ? 4 : 0) - Math.abs(i.dressy - EVENTS[ask.event].dressy)
    + (colours.includes(i.colour) ? 1 : 0) - (usedBags.includes(i.id) ? 1.6 : 0) + .2 * (ask.likes[i.id] || 0);
  const best = list => list.filter(i => i === must || !i.events || i.events.includes(ask.event) || i.colour === ask.colour).sort((a, b) => fit(b) - fit(a))[0];
  const belongs = i => !(i.wear === 'men' && look.items.some(x => x.wear === 'women')) && !(i.wear === 'women' && look.items.some(x => x.wear === 'men'));
  look.bag = best(wardrobe.filter(i => i.type === 'bag' && (i === must || belongs(i))));
  const cold = ask.weather.temp < 10;
  look.extra = best(wardrobe.filter(i => i.type === 'extra' && (i === must || (belongs(i) && !usedBags.includes(i.id) && (cold ? i.warm === 3 || i.dressy > 1 : i.warm < 3)))));
  usedBags.push(...[look.bag, look.extra].filter(Boolean).map(i => i.id));
}

// one short reason about the clothes; n is the look's place, so three looks never repeat the same sentence
function explain(look, { colour, must, n = 0 }) {
  const main = look.items.filter(i => !['bag', 'extra'].includes(i.type));
  const star = main.find(i => i.id === must) || main.find(i => i.colour === colour) || main.filter(i => !NEUTRAL.includes(i.colour)).sort((a, b) => b.dressy - a.dressy)[0];
  if (!star) return ['Quiet colours that always go together.', 'Simple shapes, easy to wear all day.', 'Calm colours, clean lines.'][n % 3];
  const many = /s$/.test(star.name) && !/dress$/i.test(star.name), name = lower(star.name);
  return [`The ${name} ${many ? 'stand' : 'stands'} out, so everything else stays quiet.`, `Built around the ${name}.`, `The ${name} ${many ? 'do' : 'does'} the talking here.`][n % 3];
}
