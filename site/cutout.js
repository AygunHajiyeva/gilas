// Two small AI models that work inside the browser, so no photo is sent to an AI service. Both are in the cutout folder:
// U²-Net (Apache-2.0) finds the clothes in a photo, TinyCLIP (MIT) recognises what they are. ONNX Runtime Web (MIT) runs them.
const cutter = (() => {
  const SIZE = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225];
  const at = name => new URL('cutout/' + name, document.baseURI).href;
  const file = async name => { const r = await fetch(at(name)); if (!r.ok) throw r.status; return r; };
  const start = async (...parts) => {
    const bytes = await Promise.all(parts.map(async p => new Uint8Array(await (await file(p)).arrayBuffer()))), all = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
    bytes.reduce((n, b) => { all.set(b, n); return n + b.length; }, 0);
    return ort.InferenceSession.create(all, { executionProviders: ['wasm'] });
  };
  let engine, ready, eye;
  const run = () => engine ??= (async () => {
    await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: at('ort.js'), onload: ok, onerror: no })));
    Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: at('ort-wasm.js'), wasm: at('ort.wasm') } });
  })().catch(e => { engine = null; throw e; });
  const load = () => ready ??= run().then(() => start('model.bin')).catch(e => { ready = null; throw e; });
  const loadEye = () => eye ??= run().then(async () => ({ net: await start('eye-1.bin', 'eye-2.bin'), ...await (await file('kinds.json')).json() })).catch(e => { eye = null; throw e; });
  // a canvas whose opacity says how surely each spot belongs to the clothes
  const mask = async photo => {
    const net = await load(), c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE); g.drawImage(photo, 0, 0, SIZE, SIZE);
    const im = g.getImageData(0, 0, SIZE, SIZE), n = SIZE * SIZE, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (im.data[i * 4 + k] / 255 - MEAN[k]) / STD[k];
    const out = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) }), y = out[net.outputNames[0]].data;
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < n; i++) { low = Math.min(low, y[i]); high = Math.max(high, y[i]); }
    for (let i = 0; i < n; i++) im.data[i * 4 + 3] = 255 * (y[i] - low) / (high - low || 1);
    g.putImageData(im, 0, 0);
    return c;
  };
  // what the cut-out piece is: { type, name, warm, dressy, sure }, from the names in kinds.json
  const recognise = async sticker => {
    const { net, kinds, words } = await loadEye(), S = 224, side = Math.max(sticker.width, sticker.height) * 1.08, k = S / side;
    const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
    g.drawImage(sticker, (S - sticker.width * k) / 2, (S - sticker.height * k) / 2, sticker.width * k, sticker.height * k);
    const d = g.getImageData(0, 0, S, S).data, n = S * S, x = new Float32Array(3 * n), mean = [.4815, .4578, .4082], std = [.2686, .2613, .2758];
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) x[q * n + i] = (d[i * 4 + q] / 255 - mean[q]) / std[q];
    const seen = (await net.run({ image: new ort.Tensor('float32', x, [1, 3, S, S]) })).out.data;
    const like = words.map(w => Math.exp(w.reduce((s, v, i) => s + v * seen[i], 0) / 40)), total = like.reduce((a, b) => a + b, 0);
    const [type, name, warm, dressy] = kinds[like.indexOf(Math.max(...like))];
    return { type, name, warm, dressy, sure: like.reduce((s, v, i) => s + (kinds[i][0] === type ? v : 0), 0) / total };
  };
  return { load, mask, loadEye, recognise };
})();
