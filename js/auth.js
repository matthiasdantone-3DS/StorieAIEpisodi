// Account locali con password salvate SOLO come hash Argon2id + sale casuale.
// Non esiste alcuna chiave o segreto in questo file: l'hashing avviene nel browser.

// Libreria hash-wasm 4.13.0 (Argon2id in WebAssembly), caricata da CDN con
// integrità SRI. Nessuna chiave o segreto: è codice pubblico con licenza MIT.
const HASH_WASM_URLS = [
  'https://cdn.jsdelivr.net/npm/hash-wasm@4.13.0/dist/argon2.umd.min.js',
  'https://unpkg.com/hash-wasm@4.13.0/dist/argon2.umd.min.js',
];
const HASH_WASM_SRI = 'sha384-ucC4sxuigvSaLeyhcJawckwyUdeGYHVtI5thKde7BmbSVGOVAfMvEilREY/G+pHi';
let hashWasmPromise = null;

function loadHashWasm() {
  if (window.hashwasm && typeof window.hashwasm.argon2id === 'function') {
    return Promise.resolve(window.hashwasm);
  }
  if (!hashWasmPromise) {
    hashWasmPromise = (async () => {
      for (const url of HASH_WASM_URLS) {
        try {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = url;
            s.integrity = HASH_WASM_SRI;
            s.crossOrigin = 'anonymous';
            s.onload = () => resolve();
            s.onerror = () => { s.remove(); reject(new Error('load')); };
            document.head.appendChild(s);
          });
          if (window.hashwasm && typeof window.hashwasm.argon2id === 'function') return window.hashwasm;
        } catch { /* prova il prossimo indirizzo */ }
      }
      hashWasmPromise = null;
      throw new Error('Impossibile caricare la libreria di sicurezza (Argon2id). Controlla la connessione a Internet e riprova.');
    })();
  }
  return hashWasmPromise;
}

async function argon2id(params) {
  const hw = await loadHashWasm();
  return hw.argon2id(params);
}

const USERS_KEY = 'sae:users:v1';
const SESSION_KEY = 'sae:session:v1';

// Parametri Argon2id (raccomandazione OWASP: 19 MiB, 2 iterazioni, 1 thread).
export const ARGON2_PARAMS = Object.freeze({
  memorySize: 19456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
});

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSaltHex() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return bytesToHex(b);
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readUsers() {
  try {
    const raw = JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

// Calcola l'hash Argon2id della password con un sale casuale (o quello dato).
export async function hashPassword(password, saltHex = randomSaltHex()) {
  const salt = hexToBytes(saltHex);
  const hash = await argon2id({
    password: String(password),
    salt,
    memorySize: ARGON2_PARAMS.memorySize,
    iterations: ARGON2_PARAMS.iterations,
    parallelism: ARGON2_PARAMS.parallelism,
    hashLength: ARGON2_PARAMS.hashLength,
    outputType: 'hex',
  });
  return {
    algo: 'argon2id',
    v: 19,
    m: ARGON2_PARAMS.memorySize,
    t: ARGON2_PARAMS.iterations,
    p: ARGON2_PARAMS.parallelism,
    salt: saltHex,
    hash,
  };
}

// Ricalcola l'hash con lo stesso sale e confronta in tempo costante.
export async function verifyPassword(password, record) {
  if (!record || record.algo !== 'argon2id' || !record.salt || !record.hash) return false;
  const salt = hexToBytes(record.salt);
  const hash = await argon2id({
    password: String(password),
    salt,
    memorySize: record.m,
    iterations: record.t,
    parallelism: record.p,
    hashLength: record.hash.length / 2,
    outputType: 'hex',
  });
  return safeEqualHex(hash, record.hash);
}

// Stringa in formato PHC (standard per Argon2), utile da mostrare all'utente.
export function toPHC(record) {
  const b64 = (hex) => {
    const bytes = hexToBytes(hex);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/=+$/, '');
  };
  return `$argon2id$v=19$m=${record.m},t=${record.t},p=${record.p}$${b64(record.salt)}$${b64(record.hash)}`;
}

export function validateUsername(username) {
  const name = String(username || '').trim();
  if (name.length < 3 || name.length > 20) return 'Il nome utente deve avere da 3 a 20 caratteri.';
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) return 'Usa solo lettere, numeri, punto, trattino o underscore.';
  return '';
}

export function validatePassword(password) {
  const pw = String(password ?? '');
  if (pw.length < 8) return 'La password deve avere almeno 8 caratteri.';
  if (pw.length > 128) return 'La password è troppo lunga (massimo 128 caratteri).';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'La password deve contenere almeno una lettera e un numero.';
  return '';
}

export function findUserByName(username) {
  const lower = String(username || '').trim().toLowerCase();
  if (!lower) return null;
  return readUsers().find((u) => u.usernameLower === lower) || null;
}

export function getCurrentUser() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!session || !session.userId) return null;
    return readUsers().find((u) => u.id === session.userId) || null;
  } catch {
    return null;
  }
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    passwordPHC: user.password ? toPHC(user.password) : '',
  };
}

export async function register(username, password, { migrateGuest = false } = {}) {
  const nameErr = validateUsername(username);
  if (nameErr) throw new Error(nameErr);
  const pwErr = validatePassword(password);
  if (pwErr) throw new Error(pwErr);

  const clean = String(username).trim();
  if (findUserByName(clean)) throw new Error('Questo nome utente esiste già. Scegline un altro.');

  const record = await hashPassword(password);
  const random = crypto.getRandomValues(new Uint8Array(9));
  const user = {
    id: 'u_' + bytesToHex(random),
    username: clean,
    usernameLower: clean.toLowerCase(),
    password: record,
    createdAt: new Date().toISOString(),
  };
  const users = readUsers();
  users.push(user);
  writeUsers(users);
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id }));

  // Se c'erano serie in modalità ospite, passano al nuovo account.
  if (migrateGuest) {
    const guestData = localStorage.getItem('sae:data:guest');
    const hasGuest = guestData && (() => {
      try { return (JSON.parse(guestData).series || []).length > 0; } catch { return false; }
    })();
    if (hasGuest) {
      localStorage.setItem('sae:data:' + user.id, guestData);
      localStorage.removeItem('sae:data:guest');
    }
  }
  return publicUser(user);
}

export async function login(username, password) {
  const user = findUserByName(username);
  // Eseguiamo comunque un hash se l'utente non esiste, per non rivelare
  // quali nomi utente sono registrati.
  if (!user) {
    await hashPassword(password || 'x', '00000000000000000000000000000000');
    throw new Error('Nome utente o password non corretti.');
  }
  const ok = await verifyPassword(password, user.password);
  if (!ok) throw new Error('Nome utente o password non corretti.');
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id }));
  return publicUser(user);
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
}

export async function deleteAccount(password) {
  const user = getCurrentUser();
  if (!user) throw new Error('Nessun account attivo.');
  const ok = await verifyPassword(password, user.password);
  if (!ok) throw new Error('Password non corretta.');
  writeUsers(readUsers().filter((u) => u.id !== user.id));
  localStorage.removeItem('sae:data:' + user.id);
  localStorage.removeItem(SESSION_KEY);
}
