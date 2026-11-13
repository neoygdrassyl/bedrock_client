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
export const RELOADED_MESSAGE = 'Los datos del profesional cambiaron y se volvieron a cargar. Revise y genere de nuevo.';
export const OLD_SERVER_MESSAGE = 'El servidor aún no tiene esta función; actualice el backend.';

const collapse = (value) => String(value || '').replace(/\s+/g, ' ').trim();

// The first problem of the form, or ''.
export function validateReportForm(training) {
  const text = collapse(training);
  if (!text) return 'Indique la formación académica del profesional.';
  if (text.length > ACADEMIC_TRAINING_MAX) return `La formación académica puede tener máximo ${ACADEMIC_TRAINING_MAX} caracteres.`;
  return '';
}

const fileNameOf = (role, registryId) => `informe-verificacion-${String(role.code).toLowerCase()}-${registryId}.pdf`;

// A server without the report answers 404 on its routes.
const loadErrorText = (error) => (error?.response?.status === 404
  ? OLD_SERVER_MESSAGE
  : errorText(error, 'No fue posible cargar las solicitudes del profesional.'));

const summaryText = (count, role) => (count === 1
  ? `Se incluirá 1 solicitud en la que actuó como ${role.label}.`
  : `Se incluirán ${count} solicitudes en las que actuó como ${role.label}.`);

// The expedientes the report lists: every one of the professional in the role, read only.
function RequestsSummary({ requests, role }) {
  if (requests === null) return <p className="text-sm text-muted-foreground">Cargando solicitudes…</p>;
  if (!requests.length) return <p className="text-sm text-muted-foreground">El profesional no tiene solicitudes en este rol.</p>;
  return (
    <>
      <p className="text-sm">{summaryText(requests.length, role)}</p>
      <ul className="max-h-48 space-y-0.5 overflow-auto rounded-md border border-border/60 p-2 text-xs" aria-label="Solicitudes incluidas">
        {requests.map((item) => (
          <li key={item.fun0Id}>
            <span className="font-medium tabular-nums">{item.expediente}</span>
            {' · '}{item.actuacion || 'Sin actuación registrada'}
            {' · '}{formatDate(item.radicationDate)}
          </li>
        ))}
      </ul>
    </>
  );
}

// "Informe de verificación de idoneidad y experiencia" of `role` for the professional `detail`. The academic training
// is the only typed input: it is stored on the professional (an optimistic edit, like "Editar datos") and reused by every
// report. The report lists every expediente of the professional in the role. onSaved() runs after the training was
// saved, so the detail reloads with the new version.
export default function RegistryVerificationReportDialog({ detail, role, onClose, onSaved }) {
  const [requests, setRequests] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(detail.version);
  const [stored, setStored] = useState('');
  const [training, setTraining] = useState('');
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // What the detail knows, for a server answer without it; read by the load without making it run again when the
  // detail reloads (after the training is saved).
  const known = useRef(detail);
  known.current = detail;

  useEffect(() => {
    let active = true;
    setRequests(null);
    setLoadFailed(false);
    ProfessionalRegistryService.verificationRequests(detail.id, role.code).then((response) => {
      if (!active) return;
      const body = response?.data || {};
      const saved = body.academicTraining ?? known.current.academicTraining ?? '';
      setRequests(Array.isArray(body.data) ? body.data : []);
      setVersion(Number.isInteger(body.version) ? body.version : known.current.version);
      setStored(saved || '');
      // A reload after a version conflict keeps what the user typed.
      setTraining((current) => (reload && current ? current : saved || ''));
      // Whatever went wrong before this load is stale now.
      setProblem('');
      setNotice(reload ? RELOADED_MESSAGE : '');
    }, (error) => {
      if (!active) return;
      setRequests([]);
      setLoadFailed(true);
      setProblem(loadErrorText(error));
    });
    return () => { active = false; };
  }, [detail.id, role.code, reload]);

  const generate = async () => {
    const invalid = validateReportForm(training);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setBusy(true);
    setProblem('');
    setNotice('');
    const text = collapse(training);
    let saved = false;
    try {
      if (text !== collapse(stored)) {
        const response = await ProfessionalRegistryService.update(detail.id, { expectedVersion: version, academicTraining: text });
        saved = true;
        setStored(text);
        // The next save of this dialog (a retry) must carry the version this one produced.
        setVersion((current) => (Number.isInteger(response?.data?.version) ? response.data.version : current + 1));
        onSaved?.();
      }
      await ProfessionalRegistryService.downloadVerificationReport(detail.id, role.code, fileNameOf(role, detail.id));
      onClose?.();
    } catch (error) {
      if (errorCode(error) === 'VERSION_CONFLICT') setReload((count) => count + 1);
      const fallback = saved
        ? 'La formación académica se guardó, pero no fue posible generar el informe.'
        : 'No fue posible generar el informe.';
      setProblem(error?.response?.status === 404 ? OLD_SERVER_MESSAGE : errorText(error, fallback));
    } finally {
      setBusy(false);
    }
  };

  const count = collapse(training).length;
  const empty = !collapse(stored);
  const blocked = busy || requests === null || loadFailed || !requests.length;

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

          <section className="space-y-1" aria-label="Solicitudes del informe">
            <h3 className="text-sm font-medium">Solicitudes</h3>
            {loadFailed ? null : <RequestsSummary requests={requests} role={role} />}
          </section>

          {problem ? <p className="text-sm text-destructive" role="alert">{problem}</p> : null}
          {notice ? <p className="text-sm text-muted-foreground" role="status">{notice}</p> : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onClose?.()} disabled={busy}>Cancelar</Button>
          <Button type="button" onClick={generate} disabled={blocked}>
            {busy ? 'Generando…' : 'Generar PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
