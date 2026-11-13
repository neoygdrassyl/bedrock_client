import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const service = vi.hoisted(() => ({ verificationRequests: vi.fn(), update: vi.fn(), downloadVerificationReport: vi.fn() }));
vi.mock('@/features/professional-registry/api/professional_registry.service', () => ({ default: service }));

import RegistryVerificationReportDialog, { ACADEMIC_TRAINING_EXAMPLE, validateReportForm } from './RegistryVerificationReportDialog';

const ROLE = { code: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA' };
const DETAIL = { id: 5, name: 'ANA MARIA LOPEZ', version: 2, academicTraining: null };
const REQUESTS = [
  { fun0Id: 12, expediente: '68001-1-26-0003', actuacion: 'LICENCIA DE CONSTRUCCIÓN', radicationDate: '2026-03-12', inProcess: true },
  { fun0Id: 10, expediente: '68001-1-24-0001', actuacion: 'LICENCIA DE CONSTRUCCIÓN', radicationDate: '2024-01-10', inProcess: false },
];
const answer = (overrides) => ({ data: { role: ROLE, academicTraining: null, version: 3, data: REQUESTS, ...overrides } });

const open = (props) => render(
  <RegistryVerificationReportDialog detail={DETAIL} role={ROLE} onClose={vi.fn()} onSaved={vi.fn()} {...props} />,
);
const trainingBox = () => screen.getByLabelText('Formación académica');
const generate = () => screen.getByRole('button', { name: 'Generar PDF' });

describe('RegistryVerificationReportDialog', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.verificationRequests.mockResolvedValue(answer());
    service.update.mockResolvedValue({ data: { id: 5, version: 4 } });
    service.downloadVerificationReport.mockResolvedValue({});
  });

  it('starts empty with the example, and checks only the expedientes still in process', async () => {
    open();

    expect(await screen.findByLabelText('Incluir 68001-1-26-0003')).toBeChecked();
    expect(screen.getByLabelText('Incluir 68001-1-24-0001')).not.toBeChecked();
    expect(trainingBox()).toHaveValue('');
    expect(screen.getByText(new RegExp(ACADEMIC_TRAINING_EXAMPLE.slice(0, 40)))).toBeInTheDocument();
    expect(service.verificationRequests).toHaveBeenCalledWith(5, 'GEOTEC');
  });

  it('requires the academic training and at least one expediente before generating', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByLabelText('Incluir 68001-1-26-0003');

    await user.click(generate());
    expect(screen.getByRole('alert')).toHaveTextContent('Indique la formación académica del profesional.');

    await user.type(trainingBox(), 'Título de grado.');
    await user.click(screen.getByLabelText('Incluir 68001-1-26-0003'));
    await user.click(generate());
    expect(screen.getByRole('alert')).toHaveTextContent('Elija al menos una solicitud.');
    expect(service.update).not.toHaveBeenCalled();
    expect(service.downloadVerificationReport).not.toHaveBeenCalled();
    expect(validateReportForm('x'.repeat(1001), [1])).toMatch(/máximo 1000/);
  });

  it('saves a new academic training with the version, then downloads the PDF of the picked expedientes', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    open({ onSaved, onClose });
    await screen.findByLabelText('Incluir 68001-1-26-0003');

    await user.type(trainingBox(), '  Título   de grado. ');
    await user.click(screen.getByLabelText('Incluir 68001-1-24-0001'));
    await user.click(generate());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(service.update).toHaveBeenCalledWith(5, { expectedVersion: 3, academicTraining: 'Título de grado.' });
    expect(onSaved).toHaveBeenCalled();
    expect(service.downloadVerificationReport).toHaveBeenCalledWith(5, 'GEOTEC', [12, 10], 'informe-verificacion-geotec-5.pdf');
  });

  it('prefills the stored training and does not save it again when unchanged', async () => {
    service.verificationRequests.mockResolvedValue(answer({ academicTraining: 'Título guardado.' }));
    const user = userEvent.setup();
    open();
    await screen.findByLabelText('Incluir 68001-1-26-0003');

    expect(trainingBox()).toHaveValue('Título guardado.');
    expect(screen.queryByText(new RegExp(ACADEMIC_TRAINING_EXAMPLE.slice(0, 40)))).not.toBeInTheDocument();
    await user.click(generate());

    await waitFor(() => expect(service.downloadVerificationReport).toHaveBeenCalled());
    expect(service.update).not.toHaveBeenCalled();
  });

  it('shows the server message when saving or generating fails, and stays open', async () => {
    const onClose = vi.fn();
    service.verificationRequests.mockResolvedValue(answer({ academicTraining: 'Título guardado.' }));
    service.downloadVerificationReport.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'VALIDATION', message: 'Alguna de las solicitudes elegidas no pertenece a este profesional en el rol indicado.' } },
    });
    const user = userEvent.setup();
    open({ onClose });
    await screen.findByLabelText('Incluir 68001-1-26-0003');

    await user.click(generate());
    expect(await screen.findByRole('alert')).toHaveTextContent('no pertenece a este profesional');
    expect(onClose).not.toHaveBeenCalled();

    service.update.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'VERSION_CONFLICT', message: 'Otra persona modificó este registro. Recárguelo e intente de nuevo.' } },
    });
    await user.clear(trainingBox());
    await user.type(trainingBox(), 'Otro título.');
    await user.click(generate());
    expect(await screen.findByRole('alert')).toHaveTextContent('Otra persona modificó este registro');
    await waitFor(() => expect(service.verificationRequests).toHaveBeenCalledTimes(2));
    expect(trainingBox()).toHaveValue('Otro título.');
  });

  it('shows the load failure', async () => {
    service.verificationRequests.mockRejectedValue({ response: { status: 403 } });
    open();

    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permisos para realizar esta acción.');
    expect(screen.getByText('El profesional no tiene solicitudes en este rol.')).toBeInTheDocument();
  });
});
