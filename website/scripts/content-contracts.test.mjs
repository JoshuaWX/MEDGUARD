import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

// The homepage is composed of section components; check every file that renders on it.
const readHomepage = async () => {
  const sectionDir = new URL('../src/components/home/', import.meta.url);
  const sections = (await readdir(sectionDir)).filter((name) => name.endsWith('.astro')).sort();
  const parts = await Promise.all([
    read('../src/pages/index.astro'),
    read('../src/components/PrototypeDownload.astro'),
    ...sections.map((name) => read(`../src/components/home/${name}`)),
  ]);
  return parts.join('\n');
};

test('homepage explains the complete warning-to-care training pathway', async () => {
  const homepage = await readHomepage();
  const required = [
    'Starting with cholera in Kwara',
    'From a health warning',
    'to the right care.',
    'MedGuard is an Android app being built in Nigeria.',
    'Historical Android training prototype',
    'See the training prototype',
    'Explore a pilot',
    'Share a suggestion',
    'Prototype. Awareness only. Not diagnosis.',
    'Implemented locally',
    'Required before live use',
    '15 discovery interviews',
    'Clinical and public-health review',
    'The next milestone',
    '80%',
    'SMS and USSD',
  ];

  for (const phrase of required) {
    assert.ok(homepage.includes(phrase), `Missing required homepage phrase: ${phrase}`);
  }
});

test('homepage does not make prohibited unqualified claims', async () => {
  const homepage = (await readHomepage()).toLowerCase();
  const prohibited = [
    'predicts outbreaks',
    'best solution',
    'real-time nationwide alerts',
    'life-saving',
    'proven impact',
    'proven surveillance',
    'helps authorities respond before diseases spread',
  ];

  for (const phrase of prohibited) {
    assert.equal(homepage.includes(phrase), false, `Unsupported claim found: ${phrase}`);
  }
});

test('the Android prototype download is clearly labelled and uses the approved external destination', async () => {
  const download = await read('../src/components/PrototypeDownload.astro');
  const layout = await read('../src/layouts/BaseLayout.astro');
  assert.match(download, /Download Android prototype/);
  assert.match(download, /Android APK/);
  assert.match(download, /Google Drive/);
  assert.match(download, /Prototype\. Awareness only\. Not diagnosis\./);
  assert.match(download, /https:\/\/drive\.google\.com\/drive\/folders\/1_7eQvcWuw3TwA6MQvGofCgl22solBN65/);
  assert.match(download, /rel="noopener noreferrer"/);
  assert.match(layout, /operatingSystem: 'Android'/);
  assert.doesNotMatch(layout, /Android, iOS/);
});

test('atlas contains all 36 Nigerian states and the FCT', async () => {
  const atlas = JSON.parse(await read('../src/data/nigeria-adm1.json'));
  assert.equal(atlas.states.length, 37);
  assert.equal(new Set(atlas.states.map((area) => area.name)).size, 37);
  assert.ok(atlas.states.some((area) => area.name === 'Abuja Federal Capital Territory'));
  assert.match(atlas.attribution.license, /CC BY 4\.0/);
  assert.match(`${atlas.attribution.name} ${atlas.attribution.source}`, /geoBoundaries/i);
});

test('inquiry UI warns against sharing health information', async () => {
  const inquiry = await read('../src/components/InquiryForm.astro');
  assert.match(inquiry, /not included personal health information/i);
  assert.match(inquiry, /pilot/);
  assert.match(inquiry, /product_feedback/);
  assert.match(inquiry, /community_idea/);
});

test('evidence facts stay dated, sourced and separate from MedGuard impact', async () => {
  const evidence = await read('../src/components/home/WhyPanel.astro');
  for (const phrase of ["count: '41'", "count: '27'", '10,837', '2024', 'World Bank and ITU', 'GSMA', 'WHO situation report', 'not MedGuard results']) {
    assert.ok(evidence.includes(phrase), `Missing evidence fact: ${phrase}`);
  }
  assert.match(evidence, /data\.worldbank\.org/);
  assert.match(evidence, /gsma\.com/);
  assert.match(evidence, /who\.int/);
});

test('prototype proof uses only privacy-safe synthetic renders', async () => {
  const proof = await read('../src/components/PrototypeProof.astro');
  assert.match(proof, /synthetic interface studies/i);
  assert.match(proof, /no real people, locations, health data, or device identifiers/i);
  for (const id of ['home', 'news', 'outlook', 'signals', 'care']) {
    await access(new URL(`../public/prototype/${id}.svg`, import.meta.url));
    for (const extension of ['avif', 'webp', 'png']) {
      await access(new URL(`../public/prototype/${id}.${extension}`, import.meta.url));
    }
  }
});

test('human context carousel carries direct Commons attribution and avoids false MedGuard association', async () => {
  const context = await read('../src/components/HumanContext.astro');
  assert.match(context, /Wikimedia Commons/);
  assert.match(context, /CC BY 2.0/);
  assert.match(context, /CC BY-SA 4.0/);
  assert.match(context, /medical-mission/);
  assert.match(context, /vaccination-team/);
  assert.match(context, /Image credits/);
  assert.doesNotMatch(context, /MedGuard partner|MedGuard user|MedGuard outcome/i);
  for (const id of ['vaccination-outreach', 'health-workers-masaka', 'medical-mission', 'vaccination-team', 'nigerian-nurse']) {
    for (const extension of ['avif', 'webp', 'jpg']) {
      await access(new URL(`../public/context/${id}.${extension}`, import.meta.url));
    }
  }
});

test('visual proof components preserve keyboard alternatives and the splash brand mark', async () => {
  const rail = await read('../src/components/HumanContext.astro');
  const delivery = await read('../src/components/ProductShowcase.astro');
  const brand = await read('../src/components/Brand.astro');
  assert.match(rail, /data-context-previous/);
  assert.match(rail, /data-context-next/);
  assert.match(rail, /ArrowLeft/);
  assert.match(delivery, /role="tablist"/);
  assert.match(delivery, /Working now/);
  assert.match(delivery, /Pilot next/);
  assert.match(brand, /medguard-splash\.png/);
  await access(new URL('../public/brand/medguard-splash.png', import.meta.url));
});

test('desktop visual enhancements preserve the CSS-only mobile path', async () => {
  const rail = await read('../src/components/HumanContext.astro');
  const atmosphere = await read('../src/components/HeroAtmosphere.astro');
  const eligibility = await read('../src/scripts/desktop-effects.ts');
  const gallery = await read('../src/scripts/photo-gallery.ts');
  assert.match(eligibility, /\(min-width: 961px\) and \(pointer: fine\)/);
  assert.match(eligibility, /prefers-reduced-motion: reduce/);
  assert.match(eligibility, /deviceMemory/);
  assert.match(eligibility, /saveData/);
  assert.match(rail, /mountDesktopEffect/);
  assert.match(rail, /await import\('\.\.\/scripts\/photo-gallery'\)/);
  assert.match(gallery, /from 'three'/);
  assert.match(atmosphere, /mountDesktopEffect/);
  assert.doesNotMatch(atmosphere, /import\('three'\)/);
});

test('pilot brief separates working code, validation, partners, and funding use', async () => {
  const pilot = (await read('../src/pages/pilot.astro')).toLowerCase();
  for (const phrase of ['what works locally, what needs validation, and what requires a partner', 'medguard has no formal institutional partners yet', 'in the prototype', 'to validate', 'requires collaboration', 'what funding unlocks', '15 discovery interviews', '100% danger-sign routing']) {
    assert.ok(pilot.includes(phrase), `Missing pilot-brief boundary: ${phrase}`);
  }
  for (const phrase of ['proven impact', 'funded by', 'partnered with', 'lives saved', 'predicts outbreaks', 'nationwide real-time alerts']) {
    assert.equal(pilot.includes(phrase), false, `Unsupported pilot claim found: ${phrase}`);
  }
});

test('website copy uses plain sentences without dash or dot separators', async () => {
  const files = [
    '../src/pages/index.astro',
    '../src/pages/how-it-works.astro',
    '../src/pages/pilot.astro',
    '../src/pages/safety.astro',
    '../src/pages/privacy.astro',
    '../src/pages/terms.astro',
    '../src/pages/404.astro',
    '../src/data/faq.ts',
    '../src/layouts/BaseLayout.astro',
    '../src/components/SiteHeader.astro',
    '../src/components/SiteFooter.astro',
    '../src/components/PageHero.astro',
    '../src/components/PrototypeDownload.astro',
    '../src/components/WaitlistForm.astro',
    '../src/components/InquiryForm.astro',
    '../src/components/home/Hero.astro',
    '../src/components/home/WhyPanel.astro',
    '../src/components/home/Steps.astro',
    '../src/components/home/Timeline.astro',
    '../src/components/home/Roadmap.astro',
    '../src/components/home/AppShowcase.astro',
    '../src/components/home/Partners.astro',
    '../src/components/home/SafetyBand.astro',
    '../src/components/home/Faq.astro',
    '../src/components/home/SignupTabs.astro',
  ];
  for (const file of files) {
    const source = await read(file);
    for (const mark of ['\u2014', '\u2013', '\u00b7']) {
      assert.equal(source.includes(mark), false, `Separator "${mark}" found in ${file}`);
    }
  }
});

test('why panel content stays visible without javascript', async () => {
  const css = await read('../src/styles/global.css');
  assert.doesNotMatch(css, /^\s*\.why__q\s*\{[^}]*opacity:\s*0;/m, 'Questions hide without js-motion');
  assert.doesNotMatch(css, /^\s*\.why__closing \.wyw\s*\{[^}]*opacity:\s*0;/m, 'Closing line hides without js-motion');
  assert.doesNotMatch(css, /^\s*\.why__stats\s*\{[^}]*opacity:\s*0;/m, 'Stats hide without js-motion');
  assert.doesNotMatch(css, /^\s*\.wyw\s*\{[^}]*rgb\(255 255 255 \/ 22%\)/m, 'Heading words dim without js-motion');
  assert.match(css, /html\.js-motion \.why__q\b/);
  assert.match(css, /html\.js-motion \.why__closing \.wyw\b/);
  assert.match(css, /html\.js-motion \.why__stats\b/);
  assert.match(css, /html\.js-motion \.wyw\b/);
});

test('clinical review claims stay accurate for the training build', async () => {
  const faq = await read('../src/data/faq.ts');
  const safety = await read('../src/pages/safety.astro');
  const pilot = await read('../src/pages/pilot.astro');
  assert.doesNotMatch(faq, /clinicians have reviewed/i);
  assert.match(faq, /needs? independent clinical review/i);
  assert.doesNotMatch(safety, /reviewed care check/i);
  assert.doesNotMatch(pilot, /reviewed urgent care route/i);
});

test('every replay stage and trust step names its training context', async () => {
  const timeline = await read('../src/components/home/Timeline.astro');
  const stageLines = timeline.split('\n').filter((line) => /^\s*\{\s*title:/.test(line));
  assert.equal(stageLines.length, 6);
  for (const line of stageLines) {
    assert.match(line, /training|simulated/i, `Replay stage lacks training qualifier: ${line.slice(0, 60)}`);
  }
  const steps = await read('../src/components/home/Steps.astro');
  assert.match(steps, /In a live pilot/i);
  assert.match(steps, /simulated/i);
  assert.doesNotMatch(steps, /verified response point/i);
  const showcase = await read('../src/components/home/AppShowcase.astro');
  assert.match(showcase, /training response point/i);
});

test('subscribe handoff clears stored email and does not override the inquiry tab', async () => {
  const header = await read('../src/components/SiteHeader.astro');
  const signup = await read('../src/components/home/SignupTabs.astro');
  assert.match(header, /sessionStorage\.removeItem\('medguard:subscribe-email'\)/);
  assert.match(header, /waitlistEmail\.focus\(/);
  assert.doesNotMatch(header, /consent \?\? waitlistEmail/);
  assert.match(signup, /location\.hash !== '#inquiry'/);
});

test('small screen stat counters wait until they are scrolled into view', async () => {
  const why = await read('../src/components/home/WhyPanel.astro');
  assert.match(why, /new IntersectionObserver/);
  assert.doesNotMatch(why, /stats\?\.classList\.add\('is-visible'\);\s*countUp\(\);\s*return;/);
});

test('app showcase and steps use real app screenshots', async () => {
  const showcase = await read('../src/components/home/AppShowcase.astro');
  const steps = await read('../src/components/home/Steps.astro');
  for (const name of ['app-home.png', 'app-updates.png', 'app-area.png', 'app-care.png', 'app-response.png']) {
    assert.ok(showcase.includes(`/media/app/${name}`), `Missing real app screen in showcase: ${name}`);
  }
  assert.equal(showcase.includes('/prototype/'), false, 'Showcase still points at old prototype renders');
  for (const name of ['app-updates.png', 'app-care-step2.png', 'app-response.png']) {
    assert.ok(steps.includes(`/media/app/${name}`), `Missing real app screen in steps: ${name}`);
  }
  assert.equal(steps.includes('/prototype/'), false, 'Steps still point at old prototype renders');
  for (const name of ['app-home.png', 'app-updates.png', 'app-area.png', 'app-care.png', 'app-care-step2.png', 'app-response.png']) {
    await access(new URL(`../public/media/app/${name}`, import.meta.url));
  }
});
