/**
 * Pencil marks. A line is drawn the way a hand draws it: it wanders a little,
 * overshoots its corners, and gets gone over a second time.
 */

import { rng } from './random.js';

export const GRAPHITE = [44, 41, 38];
export const RED = [206, 72, 50];
export const DEEP_RED = [176, 52, 38];
export const CYAN = [36, 160, 192];
export const PAPER = [236, 232, 223];

export const ink = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

/** Points along an ellipse. Angles in degrees, 0 to the right, 90 down. */
export function ellipse(cx, cy, rx, ry, a0 = 0, a1 = 360, n = 0) {
	const steps = n || Math.max(8, Math.ceil((Math.abs(a1 - a0) / 360) * Math.max(rx, ry) * 0.9));
	return Array.from({ length: steps + 1 }, (_, i) => {
		const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
		return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
	});
}

/** Points along a cubic Bézier. */
export function bezier(p0, p1, p2, p3, n = 24) {
	return Array.from({ length: n + 1 }, (_, i) => {
		const t = i / n;
		const u = 1 - t;
		return [
			u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
			u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
		];
	});
}

/** Add one wandering pass of a line to the current path. */
function trace(ctx, pts, r, wander, overshoot) {
	const n = pts.length;
	if (n < 2) return;
	const sx = (r() - 0.5) * wander * 1.4;
	const sy = (r() - 0.5) * wander * 1.4;
	const out = pts.map(([x, y]) => [x + sx + (r() - 0.5) * wander * 0.5, y + sy + (r() - 0.5) * wander * 0.5]);
	if (overshoot > 0) {
		const extend = (a, b) => {
			const dx = a[0] - b[0];
			const dy = a[1] - b[1];
			const l = Math.hypot(dx, dy) || 1;
			const e = overshoot * (0.3 + r());
			return [a[0] + (dx / l) * e, a[1] + (dy / l) * e];
		};
		out[0] = extend(out[0], out[1]);
		out[n - 1] = extend(out[n - 1], out[n - 2]);
	}
	ctx.moveTo(out[0][0], out[0][1]);
	for (let i = 1; i < n; i++) ctx.lineTo(out[i][0], out[i][1]);
}

/** One line, drawn in `passes` slightly different strokes. */
export function line(ctx, pts, { w = 1, color = GRAPHITE, alpha = 0.7, passes = 2, wander = 0.7, seed = 1, overshoot = 0 } = {}) {
	const r = rng(seed);
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	for (let p = 0; p < passes; p++) {
		ctx.beginPath();
		trace(ctx, pts, r, wander, overshoot);
		ctx.lineWidth = w * (0.8 + 0.35 * r());
		ctx.strokeStyle = ink(color, alpha * (p === 0 ? 1 : 0.5));
		ctx.stroke();
	}
}

/**
 * Many lines in one style, stroked together. Much cheaper than one at a time.
 * `paths` is a list of point lists.
 */
export function lines(ctx, paths, { w = 1, color = GRAPHITE, alpha = 0.7, wander = 0.5, seed = 1, overshoot = 0 } = {}) {
	const r = rng(seed);
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	ctx.beginPath();
	for (const pts of paths) trace(ctx, pts, r, wander, overshoot);
	ctx.lineWidth = w;
	ctx.strokeStyle = ink(color, alpha);
	ctx.stroke();
}

/**
 * Shade a region with parallel strokes. `clip` adds the region to the path.
 * Strokes are broken into the short lengths a hand actually makes.
 */
export function hatch(ctx, clip, box, { angle = 60, spacing = 4, w = 0.8, color = GRAPHITE, alpha = 0.35, seed = 1, jitter = 0.35, stroke = [18, 60] } = {}) {
	const r = rng(seed);
	ctx.save();
	ctx.beginPath();
	clip(ctx);
	ctx.clip();
	const a = (angle * Math.PI) / 180;
	const ux = Math.cos(a);
	const uy = Math.sin(a);
	const vx = -uy;
	const vy = ux;
	const cx = (box[0] + box[2]) / 2;
	const cy = (box[1] + box[3]) / 2;
	const reach = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 4;
	ctx.beginPath();
	for (let o = -reach; o <= reach; o += spacing * (0.75 + r() * 0.5)) {
		let t = -reach - r() * stroke[1];
		const tilt = (r() - 0.5) * jitter * 0.08;
		while (t < reach) {
			const len = stroke[0] + r() * (stroke[1] - stroke[0]);
			const x0 = cx + vx * o + ux * t;
			const y0 = cy + vy * o + uy * t;
			ctx.moveTo(x0, y0);
			ctx.lineTo(x0 + (ux + vx * tilt) * len, y0 + (uy + vy * tilt) * len);
			t += len + r() * 3;
		}
	}
	ctx.lineWidth = w;
	ctx.lineCap = 'round';
	ctx.strokeStyle = ink(color, alpha);
	ctx.stroke();
	ctx.restore();
}

/** A soft cloud of graphite dust, as left by a thumb. */
export function smudge(ctx, x, y, rx, ry, alpha = 0.06, color = GRAPHITE) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(1, ry / rx);
	const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
	g.addColorStop(0, ink(color, alpha));
	g.addColorStop(1, ink(color, 0));
	ctx.fillStyle = g;
	ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
	ctx.restore();
}

/** Total length of a point list. */
export function length(pts) {
	let l = 0;
	for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
	return l;
}

/** The first `fraction` of a point list, by length. */
export function portion(pts, fraction) {
	if (fraction >= 1) return pts;
	let left = length(pts) * Math.max(0, fraction);
	const out = [pts[0]];
	for (let i = 1; i < pts.length && left > 0; i++) {
		const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
		if (seg <= left) {
			out.push(pts[i]);
			left -= seg;
		} else {
			const t = left / seg;
			out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
			left = 0;
		}
	}
	return out;
}
