export const MODULE_DESCRIPTION_MODULES = [
  { id: 'law', label: 'Informe jurídico', icon: 'Scale' },
  { id: 'arc', label: 'Informe arquitectónico', icon: 'Building2' },
  { id: 'eng', label: 'Informe estructural', icon: 'HardHat' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (value) => String(value).padStart(2, '0');

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function formatUpdatedLabel(updatedAt, now = new Date()) {
  const date = updatedAt ? new Date(updatedAt) : null;
  if (!date || Number.isNaN(date.getTime())) return null;

  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (days === 0) return 'Actualizado hoy';
  if (days === 1) return 'Actualizado ayer';
  if (days > 1 && days < 7) return `Actualizado hace ${days} días`;
  return `Actualizado el ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}
