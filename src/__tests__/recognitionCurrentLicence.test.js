import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE, getTemplate } from '@/features/expediente/expeditions/reconocimiento/templates';
import { buildSections, createDraft, listPending, resolveFields } from '@/features/expediente/expeditions/reconocimiento/state';
import { buildResolutive } from '@/features/expediente/expeditions/reconocimiento/resolutive';
import { buildRecognitionDocument } from '@/features/expediente/expeditions/reconocimiento/buildDocument';

const template = getTemplate(DEFAULT_TEMPLATE.id, DEFAULT_TEMPLATE.version);
const article8 = template.articles.find((article) => article.id === 'art8');
const LICENCE = '68001-1-26-0000';

const itemWith = (tramite) => ({
  fun_1s: [{ version: 1, tipo: 'D', tramite, m_lic: 'D' }],
  fun_2: { catastral: '010203', matricula: '300-1', direccion: 'C 1 # 2-3', barrio: 'Centro' },
  fun_52s: [],
  fun_53s: [],
  record_arc_steps: [],
});

const resolutiveFor = (tramite, { reso = {}, licence = false } = {}) => buildResolutive({
  template,
  item: itemWith(tramite),
  version: 1,
  types: ['D'],
  reso,
  legalRecord: {},
  people: { holders: [{ role: 'PROPIETARIO', name: 'TEST', document: '1' }], professionals: [{ role: 'ARQ', name: 'TEST', document: '2' }] },
  officer: { nomens: '1', city: 'Bucaramanga', web: '' },
  licence,
  considerando: null,
});

const fieldsFor = (overrides) => {
  const draft = createDraft(template, { overrides });
  return { draft, fields: resolveFields(template, draft, {}, { nRes: '', fRes: '' }) };
};

// Only article 8 is printed, with the parts decided by the system.
const renderArticle8 = (resolutive, overrides) => {
  const { draft, fields } = fieldsFor(overrides);
  return buildRecognitionDocument({
    template: { ...template, articles: [article8] },
    draft,
    fields,
    people: { holders: [], professionals: [] },
    technical: null,
    resolutive,
    officer: { job: '', dir: '', titles: '', call: '' },
    pot: '',
  });
};

describe('article 8 with a change of a current licence (1.2 C)', () => {
  it('prints the current licence paragraph instead of the term of the model', () => {
    const resolutive = resolutiveFor('C');
    expect(resolutive.parts.art8Current).toBe(true);
    expect(resolutive.parts.art8Model).toBe(false);
    expect(resolutive.parts.art8Saved).toBe(false);
    expect(resolutive.parts.art8Missing).toBe(false);
    expect(resolutive.showsTerm).toBe(false);
    expect(resolutive.showsCurrentLicence).toBe(true);
    expect(resolutive.blocking.some((text) => text.startsWith('Artículo 8'))).toBe(false);

    const html = renderArticle8(resolutive, { licVigente: LICENCE, fLicVigente: '2027-02-17' });
    expect(html).toContain(`se mantiene la vigencia de la Licencia de Construcción N° <span>${LICENCE}</span>`);
    expect(html).toContain('<b><u>HASTA EL <span>17 DE FEBRERO DE 2027</span></u></b>.');
    expect(html).not.toContain('una vigencia de');
  });

  it('keeps the extension and renewal paragraphs of a licence', () => {
    const { parts } = resolutiveFor('C', { licence: true });
    expect(parts.art8Current).toBe(true);
    expect(parts.art8Extension).toBe(true);
    expect(parts.art8Renewal).toBe(true);
  });

  it('does not print a legacy saved text of the article and says so', () => {
    const resolutive = resolutiveFor('C', { reso: { art_8: 'Texto propio de la vigencia de esta resolución, distinto al modelo.' } });
    expect(resolutive.parts.art8Saved).toBe(false);
    expect(resolutive.parts.art8Current).toBe(true);
    expect(resolutive.notices.some((text) => text.includes('modificación de licencia vigente'))).toBe(true);
  });

  it('requires the licence and its date in the resolution data', () => {
    const { draft, fields } = fieldsFor({});
    const sections = buildSections(template, draft, fields, { types: ['D'], showsTerm: false, showsCurrentLicence: true });
    expect(sections[0].required).toEqual(expect.arrayContaining(['licVigente', 'fLicVigente']));
    expect(sections[0].required).not.toContain('vigencia');
    expect(sections[0].fields).toEqual(expect.arrayContaining(['licVigente', 'fLicVigente']));
    const pending = listPending(template, sections, fields).map((entry) => entry.key);
    expect(pending).toEqual(expect.arrayContaining(['licVigente', 'fLicVigente']));
  });

  it('marks the missing licence data in the document', () => {
    const html = renderArticle8(resolutiveFor('C'), {});
    expect(html).toContain('[Licencia vigente (N°)]');
    expect(html).toContain('[Vigente hasta]');
  });

  it('never interprets the markers in a typed value', () => {
    const html = renderArticle8(resolutiveFor('C'), { licVigente: '++A** <u>B</u> __C', fLicVigente: '2027-02-17' });
    expect(html).toContain('<span>++A** &lt;u&gt;B&lt;/u&gt; __C</span>');
    expect(html.match(/<u>/g)).toHaveLength(1);
  });
});

describe('article 8 without a change of a current licence', () => {
  it('keeps the term of the model for an initial request (1.2 A)', () => {
    const resolutive = resolutiveFor('A', { licence: true });
    expect(resolutive.parts.art8Model).toBe(true);
    expect(resolutive.parts.art8Current).toBe(false);
    expect(resolutive.showsTerm).toBe(true);
    expect(resolutive.showsCurrentLicence).toBe(false);

    const html = renderArticle8(resolutive, { vigencia: 'veinticuatro (24)', licVigente: LICENCE });
    expect(html).toContain('una vigencia de <span>veinticuatro (24)</span> meses');
    expect(html).not.toContain('se mantiene la vigencia');
    expect(html).not.toContain('<u>');
  });

  it('does not ask for the current licence', () => {
    const { draft, fields } = fieldsFor({});
    const sections = buildSections(template, draft, fields, { types: ['D'], showsTerm: true });
    expect(sections[0].required).toContain('vigencia');
    expect(sections.flatMap((section) => section.required)).not.toContain('licVigente');
    expect(sections.flatMap((section) => section.required)).not.toContain('fLicVigente');
  });
});
