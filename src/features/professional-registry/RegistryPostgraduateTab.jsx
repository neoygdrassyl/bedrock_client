import { useState } from 'react';

import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import ProfessionalRegistryService from '@/features/professional-registry/api/professional_registry.service';
import RegistryDocumentTable from './RegistryDocumentTable';
import RegistryPostgraduateDialog from './RegistryPostgraduateDialog';
import { useRegistryDocuments } from './useRegistryDocuments';
import { errorText } from './professionalRegistry.utils';
import { FILE_TYPE_NOT_ALLOWED, POPUP_BLOCKED } from '@/shared/utils/pdfDownload';
import { degreeTypeLabel, knowledgeAreaLabel, postgraduateForm } from './registryPostgraduate.utils';

export const INTRO = 'Registre los postgrados del profesional. Seleccione el tipo y el área de conocimiento, escriba el '
  + 'nombre exactamente como figura en el diploma o acta de grado e indique si es extranjero y si está convalidado.';
export const SAVED = 'Postgrado guardado correctamente.';
const MESSAGES = {
  loadFailed: 'No fue posible cargar los postgrados.',
  downloadFailed: 'No fue posible abrir el soporte.',
  created: SAVED,
  updated: SAVED,
  removed: 'Postgrado eliminado.',
};
const UNSUPPORTED = 'El servidor todavía no permite registrar postgrados. Actualice el backend para usar esta sección.';
const READ_ONLY = <span className="text-muted-foreground">—</span>;
const POSITIVE = 'border-transparent bg-emerald-600 text-white hover:bg-emerald-600/80';

// A backend older than this tab answers 404 without the module's NOT_FOUND code (that one means "no such person").
const isOldBackend = (error) => error?.response?.status === 404 && error.response.data?.code !== 'NOT_FOUND';

const yesNoBadge = (value, yesClass) => (value
  ? <Badge className={yesClass}>SÍ</Badge>
  : <Badge variant="outline">NO</Badge>);

function ValidatedCell({ item }) {
  if (!item.isForeign) return <span className="text-muted-foreground">No aplica</span>;
  return item.isValidated ? <Badge className={POSITIVE}>SÍ</Badge> : <Badge variant="destructive">NO</Badge>;
}

// The support: its name (cut, whole on hover) and "Ver", which opens it in a new tab; or "Sin soporte adjunto".
function SupportCell({ item, onOpen }) {
  if (!item.hasFile) return <span className="text-muted-foreground">Sin soporte adjunto</span>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="max-w-[10rem] truncate" title={item.fileName}>{item.fileName}</span>
      <Button type="button" variant="link" size="sm" className="h-auto p-0" aria-label={`Ver soporte ${item.fileName}`} onClick={() => onOpen(item)}>
        Ver
      </Button>
    </span>
  );
}

function columns(onOpen) {
  return [
    { header: 'Tipo de postgrado', cell: (item) => <Badge>{item.degreeTypeLabel || degreeTypeLabel(item.degreeType)}</Badge> },
    { header: 'Área de conocimiento', cell: (item) => item.knowledgeAreaLabel || knowledgeAreaLabel(item.knowledgeArea) },
    { header: 'Nombre del postgrado', className: 'max-w-[16rem] break-words px-1 py-1', cell: (item) => item.name },
    { header: '¿Es extranjero?', cell: (item) => yesNoBadge(item.isForeign) },
    { header: '¿Está convalidado?', cell: (item) => <ValidatedCell item={item} /> },
    { header: 'Soporte', cell: (item) => <SupportCell item={item} onOpen={onOpen} /> },
  ];
}

// "Postgrado" tab: the postgraduate degrees of the person, each with an optional support. One form at a time: opening
// it for another degree replaces it. onChanged(text) reloads the detail (its version) after a write; onConflict()
// reloads it when someone else changed the person first.
export default function RegistryPostgraduateTab({ detail, canWrite, onChanged, onConflict }) {
  const [unsupported, setUnsupported] = useState(false);
  // The open form: { item } (item null for a new degree) and a key that starts it again for another degree.
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const documents = useRegistryDocuments({
    registryId: detail.id,
    version: detail.version,
    list: async (id) => {
      try {
        const response = await ProfessionalRegistryService.listPostgraduates(id);
        setUnsupported(false);
        return response;
      } catch (error) {
        if (!isOldBackend(error)) throw error;
        setUnsupported(true);
        return { data: { data: [] } };
      }
    },
    create: (id, body) => ProfessionalRegistryService.createPostgraduate(id, body),
    update: (id, itemId, body) => ProfessionalRegistryService.updatePostgraduate(id, itemId, body),
    remove: (id, itemId, body) => ProfessionalRegistryService.deletePostgraduate(id, itemId, body),
    // A support of a type a tab may not show, or a blocked popup, is explained as such; anything else is a failed open.
    download: async (id, item) => {
      try {
        await ProfessionalRegistryService.openPostgraduateFile(id, item.id);
      } catch (e) {
        const known = [FILE_TYPE_NOT_ALLOWED, POPUP_BLOCKED].includes(e?.message);
        documents.setError(known ? e.message : errorText(e, MESSAGES.downloadFailed));
      }
    },
    messages: MESSAGES,
    onChanged,
    onConflict,
  });
  const { items, error, busy } = documents;
  const writable = Boolean(canWrite) && !detail.deleted && !unsupported;

  const openForm = (item) => {
    setFormError('');
    setForm((current) => ({ item, key: (current?.key || 0) + 1 }));
  };
  const closeForm = () => setForm(null);

  const save = async ({ values, file, removeFile }) => {
    setFormError('');
    const build = () => postgraduateForm(detail.version, values, { file, removeFile });
    const saved = form.item
      ? await documents.edit(form.item.id, build, setFormError)
      : await documents.add(build, setFormError);
    if (saved) closeForm();
  };

  // A degree removed while its form is open takes the form with it.
  const tableDocuments = {
    ...documents,
    remove: async (item) => {
      const removed = await documents.remove(item);
      if (removed) setForm((current) => (current?.item?.id === item.id ? null : current));
      return removed;
    },
  };

  return (
    // min-w-0: the dialog is a CSS grid, so without it the wide table stretches the whole tab.
    <section aria-label="Postgrado" className="min-w-0 space-y-3">
      <p className="text-sm text-muted-foreground">{INTRO}</p>
      {unsupported ? <p className="text-sm text-amber-700" role="status">{UNSUPPORTED}</p> : null}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}

      <RegistryDocumentTable
        title="Postgrados registrados"
        headerAction={writable ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => openForm(null)}>+ Añadir postgrado</Button>
        ) : null}
        columns={columns(documents.download)}
        documents={tableDocuments}
        writable={writable}
        readOnly={READ_ONLY}
        actions={(item) => (
          <Button type="button" size="sm" variant="outline" onClick={() => openForm(item)}>Editar</Button>
        )}
        removal={{ label: 'Quitar', question: '¿Quitar este postgrado?' }}
        tableClassName="min-w-[56rem]"
        emptyText="Aún no hay postgrados registrados. Use “Añadir postgrado”."
      />

      {form ? (
        <RegistryPostgraduateDialog
          key={form.key}
          item={form.item}
          others={items.filter((one) => one.id !== form.item?.id)}
          busy={busy}
          error={formError}
          onCancel={closeForm}
          onSubmit={save}
        />
      ) : null}
    </section>
  );
}
