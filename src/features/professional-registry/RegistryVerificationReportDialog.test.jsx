import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const service = vi.hoisted(() => ({ verificationRequests: vi.fn(), update: vi.fn(), downloadVerificationReport: vi.fn() }));
vi.mock('@/features/professional-registry/api/professional_registry.service', () => ({ default: service }));

import RegistryVerificationReportDialog, {
  ACADEMIC_TRAINING_EXAMPLE, OLD_SERVER_MESSAGE, RELOADED_MESSAGE, SAVED_NOT_GENERATED, fileNameOf, reportErrorText,
  validateReportForm,
} from './RegistryVerificationReportDialog';

const ROLE = { code: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA' };
const DETAIL = { id: 5, name: 'ANA MARIA LOPEZ', version: 2, academicTraining: null };
const rejection = (status, code, message) => ({ response: { status, data: code ? { code, message } : {} } });
const CONFLICT = rejection(409, 'VERSION_CONFLICT', 'Otra persona modificó este registro. Recárguelo e intente de nuevo.');

const open = (props) => render(
  <RegistryVerificationReportDialog detail={DETAIL} role={ROLE} onClose={vi.fn()} onReload={vi.fn()} {...props} />,
);
const trainingBox = () => screen.getByLabelText('Formación académica');
const submit = () => screen.getByRole('button', { name: 'Guardar y generar PDF' });

describe('RegistryVerificationReportDialog', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
    service.update.mockResolvedValue({ data: { id: 5, version: 3 } });
    service.downloadVerificationReport.mockResolvedValue({});
  });

  it('only asks for the missing academic training, with the example and the character count', () => {
    open();

    expect(screen.getByRole('heading', { name: 'Formación académica requerida' })).toBeInTheDocument();
    expect(screen.getByText(/no tiene formación académica registrada.*pestaña Datos/)).toBeInTheDocument();
    expect(trainingBox()).toHaveAttribute('placeholder', ACADEMIC_TRAINING_EXAMPLE);
    expect(trainingBox()).toHaveAttribute('maxLength', '1000');
    expect(screen.getByText(/0\/1000/)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(service.verificationRequests).not.toHaveBeenCalled();
  });

  it('requires the academic training', async () => {
    const user = userEvent.setup();
    open();

    await user.click(submit());

    expect(screen.getByRole('alert')).toHaveTextContent('Indique la formación académica del profesional.');
    expect(service.update).not.toHaveBeenCalled();
    expect(validateReportForm('x'.repeat(1001))).toMatch(/máximo 1000/);
    expect(validateReportForm(' Título. ')).toBe('');
  });

  it('saves the training with the detail version, reloads the detail, then downloads the PDF and closes', async () => {
    const onReload = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    open({ onReload, onClose });

    await user.type(trainingBox(), '  Título   de grado. ');
    await user.click(submit());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(service.update).toHaveBeenCalledWith(5, { expectedVersion: 2, academicTraining: 'Título de grado.' });
    expect(onReload).toHaveBeenCalled();
    expect(service.downloadVerificationReport).toHaveBeenCalledWith(5, 'GEOTEC', 'informe-verificacion-geotec-5.pdf');
  });

  it('a download failing after the save stays open, and the retry downloads without saving again', async () => {
    const onClose = vi.fn();
    service.downloadVerificationReport.mockRejectedValueOnce(rejection(500));
    const user = userEvent.setup();
    open({ onClose });

    await user.type(trainingBox(), 'Título de grado.');
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(SAVED_NOT_GENERATED);
    expect(onClose).not.toHaveBeenCalled();

    await user.click(submit());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(service.downloadVerificationReport).toHaveBeenCalledTimes(2);
  });

  it('a version conflict reloads the detail, keeps the typed text and asks to generate again', async () => {
    const onReload = vi.fn();
    service.update.mockRejectedValueOnce(CONFLICT);
    const user = userEvent.setup();
    const { rerender } = open({ onReload });

    await user.type(trainingBox(), 'Otro título.');
    await user.click(submit());

    expect(await screen.findByRole('status')).toHaveTextContent(RELOADED_MESSAGE);
    expect(onReload).toHaveBeenCalled();
    expect(trainingBox()).toHaveValue('Otro título.');
    expect(service.downloadVerificationReport).not.toHaveBeenCalled();

    rerender(<RegistryVerificationReportDialog detail={{ ...DETAIL, version: 7 }} role={ROLE} onClose={vi.fn()} onReload={onReload} />);
    await user.click(submit());
    await waitFor(() => expect(service.downloadVerificationReport).toHaveBeenCalled());
    expect(service.update).toHaveBeenLastCalledWith(5, { expectedVersion: 7, academicTraining: 'Otro título.' });
  });

  it('shows the server message when the save fails, and the update-the-backend message on a 404', async () => {
    service.update.mockRejectedValueOnce(rejection(400, 'VALIDATION', 'La formación académica puede tener máximo 1000 caracteres.'));
    const user = userEvent.setup();
    open();

    await user.type(trainingBox(), 'Título.');
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('La formación académica puede tener máximo 1000 caracteres.');

    service.downloadVerificationReport.mockRejectedValueOnce(rejection(404));
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(OLD_SERVER_MESSAGE);
  });

  it('builds the file name and the report error texts', () => {
    expect(fileNameOf(ROLE, 5)).toBe('informe-verificacion-geotec-5.pdf');
    expect(reportErrorText(rejection(404))).toBe(OLD_SERVER_MESSAGE);
    expect(reportErrorText(rejection(400, 'VALIDATION', 'El profesional no tiene solicitudes en este rol.'))).toBe('El profesional no tiene solicitudes en este rol.');
    expect(reportErrorText(rejection(500))).toBe('No fue posible generar el informe.');
  });
});
