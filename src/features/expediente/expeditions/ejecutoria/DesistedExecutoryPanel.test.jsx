import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../exp_res_2.component', () => ({ default: () => null }));

import DesistedExecutoryPanel from './DesistedExecutoryPanel';

const stored = (reso) => JSON.stringify(JSON.stringify(reso));
const item = { id: 1, id_public: '68001-1-25-0236', fun_2: {}, fun_51s: [] };
const swaMsg = {};

describe('DesistedExecutoryPanel', () => {
  it('shows the system resolution date and computes the dates from the notification', () => {
    render(<DesistedExecutoryPanel currentItem={item} currentRecord={{ id: 9, id_public: '0103', reso: stored({ date: '2026-04-13' }) }} swaMsg={swaMsg} getAct={() => ''} />);
    expect(screen.getByLabelText('Fecha de resolución')).toHaveValue('13 de abril de 2026');
    expect(screen.getByText('Ingrese la fecha de notificación.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Fecha de notificación/), { target: { value: '2026-04-24' } });
    expect(screen.getByLabelText('Ejecutoria (fin de términos)')).toHaveValue('11 de mayo de 2026');
    expect(screen.getByLabelText('Fecha de expedición')).toHaveValue('12 de mayo de 2026');
    fireEvent.click(screen.getByLabelText('Renuncia a términos'));
    fireEvent.change(screen.getByLabelText(/Fecha de renuncia a términos/), { target: { value: '2026-04-28' } });
    expect(screen.getByLabelText('Ejecutoria (fin de términos)')).toHaveValue('28 de abril de 2026');
    expect(screen.getByLabelText('Fecha de expedición')).toHaveValue('29 de abril de 2026');
  });

  it('reloads saved values and reports a missing resolution date', () => {
    const reso = { ejecutoria_desistida: { notifiedOn: '2026-04-24', waived: false, waivedOn: '', signature: 'both', authenticity: 'Original' } };
    render(<DesistedExecutoryPanel currentItem={item} currentRecord={{ id: 9, id_public: '', reso: stored(reso) }} swaMsg={swaMsg} getAct={() => ''} />);
    expect(screen.getByLabelText('Fecha de resolución')).toHaveValue('Sin diligenciar');
    expect(screen.getByLabelText(/Fecha de notificación/)).toHaveValue('2026-04-24');
    expect(screen.getByText(/El sistema no tiene la fecha de la resolución/)).toBeInTheDocument();
  });
});
