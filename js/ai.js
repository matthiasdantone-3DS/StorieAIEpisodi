// Client per il servizio IA gratuito e senza chiave di Pollinations.
// Nessuna chiave o segreto: l'endpoint pubblico "classic" funziona senza account.
// Limite del servizio gratuito: una richiesta ogni 45 secondi per indirizzo IP.

const ENDPOINT = 'https://text.pollinations.ai/openai';
const MODEL = 'openai-fast';
const COOLDOWN_KEY = 'sae:cooldown:v1';
export const FREE_COOLDOWN_MS = 45000;

export class AIError extends Error {
  constructor(code, message, seconds = 0) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.seconds = seconds;
  }
}

export function cooldownRemaining() {
  const until = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function setCooldown(seconds) {
  localStorage.setItem(COOLDOWN_KEY, String(Date.now() + Math.max(0, seconds) * 1000));
}

function setCooldownFromNow(ms = FREE_COOLDOWN_MS) {
  localStorage.setItem(COOLDOWN_KEY, String(Date.now() + ms));
}

export function clearCooldown() {
  localStorage.removeItem(COOLDOWN_KEY);
}

function releaseCooldown() {
  localStorage.removeItem(COOLDOWN_KEY);
}

// Estrae un oggetto JSON da una risposta che può contenere testo o ```json ... ```.
function extractJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const slice = t.slice(start, end + 1);
  try { return JSON.parse(slice); } catch { /* riprova sotto */ }
  try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch { /* niente da fare */ }
  return null;
}

async function callAI(messages, { maxTokens = 1200, temperature = 0.85 } = {}) {
  const wait = cooldownRemaining();
  if (wait > 0) {
    throw new AIError('cooldown', `Il servizio IA gratuito permette una richiesta ogni 45 secondi. Riprova tra ${wait} secondi oppure usa il motore locale.`, wait);
  }
  // Prenotiamo lo spazio prima della richiesta, così due clic veloci non partono insieme.
  setCooldownFromNow(FREE_COOLDOWN_MS);

  let res;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 80000);
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens, temperature }),
      signal: controller.signal,
    });
  } catch {
    releaseCooldown();
    throw new AIError('network', 'Impossibile contattare il servizio IA. Controlla la connessione a Internet e riprova.');
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 402 || res.status === 429) {
    const retryAfter = parseInt(res.headers.get('Retry-After') || '45', 10);
    const secs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 45;
    setCooldown(secs);
    throw new AIError('cooldown', `Il servizio gratuito chiede di aspettare ${secs} secondi prima della prossima richiesta. Puoi usare il motore locale mentre aspetti.`, secs);
  }
  if (!res.ok) {
    releaseCooldown();
    throw new AIError('server', `Il servizio IA non è disponibile in questo momento (errore ${res.status}). Riprova tra poco o usa il motore locale.`);
  }

  let data;
  try {
    data = await res.json();
  } catch {
    releaseCooldown();
    throw new AIError('parse', 'La risposta del servizio IA non è leggibile. Riprova.');
  }
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content || typeof content !== 'string') {
    releaseCooldown();
    throw new AIError('parse', 'Il servizio IA ha restituito una risposta vuota. Riprova.');
  }
  // Il limite parte da quando la richiesta è terminata.
  setCooldownFromNow(FREE_COOLDOWN_MS);
  return content;
}

function cleanText(value, maxLen = 1200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function buildSeriesMessages(form) {
  const system = [
    'Sei lo showrunner di una serie a episodi in lingua italiana.',
    'Rispondi SOLO con un oggetto JSON valido, senza markdown e senza testo fuori dal JSON.',
    'Schema esatto: {"titolo":"...","logline":"max 25 parole","sinossi":"max 70 parole","arco":"max 30 parole sull\'arco della stagione","personaggi":[{"nome":"...","ruolo":"protagonista","descrizione":"max 20 parole"}]}',
    'In "personaggi" metti esattamente 4 personaggi: il protagonista, l\'antagonista e due alleati. Ruoli ammessi: protagonista, antagonista, alleato.',
    'Titolo breve e forte. Tutto in italiano.',
  ].join(' ');

  const user = [
    `Idea: ${form.idea}`,
    `Genere: ${form.genere}`,
    `Tono: ${form.tono}`,
    `Protagonista: ${form.protagonista}`,
    `Antagonista: ${form.antagonista}`,
    `Ambientazione: ${form.ambientazione}`,
    `Numero di episodi previsti: ${form.episodi}`,
    'Crea la bibbia della serie.',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function buildEpisodeMessages(series, numero) {
  const system = [
    'Sei lo sceneggiatore di una serie a episodi in lingua italiana.',
    'Rispondi SOLO con un oggetto JSON valido, senza markdown e senza testo fuori dal JSON.',
    'Schema esatto: {"titolo":"...","sinossi":"max 30 parole","scene":[{"luogo":"...","testo":"narrazione max 55 parole","battute":[{"personaggio":"...","testo":"max 25 parole"}]}],"finale":"frase di suspense max 25 parole"}',
    'Scrivi esattamente 3 scene, ognuna con 2 battute. Usa solo i personaggi della serie.',
    'La narrazione è al presente, stile cinematografico. Non ripetere situazioni già successe.',
    'Tutto in italiano.',
  ].join(' ');

  const cast = (series.personaggi || [])
    .map((p) => `${p.nome} (${p.ruolo}): ${p.descrizione || ''}`)
    .join('; ');

  const prev = (series.episodi || [])
    .map((e) => `Ep ${e.numero} "${e.titolo}": ${e.sinossi} [Finale: ${e.finale}]`)
    .join('\n') || 'Nessun episodio precedente: questo è il primo.';

  const isLast = numero >= series.episodiPrevisti;
  const stage = numero === 1
    ? 'Primo episodio: presenta il mondo, il protagonista, la minaccia e chiudi con un gancio.'
    : isLast
      ? 'Episodio finale: risolvi il conflitto principale, con un colpo di scena e un finale soddisfacente ma aperto a un seguito.'
      : 'Episodio di mezzo: alza la posta in gioco, rivela un dettaglio nuovo e chiudi con un cliffhanger.';

  const user = [
    `Serie: "${series.titolo}"`,
    `Genere: ${series.genere} · Tono: ${series.tono}`,
    `Ambientazione: ${series.ambientazione}`,
    `Logline: ${series.logline}`,
    `Sinossi: ${series.sinossi}`,
    `Arco della stagione: ${series.arco}`,
    `Personaggi: ${cast}`,
    `Episodi precedenti:\n${prev}`,
    `Scrivi l'episodio ${numero} di ${series.episodiPrevisti}. ${stage} Scegli un titolo diverso da quelli già usati.`,
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function normalizeBible(raw, form) {
  const personaggi = Array.isArray(raw.personaggi)
    ? raw.personaggi
      .filter((p) => p && (p.nome || p.descrizione))
      .slice(0, 6)
      .map((p) => ({
        nome: cleanText(p.nome || 'Sconosciuto', 60),
        ruolo: /protagonista/i.test(p.ruolo) ? 'protagonista' : /antagonista/i.test(p.ruolo) ? 'antagonista' : 'alleato',
        descrizione: cleanText(p.descrizione, 200),
      }))
    : [];

  const hasProt = personaggi.some((p) => p.nome.toLowerCase() === form.protagonista.toLowerCase());
  if (!hasProt) personaggi.unshift({ nome: form.protagonista, ruolo: 'protagonista', descrizione: 'Il protagonista della storia.' });
  const hasAnt = personaggi.some((p) => p.nome.toLowerCase() === form.antagonista.toLowerCase());
  if (!hasAnt) personaggi.unshift({ nome: form.antagonista, ruolo: 'antagonista', descrizione: 'La minaccia da affrontare.' });

  return {
    titolo: cleanText(raw.titolo, 80) || `${form.protagonista} contro ${form.antagonista}`,
    logline: cleanText(raw.logline, 240) || `${form.protagonista} deve fermare ${form.antagonista} a ${form.ambientazione}.`,
    sinossi: cleanText(raw.sinossi, 700) || form.idea,
    arco: cleanText(raw.arco, 300) || `In ${form.episodi} episodi, ${form.protagonista} affronta ${form.antagonista} fino alla resa dei conti.`,
    personaggi: personaggi.slice(0, 5),
  };
}

function normalizeEpisode(raw, numero) {
  const scene = Array.isArray(raw.scene) ? raw.scene : [];
  const scenePulite = scene
    .filter((s) => s && (s.testo || s.luogo || (Array.isArray(s.battute) && s.battute.length)))
    .slice(0, 6)
    .map((s) => ({
      luogo: cleanText(s.luogo || 'Interno, notte', 100),
      testo: cleanText(s.testo, 1400),
      battute: (Array.isArray(s.battute) ? s.battute : [])
        .filter((b) => b && b.testo)
        .slice(0, 5)
        .map((b) => ({ personaggio: cleanText(b.personaggio || 'Voce', 60), testo: cleanText(b.testo, 400) })),
    }));

  if (!scenePulite.length) return null;

  return {
    titolo: cleanText(raw.titolo, 100) || `Episodio ${numero}`,
    sinossi: cleanText(raw.sinossi, 400) || 'Un nuovo capitolo della storia.',
    scene: scenePulite,
    finale: cleanText(raw.finale, 400) || 'La storia continua...',
  };
}

export async function generateSeriesBible(form) {
  const content = await callAI(buildSeriesMessages(form), { maxTokens: 800, temperature: 0.9 });
  const raw = extractJson(content);
  if (!raw) throw new AIError('parse', 'L\'IA ha risposto in un formato inatteso. Riprova o usa il motore locale.');
  return normalizeBible(raw, form);
}

export async function generateEpisode(series, numero) {
  const content = await callAI(buildEpisodeMessages(series, numero), { maxTokens: 1300, temperature: 0.9 });
  const raw = extractJson(content);
  if (!raw) throw new AIError('parse', 'L\'IA ha risposto in un formato inatteso. Riprova o usa il motore locale.');
  const episode = normalizeEpisode(raw, numero);
  if (!episode) throw new AIError('parse', 'L\'IA non ha scritto scene valide. Riprova o usa il motore locale.');
  return episode;
}
