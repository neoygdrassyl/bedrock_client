import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('../../../../shared/components/vizualizer.component', () => ({ default: () => null }));
vi.mock('../../api/record_law.service', () => ({ default: {} }));

import ApplicantResponsibleDataGrid from './ApplicantResponsibleDataGrid';

const ITEM = {
  id: 1,
  fun_53s: [{ id: 9, version: 1, name: 'PABLO ANDRES', surname: 'ASCENCIO PEREZ', id_number: '88035464', role: 'APODERADO', email: 'pablo@example.com', docs: '' }],
  fun_6s: [],
};

describe('ApplicantResponsibleDataGrid (5.3 in the legal module)', () => {
  test('shows the e-mail right after the cédula', () => {
    render(<ApplicantResponsibleDataGrid currentItem={ITEM} currentVersion={1} currentRecord={{}} />);
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent.trim());
    expect(headers.indexOf('Correo')).toBe(headers.indexOf('Cédula') + 1);
    const cells = within(screen.getAllByRole('row').at(-1)).getAllByRole('cell').map((cell) => cell.textContent.trim());
    expect(cells.indexOf('pablo@example.com')).toBe(cells.indexOf('88035464') + 1);
  });
});
