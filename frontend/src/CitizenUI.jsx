import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function CitizenIcon({ name, ...props }) {
  const paths = {
    pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
    person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 21v-2a7 7 0 0 1 14 0v2',
    shield: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Zm-4 9 3 3 5-6',
    chat: 'M21 11a8 8 0 0 1-8 8H7l-4 3V11a9 9 0 0 1 18 0ZM8 10h8M8 14h5',
    send: 'm3 3 18 9-18 9 3-9-3-9Zm3 9h15',
    check: 'm5 12 4 4L19 6',
    info: 'M12 11v6M12 7h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    document: 'M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8M8 16h6',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
    star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z',
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name] || paths.info} /></svg>;
}

export function InfoTip({ label, text, example }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const anchor = useRef(null);
  const id = useId();
  const hovered = useRef(false);
  const timer = useRef(null);
  function locate() {
    const box = anchor.current?.getBoundingClientRect();
    if (!box) return;
    const view = window.visualViewport;
    const x = view?.offsetLeft ?? 0;
    const y = view?.offsetTop ?? 0;
    const available = (view?.width ?? window.innerWidth) - 32;
    const height = (view?.height ?? window.innerHeight) - 32;
    const width = Math.min(288, available);
    const top = Math.max(y + 16, Math.min(box.bottom + 9, y + height - 214));
    const left = Math.max(x + 16, Math.min(box.left, x + available + 16 - width));
    setPosition({ left, top, width, maxHeight: y + height + 16 - top });
  }
  function show() { clearTimeout(timer.current); locate(); setOpen(true); }
  function hide() { timer.current = setTimeout(() => { if (!hovered.current && document.activeElement !== anchor.current) setOpen(false); }, 100); }
  useEffect(() => {
    if (!open) return;
    function escape(event) { if (event.key === 'Escape') { setOpen(false); anchor.current?.focus(); } }
    function outside(event) { if (!event.target.closest?.('[data-citizen-help]')) setOpen(false); }
    window.addEventListener('scroll', locate, true);
    window.addEventListener('resize', locate);
    window.visualViewport?.addEventListener('resize', locate);
    window.visualViewport?.addEventListener('scroll', locate);
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('scroll', locate, true);
      window.removeEventListener('resize', locate);
      window.visualViewport?.removeEventListener('resize', locate);
      window.visualViewport?.removeEventListener('scroll', locate);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <>
    <button ref={anchor} className="citizenInfoButton" type="button" aria-label={`Ayuda: ${label}`} aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={open ? id : undefined} data-citizen-help onMouseEnter={() => { hovered.current = true; show(); }} onMouseLeave={() => { hovered.current = false; hide(); }} onFocus={() => { if (anchor.current?.matches(':focus-visible')) show(); }} onBlur={hide} onClick={show}><CitizenIcon name="info" /></button>
    {open && createPortal(<div className="citizenTooltip" role="tooltip" id={id} style={position} data-citizen-help onMouseEnter={() => { hovered.current = true; clearTimeout(timer.current); }} onMouseLeave={() => { hovered.current = false; hide(); }}><strong>{label}</strong><p>{text}</p>{example && <p className="tooltipExample"><span>Ejemplo</span>{example}</p>}</div>, document.body)}
  </>;
}

export function CitizenField({ id, label, text, example, wide = false, error, children }) {
  return <div className={`field citizenField ${wide ? 'citizenFieldWide' : ''}`}>
    <div className="citizenFieldLabel"><label htmlFor={id}>{label}</label><InfoTip label={label} text={text} example={example} /></div>
    {children}
    {error && <p className="citizenFieldError" id={`${id}-error`}>{error}</p>}
    <p className="visuallyHidden" id={`${id}-help`}>{text} {example ? `Ejemplo: ${example}` : ''}</p>
  </div>;
}

export const citizenLabels = {
  ruido: 'Ruido', vehiculo_sospechoso: 'Vehículo sospechoso', venta_drogas: 'Venta de drogas', violencia: 'Violencia', robo: 'Robo', vandalismo: 'Vandalismo', persona_sospechosa: 'Persona sospechosa', emergencia: 'Emergencia', disturbio_publico: 'Disturbio público', basura_o_contaminacion: 'Basura o contaminación', alumbrado_publico: 'Alumbrado público', obstruccion_via_publica: 'Obstrucción de la vía pública', animal_peligroso: 'Animal peligroso', consumo_alcohol_drogas: 'Consumo de alcohol o drogas', acoso_o_amenaza: 'Acoso o amenaza', problema_transito: 'Problema de tránsito', otro: 'Otro', victima: 'Víctima', testigo: 'Testigo', vecino: 'Vecino o vecina', comerciante: 'Comerciante', establecimiento: 'Establecimiento', casa: 'Vivienda', parque: 'Parque', escuela: 'Escuela', 'San Joaquin': 'San Joaquín',
};
export function citizenValue(value, fallback = 'No indicado') { return value ? citizenLabels[value] || String(value).replaceAll('_', ' ') : fallback; }

export function AnalysisStatus() {
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const element = useRef(null);
  useEffect(() => { const timer = setTimeout(() => setElapsed(12), 12_000); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    let inView = true;
    const update = () => setPaused(document.hidden || !inView);
    const observer = new IntersectionObserver(entries => { inView = entries[0].isIntersecting; update(); });
    if (element.current) observer.observe(element.current);
    document.addEventListener('visibilitychange', update);
    update();
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);
  return <div ref={element} className="analysisStatus" data-paused={paused} role="status" aria-live="polite"><div className="analysisMotion" aria-hidden="true"><span /><span /><span /><span /></div><div><strong>{elapsed < 12 ? 'Organizando los detalles de su reporte' : 'El asistente sigue preparando la respuesta'}</strong><p>{elapsed < 12 ? 'Está revisando el relato para continuar la conversación.' : 'Puede tardar un poco más. Su mensaje permanece en la conversación.'}</p></div></div>;
}

export function ReportSummary({ data, mode, manual }) {
  const facts = [
    { label: 'Distrito', value: data.distrito, icon: 'pin', tone: 'place' },
    { label: 'Punto de referencia', value: data.direccion_exacta, icon: 'pin', tone: 'place' },
    { label: 'Cuándo ocurrió', value: data.fecha_hora_aproximada, icon: 'clock', tone: 'time' },
    { label: 'Tipo de lugar', notRequested: manual, value: data.tipo_lugar, icon: 'document', tone: 'time' },
    { label: 'Relación con el incidente', notRequested: manual, value: data.relacion_incidente, icon: 'person', tone: 'person' },
    { label: 'Modalidad del reporte', value: mode === 'anonymous' ? 'Anónimo · sin datos de contacto' : 'Con opción de contacto', icon: 'shield', tone: 'person' },
  ];
  return <section className="reportSummary" aria-label="Resumen del reporte antes de enviarlo">
    <div className="summaryOverview"><div className="summaryDocument"><CitizenIcon name="document" /></div><div><h3>{citizenValue(data.categoria_preliminar, manual ? 'Reporte para revisión del personal' : 'Incidente por clasificar')}</h3><p>{manual ? 'Formulario sin asistente' : 'Clasificación preliminar sugerida por IA'}</p></div><span className="summaryUnsent">Aún sin enviar</span></div>
    <dl className="summaryFacts">{facts.map(fact => <div className={`summaryFact summaryFact-${fact.tone} ${!fact.value ? 'isMissing' : ''}`} key={fact.label}><dt><CitizenIcon name={fact.icon} />{fact.label}</dt><dd>{citizenValue(fact.value, fact.notRequested ? 'No solicitado en este formulario' : 'No indicado')}</dd></div>)}</dl>
    <section className="summaryAccount"><h3>Qué ocurrió</h3><p>{data.descripcion_detallada || 'No se ha indicado una descripción.'}</p></section>
    <p className="summaryCaution"><CitizenIcon name="info" />Los hechos reportados y la clasificación necesitan verificación municipal.</p>
  </section>;
}
