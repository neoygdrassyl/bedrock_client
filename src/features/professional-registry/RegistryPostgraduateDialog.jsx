import { useRef, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { cn } from '@/shared/lib/utils';
import { DIALOG_CLOSE_CLASS } from './professionalRegistry.utils';
import {
  DEGREE_TYPES, EMPTY_POSTGRADUATE, KNOWLEDGE_AREAS, NAME_LIMITS, NO, SUPPORT_ACCEPT, YES, degreeTypeOf, formatSize,
  supportVisible, validatePostgraduate, valuesOf,
} from './registryPostgraduate.utils';

const SELECT_CLASS = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-65';
const INVALID_CLASS = 'border-destructive focus-visible:ring-destructive';
const HINT_CLASS = 'text-xs text-muted-foreground';

function FieldError({ id, message }) {
  return message ? <p id={id} className="text-xs text-destructive">{message}</p> : null;
}

// A Sí/No question as two radios. `disabled` greys both; `note` replaces the radios' hint.
function YesNo({ name, legend, value, onChange, disabled, error, note }) {
  const errorId = `${name}-error`;
  return (
    <fieldset className="min-w-0 space-y-1" aria-describedby={error ? errorId : undefined} aria-invalid={error ? 'true' : undefined}>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className={cn('flex gap-4 rounded-md border px-3 py-2', error ? 'border-destructive' : 'border-input', disabled && 'opacity-65')}>
        {[[YES, 'Sí'], [NO, 'No']].map(([option, label]) => (
          <label key={option} className="flex items-center gap-1 text-sm">
            <input type="radio" name={name} value={option} checked={value === option} disabled={disabled} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
      {note ? <p className={HINT_CLASS}>{note}</p> : null}
      <FieldError id={errorId} message={error} />
    </fieldset>
  );
}

// The support of the degree: the stored one (edit) or a new file, at most one. onChange({ file, keepStored }).
function SupportField({ stored, file, keepStored, error, onChange }) {
  const input = useRef(null);
  const shown = file ? { name: file.name, size: file.size } : keepStored ? stored : null;
  return (
    <div className="min-w-0 space-y-1 sm:col-span-2">
      <span className="text-sm font-medium">Soporte (PDF, JPG o PNG)</span>
      <input
        ref={input}
        id="postgraduate-file"
        type="file"
        accept={SUPPORT_ACCEPT}
        className="sr-only"
        aria-label="Archivo de soporte"
        onChange={(event) => {
          const picked = event.target.files?.[0] || null;
          event.target.value = '';
          if (picked) onChange({ file: picked, keepStored: false });
        }}
      />
      <div className={cn('flex flex-wrap items-center gap-2 rounded-md border px-3 py-2', error ? 'border-destructive' : 'border-input')}>
        {shown ? (
          <span className="min-w-0 flex-1 truncate text-sm" title={shown.name}>
            {shown.name} <span className="text-muted-foreground">({formatSize(shown.size)})</span>
          </span>
        ) : <span className="flex-1 text-sm text-muted-foreground">Sin soporte adjunto</span>}
        <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
          {shown ? 'Cambiar soporte' : 'Adjuntar soporte'}
        </Button>
        {shown ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ file: null, keepStored: false })}>
            Quitar soporte
          </Button>
        ) : null}
      </div>
      <FieldError id="postgraduate-file-error" message={error} />
    </div>
  );
}

// "Nuevo postgrado" / "Editar postgrado". `item`: the degree being edited (null for a new one); `others`: the person's
// other degrees, to refuse a repeated type and name. onSubmit({ values, file, removeFile }) saves it; `error` is the
// server's answer. Every problem is shown under its field at once and each one goes as soon as it is corrected.
export default function RegistryPostgraduateDialog({ item = null, others = [], busy, error, onCancel, onSubmit }) {
  const stored = item?.hasFile ? { name: item.fileName || 'soporte', size: item.fileSize } : null;
  const [values, setValues] = useState(() => (item ? valuesOf(item) : EMPTY_POSTGRADUATE));
  const [file, setFile] = useState(null);
  const [keepStored, setKeepStored] = useState(Boolean(stored));
  const [problems, setProblems] = useState({});

  // A field with a problem is checked again on every change, so its message goes as soon as it is right.
  const recheck = (nextValues, nextFile) => setProblems((current) => {
    if (!Object.keys(current).length) return current;
    const found = validatePostgraduate(nextValues, nextFile, others);
    return Object.fromEntries(Object.keys(current).filter((field) => found[field]).map((field) => [field, found[field]]));
  });

  const change = (patch) => {
    const next = { ...values, ...patch };
    // A national degree is not validated: going back to "No" clears the answer.
    if (patch.isForeign === NO) next.isValidated = '';
    setValues(next);
    recheck(next, file);
  };
  const changeSupport = (support) => {
    setFile(support.file);
    setKeepStored(support.keepStored);
    recheck(values, support.file);
  };

  const type = degreeTypeOf(values.degreeType);
  const foreign = values.isForeign === YES;
  const showSupport = supportVisible(values);
  let validatedNote = '';
  if (!values.isForeign) validatedNote = 'Seleccione primero si el postgrado es extranjero.';
  else if (!foreign) validatedNote = 'No aplica';

  const submit = (event) => {
    event.preventDefault();
    const found = validatePostgraduate(values, file, others);
    setProblems(found);
    if (Object.keys(found).length) return;
    const upload = showSupport ? file : null;
    onSubmit({ values, file: upload, removeFile: Boolean(stored) && !upload && !keepStored });
  };
  const title = item ? 'Editar postgrado' : 'Nuevo postgrado';
  const invalid = (field) => (problems[field] ? { 'aria-invalid': 'true', 'aria-describedby': `postgraduate-${field}-error` } : {});

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onCancel?.(); }}>
      <DialogContent className={`flex max-h-[90vh] max-w-2xl flex-col gap-0 p-0 ${DIALOG_CLOSE_CLASS}`}>
        <DialogHeader className="border-b px-6 pb-3 pt-6">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Los campos marcados con * son obligatorios.</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col" aria-label={title} onSubmit={submit} noValidate>
          <div className="scrollbar-strong min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="postgraduate-degreeType">Tipo de postgrado *</Label>
                <select id="postgraduate-degreeType" className={cn(SELECT_CLASS, problems.degreeType && INVALID_CLASS)} value={values.degreeType} onChange={(event) => change({ degreeType: event.target.value })} {...invalid('degreeType')}>
                  <option value="">Seleccione…</option>
                  {DEGREE_TYPES.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
                </select>
                <FieldError id="postgraduate-degreeType-error" message={problems.degreeType} />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="postgraduate-knowledgeArea">Área de conocimiento *</Label>
                <select id="postgraduate-knowledgeArea" className={cn(SELECT_CLASS, problems.knowledgeArea && INVALID_CLASS)} value={values.knowledgeArea} onChange={(event) => change({ knowledgeArea: event.target.value })} {...invalid('knowledgeArea')}>
                  <option value="">Seleccione…</option>
                  {KNOWLEDGE_AREAS.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
                </select>
                <FieldError id="postgraduate-knowledgeArea-error" message={problems.knowledgeArea} />
              </div>
              <div className="min-w-0 space-y-1 sm:col-span-2">
                <Label htmlFor="postgraduate-name">Nombre del postgrado *</Label>
                <Input
                  id="postgraduate-name"
                  value={values.name}
                  onChange={(event) => change({ name: event.target.value })}
                  disabled={!type}
                  placeholder={type ? type.example : 'Seleccione primero el tipo'}
                  maxLength={NAME_LIMITS.max}
                  autoComplete="off"
                  className={cn(problems.name && INVALID_CLASS)}
                  {...invalid('name')}
                />
                <p className={HINT_CLASS}>
                  {type ? 'Escríbalo exactamente como figura en el diploma o acta de grado.' : 'Seleccione primero el tipo'}
                </p>
                <FieldError id="postgraduate-name-error" message={problems.name} />
              </div>
              <YesNo name="postgraduate-isForeign" legend="¿Es extranjero? *" value={values.isForeign} onChange={(answer) => change({ isForeign: answer })} error={problems.isForeign} />
              <YesNo
                name="postgraduate-isValidated"
                legend={foreign ? '¿Está convalidado? *' : '¿Está convalidado?'}
                value={foreign ? values.isValidated : ''}
                onChange={(answer) => change({ isValidated: answer })}
                disabled={!foreign}
                note={validatedNote}
                error={problems.isValidated}
              />
              {showSupport ? (
                <SupportField stored={stored} file={file} keepStored={keepStored} error={problems.file} onChange={changeSupport} />
              ) : null}
            </div>
            {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}
          </div>
          <div className="border-t px-6 py-4">
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
              <Button type="submit" disabled={busy || Object.keys(problems).length > 0}>Guardar postgrado</Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
