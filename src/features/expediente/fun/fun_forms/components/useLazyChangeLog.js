import { useCallback, useEffect, useRef, useState } from 'react';

// An older backend without the route answers a bare 404 (no server message).
export function isMissingChangeLogRoute(error) {
  return error?.response?.status === 404 && !error?.response?.data?.message;
}

/**
 * A change log that loads on first open. `refresh()` while closed only marks it stale (it reloads on the next open);
 * while open it reloads at once. A reload keeps the rows shown until the new ones arrive, and a failed reload keeps
 * them and reports the error. Changing `requestKey` (another FUN or version) closes and empties the log; a null key
 * disables it. `fetchEntries` resolves to the rows. While `forceOpen` is true (rows the user still has to fill) the log
 * is open and cannot be closed; it stays open afterwards until the user closes it.
 */
export default function useLazyChangeLog(requestKey, fetchEntries, { errorMessage = 'No fue posible cargar la bitácora de cambios.', forceOpen = false } = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const [entries, setEntries] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [needsLoad, setNeedsLoad] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const generationRef = useRef(0);
  const fetchRef = useRef(fetchEntries);
  fetchRef.current = fetchEntries;

  useEffect(() => {
    generationRef.current += 1;
    setIsOpen(false);
    setEntries([]);
    setHasLoaded(false);
    setNeedsLoad(true);
    setLoading(false);
    setError('');
    setUnavailable(false);
  }, [requestKey]);

  useEffect(() => {
    if (forceOpen && requestKey != null) setIsOpen(true);
  }, [forceOpen, requestKey]);

  const effectiveOpen = requestKey != null && (isOpen || forceOpen);

  useEffect(() => {
    if (!effectiveOpen || !needsLoad) return;
    const generation = ++generationRef.current;
    setNeedsLoad(false);
    setLoading(true);
    setError('');
    Promise.resolve()
      .then(() => fetchRef.current())
      .then((rows) => {
        if (generation !== generationRef.current) return;
        setEntries(Array.isArray(rows) ? rows : []);
        setHasLoaded(true);
        setUnavailable(false);
      })
      .catch((requestError) => {
        if (generation !== generationRef.current) return;
        if (isMissingChangeLogRoute(requestError)) setUnavailable(true);
        else setError(requestError?.response?.data?.message || errorMessage);
      })
      .finally(() => {
        if (generation === generationRef.current) setLoading(false);
      });
  }, [effectiveOpen, errorMessage, needsLoad]);

  const refresh = useCallback(() => setNeedsLoad(true), []);
  const toggle = useCallback(() => {
    if (requestKey == null || forceOpen) return;
    setIsOpen(open => !open);
  }, [forceOpen, requestKey]);

  return {
    entries,
    setEntries,
    error,
    setError,
    hasLoaded,
    isOpen: effectiveOpen,
    isStale: needsLoad && hasLoaded,
    loading,
    refresh,
    toggle,
    unavailable,
  };
}
