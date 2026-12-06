'use strict';

const root = document.documentElement;
const form = document.getElementById('sensor-form');
const fields = form.elements;
const statusNode = document.getElementById('form-status');
const detailDialog = document.getElementById('detail-dialog');
const methodDialog = document.getElementById('method-dialog');
const axisButtons = [...document.querySelectorAll('[data-switch-axis]')];
const axes = [
  {id: 'shielding', letter: 'S', fields: ['descriptor', 'angle']},
  {id: 'capacity', letter: 'C', fields: ['analyte', 'mode', 'lod', 'lodUnit', 'upper', 'upperUnit']},
  {id: 'robustness', letter: 'R', fields: ['duration', 'timeUnit', 'evidence', 'medium']},
];
const reference = SCR.referenceIndex(SCR_REFERENCE);
const historyDialog = document.getElementById('history-dialog');
const workspaceButtons = [...document.querySelectorAll('[data-view]')];
const historyKey = 'scr-calculator-history-v1';
let language = root.lang === 'en' ? 1 : 0;
let results = {};
let submitted = false;
let status = {};
let storageAvailable = true;
let history = loadHistory();
let current = null;

function text(key, values = {}) {
  return SCR_STRINGS[key][language].replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

function make(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function setAxis(id) {
  root.dataset.axis = id;
  for (const button of axisButtons) button.setAttribute('aria-pressed', String(button.dataset.switchAxis === id));
}

function setWorkspace(view) {
  root.dataset.workspace = view;
  for (const button of workspaceButtons) button.setAttribute('aria-pressed', String(button.dataset.view === view));
}

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey) || '[]');
    return Array.isArray(saved) ? saved.filter((record) => record?.timestamp && record.inputs && record.results) : [];
  } catch {
    storageAvailable = false;
    return [];
  }
}

function saveRecord(inputs) {
  current = {timestamp: new Date().toISOString(), inputs, results};
  history.unshift(current);
  try {
    localStorage.setItem(historyKey, JSON.stringify(history));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

function restoreRecord(record) {
  for (const axis of axes) for (const name of axis.fields) fields.namedItem(name).value = record.inputs[axis.id][name];
  current = record;
  results = record.results;
  submitted = true;
  status = {key: 'historyRestored'};
  updateDescriptor();
  setWorkspace('results');
  historyDialog.close();
  renderState();
}

function renderHistory() {
  document.getElementById('history-count').textContent = history.length ? history.length : '';
  document.getElementById('export-history').disabled = !history.length;
  document.getElementById('history-note').textContent = text(storageAvailable ? 'historyLocal' : 'historyTemporary');
  if (!historyDialog.open) return;
  const list = document.getElementById('history-list');
  if (!history.length) {
    list.replaceChildren(make('p', 'history-empty', text('historyEmpty')));
    return;
  }
  const date = new Intl.DateTimeFormat(root.lang, {dateStyle: 'medium', timeStyle: 'short'});
  list.replaceChildren(...history.map((record) => {
    const item = make('article', 'history-item');
    const info = make('div', 'history-info');
    info.append(make('strong', '', record.inputs.capacity?.analyte || text('results')));
    const timestamp = make('time', '', date.format(new Date(record.timestamp)));
    timestamp.dateTime = record.timestamp;
    info.append(timestamp);
    const scores = make('div', 'history-scores');
    for (const axis of axes) {
      const score = record.results[axis.id]?.score;
      const badge = make('span', `axis-${axis.letter.toLowerCase()}`, `${axis.letter} ${score == null ? '—' : score.toFixed(1)}`);
      badge.title = text(`axis.${axis.id}`);
      scores.append(badge);
    }
    const open = make('button', 'button secondary', text('restore'));
    open.type = 'button';
    open.addEventListener('click', () => restoreRecord(record));
    item.append(info, scores, open);
    return item;
  }));
}

function exportRecords(records, historyExport = false) {
  if (!records.length) return;
  const resultColumns = [text('recordNo'), text('exportTime'), ...axes.flatMap((axis) => {
    const values = {axis: text(`axis.${axis.id}`)};
    return ['exportRaw', 'exportScore', 'exportStatus'].map((key) => text(key, values));
  })];
  const resultRows = records.map((record, index) => [index + 1, record.timestamp, ...axes.flatMap((axis) => {
    const result = record.results[axis.id];
    return [result?.raw, result?.score == null ? null : Number(result.score.toFixed(1)),
      result?.score != null ? text('exportSuccess') : result ? Object.values(result.errors).map((key) => text(key)).join(' / ') : text('notCalculated')];
  })]);
  const inputSpec = [
    ['shielding', 'descriptor', text('descriptor'), (value) => text(value === 'angle' ? 'angleDescriptor' : 'directDescriptor')],
    ['shielding', 'angle', text('angle'), typedNumber],
    ['capacity', 'analyte', text('analyte')], ['capacity', 'mode', text('mode')],
    ['capacity', 'lod', text('lod'), typedNumber], ['capacity', 'lodUnit', text('lodUnit')],
    ['capacity', 'upper', text('upper'), typedNumber], ['capacity', 'upperUnit', text('upperUnit')],
    ['robustness', 'duration', text('duration'), typedNumber], ['robustness', 'timeUnit', text('durationUnit'), (value) => text(`time.${value}`)],
    ['robustness', 'evidence', text('evidence'), (value) => text(`evidence.${value}`)],
    ['robustness', 'medium', text('medium'), (value) => detailValue('medium', Number(value))],
  ];
  const inputRows = records.map((record, index) => [index + 1, record.timestamp, ...inputSpec.map(([axis, field, , format]) => {
    const value = record.inputs[axis]?.[field];
    return value && format ? format(value) : value;
  })]);
  const blob = SCR_WORKBOOK.create([
    {name: text('sheetResults'), rows: [resultColumns, ...resultRows], widths: [12, 26, 23, 22, 46, 23, 22, 46, 23, 22, 46], styles: {2: 2, 3: 3, 5: 2, 6: 3, 8: 2, 9: 3}},
    {name: text('sheetInputs'), rows: [[text('recordNo'), text('exportTime'), ...inputSpec.map((entry) => entry[2])], ...inputRows], widths: [12, 26, 27, 19, 29, 24, 24, 17, 24, 17, 20, 17, 32, 58]},
  ]);
  const url = URL.createObjectURL(blob);
  const link = make('a');
  link.href = url;
  link.download = `${historyExport ? 'SCR_History' : 'SCR_Result'}_${new Date().toISOString().replace(/[:.]/g, '-')}.xlsx`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function typedNumber(value) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return value;
  const number = Number(value);
  return Number.isFinite(number) && (number !== 0 || !/[1-9]/.test(value.split(/e/i)[0])) ? number : value;
}

function renderChart() {
  const container = document.getElementById('chart-rows');
  container.replaceChildren(...axes.map((axis) => {
    const result = results[axis.id];
    const score = result?.score;
    const title = text(`axis.${axis.id}`);
    const row = make('div', `chart-row axis-${axis.letter.toLowerCase()}`);
    const label = make('h3', 'chart-label', title);
    const track = make('div', 'chart-track');
    track.setAttribute('aria-hidden', 'true');
    if (score != null) {
      const bar = make('span', 'chart-bar');
      bar.style.width = `${score.toFixed(1)}%`;
      track.append(bar);
    }
    const readout = make('strong', 'chart-score', score == null ? '—' : score.toFixed(1));
    readout.setAttribute('aria-label', score == null ? text('notCalculated') : `${score.toFixed(1)} / 100`);
    row.append(label, track, readout);
    if (result) {
      const meta = make('div', 'chart-meta');
      const description = score == null
        ? make('p', 'score-error', text(Object.values(result.errors)[0]))
        : make('p', 'raw-value', `${text('raw')} ${result.raw.toFixed(10)}`);
      const detail = make('button', 'detail-button', text('details'));
      detail.type = 'button';
      detail.setAttribute('aria-label', text('detailButton', {axis: title}));
      detail.setAttribute('aria-haspopup', 'dialog');
      detail.addEventListener('click', () => showDetail(axis, result));
      meta.append(description, detail);
      row.append(meta);
    }
    return row;
  }));
}

function addUnits() {
  for (const field of [fields.lodUnit, fields.upperUnit]) {
    SCR.unitGroups.forEach(([, values], index) => {
      const group = make('optgroup');
      group.dataset.i18nLabel = `unitGroup.${index}`;
      for (const unit of values) group.append(new Option(unit, unit));
      field.append(group);
    });
  }
}

function renderTheme() {
  const dark = root.dataset.theme === 'dark';
  document.getElementById('theme-label').textContent = text(dark ? 'light' : 'dark');
  document.getElementById('theme').setAttribute('aria-label', text(dark ? 'lightAction' : 'darkAction'));
  document.getElementById('theme-icon').setAttribute('d', dark
    ? 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'
    : 'M20 15.1A8.5 8.5 0 0 1 8.9 4 8.5 8.5 0 1 0 20 15.1Z');
}

function renderLanguage() {
  root.lang = language ? 'en' : 'zh-CN';
  document.title = text('pageTitle');
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = text(node.dataset.i18n);
  document.getElementById('method-reference').textContent = text('method.reference',
    Object.fromEntries(axes.map(({id, letter}) => [letter, reference[id].length])));
  for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', text(node.dataset.i18nAria));
  for (const node of document.querySelectorAll('[data-i18n-label]')) node.label = text(node.dataset.i18nLabel);
  const toggle = document.getElementById('language');
  toggle.textContent = language ? '中文' : 'EN';
  toggle.setAttribute('aria-label', language ? '切换到中文' : 'Switch to English');
  renderTheme();
  updateDescriptor();
  renderState();
}

function detailValue(key, value) {
  if (key === 'endpoint') return `${value.duration} ${text(`time.${value.unit}`)} (${value.hours} ${text('time.h')})`;
  if (key === 'evidence') return text(`evidence.${value}`);
  if (key === 'medium') return text(value === 100 ? 'mediumDetail.100' : `medium.${value}`);
  return value;
}

function showDetail(axis, result) {
  const title = text(`axis.${axis.id}`);
  document.getElementById('detail-title').textContent = text('detailTitle', {axis: title});
  const content = document.getElementById('detail-content');
  if (result.score == null) {
    const list = make('ul', 'error-list');
    for (const error of Object.values(result.errors)) list.append(make('li', '', text(error)));
    content.replaceChildren(list);
  } else {
    const list = make('dl', 'detail-list');
    const rows = [[text('results'), `${result.score.toFixed(1)} / 100`], [text('raw'), result.raw.toFixed(10)],
      ...result.details.map(([key, value]) => [text(`detail.${key}`), detailValue(key, value)])];
    for (const [label, value] of rows) {
      const row = make('div');
      row.append(make('dt', '', label), make('dd', '', value));
      list.append(row);
    }
    content.replaceChildren(list, make('p', '', text('benchmarked', {count: reference[axis.id].length})));
  }
  content.scrollTop = 0;
  detailDialog.showModal();
}

function clearErrors() {
  for (const error of form.querySelectorAll('.field-error')) error.remove();
  for (const field of form.querySelectorAll('[aria-invalid]')) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    field.removeAttribute('title');
  }
}

function renderState() {
  updateDescriptor();
  clearErrors();
  for (const result of Object.values(results)) {
    for (const [name, key] of Object.entries(result.errors)) {
      const field = fields.namedItem(name);
      const message = text(key);
      const error = make('small', 'field-error visually-hidden', message);
      error.id = `${name}-error`;
      field.after(error);
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', error.id);
      field.title = message;
    }
  }
  for (const button of axisButtons) {
    const result = results[button.dataset.switchAxis];
    button.classList.toggle('has-error', Boolean(result && result.score == null));
  }
  statusNode.textContent = status.key ? text(status.key, status.values) : '';
  renderChart();
  renderHistory();
  document.getElementById('export-current').disabled = !current;
}

function updateDescriptor() {
  const direct = fields.descriptor.value !== 'angle';
  fields.angle.disabled = direct;
  document.getElementById('angle-field').hidden = direct;
  const note = document.getElementById('shielding-note');
  note.hidden = !direct || Boolean(results.shielding?.errors.descriptor);
  note.textContent = text('directNote');
}

function resetOutput(key) {
  results = {};
  current = null;
  submitted = false;
  status = {key};
  renderState();
}

for (const button of axisButtons) button.addEventListener('click', () => setAxis(button.dataset.switchAxis));
for (const button of workspaceButtons) button.addEventListener('click', () => setWorkspace(button.dataset.view));
for (const id of ['method-button', 'benchmark-note']) document.getElementById(id).addEventListener('click', () => methodDialog.showModal());
document.getElementById('history-button').addEventListener('click', () => {
  historyDialog.showModal();
  renderHistory();
});
document.getElementById('export-current').addEventListener('click', () => { if (current) exportRecords([current]); });
document.getElementById('export-history').addEventListener('click', () => exportRecords(history, true));

document.getElementById('language').addEventListener('click', () => {
  language = 1 - language;
  renderLanguage();
});
document.getElementById('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  renderTheme();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = Object.fromEntries(axes.map((axis) => [axis.id, Object.fromEntries(
    axis.fields.map((name) => [name, fields.namedItem(name).value.trim()]),
  )]));
  results = SCR.evaluate(values, reference);
  for (const axis of axes) {
    const entered = axis.id === 'shielding'
      ? values.shielding.descriptor === 'direct' || Boolean(values.shielding.angle)
      : Object.values(values[axis.id]).some(Boolean);
    if (!entered) delete results[axis.id];
  }
  submitted = true;
  const scored = Object.values(results).filter((result) => result.score != null).length;
  if (scored) {
    saveRecord(values);
    setWorkspace('results');
    status = {key: 'scored', values: {count: scored}};
  } else {
    current = null;
    status = {key: Object.keys(results).length ? 'invalid' : 'empty'};
  }
  const first = Object.keys(results)[0];
  if (first && !results[root.dataset.axis]) setAxis(first);
  renderState();
});

form.addEventListener('input', () => {
  updateDescriptor();
  if (submitted) resetOutput('inputChanges');
});

form.addEventListener('reset', () => {
  setTimeout(() => {
    updateDescriptor();
    resetOutput();
  }, 0);
});

document.getElementById('load-example').addEventListener('click', () => {
  const example = {
    descriptor: 'angle', angle: '18.45', analyte: 'Oxytetracycline (OTC)',
    mode: 'ECL', lod: '0.023', lodUnit: 'ng/mL', upper: '100', upperUnit: 'µg/mL',
    duration: '30', timeUnit: 'min', evidence: 'challenge', medium: '100',
  };
  for (const [name, value] of Object.entries(example)) fields.namedItem(name).value = value;
  updateDescriptor();
  resetOutput('exampleLoaded');
});

addUnits();
renderLanguage();
