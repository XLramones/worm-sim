/* C. Elegans Connectome ported to Javascript
/* Based on the python GoPiGo Connectome by Timothy Busbice, Gabriel Garrett, Geoffrey Churchill
/* Find it here: https://github.com/Connectome/GoPiGo
/* Pls do not remove this header - zrispo
 */

import { weights } from '../data/connectome-weights.js';

export const FIRE_THRESHOLD = 30;
const LEAK = 0.85;

/** Body-wall muscle rows, head to tail. Each row has four cells: MDL, MDR, MVL, MVR. */
export const MUSCLE_ROWS = 24;

const BACKWARD = ['AVAL', 'AVAR', 'AVDL', 'AVDR', 'AVEL', 'AVER'];
const FORWARD = ['AVBL', 'AVBR', 'PVCL', 'PVCR'];

/**
 * Synapse counts say how strongly two cells are wired, not whether the synapse
 * excites or inhibits. The dataset only carries the sign for the GABAergic
 * motor neurons, which leaves the animal unable to tell which way to go. Two
 * sets of signs are known well enough to add:
 *
 * - Touch cells excite one command group and inhibit the other, so the worm
 *   backs away from a touch in front and hurries from one behind (Chalfie et
 *   al., 1985).
 * - The forward and backward command groups inhibit each other, so one wins
 *   (Roberts et al., 2016).
 */
const INHIBITORY = new Map([
	...['ALML', 'ALMR', 'AVM'].map((pre) => [pre, FORWARD]),
	...['PLML', 'PLMR'].map((pre) => [pre, BACKWARD]),
	...BACKWARD.map((pre) => [pre, FORWARD]),
	...FORWARD.map((pre) => [pre, BACKWARD]),
]);

const isMuscle = (name) => name.startsWith('MV') || /^MD[LR]/.test(name);

/**
 * A leaky integrate-and-fire network over the mapped connectome.
 *
 * Every cell sums what arrives at its synapses, loses 15% of that each tick,
 * and fires when the total passes the threshold. State lives in typed arrays
 * with the synapses in compressed rows, so a tick is a few microseconds.
 */
export class Brain {
	constructor({ polarity = true } = {}) {
		const index = new Map();
		const add = (name) => {
			if (!index.has(name)) index.set(name, index.size);
		};
		// Insertion order is firing order, so keep it the same as the dataset.
		for (const pre in weights) {
			add(pre);
			for (const post in weights[pre]) add(post);
		}

		this.index = index;
		this.names = [...index.keys()];
		this.size = this.names.length;

		const rowPtr = new Uint32Array(this.size + 1);
		const cols = [];
		const vals = [];
		this.names.forEach((name, i) => {
			rowPtr[i] = cols.length;
			const row = weights[name];
			for (const post in row) {
				const flip = polarity && INHIBITORY.get(name)?.includes(post);
				cols.push(index.get(post));
				vals.push(flip ? -Math.abs(row[post]) : row[post]);
			}
		});
		rowPtr[this.size] = cols.length;

		this.rowPtr = rowPtr;
		this.cols = Uint16Array.from(cols);
		this.vals = Float64Array.from(vals);

		/** Cells that can fire. Muscles only listen. */
		this.canFire = Uint8Array.from(this.names, (n) => (isMuscle(n) || n === 'MVULVA' ? 0 : 1));
		/** Neurons, meaning every cell with outgoing synapses. */
		this.neurons = this.names.filter((n) => n in weights);

		this.potential = new Float64Array(this.size);
		this.pending = new Float64Array(this.size);
		this.fired = new Uint8Array(this.size);
		this.driven = new Uint8Array(this.size);
		this.silenced = new Uint8Array(this.size);

		this.dorsalMuscle = [];
		this.ventralMuscle = [];
		for (let row = 1; row <= MUSCLE_ROWS; row++) {
			const id = String(row).padStart(2, '0');
			const ids = (...names) => names.map((n) => index.get(n + id)).filter((i) => i !== undefined);
			this.dorsalMuscle.push(ids('MDL', 'MDR'));
			this.ventralMuscle.push(ids('MVL', 'MVR'));
		}
		this.dorsal = new Float64Array(MUSCLE_ROWS);
		this.ventral = new Float64Array(MUSCLE_ROWS);
	}

	id(name) {
		return this.index.get(name);
	}

	reset() {
		this.potential.fill(0);
		this.pending.fill(0);
		this.fired.fill(0);
		this.driven.fill(0);
	}

	/** Deliver a cell's output to everything it synapses onto, as if it fired. */
	stimulate(i, times = 1) {
		if (this.silenced[i]) return;
		const { rowPtr, cols, vals, pending } = this;
		for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) pending[cols[k]] += vals[k] * times;
	}

	/** Stimulate a cell from outside the network, and let it show as firing. */
	drive(i, times = 1) {
		if (this.silenced[i]) return;
		this.driven[i] = 1;
		this.stimulate(i, times);
	}

	/** Push current into a cell without forcing it to fire. */
	inject(i, amount) {
		if (!this.silenced[i]) this.pending[i] += amount;
	}

	/** Kick a random handful of neurons so the network starts awake. */
	excite(count, random = Math.random) {
		for (let n = 0; n < count; n++) {
			this.stimulate(this.id(this.neurons[Math.floor(random() * this.neurons.length)]));
		}
	}

	step() {
		const { size, potential, pending, fired, driven, silenced, canFire } = this;

		for (let i = 0; i < size; i++) {
			fired[i] = driven[i];
			driven[i] = 0;
			if (!canFire[i] || silenced[i] || potential[i] <= FIRE_THRESHOLD) continue;
			fired[i] = 1;
			this.stimulate(i);
			pending[i] = 0;
		}

		// Muscles are read and drained every tick.
		for (let row = 0; row < MUSCLE_ROWS; row++) {
			this.dorsal[row] = drain(pending, this.dorsalMuscle[row]);
			this.ventral[row] = drain(pending, this.ventralMuscle[row]);
		}

		potential.set(pending);
		for (let i = 0; i < size; i++) pending[i] *= LEAK;
	}
}

function drain(values, ids) {
	let sum = 0;
	for (const i of ids) {
		sum += values[i];
		values[i] = 0;
	}
	return sum;
}
