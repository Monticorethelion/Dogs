// Scene registry. Each scene is an object: { enter(params), exit(), update(dt), draw(ctx), onDown(p), onMove(p), onUp(p), onBack() }
// Each piece owns its own scene file.
import { title } from './title.js';
import { intro } from './intro.js';
import { home } from './home.js';
import { walk } from './walk.js';
import { training } from './training.js';
import { contest } from './contest.js';
import { shop } from './shop.js';
import { foster } from './foster.js';
import { gallery } from './gallery.js';
import { dog3d } from './dog3d.js';
import { newdogs } from './newdogs.js';

export const scenes = { title, intro, home, walk, training, contest, shop, foster, gallery, dog3d, newdogs };
