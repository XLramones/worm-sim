/** The view onto the dish: pan, zoom and follow, in CSS pixels. */

import { DISH_RADIUS } from './sim/world.js';

/** The objective lenses. Magnification 4 fits the whole dish on screen. */
export const LENSES = [4, 10, 40];
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 100;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => {
	const t = clamp((v - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

export class Camera {
	constructor() {
		this.x = 0;
		this.y = 0;
		this.width = 1;
		this.height = 1;
		this.inset = { left: 0, right: 0, top: 0, bottom: 0 };
		this.zoom = 10;
		this.zoomTarget = null;
		this.zoomAnchor = null;
		this.following = true;
		this.velocity = { x: 0, y: 0 };
		this.grabbed = false;
		/** 0 while catching up after a jump, 1 once locked on. */
		this.lock = 1;
	}

	get fit() {
		return (0.9 * Math.min(this.width, this.height)) / (2 * (DISH_RADIUS + 22));
	}

	get scale() {
		return (this.fit * this.zoom) / 4;
	}

	get centerX() {
		return (this.inset.left + this.width - this.inset.right) / 2;
	}

	get centerY() {
		return (this.inset.top + this.height - this.inset.bottom) / 2;
	}

	toScreen(x, y) {
		return { x: (x - this.x) * this.scale + this.centerX, y: (y - this.y) * this.scale + this.centerY };
	}

	toWorld(px, py) {
		return { x: (px - this.centerX) / this.scale + this.x, y: (py - this.centerY) / this.scale + this.y };
	}

	/** Change magnification, keeping the world point under (px, py) still. */
	zoomAt(zoom, px, py) {
		const before = this.toWorld(px, py);
		this.zoom = clamp(zoom, MIN_ZOOM * 0.82, MAX_ZOOM * 1.12);
		if (this.following) return;
		const after = this.toWorld(px, py);
		this.x += before.x - after.x;
		this.y += before.y - after.y;
	}

	/** Glide to a magnification, around (px, py) or the middle of the view. */
	zoomTo(zoom, px = this.centerX, py = this.centerY) {
		this.zoomTarget = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
		this.zoomAnchor = { x: px, y: py };
	}

	/** How far the view may wander before most of it would be empty. */
	get reach() {
		const half = Math.min(this.width, this.height) / 2 / this.scale;
		return Math.max(60, DISH_RADIUS - 0.45 * half);
	}

	panBy(dx, dy) {
		this.following = false;
		this.velocity.x = 0;
		this.velocity.y = 0;
		// Resist past the edge of the dish.
		const limit = this.reach;
		const r = Math.hypot(this.x, this.y);
		const resist = r > limit ? Math.max(0.1, 1 - ((r - limit) * this.scale) / 160) : 1;
		this.x -= (dx / this.scale) * resist;
		this.y -= (dy / this.scale) * resist;
	}

	/** Let go of a drag, carrying on with its speed (CSS pixels per second). */
	fling(vx, vy) {
		this.velocity.x = -vx / this.scale;
		this.velocity.y = -vy / this.scale;
	}

	follow() {
		if (this.following) return;
		this.following = true;
		this.lock = 0;
	}

	/** Snap to the animal at once. */
	jump(body) {
		const p = this.subject(body);
		this.x = p.x;
		this.y = p.y;
		this.lock = 1;
	}

	/** What to look at: the whole body when far away, the head up close. */
	subject(body) {
		const near = smooth(12, 34, this.zoom);
		const last = body.x.length - 1;
		let x = 0;
		let y = 0;
		for (let i = 0; i <= last; i++) {
			x += body.x[i];
			y += body.y[i];
		}
		x /= last + 1;
		y /= last + 1;
		let hx = 0;
		let hy = 0;
		for (let i = 3; i < 13; i++) {
			hx += body.x[i] / 10;
			hy += body.y[i] / 10;
		}
		return { x: x + (hx - x) * near, y: y + (hy - y) * near };
	}

	update(dt, body, simSpeed) {
		if (this.zoomTarget !== null) {
			const k = 1 - Math.exp(-dt * 7);
			this.zoomAt(this.zoom * Math.pow(this.zoomTarget / this.zoom, k), this.zoomAnchor.x, this.zoomAnchor.y);
			if (Math.abs(Math.log(this.zoomTarget / this.zoom)) < 0.001) {
				this.zoom = this.zoomTarget;
				this.zoomTarget = null;
			}
		} else if (!this.grabbed) {
			const within = clamp(this.zoom, MIN_ZOOM, MAX_ZOOM);
			this.zoom += (within - this.zoom) * (1 - Math.exp(-dt * 12));
		}

		if (this.following) {
			this.lock += (1 - this.lock) * (1 - Math.exp(-dt * 2.2));
			const p = this.subject(body);
			// The whole dish fits at low power, so hold the dish instead.
			const hold = smooth(7.5, 4.2, this.zoom);
			p.x *= 1 - hold;
			p.y *= 1 - hold;
			const rate = (1.6 + 2.2 * this.lock) * Math.max(1, simSpeed);
			const k = 1 - Math.exp(-dt * rate);
			this.x += (p.x - this.x) * k;
			this.y += (p.y - this.y) * k;
			return;
		}

		if (this.grabbed) return;
		const decay = Math.exp(-dt * 4.2);
		this.x += this.velocity.x * dt;
		this.y += this.velocity.y * dt;
		this.velocity.x *= decay;
		this.velocity.y *= decay;
		const limit = this.reach;
		const r = Math.hypot(this.x, this.y);
		if (r > limit) {
			const k = 1 - Math.exp(-dt * 9);
			this.x += (this.x * (limit / r) - this.x) * k;
			this.y += (this.y * (limit / r) - this.y) * k;
		}
	}
}
