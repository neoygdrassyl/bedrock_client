import { useCallback, useEffect, useRef, useState } from 'react';

import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import ProfessionalRegistryService from '@/features/professional-registry/api/professional_registry.service';
import { cn } from '@/shared/lib/utils';
import { openExpedienteWorkspace } from '@/features/expediente/fun/fun_forms/utils/expedienteWorkspaceRoute';
import RegistryForm from './RegistryForm';
import RegistryPicker from './RegistryPicker';
import RegistryExperienceTab from './RegistryExperienceTab';
import RegistryValidityTab from './RegistryValidityTab';
import RegistryPostgraduateTab from './RegistryPostgraduateTab';
import RegistryRolesTable from './RegistryRolesTable';
import RegistryVerificationReportDialog, {
  ACADEMIC_TRAINING_MAX, collapse as collapseTraining, fileNameOf, reportErrorText,
} from './RegistryVerificationReportDialog';
import { Textarea } from '@/shared/ui/textarea';
import { DIALOG_CLOSE_CLASS, DIFF_LABELS, DUPLICATE_REASONS, errorCode, errorText, formatCc, formatDate, formatProfessions } from './professionalRegistry.utils';

const TABS = [
  ['datos', 'Datos'],
  ['roles', 'Roles'],
  ['experiencia', 'Experiencia'],
  ['postgrado', 'Postgrado'],
  ['vigencia', 'Cert. Vigencia'],
  ['nombres', 'Incidencias'],
  ['historial', 'Historial'],
];

// How long a notice that announces a saved postgraduate stays on screen.
export const TRANSIENT_NOTICE_MS = 5000;
// The history shows these fields by name; any other keeps its stored field.
const AUDIT_FIELD_LABELS = { postgraduate: 'Postgrado' };

function Field({ label, children, className = '' }) {
  return (
    <div className={`rounded-md border border-border/60 bg-muted/20 px-3 py-2 ${className}`}>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm text-foreground">{children || 'Sin registro'}</dd>
    </div>
  );
}

const collapse = (value) => String(value || '').replace(/\s+/g, ' ').trim();

// The name split the correction starts from: the detail's (a backend older than the split sends none, so the whole
// name goes into "Nombres").
const nameDraftOf = (detail) => (collapse(detail.givenNames) || collapse(detail.surnames)
  ? { givenNames: collapse(detail.givenNames), surnames: collapse(detail.surnames) }
  : { givenNames: collapse(detail.name), surnames: '' });

export default function RegistryDetail({ id, canWrite, onClose, onChanged, onOpen }) {
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('datos');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState(null);
  const [relinkFor, setRelinkFor] = useState(null);
  const [relinkTarget, setRelinkTarget] = useState(null);
  const [reportRole, setReportRole] = useState(null);
  const [trainingDraft, setTrainingDraft] = useState(null);
  const latestRequest = useRef(0);
  const noticeTimer = useRef(null);
  // A report being generated: a second click on any role waits for it.
  const generating = useRef(false);

  const load = useCallback(async () => {
    const request = latestRequest.current + 1;
    latestRequest.current = request;
    try {
      const response = await ProfessionalRegistryService.get(id);
      if (request !== latestRequest.current) return;
      setDetail(response?.data || null);
      setError('');
    } catch (e) {
      if (request !== latestRequest.current) return;
      setError(errorText(e, 'No fue posible cargar el profesional.'));
    }
  }, [id]);

  useEffect(() => {
    setDetail(null);
    setTab('datos');
    setNotice('');
    setNameDraft(null);
    setTrainingDraft(null);
    setReportRole(null);
    setConfirmDelete(false);
    load();
  }, [id, load]);

  // An incident is resolved by correcting the expediente (e.g. through "Abrir" in another tab); the registry sync then
  // drops it from the list. Reloading when the user comes back to this window shows the result without reopening.
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // A notice that goes away by itself after a few seconds, unless another one replaced it.
  const flashNotice = (text) => {
    setError('');
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice((current) => (current === text ? '' : current)), TRANSIENT_NOTICE_MS);
  };

  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  // Resolves true when the work succeeded.
  const run = async (work, success) => {
    setBusy(true);
    setError('');
    try {
      await work();
      setNotice(success);
      await load();
      onChanged?.();
      return true;
    } catch (e) {
      if (errorCode(e) === 'VERSION_CONFLICT') await load();
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveName = () => {
    const givenNames = collapse(nameDraft.givenNames);
    const surnames = collapse(nameDraft.surnames);
    if (!givenNames || !surnames) {
      setNotice('');
      setError('Indique los nombres y los apellidos.');
      return;
    }
    run(async () => {
      await ProfessionalRegistryService.setCanonicalName(id, { expectedVersion: detail.version, givenNames, surnames });
      setNameDraft(null);
    }, 'Nombre actualizado.');
  };
  // The Roles tab report icon. With the academic training stored the PDF is generated right away; without it (or from an
  // older backend that does not send it) the dialog asks for it first.
  const generateReport = async (role) => {
    if (!collapseTraining(detail?.academicTraining)) {
      setReportRole(role);
      return;
    }
    if (generating.current) return;
    generating.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await ProfessionalRegistryService.downloadVerificationReport(id, role.code, fileNameOf(role, id));
      setNotice('Informe generado.');
      await load();
    } catch (e) {
      setError(reportErrorText(e));
    } finally {
      generating.current = false;
      setBusy(false);
    }
  };

  const saveTraining = () => {
    const academicTraining = collapse(trainingDraft);
    if (academicTraining.length > ACADEMIC_TRAINING_MAX) {
      setNotice('');
      setError(`La formación académica puede tener máximo ${ACADEMIC_TRAINING_MAX} caracteres.`);
      return;
    }
    run(async () => {
      await ProfessionalRegistryService.update(id, { expectedVersion: detail.version, academicTraining });
      setTrainingDraft(null);
    }, 'Formación académica actualizada.');
  };
  const editName = (field) => (event) => setNameDraft((draft) => ({ ...draft, [field]: event.target.value }));

  const removeOrRestore = () => run(async () => {
    if (detail.deleted) await ProfessionalRegistryService.restore(id, { expectedVersion: detail.version });
    else await ProfessionalRegistryService.remove(id, { expectedVersion: detail.version });
    setConfirmDelete(false);
  }, detail?.deleted ? 'Profesional restaurado.' : 'Profesional eliminado.');

  const merge = async () => {
    setBusy(true);
    setError('');
    try {
      await ProfessionalRegistryService.merge(id, { expectedVersion: detail.version, targetId: mergeTarget.id });
      setMergeOpen(false);
      onChanged?.();
      onOpen?.(mergeTarget.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const relink = () => run(async () => {
    await ProfessionalRegistryService.relink(id, relinkFor.participationId, { registryId: relinkTarget.id });
    setRelinkFor(null);
    setRelinkTarget(null);
  }, 'Expediente asignado al otro profesional.');

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <DialogContent className={`max-h-[90vh] max-w-4xl overflow-auto ${DIALOG_CLOSE_CLASS}`}>
        <DialogHeader>
          <DialogTitle>{detail ? detail.name : 'Profesional'}</DialogTitle>
          <DialogDescription>{detail ? `Cédula ${formatCc(detail.cc)}` : 'Cargando información del profesional.'}</DialogDescription>
        </DialogHeader>

        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        {notice ? <p className="text-sm text-emerald-700" role="status">{notice}</p> : null}

        {detail ? (
          <>
            <nav className="flex flex-wrap gap-1 border-b border-border pb-2" aria-label="Secciones del profesional">
              {TABS.map(([key, label]) => (
                <Button key={key} type="button" size="sm" variant={tab === key ? 'default' : 'ghost'} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
                  {label}{key === 'nombres' && detail.misregistered.length ? ` (${detail.misregistered.length})` : ''}
                </Button>
              ))}
            </nav>

            {tab === 'datos' ? (
              <div className="space-y-4">
                <dl className="grid gap-2 sm:grid-cols-2">
                  {/* While the name is being corrected the field takes the full row, so long names stay readable. */}
                  <Field label="Nombre" className={nameDraft === null ? '' : 'sm:col-span-2'}>
                    {nameDraft === null ? (
                      <>
                        {detail.name}
                        {detail.nameSource === 'MANUAL' ? <span className="mt-0.5 block text-xs text-muted-foreground">Corregido manualmente</span> : null}
                      </>
                    ) : (
                      <span className="flex flex-wrap items-end gap-2">
                        <span className="flex min-w-[12rem] flex-1 flex-col gap-1">
                          <Label htmlFor="registry-given-names" className="text-xs">Nombres</Label>
                          <Input id="registry-given-names" required aria-required="true" value={nameDraft.givenNames} onChange={editName('givenNames')} />
                        </span>
                        <span className="flex min-w-[12rem] flex-1 flex-col gap-1">
                          <Label htmlFor="registry-surnames" className="text-xs">Apellidos</Label>
                          <Input id="registry-surnames" required aria-required="true" value={nameDraft.surnames} onChange={editName('surnames')} />
                        </span>
                        <Button type="button" size="sm" onClick={saveName} disabled={busy}>Guardar nombre</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setNameDraft(null)}>Cancelar</Button>
                        {detail.nameNeedsReview ? <span className="basis-full text-xs text-muted-foreground">Verifique qué palabras son nombres y cuáles apellidos.</span> : null}
                      </span>
                    )}
                  </Field>
                  <Field label="Profesión">{formatProfessions(detail.professions)}</Field>
                  <Field label="Cédula">{detail.cc ? formatCc(detail.cc) : null}</Field>
                  <Field label="Estado">
                    {detail.deleted ? 'Eliminado' : detail.status === 'PENDIENTE_REVISION' ? 'Pendiente de revisión' : 'Activo'}
                  </Field>
                  <Field label="Correo">{detail.email}</Field>
                  <Field label="Teléfono">{detail.phone}</Field>
                  <Field label="Identificadores">
                    <ul>
                      {detail.identifiers.map((item) => (
                        <li key={`${item.kind}-${item.value}`}>
                          {item.kind === 'CC' ? 'Cédula' : 'Matrícula'}: {item.value}
                          {item.principal
                            ? <span className="ml-1 text-xs text-muted-foreground">(en uso)</span>
                            : null}
                        </li>
                      ))}
                    </ul>
                  </Field>
                  {detail.academicTraining !== undefined ? (
                    <Field label="Formación académica" className="sm:col-span-2">
                      {trainingDraft === null ? (
                        <span className="flex items-start justify-between gap-2">
                          <span className="whitespace-pre-line">{detail.academicTraining || 'Sin registro'}</span>
                          {canWrite && !detail.deleted ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => setTrainingDraft(detail.academicTraining || '')}>Editar</Button>
                          ) : null}
                        </span>
                      ) : (
                        <span className="flex flex-col gap-2">
                          <Label htmlFor="registry-academic-training" className="sr-only">Formación académica</Label>
                          <Textarea id="registry-academic-training" rows={3} maxLength={ACADEMIC_TRAINING_MAX} value={trainingDraft} onChange={(event) => setTrainingDraft(event.target.value)} />
                          <span className="flex gap-2">
                            <Button type="button" size="sm" onClick={saveTraining} disabled={busy}>Guardar formación</Button>
                            <Button type="button" size="sm" variant="outline" onClick={() => setTrainingDraft(null)}>Cancelar</Button>
                          </span>
                        </span>
                      )}
                    </Field>
                  ) : null}
                  <Field label="Expedientes sin origen">{detail.unlinked ? `${detail.unlinked} (el registro de origen fue eliminado)` : null}</Field>
                </dl>

                {detail.duplicates.length ? (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm" role="region" aria-label="Posibles duplicados">
                    <p className="font-semibold">Posibles duplicados</p>
                    <ul className="mt-1 space-y-1">
                      {detail.duplicates.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-2">
                          <span>{item.otherName} · {formatCc(item.otherCc)} · {DUPLICATE_REASONS[item.reason] || item.reason}</span>
                          <Button type="button" size="sm" variant="outline" onClick={() => onOpen?.(item.otherId)}>Abrir</Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {canWrite ? (
                  <div className="flex flex-wrap gap-2">
                    {!detail.deleted ? <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>Editar datos</Button> : null}
                    {!detail.deleted && nameDraft === null ? <Button type="button" variant="outline" onClick={() => setNameDraft(nameDraftOf(detail))}>Corregir nombre</Button> : null}
                    {!detail.deleted ? <Button type="button" variant="outline" onClick={() => { setMergeTarget(null); setMergeOpen(true); }}>Fusionar con otro…</Button> : null}
                    {confirmDelete ? (
                      <span className="flex items-center gap-2 text-sm">
                        {detail.deleted ? '¿Restaurar este profesional?' : '¿Eliminar este profesional? Podrá restaurarlo después.'}
                        <Button type="button" size="sm" variant={detail.deleted ? 'default' : 'destructive'} onClick={removeOrRestore} disabled={busy}>Confirmar</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
                      </span>
                    ) : (
                      <Button type="button" variant={detail.deleted ? 'default' : 'destructive'} onClick={() => setConfirmDelete(true)}>{detail.deleted ? 'Restaurar' : 'Eliminar'}</Button>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'roles' ? (
              detail.roles.length ? (
                <RegistryRolesTable detail={detail} canWrite={canWrite && !detail.deleted} busy={busy} onGenerateReport={generateReport} />
              ) : <p className="text-sm text-muted-foreground">Este profesional no tiene roles registrados.</p>
            ) : null}

            {tab === 'experiencia' ? (
              <RegistryExperienceTab
                detail={detail}
                canWrite={canWrite}
                onChanged={async (text) => { setError(''); setNotice(text); await load(); onChanged?.(); }}
                onConflict={load}
              />
            ) : null}

            {tab === 'postgrado' ? (
              <RegistryPostgraduateTab
                detail={detail}
                canWrite={canWrite}
                onChanged={async (text) => { flashNotice(text); await load(); onChanged?.(); }}
                onConflict={load}
              />
            ) : null}

            {tab === 'vigencia' ? (
              <RegistryValidityTab
                detail={detail}
                canWrite={canWrite}
                onChanged={async (text) => { setError(''); setNotice(text); await load(); onChanged?.(); }}
                onConflict={load}
              />
            ) : null}

            {tab === 'nombres' ? (
              detail.misregistered.length ? (
                <table className="w-full text-sm" aria-label="Nombres mal registrados">
                  <thead><tr className="text-left text-xs uppercase text-muted-foreground"><th>Expediente</th><th>Nombre registrado</th><th>Tipo</th><th>Similitud</th><th /></tr></thead>
                  <tbody>
                    {detail.misregistered.map((item) => (
                      <tr key={item.participationId} className={cn('border-t border-border/60', item.reviewed && 'opacity-60')}>
                        <td className="py-1 tabular-nums">{item.expediente}</td>
                        <td>{item.name}</td>
                        <td>{DIFF_LABELS[item.diffType] || item.diffType}</td>
                        <td>{item.similarity === null ? '—' : `${Math.round(item.similarity * 100)}%`}</td>
                        <td className="text-right">
                          <span className="flex justify-end gap-1">
                            {/* Opens the expediente in "Actualizar" in a new tab, so this professional stays open here. */}
                            {item.expediente ? (
                              <Button type="button" size="sm" variant="outline" aria-label={`Abrir ${item.expediente} en Actualizar`} onClick={() => openExpedienteWorkspace({ id_public: item.expediente }, { section: 'actualizar' })}>Abrir</Button>
                            ) : null}
                            {canWrite ? (
                              <>
                                {item.reviewed ? <Badge variant="outline">Revisado</Badge> : null}
                                <Button type="button" size="sm" variant="outline" onClick={() => { setRelinkTarget(null); setRelinkFor(item); }}>Asignar a otro</Button>
                              </>
                            ) : null}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-sm text-muted-foreground">Todos los expedientes usan el nombre canónico.</p>
            ) : null}

            {tab === 'historial' ? (
              detail.audit.length ? (
                <ul className="space-y-1 text-xs" aria-label="Historial">
                  {detail.audit.map((row) => (
                    <li key={row.id} className="rounded-md border border-border/60 px-2 py-1">
                      <span className="font-semibold">{row.operation}</span> · {AUDIT_FIELD_LABELS[row.field] || row.field} · {row.origin} · {row.user} · {formatDate(row.at)}
                      {row.previous || row.next ? <span className="block text-muted-foreground">{row.previous || '—'} → {row.next || '—'}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Sin cambios registrados.</p>
            ) : null}
          </>
        ) : !error ? <p className="text-sm text-muted-foreground">Cargando…</p> : null}

        {reportRole && detail ? (
          <RegistryVerificationReportDialog
            detail={detail}
            role={reportRole}
            onClose={() => setReportRole(null)}
            onReload={async () => { await load(); onChanged?.(); }}
          />
        ) : null}

        <RegistryForm
          open={editOpen}
          mode="edit"
          registry={detail}
          onClose={() => setEditOpen(false)}
          onSaved={() => { setEditOpen(false); setNotice('Datos actualizados.'); load(); onChanged?.(); }}
          onOpenExisting={(otherId) => { setEditOpen(false); onOpen?.(otherId); }}
          onConflict={() => { setEditOpen(false); load(); }}
        />

        <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
          <DialogContent className={DIALOG_CLOSE_CLASS}>
            <DialogHeader>
              <DialogTitle>Fusionar con otro profesional</DialogTitle>
              <DialogDescription>Los expedientes, cédulas y matrículas de este profesional pasan al que elija. El registro actual quedará eliminado.</DialogDescription>
            </DialogHeader>
            <RegistryPicker excludeId={id} selectedId={mergeTarget?.id} onSelect={setMergeTarget} label="Profesional que se conserva" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMergeOpen(false)}>Cancelar</Button>
              <Button type="button" disabled={!mergeTarget || busy} onClick={merge}>{mergeTarget ? `Fusionar en ${mergeTarget.name}` : 'Fusionar'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(relinkFor)} onOpenChange={(next) => { if (!next) setRelinkFor(null); }}>
          <DialogContent className={DIALOG_CLOSE_CLASS}>
            <DialogHeader>
              <DialogTitle>Asignar el expediente a otro profesional</DialogTitle>
              <DialogDescription>{relinkFor ? `Expediente ${relinkFor.expediente}, registrado como «${relinkFor.name}».` : ''}</DialogDescription>
            </DialogHeader>
            <RegistryPicker excludeId={id} selectedId={relinkTarget?.id} onSelect={setRelinkTarget} label="Profesional correcto" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRelinkFor(null)}>Cancelar</Button>
              <Button type="button" disabled={!relinkTarget || busy} onClick={relink}>Asignar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
