/**
 * The theatre. The worm's head, seen nose-on, drawn as a monumental facade,
 * and its 300 neurons as the figures who perform in it.
 *
 * The amphids are the eyes: twelve chemosensory neurons stand on each balcony.
 * The pharynx is the triradiate mouth. The nerve ring, which really does
 * encircle the pharynx, is the catwalk where the interneurons stand. The lips'
 * sensory neurons crowd a gallery across the brow, and the head's motor neurons
 * two balconies on the cheeks. Motor neurons of the ventral cord stand in two
 * colonnades, one niche to each stretch of the body, and throw red light onto
 * the stage as they fire: backward on the left, forward on the right. The body
 * and tail stand in groups at the front of the stage.
 */

import { rng, lerp, clamp, smooth } from './random.js';
import { GRAPHITE, RED, DEEP_RED, PAPER, ink, ellipse, bezier, line, lines, hatch, smudge, length, portion } from './pencil.js';
import { write } from './lettering.js';

const AMPHID = new Set(['ADF', 'ADL', 'AFD', 'ASE', 'ASG', 'ASH', 'ASI', 'ASJ', 'ASK', 'AWA', 'AWB', 'AWC']);
const PHARYNX = /^(I[1-6]|M[1-5]|MC|MI|NSM)$/;
const BACKWARD = new Set(['DA', 'VA', 'VD']);
const FORWARD = new Set(['DB', 'VB', 'DD', 'AS']);
const FIRST_ON_RING = ['AVA', 'AVB', 'AVD', 'AVE', 'AIB', 'AIY', 'AIZ', 'AIA', 'RIM', 'RIA', 'RIB', 'RIC'];
const CHORUS = [
	['Touch', new Set(['ALM', 'AVM', 'PVM', 'PVD', 'PDE', 'SDQ', 'BDU'])],
	['Egg-laying', new Set(['HSN', 'VC'])],
	['Tail senses', new Set(['PLM', 'PHA', 'PHB', 'PHC', 'PLN', 'ALN', 'PQR'])],
	['Tail relays', null],
];
const NICHES = 12;

export const ZONE = { ring: 0, eyeL: 1, eyeR: 2, mouth: 3, rimOuter: 4, rimInner: 5, wingBack: 6, wingFwd: 7, front: 8 };

export const ZONE_NAMES = {
	ring: 'Nerve ring',
	eyeL: 'Left amphid',
	eyeR: 'Right amphid',
	mouth: 'Pharynx',
	rimOuter: 'Lips',
	rimInner: 'Head motor',
	wingBack: 'Backward motor',
	wingFwd: 'Forward motor',
	front: 'Body and tail',
};

// The head, nose-on: six lips around a triradiate mouth.
const headR = (deg) => 300 * (1 + 0.03 * Math.cos((6 * deg * Math.PI) / 180));
const headAt = (deg, k = 1) => {
	const a = (deg * Math.PI) / 180;
	const cheek = 1 + 0.07 * Math.max(0, Math.sin(a));
	return [headR(deg) * k * Math.cos(a) * cheek, headR(deg) * k * Math.sin(a) * 0.8];
};
const RING = { y: 122, rx: 400, ry: 72, irx: 362, iry: 58, drop: 14 };
const EYES = [-168, 168];
const EYE = { y: -92, rx: 92, ry: 72, deck: -64 };
const BROW = { y: -108, rx: 128, ry: 100, a0: 214, a1: 326 };
const CHEEKS = [-218, 218];
const CHEEK = { y: 34, rx: 64, ry: 15 };
const MOUTH = { x: 0, y: 12, arms: [90, 210, 330], lengths: [100, 86, 86], half: 19 };
const BASE = 280;

/** Half-width of the head at a given height, for hiding what passes behind it. */
function headHalfWidth(y) {
	let best = 0;
	for (let d = -90; d <= 90; d += 1) {
		const [x, hy] = headAt(d);
		if (Math.abs(hy - y) < 6) best = Math.max(best, x);
	}
	return best;
}

function mouthOutline(grow = 0) {
	const { x: cx, y: cy, arms, lengths } = MOUTH;
	const half = MOUTH.half + grow;
	const pts = [];
	const j = half / Math.sin(Math.PI / 3);
	arms.forEach((phi, i) => {
		const a = (phi * Math.PI) / 180;
		const d = [Math.cos(a), Math.sin(a)];
		const n = [-d[1], d[0]];
		const b0 = ((phi - 60) * Math.PI) / 180;
		pts.push([cx + Math.cos(b0) * j, cy + Math.sin(b0) * j]);
		const L = lengths[i] + grow;
		const end = [cx + d[0] * L, cy + d[1] * L];
		pts.push([end[0] - n[0] * half, end[1] - n[1] * half]);
		for (let k = 1; k < 10; k++) {
			const t = ((phi - 90 + (180 * k) / 10) * Math.PI) / 180;
			pts.push([end[0] + Math.cos(t) * half, end[1] + Math.sin(t) * half]);
		}
		pts.push([end[0] + n[0] * half, end[1] + n[1] * half]);
	});
	pts.push(pts[0]);
	return pts;
}

const browAt = (deg, dy = 0, k = 1) => {
	const a = (deg * Math.PI) / 180;
	return [BROW.rx * k * Math.cos(a), BROW.y + BROW.ry * k * Math.sin(a) + dy];
};

export class Theatre {
	constructor(world) {
		this.world = world;
		const n = world.neurons.length;
		this.zone = new Uint8Array(n);
		this.x = new Float32Array(n);
		this.y = new Float32Array(n);
		this.h = new Float32Array(n);
		this.nicheOf = new Int16Array(n).fill(-1);
		const r = rng(4242);
		this.pose = world.neurons.map(() => ({
			lean: (r() - 0.5) * 0.14,
			spread: 0.07 + r() * 0.07,
			arm: (r() - 0.5) * 22,
			asym: (r() - 0.5) * 26,
			tilt: (r() - 0.5) * 0.05,
			fat: 0.8 + r() * 0.45,
			bend: (r() - 0.5) * 30,
		}));
		this.assign();
	}

	assign() {
		const groups = {};
		this.world.neurons.forEach((n, i) => {
			let z;
			if (PHARYNX.test(n.cls)) z = 'mouth';
			else if (AMPHID.has(n.cls)) z = n.side < 0 ? 'eyeL' : 'eyeR';
			else if (BACKWARD.has(n.cls)) z = 'wingBack';
			else if (FORWARD.has(n.cls)) z = 'wingFwd';
			else if (n.s < 0.235 && n.type === 'sensory') z = 'rimOuter';
			else if (n.s < 0.235 && n.type === 'motor') z = 'rimInner';
			else if (n.s < 0.235) z = 'ring';
			else z = 'front';
			this.zone[i] = ZONE[z];
			(groups[z] ??= []).push(i);
		});
		const N = this.world.neurons;
		const byClass = (a, b) => N[a].cls.localeCompare(N[b].cls) || N[a].name.localeCompare(N[b].name, 'en', { numeric: true });
		const byPosition = (a, b) => N[a].s - N[b].s || N[a].name.localeCompare(N[b].name, 'en', { numeric: true });
		const ringRank = (i) => {
			const k = FIRST_ON_RING.indexOf(N[i].cls);
			return k < 0 ? 99 : k;
		};
		groups.ring.sort((a, b) => ringRank(a) - ringRank(b) || byClass(a, b));
		for (const z of ['eyeL', 'eyeR', 'mouth', 'rimOuter', 'rimInner']) groups[z].sort(byClass);
		for (const z of ['wingBack', 'wingFwd', 'front']) groups[z].sort(byPosition);

		// The chorus, in its four groups.
		this.chorus = CHORUS.map(([name]) => ({ name, members: [] }));
		for (const i of groups.front) {
			const k = CHORUS.findIndex(([, set]) => !set || set.has(N[i].cls));
			this.chorus[k].members.push(i);
		}
		this.groups = groups;
	}

	/** Split a group into left and right halves, keeping each pair mirrored. */
	halves(list) {
		const N = this.world.neurons;
		const left = [];
		const right = [];
		for (const i of list) {
			if (N[i].side < 0) left.push(i);
			else if (N[i].side > 0) right.push(i);
			else (left.length <= right.length ? left : right).push(i);
		}
		return { left, right };
	}

	layout(L) {
		this.L = L;
		const { s, faceX, faceY } = L;
		const P = (x, y) => [faceX + x * s, faceY + y * s];
		const place = (i, [x, y], h) => {
			this.x[i] = x;
			this.y[i] = y;
			this.h[i] = h;
		};
		const g = this.groups;

		// Mirror a group across the midline along a path: path(t) for t in 0..1 from the middle out.
		const mirrored = (list, rows, path, h) => {
			const { left, right } = this.halves(list);
			for (const [side, half] of [[-1, left], [1, right]]) {
				const perRow = Math.ceil(half.length / rows);
				half.forEach((i, k) => {
					const row = Math.floor(k / perRow);
					const c = k % perRow;
					const t = (c + 0.5 + (row % 2) * 0.5) / (perRow + 0.5);
					const [x, y] = path(t, row);
					place(i, P(side * x, y), h * s * (row ? 0.94 : 1));
				});
			}
		};

		// The nerve ring: two rows of interneurons along the front of the catwalk.
		mirrored(
			g.ring,
			2,
			(t, row) => {
				const k = row ? 0.3 : 0.75;
				const rx = lerp(RING.irx, RING.rx, k);
				const ry = lerp(RING.iry, RING.ry, k);
				const a = ((90 + t * 84) * Math.PI) / 180;
				return [-rx * Math.cos(a), RING.y + ry * Math.sin(a)];
			},
			30,
		);

		// The amphids: two rows of six on each balcony.
		for (const [z, ex] of [['eyeL', EYES[0]], ['eyeR', EYES[1]]]) {
			g[z].forEach((i, k) => {
				const row = k < 6 ? 0 : 1;
				const c = k % 6;
				place(i, P(ex + (c - 2.5) * 21 + (row ? 9 : -2), EYE.deck - 8 + row * 13), 27 * s * (row ? 1 : 0.94));
			});
		}

		// The mouth: five ledges inside the triradiate opening.
		{
			const ledges = this.mouthLedges();
			g.mouth.forEach((i, k) => {
				const l = ledges[Math.floor(k / 4)];
				place(i, P(l[0] + ((k % 4) - 1.5) * 8.5, l[1]), 22 * s);
			});
		}

		// The lips' sensory neurons: a choir on the brow gallery.
		mirrored(
			g.rimOuter,
			2,
			(t, row) => {
				const deg = 270 + t * (BROW.a1 - 270);
				const [x, y] = browAt(deg, row ? 11 : 0, row ? 1.03 : 1);
				return [x, y];
			},
			24,
		);

		// The head's motor neurons: two balconies on the cheeks.
		{
			const { left, right } = this.halves(g.rimInner);
			for (const [side, half] of [[-1, left], [1, right]]) {
				const per = Math.ceil(half.length / 2);
				half.forEach((i, k) => {
					const row = Math.floor(k / per);
					const c = k % per;
					const x = side * (Math.abs(CHEEKS[0]) + (c - (per - 1) / 2) * 15 + (row ? 6 : 0));
					place(i, P(x, CHEEK.y - 6 + row * 11), 23 * s * (row ? 1 : 0.94));
				});
			}
		}

		// The colonnades: a niche for each stretch of the body, head end nearest the face.
		this.niches = [];
		for (const [z, side] of [['wingBack', -1], ['wingFwd', 1]]) {
			const list = g[z];
			const din = 560 * s;
			const dout = L.W / 2 - L.margin - 14;
			const baseIn = L.horizon + 4;
			for (let k = 0; k < NICHES; k++) {
				const u = k / (NICHES - 1);
				// Equal steps in depth are unequal steps on the sheet.
				const d = 1 / lerp(1 / din, 1 / dout, u);
				// Nearer niches are larger, but not without limit on a narrow sheet.
				const sc = 1 + 0.5 * ((d - din) / Math.max(1, dout - din));
				const x = L.W / 2 + side * d;
				const base = L.vanish + (baseIn - L.vanish) * sc;
				const nh = 150 * s * sc;
				const nw = Math.max(9, 17 * s * sc);
				this.niches.push({ x, base, top: base - nh, nw, nh, side, sc, members: [] });
			}
			const mine = this.niches.slice(side < 0 ? 0 : NICHES);
			this[side < 0 ? 'wingTopLeft' : 'wingTopRight'] = Math.min(...mine.map((n) => n.top));
			list.forEach((i, k) => {
				const n = mine[Math.min(NICHES - 1, Math.floor((k * NICHES) / list.length))];
				n.members.push(i);
			});
			for (const n of mine) {
				const count = n.members.length;
				n.members.forEach((i, k) => {
					const ledge = n.base - n.nh * (0.1 + (0.78 * (k + 0.2)) / count);
					this.nicheOf[i] = this.niches.indexOf(n);
					place(i, [n.x + (k % 2 ? 1 : -1) * n.nw * 0.08, ledge], Math.min(n.nh * 0.26, (n.nh * 0.7) / count));
				});
			}
		}

		// The chorus: four groups at the front of the stage.
		{
			const h = clamp(L.Hc * 0.072, 26, 54);
			const centers = [0.17, 0.36, 0.64, 0.83];
			this.chorus.forEach((group, k) => {
				const r = rng(900 + k);
				const n = group.members.length;
				const perRow = Math.ceil(n / 2);
				const width = perRow * h * 0.42;
				const cx = L.W * centers[k];
				group.x = cx;
				group.top = L.ruleBot - h * 1.55;
				group.members.forEach((i, m) => {
					const row = m < perRow ? 1 : 0;
					const c = row ? m : m - perRow;
					const x = cx - width / 2 + (c + 0.5 + (row ? 0 : 0.5)) * (width / perRow) + (r() - 0.5) * h * 0.12;
					const y = L.ruleBot + 2 - (row ? 0 : h * 0.16) + (r() - 0.5) * 2;
					place(i, [x, y], h * (row ? 1 : 0.86) * (0.93 + r() * 0.12));
				});
			});
		}

		this.marks = this.facadeMarks();
	}

	mouthLedges() {
		const { x, y } = MOUTH;
		const arm = (phi, d) => [x + Math.cos((phi * Math.PI) / 180) * d, y + Math.sin((phi * Math.PI) / 180) * d + 10];
		return [[x, y + 12], [x, y + 52], [x, y + 90], arm(210, 58), arm(330, 58)];
	}

	// ---- The facade, as a list of marks in the order a hand would make them ----

	facadeMarks() {
		const { L } = this;
		const { s, faceX, faceY, W } = L;
		const P = ([x, y]) => [faceX + x * s, faceY + y * s];
		const PP = (pts) => pts.map(P);
		const marks = [];
		const r = rng(77);
		const add = (m) => marks.push(m);
		const draw = (pts, o) => add({ k: 'line', pts, o: { seed: Math.floor(r() * 1e6), ...o } });
		const tone = (clip, o) => add({ k: 'hatch', clip, o: { seed: Math.floor(r() * 1e6), ...o } });

		// Construction: the ground line, a few verticals, lines to the vanishing point.
		draw([[-20, L.horizon], [W + 20, L.horizon + 2]], { w: 0.8, alpha: 0.32, passes: 1, wander: 0.4 });
		for (let k = 0; k < 15; k++) {
			const x = r() * W;
			draw([[x, L.ruleTop - 30 - r() * 20], [x + (r() - 0.5) * 4, L.ruleBot + 20 + r() * 40]], { w: 0.6, alpha: 0.1 + r() * 0.08, passes: 1, wander: 0.3 });
		}
		for (const t of [-0.08, 0.18, 0.82, 1.08]) {
			draw([[W / 2, L.vanish], [W * t, L.H + 30]], { w: 0.6, alpha: 0.09, passes: 1, wander: 0.3 });
		}

		// Sweeping lines over the head, carried off the sheet like guy wires.
		const sweeps = [
			[[-40, -252], [-260, -320], [-620, -280], [-1100, -120]],
			[[30, -250], [300, -330], [700, -320], [1150, -220]],
			[[-230, -190], [-480, -250], [-780, -190], [-1050, -30]],
			[[240, -186], [520, -240], [860, -140], [1100, 50]],
			[[-260, 40], [-420, -40], [-640, -60], [-1000, 60]],
		];
		for (const [a, b, c, d] of sweeps) draw(PP(bezier(a, b, c, d, 40)), { w: 0.9, alpha: 0.24, passes: 2, wander: 0.8, overshoot: 6 });

		// The head: an outline gone over three times.
		const outline = [];
		for (let d = 115; d <= 425; d += 3) outline.push(headAt(d));
		const headShape = [];
		for (let d = 0; d <= 360; d += 4) headShape.push(headAt(d));
		// Tone first: the sides of the head turn away from the light.
		tone(PP(headShape), { angle: 62, spacing: 3.2, alpha: 0.1 });
		const band = (d0, d1, k0, k1) => {
			const pts = [];
			for (let d = d0; d <= d1; d += 4) pts.push(headAt(d, k0));
			for (let d = d1; d >= d0; d -= 4) pts.push(headAt(d, k1));
			return PP(pts);
		};
		tone(band(130, 235, 0.78, 1), { angle: 58, spacing: 2.4, alpha: 0.2 });
		tone(band(305, 410, 0.8, 1), { angle: 118, spacing: 2.2, alpha: 0.26 });
		tone(band(-45, 45, 0.86, 1), { angle: 128, spacing: 2.6, alpha: 0.18 });
		add({ k: 'smudge', a: [...P([250, 40]), 120 * s, 160 * s, 0.07] });
		add({ k: 'smudge', a: [...P([-260, 60]), 90 * s, 140 * s, 0.05] });
		draw(PP(outline), { w: 1.7, alpha: 0.78, passes: 3, wander: 1.1 });

		// Contours that model the head, like the lines on a carved mask.
		for (const [k, a0, a1, alpha] of [
			[0.94, 200, 340, 0.32],
			[0.88, 212, 328, 0.22],
			[0.96, 140, 196, 0.26],
			[0.96, 344, 400, 0.26],
			[0.9, 150, 186, 0.18],
			[0.9, 354, 390, 0.18],
		]) {
			const pts = [];
			for (let d = a0; d <= a1; d += 3) pts.push(headAt(d, k));
			draw(PP(pts), { w: 0.9, alpha, passes: 2, wander: 0.9, overshoot: 10 });
		}
		// Grooves between the lips.
		for (const d of [30, 150, 210, 330]) {
			const a = (d * Math.PI) / 180;
			const pts = [];
			for (let t = 0; t <= 1.0001; t += 0.1) {
				const rr = lerp(150, 290, t);
				const bow = Math.sin(t * Math.PI) * 12;
				pts.push([Math.cos(a) * rr - Math.sin(a) * bow, (Math.sin(a) * rr + Math.cos(a) * bow) * 0.8]);
			}
			const shade = pts.map(([x, y]) => [x + Math.cos(a + 1.7) * 10, y + Math.sin(a + 1.7) * 8]);
			tone(PP([...pts, ...shade.reverse()]), { angle: d + 70, spacing: 2.2, alpha: 0.26 });
			draw(PP(pts), { w: 1.1, alpha: 0.5, passes: 2, wander: 0.9 });
		}
		// Cheeks sweeping from the eyes down past the mouth.
		for (const side of [-1, 1]) {
			draw(PP(bezier([side * 250, -40], [side * 285, 30], [side * 270, 110], [side * 215, 190], 24)), { w: 1, alpha: 0.35, passes: 2, overshoot: 8 });
			draw(PP(bezier([side * 95, -20], [side * 140, 40], [side * 120, 110], [side * 70, 150], 20)), { w: 0.8, alpha: 0.22, passes: 1, overshoot: 8 });
		}

		// The amphids: deep sockets with rings of contour round them, each with a balcony.
		for (const ex of EYES) {
			for (const [k, a0, a1, alpha] of [
				[1.22, 160, 380, 0.3],
				[1.42, 175, 365, 0.2],
				[1.62, 190, 350, 0.13],
			]) {
				draw(PP(ellipse(ex, EYE.y + 4, EYE.rx * k, EYE.ry * k, ex < 0 ? a0 : 180 - a1, ex < 0 ? a1 : 180 - a0, 40)), { w: 0.9, alpha, passes: 2, overshoot: 6 });
			}
			tone(PP(ellipse(ex, EYE.y, EYE.rx, EYE.ry, 0, 360, 48)), { angle: -40, spacing: 3, alpha: 0.2 });
			tone(PP([...ellipse(ex, EYE.y - 4, EYE.rx - 2, EYE.ry - 4, 180, 360, 30), [ex + EYE.rx, EYE.y + 8], [ex - EYE.rx, EYE.y + 8]]), { angle: 32, spacing: 1.9, alpha: 0.46 });
			add({ k: 'smudge', a: [...P([ex, EYE.y - 22]), 78 * s, 40 * s, 0.14] });
			draw(PP(ellipse(ex, EYE.y, EYE.rx, EYE.ry, 0, 360, 48)), { w: 1.6, alpha: 0.8, passes: 3, wander: 1 });
			draw(PP(ellipse(ex, EYE.y + 4, EYE.rx - 7, EYE.ry - 7, 200, 340, 20)), { w: 0.8, alpha: 0.35, passes: 1 });
			add({ k: 'erase', pts: PP(ellipse(ex, EYE.deck + 2, 70, 19, 0, 360, 36)) });
			draw(PP(ellipse(ex, EYE.deck, 68, 16, 0, 360, 36)), { w: 1.2, alpha: 0.72, passes: 2 });
			draw(PP(ellipse(ex, EYE.deck + 6, 68, 16, 0, 180, 18)), { w: 0.9, alpha: 0.55, passes: 1 });
			tone(PP([...ellipse(ex, EYE.deck, 68, 16, 0, 180, 18), ...ellipse(ex, EYE.deck + 6, 68, 16, 180, 0, 18)]), { angle: 90, spacing: 2.2, alpha: 0.32 });
		}

		// The brow gallery, a curved balcony across the forehead.
		{
			const deck = [];
			const lip = [];
			for (let d = BROW.a0 - 4; d <= BROW.a1 + 4; d += 3) {
				deck.push(browAt(d, -6, 1.06));
				lip.push(browAt(d, 16, 1.06));
			}
			add({ k: 'erase', pts: PP([...deck, ...lip.slice().reverse()]) });
			tone(PP([...browAt(0, 0) && deck.map(([x, y]) => [x, y + 12]), ...lip.slice().reverse()]), { angle: 90, spacing: 2.2, alpha: 0.3 });
			draw(PP(deck), { w: 1.1, alpha: 0.6, passes: 2, overshoot: 5 });
			draw(PP(lip), { w: 1.3, alpha: 0.72, passes: 2, overshoot: 5 });
			draw(PP(deck.map(([x, y]) => [x, y + 12])), { w: 0.8, alpha: 0.45, passes: 1 });
		}

		// The cheek balconies.
		for (const cx of CHEEKS) {
			add({ k: 'erase', pts: PP([...ellipse(cx, CHEEK.y, CHEEK.rx + 4, CHEEK.ry + 4, 180, 360, 20), ...ellipse(cx, CHEEK.y + 10, CHEEK.rx + 4, CHEEK.ry + 4, 0, 180, 20)]) });
			tone(PP([...ellipse(cx, CHEEK.y, CHEEK.rx, CHEEK.ry, 0, 180, 18), ...ellipse(cx, CHEEK.y + 10, CHEEK.rx, CHEEK.ry, 180, 0, 18)]), { angle: 90, spacing: 2.2, alpha: 0.32 });
			draw(PP(ellipse(cx, CHEEK.y, CHEEK.rx, CHEEK.ry, 0, 360, 30)), { w: 1.2, alpha: 0.7, passes: 2 });
			draw(PP(ellipse(cx, CHEEK.y + 10, CHEEK.rx, CHEEK.ry, 0, 180, 18)), { w: 0.9, alpha: 0.5, passes: 1 });
			// An alcove behind it.
			tone(PP([...ellipse(cx, CHEEK.y - 4, CHEEK.rx - 6, 40, 180, 360, 20), [cx + CHEEK.rx - 6, CHEEK.y - 4], [cx - CHEEK.rx + 6, CHEEK.y - 4]]), { angle: 40, spacing: 2.4, alpha: 0.24 });
			draw(PP(ellipse(cx, CHEEK.y - 4, CHEEK.rx - 6, 40, 180, 360, 20)), { w: 1, alpha: 0.55, passes: 2 });
		}

		// The mouth: a triradiate opening with ledges inside, and rings round it.
		draw(PP(mouthOutline(22)), { w: 0.8, alpha: 0.22, passes: 2, overshoot: 4 });
		draw(PP(mouthOutline(40).slice(4, 40)), { w: 0.7, alpha: 0.14, passes: 1 });
		const mouth = mouthOutline();
		tone(PP(mouth), { angle: 72, spacing: 2.1, alpha: 0.34 });
		tone(PP(mouth), { angle: 12, spacing: 3.6, alpha: 0.16 });
		draw(PP(mouth), { w: 1.6, alpha: 0.8, passes: 3, wander: 0.9 });
		for (const [x, y] of this.mouthLedges()) {
			add({ k: 'erase', pts: PP([[x - 19, y - 2], [x + 19, y - 2], [x + 17, y + 5], [x - 17, y + 5]]) });
			draw(PP([[x - 19, y], [x + 19, y]]), { w: 1, alpha: 0.7, passes: 2 });
			draw(PP([[x - 17, y + 4], [x + 17, y + 4]]), { w: 0.7, alpha: 0.4, passes: 1 });
		}
		add({ k: 'smudge', a: [...P([0, 30]), 110 * s, 80 * s, 0.07] });

		// Shadow of the ring falling across the chin.
		add({ k: 'smudge', a: [...P([0, RING.y + 50]), 260 * s, 30 * s, 0.1] });

		// The nerve ring, behind the head where it shows past the cheeks.
		const backPart = (rx, ry, dy = 0) => {
			const parts = [];
			let cur = [];
			for (let d = 180; d <= 360; d += 2) {
				const a = (d * Math.PI) / 180;
				const p = [rx * Math.cos(a), RING.y + ry * Math.sin(a) + dy];
				if (Math.abs(p[0]) > headHalfWidth(p[1]) + 4) cur.push(p);
				else if (cur.length) {
					parts.push(cur);
					cur = [];
				}
			}
			if (cur.length) parts.push(cur);
			return parts;
		};
		for (const part of [...backPart(RING.rx, RING.ry), ...backPart(RING.irx, RING.iry)]) {
			if (part.length > 1) draw(PP(part), { w: 1.2, alpha: 0.6, passes: 2 });
		}

		// Stairs sweeping down from either end of the ring.
		for (const side of [-1, 1]) {
			const path = bezier([side * 392, RING.y + 6], [side * 470, RING.y + 20], [side * 505, 210], [side * 548, BASE], 28);
			const width = 40;
			const outer = [];
			const inner = [];
			path.forEach((p, k) => {
				const q = path[Math.min(path.length - 1, k + 1)];
				const o = path[Math.max(0, k - 1)];
				const dx = q[0] - o[0];
				const dy = q[1] - o[1];
				const l = Math.hypot(dx, dy) || 1;
				const nx = -dy / l;
				const ny = dx / l;
				outer.push([p[0] - nx * width * 0.5 * side, p[1] - ny * width * 0.5 * side]);
				inner.push([p[0] + nx * width * 0.5 * side, p[1] + ny * width * 0.5 * side]);
			});
			add({ k: 'erase', pts: PP([...outer, ...inner.slice().reverse()]) });
			draw(PP(outer), { w: 1.3, alpha: 0.7, passes: 2, overshoot: 5 });
			draw(PP(inner), { w: 1.1, alpha: 0.6, passes: 2, overshoot: 5 });
			const treads = [];
			for (let k = 1; k < path.length - 1; k += 1) treads.push(PP([outer[k], inner[k]]));
			add({ k: 'lines', paths: treads, o: { w: 0.8, alpha: 0.5, seed: 50 + side } });
			const skirt = outer.map(([x, y]) => [x, y + 12]);
			draw(PP(skirt), { w: 0.8, alpha: 0.35, passes: 1 });
			tone(PP([...outer, ...skirt.slice().reverse()]), { angle: 90, spacing: 2.6, alpha: 0.3 });
		}

		// The ring in front: deck, edge, and a railing of posts.
		const front = (rx, ry, dy = 0, a0 = 0, a1 = 180) => ellipse(0, RING.y + dy, rx, ry, a0, a1, 70);
		add({ k: 'erase', pts: PP([...front(RING.rx + 3, RING.ry + 3, 0, -6, 186), ...front(RING.irx - 3, RING.iry - 3, 0, 186, -6)]) });
		add({ k: 'erase', pts: PP([...front(RING.rx, RING.ry, 0), ...front(RING.rx, RING.ry, RING.drop, 180, 0)]) });
		draw(PP(front(RING.irx, RING.iry, 0, -4, 184)), { w: 1.1, alpha: 0.6, passes: 2 });
		draw(PP(front(RING.rx, RING.ry, 0, -4, 184)), { w: 1.6, alpha: 0.82, passes: 3 });
		draw(PP(front(RING.rx, RING.ry, RING.drop, 2, 178)), { w: 1.2, alpha: 0.7, passes: 2 });
		tone(PP([...front(RING.rx, RING.ry, 0), ...front(RING.rx, RING.ry, RING.drop, 180, 0)]), { angle: 90, spacing: 2.1, alpha: 0.34 });
		const posts = [];
		const rail = [];
		for (let d = 5; d <= 175; d += 3.6) {
			const a = (d * Math.PI) / 180;
			const b = [RING.rx * Math.cos(a), RING.y + RING.ry * Math.sin(a)];
			posts.push(PP([b, [b[0], b[1] - 15]]));
			rail.push([b[0], b[1] - 15]);
		}
		add({ k: 'lines', paths: posts, o: { w: 0.7, alpha: 0.42, seed: 71 } });
		draw(PP(rail), { w: 0.9, alpha: 0.5, passes: 2 });

		// Weight the marks by how long they take to draw.
		let t = 0;
		for (const m of marks) {
			m.at = t;
			m.weight = m.k === 'line' ? length(m.pts) : m.k === 'lines' ? m.paths.length * 6 : m.k === 'hatch' ? 60 : m.k === 'erase' ? 1 : 10;
			t += m.weight;
		}
		this.totalWeight = t;
		return marks;
	}

	/** Draw facade marks into a canvas, from `from` up to `upto` of their total weight. */
	drawMarks(ctx, from = 0, upto = Infinity) {
		for (const m of this.marks) {
			if (m.at + m.weight <= from) continue;
			if (m.at >= upto) break;
			const f = clamp((upto - m.at) / m.weight, 0, 1);
			drawMark(ctx, m, f);
		}
	}

	// ---- The performers ------------------------------------------------------

	/**
	 * Draw the figures in the given zones. `look(i)` returns { a, flash, silenced }:
	 * how high the arms are, how fresh the last spike is, and whether it was erased.
	 */
	drawFigures(ctx, look, zones) {
		const batch = this.batch();
		for (let i = 0; i < this.x.length; i++) {
			if (!zones.has(this.zone[i])) continue;
			const { a, flash, silenced } = look(i);
			if (silenced) this.ghost(ctx, i);
			else this.figure(batch, i, a, flash);
		}
		this.stroke(ctx, batch, [0.36, 0.6, 0.9]);
	}

	/** Paths for a crowd, drawn in three weights by how hard each figure is working. */
	batch() {
		return { bodies: [new Path2D(), new Path2D(), new Path2D()], limbs: [new Map(), new Map(), new Map()], sparks: [new Map(), new Map()] };
	}

	stroke(ctx, { bodies, limbs, sparks }, alphas) {
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		bodies.forEach((p, b) => {
			ctx.fillStyle = ink(GRAPHITE, alphas[b]);
			ctx.fill(p);
			ctx.strokeStyle = ink(GRAPHITE, alphas[b]);
			for (const [w, path] of limbs[b]) {
				ctx.lineWidth = w;
				ctx.stroke(path);
			}
		});
		sparks.forEach((m, k) => {
			ctx.strokeStyle = ink(RED, k ? 0.95 : 0.5);
			for (const [w, path] of m) {
				ctx.lineWidth = w;
				ctx.stroke(path);
			}
		});
	}

	/**
	 * Add one figure to a batch. At rest the arms hang. A neuron firing at its
	 * usual pace holds them a little out; firing above it flicks them overhead,
	 * and a spike that is news strikes a few red strokes at the head.
	 */
	figure({ bodies, limbs, sparks }, i, a, flash = 0) {
		const { lean, spread, arm, asym, tilt, fat, bend } = this.pose[i];
		const b = a > 0.55 ? 2 : a > 0.3 ? 1 : 0;
		const body = bodies[b];
		const x = this.x[i];
		const y = this.y[i];
		const h = this.h[i];
		const raise = smooth(0.06, 0.85, a);
		const hip = [x + lean * 0.35 * h, y - 0.42 * h];
		const sh = [x + lean * h, y - 0.74 * h];
		const head = [x + lean * 1.15 * h + tilt * h, y - 0.89 * h];
		const hr = Math.max(0.9, 0.095 * h);

		body.moveTo(head[0] + hr, head[1]);
		body.arc(head[0], head[1], hr, 0, Math.PI * 2);
		const mx = (hip[0] + sh[0]) / 2;
		const my = (hip[1] + sh[1]) / 2;
		body.moveTo(mx + 0.085 * h * fat, my);
		body.ellipse(mx, my, Math.max(0.6, 0.085 * h * fat), 0.2 * h, Math.atan2(sh[0] - hip[0], hip[1] - sh[1]), 0, Math.PI * 2);

		const w = Math.round(Math.max(0.6, h * 0.06) * 4) / 4;
		let path = limbs[b].get(w);
		if (!path) limbs[b].set(w, (path = new Path2D()));
		path.moveTo(hip[0], hip[1]);
		path.lineTo(x - spread * h, y);
		path.moveTo(hip[0], hip[1]);
		path.lineTo(x + spread * h * 0.85, y);
		for (const side of [-1, 1]) {
			const deg = lerp(166, 24, raise) + arm * 0.5 + (side > 0 ? asym * 0.5 : 0);
			const t = (deg * Math.PI) / 180;
			const len = 0.36 * h;
			const elbow = [sh[0] + side * Math.sin(t) * len * 0.5, sh[1] - Math.cos(t) * len * 0.5];
			const t2 = t + ((bend * (1 - raise * 0.5)) / 180) * Math.PI * side;
			path.moveTo(sh[0], sh[1]);
			path.lineTo(elbow[0], elbow[1]);
			path.lineTo(elbow[0] + side * Math.sin(t2) * len * 0.5, elbow[1] - Math.cos(t2) * len * 0.5);
		}

		// The spark: short red strokes struck outward from the head, shrinking as it fades.
		if (flash > 0.15) {
			const k = flash > 0.55 ? 1 : 0;
			const sw = Math.round(Math.max(0.6, h * 0.045) * 4) / 4;
			let red = sparks[k].get(sw);
			if (!red) sparks[k].set(sw, (red = new Path2D()));
			const r0 = hr * 1.9 + 1;
			const r1 = r0 + (1.5 + h * 0.15) * (0.45 + 0.55 * flash);
			const turn = ((i * 37) % 30) - 15;
			for (const deg of [-158, -118, -62, -22]) {
				const t = ((deg + turn) * Math.PI) / 180;
				red.moveTo(head[0] + Math.cos(t) * r0, head[1] + Math.sin(t) * r0);
				red.lineTo(head[0] + Math.cos(t) * r1, head[1] + Math.sin(t) * r1);
			}
		}
	}

	/** An erased figure: rubbed out, its ghost still on the paper. */
	ghost(ctx, i) {
		const x = this.x[i];
		const y = this.y[i];
		const h = this.h[i];
		ctx.save();
		ctx.globalAlpha = 0.16;
		const batch = this.batch();
		this.figure(batch, i, 0);
		ctx.fillStyle = ink(GRAPHITE, 1);
		ctx.fill(batch.bodies[0]);
		ctx.strokeStyle = ink(GRAPHITE, 1);
		for (const [w, p] of batch.limbs[0]) {
			ctx.lineWidth = w;
			ctx.stroke(p);
		}
		ctx.restore();
		const r = rng(i * 13 + 1);
		ctx.strokeStyle = ink(GRAPHITE, 0.07);
		ctx.lineWidth = Math.max(2, h * 0.12);
		ctx.lineCap = 'round';
		ctx.beginPath();
		for (let k = 0; k < 4; k++) {
			const yy = y - h * (0.15 + 0.2 * k) + (r() - 0.5) * 3;
			ctx.moveTo(x - h * 0.3, yy + h * 0.08);
			ctx.lineTo(x + h * 0.3, yy - h * 0.08);
		}
		ctx.stroke();
	}

	/**
	 * The colonnades: niches, the light they throw, and the figures inside.
	 * Each figure has its own beam, one slice of its niche's fan. At rest only a
	 * faint construction line shows where the light would fall; a beam comes up
	 * red when its neuron fires above its usual pace, and dims after.
	 */
	drawWings(ctx, look) {
		const batch = this.batch();
		const order = this.niches.slice().sort((a, b) => a.sc - b.sc);
		const k = clamp(this.L.s / 0.85, 0.35, 1.3);
		for (const n of order) {
			// The fan: from the foot of the niche, down and in toward the stage.
			const ex = n.x - n.side * (24 + 44 * n.sc) * k;
			const ey = n.base + (26 + 46 * n.sc) * k;
			const fw = (12 + 20 * n.sc) * k;
			const top = n.base - n.nh * 0.12;
			const midY = (top + ey) / 2;
			const cx = n.x - n.side * 8 * n.sc;
			// One edge of the fan, u from 0 (left) to 1 (right).
			const edge = (u) => [n.x + (u - 0.5) * n.nw, cx + (u - 0.5) * 2 * n.nw, ex + (u - 0.5) * 2 * fw];

			const outline = new Path2D();
			const [t0, c0, b0] = edge(0);
			const [t1, c1, b1] = edge(1);
			outline.moveTo(t0, top);
			outline.quadraticCurveTo(c0, midY, b0, ey);
			outline.lineTo(b1, ey);
			outline.quadraticCurveTo(c1, midY, t1, top);
			ctx.strokeStyle = ink(GRAPHITE, 0.08);
			ctx.lineWidth = 0.7;
			ctx.stroke(outline);

			const count = n.members.length;
			n.members.forEach((i, m) => {
				const { silenced, glow } = look(i);
				if (silenced || glow < 0.03) return;
				const [ta, ca, ba] = edge(m / count);
				const [tb, cb, bb] = edge((m + 1) / count);
				const beam = new Path2D();
				beam.moveTo(ta, top);
				beam.quadraticCurveTo(ca, midY, ba, ey);
				beam.lineTo(bb, ey);
				beam.quadraticCurveTo(cb, midY, tb, top);
				beam.closePath();
				const g2 = glow * glow;
				const fill = ctx.createLinearGradient(n.x, top, ex, ey);
				fill.addColorStop(0, ink(RED, 0.5 * g2));
				fill.addColorStop(1, ink(RED, 0.3 * g2));
				ctx.fillStyle = fill;
				ctx.fill(beam);
				if (glow > 0.3) {
					ctx.save();
					ctx.clip(beam);
					ctx.strokeStyle = ink(RED, 0.08 + 0.5 * glow);
					ctx.lineWidth = 0.9;
					ctx.beginPath();
					const r = rng(Math.round(n.x * 7) + m);
					const rays = Math.max(3, Math.round(11 / count));
					for (let q = 0; q < rays; q++) {
						const u = (m + (q + 0.2 + r() * 0.6) / rays) / count;
						const [tu, , bu] = edge(u);
						ctx.moveTo(tu, top);
						ctx.lineTo(bu + (r() - 0.5) * 4, ey);
					}
					ctx.stroke();
					ctx.restore();
				}
				ctx.strokeStyle = ink(RED, 0.4 * glow);
				ctx.lineWidth = 0.8;
				ctx.beginPath();
				ctx.moveTo(ba, ey);
				ctx.lineTo(bb, ey);
				ctx.stroke();
			});

			// The niche: a tall arched slot.
			const half = n.nw / 2;
			const arch = new Path2D();
			arch.moveTo(n.x - half, n.base);
			arch.lineTo(n.x - half, n.top + half);
			arch.arc(n.x, n.top + half, half, Math.PI, 0);
			arch.lineTo(n.x + half, n.base);
			ctx.fillStyle = ink(GRAPHITE, 0.07);
			ctx.fill(arch);
			ctx.lineWidth = 1;
			ctx.strokeStyle = ink(GRAPHITE, 0.6);
			ctx.stroke(arch);
			ctx.lineWidth = 0.6;
			ctx.strokeStyle = ink(GRAPHITE, 0.3);
			ctx.beginPath();
			ctx.moveTo(n.x - half - 3, n.base);
			ctx.lineTo(n.x + half + 3, n.base);
			ctx.stroke();

			for (const i of n.members) {
				const { a, flash, silenced } = look(i);
				if (silenced) this.ghost(ctx, i);
				else this.figure(batch, i, a, flash);
			}
		}
		this.stroke(ctx, batch, [0.42, 0.64, 0.9]);
	}

	/** Names over each group in the chorus. */
	drawChorusNames(ctx, size, progress) {
		for (const g of this.chorus) {
			write(ctx, g.name, g.x, g.top, size, { tracking: 2, align: 'center', color: ink(GRAPHITE, 0.5), progress, seed: g.x });
		}
	}

	/** The neuron nearest (px, py), if any is close enough to mean. */
	hit(px, py, reach = 10) {
		let best = -1;
		let bestD = Infinity;
		for (let i = 0; i < this.x.length; i++) {
			const h = this.h[i];
			const cx = this.x[i];
			const cy = this.y[i] - h * 0.55;
			const d = Math.hypot((px - cx) / Math.max(1, h * 0.3 + reach * 0.5), (py - cy) / Math.max(1, h * 0.55 + reach * 0.4));
			if (d < 1 && d < bestD) {
				bestD = d;
				best = i;
			}
		}
		return best;
	}

	headOf(i) {
		return [this.x[i] + this.pose[i].lean * 1.15 * this.h[i], this.y[i] - this.h[i] * 0.89];
	}

	centerOf(i) {
		return [this.x[i], this.y[i] - this.h[i] * 0.5];
	}
}

/** Draw one facade mark, `f` of the way through. */
export function drawMark(ctx, m, f = 1) {
	if (m.k === 'line') line(ctx, portion(m.pts, f), m.o);
	else if (m.k === 'lines') lines(ctx, m.paths.slice(0, Math.ceil(m.paths.length * f)), m.o);
	else if (f >= 1 && m.k === 'hatch') {
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		for (const [x, y] of m.clip) {
			x0 = Math.min(x0, x);
			y0 = Math.min(y0, y);
			x1 = Math.max(x1, x);
			y1 = Math.max(y1, y);
		}
		hatch(
			ctx,
			(c) => {
				c.moveTo(m.clip[0][0], m.clip[0][1]);
				for (const [x, y] of m.clip) c.lineTo(x, y);
				c.closePath();
			},
			[x0, y0, x1, y1],
			m.o,
		);
	} else if (f >= 1 && m.k === 'smudge') smudge(ctx, ...m.a);
	else if (f >= 1 && m.k === 'erase') {
		ctx.save();
		ctx.globalCompositeOperation = 'destination-out';
		ctx.beginPath();
		ctx.moveTo(m.pts[0][0], m.pts[0][1]);
		for (const [x, y] of m.pts) ctx.lineTo(x, y);
		ctx.closePath();
		ctx.fillStyle = '#000';
		ctx.fill();
		ctx.restore();
	}
}

export { PAPER, DEEP_RED };
