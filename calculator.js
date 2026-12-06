'use strict';

globalThis.SCR = (() => {
  const units = Object.freeze({
    'M': ['molar', 1], 'mM': ['molar', 1e-3], 'µM': ['molar', 1e-6],
    'nM': ['molar', 1e-9], 'pM': ['molar', 1e-12], 'fM': ['molar', 1e-15],
    'mg/mL': ['mass', 1e-3], 'µg/mL': ['mass', 1e-6], 'ng/mL': ['mass', 1e-9],
    'pg/mL': ['mass', 1e-12], 'fg/mL': ['mass', 1e-15],
    'g/L': ['mass', 1e-3], 'mg/L': ['mass', 1e-6], 'µg/L': ['mass', 1e-9],
    'ng/L': ['mass', 1e-12], 'pg/L': ['mass', 1e-15],
    'U/mL': ['activity', 1], 'mU/mL': ['activity', 1e-3],
    'CFU/mL': ['cfu', 1], 'particles/mL': ['particles', 1], 'mmHg': ['pressure', 1],
  });
  const unitGroups = [
    ['Molar concentration', ['M', 'mM', 'µM', 'nM', 'pM', 'fM']],
    ['Mass concentration', ['mg/mL', 'µg/mL', 'ng/mL', 'pg/mL', 'fg/mL', 'g/L', 'mg/L', 'µg/L', 'ng/L', 'pg/L']],
    ['Activity concentration', ['U/mL', 'mU/mL']],
    ['Other reported units', ['CFU/mL', 'particles/mL', 'mmHg']],
  ];
  const timeFactors = {min: 1 / 60, h: 1, day: 24, week: 168, month: 720, year: 8760};
  const evidenceTypes = new Set(['challenge', 'operation']);
  const mediumClasses = new Set(['1', '10', '100']);

  function numeric(value) {
    const text = String(value ?? '').trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
    const number = Number(text);
    const significand = text.split(/e/i)[0];
    return Number.isFinite(number) && (number !== 0 || !/[1-9]/.test(significand)) ? number : NaN;
  }

  function shieldingRaw(angle) {
    return 100 * Math.exp(-((angle - 25) ** 2) / (2 * 15 ** 2));
  }

  function robustnessRaw(hours, severity) {
    const exposure = hours * severity;
    return Number.isFinite(exposure) ? Math.log10(exposure) : Math.log10(hours) + Math.log10(severity);
  }

  function rounded(raw, places) {
    return Number(raw.toFixed(places));
  }

  function referenceIndex(dataset) {
    const records = {
      shielding: dataset.shielding.map(([, kind, value]) => rounded(kind === 'angle' ? shieldingRaw(value) : value, 10)),
      capacity: dataset.capacity.map(([, value]) => value),
      robustness: dataset.robustness.map(([, hours, severity]) => rounded(robustnessRaw(hours, severity), 10)),
    };
    return Object.freeze(Object.fromEntries(Object.entries(records).map(([axis, values]) => [axis, Object.freeze(values)])));
  }

  function percentile(value, reference) {
    let below = 0;
    let equal = 0;
    for (const entry of reference) {
      if (entry < value) below++;
      if (entry === value) equal++;
    }
    const rank = equal ? below + (equal + 1) / 2 : below;
    return 100 * rank / reference.length;
  }

  function evaluate({shielding, capacity, robustness}, reference) {
    const result = (axis, raw, details) => {
      const raw10 = rounded(raw, 10);
      const comparable = axis === 'capacity' ? rounded(raw10, 4) : raw10;
      return {raw: raw10, score: percentile(comparable, reference[axis]), details, errors: {}};
    };
    const unavailable = (errors) => ({raw: null, score: null, details: [], errors});

    function evaluateShielding() {
      if (shielding.descriptor !== 'angle') {
        return unavailable({descriptor: 'error.descriptor'});
      }
      const angle = numeric(shielding.angle);
      if (!Number.isFinite(angle) || angle < 0 || angle > 180) {
        return unavailable({angle: 'error.angle'});
      }
      return result('shielding', shieldingRaw(angle), [['angle', `${angle}°`]]);
    }

    function evaluateCapacity() {
      const errors = {};
      const analyte = String(capacity.analyte ?? '').trim();
      const mode = String(capacity.mode ?? '').trim();
      const lod = numeric(capacity.lod);
      const upper = numeric(capacity.upper);
      const lodUnit = Object.hasOwn(units, capacity.lodUnit) ? units[capacity.lodUnit] : null;
      const upperUnit = Object.hasOwn(units, capacity.upperUnit) ? units[capacity.upperUnit] : null;
      if (!analyte) errors.analyte = 'error.analyte';
      if (!mode) errors.mode = 'error.mode';
      if (!(lod > 0)) errors.lod = 'error.lod';
      if (!(upper > 0)) errors.upper = 'error.upper';
      if (!lodUnit) errors.lodUnit = 'error.lodUnit';
      if (!upperUnit) errors.upperUnit = 'error.upperUnit';
      if (lodUnit && upperUnit && lodUnit[0] !== upperUnit[0]) errors.upperUnit = 'error.unitFamily';
      if (Object.keys(errors).length) return unavailable(errors);

      const unitShift = Math.round(Math.log10(upperUnit[1] / lodUnit[1]));
      const [coefficient, exponent] = upper.toExponential().split('e');
      const commonUpper = Number(`${coefficient}e${Number(exponent) + unitShift}`);
      const ratio = commonUpper / lod;
      const raw = commonUpper > 0 && Number.isFinite(commonUpper) && Number.isFinite(ratio) && ratio > 0
        ? Math.log10(ratio)
        : Math.log10(upper) - Math.log10(lod) + unitShift;
      if (!(raw > 0)) {
        return unavailable({upper: 'error.upperOrder'});
      }
      return result('capacity', raw, [
        ['analyteMode', `${analyte} / ${mode}`],
        ['lod', `${lod} ${capacity.lodUnit}`],
        ['upper', `${upper} ${capacity.upperUnit}`],
      ]);
    }

    function evaluateRobustness() {
      const errors = {};
      const duration = numeric(robustness.duration);
      const factor = Object.hasOwn(timeFactors, robustness.timeUnit) ? timeFactors[robustness.timeUnit] : null;
      if (!(duration > 0)) errors.duration = 'error.duration';
      if (!factor) errors.timeUnit = 'error.timeUnit';
      if (!evidenceTypes.has(robustness.evidence)) errors.evidence = 'error.evidence';
      if (!mediumClasses.has(robustness.medium)) errors.medium = 'error.medium';
      if (Object.keys(errors).length) return unavailable(errors);
      const hours = duration * factor;
      if (hours === 0 || !Number.isFinite(hours)) {
        return unavailable({duration: 'error.timeRange'});
      }
      const severity = Number(robustness.medium);
      return result('robustness', robustnessRaw(hours, severity), [
        ['endpoint', {duration, unit: robustness.timeUnit, hours: Number(hours.toPrecision(12))}],
        ['evidence', robustness.evidence],
        ['medium', severity],
      ]);
    }

    return {shielding: evaluateShielding(), capacity: evaluateCapacity(), robustness: evaluateRobustness()};
  }

  return {unitGroups, referenceIndex, percentile, evaluate};
})();
