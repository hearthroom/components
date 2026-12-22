// What an AI seat answers in the wolf6 tests: the tool of the step that is up, every field filled in.
import { SEAT_TOOLS, toolFor } from '../../cards/wolf6/rules.mjs';

const NOTHING = { note: '', packChat: '', speech: '', suspect: 'none', claim: 'none', check: 'none', result: 'none', explode: false, reason: '', action: 'pass', target: 'none', campaign: 'stay', shoot: 'none' };
/** A full answer to a tool: the given fields it has, and the word for nothing in the others; a field given as undefined is left out. */
export const fill = (tool, args = {}) => Object.fromEntries(Object.keys(SEAT_TOOLS[tool].schema.properties).map((k) => [k, k in args ? args[k] : NOTHING[k]]).filter(([, v]) => v !== undefined));
/** The bound seat answers what it is asked. */
export const reply = (g, args) => { const tool = toolFor(g.state); return g.dispatch(tool, fill(tool, args), { source: 'model' }); };
