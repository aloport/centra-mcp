// Themes and subthemes for every question of every study, so that the
// questions are found and read together: "dieta" lands in Estilos de vida ›
// Alimentación, not among the questions that only mention food in passing.
// Rules on the question's words (title first, then wording), in order: the
// first that matches gives the subtheme.
import { fold } from "./core.js";

// A rule that does not apply when the same text also says one of `ex`.
const unless = (ex, re) => new RegExp(`^(?![\\s\\S]*(?:${ex.source}))[\\s\\S]*(?:${re.source})`);
// Several rules as one.
const any = (...res) => new RegExp(res.map((r) => `(?:${r.source})`).join("|"));

// People rated in the surveys (folded): a name is enough to file a question under leaders.
const NAMES = /juanma moreno|moreno bonilla|susana diaz|juan marin|juan espadas|macarena olona|inmaculada nieto|teresa rodriguez|jose ignacio garcia|jesus montero|manuel gavira|antonio maillo|martina velarde|felipe sicilia|esperanza gomez|alejandro hernandez|francisco serrano|juan antonio delgado|elias bendodo|juan bravo|carmen crespo|rogelio velasco|jesus (ramon )?aguirre|javier imbroda|marifran carazo|patricia del pozo|rocio blanco|rocio ruiz|pedro sanchez|alberto nunez feijoo|feijoo|santiago abascal|abascal|yolanda diaz|jose luis rodriguez zapatero|zapatero|nadia calvino|carlos cuerpo/;
// Topics that win over "the Junta / the Government" when a question names both.
const TOPIC = /sanidad|sanitari|listas? de espera|educacion|educativ|colegio|incendio|terremoto|\bdana\b|emergencia|catastrofe|migrant|inmigra|vivienda|alquiler|pisos turisticos|canal ?sur|donana|renovable|energia|gasolina|\bluz\b|precio|supermercado|gaza|defensa|trump|arancel|instituciones|confianza|4 de diciembre|medio ?ambiente|sequia|\bagua\b|\baire\b|covid|coronavirus|pandemia|financiacion|condonaci|\bdeuda\b|autonomi|reivindicativa|volver al (estado|gobierno central)|trata a andalucia|comunidades autonomas|fondos al estado/;
// Both rules at once.
const both = (a, b) => new RegExp(`^(?=[\\s\\S]*(?:${a.source}))[\\s\\S]*(?:${b.source})`);
// Ratings, knowledge and preference of politicians.
const LEADER = any(/\blider|\bministr[oa]s?\b|exministr|presidente del gobierno central|preferencia .*president|president[ae]( de la junta)? lo haria|(le gustaria|querria|preferiria) .*president[ae]|valoracion de (la decision del )?(presidente|ministr|los ministros)|decision del presidente del gobierno|conocimiento de (los )?(lideres|ministros)|si los conoce|consejer[oa]s y consejeras que forman|puntuelos de 1 a 10|actuacion politica de|^(valoracion|conoce|conocimiento)( de)? ?(?!(de|del|la|el|los|las|lo|su|sus|que|como|si|un|una|este|esta|estos|estas|nuevo|media)\b)[a-z.ª]+ [a-z]+( [a-z]+){0,3}\s*$/, new RegExp(`^\\[?\\s*(${NAMES.source})|(valoracion|conoce|conocimiento|confianza en)( de| a)? (${NAMES.source})`));
const LEADER_NOT = /gestion|lider fuerte|region lider|izquierda|derecha|dictadura/;
const NATIONAL = /\bministr|exministr|presidente del gobierno|presidenta del gobierno|gobierno de espana|lider del principal partido|lideres nacionales|pedro sanchez|feijoo|abascal|yolanda diaz|zapatero|nadia calvino|carlos cuerpo|pablo casado|albert rivera|pablo iglesias|arrimadas|conocimiento de (los )?lideres/;
const COVID = /covid|coronavirus|pandemia|confina|estado de alarma|crisis sanitaria|contagio|mascarilla|vacuna|test pcr|nueva normalidad/;

export const THEMES_Q = [
  { id: "politica", title: "Política y elecciones", subs: [
    // CHANGED: only intention, recall, turnout and the probability of voting; the rest of the electoral questions go to "campana".
    ["voto", "Intención y recuerdo de voto", unless(/situacion politica|rumbo de|televoto|eurovision/, /intencion (directa )?de voto|recuerdo de voto|voto ?\+ ?simpatia|participacion (electoral|declarada|\+)|a que partido (o coalicion )?(politico )?(votaria|votara|voto|has votado|votaste)|partido (politico )?(o coalicion )?(votaria|votara|voto usted|votaste|has votado)|(votaria|votara) (usted )?(a|al|por) |que partido votaria|otro partido votaria|por cual votaria|probabilidad (de )?(que usted )?(vote|votar|ir a votar|vaya a votar|fuera a votar|acud)|probabilidad voto|con que probabilidad (votaria|acudira)|votaste en|si manana se celebrasen elecciones|si manana fueran las elecciones|describe mejor su situacion|hubiese votado|^¿?(ha votado|voto usted)|coaliciones politicas a las que puede votar/)],
    // NEW: campaign, debates, polls, how and when the vote was decided, reasons to vote or abstain, results.
    ["campana", "Campaña, decisión y resultados", unless(/simpatia|cercan|\blider|situacion politica|rumbo de|televoto|eurovision|edad de voto|un deber|vacuna|capacitad|puesto de trabajo|inteligencia artificial|informacion politica|sistema electoral/, /campana|\bdebates?\b|encuestas (que|publicad)|semana electoral|mitin|candidat|\belecci|\belectoral|que ganara\b|llamadas o mensajes|^que (el pp|el psoe|vox|sumar|se repita el gobierno)|sentimiento le producen cada una de estas frases|\bvot(ar|os?|antes?|aron|ado|ara)\b|urnas|abstuv|abstencion|indecis/)],
    // CHANGED: no bare "partido politico" ("[Juanma Moreno] ¿De qué partido político es?" is a leader question).
    ["partidos", "Partidos y simpatía", unless(/bandera|\blider/, /partido (mas cercano|con el que|por el que siente)|simpatia|cercan(o|a|ia) a sus (propias )?ideas|partido que mejor|que partido (politico )?(cree|podria|puede|defiende)|etiqueta de .?verde|(emocion|emociones|sentimiento)\w* .*partidos politicos|partidos politicos.*(emocion|sentimiento)/)],
    // CHANGED: split in two (Andalusian / national); \bministr (was matching "administración" and "suministros"); names; no bare "conoce a" / "conocimiento de".
    ["lideres", "Líderes andaluces", unless(any(LEADER_NOT, NATIONAL), LEADER)],
    // NEW: national leaders and ministers (CIS ratings, the national leaders in Andalusian campaigns).
    ["lideres_es", "Líderes nacionales y ministros", unless(LEADER_NOT, both(NATIONAL, LEADER))],
    // CHANGED: topics (health, schools, fires, housing, migrants...) go to their subtheme; government programmes and budgets stay here.
    ["gobierno", "Gestión de los gobiernos", any(unless(/imagen de andalucia/, /medidas del gobierno\.|presupuestos (de la junta|del gobierno)|nuevos presupuestos|alternancia politica|han mejorado, empeorado o siguen igual|(ambitos|aspectos) ha mejorado (mas )?andalucia|andalucia ha mejorado o empeorado en los siguientes|desde hace cuatro anos|(mejor|peor|igual) que hace (4|cuatro) anos|relanzar la economia|trabas administrativas|gobiernos anteriores|desarrollo economico en su localidad/), unless(any(TOPIC, /ingresos disponen|miembros del hogar|inquilin/), /gestion (de la junta|del gobierno|de juanma|de moreno|de pedro sanchez|que (esta|ha) (realizando|realizado))|gestion realizada|gobierno (andaluz|de la junta|de espana|central|de coalicion|del pp)|junta de andalucia|medidas (de la junta|aprobadas|que ha tomado)|consejeri|\bimpuestos?\b(?! recientemente)|irpf|indult|desgravacion/))],
    // NEW: Andalusia and the State: regional financing, the autonomy, how Andalusia is treated and weighs in Spain.
    ["autonomia", "Andalucía en España: autonomía y financiación", unless(/contagio|estado de alarma/, /financiacion (autonomica|de (andalucia|las comunidades))|condonaci|condonar|perdone la deuda|deuda (a|de) (las )?(comunidades|ccaa)|redistribucion de la deuda|\bautonomi(a|as)\b|estado (de las autonomias|autonomico)|^han contribuido|gobierno central trata|trata a andalucia|se la trata|peso (en (las decisiones|espana)|y protagonismo)|mas o menos peso|igualarnos al resto|se vive (mejor|peor)|relaciones entre andalucia y espana|mas reivindicativa|tener mas competencias|volver al (estado|gobierno central)|controle mas los impuestos|mas fondos al estado|desigualdades interregionales|sacado todo el provecho|pensando en andalucia, .{0,12}preferiria|autodeterminacion/)],
    // NEW: the city studies (situation of the city and the neighbourhood, its problems, the town hall).
    ["ciudades", "Ciudades y ayuntamientos", unless(/se informa|medios? de comunicacion|instituciones|confianza|\bvot|\belecci|^fuera |identificad/, /ciudad de (almeria|cadiz|cordoba|granada|huelva|jaen|malaga|sevilla)|situacion (actual )?de (almeria|cadiz|cordoba|granada|huelva|jaen|malaga|sevilla)|\bbarrio\b|zona de residencia|equipo de gobierno|\bayuntamiento\b|alcald|problema que tiene ?(almeria|cadiz|cordoba|granada|huelva|jaen|malaga|sevilla)|reto de la ciudad/)],
    // CHANGED: \bcorona\b and \brey\b (were matching "coronavirus" and "rey" inside words), justice narrowed, populist items, Franco.
    ["instituciones", "Instituciones y democracia", unless(/internacional|asociaciones que fomenten|prioridad nacional|estadounidense|minnesota/, /democraci|serie de instituciones|instituciones|parlamento|monarquia|\brey\b|\bla corona\b|casa real|constitucion|tribunal|poder judicial|jueces|aplica(r|cion de) las leyes|dictadura|\bfranco\b|amnistia|lider fuerte|romper las reglas|no les importa la gente|favorecer a los ricos|opinion de (mas )?expertos|edad de voto|un derecho .*un deber|regimenes politicos|politica bien gestionada|^ha contribuido/)],
    // NEW: interest in politics, protest, petitions, boycotts, demonstrations.
    ["participacion", "Interés y participación política", unless(/manifestacion popular|8 de marzo|futbol|papa leon/, /interesa la politica|interes (por|en) la politica|politica le interesa|actualidad politica|ni lo harias nunca|manifesta|protestas?\b|huelga|estallido social|(sentimiento|emocion)\w*.*inspira.*politica|participacion (politica|ciudadana)|firmar una peticion|reivindicaciones de (los|las) agricultores|agricultores|ganaderos|sector agricola/)],
    // CHANGED: the Andalusian flag, the reasons for a vote and radicalisation are not ideology.
    ["ideologia", "Ideología", unless(/bandera|afinidad|radicaliz|trump|marruecos/, /ideolog|izquierda|derecha|autoubicacion|progresista|conservador|como se define usted en politica/)],
    // CHANGED: radicalisation; the fragment "¿Y para el futuro de Andalucía?" (8 waves).
    ["situacion_politica", "Situación política", /situacion politica|rumbo de la situacion|clima politico|crispa|polarizacion|radicaliz|^¿?y para el futuro de andalucia/],
  ] },
  { id: "economia", title: "Economía", subs: [
    // CHANGED: crisis comparisons and household economy; the pandemic and family-breakup batteries go elsewhere.
    ["situacion", "Situación económica", unless(/covid|coronavirus|pandemia|ruptura|satisfecho|satisfaccion con|trump/, /situacion economica|economia (andaluza|espanola|personal|de su hogar|familiar|domestica)|marcha de la economia|crisis (economica|de 2008|que sufrimos)|preparada que en 2008|invertir en andalucia/)],
    // CHANGED: telework, job search, public employment; AI and the pandemic go elsewhere; "empleo del tiempo libre" is not employment.
    ["empleo", "Empleo y paro", unless(/inteligencia artificial|\bia\b|futbol|covid|coronavirus|confinamiento|tiempo libre|siguientes situaciones (se encuentra|te encuentras)/, /\bparo\b|desemple|\bempleos?\b|trabajo (temporal|estable)|perd(er|ido) (el|su) (trabajo|empleo)|condiciones laborales|salario|sueldo|teletrabaj|trabaj\w* desde casa|presencialidad|lugar de trabajo|encontrar (un )?(puesto de )?trabajo|cambiaria de trabajo|aceptarias un trabajo|satisfaccion respecto a su trabajo|horario laboral|jornada laboral|contratacion|empleados? publicos|empleo publico|promocion y carrera|condiciones son mejores, iguales o peores en la administracion|oposiciones|candidatos\/as mas capacitados|seleccion de los\/as empleados/)],
    // CHANGED: drought, housing and the CIS fuel/war items go to their subtheme.
    ["precios", "Precios y coste de la vida", unless(/sequia|vivienda|okupa|pandemia|covid|coronavirus|sanidad/, /precio|inflacion|coste de la vida|cesta de la compra|subida de|factura|suministros|\biva\b|primera necesidad|supermercados?|productos basicos|han subido (mas|menos)/)],
    // CHANGED: personal income bands are respondent data; defence spending, COVID classroom costs and family batteries go elsewhere.
    ["hogar", "Ingresos y economía del hogar", unless(/defensa|ejercito|covid19 en las aulas|crisis del covid|colegio|nivel de ingresos|ingresos netos|aporta mas ingresos|relacion con los hijos|personas mayores deberian|desigualdad|condonaci|deuda (a|de) (las )?(comunidades|ccaa)|redistribucion de la deuda|saldremos los andaluces|asumir riesgos|sanitari|crisis sanitaria|mi banco|^-mas |cuantos ingresos disponen/, /ingresos|llega a fin de mes|ahorr|\bgastos?\b|deuda|economia familiar|\brenta\b|prestar dinero|fuentes de ingresos|reducir o renunciar por motivos economicos/)],
  ] },
  { id: "vivienda", title: "Vivienda", subs: [
    // CHANGED: the tenure and type of the respondent's home are respondent data; small-village items go to rural.
    ["vivienda", "Vivienda y alquiler", unless(/pueblo pequeno|parejas que deciden no convivir|pareja o conyuge|eclipse|tipo de vivienda reside|situacion respecto a su vivienda|^alquilara |han subido (mas|menos)/, /vivienda|alquiler|hipoteca|okupa|ocupacion ilegal|piso turistico|pisos turisticos|desahucio|propiedad privada|inquilin/)],
  ] },
  { id: "problemas", title: "Problemas", subs: [
    // CHANGED: no bare "problemas (de|que)"; worries batteries and the "retos" questions.
    ["principal", "Principales problemas", unless(/partido|ciudad|almeria|cadiz|cordoba|granada|huelva|jaen|malaga|sevilla|paises menos desarrollados/, /principal problema|problema (principal|que mas|mas importante)|segundo problema|tercer problema|(principales|mayores) problemas|de los siguientes problemas|preocupado por las siguientes cuestiones|estas (dos|tres) preocupaciones|retos para los|objetivos de andalucia/)],
  ] },
  { id: "servicios", title: "Servicios públicos", subs: [
    // NEW: the pandemic (2020-2022 modules): lockdown, vaccines, its effects on work, family and plans.
    ["covid", "Pandemia de COVID-19", unless(/no pensando en|sanidad publica/, COVID)],
    // CHANGED: COVID terms moved to "covid".
    ["sanidad", "Sanidad", unless(/higienico/, /sanidad|sanitari|salud publica|hospital|atencion primaria|\bmedicos?\b|lista de espera|atencion medica|cita (previa )?(con el|medica)/)],
    // CHANGED: school-reopening battery, nurseries, studies of the young.
    ["educacion", "Educación", unless(/gitan|estudios de mas alto nivel|^fuera el|conciliar|abuelos|persona entrevistada|en tu casa, en tu familia|actividades con hijos/, /educacion|educativ|colegio|escuela|universidad|vuelta al cole|profesor|alumn|guarderia|escolar|estudiando|tus estudios|volver a estudiar|terminaste tus estudios|curso anterior|aspectos que le voy a leer, digame si considera que esta mejor que antes/)],
    // CHANGED: \bdependencia\b (was matching "independencia"), "mayores" only as elderly, conciliar.
    ["social", "Servicios sociales y cuidados", unless(/redes sociales|insatisfech/, /servicios sociales|\bdependencia\b|\bcuidad\w*|\bcuidados?\b|concilia|pension|(personas|gente) mayores|mayores de 65|tercera edad|residencias? de mayores|ayuda(s)? (que|a personas|procedente)|valerse por si|siguientes ayudas|y esa persona es o era|he (prestado|recibido) ayuda|he animado|he recibido animos/)],
    // CHANGED: \bdana\b (was matching "ciudadanas"); natural disasters, emergency kit, supplies for 72 hours.
    ["emergencias", "Emergencias y catástrofes", unless(/redes sociales/, /emergencia|catastrofe|incendio|inundacion|\bdana\b|terremoto|proteccion civil|desastres? natural|72 horas|manual de supervivencia|desastre ocurrido/)],
  ] },
  { id: "vida", title: "Estilos de vida", subs: [
    // CHANGED: the cooking item of the housework battery goes to family.
    ["alimentacion", "Alimentación", unless(/tareas domesticas|preparar la comida|sequia/, /aliment|dieta|vegetarian|vegan|comida|\bcarne\b|cocina|receta|complemento.*vitamin|alergia|intolerancia|gluten|lactosa/)],
    // CHANGED: football and health habits (sleep, self-rated health, vaping); family and youth batteries go elsewhere.
    ["deporte", "Deporte y salud", unless(/relacion con los hijos|actividades con hijos|en tu casa|casa de tus padres|abuelos|tipo de jugador|plataforma de juego|videojuego/, /deport|ejercicio|pasear|\bandar\b|gimnasio|salud fisica|tabaco|\bfuma|alcohol|drogas|sustancias|futbol|hinchas|gradas|aficionad|jugador(es|as)?\b|estado de salud|horas suele dormir|vapeador|bebidas energeticas/)],
    // CHANGED: \bocio\b (was matching "emoción", "Rocío", "conoció", "promoción", "sociodemográfico"); pets and hobbies.
    ["ocio", "Ocio, cultura y vacaciones", unless(/gitan|eclipse|cambio de horario|cambio horario|horario de (verano|invierno)|marruecos|trabajar desde casa|en tu casa, en tu familia|regalos navidenos|identificara|frontera|ceuta/, /vacacion|viaj|turism|\bocio\b|tiempo libre|verano|playa|aficion|navidad|nochebuena|mascota|consumidor habitual de cultura|^¿?y que consume habitualmente/)],
    // CHANGED: \bropa\b and \btienda\b (were matching "Europa" and "atienda"); banks; housework items go to family.
    ["consumo", "Consumo y hábitos", unless(/tareas domesticas|como toman las decisiones|ni lo harias nunca|desigualdad|agua que usted consume|sustancias|en la zona donde vives|estafa|fraude|medio ?ambiente|sostenibilidad|\bluz\b|cultura|^¿?y que consume habitualmente/, /compra|consum|habitos|\bropa\b|\btiendas?\b|comercio|\bbanc(o|os|a|aria|arias)\b|sucursal|cajero|servicio de caja|gestiones bancarias/)],
  ] },
  { id: "sociedad", title: "Sociedad y valores", subs: [
    // CHANGED: "extranjero" (abroad) and the answers "Ceuta" are not immigration; "prioridad nacional".
    ["inmigracion", "Inmigración y emigración", unless(/en el extranjero le preguntaran|comunidad autonoma nacio|nacio su (padre|madre)/, /inmigra|emigr|migrante|migracion|extranjer(os|as|a)\b|refugiad|\bceuta\b|pateras|frontera|prioridad nacional|vivir fuera de andalucia|viven fuera de andalucia|ido a vivir fuera|que lo hayan hecho|(ha vivido|vivio) fuera/)],
    // CHANGED (renamed): sexual and ethnic diversity, racism, the Roma people, the social-distance battery.
    ["diversidad", "Diversidad y discriminación", unless(/de la persona entrevistada|se identificara/, /homosexual|lgtb|lgbt|\bgay|lesbiana|transexual|orientacion sexual|matrimonio igualitario|mismo sexo|discrimina|racis|xenofob|gitan|origen etnico|etnic|\braza\b|minorias|^(fuera|alquilara|viviera|tuviera) /)],
    // CHANGED: inequality between rich and poor countries is international; gender roles.
    ["igualdad", "Igualdad y género", unless(/clubs|paises (pobres|ricos|menos desarrollados)|aplicacion de las leyes|futbol/, /igualdad|machis|feminis|violencia de genero|violencia machista|8 de marzo|mujeres|brecha|imagen de un padre|se identificara mas/)],
    // CHANGED: before religion and well-being so that batteries of the family survey stay together; sexuality; grandparents.
    ["familia", "Familia y pareja", unless(/estudios de mas alto nivel|siguientes situaciones se encuentra (tu pareja )?actualmente|comunidad autonoma nacio|nacio su (padre|madre)|satisfecho\/a con cada uno|grado de satisfaccion con cada uno|_sel$|optimis|pesimis/, /realidad familiar|familia (numerosa|monoparental)|vida familiar|\bhij[oa]s?(\b|_|\/)|pareja|matrimonio|divorcio|emancipa|natalidad|tareas domesticas|cuidado de los hijos|relacion(es)? sexual|sexual(es)? (completas|incompletas)|penetracion|anticoncept|abuel|herencia|ruptura|conyug|dej(aste|ar) de vivir con tus padres|casa de tus padres|en tu casa, en tu familia|papel .*la familia|influencia de la tecnologia|tiempo (duro|lleva|llevan)( de)? (su )?relacion|padre como la madre|piensa en su familia|ninos .*(guarderia|abuelos)|ayudas familiares|labores domesticas|como toman las decisiones|toma de decisiones|embarazo|convivencia dentro del hogar/)],
    // CHANGED: the Pope; the ethnic battery and family items go elsewhere.
    ["religion", "Religión", /religio|catolic|iglesia|creyente|\bateo|agnostic|\bmisa\b|oficios religiosos|cofradia|semana santa|papa (francisco|leon)|espiritualidad/],
    // CHANGED: youth survey items (generation, emancipation plans, videogames).
    ["jovenes", "Jóvenes", /\bjoven|jovenes|juventud|adolescent|videojuego|plataforma de juego|tipo de jugador|genero de juego|tu generacion|dentro de 5 anos|_(gd|sel)$/],
    // CHANGED: loneliness scale and support network; satisfaction batteries; quality of life.
    ["bienestar", "Bienestar y expectativas", unless(/^cambios esperados|felicidad de la pareja|sacrificar su bienestar/, /optimis|pesimis|felicidad|feliz|satisfaccion con (su|la) vida|satisfecho\/a con cada uno|grado de satisfaccion con cada uno|bienestar|soledad|\bsolo\/a\b|se siente (usted )?solo|falta compania|acompanad|futuro de (los|sus)|alguien (con quien|a quien) (hablar|recurrir)|se preocupan sinceramente|personas en las que puedo confiar|sensacion de vacio|me siento|sentirse triste|deprimid|calidad de vida, siendo|modo de vida actual|problema de tipo personal|valoracion prospectiva|cosas que mas le importan|que le cuidara|que le prestara|hablar en caso de tener un problema/)],
    // NEW: personality, trust in others, risk and life values.
    ["valores", "Valores y personalidad", /me considero una persona|soy una persona|hay que ser sincero|suelo ser impulsivo|me irrito|me cuesta (realizar|mantener|adaptarme)|ideas fijas|asumir riesgos|riesgos cuando debe tomar decisiones|confiar en la gente|se puede confiar|da mas resultado en la vida|cualidades .*ninos|que es mas importante\?$/],
    // CHANGED (renamed): no "convivencia" (the family-life battery of the youth survey) and no "violencia" (gender violence, racist aggression). Nearly empty: no crime questions in the data.
    ["seguridad", "Seguridad ciudadana", /seguridad ciudadana|delincuen|inseguridad|\brobos?\b|delitos?\b|criminal/],
  ] },
  { id: "identidad", title: "Identidad andaluza", subs: [
    // CHANGED: no bare "se siente" (loneliness, pride and satisfaction items); the 0-10 Andalusian/Spanish scale.
    ["pertenencia", "Sentimiento de pertenencia", unless(/orgullo|bandera|himno|escudo|acento/, /sentimiento (de pertenencia|de andaluz|andaluz)|se siente( usted)?( muy| mas)? (andaluz|espanol|identificad)|sentirnos identificad|andaluz y espanol|tan andaluz|mas andaluz|(nada|muy) (andaluz|espanol)|identidad|de donde es|vivir (ahora )?en otra localidad|cuando deje de trabajar/)],
    // CHANGED: the whole "Dígame cuánto se identifica con…" battery (flags, anthems, coat of arms, accent, Europe), 4 December.
    ["simbolos", "Símbolos", /simbolo|bandera|himno|escudo|blas infante|28 de febrero|dia de andalucia|4 de diciembre|conmemoracion|cuanto se identifica con/],
    // CHANGED: how Andalusians are described and talked about; pride questions (were in "pertenencia" through "se siente").
    ["imagen", "Orgullo e imagen de Andalucía", /orgullo|imagen de andalucia|acento|cliche|estereotip|andaluces (son|somos|en general)|a los andaluces|resto de espana|hable mal de|habla mal de|critica a andalucia|forma de expresarnos|sociedad andaluza|caracteristicas de andaluces|definiria a los andaluces|andalucia (ya no se conforma|no se hace respetar|esta mejor preparada|no tiene un rumbo)/],
    // CHANGED: \btradicion... (was matching "partidos tradicionales"); no bare "cultura" for the Roma battery.
    ["cultura", "Cultura y tradiciones", unless(/partidos tradicionales|gitan|huerto solar|planta eolica|mensajeria/, /fiesta|feria|carnaval|tradiciones|flamenco|romeria|cultura|regalos navidenos|reyes magos/)],
  ] },
  { id: "ambiente", title: "Medio ambiente y energía", subs: [
    // CHANGED: no bare "clima" (school climate item, follow-ups with the answer "Clima").
    ["clima", "Cambio climático", /cambio climatico|calentamiento|ola de calor|emergencia climatica|crisis climatica/],
    // CHANGED: \bagua\b; rain.
    ["agua", "Agua y sequía", /sequia|\bagua\b|embalse|regad|lluvias/],
    // CHANGED: before "entorno"; \bluz\b (was matching "andaluz"); solar plants, wind farms, cars.
    ["energia", "Energía", /energia|electric|\bluz\b|gasolina|combustible|renovable|placas solares|planta(s)? solar|huerto solar|fotovoltaic|eolic|apagon|\bcoche|diesel/],
    ["entorno", "Medio ambiente y entorno", /medio ?ambient|reciclaj|residuo|contaminacion|espacios naturales|rural|pueblo pequeno|arboles|vegetacion|donana|ecologis|sostenibilidad|calidad del aire/],
  ] },
  { id: "medios", title: "Medios y tecnología", subs: [
    // CHANGED: before "informacion", so that the "¿le parece bien que se use la IA para…?" battery stays together.
    ["ia", "Inteligencia artificial", /inteligencia artificial|\bia\b|chatgpt/],
    // CHANGED: Canal Sur, the "sigue la información política a través de…" battery, debates and the media's topics.
    ["informacion", "Medios de información", unless(/^-mas /, /medio(s)? de (comunicacion|informacion)|television|\bradio\b|prensa|periodic|informativ|se informa|noticias|canal ?sur|informacion politica|programa\/s le gusta ver/)],
    // CHANGED: messaging apps.
    ["redes", "Redes sociales", /redes sociales|red social|whatsapp|facebook|instagram|tiktok|twitter|youtube|telegram|mensajeria/],
    // CHANGED: fraud, personal data, the "¿para qué usa el móvil?" battery.
    ["internet", "Internet y tecnología", /internet|\bmovil|telefono|digital|ordenador|tecnolog|online|estafa|fraude|ciberseguridad|datos personales|uso de los datos|enlace|correo electronico/],
  ] },
  { id: "actualidad", title: "Actualidad e internacional", subs: [
    // CHANGED: "conflicto" only for wars; Trump, defence, Morocco, cooperation, Venezuela.
    ["internacional", "Internacional y conflictos", unless(/vtc|taxi|_gd/, /ucrania|rusia|guerra|conflicto (en|entre|armado)|oriente (proximo|medio)|israel|palestin|gaza|\biran\b|estados unidos|ee\.? ?uu|eeuu|trump|venezuela|groenlandia|europa|union europea|\botan\b|defensa|ejercito|marruecos|paz (mundial|internacional)|estadounidense|minnesota|conflicto llegue|cooperar internacionalmente|cooperacion internacional|paises (pobres|ricos|menos desarrollados|mas pobres)|otros paises|amenaza nuclear|armas nucleares|next generation/)],
    // CHANGED: named current events (eclipse, Eurovision, time change, taxi vs VTC).
    ["actualidad", "Otros temas de actualidad", /actualidad|acontecimiento|eclipse|eurovision|televoto|cambio (de )?horario|horario de (verano|invierno)|\bvtc\b|taxi|uber|cabify/],
  ] },
  { id: "datos", title: "Datos de las personas entrevistadas", subs: [
    // CHANGED: age groups, sex asked as a question, education level, birthplace, ethnic group.
    ["persona", "Edad, sexo y estudios", /^(sexo|edad|nivel de estudios|estudios|rango de edad)\b|cumpleanos|escolarizacion|estado civil|nacionalidad|lugar de nacimiento|pais de nacimiento|sexo de la persona|edad de la persona|cual es su sexo|grupos de edad|cuantos anos tienes|estudios de mas alto nivel|nacio (usted|su (padre|madre))|donde nacio|pais ha nacido|naci(o|eron) su (padre|madre)|grupo etnico/],
    // CHANGED: \bocupacion\b (was matching "preocupación") and no bare "sector"/"trabaja".
    ["trabajo", "Trabajo y ocupación", /situacion laboral|situacion profesional|\bocupacion\b|actividad (economica|de la empresa)|siguientes situaciones (se encuentra|te encuentras)( usted| tu pareja)? actualmente|en que sector trabaja|^¿?usted es\b|poblacion activa|modalidad laboral|trabaja\/trabajo|empleado\/a publico/],
    ["lugar", "Dónde vive", /^(provincia|municipio|habitat|comunidad autonoma)\b|tamano (de )?(municipio|habitat)|empadronad|provincia, de andalucia|donde vives habitualmente|zona donde esta su residencia/],
    // CHANGED: how many live at home, subjective class, tenure and type of home.
    ["hogar_datos", "Hogar", /miembros del hogar|personas (en|que viven|viven en)|cuantas personas|\bconviven?\b|tipo de hogar|clase social|clase subjetiva|identificacion subjetiva de clase|tipo de vivienda reside|situacion respecto a su vivienda|nivel de ingresos|ingresos netos|aporta mas ingresos|cuantos ingresos disponen/],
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
export const isTechnical = (e) => {
  const t = fold(e.title || "").trim();
  return /^(numero de registro|registro|coeficiente|ponderacion|peso|codigo postal|cuestionario|numero de cuestionario|entrevistador|id centra|resultado encuesta|tipo_?encuesta|buenos dias)\b|^coef_/.test(t)
    || /^(otros?|otras?|otro partido|no sabe|no contesta|ninguno|ninguna|no esta seguro\/a o no recuerda)( original)?\.?$/.test(t)
    || /^item por el que se comenzo|su codigo postal|grado de sinceridad de la persona entrevistada|(abandonar|acabar) la entrevista|incomod[oa] por el tema de la entrevista|terceras personas en el transcurso|preguntas de caracter sociodemografico|soy un(a)? entrevistador|ficheros? de telefonos|finalizar la entrevista|en el transcurso de la entrevista/.test(t)
    || /^id\b/.test(t);
};

// The theme and subtheme of a question (kept on the entry once found).
export function classify(e) {
  if (e._tax) return e._tax;
  const title = fold(e.title || "");
  const rest = fold(`${e.wording || ""} ${e.answers || ""}`);
  let hit = null;
  // Classification variables first (sex, age, province...), by their title.
  if (e.classification) {
    const sd = byId.get("datos").subs.find(([, , re]) => re.test(title));
    hit = { theme: "datos", sub: sd ? sd[0] : "persona" };
  }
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

// Items of one battery (same study, same variable stem) take the subtheme most
// of them have: a battery whose items carry no stem is not split.
export function harmonizeBatteries(questions) {
  const stem = (v) => (String(v).includes("_") ? String(v).replace(/_[^_]*$/, "") : null);
  const groups = new Map();
  for (const e of questions) {
    const t = classify(e);
    if (t.theme === "datos" || (e.variables || []).length !== 1) continue;
    const s = stem(e.variables[0]);
    if (!s) continue;
    const k = `${e.source}|${s}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const votes = new Map();
    for (const e of list) if (e._tax.theme !== "otros") { const k = `${e._tax.theme}|${e._tax.sub}`; votes.set(k, (votes.get(k) || 0) + 1); }
    const best = [...votes].sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] * 2 <= list.length) continue;
    const [theme, sub] = best[0].split("|");
    for (const e of list) e._tax = { theme, sub, title: themeTitle(theme), subTitle: subTitle(theme, sub) };
  }
}
