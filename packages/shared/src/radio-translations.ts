import type { Language } from './language.ts';
import {
  attentionCornerSegment,
  BRAKE_MARKS,
  type BRAKE_WORDS,
  brakePhrase,
  cornerSegment,
  detailedBrakeUtterance,
  fromCornerSegment,
  gearSegment,
  LESSON_LINES,
  lapNumberSegment,
  MAX_RECORDED_LAP_NUMBER,
  MAX_SPOKEN_NUMBER,
  numberSegment,
  positionSegment,
  RACE_BEST_FINAL_LAP,
  RACE_BEST_LAP_NOW,
  RACE_BEST_LAP_PREFIX,
  RACE_SECTOR_GAINS,
  RADIO_CATALOG,
  type RadioEntry,
  type RadioUtterance,
  tenthsAmount,
  toCornerSegment,
  utteranceKeys,
} from './radio/phrases.ts';

type Translation = readonly [english: string, spanish: string];

const fixed: Record<string, Translation> = {
  preview: [
    'Radio check. Brake hard at two hundred. Third gear at turn four. Two tenths faster.',
    'Prueba de radio. Frena fuerte a doscientos. Tercera marcha en la curva cuatro. Mejoraste dos décimas.',
  ],
  'Rádio pronto.': ['Radio ready.', 'Radio lista.'],
  'Faz uma volta válida pra eu ter uma referência.': [
    'Give me a clean lap so I have a reference.',
    'Dame una vuelta válida para tener una referencia.',
  ],
  'Essa fica de referência. Vamos comparar na próxima.': [
    "That's our baseline. We'll compare on the next pass.",
    'Esta queda como referencia. Comparamos en la próxima pasada.',
  ],
  'Box nesta volta.': ['Box this lap.', 'Entra en boxes esta vuelta.'],
  'Box na próxima volta.': ['Box next lap.', 'Entra en boxes en la próxima vuelta.'],
  'Pneus perto do limite em cerca de quatro voltas. Prepare a parada.': [
    'Tyres near the limit in about four laps. Prepare to pit.',
    'Neumáticos cerca del límite en unas cuatro vueltas. Prepara la parada.',
  ],
  'Pneus no limite em até duas voltas. Sugiro box.': [
    'Tyres at the limit within two laps. Consider boxing.',
    'Neumáticos al límite en dos vueltas o menos. Sugiero entrar en boxes.',
  ],
  'Seu ritmo caiu. Concentração.': [
    'Your pace has dropped. Stay focused.',
    'Tu ritmo ha bajado. Concéntrate.',
  ],
  'Seu ritmo melhorou. Boa.': [
    'Your pace has improved. Good work.',
    'Tu ritmo ha mejorado. Bien hecho.',
  ],
  'Boa, o ritmo voltou.': ['Nice, the pace is back.', 'Bien, recuperaste el ritmo.'],
  'Ritmo estável. Mantém.': ['Pace is steady. Keep it up.', 'Ritmo constante. Mantenlo.'],
  'Tô no rádio. Boa corrida.': [
    'I’m on the radio. Have a good race.',
    'Estoy en la radio. Buena carrera.',
  ],
  'Última volta.': ['Final lap.', 'Última vuelta.'],
  'Bandeirada.': ['Chequered flag.', 'Bandera a cuadros.'],
  [RACE_SECTOR_GAINS[0]]: ['In sector one, you gained', 'En el primer sector ganaste'],
  [RACE_SECTOR_GAINS[1]]: ['In sector two, you gained', 'En el segundo sector ganaste'],
  [RACE_SECTOR_GAINS[2]]: ['In the final sector, you gained', 'En el último sector ganaste'],
  [RACE_BEST_FINAL_LAP]: ['Your best lap was the last one.', 'Tu mejor vuelta fue la última.'],
  [RACE_BEST_LAP_NOW]: [
    'That was your best lap of the race.',
    'Esa fue tu mejor vuelta de la carrera.',
  ],
  [RACE_BEST_LAP_PREFIX]: [
    'Your best lap of the race was lap',
    'Tu mejor vuelta de la carrera fue la vuelta',
  ],
  'Boa corrida.': ['Good race.', 'Buena carrera.'],
  'Boa recuperação no fim.': ['Nice recovery at the end.', 'Buena remontada al final.'],
  'Foco. Dá pra recuperar essa posição.': [
    'Stay focused. We can get that place back.',
    'Concéntrate. Podemos recuperar esa posición.',
  ],
  'a gente tá perdendo tempo ali.': ['we’re losing time there.', 'estamos perdiendo tiempo ahí.'],
  'mais calma na próxima passagem.': [
    'take it easy on the next pass.',
    'tómatela con más calma en la próxima pasada.',
  ],
  'Solta o freio.': ['Release the brake.', 'Suelta el freno.'],
  'Vai soltando o freio.': ['Ease off the brake.', 'Ve soltando el freno.'],
  'Deixa rolar.': ['Let it roll.', 'Deja rodar el coche.'],
  'Volta no acelerador.': ['Back on the throttle.', 'Vuelve a acelerar.'],
  'Acelera, suave.': ['Ease onto the throttle.', 'Acelera con suavidad.'],
  'Freia.': ['Brake now.', 'Frena ya.'],
  'Pneus frios. Aqueça progressivamente.': [
    'Cold tyres. Warm them up gradually.',
    'Neumáticos fríos. Caliéntalos poco a poco.',
  ],
  'Pneus na faixa.': ['Tyres in range.', 'Temperatura de neumáticos en rango.'],
  'Pneus quentes.': ['Tyres are hot.', 'Neumáticos calientes.'],
  'Limite estimado dos pneus em até duas voltas.': [
    'Estimated tyre limit within two laps.',
    'Límite estimado de los neumáticos en dos vueltas o menos.',
  ],
  'Pneus no limite estimado.': [
    'Tyres at the estimated wear limit.',
    'Neumáticos en el límite estimado de desgaste.',
  ],
  'Nesse ritmo, falta combustível para terminar. Economize nesta volta.': [
    'At this pace, we’re short on fuel. Save fuel this lap.',
    'A este ritmo no alcanza el combustible. Ahorra en esta vuelta.',
  ],
  'Alivia o acelerador.': ['Lift off the throttle.', 'Levanta el pie del acelerador.'],
  'Boa volta.': ['Good lap.', 'Buena vuelta.'],
  'Mesmo tempo.': ['Same time.', 'Mismo tiempo.'],
  'Combustível para cinco voltas.': ['Five laps of fuel left.', 'Combustible para cinco vueltas.'],
  'Combustível para duas voltas.': ['Two laps of fuel left.', 'Combustible para dos vueltas.'],
  'Combustível para uma volta.': ['One lap of fuel left.', 'Combustible para una vuelta.'],
  'Combustível para menos de uma volta.': [
    'Less than a lap of fuel left.',
    'Combustible para menos de una vuelta.',
  ],
  'Você melhorou': ['You gained time', 'Ganaste tiempo'],
  'você melhorou.': ['you gained time.', 'ganaste tiempo.'],
  'você segurou o freio.': [
    'you held the brake too long.',
    'mantuviste el freno demasiado tiempo.',
  ],
  'você freou cedo.': ['you braked early.', 'frenaste pronto.'],
  'você demorou a acelerar.': ['you got on the throttle late.', 'tardaste en acelerar.'],
  'você ficou sem pedal.': [
    'you coasted for too long.',
    'pasaste demasiado tiempo sin pisar los pedales.',
  ],
  'Na próxima, comece a soltar quando virar.': [
    'Next time, start releasing the brake as you turn in.',
    'La próxima vez, empieza a soltar el freno al girar.',
  ],
  'Na próxima, freie mais tarde.': ['Next time, brake later.', 'La próxima vez, frena más tarde.'],
  'Na próxima, acelere mais cedo.': [
    'Next time, get on the throttle earlier.',
    'La próxima vez, acelera antes.',
  ],
  'Na próxima, emende freio e acelerador.': [
    'Next time, shorten the gap between brake and throttle.',
    'La próxima vez, acorta la transición del freno al acelerador.',
  ],
  'foque na soltura do freio.': ['focus on brake release.', 'céntrate en soltar el freno.'],
  'foque no ponto de freada.': ['focus on your braking point.', 'céntrate en el punto de frenada.'],
  'foque na retomada do acelerador.': [
    'focus on getting back on the throttle.',
    'céntrate en cuándo vuelves a acelerar.',
  ],
  'foque na emenda dos pedais.': [
    'focus on the pedal transition.',
    'céntrate en la transición entre pedales.',
  ],
  'foque na marcha.': ['focus on gear selection.', 'céntrate en elegir la marcha.'],
  'você travou a dianteira.': ['you locked the front tyres.', 'bloqueaste las ruedas delanteras.'],
  'a traseira escapou.': ['the rear stepped out.', 'se fue la parte trasera.'],
  'o carro saiu de frente.': ['the car understeered.', 'el coche subviró.'],
  'a traseira patinou na saída.': [
    'the rear tyres spun on exit.',
    'las ruedas traseras patinaron en la salida.',
  ],
  'Na próxima, alivie o pico do freio.': [
    'Next time, ease the peak brake pressure.',
    'La próxima vez, reduce la presión máxima de frenado.',
  ],
  'Na próxima, solte o freio mais suave.': [
    'Next time, release the brake more smoothly.',
    'La próxima vez, suelta el freno con más suavidad.',
  ],
  'Na próxima, acelere de forma progressiva.': [
    'Next time, feed in the throttle gradually.',
    'La próxima vez, acelera de forma progresiva.',
  ],
  'Na próxima, suavize a troca de pedais.': [
    'Next time, smooth out the pedal transition.',
    'La próxima vez, suaviza la transición entre pedales.',
  ],
  'Na próxima, vire menos na entrada.': [
    'Next time, use less steering on entry.',
    'La próxima vez, gira menos al entrar.',
  ],
  'Na próxima, abra o acelerador mais devagar.': [
    'Next time, apply the throttle more slowly.',
    'La próxima vez, pisa el acelerador más despacio.',
  ],
  'Na próxima, tire um pouco de volante.': [
    'Next time, unwind the steering a little.',
    'La próxima vez, endereza un poco el volante.',
  ],
  'Na próxima, dose o acelerador.': [
    'Next time, modulate the throttle.',
    'La próxima vez, dosifica el acelerador.',
  ],
  'Distância para a meta:': ['Gap to target:', 'Diferencia con el objetivo:'],
  'Variação de': ['Variation of', 'Variación de'],
  'Todas as voltas na meta.': ['All laps on target.', 'Todas las vueltas en el objetivo.'],
  'A maioria das voltas na meta.': [
    'Most laps on target.',
    'La mayoría de las vueltas en el objetivo.',
  ],
  'Metade das voltas na meta.': [
    'Half the laps on target.',
    'La mitad de las vueltas en el objetivo.',
  ],
  'Poucas voltas na meta.': ['A few laps on target.', 'Pocas vueltas en el objetivo.'],
  'Nenhuma volta na meta.': ['No laps on target.', 'Ninguna vuelta en el objetivo.'],
  'um segundo.': ['one second.', 'un segundo.'],
  'mais de um segundo.': ['over a second.', 'más de un segundo.'],
  Melhorou: ['Faster by', 'Mejoraste'],
  Perdeu: ['Lost', 'Perdiste'],
};

const braking: Record<keyof typeof BRAKE_WORDS, Translation> = {
  brake: ['Brake', 'Frena'],
  brakeHard: ['Brake hard', 'Frena fuerte'],
  brakeLight: ['Light braking', 'Frenada suave'],
};
const numberWords: Record<number, Translation> = {
  1: ['one', 'uno'],
  2: ['two', 'dos'],
  3: ['three', 'tres'],
  4: ['four', 'cuatro'],
  5: ['five', 'cinco'],
  6: ['six', 'seis'],
  7: ['seven', 'siete'],
  8: ['eight', 'ocho'],
  9: ['nine', 'nueve'],
  10: ['ten', 'diez'],
  11: ['eleven', 'once'],
  12: ['twelve', 'doce'],
  13: ['thirteen', 'trece'],
  14: ['fourteen', 'catorce'],
  15: ['fifteen', 'quince'],
  16: ['sixteen', 'dieciséis'],
  17: ['seventeen', 'diecisiete'],
  18: ['eighteen', 'dieciocho'],
  19: ['nineteen', 'diecinueve'],
  20: ['twenty', 'veinte'],
  30: ['thirty', 'treinta'],
  40: ['forty', 'cuarenta'],
  50: ['fifty', 'cincuenta'],
  60: ['sixty', 'sesenta'],
  70: ['seventy', 'setenta'],
  80: ['eighty', 'ochenta'],
  90: ['ninety', 'noventa'],
  100: ['one hundred', 'cien'],
  150: ['one hundred fifty', 'ciento cincuenta'],
  200: ['two hundred', 'doscientos'],
  250: ['two hundred fifty', 'doscientos cincuenta'],
  300: ['three hundred', 'trescientos'],
};
const gears = [
  ['First', 'Primera'],
  ['Second', 'Segunda'],
  ['Third', 'Tercera'],
  ['Fourth', 'Cuarta'],
  ['Fifth', 'Quinta'],
  ['Sixth', 'Sexta'],
  ['Seventh', 'Séptima'],
  ['Eighth', 'Octava'],
] as const;

const translations: Record<string, Translation> = { ...fixed };
for (let lap = 1; lap <= MAX_RECORDED_LAP_NUMBER; lap++) {
  const [en, es] = numberWords[lap] ?? [String(lap), String(lap)];
  translations[lapNumberSegment(lap)] = [`${en}.`, `${es}.`];
}
for (const distance of BRAKE_MARKS) {
  const [en, es] = numberWords[distance]!;
  for (const kind of Object.keys(braking) as (keyof typeof braking)[]) {
    const [callEn, callEs] = braking[kind];
    translations[brakePhrase(kind, distance)] = [
      `${callEn} at ${en}.`,
      `${callEs} a ${es} metros.`,
    ];
  }
  const distanceKey = utteranceKeys(detailedBrakeUtterance(10, distance))[1]!;
  translations[distanceKey] = [`at ${en} metres.`, `a ${es} metros.`];
}
for (let percent = 10; percent <= 100; percent += 10) {
  const [en, es] = numberWords[percent]!;
  const key = utteranceKeys(detailedBrakeUtterance(percent, 100))[0]!;
  translations[key] = [`${en} percent brake`, `${es} por ciento de freno`];
}
for (let corner = 1; corner <= 20; corner++) {
  const [en, es] = numberWords[corner]!;
  translations[cornerSegment(corner)] = [`At turn ${en}`, `En la curva ${es}`];
  translations[attentionCornerSegment(corner)] = [`Watch turn ${en}`, `Atención en la curva ${es}`];
  translations[positionSegment(corner)] = [`Pee ${en}.`, `Pe ${es}.`];
  translations[fromCornerSegment(corner)] = [`from turn ${en}`, `de la curva ${es}`];
  translations[toCornerSegment(corner)] = [`to turn ${en}.`, `a la curva ${es}.`];
}
gears.forEach(([en, es], i) => {
  translations[gearSegment(i + 1)] = [`${en} gear.`, `${es} marcha.`];
});
for (let tenths = 1; tenths <= 9; tenths++) {
  const [en, es] = numberWords[tenths]!;
  translations[tenthsAmount(tenths)] =
    tenths === 1 ? ['one tenth.', 'una décima.'] : [`${en} tenths.`, `${es} décimas.`];
}

const lessons: Record<keyof typeof LESSON_LINES, Translation> = {
  open: ["Let's work on the brake.", 'Vamos a trabajar el freno.'],
  onStraight: ['when you can, on the straight.', 'cuando puedas, en la recta.'],
  youHit: ['You hit', 'Llegaste a'],
  hit: ['Spot on.', 'Clavado.'],
  nearLow: ['Close. A touch more pedal.', 'Casi. Un poco más de pedal.'],
  nearHigh: ['Close. A touch less pedal.', 'Casi. Un poco menos de pedal.'],
  low: ['Not enough pedal, press harder.', 'Faltó pedal, puedes apretar más.'],
  high: ['Too much. Press less.', 'Te pasaste. Aprieta menos.'],
  short: ['Too short. Hold it a moment.', 'Muy corta. Mantenlo un instante.'],
  releaseGood: ['Good release. Do that again.', 'Buena suelta. Repite esa.'],
  releaseEarly: [
    'Off the brake before turning. Carry a little into the corner.',
    'Soltaste antes de girar. Lleva algo de freno a la curva.',
  ],
  releaseAbrupt: [
    'You dumped the brake. Ease off gradually.',
    'Soltaste de golpe. Ve aflojando poco a poco.',
  ],
  releaseReapply: [
    'You came back on the brake. Release in one motion.',
    'Volviste a frenar. Suelta en un solo movimiento.',
  ],
  releaseLong: [
    'On the brake too long. Finish before mid-corner.',
    'Frenaste hasta tarde. Termina antes de media curva.',
  ],
  void: ["That one doesn't count. Again.", 'Esa no cuenta. Otra vez.'],
  levelUp: ["You're getting it. Tightening the margin.", 'Lo estás logrando. Ajusto el margen.'],
  levelDown: ["Let's step back a little.", 'Volvamos un paso atrás.'],
  lastAttempt: ['Last attempt.', 'Último intento.'],
  endGood: ['Lesson over. Nicely done.', 'Fin de la clase. Bien hecho.'],
  endBetter: ['Lesson over. You improved.', 'Fin de la clase. Ya mejoraste.'],
  endRepeat: ['Lesson over. Worth repeating.', 'Fin de la clase. Vale repetirla.'],
  mark: ["That's your mark.", 'Esa es tu marca.'],
  slowerLap: ['That lap was slower than your pace.', 'Vuelta más lenta que tu ritmo.'],
  fasterLap: ['That lap was faster than your pace.', 'Vuelta más rápida que tu ritmo.'],
  slowerPass: ['No gain through there.', 'Sin ganancia en el tramo.'],
  slowBlock: ['You lost time in the sequence.', 'Perdiste tiempo en el conjunto.'],
  sawing: [
    'You corrected the wheel on entry. Turn in once.',
    'Corregiste el volante en la entrada. Gira una sola vez.',
  ],
  coastNone: [
    'Straight from brake to throttle. Let the car roll a moment.',
    'Del freno al gas sin pausa. Deja rodar el coche un instante.',
  ],
  spotLate: ['You braked past your mark.', 'Frenaste después de la marca.'],
  quickSlow: [
    'Slow to the peak. Hit it in one go.',
    'Tardaste en llegar al pico. Pisa de una vez.',
  ],
  turning: [
    'You braked with the wheel turned. Brake with the car straight.',
    'Frenaste con el volante girado. Frena con el coche recto.',
  ],
};
for (const key of Object.keys(LESSON_LINES) as (keyof typeof LESSON_LINES)[]) {
  translations[LESSON_LINES[key]] = lessons[key];
}
const spanishTwenties: Record<number, string> = {
  2: 'veintidós',
  3: 'veintitrés',
  6: 'veintiséis',
};
for (let value = MAX_RECORDED_LAP_NUMBER + 1; value <= MAX_SPOKEN_NUMBER; value++) {
  const unit = value % 10;
  const tens = value - unit;
  let words = numberWords[value];
  if (!words) {
    const [tensEn, tensEs] = numberWords[tens]!;
    const [unitEn, unitEs] = numberWords[unit]!;
    const es = tens === 20 ? (spanishTwenties[unit] ?? `veinti${unitEs}`) : `${tensEs} y ${unitEs}`;
    words = [`${tensEn}-${unitEn}`, es];
  }
  translations[numberSegment(value)] = [`${words[0]}.`, `${words[1]}.`];
}

export function radioCatalog(language: Language): readonly RadioEntry[] {
  if (language === 'pt-BR') return RADIO_CATALOG;
  const index = language === 'en' ? 0 : 1;
  return RADIO_CATALOG.map(({ text }) => {
    const say = translations[text]?.[index];
    if (!say) throw new Error(`Missing ${language} radio phrase: ${text}`);
    return { text, say };
  });
}

export function localizedRadioUtterance(utterance: RadioUtterance, language: Language): string {
  const keys = utteranceKeys(utterance);
  if (language === 'pt-BR') return keys.join(' ');
  const index = language === 'en' ? 0 : 1;
  return keys.map((key) => translations[key]?.[index] ?? key).join(' ');
}
