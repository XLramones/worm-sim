/**
 * Architect's lettering: single-stroke capitals, drawn with a pencil one line
 * at a time. Each glyph lives on a grid four units wide and six tall.
 */

import { rng } from './random.js';

const arc = (cx, cy, rx, ry, a0, a1, n = 10) =>
	Array.from({ length: n + 1 }, (_, i) => {
		const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
		return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
	});
const join = (...parts) => parts.flat();

const GLYPHS = {
	A: [[[0, 6], [2, 0], [4, 6]], [[0.75, 3.9], [3.25, 3.9]]],
	B: [[[0, 6], [0, 0], [2.5, 0]], join(arc(2.5, 1.5, 1.4, 1.5, -90, 90, 8), [[0, 3]]), join([[0, 3], [2.7, 3]], arc(2.7, 4.5, 1.3, 1.5, -90, 90, 8), [[0, 6]])],
	C: [arc(2.1, 3, 2.1, 3, -40, -320, 14)],
	D: [join([[0, 0], [1.6, 0]], arc(1.6, 3, 2.4, 3, -90, 90, 12), [[0, 6], [0, 0]])],
	E: [[[3.8, 0], [0, 0], [0, 6], [3.8, 6]], [[0, 3], [3, 3]]],
	F: [[[3.8, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
	G: [join(arc(2.1, 3, 2.1, 3, -40, -352, 14), [[4.1, 3.5], [2.4, 3.5]])],
	H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
	I: [[[0, 0], [0, 6]]],
	J: [join([[3.6, 0], [3.6, 4.3]], arc(1.8, 4.3, 1.8, 1.7, 0, 165, 8))],
	K: [[[0, 0], [0, 6]], [[3.8, 0], [0, 3.6]], [[1.3, 2.5], [4, 6]]],
	L: [[[0, 0], [0, 6], [3.6, 6]]],
	M: [[[0, 6], [0, 0], [2.4, 4.2], [4.8, 0], [4.8, 6]]],
	N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
	O: [arc(2.2, 3, 2.2, 3, 0, 360, 18)],
	P: [join([[0, 6], [0, 0], [2.5, 0]], arc(2.5, 1.6, 1.5, 1.6, -90, 90, 8), [[0, 3.2]])],
	Q: [arc(2.2, 3, 2.2, 3, 0, 360, 18), [[2.8, 4.6], [4.4, 6.5]]],
	R: [join([[0, 6], [0, 0], [2.5, 0]], arc(2.5, 1.6, 1.5, 1.6, -90, 90, 8), [[0, 3.2]]), [[2.1, 3.2], [4, 6]]],
	S: [join(arc(2, 1.5, 1.9, 1.5, -25, -270, 9), arc(2, 4.5, 2, 1.5, -90, 155, 10))],
	T: [[[0, 0], [4.2, 0]], [[2.1, 0], [2.1, 6]]],
	U: [join([[0, 0], [0, 4]], arc(2, 4, 2, 2, 180, 0, 10), [[4, 0]])],
	V: [[[0, 0], [2.1, 6], [4.2, 0]]],
	W: [[[0, 0], [1.3, 6], [2.6, 1.6], [3.9, 6], [5.2, 0]]],
	X: [[[0, 0], [4, 6]], [[4, 0], [0, 6]]],
	Y: [[[0, 0], [2.1, 3], [4.2, 0]], [[2.1, 3], [2.1, 6]]],
	Z: [[[0.2, 0], [4, 0], [0, 6], [4, 6]]],
	0: [arc(2, 3, 2, 3, 0, 360, 18)],
	1: [[[0.4, 1.2], [1.6, 0], [1.6, 6]]],
	2: [join(arc(2, 1.8, 1.9, 1.8, -170, 20, 10), [[0, 6], [4, 6]])],
	3: [join(arc(2, 1.55, 1.8, 1.55, -160, 90, 10)), arc(2, 4.45, 2, 1.55, -90, 160, 10)],
	4: [[[3, 6], [3, 0], [0, 4.2], [4.2, 4.2]]],
	5: [join([[3.8, 0], [0.5, 0], [0.2, 2.8]], arc(2, 4.15, 2, 1.85, -135, 160, 12))],
	6: [join([[3.4, 0.1], [1.6, 0.6], [0.4, 2.4], [0, 4.2]], arc(2, 4.2, 2, 1.8, 180, 540, 16))],
	7: [[[0, 0], [4, 0], [1.4, 6]]],
	8: [arc(2, 1.5, 1.7, 1.5, 90, 450, 14), arc(2, 4.5, 2, 1.5, -90, 270, 14)],
	9: [join(arc(2, 1.8, 2, 1.8, 0, 360, 16), [[4, 1.8], [3.7, 3.9], [2.7, 5.6], [0.9, 6]])],
	'.': [[[0.3, 5.75], [0.3, 6]]],
	',': [[[0.5, 5.6], [0, 6.8]]],
	':': [[[0.3, 2], [0.3, 2.25]], [[0.3, 5.75], [0.3, 6]]],
	';': [[[0.5, 2], [0.5, 2.25]], [[0.6, 5.6], [0.1, 6.8]]],
	'-': [[[0.3, 3.2], [2.7, 3.2]]],
	'—': [[[0, 3.2], [5, 3.2]]],
	'/': [[[3, 0], [0, 6]]],
	'×': [[[0.3, 1.8], [3.1, 4.6]], [[3.1, 1.8], [0.3, 4.6]]],
	'(': [[[1.8, -0.2], [0.4, 1.8], [0.4, 4.2], [1.8, 6.2]]],
	')': [[[0, -0.2], [1.4, 1.8], [1.4, 4.2], [0, 6.2]]],
	"'": [[[0.3, 0], [0.3, 1.6]]],
	'’': [[[0.6, 0], [0.1, 1.6]]],
	'+': [[[1.8, 1.2], [1.8, 4.8]], [[0, 3], [3.6, 3]]],
	'!': [[[0.3, 0], [0.3, 4.3]], [[0.3, 5.75], [0.3, 6]]],
	'?': [join(arc(2, 1.6, 1.9, 1.6, -170, 60, 10), [[2, 3.7], [2, 4.4]]), [[2, 5.75], [2, 6]]],
	'%': [[[0, 6], [4, 0]], arc(0.8, 1, 0.8, 1, 0, 360, 10), arc(3.2, 5, 0.8, 1, 0, 360, 10)],
	'½': [[[0.3, 1], [1.2, 0], [1.2, 3]], [[3.8, 0], [0.4, 6]], join(arc(3.3, 4.1, 0.9, 0.8, -170, 20, 6), [[2.3, 6], [4.3, 6]])],
	'¼': [[[0.3, 1], [1.2, 0], [1.2, 3]], [[3.8, 0], [0.4, 6]], [[3.6, 6], [3.6, 3.4], [2.2, 5.2], [4.4, 5.2]]],
	'·': [[[0.3, 2.9], [0.3, 3.15]]],
	'→': [[[0, 3], [4.4, 3]], [[3, 1.7], [4.4, 3], [3, 4.3]]],
	'↗': [[[0, 6], [4, 0]], [[1.5, 0], [4, 0], [4, 2.5]]],
	'↑': [[[1.6, 6], [1.6, 0]], [[0.2, 1.4], [1.6, 0], [3, 1.4]]],
	'↓': [[[1.6, 0], [1.6, 6]], [[0.2, 4.6], [1.6, 6], [3, 4.6]]],
	'µ': [[[0, 2], [0, 7.6]], join([[0, 4.5]], arc(1.8, 4.5, 1.8, 1.5, 180, 0, 8), [[3.6, 2], [3.6, 6]])],
	'°': [arc(0.8, 0.8, 0.8, 0.8, 0, 360, 10)],
	'&': [[[4, 6], [0.6, 2], [0.8, 0.6], [1.8, 0], [2.8, 0.6], [2.8, 1.6], [0, 4.2], [0.3, 5.6], [1.6, 6], [3, 5.2], [4.2, 3.6]]],
	'#': [[[1.3, 0.5], [0.7, 5.5]], [[3.3, 0.5], [2.7, 5.5]], [[0, 2], [4, 2]], [[0, 4], [4, 4]]],
};

function advance(ch) {
	const g = GLYPHS[ch];
	if (!g) return 3.2;
	let max = 0;
	for (const s of g) for (const [x] of s) max = Math.max(max, x);
	return max;
}

/** Lay out a line of text. Returns strokes in pixels and the total width. */
export function layout(text, size, { tracking = 1.7, x = 0, y = 0 } = {}) {
	const k = size / 6;
	const strokes = [];
	let pen = 0;
	// The micro sign capitalises to a Greek capital mu; keep it a micro sign.
	for (const raw of String(text).toUpperCase().replaceAll('Μ', 'µ')) {
		if (raw === ' ') {
			pen += 3.2 + tracking * 0.4;
			continue;
		}
		const g = GLYPHS[raw];
		if (g) {
			for (const s of g) strokes.push(s.map(([gx, gy]) => [x + (pen + gx) * k, y + (gy - 6) * k]));
		}
		pen += advance(raw) + tracking;
	}
	const width = Math.max(0, (pen - tracking) * k);
	return { strokes, width };
}

export function measure(text, size, tracking = 1.7) {
	return layout(text, size, { tracking }).width;
}

/**
 * Write text with a pencil. (x, y) is the left end of the baseline.
 * progress < 1 writes only part of it, in stroke order.
 */
export function write(ctx, text, x, y, size, options = {}) {
	const {
		tracking = 1.7,
		progress = 1,
		color = 'rgba(40, 38, 36, 0.86)',
		width = Math.max(0.9, size * 0.11),
		seed = 1,
		align = 'left',
		wobble = 0.045,
	} = options;
	let { strokes, width: w } = layout(text, size, { tracking });
	const ox = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
	if (progress <= 0) return w;
	const r = rng(seed);
	const k = size / 6;
	// A hand is never quite steady: each letter leans and sits a little differently.
	strokes = strokes.map((s) => {
		const dx = (r() - 0.5) * wobble * 6 * k;
		const dy = (r() - 0.5) * wobble * 6 * k;
		return s.map(([px, py]) => [px + ox + dx + (r() - 0.5) * wobble * k, py + y + dy + (r() - 0.5) * wobble * k]);
	});

	let total = 0;
	const lengths = strokes.map((s) => {
		let l = 0;
		for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
		total += l + 0.5;
		return l;
	});
	let budget = total * Math.min(1, progress);

	ctx.save();
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	strokes.forEach((s, i) => {
		if (budget <= 0) return;
		ctx.moveTo(s[0][0], s[0][1]);
		let left = Math.min(budget, lengths[i]);
		budget -= lengths[i] + 0.5;
		if (s.length === 1 || lengths[i] < 0.01) {
			ctx.lineTo(s[0][0] + 0.01, s[0][1]);
			return;
		}
		for (let j = 1; j < s.length && left > 0; j++) {
			const seg = Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]);
			if (seg <= left) {
				ctx.lineTo(s[j][0], s[j][1]);
				left -= seg;
			} else {
				const t = left / seg;
				ctx.lineTo(s[j - 1][0] + (s[j][0] - s[j - 1][0]) * t, s[j - 1][1] + (s[j][1] - s[j - 1][1]) * t);
				left = 0;
			}
		}
	});
	ctx.stroke();
	ctx.restore();
	return w;
}
