import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasManualChanges, recoverManualDraft } from '../src/citizen-draft.js';

test('recovery preserves edited and deliberately cleared fields while refreshing unchanged fields', () => {
  const saved = { description: 'Primera versión del relato.', district: 'Llorente', address: 'Frente al parque', occurred: 'Ayer' };
  const local = { ...saved, description: 'Corrección pendiente 🏘️', occurred: '' };
  const incoming = { ...saved, address: '100 metros al norte del parque', occurred: 'Ayer a las 8' };
  const recovered = recoverManualDraft(local, saved, incoming);
  assert.equal(recovered.description, local.description);
  assert.equal(recovered.occurred, '');
  assert.equal(recovered.address, incoming.address);
  assert.ok(hasManualChanges(recovered, incoming));
  assert.ok(!hasManualChanges(incoming, incoming));
});
