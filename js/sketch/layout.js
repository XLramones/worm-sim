/** Where everything sits on the sheet, worked out from the window size. */

import { clamp } from './random.js';

/**
 * `W` and `H` are the part of the sheet that is safe to draw on. `bleed` is how
 * far the paper runs past it on each side, under a notch, a Dynamic Island or a
 * home bar, where the rules and the stage floor carry on but nothing to read or
 * touch is put. `touch` means fingers rather than a mouse.
 */
export function computeLayout(W, H, { bleed = { l: 0, r: 0, t: 0, b: 0 }, touch = false } = {}) {
	const ruleTop = Math.round(clamp(H * 0.1, 58, 110));
	const ruleBot = H - Math.round(clamp(H * 0.135, 90, 150));
	const Hc = ruleBot - ruleTop;
	const horizon = ruleTop + Hc * 0.64;
	// The facade is drawn in its own units: 1180 wide, 525 tall, mouth at the origin.
	const s = Math.min((horizon - ruleTop + 2) / 525, (W * 0.64) / 1180);
	return {
		W,
		H,
		bleed,
		touch,
		ruleTop,
		ruleBot,
		Hc,
		horizon,
		s,
		faceX: W / 2,
		faceY: horizon - 280 * s,
		/** Where the stage floor vanishes, a little above the foot of the facade. */
		vanish: horizon - Hc * 0.03,
		margin: clamp(W * 0.02, 18, 34),
	};
}
