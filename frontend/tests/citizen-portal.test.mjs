import { test, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { createElement, act } from 'react';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, sessionStorage: dom.window.sessionStorage,
  HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: callback => { callback(); return 0; },
});
dom.window.HTMLElement.prototype.scrollTo = function () {};
const { createRoot } = await import('react-dom/client');
const bundle = await build({ entryPoints: [new URL('../src/CitizenPortal.jsx', import.meta.url).pathname], bundle: true,
  write: false, platform: 'node', format: 'esm', jsx: 'automatic', external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty', '.png': 'dataurl' }, define: { 'import.meta.env': '{}' },
});
const code = bundle.outputFiles[0].text.replace(/from (["'])(react(?:\/jsx-(?:dev-)?runtime)?|react-dom)\1/g,
  (_match, _quote, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { default: CitizenPortal } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const originalFetch = globalThis.fetch;
let root;
const SESSION = 'sgciu.citizen.intake.session', TOKEN = 'sgciu.citizen.intake.access';
const stored = () => ({ session_id: 'test-session', registration_mode: 'complete', manual_entry: true, is_complete: true,
  submitted: false, messages: [], extracted_data: { distrito: 'Llorente', direccion_exacta: 'Frente al parque',
    descripcion_detallada: 'Relato original de prueba.', fecha_hora_aproximada: 'Ayer' } });
const response = (status, data) => ({ status, ok: status < 400, json: async () => structuredClone(data) });
const button = text => [...document.querySelectorAll('button')].find(el => el.textContent.includes(text));
async function mount() {
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(CitizenPortal)));
}
async function click(text) { await act(async () => button(text).click()); }
async function input(id, value) {
  const el = document.getElementById(id);
  const prototype = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(el, value);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function submit(selector) {
  await act(async () => document.querySelector(selector).dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
}
function seed() { sessionStorage.setItem(SESSION, 'test-session'); sessionStorage.setItem(TOKEN, 'test-capability'); }
afterEach(async () => { if (root) await act(async () => root.unmount()); root = null; sessionStorage.clear(); globalThis.fetch = originalFetch; });
after(() => dom.window.close());

test('failed save and state recovery keep manual corrections and intentional deletions on the edit step', async () => {
  seed(); let data = stored(); let failSave = true;
  globalThis.fetch = async (_url, options) => {
    if (options.method === 'PUT') {
      if (failSave) return response(500, {});
      const payload = JSON.parse(options.body);
      data.extracted_data = { distrito: payload.district, direccion_exacta: payload.address,
        descripcion_detallada: payload.description, fecha_hora_aproximada: payload.occurred };
    }
    return response(200, data);
  };
  await mount(); await click('Corregir información');
  await input('manual-description', 'Corrección pendiente 🏘️ sin perder datos.');
  await input('manual-occurred', '');
  await submit('.manualReport');
  assert.ok(document.querySelector('[role="alert"]'));
  await click('Recuperar estado');
  assert.equal(document.getElementById('manual-description').value, 'Corrección pendiente 🏘️ sin perder datos.');
  assert.equal(document.getElementById('manual-occurred').value, '');
  assert.ok(!button('Enviar reporte a la municipalidad'));
  failSave = false;
  await submit('.manualReport');
  assert.ok(document.querySelector('.reportSummary').textContent.includes('Corrección pendiente'));
  assert.equal(document.getElementById('confirm-truth').checked, false);
});

test('receipt survives a component reload through the existing capability, without storing report text', async () => {
  seed(); let receipts = 0;
  globalThis.fetch = async url => {
    if (url.endsWith('/receipt')) { receipts++; return response(200, { id: 17, created_at: '2026-11-16T12:00:00Z', registration_mode: 'anonymous', summary: 'PRIVATE_REPORT_CANARY', requires_human_review: true }); }
    return response(200, { ...stored(), submitted: true });
  };
  await mount();
  assert.ok(document.querySelector('.citizenReceipt'));
  assert.equal(sessionStorage.getItem(TOKEN), 'test-capability');
  assert.ok(!Object.values(sessionStorage).join('').includes('PRIVATE_REPORT_CANARY'));
  await act(async () => root.unmount()); root = null;
  await mount();
  assert.equal(receipts, 2);
  assert.ok(document.querySelector('.receiptReference').textContent.includes('#17'));
  await click('Cerrar comprobante');
  assert.equal(sessionStorage.length, 0);
  assert.ok(!document.querySelector('.citizenReceipt'));
});

test('validation errors identify and focus the allowed field without exposing server text', async () => {
  seed();
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/submit')) return response(422, { detail: [
      { loc: ['body', 'email'], msg: '<script>PRIVATE_CANARY</script>', input: 'PRIVATE_CANARY', type: 'value_error' },
      { loc: ['body', '__proto__'], msg: 'PRIVATE_CANARY' },
    ] });
    if (url.endsWith('/receipt')) return response(404, {});
    return response(200, stored());
  };
  await mount();
  await act(async () => { document.getElementById('confirm-truth').click(); document.getElementById('confirm-consent').click(); });
  await submit('.finalReviewForm');
  const email = document.getElementById('contact-email');
  assert.equal(email.getAttribute('aria-invalid'), 'true');
  assert.equal(document.activeElement, email);
  assert.ok(email.getAttribute('aria-describedby').includes('contact-email-error'));
  assert.ok(document.getElementById('contact-email-error').textContent.includes('correo válido'));
  assert.ok(!document.body.textContent.includes('PRIVATE_CANARY'));
  await input('contact-email', 'persona@ejemplo.com');
  assert.equal(email.hasAttribute('aria-invalid'), false);
});

test('edits typed while a save is in flight stay editable instead of advancing to a stale summary', async () => {
  seed(); let finishSave;
  globalThis.fetch = async (_url, options) => {
    if (options.method === 'PUT') return new Promise(resolve => { finishSave = () => resolve(response(200, stored())); });
    return response(200, stored());
  };
  await mount(); await click('Corregir información');
  await submit('.manualReport');
  await input('manual-description', 'Corrección escrita mientras se guardaba la versión anterior.');
  await act(async () => finishSave());
  assert.ok(document.getElementById('manual-description').value.includes('mientras se guardaba'));
  assert.ok(!document.querySelector('.reportSummary'));
  assert.ok(document.querySelector('[role="status"]').textContent.includes('cambios pendientes'));
});

for (const mode of ['anonymous', 'complete']) {
  for (const manual of [true, false]) {
    test(`start ${mode} with ${manual ? 'manual form' : 'assistant'} only after confirming the choice`, async () => {
      const calls = [];
      globalThis.fetch = async (url, options) => {
        calls.push([url, JSON.parse(options.body)]);
        return response(200, { session_id: 'test', access_token: 'test', registration_mode: mode, assistant_message: '¿Qué ocurrió?' });
      };
      await mount();
      assert.equal(document.querySelector('input[name=privacy]:checked'), null);
      await act(async () => document.querySelector(`input[value="${mode}"]`).click());
      if (manual) await click('Formulario sin IA');
      assert.equal(calls.length, 0);
      await click('Continuar');
      assert.equal(calls.length, 1);
      assert.match(calls[0][0], /\/v1\/intake\/sessions$/);
      assert.deepEqual(calls[0][1], { registration_mode: mode });
      assert.ok(document.getElementById(manual ? 'manual-district' : 'citizen-message'));
      assert.equal(document.querySelector('[aria-current=step]').textContent, '2Detalles');
    });
  }
}
