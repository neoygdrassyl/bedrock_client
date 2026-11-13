import { useEffect, useRef, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import ProfessionalRegistryService from '@/features/professional-registry/api/professional_registry.service';
import { DIALOG_CLOSE_CLASS, errorCode, errorText, formatDate } from './professionalRegistry.utils';

// Same limit as the server (professional-registry-validation, validateAcademicTraining).
export const ACADEMIC_TRAINING_MAX = 1000;
export const ACADEMIC_TRAINING_EXAMPLE = 'Se aportó el título de grado como ingeniero civil otorgado por la Universidad '
  + 'Industrial de Santander, expedido el 22/06/2004.';

const collapse = (value) => String(value || '').replace(/\s+/g, ' ').trim();

// The first problem of the form, or ''.
export function validateReportForm(training, selected) {
  const text = collapse(training);
  if (!text) return 'Indique la formación académica del profesional.';
  if (text.length > ACADEMIC_TRAINING_MAX) return `La formación académica puede tener máximo ${ACADEMIC_TRAINING_MAX} caracteres.`;
  if (!selected.length) return 'Elija al menos una solicitud.';
  return '';
}

const fileNameOf = (role, registryId) => `informe-verificacion-${String(role.code).toLowerCase()}-${registryId}.pdf`;

// "Informe de verificación de idoneidad y experiencia" of `role` for the professional `detail`. The academic training
// is the only typed input: it is stored on the professional (an optimistic edit, like "Editar datos") and reused by every
// report. The expedientes still in process come checked. onSaved() runs after the training was saved, so the detail
// reloads with the new version.
export default function RegistryVerificationReportDialog({ detail, role, onClose, onSaved }) {
  const [requests, setRequests] = useState(null);
  const [version, setVersion] = useState(detail.version);
  const [stored, setStored] = useState('');
  const [training, setTraining] = useState('');
  const [selected, setSelected] = useState([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // What the detail knows, for a server answer without it; read by the load without making it run again when the
  // detail reloads (after the training is saved).
  const known = useRef(detail);
  known.current = detail;

  useEffect(() => {
    let active = true;
    setRequests(null);
    ProfessionalRegistryService.verificationRequests(detail.id, role.code).then((response) => {
      if (!active) return;
      const body = response?.data || {};
      const list = Array.isArray(body.data) ? body.data : [];
      const saved = body.academicTraining ?? known.current.academicTraining ?? '';
      setRequests(list);
      setVersion(Number.isInteger(body.version) ? body.version : known.current.version);
      setStored(saved || '');
      setTraining((current) => (reload && current ? current : saved || ''));
      // A reload after a version conflict keeps what the user typed and picked.
      setSelected((current) => (reload ? current : list.filter((item) => item.inProcess).map((item) => item.fun0Id)));
    }, (error) => {
      if (!active) return;
      setRequests([]);
      setProblem(errorText(error, 'No fue posible cargar las solicitudes del profesional.'));
    });
    return () => { active = false; };
  }, [detail.id, role.code, reload]);

  const toggle = (fun0Id) => setSelected((current) => (current.includes(fun0Id)
    ? current.filter((item) => item !== fun0Id)
    : current.concat(fun0Id)));

  const generate = async () => {
    const invalid = validateReportForm(training, selected);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setBusy(true);
    setProblem('');
    const text = collapse(training);
    let saved = false;
    try {
      if (text !== collapse(stored)) {
        await ProfessionalRegistryService.update(detail.id, { expectedVersion: version, academicTraining: text });
        saved = true;
        setStored(text);
        onSaved?.();
      }
      // The PDF lists the expedientes in the order they are offered (newest first).
      const ids = (requests || []).map((item) => item.fun0Id).filter((id) => selected.includes(id));
      await ProfessionalRegistryService.downloadVerificationReport(detail.id, role.code, ids, fileNameOf(role, detail.id));
      onClose?.();
    } catch (error) {
      if (errorCode(error) === 'VERSION_CONFLICT') setReload((count) => count + 1);
      const fallback = saved
        ? 'La formación académica se guardó, pero no fue posible generar el informe.'
        : 'No fue posible generar el informe.';
      setProblem(errorText(error, fallback));
    } finally {
      setBusy(false);
    }
  };

  const count = collapse(training).length;
  const empty = !collapse(stored);

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose?.(); }}>
      <DialogContent className={`max-h-[90vh] max-w-2xl overflow-auto ${DIALOG_CLOSE_CLASS}`}>
        <DialogHeader>
          <DialogTitle>Informe de verificación de idoneidad y experiencia</DialogTitle>
          <DialogDescription>{`${detail.name} · ${role.label}`}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="verification-academic-training">Formación académica</Label>
            <Textarea
              id="verification-academic-training"
              required
              aria-required="true"
              rows={4}
              maxLength={ACADEMIC_TRAINING_MAX}
              value={training}
              placeholder={empty ? ACADEMIC_TRAINING_EXAMPLE : undefined}
              onChange={(event) => setTraining(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {empty ? `Ejemplo: «${ACADEMIC_TRAINING_EXAMPLE}» ` : ''}
              Se guarda en el profesional y se usa en todos sus informes de verificación. {count}/{ACADEMIC_TRAINING_MAX}
            </p>
          </div>

          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Solicitudes a incluir</legend>
            {requests === null ? <p className="text-sm text-muted-foreground">Cargando solicitudes…</p> : null}
            {requests && !requests.length ? (
              <p className="text-sm text-muted-foreground">El profesional no tiene solicitudes en este rol.</p>
            ) : null}
            {requests && requests.length ? (
              <ul className="max-h-60 space-y-1 overflow-auto rounded-md border border-border/60 p-2 text-sm">
                {requests.map((item) => (
                  <li key={item.fun0Id}>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(item.fun0Id)}
                        onChange={() => toggle(item.fun0Id)}
                        aria-label={`Incluir ${item.expediente}`}
                      />
                      <span>
                        <span className="font-medium tabular-nums">{item.expediente}</span>
                        {' · '}{item.actuacion || 'Sin actuación registrada'}
                        {' · '}{formatDate(item.radicationDate)}
                        {item.inProcess ? <span className="ml-1 text-xs text-muted-foreground">(en trámite)</span> : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-muted-foreground">Vienen marcadas las solicitudes que siguen en trámite.</p>
          </fieldset>

          {problem ? <p className="text-sm text-destructive" role="alert">{problem}</p> : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onClose?.()} disabled={busy}>Cancelar</Button>
          <Button type="button" onClick={generate} disabled={busy || requests === null}>
            {busy ? 'Generando…' : 'Generar PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
