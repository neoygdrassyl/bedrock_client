import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import FUNService from '../../../api/fun.service';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import { swalConfirm } from '@/shared/utils/swalAdapter';
import SustainableConstructionChangeLogTable from './SustainableConstructionChangeLogTable.jsx';
import { getLatestEntryIdsByStream } from './changeLogColumns.js';
import useLazyChangeLog from './useLazyChangeLog.js';

/**
 * Saved change log of the sustainable construction annex for one FUN version, behind a toggle and loaded on first
 * open. It lets the user edit the category/support of an entry and revert the newest entry (the backend restores the
 * previous value). The annex form of this release does not send the R/A comparison, so it does not create new entries
 * itself. A change of `refreshToken` (the annex was saved) reloads an open log or marks a closed one stale.
 */
export default function SustainableConstructionChangeLog({ fun0Id, version, enabled, refreshToken, requestResponsibleName, requestUpdate }) {
  const contentId = useId();
  const requestKey = enabled && fun0Id && version ? `${fun0Id}:${version}` : null;
  const log = useLazyChangeLog(
    requestKey,
    () => FUNService.getSustainableConstructionChangeLog(fun0Id, version).then(({ data }) => data?.entries),
  );
  const { entries, setEntries, setError, refresh } = log;
  const [deletingEntryId, setDeletingEntryId] = useState(null);
  // One revert DELETE at a time for this table.
  const revertInFlightRef = useRef(false);

  const previousRefreshToken = useRef(refreshToken);
  useEffect(() => {
    if (previousRefreshToken.current === refreshToken) return;
    previousRefreshToken.current = refreshToken;
    refresh();
  }, [refresh, refreshToken]);

  // The backend only reverts the newest sustainable construction entry of the version.
  const revertibleIds = useMemo(() => getLatestEntryIdsByStream(entries, () => 'sustainable'), [entries]);
  const isEntryDeletable = useCallback(entry => revertibleIds.has(entry.id), [revertibleIds]);

  const handlePersistedInputChange = useCallback((id, field, value) => {
    setEntries(current => current.map(entry => (entry.id === id ? { ...entry, [field]: value } : entry)));
  }, [setEntries]);

  const handlePersistedChange = useCallback((id, field, value) => {
    setError('');
    FUNService.updateSustainableConstructionChangeLog(fun0Id, id, { [field]: value })
      .then(({ data }) => setEntries(current => current.map(entry => (entry.id === id ? data : entry))))
      .catch(() => setError('No fue posible guardar el campo de la bitácora.'));
  }, [fun0Id, setEntries, setError]);

  const handleDelete = useCallback(async (id) => {
    if (revertInFlightRef.current) return;
    revertInFlightRef.current = true;
    try {
      const confirmation = await swalConfirm({
        title: '¿Revertir cambio?',
        text: 'El anexo volverá al valor anterior y este registro de bitácora se consumirá.',
        confirmButtonText: 'Revertir cambio',
      });
      if (!confirmation.isConfirmed) return;
      setDeletingEntryId(id);
      setError('');
      await FUNService.deleteSustainableConstructionChangeLog(fun0Id, id);
      setEntries(current => current.filter(entry => entry.id !== id));
      refresh();
      requestUpdate?.(fun0Id);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || 'No fue posible revertir el cambio de la bitácora.');
    } finally {
      revertInFlightRef.current = false;
      setDeletingEntryId(null);
    }
  }, [fun0Id, refresh, requestUpdate, setEntries, setError]);

  if (!requestKey) return null;

  return <section className="mt-4" aria-label="Bitácora de construcción sostenible">
    <Button type="button" variant="outline" size="sm" data-correction-history-toggle aria-expanded={log.isOpen} aria-controls={contentId} onClick={log.toggle}>
      <Icon name="history" size={16} /> {log.isOpen ? 'Ocultar bitácora de construcción sostenible' : 'Bitácora de construcción sostenible'}
    </Button>
    <div id={contentId} hidden={!log.isOpen}>
      {log.isOpen && log.unavailable
        ? <p className="mt-3 px-3 py-2 text-xs text-muted-foreground" role="status">La bitácora de cambios no está disponible en este servidor.</p>
        : null}
      {log.isOpen && !log.unavailable ? <SustainableConstructionChangeLogTable
        entries={entries}
        drafts={[]}
        loading={log.loading}
        error={log.error}
        requestResponsibleName={requestResponsibleName}
        deletingEntryId={deletingEntryId}
        isEntryDeletable={isEntryDeletable}
        keepVisible
        onDraftChange={() => {}}
        onPersistedInputChange={handlePersistedInputChange}
        onPersistedChange={handlePersistedChange}
        onDelete={handleDelete}
      /> : null}
    </div>
  </section>;
}
