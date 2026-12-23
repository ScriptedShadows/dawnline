/* Dawnline's own ears. A speech model (OpenAI's Whisper large-v3-turbo, MIT licence) that runs on this computer.
   The only thing this file ever fetches is the model itself, once, from the fixed address below. The sound it is given is never stored or sent. */
import { env, AutoProcessor, AutoTokenizer, WhisperForConditionalGeneration } from './transformers.min.js';

const KEEP = 'hear-1', SR = 16000, FR = 1600; /* a frame is a tenth of a second */
const REPO = 'onnx-community/whisper-large-v3-turbo', REV = '360ebcde2559d60bb474678be3c1de9ef347d01a', FROM = `https://huggingface.co/${REPO}/resolve/${REV}/`;
const MODEL = [
  ['config.json', 1332, '35cd83669f75bc2867f3b3a4461850392d5e308cd6ea951c3700539883c28df1'],
  ['generation_config.json', 3897, '16f95291d2f47c944d3c2b19390bba7965666555c1ea2a0bdc850d1fab45612f'],
  ['preprocessor_config.json', 340, '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711'],
  ['tokenizer_config.json', 282843, '844b642c73a91359722f47b35705f7174686df33d252695d8572cf9ac03a6389'],
  ['tokenizer.json', 2480617, '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca'],
  ['onnx/decoder_model_merged_q4f16.onnx', 193505017, '45981cdd958a4c8e1447839850d2e6e27e30974ccbe31b4a1e5ebe9ad8965a5f'],
  ['onnx/encoder_model_q4f16.onnx', 369974078, 'aafd3383f1aa372db0825a885730ebbbae7e34871ec0460428663c69641a63d0']];
const OWN = ['hear.js', 'mic.js', 'transformers.min.js', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'].map(f => new URL(f, import.meta.url).href);
const say = (k, o) => postMessage({ k, ...o }), nap = ms => new Promise(r => setTimeout(r, ms));

/* the library may read what was kept, and nothing else */
const kept = async u => { const s = String(u && u.url || u), m = MODEL.find(([n]) => s.split('?')[0].endsWith('/' + n)); return m && (await caches.open(KEEP)).match(FROM + m[0]) };
env.allowLocalModels = false; env.allowRemoteModels = true; env.useBrowserCache = false; env.useWasmCache = false; env.useCustomCache = true;
env.customCache = { match: kept, put: async () => {} };
env.fetch = async u => await kept(u) || new Response('', { status: 404 });
env.backends.onnx.wasm.wasmPaths = { mjs: OWN[3], wasm: OWN[4] };

/* ===== getting it, once ===== */
const has = async () => { const c = await caches.open(KEEP); for (const u of [...MODEL.map(m => FROM + m[0]), ...OWN]) if (!await c.match(u)) return false; return true };
let stop = null;
async function get() {
  const c = await caches.open(KEEP), T = MODEL.reduce((a, m) => a + m[1], 0); let had = 0, last = 0; stop = new AbortController();
  const room = await navigator.storage.estimate().catch(() => null); if (room && room.quota - room.usage < T * 1.2) throw Error('room');
  const tell = n => { const t = performance.now(); if (t - last > 150) { last = t; say('pct', { pct: Math.min(99, Math.floor(100 * n / T)) }) } };
  for (const u of OWN) if (!await c.match(u)) { const r = await fetch(u, { cache: 'reload', signal: stop.signal }); if (!r.ok) throw Error('net'); await c.put(u, r) }
  for (const [n, z, sum] of MODEL) {
    const u = FROM + n; if (await c.match(u)) { had += z; tell(had); continue }
    let part = [], got = 0, tries = 0;
    for (;;) { /* a dropped connection carries on from where it was */
      try {
        const r = await fetch(u, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: got ? { Range: `bytes=${got}-` } : {} });
        if (!r.ok) throw Error('net'); if (got && r.status !== 206) { part = []; got = 0 }
        const s = r.body.getReader(); for (;;) { const { done, value } = await s.read(); if (done) break; part.push(value); got += value.length; tries = 0; tell(had + got) }
        break;
      } catch (e) { if (stop.signal.aborted) throw Error('stopped'); if (++tries > 4) throw Error('net'); await nap(600 * tries * tries) }
    }
    const b = new Blob(part), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
    if (h !== sum) throw Error('damaged');
    await c.put(u, new Response(b)); had += z;
  }
}

/* ===== listening ===== */
let P, T, M, loading = null;
const load = () => loading ||= (async () => {
  const o = { revision: REV }; P = await AutoProcessor.from_pretrained(REPO, o); T = await AutoTokenizer.from_pretrained(REPO, o);
  M = await WhisperForConditionalGeneration.from_pretrained(REPO, { ...o, device: 'webgpu', dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' } });
})().catch(e => { loading = null; throw e });
const ids = (s, n) => s ? T.encode(' ' + s, { add_special_tokens: false }).slice(-n) : [];
/* 50362 opens the hints, then: start, English, write it down, no time stamps */
async function hear(a, before) {
  const w = ids(words, 120), b = ids(before, 60), pre = w.length + b.length ? [50362, ...w, ...b] : [], head = [...pre, 50258, 50259, 50360, 50364];
  const y = await M.generate({ ...await P(a), decoder_input_ids: head, max_new_tokens: Math.min(220, 16 + Math.ceil(a.length / SR * 9)) });
  return tidy(T.decode(y.tolist()[0].map(Number).slice(head.length), { skip_special_tokens: true }));
}
/* what a speech model makes up when nobody is talking */
const GHOST = /^\W*(?:thank(?:s| you)(?: (?:so|very) much| for watching)?|you|bye(?: bye)?|okay|(?:please )?subscribe|\[[^\]]*\]|\([^)]*\)|music)\W*$/i;
const tidy = s => s.replace(/\s+/g, ' ').replace(/\b(\d{1,2})\.([0-5]\d)\b(?!\d|\s*(?:kg|kilos?|pounds?|lbs?|dollars|percent|miles|km|stars?|%))/g, '$1:$2').replace(/^[\s.…-]+$/, '').replace(GHOST, '').trim();

let A = new Float32Array(SR * 60), n = 0, E = [], done = '', live = '', upto = 0, words = '', on = false, ending = false, busy = false, still = 0, run = 0;
const reset = () => { n = 0; E = []; done = live = ''; upto = 0; ending = false; still = 0 };
const drop = f => { A.copyWithin(0, f * FR, n); n -= f * FR; E.splice(0, f); upto = Math.max(0, upto - f) };
/* what counts as talking depends on how loud the room is */
let room = [];
const line = () => { if (room.length < 8) return .02; const s = [...room].sort((a, b) => a - b); return Math.min(.03, Math.max(.0035, s[Math.floor(s.length * .15)] * 2.6)) };
function take(a) {
  for (let i = 0; i + FR <= a.length; i += FR) {
    const f = a.subarray(i, i + FR); let q = 0; for (const x of f) q += x * x; q = Math.sqrt(q / FR); room.push(q); if (room.length > 150) room.shift();
    const loud = q > line(); still = loud ? 0 : still + 1; /* judged again in talk(), once more of the room has been heard */
    if (still === 300) say('idle');
    if (still > 12 && E.length) continue; /* a long pause is kept short */
    if (n + FR > A.length) { const b = new Float32Array(A.length * 2); b.set(A); A = b }
    A.set(f, n); n += FR; E.push(q);
  }
}
const talk = (a = 0, b = E.length) => { const l = line(); let c = 0; for (let i = a; i < b; i++) if (E[i] > l) c++; return c };
const join = (a, b) => a && b ? a + ' ' + b : a || b;
async function turn() {
  if (busy || !M || !on) return; busy = true; const me = run;
  try {
    while (me === run) {
      const L = E.length;
      if (talk() < 3) { if (L > 8 && !ending) drop(L - 5); if (!ending) break; live = ''; finish(); break }
      const long = L >= 270, settle = ending || long || L >= 140 && still >= 6; let m = L;
      if (long) { m = 150; for (let i = 150; i < 270; i++) if (E[i] + E[i - 1] < E[m] + E[m - 1]) m = i }
      const news = talk(upto, m) > 0 || m < upto; if (!settle && (!news || L < 16 || L - upto < 4)) break; /* one second of sound is only a guess */
      if (news) { const s = await hear(A.slice(0, m * FR), done.slice(-240)); if (me !== run) return; live = s; upto = m }
      if (settle) { done = join(done, live); live = ''; drop(m); upto = 0 }
      say('text', { text: join(done, live) });
      if (ending && !E.length) { finish(); break }
    }
  } catch (e) { if (me === run) say('bad', { why: String(e && e.message || e).slice(0, 200) }) } finally { busy = false; if (me !== run && on) turn() }
}
const finish = () => { on = false; say('end', { text: join(done, live) }); reset(); room = [] };

onmessage = async ({ data: d }) => {
  try {
    if (d.k === 'has') say('has', { yes: await has() });
    else if (d.k === 'get') { await get(); say('got') }
    else if (d.k === 'quit') { stop && stop.abort() }
    else if (d.k === 'begin') { run++; reset(); room = []; words = d.words || ''; on = true; await load(); say('up'); turn() }
    else if (d.k === 'sound') { if (on && !ending) { take(d.a); turn() } }
    else if (d.k === 'end') { if (on) { ending = true; turn() } else say('end', { text: '' }) }
    else if (d.k === 'drop') { run++; on = false; reset() }
  } catch (e) { say('bad', { at: d.k, why: String(e && e.message || e).slice(0, 200) }) }
};
