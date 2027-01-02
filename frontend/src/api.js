export const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? 'http://localhost:8000';
export const CITIZEN_SESSION_KEY = 'sgciu.citizen.intake.session';
export const CITIZEN_TOKEN_KEY = 'sgciu.citizen.intake.access';

const CITIZEN_ERRORS = {
  401: 'La sesión de su reporte ya no está disponible. Puede iniciar un nuevo reporte con el borrador disponible.',
  403: 'No se pudo verificar el acceso a este reporte en esta pestaña. Puede iniciar un nuevo reporte con el borrador disponible.',
  404: 'La sesión de su reporte venció o ya no está disponible. Puede iniciar un nuevo reporte con el borrador disponible.',
  409: 'El reporte cambió o ya fue enviado. Recupere su estado antes de volver a enviar.',
  422: 'Hay datos que necesitan corrección. Revise los campos indicados antes de continuar.',
  429: 'Se alcanzó el límite temporal de solicitudes. Espere un momento y vuelva a intentarlo.',
};

// Only these field names and our own messages may cross the error boundary.
const CITIZEN_FIELDS = Object.freeze({
  description: 'Describa los hechos con entre 10 y 8.000 caracteres, sin contar espacios al inicio o al final.',
  district: 'Seleccione San Joaquín, Barrantes o Llorente.',
  address: 'Indique un punto de referencia de entre 5 y 500 caracteres, sin contar espacios al inicio o al final.',
  occurred: 'Use hasta 200 caracteres para indicar cuándo ocurrió.',
  content: 'Escriba un mensaje de entre 1 y 8.000 caracteres.',
  name: 'Use hasta 120 caracteres para el nombre o deje el campo vacío.',
  email: 'Escriba un correo válido, como nombre@ejemplo.com, o deje el campo vacío.',
  phone: 'Use hasta 40 caracteres para el teléfono o deje el campo vacío.',
  truth_confirmation: 'Confirme la veracidad según su conocimiento para enviar el reporte.',
  data_usage_consent: 'Confirme el uso institucional de los datos para enviar el reporte.',
});

export function citizenFieldErrors(payload, path) {
  const allowed = path.endsWith('/manual') ? ['description', 'district', 'address', 'occurred']
    : path.endsWith('/submit') ? ['name', 'email', 'phone', 'truth_confirmation', 'data_usage_consent']
      : path.endsWith('/messages') ? ['content'] : [];
  const errors = {};
  if (!Array.isArray(payload?.detail)) return errors;
  for (const item of payload.detail.slice(0, 20)) {
    const loc = item?.loc;
    if (Array.isArray(loc) && loc.length === 2 && loc[0] === 'body' && allowed.includes(loc[1])) {
      errors[loc[1]] = CITIZEN_FIELDS[loc[1]];
    }
  }
  return errors;
}

export class RequestError extends Error {
  constructor(status, context = 'institutional', fieldErrors = {}) {
    const messages = {
      401: 'Su sesión terminó. Inicie sesión de nuevo para continuar.',
      403: 'Su cuenta no tiene permiso para realizar esta acción.',
      404: 'El registro o la sesión ya no está disponible. Vuelva a iniciar el proceso.',
      409: 'El registro cambió o ya fue enviado. Actualice la información antes de continuar.',
      413: 'El texto es demasiado extenso. Redúzcalo antes de volver a enviar.',
      422: 'Revise los campos y las confirmaciones antes de continuar.',
      429: 'Se alcanzó el límite temporal de solicitudes. Espere un minuto y vuelva a intentarlo.',
    };
    super((context === 'citizen' && CITIZEN_ERRORS[status]) || messages[status] || 'No se pudo completar la operación. Conserve su información y vuelva a intentarlo.');
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

// Never display arbitrary response bodies: they can contain stack traces or untrusted text.
export async function request(path, options = {}, context = 'institutional') {
  let response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    response = await fetch(API_BASE_URL + path, { ...options, signal: options.signal || controller.signal });
    if (!response.ok) {
      let fields = {};
      if (response.status === 422 && context === 'citizen') {
        try { fields = citizenFieldErrors(await response.json(), path); } catch { /* Unreadable errors stay generic. */ }
      }
      const failure = new RequestError(response.status, context, fields);
      if (response.status === 422 && context === 'citizen' && !Object.keys(fields).length) {
        failure.message = 'No se pudieron validar los datos. Revise el formulario y vuelva a intentarlo; su texto permanece aquí.';
      }
      throw failure;
    }
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch (failure) {
      if (failure.name === 'AbortError') throw failure;
      throw new RequestError(502);
    }
  } catch (failure) {
    if (failure instanceof RequestError) throw failure;
    if (failure.name === 'AbortError') throw new Error('La respuesta está tardando demasiado. Recupere el estado antes de volver a enviar.');
    throw new Error('No se pudo conectar con el servicio. Revise su conexión y vuelva a intentarlo.');
  } finally {
    clearTimeout(timeout);
  }
}

export function citizenRequest(path, options = {}) {
  return request(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'X-Intake-Token': sessionStorage.getItem(CITIZEN_TOKEN_KEY) || '' },
  }, 'citizen');
}

export function clearCitizenSession() {
  sessionStorage.removeItem(CITIZEN_SESSION_KEY);
  sessionStorage.removeItem(CITIZEN_TOKEN_KEY);
}

export function submissionPayload(mode, contact, truth, consent) {
  const optional = value => typeof value === 'string' && value.trim() ? value.trim() : null;
  return {
    name: mode === 'anonymous' ? null : optional(contact.name),
    email: mode === 'anonymous' ? null : optional(contact.email),
    phone: mode === 'anonymous' ? null : optional(contact.phone),
    truth_confirmation: truth,
    data_usage_consent: consent,
  };
}
