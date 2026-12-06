import math
import subprocess
import sys
from pathlib import Path

from build_reference import extract, serialize


PROJECT = Path(__file__).resolve().parents[1]
NODE_CHECK = r"""
const assert = require('node:assert/strict');
require('./reference-data.js');
require('./calculator.js');
const benchmark = SCR.referenceIndex(SCR_REFERENCE);
for (const [axis, records] of Object.entries(SCR_REFERENCE)) {
  records.forEach((row, index) => {
    const score = SCR.percentile(benchmark[axis][index], benchmark[axis]);
    assert.ok(Math.abs(score - row.at(-1)) < 1e-10, `${axis} record ${row[0]}`);
  });
}
const example29 = {
  shielding: {descriptor: 'angle', angle: '18.45'},
  capacity: {analyte: 'OTC', mode: 'ECL', lod: '0.023', lodUnit: 'ng/mL', upper: '100', upperUnit: 'µg/mL'},
  robustness: {duration: '30', timeUnit: 'min', evidence: 'challenge', medium: '100'},
};
const example132 = {
  shielding: {descriptor: 'angle', angle: '12.8'},
  capacity: {analyte: 'Hg2+', mode: 'electrochemical aptasensor', lod: '2.30', lodUnit: 'pM', upper: '100', upperUnit: 'nM'},
  robustness: {duration: '24', timeUnit: 'h', evidence: 'challenge', medium: '100'},
};
const output = (input) => Object.values(SCR.evaluate(input, benchmark)).map(({score}) => score?.toFixed(1) ?? null);
assert.deepEqual(output(example29), ['59.7', '89.3', '26.8']);
assert.deepEqual(output(example132), ['31.5', '61.5', '69.1']);
assert.deepEqual(output({...example29, capacity: {...example29.capacity, upperUnit: 'nM'}}), ['59.7', null, '26.8']);
assert.deepEqual(output({...example29, shielding: {descriptor: 'direct', angle: '18.45'}}), [null, '89.3', '26.8']);
assert.deepEqual(output({shielding: {descriptor: 'angle', angle: '181'}, capacity: {}, robustness: {}}), [null, null, null]);
assert.deepEqual(output({shielding: {descriptor: 'angle', angle: '0'}, capacity: {}, robustness: {}}).slice(1), [null, null]);
assert.equal(SCR.evaluate({shielding: {descriptor: 'angle', angle: '25'}, capacity: {}, robustness: {}}, benchmark).shielding.raw, 100);
assert.equal(SCR.evaluate({...example29, capacity: {...example29.capacity, upper: '0.023', upperUnit: 'ng/mL'}}, benchmark).capacity.score, null);
assert.equal(SCR.evaluate({...example29, capacity: {...example29.capacity, lod: '5.1', upper: '0.0051', upperUnit: 'µg/mL'}}, benchmark).capacity.score, null);
for (const [timeUnit, hours] of Object.entries({min: 1 / 60, h: 1, day: 24, week: 168, month: 720, year: 8760})) {
  const scenario = {...example29, robustness: {...example29.robustness, timeUnit, duration: '1', medium: '1'}};
  assert.equal(SCR.evaluate(scenario, benchmark).robustness.raw, Number(Math.log10(hours).toFixed(10)));
}
assert.equal(SCR.percentile(9, [10, 20, 20, 30]), 0);
assert.equal(SCR.percentile(31, [10, 20, 20, 30]), 100);
assert.equal(SCR.percentile(20, [10, 20, 20, 30]), 62.5);
assert.equal(SCR.percentile(25, [10, 20, 20, 30]), 75);
console.log('JavaScript: all table ranks, two worked examples, invalid inputs, unit conversions and rank boundaries passed.');
"""


def verify(path):
    version, dataset = extract(path)
    assert serialize(version, dataset) == (PROJECT / "reference-data.js").read_text(encoding="utf-8")
    indexes = {
        "shielding": [round(100 * math.exp(-(value - 25) ** 2 / 450) if kind == "angle" else value, 10)
                      for _, kind, value, _ in dataset["shielding"]],
        "capacity": [value for _, value, _ in dataset["capacity"]],
        "robustness": [round(math.log10(hours * burden), 10)
                       for _, hours, burden, _ in dataset["robustness"]],
    }
    for axis, values in indexes.items():
        ordered = sorted(values)
        for entry, value in zip(dataset[axis], values, strict=True):
            matching = [rank for rank, sample in enumerate(ordered, 1) if sample == value]
            published = entry[-1]
            actual = (sum(matching) / len(matching)) / len(ordered) * 100
            assert math.isclose(actual, published, rel_tol=0, abs_tol=1e-10), (axis, entry)
        print(f"Independent Python check: {axis} {len(values)}/{len(values)} database coordinates matched.", flush=True)

    subprocess.run(["node", "-e", NODE_CHECK], cwd=PROJECT, check=True)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -B tools/check.py <R2-evidence-Final.sqlite>")
    verify(Path(sys.argv[1]))
