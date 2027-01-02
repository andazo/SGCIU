import { useEffect, useRef, useState } from 'react';

const STATUS = { pending: 'Pendiente', in_review: 'En revisión', escalated: 'Escalada', resolved: 'Resuelta', dismissed: 'Descartada' };
const ACTIONS = { start: 'Iniciar o reabrir revisión', resolve: 'Resolver revisión', escalate: 'Escalar revisión', dismiss: 'Descartar revisión' };
const CONSEQUENCES = {
  start: 'La revisión quedará abierta para continuar la validación.',
  resolve: 'Se cerrará esta revisión de información. Esto no confirma que el incidente haya sido atendido o solucionado.',
  escalate: 'La revisión quedará marcada para atención de una persona autorizada. Esta acción no envía una notificación externa.',
  dismiss: 'Se cerrará la revisión por información insuficiente. El reporte original se conserva.',
};

export default function ReviewWorkspace({ api, user, onRefresh }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('active');
  const [selected, setSelected] = useState(null);
  const [incident, setIncident] = useState(null);
  const [action, setAction] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState('load');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const detailHeading = useRef(null);
  const generation = useRef(0);
  const lock = useRef(false);

  async function load() {
    const [reviews, highlights] = await Promise.all([api('/v1/reviews?status='), api('/v1/reviews/highlights')]);
    setItems([...reviews.map(item => ({ ...item, kind: 'review' })), ...highlights.map(item => ({ ...item, kind: 'highlight' }))]);
  }
  useEffect(() => { let cancelled = false; load().catch(failure => { if (!cancelled) setError(failure.message); }).finally(() => { if (!cancelled) setBusy(''); }); return () => { cancelled = true; generation.current += 1; }; }, []);
  async function select(item) {
    const current = ++generation.current;
    setSelected(item); setIncident(null); setAction(''); setNotes(''); setConfirmed(false); setError(''); setNotice(''); setBusy('detail');
    try {
      const data = await api(`/v1/incidents/${item.incident_id}`);
      if (generation.current === current) setIncident(data);
    } catch (failure) { if (generation.current === current) setError(failure.message); }
    finally { if (generation.current === current) { setBusy(''); detailHeading.current?.focus(); } }
  }
  async function save(event) {
    event.preventDefault();
    if (lock.current || !incident || !action || !confirmed || notes.trim().length < 10) return;
    lock.current = true; setBusy('save'); setError('');
    try {
      const path = selected.kind === 'highlight' ? `/v1/reviews/highlights/${selected.id}/transition` : `/v1/reviews/${selected.id}/transition`;
      const updated = await api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, notes: notes.trim(), expected_status: selected.status }) });
      setSelected({ ...updated, kind: selected.kind }); setAction(''); setNotes(''); setConfirmed(false);
      setNotice('Decisión registrada con su cuenta y justificación. El reporte original se conserva.');
      await load(); await onRefresh();
    } catch (failure) { setError(failure.message); }
    finally { lock.current = false; setBusy(''); }
  }
  const visible = items.filter(item => filter === 'all' || (filter === 'active' ? ['pending', 'in_review', 'escalated'].includes(item.status) : ['resolved', 'dismissed'].includes(item.status)));
  return <section className="adminPanel reviewWorkspace" aria-labelledby="reviews-title">
    <div className="adminPanelHeader"><div><h2 id="reviews-title">Revisiones del personal</h2><p>Verifique la información y deje constancia de cada decisión. La IA orienta; usted decide.</p></div><button className="secondaryButton" disabled={Boolean(busy)} onClick={async () => { setBusy('load'); setError(''); try { await load(); if (selected) { setSelected(null); setIncident(null); } } catch (failure) { setError(failure.message); } finally { setBusy(''); } }} type="button">Actualizar revisiones</button></div>
    {error && <p className="statusMessage error" role="alert">{error}</p>}{notice && <p className="statusMessage success" role="status">{notice}</p>}
    <label className="field reviewFilter">Mostrar<select value={filter} onChange={e => setFilter(e.target.value)} disabled={busy === 'save'}><option value="active">Pendientes y en curso</option><option value="closed">Cerradas</option><option value="all">Todas</option></select></label>
    <div className="reviewColumns"><div className="reviewQueue" aria-label="Cola de revisiones">{busy === 'load' ? <p role="status">Cargando revisiones…</p> : visible.length === 0 ? <p>No hay revisiones en esta vista. Puede cambiar el filtro o actualizar.</p> : visible.map(item => <button type="button" className={`reviewQueueItem ${selected?.id === item.id && selected?.kind === item.kind ? 'isSelected' : ''}`} key={`${item.kind}-${item.id}`} disabled={busy === 'save'} onClick={() => select(item)} aria-pressed={selected?.id === item.id && selected?.kind === item.kind}><span>Incidente #{item.incident_id} · {STATUS[item.status] || item.status}</span><strong>{item.kind === 'highlight' ? 'Atención prioritaria' : 'Calidad de información'}</strong><span>{item.reason || item.reasons?.join(' · ')}</span></button>)}</div>
      <section className="reviewDecision" aria-label="Detalle y decisión">{!selected ? <p>Seleccione una revisión para consultar el reporte original antes de decidir.</p> : <><h3 ref={detailHeading} tabIndex={-1}>Incidente #{selected.incident_id}</h3><p><strong>Estado de la revisión:</strong> {STATUS[selected.status]}</p>{busy === 'detail' && <p role="status">Cargando reporte original…</p>}{incident && <><h4>Relato registrado</h4><p className="originalReport">{incident.ai_extracted_data?.descripcion_detallada}</p><dl className="detailGrid"><div><dt>Distrito</dt><dd>{incident.ai_extracted_data?.distrito || 'No indicado'}</dd></div><div><dt>Ubicación</dt><dd>{incident.ai_extracted_data?.direccion_exacta || 'No indicada'}</dd></div><div><dt>Momento</dt><dd>{incident.ai_extracted_data?.fecha_hora_aproximada || 'No indicado'}</dd></div></dl><details><summary>Orientación para la revisión · verificar con el relato</summary><p>{selected.ai_summary || 'Sin orientación disponible.'}</p><ul>{(selected.quality_issues || selected.recommended_precautions || []).map((issue, i) => <li key={i}>{issue}</li>)}</ul></details>
          {selected.resolution_notes && <div className="lastDecision"><h4>Última justificación</h4><p>{selected.resolution_notes}</p></div>}
          <form onSubmit={save}><label className="field">Acción sobre la revisión<select required value={action} disabled={Boolean(busy)} onChange={e => { setAction(e.target.value); setConfirmed(false); }}><option value="">Seleccione una acción</option>{Object.entries(ACTIONS).filter(([key]) => !(key === 'dismiss' && selected.kind === 'highlight')).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>{action && <><p className="citizenNotice">{CONSEQUENCES[action]}</p><label className="field">Justificación<textarea required minLength={10} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} disabled={Boolean(busy)} aria-describedby="decision-help" /></label><p id="decision-help">Explique qué verificó y por qué toma esta decisión. No incluya contraseñas ni datos personales innecesarios. Se registrará con la cuenta {user.username}.</p><label className="reviewConfirm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={Boolean(busy)} />Revisé el relato y entiendo el efecto de esta acción.</label><button type="submit" disabled={Boolean(busy) || !confirmed || notes.trim().length < 10}>{busy === 'save' ? 'Registrando decisión…' : 'Registrar decisión'}</button></>}</form></>}
        </>}
      </section>
    </div>
  </section>;
}
