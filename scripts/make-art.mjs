// Paints Moonbeam's own artwork (mascot, welcome pages, story ideas) into assets/images/art.
//
//   node scripts/make-art.mjs            paints only the pictures that are missing
//   node scripts/make-art.mjs --redo     paints them all again
//   node scripts/make-art.mjs --only=home-hero,welcome-2   paints just these again
//
// With REPLICATE_API_TOKEN in .env.local it uses Replicate (FLUX Schnell, better quality).
// Without it, it uses Pollinations (free, about one picture a minute).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'assets', 'images', 'art');
fs.mkdirSync(out, { recursive: true });
const redo = process.argv.includes('--redo');
// --only name1,name2 paints just those pictures (again).
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice(7).split(',') : null;

const env = fs.existsSync(path.join(root, '.env.local')) ? fs.readFileSync(path.join(root, '.env.local'), 'utf8') : '';
const token = (process.env.REPLICATE_API_TOKEN || env.match(/^REPLICATE_API_TOKEN=(.*)$/m)?.[1] || '').trim();

const LUMA =
  'a tiny adorable round fluffy baby owl mascot with huge sparkly dark eyes and a happy smile, soft lavender and periwinkle feathers, cream belly, little pink cheeks, wearing a small sleepy nightcap with a golden star';
const STYLE =
  "whimsical children's picture book illustration, soft pastel colors, dreamy glow, painterly, highly detailed, cute, cozy, no text, no words, no letters";

// [file name, aspect ratio, width, height, prompt]
const ART = [
  ['home-hero', '4:5', 896, 1120, `wide dreamy landscape: a big soft pastel twilight sky with pink clouds filling the top half, below it a grassy hill with white daisies and seaside cliffs; in the lower middle, small in the picture, ${LUMA}, smiling happily with wings open, standing on a mossy rock, ${STYLE}`],
  ['welcome-1', '2:3', 768, 1152, `${LUMA}, sitting and reading a glowing open storybook in a cozy old library, floating golden stars and sparkles rising from the book, warm candle light, ${STYLE}`],
  ['welcome-2', '2:3', 768, 1152, `${LUMA}, small in the picture, standing on a winding stone path in an enchanted forest that splits in two towards a little fairytale castle, soft morning light, ${STYLE}`],
  ['welcome-3', '2:3', 768, 1152, `${LUMA}, curled up asleep on a fluffy pillow next to a sleeping child tucked in bed, big window with a crescent moon and stars, deep blue night, warm nightlight glow, ${STYLE}`],
  ['idea-moon', '3:2', 768, 512, `a friendly smiling crescent moon looking for a lost shiny button among clouds and stars, night sky, ${STYLE}`],
  ['idea-dragon', '3:2', 768, 512, `a small cute green baby dragon in pajamas yawning in a cozy cave lit by glowing mushrooms, ${STYLE}`],
  ['idea-treehouse', '3:2', 768, 512, `a magical treehouse library glowing with lanterns high in a giant oak tree at dusk, fireflies, ${STYLE}`],
  ['idea-kitten', '3:2', 768, 512, `a fluffy white kitten floating on a soft pink cloud above a sleepy village at sunset, ${STYLE}`],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function withPollinations(prompt, w, h) {
  for (let tries = 0; tries < 8; tries++) {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${700 + tries}&nologo=true`;
    const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) return Buffer.from(await res.arrayBuffer());
    const wait = Number(res.headers.get('retry-after')) || 15;
    console.log(`  busy, waiting ${wait}s`);
    await sleep((wait + 2) * 1000);
  }
  throw new Error('Pollinations stayed busy');
}

console.log(token ? 'Painting with Replicate…' : 'Painting with Pollinations (free, slow)…');
for (const [name, aspect, w, h, prompt] of ART) {
  const file = path.join(out, `${name}.jpg`);
  if (only && !only.includes(name)) continue;
  if (fs.existsSync(file) && !redo && !only) {
    console.log('skip', name);
    continue;
  }
  try {
    let image = null;
    if (token) {
      try {
        image = await withReplicate(prompt, aspect);
      } catch (e) {
        console.log(`  Replicate couldn't paint (${String(e).slice(0, 120)}); using Pollinations`);
      }
    }
    const free = !image;
    fs.writeFileSync(file, image ?? (await withPollinations(prompt, w, h)));
    console.log('saved', name);
    if (free) await sleep(47000); // the free limit: one picture every 45 seconds
  } catch (e) {
    console.log('failed', name, String(e));
  }
}
