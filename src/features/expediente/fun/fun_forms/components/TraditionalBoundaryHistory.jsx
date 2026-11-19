import { useId } from 'react';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import { CHANGE_LOG_LABELS, renderChangeLogValue } from './changeLogColumns.js';

const OPERATION_LABELS = { CREACION: 'CREACIÓN', MODIFICACION: 'MODIFICACIÓN', ELIMINACION: 'ELIMINACIÓN' };
const COLUMN_LABELS = ['Fecha', 'Operación', 'Lindero', CHANGE_LOG_LABELS.previousValue, CHANGE_LOG_LABELS.nextValue, 'Responsable', 'Fase'];

function formatHistoryDate(value) {
  if (!value) return 'Sin fecha';
  try {
    return new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bogota' }).format(new Date(value));
  } catch {
    return 'Sin fecha';
  }
}

// The backend stores each boundary as a JSON snapshot ({ coord, longitud, colinda }); an empty string means "none".
function parseBoundarySnapshot(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function formatBoundarySnapshot(value) {
  const boundary = parseBoundarySnapshot(value);
  if (!boundary) return '-';
  return [boundary.coord, boundary.longitud && `${boundary.longitud} m`, boundary.colinda].filter(Boolean).join(' | ') || '-';
}

/**
 * History of the traditional boundaries (FUN 4): immutable create/update/delete records. The rows are loaded by the
 * form when the history is opened; `unavailable` means an older backend without the route. While a reload is running
 * the previous rows stay on screen.
 */
export default function TraditionalBoundaryHistory({ entries, error, loading, unavailable, hasLoaded, requestResponsibleName, expanded, onToggle }) {
  const contentId = useId();
  const rows = Array.isArray(entries) ? entries : [];
  return <section className="mt-4" aria-label="Historial de linderos tradicionales">
    <Button type="button" variant="outline" size="sm" data-correction-history-toggle aria-expanded={expanded} aria-controls={contentId} onClick={onToggle}>
      <Icon name="history" size={16} /> {expanded ? 'Ocultar historial de linderos' : `Ver historial de linderos${hasLoaded ? ` (${rows.length})` : ''}`}
    </Button>
    {expanded ? <div id={contentId} className="mt-3 rounded-md border border-border bg-card p-3 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold">Historial de linderos</h3>
      <p className="mb-3 text-xs text-muted-foreground">Registros inmutables de creación, modificación y eliminación.</p>
      {error ? <p className="mb-3 text-xs text-destructive" role="alert">{error}</p> : null}
      {unavailable && !loading ? <p className="mb-0 text-xs text-muted-foreground" role="status">El historial de linderos no está disponible en este servidor.</p> : null}
      {loading ? <p className="mb-2 text-xs text-muted-foreground" role="status">{rows.length ? 'Actualizando historial de linderos...' : 'Cargando historial de linderos...'}</p> : null}
      {!loading && !error && !unavailable && !rows.length ? <p className="mb-0 text-xs text-muted-foreground" role="status">No hay cambios registrados.</p> : null}
      {rows.length ? <div className="overflow-auto rounded-md border border-border">
        <table className="min-w-[960px] w-full border-separate border-spacing-0 text-[11px] text-foreground">
          <thead className="bg-slate-200 text-foreground/80 dark:bg-slate-800 dark:text-slate-300"><tr>
            {COLUMN_LABELS.map(label => <th key={label} scope="col" className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase last:border-r-0 dark:border-slate-600">{label}</th>)}
          </tr></thead>
          <tbody>{rows.map(entry => {
            const previous = parseBoundarySnapshot(entry.previousValue);
            const next = parseBoundarySnapshot(entry.nextValue);
            return <tr key={entry.id}>
              <td className="border-b border-r border-border px-2 py-1 whitespace-nowrap">{formatHistoryDate(entry.createdAt)}</td>
              <td className="border-b border-r border-border px-2 py-1">{OPERATION_LABELS[entry.operation] || entry.operation || '-'}</td>
              <td className="border-b border-r border-border px-2 py-1">{next?.coord || previous?.coord || `Lindero #${entry.fun4Id}`}</td>
              <td className="border-b border-r border-border px-2 py-1">{renderChangeLogValue(entry.previousValue, formatBoundarySnapshot)}</td>
              <td className="border-b border-r border-border px-2 py-1">{renderChangeLogValue(entry.nextValue, formatBoundarySnapshot)}</td>
              <td className="border-b border-r border-border px-2 py-1">{requestResponsibleName || entry.responsibleName || '-'}</td>
              <td className="border-b border-r border-border px-2 py-1 last:border-r-0">{entry.phase || '-'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div> : null}
    </div> : null}
  </section>;
}
