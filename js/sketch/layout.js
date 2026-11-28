/** Where everything sits on the sheet, worked out from the window size. */

import { clamp } from './random.js';

export function computeLayout(W, H) {
	const ruleTop = Math.round(clamp(H * 0.1, 58, 110));
	const ruleBot = H - Math.round(clamp(H * 0.135, 90, 150));
	const Hc = ruleBot - ruleTop;
	const horizon = ruleTop + Hc * 0.64;
	// The facade is drawn in its own units: 1180 wide, 525 tall, mouth at the origin.
	const s = Math.min((horizon - ruleTop + 2) / 525, (W * 0.64) / 1180);
	return {
		W,
		H,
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
