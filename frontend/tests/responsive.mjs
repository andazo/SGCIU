// Run with npm run test:responsive after npx playwright install chromium webkit.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';

const sizes = [
  [320, 568],
  [390, 844],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1025, 768],
  [1152, 720],
  [1440, 900],
  [1920, 1080],
];
const long = 'Referencia'.repeat(20);
const facts = {
  distrito: 'Barrantes',
  direccion_exacta: long,
  descripcion_detallada: 'Ruido frente al parque. '.repeat(12),
  categoria_preliminar: 'obstruccion_via_publica',
};
const incident = {
  id: 10,
  created_at: new Date().toISOString(),
  ai_extracted_data: facts,
  ai_summary_text: long,
};
const session = {
  session_id: 'example',
  access_token: 'mock',
  registration_mode: 'anonymous',
  assistant_message: '¿Dónde ocurrió el incidente?',
};
const pattern = {
  id: 1,
  title: 'Reportes relacionados',
  signals: ['Misma calle'],
  incident_count: 2,
  average_similarity: 0.9,
  members: [
    { incident_id: 10, address: long, match_reason: 'Coincidencia de lugar', similarity_score: 0.91 },
  ],
};
const api = {
  '/v1/auth/me': { role: 'administrative', username: 'prueba.flores' },
  '/complaints': [incident],
  '/v1/incidents/clusters/recurrent': [pattern],
  '/v1/intake/sessions': session,
  '/v1/intake/sessions/example/manual': {
    ...session,
    manual_entry: true,
    is_complete: true,
    extracted_data: facts,
  },
  '/v1/intake/sessions/example/receipt': { ...incident, registration_mode: 'anonymous', summary: long },
  '/v1/internal-intake/sessions': { ...session, assistant_message: long },
  '/v1/operational/sessions': { ...session, messages: [{ role: 'assistant', content: long }] },
  '/v1/legal-rag/query': {
    answer: long,
    citations: [{ source_id: '1', document_title: long, excerpt: long }],
  },
  '/v1/reviews': [{ id: 2, status: 'pending', incident_id: 10, reason: long }],
  '/v1/incidents/10': incident,
};
const failures = [];
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
const url = server.resolvedUrls.local[0];

async function check(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    page.on('pageerror', (error) => failures.push(error.message));
    let finishReply;
    const pendingReply = new Promise((resolve) => {
      finishReply = resolve;
    });
    await page.route('**/*', async (route) => {
      const target = new URL(route.request().url());
      if (target.origin === new URL(url).origin) return route.continue();
      if (target.hostname !== 'localhost') return route.abort();
      if (target.pathname.endsWith('/example/messages')) {
        await pendingReply;
        return route.fulfill({
          json: {
            ...session,
            extracted_data: {},
            messages: [
              { role: 'user', content: route.request().postDataJSON().content },
              { role: 'assistant', content: 'Indique la ubicación del incidente.' },
            ],
          },
        });
      }
      return route.fulfill({ json: api[target.pathname] ?? [] });
    });
    const el = (selector) => page.locator(selector).first();
    const click = (selector) => el(selector).click();
    async function inspect(name, selector) {
      await el(selector).waitFor();
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const errors = await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const result = [];
          for (const node of document.querySelectorAll(
            'html,main,form,article,fieldset,.adminPanel,.adminTableWrap,.chatMessages,.chatBubble,.citizenTranscript,.filterDrawer.isOpen,.reviewDecision,.citizenWork,.citizenReceipt,.adminTop,.conversationShell',
          )) {
            if (node.clientWidth && node.scrollWidth > node.clientWidth + 2)
              result.push([node.className || node.tagName, node.scrollWidth, node.clientWidth]);
          }
          for (const node of document.querySelectorAll('.messageInput')) {
            if (node.offsetHeight > Math.max(49, window.innerHeight * 0.27))
              result.push('message input too tall');
          }
          if (document.getAnimations().length) result.push('animation with reduced motion');
          return result;
        });
        if (errors.length) failures.push([engine.name(), name, width, errors]);
        if (process.env.SHOTS && engine === chromium && [320, 768, 1024, 1440].includes(width)) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: process.env.SHOTS + '/' + name + width + '.png', fullPage: true });
        }
      }
    }
    await page.goto(url);
    await inspect('start', '.startReport');
    await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
    await inspect('zoom', '.startReport');
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await click('input[value=anonymous]');
    await click('.startActions button[type=submit]');
    const draft = 'Frente al parque de Flores. '.repeat(8);
    await el('#citizen-message').fill(draft);
    await inspect('chat', '#citizen-message');
    assert.equal(await el('#citizen-message').inputValue(), draft);
    await page.setViewportSize({ width: 375, height: 340 });
    await click('.composeActions button');
    await el('.analysisStatus').waitFor();
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(
      () => document.querySelector('.analysisMotion span').getAnimations().length > 0,
    );
    finishReply();
    await el('.citizenMessage.assistant').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await click('.manualSwitch');
    await inspect('manual', '.manualReport');
    await el('#manual-district').selectOption('Barrantes');
    await el('#manual-address').fill(facts.direccion_exacta);
    await el('#manual-description').fill(draft);
    await page.setViewportSize({ width: 320, height: 390 });
    await click('.citizenInfoButton');
    const tip = await el('.citizenTooltip').boundingBox();
    assert.ok(tip && tip.x >= 0 && tip.x + tip.width <= 320 && tip.y + tip.height <= 390);
    await page.keyboard.press('Escape');
    await click('.manualFormEnd button');
    await inspect('review', '.reportSummary');
    await click('#confirm-truth');
    await click('#confirm-consent');
    await click('.finalSubmit button');
    await inspect('receipt', '.citizenReceipt');
    await page.goto(url + 'admin');
    await inspect('login', '.authCard');
    await page.evaluate(() =>
      sessionStorage.setItem('sgciu.admin.auth', JSON.stringify({ access_token: 'mock' })),
    );
    await page.reload();
    await inspect('home', '.openRecord');
    await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
    await inspect('adminZoom', '.openRecord');
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await click('.filterLauncher');
    await inspect('filters', '.filterDrawer.isOpen');
    await page.keyboard.press('Escape');
    await click('.openRecord');
    await inspect('incident', '.incidentDetail');
    for (const [index, name, selector] of [
      [1, 'internal', '.chatBubble'],
      [3, 'queue', '.reviewQueueItem'],
      [4, 'groups', '.recurrentPatternCard'],
      [5, 'analytics', '.chatBubble'],
      [6, 'policy', '.policyQuery'],
    ]) {
      await page.locator('.adminNavList button').nth(index).click();
      await el(selector).waitFor();
      if (index === 3) {
        await click(selector);
        await el('.reviewDecision form').waitFor();
      }
      if (index === 6) {
        await click('.questionExamples button');
        await click('.policyQuery button[type=submit]');
        await el('.policyAnswer').waitFor();
      }
      await inspect(name, selector);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await click('.adminToggle');
    await page.setViewportSize({ width: 844, height: 390 });
    await click('.adminNavList button');
    await el('.adminStats').waitFor();
    console.log(engine.name(), 'finished');
  } finally {
    await browser.close();
  }
}
try {
  for (const engine of [chromium, webkit]) await check(engine);
  assert.deepEqual(failures, []);
} finally {
  await server.close();
}
