// Fostering + growth simulation hooks (owned by the fostering piece).
// Registers functions in simHooks (state.js) that run on every real-time tick:
// new foster offers arriving, readiness for forever homes, letters from alumni, growth milestones.
import { simHooks } from './state.js';
simHooks.push((state, now, dtH) => { /* implemented by fostering piece */ });
