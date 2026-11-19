import { useEffect, useId, useRef } from 'react';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import usePartyChangeLog from './usePartyChangeLog.js';
import { CHANGE_LOG_LABELS, renderChangeLogValue } from './changeLogColumns.js';

function formatDate(value) {
  if (!value) return 'Sin fecha';
  try {
    return new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Bogota',
    }).format(new Date(value));
  } catch {
    return 'Sin fecha';
  }
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') return 'Sin valor';

  if (typeof value === 'string') {
    const trimmedValue = value.trim();
    if (!trimmedValue) return 'Sin valor';
    try {
      const parsedValue = JSON.parse(trimmedValue);
      if (parsedValue && typeof parsedValue === 'object') return formatValue(parsedValue);
    } catch {
      // Plain text is already readable.
    }
    return trimmedValue;
  }

  if (Array.isArray(value)) return value.map(formatValue).join(', ');

  if (typeof value === 'object') {
    const fields = Object.entries(value);
    return fields.length
      ? fields.map(([field, fieldValue]) => `${field}: ${formatValue(fieldValue)}`).join('; ')
      : 'Sin valor';
  }

  return String(value);
}

function formatResponsibleName(value) {
  return String(value ?? '').trim() || 'Unknown actor (legacy record)';
}

const SECTION_LABELS = {
  FUN_3: '3',
  FUN_51: '5.1',
  FUN_52: '5.2',
  FUN_53: '5.3',
};

export default function PartyChangeLogTable({ fun0Id, refreshToken, section, title }) {
  const sectionLabel = SECTION_LABELS[section] || section;
  const contentId = useId();
  const previousRefreshToken = useRef(refreshToken);
  const {
    entries,
    error,
    isOpen,
    isStale,
    loading,
    refresh,
    toggle,
    unavailable,
    validFunId,
  } = usePartyChangeLog(fun0Id, section);
  useEffect(() => {
    const changed = previousRefreshToken.current !== refreshToken;
    previousRefreshToken.current = refreshToken;
    if (changed) refresh();
  }, [isOpen, refreshToken]);

  return <section className="mt-4" aria-label={`Bitácora de cambios FUN ${sectionLabel}`} data-party-change-log={section}>
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-correction-history-toggle
      aria-controls={contentId}
      aria-expanded={isOpen}
      disabled={!validFunId}
      onClick={toggle}
    >
      <Icon name="history" size={16} /> {isOpen ? 'OCULTAR BITÁCORA' : 'MOSTRAR BITÁCORA'}
    </Button>
    <div id={contentId} hidden={!isOpen} className="mt-3">
      {isOpen ? <>
      <div className="mb-2">
        <h3 className="mb-1 text-sm font-semibold">{title || `Bitácora de cambios FUN ${sectionLabel}`}</h3>
        <p className="mb-0 text-xs text-muted-foreground">Los cambios se registran automáticamente al actualizar esta sección.</p>
      </div>
      {error ? <p className="mb-2 text-xs text-destructive" role="alert">{error}</p> : null}
      {isStale ? <p className="mb-2 text-xs text-warning" role="status">Historial mostrado puede estar desactualizado.</p> : null}
      {unavailable && !loading ? <p className="px-3 py-2 text-xs text-muted-foreground" role="status">La bitácora de cambios no está disponible en este servidor.</p> : null}
      {loading ? <p className="px-3 py-2 text-xs text-muted-foreground" role="status">Cargando bitácora de cambios...</p> : null}
      {!loading && !error && !unavailable && !entries.length ? <p className="px-3 py-2 text-xs text-muted-foreground" role="status">No hay cambios registrados.</p> : null}
      {entries.length ? <div className="overflow-auto rounded-md border border-border">
        <table className="min-w-full border-separate border-spacing-0 text-[11px] text-foreground">
          <thead className="bg-slate-200 text-foreground/80 dark:bg-slate-800 dark:text-slate-300"><tr>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">ID</th>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">OPERACIÓN</th>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">FECHA</th>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">RESPONSABLE</th>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">{CHANGE_LOG_LABELS.previousValue}</th>
            <th className="border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">{CHANGE_LOG_LABELS.nextValue}</th>
            <th className="border-b border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600">FASE</th>
          </tr></thead>
          <tbody>{entries.map((entry, index) => <tr key={`${entry.id ?? entry.targetId ?? 'entry'}-${entry.fieldCode ?? index}`}>
            <td className="border-b border-r border-border px-2 py-1 text-center whitespace-nowrap">{entry.fieldCode || 'SIN CÓDIGO'}</td>
            <td className="border-b border-r border-border px-2 py-1 text-center">{entry.operation || 'SIN DEFINIR'}</td>
            <td className="border-b border-r border-border px-2 py-1 whitespace-nowrap">{formatDate(entry.createdAt)}</td>
            <td className="border-b border-r border-border px-2 py-1">{formatResponsibleName(entry.responsibleName)}</td>
            <td className="border-b border-r border-border px-2 py-1">{renderChangeLogValue(entry.previousValue, formatValue)}</td>
            <td className="border-b border-r border-border px-2 py-1">{renderChangeLogValue(entry.nextValue, formatValue)}</td>
            <td className="border-b border-border px-2 py-1 text-center">{entry.phase || 'SIN DEFINIR'}</td>
          </tr>)}</tbody>
        </table>
      </div> : null}
      </> : null}
    </div>
  </section>;
}
