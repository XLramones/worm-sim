/**
 * Turns the simulated chain into the smooth centerline that gets drawn.
 * Frames land between simulation steps, so poses are blended first, then
 * subdivided with a Catmull-Rom curve.
 */

import { SEGMENTS, LENGTH, radiusAt } from '../sim/body.js';

const SUBDIVIDE = 4;
export const SAMPLES = SEGMENTS * SUBDIVIDE + 1;
/** Extra rings past the nose and tail so soft edges and glow have room. */
export const CAP = 4;
const CAP_LENGTH = 5;
export const RINGS = SAMPLES + CAP * 2;

/** Room on each side of the body for halos. */
export const MARGIN = 3.2;

export class Spine {
	constructor() {
		this.x = new Float32Array(SAMPLES);
		this.y = new Float32Array(SAMPLES);
		this.nx = new Float32Array(SAMPLES);
		this.ny = new Float32Array(SAMPLES);
		// x, y, s, lateral, normal x, normal y
		this.vertices = new Float32Array(RINGS * 2 * 6);
		this.px = new Float64Array(SEGMENTS + 1);
		this.py = new Float64Array(SEGMENTS + 1);
	}

	update(body, alpha) {
		const { px, py, x, y, nx, ny } = this;
		for (let i = 0; i <= SEGMENTS; i++) {
			px[i] = body.prevX[i] + (body.x[i] - body.prevX[i]) * alpha;
			py[i] = body.prevY[i] + (body.y[i] - body.prevY[i]) * alpha;
		}

		for (let k = 0; k < SAMPLES; k++) {
			const f = k / SUBDIVIDE;
			const i = Math.min(SEGMENTS - 1, Math.floor(f));
			const t = f - i;
			const i0 = Math.max(0, i - 1);
			const i3 = Math.min(SEGMENTS, i + 2);
			const t2 = t * t;
			const t3 = t2 * t;
			const a = -0.5 * t3 + t2 - 0.5 * t;
			const b = 1.5 * t3 - 2.5 * t2 + 1;
			const c = -1.5 * t3 + 2 * t2 + 0.5 * t;
			const d = 0.5 * t3 - 0.5 * t2;
			x[k] = a * px[i0] + b * px[i] + c * px[i + 1] + d * px[i3];
			y[k] = a * py[i0] + b * py[i] + c * py[i + 1] + d * py[i3];
		}
		for (let k = 0; k < SAMPLES; k++) {
			const p = Math.max(0, k - 1);
			const q = Math.min(SAMPLES - 1, k + 1);
			const tx = x[q] - x[p];
			const ty = y[q] - y[p];
			const len = Math.hypot(tx, ty) || 1;
			nx[k] = -ty / len;
			ny[k] = tx / len;
		}

		let o = 0;
		const v = this.vertices;
		const ring = (cx, cy, s, r, normX, normY) => {
			// The blunt nose needs as much room around it as the neck behind it.
			const half = (s < 0.03 ? Math.max(r, 5) : r) + MARGIN;
			for (const side of [1, -1]) {
				v[o++] = cx + normX * half * side;
				v[o++] = cy + normY * half * side;
				v[o++] = s;
				v[o++] = half * side;
				v[o++] = normX;
				v[o++] = normY;
			}
		};
		// Tail first, so the head is drawn over anything it crosses.
		const last = SAMPLES - 1;
		for (let c = CAP; c > 0; c--) {
			const e = (c / CAP) * CAP_LENGTH;
			ring(x[last] + ny[last] * e, y[last] - nx[last] * e, 1 + e / LENGTH, radiusAt(1), nx[last], ny[last]);
		}
		for (let k = last; k >= 0; k--) ring(x[k], y[k], k / last, radiusAt(k / last), nx[k], ny[k]);
		for (let c = 1; c <= CAP; c++) {
			const e = (c / CAP) * CAP_LENGTH;
			ring(x[0] - ny[0] * e, y[0] + nx[0] * e, -e / LENGTH, radiusAt(0), nx[0], ny[0]);
		}
	}

	/** World position of a point at s along the body and `lateral` units off-axis. */
	at(s, lateral) {
		const f = Math.max(0, Math.min(1, s)) * (SAMPLES - 1);
		const i = Math.min(SAMPLES - 2, Math.floor(f));
		const t = f - i;
		const mix = (arr) => arr[i] + (arr[i + 1] - arr[i]) * t;
		return { x: mix(this.x) + mix(this.nx) * lateral, y: mix(this.y) + mix(this.ny) * lateral };
	}
}
