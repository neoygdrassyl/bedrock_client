import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const service = vi.hoisted(() => ({ catalog: vi.fn() }));
vi.mock('@/features/professional-registry/api/professional_registry.service', () => ({ default: service }));

import RegistryRolesTable from './RegistryRolesTable';
import { resetRegistryCatalog } from './useRegistryCatalog';

const CATALOG = [
  { code: 'ARQ_PROY', label: 'ARQUITECTO PROYECTISTA', requiredYears: null },
  { code: 'GEOTEC', label: 'INGENIERO CIVIL GEOTECNISTA', requiredYears: 5 },
];
const role = (code, label) => ({
  code, label, projects: 1, expedientes: [], specificExperience: null, specificCertificates: 0, specificSource: null,
});
const detail = {
  id: 5,
  generalExperience: { duration: { years: 10, months: 0, days: 0 }, missing: null },
  roles: [role('ARQ_PROY', 'ARQUITECTO PROYECTISTA'), role('GEOTEC', 'INGENIERO CIVIL GEOTECNISTA')],
};

describe('RegistryRolesTable', () => {
  beforeEach(() => {
    resetRegistryCatalog();
    service.catalog.mockReset().mockResolvedValue({ data: { data: CATALOG } });
  });

  it('shows the report action right after the specific experience, only on roles that require experience', async () => {
    const onGenerateReport = vi.fn();
    const user = userEvent.setup();
    render(<RegistryRolesTable detail={detail} canWrite onGenerateReport={onGenerateReport} />);

    const button = await screen.findByRole('button', { name: 'Generar informe de verificación de INGENIERO CIVIL GEOTECNISTA' });
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers.slice(-2)).toEqual(['Experiencia específica', 'Acción']);
    expect(screen.queryByRole('button', { name: /ARQUITECTO PROYECTISTA/ })).not.toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).queryByRole('button')).not.toBeInTheDocument();

    await user.click(button);
    expect(onGenerateReport).toHaveBeenCalledWith(detail.roles[1]);
  });

  it('hides the column from readers and asks no catalog for them', () => {
    render(<RegistryRolesTable detail={detail} canWrite={false} onGenerateReport={vi.fn()} />);

    expect(screen.queryByRole('columnheader', { name: 'Acción' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(service.catalog).not.toHaveBeenCalled();
  });

  it('shows a role met by postgraduate next to its specific experience, and a foreign degree not validated apart', () => {
    const degree = { name: 'Maestría en Geotecnia', typeLabel: 'MAESTRÍA', areaLabel: 'Geotecnia', foreign: false };
    const foreign = { name: 'Master in Soils', typeLabel: 'MAESTRÍA', areaLabel: 'Geotecnia', foreign: true, validated: false };
    const withPostgraduate = {
      ...detail,
      roles: [
        { ...role('GEOTEC', 'INGENIERO CIVIL GEOTECNISTA'), postgraduate: { applies: true, degrees: [degree], unvalidated: [foreign] } },
        { ...role('ARQ_PROY', 'ARQUITECTO PROYECTISTA'), postgraduate: { applies: false, degrees: [], unvalidated: [] } },
      ],
    };
    render(<RegistryRolesTable detail={withPostgraduate} />);

    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Cumple por postgrado: Maestría en Geotecnia (MAESTRÍA · Geotecnia)')).toBeInTheDocument();
    expect(within(rows[1]).getByText('No cuenta (postgrado extranjero sin convalidar): Master in Soils (MAESTRÍA · Geotecnia)')).toBeInTheDocument();
    expect(within(rows[2]).queryByText(/postgrado/i)).not.toBeInTheDocument();
  });

  it('shows nothing about postgraduates from an older server that does not send them', () => {
    render(<RegistryRolesTable detail={detail} />);
    expect(screen.queryByText(/postgrado/i)).not.toBeInTheDocument();
  });
});
