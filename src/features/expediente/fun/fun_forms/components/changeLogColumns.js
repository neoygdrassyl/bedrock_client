export const CHANGE_LOG_LABELS = {
  previousValue: 'REGISTRO ANTERIOR',
  nextValue: 'REGISTRO NUEVO',
};

export const CHANGE_LOG_VALUE_COLUMNS = [
  { key: 'previousValue', label: CHANGE_LOG_LABELS.previousValue },
  { key: 'nextValue', label: CHANGE_LOG_LABELS.nextValue },
];

export function renderChangeLogValue(value, formatValue) {
  if (value === null || value === undefined) return '—';
  if (value === '') return '';
  return formatValue ? formatValue(value) : value;
}

// The backend only reverts the newest entry of each stream (a field of a FUN version), so only
// those ids get an action. Entries without an id or a stream key are never actionable.
export function getLatestEntryIdsByStream(entries, getStreamKey) {
  const latestByStream = new Map();
  (Array.isArray(entries) ? entries : []).forEach((entry) => {
    const streamKey = entry?.id == null ? null : getStreamKey(entry);
    if (!streamKey) return;
    const current = latestByStream.get(streamKey);
    const entryTime = Date.parse(entry.createdAt || '') || 0;
    const currentTime = Date.parse(current?.createdAt || '') || 0;
    if (!current || entryTime > currentTime || (entryTime === currentTime && Number(entry.id) > Number(current.id))) {
      latestByStream.set(streamKey, entry);
    }
  });
  return new Set([...latestByStream.values()].map((entry) => entry.id));
}
