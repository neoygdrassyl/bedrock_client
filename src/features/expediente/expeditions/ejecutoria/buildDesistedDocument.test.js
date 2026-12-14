import { describe, expect, it } from 'vitest';
import { buildDesistedDocument, legalPot, missingValues, shortResolutionNumber } from './buildDesistedDocument';

const officer = {
  job: 'CURADOR URBANO UNO DE BUCARAMANGA (P)',
  dir: 'LUIS CARLOS PARRA SALAZAR',
  titles: 'ARQ.',
  call: 'Nombramiento Decreto municipal 0114 de 3 de junio de 2026\nDiligencia de posesión N° 0119 de 9 de junio de 2026',
  city: 'Bucaramanga',
  signature_job: 'Curador Urbano Uno de Bucaramanga (P)',
};
const ACT = 'RECONOCIMIENTO DE LA EXISTENCIA DE UNA EDIFICACION JUNTO CON LICENCIA DE CONSTRUCCION EN LA MODALIDAD DE DEMOLICION PARCIAL';

const input = (overrides = {}) => ({
  officer,
  act: ACT,
  filingId: '68001-1-25-0236',
  resolution: { number: '68001-1-26-0103', date: '2026-04-13' },
  property: { predial: '68001-01-04-0314 0010-000', matricula: '300-165826', direccion: 'CARRERA 28 N° 86A-49', barrio: 'SAN MARTIN' },
  holders: [{ name: 'COSME GARCIA RUEDA', document: '91.246.227' }, { name: 'INES GARCIA RUEDA', document: '63.350.430' }],
  dates: { executoryOn: '2026-05-11', issuedOn: '2026-05-12' },
  pot: '11/2014',
  agreement: { number: '028', year: '2003', name: 'POT' },
  reviewer: 'ABG. ANDREA JULIANA RODRIGUEZ RIVERA',
  signature: 'both',
  authenticity: 'Original',
  ...overrides,
});

const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<\/(p|td)>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('buildDesistedDocument', () => {
  const html = buildDesistedDocument(input());
  const body = text(html.replace(/<custom-header>[\s\S]*<\/custom-header>/, ''));
  const header = text(/<custom-header>[\s\S]*<\/custom-header>/.exec(html)[0]);

  it('prints the resolution, executory and issue dates where the Word has them', () => {
    expect(body).toContain('mediante la RESOLUCIÓN 0103 DEL 13 DE ABRIL DE 2026, la solicitud de');
    expect(body).toContain('al haber concluido los términos de ley y agotarse los recursos el día 11 de mayo de 2026.');
    expect(body).toContain('Notifíquese y cúmplase. Expedida en Bucaramanga, el 12 de mayo de 2026.');
    expect(header).toContain('RESOLUCIÓN 0103 DEL 13 DE ABRIL DE 2026');
    expect(header).toContain('13/04/2026');
    expect(header).toContain('12-05-2026');
    expect(header).toContain('EJECUTORIADA');
    expect(header).toContain('ORIGINAL');
  });

  it('prints the request, the property and the holders', () => {
    expect(body).toContain(`DESISTIDA la solicitud ${ACT} ID 68001-1-25-0236, para el inmueble identificado con el número predial 68001-01-04-0314 0010-000, matrícula inmobiliaria 300-165826 y nomenclatura CARRERA 28 N° 86A-49 barrio SAN MARTIN del municipio de Bucaramanga.`);
    expect(body).toContain('Solicitada por COSME GARCIA RUEDA identificado con 91.246.227, INES GARCIA RUEDA identificado con 63.350.430. Actuando en calidad de propietarios del inmueble');
    expect(body).toContain('el Acuerdo Municipal 028 de 2003 mediante el cual se adoptó el POT del municipio de Bucaramanga.');
    expect(header).toContain('POT Acuerdo 011/2014');
  });

  it('prints the officer block and the chosen signature lines', () => {
    expect(body).toContain('CURADOR URBANO UNO DE BUCARAMANGA (P) ARQ. LUIS CARLOS PARRA SALAZAR');
    expect(body).toContain('Diligencia de posesión N° 0119 de 9 de junio de 2026');
    expect(body).toContain('Proyectado: ABG. ANDREA JULIANA RODRIGUEZ RIVERA');
    expect(body).toContain('Revisado: ABG. ANDREA JULIANA RODRIGUEZ RIVERA');
    const projectedOnly = text(buildDesistedDocument(input({ signature: 'projected' })));
    expect(projectedOnly).toContain('Proyectado:');
    expect(projectedOnly).not.toContain('Revisado:');
    expect(text(buildDesistedDocument(input({ reviewer: '' })))).not.toContain('Proyectado:');
  });

  it('uses the singular for one holder and leaves out an empty barrio', () => {
    const single = text(buildDesistedDocument(input({ holders: [{ name: 'COSME GARCIA RUEDA', document: '' }], property: { ...input().property, barrio: '' } })));
    expect(single).toContain('en calidad de propietario del inmueble');
    expect(single).toContain('nomenclatura CARRERA 28 N° 86A-49 del municipio');
  });

  it('escapes every value', () => {
    const unsafe = buildDesistedDocument(input({
      act: '<img src=x onerror=alert(1)>',
      holders: [{ name: '<script>x</script>', document: '"1"' }],
      property: { predial: 'a&b', matricula: '<b>', direccion: "O'Neil", barrio: '<i>' },
      reviewer: '<svg>',
    }));
    expect(unsafe).not.toMatch(/<img|<script|<svg|<b>(?!.*<\/b>)|<i>/);
    expect(unsafe).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(unsafe).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(unsafe).toContain('a&amp;b');
    expect(unsafe).toContain('O&#39;Neil');
  });

  it('marks values the system does not have', () => {
    const incomplete = input({ resolution: { number: '0103', date: '' }, property: { predial: '', matricula: '', direccion: '', barrio: '' }, holders: [] });
    expect(buildDesistedDocument(incomplete)).toContain('[Fecha de la resolución]');
    expect(missingValues(incomplete)).toEqual(['Fecha de la resolución', 'Número predial', 'Matrícula inmobiliaria', 'Dirección', 'Titulares']);
    expect(missingValues(input())).toEqual([]);
  });
});

describe('helpers', () => {
  it('shortens the resolution number like the resolution format', () => {
    expect(shortResolutionNumber('68001-1-26-0103')).toBe('0103');
    expect(shortResolutionNumber('103')).toBe('103');
  });

  it('reads the POT agreement from the backend or from the header', () => {
    expect(legalPot({ n: '028', yy: 2003, pot: 'POT' }, '11/2014')).toEqual({ number: '028', year: '2003', name: 'POT' });
    expect(legalPot(null, '11/2014')).toEqual({ number: '011', year: '2014', name: 'POT' });
    expect(legalPot(null, '')).toBeNull();
  });
});
