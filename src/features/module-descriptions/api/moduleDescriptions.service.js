import http from '@/shared/api/http-common';

// One shared read per expediente: a module-level cache with a 60 s stale time,
// in-flight dedupe and ETag revalidation. Read-only; nothing here writes.
export const STALE_TIME_MS = 60_000;

const entries = new Map();
const pending = new Map();

const acceptOkOrNotModified = (status) => (status >= 200 && status < 300) || status === 304;

export function fetchModuleDescriptions(expedienteId) {
  const key = String(expedienteId);
  const cached = entries.get(key);
  if (cached && Date.now() - cached.fetchedAt < STALE_TIME_MS) return Promise.resolve(cached.data);
  if (pending.has(key)) return pending.get(key);

  const request = Promise.resolve()
    .then(() => http.get(`/fun/${encodeURIComponent(key)}/descripciones`, {
      headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
      validateStatus: acceptOkOrNotModified,
    }))
    .then((response) => {
      const data = response?.status === 304 && cached ? cached.data : (response?.data?.data ?? {});
      entries.set(key, { data, etag: response?.headers?.etag || null, fetchedAt: Date.now() });
      return data;
    })
    .finally(() => pending.delete(key));

  pending.set(key, request);
  return request;
}

// Modules may call this after saving their own description; the next mount revalidates.
export function invalidateModuleDescriptions(expedienteId) {
  const cached = entries.get(String(expedienteId));
  if (cached) cached.fetchedAt = 0;
}

export function clearModuleDescriptionsCache() {
  entries.clear();
  pending.clear();
}
