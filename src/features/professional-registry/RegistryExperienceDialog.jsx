import { useEffect, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { todayIso } from '@/shared/utils/calendar';
import { DIALOG_CLOSE_CLASS } from './professionalRegistry.utils';
import { certifiedDuration, formatFullDuration } from './experienceDuration';

const EMPTY = { company: '', nit: '', duties: '', startDate: '', endDate: '' };
// The support choices besides an existing document (whose value is its ref).
export const SUPPORT = { NEW: 'new', NONE: 'none' };
const EARLIEST = '1900-01-01';
const FILE_TYPES = ['application/pdf'];
const SELECT_CLASS = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground';
// The server limits: same values as professional-registry-certificate-input.
const LIMITS = { company: 255, nit: 64, duties: 2000 };

// The first problem of the form, as the server would answer it, or ''.
export function validateExperience(values, file, today = todayIso()) {
  if (!values.company.trim()) return 'El nombre de la empresa es obligatorio.';
  if (values.company.trim().length > LIMITS.company) return `El nombre de la empresa puede tener máximo ${LIMITS.company} caracteres.`;
  if (values.nit.trim().length > LIMITS.nit) return `El NIT puede tener máximo ${LIMITS.nit} caracteres.`;
  if (values.duties.trim().length > LIMITS.duties) return `Las labores pueden tener máximo ${LIMITS.duties} caracteres.`;
  if (!values.startDate || !values.endDate) return 'Indique la fecha de inicio y la fecha de fin.';
  if (values.startDate < EARLIEST) return 'La fecha de inicio no puede ser anterior a 1900.';
  if (values.endDate > today) return 'La fecha de fin no puede ser posterior a hoy.';
  if (values.endDate < values.startDate) return 'La fecha de fin no puede ser anterior a la fecha de inicio.';
  if (!certifiedDuration(values.startDate, values.endDate)) return 'Indique fechas válidas.';
  if (file && file.type && !FILE_TYPES.includes(file.type)) return 'El soporte debe ser un archivo PDF.';
  return '';
}

const formatSize = (bytes) => {
  const size = Number(bytes) || 0;
  return size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
};

const supportLabel = (support) => `${support.fileName} · ${formatSize(support.fileSize)} · usado en ${support.usedBy} `
  + `${support.usedBy === 1 ? 'experiencia' : 'experiencias'}`;

// The support select: a new upload, a document the professional already has, or none.
function SupportSelect({ supports, value, onChange }) {
  return (
    <div className="space-y-1">
      <Label htmlFor="experience-support">Documento de certificación / Soporte (PDF)</Label>
      <select id="experience-support" className={SELECT_CLASS} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={SUPPORT.NEW}>Subir documento nuevo</option>
        {supports.map((support) => <option key={support.ref} value={String(support.ref)}>{supportLabel(support)}</option>)}
        <option value={SUPPORT.NONE}>Sin documento</option>
      </select>
      <p className="text-xs text-muted-foreground">Este PDF quedará disponible para las demás experiencias de este profesional.</p>
    </div>
  );
}

// "Nueva experiencia certificada" for the active role. onSubmit({ company, nit, duties, startDate, endDate, file,
// fileFrom }, keepOpen) saves it; keepOpen asks to add another one with the same support. `error` is the server's
// answer and `notice` an informative one. `supports` lists the professional's documents (null: an older server, so
// only the file input); each new `preset` ({ source }) clears the form and preselects that support. `busy` while a
// save or a refresh of `supports` runs.
export default function RegistryExperienceDialog({
  open, roleLabel, busy, error, notice, supports = null, preset = null, onCancel, onSubmit,
}) {
  const [values, setValues] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [source, setSource] = useState(SUPPORT.NEW);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!open) return;
    setValues(EMPTY);
    setFile(null);
    setSource(preset?.source || SUPPORT.NEW);
    setProblem('');
  }, [open, preset]);

  // A preselected document missing from the list falls back to a new upload, unless the list is still on its way.
  const choices = [SUPPORT.NEW, SUPPORT.NONE, ...(supports || []).map((support) => String(support.ref))];
  const awaited = busy && source === preset?.source;
  const selected = supports && (choices.includes(source) || awaited) ? source : SUPPORT.NEW;
  const existing = selected !== SUPPORT.NEW && selected !== SUPPORT.NONE;
  // Another experience "with the same support" needs one: an existing document or a new file already chosen.
  const canRepeat = Boolean(supports) && (existing || (selected === SUPPORT.NEW && Boolean(file)));

  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));
  const duration = values.startDate && values.endDate && values.endDate >= values.startDate
    ? certifiedDuration(values.startDate, values.endDate)
    : null;

  // A file picked before switching away is dropped with its (unmounted) input.
  const chooseSource = (value) => {
    setSource(value);
    setFile(null);
  };
  const save = async (keepOpen) => {
    const upload = selected === SUPPORT.NEW ? file : null;
    const found = validateExperience(values, upload);
    setProblem(found);
    if (found) return;
    await onSubmit({ ...values, file: upload, fileFrom: existing ? selected : null }, keepOpen);
  };
  const submit = (event) => {
    event.preventDefault();
    return save(false);
  };
  const fileInput = (label) => (
    <div className="space-y-1">
      <Label htmlFor="experience-file">{label}</Label>
      <Input id="experience-file" type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel?.(); }}>
      {/* Fixed header and actions, scrollable fields: the form never runs past the viewport. */}
      <DialogContent className={`flex max-h-[90vh] max-w-2xl flex-col gap-0 p-0 ${DIALOG_CLOSE_CLASS}`}>
        <DialogHeader className="border-b px-6 pb-3 pt-6">
          <DialogTitle>Nueva experiencia certificada</DialogTitle>
          <DialogDescription>Rol: {roleLabel}</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col" aria-label="Nueva experiencia certificada" onSubmit={submit} noValidate>
          <div className="scrollbar-strong min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="experience-company">Nombre de la empresa *</Label>
                <Input id="experience-company" value={values.company} onChange={set('company')} maxLength={LIMITS.company} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="experience-nit">NIT de la empresa</Label>
                <Input id="experience-nit" value={values.nit} onChange={set('nit')} maxLength={LIMITS.nit} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="experience-duties">Labores realizadas</Label>
              <Textarea id="experience-duties" value={values.duties} onChange={set('duties')} maxLength={LIMITS.duties} rows={3} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="experience-start">Fecha inicio *</Label>
                <Input id="experience-start" type="date" min={EARLIEST} max={todayIso()} value={values.startDate} onChange={set('startDate')} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="experience-end">Fecha fin *</Label>
                <Input id="experience-end" type="date" min={values.startDate || EARLIEST} max={todayIso()} value={values.endDate} onChange={set('endDate')} required />
              </div>
            </div>
            <p className="rounded-md border border-border/60 bg-muted/20 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Duración: </span>
              <output aria-label="Duración calculada" aria-live="polite" className="font-semibold">{formatFullDuration(duration)}</output>
            </p>
            {supports ? <SupportSelect supports={supports} value={selected} onChange={chooseSource} /> : null}
            {!supports ? fileInput('Documento de certificación / Soporte (PDF)') : null}
            {supports && selected === SUPPORT.NEW ? fileInput('Archivo PDF') : null}
            {notice ? <p className="text-sm text-sky-700" role="status">{notice}</p> : null}
            {problem || error ? <p className="text-sm text-destructive" role="alert">{problem || error}</p> : null}
          </div>
          <div className="space-y-2 border-t px-6 py-4">
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
              <Button type="submit" disabled={busy}>Guardar experiencia</Button>
            </DialogFooter>
            {canRepeat ? (
              <Button type="button" variant="secondary" className="w-full" disabled={busy} onClick={() => save(true)}>
                + Guardar y añadir otra con el mismo soporte
              </Button>
            ) : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
