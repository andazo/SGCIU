export const EMPTY_MANUAL = Object.freeze({ description: '', district: '', address: '', occurred: '' });

export function manualFromSession(session) {
  const fields = session.extracted_data || {};
  return {
    description: fields.descripcion_detallada || '',
    district: fields.distrito || '',
    address: fields.direccion_exacta || '',
    occurred: fields.fecha_hora_aproximada || '',
  };
}

export function hasManualChanges(local, saved) {
  return Object.keys(EMPTY_MANUAL).some(key => local[key] !== saved[key]);
}

// An intentionally cleared field is an edit too. Never use truthiness to merge drafts.
export function recoverManualDraft(local, saved, incoming) {
  return Object.fromEntries(Object.keys(EMPTY_MANUAL).map(key => [
    key, local[key] !== saved[key] ? local[key] : incoming[key],
  ]));
}
