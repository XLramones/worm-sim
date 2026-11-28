/**
 * Springs. `response` is roughly how long a move takes in seconds, `damping`
 * is 1 for no overshoot. They can be retargeted mid-flight and keep their speed.
 */

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduced.matches;

export class Spring {
	constructor(value = 0, { response = 0.42, damping = 0.86 } = {}) {
		this.value = value;
		this.target = value;
		this.velocity = 0;
		this.response = response;
		this.damping = damping;
	}

	set(target) {
		this.target = target;
	}

	jump(value) {
		this.value = value;
		this.target = value;
		this.velocity = 0;
	}

	get resting() {
		return Math.abs(this.target - this.value) < 0.0005 && Math.abs(this.velocity) < 0.005;
	}

	step(dt) {
		if (this.resting) {
			this.value = this.target;
			this.velocity = 0;
			return this.value;
		}
		const omega = (2 * Math.PI) / this.response;
		const steps = Math.max(1, Math.ceil(dt / 0.004));
		const h = dt / steps;
		for (let i = 0; i < steps; i++) {
			const force = omega * omega * (this.target - this.value) - 2 * this.damping * omega * this.velocity;
			this.velocity += force * h;
			this.value += this.velocity * h;
		}
		return this.value;
	}
}
