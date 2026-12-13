// Import this before anything that loads @openuidev/lang-core.
// The page's policy has no 'unsafe-eval'. zod probes for eval the first time an object schema is made (OpenUI's parser
// makes some while it loads), and the browser reports the caught probe as a policy violation. `jitless` skips the probe.
// test/ui/check-visuals.js fails if this stops running first.
import { z } from 'zod/v4';

z.config({ jitless: true });
