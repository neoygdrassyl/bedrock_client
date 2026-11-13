import { useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import ProfessionalRegistryService from '@/features/professional-registry/api/professional_registry.service';
import { DIALOG_CLOSE_CLASS, errorCode, errorText } from './professionalRegistry.utils';

// Same limit as the server (professional-registry-validation, validateAcademicTraining).
export const ACADEMIC_TRAINING_MAX = 1000;
export const ACADEMIC_TRAINING_EXAMPLE = 'Se aportó el título de grado como ingeniero civil otorgado por la Universidad '
  + 'Industrial de Santander, expedido el 22/06/2004.';
export const OLD_SERVER_MESSAGE = 'El servidor aún no tiene esta función; actualice el backend.';
export const RELOADED_MESSAGE = 'Los datos del profesional cambiaron y se volvieron a cargar. Revise y genere de nuevo.';
export const REPORT_FAILED = 'No fue posible generar el informe.';
export const SAVED_NOT_GENERATED = 'La formación académica se guardó, pero no fue posible generar el informe.';

export const collapse = (value) => String(value || '').replace(/\s+/g, ' ').trim();

// The first problem of the form, or ''.
export function validateReportForm(training) {
  const text = collapse(training);
  if (!text) return 'Indique la formación académica del profesional.';
  if (text.length > ACADEMIC_TRAINING_MAX) return `La formación académica puede tener máximo ${ACADEMIC_TRAINING_MAX} caracteres.`;
  return '';
}

export const fileNameOf = (role, registryId) => `informe-verificacion-${String(role.code).toLowerCase()}-${registryId}.pdf`;

// What a failed report shows: a server without the report answers 404; otherwise the server's controlled message
// (e.g. no expedientes in the role, a professional that is not active) or `fallback`.
export const reportErrorText = (error, fallback = REPORT_FAILED) => (error?.response?.status === 404
  ? OLD_SERVER_MESSAGE
  : errorText(error, fallback));

// Opened only when the professional has no academic training: it is typed once, saved on the professional (an
// optimistic edit, like "Editar datos") and reused by every verification report; then the report is downloaded.
// onReload() reloads the detail (after a save, or on a version conflict); `detail.version` is read at save time.
export default function RegistryVerificationReportDialog({ detail, role, onClose, onReload }) {
  const [training, setTraining] = useState('');
  // The text this dialog saved: a retry after a failed download does not save it again.
  const [savedText, setSavedText] = useState('');
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (text) => {
    try {
      await ProfessionalRegistryService.update(detail.id, { expectedVersion: detail.version, academicTraining: text });
    } catch (error) {
      if (errorCode(error) !== 'VERSION_CONFLICT') throw error;
      await onReload?.();
      setNotice(RELOADED_MESSAGE);
      return false;
    }
    setSavedText(text);
    await onReload?.();
    return true;
  };

  const submit = async () => {
    const invalid = validateReportForm(training);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setBusy(true);
    setProblem('');
    setNotice('');
    const text = collapse(training);
    try {
      if (text !== savedText && !(await save(text))) return;
      try {
        await ProfessionalRegistryService.downloadVerificationReport(detail.id, role.code, fileNameOf(role, detail.id));
        onClose?.();
      } catch (error) {
        setProblem(reportErrorText(error, SAVED_NOT_GENERATED));
      }
    } catch (error) {
      setProblem(reportErrorText(error, 'No fue posible guardar la formación académica.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose?.(); }}>
      <DialogContent className={`max-w-2xl ${DIALOG_CLOSE_CLASS}`}>
        <DialogHeader>
          <DialogTitle>Formación académica requerida</DialogTitle>
          <DialogDescription>
            {`${detail.name} no tiene formación académica registrada. Se guarda una sola vez y se usa en todos sus informes `
              + 'de verificación; podrá editarla después en la pestaña Datos.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1">
          <Label htmlFor="verification-academic-training">Formación académica</Label>
          <Textarea
            id="verification-academic-training"
            required
            aria-required="true"
            rows={4}
            maxLength={ACADEMIC_TRAINING_MAX}
            value={training}
            placeholder={ACADEMIC_TRAINING_EXAMPLE}
            onChange={(event) => setTraining(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {`Ejemplo: «${ACADEMIC_TRAINING_EXAMPLE}» `}
            {collapse(training).length}/{ACADEMIC_TRAINING_MAX}
          </p>
        </div>

        {problem ? <p className="text-sm text-destructive" role="alert">{problem}</p> : null}
        {notice ? <p className="text-sm text-muted-foreground" role="status">{notice}</p> : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onClose?.()} disabled={busy}>Cancelar</Button>
          <Button type="button" onClick={submit} disabled={busy}>{busy ? 'Generando…' : 'Guardar y generar PDF'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
