/**
 * How a figure shows its neuron firing.
 *
 * A spike is shown as news, not as a level. Each neuron keeps two running
 * rates: what it is doing now (the last tenth of a second or so) and what it
 * usually does (the last few seconds). A neuron firing at its usual pace just
 * holds its arms a little out, steady. When it fires above its usual pace the
 * arms flick up, a few red strokes flash at the head, and a motor neuron's
 * niche throws a wash of light that dims more slowly. So the theatre is quiet
 * at rest, and a burst, or a cell waking up, is what catches the eye.
 */

import { TICK } from '../sim/world.js';
import { clamp, smooth } from './random.js';

const NOW = TICK / 0.12;
const USUAL = TICK / 4;
const LIFT_FALL = Math.exp(-TICK / 0.22); // raised arms come down in about half a second
const FLASH_FALL = Math.exp(-TICK / 0.05); // the red flash is gone almost at once
const GLOW_FALL = Math.exp(-TICK / 0.3); // the light from a niche lingers a little

export class Pulse {
	constructor(world) {
		this.world = world;
		this.ids = world.neurons.map((n) => n.id);
		const n = this.ids.length;
		this.now = new Float32Array(n);
		this.usual = new Float32Array(n);
		this.kick = new Float32Array(n);
		this.flash = new Float32Array(n);
		this.glow = new Float32Array(n);
		this.ticks = 0;
	}

	reset() {
		for (const a of [this.now, this.usual, this.kick, this.flash, this.glow]) a.fill(0);
		this.ticks = 0;
	}

	/** One simulation tick. */
	step() {
		const { fired } = this.world.brain;
		const { held } = this.world;
		const { ids, now, usual, kick, flash, glow } = this;
		// Until there are a few seconds to go on, "usual" is the average so far,
		// so a fresh worm doesn't open with the whole house firing at once.
		const learn = Math.max(USUAL, 1 / (++this.ticks + 2));
		for (let i = 0; i < ids.length; i++) {
			const f = fired[ids[i]];
			now[i] += (f - now[i]) * NOW;
			// A neuron you are holding stays news for as long as you hold it.
			if (ids[i] !== held) usual[i] += (f - usual[i]) * learn;
			kick[i] *= LIFT_FALL;
			flash[i] *= FLASH_FALL;
			glow[i] *= GLOW_FALL;
			if (!f) continue;
			const news = clamp((1.6 * (now[i] - usual[i] * 1.4)) / (now[i] + 0.02), 0, 1);
			kick[i] = Math.max(kick[i], news);
			flash[i] = Math.max(flash[i], news);
			glow[i] = Math.max(glow[i], news);
		}
	}

	/** How high the arms are, 0 to 1: a steady hum, plus whatever is news. */
	lift(i) {
		const hum = 0.24 * smooth(0, 0.2, this.usual[i]);
		return hum + (1 - hum) * this.kick[i];
	}
}
