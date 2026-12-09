import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE, getTemplate } from '@/features/expediente/expeditions/reconocimiento/templates';
import {
  blockParts,
  buildSections,
  createDraft,
  documentFacts,
  entryText,
  isBlockIncluded,
  listBlocks,
  resolveFields,
  visibleParts,
} from '@/features/expediente/expeditions/reconocimiento/state';
import { recognitionMargins } from '@/features/expediente/expeditions/reconocimiento/layout';
import { buildSources } from '@/features/expediente/expeditions/reconocimiento/autofill';
import { buildRecognitionDocument } from '@/features/expediente/expeditions/reconocimiento/buildDocument';
import { extendedTerm, numberToSpanishWords } from '@/features/expediente/expeditions/reconocimiento/format';

const template = getTemplate(DEFAULT_TEMPLATE.id, DEFAULT_TEMPLATE.version);
const block = (id) => template.blocksById.get(id);
const shownIds = (draft, id) => visibleParts(draft, blockParts(draft, block(id)), documentFacts(draft)).map((part) => part.id);
const withParts = (parts, saved = {}) => createDraft(template, { ...saved, parts });

function sectionsFor(draft) {
  const fields = resolveFields(template, draft, {}, { nRes: '', fRes: '' });
  return buildSections(template, draft, fields, { types: [], showsTerm: false });
}

describe('template placeholders', () => {
  it('only uses fields or derived texts that the template defines', () => {
    const known = new Set([...Object.keys(template.fieldsByKey), ...Object.keys(template.derived), 'ordinal', 'articulo', 'pot']);
    const used = [...JSON.stringify(template).matchAll(/\{\{([\w.]+)(?:\|\w+)?\}\}/g)].map(([, key]) => key);
    expect(used.filter((key) => !key.includes('.') && !known.has(key))).toEqual([]);
  });
});

describe('replaces', () => {
  it('prints the default part and asks to confirm it while the alternative is off', () => {
    const draft = createDraft(template, {});
    expect(shownIds(draft, 'publicidad')).toContain('pub-terceros');
    expect(shownIds(draft, 'publicidad')).not.toContain('pub-terceros-parte');
    expect(sectionsFor(draft).find((section) => section.id === 'publicidad').assertion).toContain('no se presentaron manifestaciones');
  });

  it('hides the replaced part and skips its confirmation when the alternative is on', () => {
    const draft = withParts({ 'pub-terceros-parte': true });
    const shown = shownIds(draft, 'publicidad');
    expect(shown).toContain('pub-terceros-parte');
    expect(shown).not.toContain('pub-terceros');
    const section = sectionsFor(draft).find((entry) => entry.id === 'publicidad');
    expect(section.assertion).toBe('');
    expect(section.required).toEqual(expect.arrayContaining(['vrTercero', 'nombreTercero', 'calidadTercero', 'cubTercero']));
  });
});

describe('optional variants (yellow)', () => {
  const variants = [
    ['acta', 'acta-prorroga-correcciones'],
    ['obligaciones', 'pago-delineacion'],
    ['obligaciones', 'pago-estampilla'],
    ['obligaciones', 'pago-compensacion'],
  ];

  it.each(variants)('%s: %s is off by default and printed when turned on', (blockId, partId) => {
    expect(shownIds(createDraft(template, {}), blockId)).not.toContain(partId);
    expect(shownIds(withParts({ [partId]: true }), blockId)).toContain(partId);
  });

  it('keeps expensas on by default', () => {
    expect(shownIds(createDraft(template, {}), 'obligaciones')).toContain('pago-expensas');
  });

  it('leaves the billing difference considerando out until it is included', () => {
    expect(isBlockIncluded(createDraft(template, {}), block('liquidacion-diferencia'))).toBe(false);
    const draft = createDraft(template, { included: { 'liquidacion-diferencia': true } });
    const section = sectionsFor(draft).find((entry) => entry.id === 'liquidacion-diferencia');
    expect(section.included).toBe(true);
    expect(section.required).toEqual(expect.arrayContaining(['factOriginal', 'valorDiferencia', 'estratoLiquidado', 'estratoReal', 'factDiferencia', 'fPagoDiferencia']));
  });

  it('requires the extension data only when the corrections extension is on', () => {
    const off = sectionsFor(createDraft(template, {})).find((entry) => entry.id === 'acta');
    expect(off.required).not.toContain('vrProrCorr');
    const on = sectionsFor(withParts({ 'acta-prorroga-correcciones': true })).find((entry) => entry.id === 'acta');
    expect(on.required).toEqual(expect.arrayContaining(['vrProrCorr', 'fSolProrCorr', 'cubProrCorr', 'fLimProrCorr', 'medioNotifActa']));
  });
});

describe('printed document', () => {
  // The articles come from the system values, which these tests do not need.
  const render = (draft) => buildRecognitionDocument({
    template: { ...template, articles: [] },
    draft,
    fields: resolveFields(template, draft, {}, { nRes: '', fRes: '' }),
    people: { holders: [], professionals: [] },
    technical: null,
    resolutive: { values: {}, parts: {}, branch: '' },
    officer: { job: '', dir: '', titles: '', call: '' },
    pot: '',
  }).replace(/<[^>]+>/g, '');

  it('prints the default wording and leaves the variants out', () => {
    const text = render(createDraft(template, {}));
    expect(text).toContain('no se presentaron manifestaciones');
    expect(text).toContain('notificó mediante correo electrónico');
    expect(text).toContain('al solicitante mediante correo electrónico');
    expect(text).not.toContain('solicitó ser reconocido(a) como parte');
    expect(text).not.toContain('Artículo 2.2.6.1.2.2.4');
    expect(text).not.toContain('Estampilla Pro-UIS');
    expect(text).not.toContain('diferencia en la liquidación');
  });

  it('prints the variants that are turned on, with their data', () => {
    const draft = createDraft(template, {
      parts: { 'pub-terceros-parte': true, 'acta-prorroga-correcciones': true, 'pago-estampilla': true },
      included: { 'liquidacion-diferencia': true },
      overrides: { vrTercero: 'VR-1', nombreTercero: 'la señora TEST', cubTercero: 'CUB-1', vrProrCorr: 'VR-2', medioNotifActa: 'personal', medioComViab: 'personal', factOriginal: 'CUR-A' },
    });
    const text = render(draft);
    expect(text).toContain('Que mediante VR-1 la señora TEST, vecino(a) colindante del predio');
    expect(text).not.toContain('no se presentaron manifestaciones');
    expect(text).toContain('mediante VR-2');
    expect(text).toContain('notificó mediante notificación personal');
    expect(text).toContain('al solicitante personalmente');
    expect(text).toContain('Estampilla Pro-UIS');
    expect(text).toContain('factura de cargo fijo CUR-A');
  });
});

describe('efectos', () => {
  const [effects] = block('efectos').parts;

  it('applies to every type', () => {
    expect(block('efectos').onlyRecognition).toBeUndefined();
  });

  it('uses the licence wording when the act is a licence', () => {
    const draft = createDraft(template, { overrides: { tipoModalidad: 'Licencia de construcción en la modalidad de obra nueva' } });
    expect(entryText(draft, effects)).toMatch(/^Que la expedición de licencias/);
  });

  it('uses the recognition wording otherwise', () => {
    const draft = createDraft(template, { overrides: { tipoModalidad: 'Reconocimiento de edificación existente' } });
    expect(entryText(draft, effects)).toMatch(/^Que la expedición del reconocimiento/);
  });
});

describe('drafts saved before the new considerandos', () => {
  it('places new blocks next to their template neighbours', () => {
    const order = ['radicacion', 'revision', 'publicidad', 'acta', 'correcciones', 'prorroga', 'viabilidad', 'pagos', 'planeacion', 'informe', 'efectos', 'obligaciones'];
    const draft = createDraft(template, { order });
    expect(draft.order.slice(0, 3)).toEqual(['radicacion', 'legal', 'revision']);
    expect(draft.order.indexOf('liquidacion-diferencia')).toBe(draft.order.indexOf('pagos') - 1);
  });

  it('keeps a removed block removed', () => {
    const draft = createDraft(template, { order: ['radicacion', 'revision'], removed: ['legal'] });
    expect(draft.order).not.toContain('legal');
  });
});

describe('autofill of the new fields', () => {
  it('suggests the holders, to be confirmed', () => {
    const item = { fun_51s: [{ name: 'ana', surname: 'ruiz', id_number: '123' }, { name: 'luis', surname: 'paz', id_number: '456' }] };
    const { titulares } = buildSources({ item, version: 1, types: [], expedition: {} });
    expect(titulares).toMatchObject({ value: 'ANA RUIZ, identificado(a) con C.C./NIT N° 123 y LUIS PAZ, identificado(a) con C.C./NIT N° 456', confirm: true });
  });

  it('leaves the days used and the third party data empty', () => {
    const sources = buildSources({ item: {}, version: 1, types: [], expedition: {} });
    ['diasUsados', 'vrTercero', 'vrProrCorr', 'cubProrCorr'].forEach((key) => expect(sources[key]?.value || '').toBe(''));
    expect(sources.titulares.value).toBe('');
  });
});

describe('signature lines', () => {
  const render = (draft, reviewer = 'Abg. TEST') => buildRecognitionDocument({
    template: { ...template, articles: [] },
    draft,
    fields: resolveFields(template, draft, {}, { nRes: '', fRes: '' }),
    people: { holders: [], professionals: [] },
    technical: { reviewer },
    resolutive: { values: {}, parts: {}, branch: '' },
    officer: { job: '', dir: '', titles: '', call: '' },
    pot: '',
  }).replace(/<[^>]+>/g, '');

  it('starts without a choice and drops unknown saved values', () => {
    expect(createDraft(template, {}).signature).toBe('');
    expect(createDraft(template, { signature: 'nope' }).signature).toBe('');
    expect(createDraft(template, { signature: 'projected' }).signature).toBe('projected');
  });

  it.each([
    ['both', true, true],
    ['projected', true, false],
    ['reviewed', false, true],
    ['', false, false],
  ])('prints the lines chosen with %j', (signature, projected, reviewed) => {
    const text = render(createDraft(template, { signature }));
    expect(text.includes('Proyectado: Abg. TEST')).toBe(projected);
    expect(text.includes('Revisado: Abg. TEST')).toBe(reviewed);
  });

  it('keeps the last article on the same page as the signature', () => {
    const html = buildRecognitionDocument({
      template: { ...template, articles: [{ parts: [{ style: 'p', text: 'Primero.' }] }, { parts: [{ style: 'p', text: 'Rige desde su fecha.' }] }] },
      draft: createDraft(template, { signature: 'both' }),
      fields: resolveFields(template, createDraft(template, {}), {}, { nRes: '', fRes: '' }),
      people: { holders: [], professionals: [] },
      technical: { reviewer: 'Abg. TEST' },
      resolutive: { values: {}, parts: {}, branch: '' },
      officer: { job: '', dir: '', titles: '', call: '' },
      pot: '',
    });
    const block = html.slice(html.lastIndexOf('<div class="rec-together">'));
    expect(block).toContain('Rige desde su fecha.');
    expect(block).toContain('Notifíquese');
    expect(block).not.toContain('Primero.');
  });

  it('prints no line when the system has no reviewer', () => {
    const text = render(createDraft(template, { signature: 'both' }), '');
    expect(text).not.toContain('Proyectado:');
    expect(text).not.toContain('Revisado:');
  });
});

describe('term to resolve', () => {
  const render = (draft) => buildRecognitionDocument({
    template: { ...template, articles: [] },
    draft,
    fields: resolveFields(template, draft, {}, { nRes: '', fRes: '' }),
    people: { holders: [], professionals: [] },
    technical: null,
    resolutive: { values: {}, parts: {}, branch: '' },
    officer: { job: '', dir: '', titles: '', call: '' },
    pot: '',
  }).replace(/<[^>]+>/g, '');
  const ordinalOf = (draft, id) => listBlocks(template, draft).find(({ block: entry }) => entry.id === id).ordinal;
  const withExtension = (saved = {}) => createDraft(template, { included: { prorroga: true }, ...saved, overrides: { dPror: '22', diasUsados: 'sesenta y dos (62)', ...saved.overrides } });

  it('is its own considerando, right before the viability concept', () => {
    const draft = createDraft(template, {});
    expect(draft.order.indexOf('termino-resolver')).toBe(draft.order.indexOf('viabilidad') - 1);
    expect(block('viabilidad').parts.map((part) => part.id)).toEqual(['viabilidad-1']);
    const text = render(draft);
    expect(text).toMatch(new RegExp(`${ordinalOf(draft, 'termino-resolver')}: Que, de conformidad con lo establecido en el artículo 2\\.2\\.6\\.1\\.2\\.3\\.1`));
    expect(text).toMatch(new RegExp(`${ordinalOf(draft, 'viabilidad')}: Que, una vez aprobado el proyecto`));
  });

  it('prints the base wording without an extension', () => {
    const text = render(createDraft(template, { overrides: { diasUsados: 'cincuenta y siete (57)' } }));
    expect(text).toContain('Que, en el presente caso, la curaduría urbana resolvió la solicitud dentro del término legalmente previsto, empleando para ello un total de cincuenta y siete (57) días hábiles');
    expect(text).not.toContain('Sin embargo, para el caso en concreto');
  });

  it('prints the extended term when the extension considerando is included', () => {
    const text = render(withExtension());
    expect(text).toContain('Sin embargo, para el caso en concreto se aplicó una prórroga de 22 días hábiles generando así un plazo de sesenta y siete (67) días hábiles para resolver la solicitud.');
    expect(text).toContain('Que en consecuencia de lo anterior la presente dependencia resolvió la solicitud dentro del término legalmente previsto, empleando para ello un total de sesenta y dos (62) días hábiles');
    expect(text).not.toContain('Que, en el presente caso, la curaduría urbana resolvió');
  });

  it('requires the extension days only in the extended wording', () => {
    const required = (draft) => sectionsFor(draft).find((section) => section.id === 'termino-resolver').required;
    expect(required(createDraft(template, {}))).not.toContain('dPror');
    expect(required(withExtension())).toEqual(expect.arrayContaining(['dPror', 'diasUsados']));
  });

  it('marks the total term as missing without extension days', () => {
    const html = buildRecognitionDocument({
      template: { ...template, articles: [] },
      draft: withExtension({ overrides: { dPror: '' } }),
      fields: resolveFields(template, withExtension({ overrides: { dPror: '' } }), {}, { nRes: '', fRes: '' }),
      people: { holders: [], professionals: [] }, technical: null, resolutive: { values: {}, parts: {}, branch: '' },
      officer: { job: '', dir: '', titles: '', call: '' }, pot: '',
    });
    expect(html.replace(/<[^>]+>/g, '')).toContain('generando así un plazo de [Días hábiles de prórroga]');
  });

  it('keeps the payments reference on the viability concept', () => {
    const draft = createDraft(template, {});
    expect(render(draft)).toContain(`en virtud de lo establecido en el considerando ${ordinalOf(draft, 'viabilidad')}`);
  });

  it('adds the new considerando before the concept in drafts saved without it', () => {
    const order = ['radicacion', 'legal', 'revision', 'publicidad', 'acta', 'correcciones', 'prorroga', 'viabilidad', 'pagos'];
    const draft = createDraft(template, { order });
    expect(draft.order.slice(draft.order.indexOf('prorroga'), draft.order.indexOf('prorroga') + 3)).toEqual(['prorroga', 'termino-resolver', 'viabilidad']);
  });

  it('writes the total term in words', () => {
    expect([21, 45, 67, 100, 116].map(numberToSpanishWords)).toEqual(['veintiuno', 'cuarenta y cinco', 'sesenta y siete', 'cien', 'ciento dieciséis']);
    expect(extendedTerm('veintidós (22)')).toBe('sesenta y siete (67)');
    expect(extendedTerm('')).toBe('');
  });
});

describe('page size', () => {
  it('prints legal size unless the person chooses letter', () => {
    expect(createDraft(template, {}).pageSize).toBe('legal');
    expect(createDraft(template, { pageSize: 'letter' }).pageSize).toBe('letter');
    expect(createDraft(template, { pageSize: 'A4' }).pageSize).toBe('legal');
    expect(recognitionMargins(60, 'letter').pageSize).toBe('letter');
    expect(recognitionMargins(60).pageSize).toBe('legal');
  });
});
