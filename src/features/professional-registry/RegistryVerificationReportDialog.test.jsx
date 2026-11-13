import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const service = vi.hoisted(() => ({ verificationRequests: vi.fn(), update: vi.fn(), downloadVerificationReport: vi.fn() }));
vi.mock('@/features/professional-registry/api/professional_registry.service', () => ({ default: service }));

import RegistryVerificationReportDialog, {
  ACADEMIC_TRAINING_EXAMPLE, OLD_SERVER_MESSAGE, RELOADED_MESSAGE, validateReportForm,
} from './RegistryVerificationReportDialog';

const ROLE = { code: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA' };
const DETAIL = { id: 5, name: 'ANA MARIA LOPEZ', version: 2, academicTraining: null };
const REQUESTS = [
  { fun0Id: 12, expediente: '68001-1-26-0003', actuacion: 'LICENCIA DE CONSTRUCCIÓN', radicationDate: '2026-03-12', inProcess: true },
  { fun0Id: 10, expediente: '68001-1-24-0001', actuacion: 'RECONOCIMIENTO', radicationDate: '2024-01-10', inProcess: false },
];
const answer = (overrides) => ({ data: { role: ROLE, academicTraining: null, version: 3, data: REQUESTS, ...overrides } });
const rejection = (status, code, message) => ({ response: { status, data: code ? { code, message } : {} } });
const CONFLICT = rejection(409, 'VERSION_CONFLICT', 'Otra persona modificó este registro. Recárguelo e intente de nuevo.');

const open = (props) => render(
  <RegistryVerificationReportDialog detail={DETAIL} role={ROLE} onClose={vi.fn()} onSaved={vi.fn()} {...props} />,
);
const trainingBox = () => screen.getByLabelText('Formación académica');
const generate = () => screen.getByRole('button', { name: 'Generar PDF' });
const loaded = () => screen.findByRole('list', { name: 'Solicitudes incluidas' });

describe('RegistryVerificationReportDialog', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.verificationRequests.mockResolvedValue(answer());
    service.update.mockResolvedValue({ data: { id: 5, version: 4 } });
    service.downloadVerificationReport.mockResolvedValue({});
  });

  it('lists every expediente of the role read only, with a summary, and starts with the example', async () => {
    open();

    const list = await loaded();
    expect(screen.getByText('Se incluirán 2 solicitudes en las que actuó como INGENIERO CIVIL GEOTECNISTA.')).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('68001-1-26-0003 · LICENCIA DE CONSTRUCCIÓN'),
      expect.stringContaining('68001-1-24-0001 · RECONOCIMIENTO'),
    ]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(trainingBox()).toHaveValue('');
    expect(screen.getByText(new RegExp(ACADEMIC_TRAINING_EXAMPLE.slice(0, 40)))).toBeInTheDocument();
    expect(service.verificationRequests).toHaveBeenCalledWith(5, 'GEOTEC');
  });

  it('requires the academic training before generating', async () => {
    const user = userEvent.setup();
    open();
    await loaded();

    await user.click(generate());
    expect(screen.getByRole('alert')).toHaveTextContent('Indique la formación académica del profesional.');
    expect(service.update).not.toHaveBeenCalled();
    expect(service.downloadVerificationReport).not.toHaveBeenCalled();
    expect(validateReportForm('x'.repeat(1001))).toMatch(/máximo 1000/);
    expect(validateReportForm('Título.')).toBe('');
  });

  it('saves a new academic training with the version, then downloads the PDF of the role', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    open({ onSaved, onClose });
    await loaded();

    await user.type(trainingBox(), '  Título   de grado. ');
    await user.click(generate());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(service.update).toHaveBeenCalledWith(5, { expectedVersion: 3, academicTraining: 'Título de grado.' });
    expect(onSaved).toHaveBeenCalled();
    expect(service.downloadVerificationReport).toHaveBeenCalledWith(5, 'GEOTEC', 'informe-verificacion-geotec-5.pdf');
  });

  it('prefills the stored training and does not save it again when unchanged', async () => {
    service.verificationRequests.mockResolvedValue(answer({ academicTraining: 'Título guardado.' }));
    const user = userEvent.setup();
    open();
    await loaded();

    expect(trainingBox()).toHaveValue('Título guardado.');
    expect(screen.queryByText(new RegExp(ACADEMIC_TRAINING_EXAMPLE.slice(0, 40)))).not.toBeInTheDocument();
    await user.click(generate());

    await waitFor(() => expect(service.downloadVerificationReport).toHaveBeenCalled());
    expect(service.update).not.toHaveBeenCalled();
  });

  it('after its own save a retry carries the new version, so it never conflicts with itself', async () => {
    service.downloadVerificationReport.mockRejectedValueOnce(rejection(500));
    const user = userEvent.setup();
    open();
    await loaded();

    await user.type(trainingBox(), 'Primer título.');
    await user.click(generate());
    expect(await screen.findByRole('alert')).toHaveTextContent('La formación académica se guardó, pero no fue posible generar el informe.');

    await user.clear(trainingBox());
    await user.type(trainingBox(), 'Segundo título.');
    await user.click(generate());

    await waitFor(() => expect(service.downloadVerificationReport).toHaveBeenCalledTimes(2));
    expect(service.update.mock.calls).toEqual([
      [5, { expectedVersion: 3, academicTraining: 'Primer título.' }],
      [5, { expectedVersion: 4, academicTraining: 'Segundo título.' }],
    ]);
  });

  it('shows the server message when generating fails, and stays open', async () => {
    const onClose = vi.fn();
    service.verificationRequests.mockResolvedValue(answer({ academicTraining: 'Título guardado.' }));
    service.downloadVerificationReport.mockRejectedValueOnce(
      rejection(409, 'VALIDATION', 'El profesional debe estar activo para generar el informe.'),
    );
    const user = userEvent.setup();
    open({ onClose });
    await loaded();

    await user.click(generate());
    expect(await screen.findByRole('alert')).toHaveTextContent('El profesional debe estar activo para generar el informe.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a version conflict reloads, keeps the typed text and replaces the stale error with a notice', async () => {
    service.verificationRequests
      .mockResolvedValueOnce(answer({ academicTraining: 'Título guardado.' }))
      .mockResolvedValueOnce(answer({ academicTraining: 'Cambiado por otra persona.', version: 7 }));
    service.update.mockRejectedValueOnce(CONFLICT).mockResolvedValueOnce({ data: { id: 5, version: 8 } });
    const user = userEvent.setup();
    open();
    await loaded();

    await user.clear(trainingBox());
    await user.type(trainingBox(), 'Otro título.');
    await user.click(generate());

    expect(await screen.findByRole('status')).toHaveTextContent(RELOADED_MESSAGE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(service.verificationRequests).toHaveBeenCalledTimes(2);
    expect(trainingBox()).toHaveValue('Otro título.');

    await user.click(generate());
    await waitFor(() => expect(service.downloadVerificationReport).toHaveBeenCalled());
    expect(service.update).toHaveBeenLastCalledWith(5, { expectedVersion: 7, academicTraining: 'Otro título.' });
  });

  it('a failed load keeps its error and disables generating; a 404 asks to update the backend', async () => {
    service.verificationRequests.mockRejectedValueOnce(rejection(403));
    const { unmount } = open();

    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permisos para realizar esta acción.');
    expect(generate()).toBeDisabled();
    unmount();

    service.verificationRequests.mockRejectedValueOnce(rejection(404));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(OLD_SERVER_MESSAGE);
    expect(generate()).toBeDisabled();
  });

  it('a role without expedientes cannot be generated', async () => {
    service.verificationRequests.mockResolvedValue(answer({ data: [] }));
    open();

    expect(await screen.findByText('El profesional no tiene solicitudes en este rol.')).toBeInTheDocument();
    expect(generate()).toBeDisabled();
  });
});
