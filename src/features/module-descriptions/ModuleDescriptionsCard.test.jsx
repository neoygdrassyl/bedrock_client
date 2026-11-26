import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const httpGet = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/http-common', () => ({ default: { get: httpGet } }));
vi.mock('@/shared/observability/logger', () => ({ logError: vi.fn() }));

import { ModuleDescriptionsCard, invalidateModuleDescriptions } from './index';
import { clearModuleDescriptionsCache } from './api/moduleDescriptions.service';
import { formatUpdatedLabel } from './moduleDescriptions.meta';

const today = new Date();
const DATA = {
    law: { content: 'Resumen jurídico', format: 'text', version: 1, updatedAt: today.toISOString(), author: 'Ana Abogada' },
    arc: { content: 'Descripción arquitectónica', format: 'text', version: 1, updatedAt: today.toISOString(), author: 'Arq. Pérez' },
    eng: null,
};

function respond(data = DATA, etag = 'W/"v1"') {
    httpGet.mockResolvedValue({ status: 200, data: { data }, headers: { etag } });
}

beforeEach(() => {
    clearModuleDescriptionsCache();
    httpGet.mockReset();
});

describe('ModuleDescriptionsCard', () => {
    it('never lists the current module', async () => {
        respond();
        const { container } = render(<ModuleDescriptionsCard expedienteId={7} moduloActual="arc" />);

        await screen.findByText('Informe jurídico');
        expect(screen.getByText('Informe estructural')).toBeInTheDocument();
        expect(screen.queryByText('Informe arquitectónico')).toBeNull();
        expect(container.querySelector('[data-module="arc"]')).toBeNull();
        expect(screen.getByText('Solo lectura')).toBeInTheDocument();
    });

    it('shows the empty state for a module without a description', async () => {
        respond();
        render(<ModuleDescriptionsCard expedienteId={7} moduloActual="law" />);

        fireEvent.click(await screen.findByRole('button', { name: /Informe estructural/ }));
        expect(screen.getByText('Este módulo aún no tiene una descripción.')).toBeInTheDocument();
    });

    it('renders the content read-only, with no editable elements', async () => {
        respond();
        const { container } = render(<ModuleDescriptionsCard expedienteId={7} moduloActual="eng" />);

        fireEvent.click(await screen.findByRole('button', { name: /Informe jurídico/ }));
        expect(screen.getByText('Resumen jurídico')).toBeInTheDocument();
        expect(container.querySelector('input, textarea, select, [contenteditable="true"]')).toBeNull();
    });

    it('renders the date badge and the author', async () => {
        respond();
        render(<ModuleDescriptionsCard expedienteId={7} moduloActual="eng" />);

        await screen.findByText('Ana Abogada');
        expect(screen.getByText('Arq. Pérez')).toBeInTheDocument();
        expect(screen.getAllByText('Actualizado hoy')).toHaveLength(2);
    });

    it('shares one request between two mounts of the same expediente', async () => {
        respond();
        render(<>
            <ModuleDescriptionsCard expedienteId={7} moduloActual="law" />
            <ModuleDescriptionsCard expedienteId={7} moduloActual="arc" />
        </>);

        await waitFor(() => expect(screen.getAllByText('Informe estructural')).toHaveLength(2));
        render(<ModuleDescriptionsCard expedienteId={7} moduloActual="eng" />);
        await waitFor(() => expect(screen.getAllByText('Informe jurídico')).toHaveLength(2));
        expect(httpGet).toHaveBeenCalledTimes(1);
        expect(httpGet.mock.calls[0][0]).toBe('/fun/7/descripciones');
    });

    it('revalidates with If-None-Match after invalidation and keeps the data on 304', async () => {
        respond();
        const first = render(<ModuleDescriptionsCard expedienteId={7} moduloActual="eng" />);
        await screen.findByText('Ana Abogada');
        first.unmount();

        invalidateModuleDescriptions(7);
        httpGet.mockResolvedValue({ status: 304, data: '', headers: { etag: 'W/"v1"' } });
        render(<ModuleDescriptionsCard expedienteId={7} moduloActual="eng" />);

        await screen.findByText('Ana Abogada');
        expect(httpGet).toHaveBeenCalledTimes(2);
        expect(httpGet.mock.calls[1][1].headers).toEqual({ 'If-None-Match': 'W/"v1"' });
    });
});

describe('formatUpdatedLabel', () => {
    const now = new Date(2026, 10, 26, 15, 0);

    it('formats relative and plain dates', () => {
        expect(formatUpdatedLabel(new Date(2026, 10, 26, 8, 0), now)).toBe('Actualizado hoy');
        expect(formatUpdatedLabel(new Date(2026, 10, 25, 23, 0), now)).toBe('Actualizado ayer');
        expect(formatUpdatedLabel(new Date(2026, 10, 22, 9, 0), now)).toBe('Actualizado hace 4 días');
        expect(formatUpdatedLabel(new Date(2026, 9, 3, 9, 0), now)).toBe('Actualizado el 03/10/2026');
        expect(formatUpdatedLabel(null, now)).toBeNull();
    });
});
