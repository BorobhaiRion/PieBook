import { compile, type Config, type TopLevelSpec } from "vega-lite";

/**
 * Importing vega-lite adds a toJSON method to JavaScript's own Set, for the whole server.
 * That breaks how React sends pages ("Set objects are not supported"). So the method is
 * taken away here and lent back only while vega-lite compiles, which never pauses midway.
 */
const sets = Set.prototype as { toJSON?: () => string };
// Kept globally, because development reloads this file but not vega-lite.
const store = globalThis as { vegaLiteSetToJSON?: () => string };
store.vegaLiteSetToJSON ??= sets.toJSON;
delete sets.toJSON;

export function compileChart(spec: TopLevelSpec, config: Config) {
  sets.toJSON = store.vegaLiteSetToJSON;
  try {
    return compile(spec, { config }).spec;
  } finally {
    delete sets.toJSON;
  }
}
