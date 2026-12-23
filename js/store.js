// Salvataggio delle serie nel browser (localStorage), separate per account.
// Senza account si usa lo spazio "ospite".

import { getCurrentUser } from './auth.js';

const PREFIX = 'sae:data:';

export function storageKey() {
  const user = getCurrentUser();
  return PREFIX + (user ? user.id : 'guest');
}

export function isGuest() {
  return !getCurrentUser();
}

export function loadData() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey()) || 'null');
    if (!data || !Array.isArray(data.series)) return { series: [] };
    return data;
  } catch {
    return { series: [] };
  }
}

export function saveData(data) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(data));
  } catch {
    throw new Error('La memoria del browser è piena. Elimina qualche serie e riprova.');
  }
}

export function listSeries() {
  return loadData().series
    .slice()
    .sort((a, b) => String(b.creatoIl || '').localeCompare(String(a.creatoIl || '')));
}

export function getSeries(id) {
  return loadData().series.find((s) => s.id === id) || null;
}

export function addSeries(series) {
  const data = loadData();
  data.series.push(series);
  saveData(data);
  return series;
}

export function updateSeries(series) {
  const data = loadData();
  const i = data.series.findIndex((s) => s.id === series.id);
  if (i >= 0) {
    data.series[i] = series;
    saveData(data);
  }
  return series;
}

export function deleteSeries(id) {
  const data = loadData();
  data.series = data.series.filter((s) => s.id !== id);
  saveData(data);
}

export function newId(prefix = 's') {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return prefix + '_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
