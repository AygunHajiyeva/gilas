// "On me": a realistic picture of the person in a look.
// The face is found here in the browser (MediaPipe selfie segmentation, Apache-2.0, in the avatar folder); the picture is made by
// FLUX.2 klein on Cloudflare Workers AI, through the server function try-on, so the photo and the clothes are sent there.
const avatar = (() => {
  let ready;
  const load = () => ready ??= (async () => {
    const at = n => new URL('avatar/' + n, document.baseURI).href, m = await import(at('vision-module.js'));
    return m.ImageSegmenter.createFromOptions({ wasmLoaderPath: at('vision.js'), wasmBinaryPath: at('vision.wasm') },
      { baseOptions: { modelAssetPath: at('head.bin'), delegate: 'CPU' }, outputCategoryMask: true, outputConfidenceMasks: true, runningMode: 'IMAGE' });
  })().catch(e => { ready = null; throw e; });
  const sheet = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; return c; };
  const picture = async src => { const im = new Image(); im.src = src; await im.decode(); return im; };
  const S = 504;   // the AI takes pictures smaller than 512 by 512
  // 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other
  const look = async c => { const net = await load(), r = net.segment(c), w = r.confidenceMasks[0].width, h = r.confidenceMasks[0].height, out = { w, h, m: r.confidenceMasks.map(x => x.getAsFloat32Array().slice()) }; r.close(); return out; };
  // the piece of a class that belongs together: the biggest one, or the ones touching a given box
  const group = ({ w, h, m }, on) => { const id = new Int32Array(w * h), all = []; for (let s = 0; s < w * h; s++) if (!id[s] && on(s)) { const q = [s], n = all.length + 1; id[s] = n; for (let i = 0; i < q.length; i++) { const p = q[i], x = p % w; for (const t of [x && p - 1, x < w - 1 && p + 1, p - w, p + w]) if (t > 0 && t < w * h && !id[t] && on(t)) { id[t] = n; q.push(t); } } all.push(q.length); } return { id, best: 1 + all.indexOf(Math.max(...all)) }; };
  const box = (s0, cls) => { const { w, h, m } = s0, g0 = group(s0, i => m[cls][i] > .5); let a = w, b = h, c = 0, d = 0, n = 0; for (let i = 0; i < w * h; i++) if (g0.id[i] === g0.best && m[cls][i] > .5) { const x = i % w, y = i / w | 0; n++; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return n > w * h * .0008 && { x: a / w, y: b / h, w: (c - a + 1) / w, h: (d - b + 1) / h }; };
  // only the person whose face was found, without the background and other people, cropped to size on a plain colour
  const person = (c, s, f, colour) => {
    const { w, h, m } = s, on = i => m[0][i] < .5, g = group(s, on), mine = g.id[Math.round((f.y + f.h / 2) * h) * w + Math.round((f.x + f.w / 2) * w)] || g.best;
    const near = new Uint8Array(w * h), R = Math.max(2, Math.round(w / 150));   // a few pixels around the person, for soft edges such as hair
    let a = w, b = h, r = 0, d = 0;
    for (let i = 0; i < w * h; i++) if (g.id[i] === mine) {
      const x = i % w, y = i / w | 0; a = Math.min(a, x); r = Math.max(r, x); b = Math.min(b, y); d = Math.max(d, y);
      if ((x && g.id[i - 1] !== mine) || (x < w - 1 && g.id[i + 1] !== mine) || g.id[i - w] !== mine || g.id[i + w] !== mine) for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v++) near.fill(1, v * w + Math.max(0, x - R), v * w + Math.min(w, x + R + 1));
      else near[i] = 1;
    }
    const cut = Object.assign(document.createElement('canvas'), { width: w, height: h }), k = cut.getContext('2d'), im = k.createImageData(w, h);
    for (let i = 0; i < w * h; i++) if (near[i] && (g.id[i] === mine || !g.id[i])) { const t = Math.min(1, Math.max(0, (1 - m[0][i] - .4) / .45)); im.data[i * 4 + 3] = 255 * t * t * (3 - 2 * t); }
    k.putImageData(im, 0, 0);
    const alone = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }), q = alone.getContext('2d');
    q.imageSmoothingQuality = 'high'; q.drawImage(cut, 0, 0, c.width, c.height); q.globalCompositeOperation = 'source-in'; q.drawImage(c, 0, 0);
    const X = c.width / w, Y = c.height / h, pad = c.width * .04, x0 = Math.max(0, a * X - pad), y0 = Math.max(0, b * Y - pad), x1 = Math.min(c.width, (r + 1) * X + pad), y1 = Math.min(c.height, (d + 1) * Y);
    const out = sheet(x1 - x0, y1 - y0), o = out.getContext('2d'); o.fillStyle = colour; o.fillRect(0, 0, out.width, out.height); o.drawImage(alone, -x0, -y0);
    return { out, face: { x: (f.x * c.width - x0) / out.width, y: (f.y * c.height - y0) / out.height, w: f.w * c.width / out.width, h: f.h * c.height / out.height } };
  };
  const small = (bitmap, max) => { const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height)), c = sheet(bitmap.width * k, bitmap.height * k); c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height); return c; };
  // a square profile picture: head and shoulders of the person on pink; null when there is no face
  const badge = async bitmap => {
    const c = small(bitmap, 1000), s = await look(c), f = box(s, 3); if (!f) return null;
    const { out, face } = person(c, s, f, '#ffd3da'), p = Object.assign(document.createElement('canvas'), { width: 360, height: 360 }), g = p.getContext('2d');
    const side = Math.max(face.w * out.width, face.h * out.height) * 2.2, x = (face.x + face.w / 2) * out.width - side / 2, y = (face.y + face.h * .5) * out.height - side / 2;
    g.fillStyle = '#ffd3da'; g.fillRect(0, 0, 360, 360); g.imageSmoothingQuality = 'high'; g.drawImage(out, -x * 360 / side, -y * 360 / side, out.width * 360 / side, out.height * 360 / side);
    return p.toDataURL('image/jpeg', .88);
  };
  // the person as kept for the avatar, on white, with the place of the face; null when there is no face
  const photo = async bitmap => {
    const all = small(bitmap, 1400), s = await look(all), found = box(s, 3); if (!found) return null;
    const { out: c, face: f } = person(all, s, found, '#fff');
    let q = .9, img; do img = c.toDataURL('image/jpeg', q); while (img.length > 600000 && (q -= .1) > .3);
    const w = f.w * c.width, h = f.h * c.height, side = Math.min(Math.max(w, h) * 2.3, c.width, c.height), inside = (v, max) => Math.min(Math.max(v, 0), max - side);
    return { img, face: [inside((f.x + f.w / 2) * c.width - side / 2, c.width), inside((f.y + f.h * .45) * c.height - side / 2, c.height), side].map(Math.round) };
  };
  // the whole photo beside a close-up of the face, so that the AI knows both the body and the face
  const portrait = async me => {
    const im = await picture(me.img), c = sheet(S, S), g = c.getContext('2d'), k = Math.min(S / 2 / im.width, S / im.height), [x, y, side] = me.face;
    g.drawImage(im, 0, 0, im.width * k, im.height * k); g.drawImage(im, x, y, side, side, S / 2, 0, S / 2, S / 2);
    return c.toDataURL('image/jpeg', .92);
  };
  // one or two pieces of clothing on white, with their names for the AI
  const tile = async items => {
    const c = sheet(S, S), g = c.getContext('2d'), w = S / items.length;
    for (const [n, i] of items.entries()) { const im = await picture(i.img), k = Math.min(w * .96 / im.width, S * .96 / im.height); g.drawImage(im, n * w + (w - im.width * k) / 2, (S - im.height * k) / 2, im.width * k, im.height * k); }
    const name = items.map((i, n) => {
      const notes = [items.length > 1 && (n ? 'right' : 'left'), i.type === 'outer' && 'worn open on top', i.type === 'bag' && 'only one bag, on one shoulder'].filter(Boolean);
      return `the ${i.name}${notes.length ? ` (${notes.join(', ')})` : ''}`;
    }).join(' and ');
    return { name, image: c.toDataURL('image/jpeg', .92) };
  };
  // the person in these clothes, as a picture that can be saved
  const wear = async (me, clothes) => {
    const one = t => clothes.find(i => i.type === t), all = ['dress', 'top', 'bottom', 'outer', 'shoes', 'bag'].map(one).filter(Boolean);
    // three pictures of clothes fit, so with more pieces some share a picture
    const groups = all.length <= 3 ? all.map(i => [i]) : [[one('outer'), one('dress') || one('top')], [one('bottom')], [one('shoes'), one('bag')]].map(g => g.filter(Boolean)).filter(g => g.length);
    const answer = await cloud.tryOn({ person: await portrait(me), clothes: await Promise.all(groups.map(tile)), quality: 'quick' });
    if (answer.code !== 'ok') throw Object.assign(new Error(answer.code), { code: answer.code });
    return 'data:image/jpeg;base64,' + answer.image;
  };
  return { load, photo, badge, wear };
})();
