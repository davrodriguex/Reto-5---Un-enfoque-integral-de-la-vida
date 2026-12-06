import type { ReefScenario, UnderwaterScene } from './scene';

/**
 * Juego del Reto B, pregunta 3.
 * El puntaje no premia “usar CRISPR o no”: premia leer qué pasa
 * con la biodiversidad cuando la estructura 3D del arrecife se homogeneiza.
 */
const QUESTION_POINTS = 20;
const QUESTION_COUNT = 5;

type Phase = 'intro' | 'l1' | 'q1' | 'q2' | 'l2' | 'choice' | 'outcome' | 'q3' | 'l3' | 'q4' | 'q5' | 'final';
type ChoiceId = 'total' | 'mosaic' | 'none';

interface Option {
  text: string;
  correct: boolean;
}

interface Challenge {
  prompt: string;
  options: Option[];
  ok: string;
  bad: string;
}

interface Feedback {
  correct: boolean;
  text: string;
}

const CHALLENGES: Record<'q1' | 'q2' | 'q3' | 'q4' | 'q5', Challenge> = {
  q1: {
    prompt: 'En el arrecife que estás viendo, ¿qué aporta la estructura ramificada a los peces pequeños?',
    options: [
      { text: 'Solo color para el turismo, sin una función ecológica propia.', correct: false },
      { text: 'Refugio contra depredadores y espacio de cría.', correct: true },
      { text: 'Reemplaza la fotosíntesis de las zooxantelas.', correct: false },
      { text: 'Elimina a los peces herbívoros del arrecife.', correct: false },
    ],
    ok: 'Las ramas, como las de Pocillopora en el Pacífico oriental, multiplican huecos. Ahí se esconden juveniles y peces pequeños. Esa es una función de la estructura tridimensional, no un adorno.',
    bad: 'La forma del coral es hábitat. Las ramas no hacen la fotosíntesis de las zooxantelas ni existen solo para el turismo: reducen la depredación y ofrecen criaderos.',
  },
  q2: {
    prompt: 'Si todas las formas de crecimiento —ramas, abanicos y masas— se reducen a una sola, ¿qué se pierde primero?',
    options: [
      { text: 'La salinidad de todo el océano.', correct: false },
      { text: 'La heterogeneidad de microhábitats que usan especies distintas.', correct: true },
      { text: 'La luz del sol sobre el arrecife.', correct: false },
      { text: 'La gravedad que mantiene el arrecife en el fondo.', correct: false },
    ],
    ok: 'Cada arquitectura crea un nicho distinto: ramas para refugio, abanicos para otra superficie, masas con grietas para fauna críptica. Sin esa variedad, el arrecife sigue pudiendo tener coral, pero ya no ofrece los mismos hogares.',
    bad: 'No se apaga el sol ni cambia la gravedad. Lo que cae es la variedad de microhábitats. Distintas especies necesitan distintas formas de coral.',
  },
  q3: {
    prompt: '¿En qué caso puede haber mucha cobertura de coral vivo y, aun así, caer la biodiversidad que depende de la estructura?',
    options: [
      { text: 'Cuando conviven varias formas de crecimiento nativas.', correct: false },
      { text: 'Cuando una sola forma de coral editado reemplaza todo el mosaico nativo.', correct: true },
      { text: 'Cuando aumenta la complejidad estructural del arrecife.', correct: false },
      { text: 'Cuando los herbívoros controlan las algas y abren espacio al coral.', correct: false },
    ],
    ok: 'Cobertura no es lo mismo que complejidad. Un monocultivo puede verse “verde” de coral y, al mismo tiempo, haber perdido las arquitecturas de las que dependen otras especies.',
    bad: 'Un mosaico de formas y el control de algas por herbívoros sostienen el arrecife. El caso problemático de esta pregunta es el contrario: una sola arquitectura ocupa el lugar de todas las demás.',
  },
  q4: {
    prompt: 'En el arrecife de un solo coral editado, ¿qué les ocurre a los peces e invertebrados especialistas?',
    options: [
      { text: 'Aumentan, porque un único coral alimenta por igual a todas las especies.', correct: false },
      { text: 'Pierden refugio y zonas de cría ligados a las formas que desaparecieron.', correct: true },
      { text: 'No les afecta, mientras el coral editado siga vivo.', correct: false },
      { text: 'Solo se ven afectadas las aves de un bosque seco.', correct: false },
    ],
    ok: 'El pez mariposa y la fauna críptica no necesitan “cualquier coral”. Necesitan la arquitectura que les sirve de refugio. Por eso, en la simulación, el banco ligado a la estructura compleja se reduce y queda un grupo más pobre.',
    bad: 'Que el coral siga vivo no conserva a quien necesitaba otra forma de colonia. El efecto es marino y local: se vacían los nichos que dependían de la estructura perdida.',
  },
  q5: {
    prompt:
      'Si el coral editado desplaza por completo a las especies nativas, la biodiversidad marina que depende de la estructura tridimensional del arrecife…',
    options: [
      {
        text: 'Aumenta, porque al resistir el calor hay más hábitat para todas las especies.',
        correct: false,
      },
      {
        text: 'No cambia si la temperatura del agua vuelve a bajar.',
        correct: false,
      },
      {
        text: 'Disminuye: se pierde variedad de arquitecturas, caen los especialistas y se simplifican las redes tróficas, aunque la cobertura de ese único coral sea alta.',
        correct: true,
      },
      {
        text: 'Solo cambia el color del agua; la diversidad de estructuras sigue igual.',
        correct: false,
      },
    ],
    ok: 'Esa es la respuesta a la pregunta 3. Resistir la ola de calor no restaura, por sí solo, los nichos que sostenían las otras formas de coral.',
    bad: 'El calor explica el blanqueamiento, pero el desplazamiento total añade otro daño: homogeneiza la arquitectura viva. La biodiversidad asociada cae aunque el coral editado no se blanquee.',
  },
};

const READOUT: Record<ReefScenario, { complexity: number; biodiversity: number; thermal: number }> = {
  diverse: { complexity: 86, biodiversity: 84, thermal: 30 },
  bleaching: { complexity: 46, biodiversity: 52, thermal: 14 },
  monoculture: { complexity: 24, biodiversity: 31, thermal: 88 },
  mosaic: { complexity: 72, biodiversity: 76, thermal: 70 },
};

const SCENE: Record<ReefScenario, { name: string; reading: string }> = {
  diverse: {
    name: 'Arrecife diverso',
    reading: 'Ramas, abanicos y masas conviven. Hay muchos nichos y poca resistencia al calor.',
  },
  bleaching: {
    name: 'Ola de calor',
    reading: 'El blanco es coral que expulsó sus zooxantelas. Si muere, la estructura se aplana.',
  },
  monoculture: {
    name: 'Monocultivo editado',
    reading: 'Solo quedan ramas naranjas. Resisten el calor y se pierden los otros refugios.',
  },
  mosaic: {
    name: 'Mosaico',
    reading: 'El naranja convive con formas nativas. Se sostienen complejidad y resistencia.',
  },
};

export function createGame(root: HTMLElement, world: UnderwaterScene) {
  let phase: Phase = 'intro';
  let score = 0;
  let answered = 0;
  let choice: ChoiceId | null = null;
  let feedback: Feedback | null = null;
  let picked = -1;

  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    const option = target.closest<HTMLElement>('[data-option]')?.dataset.option;
    const decision = target.closest<HTMLElement>('[data-choice]')?.dataset.choice;

    if (action === 'start') {
      enter('l1');
      return;
    }
    if (action === 'continue') {
      if (phase === 'l1') enter('q1');
      else if (phase === 'l2') enter('choice');
      else if (phase === 'outcome') enter('q3');
      else if (phase === 'l3') enter('q4');
      else if (feedback) enter(feedbackNext(phase));
      return;
    }
    if (action === 'replay') {
      score = 0;
      answered = 0;
      choice = null;
      feedback = null;
      picked = -1;
      enter('intro');
      return;
    }
    if (decision === 'total' || decision === 'mosaic' || decision === 'none') {
      choice = decision;
      enter('outcome');
      return;
    }
    if (option !== undefined && isQuiz(phase) && !feedback) {
      answer(phase, Number(option));
    }
  });

  enter('intro');

  function enter(next: Phase) {
    phase = next;
    feedback = null;
    picked = -1;
    world.setScenario(scenarioFor(phase, choice));
    render();
  }

  function answer(quiz: 'q1' | 'q2' | 'q3' | 'q4' | 'q5', index: number) {
    const challenge = CHALLENGES[quiz];
    const option = challenge.options[index];
    if (!option) return;
    picked = index;
    answered += 1;
    if (option.correct) score += QUESTION_POINTS;
    feedback = {
      correct: option.correct,
      text: option.correct ? challenge.ok : challenge.bad,
    };
    render();
  }

  function render() {
    const level = levelOf(phase);
    const scenario = scenarioFor(phase, choice);
    const scene = SCENE[scenario];
    const action = actionMarkup();
    root.innerHTML = `
      <article class="panel scenario-${scenario}">
        <header class="panel-head">
          <p class="course">Reto 5 · Biología 201101 · Reto B</p>
          <div class="title-row">
            <h1>Arrecife en juego</h1>
            <p class="score">${score}<span> / ${QUESTION_COUNT * QUESTION_POINTS}</span></p>
          </div>
          ${progress(level)}
          <p class="scene-name">${scene.name}</p>
          ${meters(scenario)}
          <p class="reading">${scene.reading}</p>
        </header>
        <div class="panel-body">
          ${body()}
          ${legend()}
          ${sources()}
        </div>
        ${action}
      </article>
    `;
  }

  function actionMarkup(): string {
    const button = (label: string, action: string) =>
      `<footer class="panel-foot"><button class="primary" type="button" data-action="${action}">${label}</button></footer>`;
    if (feedback && isQuiz(phase)) {
      return button(phase === 'q5' ? 'Ver la conclusión' : 'Continuar', 'continue');
    }
    if (phase === 'intro') return button('Entrar al arrecife', 'start');
    if (phase === 'l1') return button('Ir al primer desafío', 'continue');
    if (phase === 'l2') return button('Elegir un manejo', 'continue');
    if (phase === 'outcome') return button('Interpretar el resultado', 'continue');
    if (phase === 'l3') return button('Responder con lo que ves', 'continue');
    if (phase === 'final') return button('Volver a recorrer el arrecife', 'replay');
    return '';
  }

  function body(): string {
    if (phase === 'intro') {
      return `
        <p class="lead">La estructura que sostiene la vida</p>
        <p>Una ola de calor blanquea los arrecifes del Pacífico. Un consorcio propone soltar coral editado con CRISPR para que la simbiosis con las zooxantelas resista el calor. Tú vas a simular qué pasa si ese coral <strong>desplaza por completo</strong> a los nativos.</p>
        <h2>Cómo se juega</h2>
        <ol class="steps">
          <li>Observa el arrecife. Puedes arrastrar para orbitar y usar la rueda para acercarte.</li>
          <li>Recorre 3 niveles: estructura diversa, ola de calor y desplazamiento total.</li>
          <li>Elige un manejo y responde 5 desafíos. Cada acierto suma ${QUESTION_POINTS} puntos.</li>
          <li>El puntaje premia la lectura ecológica, no una única política.</li>
        </ol>
        <p class="ask">Pregunta del reto: si el coral editado ocupa todo el arrecife, ¿qué impactos tiene eso en la biodiversidad que depende de su estructura tridimensional?</p>
      `;
    }

    if (phase === 'l1') {
      return `
        <p class="kicker">Nivel 1 · Leer la arquitectura</p>
        <p>Este arrecife no es una sola forma. En el Pacífico oriental, colonias ramificadas como <em>Pocillopora</em> construyen gran parte del andamiaje; también importan las formas masivas y las de abanico. Esa complejidad ofrece refugio, criaderos y sitios de alimentación a peces e invertebrados distintos.</p>
        <p>Mira la base con algas, la franja media con ramas y abanicos, y la cima con corales más compactos. La roca es el sustrato. La biodiversidad asociada vive en la arquitectura que crece encima.</p>
      `;
    }

    if (phase === 'l2') {
      return `
        <p class="kicker">Nivel 2 · Ola de calor</p>
        <p>La temperatura sube. Bajo estrés térmico, el pólipo expulsa a las zooxantelas: el coral se blanquea. Si muere, la bioerosión desgasta el esqueleto y el arrecife puede aplanarse. Pierde altura, huecos y la fauna que usaba esa estructura.</p>
        <p>El escenario del reto propone editar corales para que expresen proteínas de choque térmico de un extremófilo y así mantengan la simbiosis con el agua más caliente. Ahora decides qué simular.</p>
      `;
    }

    if (phase === 'choice') {
      return `
        <p class="kicker">Nivel 2 · Decisión</p>
        <p>Las tres rutas tienen costos distintos. Cada ficha dice qué medidor baja, se sostiene o sube.</p>
        <button class="choice" type="button" data-choice="total">
          <span class="choice-title">Reemplazo total</span>
          <span class="choice-deltas"><i class="down">Complejidad</i><i class="down">Biodiversidad</i><i class="up">Resistencia</i></span>
          <span class="choice-text">El coral editado ocupa todo y desaparecen las especies nativas.</span>
        </button>
        <button class="choice" type="button" data-choice="mosaic">
          <span class="choice-title">Mosaico</span>
          <span class="choice-deltas"><i class="flat">Complejidad</i><i class="flat">Biodiversidad</i><i class="up">Resistencia</i></span>
          <span class="choice-text">El coral editado refuerza el arrecife y se conservan varias formas nativas.</span>
        </button>
        <button class="choice" type="button" data-choice="none">
          <span class="choice-title">Sin intervención</span>
          <span class="choice-deltas"><i class="down">Complejidad</i><i class="down">Biodiversidad</i><i class="down">Resistencia</i></span>
          <span class="choice-text">La ola de calor sigue su curso y el arrecife puede aplanarse.</span>
        </button>
      `;
    }

    if (phase === 'outcome') {
      return `
        <p class="kicker">Nivel 2 · Lo que muestra tu arrecife</p>
        <p>${outcomeCopy(choice)}</p>
        <p class="shift">${shiftLine(scenarioFor(phase, choice))}</p>
      `;
    }

    if (phase === 'l3') {
      return `
        <p class="kicker">Nivel 3 · Desplazamiento total</p>
        <p>Pasan los años. El coral editado, más resistente al calor, compite mejor y ocupa el 100 % del arrecife. Ya no hay un mosaico de ramas, abanicos y masas: queda una sola arquitectura, aunque la roca siga en su sitio.</p>
        <p>Fíjate en los peces. Los más ligados a la estructura compleja abandonan el arrecife. Queda un banco reducido. La cobertura de ese coral puede verse alta; los nichos, no.</p>
      `;
    }

    if (phase === 'final') {
      const title = score >= 80 ? 'Custodio del arrecife' : score >= 40 ? 'Observador crítico' : 'Explorador en formación';
      return `
        <p class="kicker">Cierre · Respuesta a la pregunta 3</p>
        <p class="badge">${title}</p>
        <p>Respondiste ${answered} desafíos y sumaste ${score} de ${QUESTION_COUNT * QUESTION_POINTS} puntos.</p>
        <p>Si el coral editado desplaza por completo a las especies nativas, la biodiversidad que depende de la estructura tridimensional disminuye. No basta con que haya coral vivo: hacen falta arquitecturas distintas —ramificadas, masivas y de abanico— que arman refugios, criaderos y rutas de alimentación.</p>
        <p>Un monocultivo puede resistir la ola de calor y, a la vez, empobrecer el arrecife: caen los especialistas, se simplifican las redes tróficas y baja la redundancia frente a una enfermedad, una tormenta o la bioerosión. La cobertura alta de un solo coral no equivale a un arrecife funcional.</p>
        <p>Comparado con no intervenir, el blanqueamiento también destruye estructura, pero por muerte y erosión. El reemplazo total evita ese blanqueamiento y crea otro problema: la homogeneización. Un mosaico —coral editado sin borrar a los nativos— es el escenario que mejor conserva complejidad y resistencia a la vez.</p>
        ${compare()}
      `;
    }

    if (isQuiz(phase)) return quiz(phase);
    return '';
  }

  function quiz(id: 'q1' | 'q2' | 'q3' | 'q4' | 'q5'): string {
    const challenge = CHALLENGES[id];
    const options = challenge.options
      .map((option, index) => {
        const state = feedback && index === picked ? (feedback.correct ? 'good' : 'bad') : '';
        const revealed = feedback && option.correct ? 'good' : state;
        return `<button class="option ${revealed}" type="button" data-option="${index}" ${feedback ? 'disabled' : ''}>${option.text}</button>`;
      })
      .join('');
    const note = feedback
      ? `<p class="feedback ${feedback.correct ? 'good' : 'bad'}">${feedback.correct ? 'Acierto. ' : 'Conviene corregir la idea. '}${feedback.text}</p>`
      : '';
    const kicker = id === 'q1' || id === 'q2' ? 'Nivel 1 · Desafío' : id === 'q3' ? 'Nivel 2 · Desafío' : 'Nivel 3 · Desafío';
    return `<p class="kicker">${kicker}</p><h2>${challenge.prompt}</h2>${options}${note}`;
  }
}

function feedbackNext(phase: Phase): Phase {
  if (phase === 'q1') return 'q2';
  if (phase === 'q2') return 'l2';
  if (phase === 'q3') return 'l3';
  if (phase === 'q4') return 'q5';
  return 'final';
}

function isQuiz(phase: Phase): phase is 'q1' | 'q2' | 'q3' | 'q4' | 'q5' {
  return phase === 'q1' || phase === 'q2' || phase === 'q3' || phase === 'q4' || phase === 'q5';
}

function levelOf(phase: Phase): number {
  if (phase === 'intro') return 0;
  if (phase === 'final') return 4;
  if (phase === 'l1' || phase === 'q1' || phase === 'q2') return 1;
  if (phase === 'l3' || phase === 'q4' || phase === 'q5') return 3;
  return 2;
}

function scenarioFor(phase: Phase, choice: ChoiceId | null): ReefScenario {
  if (phase === 'l3' || phase === 'q4' || phase === 'q5' || phase === 'final') return 'monoculture';
  if (phase === 'l2' || phase === 'choice') return 'bleaching';
  if (phase === 'outcome' || phase === 'q3') {
    if (choice === 'total') return 'monoculture';
    if (choice === 'mosaic') return 'mosaic';
    return 'bleaching';
  }
  return 'diverse';
}

function outcomeCopy(choice: ChoiceId | null): string {
  if (choice === 'total') {
    return 'Simulaste el reemplazo total. La resistencia térmica sube porque el coral editado mantiene la simbiosis con calor, pero la complejidad y la biodiversidad asociada bajan: queda una sola arquitectura y se vacían los nichos de las formas perdidas.';
  }
  if (choice === 'mosaic') {
    return 'Simulaste un mosaico. Parte del arrecife resiste el calor y siguen varias formas nativas, así que la complejidad no se desploma. El daño de la pregunta del reto aparece solo si ese coral editado pasa de refuerzo a monopolio.';
  }
  return 'Sin intervención, el blanqueamiento sigue. Si esas colonias mueren, la bioerosión aplana la estructura y la fauna que dependía de ella también cae, por una vía distinta a la del monocultivo.';
}

function progress(level: number): string {
  const items = ['Estructura', 'Ola de calor', 'Desplazamiento'];
  const rows = items
    .map((label, index) => {
      const step = index + 1;
      const state = level > 3 || step < level ? 'is-done' : step === level ? 'is-now' : '';
      return `<li class="${state}"><span>${step}</span>${label}</li>`;
    })
    .join('');
  return `<ol class="levels" aria-label="Niveles del reto">${rows}</ol>`;
}

function legend(): string {
  return `
    <ul class="legend" aria-label="Colores del arrecife">
      <li><i class="swatch native"></i>Formas nativas</li>
      <li><i class="swatch bleached"></i>Blanqueado</li>
      <li><i class="swatch edited"></i>Coral editado</li>
      <li><i class="swatch rock"></i>Sustrato</li>
    </ul>
  `;
}

function meters(scenario: ReefScenario): string {
  const readout = READOUT[scenario];
  return `
    <div class="meters" aria-label="Indicadores del arrecife">
      ${meter('complexity', 'Complejidad estructural', readout.complexity)}
      ${meter('biodiversity', 'Biodiversidad asociada', readout.biodiversity)}
      ${meter('thermal', 'Resistencia térmica', readout.thermal)}
    </div>
  `;
}

function meter(kind: string, label: string, value: number): string {
  return `<div class="meter" data-kind="${kind}"><span>${label}</span><div class="track"><i style="width:${value}%"></i></div><em>${value}</em></div>`;
}

function shiftLine(scenario: ReefScenario): string {
  const from = READOUT.diverse;
  const to = READOUT[scenario];
  return `Respecto al arrecife inicial: complejidad ${trend(from.complexity, to.complexity)}, biodiversidad asociada ${trend(from.biodiversity, to.biodiversity)} y resistencia térmica ${trend(from.thermal, to.thermal)}.`;
}

function trend(from: number, to: number): string {
  if (to > from) return `sube de ${from} a ${to}`;
  if (to < from) return `baja de ${from} a ${to}`;
  return `sigue en ${to}`;
}

function compare(): string {
  const columns: { id: ReefScenario; title: string; note: string; balance?: boolean }[] = [
    { id: 'bleaching', title: 'Sin intervenir', note: 'Muerte y erosión' },
    { id: 'monoculture', title: 'Reemplazo total', note: 'Una sola forma' },
    { id: 'mosaic', title: 'Mosaico', note: 'Conserva ambas', balance: true },
  ];
  const cards = columns
    .map((column) => {
      const values = READOUT[column.id];
      return `
        <article class="${column.balance ? 'is-balance' : ''}">
          <h3>${column.title}</h3>
          <p>${column.note}</p>
          ${mini('complexity', 'Complejidad', values.complexity)}
          ${mini('biodiversity', 'Biodiversidad', values.biodiversity)}
          ${mini('thermal', 'Resistencia', values.thermal)}
        </article>
      `;
    })
    .join('');
  return `<div class="compare" aria-label="Comparación de los tres manejos">${cards}</div>`;
}

function mini(kind: string, label: string, value: number): string {
  return `<div class="mini" data-kind="${kind}"><span>${label}</span><em>${value}</em><b><i style="width:${value}%"></i></b></div>`;
}

function sources(): string {
  return `
    <details class="sources">
      <summary>Referencias APA</summary>
      <ol>
        <li>Alvarez-Filip, L., Dulvy, N. K., Gill, J. A., Côté, I. M. y Watkinson, A. R. (2009). Flattening of Caribbean coral reefs: Region-wide declines in architectural complexity. <em>Proceedings of the Royal Society B, 276</em>(1669), 3019–3025. https://doi.org/10.1098/rspb.2009.0339</li>
        <li>Glynn, P. W. y Ault, J. S. (2000). A biogeographic analysis and review of the far eastern Pacific coral reef region. <em>Coral Reefs, 19</em>(1), 1–23. https://doi.org/10.1007/s003380050220</li>
        <li>Graham, N. A. J. y Nash, K. L. (2013). The importance of structural complexity in coral reef ecosystems. <em>Coral Reefs, 32</em>(2), 315–326. https://doi.org/10.1007/s00338-012-0984-y</li>
        <li>Hughes, T. P., Kerry, J. T., Álvarez-Noriega, M., Álvarez-Romero, J. G., Anderson, K. D., Baird, A. H., Babcock, R. C., Beger, M., Bellwood, D. R., Berkelmans, R., Bridge, T. C., Butler, I. R., Byrne, M., Cantin, N. E., Comeau, S., Connolly, S. R., Cumming, G. S., Dalton, S. J., Diaz-Pulido, G., … Wilson, S. K. (2017). Global warming and recurrent mass bleaching of corals. <em>Nature, 543</em>(7645), 373–377. https://doi.org/10.1038/nature21707</li>
        <li>van Oppen, M. J. H., Oliver, J. K., Putnam, H. M. y Gates, R. D. (2015). Building coral reef resilience through assisted evolution. <em>Proceedings of the National Academy of Sciences, 112</em>(8), 2307–2313. https://doi.org/10.1073/pnas.1422301112</li>
      </ol>
    </details>
  `;
}
