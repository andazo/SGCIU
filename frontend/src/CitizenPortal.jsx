import { useEffect, useRef, useState } from 'react';
import logoFlores from '../branding/logoFlores.png';
import { AnalysisStatus, CitizenField, CitizenIcon, InfoTip, ReportSummary } from './CitizenUI';
import './citizen-base.css';
import './citizen-enhancements.css';
import './report.css';
import { ArrowRight, PhoneCall, UserRound, ShieldCheck, MessagesSquare, ClipboardPenLine, MapPin } from 'lucide-react';
import { citizenRequest, clearCitizenSession, CITIZEN_SESSION_KEY, CITIZEN_TOKEN_KEY, submissionPayload } from './api';
import { EMPTY_MANUAL, hasManualChanges, manualFromSession, recoverManualDraft } from './citizen-draft';

const DISTRICTS = ['San Joaquin', 'Barrantes', 'Llorente'];
const EMPTY_CONTACT = { name: '', email: '', phone: '' };
const FIELD_TARGETS = Object.freeze({
  district: 'manual-district', address: 'manual-address', occurred: 'manual-occurred', description: 'manual-description',
  content: 'citizen-message', name: 'contact-name', email: 'contact-email', phone: 'contact-phone',
  truth_confirmation: 'confirm-truth', data_usage_consent: 'confirm-consent',
});

function printableDate(value) {
  return new Intl.DateTimeFormat('es-CR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Costa_Rica' }).format(new Date(value));
}

function Receipt({ receipt, onNew }) {
  const [copied, setCopied] = useState('');
  const titleRef = useRef(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const text = `SGCIU · Municipalidad de Flores\nComprobante #${receipt.id}\nRecibido: ${printableDate(receipt.created_at)}\nModalidad: ${receipt.registration_mode === 'anonymous' ? 'Anónima' : 'Con opción de contacto'}\n\n${receipt.summary || ''}\n\nEste comprobante confirma la recepción del reporte; no garantiza atención inmediata.`;
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `SGCIU-comprobante-${receipt.id}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="citizenReceipt receiptEdition" aria-labelledby="receipt-title" tabIndex={-1}>
    <header className="receiptHero">
      <div className="receiptMark" aria-hidden="true"><CitizenIcon name="check" /></div>
      <div><h1 id="receipt-title" ref={titleRef} tabIndex={-1}>Su reporte fue recibido</h1><p>Gracias por compartir información sobre su comunidad.</p></div>
      <span className="receiptConfirmed"><CitizenIcon name="document" />Registro confirmado</span>
    </header>
    <div className="receiptBody">
      <div className="receiptReference"><div><span>Número de reporte</span><strong>#{receipt.id}</strong></div><p>Conserve esta referencia y descargue su comprobante.</p></div>
      <dl className="receiptMeta"><div><dt><CitizenIcon name="clock" />Fecha de recepción</dt><dd>{printableDate(receipt.created_at)}</dd></div><div><dt><CitizenIcon name="shield" />Modalidad</dt><dd>{receipt.registration_mode === 'anonymous' ? 'Anónima · sin datos de contacto' : 'Con opción de contacto'}</dd></div></dl>
      <section className="receiptAccount"><h2>Información recibida</h2><p className="receiptSummary">{receipt.summary}</p></section>
      <div className="receiptNext"><CitizenIcon name="info" /><div><h2>¿Qué sigue?</h2><p>El reporte quedó registrado para su gestión municipal. {receipt.requires_human_review ? 'La información necesita revisión del personal municipal. ' : ''}Este registro no confirma una intervención ni garantiza un plazo de respuesta.</p><p>Si hay peligro inmediato, llame al <a href="tel:911">9-1-1</a>.</p></div></div>
      <div className="citizenButtonRow"><button type="button" onClick={download}><CitizenIcon name="download" />Descargar comprobante</button><button className="secondaryButton" type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied('Comprobante copiado.'); } catch { setCopied('No se pudo copiar. Puede descargar el comprobante.'); } }}><CitizenIcon name="copy" />Copiar comprobante</button></div>
      <p role="status">{copied}</p>
      <p className="receiptSessionNote">Puede recargar esta pestaña para recuperar el comprobante mientras la sesión esté vigente, hasta 24 horas desde que inició el reporte. Descárguelo antes de cerrar la pestaña o comenzar otro reporte.</p>
      <button className="ghostButton" type="button" onClick={onNew}>Cerrar comprobante y registrar otro incidente</button>
      <p className="privacyHint"><CitizenIcon name="shield" />La copia incluye el relato del incidente. Guárdela en un lugar privado.</p>
    </div>
  </section>;
}

export default function CitizenPortal() {
  const [session, setSession] = useState(null);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [draft, setDraft] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const [manual, setManual] = useState(EMPTY_MANUAL);
  const [privacy, setPrivacy] = useState('');
  const [guided, setGuided] = useState(true);
  const [manualMode, setManualMode] = useState(false);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState('restore');
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [truth, setTruth] = useState(false);
  const [consent, setConsent] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const headingRef = useRef(null);
  const transcriptRef = useRef(null);
  const messageInputRef = useRef(null);
  const keepAtEnd = useRef(true);
  const requestLock = useRef(false);
  const savedManual = useRef(EMPTY_MANUAL);
  const currentManual = useRef(EMPTY_MANUAL);
  const errorRef = useRef(null);

  function updateManual(value) {
    currentManual.current = value;
    setManual(value);
  }
  function editManual(key, value) {
    updateManual({ ...currentManual.current, [key]: value });
    clearFieldError(key);
  }
  function clearFieldError(key) {
    setFieldErrors(previous => { const next = { ...previous }; delete next[key]; return next; });
  }
  function applySession(data, { preserveManual = false, recovery = false } = {}) {
    setSession(data);
    const incoming = data.manual_entry ? manualFromSession(data) : EMPTY_MANUAL;
    if (preserveManual && manualMode) {
      const recovered = recoverManualDraft(currentManual.current, savedManual.current, incoming);
      savedManual.current = incoming;
      updateManual(recovered);
      const unsaved = hasManualChanges(recovered, incoming);
      setManualMode(true);
      setStep(unsaved ? 2 : (data.is_complete ? 3 : 2));
      setTruth(false); setConsent(false);
      if (recovery) setNotice(unsaved ? 'Se recuperó la versión guardada y se conservaron sus cambios pendientes. Revise el formulario antes de continuar.' : 'Se recuperó la versión guardada del reporte. Revísela antes de enviarla.');
      else if (unsaved) setNotice('Se preparó el resumen de la versión enviada, pero todavía tiene cambios pendientes. Revise el formulario antes de continuar.');
      return;
    }
    setManualMode(Boolean(data.manual_entry));
    if (data.manual_entry) {
      savedManual.current = incoming;
      updateManual(incoming);
    }
    setStep(data.is_complete ? 3 : 2);
  }
  async function recoverReceipt(id) {
    const saved = await citizenRequest(`/v1/intake/sessions/${id}/receipt`);
    setReceipt(saved);
    // Keep only the existing session capability so a reload can recover the receipt.
    // The server expires it after 24 hours; report text stays out of browser storage.
    setDraft(''); setContact(EMPTY_CONTACT); setSession(null);
    updateManual(EMPTY_MANUAL); savedManual.current = EMPTY_MANUAL;
  }
  useEffect(() => {
    let cancelled = false;
    const id = sessionStorage.getItem(CITIZEN_SESSION_KEY);
    async function restore() {
      if (!id) { setBusy(''); return; }
      try {
        const data = await citizenRequest(`/v1/intake/sessions/${id}`);
        if (cancelled) return;
        if (data.submitted) await recoverReceipt(id);
        else { applySession(data); setNotice('Se recuperó la conversación. Por privacidad, los datos de contacto y las confirmaciones deben completarse de nuevo.'); }
      } catch (failure) {
        if (!cancelled) {
          if (failure.status === 404) clearCitizenSession();
          setError(failure.message); setErrorStatus(failure.status);
        }
      } finally { if (!cancelled) setBusy(''); }
    }
    restore();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    document.title = 'Reportar un incidente · SGCIU · Flores';
    if (step > 1) headingRef.current?.focus();
  }, [step, receipt, manualMode]);
  useEffect(() => {
    if (!error) return;
    const id = FIELD_TARGETS[Object.keys(fieldErrors)[0]];
    const target = id && document.getElementById(id);
    (target || errorRef.current)?.focus();
  }, [error]);
  useEffect(() => {
    if (keepAtEnd.current) transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight });
  }, [session?.messages, pendingMessage, busy]);
  useEffect(() => {
    const input = messageInputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(200, Math.max(76, input.scrollHeight))}px`;
  }, [draft, step, manualMode]);
  useEffect(() => {
    function protectDraft(event) {
      if (!receipt && (draft.trim() || Object.values(contact).some(Boolean) || hasManualChanges(manual, savedManual.current))) { event.preventDefault(); event.returnValue = ''; }
    }
    window.addEventListener('beforeunload', protectDraft);
    return () => window.removeEventListener('beforeunload', protectDraft);
  }, [draft, contact, manual, receipt]);

  async function run(action, name) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(name); setError(''); setErrorStatus(null); setFieldErrors({}); setNotice('');
    try { await action(); }
    catch (failure) { setError(failure.message); setErrorStatus(failure.status); setFieldErrors(failure.fieldErrors || {}); }
    finally { requestLock.current = false; setBusy(''); }
  }
  function chooseMode(mode) {
    run(async () => {
      if (session) {
        const updated = await citizenRequest(`/v1/intake/sessions/${session.session_id}/mode`, { method: 'PATCH', body: JSON.stringify({ registration_mode: mode }) });
        setSession(updated);
        setNotice(mode === 'anonymous' ? 'Ahora es un reporte anónimo. Se conservaron los datos del incidente y se borraron los campos de contacto. Si escribió datos personales en el relato, corríjalos antes de enviarlo.' : 'Se conservó el relato. Puede agregar un medio de contacto si lo desea.');
      } else {
        const created = await citizenRequest('/v1/intake/sessions', { method: 'POST', body: JSON.stringify({ registration_mode: mode }) });
        sessionStorage.setItem(CITIZEN_SESSION_KEY, created.session_id);
        sessionStorage.setItem(CITIZEN_TOKEN_KEY, created.access_token);
        applySession({ ...created, messages: [{ role: 'assistant', content: created.assistant_message }], extracted_data: {}, is_complete: false });
      }
      if (!session && !guided) setManualMode(true);
      if (mode === 'anonymous') setContact(EMPTY_CONTACT);
      setTruth(false); setConsent(false);
    }, 'mode');
  }
  function send(event) {
    event.preventDefault();
    if (!draft.trim() || !session || requestLock.current) return;
    const content = draft.trim();
    keepAtEnd.current = true;
    run(async () => {
      setPendingMessage(content); setDraft('');
      try {
        const updated = await citizenRequest(`/v1/intake/sessions/${session.session_id}/messages`, { method: 'POST', body: JSON.stringify({ content }) });
        applySession(updated); setTruth(false); setConsent(false);
      } catch (failure) {
        setDraft(content);
        throw failure;
      } finally { setPendingMessage(''); requestAnimationFrame(() => messageInputRef.current?.focus()); }
    }, 'message');
  }
  function prepareManual(event) {
    event.preventDefault();
    run(async () => {
      const submitted = { ...currentManual.current };
      const updated = await citizenRequest(`/v1/intake/sessions/${session.session_id}/manual`, { method: 'PUT', body: JSON.stringify(submitted) });
      savedManual.current = submitted;
      applySession(updated, { preserveManual: true }); setTruth(false); setConsent(false);
    }, 'manual');
  }
  function submit(event) {
    event.preventDefault();
    if (!truth || !consent || !session?.is_complete) return;
    run(async () => {
      try {
        await citizenRequest(`/v1/intake/sessions/${session.session_id}/submit`, { method: 'POST', body: JSON.stringify(submissionPayload(session.registration_mode, contact, truth, consent)) });
      } catch (failure) {
        // A response can be lost after a successful write. Recover the receipt before retrying.
        try { await recoverReceipt(session.session_id); return; } catch { throw failure; }
      }
      await recoverReceipt(session.session_id);
    }, 'submit');
  }
  function useManual() {
    const fields = manualFromSession(session);
    savedManual.current = session.manual_entry ? fields : EMPTY_MANUAL;
    updateManual({ ...fields, description: fields.description || draft });
    setManualMode(true); setStep(2); setError('');
  }
  const data = session?.extracted_data || {};
  const mode = session?.registration_mode;
  function resetReport() {
    clearCitizenSession(); setPrivacy(''); setGuided(true); setSession(null); setReceipt(null); setStep(1);
    setManualMode(false); updateManual(EMPTY_MANUAL); savedManual.current = EMPTY_MANUAL;
    setDraft(''); setContact(EMPTY_CONTACT); setTruth(false); setConsent(false);
    setNotice(''); setError(''); setFieldErrors({}); setErrorStatus(null);
    requestAnimationFrame(() => headingRef.current?.focus());
  }
  function fieldProps(key, help) {
    return { 'aria-invalid': fieldErrors[key] ? true : undefined, 'aria-describedby': `${help}${fieldErrors[key] ? ` ${FIELD_TARGETS[key]}-error` : ''}`.trim() || undefined };
  }
  return <main className="citizenPortal" id="main-content">
    <a className="skipLink" href={receipt ? '#receipt-title' : '#citizen-work'}>{receipt ? 'Ir al comprobante' : 'Ir al formulario'}</a>
    <header className="citizenMasthead">
      <img src={logoFlores} alt="Municipalidad de Flores" width="56" height="65" />
      <div><strong>Municipalidad de Flores</strong><span>SGCIU · Portal ciudadano</span></div>
      <aside className="urgent" aria-label="Atención de emergencias">
        <span>En caso de emergencia, llame al</span>
        <a href="tel:911" aria-label="En caso de emergencia llame al 9-1-1"><PhoneCall size={17} />9-1-1</a>
      </aside>
    </header>
    {receipt ? <Receipt receipt={receipt} onNew={resetReport} /> : <div className={session ? 'reportFlow started' : 'reportFlow'}>
      <div className="landscape">
        <span><MapPin size={16}/> Flores, Heredia</span>
        <h1>Reporte de incidentes</h1>
        <p>Informe a la municipalidad sobre lo ocurrido en San Joaquín, Barrantes o Llorente.</p>
      </div>
      <ol className="steps" aria-label="Progreso del reporte">
        {['Modalidad', 'Detalles', 'Revisión'].map((label, index) =>
          <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={step > index + 1 ? 'done' : ''}>
            <span>{step > index + 1 ? <CitizenIcon name="check" /> : index + 1}</span>{label}
          </li>)}
      </ol>
      <section id="citizen-work" tabIndex={-1} className={`citizenWork ${step === 2 && !manualMode ? 'isConversation' : ''}`} aria-busy={busy === 'restore' || busy === 'mode'}>
        {busy === 'restore' && <p role="status">Recuperando su reporte…</p>}
        {notice && <p className="citizenNotice" role="status">{notice}</p>}
        {error && <div className="citizenError" role="alert" ref={errorRef} tabIndex={-1}><strong>No pudimos completar esta acción</strong><p>{error}</p><p>El texto que aún no se envió se conserva en este formulario.</p>
          {Object.keys(fieldErrors).length > 0 && <ul>{Object.entries(fieldErrors).map(([key, message]) => <li key={key}><a href={`#${FIELD_TARGETS[key]}`} onClick={event => { event.preventDefault(); document.getElementById(FIELD_TARGETS[key])?.focus(); }}>{message}</a></li>)}</ul>}
          {[401, 403, 404].includes(errorStatus) && session && <button type="button" className="secondaryButton" disabled={Boolean(busy)} onClick={() => run(async () => {
            const previous = session.extracted_data || {};
            const created = await citizenRequest('/v1/intake/sessions', { method: 'POST', body: JSON.stringify({ registration_mode: mode }) });
            sessionStorage.setItem(CITIZEN_SESSION_KEY, created.session_id);
            sessionStorage.setItem(CITIZEN_TOKEN_KEY, created.access_token);
            applySession({ ...created, extracted_data: {}, messages: [{ role: 'assistant', content: created.assistant_message }] });
            updateManual(manualMode ? currentManual.current : { description: previous.descripcion_detallada || draft, district: previous.distrito || '', address: previous.direccion_exacta || '', occurred: previous.fecha_hora_aproximada || '' });
            savedManual.current = EMPTY_MANUAL;
            setManualMode(true); setTruth(false); setConsent(false);
            setNotice('Se inició una nueva sesión con el borrador disponible. Revíselo antes de enviar.');
          }, 'restore')}>Crear nueva sesión con el borrador disponible</button>}
          {session && <div className="citizenButtonRow"><button type="button" className="secondaryButton" disabled={Boolean(busy)} onClick={() => run(async () => { const updated = await citizenRequest(`/v1/intake/sessions/${session.session_id}`); if (updated.submitted) await recoverReceipt(session.session_id); else applySession(updated, { preserveManual: true, recovery: true }); }, 'restore')}>Recuperar estado del reporte</button>{step === 2 && !manualMode && <button type="button" className="ghostButton" disabled={Boolean(busy)} onClick={useManual}>Usar formulario sin asistente</button>}</div>}
        </div>}
        {step === 1 && <form className="startReport" onSubmit={event => { event.preventDefault(); chooseMode(privacy); }}>
          <h2 ref={headingRef} id="privacy-title" tabIndex={-1}>¿Cómo desea reportar?</h2>
          <p>Puede cambiar esta opción antes de enviar el reporte.</p>
          <div className="privacyChoices" role="radiogroup" aria-labelledby="privacy-title">
            {[
              ['complete', UserRound, 'Con opción de contacto', 'Puede dejar un correo o teléfono por si necesitamos aclarar algún detalle.'],
              ['anonymous', ShieldCheck, 'De forma anónima', 'No le pediremos nombre, correo ni teléfono. Evite incluirlos en su relato.'],
            ].map(([value, Icon, title, description]) =>
              <label key={value}>
                <Icon size={25} />
                <strong>{title}</strong>
                <span>{description}</span>
                <input type="radio" name="privacy" value={value} required checked={privacy === value}
                  disabled={Boolean(busy)} onChange={() => setPrivacy(value)} />
              </label>)}
          </div>
          <div className="startActions">
            <div role="group" aria-label="Método de registro" className="method">
              <button type="button" disabled={Boolean(busy)} aria-pressed={guided} onClick={() => setGuided(true)}><MessagesSquare />Con asistente IA</button>
              <button type="button" disabled={Boolean(busy)} aria-pressed={!guided} onClick={() => setGuided(false)}><ClipboardPenLine />Formulario sin IA</button>
            </div>
            <button type="submit" disabled={Boolean(busy)}>{busy === 'mode' ? 'Preparando…' : 'Continuar'} <ArrowRight size={19}/></button>
          </div>
        </form>}
        {session && <>
          <div className="reportMode"><span><CitizenIcon name={mode === 'anonymous' ? 'shield' : 'person'} />{mode === 'anonymous' ? 'Reporte anónimo' : 'Con opción de contacto'}</span><button type="button" className="ghostButton" disabled={Boolean(busy)} onClick={() => chooseMode(mode === 'anonymous' ? 'complete' : 'anonymous')}>{mode === 'anonymous' ? 'Agregar contacto' : 'Cambiar a anónimo'}</button></div>
          {step === 2 && <>
            <h2 ref={headingRef} tabIndex={-1}>{manualMode ? 'Detalles del incidente' : '¿Qué ocurrió?'}</h2>
            <p>{manualMode ? 'Empiece por el lugar y el momento. Después, describa los hechos con sus propias palabras.' : 'El asistente de IA le ayudará a organizar el relato.'}</p>
            {manualMode ? <form onSubmit={prepareManual} className="manualReport">
              <p className="manualReviewNote"><CitizenIcon name="person" />El personal municipal revisará su reporte. Este formulario no usa IA.</p>
              <div className="manualFieldGrid">
                <CitizenField error={fieldErrors.district} id="manual-district" label="Distrito" text="Seleccione el distrito de Flores donde ocurrió el incidente, aunque usted viva en otro lugar." example="San Joaquín, Barrantes o Llorente.">
                  <select id="manual-district" {...fieldProps('district', 'manual-district-help')} required value={manual.district} onChange={e => editManual('district', e.target.value)}><option value="">Seleccione un distrito</option>{DISTRICTS.map(value => <option key={value} value={value}>{value === 'San Joaquin' ? 'San Joaquín' : value}</option>)}</select>
                </CitizenField>
                <CitizenField error={fieldErrors.address} id="manual-address" label="Punto de referencia" text="Describa un lugar reconocible y, si puede, la distancia o dirección desde ese punto. No necesita una dirección con número de calle." example="100 metros al norte del parque central, frente a la escuela.">
                  <input id="manual-address" {...fieldProps('address', 'manual-address-help')} required minLength={5} maxLength={500} value={manual.address} placeholder="Un lugar cercano, distancia o dirección" onChange={e => editManual('address', e.target.value)} />
                </CitizenField>
                <CitizenField error={fieldErrors.occurred} id="manual-occurred" label="Cuándo ocurrió (opcional)" text="Indique la fecha y hora aproximadas. Si no recuerda la hora exacta, puede usar una referencia como ayer por la tarde." example="Ayer, cerca de las 8 de la noche.">
                  <input id="manual-occurred" {...fieldProps('occurred', 'manual-occurred-help')} maxLength={200} value={manual.occurred} placeholder="Fecha, hora o momento aproximado" onChange={e => editManual('occurred', e.target.value)} />
                </CitizenField>
                <CitizenField error={fieldErrors.description} id="manual-description" label="Qué ocurrió" wide text="Cuente lo que vio o escuchó: qué sucedió, cómo ocurrió y cualquier detalle que ayude a comprenderlo. Distinga lo observado de lo que supone." example="Se escuchó música a alto volumen durante varias horas en una vivienda cercana al parque.">
                  <textarea id="manual-description" {...fieldProps('description', 'manual-description-help manual-count')} required minLength={10} maxLength={8000} value={manual.description} placeholder="Describa los hechos con sus propias palabras…" onChange={e => editManual('description', e.target.value)} /><small className="inputCounter" id="manual-count">{manual.description.length.toLocaleString('es-CR')} / 8.000 caracteres</small>
                </CitizenField>
              </div>
              <div className="manualFormEnd"><p>Distrito, referencia y descripción son obligatorios.</p><button disabled={Boolean(busy)} type="submit"><CitizenIcon name="document" />{busy === 'manual' ? 'Preparando resumen…' : 'Revisar el reporte'}</button></div>
            </form> : <>
              <p id="transcript-help" className="visuallyHidden">Historial de conversación. Use las flechas arriba y abajo o las teclas de página para leer los mensajes anteriores. Pulse Tab para ir al campo de mensaje.</p>
              <div className="conversationShell">

                <div className="citizenTranscript" ref={transcriptRef} tabIndex={0} role="log" aria-describedby="transcript-help" aria-label="Conversación entre usted y el asistente" aria-live="polite" aria-relevant="additions text" onScroll={event => { const el = event.currentTarget; keepAtEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 70; }}>
                  {session.messages?.map((message, index) => <article className={`citizenMessage ${message.role}`} key={index}><div className="messageIdentity"><span className="messageAvatar"><CitizenIcon name={message.role === 'user' ? 'person' : 'chat'} /></span><strong>{message.role === 'user' ? 'Usted' : 'Asistente SGCIU'}</strong><span>{message.role === 'user' ? 'Su relato' : 'Guía de registro'}</span></div><div className="messageBody"><p>{message.content}</p></div></article>)}
                  {pendingMessage && <article className="citizenMessage user isPending"><div className="messageIdentity"><span className="messageAvatar"><CitizenIcon name="person" /></span><strong>Usted</strong><span>Mensaje enviado al asistente</span></div><div className="messageBody"><p>{pendingMessage}</p></div></article>}
                  {busy === 'message' && <AnalysisStatus />}
                </div>
                <form onSubmit={send} className="citizenCompose">
                  <CitizenField error={fieldErrors.content} id="citizen-message" label="Su mensaje" text="Puede comenzar contando lo ocurrido o responder a la pregunta del asistente. También puede corregir un dato que se haya interpretado mal." example="Fue ayer por la noche en Llorente, cerca del parque. Escuché ruido durante varias horas.">
                    <textarea ref={messageInputRef} id="citizen-message" value={draft} maxLength={8000} disabled={Boolean(busy)} placeholder="Escriba aquí lo que ocurrió…" onChange={e => { setDraft(e.target.value); clearFieldError('content'); }} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') send(e); }} {...fieldProps('content', 'citizen-message-help message-shortcut')} />
                  </CitizenField>
                  <div className="composeActions"><small id="message-shortcut">Hasta 8.000 caracteres<span>Ctrl / ⌘ + Enter para enviar</span></small><button disabled={Boolean(busy) || !draft.trim()} type="submit"><CitizenIcon name="send" />{busy === 'message' ? 'Preparando respuesta…' : 'Enviar mensaje'}</button></div>
                </form>
              </div>
              <button className="ghostButton manualSwitch" type="button" disabled={Boolean(busy)} onClick={useManual}><CitizenIcon name="document" />Cambiar a formulario sin IA</button>
            </>}
          </>}
          {step === 3 && <form onSubmit={submit} className="finalReviewForm">
            <h2 ref={headingRef} tabIndex={-1}>Todo listo para su revisión</h2><p>Compruebe los detalles antes de enviar. Todavía puede corregir cualquier dato.</p>
            <ReportSummary data={data} mode={mode} manual={manualMode} />
            <button type="button" className="secondaryButton" disabled={Boolean(busy)} onClick={() => { setStep(2); setTruth(false); setConsent(false); }}>Corregir información</button>
            {mode === 'complete' && <fieldset className="citizenContact"><legend>Datos de contacto (opcionales)</legend><p>Se utilizan para la gestión institucional del reporte. No se guardan en este navegador.</p>{[
              { key: 'name', label: 'Nombre completo', type: 'text', max: 120, autoComplete: 'name', text: 'Puede indicar su nombre para identificar el contacto del reporte. Este campo es opcional.', example: 'María Pérez.' },
              { key: 'email', label: 'Correo electrónico', type: 'email', max: 254, autoComplete: 'email', text: 'Use un correo al que tenga acceso si desea facilitar una aclaración. No incluya contraseñas; este formulario no las solicita.', example: 'nombre@ejemplo.com.' },
              { key: 'phone', label: 'Teléfono', type: 'tel', max: 40, autoComplete: 'tel', text: 'Indique un teléfono donde la institución pueda contactarle para una aclaración. Es opcional.', example: '8888-8888.' },
            ].map(field => <CitizenField error={fieldErrors[field.key]} id={`contact-${field.key}`} label={field.label} text={field.text} example={field.example} key={field.key}><input id={`contact-${field.key}`} {...fieldProps(field.key, `contact-${field.key}-help`)} type={field.type} autoComplete={field.autoComplete} maxLength={field.max} value={contact[field.key]} onChange={e => { setContact({ ...contact, [field.key]: e.target.value }); clearFieldError(field.key); }} /></CitizenField>)}</fieldset>}
            {mode === 'anonymous' && <p className="citizenNotice"><CitizenIcon name="shield" />No se enviarán campos de contacto. Si incluyó datos personales dentro del relato, corríjalos antes de enviarlo.</p>}
            <fieldset className="citizenConsent"><legend>Confirme el envío</legend>
              <div className="consentRow"><label><input id="confirm-truth" {...fieldProps('truth_confirmation', '')} type="checkbox" required checked={truth} onChange={e => { setTruth(e.target.checked); clearFieldError('truth_confirmation'); }} />Confirmo que la información es veraz según mi conocimiento.</label><InfoTip label="Veracidad de la información" text="Confirme que el relato corresponde a lo que conoce. No necesita afirmar como ciertos detalles que no pudo verificar." example="Si solo escuchó un ruido, indíquelo sin asegurar cuál fue su causa." /></div>
              <div className="consentRow"><label><input id="confirm-consent" {...fieldProps('data_usage_consent', '')} type="checkbox" required checked={consent} onChange={e => { setConsent(e.target.checked); clearFieldError('data_usage_consent'); }} />Acepto el uso institucional de los datos para gestionar este reporte.</label><InfoTip label="Uso institucional de los datos" text="La municipalidad conservará la información del incidente para su gestión. En modalidad anónima no se envían campos de contacto." /></div>
            {fieldErrors.truth_confirmation && <p className="citizenFieldError" id="confirm-truth-error">{fieldErrors.truth_confirmation}</p>}{fieldErrors.data_usage_consent && <p className="citizenFieldError" id="confirm-consent-error">{fieldErrors.data_usage_consent}</p>}
            </fieldset>
            <div className="finalSubmit"><p><CitizenIcon name="info" />Este reporte no solicita atención de emergencia.</p><button type="submit" disabled={Boolean(busy) || !truth || !consent}><CitizenIcon name="send" />{busy === 'submit' ? 'Enviando reporte…' : 'Enviar reporte a la municipalidad'}</button></div>
          </form>}
        </>}
      </section>
      {step === 1 && <div className="prepare"><strong>Tenga a mano</strong>
        <span><CitizenIcon name="pin" />Lugar de referencia</span>
        <span><CitizenIcon name="clock" />Hora aproximada</span>
        <span><CitizenIcon name="chat" />Descripción de los hechos</span>
      </div>}
    </div>}
    <footer className="citizenFooter"><span>SGCIU · Municipalidad de Flores</span><span>La IA apoya el registro. Las decisiones corresponden al personal municipal.</span></footer>
  </main>;
}
