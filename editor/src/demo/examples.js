export const MOO_EXAMPLES = {
  room: {
    label: "Room description",
    file: "room_description.moo",
    code: `// $room:describe — Compose a room description for a player.
if (!callers())
  return E_PERM;
endif

if (player.location != this)
  return E_PROPNF;
endif

player:tell(this.name);
for line in (this.description)
  player:tell(line);
endfor

contents = this.contents;
if (length(contents) > 0)
  names = {};
  for object in (contents)
    if (object != player)
      names = listappend(names, object.name);
    endif
  endfor
  if (length(names) > 0)
    player:tell("You see " + $string_utils:join(names, ", ") + " here.");
  endif
endif
return true;`
  },
  network: {
    label: "Connection handler",
    file: "connection_handler.moo",
    code: `// Hardened login dispatch, based on common SSR softcode patterns.
if (callers())
  return E_PERM;
endif

host = \`$network:connection_hostname(player) ! ANY => "unknown"';
if ($login:redlisted(host))
  notify(player, "This connection is not permitted.");
  return E_NACC;
endif

args = $login:parse_command(@args);
if (length(args) == 0)
  return E_INVARG;
endif
return $login:(args[1])(@listdelete(args, 1));`
  },
  structures: {
    label: "Maps, sets & tasks",
    file: "structures_and_tasks.moo",
    code: `// EigenMOO maps, set literals, catch expressions, and fork.
routes = ["north" -> #23, "east" -> #47, "up" -> #-1];
visited = set({});
available = {};

for direction in (mapkeys(routes))
  destination = routes[direction];
  if (valid(destination) && !(destination in visited))
    available = setadd(available, direction);
  endif
endfor

fork (0.25)
  for exit in (available)
    player:tell("Exit: " + exit);
  endfor
endfork

result = \`expensive_lookup(@args) ! E_VARNF, E_INVARG => #-1';
return {"available", available, "result", result};`
  },
  lint: {
    label: "Lint tour (broken)",
    file: "lint_tour.moo",
    code: `// Load this example to exercise the diagnostics panel.
if (player.location = this)
  notify(player);
  description = "An unterminated string;
  sqrt(25, 2);
  for item in (this.contents)
    player:tell(item.name);
endfor`
  }
};

export const VANILLA_USAGE = `import { createMooEditor } from "./moo/index.js";

const editor = createMooEditor(document.querySelector("#editor"), {
  doc: 'if (valid(player))\\n  player:tell("Hello!");\\nendif',
  theme: "dark",
  fontSize: 14,
  tabSize: 2,
  lineNumbers: true,
  lineWrapping: true,
  autocompletion: true,
  linting: true,
  lintDelay: 350,
  history: true,
  onChange: (source) => console.log(source),
  onDiagnostics: (items) => console.log(items)
});

editor.setOption("readOnly", false);
editor.focus();`;

export const PREACT_USAGE = `import React from "react"; // aliased to preact/compat by esbuild
import { createUseStyles } from "react-jss";
import { MooEditor } from "./component/MooEditor.jsx";

const useStyles = createUseStyles({
  workspace: { height: "100%", minHeight: 0 },
  editor: { height: "100%", minWidth: 0 }
});

export function VerbEditor({ value, onChange }) {
  const classes = useStyles();
  return <MooEditor
    className={classes.editor}
    value={value}
    onChange={onChange}
    options={{ theme: "dark", linting: true, lineWrapping: true }}
  />;
}`;
