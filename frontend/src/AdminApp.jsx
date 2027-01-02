import { ChatLog, MessageInput } from './Chat';
import { useEffect, useMemo, useRef, useState } from 'react';
import logoFlores from '../branding/logoFlores.png';
import './styles.css';
import './workspace.css';
import { SlidersHorizontal, PanelLeftClose, Menu, CalendarDays, Tags, Clock3, LogOut, ArrowUpRight, Sparkles, LayoutDashboard, CirclePlus, Files, ClipboardCheck, Network, ChartNoAxesCombined, BookOpen } from 'lucide-react';
import ReviewWorkspace from './ReviewWorkspace';
import { request } from './api';

const ADMIN_AUTH_STORAGE_KEY = 'sgciu.admin.auth';
const OPERATIONAL_SESSION_STORAGE_KEY = 'sgciu.operational.session';

function clearAdminSession() {
  sessionStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
  sessionStorage.removeItem(OPERATIONAL_SESSION_STORAGE_KEY);
  sessionStorage.removeItem('sgciu.policy.history');
}
const NAV_ITEMS = [
  { label: 'Inicio', icon: LayoutDashboard },
  { label: 'Registrar incidente', icon: CirclePlus },
  { label: 'Incidentes', icon: Files },
  { label: 'Revisiones', icon: ClipboardCheck },
  { label: 'Agrupación recurrente', icon: Network },
  { label: 'Analítica', icon: ChartNoAxesCombined },
  { label: 'Asistente de Políticas', icon: BookOpen },
];
const DISTRICTS = ['Todos', 'San Joaquin', 'Barrantes', 'Llorente'];

const INITIAL_EXTRACTED_DATA = {
  descripcion_detallada: null,
  relacion_incidente: null,
  categoria_preliminar: null,
  distrito: null,
  direccion_exacta: null,
  tipo_lugar: null,
  fecha_hora_aproximada: null,
};

const SUMMARY_LABELS = {
  descripcion_detallada: 'Descripción incidente',
  relacion_incidente: 'Relación con el incidente',
  categoria_preliminar: 'Categoría preliminar',
  distrito: 'Distrito',
  direccion_exacta: 'Dirección exacta',
  tipo_lugar: 'Tipo de lugar',
  fecha_hora_aproximada: 'Fecha y hora aproximada',
};

const VALUE_LABELS = {
  'San Joaquin': 'San Joaquín',
  sin_clasificar: 'Sin clasificar',
  ruido: 'Ruido',
  vehiculo_sospechoso: 'Vehículo sospechoso',
  venta_drogas: 'Venta de drogas',
  violencia: 'Violencia',
  robo: 'Robo',
  vandalismo: 'Vandalismo',
  persona_sospechosa: 'Persona sospechosa',
  emergencia: 'Emergencia',
  disturbio_publico: 'Disturbio público',
  basura_o_contaminacion: 'Basura o contaminación',
  alumbrado_publico: 'Alumbrado público',
  obstruccion_via_publica: 'Obstrucción de vía pública',
  animal_peligroso: 'Animal peligroso',
  consumo_alcohol_drogas: 'Consumo de alcohol o drogas',
  acoso_o_amenaza: 'Acoso o amenaza',
  problema_transito: 'Problema de tránsito',
  otro: 'Otro',
  victima: 'Víctima',
  testigo: 'Testigo',
  vecino: 'Vecino',
  comerciante: 'Comerciante',
  establecimiento: 'Establecimiento',
  casa: 'Casa',
  parque: 'Parque',
  escuela: 'Escuela',
};

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  let storedAuth = null;
  try {
    storedAuth = JSON.parse(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY) || 'null');
  } catch {
    clearAdminSession();
  }
  if (storedAuth?.access_token && !path.startsWith('/v1/auth/login')) {
    headers.set('Authorization', `Bearer ${storedAuth.access_token}`);
  }
  try {
    return await request(path, { ...options, headers });
  } catch (failure) {
    if (failure.status === 401 && !path.startsWith('/v1/auth/')) {
      clearAdminSession();
      window.dispatchEvent(new Event('sgciu-auth-expired'));
    }
    throw failure;
  }
}

function normalizeValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'Pendiente';
  }

  return VALUE_LABELS[value] ?? String(value).replaceAll('_', ' ');
}

function formatDateTime(value) {
  if (!value) {
    return 'Sin registrar';
  }

  return new Intl.DateTimeFormat('es-CR', {
    dateStyle: 'medium', timeZone: 'America/Costa_Rica',
    timeStyle: 'short',
  }).format(new Date(value));
}

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Costa_Rica' });
function toDateKey(date) {
  return localDay.format(date);
}

function getLastSevenDays() {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(toDateKey(new Date()) + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - (6 - index));
    return date;
  });
}

function countBy(items, getKey) {
  return items.reduce((counts, item) => {
    const key = getKey(item) || 'sin_clasificar';
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

function renderInlineMessage(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>;
    }
    return <span key={`${part}-${index}`}>{part}</span>;
  });
}

function ChatMessageContent({ content }) {
  const normalizedContent = content
    .replace(/\r\n/g, '\n')
    .replace(/\s+-\s+(?=[A-ZÁÉÍÓÚÑ][^:\n]{0,80}:)/g, '\n- ');
  const lines = normalizedContent.split('\n');

  return (
    <div className="chatFormattedContent">
      {lines.map((line, index) => {
        const trimmedLine = line.trim();
        if (!trimmedLine) {
          return <div className="chatMessageSpacer" key={`spacer-${index}`} />;
        }
        if (/^[-*]\s+/.test(trimmedLine)) {
          return (
            <div className="chatMessageBullet" key={`bullet-${index}`}>
              <span aria-hidden="true">•</span>
              <span>{renderInlineMessage(trimmedLine.slice(2))}</span>
            </div>
          );
        }
        return <p key={`line-${index}`}>{renderInlineMessage(trimmedLine)}</p>;
      })}
    </div>
  );
}

function ChatTranscript({ messages, isLoading, loadingLabel = 'Procesando información' }) {
  if (!messages.length && !isLoading) return null;
  return (
    <ChatLog messages={messages} pending={isLoading} className="chatMessages" aria-label="Conversación con el asistente" aria-busy={isLoading}>
      {messages.map((message, index) => (
        <div className={`chatBubble ${message.role}`} key={`${message.role}-${index}`}>
          <ChatMessageContent content={message.content} />
        </div>
      ))}
      {isLoading && (
        <div className="chatBubble assistant chatProcessing" role="status">
          <span className="chatTypingDots" aria-hidden="true"><i /><i /><i /></span>
          <p>{loadingLabel}…</p>
        </div>
      )}
    </ChatLog>
  );
}

function StatCard({ label, value, icon: Icon }) {
  return (
    <article className="adminStat">
      <span>{Icon && <Icon size={19} />}{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function WeeklyReportsChart({ complaints }) {
  const days = getLastSevenDays();
  const weekday = new Intl.DateTimeFormat('es-CR', { weekday: 'short', timeZone: 'America/Costa_Rica' });
  const counts = countBy(complaints, (complaint) => toDateKey(new Date(complaint.created_at)));
  const maxCount = Math.max(1, ...days.map((day) => counts[toDateKey(day)] ?? 0));
  const width = 640;
  const height = 220;
  const padding = 39;
  const points = days.map((day, index) => {
    const count = counts[toDateKey(day)] ?? 0;
    const x = padding + index * ((width - padding * 2) / (days.length - 1));
    const y = height - padding - (count / maxCount) * (height - padding * 2);

    return { count, day, x, y };
  });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');

  return (
    <div className="adminLineChart" aria-label="Incidentes reportados en los últimos 7 días">
      <ol className="weekBars" aria-label="Reportes diarios">
        {points.map(({ day, count }) => (
          <li key={toDateKey(day)}>
            <time dateTime={toDateKey(day)}>{weekday.format(day)}</time>
            <span className="adminCategoryTrack">
              <span className="adminCategoryFill" style={{ width: `${100 * count / maxCount}%` }} />
            </span>
            <strong>{count}</strong>
          </li>
        ))}
      </ol>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={points.map(p => toDateKey(p.day) + ' · ' + p.count).join(', ')}>
        <defs><linearGradient id="area" x2="0" y2="1"><stop stopColor="#219667" stopOpacity=".28"/><stop offset="1" stopColor="#219667" stopOpacity=".02"/></linearGradient></defs>
        <path fill="url(#area)" d={`${path} V${height - padding} H${padding} Z`} />
        <path className="lineGrid" d={`M ${padding} ${height - padding} H ${width - padding}`} />
        <path className="lineGrid" d={`M ${padding} ${height / 2} H ${width - padding}`} />
        <path className="lineStroke" d={path} />
        {points.map((point) => (
          <g key={toDateKey(point.day)}>
            <circle className="lineDot" cx={point.x} cy={point.y} r="5" />
            <text className="lineValue" x={point.x} y={Math.max(16, point.y - 12)}>
              {point.count}
            </text>
            <text className="lineLabel" x={point.x} y={height - 10}>
              {weekday.format(point.day)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function DistributionChart({ complaints, field }) {
  const categories = Object.entries(
    countBy(complaints, item => item.ai_extracted_data?.[field]),
  )
    .sort(([, countA], [, countB]) => countB - countA)
    .slice(0, 5);
  const maxCount = Math.max(1, ...categories.map(([, count]) => count));

  if (categories.length === 0) {
    return <p className="adminEmpty">Sin registros en este período.</p>;
  }

  return (
    <div className="adminCategoryChart">
      {categories.map(([category, count]) => (
        <div className="adminCategoryRow" key={category}>
          <span>{normalizeValue(category)}</span>
          <div className="adminCategoryTrack">
            <div className="adminCategoryFill" style={{ width: `${(count / maxCount) * 100}%` }} />
          </div>
          <strong>{count}</strong>
        </div>
      ))}
    </div>
  );
}

function RecurrentPatternsPanel({ patterns, isLoading, error }) {
  if (isLoading) {
    return <p className="adminEmpty">Buscando patrones recurrentes...</p>;
  }

  if (error) {
    return <p className="statusMessage error">{error}</p>;
  }

  if (patterns.length === 0) {
    return (
      <p className="adminEmpty">
        No se han detectado patrones recurrentes en los últimos 30 días.
      </p>
    );
  }

  return (
    <div className="recurrentPatternList">
      {patterns.map((pattern) => (
        <article className="recurrentPatternCard" key={pattern.id}>
          <div className="recurrentPatternHeader">
            <div>
              <span className="eyebrow">Patrón recurrente #{pattern.id}</span>
              <h2>{pattern.title}</h2>
            </div>
            <strong>{pattern.incident_count} incidentes</strong>
          </div>
          <p className="recurrentPatternSummary">
            Repetición detectada entre {formatDateTime(pattern.first_seen)} y{' '}
            {formatDateTime(pattern.last_seen)}. Similitud promedio:{' '}
            {(pattern.average_similarity * 100).toFixed(0)}%.
          </p>
          <div className="recurrentPatternBadges">
            <span className="tableBadge district">{normalizeValue(pattern.district)}</span>
            <span className="tableBadge category">{normalizeValue(pattern.category)}</span>
            {pattern.signals.map((signal) => (
              <span className="patternSignal" key={signal}>{signal}</span>
            ))}
          </div>
          <div className="adminTableWrap">
            <table className="adminTable recordList">
              <thead>
                <tr>
                  <th>Incidente</th>
                  <th>Fecha</th>
                  <th>Ubicación</th>
                  <th>Coincidencias</th>
                </tr>
              </thead>
              <tbody>
                {pattern.members.map((member) => (
                  <tr key={member.incident_id}>
                    <td><span className="idBadge">#{member.incident_id}</span></td>
                    <td>
                      {formatDateTime(member.occurred_at || member.created_at)}
                      {member.temporal_basis === 'created_at_fallback' && (
                        <span className="mutedInline"> · fecha de registro</span>
                      )}
                    </td>
                    <td data-label="Ubicación">{member.address || 'Sin dirección registrada'}</td>
                    <td data-label="Coincidencias">
                      {(member.similarity_score * 100).toFixed(0)}% · {member.match_reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </div>
  );
}

function CandidateClustersPanel({ clusters, isLoading, error }) {
  if (isLoading) {
    return <p className="adminEmpty">Cargando grupos por verificar...</p>;
  }
  if (error) {
    return <p className="statusMessage error">{error}</p>;
  }
  if (clusters.length === 0) {
    return <p className="adminEmpty">No hay grupos por verificar disponibles.</p>;
  }
  return (
    <div className="candidateClusterList">
      {clusters.map((cluster) => (
        <article className="candidateClusterCard" key={cluster.id}>
          <div>
            <span className="eyebrow">Grupo #{cluster.id} · {cluster.status}</span>
            <h3>{cluster.label}</h3>
          </div>
          <p>{cluster.explanation || 'Posible relación entre reportes; requiere verificación del personal.'}</p>
          <div className="clusterMembers">
            {cluster.members.map((member) => (
              <span key={member.incident_id}>
                #{member.incident_id} · {(member.similarity_score * 100).toFixed(0)}%
              </span>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

function IncidentTable({ incidents, selectedId, onSelect, isLoading }) {
  return (
    <div className="adminTableWrap">
      <table className="adminTable recordList">
        <thead>
          <tr>
            <th>ID</th>
            <th>Registro</th>
            <th>Distrito</th>
            <th>Categoría</th>
            <th>Momento del hecho</th>
            <th>Origen</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr><td colSpan="6" className="adminEmptyTable">Cargando incidentes…</td></tr>
          ) : incidents.map((incident) => (
            <tr
              className={selectedId === incident.id ? 'isSelected' : ''}
              key={incident.id}
              onClick={() => onSelect(incident)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(incident);
                }
              }}
              tabIndex="0"
            >
              <td><span className="idBadge">#{incident.id}</span></td>
              <td>{formatDateTime(incident.created_at)}</td>
              <td>{normalizeValue(incident.ai_extracted_data?.distrito)}</td>
              <td>{normalizeValue(incident.ai_extracted_data?.categoria_preliminar)}</td>
              <td data-label="Momento">
                <span className={'temporalBadge ' + (incident.ai_extracted_data?.temporal_relation || 'desconocido')}>
                  {normalizeValue(incident.ai_extracted_data?.temporal_relation)}
                </span>
              </td>
              <td data-label="Origen">
                {incident.police_input
                  ? 'Personal · ' + (incident.entered_by_badge || 'sin identificación')
                  : 'Ciudadano'}
              </td>
            </tr>
          ))}
          {!isLoading && incidents.length === 0 && (
            <tr>
              <td colSpan="6" className="adminEmptyTable">
                No hay incidentes que coincidan con los filtros.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function IncidentQualityCard({ incident, data }) {
  const fieldLabels = {
    descripcion_detallada: 'Descripción del incidente',
    distrito: 'Distrito',
    direccion_exacta: 'Ubicación exacta',
    fecha_hora_aproximada: 'Fecha y hora aproximada',
  };
  const missingFields = Object.entries(data.field_states || {})
    .filter(([, field]) => ['missing', 'ambiguous', 'unknown', 'declined'].includes(field?.status))
    .map(([field]) => fieldLabels[field] || SUMMARY_LABELS[field] || field);
  const qualityControl = incident.analysis_metadata?.quality_control;
  const issues = qualityControl?.issues?.length > 0
    ? qualityControl.issues
    : incident.review_reason
      ? [incident.review_reason]
      : missingFields;
  const hasLimitedReliability = qualityControl
    ? qualityControl.reliability === 'limited'
    : incident.requires_human_review || missingFields.length > 0;

  if (!qualityControl && !hasLimitedReliability) {
    return <p className="qualityControlCard">No hay una evaluación de calidad disponible. Verifique los datos del reporte.</p>;
  }

  return (
    <section className={`qualityControlCard ${hasLimitedReliability ? 'isLimited' : 'isReliable'}`} aria-label="Control de calidad asistido por IA">
      <div className="qualityControlHeader">
        <span className="qualityControlIcon" aria-hidden="true">{hasLimitedReliability ? '!' : '✓'}</span>
        <div>
          <span className="eyebrow">Control de calidad asistido por IA</span>
          <h4>{hasLimitedReliability ? 'Fiabilidad limitada' : 'Información suficientemente completa'}</h4>
        </div>
      </div>
      {hasLimitedReliability ? (
        <>
          <p>La información contiene elementos incompletos o poco claros. Verifica estos datos antes de tomar una decisión operativa.</p>
          {issues.length > 0 && <ul>{issues.slice(0, 4).map((issue) => <li key={issue}>{issue}</li>)}</ul>}
          {missingFields.length > 0 && <p className="qualityControlMissing"><strong>Datos pendientes:</strong> {missingFields.join(', ')}.</p>}
        </>
      ) : (
        <p>Revise los datos estructurados y compárelos con el relato del incidente.</p>
      )}
    </section>
  );
}

function IncidentDetail({ incident, related, isLoadingRelated, onFindRelated, onReindex }) {
  const data = incident?.ai_extracted_data || {};
  const isAnonymous = incident?.analysis_metadata?.anonymous === true
    || incident?.analysis_metadata?.registration_mode === 'anonymous';
  if (!incident) {
    return (
      <aside className="detailEmpty">
        <span className="detailIcon" aria-hidden="true"><ArrowUpRight /></span>
        <h3>Seleccione un incidente</h3>
        <p>Abra una fila para ver el resumen, la ubicación y los incidentes relacionados.</p>
      </aside>
    );
  }

  return (
    <aside className="incidentDetail">
      <div className="detailHeader">
        <div>
          <span className="eyebrow">Ficha operativa</span>
          <h3 id="incident-heading" tabIndex={-1}>Incidente #{incident.id}</h3>
        </div>
        <span className={incident.police_input ? 'sourceBadge staff' : 'sourceBadge'}>
          {incident.police_input ? 'Personal' : 'Ciudadano'}
        </span>
      </div>
      {incident.ai_summary_text && <strong className="aiLabel"><Sparkles size={16}/>Resumen de IA · Verifique el relato</strong>}
      <p className="detailSummary">
        {incident.ai_summary_text || data.descripcion_detallada || 'Sin resumen disponible.'}
      </p>
      {incident.ai_summary_text && data.descripcion_detallada && <details><summary>Ver relato registrado</summary><p className="originalReport">{data.descripcion_detallada}</p></details>}
      <IncidentQualityCard incident={incident} data={data} />
      <section className="detailContactCard" aria-label="Procedencia y contacto del incidente">
        <h4>Procedencia y contacto</h4>
        {incident.police_input ? (
          <dl className="detailGrid detailContactGrid">
            <div><dt>Registrado por</dt><dd>Personal administrativo o policial</dd></div>
            <div><dt>Identificador</dt><dd>{incident.entered_by_badge || 'No disponible'}</dd></div>
          </dl>
        ) : isAnonymous ? (
          <dl className="detailGrid detailContactGrid">
            <div><dt>Modalidad</dt><dd>Registro anónimo</dd></div>
            <div><dt>Contacto</dt><dd>No proporcionado</dd></div>
          </dl>
        ) : (
          <dl className="detailGrid detailContactGrid">
            <div><dt>Nombre</dt><dd>{incident.name || 'No proporcionado'}</dd></div>
            <div><dt>Teléfono</dt><dd>{incident.phone || 'No proporcionado'}</dd></div>
            <div><dt>Correo</dt><dd>{incident.email || 'No proporcionado'}</dd></div>
          </dl>
        )}
      </section>
      <dl className="detailGrid">
        <div><dt>Categoría</dt><dd>{normalizeValue(data.categoria_preliminar)}</dd></div>
        <div><dt>Distrito</dt><dd>{normalizeValue(data.distrito)}</dd></div>
        <div><dt>Ubicación</dt><dd>{data.direccion_exacta || 'Pendiente'}</dd></div>
        <div><dt>Momento</dt><dd>{data.fecha_hora_aproximada || 'Pendiente'}</dd></div>
        <div><dt>Fecha normalizada</dt><dd>{incident.occurred_at ? formatDateTime(incident.occurred_at) : 'No determinada'}</dd></div>
        <div><dt>Relación temporal</dt><dd>{normalizeValue(data.temporal_relation)}</dd></div>
        <div><dt>Recurrencia</dt><dd>{data.is_recurring ? data.recurrence_pattern || 'Sí' : 'No indicada'}</dd></div>
        <div><dt>Búsqueda de coincidencias</dt><dd>{incident.analysis_metadata?.embedding_status === 'indexed' ? 'Disponible' : 'Pendiente de preparación'}</dd></div>
      </dl>
      <div className="detailActions">
        <button className="secondaryButton" type="button" onClick={onFindRelated} disabled={isLoadingRelated}>
          {isLoadingRelated ? 'Buscando...' : 'Buscar similares'}
        </button>
        <details><summary>Mantenimiento de coincidencias</summary><p>Prepara este reporte para la búsqueda de incidentes relacionados. Puede consumir recursos de IA.</p><button className="ghostButton" type="button" onClick={onReindex}>Actualizar coincidencias</button></details>
      </div>
      {related && (
        <section className="relatedResults">
          <h4>Incidentes relacionados</h4>
          {related.length === 0 ? (
            <p className="adminEmpty">No se encontraron coincidencias suficientes.</p>
          ) : (
            <ul>
              {related.map((item) => (
                <li key={item.incident_id}>
                  <strong>#{item.incident_id}</strong>
                  <span>
                    {(item.similarity_score * 100).toFixed(0)}% · {item.match_reasons.join(', ')}
                    {' · '}{formatDateTime(item.occurred_at)}
                    {item.temporal_basis === 'created_at_fallback' ? ' (fecha de registro)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}

const INCIDENTS_PAGE_SIZE = 30;

function IncidentFilters({
  dateFilter,
  districtFilter,
  incidentSearch,
  setDateFilter,
  setDistrictFilter,
  setIncidentSearch,
  isOpen,
  onClose,
}) {
  const drawerRef = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    const drawer = drawerRef.current;
    drawer?.querySelector('button, input, select')?.focus();
    function containFocus(event) {
      if (event.key !== 'Tab') return;
      const fields = [...drawer.querySelectorAll('button:not(:disabled), input, select')];
      const first = fields[0], last = fields.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    drawer?.addEventListener('keydown', containFocus);
    return () => { drawer?.removeEventListener('keydown', containFocus); previous?.focus(); };
  }, [isOpen]);
  const activeFilters = [dateFilter, districtFilter !== 'Todos' ? districtFilter : '', incidentSearch]
    .filter(Boolean).length;

  function clearFilters() {
    setDateFilter('');
    setDistrictFilter('Todos');
    setIncidentSearch('');
  }

  return (
    <aside
      ref={drawerRef}
      aria-modal={isOpen ? true : undefined}
      className={`filterDrawer ${isOpen ? 'isOpen' : ''}`}
      aria-label="Filtros globales de incidentes"
      aria-hidden={!isOpen}
      role="dialog"
    >
      <div className="incidentFiltersHeader">
        <div>
          <span className="eyebrow">Filtros globales</span>
          <h2>Buscar información</h2>
          <p>Estos filtros se aplican en Inicio, Incidentes y Analítica.</p>
        </div>
        <div className="incidentFiltersActions">
          {activeFilters > 0 && <span className="filterCount">{activeFilters} activo{activeFilters > 1 ? 's' : ''}</span>}
          <button
            className="ghostButton"
            type="button"
            aria-label="Cerrar filtros"
            onClick={onClose}
          >
            Cerrar
          </button>
        </div>
      </div>
      <div className="incidentFilterFields" id="incident-filter-fields">
          <label className="field">
            <span>Fecha de registro</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Distrito</span>
            <select value={districtFilter} onChange={(event) => setDistrictFilter(event.target.value)}>
              {DISTRICTS.map((district) => <option key={district} value={district}>{normalizeValue(district)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>ID del incidente</span>
            <input
              type="search"
              placeholder="Ej. 24"
              value={incidentSearch}
              onChange={(event) => setIncidentSearch(event.target.value)}
            />
          </label>
          {activeFilters > 0 && (
            <button className="clearFiltersButton" type="button" onClick={clearFilters}>
              Limpiar filtros
            </button>
          )}
      </div>
      <button onClick={onClose}>Ver resultados</button>
    </aside>
  );
}

function IncidentPagination({ currentPage, totalPages, totalItems, pageStart, pageEnd, onPageChange }) {
  if (totalItems === 0) return null;

  return (
    <nav className="incidentPagination" aria-label="Paginación de incidentes">
      <span className="paginationSummary">Mostrando {pageStart}–{pageEnd} de {totalItems}</span>
      <div className="paginationControls">
        <button
          className="ghostButton"
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
        >
          Anterior
        </button>
        <span className="paginationPage">Página <strong>{currentPage}</strong> de {totalPages}</span>
        <button
          className="secondaryButton"
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
        >
          Siguiente
        </button>
      </div>
    </nav>
  );
}

function IncidentsPanel({
  incidents,
  initialIncident,
  onRefresh,
  isLoading,
}) {
  const [selectedIncident, setSelectedIncident] = useState(initialIncident);
  const previousList = useRef(incidents);
  useEffect(() => {
    if (selectedIncident) document.getElementById('incident-heading')?.focus();
  }, [selectedIncident]);
  const [related, setRelated] = useState(null);
  const [isLoadingRelated, setIsLoadingRelated] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(() =>
    Math.floor(Math.max(0, incidents.indexOf(initialIncident)) / INCIDENTS_PAGE_SIZE) + 1,
  );
  const totalPages = Math.max(1, Math.ceil(incidents.length / INCIDENTS_PAGE_SIZE));
  const pageStartIndex = (currentPage - 1) * INCIDENTS_PAGE_SIZE;
  const visibleIncidents = incidents.slice(pageStartIndex, pageStartIndex + INCIDENTS_PAGE_SIZE);

  useEffect(() => {
    if (previousList.current === incidents) return;
    previousList.current = incidents;
    setCurrentPage(1);
    setSelectedIncident(null);
    setRelated(null);
  }, [incidents]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  async function findRelated() {
    if (!selectedIncident) return;
    setIsLoadingRelated(true);
    setError('');
    try {
      const result = await apiRequest('/v1/incidents/' + selectedIncident.id + '/related?top_k=8');
      setRelated(result.items);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudieron buscar similares.');
    } finally {
      setIsLoadingRelated(false);
    }
  }

  async function reindex() {
    if (!selectedIncident) return;
    setError('');
    setActionMessage('');
    try {
      await apiRequest('/v1/incidents/' + selectedIncident.id + '/semantic-index', { method: 'POST' });
      setActionMessage('Embedding del incidente #' + selectedIncident.id + ' actualizado.');
      await onRefresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudieron actualizar las coincidencias.');
    }
  }

  return (
    <section className="adminPanel workspacePanel">
      <div className="sectionIntro">
        <div>
          <span className="eyebrow">Consulta operacional</span>
          <h2>Lista y ficha del incidente</h2>
          <p>Seleccione un registro para ver la ficha y buscar incidentes similares.</p>
        </div>
        <button className="secondaryButton" type="button" onClick={onRefresh}>↻ Actualizar lista</button>
      </div>
      {actionMessage && <p className="statusMessage success">{actionMessage}</p>}
      {error && <p className="statusMessage error">{error}</p>}
      <div className="incidentWorkspace">
        <IncidentTable
          incidents={visibleIncidents}
          selectedId={selectedIncident?.id}
          isLoading={isLoading}
          onSelect={(incident) => {
            setSelectedIncident(incident);
            setRelated(null);
            setActionMessage('');
          }}
        />
        <IncidentDetail
          incident={selectedIncident}
          related={related}
          isLoadingRelated={isLoadingRelated}
          onFindRelated={findRelated}
          onReindex={reindex}
        />
      </div>
      <IncidentPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={incidents.length}
        pageStart={pageStartIndex + 1}
        pageEnd={Math.min(pageStartIndex + INCIDENTS_PAGE_SIZE, incidents.length)}
        onPageChange={setCurrentPage}
      />
    </section>
  );
}

function QuestionExamples({ examples, onPick, target }) {
  return <div className="questionExamples">
    {examples.map(question => <button type="button" key={question} onClick={() => {
      onPick(question);
      document.getElementById(target)?.focus();
    }}>{question}</button>)}
  </div>;
}

function AnalyticsPanel({ incidents }) {
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState(null);
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState([]);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');
  const categories = Object.entries(
    countBy(incidents, (incident) => incident.ai_extracted_data?.categoria_preliminar),
  ).sort(([, countA], [, countB]) => countB - countA);
  const districts = Object.entries(
    countBy(incidents, (incident) => incident.ai_extracted_data?.distrito),
  ).sort(([, countA], [, countB]) => countB - countA);
  const staffReports = incidents.filter((incident) => incident.police_input).length;
  const limitedReliability = incidents.filter((incident) => incident.requires_human_review).length;

  useEffect(() => {
    let cancelled = false;
    async function loadSession() {
      setIsSessionLoading(true);
      try {
        const storedSessionId = sessionStorage.getItem(OPERATIONAL_SESSION_STORAGE_KEY);
        let session;
        if (storedSessionId) {
          try {
            session = await apiRequest(`/v1/operational/sessions/${storedSessionId}`);
          } catch {
            sessionStorage.removeItem(OPERATIONAL_SESSION_STORAGE_KEY);
          }
        }
        if (!session) {
          session = await apiRequest('/v1/operational/sessions', { method: 'POST' });
          sessionStorage.setItem(OPERATIONAL_SESSION_STORAGE_KEY, session.session_id);
        }
        if (!cancelled) {
          setSessionId(session.session_id);
          setMessages(session.messages ?? []);
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError instanceof Error ? requestError.message : 'No se pudo iniciar el asistente.');
        }
      } finally {
        if (!cancelled) setIsSessionLoading(false);
      }
    }
    loadSession();
    return () => { cancelled = true; };
  }, []);

  async function runQuery(event) {
    event.preventDefault();
    if (!query.trim() || !sessionId || isRunning) return;
    const submittedQuery = query.trim();
    setMessages((current) => [...current, { role: 'user', content: submittedQuery }]);
    setQuery('');
    setAnswer(null);
    setIsRunning(true);
    setError('');
    try {
      const result = await apiRequest(`/v1/operational/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: submittedQuery }),
      });
      setAnswer(result);
      setMessages((current) => [...current, { role: 'assistant', content: result.answer }]);
    } catch (requestError) {
      setQuery(current => current || submittedQuery);
      setMessages(current => current.slice(0, -1));
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar al asistente.');
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <section className="adminPanel workspacePanel">
      <div className="sectionIntro">
        <div>
          <span className="eyebrow">Lectura del territorio</span>
          <h2>Analítica operativa</h2>
          <p>Consulte la distribución de reportes y explore tendencias con el asistente.</p>
        </div>
      </div>
      <div className="analyticsKpis">
        <StatCard label="Registros totales" value={incidents.length} />
        <StatCard label="Ingresados por personal" value={staffReports} />
        <StatCard label="Fiabilidad limitada" value={limitedReliability} />
      </div>
      <div className="analyticsGrid">
        <article className="insightCard">
          <h3>Distribución por distrito</h3>
          {districts.map(([district, count]) => (
            <div className="insightRow" key={district}>
              <span>{normalizeValue(district)}</span><strong>{count}</strong>
            </div>
          ))}
          {districts.length === 0 && <p className="adminEmpty">Sin datos.</p>}
        </article>
        <article className="insightCard">
          <h3>Categorías más frecuentes</h3>
          {categories.slice(0, 6).map(([category, count]) => (
            <div className="insightRow" key={category}>
              <span>{normalizeValue(category)}</span><strong>{count}</strong>
            </div>
          ))}
          {categories.length === 0 && <p className="adminEmpty">Sin datos.</p>}
        </article>
      </div>
      <div className="assistantSessionMeta">
        <span className={'statusDot ' + (sessionId ? 'ready' : '')} />
        {isSessionLoading
          ? 'Conectando con la sesión del asistente…'
          : sessionId
            ? 'Asistente conectado'
            : 'Sesión no disponible. Vuelva a abrir Analítica.'}
      </div>
      <form className="agentQueryBox" onSubmit={runQuery}>
        <label htmlFor="operational-query"><strong>Consulte al asistente operativo</strong></label>
        <p className="queryHint">Los filtros del panel no se envían al asistente. Indique el distrito y las fechas en su pregunta.</p>
        {!query && !isRunning && <QuestionExamples target="operational-query" onPick={setQuery}
          examples={['¿Cuántos incidentes hubo esta semana?', '¿Qué categorías predominan en Llorente?']} />}
        <ChatTranscript messages={messages} isLoading={isRunning} loadingLabel="Consultando incidentes" />
        <div className="queryRow">
          <MessageInput
            id="operational-query"
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            placeholder="Ej. ¿Qué incidentes de ruido hubo en Llorente?"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="primaryButton" type="submit" disabled={isRunning || isSessionLoading || !sessionId || !query.trim()}>
            {isRunning ? 'Consultando...' : 'Consultar'}
          </button>
        </div>
      </form>
      {error && <p className="statusMessage error">{error}</p>}
      {answer && (
        <article className="agentAnswer">
          <div className="answerHeader">
            <h3>Verificación de la última respuesta</h3>
            <span>{answer.steps?.length || 0} pasos trazables · {answer.trace_id}</span>
          </div>
          {answer.incident_citations?.length > 0 && (
            <p className="citationLine">
              Incidentes consultados: {answer.incident_citations.map((id) => '#' + id).join(', ')}
            </p>
          )}
          {answer.incident_citations?.length === 0 && (
            <p className="citationLine">La respuesta no utilizó incidentes concretos como cita.</p>
          )}
        </article>
      )}
    </section>
  );
}

function PolicyAssistantPanel() {
  const [query, setQuery] = useState('');
  const [audience, setAudience] = useState('administrative');
  const [operationalContext, setOperationalContext] = useState('');
  const [messages, setMessages] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('sgciu.policy.history') || '[]');
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState(null);
  const [corpus, setCorpus] = useState(null);
  const [isQuerying, setIsQuerying] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [error, setError] = useState('');

  async function loadCorpus() {
    try {
      setCorpus(await apiRequest('/v1/legal-rag/corpus'));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el corpus normativo.');
    }
  }

  useEffect(() => {
    loadCorpus();
  }, []);

  useEffect(() => {
    sessionStorage.setItem('sgciu.policy.history', JSON.stringify(messages.slice(-24)));
  }, [messages]);

  async function indexCorpus() {
    setIsIndexing(true);
    setError('');
    try {
      await apiRequest('/v1/legal-rag/corpus/index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false }),
      });
      await loadCorpus();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo indexar el corpus.');
    } finally {
      setIsIndexing(false);
    }
  }

  async function askPolicy(event) {
    event.preventDefault();
    if (!query.trim()) return;
    const submittedQuery = query.trim();
    setMessages((current) => [...current, { role: 'user', content: submittedQuery }]);
    setQuery('');
    setResult(null);
    setIsQuerying(true);
    setError('');
    try {
      const response = await apiRequest('/v1/legal-rag/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: submittedQuery,
          audience,
          operational_context: operationalContext.trim() || null,
        }),
      });
      setMessages((current) => [...current, { role: 'assistant', content: response.answer }]);
      setResult(response);
    } catch (requestError) {
      setQuery(current => current || submittedQuery);
      setMessages(current => current.slice(0, -1));
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar la normativa.');
    } finally {
      setIsQuerying(false);
    }
  }

  return (
    <section className="adminPanel workspacePanel policyWorkspace">
      <div className="sectionIntro">
        <div>
          <span className="eyebrow">Normativa autorizada</span>
          <h2>Consulta de procedimientos</h2>
          <p>Consulte los procedimientos municipales y verifique las fuentes citadas.</p>
        </div>
        <details className="corpusMaintenance"><summary>Administrar fuentes normativas</summary><div className="corpusStatus">
          <span className={'statusDot ' + (corpus?.indexed_documents > 0 ? 'ready' : '')} />
          <span>{corpus?.indexed_documents > 0 ? corpus.indexed_documents + ' documentos disponibles' : 'Fuentes pendientes de preparación'}</span>
          <button className="ghostButton" type="button" onClick={indexCorpus} disabled={isIndexing}>
            {isIndexing ? 'Preparando fuentes…' : 'Actualizar fuentes normativas'}
          </button>
        </div></details>
      </div>
      <form className="policyQuery" onSubmit={askPolicy}>

        <div className="policyContextGrid">
          <label className="field" htmlFor="policy-audience">
            <span>Perfil que consulta</span>
            <select id="policy-audience" value={audience} onChange={(event) => setAudience(event.target.value)}>
              <option value="administrative">Personal administrativo</option>
              <option value="police">Personal policial</option>
            </select>
          </label>
          <label className="field" htmlFor="policy-context">
            <span>Situación del incidente <small>(opcional)</small></span>
            <input
              id="policy-context"
              type="text"
              placeholder="Ej. pelea en curso reportada en San Joaquín"
              value={operationalContext}
              onChange={(event) => setOperationalContext(event.target.value)}
            />
          </label>
        </div>
        <ChatTranscript messages={messages} isLoading={isQuerying} loadingLabel="Interpretando la normativa para SGCIU" />
        <label htmlFor="policy-query"><strong>¿Qué procedimiento desea consultar?</strong></label>
        {!query && !isQuerying && <QuestionExamples target="policy-query" onPick={setQuery}
          examples={['¿Cómo se tramita una denuncia por ruido?', '¿Qué datos debe incluir el reporte?']} />}
        <MessageInput
          id="policy-query"
          placeholder="Ej. ¿Qué procedimiento aplica para una denuncia de ruido?"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button className="primaryButton" type="submit" disabled={isQuerying || !query.trim()}>
          {isQuerying ? 'Revisando fuentes...' : 'Consultar normativa'}
        </button>
      </form>
      {error && <p className="statusMessage error">{error}</p>}
      {result && (
        <article className="policyAnswer">
          <div className="answerHeader">
            <h3>{result.insufficient_evidence ? 'No se pudo confirmar la respuesta' : 'Fuentes de la respuesta'}</h3>
            <span>{result.insufficient_evidence ? 'Evidencia insuficiente' : (result.citations?.length || 0) + ' fuentes'}</span>
          </div>
          {result.operational_guidance?.length > 0 && (
            <div className="operationalGuidance">
              <strong>Aplicación operativa:</strong>
              <ul>{result.operational_guidance.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          )}
          {result.citations?.length > 0 && (
            <div className="citationCards">
              {result.citations.map((citation) => (
                <article key={citation.source_id}>
                  <strong>[{citation.source_id}] {citation.document_title}</strong>
                  <span>Página {citation.pdf_page} · {citation.source_category}</span>
                  <p>{citation.excerpt}</p>
                </article>
              ))}
            </div>
          )}
        </article>
      )}
    </section>
  );
}

function InternalIncidentForm({ onSaved }) {
  const [enteredByBadge, setEnteredByBadge] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [extractedData, setExtractedData] = useState(INITIAL_EXTRACTED_DATA);
  const [isAiComplete, setIsAiComplete] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [truthConfirmation, setTruthConfirmation] = useState(false);
  const [dataUsageConsent, setDataUsageConsent] = useState(false);
  const [isStarting, setIsStarting] = useState(true);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  async function startSession() {
    setIsStarting(true);
    setError('');
    try {
      const data = await apiRequest('/v1/internal-intake/sessions', {
        method: 'POST',
      });
      setSessionId(data.session_id);
      setMessages([{ role: 'assistant', content: data.assistant_message }]);
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'No se pudo iniciar el registro.');
    } finally {
      setIsStarting(false);
    }
  }

  useEffect(() => {
    startSession();
  }, []);

  const canSubmit = Boolean(
    sessionId &&
      enteredByBadge.trim() &&
      isAiComplete &&
      truthConfirmation &&
      dataUsageConsent &&
      !isSubmitting,
  );

  async function handleSendMessage(event) {
    event.preventDefault();
    const trimmedMessage = currentMessage.trim();
    if (!trimmedMessage || !sessionId || isChatLoading) {
      return;
    }

    setCurrentMessage('');
    setError('');
    setIsChatLoading(true);
    try {
      const data = await apiRequest(`/v1/internal-intake/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmedMessage }),
      });
      setMessages(data.messages);
      setExtractedData(data.extracted_data);
      setIsAiComplete(Boolean(data.is_complete));
      setSummaryText(data.summary_text ?? '');
    } catch (chatError) {
      setError(chatError instanceof Error ? chatError.message : 'No se pudo analizar el mensaje.');
    } finally {
      setIsChatLoading(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setError('');
    setSuccessMessage('');
    setIsSubmitting(true);
    try {
      const saved = await apiRequest(`/v1/internal-intake/sessions/${sessionId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entered_by_badge: enteredByBadge.trim(),
          truth_confirmation: truthConfirmation,
          data_usage_consent: dataUsageConsent,
        }),
      });
      if (onSaved) {
        await onSaved(saved);
      }
      setSuccessMessage(`Incidente #${saved.id} guardado correctamente.`);
      setEnteredByBadge('');
      setMessages([]);
      setCurrentMessage('');
      setExtractedData(INITIAL_EXTRACTED_DATA);
      setIsAiComplete(false);
      setSummaryText('');
      setTruthConfirmation(false);
      setDataUsageConsent(false);
      await startSession();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo guardar el incidente.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="internalIncidentForm" onSubmit={handleSubmit}>
      <label className="field internalBadgeField" htmlFor="enteredByBadge">
        <span>Identificación del funcionario</span>
        <input
          id="enteredByBadge"
          type="text"
          autoComplete="off"
          placeholder="Ej. POL-042 o ADM-015"
          value={enteredByBadge}
          onChange={(event) => setEnteredByBadge(event.target.value)}
        />
        <small>Este dato se registra manualmente para identificar al funcionario responsable.</small>
      </label>

      <div className="chatPanel">
        <ChatTranscript
          messages={messages}
          isLoading={isStarting || isChatLoading}
          loadingLabel={isStarting ? 'Preparando la sesión' : 'Extrayendo y verificando la información'}
        />
        <div className="chatInputRow">
          <MessageInput
            aria-label="Mensaje para el asistente interno"
            placeholder="Describa la denuncia recibida..."
            value={currentMessage}
            disabled={!sessionId || isStarting || isChatLoading}
            onChange={(event) => setCurrentMessage(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') handleSendMessage(event);
            }}
          />
          <button type="button" disabled={!sessionId || isStarting || isChatLoading} onClick={handleSendMessage}>
            {isChatLoading ? 'Enviando...' : 'Enviar'}
          </button>
        </div>
      </div>

      <section className="internalSummary">
        <h3>Resumen extraído</h3>
        {isAiComplete ? (
          <ul>
            {buildDetailBullets(extractedData).map((item) => (
              <li key={`${item.label}-${item.value}`}><strong>{item.label}:</strong> {item.value}</li>
            ))}
          </ul>
        ) : (
          <p className="summaryPlaceholder">El resumen aparecerá cuando el asistente termine de recolectar la información.</p>
        )}
        {summaryText && <p className="internalSummaryText">{summaryText}</p>}
      </section>

      <div className="consentGroup">
        <label className="checkField">
          <input
            type="checkbox"
            checked={truthConfirmation}
            onChange={(event) => setTruthConfirmation(event.target.checked)}
          />
          <span>Confirmo que la información registrada corresponde a la denuncia recibida.</span>
        </label>
        <label className="checkField">
          <input
            type="checkbox"
            checked={dataUsageConsent}
            onChange={(event) => setDataUsageConsent(event.target.checked)}
          />
          <span>Confirmo el uso institucional de los datos para gestionar el incidente.</span>
        </label>
      </div>

      <button className="internalSubmitButton" type="submit" disabled={!canSubmit}>
        {isSubmitting ? 'Guardando...' : 'Guardar incidente interno'}
      </button>
      {!enteredByBadge.trim() && <p className="statusMessage warning">Indique la identificación del funcionario.</p>}
      {error && <p className="statusMessage error">{error}</p>}
      {successMessage && <p className="statusMessage success">{successMessage}</p>}
    </form>
  );
}

function AdminOverview({ filteredComplaints, dateFilter, navigate }) {
  const selectedDay = dateFilter || toDateKey(new Date());
  const dayCount = filteredComplaints.filter(item => toDateKey(new Date(item.created_at)) === selectedDay).length;
  const week = new Set(getLastSevenDays().map(toDateKey));
  const chartRecords = dateFilter ? filteredComplaints : filteredComplaints.filter(item => week.has(toDateKey(new Date(item.created_at))));
  const categories = Object.entries(countBy(filteredComplaints, item => item.ai_extracted_data?.categoria_preliminar));
  const mostCommonCategory = categories.length ? normalizeValue(categories.sort((a,b) => b[1]-a[1])[0][0]) : 'Sin datos';
  const latest = filteredComplaints.reduce((last, item) => !last || new Date(item.created_at) > new Date(last.created_at) ? item : last, null);
  const lastReportHour = latest ? formatDateTime(latest.created_at) : 'Sin datos';

  return (
    <>
        <section className="adminStats" aria-label="Indicadores principales">
          <StatCard icon={CalendarDays} label={dateFilter ? 'Reportes del día' : 'Reportes de hoy'} value={dayCount} />
          <StatCard icon={Tags} label="Categoría más común" value={mostCommonCategory} />
          <StatCard icon={Clock3} label="Último reporte" value={lastReportHour} />
        </section>

        <section className="adminCharts">
          <article className="adminPanel">
            <h2>{dateFilter ? 'Reportes por distrito' : 'Actividad semanal'}</h2>
            {dateFilter ? <DistributionChart complaints={chartRecords} field="distrito" /> : <WeeklyReportsChart complaints={chartRecords} />}
          </article>

          <article className="adminPanel">
            <h2>Categorías frecuentes</h2>
            <small>{dateFilter ? 'Día seleccionado' : 'Últimos 7 días'}</small>
            <DistributionChart complaints={chartRecords} field="categoria_preliminar" />
          </article>
        </section>

        <section className="adminPanel">
          <div className="adminPanelHeader">
            <h2>Incidentes registrados</h2>
            <span>{filteredComplaints.length} {filteredComplaints.length === 1 ? 'resultado' : 'resultados'}</span>
          </div>

          <div className="adminTableWrap">
            <table className="adminTable recordList">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Fecha de reporte</th>
                  <th>Distrito</th>
                  <th>Categoría</th>
                  <th>Relación</th>
                  <th>Dirección</th>
                  <th>Origen</th>
                </tr>
              </thead>
              <tbody>
                {filteredComplaints.map((complaint) => (
                  <tr key={complaint.id}>
                    <td>
                      <button className="openRecord" aria-label={`Abrir incidente ${complaint.id}`} onClick={() => navigate('Incidentes', complaint)}>#{complaint.id} <ArrowUpRight size={15} /></button>
                    </td>
                    <td>{formatDateTime(complaint.created_at)}</td>
                    <td>
                      <span className="tableBadge district">
                        {normalizeValue(complaint.ai_extracted_data?.distrito)}
                      </span>
                    </td>
                    <td>
                      <span className="tableBadge category">
                        {normalizeValue(complaint.ai_extracted_data?.categoria_preliminar)}
                      </span>
                    </td>
                    <td data-label="Relación">{normalizeValue(complaint.ai_extracted_data?.relacion_incidente)}</td>
                    <td data-label="Dirección">{normalizeValue(complaint.ai_extracted_data?.direccion_exacta)}</td>
                    <td data-label="Origen">
                      {complaint.police_input
                        ? `Personal · ${complaint.entered_by_badge || 'Identificación no disponible'}`
                        : 'Ciudadano'}
                    </td>
                  </tr>
                ))}

                {filteredComplaints.length === 0 && (
                  <tr>
                    <td colSpan="7" className="adminEmptyTable">
                      No hay incidentes que coincidan con los filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
    </>
  );
}

function AdminWorkspace({ user, onLogout }) {
  const screen = useMemo(() => window.matchMedia('(max-width: 1024px)'), []);
  const [compact, setCompact] = useState(screen.matches);
  const [isMenuOpen, setIsMenuOpen] = useState(!screen.matches);
  const [initialIncident, setInitialIncident] = useState(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  useEffect(() => { document.title = 'Panel institucional · SGCIU · Flores'; }, []);
  const [activeItem, setActiveItem] = useState(
    window.location.pathname.includes('/registrar-incidente')
      ? 'Registrar incidente'
      : 'Inicio',
  );
  const [complaints, setComplaints] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('Todos');
  const [incidentSearch, setIncidentSearch] = useState('');
  const [recurrentPatterns, setRecurrentPatterns] = useState([]);
  const [isPatternsLoading, setIsPatternsLoading] = useState(true);
  const [patternsError, setPatternsError] = useState('');
  const [candidateClusters, setCandidateClusters] = useState([]);
  const [isClustersLoading, setIsClustersLoading] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalculationMessage, setRecalculationMessage] = useState('');

  async function refreshComplaints() {
    setIsLoading(true);
    setLoadError('');
    try {
      setComplaints(await apiRequest('/complaints'));
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Ocurrió un error inesperado al cargar los incidentes.',
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshRecurrentPatterns() {
    setIsPatternsLoading(true);
    setPatternsError('');
    try {
      setRecurrentPatterns(await apiRequest('/v1/incidents/clusters/recurrent'));
    } catch (error) {
      setPatternsError(
        error instanceof Error
          ? error.message
          : 'Ocurrió un error al cargar los patrones recurrentes.',
      );
    } finally {
      setIsPatternsLoading(false);
    }
  }

  async function refreshCandidateClusters() {
    setIsClustersLoading(true);
    try {
      setCandidateClusters(await apiRequest('/v1/incidents/clusters/candidates'));
    } catch (error) {
      setPatternsError(
        error instanceof Error
          ? error.message
          : 'Ocurrió un error al cargar los grupos por verificar.',
      );
    } finally {
      setIsClustersLoading(false);
    }
  }

  useEffect(() => {
    refreshComplaints();
    refreshRecurrentPatterns();
    refreshCandidateClusters();
  }, []);

  async function recalculateSemanticIndex() {
    setIsRecalculating(true);
    setRecalculationMessage('');
    setPatternsError('');
    try {
      const result = await apiRequest('/v1/incidents/clusters/recalculate', { method: 'POST' });
      setRecalculationMessage(
        result.embeddings_failed
          ? 'El cálculo terminó con algunas coincidencias pendientes.'
          : result.embeddings_updated + ' incidentes preparados y ' + result.clusters_rebuilt + ' grupos actualizados.',
      );
      await Promise.all([
        refreshComplaints(),
        refreshRecurrentPatterns(),
        refreshCandidateClusters(),
      ]);
    } catch (error) {
      setPatternsError(
        error instanceof Error ? error.message : 'No se pudo recalcular la agrupación semántica.',
      );
    } finally {
      setIsRecalculating(false);
    }
  }

  const filteredComplaints = useMemo(
    () =>
      complaints.filter((complaint) => {
        const complaintDate = dateFilter && toDateKey(new Date(complaint.created_at));
        const complaintDistrict = complaint.ai_extracted_data?.distrito;
        const matchesDate = !dateFilter || complaintDate === dateFilter;
        const matchesDistrict = districtFilter === 'Todos' || complaintDistrict === districtFilter;
        const matchesIncident = !incidentSearch || String(complaint.id).includes(incidentSearch);

        return matchesDate && matchesDistrict && matchesIncident;
      }),
    [complaints, dateFilter, districtFilter, incidentSearch],
  );

  const activeFilterCount = [dateFilter, districtFilter !== 'Todos' ? districtFilter : '', incidentSearch]
    .filter(Boolean).length;

  useEffect(() => {
    function closeFiltersOnEscape(event) {
      if (event.key === 'Escape') {
        setIsFiltersOpen(false);
        if (compact) setIsMenuOpen(false);
      }
    }
    document.addEventListener('keydown', closeFiltersOnEscape);
    return () => document.removeEventListener('keydown', closeFiltersOnEscape);
  }, [compact]);

  const showFilters = ['Inicio', 'Incidentes', 'Analítica'].includes(activeItem);
  function navigate(label, incident = null) {
    setInitialIncident(incident);
    setActiveItem(label);
    if (compact) {
      setIsMenuOpen(false);
      if (!incident) requestAnimationFrame(() => document.getElementById('admin-title')?.focus({ preventScroll: true }));
    }
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const update = () => { setCompact(screen.matches); setIsMenuOpen(!screen.matches); };
    screen.addEventListener('change', update);
    return () => screen.removeEventListener('change', update);
  }, [screen]);

  return (
    <div className={`adminShell ${isMenuOpen ? 'isOpen' : 'isCollapsed'}`}>
      <button
        className="adminToggle"
        type="button"
        aria-label={isMenuOpen ? 'Ocultar menú administrativo' : 'Mostrar menú administrativo'}
        onClick={() => setIsMenuOpen((open) => !open)}
        aria-expanded={isMenuOpen}
        aria-controls="workspace-nav"
        disabled={isFiltersOpen}
      >
        {isMenuOpen ? <PanelLeftClose size={19}/> : <Menu size={20}/>}
      </button>
      {isMenuOpen && <div className="navShade" onClick={() => setIsMenuOpen(false)} />}
      <aside id="workspace-nav" className="adminNav" aria-label="Navegación administrativa" inert={isFiltersOpen || !isMenuOpen ? true : undefined}>
        <div className="adminBrand">
          <img src={logoFlores} alt="Logo Municipalidad de Flores" />
          {isMenuOpen && <strong>Municipalidad de Flores</strong>}
        </div>

        <nav className="adminNavList">
          {NAV_ITEMS.map((item) => (
            <button
              className={activeItem === item.label ? 'active' : ''}
              key={item.label}
              type="button"
              onClick={() => navigate(item.label)}
              aria-current={activeItem === item.label ? 'page' : undefined}
            >
              <item.icon aria-hidden="true" size={20} />
              <strong>{item.label}</strong>
            </button>
          ))}
        </nav>
      </aside>

      <a className="skipLink" href="#admin-content">Ir al contenido</a>
      <main className="adminContent" id="admin-content" inert={isFiltersOpen || (compact && isMenuOpen) ? true : undefined}>
        <header className="adminTop">
          <div className="adminTopHeading">
            <p>SGCIU · Municipalidad de Flores</p>
            <h1 id="admin-title" tabIndex={-1}>{activeItem === 'Inicio' ? 'Panel municipal' : activeItem}</h1>
          </div>
          <div className="adminTopActions">
            {showFilters && <button
              className={`filterLauncher ${activeFilterCount > 0 ? 'hasActiveFilters' : ''}`}
              type="button"
              aria-expanded={isFiltersOpen}
              aria-controls="incident-filter-fields"
              onClick={() => setIsFiltersOpen(true)}
            >
              <SlidersHorizontal size={18} />Filtros {activeFilterCount || ''}
            </button>}
            <div className="adminSessionActions">
              <span className="adminUserBadge">
                {user.role === 'police' ? 'Policía' : 'Administrativo'} · {user.username}
              </span>
              <button className="ghostButton" type="button" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={19}/></button>
            </div>
          </div>
        </header>
        {showFilters && activeFilterCount > 0 && <div className="dataFilters">
          {dateFilter && <button onClick={() => setDateFilter('')}>{dateFilter} ×</button>}
          {districtFilter !== 'Todos' && <button onClick={() => setDistrictFilter('Todos')}>{normalizeValue(districtFilter)} ×</button>}
          {incidentSearch && <button onClick={() => setIncidentSearch('')}>ID · {incidentSearch} ×</button>}
        </div>}

        {activeItem === 'Agrupación recurrente' && (
          <section className="adminPanel recurrentPatternsPanel">
            <div className="adminPanelHeader">
              <div>
                <h2>Patrones de los últimos 30 días</h2>
                <p>Revise las coincidencias sugeridas antes de tomar una decisión.</p>
              </div>
              <div className="panelActions">
                <button className="secondaryButton" type="button" onClick={refreshRecurrentPatterns}>
                  ↻ Actualizar
                </button>
                <details className="maintenanceDisclosure"><summary>Mantenimiento de coincidencias</summary><p>Actualiza las coincidencias y los grupos. Puede tardar y consumir recursos de IA.</p><button
                  className="primaryButton"
                  type="button"
                  onClick={recalculateSemanticIndex}
                  disabled={isRecalculating}
                >
                  {isRecalculating ? 'Calculando…' : 'Actualizar agrupaciones'}
                </button></details>
              </div>
            </div>
            {recalculationMessage && <p className="statusMessage success">{recalculationMessage}</p>}
            <RecurrentPatternsPanel
              patterns={recurrentPatterns}
              isLoading={isPatternsLoading}
              error={patternsError}
            />
            <div className="subPanel">
              <div className="subPanelHeader">
                <div>
                  <span className="eyebrow">Agrupaciones preliminares</span>
                  <h3>Grupos por verificar</h3>
                  <p>Verifique las coincidencias antes de tratarlas como un patrón recurrente.</p>
                </div>
              </div>
              <CandidateClustersPanel
                clusters={candidateClusters}
                isLoading={isClustersLoading}
                error={patternsError}
              />
            </div>
          </section>
        )}

        {activeItem === 'Registrar incidente' && (
          <section className="adminPanel internalIncidentPanel">
            <div className="adminPanelHeader">
              <div>
                <h2>Registrar incidente interno</h2>
                <p>Utilice este formulario para denuncias recibidas presencialmente o por vía verbal.</p>
              </div>
              <span>Registro administrativo</span>
            </div>
            <InternalIncidentForm onSaved={refreshComplaints} />
          </section>
        )}

        {activeItem === 'Incidentes' && (
          <IncidentsPanel
            initialIncident={initialIncident}
            incidents={filteredComplaints}
            onRefresh={refreshComplaints}
            isLoading={isLoading}
          />
        )}

        {activeItem === 'Revisiones' && <ReviewWorkspace api={apiRequest} user={user} onRefresh={refreshComplaints} />}

        {activeItem === 'Analítica' && <AnalyticsPanel incidents={filteredComplaints} />}

        {activeItem === 'Asistente de Políticas' && <PolicyAssistantPanel />}

        {showFilters && loadError && <div className="statusMessage error" role="alert">
          <p>{loadError}</p><button onClick={refreshComplaints}>Reintentar</button>
        </div>}
        {activeItem === 'Inicio' && isLoading && <p role="status">Cargando reportes…</p>}

        {activeItem === 'Inicio' && !isLoading && !loadError && (
          <AdminOverview filteredComplaints={filteredComplaints} dateFilter={dateFilter} navigate={navigate} />
        )}
      </main>
      <div
        className={`filterDrawerBackdrop ${isFiltersOpen ? 'isVisible' : ''}`}
        aria-hidden={!isFiltersOpen}
        onClick={() => setIsFiltersOpen(false)}
      />
      <IncidentFilters
        dateFilter={dateFilter}
        districtFilter={districtFilter}
        incidentSearch={incidentSearch}
        setDateFilter={setDateFilter}
        setDistrictFilter={setDistrictFilter}
        setIncidentSearch={setIncidentSearch}
        isOpen={isFiltersOpen}
        onClose={() => setIsFiltersOpen(false)}
      />
    </div>
  );
}

function AdminLogin({ onAuthenticated }) {
  useEffect(() => { document.title = 'Acceso institucional · SGCIU · Flores'; }, []);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!username.trim() || !password) return;
    setIsSubmitting(true);
    setError('');
    try {
      const session = await apiRequest('/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      clearAdminSession();
      sessionStorage.setItem(ADMIN_AUTH_STORAGE_KEY, JSON.stringify(session));
      onAuthenticated(session.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo iniciar sesión.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="authShell">
      <section className="authCard" aria-labelledby="admin-login-title">
        <img src={logoFlores} alt="Logo Municipalidad de Flores" />

        <span className="eyebrow">SGCIU · Municipalidad de Flores</span>
        <h1 id="admin-login-title">Acceso institucional</h1>
        <p>Inicie sesión para consultar y gestionar la información operativa.</p>
        <form onSubmit={handleSubmit}>
          <label className="field" htmlFor="admin-username">
            <span>Usuario</span>
            <input
              id="admin-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>
          <label className="field" htmlFor="admin-password">
            <span>Contraseña</span>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="statusMessage error" role="alert">{error}</p>}
          <button className="primaryButton" type="submit" disabled={isSubmitting || !username.trim() || !password}>
            {isSubmitting ? 'Ingresando…' : 'Iniciar sesión'}
          </button>
        </form>
        <p>¿Necesita acceso o ayuda con su cuenta? Contacte a la persona administradora de SGCIU en su institución.</p>
        <a href="/">Volver al reporte ciudadano</a>
      </section>
    </main>
  );
}

function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function validateSession() {
      try {
        const storedAuth = JSON.parse(sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY) || 'null');
        if (!storedAuth?.access_token) return;
        const currentUser = await apiRequest('/v1/auth/me');
        if (!cancelled) setUser(currentUser);
      } catch {
        clearAdminSession();
      } finally {
        if (!cancelled) setIsChecking(false);
      }
    }
    validateSession();
    function handleExpiredSession() {
      setUser(null);
    }
    window.addEventListener('sgciu-auth-expired', handleExpiredSession);
    return () => {
      cancelled = true;
      window.removeEventListener('sgciu-auth-expired', handleExpiredSession);
    };
  }, []);

  async function logout() {
    try {
      await apiRequest('/v1/auth/logout', { method: 'POST' });
    } finally {
      clearAdminSession();
      setUser(null);
    }
  }

  if (isChecking) {
    return <main className="authShell"><p className="authLoading">Validando sesión…</p></main>;
  }
  if (!user) {
    return <AdminLogin onAuthenticated={setUser} />;
  }
  return <AdminWorkspace user={user} onLogout={logout} />;
}

export default AdminDashboard;
