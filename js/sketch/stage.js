/**
 * The stage: the dish seen in perspective as a raised platform of red-pencilled
 * agar, the worm crawling on it as a graphite tube, and its food as round pads.
 * The camera tracks the worm; the facade behind stays where it is.
 */

import { rng, hash, clamp, smooth } from './random.js';
import { GRAPHITE, RED, DEEP_RED, ink, line, hatch } from './pencil.js';
import { DISH_RADIUS, foodRadius } from '../sim/world.js';
import { radiusAt, LENGTH } from '../sim/body.js';
import { Spine, SAMPLES } from '../render/spine.js';

const CELL = 20;
const STAGE_HEIGHT = 12;

export class Stage {
	constructor(world) {
		this.world = world;
		this.spine = new Spine();
		this.camX = 0;
		this.camY = 0;
		this.trail = [];
		this.trailClock = 0;
		this.boil = 0;
		this.outline = null;
	}

	layout(L, dpr = 1) {
		this.L = L;
		// The floor's hatching is fixed to the sheet, so it is drawn once per size.
		// It runs out under a notch or home bar to the edge of the screen.
		const { l, r, t, b } = L.bleed;
		const sheet = (o) => {
			const c = document.createElement('canvas');
			c.width = Math.round((L.W + l + r) * dpr);
			c.height = Math.round((L.H + t + b) * dpr);
			const g = c.getContext('2d');
			g.setTransform(dpr, 0, 0, dpr, l * dpr, t * dpr);
			const box = [-l, L.horizon - 30, L.W + r, L.ruleBot + 4];
			for (const layer of o) hatch(g, (p) => p.rect(-20 - l, L.horizon - 40, L.W + 40 + l + r, L.H), box, layer);
			return c;
		};
		this.dense = sheet([
			{ angle: 66, spacing: 3.1, w: 1, color: RED, alpha: 0.3, seed: 21, stroke: [14, 46] },
			{ angle: 74, spacing: 5.5, w: 1, color: DEEP_RED, alpha: 0.18, seed: 22, stroke: [10, 30] },
		]);
		this.light = sheet([{ angle: 66, spacing: 6, w: 0.9, color: RED, alpha: 0.18, seed: 23, stroke: [8, 22] }]);
		// Pixels per world unit where the worm is, and how much depth is squeezed there.
		const sx = clamp(L.W / 1000, 1.05, 2);
		const focusY = L.horizon + (L.ruleBot - L.horizon) * 0.4;
		this.h = (focusY - L.vanish) / sx;
		this.T0 = this.h / 0.42;
		this.f = sx * this.T0;
		this.tMin = this.T0 * 0.32;
	}

	// ---- Projection ------------------------------------------------------------

	depth(wy) {
		return Math.max(this.tMin, this.T0 - (wy - this.camY));
	}

	project(wx, wy, z = 0) {
		const t = this.depth(wy);
		return [this.L.W / 2 + (this.f * (wx - this.camX)) / t, this.L.vanish + (this.f * (this.h - z)) / t];
	}

	/** Pixels per world unit at a point on the floor. */
	scaleAt(wy) {
		return this.f / this.depth(wy);
	}

	/** The floor point under a screen position. */
	unproject(sx, sy) {
		if (sy <= this.L.vanish + 2) return null;
		const t = (this.f * this.h) / (sy - this.L.vanish);
		return { x: this.camX + ((sx - this.L.W / 2) * t) / this.f, y: this.camY + this.T0 - t };
	}

	// ---- Every frame -------------------------------------------------------------

	update(dt, alpha, speed) {
		const { body } = this.world;
		this.spine.update(body, alpha);
		let cx = 0;
		let cy = 0;
		for (let i = 0; i < body.x.length; i++) {
			cx += body.x[i] / body.x.length;
			cy += body.y[i] / body.y.length;
		}
		const k = 1 - Math.exp(-dt * 1.8 * Math.max(1, speed));
		this.camX += (cx - this.camX) * k;
		this.camY += (cy - this.camY) * k;

		this.trailClock += dt * speed;
		if (this.trailClock > 0.12) {
			this.trailClock = 0;
			this.trail.push([body.x[0], body.y[0]]);
			if (this.trail.length > 700) this.trail.shift();
		}
		// Lines are redrawn a dozen times a second, the way an animator's do.
		this.boil = Math.floor(performance.now() / 85);
	}

	snapCamera() {
		const { body } = this.world;
		this.camX = body.x[24];
		this.camY = body.y[24];
		this.trail = [];
	}

	draw(ctx) {
		// The stage ends at the bottom rule; below it is margin.
		ctx.save();
		ctx.beginPath();
		const { l, r } = this.L.bleed;
		ctx.rect(-10 - l, this.L.horizon - this.L.Hc * 0.2, this.L.W + 20 + l + r, this.L.ruleBot - this.L.horizon + this.L.Hc * 0.2);
		ctx.clip();
		this.drawFloor(ctx);
		this.drawTrail(ctx);
		for (const f of this.world.food) this.drawFood(ctx, f);
		this.drawWorm(ctx);
		ctx.restore();
	}

	// ---- The floor -----------------------------------------------------------------

	rim(z = 0, a0 = 0, a1 = 360, n = 160) {
		const pts = [];
		for (let k = 0; k <= n; k++) {
			const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
			pts.push(this.project(Math.cos(a) * DISH_RADIUS, Math.sin(a) * DISH_RADIUS, z));
		}
		return pts;
	}

	drawFloor(ctx) {
		const { L } = this;
		const top = this.rim(0);
		const path = new Path2D();
		path.moveTo(top[0][0], top[0][1]);
		for (const [x, y] of top) path.lineTo(x, y);
		path.closePath();

		// The front face of the platform, where it faces us.
		const face = new Path2D();
		const near = this.rim(0, 0, 180, 80);
		const low = this.rim(-STAGE_HEIGHT, 180, 0, 80);
		face.moveTo(near[0][0], near[0][1]);
		for (const [x, y] of near) face.lineTo(x, y);
		for (const [x, y] of low) face.lineTo(x, y);
		face.closePath();
		ctx.save();
		ctx.clip(face);
		ctx.strokeStyle = ink(GRAPHITE, 0.2);
		ctx.lineWidth = 0.8;
		ctx.beginPath();
		for (let k = 0; k <= 180; k += 1.5) {
			const a = (k * Math.PI) / 180;
			const p = this.project(Math.cos(a) * DISH_RADIUS, Math.sin(a) * DISH_RADIUS, 0);
			const q = this.project(Math.cos(a) * DISH_RADIUS, Math.sin(a) * DISH_RADIUS, -STAGE_HEIGHT);
			ctx.moveTo(p[0], p[1]);
			ctx.lineTo(q[0], q[1]);
		}
		ctx.stroke();
		ctx.restore();
		line(ctx, low, { w: 1, alpha: 0.5, passes: 1, wander: 0.6, seed: 5 });

		// A wash of red, hatched the way the reference is, lighter where the worm is lit.
		ctx.fillStyle = ink(RED, 0.12);
		ctx.fill(path);
		const { body } = this.world;
		const [lx, ly] = this.project(body.x[12], body.y[12]);
		const sc = this.scaleAt(body.y[12]);
		const pool = new Path2D();
		pool.ellipse(lx, ly, 175 * sc, 75 * sc, 0, 0, Math.PI * 2);
		ctx.save();
		ctx.clip(path);
		ctx.save();
		const { l, r, t, b } = L.bleed;
		const outside = new Path2D();
		outside.rect(-20 - l, L.horizon - 40, L.W + 40 + l + r, L.H);
		outside.addPath(pool);
		ctx.clip(outside, 'evenodd');
		ctx.drawImage(this.dense, -l, -t, L.W + l + r, L.H + t + b);
		ctx.restore();
		ctx.save();
		ctx.clip(pool);
		ctx.drawImage(this.light, -l, -t, L.W + l + r, L.H + t + b);
		ctx.restore();

		// Grit in the agar, fixed to it, so the floor is seen to move.
		const tFar = this.T0 * 3.2;
		const halfFar = ((L.W / 2 + 40 + Math.max(L.bleed.l, L.bleed.r)) * tFar) / this.f;
		const x0 = Math.floor((this.camX - halfFar) / CELL);
		const x1 = Math.ceil((this.camX + halfFar) / CELL);
		const y0 = Math.floor((this.camY + this.T0 - tFar) / CELL);
		const y1 = Math.ceil((this.camY + this.T0 - this.tMin) / CELL);
		const grit = new Path2D();
		for (let gy = y0; gy <= y1; gy++) {
			for (let gx = x0; gx <= x1; gx++) {
				const r = rng(hash(gx, gy));
				if (r() > 0.45) continue;
				const px = (gx + r()) * CELL;
				const py = (gy + r()) * CELL;
				if (px * px + py * py > DISH_RADIUS ** 2) continue;
				const [a, b] = this.project(px, py);
				const l = 1.5 + r() * 3 * this.scaleAt(py) * 0.6;
				grit.moveTo(a, b);
				grit.lineTo(a + l, b + (r() - 0.5) * 1.5);
			}
		}
		ctx.lineWidth = 0.9;
		ctx.strokeStyle = ink(DEEP_RED, 0.4);
		ctx.stroke(grit);
		ctx.restore();

		// Rings marked on the stage, so it reads as flat.
		for (const k of [0.36, 0.7]) {
			const ring = [];
			for (let q = 0; q <= 120; q++) {
				const a = (q / 120) * Math.PI * 2;
				ring.push(this.project(Math.cos(a) * DISH_RADIUS * k, Math.sin(a) * DISH_RADIUS * k));
			}
			line(ctx, ring, { w: 0.8, color: DEEP_RED, alpha: 0.32, passes: 1, wander: 0.5, seed: 12 + k * 10 });
		}
		for (const a of [0, Math.PI / 2]) {
			line(ctx, [this.project(-Math.cos(a) * DISH_RADIUS, -Math.sin(a) * DISH_RADIUS), this.project(Math.cos(a) * DISH_RADIUS, Math.sin(a) * DISH_RADIUS)], { w: 0.7, color: DEEP_RED, alpha: 0.22, passes: 1, seed: 14 });
		}
		line(ctx, top, { w: 1.4, alpha: 0.7, passes: 2, wander: 0.8, seed: 9 });
		line(ctx, this.rim(0, 180, 360, 80).map(([x, y]) => [x, y + 2]), { w: 0.8, color: DEEP_RED, alpha: 0.4, passes: 1, seed: 11 });
	}

	drawTrail(ctx) {
		if (this.trail.length < 2) return;
		const pts = this.trail.map(([x, y]) => this.project(x, y));
		pts.push(this.project(this.world.body.x[0], this.world.body.y[0]));
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = 0.8;
		ctx.strokeStyle = ink(GRAPHITE, 0.22);
		ctx.beginPath();
		pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
		ctx.stroke();
	}

	// ---- Food: round pads of bacteria -----------------------------------------------------

	drawFood(ctx, f) {
		const born = smooth(0, 0.35, f.age);
		const r = foodRadius(f) * (0.4 + 0.6 * born);
		if (r < 0.6) return;
		const height = 5 * born;
		const circle = (z, a0 = 0, a1 = 360) => {
			const pts = [];
			for (let k = 0; k <= 36; k++) {
				const a = ((a0 + ((a1 - a0) * k) / 36) * Math.PI) / 180;
				pts.push(this.project(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, z));
			}
			return pts;
		};
		const top = circle(height);
		const side = [...circle(height, 0, 180), ...circle(0, 180, 0)];
		const shape = new Path2D();
		[...top].forEach(([x, y], k) => (k ? shape.lineTo(x, y) : shape.moveTo(x, y)));
		const sidePath = new Path2D();
		side.forEach(([x, y], k) => (k ? sidePath.lineTo(x, y) : sidePath.moveTo(x, y)));
		sidePath.closePath();
		ctx.save();
		ctx.globalCompositeOperation = 'destination-out';
		ctx.fillStyle = '#000';
		ctx.fill(shape);
		ctx.fill(sidePath);
		ctx.restore();
		// A shadow to the right, then the pad.
		const [sx, sy] = this.project(f.x + r * 0.5, f.y - r * 0.2);
		const sc = this.scaleAt(f.y);
		ctx.fillStyle = ink(DEEP_RED, 0.18);
		ctx.beginPath();
		ctx.ellipse(sx + r * sc * 0.3, sy + 1, r * sc * 1.05, r * sc * 0.35, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.save();
		ctx.clip(sidePath);
		ctx.strokeStyle = ink(GRAPHITE, 0.32);
		ctx.lineWidth = 0.7;
		ctx.beginPath();
		for (let k = 0; k <= 180; k += 9) {
			const a = (k * Math.PI) / 180;
			const p = this.project(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, height);
			ctx.moveTo(p[0], p[1]);
			ctx.lineTo(p[0], p[1] + height * sc * 1.2 + 2);
		}
		ctx.stroke();
		ctx.restore();
		line(ctx, top, { w: 1.1, alpha: 0.75, passes: 2, seed: f.id * 3 + this.boil * 0 });
		line(ctx, circle(0, 0, 180), { w: 0.9, alpha: 0.55, passes: 1, seed: f.id * 5 });
		// Bacteria, as a stipple.
		const rr = rng(f.id * 97);
		ctx.fillStyle = ink(GRAPHITE, 0.45);
		for (let k = 0; k < 14 * born; k++) {
			const a = rr() * Math.PI * 2;
			const d = Math.sqrt(rr()) * r * 0.8;
			const [px, py] = this.project(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, height);
			ctx.fillRect(px, py, 1.1, 1.1);
		}
	}

	// ---- The worm ---------------------------------------------------------------------

	drawWorm(ctx) {
		const { spine } = this;
		const step = 2;
		const n = Math.floor((SAMPLES - 1) / step) + 1;
		const mid = [];
		const left = [];
		const right = [];
		const ground = [];
		const radius = [];
		for (let k = 0; k < n; k++) {
			const i = Math.min(SAMPLES - 1, k * step);
			const s = i / (SAMPLES - 1);
			const r = Math.max(0.15, radiusAt(s));
			const p = this.project(spine.x[i], spine.y[i], r);
			mid.push(p);
			radius.push(r * this.scaleAt(spine.y[i]));
			ground.push(this.project(spine.x[i] + 7, spine.y[i] + 2, 0));
		}
		// The nose is blunt: hold its width over the first few samples.
		for (let k = 0; k < 3; k++) radius[k] = Math.max(radius[k], radius[3] * (0.62 + k * 0.12));
		for (let k = 0; k < n; k++) {
			const a = mid[Math.max(0, k - 1)];
			const b = mid[Math.min(n - 1, k + 1)];
			const dx = b[0] - a[0];
			const dy = b[1] - a[1];
			const l = Math.hypot(dx, dy) || 1;
			const nx = -dy / l;
			const ny = dx / l;
			left.push([mid[k][0] + nx * radius[k], mid[k][1] + ny * radius[k]]);
			right.push([mid[k][0] - nx * radius[k], mid[k][1] - ny * radius[k]]);
		}
		this.outline = { mid, left, right, radius };

		// Its shadow on the agar.
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		for (const [w, alpha, color] of [[1.15, 0.1, DEEP_RED], [0.7, 0.1, GRAPHITE]]) {
			ctx.beginPath();
			ground.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
			ctx.lineWidth = Math.max(...radius) * 2 * w;
			ctx.strokeStyle = ink(color, alpha);
			ctx.stroke();
		}

		// Tail half first, so the head passes over it when the worm crosses itself.
		const half = Math.floor(n * 0.5);
		this.wormPart(ctx, half - 1, n - 1, false);
		this.wormPart(ctx, 0, half, true);
	}

	/** Draw samples a..b of the body: cut out its shape, then shade and outline it. */
	wormPart(ctx, a, b, head) {
		const { mid, left, right, radius } = this.outline;
		const { spine } = this;
		const shape = new Path2D();
		for (let k = a; k <= b; k++) (k === a ? shape.moveTo : shape.lineTo).call(shape, left[k][0], left[k][1]);
		for (let k = b; k >= a; k--) shape.lineTo(right[k][0], right[k][1]);
		shape.closePath();
		if (head) shape.arc(mid[0][0], mid[0][1], radius[0], 0, Math.PI * 2);
		ctx.save();
		ctx.globalCompositeOperation = 'destination-out';
		ctx.fillStyle = '#000';
		ctx.strokeStyle = '#000';
		ctx.lineWidth = 4;
		ctx.lineJoin = 'round';
		ctx.stroke(shape);
		ctx.fill(shape);
		ctx.restore();

		// Cross-contours: the curve of the body, on the side away from the light.
		const light = [-0.45, -0.55, 0.7];
		const ln = Math.hypot(...light);
		const L3 = light.map((v) => v / ln);
		ctx.save();
		ctx.clip(shape);
		ctx.lineWidth = 0.8;
		ctx.beginPath();
		const step = 2;
		for (let k = a; k <= b; k += 3) {
			const i = Math.min(SAMPLES - 1, k * step);
			const s = i / (SAMPLES - 1);
			const r = Math.max(0.15, radiusAt(s));
			const cx = spine.x[i];
			const cy = spine.y[i];
			const nx = spine.nx[i];
			const ny = spine.ny[i];
			let open = false;
			for (let q = 0; q <= 12; q++) {
				const phi = (q / 12) * Math.PI;
				const nrm = [Math.cos(phi) * nx, Math.cos(phi) * ny, Math.sin(phi)];
				const lambert = nrm[0] * L3[0] + nrm[1] * L3[1] + nrm[2] * L3[2];
				const p = this.project(cx + nrm[0] * r, cy + nrm[1] * r, r + nrm[2] * r);
				if (lambert < -0.05) {
					if (open) ctx.lineTo(p[0], p[1]);
					else ctx.moveTo(p[0], p[1]);
					open = true;
				} else open = false;
			}
		}
		ctx.strokeStyle = ink(GRAPHITE, 0.3);
		ctx.stroke();

		// Tone along whichever edge is lower on the sheet, the side away from the light.
		const band = [];
		const inner = [];
		for (let k = a; k <= b; k++) {
			const low = left[k][1] > right[k][1] ? left[k] : right[k];
			band.push(low);
			inner.push([low[0] + (mid[k][0] - low[0]) * 0.9, low[1] + (mid[k][1] - low[1]) * 0.9]);
		}
		hatch(
			ctx,
			(c) => {
				c.moveTo(band[0][0], band[0][1]);
				for (const [x, y] of band) c.lineTo(x, y);
				for (let k = inner.length - 1; k >= 0; k--) c.lineTo(inner[k][0], inner[k][1]);
				c.closePath();
			},
			[Math.min(...band.map((p) => p[0])) - 4, Math.min(...band.map((p) => p[1])) - 20, Math.max(...band.map((p) => p[0])) + 4, Math.max(...band.map((p) => p[1])) + 4],
			{ angle: 50, spacing: 2.2, w: 0.8, alpha: 0.32, seed: 31 + this.boil, stroke: [4, 12] },
		);

		// A line along the back, and the gut and pharynx seen through the skin.
		const along = (phi, s0, s1, wob = 0) => {
			const pts = [];
			for (let k = a; k <= b; k++) {
				const i = Math.min(SAMPLES - 1, k * 2);
				const s = i / (SAMPLES - 1);
				if (s < s0 || s > s1) continue;
				const r = Math.max(0.15, radiusAt(s));
				const c = Math.cos(phi + Math.sin(s * 60) * wob);
				pts.push(this.project(spine.x[i] + spine.nx[i] * c * r, spine.y[i] + spine.ny[i] * c * r, r + Math.sin(phi) * r));
			}
			return pts;
		};
		line(ctx, along(1.15, 0.04, 0.97), { w: 0.7, alpha: 0.28, passes: 1, seed: 3 + this.boil });
		line(ctx, along(1.75, 0.2, 0.9, 0.25), { w: 0.8, alpha: 0.32, passes: 1, seed: 5 + this.boil });
		ctx.restore();

		if (head) {
			const bulb = (s, size) => {
				const i = Math.round(s * (SAMPLES - 1));
				const r = radiusAt(s);
				const [x, y] = this.project(spine.x[i], spine.y[i], r * 1.2);
				const sc = this.scaleAt(spine.y[i]);
				const ang = Math.atan2(spine.ny[i], spine.nx[i]) + Math.PI / 2;
				ctx.beginPath();
				ctx.ellipse(x, y, size * r * sc * 0.9, size * r * sc * 0.55, ang, 0, Math.PI * 2);
				ctx.strokeStyle = ink(GRAPHITE, 0.4);
				ctx.lineWidth = 0.8;
				ctx.stroke();
			};
			bulb(0.1, 0.55);
			bulb(0.172, 0.62);
		}

		// The red of the floor, caught on the underside.
		const under = [];
		for (let k = a; k <= b; k++) {
			const p = right[k];
			const q = mid[k];
			under.push([p[0] + (q[0] - p[0]) * 0.22, p[1] + (q[1] - p[1]) * 0.22]);
		}
		line(ctx, under, { w: 1.6, color: RED, alpha: 0.3, passes: 1, seed: 7 + this.boil });

		// The outline, gone over twice: one line round the nose, one round the tail.
		const seed = 100 + this.boil * 13 + (head ? 1 : 0);
		let contour;
		if (head) {
			// Round the nose with a half circle.
			const [nx0, ny0] = mid[0];
			const dir = Math.atan2(mid[0][1] - mid[2][1], mid[0][0] - mid[2][0]);
			const cap = [];
			for (let q = 1; q < 9; q++) {
				const t = dir - Math.PI / 2 + (q / 9) * Math.PI;
				cap.push([nx0 + Math.cos(t) * radius[0], ny0 + Math.sin(t) * radius[0]]);
			}
			const fromRight = Math.hypot(cap[0][0] - right[0][0], cap[0][1] - right[0][1]) < Math.hypot(cap[0][0] - left[0][0], cap[0][1] - left[0][1]);
			contour = [...right.slice(a, b + 1).reverse(), ...(fromRight ? cap : cap.reverse()), ...left.slice(a, b + 1)];
		} else {
			contour = [...left.slice(a, b + 1), ...right.slice(a, b).reverse()];
		}
		line(ctx, contour, { w: 1.35, alpha: 0.82, passes: 2, wander: 0.5, seed });
	}

	/** Is (px, py) on the worm? Returns how far along the body, or -1. */
	hitWorm(px, py, pad = 6) {
		if (!this.outline) return -1;
		const { mid, radius } = this.outline;
		let best = -1;
		let bestD = Infinity;
		for (let k = 0; k < mid.length; k++) {
			const d = Math.hypot(px - mid[k][0], py - mid[k][1]) - radius[k];
			if (d < pad && d < bestD) {
				bestD = d;
				best = k / (mid.length - 1);
			}
		}
		return best;
	}

	/** Screen position of a point inside the worm: s along it, dv across. */
	inWorm(s, dv) {
		const i = Math.round(Math.max(0, Math.min(1, s)) * (SAMPLES - 1));
		const r = radiusAt(s);
		const { spine } = this;
		return this.project(spine.x[i] + spine.nx[i] * dv * r * 0.8, spine.y[i] + spine.ny[i] * dv * r * 0.8, r * 1.1);
	}

	/** A graphic scale bar's length in pixels, for a length in microns. */
	pixelsFor(units) {
		return units * this.scaleAt(this.camY);
	}
}

export { LENGTH };
