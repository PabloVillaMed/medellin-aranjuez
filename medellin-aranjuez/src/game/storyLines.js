// Historia en tres capítulos. Solo datos (sin DOM): lo usan el juego
// (src/game/story.js y src/game/storyDirector.js, con subtítulos) y el
// generador de voces (scripts/assets/voces.mjs, que produce
// public/sounds/historia/<id>.ogg con las mismas voces clonadas de la calle).
// Una línea sin su .ogg se muestra solo con el subtítulo.
//
// Santiago "Santi" Ríos vuelve a Aranjuez después de seis años trabajando por
// fuera. Su abuela, Doña Rosa, tiene una tienda frente a la 92 y debe el
// arriendo del local: cinco mil barras (cinco millones de pesos; en el juego,
// $5.000) o la sacan a fin de mes. Detrás del atraso hay algo más grande: una
// constructora, Inversiones Altavista, quiere tumbar la cuadra para hacer
// torres, y su gestor, el Mono Arcila, presiona a los dueños con cobradores
// del gota a gota, fleteros y papeles falsos. El barrio se organiza: firmas,
// la Inspección de Policía y un mural para la novena en el parque.
//
// Todos los personajes, la constructora y su gestor son inventados.

/** Personajes: nombre en el subtítulo y voz (ver VOICES en dialogueLines.js). */
export const STORY_CAST = {
  santi: { name: 'Santi', voice: 'h2' },
  rosa: { name: 'Doña Rosa', voice: 'm1' },
  oscar: { name: 'Don Óscar', voice: 'h3' },
  faber: { name: 'Don Faber', voice: 'h1' },
  gloria: { name: 'Doña Gloria', voice: 'm3' },
  marta: { name: 'Marta', voice: 'm2' },
  inspector: { name: 'Inspector Restrepo', voice: 'p1' },
  lucia: { name: 'Profe Lucía', voice: 'm2' },
};

/**
 * Estilo de la actuación (Chatterbox): exag = exageración emocional,
 * cfg = guía (más bajo = más suelto), level = nivel en dB.
 */
export const STORY_STYLE = {
  calmo: { exag: 0.45, cfg: 0.5, level: -1 },
  normal: { exag: 0.55, cfg: 0.5, level: 0 },
  emocion: { exag: 0.7, cfg: 0.4, level: 1 },
};

/** Cada línea: { id, who, text, tts?, style? } (tts: cómo se pronuncia). */
export const STORY_LINES = [
  // ---------------------------------------------------------------- capítulo 1
  // Cinemática de entrada.
  { id: 'intro-01', who: 'santi', text: 'Seis años por fuera… y el barrio sigue igualito.', style: 'calmo' },
  { id: 'intro-02', who: 'santi', text: 'La 92, las mandingas, la iglesia… hasta el olor es el mismo.', tts: 'La noventa y dos, las mandingas, la iglesia… hasta el olor es el mismo.', style: 'calmo' },
  { id: 'intro-03', who: 'rosa', text: '¡Ay, Dios mío! ¡Santiago! ¿Usted por qué no me avisó que venía, mijo?', style: 'emocion' },
  { id: 'intro-04', who: 'santi', text: 'Quería darle la sorpresa, abuela. ¿Y cómo va la tienda?' },
  { id: 'intro-05', who: 'rosa', text: 'Mal, mijo. El dueño del local quiere el arriendo atrasado: un millón de pesos, o nos saca a fin de mes.', sinVoz: true },
  { id: 'intro-06', who: 'santi', text: 'Tranquila, abuela. Yo le consigo esa plata.' },
  { id: 'intro-07', who: 'rosa', text: 'Don Óscar, el de Mandingas La 92, siempre necesita quién le haga los domicilios. Y en el barrio nunca falta un encargo.', tts: 'Don Óscar, el de Mandingas la noventa y dos, siempre necesita quién le haga los domicilios. Y en el barrio nunca falta un encargo.' },
  // El raponazo, al final de la cinemática.
  { id: 'intro-08', who: 'rosa', text: '¡Ay, no! ¡Ese muchacho de la moto se llevó la plata del día!', style: 'emocion' },
  { id: 'intro-09', who: 'santi', text: '¡Ey, parcero! ¡Devuelva eso!', style: 'emocion' },
  // Raponazo en la 92 (misión opcional del comienzo).
  { id: 'rapo-01', who: 'santi', text: 'Abuela, présteme la moto del primo. ¡Ya vuelvo!', style: 'emocion' },
  { id: 'rapo-deje', who: 'rosa', text: 'Déjelo, mijo. Esa plata se repone trabajando; un nieto no.', style: 'calmo' },
  { id: 'rapo-fin', who: 'rosa', text: '¡Qué susto, mijo! Ese muchacho no era de por acá… tenía un sticker de Inversiones Altavista en el casco.' },
  // Don Óscar, al empezar los domicilios de mandingas.
  { id: 'oscar-01', who: 'oscar', text: '¿Usted es el nieto de Doña Rosa? Hágale pues, que tengo pedidos por todo el barrio.' },
  // Cuando la plata no alcanza.
  { id: 'rosa-falta', who: 'rosa', text: 'Todavía no alcanza, mijo. Pero vamos bien, ¿oyó?', style: 'calmo' },
  // Final del capítulo.
  { id: 'final-01', who: 'rosa', text: '¡Mijo, usted sí es un berraco! Con esto pagamos el arriendo y nos sobra pa\'l mercado.', style: 'emocion' },
  { id: 'final-03', who: 'rosa', text: 'Eso sí… Don Faber, el dueño del local, anda muy raro. Dicen que unos señores le quieren comprar toda la cuadra.' },
  { id: 'final-02', who: 'santi', text: 'Esto apenas empieza, abuela. Aranjuez es mi casa.', style: 'calmo' },

  // ---------------------------------------------------------------- capítulo 2
  { id: 'faber-01', who: 'faber', text: 'Usted es el nieto de Rosa, ¿cierto? Arrímese, mijo, que la cosa está fea.' },
  { id: 'faber-02', who: 'faber', text: 'Una tal Inversiones Altavista quiere tumbar la cuadra pa\' hacer torres. El que mandan a hablar es el Mono Arcila.' },
  { id: 'faber-03', who: 'faber', text: 'Yo no quiero vender. Pero al que dice que no le mandan cobradores del gota a gota… y fleteros.' },
  { id: 'faber-04', who: 'santi', text: 'Entonces el raponazo no fue casualidad. Tranquilo, Don Faber: usted no está solo.' },
  { id: 'faber-05', who: 'faber', text: 'Empiece por Doña Gloria, la de Los Marinillos. A ella la tienen azotada.' },
  { id: 'gloria-01', who: 'gloria', text: '¡Mijo, gracias a Dios! Esos muchachos del gota a gota no me dejan ni abrir.', style: 'emocion' },
  { id: 'gloria-02', who: 'gloria', text: 'Ya respiro… Si hay que firmar algo pa\' que la cuadra siga siendo del barrio, cuente conmigo.' },
  { id: 'gloria-03', who: 'gloria', text: 'Vaya a la biblioteca de Comfama: Marta, la de la junta de acción comunal, está recogiendo firmas.' },
  { id: 'marta-01', who: 'marta', text: 'Esta es la planilla de la junta. Si juntamos firmas, la Curaduría tiene que oír al barrio antes de dar cualquier licencia.' },
  { id: 'marta-02', who: 'marta', text: '¡Cuatrocientas firmas! Con esto, Altavista no puede decir que el barrio quiere vender.', style: 'emocion' },
  { id: 'cap2-fin-01', who: 'rosa', text: 'Mijo, vino Don Faber: dice que el Mono Arcila se puso bravísimo con lo de las firmas.' },
  { id: 'cap2-fin-02', who: 'santi', text: 'Que se ponga como quiera, abuela. La 92 no se vende.', tts: 'Que se ponga como quiera, abuela. La noventa y dos no se vende.', style: 'emocion' },
  { id: 'cap2-fin-03', who: 'rosa', text: 'Ay, Santiago… cuídese, que ese señor no juega limpio.', style: 'calmo' },

  // ---------------------------------------------------------------- capítulo 3
  { id: 'insp-01', who: 'inspector', text: 'Usted es Ríos, ¿cierto? El Mono Arcila va a radicar hoy una escritura falsa del local de Don Faber.' },
  { id: 'insp-02', who: 'inspector', text: 'La lleva en una camioneta. Tráigame esa carpeta y le abro investigación a él y a Altavista.' },
  { id: 'insp-03', who: 'inspector', text: 'Con esto basta, pelado. Al Mono y a sus jefes les cayó la ley. Buen trabajo.' },
  { id: 'lucia-01', who: 'lucia', text: 'Pa\' la novena vamos a pintar un mural en el parque, como los de Pedro Nel. Me faltan las pinturas: están en el Centro Cultural de Moravia.' },
  { id: 'lucia-02', who: 'lucia', text: '¡Llegaron a tiempo! Ahora sí: la cara de Doña Rosa va a quedar en ese muro.', style: 'emocion' },
  { id: 'cap3-fin-01', who: 'rosa', text: 'Mire, mijo: la cuadra entera rezando la novena… y usted pintado en el mural.', style: 'emocion' },
  { id: 'cap3-fin-02', who: 'santi', text: 'Seis años buscando algo por fuera, abuela, y lo que buscaba estaba aquí.', style: 'calmo' },
  { id: 'cap3-fin-03', who: 'rosa', text: 'Bienvenido a la casa, Santiago. Ahora sí… ¡a cantar los villancicos!', style: 'emocion' },
];

export const STORY_LINE = Object.fromEntries(STORY_LINES.map((l) => [l.id, l]));

/** Archivo de audio de una línea de la historia. */
export const storyVoiceFile = (id) => `sounds/historia/${id}.ogg`;

/**
 * Capítulos (ver StorySystem en story.js). Pasos:
 *   mission  termina al cumplir la misión `mission` (dador en `poi`); la desbloquea
 *   money    termina al juntar `amount`
 *   talk     termina al hablar (E) en `poi`; con `pay`, si hay esa plata (y la entrega)
 * `say`: líneas que se dicen al llegar al paso; `lines`: al hablar (talk).
 * Los pasos sin `poi` no ponen marcador ni GPS: el jugador elige qué hacer.
 * `finale`: escena al terminar el capítulo (frente a la tienda de la abuela).
 */
export const CHAPTER_1 = {
  id: 'cap1',
  title: 'Capítulo 1: El regreso',
  rent: 1000000,
  steps: [
    { id: 'plata', kind: 'money', amount: 1000000, text: 'Reúne $1.000.000 para el arriendo de Doña Rosa', hint: 'Como quieras: los encargos <b class="hl">!</b> del mapa dan plata (Don Óscar, en Mandingas La 92, siempre necesita domiciliario) y descubrir lugares también.' },
    { id: 'pagar', kind: 'talk', poi: 'abuela', pay: 1000000, text: 'Lleva la plata a tu abuela en la Tienda Doña Rosa', prompt: 'darle la plata del arriendo a tu abuela ($1.000.000)' },
  ],
  finale: {
    lines: ['final-01', 'final-03', 'final-02'],
    title: '<small>Fin del capítulo 1</small>EL REGRESO<em>Aranjuez sigue siendo tu casa</em>',
  },
};

export const CHAPTER_2 = {
  id: 'cap2',
  title: 'Capítulo 2: La 92 no se vende',
  steps: [
    { id: 'faber', kind: 'talk', poi: 'billares92', text: 'Busca a Don Faber, el dueño del local, en Billares La 92', prompt: 'hablar con Don Faber', lines: ['faber-01', 'faber-02', 'faber-03', 'faber-04', 'faber-05'] },
    { id: 'gloria', kind: 'mission', mission: 'cobradores', poi: 'marinillos', text: 'Ayuda a Doña Gloria en la Panadería Los Marinillos' },
    { id: 'firmas', kind: 'mission', mission: 'firmas', poi: 'biblioteca', text: 'Recoge la planilla de firmas en la Biblioteca Pública Comfama', say: ['gloria-03'] },
    { id: 'contar', kind: 'talk', poi: 'abuela', text: 'Cuéntale a Doña Rosa cómo va la pelea por la cuadra', prompt: 'hablar con tu abuela' },
  ],
  finale: {
    lines: ['cap2-fin-01', 'cap2-fin-02', 'cap2-fin-03'],
    title: '<small>Fin del capítulo 2</small>LA 92 NO SE VENDE<em>El barrio firmó</em>',
  },
};

export const CHAPTER_3 = {
  id: 'cap3',
  title: 'Capítulo 3: Novena en el parque',
  steps: [
    { id: 'papeles', kind: 'mission', mission: 'papeles', poi: 'policia', text: 'Ve a la Inspección de Policía de Aranjuez: el inspector tiene noticias' },
    { id: 'mural', kind: 'mission', mission: 'mural', poi: 'museo', text: 'Pasa por la Casa Museo Pedro Nel Gómez: preparan algo para la novena' },
    { id: 'novena', kind: 'talk', poi: 'abuela', text: 'Recoge a Doña Rosa para ir a la novena', prompt: 'ir a la novena con tu abuela' },
  ],
  finale: {
    hour: 19.4,
    lines: ['cap3-fin-01', 'cap3-fin-02', 'cap3-fin-03'],
    title: '<small>Fin de la historia… por ahora</small>NOVENA EN EL PARQUE<em>Gracias por jugar</em>',
  },
};

/** La historia completa, en orden. */
export const CHAPTERS = [CHAPTER_1, CHAPTER_2, CHAPTER_3];

/** Líneas de las misiones al empezar y al terminar (las dice StoryDirector). */
export const MISSION_LINES = {
  raponazo: { start: ['rapo-01'], complete: ['rapo-fin'] },
  mandingas: { start: ['oscar-01'] },
  cobradores: { start: ['gloria-01'], complete: ['gloria-02'] },
  firmas: { start: ['marta-01'], complete: ['marta-02'] },
  papeles: { start: ['insp-01', 'insp-02'], complete: ['insp-03'] },
  mural: { start: ['lucia-01'], complete: ['lucia-02'] },
};
