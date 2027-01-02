import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request, citizenRequest, CITIZEN_TOKEN_KEY, clearCitizenSession, CITIZEN_SESSION_KEY, submissionPayload } from '../src/api.js';

test('blank contact fields become null and anonymous submissions discard contact', () => {
  const blank = submissionPayload('complete', { name: ' ', email: '', phone: '' }, true, true);
  assert.deepEqual(blank, { name: null, email: null, phone: null, truth_confirmation: true, data_usage_consent: true });
  const anonymous = submissionPayload('anonymous', { name: 'Private', email: 'private@example.com', phone: '88888888' }, true, true);
  assert.equal(anonymous.name, null);
  assert.equal(anonymous.email, null);
  assert.equal(anonymous.phone, null);
  assert.deepEqual(Object.keys(anonymous), ['name', 'email', 'phone', 'truth_confirmation', 'data_usage_consent']);
});

test('server bodies never become user-facing errors', async () => {
  const original = globalThis.fetch;
  const secret = 'PRIVATE_STACK_TRACE_AND_CREDENTIAL_CANARY';
  try {
    for (const status of [400, 401, 403, 404, 409, 413, 422, 429, 500, 503]) {
      globalThis.fetch = async () => ({ ok: false, status, text: async () => secret, json: async () => ({ detail: secret }) });
      await assert.rejects(request('/test'), error => error.status === status && !error.message.includes(secret));
    }
  } finally { globalThis.fetch = original; }
});

test('network failures do not expose implementation details', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error('SECRET_TRANSPORT_CONFIGURATION'); };
    await assert.rejects(request('/test'), error => error.message.includes('conexión') && !error.message.includes('SECRET'));
  } finally { globalThis.fetch = original; }
});

test('malformed successful responses do not expose parser excerpts', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('PRIVATE_RESPONSE_CANARY'); } });
    await assert.rejects(request('/test'), error => error.status === 502 && !error.message.includes('PRIVATE_RESPONSE_CANARY'));
  } finally { globalThis.fetch = original; }
});

test('citizen capability is sent only as a header and cleared with its session', async () => {
  const original = globalThis.fetch;
  const values = new Map([[CITIZEN_TOKEN_KEY, 'synthetic-capability'], [CITIZEN_SESSION_KEY, 'synthetic-session']]);
  globalThis.sessionStorage = { getItem: key => values.get(key), removeItem: key => values.delete(key) };
  try {
    globalThis.fetch = async (url, options) => {
      assert.ok(!url.includes('synthetic-capability'));
      assert.equal(options.headers['X-Intake-Token'], 'synthetic-capability');
      return { ok: true, status: 204 };
    };
    assert.equal(await citizenRequest('/test', { method: 'PATCH', body: '{}' }), null);
    clearCitizenSession();
    assert.equal(values.size, 0);
  } finally { globalThis.fetch = original; delete globalThis.sessionStorage; }
});

test('citizen access errors give report recovery instructions without asking for an account', async () => {
  const original = globalThis.fetch;
  globalThis.sessionStorage = { getItem: () => 'synthetic-capability' };
  try {
    for (const status of [401, 403, 404]) {
      globalThis.fetch = async () => ({ ok: false, status });
      await assert.rejects(citizenRequest('/v1/intake/sessions/test'), error =>
        error.message.includes('reporte') && !/cuenta|Inicie sesión/.test(error.message));
    }
  } finally { globalThis.fetch = original; delete globalThis.sessionStorage; }
});
