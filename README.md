# Moonbeam ✦ bedtime stories

**Try it:** [moonbeam-stories.vercel.app](https://moonbeam-stories.vercel.app)

[![Moonbeam: an open storybook with a cartoon picture on the left page and the chapter on the right (click to watch the demo)](docs/demo.jpg)](StoryMachine-Demo.mp4)

*Click the picture to watch the 15-second demo.*

A choose-your-own-adventure **bedtime story** app for kids (ages 3–8) and their parents. Give Luma the owl a little spark (a character, a place, a feeling or a first line), typed or **said out loud**, and several AIs work together:

- **The listener** ([Groq](https://groq.com), Whisper) turns a spoken idea into text. Hold the microphone button, describe the story you want, let go, and your words become the spark.
- **The writer** (a free AI model on [OpenRouter](https://openrouter.ai)) writes a gentle 5-chapter story, one chapter at a time. Your child can be the hero. Each chapter ends with three choices, and the story gets calmer and sleepier until a cozy "goodnight" ending.
- **Hero vs villain** (on by default): two different AI models take turns. The hero's storyteller writes chapters 1, 3 and 5; the villain's storyteller invents a cheeky, never-scary villain and writes chapters 2 and 4, each with its own hidden instructions. By the end, the villain becomes a friend.
- **The illustrator** ([Higgsfield](https://higgsfield.ai), Z-Image Turbo, about $0.015 a picture) paints a picture for every chapter from a one-line prompt the writer adds, in one cozy 2D cartoon picture-book style with simple dot-eyed faces (`src/lib/art-style.ts`; the moving clips and the app's own artwork use it too). If Higgsfield can't paint, [Replicate](https://replicate.com) (FLUX Schnell) steps in; there is deliberately no free painter, because the free ones paint realistic, odd-looking faces. Every picture has a brush button to paint it again.
- **The narrator** ([ElevenLabs](https://elevenlabs.io), eleven_v3) reads every chapter aloud in a warm, human voice when you tap **Read it to me**, including the choices ("the yellow button: …"), so children who can't read yet can still choose. The villain's chapters are read by a different, trickster voice. When ElevenLabs can't read (most often because the month's characters are used up), **Groq's Orpheus voice** reads instead (free, about 4–5 chapters a day), and after that the **device's own built-in voice** (free, no limits, more robotic).
- **The music**: the writer also names each chapter's mood (cozy, magical, adventurous, mysterious, silly or sleepy), and soft looping background music to match plays under the story, turning itself down while the narrator reads.
- **Make it move** ([Higgsfield](https://higgsfield.ai), Kling 2.5 Turbo Standard, about $0.16 a clip): turns a chapter's picture into a 5-second moving clip with a still camera and small, gentle movements. It plays on an endless loop in place of the picture, fading softly back into the picture at the end of each pass so the loop never jumps.

Built with Expo (React Native), so it runs on the web, tablets and phones, and hosted on [Vercel](https://vercel.com).

## Screens

| Screen | What it does |
| --- | --- |
| **Welcome** (first visit) | Three pages that introduce Luma, then ask for the child's first name (optional) |
| **Home** | "Hi, Emma!", a big *Create a new story* card, *Continue your story*, and four story ideas for tonight. On wide screens it uses two columns; every tab page scrolls inside the window, under a floating tab bar |
| **Create** | Pick a spark type, **hold to talk** or type an idea (or *Surprise me*), choose whether the child stars in it and whether a villain joins |
| **Story** | A real picture book: it opens on a cover ("Open the book"); on wide screens each chapter is a two-page spread (the picture edge to edge on the left, the words and choices on the right), on phones one page; pages turn in 3D around the spine, from a choice, the folded corners or the arrows. Choices and buttons are chunky candy buttons with sparkles. Also: Read it to me, Make it move, whose turn it was, the mood, music on/off, chapter dots. Parts in `src/components/book/` |
| **Library** | Every story made on this device, finished or not, to read again |
| **Profile** | Change the child's name, choose the narrator's voice (Matilda or George, with a sample), notes for grown-ups |

Stories and their pictures are saved only on the device (AsyncStorage / the browser's local storage).

## How it works

```
App
 ├─ POST /api/listen   → src/app/api/listen+api.ts  → Groq (whisper-large-v3-turbo)
 │                        the spoken idea → text
 ├─ POST /api/story    → src/app/api/story+api.ts   → OpenRouter (:free models)
 │                        hidden instructions (solo, hero or villain); returns chapter + choices
 │                        + picture prompt + mood (+ the villain)
 ├─ GET  /api/picture  → src/app/api/picture+api.ts → Higgsfield Z-Image Turbo, then Replicate,
 │                        prompts kept under 850 characters; PNGs shrunk to 960-wide JPEGs
 │                        paints the picture prompt, returns the image
 ├─ GET  /api/speak    → src/app/api/speak+api.ts   → ElevenLabs (eleven_v3, streamed),
 │                        then Groq Orpheus (WAV, 200 characters a piece, joined);
 │                        if both say no, the app uses the device voice (expo-speech)
 └─ POST/GET /api/video → src/app/api/video+api.ts  → Higgsfield (Kling 2.5 Turbo image-to-video)
                          uploads the picture, starts a clip, then reports when it's ready
```

- Keys stay on the server. The app only talks to its own routes.
- **Free models get busy**, so the server tries several in order, and asks again if a model writes something unusable. If every free model fails within 45 seconds, a cheap paid **backup** (Mistral Nemo, about $0.0001 a chapter from the OpenRouter credit) writes the chapter instead; set `OPENROUTER_BACKUP_MODEL=none` to stay free-only. If even that fails, the server goes round the free models again, and the app quietly asks once more before showing a message. The villain's storyteller starts with different models from the hero's (GLM, then Gemma) and only uses the hero's model if every other one is busy. The app itself never shows model names.
- **Every picture matches.** The first chapter also describes how the hero and world look, and that description, one shared seed and one art style go into every picture of the story.
- **If no painter can paint just now**, the page shows "The magic paintbrush is resting" with a countdown and asks again.
- **The music is original.** `scripts/make-music.mjs` composes the six looping pieces in `assets/audio` from simple synthesized instruments (pads, music-box bells, plucks, a soft drum): `node scripts/make-music.mjs` rebuilds them.
- **Moving clips** take a minute or two. Leaving the page is fine: the app keeps waiting and saves the clip on the page. Higgsfield keeps clips for about a week; after that the page shows the picture again with *Make it move again*.

## Setup

1. Install packages:

   ```
   npm install
   ```

2. Copy `.env.example` to `.env.local` (git-ignored, never committed) and fill in:

   ```
   OPENROUTER_API_KEY=your-openrouter-key
   REPLICATE_API_TOKEN=your-replicate-token
   ELEVENLABS_API_KEY=your-elevenlabs-key
   GROQ_API_KEY=your-groq-key
   HIGGSFIELD_API_KEY=your-higgsfield-key-id
   HIGGSFIELD_API_SECRET=your-higgsfield-key-secret
   ```

   - The ElevenLabs key only needs the Text to Speech permission. Spoken audio uses ElevenLabs credits (about one credit per character), so each chapter's audio is cached for replays.
   - The Groq key also gives the backup voice, Canopy Labs' Orpheus. Its terms must be accepted once by the Groq account owner, at console.groq.com/playground?model=canopylabs%2Forpheus-v1-english. Its free limits are small (about 3,600 characters a day).
   - The Higgsfield key also paints the pictures (about $0.015 each). Replicate is an optional backup painter and needs billing set up (replicate.com → Account → Billing).
   - Higgsfield keys come from console.higgsfield.ai, in two parts (an ID and a secret). It's pay-as-you-go: each finished clip is charged to the account's balance (failed clips are not). Without a key, *Make it move* says it isn't set up yet and everything else works.

3. Start it:

   ```
   npm run web
   ```

   Then open http://localhost:8081. For phones, run `npm start` and scan the QR code with Expo Go. Hold-to-talk asks for the microphone the first time.

## Hosting on Vercel

The live site runs on Vercel, using Expo's server adapter:

- `vercel.json` builds with `expo export -p web` and sends every request to `api/index.ts`, which runs the Expo Router server (the pages and the `src/app/api` routes).
- The API keys are Vercel **environment variables** (marked sensitive), never in the code or the website files; `.vercelignore` keeps `.env` files from ever being uploaded.
- The project is linked to this GitHub repository, so every push to `main` publishes a new version. `vercel deploy --prod` publishes the working folder directly.

## The app's own artwork

Luma and the other pictures in `assets/images/art` were painted by Higgsfield in the same cartoon style with `scripts/make-art.mjs`. To repaint them all:

```
node scripts/make-art.mjs --redo
```

or just some: `node scripts/make-art.mjs --only=home-hero,welcome-2`.

## Project layout

| Path | What it is |
| --- | --- |
| `src/app/_layout.tsx` | Fonts, saved data, and the welcome-or-app switch |
| `src/app/welcome.tsx` | The three welcome pages |
| `src/app/(tabs)/` | Home, Create, Library and Profile, with the floating tab bar |
| `src/app/story/[id].tsx` | The story reader: the cover, spreads or single pages, and the 3D page turn |
| `src/components/book/` | The storybook's pages (`pages.tsx`), candy buttons and sparkles (`candy.tsx`), paper, scalloped edges and folded corners (`paper.tsx`) |
| `src/app/api/listen+api.ts` | The listener: Groq Whisper speech-to-text |
| `src/app/api/story+api.ts` | The writers: hidden instructions (solo, hero, villain), OpenRouter call, model fallback, mood |
| `src/app/api/picture+api.ts`, `src/lib/art-style.ts` | The illustrator (Higgsfield, then Replicate) and Moonbeam's one art style |
| `src/app/api/speak+api.ts` | The narrator: ElevenLabs speech (streamed), with Groq Orpheus as the backup voice |
| `src/app/api/video+api.ts` | The animator: Higgsfield picture-to-video |
| `src/lib/use-spark-listener.ts`, `src/components/talk-button.tsx` | Hold-to-talk recording and its button |
| `src/lib/narration.ts`, `src/lib/use-narrator.ts`, `src/lib/voices.ts` | What the narrator says for a page, the audio player, and the voices |
| `src/lib/use-mood-music.ts`, `scripts/make-music.mjs`, `assets/audio/` | The mood music player, its composer, and the six pieces |
| `src/components/moving-picture.tsx` | *Make it move* and the clip player |
| `src/lib/library.ts` | Saved stories, the child's name, settings and saved pictures |
| `src/lib/use-story-writer.ts` | Asks for each next chapter and saves it |
| `src/lib/api.ts` | The address of the server routes (the dev server's, on a phone) |
| `src/components/` | Buttons, backgrounds, the chapter picture, story covers |
| `src/constants/book.ts` | Colours, fonts and shapes of the Moonbeam look |
| `api/index.ts`, `vercel.json`, `.vercelignore` | Hosting on Vercel |
| `StoryMachine-Demo.mp4`, `docs/demo.jpg` | The demo video and its preview picture |
