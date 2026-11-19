import { useCallback, useEffect, useMemo, useState } from 'react';
import FUNService from '../../../api/fun.service';
import { swalConfirm } from '@/shared/utils/swalAdapter';
import SustainableConstructionChangeLogTable from './SustainableConstructionChangeLogTable.jsx';
import { getLatestEntryIdsByStream } from './changeLogColumns.js';

// An older backend without the route answers a bare 404 (no server message): the log simply stays hidden.
const isMissingRoute = error => error?.response?.status === 404 && !error?.response?.data?.message;

/**
 * Saved change log of the sustainable construction annex for one FUN version: loads it, lets the user edit the
 * category/support of an entry and revert the newest entry (the backend restores the previous value).
 * The annex form of this release does not send the R/A comparison, so it does not create new entries itself; the log
 * only shows when entries exist. `refreshToken` reloads it after the annex is saved.
 */
export default function SustainableConstructionChangeLog({ fun0Id, version, enabled, refreshToken, requestResponsibleName, requestUpdate }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deletingEntryId, setDeletingEntryId] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!enabled || !fun0Id || !version) {
      setEntries([]);
      setError('');
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    FUNService.getSustainableConstructionChangeLog(fun0Id, version)
      .then(({ data }) => {
        if (!cancelled) setEntries(Array.isArray(data?.entries) ? data.entries : []);
      })
      .catch((requestError) => {
        if (cancelled) return;
        setEntries([]);
        if (!isMissingRoute(requestError)) setError('No fue posible cargar la bitácora de cambios.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [enabled, fun0Id, version, refreshToken, reloadToken]);

  // The backend only reverts the newest sustainable construction entry of the version.
  const revertibleIds = useMemo(() => getLatestEntryIdsByStream(entries, () => 'sustainable'), [entries]);
  const isEntryDeletable = useCallback(entry => revertibleIds.has(entry.id), [revertibleIds]);

  const handlePersistedInputChange = useCallback((id, field, value) => {
    setEntries(current => current.map(entry => (entry.id === id ? { ...entry, [field]: value } : entry)));
  }, []);

  const handlePersistedChange = useCallback((id, field, value) => {
    setError('');
    FUNService.updateSustainableConstructionChangeLog(fun0Id, id, { [field]: value })
      .then(({ data }) => setEntries(current => current.map(entry => (entry.id === id ? data : entry))))
      .catch(() => setError('No fue posible guardar el campo de la bitácora.'));
  }, [fun0Id]);

  const handleDelete = useCallback(async (id) => {
    const confirmation = await swalConfirm({
      title: '¿Revertir cambio?',
      text: 'El anexo volverá al valor anterior y este registro de bitácora se consumirá.',
      confirmButtonText: 'Revertir cambio',
    });
    if (!confirmation.isConfirmed) return;
    setDeletingEntryId(id);
    setError('');
    try {
      await FUNService.deleteSustainableConstructionChangeLog(fun0Id, id);
      setEntries(current => current.filter(entry => entry.id !== id));
      setReloadToken(token => token + 1);
      requestUpdate?.(fun0Id);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || 'No fue posible revertir el cambio de la bitácora.');
    } finally {
      setDeletingEntryId(null);
    }
  }, [fun0Id, requestUpdate]);

  if (!enabled) return null;

  return <SustainableConstructionChangeLogTable
    entries={entries}
    drafts={[]}
    loading={loading}
    error={error}
    requestResponsibleName={requestResponsibleName}
    deletingEntryId={deletingEntryId}
    isEntryDeletable={isEntryDeletable}
    onDraftChange={() => {}}
    onPersistedInputChange={handlePersistedInputChange}
    onPersistedChange={handlePersistedChange}
    onDelete={handleDelete}
  />;
}
