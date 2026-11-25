import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import './helpers/mockExternals';

const hoisted = vi.hoisted(() => ({
  recordArcService: {
    update_step: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_step: vi.fn(() => Promise.resolve({ data: 'OK' })),
    create_arc_33_area: vi.fn(() => Promise.resolve({ data: 'OK' })),
    update_arc_33_area: vi.fn(() => Promise.resolve({ data: 'OK' })),
    delete_33_area: vi.fn(() => Promise.resolve({ data: 'OK' })),
  },
  funService: {},
}));

vi.mock('../features/expediente/api/record_arc.service', () => ({
  __esModule: true,
  default: hoisted.recordArcService,
}));

vi.mock('../features/expediente/api/fun.service', () => ({
  __esModule: true,
  default: hoisted.funService,
}));

vi.mock('@/shared/ui/button', () => ({
  Button: ({ children, ...props }) => <button {...props}>{children}</button>,
}));

vi.mock('@/shared/components/icon', () => ({
  Icon: () => <span data-testid="icon" />,
}));

vi.mock('@/shared/components/data-table-bridge', () => ({
  __esModule: true,
  default: () => <div data-testid="data-table" />,
}));

vi.mock('../shared/components/vizualizer.component', () => ({
  __esModule: true,
  default: () => <div data-testid="vizualizer" />,
}));

vi.mock('../features/expediente/records/exp_areas_record.component', () => ({
  __esModule: true,
  default: () => <div data-testid="exp-areas-record" />,
}));

vi.mock('../features/expediente/records/arc/record_arc_areas.component', () => ({
  __esModule: true,
  default: () => <div data-testid="record-arc-areas" />,
}));

vi.mock('../features/expediente/records/arc/record_arc_areas_2.component.jsx', () => ({
  __esModule: true,
  default: () => <div data-testid="record-arc-areas-2" />,
}));

vi.mock('../shared/config/jsons/jsonReplacer', () => ({
  __esModule: true,
  default: () => ({}),
}));

vi.mock('@/shared/components/rich-text-editor', () => ({
  __esModule: true,
  default: ({ hiddenName, value = '' }) => <textarea name={hiddenName} defaultValue={value} />,
}));

vi.mock('../features/expediente/records/arc/recordArcRichTextUpload', () => ({
  uploadRecordArcRichTextImage: vi.fn(),
}));

vi.mock('../shared/utils/richTextBlockNote', () => ({
  sanitizeRichTextForLegacyJoin: (value) => value,
}));

vi.mock('../shared/config/customClasses/typeParse', () => ({
  dateParser: (value) => value || '',
  dateParser_finalDate: () => '',
  getJSONFull: () => [],
}));

vi.mock('../shared/utils/swalAdapter', () => ({
  swalConfirm: vi.fn(() => Promise.resolve({ isConfirmed: true })),
  swalError: vi.fn(),
  swalLoading: vi.fn(),
  swalSuccess: vi.fn(),
}));

import RECORD_ARC_31 from '../features/expediente/records/arc/record_arc_31';
import RECORD_ARC_33 from '../features/expediente/records/arc/record_arc_33';
import RECORD_ARC_DESC from '../features/expediente/records/arc/record_arc_desc';

const baseProps = {
  translation: {},
  swaMsg: {
    title_wait: 'Espere...',
    text_wait: 'Procesando...',
    generic_eror_title: 'Error',
    generic_error_text: 'Error genérico',
    publish_success_title: 'Éxito',
    publish_success_text: 'Operación exitosa',
    text_footer: 'Footer',
  },
  globals: { id: '1' },
  currentItem: {
    id: 1,
    id_public: 'FUN-001',
    date: '2026-01-10',
    fun_1s: [{ id: 99, description: 'Descripción base' }],
    fun_6s: [],
    fun_52s: [],
    fun_clocks: [
      { state: 3, version: 1, date_start: '2026-01-10' },
      { state: 11, version: 1, date_start: '2026-01-15' },
    ],
  },
  currentVersion: 1,
  currentRecord: {
    id: 10,
    record_arc_steps: [],
    record_arc_33_areas: [],
    record_arc_35_parkings: [],
  },
  currentVersionR: 1,
  _FUN_R: null,
  requestUpdateRecord: vi.fn(),
  requestUpdate: vi.fn(),
};

describe('ARC step parsing regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders RECORD_ARC_DESC when step values already come as arrays', () => {
    const currentRecord = {
      ...baseProps.currentRecord,
      record_arc_steps: [{ id: 1, version: 1, id_public: 's33', value: ['Antecedente', 'Descripción'] }],
    };

    expect(() => render(<RECORD_ARC_DESC {...baseProps} currentRecord={currentRecord} />)).not.toThrow();
    expect(screen.getByText('Antecedentes del proyecto')).toBeInTheDocument();
  });

  it('renders RECORD_ARC_33 when checklist step data already comes as arrays', () => {
    const currentRecord = {
      ...baseProps.currentRecord,
      record_arc_steps: [{ id: 2, version: 1, id_public: 's33_2', check: ['0', '1', '2', '0'] }],
    };

    expect(() => render(<RECORD_ARC_33 {...baseProps} currentRecord={currentRecord} />)).not.toThrow();
    expect(screen.getByText('3.3.1 Antecedentes y Descripción del Proyecto a licencias')).toBeInTheDocument();
  });

  it('3.3.5 keeps its heading but no longer renders the legacy SI/NO/NA planimetry table', () => {
    const currentRecord = {
      ...baseProps.currentRecord,
      record_arc_steps: [{ id: 3, version: 1, id_public: 's33', check: ['1', '0', '2'] }],
    };

    const { container } = render(<RECORD_ARC_33 {...baseProps} currentRecord={currentRecord} />);
    expect(screen.queryByText(/3\.3\.5 Observaciones a la planimetria revisada/)).not.toBeInTheDocument();
    expect(container.querySelectorAll('select[name="s_33_checks"]')).toHaveLength(0);
    expect(screen.queryByText('Firma del arquitecto responsable (indispensable validez)')).not.toBeInTheDocument();
    expect(screen.queryByText('Planos arquitectónicos para el reconocimiento de la existencia de edificaciones')).not.toBeInTheDocument();
    expect(container.querySelectorAll('select[name="s_33_2_checks"]')).toHaveLength(0);
    expect(screen.queryByText('Se completa automáticamente con la evaluación de planos (3.3.2).')).not.toBeInTheDocument();
  });

  it('3.3.5 renders no s33_2 rows and saving 3.3.x never rewrites the stored s33_2.check', async () => {
    const currentRecord = {
      ...baseProps.currentRecord,
      record_arc_steps: [
        { id: 4, version: 1, id_public: 's33_2', check: '1;0;2;1' },
        { id: 5, version: 1, id_public: 'geo', value: '1;2' },
      ],
    };

    const { container } = render(<RECORD_ARC_33 {...baseProps} currentRecord={currentRecord} />);
    for (const label of [
      'Los planos permiten entender el proyecto y por tanto su construcción',
      'El proyecto tiene diseñado el espacio público',
      'La suma del cuadro de áreas es correcta por cada actuación urbanística solicitada',
      'La solicitud señalada es el FUN y la valla corresponder con lo revisado',
    ]) expect(screen.queryByText(label)).not.toBeInTheDocument();
    expect(container.querySelectorAll('select[name="s_33_2_checks"]')).toHaveLength(0);
    expect(screen.queryByText('Se completa automáticamente con la evaluación de planos (3.3.2).')).not.toBeInTheDocument();

    fireEvent.blur(container.querySelector('input[name="ra_s_geo"]'));
    await waitFor(() => expect(hoisted.recordArcService.update_step).toHaveBeenCalledWith(5, expect.any(FormData)));
    expect(hoisted.recordArcService.update_step.mock.calls.some(([id]) => id === 4)).toBe(false);
    expect([...hoisted.recordArcService.create_step.mock.calls].map(([data]) => data.get('id_public'))).not.toContain('s33_2');
  });

  it('renders RECORD_ARC_31 when professional step values already come as arrays', () => {
    const currentRecord = {
      ...baseProps.currentRecord,
      record_arc_steps: [{ id: 3, version: 1, id_public: 's31', value: ['1', 'Ana Test', 'MP-1', '3001234567', 'ana@test.com', 'Calle 1'] }],
    };

    expect(() => render(<RECORD_ARC_31 {...baseProps} currentRecord={currentRecord} />)).not.toThrow();
    expect(screen.getByText('3.1.1 Arquitecto Responsable')).toBeInTheDocument();
  });
});
