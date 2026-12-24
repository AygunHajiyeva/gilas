{
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const view = $('#view'), dialog = $('#dialog');

// ---------- saved data: IndexedDB in this browser, and the server (server.js) for people with an account ----------
let db;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('gilas', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('data');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const store = async (mode, run) => {
  const base = await open();
  return new Promise((ok, no) => {
    const t = base.transaction('data', mode), r = run(t.objectStore('data'));
    t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
  });
};
const blank = () => ({ started: false, samples: 2, user: null, answered: {}, wear: 'both', items: [], saved: [], likes: {}, days: {}, trip: null,
  profile: { name: '', gender: '', birthday: '', height: '', size: '', style: '', tone: '', city: 'Baku', photo: '', avatar: null },
  weather: { temp: 8, sky: 'cloud', wind: true, source: 'sample' } });
let state = blank(), warned = false;
const recordOf = user => user ? 'user:' + user.id : 'state';   // 'state' is the visitor without an account
const ready = () => !state.user || state.started;
const keep = now => store('readwrite', s => s.put(now, recordOf(now.user))).catch(() => {
  if (!warned && !now.user) toast('This browser is not letting Gilas save. Your changes last until you close the page.');
  warned = true;
});
let syncTimer, syncing = Promise.resolve(true), offline = false;
const save = () => {
  if (state.user) { state.pending = true; clearTimeout(syncTimer); syncTimer = setTimeout(sync, 900); }
  return keep(state);
};
// sends the latest state to the server, one request at a time; true when the server has everything
const sync = () => syncing = syncing.then(async () => {
  const now = state;
  clearTimeout(syncTimer);
  if (!now.user || !now.pending) return true;
  now.pending = false;
  try { await cloud.push(now); offline = false; if (now === state) await keep(now); return true; }
  catch {
    now.pending = true;
    if (!offline) toast('No connection right now. Gilas will save your changes when it’s back.');
    offline = true; syncTimer = setTimeout(sync, 20e3); return false;
  }
});

let toastTimer;
const toast = (text, undo) => {
  const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3800);
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo'; b.onclick = () => { t.classList.remove('on'); undo(); }; t.append(b); }
};

// ---------- days and weather ----------
const dateOf = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d; };
const keyOf = offset => { const d = dateOf(offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const longDate = offset => dateOf(offset).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const isBirthday = offset => !!state.profile.birthday && state.profile.birthday.slice(5) === keyOf(offset).slice(5);
const dayOf = offset => state.days[keyOf(offset)] ??= { event: isBirthday(offset) ? 'Birthday' : offset ? 'Class' : 'Café', picked: null };
const weatherOf = offset => dayOf(offset).weather || (state.forecast?.[keyOf(offset)] ? { ...state.forecast[keyOf(offset)], source: 'live' } : state.weather);

const ICON = {
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/>',
  cloud: '<path d="M7 18.5a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5 3.3 3.3 0 0 1-.5 6.5z"/>',
  rain: '<path d="M7 14.5a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5 3.3 3.3 0 0 1-.5 6.5zM8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.800 7.5l-15.6 9"/>'
};
const icon = n => `<svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;
const SKY = { sun: 'Sunny', cloud: 'Cloudy', rain: 'Rain', snow: 'Snow' };

// Live forecast from Open-Meteo. Without a connection the app keeps the sample weather.
let forecastAt = 0;
const getJson = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw r.status; return r.json(); };
const findPlace = async city => (await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`)).results?.[0];
const asWeather = (temp, code, wind, night) => ({ temp: Math.round(temp), wind: wind >= 28, night,
  sky: code < 2 ? 'sun' : code < 50 ? 'cloud' : [71, 73, 75, 77, 85, 86].includes(code) ? 'snow' : 'rain' });
async function loadWeather() {
  const city = state.profile.city.trim();
  if (!city) { state.forecast = null; return; }
  try {
    const place = await findPlace(city);
    if (!place) { state.forecast = null; toast(`Couldn’t find “${city}”. Check the city in your profile.`); return; }
    const all = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,wind_speed_10m_max&timezone=auto&forecast_days=3`);
    const d = all.daily, now = all.current;
    state.forecast = {};
    d.time.forEach((day, i) => { state.forecast[day] = asWeather(d.temperature_2m_max[i], d.weather_code[i], d.wind_speed_10m_max[i]); });
    state.forecast[now.time.slice(0, 10)] = asWeather(now.temperature_2m, now.weather_code, now.wind_speed_10m, !now.is_day);
    forecastAt = Date.now();
  } catch { if (Date.now() - forecastAt > 3 * 3600e3) state.forecast = null; }   // keep a recent answer when the connection drops
}

// ---------- outfits ----------
// Where each kind of item sits on the sticker pile: left, top, width, height in %, then rotation.
const PLACE = {
  coat: { outer: [0, 0, 50, 64, -4], top: [45, 1, 52, 42, 5], dress: [47, 1, 48, 78, 4], bottom: [47, 32, 50, 62, 4], bag: [0, 60, 34, 32, -7], shoes: [24, 74, 38, 25, -3], extra: [31, 47, 23, 23, 7] },
  plain: { top: [5, 1, 60, 50, -4], dress: [24, 0, 50, 92, 2], bottom: [38, 32, 54, 66, 4], bag: [0, 52, 38, 34, -7], shoes: [12, 78, 38, 21, -3], extra: [68, 5, 28, 24, 8] }
};
const pile = items => {
  const place = PLACE[items.some(i => i.type === 'outer') ? 'coat' : 'plain'];
  return `<div class="pile">${['outer', 'bottom', 'dress', 'top', 'extra', 'bag', 'shoes'].map(t => {
    const i = items.find(x => x.type === t); if (!i) return '';
    const [x, y, w, h, r] = place[t];
    return `<img src="${esc(i.img)}" alt="${esc(i.name)}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;rotate:${r}deg">`;
  }).join('')}</div>`;
};
const looks = {};   // today's and tomorrow's suggestions, by day
const itemsOf = ids => ids.map(id => state.items.find(i => i.id === id)).filter(Boolean);
const ownPiece = type => state.items.find(i => i.type === type) || (type !== 'shoes' && state.items.find(i => i.type === 'dress'));

function askOf(offset) {
  const day = dayOf(offset);
  const recent = Object.entries(state.days).filter(([k, d]) => d.picked && k !== keyOf(offset)).sort().slice(-2).flatMap(([, d]) => d.picked.ids);
  const wish = day.wish || {};
  return { weather: weatherOf(offset), event: day.event, style: wish.style || state.profile.style, tone: state.profile.tone, colour: wish.colour, must: wish.must, likes: state.likes, recent };
}
const firstReady = () => ['top', 'bottom', 'shoes'].every(ownPiece);
const newLooks = offset => { looks[offset] = makeLooks(state.items, askOf(offset)); };

function learn(items, by) {
  for (const i of items) for (const k of [i.id, 'colour:' + i.colour]) state.likes[k] = Math.max(0, (state.likes[k] || 0) + by);
}

// ---------- saved looks ----------
const HEART = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path d="M12 20.5S3.500 15.600 3.500 9.300A4.700 4.700 0 0 1 12 6.600a4.700 4.700 0 0 1 8.500 2.700c0 6.300-8.500 11.200-8.500 11.200z"/></svg>';
const savedAt = ids => state.saved.findIndex(s => s.ids.join() === ids.join());
const heart = (ids, name) => `<button class="heart" type="button" aria-pressed="${savedAt(ids) >= 0}" aria-label="Save ${esc(name)}" data-ids="${esc(ids.join(' '))}">${HEART}</button>`;
const PERSON = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="7" r="3.800"/><path d="M4.500 20.500c.4-4.600 3.500-7 7.500-7s7.100 2.400 7.500 7"/></svg>';
const onMe = ids => `<button class="onme" type="button" data-onme="${esc(ids.join(' '))}">${PERSON}On me</button>`;
function toggleSaved(look) {
  const at = savedAt(look.ids);
  if (at < 0) state.saved.unshift(look); else state.saved.splice(at, 1);
  save(); toast(at < 0 ? 'Saved to your looks' : 'Removed from your looks');
  return at < 0;
}
const wear = (look, offset) => {
  const day = dayOf(offset);
  day.picked = { ids: look.ids, name: look.name, why: look.why, event: look.event || day.event };
  learn(itemsOf(look.ids), 1); save();
};

// ---------- trip ----------
const CASE = '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="4.500" y="7.500" width="15" height="12" rx="2.500"/><path d="M9 7.500V5a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 5v2.500M9 11v5M15 11v5M8 19.500v1.500M16 19.500v1.500"/></svg>';
const toWardrobe = '<a class="link up" href="#wardrobe"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 12H5M11 5.500 4.500 12l6.500 6.500"/></svg>Wardrobe</a>';
const PLANS = { Sightseeing: 'Walk', 'Cafés': 'Café', Dinner: 'Date', Party: 'Birthday', Work: 'Work' };
const GUESS = { Hot: { temp: 29, sky: 'sun' }, Warm: { temp: 21, sky: 'sun' }, Cool: { temp: 12, sky: 'cloud' }, Cold: { temp: 2, sky: 'cloud' } };
const dayDate = key => new Date(key + 'T12:00');
const asDay = (key, how) => dayDate(key).toLocaleDateString('en-GB', how);
const lastDay = 14;   // the longest trip, in days
const askTrip = d => ({ weather: d.weather, event: PLANS[d.plan], style: state.profile.style, tone: state.profile.tone, likes: state.likes, recent: [] });
// finds the look for one day, keeping the rest of the suitcase as it is
function planDay(trip, at, not) {
  const others = trip.days.filter((d, i) => i !== at && d.ids).map(d => itemsOf(d.ids));
  const look = tripLook(state.items, askTrip(trip.days[at]), others, not);
  Object.assign(trip.days[at], { ids: look ? idsOf(look) : [], name: look?.name || '' });
}
// everyday clothes that are not in the wardrobe, from the length of the trip and its weather; clothes only, no passport or charger
const extrasOf = days => {
  const has = sky => days.some(d => d.weather.sky === sky), temps = days.map(d => d.weather.temp);
  return [`Socks for ${days.length} ${days.length > 1 ? 'days' : 'day'}`, 'Pyjamas',
    has('rain') && 'Raincoat', (has('snow') || Math.min(...temps) < 6) && 'Warm hat and gloves', Math.max(...temps) > 22 && 'Sun hat', Math.max(...temps) > 25 && 'Swimwear'].filter(Boolean);
};

function drawTrip() {
  if (!firstReady()) {
    view.innerHTML = `<div class="day trip"><div class="in">${toWardrobe}<div class="head"><div><h1>Trip</h1><p>Your packing list, made from your own clothes</p></div></div>
      <div class="empty go"><h2>Your suitcase starts in your wardrobe</h2><p>Add a top, a bottom and shoes, and Gilas will pack for you.</p><a class="btn" href="#wardrobe">Go to my wardrobe</a></div></div></div>`;
    return;
  }
  if (!state.trip) return drawTripForm();
  const trip = state.trip, days = trip.days;
  // a piece deleted from the wardrobe leaves the suitcase too
  days.forEach((d, i) => { if (!d.ids.length || itemsOf(d.ids).length < d.ids.length) { planDay(trip, i); save(); } });
  const all = days.flatMap(d => itemsOf(d.ids)), list = [...new Set(all)].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)), extras = extrasOf(days);
  const temps = days.map(d => d.weather.temp), low = Math.min(...temps), high = Math.max(...temps), total = list.length + extras.length;
  const done = () => list.filter(i => trip.packed.includes(i.id)).length + extras.filter(x => trip.packed.includes(x)).length;
  const first = days[0].date, end = days.at(-1).date, short = { day: 'numeric', month: 'long' };
  const wet = days.some(d => d.weather.sky === 'rain') ? ', some rain' : days.some(d => d.weather.sky === 'snow') ? ', some snow' : '';
  const box = (value, inner) => `<label><input type="checkbox" value="${esc(value)}"${trip.packed.includes(value) ? ' checked' : ''}>${inner}</label>`;
  view.innerHTML = `<div class="day trip"><div class="in">${toWardrobe}
    <div class="head"><div><h1>${esc(trip.city)}</h1><p>${asDay(first, short)}${end === first ? '' : ` to ${asDay(end, short)}`}, ${low === high ? `${low}°` : `${low}° to ${high}°`}${wet}${days.some(d => d.weather.guess) ? ' (your guess)' : ''}</p></div>
      <button class="btn line" type="button" id="again">Plan another trip</button></div>
    <section class="case"><div class="head"><h2>Packing list</h2><p id="count" role="status"></p></div>
      <div class="pack">${list.map(i => { const n = all.filter(x => x === i).length; return box(i.id, `<span class="tick" aria-hidden="true"></span><img src="${esc(i.img)}" alt=""><b>${esc(i.name)}</b><small>${n > 1 ? `For ${n} days` : 'For 1 day'}</small>`); }).join('')}</div>
      <h3>Don’t forget</h3><div class="also">${extras.map(x => box(x, `<span class="tick" aria-hidden="true"></span><b>${esc(x)}</b>`)).join('')}</div></section>
    <h2 class="by">Day by day</h2>
    <div class="looks">${days.map((d, i) => `<article class="look"><div class="when"><b>${asDay(d.date, { weekday: 'long' })}</b><span>${icon(d.weather.sky)}${d.weather.temp}°</span></div>${pile(itemsOf(d.ids))}<h3>${esc(d.name)}</h3><p>${esc(d.plan)}</p><div class="row"><button class="btn line" type="button" data-other="${i}">Another look</button></div></article>`).join('')}</div>
  </div></div>`;
  const tell = () => { const n = done(); $('#count').textContent = n === total ? 'All packed. Have a great trip!' : `${n} of ${total} packed`; };
  tell();
  $$('.case input').forEach(b => b.onchange = () => { trip.packed = b.checked ? [...trip.packed, b.value] : trip.packed.filter(x => x !== b.value); save(); tell(); });
  $$('[data-other]').forEach(b => b.onclick = () => {
    const i = +b.dataset.other, y = scrollY, was = days[i].ids.join();
    planDay(trip, i, itemsOf(days[i].ids).filter(x => !['bag', 'extra'].includes(x.type)).map(x => x.id).sort().join());
    if (days[i].ids.join() === was) toast('That’s the only look your clothes make for this day.');
    save(); drawTrip(); scrollTo(0, y); $(`[data-other="${i}"]`).focus({ preventScroll: true });
  });
  $('#again').onclick = () => { state.trip = null; save(); drawTripForm(); scrollTo(0, 0); $('[name=city]').focus(); };
}

function drawTripForm() {
  view.innerHTML = `<div class="day trip"><div class="in">${toWardrobe}<div class="head"><div><h1>Trip</h1><p>Tell Gilas where you’re going, and your suitcase is sorted.</p></div></div>
    <form class="box plan" id="plan"><div class="fields where">
      <label class="f">City<input name="city" maxlength="60" autocomplete="off" placeholder="For example, Rome" required></label>
      <label class="f">First day<input name="from" type="date" min="${keyOf(0)}" value="${keyOf(1)}" required></label>
      <label class="f">Last day<input name="to" type="date" min="${keyOf(0)}" value="${keyOf(4)}" required></label></div>
      <fieldset><legend>What will you do there?</legend>${chips('plan', Object.keys(PLANS).map(p => [p, p]), ['Sightseeing', 'Cafés'], 'checkbox')}</fieldset>
      <fieldset id="guess" hidden><legend>What will the weather be like?</legend>${chips('guess', Object.keys(GUESS).map(g => [g, `${g}, ${GUESS[g].temp}°`]), '')}</fieldset>
      <p class="wrong" role="alert"></p><button class="btn">Make my packing list</button></form></div></div>`;
  const form = $('#plan'), wrong = (text, field) => { $('.wrong', form).textContent = text; field?.focus(); };
  form.noValidate = true;
  form.from.onchange = () => { if (form.to.value < form.from.value) form.to.value = form.from.value; };
  form.city.oninput = () => { $('#guess').hidden = true; $$('[name=guess]', form).forEach(r => r.checked = false); wrong(''); };
  form.onsubmit = async e => {
    e.preventDefault(); wrong('');
    const f = new FormData(form), plans = f.getAll('plan'), from = f.get('from'), to = f.get('to'), guess = GUESS[f.get('guess')];
    let city = f.get('city').trim();
    if (!city) return wrong('Write the city you’re going to.', form.city);
    if (!from || from < keyOf(0)) return wrong('Choose a first day from today on.', form.from);
    if (!to || to < from) return wrong('The last day can’t be before the first one.', form.to);
    const keys = [];
    for (const d = dayDate(from); keys.length <= lastDay; d.setDate(d.getDate() + 1)) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (key > to) break;
      keys.push(key);
    }
    if (keys.length > lastDay) return wrong(`A trip can be up to ${lastDay} days long.`, form.to);
    if (!plans.length) return wrong('Choose at least one plan.', $('[name=plan]', form));
    const go = $('.btn', form); go.disabled = true; go.textContent = 'Checking the weather…';
    const known = {}; let reached = true, place;
    try {
      place = await findPlace(city);
      if (place) {
        city = place.name;
        const d = (await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=weather_code,temperature_2m_max,wind_speed_10m_max&timezone=auto&forecast_days=16`)).daily;
        d.time.forEach((day, i) => { if (d.temperature_2m_max[i] != null) known[day] = asWeather(d.temperature_2m_max[i], d.weather_code[i], d.wind_speed_10m_max[i]); });
      }
    } catch { reached = false; }
    if (!form.isConnected) return;   // the person moved to another page meanwhile
    go.disabled = false; go.textContent = 'Make my packing list';
    if (reached && !place) return wrong(`Couldn’t find “${city}”. Check the spelling.`, form.city);
    if (!guess && keys.some(k => !known[k])) {
      $('#guess').hidden = false;
      return wrong(reached ? 'The forecast doesn’t reach all of these days yet. Choose what you expect.' : 'The forecast can’t be reached right now. Choose what you expect.', $('[name=guess]', form));
    }
    const trip = { city, packed: [], days: keys.map((date, i) => ({ date, plan: plans[i % plans.length], weather: known[date] || { ...guess, guess: true } })) };
    // the dressiest days first: their coat and shoes are the hardest to share
    const dressy = i => EVENTS[PLANS[trip.days[i].plan]].dressy;
    trip.days.map((d, i) => i).sort((a, b) => dressy(b) - dressy(a)).forEach(i => planDay(trip, i));
    state.trip = trip; save(); drawTrip(); scrollTo(0, 0); view.focus({ preventScroll: true });
  };
}

function drawSaved() {
  const list = state.saved.filter(s => itemsOf(s.ids).length > 1);
  view.innerHTML = `<div class="day"><div class="in"><div class="head"><div><h1>Saved</h1><p>${list.length ? `${list.length} ${list.length === 1 ? 'look' : 'looks'} you want to keep` : 'Looks you want to keep'}</p></div></div>
    ${list.length ? `<div class="looks" style="margin-top:28px">${list.map((s, i) => `<article class="look">${onMe(s.ids)}${heart(s.ids, s.name)}${pile(itemsOf(s.ids))}<h3>${esc(s.name)}</h3><p>Picked for: ${esc(s.event.toLowerCase())}</p><div class="row"><button class="btn" type="button" data-day="0" data-i="${i}">Wear today</button><button class="btn line" type="button" data-day="1" data-i="${i}">Wear tomorrow</button></div></article>`).join('')}</div>`
    : '<div class="empty go"><h2>No saved looks yet</h2><p>Press the heart on a look you like and it will wait for you here.</p><a class="btn" href="#today">See today’s looks</a></div>'}</div></div>`;
  $$('.heart').forEach((b, i) => b.onclick = () => { toggleSaved(list[i]); drawSaved(); ($('.heart') || view).focus(); });
  $$('[data-day]').forEach(b => b.onclick = () => { wear(list[b.dataset.i], +b.dataset.day); location.hash = +b.dataset.day ? 'tomorrow' : 'today'; });
}

function drawDay(offset) {
  const day = dayOf(offset), w = weatherOf(offset);
  if (day.picked && itemsOf(day.picked.ids).length < 2) day.picked = null;
  if (!day.picked && !looks[offset]) newLooks(offset);
  const list = looks[offset] || [], start = !day.picked && !firstReady(), name = state.user && state.profile.name.trim();
  view.innerHTML = `<div class="day"><div class="in">
    <div class="head"><div><h1>${offset ? 'Tomorrow' : name ? `Hi, ${esc(name)}` : 'Today'}</h1><p>${longDate(offset)}${offset ? '. Pick tonight, sleep longer.' : ''}</p></div>
      <button class="weather" type="button" id="weather" aria-label="Change the weather">${icon(w.sky)}<b>${w.temp}°</b><span>${w.night && w.sky === 'sun' ? 'Clear' : SKY[w.sky]}${w.wind ? ', windy' : ''}<small>${w.source === 'live' ? `${esc(state.profile.city)}, ${offset ? 'daytime high' : 'now'}` : w.source === 'mine' ? 'Set by you' : 'Sample, tap to change'}</small></span></button></div>
    ${!offset && new Date().getHours() >= 18 && !dayOf(1).picked ? '<a class="evening" href="#tomorrow"><b>It’s evening.</b> Pick tomorrow’s look now</a>' : ''}
    ${day.picked ? worn(day.picked, offset) : start ? `<div class="empty go"><h2>${offset ? 'Tomorrow’s look' : 'Your look'} starts in your wardrobe</h2><p>Add a top, a bottom and shoes, and your outfits will show up here.</p><a class="btn" href="#wardrobe">Go to my wardrobe</a></div>` : `
    <div class="events" role="group" aria-label="Where are you going?">${Object.keys(EVENTS).map(e => `<button type="button" aria-pressed="${e === day.event}">${e}</button>`).join('')}</div>
    ${list.length ? `<div class="looks">${list.map((l, i) => `<article class="look">${onMe(idsOf(l))}${heart(idsOf(l), l.name)}${pile(l.items)}<h3>${esc(l.name)}</h3><p>${esc(l.why)}</p><div class="row"><button class="btn" type="button" data-wear="${i}">${offset ? 'Wear tomorrow' : 'Wear this'}</button><button class="btn line" type="button" data-swap="${i}">Change a piece</button></div></article>`).join('')}</div>
      ${list.length < 3 ? '<p class="under">Add a few more clothes to your wardrobe and you will get more looks.</p>' : ''}
      <div class="under"><button class="btn soft" type="button" id="else">I want something else</button>${wishText(day.wish)}</div>`
    : `<div class="empty" style="color:var(--ink)"><h2>Not enough clothes yet</h2><p>A look needs at least a top and a bottom, or a dress.</p><a class="btn" href="#wardrobe">Go to my wardrobe</a></div>`}`}
  </div></div>`;

  $('#weather').onclick = () => weatherDialog(offset);
  $$('.events button').forEach(b => b.onclick = () => { day.event = b.textContent; newLooks(offset); save(); drawDay(offset); $('.events [aria-pressed=true]').focus(); });
  $$('[data-wear]').forEach(b => b.onclick = () => {
    wear(asSaved(list[b.dataset.wear], day.event), offset); drawDay(offset); scrollTo(0, 0); $('.worn h2').focus();
  });
  $$('[data-swap]').forEach(b => b.onclick = () => swapDialog(offset, +b.dataset.swap));
  $$('.looks .heart').forEach((b, i) => b.onclick = () => {
    b.setAttribute('aria-pressed', toggleSaved(asSaved(list[i], day.event)));
  });
  if ($('#else')) $('#else').onclick = () => elseDialog(offset);
  if ($('#clear')) $('#clear').onclick = () => { delete day.wish; newLooks(offset); save(); drawDay(offset); };
  // three stars is neutral; more or fewer teach Gilas what to repeat
  $$('[data-star]').forEach(b => b.onclick = () => {
    const n = +b.dataset.star;
    learn(itemsOf(day.picked.ids), n - (day.picked.stars || 3)); day.picked.stars = n;
    save(); drawDay(offset); $(`[data-star="${n}"]`).focus();
  });
  if ($('#undo')) $('#undo').onclick = () => { learn(itemsOf(day.picked.ids), 2 - (day.picked.stars || 3)); day.picked = null; save(); drawDay(offset); $('.events button').focus(); };
}
const idsOf = look => look.items.map(i => i.id);
const asSaved = (look, event) => ({ ids: idsOf(look), name: look.name, why: look.why, event });
const wishText = wish => {
  if (!wish) return '';
  const parts = [wish.style, wish.colour, wish.must && itemsOf([wish.must])[0]?.name].filter(Boolean);
  return parts.length ? `<span>You asked for: ${esc(parts.join(', ').toLowerCase())}</span><button class="btn line" type="button" id="clear">Clear</button>` : '';
};
const worn = (p, offset) => `<section class="worn"><div class="mypile">${onMe(p.ids)}${pile(itemsOf(p.ids))}</div><div><h2 tabindex="-1">${offset ? 'Tomorrow is sorted' : 'You’re wearing this today'}</h2><p>${esc(p.why)}</p>
  <ul>${itemsOf(p.ids).map(i => `<li>${esc(i.name)}<span>${TYPE_ONE[i.type]}</span></li>`).join('')}</ul>
  ${offset ? '' : `<div class="rate" role="group" aria-label="Rate this look"><b>${p.stars ? ['Not for me', 'Not quite', 'It was fine', 'Liked it', 'Loved it'][p.stars - 1] : 'How does it feel?'}</b><div>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" aria-label="${n} ${n > 1 ? 'stars' : 'star'}" aria-pressed="${n === p.stars}"${n <= p.stars ? ' class="on"' : ''}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2.3l2.95 6.2 6.8.9-4.98 4.7 1.25 6.75L12 17.55l-6.02 3.3 1.25-6.75L2.25 9.4l6.8-.9z"/></svg></button>`).join('')}</div></div>`}
  <button class="btn" type="button" id="undo">Choose another look</button></div></section>`;

// ---------- avatar ----------
// The finished pictures stay in this browser, so opening a look again doesn't use up another free picture.
const madeFor = () => `wear:${recordOf(state.user)}:`;
const madeKey = ids => madeFor() + state.profile.avatar.id + ':' + ids.join();
const forgetMade = () => store('readwrite', s => s.delete(IDBKeyRange.bound(madeFor(), madeFor() + '\uffff'))).catch(() => {});
const making = {};   // pictures on their way, by key
const PROBLEMS = {
  used_up: 'Today’s free pictures are used up. Try again tomorrow.',
  offline: 'Gilas can’t reach the server. Check your connection and try again.',
  sign_in_first: 'Sign in again to see looks on you.',
  failed: 'This picture didn’t work out. Try again.'
};
// the person's photo with a button to change it, or a button to add one; done() runs after a new photo
function avatarBox(box, done) {
  const p = state.profile, pick = (label, look) => `<label class="${look} pick">${label}<input type="file" accept="image/*" aria-label="A photo of you"></label>`;
  box.innerHTML = `${p.avatar ? `<div class="figure"><img src="${esc(p.avatar.img)}" alt="You"></div>${pick('Change the photo', 'link')}` : pick('Add my photo', 'btn')}<p class="wrong" role="status"></p>`;
  $('input', box).onclick = () => { avatar.load().catch(() => {}); };   // gets the face finder ready while a photo is being chosen
  $('input', box).onchange = async e => {
    const file = e.target.files[0], say = text => { $('.wrong', box).textContent = text; e.target.value = ''; }; if (!file) return;
    let bitmap, made; try { bitmap = await createImageBitmap(file); } catch { return say('That file couldn’t be opened. Try a JPG or PNG photo.'); }
    $('.wrong', box).textContent = 'Looking at your photo…'; await new Promise(ok => setTimeout(ok, 60));
    try { made = await avatar.photo(bitmap); } catch { return say('Gilas couldn’t read this photo right now. Try again.'); }
    if (!made) return say('No face found. Try a photo where your face is clear.');
    await forgetMade(); p.avatar = { id: Date.now().toString(36), ...made }; save();
    if (box.isConnected) done();
  };
}
function onMeDialog(ids) {
  const clothes = itemsOf(ids), me = state.profile.avatar;
  show(`<h2>${me ? 'On you' : 'See it on you'}</h2><div class="av"></div><div class="row"><button class="btn" type="button" data-close>Close</button></div>`);
  const box = $('.av', dialog);
  if (!state.user) { box.innerHTML = '<p>Create a free account, add your photo and see every look on you.</p><a class="btn" href="#register">Create an account</a>'; $('a', box).onclick = () => dialog.close(); return; }
  if (!me) return avatarBox(box, () => onMeDialog(ids));
  const key = madeKey(ids), here = () => box.isConnected && dialog.open;
  const done = img => { box.innerHTML = `<div class="figure"><img src="${esc(img)}" alt="You, wearing ${esc(clothes.map(i => i.name).join(', '))}"></div>`; };
  const start = async () => {
    box.innerHTML = `<div class="figure busy"><img src="${esc(me.img)}" alt=""><p role="status"><b>Dressing you…</b>It takes a few seconds.</p></div>`;
    const kept = await store('readonly', s => s.get(key)).catch(() => null);
    if (kept) { if (here()) done(kept); return; }
    try {
      const img = await (making[key] ??= avatar.wear(me, clothes));
      if (state.profile.avatar?.id === me.id) await store('readwrite', s => s.put(img, key)).catch(() => {});
      if (here()) done(img); else toast('Your picture is ready. Press “On me” again.');
    } catch (x) {
      if (!here()) return;
      box.innerHTML = `<p class="wrong" role="alert">${PROBLEMS[x.code] || (x.code ? PROBLEMS.failed : PROBLEMS.offline)}</p>${x.code === 'used_up' ? '' : '<button class="btn" type="button" id="again">Try again</button>'}`;
      if ($('#again')) $('#again').onclick = start;
    } finally { delete making[key]; }
  };
  start();
}
view.addEventListener('click', e => { const b = e.target.closest('[data-onme]'); if (b) onMeDialog(b.dataset.onme.split(' ')); });

// ---------- dialogs ----------
const show = html => { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; $$('[data-close]', dialog).forEach(b => b.onclick = () => dialog.close()); };
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
const chips = (name, options, chosen, type = 'radio') => `<div class="chips">${options.map(([v, label, dot]) => `<label><input type="${type}" name="${name}" value="${esc(v)}"${(Array.isArray(chosen) ? chosen.includes(v) : v === chosen) ? ' checked' : ''}><span>${dot ? `<i style="background:${dot}"></i>` : ''}${esc(label)}</span></label>`).join('')}</div>`;
const colourChips = (chosen, any) => chips('colour', [...(any ? [['', 'Any']] : []), ...Object.entries(COLOURS).map(([k, v]) => [k, k[0].toUpperCase() + k.slice(1), v])], chosen);
const onForm = run => { $('form', dialog).onsubmit = e => { e.preventDefault(); run(new FormData(e.target)); }; };

function weatherDialog(offset) {
  const w = weatherOf(offset), day = dayOf(offset);
  show(`<h2>${offset ? 'Tomorrow’s' : 'Today’s'} weather</h2><form>
    <label class="f">City<input name="city" maxlength="60" autocomplete="off" value="${esc(state.profile.city)}"></label>
    <label class="f">Temperature: <output id="deg">${w.temp}°</output><input id="temp" name="temp" type="range" min="-10" max="40" value="${w.temp}"></label>
    <fieldset><legend>Sky</legend>${chips('sky', Object.entries(SKY), w.sky)}</fieldset>
    ${chips('wind', [['1', 'Windy']], w.wind ? '1' : '', 'checkbox')}
    <div class="row end"><button class="btn line first-left" type="button" id="live">Use live weather</button><button class="btn line" type="button" data-close>Cancel</button><button class="btn">Use this weather</button></div></form>`);
  $('#temp').oninput = e => { $('#deg').textContent = e.target.value + '°'; };
  const done = () => { looks[offset] = null; save(); dialog.close(); drawDay(offset); };
  onForm(async f => {
    const city = f.get('city').trim();
    if (city !== state.profile.city) {   // a new city: use its forecast instead of the values set by hand
      state.profile.city = city; delete day.weather; dialog.close();
      await loadWeather(); looks[0] = looks[1] = null; save(); draw(); return;
    }
    day.weather = { temp: +f.get('temp'), sky: f.get('sky'), wind: !!f.get('wind'), source: 'mine' }; done();
  });
  if ($('#live')) $('#live').onclick = async () => { delete day.weather; dialog.close(); await loadWeather(); looks[offset] = null; save(); drawDay(offset); };
}

function elseDialog(offset) {
  const day = dayOf(offset), wish = day.wish || {};
  show(`<h2>What do you feel like?</h2><form>
    <fieldset><legend>Where to</legend>${chips('event', Object.keys(EVENTS).map(e => [e, e]), day.event)}</fieldset>
    <fieldset><legend>Style</legend>${chips('style', [['', 'Any'], ...STYLES.map(s => [s, s])], wish.style || '')}</fieldset>
    <fieldset><legend>A colour I want</legend>${colourChips(wish.colour || '', true)}</fieldset>
    <fieldset><legend>One thing I must wear</legend><div class="must"><label><input type="radio" name="must" value=""${wish.must ? '' : ' checked'}><span>Nothing</span></label>${state.items.map(i => `<label><input type="radio" name="must" value="${esc(i.id)}"${wish.must === i.id ? ' checked' : ''}><span><img src="${esc(i.img)}" alt="${esc(i.name)}" loading="lazy"></span></label>`).join('')}</div></fieldset>
    <div class="row end"><button class="btn line" type="button" data-close>Cancel</button><button class="btn">Show new looks</button></div></form>`);
  onForm(f => {
    day.event = f.get('event'); day.wish = { style: f.get('style'), colour: f.get('colour'), must: f.get('must') };
    newLooks(offset); save(); dialog.close(); drawDay(offset); $('.looks')?.scrollIntoView({ block: 'nearest' });
  });
}

// change single pieces of a look by hand
function swapDialog(offset, n) {
  const look = looks[offset][n], ask = askOf(offset);
  const types = ORDER.filter(t => look[t] || (['outer', 'bag', 'extra'].includes(t) && state.items.some(i => i.type === t)));
  show(`<h2>Change a piece</h2><form>${types.map(t => `<fieldset><legend>${TYPE_ONE[t]}</legend><div class="must">${['outer', 'bag', 'extra'].includes(t) ? `<label><input type="radio" name="${t}" value=""${look[t] ? '' : ' checked'}><span>None</span></label>` : ''}${state.items.filter(i => i.type === t).sort((a, b) => (b === look[t]) - (a === look[t])).map(i => `<label><input type="radio" name="${t}" value="${esc(i.id)}"${i === look[t] ? ' checked' : ''}><span><img src="${esc(i.img)}" alt="${esc(i.name)}" loading="lazy"></span></label>`).join('')}</div></fieldset>`).join('')}
    <div class="row end stick"><button class="btn line" type="button" data-close>Cancel</button><button class="btn">Update the look</button></div></form>`);
  onForm(f => {
    const pieces = {};
    types.forEach(t => { pieces[t] = state.items.find(i => i.id === f.get(t)); });
    looks[offset][n] = finish(pieces, { ...ask, must: '', n });
    dialog.close(); drawDay(offset); $(`[data-swap="${n}"]`).focus();
  });
}

// ---------- wardrobe ----------
const anything = () => ({ text: '', type: '', colour: '', warm: '', dressy: '' });
let find = anything();
const WARM = { 1: 'Light', 2: 'Medium', 3: 'Warm' }, DRESSY = { 1: 'Relaxed', 2: 'Smart', 3: 'Festive' };
const capital = s => s[0].toUpperCase() + s.slice(1);
// every word has to be somewhere in the name, colour or type
const matches = i => (!find.type || i.type === find.type) && (!find.colour || i.colour === find.colour) && (!find.warm || i.warm === +find.warm) && (!find.dressy || i.dressy === +find.dressy)
  && find.text.toLowerCase().split(/\s+/).every(w => `${i.name} ${i.colour} ${TYPES[i.type]} ${TYPE_ONE[i.type]}`.toLowerCase().includes(w));
const isSample = item => SAMPLE.some(i => i.id === item.id);
// swaps the sample clothes for another set and leaves your own clothes alone
const setSamples = wear => { state.wear = wear; state.answered.wear = true; state.items = [...state.items.filter(i => !isSample(i)), ...samplesFor(wear)]; changed(); };
// the first look needs a top, a bottom and shoes; a dress stands for the first two
const FIRST = [['top', 'Add a top', 'images/items/stripes.webp'], ['bottom', 'Add a bottom', 'images/items/jeans.webp'], ['shoes', 'Add shoes', 'images/items/loafers.webp']];
const BIN = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10 11v5M14 11v5"/></svg>';
const firstPieces = () => {
  const left = FIRST.filter(([type]) => !ownPiece(type)).length;
  if (!left) return '';
  return `<section class="first"><h2>${left === 3 ? 'Let’s fill your wardrobe' : left === 1 ? 'One more piece to go' : 'Two more pieces to go'}</h2><p>A top, a bottom and shoes make your first look.</p>
    <div class="slots">${FIRST.map(([type, label, img]) => { const own = ownPiece(type); return own ? `<div class="slot"><img src="${esc(own.img)}" alt=""><b><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>${esc(own.name)}</b></div>`
      : `<button class="slot open" type="button" data-first="${type}"><img src="${img}" alt=""><b><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${label}</b></button>`; }).join('')}</div></section>`;
};
function drawWardrobe() {
  // types: only what is in the wardrobe; an empty one shows every type. The colour, warmth and style lists are always whole.
  const inUse = (all, key) => { const used = Object.keys(all).filter(k => state.items.some(i => i[key] === k)); return used.length ? used : Object.keys(all); };
  const types = inUse(TYPES, 'type');
  if (!types.includes(find.type)) find.type = '';
  const samples = state.items.some(isSample);
  const choose = (name, any, options) => `<select name="${name}" aria-label="${any}"><option value="">${any}</option>${options.map(([v, label]) => `<option value="${v}"${v === find[name] ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
  const kindButton = (type, label, list) => `<button type="button" data-kind="${type}" aria-pressed="${type === find.type}">${type ? `<img src="${esc(list[0].img)}" alt="">` : ''}<span>${label}</span><small>${list.length}</small></button>`;
  view.innerHTML = `<div class="pale ward"><div class="in">
    <div class="head"><div><h1>${state.user && state.profile.name.trim() ? `${esc(state.profile.name.trim())}’s wardrobe` : 'Wardrobe'}</h1><p id="many" role="status"></p></div><div class="row acts"><a class="btn line" href="#trip">${CASE}Pack for a trip</a><button class="plus" type="button" id="add" aria-label="Add clothes" title="Add clothes"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div></div>
    <form class="find" role="search"><label><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/></svg><input name="text" type="search" aria-label="Search your clothes" placeholder="Search your clothes" autocomplete="off" value="${esc(find.text)}"></label>
      <div>${choose('colour', 'Colour', Object.keys(COLOURS).map(c => [c, capital(c)]))}${choose('warm', 'Warmth', Object.entries(WARM))}${choose('dressy', 'Style', Object.entries(DRESSY))}</div></form>
    ${firstPieces()}
    ${state.items.length ? `<div class="shop"><div class="kinds" role="group" aria-label="Type">${kindButton('', 'All clothes', state.items)}${types.map(t => kindButton(t, TYPES[t], state.items.filter(i => i.type === t))).join('')}</div><div id="found"></div></div>` : '<div id="found"></div>'}
    ${samples ? `<fieldset class="swap"><legend>Sample clothes</legend>${chips('wear', Object.entries(WEARS), state.wear)}<p class="note">This changes only the samples. Clothes you added stay.</p></fieldset>` : ''}
    ${state.user ? '' : '<div class="row foot"><p class="note">Your clothes and choices are saved in this browser. <a href="#register">Create an account</a> to see them on your phone and computer.</p></div>'}
  </div></div>`;
  $('#add').onclick = () => itemDialog();
  $$('[data-first]').forEach(b => b.onclick = () => itemDialog(null, b.dataset.first));
  const fill = () => {
    const list = state.items.filter(matches), all = state.items.length;
    $('#many').textContent = `${list.length === all ? all : `${list.length} of ${all}`} ${all === 1 ? 'item' : 'items'}`;
    $$('.find select').forEach(s => s.classList.toggle('on', !!s.value));
    $('#found').innerHTML = !all ? '' : list.length ? `<div class="grid">${list.map(i => `<div class="piece"><button class="item" type="button" data-id="${esc(i.id)}"><img src="${esc(i.img)}" alt="" loading="lazy">${esc(i.name)}<small>${capital(i.colour)}</small></button><button class="bin" type="button" data-bin="${esc(i.id)}" aria-label="Remove ${esc(i.name)}" title="Remove">${BIN}</button></div>`).join('')}</div>`
      : '<div class="empty go"><h2>Nothing matches</h2><p>Try another word or fewer filters.</p><button class="btn" type="button" id="reset">Show all clothes</button></div>';
    $$('.item').forEach(b => b.onclick = () => itemDialog(state.items.find(i => i.id === b.dataset.id)));
    $$('[data-bin]').forEach(b => b.onclick = () => removeItem(state.items.find(i => i.id === b.dataset.bin)));
    $$('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === find.type));
    if ($('#reset')) $('#reset').onclick = () => { find = anything(); drawWardrobe(); $('.find input').focus(); };
  };
  fill();
  $$('[data-kind]').forEach(b => b.onclick = () => { find.type = b.dataset.kind; fill(); });
  $('.find').onsubmit = e => e.preventDefault();
  $('.find').oninput = e => { find[e.target.name] = e.target.value.trim(); fill(); };
  $$('.swap input').forEach(r => r.onchange = () => { setSamples(r.value); drawWardrobe(); $('.swap input:checked').focus(); });
}
const changed = () => { looks[0] = looks[1] = null; save(); };

// takes a piece out of the wardrobe at once; "Undo" in the message puts it back
function removeItem(item) {
  const at = state.items.indexOf(item), owner = state;
  state.items = state.items.filter(i => i !== item); changed(); draw();
  toast(`${item.name} removed`, () => { if (state !== owner) return; state.items.splice(at, 0, item); changed(); draw(); });
}
function itemDialog(item, type = 'top') {
  let photo = null, mask = null;
  show(`<h2>${item ? 'Edit item' : 'Add clothes'}</h2><form>
    ${item ? `<div class="shot"><div class="pic"><img src="${esc(item.img)}" alt=""></div><div>${fieldName(item)}</div></div>`
    : `<label class="drop" id="drop"><input type="file" id="file" accept="image/*"><b>Choose a photo</b><span class="note">One piece per photo. Gilas removes the background and fills in the rest.</span></label>
       <div class="shot" id="shot" hidden><div class="pic"><canvas id="cut"></canvas></div><div class="fields" style="grid-template-columns:1fr">${fieldName({ name: '' })}<p class="note" id="msg"></p></div></div>`}
    <fieldset><legend>Type</legend>${chips('type', Object.entries(TYPE_ONE), item?.type || type)}</fieldset>
    <fieldset><legend>Colour</legend>${colourChips(item?.colour || 'white')}</fieldset>
    <div class="fields"><fieldset><legend>How warm</legend>${chips('warm', Object.entries(WARM), String(item?.warm || 2))}</fieldset>
    <fieldset><legend>How dressy</legend>${chips('dressy', Object.entries(DRESSY), String(item?.dressy || 1))}</fieldset></div>
    <div class="row end">${item ? `<button class="btn line first-left" type="button" id="del">${BIN}Delete</button>` : ''}<button class="btn line" type="button" data-close>Cancel</button><button class="btn" id="keep"${item ? '' : ' disabled'}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>${item ? 'Save' : 'Add to wardrobe'}</button></div></form>`);

  if (!item) {
    cutter.load().then(cutter.loadEye).catch(() => {});   // gets the models ready while a photo is being chosen
    const byHand = new Set(), form = $('form', dialog), chosen = name => $(`[name=${name}]:checked`, form)?.value;
    let kind = '';
    // fills in what the photo shows, but never over something the person has already chosen
    const fillIn = (name, value) => { const r = !byHand.has(name) && $(`[name=${name}][value="${value}"]`, form); if (r) r.checked = true; };
    const nameIt = () => { if (!byHand.has('name')) $('#name').value = `${capital(chosen('colour'))} ${kind || lower(TYPE_ONE[chosen('type')])}`; };
    form.addEventListener('input', e => {
      byHand.add(e.target.name);
      if (e.target.name === 'name' && !e.target.value.trim()) byHand.delete('name');
      if (e.target.name === 'type') kind = '';
      if (['type', 'colour'].includes(e.target.name) && photo) nameIt();
    });
    const redo = cutout => {
      const r = makeSticker(photo, cutout, mask), c = $('#cut');
      c.width = r.canvas.width; c.height = r.canvas.height; c.getContext('2d').drawImage(r.canvas, 0, 0);
      $('#msg').textContent = r.failed ? 'The background couldn’t be separated, so the whole photo is kept. Try a plainer background.' : '';
      return r;
    };
    const take = async file => {
      if (!file) return;
      try { photo = await createImageBitmap(file); } catch { toast('That file couldn’t be opened. Try a JPG or PNG photo.'); return; }
      const shown = photo;
      $('#drop').hidden = true; $('#drop').style.display = 'none'; $('#shot').hidden = false;
      redo(false); $('#msg').textContent = 'Removing the background…';
      await new Promise(done => setTimeout(done, 60));   // lets the photo appear before the work starts
      const found = await cutter.mask(shown).catch(() => null);
      if (!form.isConnected || photo !== shown) return;   // closed meanwhile
      mask = found;
      const r = redo(true);
      fillIn('colour', r.colour);
      if (!r.failed) {
        $('#msg').textContent = 'Looking at your clothes…';
        await new Promise(done => setTimeout(done, 60));
        const it = await Promise.race([cutter.recognise(r.canvas).catch(() => null), new Promise(done => setTimeout(done, 12000))]);
        if (!form.isConnected || photo !== shown) return;
        if (it) {
          if (!byHand.has('type')) kind = it.name;
          for (const k of ['type', 'warm', 'dressy']) fillIn(k, it[k]);
        }
        $('#msg').textContent = !it ? '' : it.sure > .6 ? 'Filled in from your photo. Check it and change what’s wrong.' : 'Gilas isn’t sure about this one. Please check the type.';
      }
      nameIt(); $('#keep').disabled = false; $('#keep').focus({ preventScroll: true });
    };
    $('#file').onchange = e => take(e.target.files[0]);
    const drop = $('#drop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); take(e.dataTransfer.files[0]); };
  }
  if ($('#del')) $('#del').onclick = () => { dialog.close(); removeItem(item); };
  onForm(f => {
    const wasReady = firstReady(), type = f.get('type'), colour = f.get('colour');
    const data = { type, colour, warm: +f.get('warm'), dressy: +f.get('dressy'), name: f.get('name').trim() || `${colour[0].toUpperCase() + colour.slice(1)} ${TYPE_ONE[type].toLowerCase()}` };
    if (item) Object.assign(item, data);
    else state.items.unshift({ id: 'own' + Date.now().toString(36), ...data, img: $('#cut').toDataURL('image/webp', .86) });
    changed(); dialog.close(); if (!item) find = anything(); draw(); toast(item ? 'Saved' : !wasReady && firstReady() ? 'Your first look is ready in Today' : `${data.name} added`);
  });
}
const fieldName = i => `<label class="f">Name<input id="name" name="name" maxlength="40" autocomplete="off" placeholder="For example, blue jeans" value="${esc(i.name)}"></label>`;

// Turns a photo into a sticker: clears the background from the edges inwards, crops, adds a white edge.
// the everyday name of a colour, from its hue, strength and brightness
function colourName(r, g, b) {
  const high = Math.max(r, g, b), low = Math.min(r, g, b), range = high - low, v = high / 255, s = high ? range / high : 0;
  const h = !range ? 0 : 60 * (high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4);
  if (v < .19 || (v < .3 && s < .3)) return 'black';
  if (s < .1 || (s < .16 && h > 60)) return v > .8 ? 'white' : 'grey';
  if (h < 14 || h >= 340) return s < .5 && v > .6 ? 'pink' : h > 6 && h < 14 && v < .5 && s < .62 ? 'brown' : 'red';
  if (h < 70) return v < .5 ? (h > 52 ? 'green' : 'brown') : s < .5 ? (v > .9 && s < .16 ? 'white' : 'beige') : h < 26 ? (v > .75 ? 'orange' : 'brown') : v < .68 && h < 40 ? 'brown' : s < .62 ? 'gold' : 'yellow';
  if (h < 170) return 'green';
  if (h < 255) return v < .42 ? 'navy' : 'blue';
  return h < 300 ? 'purple' : 'pink';
}

const LEVEL = 42;   // where the line between clothes and background lies
function makeSticker(photo, cutout, mask) {
  const k = Math.min(1, 420 / Math.max(photo.width, photo.height)), W = Math.round(photo.width * k), H = Math.round(photo.height * k);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(photo, 0, 0, W, H);
  const im = g.getImageData(0, 0, W, H), d = im.data, clear = new Uint8Array(W * H);
  let failed = false;
  if (cutout && mask) {
    const m = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(mask, 0, 0, W, H);
    const a = m.getImageData(0, 0, W, H).data, part = new Int32Array(W * H), sizes = [0];
    for (let p = 0; p < W * H; p++) { d[p * 4 + 3] = Math.min(d[p * 4 + 3], Math.max(0, Math.min(255, (a[p * 4 + 3] - LEVEL * 2.2) * 3 + 128))); clear[p] = d[p * 4 + 3] < 24 ? 1 : 0; }
    // small loose bits, such as a hook on the wall, go away with the background
    for (let s = 0; s < W * H; s++) if (!clear[s] && !part[s]) {
      const id = sizes.length, queue = [s]; part[s] = id; sizes.push(0);
      while (queue.length) { const p = queue.pop(), x = p % W; sizes[id]++; for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p < W * (H - 1) ? p + W : -1]) if (q >= 0 && !clear[q] && !part[q]) { part[q] = id; queue.push(q); } }
    }
    const biggest = Math.max(...sizes);
    for (let p = 0; p < W * H; p++) if (!clear[p] && sizes[part[p]] < biggest * .12) clear[p] = 1;
    if (biggest < W * H * .02) { failed = true; clear.fill(0); for (let p = 0; p < W * H; p++) d[p * 4 + 3] = 255; }
  }
  // without the model, or when it found almost nothing: clear the photo's edge colour from the edges inwards
  if (cutout && (!mask || failed)) {
    failed = false;
    const queue = [], push = (p, r, gr, b) => {
      if (clear[p]) return;
      const i = p * 4;
      if (d[i + 3] < 20 || Math.hypot(d[i] - r, d[i + 1] - gr, d[i + 2] - b) < LEVEL) { clear[p] = 1; queue.push(p); }
    };
    // background colour: the middle value of the photo's border
    const edge = []; for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
    const mid = o => edge.map(p => d[p * 4 + o]).sort((a, b) => a - b)[edge.length >> 1], bg = [mid(0), mid(1), mid(2)];
    edge.forEach(p => push(p, ...bg));
    while (queue.length) {
      const p = queue.pop(), x = p % W;
      if (x) push(p - 1, ...bg); if (x < W - 1) push(p + 1, ...bg); if (p >= W) push(p - W, ...bg); if (p < W * (H - 1)) push(p + W, ...bg);
    }
    const gone = clear.reduce((a, b) => a + b, 0) / clear.length;
    if (gone < .04 || gone > .97) { failed = true; clear.fill(0); }
  }
  const count = {};
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let p = 0; p < W * H; p++) {
    if (clear[p]) { d[p * 4 + 3] = 0; continue; }
    const x = p % W, y = p / W | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (p % 7 === 0 && d[p * 4 + 3] > 200) { const name = colourName(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]); count[name] = (count[name] || 0) + 1; }
  }
  g.putImageData(im, 0, 0);
  const pad = 9, w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = Object.assign(document.createElement('canvas'), { width: w + pad * 2, height: h + pad * 2 }), o = out.getContext('2d');
  for (let a = 0; a < 24; a++) o.drawImage(c, x0, y0, w, h, pad + Math.cos(a * Math.PI / 12) * 6, pad + Math.sin(a * Math.PI / 12) * 6, w, h);
  o.globalCompositeOperation = 'source-in'; o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
  o.globalCompositeOperation = 'source-over'; o.drawImage(c, x0, y0, w, h, pad, pad, w, h);
  return { canvas: out, failed, colour: Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || 'white' };
}

// ---------- profile ----------
// what is still open in the profile: label, whether it is done, and the field to jump to
const openTasks = () => {
  const p = state.profile, a = state.answered;
  return [['Your gender', p.gender, '#p-gender'], ['Your birthday', p.birthday, '#p-birthday'], ['What you wear', a.wear, '[name=wear]'], ['Your style', a.style, '[name=style]'], ['Your colours', a.tone, '[name=tone]'],
    ['Your size', p.size, '#p-size'], ['Your height', p.height, '#p-height'], ['Your photo', p.photo, '#photo'], ['Your avatar', p.avatar, '.mine input'],
    ['Your own clothes', state.items.some(i => !isSample(i)), '']];
};
const tasks = () => {
  const all = openTasks(), done = all.filter(t => t[1]).length;
  if (done === all.length) return '';
  return `<section class="box todo"><div><h2>Complete your profile</h2><p>The more Gilas knows, the better your looks fit.</p></div>
    <div class="bar"><b>${done} of ${all.length} done</b><progress max="${all.length}" value="${done}" aria-label="Profile progress"></progress></div>
    <ul>${all.map(([label, ok], i) => `<li>${ok ? `<span class="ok"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>${label}</span>` : `<button type="button" data-task="${i}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${label}</button>`}</li>`).join('')}</ul></section>`;
};
const drawTasks = () => {
  $('#tasks').innerHTML = tasks();
  $$('[data-task]').forEach(b => b.onclick = () => {
    const field = openTasks()[b.dataset.task][2];
    if (!field) { location.hash = 'wardrobe'; setTimeout(() => itemDialog(), 60); return; }
    const el = $(field); el.focus({ preventScroll: true }); (el.closest('fieldset,.f,.who,.mine') || el).scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
};
// one photo is enough: the avatar's photo is the profile picture too, until the person adds another or removes it
let borrowing = false;
async function photoFromAvatar(p) {
  if (borrowing || !p.avatar || p.photo || p.noPhoto) return;
  borrowing = true;
  try {
    const from = p.avatar, im = new Image(); im.src = from.img; await im.decode();
    const img = await avatar.badge(await createImageBitmap(im));
    if (!img || p !== state.profile || p.avatar !== from || p.photo || p.noPhoto) return;
    p.photo = img; save();
    if ($('.who') && !document.activeElement?.closest('#me')) drawProfile();
  } catch {} finally { borrowing = false; }
}
function drawProfile() {
  const p = state.profile;
  view.innerHTML = `<div class="pale"><div class="in">
    <div class="who">${p.photo ? `<img class="me" src="${esc(p.photo)}" alt="You">` : `<span class="me" aria-hidden="true">${esc((p.name.trim()[0] || 'G').toUpperCase())}</span>`}
      <div><h1>${esc(p.name.trim() || 'My profile')}</h1><p>${esc(state.user.email)}</p>
      <div class="row">${p.photo ? '<button class="link" type="button" id="nophoto">Remove photo</button>' : '<label class="link pick">Add a photo<input type="file" id="photo" accept="image/*"></label>'}<button class="link" type="button" id="newpass">Change password</button><button class="link" type="button" id="logout">Sign out</button></div></div></div>
    <div id="tasks"></div>
    <section class="box mine"><div><h2>My avatar</h2><p>${p.avatar ? 'Press “On me” on any look to see it on you.' : 'Add your photo and see your looks on you.'}</p>${p.avatar ? '<button class="link" type="button" id="noavatar">Remove my avatar</button>' : ''}</div><div class="av"></div></section>
    <form class="cards" id="me">
      <section class="box"><h2>About me</h2><div class="fields">
        <label class="f">First name<input id="p-name" name="name" autocomplete="given-name" maxlength="30" value="${esc(p.name)}"></label>
        <label class="f">Gender<select id="p-gender" name="gender"><option value="">Choose</option>${GENDERS.map(g => `<option${g === p.gender ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
        <label class="f">Birthday<input id="p-birthday" name="birthday" type="date" min="1920-01-01" max="${keyOf(0)}" value="${esc(p.birthday)}"></label>
        <label class="f">City<input id="p-city" name="city" maxlength="60" value="${esc(p.city)}"></label>
        <label class="f">Height, cm<input id="p-height" name="height" type="number" inputmode="numeric" min="100" max="230" placeholder="170" value="${esc(p.height)}"></label>
        <label class="f">Size<select id="p-size" name="size">${sizes(p.size)}</select></label></div></section>
      <section class="box"><h2>My style</h2>
        ${prefs.wear()}${prefs.style()}${prefs.tone()}</section>
    </form>
    <div class="row foot"><button class="link" type="button" id="wipe">Delete my account</button></div></div></div>`;
  $('#me').onsubmit = e => e.preventDefault();
  $('#me').onchange = async e => {
    if (e.target.type === 'file') return;
    const { name } = e.target;
    let { value } = e.target;
    if (name === 'style') {   // several styles, or "a bit of everything" on its own
      const boxes = $$('#me [name=style]'), all = boxes.find(b => !b.value), rest = boxes.filter(b => b.value);
      if (e.target === all) rest.forEach(b => b.checked = false);
      value = rest.filter(b => b.checked).map(b => b.value).join(','); all.checked = !value;
    }
    if (name === 'wear') { if (state.items.some(isSample)) setSamples(value); else { state.wear = value; state.answered.wear = true; } } else p[name] = value;
    if (name === 'style' || name === 'tone') state.answered[name] = true;
    if (e.target.name === 'name') $('.who h1').textContent = p.name.trim() || 'My profile'; looks[0] = looks[1] = null; save(); toast('Saved'); drawTasks();
    if (e.target.name === 'city') { await loadWeather(); save(); looks[0] = looks[1] = null; }
  };
  if ($('#photo')) $('#photo').onchange = async e => {
    try {
      const b = await createImageBitmap(e.target.files[0]);
      toast('Looking at your photo…'); await new Promise(ok => setTimeout(ok, 60));
      const alone = await avatar.badge(b).catch(() => null);   // only the person; the whole photo when there is no face in it
      if (alone) { p.photo = alone; save(); toast('Your photo is ready'); if ($('#photo')) drawProfile(); return; }
      const s = Math.min(b.width, b.height), c = Object.assign(document.createElement('canvas'), { width: 360, height: 360 });
      c.getContext('2d').drawImage(b, (b.width - s) / 2, (b.height - s) / 4, s, s, 0, 0, 360, 360); p.photo = c.toDataURL('image/jpeg', .85); save(); drawProfile();
    } catch { toast('That file couldn’t be opened. Try a JPG or PNG photo.'); }
  };
  avatarBox($('.mine .av'), () => { drawProfile(); toast('Your photo is ready. Press “On me” on a look.'); });
  if ($('#noavatar')) $('#noavatar').onclick = () => { forgetMade(); p.avatar = null; save(); drawProfile(); };
  if ($('#nophoto')) $('#nophoto').onclick = () => { p.photo = ''; p.noPhoto = true; save(); drawProfile(); };
  photoFromAvatar(p);
  $('#logout').onclick = async () => { 
    if (!await sync()) return toast('No connection. Try again, so your last changes are not lost.');
    await signOut(); toast('Signed out. Your wardrobe is waiting for you.');
  };
  $('#newpass').onclick = () => passwordDialog();
  $('#wipe').onclick = () => wipeDialog();
  drawTasks();
}
// asks for the current password first, so nobody else can change it on an open computer
function passwordDialog() {
  const field = (id, label, kind, note = '') => `<div class="f"><label for="${id}">${label}</label><div class="pass"><input id="${id}" type="password" autocomplete="${kind}" maxlength="72"><button type="button" aria-pressed="false" aria-label="Show the ${label.toLowerCase()}">Show</button></div>${note}</div>`;
  show(`<h2>Change password</h2><form novalidate>${field('pass-old', 'Current password', 'current-password')}${field('pass-new', 'New password', 'new-password', '<span class="note">At least 8 characters</span>')}
    <p class="wrong" role="alert"></p>
    <div class="row end"><button class="btn line" type="button" data-close>Cancel</button><button class="btn"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>Save</button></div></form>`);
  const form = $('form', dialog), was = $('#pass-old'), next = $('#pass-new'), button = $('.btn:not(.line)', form);
  const wrong = (text, el) => { $('.wrong', form).textContent = text; el?.focus(); };
  $$('.pass button', form).forEach(b => b.onclick = () => {
    const input = b.previousElementSibling, on = input.type === 'password';
    input.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', on);
  });
  form.onsubmit = async e => {
    e.preventDefault();
    if (button.disabled) return;
    if (!was.value) return wrong('Write your current password.', was);
    if (next.value.length < 8) return wrong('The new password needs at least 8 characters.', next);
    if (next.value === was.value) return wrong('This is your old password. Choose a new one.', next);
    wrong(''); button.disabled = true;
    try {
      await cloud.logIn(state.user.email, was.value);
      await cloud.setPassword(next.value);
      if (form.isConnected) dialog.close();
      toast('Your new password is saved');
    } catch (x) {
      button.disabled = false;
      if (x.code === 'invalid_credentials') wrong('The current password is not right. Try again.', was);
      else wrong(problem(x)[0], next);
    }
  };
}
function wipeDialog() {
  show(`<h2>Delete your account?</h2><p style="margin-bottom:22px">The wardrobe, photos, profile and choices of this account will be deleted. This can’t be undone.</p><div class="row"><button class="btn" type="button" id="yes">Delete the account</button><button class="btn line" type="button" data-close>Keep it</button></div>`);
  $('#yes').onclick = async e => {
    e.target.disabled = true; clearTimeout(syncTimer);
    try { await syncing; await cloud.deleteAccount(); } catch { e.target.disabled = false; return toast('No connection. Your account was not deleted, try again.'); }
    dialog.close(); await signOut('wardrobe'); toast('Your account is deleted');
  };
}

// ---------- sign in and create an account ----------
// An account is optional: without one the app works as a visitor, and a new account takes over the visitor's wardrobe.
let last = '', recovering = /type=recovery/.test(location.hash);   // last email used here; true after opening a reset link
const visitor = async () => {
  const old = await store('readonly', s => s.get('state')).catch(() => null);
  return old ? upgrade(old) : { ...blank(), items: samplesFor('both') };
};
// accounts made before there was a server lived in this browser; the right password moves them to the server
async function oldAccount(email, password) {
  const r = await store('readonly', s => s.get('user:' + email)).catch(() => null);
  if (!r?.user?.hash) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(r.user.salt), iterations: 210000 }, key, 256);
  return [...new Uint8Array(bits)].join() === r.user.hash ? r : null;
}
// an account holds only your own clothes: samples, and the looks made from them, stay with visitors
const ofUser = (record, user) => {
  const s = upgrade(record), own = look => !look.ids.some(id => isSample({ id }));
  for (const d of Object.values(s.days)) if (d.picked && !own(d.picked)) d.picked = null;
  return { ...s, items: s.items.filter(i => !isSample(i)), saved: s.saved.filter(own), trip: s.trip?.days.every(own) ? s.trip : null, user: { id: user.id, email: user.email } };
};
async function signIn(user, name, old) {
  const saved = await cloud.pull(), record = saved || structuredClone(old || state);
  if (!saved) { record.profile = { ...blank().profile, ...record.profile, name: name || user.name || record.profile.name }; delete record.account; delete record.asked; }
  state = ofUser(record, user); last = user.email;
  looks[0] = looks[1] = null; step = 0;
  await save(); await sync();
  await store('readwrite', s => { if (!saved) s.delete(old ? 'user:' + user.email : 'state'); return s.put(last, 'last'); }).catch(() => {});
  if (location.hash === '#wardrobe') draw(); else location.hash = 'wardrobe';
  await loadWeather(); keep(state);
  if (state.started && location.hash === '#today' && !dialog.open) draw();
}
async function signOut(to = 'login') {
  const user = state.user;
  if (user) { await forgetMade(); await cloud.logOut().catch(() => {}); await store('readwrite', s => s.delete(recordOf(user))).catch(() => {}); }
  state = await visitor(); looks[0] = looks[1] = null;
  if (location.hash === '#' + to) draw(); else location.hash = to;
}
const PROBLEM = {
  user_already_exists: ['This email already has an account. Sign in instead.', 'email'],
  invalid_credentials: ['The email or the password doesn’t match. Try again.', 'password'],
  weak_password: ['That password is too easy to guess. Try a longer one.', 'password'],
  same_password: ['This is your old password. Choose a new one.', 'password'],
  email_address_invalid: ['This email address doesn’t work. Check it once more.', 'email'],
  email_address_not_authorized: ['Gilas can’t send emails to this address yet.', 'email'],
  over_email_send_rate_limit: ['Too many emails for now. Try again in an hour.'],
  over_request_rate_limit: ['Too many tries. Wait a few minutes and try again.']
};
const problem = e => PROBLEM[e?.code] || ['Gilas can’t reach the server. Check your connection and try again.'];
function drawAuth(mode) {
  const fresh = mode === 'register', renew = mode === 'password', lost = mode === 'forgot', guest = state.saved.length || state.items.some(i => !isSample(i));
  view.innerHTML = `<div class="in hello auth"><form novalidate>
    ${renew || lost ? '' : `<div class="modes" role="navigation" aria-label="Account"><a href="#login"${fresh ? '' : ' aria-current="page"'}>Sign in</a><a href="#register"${fresh ? ' aria-current="page"' : ''}>Sign up</a></div>`}
    <h1>${fresh ? 'Create your account' : renew ? 'Choose a new password' : lost ? 'Forgot your password?' : 'Welcome back'}</h1>
    <p>${fresh ? (guest ? 'Your wardrobe is ready. Create an account to keep it.' : 'Your wardrobe and looks in one place.') : renew ? 'Then you go straight back to your wardrobe.' : lost ? 'Write your email and we’ll send you a link to choose a new one.' : 'Sign in to see today’s looks.'}</p>
    ${fresh ? `<label class="f">First name<input name="name" autocomplete="given-name" maxlength="30" required></label>` : ''}
    ${renew ? '' : `<label class="f">Email<input name="email" type="email" autocomplete="${fresh ? 'email' : 'username'}" maxlength="80" required placeholder="you@example.com" value="${esc(fresh ? state.account : last)}"></label>`}
    ${lost ? '' : `<div class="f"><label for="pass">Password</label><div class="pass"><input id="pass" name="password" type="password" autocomplete="${fresh || renew ? 'new-password' : 'current-password'}" maxlength="72" required${fresh || renew ? ' aria-describedby="hint"' : ''}><button type="button" id="eye" aria-pressed="false">Show</button></div>${fresh || renew ? '<span class="note" id="hint">At least 8 characters</span>' : '<a class="note" id="forgot" href="#forgot">Forgot password?</a>'}</div>`}
    <p class="wrong" role="alert"></p>
    <button class="btn">${fresh ? 'Create account' : renew ? 'Save the password' : lost ? 'Send me the link' : 'Sign in'}</button>
    ${renew ? '' : lost ? '<a class="link" href="#login">Back to sign in</a>' : `<a class="link" href="#wardrobe">Continue without an account</a>`}${DUO}</form></div>`;
  const form = $('.auth form'), button = $('.auth .btn'), wrong = (text, field) => { button.disabled = false; $('.wrong').textContent = text; if (field) form.elements[field]?.focus(); };
  const emailOf = () => form.elements.email.checkValidity() && form.elements.email.value.trim().toLowerCase();
  if (!lost) $('#eye').onclick = e => { const on = $('#pass').type === 'password'; $('#pass').type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; closeEyes(); e.target.setAttribute('aria-pressed', on); };
  form.onsubmit = async e => {
    e.preventDefault();
    if (lost) {
      if (!emailOf()) return wrong('Write your email, for example you@example.com.', 'email');
      last = emailOf(); button.disabled = true;
      try { await cloud.sendReset(last); wrong('If this email has an account, a link to choose a new password is on its way.'); } catch (x) { wrong(...problem(x)); }
      return;
    }
    const password = $('#pass').value, name = form.elements.name?.value?.trim(), email = renew || emailOf();
    if (fresh && !name) return wrong('Write your first name.', 'name');
    if (!email) return wrong('Write your email, for example you@example.com.', 'email');
    if (!password) return wrong('Write your password.', 'password');
    if ((fresh || renew) && password.length < 8) return wrong('The password needs at least 8 characters.', 'password');
    wrong(''); button.disabled = true;
    try {
      if (renew) { await cloud.setPassword(password); recovering = false; toast('Your new password is saved'); if (location.hash === '#wardrobe') draw(); else location.hash = 'wardrobe'; return; }
      const old = await oldAccount(email, password).catch(() => null);
      if (fresh) return await signIn(await cloud.signUp(email, password, name), name, old);
      let user;
      try { user = await cloud.logIn(email, password); }
      catch (x) { if (!old || x.code !== 'invalid_credentials') throw x; user = await cloud.signUp(email, password, old.profile.name); }
      await signIn(user, old?.profile.name, old);
    } catch (x) { wrong(...problem(x)); }
  };
}

// ---------- first visit ----------
const GENDERS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say'];
let step = 0;
const prefs = {
  wear: () => `<fieldset><legend>What do you wear?</legend>${chips('wear', Object.entries(WEARS), state.answered.wear ? state.wear : null)}</fieldset>`,
  style: () => `<fieldset><legend>I like it (choose one or more)</legend>${chips('style', [...STYLES.map(s => [s, s]), ['', 'A bit of everything']], state.answered.style ? state.profile.style.split(',') : null, 'checkbox')}</fieldset>`,
  tone: () => `<fieldset><legend>Colours that suit my skin</legend>${chips('tone', Object.entries(TONES), state.answered.tone ? state.profile.tone : null)}<p class="note">Gold jewellery usually suits warm skin, silver suits cool skin.</p></fieldset>`
};
const sizes = size => ['', 'XS', 'S', 'M', 'L', 'XL', 'XXL'].map(s => `<option value="${s}"${s === size ? ' selected' : ''}>${s || 'Choose'}</option>`).join('');
// one question at a time: a tap on an answer saves it and opens the next question
const ASK = [
  { q: () => 'What’s your gender?', why: 'It never limits what you can wear.', is: () => state.profile.gender, set: v => state.profile.gender = v, options: GENDERS.map(g => [g, g]) },
  { q: () => 'When’s your birthday?', why: 'Gilas will have a birthday look ready for the day.', field: () => `<input name="answer" type="date" aria-label="Your birthday" min="1920-01-01" max="${keyOf(0)}" value="${esc(state.profile.birthday)}">`, bad: 'Choose your day, month and year.', set: v => { state.profile.birthday = v; for (const o of [0, 1]) if (isBirthday(o) && !dayOf(o).picked) dayOf(o).event = 'Birthday'; } },
  { q: () => 'What do you like to wear?', why: 'You can mix both and change it any time.', is: () => state.answered.wear && state.wear, set: v => { state.wear = v; state.answered.wear = true; }, options: [['women', 'Womenswear'], ['men', 'Menswear'], ['both', 'Everything']] },
  { q: () => 'What’s your style?', why: 'Choose as many as you like.', many: true, is: () => state.answered.style ? state.profile.style.split(',') : [], set: v => { state.profile.style = v; state.answered.style = true; }, options: [...STYLES.map(x => [x, x]), ['', 'A bit of everything']] },
  { q: () => 'Which jewellery suits you best?', why: 'It shows which colours go with your skin.', is: () => state.answered.tone && state.profile.tone, set: v => { state.profile.tone = v; state.answered.tone = true; }, options: [['warm', 'Gold', '#e7b25a'], ['cool', 'Silver', '#c3c8d0'], ['', 'Both, or not sure']] },
  { q: () => 'What size do you wear?', why: 'Your usual size for tops is enough.', is: () => state.profile.size, set: v => state.profile.size = v, small: true, options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(x => [x, x]) },
  { q: () => 'How tall are you?', why: 'In centimetres.', field: () => `<input name="answer" type="number" inputmode="numeric" aria-label="Your height in centimetres" min="100" max="230" placeholder="170" value="${esc(state.profile.height)}">`, bad: 'Write a height between 100 and 230 cm.', set: v => state.profile.height = v },
  { q: () => 'Where do you live?', why: 'Your city brings the live weather.', field: () => `<input name="answer" aria-label="Your city" maxlength="60" autocomplete="address-level2" value="${esc(state.profile.city)}">`, bad: 'Write the name of your city.', set: v => {
    if (v === state.profile.city) return;
    state.profile.city = v; forecastAt = 0; state.forecast = null; loadWeather().then(() => { save(); if (state.started && !dialog.open && location.hash === '#today') draw(); });
  } },
  { q: () => 'Create your avatar', why: 'See every look on you before you wear it.', avatar: true, set: () => {} },
  { q: () => 'Last one: your wardrobe', why: 'A top, a bottom and shoes are enough for your first look.', set: v => begin(v), options: [['wardrobe', 'Add my clothes']] }
];
const begin = to => { state.started = true; step = 0; delete state.quiz; changed(); if (location.hash === '#' + to) draw(); else location.hash = to; };
function drawHello() {
  view.innerHTML = `<div class="in hello auth"><form class="quiz" novalidate><div id="ask"></div>${DUO}</form></div>`;
  step = Math.min(state.quiz || 0, ASK.length - 1);   // continue where the person stopped
  goBack = () => { if (!step) return location.href = 'index.html'; step--; show(true); };
  const show = back => {
    if ((state.quiz || 0) !== step) { state.quiz = step; save(); }
    const a = ASK[step], end = step === ASK.length - 1, chosen = a.is?.(), name = state.profile.name.trim();
    $('#ask').innerHTML = `<div class="count"><span class="step">${step + 1} of ${ASK.length}</span><progress max="${ASK.length}" value="${step + 1}" aria-hidden="true"></progress></div>
      <div class="q${back ? ' back-in' : ''}">${!step && name ? `<p class="hi">Hi, ${esc(name)}!</p>` : ''}<h1 tabindex="-1">${a.q()}</h1><p>${a.why}</p>
      ${a.options ? `<div class="answers${a.small ? ' small' : a.many ? ' many' : ''}">${a.options.map(([v, label, dot]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${a.many ? chosen.includes(v) : v === chosen}">${dot ? `<i style="background:${dot}"></i>` : ''}${label}</button>`).join('')}</div>${a.many ? `<button class="btn"${chosen.length ? '' : ' disabled'}>Next</button>` : ''}`
        : a.avatar ? `<div class="av"></div>${state.profile.avatar ? '<button class="btn">Next</button>' : ''}` : `<div class="f">${a.field()}</div><p class="wrong" role="alert"></p><button class="btn">Next</button>`}</div>
      <div class="steps"><button class="link" type="button" id="back">Back</button>${end ? '<button class="link" type="button" id="skip">Finish later</button>' : '<button class="link" type="button" id="pass-q">Skip</button>'}</div>`;
    if (a.many) $$('.answers button').forEach(b => b.onclick = () => {   // "a bit of everything" stands on its own
      const on = b.getAttribute('aria-pressed') !== 'true';
      $$('.answers button').forEach(x => { if (x === b) x.setAttribute('aria-pressed', on); else if (on && (!b.dataset.v || !x.dataset.v)) x.setAttribute('aria-pressed', false); });
      $('.q .btn').disabled = !$('.answers [aria-pressed=true]');
    });
    else $$('.answers button').forEach(b => b.onclick = () => {
      if ($('.answers.done')) return;   // a second tap while the next question is on its way
      $$('.answers button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('.answers').classList.add('done'); cheer();
      setTimeout(() => { if ($('.answers.done') && b.isConnected) next(b.dataset.v); }, 320);
    });
    if (a.avatar) avatarBox($('.q .av'), () => { cheer(); show(); });
    $('#back').onclick = goBack;
    if ($('#pass-q')) $('#pass-q').onclick = () => { step++; show(); };
    if (end) $('#skip').onclick = () => { begin('wardrobe'); toast('You can finish this later in your profile.'); };
    $('.q h1').focus({ preventScroll: true }); scrollTo(0, 0);
  };
  const next = value => { const end = step === ASK.length - 1; ASK[step].set(value); if (end) return; save(); step++; show(); };
  $('.quiz').onsubmit = e => {
    e.preventDefault();
    if (ASK[step].avatar) return next();
    if (ASK[step].many) { cheer(); return next($$('.answers [aria-pressed=true]').map(b => b.dataset.v).join(',')); }
    const field = $('.quiz input'); if (!field) return;
    field.value = field.value.trim(); field.required = true;
    if (!field.checkValidity()) { $('.quiz .wrong').textContent = ASK[step].bad; field.focus(); return; }
    cheer(); next(field.value);
  };
  show();
}

const PAGES = { today: () => drawDay(0), tomorrow: () => drawDay(1), trip: drawTrip, wardrobe: drawWardrobe, saved: drawSaved, profile: drawProfile };
function draw() {
  const at = location.hash.slice(1), page = PAGES[at] ? at : 'wardrobe';
  const auth = !state.user && (['login', 'register', 'forgot'].includes(at) ? at : at === 'profile' ? (last ? 'login' : 'register') : '');
  document.body.classList.toggle('new', recovering || !!auth || !ready());
  $('#nav a[href="#profile"]').lastChild.textContent = state.user ? 'Profile' : 'Sign in';
  if (recovering) return drawAuth('password');
  if (auth) return drawAuth(auth);
  if (!ready()) return drawHello();
  $$('#nav a').forEach(a => a.hash === '#' + (page === 'trip' ? 'wardrobe' : page) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  PAGES[page]();
}
// the arrow before the logo (login pages): back to the page the visitor came from, or home if there is none
let moved = document.referrer.startsWith(location.origin + '/');
let goBack;   // set by the questions after sign-up: one question back
$('#up').onclick = e => { if ($('.quiz')) { e.preventDefault(); goBack(); } else if (moved) { e.preventDefault(); history.back(); } };
addEventListener('hashchange', () => { moved = true; if (dialog.open) dialog.close(); draw(); scrollTo(0, 0); view.focus({ preventScroll: true }); });

// brings a saved record up to date with the current version of the app
function upgrade(saved) {
  const s = { ...blank(), samples: 0, ...saved, profile: { ...blank().profile, ...saved.profile } };
  if (!saved.answered) s.answered = { wear: !!saved.wear && !!saved.started, style: !!s.profile.style, tone: !!s.profile.tone };
  if (s.items.some(isSample)) {
    // a sample wardrobe saved before menswear was added gets the new samples once
    if (!saved.wear) s.items.push(...SAMPLE.filter(i => ['stripes', 'hoodie', 'derby', 'brogues', 'backpack'].includes(i.id) && !s.items.some(x => x.id === i.id)));
    const OLD = 'sweater shirt tee tank yellow stripes hoodie jeans trousers skirt satin palm dress coat blazer denim boots sneakers derby brogues slingback heels sandals backpack hobo satchel tote scarf hoops'.split(' ');
    if (!saved.samples) s.items.push(...samplesFor(s.wear).filter(i => !OLD.includes(i.id)));
  }
  for (const i of s.items) if (isSample(i)) i.events = SAMPLE.find(x => x.id === i.id).events;
  if (s.profile.avatar && !s.profile.avatar.face) s.profile.avatar = null;   // avatars made before the face was kept
  s.samples = 2; s.forecast = null;
  return s;
}

(async () => {
  try {
    const link = location.hash.slice(1);   // Supabase reads its reset link from here and then clears it
    const user = await cloud.who();
    if (/error_code=/.test(link)) toast('That link has expired. Ask for a new one.');
    last = await store('readonly', s => s.get('last')).catch(() => '') || await store('readonly', s => s.getAllKeys()).then(keys => keys.find(k => /^user:.+@/.test(k))?.slice(5)).catch(() => '') || '';
    recovering &&= !!user;
    if (user) {
      const here = await store('readonly', s => s.get(recordOf(user))).catch(() => null);
      let there = null, reached = true;
      if (!here?.pending) try { there = await cloud.pull(); } catch { reached = false; }
      const record = here?.pending ? here : there || here;
      if (record) { state = ofUser(record, user); if (here?.pending) save(); else keep(state); }
      else if (reached) { await signIn(user, user.name); }
      else { state = await visitor(); toast('Gilas can’t reach the server. Reload the page to see your wardrobe.'); }
    } else state = await visitor();
  } catch { state = await visitor(); }
  draw();
  await loadWeather();
  if (state.forecast && !dialog.open && ['#today', '#tomorrow'].includes(location.hash) && ready()) { looks[0] = looks[1] = null; draw(); }
  // refresh when you come back to the page, and every 15 minutes; the looks on screen stay
  const refresh = async () => {
    if (document.hidden || !ready() || Date.now() - forecastAt < 15 * 60e3) return;
    await loadWeather();
    if (!dialog.open && ['#today', '#tomorrow'].includes(location.hash)) draw();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) sync(); else refresh(); }); setInterval(refresh, 60e3);
})();
}
