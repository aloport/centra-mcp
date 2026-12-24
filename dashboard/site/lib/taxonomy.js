// Themes and subthemes for every question of every study, so that the
// questions are found and read together: "dieta" lands in Estilos de vida ›
// Alimentación, not among the questions that only mention food in passing.
// Rules on the question's words (title first, then wording), in order: the
// first that matches gives the subtheme.
import { fold } from "./core.js";

export const THEMES_Q = [
  { id: "politica", title: "Política y elecciones", subs: [
    ["voto", "Voto e intención de voto", /intencion de voto|votaria|recuerdo de voto|voto en las|voto en el|a que partido|partido votaria|participacion electoral|abstencion|probabilidad de (votar|ir a votar)|decidio (votar|su voto)|elecciones|\bvot(ar|o|ante|antes|aria)\b|urnas|campana electoral/],
    ["partidos", "Partidos y simpatía", /partido (mas cercano|con el que|por el que siente)|simpatia|cercania|partido que mejor|que partido (cree|podria)|partido politico/],
    ["lideres", "Líderes y su valoración", /lider|valoracion de .*(presidente|ministr)|conoce a|conocimiento de|confianza en (el presidente|pedro sanchez|feijoo)|preferencia .*presidente|presidente del gobierno|ministr|(valoracion|conoc\w*|conoce) (de )?(a )?(juanma|moreno|susana|maillo|marin|teresa rodriguez|serrano|espadas|montero|gavira|sanchez|feijoo|abascal|yolanda|casado|rivera|iglesias|arrimadas|garcia)|presidenta lo haria/],
    ["gobierno", "Gestión de los gobiernos", /gestion (de la junta|del gobierno|de juanma|de moreno)|gobierno (andaluz|de la junta|de espana|central|de coalicion)|junta de andalucia|ayuntamiento|alcald|presupuestos|medidas del gobierno|medidas de la junta|consejeri|impuesto|irpf/],
    ["instituciones", "Instituciones y democracia", /democraci|confianza en (las )?institucion|instituciones|parlamento|monarquia|rey |corona|constitucion|tribunal|justicia|funcionamiento de|financiacion autonomica|estado de las autonomias|autonomia/],
    ["ideologia", "Ideología", /ideolog|izquierda|derecha|autoubicacion|progresista|conservador/],
    ["situacion_politica", "Situación política", /situacion politica|rumbo de|clima politico|crispacion|polarizacion/],
  ] },
  { id: "economia", title: "Economía", subs: [
    ["situacion", "Situación económica", /situacion economica|economia (andaluza|espanola|personal|de su hogar|familiar)|marcha de la economia/],
    ["empleo", "Empleo y paro", /paro|desemple|empleo|trabajo (temporal|estable)|perder (el|su) trabajo|condiciones laborales|salario|sueldo|teletrabajo/],
    ["precios", "Precios y coste de la vida", /precio|inflacion|coste de la vida|cesta de la compra|subida de|factura/],
    ["hogar", "Ingresos y economía del hogar", /ingresos|llega a fin de mes|ahorr|gasto|deuda|economia familiar|renta/],
  ] },
  { id: "vivienda", title: "Vivienda", subs: [
    ["vivienda", "Vivienda y alquiler", /vivienda|alquiler|hipoteca|okupa|ocupacion ilegal|piso turistico|acceso a la vivienda|desahucio/],
  ] },
  { id: "problemas", title: "Problemas", subs: [
    ["principal", "Principales problemas", /principal problema|problema (principal|que mas|mas importante)|segundo problema|tercer problema|problemas (de|que)/],
  ] },
  { id: "servicios", title: "Servicios públicos", subs: [
    ["sanidad", "Sanidad", /sanidad|sanitari|salud publica|hospital|atencion primaria|medico|lista de espera|vacuna|covid|coronavirus|pandemia/],
    ["educacion", "Educación", /educacion|educativ|colegio|escuela|universidad|vuelta al cole|profesor|alumn/],
    ["social", "Servicios sociales y cuidados", /servicios sociales|dependencia|cuidado|conciliacion|pension|mayores/],
    ["emergencias", "Emergencias y catástrofes", /emergencia|catastrofe|incendio|inundacion|dana|terremoto|proteccion civil/],
  ] },
  { id: "vida", title: "Estilos de vida", subs: [
    ["alimentacion", "Alimentación", /aliment|dieta|vegetarian|vegan|comida|carne|cocina|receta|complemento.*vitamin|alergia|intolerancia|gluten|lactosa/],
    ["deporte", "Deporte y salud", /deport|ejercicio|pasear|andar|gimnasio|salud fisica|tabaco|fuma|alcohol/],
    ["ocio", "Ocio y vacaciones", /vacacion|viaj|turism|ocio|tiempo libre|verano|playa|vuelta de vacaciones/],
    ["consumo", "Consumo y hábitos", /compra|consum|habitos|ropa|tienda|comercio/],
  ] },
  { id: "sociedad", title: "Sociedad y valores", subs: [
    ["inmigracion", "Inmigración y emigración", /inmigra|emigr|migrante|extranjer|refugiad|ceuta|pateras/],
    ["bienestar", "Bienestar y expectativas", /optimis|pesimis|felicidad|feliz|satisfaccion con (su|la) vida|bienestar|soledad|se siente (usted )?solo|acompanad|futuro de (los|sus)|confianza en (la gente|los demas)/],
    ["igualdad", "Igualdad y género", /igualdad|machis|feminis|violencia de genero|8 de marzo|mujeres|brecha/],
    ["religion", "Religión", /religio|catolic|iglesia|creyente|ateo|agnostic|misa|oficios religiosos|cofradia|semana santa/],
    ["familia", "Familia y pareja", /realidad familiar|familia (numerosa|monoparental)|vida familiar|hijos|pareja|matrimonio|divorcio|emancipacion|natalidad|tareas domesticas|cuidado de los hijos/],
    ["jovenes", "Jóvenes", /joven|jovenes|juventud|adolescent|videojuego/],
    ["diversidad", "Diversidad sexual", /homosexual|lgtb|lgbt|gay|lesbiana|transexual|orientacion sexual/],
    ["seguridad", "Seguridad y convivencia", /seguridad ciudadana|delincuencia|inseguridad|convivencia|violencia|drogas/],
  ] },
  { id: "identidad", title: "Identidad andaluza", subs: [
    ["pertenencia", "Sentimiento de pertenencia", /se siente|sentimiento|andaluz y espanol|tan andaluz|mas andaluz|identidad/],
    ["simbolos", "Símbolos", /simbolo|bandera|himno|escudo|blas infante|28 de febrero|dia de andalucia/],
    ["imagen", "Orgullo e imagen de Andalucía", /orgullo|imagen de andalucia|acento|cliche|estereotip|andaluces (son|somos)|resto de espana/],
    ["cultura", "Cultura y tradiciones", /fiesta|feria|carnaval|tradicion|flamenco|romeria|cultura/],
  ] },
  { id: "ambiente", title: "Medio ambiente y energía", subs: [
    ["clima", "Cambio climático", /cambio climatico|clima|calentamiento|calor|ola de calor/],
    ["agua", "Agua y sequía", /sequia|agua|embalse|regad/],
    ["entorno", "Medio ambiente y entorno", /medio ?ambient|reciclaj|residuo|contaminacion|espacios naturales|rural|arboles|vegetacion/],
    ["energia", "Energía", /energia|electric|luz|gasolina|combustible|renovable|placas solares/],
  ] },
  { id: "medios", title: "Medios y tecnología", subs: [
    ["informacion", "Medios de información", /medio(s)? de (comunicacion|informacion)|television|radio|prensa|periodic|informativ|se informa|noticias/],
    ["redes", "Redes sociales", /redes sociales|red social|whatsapp|facebook|instagram|tiktok|twitter|x \(|youtube|telegram/],
    ["ia", "Inteligencia artificial", /inteligencia artificial|\bia\b|chatgpt/],
    ["internet", "Internet y tecnología", /internet|movil|telefono|digital|ordenador|tecnolog|online/],
  ] },
  { id: "actualidad", title: "Actualidad e internacional", subs: [
    ["internacional", "Internacional y conflictos", /ucrania|rusia|guerra|conflicto|oriente proximo|israel|palestin|gaza|estados unidos|trump|europa|union europea|otan/],
    ["actualidad", "Otros temas de actualidad", /actualidad|reciente|noticia|acontecimiento/],
  ] },
  { id: "datos", title: "Datos de las personas entrevistadas", subs: [
    ["persona", "Edad, sexo y estudios", /^(sexo|edad|nivel de estudios|estudios)\b|cumpleanos|escolarizacion|estado civil|nacionalidad|lugar de nacimiento|pais de nacimiento|sexo de la persona|edad de la persona/],
    ["trabajo", "Trabajo y ocupación", /situacion laboral|situacion profesional|ocupacion|sector|actividad (economica|de la empresa)|trabaja/],
    ["lugar", "Dónde vive", /^(provincia|municipio|habitat|comunidad autonoma)\b|tamano (de )?(municipio|habitat)|empadronad/],
    ["hogar_datos", "Hogar", /miembros del hogar|personas (en|que viven)|convive|tipo de hogar|clase social/],
  ] },
];

const OTHER = { theme: "otros", title: "Otras preguntas", sub: "otras", subTitle: "Otras preguntas" };
const byId = new Map(THEMES_Q.map((t) => [t.id, t]));
export const themeTitle = (id) => (byId.get(id) || { title: OTHER.title }).title;
export const subTitle = (themeId, subId) => {
  const t = byId.get(themeId);
  const s = t && t.subs.find(([k]) => k === subId);
  return s ? s[1] : OTHER.subTitle;
};

// Fieldwork records, not questions: left out of the lists and the search.
// Also a lone residual option ("Otros", "Otro partido", "No sabe") without its question.
export const isTechnical = (e) => /^(numero de registro|registro|coeficiente|ponderacion|peso|codigo postal|cuestionario|numero de cuestionario|entrevistador)\b/.test(fold(e.title || ""))
  || /^(otros?|otras?|otro partido|no sabe|no contesta|ninguno|ninguna)( original)?\.?$/.test(fold(e.title || "").trim());

// The theme and subtheme of a question (kept on the entry once found).
export function classify(e) {
  if (e._tax) return e._tax;
  const title = fold(e.title || "");
  const rest = fold(`${e.wording || ""} ${e.answers || ""}`);
  let hit = null;
  // Classification variables first (sex, age, province...), by their title.
  if (e.classification) hit = { theme: "datos", sub: "persona" };
  for (const pass of [title, rest]) {
    if (hit) break;
    for (const t of THEMES_Q) {
      const s = t.subs.find(([, , re]) => re.test(pass));
      if (s) { hit = { theme: t.id, sub: s[0] }; break; }
    }
  }
  e._tax = hit ? { ...hit, title: themeTitle(hit.theme), subTitle: subTitle(hit.theme, hit.sub) } : OTHER;
  return e._tax;
}
