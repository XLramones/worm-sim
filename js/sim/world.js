/**
 * The world: one animal, one dish, and whatever food you leave in it.
 *
 * What the worm senses becomes stimulation of named sensory neurons. The
 * connectome runs. The balance between its command neurons decides whether the
 * animal crawls forward, backs away, or speeds up. Motor neurons carry the
 * rhythm of the body wave into the muscles.
 */

import { Brain, FIRE_THRESHOLD } from './brain.js';
import { Body, SEGMENTS, LENGTH } from './body.js';
import { describe } from '../data/neurons.js';

export const DISH_RADIUS = 520;
export const FOOD_RADIUS = 16;
export const MAX_FOOD = 48;
export const TICK = 1 / 60;

const BODY_STEPS = 2;

// Gait: 0.44 bends a second, 1.4 waves along the body.
const WAVE_RATE = 1000 / 360;
const WAVE_NUMBER = 8.8 / LENGTH;
const BEND = 8.2 / LENGTH;

// Seconds
const REFRACTORY = 2.4;
const FEED_TIME = 1.7;

// How far the command neurons must lean before the body listens.
const REVERSE_AT = 0.1;
const BOOST_AT = -0.1;

const CELLS = {
	hunger: ['RIML', 'RIMR', 'RICL', 'RICR'],
	nose: ['ASHL', 'ASHR', 'FLPL', 'FLPR', 'OLQDL', 'OLQDR', 'OLQVL', 'OLQVR', 'IL1VL', 'IL1VR'],
	front: ['ALML', 'ALMR', 'AVM'],
	rear: ['PLML', 'PLMR'],
	scentRising: ['ASEL', 'AWAL', 'AWAR'],
	scentFalling: ['ASER', 'AWCL', 'AWCR'],
	texture: ['CEPDL', 'CEPDR', 'CEPVL', 'CEPVR', 'ADEL', 'ADER', 'PDEL', 'PDER'],
	pharynx: ['MCL', 'MCR', 'M3L', 'M3R', 'M4', 'NSML', 'NSMR'],
	forward: ['AVBL', 'AVBR', 'PVCL', 'PVCR'],
	reverse: ['AVAL', 'AVAR', 'AVDL', 'AVDR', 'AVEL', 'AVER'],
	taste: ['ASEL', 'ASER', 'AWAL', 'AWAR', 'AWCL', 'AWCR'],
	steer: ['RIAL', 'RIAR', 'SMBDL', 'SMBDR', 'SMBVL', 'SMBVR'],
	head: ['SMDDL', 'SMDDR', 'SMDVL', 'SMDVR', 'RMDDL', 'RMDDR', 'RMDVL', 'RMDVR', 'RMDL', 'RMDR'],
	omega: ['RIVL', 'RIVR', 'SMDDL', 'SMDDR', 'SMDVL', 'SMDVR'],
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class World extends EventTarget {
	constructor({ random = Math.random } = {}) {
		super();
		this.random = random;
		this.brain = new Brain();
		this.body = new Body();

		this.cells = {};
		for (const group in CELLS) this.cells[group] = CELLS[group].map((n) => this.brain.id(n));

		/** Ids of the 300 neurons, in the order everything else refers to them. */
		this.neurons = this.brain.neurons.map((name) => ({ id: this.brain.id(name), ...describe(name) }));
		/** Activity per neuron, 0 to 1, for display. */
		this.activity = new Float32Array(this.neurons.length);
		this.recent = new Float32Array(this.neurons.length);
		this.usual = new Float32Array(this.neurons.length);

		const motor = (cls, dorsal) =>
			this.neurons.filter((n) => n.cls === cls).map((n) => ({ id: n.id, s: n.s, dorsal }));
		this.motorB = [...motor('DB', true), ...motor('VB', false)];
		this.motorA = [...motor('DA', true), ...motor('VA', false)];
		this.motorAS = motor('AS', true);

		this.target = new Float64Array(SEGMENTS + 1);
		this.bias = new Float64Array(SEGMENTS + 1);
		this.gateForward = new Float64Array(SEGMENTS + 1);
		this.gateReverse = new Float64Array(SEGMENTS + 1);
		this.muscle = new Float64Array(this.brain.dorsal.length);

		this.silenced = new Set();
		this.food = [];
		this.nextFoodId = 1;
		this.reset();
	}

	/** A new worm in the middle of the dish. Food stays where it is. */
	reset() {
		this.brain.reset();
		this.brain.excite(40, this.random);
		this.body.place(0, 0, this.random() * Math.PI * 2);
		this.silenced.clear();
		this.brain.silenced.fill(0);

		this.time = 0;
		this.phase = this.random() * Math.PI * 2;
		this.gait = 1;
		this.pace = 1;
		this.state = 'forward';
		this.stateTime = 0;
		this.refractory = REFRACTORY;
		this.boost = 0;
		this.slow = 0;
		this.omegaSide = 1;
		this.reason = null;

		this.stimuli = [];
		this.held = null;
		this.rates = { forward: 0, reverse: 0, forwardBase: null, reverseBase: null };
		this.lean = 0;
		this.eating = null;
		this.sinceFood = 99;
		this.near = 0;
		this.pump = 0;
		this.scent = 0;
		this.scentTrend = 0;
		this.target_ = null;
		this.heading = this.body.heading();
		this.speed = 0;
		this.wanderSeed = this.random() * 100;
		this.nextImpulse = 14 + this.random() * 14;
		this.wallTime = 0;
		this.bias.fill(0);
		this.muscle.fill(0);
		this.activity.fill(0);
		this.recent.fill(0);
		this.usual.fill(0);
		this.updateGates();

		// Let the network settle before anyone sees it.
		for (let i = 0; i < 120; i++) this.stepBrain();
	}

	// ---- Things you can do to the worm -------------------------------------

	addFood(x, y) {
		const limit = DISH_RADIUS - FOOD_RADIUS * 1.6;
		const r = Math.hypot(x, y);
		if (r > DISH_RADIUS + 60) return null;
		if (r > limit) {
			x *= limit / r;
			y *= limit / r;
		}
		if (this.food.length >= MAX_FOOD) this.food.shift();
		const food = { id: this.nextFoodId++, x, y, amount: 1, age: 0, seed: this.random() };
		this.food.push(food);
		return food;
	}

	clearFood() {
		this.food.length = 0;
		this.eating = null;
		this.target_ = null;
	}

	/** Touch the body at s, from 0 at the nose to 1 at the tail. */
	touch(s) {
		const where = s < 0.09 ? 'nose' : s < 0.52 ? 'front' : 'rear';
		this.stimulateGroup(where, where === 'rear' ? 7 : 3, where === 'rear' ? 0.6 : 0.3);
		this.reason = where;
		this.emit('touch', { where, s });
		return where;
	}

	/** Hold one neuron active until it is released. */
	hold(id) {
		this.held = id;
	}

	release() {
		this.held = null;
	}

	setSilenced(id, on) {
		if (on) this.silenced.add(id);
		else this.silenced.delete(id);
		this.brain.silenced[id] = on ? 1 : 0;
		if (on) {
			this.brain.potential[id] = 0;
			this.brain.pending[id] = 0;
		}
		this.updateGates();
		this.emit('silence', { id, on });
	}

	healAll() {
		for (const id of [...this.silenced]) this.setSilenced(id, false);
	}

	// ---- One tick, a sixtieth of a second ----------------------------------

	step() {
		this.body.remember();
		this.time += TICK;
		this.sense();
		this.stepBrain();
		this.decide();
		this.move();
		this.feed();
	}

	sense() {
		const { body, brain, cells } = this;
		const hx = body.x[0];
		const hy = body.y[0];

		// Scent: the sum of what every food gives off at the nose.
		let scent = 0;
		for (const f of this.food) {
			scent += (f.amount * 200) / (Math.hypot(hx - f.x, hy - f.y) + 1);
			f.age += TICK;
		}
		const change = scent - this.scent;
		this.scent = scent;
		this.scentTrend += (change - this.scentTrend) * 0.1;
		if (this.food.length && !this.eating) {
			if (change > 1e-4) for (const id of cells.scentRising) brain.drive(id, 4);
			else if (change < -1e-4) for (const id of cells.scentFalling) brain.drive(id, 4);
		}

		// Go for the nearest food, and stay with it unless another is clearly closer.
		let best = null;
		let bestDistance = Infinity;
		for (const f of this.food) {
			let d = Math.hypot(hx - f.x, hy - f.y);
			if (f === this.target_) d *= 0.75;
			if (d < bestDistance) {
				bestDistance = d;
				best = f;
			}
		}
		this.target_ = best;

		// Close to food the animal slows and tightens its bends so it doesn't overshoot.
		const reach = best ? Math.hypot(hx - best.x, hy - best.y) : Infinity;
		const near = best && this.steerGate > 0 ? clamp(1 - (reach - 18) / 80, 0, 1) : 0;
		this.near += (near - this.near) * 0.08;

		// The wall is a nose touch, felt once and then adapted to.
		this.wallTime = Math.max(0, this.wallTime - TICK);
		if (body.noseContact > 0.2 && this.wallTime === 0 && this.state === 'forward') {
			this.stimulateGroup('nose', 3, 0.35);
			this.reason = 'wall';
			this.wallTime = 2.2;
		}
	}

	stimulateGroup(group, strength, seconds) {
		this.stimuli.push({ ids: this.cells[group], strength, left: seconds });
	}

	stepBrain() {
		const { brain, cells } = this;

		for (const id of cells.hunger) brain.drive(id, 1);
		for (const s of this.stimuli) {
			for (const id of s.ids) brain.drive(id, s.strength);
			s.left -= TICK;
		}
		this.stimuli = this.stimuli.filter((s) => s.left > 0);
		if (this.held !== null) brain.drive(this.held, 9);

		// The rhythm of the body wave, felt by the motor neurons along the cord.
		const forward = Math.max(0, this.gait);
		const backward = Math.max(0, -this.gait);
		const beat = (cells_, gain) => {
			if (gain <= 0) return;
			for (const m of cells_) {
				const wave = Math.sin(this.phase - WAVE_NUMBER * LENGTH * m.s) * (m.dorsal ? -1 : 1);
				if (wave > 0) brain.inject(m.id, 9 * gain * wave);
			}
		};
		beat(this.motorB, forward);
		beat(this.motorA, backward);
		beat(this.motorAS, Math.abs(this.gait) * 0.8);

		if (this.eating) {
			for (const id of cells.texture) brain.drive(id, 1);
			this.pump += TICK * 3.4;
			if (this.pump % 1 < 0.35) for (const id of cells.pharynx) brain.drive(id, 1);
		}

		brain.step();

		// Muscles are slower than neurons.
		for (let row = 0; row < this.muscle.length; row++) {
			const d = Math.max(0, brain.dorsal[row]);
			const v = Math.max(0, brain.ventral[row]);
			const pull = (v - d) / (v + d + 18);
			this.muscle[row] += (pull - this.muscle[row]) * 0.14;
		}

		for (let i = 0; i < this.neurons.length; i++) {
			const id = this.neurons[i].id;
			const level = brain.fired[id] ? 1 : clamp(brain.potential[id] / FIRE_THRESHOLD, 0, 1) * 0.25;
			const r = this.recent[i];
			this.recent[i] = r + (level - r) * (level > r ? 0.22 : 0.05);
			this.usual[i] += (this.recent[i] - this.usual[i]) * 0.004;
			// Steady firing is a glow. A change is a flash.
			const change = Math.max(0, this.recent[i] - this.usual[i]);
			this.activity[i] = Math.min(1, this.recent[i] * 0.5 + change * 0.9);
		}
	}

	decide() {
		const { brain, cells, rates } = this;
		const rate = (ids) => {
			let n = 0;
			for (const id of ids) n += brain.fired[id];
			return n / ids.length;
		};
		rates.forward += (rate(cells.forward) - rates.forward) * 0.1;
		rates.reverse += (rate(cells.reverse) - rates.reverse) * 0.1;
		if (rates.forwardBase === null) {
			rates.forwardBase = rates.forward;
			rates.reverseBase = rates.reverse;
		}
		// Adapt to whatever is constant. Only a change is worth reacting to.
		rates.forwardBase += (rates.forward - rates.forwardBase) * 0.006;
		rates.reverseBase += (rates.reverse - rates.reverseBase) * 0.006;
		this.lean = rates.reverse - rates.reverseBase - (rates.forward - rates.forwardBase);

		// Left alone, a worm backs up and turns a couple of times a minute.
		this.nextImpulse -= TICK;
		if (this.nextImpulse <= 0) {
			this.nextImpulse = 16 + this.random() * 18;
			if (!this.eating && !this.target_) {
				this.stimuli.push({ ids: cells.reverse, strength: 2, left: 0.3 });
				this.reason = 'spontaneous';
			}
		}

		this.stateTime -= TICK;
		this.refractory = Math.max(0, this.refractory - TICK);
		this.boost = Math.max(0, this.boost - TICK);

		if (this.state === 'forward') {
			// Dopamine from the texture of food holds the animal in place, so it
			// takes a real fright to pull it away from a meal.
			const threshold = REVERSE_AT + 0.1 * this.slow;
			if (this.refractory === 0 && this.lean > threshold) {
				const strength = clamp((this.lean - threshold) / 0.12, 0, 1);
				this.enter('reverse', 1.3 + strength * 1.1);
			} else if (this.boost === 0 && this.lean < BOOST_AT) {
				this.boost = 2.4;
				this.reason = null;
			}
		} else if (this.state === 'reverse' && this.stateTime <= 0) {
			this.omegaSide = this.chooseSide();
			this.enter('turn', this.reason === 'front' ? 1.1 : 1.75);
		} else if (this.state === 'turn' && this.stateTime <= 0) {
			this.refractory = REFRACTORY;
			this.reason = null;
			this.enter('forward', 0);
		}

		const direction = this.state === 'reverse' ? -1 : 1;
		this.gait += (direction - this.gait) * (1 - Math.exp(-TICK / 0.16));
	}

	enter(state, seconds) {
		if (state === this.state) return;
		this.state = state;
		this.stateTime = seconds;
		this.emit('state', { state });
	}

	/** Turn toward food if there is any, otherwise toward the open dish. */
	chooseSide() {
		const { body } = this;
		let angle;
		if (this.target_) {
			angle = wrap(Math.atan2(this.target_.y - body.y[0], this.target_.x - body.x[0]) - this.heading);
		} else if (this.reason === 'wall' || Math.hypot(body.x[0], body.y[0]) > DISH_RADIUS * 0.7) {
			angle = wrap(Math.atan2(-body.y[0], -body.x[0]) - this.heading);
		} else {
			return this.random() < 0.5 ? -1 : 1;
		}
		return angle < 0 ? -1 : 1;
	}

	move() {
		const { body, target, bias } = this;
		const turn = this.steering();

		// Heading is steadier than the nose, which swings with every bend.
		const h = body.heading();
		this.heading += wrap(h - this.heading) * 0.05;

		// Feeding and fear change the pace.
		const wantSlow = this.eating ? 1 : 0;
		this.slow += (wantSlow - this.slow) * (wantSlow ? 0.3 : 0.05);
		const pace = (1 - 0.9 * this.slow) * (1 - 0.3 * this.near) * (this.boost > 0 ? 1.75 : 1) * (this.state === 'reverse' ? 1.25 : 1);
		this.pace += (pace - this.pace) * (pace < this.pace ? 0.2 : 0.06);
		const command = this.state === 'reverse' ? 1 : this.forwardCommand;
		this.phase += WAVE_RATE * this.gait * this.pace * command * TICK;

		// A turn begins at the head and runs down the body as it crawls through it.
		const shift = (this.speed * TICK * SEGMENTS) / LENGTH;
		if (shift >= 0) {
			for (let i = SEGMENTS; i > 0; i--) bias[i] += (bias[i - 1] - bias[i]) * Math.min(1, shift);
		} else {
			for (let i = 0; i < SEGMENTS; i++) bias[i] += (bias[i + 1] - bias[i]) * Math.min(1, -shift);
			bias[SEGMENTS] *= 0.9;
		}
		for (let i = 0; i < 7; i++) bias[i] += (turn - bias[i]) * (0.3 - i * 0.03);

		const rows = this.muscle.length;
		const back = clamp(-this.gait, 0, 1);
		for (let i = 1; i < SEGMENTS; i++) {
			const s = i / SEGMENTS;
			const swell = (1.12 - 0.32 * s) * (1 - 0.34 * this.near * clamp(1.6 - 2.4 * s, 0, 1));
			const gate = this.gateForward[i] * (1 - back) + this.gateReverse[i] * back;
			const wave = Math.sin(this.phase - WAVE_NUMBER * LENGTH * s);
			const pull = this.muscle[Math.min(rows - 1, Math.floor(s * rows))];
			target[i] = BEND * (swell * gate * (0.86 * wave + 0.32 * pull) - bias[i]);
		}

		let advance = 0;
		for (let n = 0; n < BODY_STEPS; n++) {
			body.step(target, TICK / BODY_STEPS, DISH_RADIUS);
			advance += body.advance;
		}
		this.speed += (advance / TICK - this.speed) * 0.06;
	}

	/** How hard to turn right now: positive is clockwise on screen. */
	steering() {
		const { body } = this;
		if (this.state === 'turn') {
			// An omega turn: the head curls back far enough to face the other way.
			return this.omegaSide * 1.25 * this.omegaGate;
		}
		if (this.state === 'reverse') return 0;

		const t = this.time + this.wanderSeed;
		const wander = 0.2 * Math.sin(t / 2.1) + 0.12 * Math.sin(t / 0.87 + 1.7) + 0.12 * Math.sin(t / 5.3 + 0.6);

		if (this.target_ && this.steerGate > 0) {
			// Aim the middle of the swing at the food, not the tip of the nose.
			let px = 0;
			let py = 0;
			for (let i = 0; i < 12; i++) {
				px += body.x[i] / 12;
				py += body.y[i] / 12;
			}
			const dx = this.target_.x - px;
			const dy = this.target_.y - py;
			const off = wrap(Math.atan2(dy, dx) - this.heading);
			const pull = clamp(off / 0.8, -1, 1) * 0.72;
			return wander * (1 - 0.7 * this.steerGate) + pull * this.steerGate;
		}
		return wander;
	}

	feed() {
		const { body } = this;
		const mx = body.x[0];
		const my = body.y[0];
		let found = null;
		for (const f of this.food) {
			const reach = f === this.eating ? FOOD_RADIUS + 8 : foodRadius(f) + 5;
			if (Math.hypot(mx - f.x, my - f.y) < reach) found = f;
		}
		if (found) {
			if (!this.eating) this.emit('feed', { food: found });
			this.sinceFood = 0;
			found.amount -= TICK / FEED_TIME;
			// Suction draws what is left toward the mouth.
			found.x += (mx - found.x) * 1.4 * TICK;
			found.y += (my - found.y) * 1.4 * TICK;
			if (found.amount <= 0.02) {
				this.food.splice(this.food.indexOf(found), 1);
				this.emit('eaten', { food: found });
				if (this.target_ === found) this.target_ = null;
				found = null;
			}
		}
		this.sinceFood += TICK;
		this.eating = found;
	}

	// ---- What silencing a neuron costs -------------------------------------

	/** Recompute which parts of the animal still work. */
	updateGates() {
		const alive = (ids) => ids.reduce((n, id) => n + (this.brain.silenced[id] ? 0 : 1), 0) / ids.length;
		const { cells } = this;

		this.forwardCommand = alive(cells.forward);
		this.steerGate = alive(cells.taste) * alive(cells.steer);
		this.omegaGate = alive(cells.omega);
		const head = alive(cells.head);

		// Each stretch of body answers to the motor neurons that reach it.
		const local = (motors, s) => {
			let total = 0;
			let working = 0;
			for (const m of motors) {
				const w = Math.exp(-(((m.s - s) / 0.07) ** 2));
				total += w;
				if (!this.brain.silenced[m.id]) working += w;
			}
			return total > 0 ? working / total : 1;
		};
		for (let i = 0; i <= SEGMENTS; i++) {
			const s = i / SEGMENTS;
			const inHead = clamp((0.26 - s) / 0.1, 0, 1);
			this.gateForward[i] = head * inHead + local(this.motorB, s) * (1 - inHead);
			this.gateReverse[i] = head * inHead + local(this.motorA, s) * (1 - inHead);
		}
	}

	// ---- Readouts ------------------------------------------------------------

	/** A short name for what the worm is doing. */
	get behavior() {
		if (this.state === 'reverse') return 'backing';
		if (this.state === 'turn') return 'turning';
		if (this.eating || this.sinceFood < 0.4) return 'feeding';
		if (this.boost > 0) return 'fleeing';
		if (this.speed < 8) return 'resting';
		if (this.target_ && this.steerGate > 0) return 'tracking';
		return 'exploring';
	}

	emit(type, detail) {
		this.dispatchEvent(new CustomEvent(type, { detail }));
	}
}

export function foodRadius(food) {
	return FOOD_RADIUS * Math.sqrt(Math.max(0, food.amount));
}
