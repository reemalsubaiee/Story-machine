// Paints Moonbeam's own artwork (mascot, welcome pages, story ideas) into assets/images/art.
//
//   node scripts/make-art.mjs            paints only the pictures that are missing
//   node scripts/make-art.mjs --redo     paints them all again
//   node scripts/make-art.mjs --only=home-hero,welcome-2   paints just these again
//
// Painters: Higgsfield Z-Image Turbo (HIGGSFIELD_API_KEY and HIGGSFIELD_API_SECRET in .env.local,
// about $0.015 a picture), tried a few times with different seeds, then Replicate
// (REPLICATE_API_TOKEN). There is deliberately no free painter: the free ones paint realistic,
// odd-looking faces, and all of Moonbeam's art must be in the cartoon style. A picture that
// can't be painted is left as it was.
import fs from 'node:fs';
import path from 'node:path';

import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'assets', 'images', 'art');
fs.mkdirSync(out, { recursive: true });
const redo = process.argv.includes('--redo');
// --only name1,name2 paints just those pictures (again).
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice(7).split(',') : null;

const env = fs.existsSync(path.join(root, '.env.local')) ? fs.readFileSync(path.join(root, '.env.local'), 'utf8') : '';
const setting = (name) => (process.env[name] || env.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1] || '').trim();
const token = setting('REPLICATE_API_TOKEN');
const hfKey = setting('HIGGSFIELD_API_KEY');
const hfSecret = setting('HIGGSFIELD_API_SECRET');

const LUMA =
  'Luma, a tiny round fluffy baby owl with two little pointed ear tufts, a round owl face, a small orange beak, small black dot eyes, rosy cheeks, soft lavender feathers and a sleepy nightcap with a golden star';
// The same style as the story pictures (src/lib/art-style.ts): change both together.
const STYLE =
  "cute 2D cartoon picture book illustration, soft flat colors with gouache and colored-pencil texture, round faces with small black dot eyes, rosy cheeks and tiny smiles, chubby rounded characters, pastel blues, creams and pinks, warm cozy glowing light, no text";
// Higgsfield fails on prompts much longer than this.
const MAX_PROMPT_CHARS = 850;

// [file name, aspect ratio, width, height, prompt]
const ART = [
  ['home-hero', '3:4', 896, 1120, `wide dreamy landscape: a big soft pastel twilight sky with pink clouds filling the top half, below it a grassy hill with white daisies and seaside cliffs; in the lower middle, small in the picture, ${LUMA}, smiling happily with wings open, standing on a mossy rock, ${STYLE}`],
  ['welcome-1', '2:3', 768, 1152, `${LUMA}, sitting and reading a glowing open storybook in a cozy old library, floating golden stars and sparkles rising from the book, warm candle light, ${STYLE}`],
  ['welcome-2', '2:3', 768, 1152, `${LUMA}, small in the picture, standing on a winding stone path in an enchanted forest that splits in two towards a little fairytale castle, soft morning light, ${STYLE}`],
  ['welcome-3', '2:3', 768, 1152, `${LUMA}, curled up asleep on a fluffy pillow next to a sleeping child tucked in bed, big window with a crescent moon and stars, deep blue night, warm nightlight glow, ${STYLE}`],
  ['idea-moon', '3:2', 768, 512, `a friendly smiling crescent moon looking for a lost shiny button among clouds and stars, night sky, ${STYLE}`],
  ['idea-dragon', '3:2', 768, 512, `a small cute green baby dragon in pajamas yawning in a cozy cave lit by glowing mushrooms, ${STYLE}`],
  ['idea-treehouse', '3:2', 768, 512, `a magical treehouse library glowing with lanterns high in a giant oak tree at dusk, fireflies, ${STYLE}`],
  ['idea-kitten', '3:2', 768, 512, `a fluffy white kitten floating on a soft pink cloud above a sleepy village at sunset, ${STYLE}`],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Higgsfield Z-Image Turbo: sends the job, waits, and returns a JPEG (it paints PNGs). */
async function withHiggsfield(prompt, aspect, seed = 7) {
  const auth = `Key ${hfKey}:${hfSecret}`;
  const res = await fetch('https://api.higgsfield.ai/z-image/turbo', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, aspect_ratio: aspect, resolution: '1k', seed }),
  });
  if (!res.ok) throw new Error(`Higgsfield answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const job = await res.json();
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    const state = await (await fetch(job.status_url, { headers: { Authorization: auth } })).json();
    if (state.status === 'completed') {
      const bytes = Buffer.from(await (await fetch(state.images?.[0]?.url ?? state.image?.url)).arrayBuffer());
      if (bytes[1] !== 0x50) return bytes; // already not a PNG
      const png = PNG.sync.read(bytes);
      return Buffer.from(jpeg.encode({ data: png.data, width: png.width, height: png.height }, 88).data);
    }
    if (['failed', 'nsfw', 'canceled'].includes(state.status)) throw new Error(`Higgsfield: ${state.status}`);
  }
  throw new Error('Higgsfield took too long');
}

async function withReplicate(prompt, aspect) {
  const res = await fetch('https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'wait=60' },
    body: JSON.stringify({ input: { prompt, aspect_ratio: aspect, output_format: 'jpg', output_quality: 90, num_outputs: 1 } }),
  });
  if (!res.ok) throw new Error(`Replicate answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  let p = await res.json();
  while ((p.status === 'starting' || p.status === 'processing') && p.urls?.get) {
    await sleep(1000);
    p = await (await fetch(p.urls.get, { headers: { Authorization: `Bearer ${token}` } })).json();
  }
  const url = Array.isArray(p.output) ? p.output[0] : p.output;
  if (!url) throw new Error(`Replicate: ${p.error || p.status}`);
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}


if (!(hfKey && hfSecret) && !token) {
  console.log('No painter set up: add HIGGSFIELD_API_KEY and HIGGSFIELD_API_SECRET (or REPLICATE_API_TOKEN) to .env.local.');
  process.exit(1);
}
console.log(hfKey && hfSecret ? 'Painting with Higgsfield…' : 'Painting with Replicate…');
for (const [name, aspect, w, h, fullPrompt] of ART) {
  const prompt = fullPrompt.length > MAX_PROMPT_CHARS ? fullPrompt.slice(0, MAX_PROMPT_CHARS) : fullPrompt;
  const file = path.join(out, `${name}.jpg`);
  if (only && !only.includes(name)) continue;
  if (fs.existsSync(file) && !redo && !only) {
    console.log('skip', name);
    continue;
  }
  try {
    let image = null;
    // A Higgsfield job sometimes fails for one seed; try a few.
    for (const seed of hfKey && hfSecret ? [7, 21, 42] : []) {
      try {
        image = await withHiggsfield(prompt, aspect, seed);
        break;
      } catch (e) {
        console.log(`  Higgsfield couldn't paint with seed ${seed} (${String(e).slice(0, 120)})`);
      }
    }
    if (!image && token) {
      try {
        image = await withReplicate(prompt, aspect);
      } catch (e) {
        console.log(`  Replicate couldn't paint (${String(e).slice(0, 120)})`);
      }
    }
    if (!image) {
      console.log('not painted (kept the old picture):', name);
      continue;
    }
    fs.writeFileSync(file, image);
    console.log('saved', name);
  } catch (e) {
    console.log('failed', name, String(e));
  }
}
