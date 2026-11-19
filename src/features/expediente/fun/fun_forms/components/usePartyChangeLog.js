import { useEffect, useRef, useState } from 'react';
import FUNService from '../../../api/fun.service';

function getValidFunId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getRequestErrorMessage(error) {
  const message = error?.response?.data?.message || error?.message;
  return message
    ? `No fue posible cargar la bitácora de cambios: ${message}`
    : 'No fue posible cargar la bitácora de cambios.';
}

// An older backend without the party change log route answers a bare 404 (no server message).
// That is not a failure of this FUN, so the panel says the log is unavailable instead of alerting.
function isMissingRoute(error) {
  return error?.response?.status === 404 && !error?.response?.data?.message;
}

function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 'ERR_CANCELED';
}

export default function usePartyChangeLog(fun0Id, section) {
  const [isOpen, setIsOpen] = useState(false);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isStale, setIsStale] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const mountedRef = useRef(false);
  const requestRef = useRef(null);
  const isOpenRef = useRef(false);
  const entriesRef = useRef([]);
  const refreshGenerationRef = useRef(0);
  const validFunId = getValidFunId(fun0Id);
  const requestKey = `${validFunId ?? 'invalid'}:${section}`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current?.controller.abort();
      requestRef.current = null;
      isOpenRef.current = false;
      entriesRef.current = [];
      refreshGenerationRef.current = 0;
    };
  }, []);

  useEffect(() => {
    requestRef.current?.controller.abort();
    requestRef.current = null;
    isOpenRef.current = false;
    entriesRef.current = [];
    refreshGenerationRef.current = 0;
    setIsOpen(false);
    setEntries([]);
    setError('');
    setIsStale(false);
    setUnavailable(false);
    setLoading(false);
  }, [requestKey]);

  const load = async () => {
    if (!validFunId || !isOpenRef.current || requestRef.current) return;

    const controller = new AbortController();
    const request = { controller, key: requestKey, generation: refreshGenerationRef.current };
    requestRef.current = request;
    setLoading(true);
    setError('');

    try {
      const response = await FUNService.getPartyChangeLog(validFunId, section, { signal: controller.signal });
      const responseEntries = response?.data?.entries;
      if (!Array.isArray(responseEntries)) throw new Error('La respuesta de la bitácora no tiene el formato esperado.');
      if (!mountedRef.current || requestRef.current !== request) return;
      if (request.generation !== refreshGenerationRef.current) return;
      entriesRef.current = responseEntries;
      setEntries(responseEntries);
      setIsStale(false);
      setUnavailable(false);
    } catch (requestError) {
      if (!mountedRef.current || requestRef.current !== request || isAbortError(requestError) || request.generation !== refreshGenerationRef.current) return;
      if (isMissingRoute(requestError)) {
        setUnavailable(true);
        setIsStale(false);
        return;
      }
      const hasPriorEntries = entriesRef.current.length > 0;
      const message = getRequestErrorMessage(requestError);
      setError(hasPriorEntries ? `${message} Los datos mostrados pueden estar desactualizados.` : message);
      setIsStale(hasPriorEntries);
    } finally {
      if (!mountedRef.current || requestRef.current !== request) return;
      requestRef.current = null;
      setLoading(false);
      if (request.generation !== refreshGenerationRef.current && isOpenRef.current) load();
    }
  };

  const refresh = () => {
    refreshGenerationRef.current += 1;
    if (entriesRef.current.length) setIsStale(true);
    if (isOpenRef.current) load();
  };

  const toggle = () => {
    if (!validFunId) return;
    if (isOpen) {
      isOpenRef.current = false;
      setIsOpen(false);
      return;
    }
    isOpenRef.current = true;
    setIsOpen(true);
    load();
  };

  return {
    entries,
    error,
    isOpen,
    isStale,
    loading,
    refresh,
    toggle,
    unavailable,
    validFunId: Boolean(validFunId),
  };
}
