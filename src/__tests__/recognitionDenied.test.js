import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/expediente/api/expedition.service', () => ({ default: {} }));

const { DEFAULT_TEMPLATE, defaultTemplateFor, getTemplate } = await import('@/features/expediente/expeditions/reconocimiento/templates');
const {
  buildSections, createDraft, listBlocks, listPending, mergeResolution, resolveFields, RESO_KEY, templateFor, withFieldFacts, withSourceAct,
} = await import('@/features/expediente/expeditions/reconocimiento/state');
const { buildDesistedResolutive } = await import('@/features/expediente/expeditions/reconocimiento/resolutive');
const { buildRecognitionDocument } = await import('@/features/expediente/expeditions/reconocimiento/buildDocument');
const { buildSources } = await import('@/features/expediente/expeditions/reconocimiento/autofill');
const { PANEL_MODELS, usesGeneralFormat } = await import('@/features/expediente/expeditions/reconocimiento/eligibility');

const template = defaultTemplateFor('neg');
const OFFICER = { job: 'CURADOR URBANO', dir: 'NOMBRE CURADOR', titles: 'Arq.', call: '', city: 'Bucaramanga', nomens: '1', web: '' };
const IDENTITY = { nRes: '0254', fRes: '2026-09-25' };
const source = (value) => ({ value, origin: 'Prueba' });
const SOURCES = {
  tipoModalidad: source('RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION'),
  radicado: source('68001-1-26-0154'),
  solicitante: source('JUVENAL YARCE'),
  docSolicitante: source('79.666.696'),
  calidadSolicitante: source('PROPIETARIO'),
  direccion: source('CARRERA 17 # 4-47'),
  barrio: source('chapinero'),
  matricula: source('300-12203'),
  predialDes: source('680010106'),
  abogadoRevisor: source('ABG. ANDREA RODRIGUEZ'),
};
const TYPED = { descripcionProyecto: 'Acto de reconocimiento de dos pisos', textoGdt: 'Que dentro del expediente se evidencia el GDT.\nQue, igualmente, se indicó la obra.', analisis: 'Que, en atención a lo anterior, el caso.\nQue, particularmente, la obra.' };

const plain = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<\/?(?:p|td|tr|div)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

function setup({ overrides = TYPED, sources = {}, removed = [], parts = {}, signature = 'both' } = {}) {
  const stored = createDraft(template, { overrides, removed, parts, signature });
  const base = withSourceAct(stored, SOURCES.tipoModalidad.value);
  const fields = resolveFields(template, base, { ...SOURCES, ...sources }, IDENTITY);
  const draft = withFieldFacts(base, template, fields);
  const sections = buildSections(template, draft, fields, { types: ['F'], showsTerm: false, showsCurrentLicence: false });
  const html = buildRecognitionDocument({
    template, draft, fields, people: { holders: [], professionals: [] }, technical: { reviewer: 'ABG. PROYECTA' },
    resolutive: buildDesistedResolutive({ officer: OFFICER }), officer: OFFICER, pot: '011/2014',
  });
  return { draft, fields, sections, pending: listPending(template, sections, fields), html, text: plain(html) };
}

describe('denied resolution template', () => {
  it('prints the denied header without the dates row', () => {
    const { html } = setup();
    expect(html).toContain('Tipo y modalidad de solicitud urbanística');
    expect(html).toContain('>NEGADA<');
    expect(plain(html)).toContain('ID 68001-1-26-0154');
    expect(html).toContain('Número único de radicación');
    expect(html).not.toContain('Radicación<');
    expect(html).not.toContain('Licencia.');
  });

  it('opens with NIEGA', () => {
    expect(setup().text).toContain('del municipio de Bucaramanga, NIEGA la solicitud de RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION, decisión soportada en los siguientes elementos:');
  });

  it('numbers the five considerandos', () => {
    const { draft, text } = setup();
    expect(listBlocks(template, draft).map(({ block, ordinal }) => `${block.id}:${ordinal}`))
      .toEqual(['radicacion:PRIMERO', 'revision:SEGUNDO', 'gdt:TERCERO', 'negacion:CUARTO', 'analisis:QUINTO']);
    expect(text).toContain('PRIMERO: Que JUVENAL YARCE identificado con el número de identificación 79.666.696 en calidad de PROPIETARIO, presentó solicitud de RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION, para el predio localizado en la CARRERA 17 # 4-47 barrio CHAPINERO del Municipio de Bucaramanga');
  });

  it('prints the project description in the revision considerando', () => {
    const { text, html } = setup();
    expect(text).toContain('de acuerdo con el revisor arquitectónico se solicita el “Acto de reconocimiento de dos pisos.”');
    expect(html).toContain('“<b><span>Acto de reconocimiento de dos pisos</span>.</b>”');
  });

  it('asks for the description, the GDT text and the analysis', () => {
    const keys = setup({ overrides: {} }).pending.filter((entry) => entry.key).map((entry) => entry.key);
    expect(keys).toEqual(expect.arrayContaining(['descripcionProyecto', 'textoGdt', 'analisis']));
    expect(setup().pending.filter((entry) => entry.key)).toEqual([]);
  });

  it('suggests the project description of Inf. Arq', () => {
    const item = { fun_2: {}, record_arc_steps: [{ id_public: 's33', version: 1, value: 'antecedentes;Descripción del revisor' }] };
    expect(buildSources({ item, version: 1, types: [], expedition: {} }).descripcionProyecto).toMatchObject({ value: 'Descripción del revisor', confirm: true });
  });

  it('prints the GDT text one paragraph per line, and the block can be removed', () => {
    expect(setup().text).toContain('TERCERO: Que dentro del expediente se evidencia el GDT. Que, igualmente, se indicó la obra.');
    const without = setup({ removed: ['gdt'], overrides: { ...TYPED, textoGdt: '' } });
    expect(without.text).not.toContain('GDT');
    expect(without.text).toContain('TERCERO: Que el trámite de Reconocimiento de Edificación');
    expect(without.pending.some((entry) => entry.key === 'textoGdt')).toBe(false);
  });

  it('prints the fixed negation articles with their emphasis', () => {
    const { text, html } = setup();
    expect(text).toContain('El reconocimiento de edificaciones por parte del curador urbano');
    expect(text).not.toContain('efdificaciones');
    expect(html).toContain('<u><b>se podrá adelantar</b></u>');
    expect(html).toContain('<b>ARTÍCULO 2.2.6.1.1.7 Licencia de construcción y sus modalidades.</b>');
    expect(text).toContain('Modificación. Es la autorización para variar el diseño arquitectónico o estructural de una edificación existente, sin incrementar su área construida.');
  });

  it('prints the analysis: typed text in bold and editable fixed paragraphs with the radicado', () => {
    const { text, html, sections } = setup();
    expect(html).toMatch(/<p class="rec-p" style="[^"]*font-weight:700[^"]*">(?:(?!<\/p>).)*Que, en atención a lo anterior, el caso/);
    expect(html).toMatch(/<p class="rec-p" style="[^"]*font-weight:700[^"]*">(?:(?!<\/p>).)*Que, particularmente, la obra/);
    expect(text).toContain('QUINTO: Que, en atención a lo anterior, el caso. Que, particularmente, la obra. Que tales circunstancias permiten establecer');
    expect(text).toContain('resulta jurídicamente improcedente acceder a la solicitud de reconocimiento presentada bajo el radicado 68001-1-26-0154.');
    expect(text).toContain('razón por la cual se procederá a negar la solicitud de RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION No. 68001-1-26-0154.');
    expect(sections.find((section) => section.id === 'analisis').fields).toEqual(expect.arrayContaining(['an1', 'an5', 'an7']));
  });

  it('lets a fixed analysis paragraph be edited or removed', () => {
    const edited = setup({ overrides: { ...TYPED, an7: 'Por lo anterior, se niega.' } }).text;
    expect(edited).toContain('Por lo anterior, se niega.');
    expect(edited).not.toContain('habrá de negarse la solicitud');
    expect(setup({ parts: { 'analisis-cierre': false } }).text).not.toContain('Por lo anterior');
  });

  it('prints the resolutive part of the issued resolution', () => {
    const { text } = setup();
    [
      'En mérito de lo expuesto en la parte considerativa, el curador urbano uno de Bucaramanga resuelve:',
      'ARTÍCULO N° 1. NEGAR la solicitud de RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION para el predio localizado en la CARRERA 17 # 4-47 barrio CHAPINERO del Municipio de Bucaramanga, con folio de matrícula inmobiliaria 300-12203 de la oficina de Instrumentos Públicos de Bucaramanga y número predial 680010106, solicitada por JUVENAL YARCE identificado con el número de identificación 79.666.696 en calidad de PROPIETARIO, de acuerdo con los anteriores considerandos.',
      'ARTÍCULO N° 2. Librar las siguientes notificaciones personales.',
      'NOTIFICAR personalmente a los solicitantes o su autorizado/apoderado para notificarse, del contenido de la presente resolución.',
      'NOTIFICAR personalmente a cualquier persona que se hubiere hecho parte dentro del trámite, en los términos del Decreto ibídem.',
      'Parágrafo. Podrá notificarse por medio electrónico de existir autorización',
      'ARTÍCULO N° 3. Contra este acto administrativo proceden los recursos de reposición ante el Curador Urbano que lo expidió y de apelación ante la Secretaría de Planeación',
      'ARTÍCULO N° 4. Una vez en firme el presente acto administrativo, INFORMAR a la curadora urbana dos de Bucaramanga',
      'ARTÍCULO N° 5. La presente resolución rige a partir de su fecha de ejecutoria.',
      'Revisado por: Abg. ANDREA RODRIGUEZ',
    ].forEach((entry) => expect(text).toContain(entry));
    expect(text).not.toContain('ARTÍCULO N° 6');
    expect(setup({ sources: { barrio: source('') } }).text).toContain('localizado en la CARRERA 17 # 4-47 del Municipio de Bucaramanga, con folio');
  });
});

describe('denied model next to the others', () => {
  it('stores its draft under its own key and issues it as NEGADA', () => {
    const { draft } = setup();
    const merged = mergeResolution({ [RESO_KEY]: { templateId: 'resolucion-general' }, resolucion_desistida: { templateId: 'resolucion-desistida' } }, { template, draft, date: '', pot: '', issue: true });
    expect(merged.resolucion_negada.templateId).toBe('resolucion-negada');
    expect(merged[RESO_KEY]).toEqual({ templateId: 'resolucion-general' });
    expect(merged.resolucion_desistida).toEqual({ templateId: 'resolucion-desistida' });
    expect(merged.state).toBe('NEGADA');
  });

  it('keeps each model with its own template', () => {
    const saved = (id) => ({ schemaVersion: 1, templateId: id, templateVersion: '1' });
    expect(templateFor(undefined, 'neg')).toBe(template);
    expect(templateFor(saved('resolucion-negada'), 'des')).toBeNull();
    expect(templateFor(saved('resolucion-desistida'), 'neg')).toBeNull();
    expect(templateFor(undefined, 'open')).toBe(getTemplate(DEFAULT_TEMPLATE.id, DEFAULT_TEMPLATE.version));
    expect(defaultTemplateFor('des').header.state).toBe('DESISTIDA');
    expect(PANEL_MODELS).toEqual(['open', 'des', 'neg']);
    expect(usesGeneralFormat({}, 'neg', 'cb1')).toBe(true);
    expect(usesGeneralFormat({}, 'neg', 'cp1')).toBe(false);
  });
});
