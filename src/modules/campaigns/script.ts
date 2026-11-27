export type ScriptContent = {
  steps?: { id?: string; text: string }[];
  objections?: { q: string; a: string }[];
};

/** Platzhalter {agent} und {contact} im Skript ersetzen. */
export function fillScript(content: unknown, vars: { agent: string; contact: string }): Required<ScriptContent> {
  const c = (content ?? {}) as ScriptContent;
  const f = (s: string) => s.replaceAll("{agent}", vars.agent).replaceAll("{contact}", vars.contact);
  return {
    steps: (c.steps ?? []).map((s) => ({ ...s, text: f(s.text) })),
    objections: (c.objections ?? []).map((o) => ({ q: f(o.q), a: f(o.a) })),
  };
}
