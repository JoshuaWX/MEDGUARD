#!/usr/bin/env node
// Optimise raw media in website/media/ into web-ready derivatives in website/public/media/opt/.
// Usage: node scripts/optimise-media.mjs [--force]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const srcDir = join(root, 'media');
const srcVideos = join(srcDir, 'Videos');
const outDir = join(root, 'public', 'media', 'opt');
const force = process.argv.includes('--force');
mkdirSync(outDir, { recursive: true });

/** slug -> source filename (photos) */
const PHOTOS = {
  'family-sofa': 'pexels-joseph-oti-nyametease-2148147873-29941469.jpg',
  'mother-baby-warm': 'pexels-ayo-adams-988619507-20198649.jpg',
  'mother-baby-laugh': 'pexels-gabby-k-7114420.jpg',
  'mother-street': 'pexels-cardoso-lopes-lopes-2017574706-40592838.jpg',
  'family-home': 'pexels-karola-g-7195041.jpg',
  'chw-team': 'pexels-speakmediauganda-34185202.jpg',
  'hands-pills': 'pexels-ninthgrid-2149521550-30678215.jpg',
  'water-pills': 'pexels-polina-tankilevitch-3873170.jpg',
  pharmacist: 'hosnysalah-doctor-8264060_1920.jpg',
  'doctor-patient': 'ninthgrid-BsboLMESZg8-unsplash.jpg',
  'family-group': 'ninthgrid-aSur4FAk3dg-unsplash.jpg',
  'rural-home': 'pexels-seyhmuskino-30253167.jpg',
  'nurse-child': 'pexels-kampus-7551633.jpg',
  'health-worker-iv': 'pexels-darina-belonogova-7208638.jpg',
  'children-village': 'pexels-taiyesalawu-36450260.jpg',
  'clinic-desk': 'pexels-mk_photoz-2149411980-33127835.jpg',
  'clinic-pharmacy': 'pexels-mk_photoz-2149411980-33132346.jpg',
  'hand-capsules': 'pexels-towfiqu-barbhuiya-3440682-10994728.jpg',
};
const PHOTO_WIDTHS = [640, 1024, 1600];

/** slug -> { file, start, duration, maxWidth, crf } */
const VIDEOS = {
  'hero-family': { file: '4360-178617258_medium.mp4', start: 2, duration: 10, maxWidth: 1280, crf: 30 },
  'why-child': { file: '12245702_3840_2160_24fps.mp4', start: 1, duration: 9, maxWidth: 1280, crf: 30 },
  'step-handwash': { file: '855397-uhd_3840_2160_25fps.mp4', start: 1, duration: 8, maxWidth: 1280, crf: 30 },
  'step-pharmacy': { file: '135000-760679976_medium.mp4', start: 3, duration: 9, maxWidth: 1280, crf: 30 },
  'step-doctor': { file: '49808-458438856_medium.mp4', start: 1, duration: 9, maxWidth: 1280, crf: 30 },
  'timeline-tap': { file: '6581952-uhd_3840_2160_25fps.mp4', start: 2, duration: 8, maxWidth: 1280, crf: 30 },
  'city-skyline': { file: '313948_medium.mp4', start: 1, duration: 8, maxWidth: 1280, crf: 30 },
  'children-drawing': { file: '9692411-uhd_2160_3840_30fps.mp4', start: 1, duration: 8, maxWidth: 1280, crf: 30 },
};

const run = (args) => {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}`);
};
const kb = (path) => (statSync(path).size / 1024).toFixed(0);
const fresh = (path) => force || !existsSync(path);

let failures = 0;

for (const [slug, file] of Object.entries(PHOTOS)) {
  const src = join(srcDir, file);
  if (!existsSync(src)) { console.error(`missing photo: ${file}`); failures++; continue; }
  for (const width of PHOTO_WIDTHS) {
    const webp = join(outDir, `${slug}-${width}.webp`);
    const jpg = join(outDir, `${slug}-${width}.jpg`);
    if (fresh(webp)) run(['-i', src, '-vf', `scale=${width}:-2:flags=lanczos`, '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '78', webp]);
    if (fresh(jpg)) run(['-i', src, '-vf', `scale=${width}:-2:flags=lanczos`, '-map_metadata', '-1', '-q:v', '4', jpg]);
  }
  console.log(`photo ${slug}: ${kb(join(outDir, `${slug}-1600.webp`))} KB (1600 webp)`);
}

for (const [slug, cfg] of Object.entries(VIDEOS)) {
  const src = join(srcVideos, cfg.file);
  if (!existsSync(src)) { console.error(`missing video: ${cfg.file}`); failures++; continue; }
  const mp4 = join(outDir, `${slug}.mp4`);
  const poster = join(outDir, `${slug}.jpg`);
  if (fresh(mp4)) {
    run([
      '-ss', String(cfg.start), '-t', String(cfg.duration), '-i', src,
      '-an', '-vf', `scale='min(${cfg.maxWidth},iw)':-2:flags=lanczos,fps=24`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', String(cfg.crf), '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', mp4,
    ]);
  }
  if (fresh(poster)) {
    run(['-ss', '1', '-i', mp4, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', poster]);
  }
  const sizeKb = Number(kb(mp4));
  console.log(`video ${slug}: ${sizeKb} KB`);
  if (sizeKb > 3500) { console.error(`  ! ${slug} exceeds 3.5 MB — shorten duration or raise crf`); failures++; }
  if (!existsSync(poster)) { console.error(`  ! missing poster for ${slug}`); failures++; }
}

const total = readdirSync(outDir).reduce((sum, name) => sum + statSync(join(outDir, name)).size, 0);
console.log(`total optimised media: ${(total / 1024 / 1024).toFixed(1)} MB across ${readdirSync(outDir).length} files`);
if (failures) { console.error(`${failures} problem(s)`); process.exit(1); }
