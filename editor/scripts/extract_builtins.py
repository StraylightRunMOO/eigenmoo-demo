#!/usr/bin/env python3
"""Regenerate src/moo/builtins.js from an EigenMOO src directory."""
import json
import pathlib
import re
import sys

source = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "eigenmoo/src")
output = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "src/moo/builtins.js")
pattern = re.compile(r'\bbf_register(?:_rw)?\s*\(\s*"([^"]+)"\s*,\s*([^,]+),\s*([^,]+),', re.S)
builtins = {}
for path in sorted(source.glob("*.c")):
    for match in pattern.finditer(path.read_text(errors="ignore")):
        try:
            minimum, maximum = int(match.group(2).strip()), int(match.group(3).strip())
        except ValueError:
            continue
        name = match.group(1)
        builtins[name] = {"name": name, "min": minimum, "max": maximum, "domain": path.stem.replace("_moo", "")}
if not builtins:
    raise SystemExit(f"No builtin registrations found in {source}")
text = "// Generated from the EigenMOO builtin registry. Do not edit by hand.\n"
text += "export const BUILTINS = " + json.dumps(list(builtins.values()), indent=2) + ";\n\n"
text += "export const BUILTIN_MAP = new Map(BUILTINS.map((builtin) => [builtin.name, builtin]));\n"
output.write_text(text)
print(f"Extracted {len(builtins)} builtins to {output}")
