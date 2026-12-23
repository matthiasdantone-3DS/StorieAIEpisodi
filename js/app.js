// Storie AI Episodi — applicazione a pagina singola (vanilla JS, moduli ES).
// Nessuna chiave o segreto: l'IA è il servizio pubblico gratuito Pollinations.

import * as auth from './auth.js';
import * as store from './store.js';
import * as ai from './ai.js';
import { generateLocalBible, generateLocalEpisode, episodeToText } from './local-engine.js';
import {
  $, $$, esc, toast, coverGradient, formatDate, formatClock,
  download, copyText, safeFilename,
} from './ui.js';

const main = $('#main');
const nav = $('#nav');

let authMode = 'login';
let ticker = null;
let createBusy = false;
let epState = { seriesId: null, busy: false, error: null };

const PRESETS = [
  {
    nome: 'Mech vs Aliens', emoji: '🤖', genere: 'Fantascienza', tono: 'Epico',
    idea: 'Un giovane pilota di mech difende la sua città di montagna da un\'invasione di alieni guidati da una regina spietata.',
    protagonista: 'Luca Riva', antagonista: 'Regina Xarn', ambientazione: 'Trento, futuro 2087', episodi: 6,
  },
  {
    nome: 'Detective del tempo', emoji: '🕵️', genere: 'Mistero', tono: 'Misterioso',
    idea: 'Una detective di Trento viaggia indietro nel tempo per fermare un ladro che ruba momenti storici.',
    protagonista: 'Marta Conti', antagonista: 'Il Collezionista', ambientazione: 'Trento e il Rinascimento', episodi: 4,
  },
  {
    nome: 'Accademia di magia', emoji: '🐉', genere: 'Fantasy', tono: 'Avventuroso',
    idea: 'Una studentessa scopre di poter parlare con i draghi e deve salvare la scuola dalla maledizione del preside.',
    protagonista: 'Elisa Vento', antagonista: 'Preside Corvo', ambientazione: 'Accademia di Valcorvo', episodi: 5,
  },
  {
    nome: 'Stazione orbitale', emoji: '🚀', genere: 'Fantascienza', tono: 'Dark',
    idea: 'L\'equipaggio di una stazione spaziale riceve un segnale da una nave scomparsa da cento anni.',
    protagonista: 'Capitano Dario Neri', antagonista: 'L\'IA NEMESIS', ambientazione: 'Stazione orbitale Kepler-9', episodi: 4,
  },
];

const GENRES = ['Fantascienza', 'Azione e avventura', 'Fantasy', 'Mistero', 'Horror', 'Commedia'];
const TONES = ['Epico', 'Avventuroso', 'Dark', 'Divertente', 'Misterioso', 'Emozionante'];
const GENRE_EMOJI = {
  'Fantascienza': '🤖', 'Azione e avventura': '⚔️', 'Fantasy': '🐉',
  'Mistero': '🕵️', 'Horror': '👁️', 'Commedia': '🎭',
};

/* ------------------------------- Router ------------------------------- */

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!parts.length) return { name: 'home' };
  if (parts[0] === 'accedi') return { name: 'auth' };
  if (parts[0] === 'libreria') return { name: 'library' };
  if (parts[0] === 'nuova') return { name: 'new' };
  if (parts[0] === 'account') return { name: 'account' };
  if (parts[0] === 'serie' && parts[1]) {
    const id = decodeURIComponent(parts[1]);
    if (parts[2] === 'ep' && parts[3]) return { name: 'reader', id, n: Number(parts[3]) };
    return { name: 'series', id };
  }
  return { name: 'home' };
}

function renderNav() {
  const user = auth.getCurrentUser();
  const route = parseRoute();
  const link = (href, label, active) =>
    `<a class="nav-link${active ? ' active' : ''}" href="${href}">${esc(label)}</a>`;
  nav.innerHTML = [
    link('#/libreria', 'Libreria', route.name === 'library'),
    link('#/nuova', 'Nuova serie', route.name === 'new'),
    user
      ? link('#/account', user.username, route.name === 'account')
      : link('#/accedi', 'Accedi', route.name === 'auth'),
  ].join('');
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function render() {
  if (ticker) { clearInterval(ticker); ticker = null; }
  renderNav();
  const r = parseRoute();
  if (r.name === 'auth') viewAuth();
  else if (r.name === 'library') viewLibrary();
  else if (r.name === 'new') viewNew();
  else if (r.name === 'series') viewSeries(r.id);
  else if (r.name === 'reader') viewReader(r.id, r.n);
  else if (r.name === 'account') viewAccount();
  else viewLanding();
  window.scrollTo(0, 0);
}

/* --------------------------- Stato "in attesa" -------------------------- */

function updateCooldownUI() {
  const s = ai.cooldownRemaining();
  $$('[data-cooldown-label]').forEach((el) => {
    if (s > 0) {
      el.hidden = false;
      el.textContent = ` · tra ${formatClock(s)}`;
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  });
  $$('button[data-needs-ai]').forEach((btn) => {
    if (btn.dataset.busy === '1') { btn.disabled = true; return; }
    btn.disabled = s > 0;
    btn.classList.toggle('is-waiting', s > 0);
  });
  if (ticker && s <= 0) { clearInterval(ticker); ticker = null; }
}

function startTicker() {
  if (ticker) clearInterval(ticker);
  ticker = setInterval(updateCooldownUI, 500);
  updateCooldownUI();
}

function aiButtonInner(label) {
  return `<span data-btn-text>${esc(label)}</span><span class="cooldown-hint" data-cooldown-label hidden></span>`;
}

/* ------------------------------- Home -------------------------------- */

function viewLanding() {
  const user = auth.getCurrentUser();
  main.innerHTML = `
    <section class="hero">
      <img class="hero-bg" src="assets/hero.svg" alt="Un mech gigante protegge una città alpina da astronavi aliene" width="1392" height="752" fetchpriority="high">
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="hero-content">
        <p class="eyebrow">Generatore di storie a episodi con IA</p>
        <h1>Trasforma un'idea in una <span class="grad">serie a episodi</span>.</h1>
        <p class="lead">Scrivi la tua idea, per esempio <strong>«Mech vs Aliens»</strong>. L'intelligenza artificiale crea la bibbia della serie, i personaggi e gli episodi, uno alla volta. Tu leggi, su telefono o sul computer.</p>
        <div class="btn-row">
          <a class="btn btn-primary btn-lg" href="#/nuova">Crea una serie</a>
          <a class="btn btn-ghost btn-lg" href="#/libreria">${user ? 'Apri la libreria' : 'Prova senza account'}</a>
        </div>
        <ul class="hero-points">
          <li>Nessuna chiave o segreto nel browser</li>
          <li>Password salvate solo come hash Argon2id</li>
          <li>Motore locale incluso se l'IA non risponde</li>
        </ul>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <p class="eyebrow">Come funziona</p>
        <h2>Dall'idea alla serie in tre passi</h2>
      </div>
      <div class="steps">
        <article class="card step">
          <span class="step-n" aria-hidden="true">1</span>
          <h3>Descrivi l'idea</h3>
          <p>Scegli genere, tono, protagonista, antagonista e ambientazione. Oppure parti da un esempio come Mech vs Aliens.</p>
        </article>
        <article class="card step">
          <span class="step-n" aria-hidden="true">2</span>
          <h3>L'IA scrive la serie</h3>
          <p>In pochi secondi ottieni titolo, trama, arco della stagione e personaggi. Poi generi ogni episodio con scene, dialoghi e finale.</p>
        </article>
        <article class="card step">
          <span class="step-n" aria-hidden="true">3</span>
          <h3>Leggi e continua</h3>
          <p>Apri gli episodi in un lettore pulito, copia il testo o scaricalo. Ogni puntata finisce con un gancio per la successiva.</p>
        </article>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <p class="eyebrow">Funzioni principali</p>
        <h2>Pensata per funzionare davvero</h2>
      </div>
      <div class="features">
        <article class="card feature">
          <span class="feature-ico" aria-hidden="true">🎬</span>
          <h3>Serie a episodi</h3>
          <p>Scegli da 3 a 8 episodi. Ogni puntata ha titolo, sinossi, tre scene con dialoghi e un cliffhanger. L'IA ricorda cosa è successo prima.</p>
        </article>
        <article class="card feature">
          <span class="feature-ico" aria-hidden="true">🔐</span>
          <h3>Account sicuro</h3>
          <p>Registrati con nome utente e password. La password non viene mai salvata: solo un hash Argon2id con sale casuale. Puoi anche provare come ospite.</p>
        </article>
        <article class="card feature">
          <span class="feature-ico" aria-hidden="true">🧩</span>
          <h3>Motore locale di riserva</h3>
          <p>Se l'IA gratuita è occupata o hai finito le richieste del giorno, il motore locale scrive l'episodio subito, senza connessione.</p>
        </article>
        <article class="card feature">
          <span class="feature-ico" aria-hidden="true">📱</span>
          <h3>Telefono e computer</h3>
          <p>Interfaccia leggibile su ogni schermo, lettore con caratteri comodi, copia e download del testo in un tocco.</p>
        </article>
      </div>
    </section>

    <section class="section">
      <div class="card showcase">
        <div class="showcase-cover" style="--cover:linear-gradient(135deg,#0ea5e9,#7c3aed)">
          <span class="series-emoji" aria-hidden="true">🤖</span>
          <span class="series-count">Esempio</span>
        </div>
        <div class="showcase-body">
          <p class="eyebrow">Esempio di serie</p>
          <h2>Mech vs Aliens</h2>
          <p class="muted"><strong>Episodio 1 · L'attacco di Trento</strong></p>
          <p>Luca sale sul suo mech mentre il cielo sopra Trento si oscura. La Regina Xarn è arrivata, e la città ha bisogno di un eroe.</p>
          <a class="btn btn-primary" href="#/nuova">Crea una serie così</a>
        </div>
      </div>
    </section>
  `;
}

/* ------------------------------- Accesso ------------------------------- */

function viewAuth() {
  if (auth.getCurrentUser()) { location.hash = '#/libreria'; return; }
  const isLogin = authMode === 'login';
  main.innerHTML = `
    <section class="narrow">
      <div class="card auth-card">
        <h1>${isLogin ? 'Bentornato' : 'Crea il tuo account'}</h1>
        <p class="muted">${isLogin ? 'Accedi per ritrovare le tue serie.' : 'Le serie restano salvate in questo browser, nel tuo profilo.'}</p>
        <div class="tabs" role="tablist" aria-label="Accedi o registrati">
          <button type="button" role="tab" aria-selected="${isLogin}" class="tab${isLogin ? ' active' : ''}" data-auth-tab="login">Accedi</button>
          <button type="button" role="tab" aria-selected="${!isLogin}" class="tab${!isLogin ? ' active' : ''}" data-auth-tab="register">Registrati</button>
        </div>
        <form id="auth-form" class="form" novalidate>
          <div class="field">
            <label for="auth-username">Nome utente</label>
            <input id="auth-username" name="username" autocomplete="username" required minlength="3" maxlength="20" placeholder="es. matthias">
          </div>
          <div class="field">
            <label for="auth-password">Password</label>
            <input id="auth-password" name="password" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required minlength="8" maxlength="128" placeholder="${isLogin ? 'La tua password' : 'Almeno 8 caratteri, con lettere e numeri'}">
            ${isLogin ? '' : '<p class="hint">La password non viene salvata: conserviamo solo un hash Argon2id con sale casuale.</p>'}
          </div>
          <p id="auth-error" class="form-error" role="alert" hidden></p>
          <button class="btn btn-primary btn-block" type="submit" id="auth-submit">${isLogin ? 'Accedi' : 'Crea account'}</button>
        </form>
        <div class="divider"><span>oppure</span></div>
        <a class="btn btn-ghost btn-block" href="#/libreria">Continua come ospite</a>
        <p class="hint center">In modalità ospite le serie restano solo su questo dispositivo. Se crei un account dopo, le serie da ospite passano al tuo profilo.</p>
      </div>
    </section>
  `;

  $$('[data-auth-tab]', main).forEach((btn) => {
    btn.addEventListener('click', () => {
      authMode = btn.dataset.authTab;
      viewAuth();
    });
  });

  const form = $('#auth-form', main);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('#auth-username', form).value.trim();
    const password = $('#auth-password', form).value;
    const errEl = $('#auth-error', form);
    const submit = $('#auth-submit', form);
    const showErr = (msg) => { errEl.textContent = msg; errEl.hidden = false; };
    errEl.hidden = true;

    const nameErr = auth.validateUsername(username);
    if (nameErr) { showErr(nameErr); return; }
    const pwErr = isLogin ? (password ? '' : 'Inserisci la password.') : auth.validatePassword(password);
    if (pwErr) { showErr(pwErr); return; }

    submit.disabled = true;
    submit.textContent = isLogin ? 'Accesso in corso...' : 'Creo l\'account...';
    try {
      if (isLogin) {
        const user = await auth.login(username, password);
        toast(`Bentornato, ${user.username}!`, 'success');
      } else {
        const hadGuest = (() => {
          try { return (JSON.parse(localStorage.getItem('sae:data:guest') || 'null')?.series || []).length > 0; } catch { return false; }
        })();
        const user = await auth.register(username, password, { migrateGuest: true });
        toast(hadGuest ? `Account creato, ${user.username}! Le serie da ospite sono nel tuo profilo.` : `Account creato, ${user.username}!`, 'success');
      }
      location.hash = '#/libreria';
    } catch (err) {
      showErr(err.message || 'Si è verificato un errore. Riprova.');
      submit.disabled = false;
      submit.textContent = isLogin ? 'Accedi' : 'Crea account';
    }
  });
}

/* ------------------------------- Libreria ------------------------------- */

function seriesCard(s) {
  const eps = s.episodi || [];
  const done = eps.length;
  const total = s.episodiPrevisti || 0;
  const stato = done === 0 ? 'Da iniziare' : done >= total ? 'Completata' : 'In corso';
  return `
    <a class="series-card card" href="#/serie/${encodeURIComponent(s.id)}">
      <div class="series-cover" style="--cover:${coverGradient(s.id + s.titolo)}">
        <span class="series-genre">${esc(s.genere)}</span>
        <span class="series-emoji" aria-hidden="true">${GENRE_EMOJI[s.genere] || '📖'}</span>
        <span class="series-count">${done}/${total} episodi</span>
      </div>
      <div class="series-body">
        <h3>${esc(s.titolo)}</h3>
        <p>${esc(s.logline)}</p>
        <div class="series-meta"><span>${stato}</span><span>${esc(formatDate(s.creatoIl))}</span></div>
      </div>
    </a>`;
}

function viewLibrary() {
  const user = auth.getCurrentUser();
  const series = store.listSeries();
  main.innerHTML = `
    <section class="page-head">
      <div>
        <p class="eyebrow">${user ? `Profilo di ${esc(user.username)}` : 'Modalità ospite'}</p>
        <h1>La tua libreria</h1>
        <p class="muted">${series.length === 0 ? 'Qui troverai le serie che crei.' : `${series.length} ${series.length === 1 ? 'serie salvata' : 'serie salvate'} su questo dispositivo.`}</p>
      </div>
      <a class="btn btn-primary" href="#/nuova">+ Nuova serie</a>
    </section>

    ${!user ? `
      <div class="notice">
        <p><strong>Stai usando la modalità ospite.</strong> Le serie restano solo su questo dispositivo. <a href="#/accedi">Crea un account</a> per salvarle nel tuo profilo (le serie attuali vengono spostate).</p>
      </div>` : ''}

    ${series.length === 0 ? `
      <div class="card empty">
        <span class="empty-ico" aria-hidden="true">🎬</span>
        <h2>Nessuna serie, per ora</h2>
        <p>Parti da un esempio come <strong>Mech vs Aliens</strong> oppure inventa la tua idea. Ci vogliono meno di 30 secondi.</p>
        <div class="btn-row center">
          <a class="btn btn-primary" href="#/nuova">Crea la prima serie</a>
        </div>
      </div>` : `
      <div class="series-grid">${series.map(seriesCard).join('')}</div>`}
  `;
}

/* ----------------------------- Nuova serie ----------------------------- */

function newFormHTML() {
  const opts = (list, selected) => list.map((v) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
  return `
    <section class="page-head">
      <div>
        <p class="eyebrow">Nuova serie</p>
        <h1>Inventa la prossima serie</h1>
        <p class="muted">Descrivi l'idea. L'IA prepara titolo, trama e personaggi; gli episodi li generi uno alla volta.</p>
      </div>
    </section>

    <div class="presets-wrap">
      <p class="presets-title">Parti da un esempio</p>
      <div class="presets" role="group" aria-label="Esempi rapidi">
        ${PRESETS.map((p, i) => `
          <button type="button" class="preset" data-preset="${i}">
            <span class="preset-emoji" aria-hidden="true">${p.emoji}</span>
            <span><strong>${esc(p.nome)}</strong><small>${esc(p.genere)} · ${p.episodi} episodi</small></span>
          </button>`).join('')}
      </div>
    </div>

    <form id="new-series-form" class="card form-card" novalidate>
      <div class="field">
        <label for="f-idea">La tua idea</label>
        <textarea id="f-idea" name="idea" rows="3" maxlength="400" required placeholder="Es. Un giovane pilota di mech difende la sua città da un'invasione di alieni..."></textarea>
        <p class="hint">Una o due frasi su cosa succede nella storia. Massimo 400 caratteri.</p>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="f-genere">Genere</label>
          <select id="f-genere" name="genere">${opts(GENRES, 'Fantascienza')}</select>
        </div>
        <div class="field">
          <label for="f-tono">Tono</label>
          <select id="f-tono" name="tono">${opts(TONES, 'Epico')}</select>
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="f-protagonista">Protagonista</label>
          <input id="f-protagonista" name="protagonista" maxlength="60" required placeholder="Es. Luca Riva">
        </div>
        <div class="field">
          <label for="f-antagonista">Antagonista</label>
          <input id="f-antagonista" name="antagonista" maxlength="60" required placeholder="Es. Regina Xarn">
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="f-ambientazione">Ambientazione</label>
          <input id="f-ambientazione" name="ambientazione" maxlength="80" required placeholder="Es. Trento, futuro 2087">
        </div>
        <div class="field">
          <label for="f-episodi">Numero di episodi</label>
          <select id="f-episodi" name="episodi">
            ${[3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}"${n === 5 ? ' selected' : ''}>${n} episodi</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="create-status" class="create-status" aria-live="polite"></div>
      <div class="form-actions">
        <button type="submit" id="create-submit" class="btn btn-primary btn-lg" data-needs-ai>${aiButtonInner('Crea la serie con l\'IA')}</button>
        <button type="button" id="create-local" class="btn btn-ghost btn-lg">Crea con il motore locale (senza IA)</button>
      </div>
      <p class="hint">Il servizio IA gratuito accetta una richiesta ogni 45 secondi. La prima richiesta è subito disponibile. Gli episodi si generano dopo, dalla pagina della serie.</p>
    </form>
  `;
}

function readNewForm() {
  const val = (id) => {
    const el = $('#' + id);
    return el ? String(el.value).trim() : '';
  };
  return {
    idea: val('f-idea'),
    genere: val('f-genere'),
    tono: val('f-tono'),
    protagonista: val('f-protagonista'),
    antagonista: val('f-antagonista'),
    ambientazione: val('f-ambientazione'),
    episodi: Number(val('f-episodi')) || 5,
  };
}

function validateNewForm(data) {
  if (data.idea.length < 10) return { field: 'f-idea', msg: 'Scrivi un\'idea di almeno 10 caratteri.' };
  if (data.idea.length > 400) return { field: 'f-idea', msg: 'L\'idea è troppo lunga: massimo 400 caratteri.' };
  if (data.protagonista.length < 2) return { field: 'f-protagonista', msg: 'Scrivi il nome del protagonista.' };
  if (data.antagonista.length < 2) return { field: 'f-antagonista', msg: 'Scrivi il nome dell\'antagonista.' };
  if (data.ambientazione.length < 2) return { field: 'f-ambientazione', msg: 'Scrivi dove è ambientata la storia.' };
  return null;
}

function setNewFormBusy(busy) {
  const form = $('#new-series-form');
  if (!form) return;
  $$('input, select, textarea', form).forEach((el) => { el.disabled = busy; });
  const submit = $('#create-submit', form);
  const local = $('#create-local', form);
  if (local) local.disabled = busy;
  if (busy) {
    submit.dataset.busy = '1';
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner" aria-hidden="true"></span> L\'IA sta scrivendo la serie...';
  } else {
    delete submit.dataset.busy;
    submit.innerHTML = aiButtonInner('Crea la serie con l\'IA');
  }
}

function buildSeries(data, bible, engine) {
  return {
    id: store.newId('serie'),
    titolo: bible.titolo,
    logline: bible.logline,
    sinossi: bible.sinossi,
    arco: bible.arco,
    personaggi: bible.personaggi,
    idea: data.idea,
    genere: data.genere,
    tono: data.tono,
    protagonista: data.protagonista,
    antagonista: data.antagonista,
    ambientazione: data.ambientazione,
    episodiPrevisti: data.episodi,
    episodi: [],
    motoreBibbia: engine,
    stato: 'in corso',
    creatoIl: new Date().toISOString(),
  };
}

function showCreateError(err) {
  const status = $('#create-status');
  if (!status) return;
  status.innerHTML = `
    <div class="alert alert-error" role="alert">
      <strong>Non è stato possibile usare l'IA.</strong> ${esc(err.message || 'Errore imprevisto.')}
    </div>
    <div class="btn-row">
      <button type="button" class="btn btn-primary" id="create-retry" data-needs-ai>${aiButtonInner('Riprova con l\'IA')}</button>
      <button type="button" class="btn btn-ghost" id="create-fallback">Crea con il motore locale (senza IA)</button>
    </div>`;
  const data = readNewForm();
  const retry = $('#create-retry', status);
  const fallback = $('#create-fallback', status);
  const submit = $('#create-submit');
  const local = $('#create-local');
  if (submit) submit.disabled = true;
  if (local) local.disabled = true;
  retry.addEventListener('click', () => createSeriesAI(data));
  fallback.addEventListener('click', () => createSeriesLocal(data));
  startTicker();
}

async function createSeriesAI(data) {
  if (createBusy) return;
  const problem = validateNewForm(data);
  if (problem) {
    const status = $('#create-status');
    if (status) status.innerHTML = `<p class="form-error" role="alert">${esc(problem.msg)}</p>`;
    const field = $('#' + problem.field);
    if (field) field.focus();
    return;
  }
  createBusy = true;
  setNewFormBusy(true);
  const status = $('#create-status');
  status.innerHTML = '<p class="status-line"><span class="spinner" aria-hidden="true"></span> Creo titolo, trama e personaggi. Di solito servono 5-20 secondi...</p>';

  try {
    const bible = await ai.generateSeriesBible(data);
    const series = buildSeries(data, bible, 'ia');
    store.addSeries(series);
    createBusy = false;
    toast('Serie creata! Ora generi il primo episodio.', 'success');
    navigate('#/serie/' + encodeURIComponent(series.id));
  } catch (err) {
    createBusy = false;
    setNewFormBusy(false);
    showCreateError(err);
  }
}

function createSeriesLocal(data) {
  if (createBusy) return;
  const problem = validateNewForm(data);
  const status = $('#create-status');
  if (problem) {
    if (status) status.innerHTML = `<p class="form-error" role="alert">${esc(problem.msg)}</p>`;
    const field = $('#' + problem.field);
    if (field) field.focus();
    return;
  }
  try {
    const bible = generateLocalBible(data);
    const series = buildSeries(data, bible, 'locale');
    store.addSeries(series);
    toast('Serie creata con il motore locale (senza IA).', 'success');
    navigate('#/serie/' + encodeURIComponent(series.id));
  } catch (err) {
    if (status) status.innerHTML = `<div class="alert alert-error" role="alert">${esc(err.message || 'Errore imprevisto.')}</div>`;
  }
}

function viewNew() {
  main.innerHTML = newFormHTML();

  $$('[data-preset]', main).forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[Number(btn.dataset.preset)];
      if (!p) return;
      $('#f-idea').value = p.idea;
      $('#f-genere').value = p.genere;
      $('#f-tono').value = p.tono;
      $('#f-protagonista').value = p.protagonista;
      $('#f-antagonista').value = p.antagonista;
      $('#f-ambientazione').value = p.ambientazione;
      $('#f-episodi').value = String(p.episodi);
      $$('.preset', main).forEach((b) => b.classList.toggle('active', b === btn));
      toast(`Esempio "${p.nome}" caricato. Puoi modificare i campi.`, 'info');
    });
  });

  const form = $('#new-series-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    createSeriesAI(readNewForm());
  });
  $('#create-local').addEventListener('click', () => createSeriesLocal(readNewForm()));
  startTicker();
}

/* ------------------------------- Serie -------------------------------- */

function viewSeries(id) {
  const series = store.getSeries(id);
  if (!series) { renderNotFound('Questa serie non esiste o è stata eliminata.'); return; }
  if (epState.seriesId !== id) epState = { seriesId: id, busy: false, error: null };

  const eps = series.episodi || [];
  const done = eps.length;
  const total = series.episodiPrevisti;
  const nextN = done + 1;
  const completo = done >= total;
  const busy = epState.busy;

  const generator = completo ? `
    <div class="card done-card">
      <h3>🎉 Serie completata</h3>
      <p>Hai tutti i ${total} episodi di <strong>${esc(series.titolo)}</strong>. Rileggi la storia dalla puntata 1 oppure crea una nuova serie.</p>
      <div class="btn-row">
        <a class="btn btn-ghost" href="#/serie/${encodeURIComponent(id)}/ep/1">Leggi dall'episodio 1</a>
        <a class="btn btn-primary" href="#/nuova">Nuova serie</a>
      </div>
    </div>` : `
    <div class="card gen-card">
      <div>
        <h3>${done === 0 ? 'Genera il primo episodio' : `Genera l'episodio ${nextN}`}</h3>
        <p class="muted">${done === 0 ? 'L\'IA scrive la prima puntata della serie: titolo, tre scene, dialoghi e cliffhanger.' : 'L\'IA legge la bibbia e gli episodi precedenti, poi scrive la puntata successiva.'}</p>
      </div>
      ${epState.error ? `<div class="alert alert-error" role="alert"><strong>Non è stato possibile generare l'episodio.</strong> ${esc(epState.error)}</div>` : ''}
      <div class="btn-row">
        <button type="button" id="gen-ai" class="btn btn-primary btn-lg" data-needs-ai ${busy ? 'data-busy="1" disabled' : ''}>
          ${busy ? '<span class="spinner" aria-hidden="true"></span> L\'IA sta scrivendo l\'episodio...' : aiButtonInner(done === 0 ? 'Genera l\'episodio 1 con l\'IA' : `Genera l'episodio ${nextN} con l'IA`)}
        </button>
        <button type="button" id="gen-local" class="btn btn-ghost btn-lg" ${busy ? 'disabled' : ''}>Genera con il motore locale</button>
      </div>
      <p class="hint">Il servizio IA gratuito accetta una richiesta ogni 45 secondi per rete. Se l'attesa è lunga, il motore locale scrive l'episodio subito, senza connessione.</p>
    </div>`;

  main.innerHTML = `
    <nav class="crumb"><a class="back-link" href="#/libreria">← Libreria</a></nav>
    <section class="series-head card">
      <div class="series-hero" style="--cover:${coverGradient(series.id + series.titolo)}">
        <span class="series-emoji" aria-hidden="true">${GENRE_EMOJI[series.genere] || '📖'}</span>
      </div>
      <div class="series-head-body">
        <div class="tags">
          <span class="tag">${esc(series.genere)}</span>
          <span class="tag">${esc(series.tono)}</span>
          <span class="tag">${esc(series.ambientazione)}</span>
        </div>
        <h1>${esc(series.titolo)}</h1>
        <p class="lead-sm">${esc(series.logline)}</p>
        <div class="progress" aria-label="Avanzamento della serie">
          <div class="progress-bar" style="width:${total ? Math.round((done / total) * 100) : 0}%"></div>
        </div>
        <p class="muted progress-text">${done} di ${total} episodi generati</p>
      </div>
    </section>

    ${generator}

    <div class="two-col">
      <section class="card">
        <h2>Sinossi</h2>
        <p>${esc(series.sinossi)}</p>
        <h3>Arco della stagione</h3>
        <p>${esc(series.arco)}</p>
        <h3>La tua idea di partenza</h3>
        <p class="muted">${esc(series.idea)}</p>
      </section>
      <section class="card">
        <h2>Personaggi</h2>
        <ul class="cast">
          ${(series.personaggi || []).map((p) => `
            <li class="cast-item">
              <span class="cast-avatar role-${esc(p.ruolo)}" aria-hidden="true">${esc((p.nome || '?').charAt(0).toUpperCase())}</span>
              <div>
                <p class="cast-name">${esc(p.nome)} <span class="tag tag-small">${esc(p.ruolo)}</span></p>
                <p class="muted">${esc(p.descrizione)}</p>
              </div>
            </li>`).join('')}
        </ul>
      </section>
    </div>

    <section class="section-tight">
      <div class="section-head row">
        <h2>Episodi</h2>
        <span class="muted">${done}/${total}</span>
      </div>
      ${done === 0 ? `<div class="card empty small"><p>Nessun episodio ancora. Usa il pulsante qui sopra per generare la puntata 1.</p></div>` : `
        <ol class="episode-list">
          ${eps.map((ep) => `
            <li>
              <a class="episode-link card" href="#/serie/${encodeURIComponent(id)}/ep/${ep.numero}">
                <span class="ep-num" aria-hidden="true">${ep.numero}</span>
                <span class="ep-body">
                  <span class="ep-title">${esc(ep.titolo)}</span>
                  <span class="ep-syn">${esc(ep.sinossi)}</span>
                  <span class="ep-meta">${ep.motore === 'locale' ? 'Motore locale (senza IA)' : 'Scritto con IA'} · ${esc(formatDate(ep.creatoIl))}</span>
                </span>
                <span class="ep-go" aria-hidden="true">Leggi →</span>
              </a>
            </li>`).join('')}
        </ol>`}
    </section>

    <section class="danger-zone">
      <button type="button" id="delete-series" class="btn btn-danger-ghost">Elimina questa serie</button>
    </section>
  `;

  const genAI = $('#gen-ai', main);
  if (genAI) genAI.addEventListener('click', () => runEpisodeAI(id));
  const genLocal = $('#gen-local', main);
  if (genLocal) genLocal.addEventListener('click', () => runEpisodeLocal(id));
  const del = $('#delete-series', main);
  del.addEventListener('click', () => {
    if (!window.confirm(`Eliminare la serie "${series.titolo}" e tutti i suoi episodi? L'operazione non si può annullare.`)) return;
    store.deleteSeries(id);
    toast('Serie eliminata.', 'info');
    navigate('#/libreria');
  });
  startTicker();
}

async function runEpisodeAI(id) {
  const series = store.getSeries(id);
  if (!series || epState.busy) return;
  const nextN = (series.episodi || []).length + 1;
  if (nextN > series.episodiPrevisti) return;
  epState = { seriesId: id, busy: true, error: null };
  viewSeries(id);

  try {
    const ep = await ai.generateEpisode(series, nextN);
    const fresh = store.getSeries(id);
    if (!fresh) return;
    fresh.episodi = fresh.episodi || [];
    fresh.episodi.push({ numero: nextN, ...ep, motore: 'ia', creatoIl: new Date().toISOString() });
    if (fresh.episodi.length >= fresh.episodiPrevisti) fresh.stato = 'completata';
    store.updateSeries(fresh);
    epState = { seriesId: id, busy: false, error: null };
    toast(`Episodio ${nextN} pronto!`, 'success');
    const route = parseRoute();
    if (route.name === 'series' && route.id === id) navigate(`#/serie/${encodeURIComponent(id)}/ep/${nextN}`);
  } catch (err) {
    epState = { seriesId: id, busy: false, error: err.message || 'Errore imprevisto.' };
    const route = parseRoute();
    if (route.name === 'series' && route.id === id) {
      viewSeries(id);
      startTicker();
    }
  }
}

function runEpisodeLocal(id) {
  const series = store.getSeries(id);
  if (!series || epState.busy) return;
  const nextN = (series.episodi || []).length + 1;
  if (nextN > series.episodiPrevisti) return;
  try {
    const ep = generateLocalEpisode(series, nextN);
    series.episodi = series.episodi || [];
    series.episodi.push({ numero: nextN, ...ep, motore: 'locale', creatoIl: new Date().toISOString() });
    if (series.episodi.length >= series.episodiPrevisti) series.stato = 'completata';
    store.updateSeries(series);
    epState = { seriesId: id, busy: false, error: null };
    toast(`Episodio ${nextN} generato con il motore locale (senza IA).`, 'success');
    const route = parseRoute();
    if (route.name === 'series' && route.id === id) navigate(`#/serie/${encodeURIComponent(id)}/ep/${nextN}`);
  } catch (err) {
    epState = { seriesId: id, busy: false, error: err.message || 'Errore imprevisto.' };
    viewSeries(id);
  }
}

/* ------------------------------- Lettore ------------------------------- */

function sceneHTML(sc, i) {
  const battute = (sc.battute || []).map((b) => `
    <div class="line">
      <p class="speaker">${esc(b.personaggio)}</p>
      <p class="dialogue">«${esc(b.testo)}»</p>
    </div>`).join('');
  return `
    <section class="scene">
      <h2 class="scene-place"><span class="scene-num">Scena ${i + 1}</span>${esc(sc.luogo)}</h2>
      ${sc.testo ? `<p class="narration">${esc(sc.testo)}</p>` : ''}
      ${battute}
    </section>`;
}

function viewReader(id, n) {
  const series = store.getSeries(id);
  if (!series) { renderNotFound('Questa serie non esiste o è stata eliminata.'); return; }
  const eps = series.episodi || [];
  const ep = eps.find((e) => e.numero === n);
  if (!ep) { renderNotFound('Questo episodio non è stato ancora generato.'); return; }
  const prev = eps.find((e) => e.numero === n - 1);
  const next = eps.find((e) => e.numero === n + 1);
  const canNext = n === eps.length && eps.length < series.episodiPrevisti;

  main.innerHTML = `
    <article class="reader">
      <nav class="reader-top">
        <a class="back-link" href="#/serie/${encodeURIComponent(id)}">← ${esc(series.titolo)}</a>
        <div class="reader-actions">
          <button type="button" class="btn btn-small btn-ghost" id="copy-ep">Copia testo</button>
          <button type="button" class="btn btn-small btn-ghost" id="download-ep">Scarica .txt</button>
        </div>
      </nav>
      <header class="reader-head" style="--cover:${coverGradient(series.id + series.titolo)}">
        <p class="eyebrow">Episodio ${ep.numero} di ${series.episodiPrevisti}</p>
        <h1>${esc(ep.titolo)}</h1>
        <p class="reader-synopsis">${esc(ep.sinossi)}</p>
        <div class="tags">
          <span class="tag">${ep.motore === 'locale' ? 'Motore locale (senza IA)' : 'Scritto con IA'}</span>
          <span class="tag">${esc(series.genere)}</span>
          ${n >= series.episodiPrevisti ? '<span class="tag">Finale di stagione</span>' : ''}
        </div>
      </header>

      <div class="prose">
        ${ep.scene.map(sceneHTML).join('')}
        <aside class="cliffhanger">
          <p class="cliff-label">${n >= series.episodiPrevisti ? 'Fine episodio' : 'Continua...'}</p>
          <p>${esc(ep.finale)}</p>
        </aside>
      </div>

      <nav class="reader-nav" aria-label="Navigazione tra episodi">
        ${prev ? `<a class="btn btn-ghost" href="#/serie/${encodeURIComponent(id)}/ep/${prev.numero}">← Episodio ${prev.numero}</a>` : '<span></span>'}
        ${next
          ? `<a class="btn btn-primary" href="#/serie/${encodeURIComponent(id)}/ep/${next.numero}">Episodio ${next.numero} →</a>`
          : canNext
            ? `<a class="btn btn-primary" href="#/serie/${encodeURIComponent(id)}">Genera l'episodio ${n + 1} →</a>`
            : `<a class="btn btn-ghost" href="#/serie/${encodeURIComponent(id)}">Torna alla serie</a>`}
      </nav>
    </article>
  `;

  $('#copy-ep', main).addEventListener('click', async () => {
    const ok = await copyText(episodeToText(series, ep));
    toast(ok ? 'Testo dell\'episodio copiato.' : 'Copia non riuscita: seleziona il testo a mano.', ok ? 'success' : 'error');
  });
  $('#download-ep', main).addEventListener('click', () => {
    const name = `${safeFilename(series.titolo)}-ep${String(ep.numero).padStart(2, '0')}.txt`;
    download(name, episodeToText(series, ep));
    toast('Download avviato.', 'success');
  });
}

/* ------------------------------- Account ------------------------------- */

function viewAccount() {
  const user = auth.publicUser(auth.getCurrentUser());
  if (!user) { location.hash = '#/accedi'; return; }
  const count = store.listSeries().length;
  main.innerHTML = `
    <section class="narrow">
      <p class="eyebrow">Account</p>
      <h1>Ciao, ${esc(user.username)}</h1>
      <div class="card account-card">
        <dl class="facts">
          <div><dt>Nome utente</dt><dd>${esc(user.username)}</dd></div>
          <div><dt>Account creato il</dt><dd>${esc(formatDate(user.createdAt))}</dd></div>
          <div><dt>Serie salvate</dt><dd>${count}</dd></div>
        </dl>
        <button type="button" id="logout-btn" class="btn btn-ghost">Esci dall'account</button>
      </div>

      <div class="card">
        <h2>Sicurezza della password</h2>
        <p>La tua password non è salvata da nessuna parte, nemmeno in chiaro su questo dispositivo. Salviamo solo un <strong>hash Argon2id</strong> con un sale casuale di 16 byte (parametri: 19 MiB di memoria, 2 iterazioni, 1 thread).</p>
        <p class="hint">Ecco esattamente cosa conserva il browser per il tuo account:</p>
        <pre class="hash-box" tabindex="0" aria-label="Hash della password">${esc(user.passwordPHC)}</pre>
        <p class="hint">Le serie sono salvate nel localStorage di questo browser. Se cancelli i dati del sito, anche le serie vengono rimosse.</p>
      </div>

      <div class="card danger-card">
        <h2>Elimina account</h2>
        <p class="muted">Cancella l'account e tutte le serie salvate in questo browser. L'operazione non si può annullare.</p>
        <form id="delete-account-form" class="form inline-form" novalidate>
          <div class="field">
            <label for="delete-password">Conferma con la password</label>
            <input id="delete-password" name="password" type="password" autocomplete="current-password" required placeholder="La tua password">
          </div>
          <p id="delete-error" class="form-error" role="alert" hidden></p>
          <button type="submit" class="btn btn-danger">Elimina account e serie</button>
        </form>
      </div>
    </section>
  `;

  $('#logout-btn', main).addEventListener('click', () => {
    auth.logout();
    toast('Sei uscito dall\'account.', 'info');
    navigate('#/');
  });

  const form = $('#delete-account-form', main);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('#delete-password', form).value;
    const errEl = $('#delete-error', form);
    errEl.hidden = true;
    if (!pw) { errEl.textContent = 'Inserisci la password.'; errEl.hidden = false; return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Elimino...';
    try {
      await auth.deleteAccount(pw);
      toast('Account eliminato.', 'info');
      navigate('#/');
    } catch (err) {
      errEl.textContent = err.message || 'Errore imprevisto.';
      errEl.hidden = false;
      btn.disabled = false;
      btn.textContent = 'Elimina account e serie';
    }
  });
}

/* ------------------------------ Varie ---------------------------------- */

function renderNotFound(message) {
  main.innerHTML = `
    <section class="narrow">
      <div class="card empty">
        <span class="empty-ico" aria-hidden="true">🔍</span>
        <h2>Niente da vedere qui</h2>
        <p>${esc(message)}</p>
        <div class="btn-row center"><a class="btn btn-primary" href="#/libreria">Vai alla libreria</a></div>
      </div>
    </section>`;
}

window.addEventListener('hashchange', render);
render();
