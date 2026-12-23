/* Kernel's voice. A speech model (Phonon 31m English by Gradium, Apache License 2.0) that runs on this device.
   The only thing this file ever fetches is the model and four voices, once, from the fixed addresses below. What he says is never stored or sent. */
import './worker.js';
import { hasRelaxedSimd } from './simd.js';

const lib = self.onmessage, send = self.postMessage.bind(self), net = self.fetch.bind(self), KEEP = 'speak-1';
const M = 'https://huggingface.co/gradium/phonon-31m-en/resolve/a924866d9e6e2ad91fc3c797d3ef28587f021026/', P = 'https://huggingface.co/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403/voices/';
const FILES = [
  [M + 'config.json', 4634, 'b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85'],
  [M + 'tokenizer.json', 277967, '691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936'],
  [P + 'YyKcxPG7iIgS3jsK.safetensors', 256136, '3169d74b47a54d1eb15e4c243f56393abe9fe90c7e1c308ecf96ee67618b152a'],
  [P + 'JOW0vchyswkQUMDS.safetensors', 256136, 'cc9ac1107b0ffce282374a19beb7bfa95847724e6b7afbac991b4ae4277d5e6d'],
  [P + 'zUCxzrOrugTSis03.safetensors', 256136, 'ff1d0735b8b45710462b1d1f846da040f970c6eb62c7c2f36dbfb8e5bde74f1e'],
  [P + 'CF0NgaMwHMMrHZn0.safetensors', 256136, 'dc537478eaadc1a5257fcda2e3501ab81e14c111a5d95a5838f350db2afd0f1a'],
  [M + 'model.q8.gguf', 64512352, 'a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae']];
const VOICES = { hugh: FILES[2][0], spencer: FILES[3][0], edwin: FILES[4][0], reuben: FILES[5][0] };
/* only the build this browser can run is kept */
const OWN = ['speak.js', 'worker.js', 'fetch.js', 'device.js', 'threads.js', 'simd.js', 'gpu/engine.js', 'gpu/gguf.js', 'gpu/support.js', 'gpu/codec.js', 'gpu/dispatch.js', 'gpu/kernels.js', 'gpu/lm.js', 'gpu/weights.js', 'wasm/phonon_tts.js', hasRelaxedSimd() ? 'wasm/phonon_tts_bg.wasm' : 'wasm/phonon_tts_simd_bg.wasm'].map(f => new URL(f, import.meta.url).href);
const nap = ms => new Promise(r => setTimeout(r, ms)), say = (k, o, t) => send({ k, ...o }, t || []);

/* the speech software may read the files that were checked and kept, and its own code. Nothing else */
self.fetch = async (u, o) => {
  const s = String(u && u.url || u), c = await caches.open(KEEP), r = await c.match(s); if (r) return r;
  return s.startsWith(new URL('./', import.meta.url).href) ? net(u, o) : new Response('', { status: 404 });
};

/* ===== getting it, once ===== */
const has = async () => { const c = await caches.open(KEEP); for (const u of [...FILES.map(f => f[0]), ...OWN]) if (!await c.match(u)) return false; return true };
let stop = null;
async function get() {
  const c = await caches.open(KEEP), T = FILES.reduce((a, f) => a + f[1], 0); let had = 0, last = 0; stop = new AbortController();
  const room = await navigator.storage.estimate().catch(() => null); if (room && room.quota - room.usage < T * 1.4) throw Error('room');
  const tell = n => { const t = performance.now(); if (t - last > 150) { last = t; say('pct', { pct: Math.min(99, Math.floor(100 * n / T)) }) } };
  for (const u of OWN) if (!await c.match(u)) { const r = await net(u, { cache: 'reload', signal: stop.signal }); if (!r.ok) throw Error('net'); await c.put(u, r) }
  for (const [u, z, sum] of FILES) {
    if (await c.match(u)) { had += z; tell(had); continue }
    let part = [], got = 0, tries = 0;
    for (;;) { /* a dropped connection carries on from where it was */
      try {
        const r = await net(u, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: got ? { Range: `bytes=${got}-` } : {} });
        if (!r.ok) throw Error('net'); if (got && r.status !== 206) { part = []; got = 0 }
        const s = r.body.getReader(); for (;;) { const { done, value } = await s.read(); if (done) break; part.push(value); got += value.length; tries = 0; tell(had + got) }
        break;
      } catch (e) { if (stop.signal.aborted) throw Error('stopped'); if (++tries > 4) throw Error('net'); await nap(600 * tries * tries) }
    }
    const b = new Blob(part), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
    if (h !== sum) throw Error('damaged');
    /* a phone may drop what a worker keeps once the worker is gone, so the page does the keeping */
    const a = await b.arrayBuffer(); await new Promise(r => { stored = r; say('keep', { u, a }, [a]) }); had += z;
  }
}
let stored = () => {};

/* ===== speaking ===== */
const wait = new Map(); let up = null, n = 0;
self.postMessage = m => { const w = wait.get(m.id); if (!w) return; if (m.type === 'chunk') w.pcm && w.pcm(m.pcm); else if (m.type === 'result') { wait.delete(m.id); w.yes(m.value) } else if (m.type === 'error') { wait.delete(m.id); w.no(Error(m.message)) } };
const ask = (d, pcm, id = 'd' + n++) => new Promise((yes, no) => { wait.set(id, { yes, no, pcm }); lib({ data: { ...d, id } }) });
const load = () => up ||= ask({ type: 'init', options: { model: { weights: { q8: FILES[6][0] }, tokenizer: FILES[1][0], config: FILES[0][0], voices: VOICES }, quant: 'q8', lang: 'en', rewrites: 'all', conditions: {}, device: 'cpu', threads: 1, cache: false, preload: [] } }).catch(e => { up = null; throw e });

self.onmessage = async ({ data: d }) => {
  try {
    if (d.k === 'has') say('has', { yes: await has() });
    else if (d.k === 'get') { await get(); say('got') }
    else if (d.k === 'stored') stored();
    else if (d.k === 'quit') { stop && stop.abort() }
    else if (d.k === 'load') { await load(); say('up') }
    else if (d.k === 'say') { await load(); await ask({ type: 'generate', text: d.text, voice: VOICES[d.voice] ? d.voice : 'hugh', temperature: .3, seed: 4242n }, pcm => say('pcm', { id: d.id, pcm }, [pcm.buffer]), 's' + d.id); say('said', { id: d.id }) }
    else if (d.k === 'cut') { if (wait.has('s' + d.id)) lib({ data: { type: 'cancel', id: 's' + d.id } }) }
  } catch (e) { say('bad', { at: d.k, id: d.id, why: String(e && e.message || e).slice(0, 200) }) }
};
