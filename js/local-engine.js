// Motore locale (senza IA): genera una bibbia e degli episodi leggibili
// con modelli di testo italiani. Serve quando l'IA non è disponibile o si è
// finito il limite di richieste gratuite.

function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seedText) {
  let a = hashString(String(seedText)) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

const ALLY_NAMES = ['Sara', 'Marco', 'Elena', 'Dario', 'Nadia', 'Kai', 'Giulia', 'Omar', 'Vera', 'Nico'];

function firstWord(text) {
  return String(text || '').trim().split(/\s+/)[0] || 'Eroe';
}

function makeCast(form, rng) {
  const prot = String(form.protagonista).trim();
  const ant = String(form.antagonista).trim();
  const used = new Set([prot.toLowerCase(), ant.toLowerCase(), firstWord(prot).toLowerCase()]);
  const allies = [];
  for (const name of ALLY_NAMES) {
    if (allies.length >= 2) break;
    if (!used.has(name.toLowerCase())) {
      allies.push(name);
      used.add(name.toLowerCase());
    }
  }
  return [
    { nome: prot, ruolo: 'protagonista', descrizione: `Coraggioso e testardo, non si arrende davanti a ${ant}.` },
    { nome: ant, ruolo: 'antagonista', descrizione: `Minaccia costante per ${form.ambientazione}.` },
    { nome: allies[0], ruolo: 'alleato', descrizione: 'Compagna di missione, brava con la tecnologia.' },
    { nome: allies[1], ruolo: 'alleato', descrizione: 'Amico leale, esperto di strategia.' },
  ];
}

export function generateLocalBible(form) {
  const rng = makeRng([form.idea, form.protagonista, form.antagonista, form.ambientazione, form.genere].join('|'));
  const prot = String(form.protagonista).trim();
  const ant = String(form.antagonista).trim();
  const amb = String(form.ambientazione).trim();
  const titles = [
    `${prot} contro ${ant}`,
    `La minaccia di ${ant}`,
    `Oltre ${amb}`,
    `Il giorno di ${ant}`,
    `${amb}: ultima speranza`,
    `L'ombra di ${ant}`,
  ];
  const loglines = [
    `${prot} deve fermare ${ant} prima che ${amb} cada nel caos.`,
    `Quando ${ant} attacca ${amb}, solo ${prot} può cambiare le sorti della storia.`,
    `Una corsa contro il tempo a ${amb}: ${prot} contro ${ant}.`,
  ];
  const arcs = [
    `${prot} scopre la verità su ${ant} e raduna gli alleati per la resa dei conti.`,
    `Dalla prima sconfitta alla riscossa: ${prot} cresce episodio dopo episodio fino ad affrontare ${ant}.`,
    `Ogni episodio rivela un pezzo del piano di ${ant}; alla fine ${prot} dovrà scegliere il prezzo della vittoria.`,
  ];

  return {
    titolo: pick(rng, titles),
    logline: pick(rng, loglines),
    sinossi: `${form.idea.trim()} In questa serie ${form.genere.toLowerCase()} dal tono ${form.tono.toLowerCase()}, ${prot} si muove a ${amb} mentre ${ant} prepara il suo piano. Con l'aiuto di due alleati fidati, ${prot} dovrà scegliere tra proteggere chi ama e fermare la minaccia.`,
    arco: pick(rng, arcs),
    personaggi: makeCast(form, rng),
  };
}

function findCity(ambientazione) {
  const amb = String(ambientazione || '').trim();
  const first = amb.split(/[,;]/)[0].trim();
  return first || 'la città';
}

export function generateLocalEpisode(series, numero) {
  const rng = makeRng([series.titolo, series.idea, numero].join('|'));
  const prot = String(series.protagonista || 'Il protagonista').trim();
  const ant = String(series.antagonista || 'Il nemico').trim();
  const amb = String(series.ambientazione || 'la città').trim();
  const lugar = findCity(amb);
  const alleati = (series.personaggi || []).filter((p) => p.ruolo === 'alleato').map((p) => p.nome);
  const alleato1 = alleati[0] || 'Sara';
  const alleato2 = alleati[1] || 'Marco';

  const prev = (series.episodi || []).find((e) => e.numero === numero - 1);
  const isFirst = numero === 1;
  const isLast = numero >= series.episodiPrevisti;
  const isClimax = !isFirst && !isLast && numero === series.episodiPrevisti - 1;

  const titoli = isLast
    ? [`La resa dei conti`, `L'ultima battaglia di ${prot}`, `${prot} decide`, `Alba su ${lugar}`]
    : isFirst
      ? [`L'inizio`, `Il risveglio di ${lugar}`, `Primo contatto`, `${ant} colpisce`]
      : isClimax
        ? [`Sotto assedio`, `Il piano di ${ant}`, `Senza via di fuga`, `Il momento della verità`]
        : [`Scontro a ${lugar}`, `La trappola di ${ant}`, `Segnali nel buio`, `Un alleato inatteso`, `Il prezzo del coraggio`];

  const luoghi = [
    `Centro di ${lugar}`,
    `Quartier generale`,
    `Periferia di ${lugar}`,
    `Nascondiglio di ${ant}`,
    `Tetti di ${lugar}`,
    `Sala comandi`,
  ];

  const inizioTesto = isFirst
    ? [
      `${lugar} si sveglia sotto un cielo strano. ${prot} sente un rumore lontano e capisce che qualcosa sta arrivando.`,
      `È una giornata tranquilla a ${lugar}, fino a quando ${prot} nota un dettaglio impossibile da ignorare.`,
    ]
    : [
      `${prot} non ha dormito. Le parole dell'ultimo scontro gli risuonano in testa mentre ${ant} prepara la mossa successiva.`,
      `Dopo quanto è successo, ${prot} sa che il tempo sta per scadere. ${lugar} trattiene il fiato.`,
    ];

  const scena2Testo = [
    `${ant} compare all'improvviso. L'aria si fa pesante e ogni via di fuga sembra chiusa. ${prot} stringe i pugni.`,
    `Il piano di ${ant} entra nel vivo. ${prot} capisce di essere caduto in una trappola, ma rifiuta di arrendersi.`,
    `${alleato1} avvista un segnale: è ${ant}. La minaccia è più vicina di quanto pensassero.`,
  ];

  const scena3Testo = isClimax
    ? `${prot} scopre il punto debole di ${ant}. Per colpirlo, però, dovrà rischiare tutto e fidarsi dei suoi alleati.`
    : isLast
      ? `${prot} e ${ant} si affrontano faccia a faccia. Non ci sono più bugie né nascondigli: solo una scelta.`
      : `${alleato2} trova una pista decisiva. ${prot} la segue, sapendo che ${ant} lo sta osservando.`;

  const finali = isLast
    ? [
      `${lugar} è salva, ma mentre tutti festeggiano, ${prot} scorge un segnale luminoso all'orizzonte.`,
      `La battaglia è finita. ${ant} è sconfitto, eppure una promessa sussurrata fa capire che la storia non è davvero conclusa.`,
    ]
    : isClimax
      ? [
        `${ant} sta per sferrare il colpo finale e ${prot} ha un solo secondo per decidere.`,
        `La trappola si chiude: ${prot} è solo, e ${ant} sorride.`,
      ]
      : [
        `Sullo schermo appare un messaggio: «Non è finita». Poi il buio.`,
        `${ant} ride nel buio: «Il prossimo colpo sarà il tuo, ${prot}».`,
        `Una porta si apre cigolando. Chi entra non è chi ${prot} si aspettava.`,
      ];

  const scene = [
    {
      luogo: pick(rng, luoghi),
      testo: pick(rng, inizioTesto),
      battute: [
        { personaggio: prot, testo: pick(rng, [`Non possiamo restare fermi. Dobbiamo muoverci adesso.`, `Se ${ant} è davvero qui, voglio guardarlo in faccia.`, `Non ho paura. Non più.`]) },
        { personaggio: alleato1, testo: pick(rng, [`Ho un piano. Però ti servirà tutto il coraggio che hai.`, `Ho raccolto i dati: ${ant} sta per colpire di nuovo.`, `Dimmi solo dove andare. Io ci sto.`]) },
      ],
    },
    {
      luogo: pick(rng, luoghi),
      testo: pick(rng, scena2Testo),
      battute: [
        { personaggio: ant, testo: pick(rng, [`Tu non hai idea di cosa stia arrivando, ${prot}.`, `Arrenditi e forse ti risparmierò.`, `Il mio piano è già in moto. Non puoi fermarlo.`]) },
        { personaggio: prot, testo: pick(rng, [`Provalo.`, `Non oggi, ${ant}. Non qui.`, `Finché respiro, io non mi arrendo.`]) },
      ],
    },
    {
      luogo: pick(rng, luoghi),
      testo: pick(rng, scena3Testo),
      battute: [
        { personaggio: alleato2, testo: pick(rng, [`Ho trovato qualcosa. Non ti piacerà.`, `Se andiamo adesso, abbiamo ancora una possibilità.`, `Guarda bene: il punto debole è davanti a noi.`]) },
        { personaggio: prot, testo: pick(rng, [`Allora andiamo. Fino in fondo.`, `Avvisate tutti: è il momento.`, `Qualunque cosa accada, non tornate indietro.`]) },
      ],
    },
  ];

  if (prev && prev.finale && !isFirst) {
    scene[0].testo = `${prev.finale} ${scene[0].testo}`;
  }

  return {
    titolo: pick(rng, titoli),
    sinossi: isLast
      ? `Lo scontro decisivo tra ${prot} e ${ant} arriva al punto di rottura.`
      : isFirst
        ? `${prot} scopre che ${ant} è una minaccia reale per ${lugar}.`
        : `${prot} e i suoi alleati corrono contro il tempo per fermare ${ant}.`,
    scene,
    finale: pick(rng, finali),
  };
}

// Testo semplice di un episodio, usato per copiare o scaricare.
export function episodeToText(series, ep) {
  const rows = [];
  rows.push(`${series.titolo} — Episodio ${ep.numero}: ${ep.titolo}`);
  rows.push('');
  if (ep.sinossi) rows.push(ep.sinossi);
  rows.push('');
  ep.scene.forEach((sc, i) => {
    rows.push(`SCENA ${i + 1} — ${sc.luogo}`);
    rows.push('');
    rows.push(sc.testo);
    rows.push('');
    sc.battute.forEach((b) => rows.push(`${b.personaggio}: «${b.testo}»`));
    rows.push('');
  });
  rows.push('CONTINUA...');
  rows.push(ep.finale);
  rows.push('');
  return rows.join('\n');
}
