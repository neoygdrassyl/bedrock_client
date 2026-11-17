import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const service = vi.hoisted(() => ({
  listPostgraduates: vi.fn(), createPostgraduate: vi.fn(), updatePostgraduate: vi.fn(),
  deletePostgraduate: vi.fn(), openPostgraduateFile: vi.fn(),
}));
vi.mock('@/features/professional-registry/api/professional_registry.service', () => ({ default: service }));

import RegistryPostgraduateTab, { INTRO, SAVED } from './RegistryPostgraduateTab';
import { nameKey, validatePostgraduate } from './registryPostgraduate.utils';
import { FILE_TYPE_NOT_ALLOWED, POPUP_BLOCKED } from '@/shared/utils/pdfDownload';

// As the server answers: type order, then name.
const NATIONAL = {
  id: 1, degreeType: 'ESPECIALIZACION', degreeTypeLabel: 'ESPECIALIZACIÓN', knowledgeArea: 'GEOTECNIA',
  knowledgeAreaLabel: 'Geotecnia', name: 'Especialización en Geotecnia Vial', isForeign: false, isValidated: null,
  hasFile: false, fileName: null, fileSize: null,
};
const FOREIGN_VALIDATED = {
  id: 2, degreeType: 'MAESTRIA', degreeTypeLabel: 'MAESTRÍA', knowledgeArea: 'ESTRUCTURAS', knowledgeAreaLabel: 'Estructuras',
  name: 'Master of Science in Structural Engineering', isForeign: true, isValidated: true,
  hasFile: true, fileName: 'diploma-maestria-structural-engineering-2019.pdf', fileMimeType: 'application/pdf', fileSize: 204800,
};
const FOREIGN_NOT_VALIDATED = {
  id: 3, degreeType: 'DOCTORADO', degreeTypeLabel: 'DOCTORADO', knowledgeArea: 'INGENIERIA_SISMICA',
  knowledgeAreaLabel: 'Ingeniería sísmica', name: 'PhD in Earthquake Engineering', isForeign: true, isValidated: false,
  hasFile: true, fileName: 'acta.png', fileMimeType: 'image/png', fileSize: 3000,
};
const ITEMS = [NATIONAL, FOREIGN_VALIDATED, FOREIGN_NOT_VALIDATED];
const DETAIL = { id: 5, version: 4, deleted: false };
const PDF = () => new File(['%PDF-1.4'], 'diploma.pdf', { type: 'application/pdf' });

const open = (props) => render(
  <RegistryPostgraduateTab detail={DETAIL} canWrite onChanged={vi.fn()} onConflict={vi.fn()} {...props} />,
);
// hidden: an open form (modal) hides the table from the accessibility tree.
const table = () => screen.getByRole('table', { name: 'Postgrados registrados', hidden: true });
const cellsOf = (row) => within(row).getAllByRole('cell').map((cell) => cell.textContent);
const rowOf = (text) => within(table()).getByText(text).closest('tr');
const dialog = (name = 'Nuevo postgrado') => screen.getByRole('form', { name });
const sentForm = (mock) => Object.fromEntries(mock.mock.calls.at(-1).at(-1).entries());

async function openNew(user) {
  await screen.findByText(NATIONAL.name);
  await user.click(screen.getByRole('button', { name: '+ Añadir postgrado' }));
  return dialog();
}

// Fills the form; `values` keys: degreeType, knowledgeArea (codes), name, isForeign/isValidated ('Sí' | 'No'), file.
async function fill(user, form, values) {
  if (values.degreeType) await user.selectOptions(within(form).getByLabelText('Tipo de postgrado *'), values.degreeType);
  if (values.knowledgeArea) await user.selectOptions(within(form).getByLabelText('Área de conocimiento *'), values.knowledgeArea);
  if (values.name) await user.type(within(form).getByLabelText('Nombre del postgrado *'), values.name);
  if (values.isForeign) {
    await user.click(within(within(form).getByRole('group', { name: '¿Es extranjero? *' })).getByLabelText(values.isForeign));
  }
  if (values.isValidated) {
    await user.click(within(within(form).getByRole('group', { name: '¿Está convalidado? *' })).getByLabelText(values.isValidated));
  }
  if (values.file) await user.upload(within(form).getByLabelText('Archivo de soporte'), values.file);
}

describe('RegistryPostgraduateTab', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.listPostgraduates.mockResolvedValue({ data: { data: ITEMS } });
    service.createPostgraduate.mockResolvedValue({ data: { id: 5, version: 5 } });
    service.updatePostgraduate.mockResolvedValue({ data: { id: 5, version: 5 } });
    service.deletePostgraduate.mockResolvedValue({ data: { id: 5, version: 5 } });
    service.openPostgraduateFile.mockResolvedValue({});
  });

  it('shows the intro, the header with its button and every cell case of the table', async () => {
    open();

    expect(screen.getByText(INTRO)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Postgrados registrados' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Añadir postgrado' })).toBeInTheDocument();
    expect(within(table()).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Tipo de postgrado', 'Área de conocimiento', 'Nombre del postgrado', '¿Es extranjero?', '¿Está convalidado?',
      'Soporte', 'Acción',
    ]);
    await screen.findByText(NATIONAL.name);
    expect(cellsOf(rowOf(NATIONAL.name)).slice(0, 6)).toEqual([
      'ESPECIALIZACIÓN', 'Geotecnia', NATIONAL.name, 'NO', 'No aplica', 'Sin soporte adjunto',
    ]);
    expect(cellsOf(rowOf(FOREIGN_VALIDATED.name)).slice(0, 6)).toEqual([
      'MAESTRÍA', 'Estructuras', FOREIGN_VALIDATED.name, 'SÍ', 'SÍ', `${FOREIGN_VALIDATED.fileName}Ver`,
    ]);
    expect(cellsOf(rowOf(FOREIGN_NOT_VALIDATED.name)).slice(0, 5)).toEqual([
      'DOCTORADO', 'Ingeniería sísmica', FOREIGN_NOT_VALIDATED.name, 'SÍ', 'NO',
    ]);
    const validatedYes = within(rowOf(FOREIGN_VALIDATED.name)).getAllByText('SÍ')[1];
    expect(validatedYes.className).toMatch(/emerald/);
    expect(within(rowOf(FOREIGN_NOT_VALIDATED.name)).getByText('NO').className).toMatch(/destructive/);
    expect(within(rowOf(NATIONAL.name)).getByText('NO').className).not.toMatch(/destructive/);
    const fileName = within(rowOf(FOREIGN_VALIDATED.name)).getByText(FOREIGN_VALIDATED.fileName);
    expect(fileName).toHaveAttribute('title', FOREIGN_VALIDATED.fileName);
    expect(fileName.className).toMatch(/truncate/);
    expect(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Quitar' })).toBeInTheDocument();
    expect(table().className).toMatch(/min-w-/);
    expect(service.listPostgraduates).toHaveBeenCalledWith(5);
  });

  it('opens the support in a new tab through the protected helper', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: `Ver soporte ${FOREIGN_VALIDATED.fileName}` }));
    expect(service.openPostgraduateFile).toHaveBeenCalledWith(5, 2);
  });

  it('shows why a support could not be opened: a blocked popup or a type that is not allowed', async () => {
    const user = userEvent.setup();
    open();
    const ver = await screen.findByRole('button', { name: `Ver soporte ${FOREIGN_VALIDATED.fileName}` });
    service.openPostgraduateFile.mockRejectedValueOnce(new Error(POPUP_BLOCKED));
    await user.click(ver);
    expect(await screen.findByRole('alert')).toHaveTextContent(POPUP_BLOCKED);
    service.openPostgraduateFile.mockRejectedValueOnce(new Error(FILE_TYPE_NOT_ALLOWED));
    await user.click(ver);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(FILE_TYPE_NOT_ALLOWED));
    service.openPostgraduateFile.mockRejectedValueOnce(new Error('network down'));
    await user.click(ver);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No fue posible abrir el soporte.'));
  });

  it('shows the empty state', async () => {
    service.listPostgraduates.mockResolvedValue({ data: { data: [] } });
    open();
    expect(await screen.findByText('Aún no hay postgrados registrados. Use “Añadir postgrado”.')).toBeInTheDocument();
  });

  it('shows the table and "Ver" but no add, edit or remove to read-only users or for a deleted person', async () => {
    const { unmount } = open({ canWrite: false });
    await screen.findByText(NATIONAL.name);
    expect(screen.queryByRole('button', { name: '+ Añadir postgrado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Ver soporte/ })).toHaveLength(2);
    unmount();

    open({ detail: { ...DETAIL, deleted: true } });
    await screen.findByText(NATIONAL.name);
    expect(screen.queryByRole('button', { name: '+ Añadir postgrado' })).not.toBeInTheDocument();
  });

  it('tells an older backend that answers 404 apart from a missing person, and hides the writes', async () => {
    service.listPostgraduates.mockRejectedValue({ response: { status: 404, data: { message: 'Cannot GET' } } });
    const { unmount } = open();
    expect(await screen.findByText(/El servidor todavía no permite registrar postgrados/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Añadir postgrado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    unmount();

    service.listPostgraduates.mockRejectedValue({ response: { status: 404, data: { code: 'NOT_FOUND', message: 'No existe el profesional.' } } });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('No existe el profesional.');
  });

  it('keeps Nombre disabled until a type is chosen, then adapts its example to the type', async () => {
    const user = userEvent.setup();
    open();
    const form = await openNew(user);
    const name = within(form).getByLabelText('Nombre del postgrado *');

    expect(name).toBeDisabled();
    expect(name).toHaveAttribute('placeholder', 'Seleccione primero el tipo');
    for (const [code, example] of [['ESPECIALIZACION', 'Ej.: Especialización en …'], ['MAESTRIA', 'Ej.: Maestría en …'],
      ['DOCTORADO', 'Ej.: Doctorado en …'], ['POSTDOCTORADO', 'Ej.: Post-doctorado en …']]) {
      await user.selectOptions(within(form).getByLabelText('Tipo de postgrado *'), code);
      expect(name).toBeEnabled();
      expect(name).toHaveAttribute('placeholder', example);
    }
    expect(within(form).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Seleccione…', 'ESPECIALIZACIÓN', 'MAESTRÍA', 'DOCTORADO', 'POST-DOCTORADO',
      'Seleccione…', 'Construcción', 'Estructuras', 'Geotecnia', 'Ingeniería', 'Ingeniería civil con énfasis en geotecnia',
      'Ingeniería sísmica',
    ]);
  });

  it('shows Convalidado and Soporte only when the questions they depend on are answered', async () => {
    const user = userEvent.setup();
    open();
    const form = await openNew(user);
    const validatedGroup = () => within(form).getByRole('group', { name: /¿Está convalidado\?/ });
    const validatedRadios = () => within(validatedGroup()).getAllByRole('radio');

    // Unanswered: Convalidado disabled with its hint, no support.
    expect(validatedRadios().every((radio) => radio.disabled)).toBe(true);
    expect(within(form).getByText('Seleccione primero si el postgrado es extranjero.')).toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: 'Adjuntar soporte' })).not.toBeInTheDocument();

    // Foreign: Convalidado enabled and required, support only after it is answered.
    await fill(user, form, { isForeign: 'Sí' });
    expect(validatedRadios().every((radio) => !radio.disabled)).toBe(true);
    expect(within(form).queryByRole('button', { name: 'Adjuntar soporte' })).not.toBeInTheDocument();
    await fill(user, form, { isValidated: 'No' });
    expect(within(form).getByRole('button', { name: 'Adjuntar soporte' })).toBeInTheDocument();

    // Back to national: Convalidado cleared, disabled, "No aplica"; the support stays.
    await user.click(within(within(form).getByRole('group', { name: '¿Es extranjero? *' })).getByLabelText('No'));
    expect(validatedRadios().every((radio) => radio.disabled && !radio.checked)).toBe(true);
    expect(within(validatedGroup()).getByText('No aplica')).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Adjuntar soporte' })).toBeInTheDocument();

    // Foreign again: the old answer is gone, so the support hides until it is answered again.
    await user.click(within(within(form).getByRole('group', { name: '¿Es extranjero? *' })).getByLabelText('Sí'));
    expect(validatedRadios().some((radio) => radio.checked)).toBe(false);
    expect(within(form).queryByRole('button', { name: 'Adjuntar soporte' })).not.toBeInTheDocument();
  });

  it('shows every validation message at once, blocks the save and clears each one as it is corrected', async () => {
    const user = userEvent.setup();
    open();
    const form = await openNew(user);

    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));

    for (const message of ['Seleccione el tipo de postgrado.', 'Seleccione el área de conocimiento.',
      'Ingrese el nombre completo del postgrado (mínimo 5 caracteres).', 'Indique si el postgrado es extranjero.']) {
      expect(within(form).getByText(message)).toBeInTheDocument();
    }
    expect(within(form).queryByText('Indique si el postgrado está convalidado.')).not.toBeInTheDocument();
    expect(within(form).getByLabelText('Tipo de postgrado *')).toHaveAttribute('aria-invalid', 'true');
    expect(within(form).getByRole('button', { name: 'Guardar postgrado' })).toBeDisabled();
    expect(service.createPostgraduate).not.toHaveBeenCalled();

    await fill(user, form, { degreeType: 'MAESTRIA' });
    expect(within(form).queryByText('Seleccione el tipo de postgrado.')).not.toBeInTheDocument();
    expect(within(form).getByText('Seleccione el área de conocimiento.')).toBeInTheDocument();
    await fill(user, form, { knowledgeArea: 'ESTRUCTURAS', name: 'Mae' });
    expect(within(form).queryByText('Seleccione el área de conocimiento.')).not.toBeInTheDocument();
    expect(within(form).getByText('Ingrese el nombre completo del postgrado (mínimo 5 caracteres).')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Nombre del postgrado *'), 'stría');
    expect(within(form).queryByText(/mínimo 5 caracteres/)).not.toBeInTheDocument();

    await fill(user, form, { isForeign: 'Sí' });
    expect(within(form).queryByText('Indique si el postgrado es extranjero.')).not.toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Guardar postgrado' })).toBeEnabled();
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));
    expect(within(form).getByText('Indique si el postgrado está convalidado.')).toBeInTheDocument();
    expect(service.createPostgraduate).not.toHaveBeenCalled();
    await fill(user, form, { isValidated: 'Sí' });
    expect(within(form).queryByText('Indique si el postgrado está convalidado.')).not.toBeInTheDocument();
  });

  it('refuses a repeated type and name before saving, without accents, case or extra spaces', async () => {
    const user = userEvent.setup();
    open();
    const form = await openNew(user);
    await fill(user, form, { degreeType: 'ESPECIALIZACION', knowledgeArea: 'GEOTECNIA', name: '  ESPECIALIZACION en   geotecnia vial ', isForeign: 'No' });
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));

    expect(within(form).getByText('Este profesional ya tiene registrado un postgrado del mismo tipo con ese nombre.')).toBeInTheDocument();
    expect(service.createPostgraduate).not.toHaveBeenCalled();
    expect(nameKey('MAESTRIA', 'Maestría  en Estructuras')).toBe(nameKey('MAESTRIA', 'maestria en estructuras'));
    expect(validatePostgraduate({ degreeType: 'DOCTORADO', knowledgeArea: 'GEOTECNIA', name: NATIONAL.name, isForeign: 'false', isValidated: '' }, null, ITEMS)).toEqual({});
  });

  it('reports the server refusal of a duplicate and keeps the form open', async () => {
    const user = userEvent.setup();
    service.createPostgraduate.mockRejectedValue({ response: { status: 409, data: { code: 'POSTGRADUATE_EXISTS', message: 'Este profesional ya tiene registrado un postgrado del mismo tipo con ese nombre.' } } });
    open();
    const form = await openNew(user);
    await fill(user, form, { degreeType: 'MAESTRIA', knowledgeArea: 'ESTRUCTURAS', name: 'Maestría en Puentes', isForeign: 'No' });
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('mismo tipo con ese nombre');
  });

  it('saves a national degree with a support: closes the form, refreshes the table and announces it', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    open({ onChanged });
    const form = await openNew(user);
    await fill(user, form, { degreeType: 'MAESTRIA', knowledgeArea: 'ESTRUCTURAS', name: '  Maestría  en Puentes ', isForeign: 'No', file: PDF() });
    expect(within(form).getByText(/diploma\.pdf/)).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Cambiar soporte' })).toBeInTheDocument();

    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));

    await waitFor(() => expect(screen.queryByRole('form', { name: 'Nuevo postgrado' })).not.toBeInTheDocument());
    const sent = sentForm(service.createPostgraduate);
    expect(service.createPostgraduate.mock.calls[0][0]).toBe(5);
    expect({ ...sent, file: sent.file.name }).toEqual({
      degreeType: 'MAESTRIA', knowledgeArea: 'ESTRUCTURAS', name: 'Maestría en Puentes', isForeign: 'false',
      isValidated: '', expectedVersion: '4', file: 'diploma.pdf',
    });
    expect(service.updatePostgraduate).not.toHaveBeenCalled();
    expect(service.listPostgraduates).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalledWith(SAVED);
  });

  it('saves a foreign validated degree without a support', async () => {
    const user = userEvent.setup();
    open();
    const form = await openNew(user);
    await fill(user, form, { degreeType: 'DOCTORADO', knowledgeArea: 'GEOTECNIA', name: 'Doctorado en Suelos', isForeign: 'Sí', isValidated: 'Sí' });
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));
    await waitFor(() => expect(service.createPostgraduate).toHaveBeenCalled());
    const sent = sentForm(service.createPostgraduate);
    expect([sent.isForeign, sent.isValidated, sent.file, sent.removeFile]).toEqual(['true', 'true', undefined, undefined]);
  });

  it('a support can be removed before saving, and a non PDF/JPG/PNG file is refused', async () => {
    const user = userEvent.setup({ applyAccept: false });
    open();
    const form = await openNew(user);
    await fill(user, form, { isForeign: 'No', file: new File(['x'], 'nota.txt', { type: 'text/plain' }) });
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));
    expect(within(form).getByText('El soporte debe ser un archivo PDF, JPG o PNG.')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Quitar soporte' }));
    expect(within(form).queryByText('El soporte debe ser un archivo PDF, JPG o PNG.')).not.toBeInTheDocument();
    expect(within(form).getByText('Sin soporte adjunto')).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Adjuntar soporte' })).toBeInTheDocument();
  });

  it('edits in place with everything preloaded, the support with its name and size, and never duplicates', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(FOREIGN_VALIDATED.name);
    await user.click(within(rowOf(FOREIGN_VALIDATED.name)).getByRole('button', { name: 'Editar' }));
    const form = dialog('Editar postgrado');

    expect(within(form).getByLabelText('Tipo de postgrado *')).toHaveValue('MAESTRIA');
    expect(within(form).getByLabelText('Área de conocimiento *')).toHaveValue('ESTRUCTURAS');
    expect(within(form).getByLabelText('Nombre del postgrado *')).toHaveValue(FOREIGN_VALIDATED.name);
    expect(within(within(form).getByRole('group', { name: '¿Es extranjero? *' })).getByLabelText('Sí')).toBeChecked();
    expect(within(within(form).getByRole('group', { name: '¿Está convalidado? *' })).getByLabelText('Sí')).toBeChecked();
    expect(within(form).getByText(FOREIGN_VALIDATED.fileName)).toBeInTheDocument();
    expect(within(form).getByText('(200 KB)')).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Cambiar soporte' })).toBeInTheDocument();

    const name = within(form).getByLabelText('Nombre del postgrado *');
    await user.clear(name);
    await user.type(name, 'MSc in Structural Engineering');
    await user.click(within(form).getByRole('button', { name: 'Guardar postgrado' }));

    await waitFor(() => expect(service.updatePostgraduate).toHaveBeenCalled());
    expect(service.updatePostgraduate.mock.calls[0].slice(0, 2)).toEqual([5, 2]);
    const sent = sentForm(service.updatePostgraduate);
    expect([sent.name, sent.isValidated, sent.file, sent.removeFile]).toEqual(['MSc in Structural Engineering', 'true', undefined, undefined]);
    expect(service.createPostgraduate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Editar postgrado' })).not.toBeInTheDocument());
  });

  it('removing the stored support on an edit asks the server to delete it', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(FOREIGN_NOT_VALIDATED.name);
    await user.click(within(rowOf(FOREIGN_NOT_VALIDATED.name)).getByRole('button', { name: 'Editar' }));
    await user.click(within(dialog('Editar postgrado')).getByRole('button', { name: 'Quitar soporte' }));
    await user.click(within(dialog('Editar postgrado')).getByRole('button', { name: 'Guardar postgrado' }));
    await waitFor(() => expect(service.updatePostgraduate).toHaveBeenCalledTimes(1));
    expect(sentForm(service.updatePostgraduate).removeFile).toBe('true');
  });

  it('replacing the stored support on an edit sends the new file', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(FOREIGN_NOT_VALIDATED.name);
    await user.click(within(rowOf(FOREIGN_NOT_VALIDATED.name)).getByRole('button', { name: 'Editar' }));
    await fill(user, dialog('Editar postgrado'), { file: PDF() });
    expect(within(dialog('Editar postgrado')).queryByText('acta.png')).not.toBeInTheDocument();
    await user.click(within(dialog('Editar postgrado')).getByRole('button', { name: 'Guardar postgrado' }));
    await waitFor(() => expect(service.updatePostgraduate).toHaveBeenCalledTimes(1));
    const sent = sentForm(service.updatePostgraduate);
    expect([sent.file.name, sent.removeFile]).toEqual(['diploma.pdf', undefined]);
  });

  it('Cancelar closes the form, discards the changes and leaves the record as it was', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(NATIONAL.name);
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Editar' }));
    await user.clear(within(dialog('Editar postgrado')).getByLabelText('Nombre del postgrado *'));
    await user.type(within(dialog('Editar postgrado')).getByLabelText('Nombre del postgrado *'), 'Otro nombre');
    await user.click(within(dialog('Editar postgrado')).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('form', { name: 'Editar postgrado' })).not.toBeInTheDocument();
    expect(service.updatePostgraduate).not.toHaveBeenCalled();
    expect(within(table()).getByText(NATIONAL.name)).toBeInTheDocument();
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Editar' }));
    expect(within(dialog('Editar postgrado')).getByLabelText('Nombre del postgrado *')).toHaveValue(NATIONAL.name);
  });

  it('keeps one form at a time: opening another record replaces the one open', async () => {
    // The modal hides the table from the accessibility tree and its pointer events; the click reaches the row anyway.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    open();
    await screen.findByText(NATIONAL.name);
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Editar' }));
    await user.type(within(dialog('Editar postgrado')).getByLabelText('Nombre del postgrado *'), ' cambiado');
    await user.click(within(rowOf(FOREIGN_VALIDATED.name)).getByRole('button', { name: 'Editar', hidden: true }));

    expect(screen.getAllByRole('form')).toHaveLength(1);
    expect(within(dialog('Editar postgrado')).getByLabelText('Nombre del postgrado *')).toHaveValue(FOREIGN_VALIDATED.name);
  });

  it('Quitar asks for confirmation, then deletes the row and its support', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    open({ onChanged });
    await screen.findByText(NATIONAL.name);
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Quitar' }));
    expect(within(rowOf(NATIONAL.name)).getByText('¿Quitar este postgrado?')).toBeInTheDocument();
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Cancelar' }));
    expect(service.deletePostgraduate).not.toHaveBeenCalled();

    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Quitar' }));
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(service.deletePostgraduate).toHaveBeenCalledWith(5, 1, { expectedVersion: 4 }));
    expect(onChanged).toHaveBeenCalledWith('Postgrado eliminado.');
  });

  it('removing the record whose form is open closes the form', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    open();
    await screen.findByText(NATIONAL.name);
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Editar' }));
    expect(dialog('Editar postgrado')).toBeInTheDocument();

    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Quitar', hidden: true }));
    await user.click(within(rowOf(NATIONAL.name)).getByRole('button', { name: 'Confirmar', hidden: true }));

    await waitFor(() => expect(service.deletePostgraduate).toHaveBeenCalledWith(5, 1, { expectedVersion: 4 }));
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  });
});
