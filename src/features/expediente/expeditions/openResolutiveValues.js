import { infoCud } from '../../../shared/config/jsons/vars';
import { getJSONFull } from '../../../shared/config/customClasses/typeParse';
import { richTextToPlainText } from '../../../shared/utils/richTextBlockNote';
import { propertyAddress, propertyRegistration, propertyCadastral } from '@/shared/utils/propertyFields';

const GLOBAL_ID = import.meta.env.VITE_GLOBAL_ID;

const loadStep = (currentItem, id, record = 'arc') => {
  const steps = (record === 'arc' ? currentItem.record_arc_steps : currentItem.record_eng_steps) || [];
  return steps.find((step) => step.id_public == id) || [];
};

const getStepValues = (currentItem, id, type, record = 'arc') => {
  const step = loadStep(currentItem, id, record);
  if (!step.id) return [];
  return String(step[type] ? step[type] : []).split(';');
};

const engineeringDescription = (currentItem) => {
  const review = currentItem.record_eng?.record_eng_reviews?.[0];
  return review ? review.desc : '';
};

const propertyValues = (currentItem) => {
  const property = currentItem.fun_2;
  if (!property) return { item_211: '', item_22: '', item_23: '', item_232: '', item_261: '' };
  return {
    item_211: propertyAddress(property),
    item_22: propertyRegistration(property),
    item_23: propertyCadastral(property),
    item_232: property.catastral2 || '',
    item_261: property.barrio ?? '',
  };
};

/**
 * Values of the resolutive part of the `open` model: the saved value or the system default.
 * Only the record is read, never the inputs on screen. With an empty `reso` it returns the defaults.
 *
 * art_8p_dv is shown as "Paragrafo 1" and art_8p1_dv as "Paragrafo 2", but each box is saved
 * under the other key. See resolveArticle8Paragraphs in reconocimiento/resolutive.js.
 */
export function getOpenResolutiveValues({ reso, currentItem, currentVersionR, recordArc }) {
  const duty_2_dv = reso.duty_2 || 'Cuando se trate de licencias de urbanización, ejecutar las obras de urbanización, con sujeción a los proyectos técnicos aprobados y entregar y dotar las áreas públicas objeto de cesión gratuita con destino a vías locales, equipamientos colectivos y espacio público, de acuerdo con las especificaciones que la autoridad competente expida.'
  const duty_6_dv = reso.duty_6 || 'Someter el proyecto a supervisión técnica independiente en los términos que señala el Título I del Reglamento Colombiano de Construcción Sismo Resistente (NSR) 10.'
  const duty_9_dv = reso.duty_9 || 'Obtener, previa la ocupación y/o transferencia de las nuevas edificaciones que requieren supervisión técnica independiente, el Certificado Técnico de Ocupación emitido por parte del Supervisor Técnico Independiente siguiendo lo previsto en el Título 1 del Reglamento Colombiano de Construcción Sismo Resistente NSR-10 (…).';
  const duty_10_dv = reso.duty_10 || 'Remitir, para el caso de proyectos que requieren supervisión técnica independiente, copia de las actas de la supervisión técnica independiente que se expidan durante el desarrollo de la obra, así como el certificado técnico de ocupación, a las autoridades competentes para ejercer el control urbano en el municipio o distrito quienes remitirán copia a la entidad encargada de conservar el expediente del proyecto, y serán de público conocimiento. En los casos de patrimonios autónomos en los que el fideicomiso ostente la titularidad del predio y/o de la licencia de construcción, se deberá prever en el correspondiente contrato fiduciario quien es el responsable de esta obligación.'
  const duty_17_dv = reso.duty_17 || 'Solicitar en los términos establecidos en el artículo 2.2.6.1.4.7 del presente decreto la diligencia de inspección para la entrega material de las áreas de cesión.'
  const duty_18_dv = reso.duty_18 || ''
  const duty_19_dv = reso.duty_19 || ''
  const duty_20_dv = reso.duty_20 || ''

  const added_pot_artis = {
      0: 'Plan de Ordenamiento Territorial. Articulos...',
      'cb1': 'Plan de Ordenamiento Territorial. Subtitulo 4° Normas para la ejecución de obras de construcción. Debe dar cumplimiento a los artículos 365° a 378°; por efecto de economía se relacionan sólo los temas que le son impuestos al titular de la actuación urbanística por parte del municipio, los cuales se pueden consultar directamente por el titular: Artículo 365° Amarre geodésico; Artículo 367° Operación de equipos y herramientas de construcción, demolición y reparaciones de vías; Artículo 369° Demoliciones; Artículo 370° Cerramiento temporal del predio durante la ejecución de obras de construcción; Artículo 371° Señalización temporal de la obra; Artículo 372° Señalización temporal de vías; Artículo 373° Movimientos de tierras y excavaciones; Artículo 374° Acopio de materiales; Artículo 375° Protección y mallas; Artículo 376° Ocupación temporal de la vía y estacionamientos de vehículos al frente de las obras; Artículo 377° Transporte de materiales y Artículos 378° Servicios sanitarios en las obras.'
  }
  const duty_21_dv = reso.duty_21 || `Acuerdo ${infoCud.pot}. ${added_pot_artis[GLOBAL_ID] ?? added_pot_artis[0]}`.replace(/[\n\r]+ */g, ' ')

  const arcS33Values = getStepValues(currentItem, 's33', 'value');
  const art_4_1_dv = richTextToPlainText(arcS33Values[0] || '');
  const art_4_2_dv = [richTextToPlainText(arcS33Values[1]), engineeringDescription(currentItem)].filter(Boolean).join('\n');
  const art_4_p_dv = reso.art_4_p ?? '';

  //  GET DATA FROM ARCS AND ENGS DOCUMENTS GIVEN
  const BP_CHECK_ARRAY = getStepValues(currentItem, 'blue_prints', 'check');
  const BP_VALUE_ARRAY = getStepValues(currentItem, 'blue_prints', 'value');
  const LIST = [
      { name: 'Arquitectónicos', v: 0, c: 0 },
      { name: 'Georreferenciado', v: 1, c: 1 },
      { name: 'de Reloteo', v: 2, c: 2 },
      { name: 'de Parcelación', v: 3, c: 3 },
      { name: 'de Seguridad Humana', v: 4, c: 4 },
      { name: 'de Subdivisión', v: 5, c: 5 },
      { name: 'Topográficos', v: 6, c: 6 },
      { name: 'Urbanístico General', v: 7, c: 7 },
      { name: 'Urbanísticos', v: 8, c: 8 },
      { name: 'de Movimiento de tierras', v: 10, c: 9 },
  ];

  const eng_name = getStepValues(currentItem, 's430o', 'value', 'eng');
  const ENG_CHECK_ARRAY = getStepValues(currentItem, 's430', 'check', 'eng');
  const LIST_2 = [
      { title: 'Memorias elementos estructurales', page: true, index: 0, },
      { title: 'Memorias elementos NO estructurales', page: true, index: 1, },
      { title: 'Planos estructurales', index: 2, },
      { title: 'Planos NO estructurales', Page: true, index: 8, },
      { title: 'Plano Geotécnico', page: true, index: 3, },
      { title: 'Estudio Geotécnico', page: true, index: 9, },
      { title: 'Memorias segunda revisor', index: 4, },
      { title: 'Peritaje', index: 5, },
      { title: 'Movimiento de tierras', index: 6, },
      { title: eng_name[0], otrher: true, page: true, index: 7, },
  ]

  const ARC_DOCS = LIST.filter(l => {
      if (BP_CHECK_ARRAY[l.c] == 1) return true
      return false
  }).map(l => {
      let prev = "plano ";
      if (BP_VALUE_ARRAY[l.v] > 1) prev = 'planos '
      return prev + l.name
  }).join(', ');

  const ENG_DOCS = LIST_2.filter(l => {
      if (ENG_CHECK_ARRAY[l.index] == 1) return true
      return false
  }).map(l => {
      return l.title
  }).join(', ');

  const art_5_1_dv = reso.art_5 || ARC_DOCS + ' ' + ENG_DOCS;

  const art_7_dv = reso.art_7 || 'Notificar personalmente a la Subsecretaría de Planeación Municipal en virtud del contenido de este acto mediante el cual esta entidad se hizo parte de los actos de reconocimiento.'
  const art_8_dv = reso.art_8 || `Conceder, con fundamento en el artículo 2.2.6.1.4.1 y 2.2.6.4.2.5 del decreto 1077 de 2015, una vigencia de XXXX (XX) meses para ejecutar las obras autorizadas en la licencia de construcción en las precitada(s) modalidad(es), que acompaña(n) el reconocimiento. Contado a partir de la fecha en que quede en firme el presente acto administrativo.  Esta fecha quedará consignada de forma expresa en el acto administrativo que certifique la ejecutoria.`;
  const art_8p_dv = reso.art_8p || 'Parágrafo 1. La ejecución de las obras autorizadas en la licencia de construcción otorgada junto al acto de reconocimiento, correspondientes a la demolición parcial y modificación que permitan el cumplimiento del art 471 del POT, es de obligatorio cumplimiento, pues el reconocimiento sólo se declara junto a esta licencia, en el entendido que cumplirá con la precitada norma.'
  const art_8p1_dv = reso.art_8p1 || 'Parágrafo 2. Cuando la licencia pierda su vigencia por vencimiento del plazo o de sus prórrogas, el interesado deberá solicitar una nueva licencia, ante la misma autoridad que la expidió, ajustándose a las normas urbanísticas vigentes al momento de la nueva solicitud. Sin embargo, el interesado podrá solicitar, por una sola vez, la revalidación de la licencia vencida, siempre y cuando no haya transcurrido un término mayor a dos (2) meses desde el vencimiento de la licencia que se pretende revalidad, que el constructor o el urbanizador presente el cuadro de áreas en el que se identifique lo ejecutado durante la licencia vencida asi como lo que se ejecutará durante la revalidación y manifieste bajo la gravedad del juramento que el inmueble se encuentra en cualquiera de las situaciones contempladas en el articulo 2.2.6.1.2.4.3. del decreto 1077 de 2015.'

  const art_9_dv = reso.art_9 || 'A juicio del curador, ordénese la publicación de la parte resolutiva de la licencia en un periódico de amplia circulación en el municipio.';

  const step34 = (currentItem.record_arc_steps || []).find((step) => step.id_public == 's34' && step.version == currentVersionR) || loadStep(currentItem, 's34');
  const propertyArea = getJSONFull(step34.json) || {};
  const propertyAreaText = propertyArea.m2 ? propertyArea.m2 + ' m2' : '';
  const replacePropertyAreaPlaceholder = (text) => propertyAreaText ? text.replace(/XXX\s*m2/g, propertyAreaText) : text;

  let tb_text = () => {
      let text = `# |  Número predial | Matricula inmobiliaria | Dirección | Barrio | Área predio\n`;
      let f2 = propertyValues(currentItem);
      let law_liberties = recordArc?.record_law_11_liberties

      let isLiberty = law_liberties && law_liberties.length > 0 ? true : false;
      let max_rows = 0;
      let max = f2.item_23.split('/').length;

      if (isLiberty) {
          text = `# |  Número predial | Matricula inmobiliaria | Dirección | Área predio\n`;
          law_liberties.map((item, i) => {
              text += `${i + 1} | ${item.predial_2 || item.predial} | ${item.id_public} | ${item.address} |  ${item.boundary.split(',')[0]} m2\n`;
          })
      }
      else {
          if (max > max_rows) max_rows = max;
          max = f2.item_232.split('/').length;
          if (max > max_rows) max_rows = max;
          max = f2.item_22.split('/').length;
          if (max > max_rows) max_rows = max;
          max = f2.item_211.split('/').length;
          if (max > max_rows) max_rows = max;
          for (let i = 0; i < max; i++) {
              let cat = f2.item_23.split('/')[i] || '';
              let cat2 = f2.item_232.split('/')[i] || '';
              let mat = f2.item_22.split('/')[i] || '';
              let dir = f2.item_211.split('/')[i] || '';

              text += `${i + 1} | ${cat || cat2} | ${mat} | ${dir} | ${f2.item_261} | ${propertyAreaText}\n`;
          }
      }

      return text;
  }
  const art_1_cb_tb = reso.art_1_cb_tb ?? false;
  const art_1_txt_tb = replacePropertyAreaPlaceholder(reso.art_1_txt_tb || tb_text());
  const art_1_cb = reso.art_1_cb ? reso.art_1_cb.split(',') : [1];
  const art_1_txt = reso.art_1_txt ? reso.art_1_txt : `Parágrafo. El área del predio fue tomada del cálculo de los linderos consignados en el certificado de libertad y tradición y/o títulos de propiedad; los trámites concernientes a la inscripción, aclaración y/o corrección de área y linderos del predio con fines registrales, deberá adelantarlos ante el Área Metropolitana de Bucaramanga (gestor catastral), mediante los procedimientos establecidos en la resolución conjunta IGAC No. 1101 SNR No. 11344 del 31 de Diciembre de 2020. Por lo anterior, se sugiere antes de radicar cualquier otra actuación, realizar la inscripción del área conforme a lo antes indicado, para asegurar un trámite notarial y registral exitoso.`;
  const septimo_cb = reso.septimo_cb ? reso.septimo_cb.split(',') : [1, 1, 1];
  const duty_cb = reso.duty_cb ? reso.duty_cb.split(',') : [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  const arts_cb = reso.arts_cb ? reso.arts_cb.split(',') : [1, 1, 1, 1, 1];

  return {
    duty_2_dv, duty_6_dv, duty_9_dv, duty_10_dv, duty_17_dv, duty_18_dv, duty_19_dv, duty_20_dv, duty_21_dv,
    art_4_1_dv, art_4_2_dv, art_4_p_dv, art_5_1_dv, art_7_dv, art_8_dv, art_8p_dv, art_8p1_dv, art_9_dv,
    art_1_cb_tb, art_1_txt_tb, art_1_cb, art_1_txt, septimo_cb, duty_cb, arts_cb,
  };
}
