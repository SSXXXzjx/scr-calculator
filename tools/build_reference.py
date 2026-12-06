import json
import math
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


COUNTS = {"shielding": 62, "capacity": 122, "robustness": 110}
SPECS = {
    "shielding": '"Shielding descriptor type", "Shielding raw value"',
    "capacity": 'ranking_input',
    "robustness": '"Duration (h)", "Severity anchor"',
}


def extract(path):
    result = {}
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as database:
        version, = database.execute("SELECT value FROM metadata WHERE key = 'version'").fetchone()
        for axis, columns in SPECS.items():
            evidence = database.execute(f"SELECT id, {columns}, coordinate FROM {axis}_evidence ORDER BY id")
            records = []
            for record_id, *values, score in evidence:
                if axis == "shielding":
                    descriptor, value = values
                    kind = "angle" if descriptor == "water contact angle" else "direct"
                    inputs = [kind, float(value)]
                elif axis == "capacity":
                    inputs = [float(values[0])]
                else:
                    hours, burden = values
                    inputs = [float(hours), float(burden)]
                records.append([record_id, *inputs, float(score)])
            if len(records) != COUNTS[axis] or len({row[0] for row in records}) != len(records):
                raise ValueError(f"Unexpected record count or duplicate ID: {axis}")
            if not all(math.isfinite(value) for row in records for value in row if isinstance(value, float)):
                raise ValueError(f"Non-finite reference value: {axis}")
            result[axis] = records
    return version, result


def serialize(version, dataset):
    sections = []
    for axis, entries in dataset.items():
        rows = ",\n".join("    " + json.dumps(entry, allow_nan=False) for entry in entries)
        sections.append(f'  "{axis}": [\n{rows}\n  ]')
    return (f"globalThis.SCR_REFERENCE_VERSION = {json.dumps(version)};\n"
            + "globalThis.SCR_REFERENCE = {\n" + ",\n".join(sections) + "\n};\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python tools/build_reference.py <R2-evidence-Final.sqlite>")
    version, dataset = extract(Path(sys.argv[1]))
    target = Path(__file__).resolve().parents[1] / "reference-data.js"
    target.write_text(serialize(version, dataset), encoding="utf-8", newline="\n")
    print(f"Wrote {target.name} from {version}.")
