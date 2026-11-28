/**
 * The body: an inextensible chain crawling over agar.
 *
 * Muscles set the curvature of the chain. The agar does the rest. It is about
 * thirty times easier to slide a worm lengthwise than sideways, so a wave of
 * bending running from head to tail pushes the animal forward along its own
 * track. There is no inertia at this scale: every step solves for the one rigid
 * motion that leaves the net force and torque from drag at zero. That makes it
 * exact, stable at any speed, and incapable of drifting.
 */

export const SEGMENTS = 48;
/** Body length in world units. An adult is about one millimeter long. */
export const LENGTH = 204;
export const MICRONS_PER_UNIT = 1000 / LENGTH;

const STEP = LENGTH / SEGMENTS;
const DRAG_ALONG = 1;
const DRAG_ACROSS = 32;
const WALL_STIFFNESS = 900;
/** How quickly the body settles into the shape its muscles ask for, in seconds. */
const MUSCLE_TIME = 0.07;

/** Half-width of the body in world units, at s from 0 (nose) to 1 (tail tip). */
export function radiusAt(s) {
	const k = 1 - Math.min(1, s / 0.05);
	const nose = Math.pow(Math.max(0, 1 - k * k * k), 0.5);
	const neck = 1 - 0.24 * Math.pow(Math.max(0, 1 - s / 0.26), 1.6);
	const tail = s < 0.72 ? 1 : Math.pow(Math.max(0, 1 - ((s - 0.72) / 0.28) ** 1.7), 1.15);
	const belly = 1 + 0.07 * Math.exp(-(((s - 0.5) / 0.22) ** 2));
	return 7.6 * nose * neck * belly * tail;
}

export class Body {
	constructor() {
		const n = SEGMENTS + 1;
		this.x = new Float64Array(n);
		this.y = new Float64Array(n);
		this.prevX = new Float64Array(n);
		this.prevY = new Float64Array(n);
		this.angle = new Float64Array(SEGMENTS);
		this.curvature = new Float64Array(n);
		this.nextX = new Float64Array(n);
		this.nextY = new Float64Array(n);
		this.radius = Float64Array.from({ length: n }, (_, i) => radiusAt(i / SEGMENTS));
		/** How far into the wall the nose was pressed on the last step. */
		this.noseContact = 0;
		/** Distance travelled forward along the body on the last step. */
		this.advance = 0;
	}

	/** Lay the worm out along a gentle wave with its middle at (x, y), facing `heading`. */
	place(x, y, heading) {
		const tailward = heading + Math.PI;
		let px = 0;
		let py = 0;
		for (let i = 0; i <= SEGMENTS; i++) {
			this.x[i] = px;
			this.y[i] = py;
			if (i === SEGMENTS) break;
			const a = tailward + 0.7 * Math.cos((i / SEGMENTS) * 8.6);
			this.angle[i] = a;
			px += STEP * Math.cos(a);
			py += STEP * Math.sin(a);
		}
		for (let i = 1; i < SEGMENTS; i++) {
			this.curvature[i] = (this.angle[i] - this.angle[i - 1]) / STEP;
		}
		const mid = SEGMENTS >> 1;
		const dx = x - this.x[mid];
		const dy = y - this.y[mid];
		for (let i = 0; i <= SEGMENTS; i++) {
			this.x[i] += dx;
			this.y[i] += dy;
		}
		this.remember();
	}

	/** Keep the current pose so frames can be drawn between steps. */
	remember() {
		this.prevX.set(this.x);
		this.prevY.set(this.y);
	}

	/**
	 * @param {Float64Array} target curvature asked of each joint
	 * @param {number} dt seconds
	 * @param {number} wall radius of the dish, centerd on the origin
	 */
	step(target, dt, wall) {
		const { x, y, nextX, nextY, angle, curvature, radius } = this;
		const ease = 1 - Math.exp(-dt / MUSCLE_TIME);

		// 1. Bend. The head end is pinned for now; drag decides where it really goes.
		for (let i = 1; i < SEGMENTS; i++) curvature[i] += (target[i] - curvature[i]) * ease;
		nextX[0] = x[0];
		nextY[0] = y[0];
		let a = angle[0];
		let cx = nextX[0];
		let cy = nextY[0];
		for (let i = 0; i < SEGMENTS; i++) {
			if (i > 0) a += curvature[i] * STEP;
			angle[i] = a;
			nextX[i + 1] = nextX[i] + STEP * Math.cos(a);
			nextY[i + 1] = nextY[i] + STEP * Math.sin(a);
			cx += nextX[i + 1];
			cy += nextY[i + 1];
		}
		cx /= SEGMENTS + 1;
		cy /= SEGMENTS + 1;

		// 2. Sum the drag from every segment as a 3x3 system in (dx, dy, turn).
		let a11 = 0, a12 = 0, a13 = 0, a22 = 0, a23 = 0, a33 = 0;
		let b1 = 0, b2 = 0, b3 = 0;
		const resist = (kxx, kxy, kyy, rx, ry, dx, dy) => {
			const px = -ry;
			const py = rx;
			const kpx = kxx * px + kxy * py;
			const kpy = kxy * px + kyy * py;
			const fx = kxx * dx + kxy * dy;
			const fy = kxy * dx + kyy * dy;
			a11 += kxx;
			a12 += kxy;
			a22 += kyy;
			a13 += kpx;
			a23 += kpy;
			a33 += px * kpx + py * kpy;
			b1 -= fx;
			b2 -= fy;
			b3 -= px * fx + py * fy;
		};

		const extra = DRAG_ACROSS - DRAG_ALONG;
		for (let i = 0; i < SEGMENTS; i++) {
			const nx = -Math.sin(angle[i]);
			const ny = Math.cos(angle[i]);
			const mx = (nextX[i] + nextX[i + 1]) / 2;
			const my = (nextY[i] + nextY[i + 1]) / 2;
			resist(
				DRAG_ALONG + extra * nx * nx,
				extra * nx * ny,
				DRAG_ALONG + extra * ny * ny,
				mx - cx,
				my - cy,
				mx - (x[i] + x[i + 1]) / 2,
				my - (y[i] + y[i + 1]) / 2,
			);
		}

		// 3. The wall pushes back on anything that reaches it.
		this.noseContact = 0;
		for (let i = 0; i <= SEGMENTS; i++) {
			const r = Math.hypot(nextX[i], nextY[i]);
			const press = r + radius[i] - wall;
			if (press <= 0) continue;
			if (i < 3) this.noseContact = Math.max(this.noseContact, press);
			const ux = nextX[i] / r;
			const uy = nextY[i] / r;
			resist(
				WALL_STIFFNESS * ux * ux,
				WALL_STIFFNESS * ux * uy,
				WALL_STIFFNESS * uy * uy,
				nextX[i] - cx,
				nextY[i] - cy,
				press * ux,
				press * uy,
			);
		}

		// 4. Solve, then move the whole body by the answer.
		const c11 = a22 * a33 - a23 * a23;
		const c12 = a13 * a23 - a12 * a33;
		const c13 = a12 * a23 - a13 * a22;
		const det = a11 * c11 + a12 * c12 + a13 * c13;
		const c22 = a11 * a33 - a13 * a13;
		const c23 = a12 * a13 - a11 * a23;
		const c33 = a11 * a22 - a12 * a12;
		const dx = (c11 * b1 + c12 * b2 + c13 * b3) / det;
		const dy = (c12 * b1 + c22 * b2 + c23 * b3) / det;
		const turn = (c13 * b1 + c23 * b2 + c33 * b3) / det;

		const cos = Math.cos(turn);
		const sin = Math.sin(turn);
		let advance = 0;
		for (let i = 0; i <= SEGMENTS; i++) {
			const rx = nextX[i] - cx;
			const ry = nextY[i] - cy;
			const nx = cx + dx + rx * cos - ry * sin;
			const ny = cy + dy + rx * sin + ry * cos;
			if (i < SEGMENTS) {
				advance -= (nx - x[i]) * Math.cos(angle[i] + turn) + (ny - y[i]) * Math.sin(angle[i] + turn);
			}
			x[i] = nx;
			y[i] = ny;
		}
		for (let i = 0; i < SEGMENTS; i++) angle[i] += turn;
		this.advance = advance / SEGMENTS;
	}

	/** Direction the animal as a whole is facing, averaged over the front third. */
	heading() {
		const k = Math.round(SEGMENTS * 0.36);
		return Math.atan2(this.y[0] - this.y[k], this.x[0] - this.x[k]);
	}

	/** Closest point on the body to (px, py). */
	nearest(px, py) {
		let best = { distance: Infinity, s: 0, index: 0, edge: Infinity };
		for (let i = 0; i < SEGMENTS; i++) {
			const ex = this.x[i + 1] - this.x[i];
			const ey = this.y[i + 1] - this.y[i];
			const t = Math.max(0, Math.min(1, ((px - this.x[i]) * ex + (py - this.y[i]) * ey) / (STEP * STEP)));
			const d = Math.hypot(px - this.x[i] - ex * t, py - this.y[i] - ey * t);
			if (d < best.distance) {
				best = { distance: d, s: (i + t) / SEGMENTS, index: i, edge: d - this.radius[i] };
			}
		}
		return best;
	}
}
