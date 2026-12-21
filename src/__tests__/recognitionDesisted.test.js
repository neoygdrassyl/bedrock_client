import { beforeEach, describe, expect, it, vi } from 'vitest';

const genDocRes = vi.fn();
vi.mock('@/features/expediente/api/expedition.service', () => ({ default: { gen_doc_res: (...args) => genDocRes(...args) } }));

const { DEFAULT_TEMPLATE, defaultTemplateFor, getTemplate } = await import('@/features/expediente/expeditions/reconocimiento/templates');
const {
  buildSections, createDraft, legacyValues, listBlocks, listPending, mergeResolution, resolveFields, RESO_KEY, templateFor, withFieldFacts, withSourceAct,
} = await import('@/features/expediente/expeditions/reconocimiento/state');
const { buildDesistedResolutive, buildResolutive } = await import('@/features/expediente/expeditions/reconocimiento/resolutive');
const { buildRecognitionDocument } = await import('@/features/expediente/expeditions/reconocimiento/buildDocument');
const { buildSources, legalReviewerSource } = await import('@/features/expediente/expeditions/reconocimiento/autofill');
const { fetchTechnicalTables } = await import('@/features/expediente/expeditions/reconocimiento/api');
const { usesGeneralFormat } = await import('@/features/expediente/expeditions/reconocimiento/eligibility');

const template = defaultTemplateFor('des');
const general = getTemplate(DEFAULT_TEMPLATE.id, DEFAULT_TEMPLATE.version);
const OFFICER = { job: 'CURADOR URBANO', dir: 'NOMBRE CURADOR', titles: 'Arq.', call: '', city: 'Bucaramanga', nomens: '1', web: '' };
const IDENTITY = { nRes: '0001', fRes: '2026-08-20' };

const source = (value) => ({ value, origin: 'Prueba' });
const BASE_SOURCES = {
  tipoModalidad: source('LICENCIA DE CONSTRUCCION, OBRA NUEVA'),
  radicado: source('68001-1-26-0001'),
  fRad: source('2026-01-10'),
  fDesist: source('2026-08-01'),
  solicitante: source('ANA PEREZ'),
  docSolicitante: source('123'),
  calidadSolicitante: source('PROPIETARIO'),
  direccion: source('CALLE 1 # 2-3'),
  barrio: source('centro'),
  matricula: source('300-1'),
  predialDes: source('010203'),
  abogadoRevisor: source('JUAN ABOGADO'),
};

function setup({ overrides = {}, sources = {}, signature = 'both', parts = {} } = {}) {
  const stored = createDraft(template, { overrides, signature, parts });
  const base = withSourceAct(stored, BASE_SOURCES.tipoModalidad.value);
  const fields = resolveFields(template, base, { ...BASE_SOURCES, ...sources }, IDENTITY);
  const draft = withFieldFacts(base, template, fields);
  const sections = buildSections(template, draft, fields, { types: ['A'], showsTerm: false, showsCurrentLicence: false });
  const html = buildRecognitionDocument({
    template, draft, fields, people: { holders: [], professionals: [] }, technical: { reviewer: 'ABG. PROYECTA' },
    resolutive: buildDesistedResolutive({ officer: OFFICER }), officer: OFFICER, pot: '011/2014',
  });
  return { draft, fields, sections, pending: listPending(template, sections, fields), html, text: plain(html) };
}

// Paragraph and cell boundaries become spaces; inline tags (bold, values, markers) do not.
const plain = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<\/?(?:p|td|tr|div)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

const D103 = { motivo: '103', fEnvioObs: '2026-08-14', fActaObs: '2026-07-01', formaNotifActa: 'aviso', fNotifActa: '2026-07-03' };

describe('desisted resolution template', () => {
  it('opens with the general wording and DECLARA DESISTIDA', () => {
    const { text } = setup();
    expect(text).toContain('del municipio de Bucaramanga, DECLARA DESISTIDA la solicitud de LICENCIA DE CONSTRUCCION, OBRA NUEVA decisión soportada en los siguientes elementos:');
    expect(text).toContain('expedición de las licencias urbanísticas; Decreto 926 de 2010 y sus decretos modificatorios del Reglamento Colombiano de Construcción Sismo resistente NSR-10');
    expect(text).not.toContain('CONCEDE');
  });

  it('prints the desisted header labels and state', () => {
    const { html } = setup();
    expect(html).toContain('>DESISTIDA<');
    expect(html).toContain('Desistido');
    expect(html).toContain('01/08/2026');
    expect(html).toContain('Actuación urbanística.');
    expect(html).not.toContain('Legal y debida forma');
  });

  it('prints PRIMERO with the applicant and the property, and without barrio when it is empty', () => {
    expect(setup().text).toContain('PRIMERO: Que ANA PEREZ identificado con el número de identificación 123 en calidad de PROPIETARIO, presentó solicitud de LICENCIA DE CONSTRUCCION, OBRA NUEVA, para el predio localizado en la CALLE 1 # 2-3 barrio CENTRO del Municipio de Bucaramanga, con folio de matrícula inmobiliaria 300-1 de la oficina de Instrumentos Públicos de Bucaramanga y número predial 010203.');
    const { text, pending } = setup({ sources: { barrio: source('') } });
    expect(text).toContain('localizado en la CALLE 1 # 2-3 del Municipio de Bucaramanga');
    expect(pending.some((entry) => entry.key === 'barrio')).toBe(false);
  });

  it('uses reason 102 by default and only its considerandos', () => {
    const { text } = setup();
    expect(text).toContain('SEGUNDO: Que han transcurrido más de cinco (5) días hábiles');
    expect(text).not.toContain('TERCERO:');
  });

  it.each([
    ['101', ['SEGUNDO: Que en el caso particular no se dio cumplimiento a la presentación en término de todos los documentos y requisitos que se deben aportar para que la solicitud se entienda radicada en legal y debida forma. Lo anterior de conformidad con lo dispuesto en el artículo 2.2.6.1.2.1.7 del Decreto 1077 de 2015 expedido por el Ministerio de Vivienda, Ciudad y Territorio, las Resoluciones 1025 y 1026 de 2021 y las que las modifiquen o adicionen.', 'TERCERO: Que debido a que no se completaron todos los documentos y requisitos faltantes dentro del término legal, en virtud del artículo 2.2.6.1.2.1.2']],
    ['104', ['SEGUNDO: Que a la anterior solicitud se le dio trámite previsto en la Ley 388 de 1997', 'TERCERO: Que mediante acto de viabilidad debidamente notificado el 05 de mayo de 2026, se informó', 'Que, ha transcurrido más de treinta (30) días hábiles desde la notificación del acto de viabilidad']],
    ['105', ['SEGUNDO: Que el día 02 de junio de 2026 mediante oficio VR26-0042, el solicitante elevó ante este Despacho la solicitud de desistimiento del proyecto Radicado bajo el No 68001-1-26-0001.', '68001-1-26-0001. Que de conformidad con el artículo 2.2.6.1.2.3.4', 'TERCERO: Que a la fecha no se ha expedido acto administrativo']],
  ])('prints the considerandos of reason %s', (motivo, expected) => {
    const { text } = setup({ overrides: { motivo, fNotifViabilidad: '2026-05-05', fSolDesist: '2026-06-02', oficioDesist: 'VR26-0042' } });
    expected.forEach((entry) => expect(text).toContain(entry));
    expect(text).not.toContain('Que han transcurrido más de cinco (5) días hábiles');
  });

  it('keeps the 104 second paragraph inside TERCERO', () => {
    const { text } = setup({ overrides: { motivo: '104', fNotifViabilidad: '2026-05-05' } });
    expect(text).not.toContain('CUARTO:');
  });

  it('lets the person choose how the observations were sent, by e-mail unless changed', () => {
    const { sections, pending } = setup({ overrides: D103 });
    expect(sections.find((section) => section.id === 'observaciones-segundo').fields).toEqual(['fEnvioObs', 'formaEnvioObs']);
    expect(JSON.stringify(pending)).not.toContain('formaEnvioObs');
    const sent = (formaEnvioObs) => setup({ overrides: { ...D103, formaEnvioObs } }).text;
    expect(sent('personal')).toContain('el día 14 de agosto de 2026 personalmente, sobre las observaciones');
    expect(sent('aviso')).toContain('el día 14 de agosto de 2026 por aviso, sobre las observaciones');
    expect(sent('correo')).toContain('el día 14 de agosto de 2026 por correo electrónico, sobre las observaciones');
    // It does not depend on how the acta was notified.
    expect(sent('personal')).toContain('notificado por aviso el 03 de julio de 2026');
  });

  it('prints reason 103 with the three aspects, partial by default', () => {
    const { text, sections } = setup({ overrides: D103 });
    expect(text).toContain('SEGUNDO: Que el proyecto fue sometido a estudio por parte de los profesionales que integran el equipo técnico y jurídico, informando al responsable de la solicitud el día 14 de agosto de 2026 por correo electrónico');
    expect(text).toContain('específicamente en: 1.Aspectos de representación arquitectónica exigidos en la Resolución 1026 de 2021 “Por medio de la cual se modifica la Resolución 463 de 2017');
    expect(text).toContain('Acta de Observaciones y Correcciones del 01 de julio de 2026 notificado por aviso el 03 de julio de 2026. Los mismos fueron subsanados parcialmente.');
    expect(text).toContain('2.En el aspecto estructural, fue subsanada parcialmente la información requerida');
    expect(text).toContain('3.En el aspecto jurídico, fue subsanada parcialmente la información requerida');
    expect(text).toContain('De acuerdo con lo expuesto y en virtud del artículo 2.2.6.1.2.3.4');
    const tercero = sections.find((section) => section.id === 'observaciones-tercero');
    expect(tercero.fields).toEqual(expect.arrayContaining(['aspArq', 'aspEst', 'aspJur', 'fActaObs', 'formaNotifActa', 'fNotifActa']));
  });

  it('switches an aspect to «no presentadas»', () => {
    const { text } = setup({ overrides: { ...D103, aspEst: 'no_presentadas', aspArq: 'no_presentadas' } });
    expect(text).toContain('notificado por aviso el 03 de julio de 2026. No se presentaron las observaciones.');
    expect(text).toContain('2.En el aspecto estructural, no fue subsanada la información requerida en el Acta de Observaciones y Correcciones del 01 de julio de 2026 notificado por aviso el 03 de julio de 2026. No se presentaron las observaciones.');
    expect(text).not.toContain('En el aspecto estructural, fue subsanada parcialmente');
  });

  it('renumbers the aspects when one is removed', () => {
    const { text, sections } = setup({ overrides: { ...D103, aspArq: 'no_presentadas' }, parts: { 'asp-arquitectonico': false } });
    expect(text).not.toContain('Aspectos de representación arquitectónica');
    expect(text).toContain('específicamente en: 1.En el aspecto estructural');
    expect(text).toContain('2.En el aspecto jurídico');
    expect(sections.find((section) => section.id === 'observaciones-tercero').fields).not.toContain('aspArq');
  });

  it('prints each notification form', () => {
    expect(setup({ overrides: { ...D103, formaNotifActa: 'personal' } }).text).toContain('notificado personalmente el 03 de julio de 2026');
    expect(setup({ overrides: { ...D103, formaNotifActa: 'correo' } }).text).toContain('notificado por correo electrónico el 03 de julio de 2026');
  });

  it('asks for every typed date and does not fill it', () => {
    const keys = (overrides) => setup({ overrides }).pending.filter((entry) => entry.key).map((entry) => entry.key);
    expect(keys({ motivo: '103' })).toEqual(expect.arrayContaining(['fEnvioObs', 'fActaObs', 'formaNotifActa', 'fNotifActa']));
    expect(keys({ motivo: '104' })).toContain('fNotifViabilidad');
    expect(keys({ motivo: '105' })).toEqual(expect.arrayContaining(['fSolDesist', 'oficioDesist']));
    expect(keys(D103)).toEqual([]);
    // The desisted date of the header is suggested, but it can be missing.
    expect(setup({ sources: { fDesist: { value: '' } } }).pending.some((entry) => entry.key === 'fDesist')).toBe(true);
  });

  it('asks for the reviewing lawyer unless only «Proyectado» is printed', () => {
    const without = { abogadoRevisor: { value: '' } };
    expect(setup({ sources: without }).pending.some((entry) => entry.key === 'abogadoRevisor')).toBe(true);
    expect(setup({ sources: without, signature: 'projected' }).pending.some((entry) => entry.key === 'abogadoRevisor')).toBe(false);
  });

  it('prints the six articles of the current desisted resolution and the signature lines', () => {
    const { text } = setup();
    [
      'ARTÍCULO N° 1. Declarar DESISTIDA la solicitud de LICENCIA DE CONSTRUCCION, OBRA NUEVA presentada por ANA PEREZ identificado con el número de identificación 123 en calidad de PROPIETARIO, para la obra que se desarrollaría en el predio localizado en la CALLE 1 # 2-3 barrio CENTRO del Municipio de Bucaramanga, identificado con folio de matrícula inmobiliaria 300-1 de la oficina de Instrumentos Públicos de Bucaramanga y número predial 010203., de acuerdo con los anteriores considerandos.',
      'ARTÍCULO N° 2. Notificar el contenido de la presente resolución al solicitante y a cualquier persona que se haya hecho parte, en los términos del Decreto 1077 de 2015 y Ley 1437 de 2011.',
      'Parágrafo: Podrá notificarse por medio electrónico de existir autorización de conformidad con el artículo 67 de la ley 1437 de 2011- CPACA. De lo contrario se realizará conforme el procedimiento previsto en los artículos 67 y ss. de la Ley 1437 de 2011, es decir mediante citación para notificación personal y de no poder hacer la notificación personal al cabo de cinco (5) días del envío de la citación, se notificará por aviso de conformidad con el Art 69 ss. y concordantes de la ley ibídem.',
      'ARTÍCULO N° 3. Contra este acto administrativo procede el recurso de reposición ante el Curador Urbano que lo expidió para que lo aclare, modifique o revoque, dentro de los diez (10) días siguientes a la notificación, conforme a lo establecido en el artículo 2.2.6.1.2.3.1 del Decreto 1077 de 2015 del Ministerio de Vivienda, Ciudad y Territorio, y los artículos 74 y siguientes de la Ley 1437 de 2011 - Código de Procedimiento Administrativo y de lo Contencioso Administrativo.',
      'ARTÍCULO N° 4. El solicitante cuenta con treinta (30) días calendario, contados a partir de la fecha en que quede en firme el presente acto administrativo, para retirar los documentos que reposan en el expediente o para solicitar su traslado a otro en el evento que se radique una nueva solicitud ante el suscrito curador urbano.',
      'ARTÍCULO N° 5. Archivar el expediente de acuerdo a lo establecido en el artículo 2.2.6.1.2.3.1 del Decreto 1077 de 2015 del Ministerio de Vivienda, Ciudad y Territorio, dando cumplimiento a lo dispuesto en el parágrafo 2 del artículo 8 del Acuerdo 009 del 19 de diciembre de 2018, expedido por el Consejo Directivo del Archivo General de la Nación Jorge Palacios Preciado “Los expedientes de los trámites desistidos no serán remitidos al archivo',
      'ARTÍCULO N° 6. La presente resolución rige a partir de su fecha de ejecutoria.',
      'Proyectado: ABG. PROYECTA',
      'Revisado por: Abg. JUAN ABOGADO',
    ].forEach((entry) => expect(text).toContain(entry));
    expect(text).not.toContain('ARTÍCULO N° 7');
    expect(setup({ signature: 'projected' }).text).not.toContain('Revisado por');
  });

  it('shows only the considerandos of the chosen reason', () => {
    const { draft } = setup({ overrides: { motivo: '105' } });
    expect(listBlocks(template, draft).map(({ block, ordinal }) => `${block.id}:${ordinal}`))
      .toEqual(['radicacion:PRIMERO', 'voluntario-segundo:SEGUNDO', 'voluntario-tercero:TERCERO']);
  });

  it('prints the voluntary request and its legal basis together in SEGUNDO', () => {
    const { draft } = setup({ overrides: { motivo: '105' } });
    const second = listBlocks(template, draft).find(({ block }) => block.id === 'voluntario-segundo');
    expect(second.block.parts.map((part) => part.id)).toEqual(['voluntario-segundo-1', 'voluntario-segundo-2']);
    expect(second.block.parts[1].text).toMatch(/^Que de conformidad con el artículo 2\.2\.6\.1\.2\.3\.4/);
  });

  it('keeps only two considerandos when the reason is the billboard photo', () => {
    const { draft } = setup({ overrides: { motivo: '102' } });
    expect(listBlocks(template, draft).map(({ block, ordinal }) => `${block.id}:${ordinal}`))
      .toEqual(['radicacion:PRIMERO', 'valla:SEGUNDO']);
  });
});

describe('persistence of the desisted draft', () => {
  it('stores the draft under its own key, with the reason and lawyer for the previous form', () => {
    const { draft, fields } = setup({ overrides: { motivo: '104' } });
    const merged = mergeResolution({ [RESO_KEY]: { templateId: 'resolucion-general' }, primero_3: '102' }, {
      template, draft, date: '2026-08-20', pot: '011/2014', issue: true, legacy: legacyValues(template, fields),
    });
    expect(merged.resolucion_desistida.templateId).toBe('resolucion-desistida');
    expect(merged.resolucion_desistida.facts).toBeUndefined();
    expect(merged[RESO_KEY]).toEqual({ templateId: 'resolucion-general' });
    expect(merged.primero_3).toBe('104');
    expect(merged.primero_4).toBe('JUAN ABOGADO');
    expect(merged.state).toBe('DESISTIDA');
  });

  it('never loads a draft of one model into the other', () => {
    const saved = (id) => ({ schemaVersion: 1, templateId: id, templateVersion: '1' });
    expect(templateFor(undefined, 'open')).toBe(general);
    expect(templateFor(undefined, 'des')).toBe(template);
    expect(templateFor(saved('resolucion-desistida'), 'open')).toBeNull();
    expect(templateFor(saved('resolucion-general'), 'des')).toBeNull();
    expect(general.resoKey).toBe(RESO_KEY);
    expect(template.resoKey).toBe('resolucion_desistida');
  });

  it('reads the saved reason, the lawyer of the legal review and the desisted date of state -6', () => {
    const item = { id_public: 'X', fun_2: {}, fun_53s: [{ version: 1, name: 'Ana', surname: 'Perez', id_number: '9', role: 'PROPIETARIO' }], fun_clocks: [{ state: -6, version: 1, date_start: '2026-08-01' }] };
    const legalRows = [{ version: 1, worker_name: 'JUAN' }];
    const sources = buildSources({ item, version: 1, types: [], legalRows, expedition: { reso: JSON.stringify(JSON.stringify({ primero_3: '105', primero_4: 'VIEJO' })) } });
    expect(sources.motivo.value).toBe('105');
    // A lawyer saved by the previous form is not a suggestion: only one typed in the panel wins.
    expect(sources.abogadoRevisor.value).toBe('JUAN');
    expect(sources.fDesist.value).toBe('2026-08-01');
    expect(sources.solicitante.value).toBe('Ana Perez');
  });
});

describe('reviewing lawyer of the legal review', () => {
  const rows = [
    { version: 1, worker_name: 'ABG. PRIMERA VERSION' },
    { version: 3, worker_name: 'ABG. TERCERA VERSION' },
    { version: 2, worker_name: 'ABG. SEGUNDA VERSION' },
    { version: 4, worker_name: '' },
  ];

  it('uses the lawyer of the current version', () => {
    expect(legalReviewerSource(rows, 2)).toMatchObject({ value: 'ABG. SEGUNDA VERSION' });
  });

  it('falls back to the latest version that has a lawyer', () => {
    expect(legalReviewerSource(rows, 4)).toMatchObject({ value: 'ABG. TERCERA VERSION', origin: expect.stringContaining('versión 3') });
    expect(legalReviewerSource([{ version: 1, worker_name: ' ' }], 1).value).toBe('');
  });

  it('also reads the legal review included in the expediente', () => {
    const item = { fun_2: {}, record_law: { version: 1, worker_name: 'ABG. INCLUIDO' } };
    expect(buildSources({ item, version: 1, types: [], expedition: {} }).abogadoRevisor.value).toBe('ABG. INCLUIDO');
  });

  it('keeps a lawyer typed in the panel and saves it', () => {
    const { text, fields, draft } = setup({ overrides: { abogadoRevisor: 'OTRA PERSONA' }, sources: { abogadoRevisor: source('ABG. SUGERIDO') } });
    expect(fields.abogadoRevisor).toMatchObject({ value: 'OTRA PERSONA', manual: true });
    expect(text).toContain('Revisado por: Abg. OTRA PERSONA');
    expect(legacyValues(template, fields).primero_4).toBe('OTRA PERSONA');
    expect(mergeResolution({}, { template, draft, date: '', pot: '' }).resolucion_desistida.overrides.abogadoRevisor).toBe('OTRA PERSONA');
  });

  it('does not repeat the Abg. prefix', () => {
    expect(setup({ sources: { abogadoRevisor: source('ABG. ANDREA RODRIGUEZ') } }).text).toContain('Revisado por: Abg. ANDREA RODRIGUEZ');
    expect(setup({ sources: { abogadoRevisor: source('Abg.  Juan') } }).text).toContain('Revisado por: Abg. Juan');
    expect(setup({ sources: { abogadoRevisor: source('Abigail Ruiz') } }).text).toContain('Revisado por: Abg. Abigail Ruiz');
  });
});

describe('generation request and eligibility', () => {
  beforeEach(() => {
    genDocRes.mockReset();
    genDocRes.mockResolvedValue({ data: { status: 'OK' } });
  });

  const stateSent = async (target) => {
    await fetchTechnicalTables({ template: target, draft: createDraft(target, {}), item: { id: 1, record_arc: { version: 1 } }, version: 1, identity: IDENTITY, officer: OFFICER, pot: '' });
    return genDocRes.mock.calls[0][0].get('reso_state');
  };

  it('sends DESISTIDA for the desisted template and OTORGADA for the general one', async () => {
    expect(await stateSent(template)).toBe('DESISTIDA');
    genDocRes.mockClear();
    expect(await stateSent(general)).toBe('OTORGADA');
  });

  it('does not build technical tables, and keeps the reviewer, when the expediente has architectural areas', async () => {
    genDocRes.mockResolvedValue({ data: {
      status: 'OK',
      curaduriaInfo: { law: 'ABG. PROYECTA' },
      record_arc: { version: 1 },
      _areas_table: { dinmanicHeaders: ['Reconocida'], table_use_rows: [['Vivienda', '', '', '10', '10', '0']], ALLOW_REVIEWS: ['1'], table_3_3: {}, table_3_4: {} },
    } });
    for (const target of [template, defaultTemplateFor('neg')]) {
      const tables = await fetchTechnicalTables({ template: target, draft: createDraft(target, {}), item: { id: 1, record_arc: { version: 1 } }, version: 1, identity: IDENTITY, officer: OFFICER, pot: '' });
      expect(tables).toMatchObject({ reviewer: 'ABG. PROYECTA', areas: null, review: null, hasAreas: false, otherVersion: false });
    }
  });

  it('opens the panel for the template models only in cb1', () => {
    expect(usesGeneralFormat({}, 'des', 'cb1')).toBe(true);
    expect(usesGeneralFormat({}, 'open', 'cb1')).toBe(true);
    expect(usesGeneralFormat({}, 'clear', 'cb1')).toBe(false);
    expect(usesGeneralFormat({}, 'des', 'cp1')).toBe(false);
  });

  it('keeps the general template and its resolutive part unchanged', () => {
    expect(general.header.state).toBe('OTORGADA');
    expect(general.opening[3].text).toContain('**CONCEDE**');
    expect(buildResolutive).toBeTypeOf('function');
  });
});
