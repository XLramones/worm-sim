/** Elegans, drawn: a set designer's sketch of a theatre whose performers are neurons. */

import { World, TICK } from '../sim/world.js';
import { Recorder } from '../ui/trace.js';
import { computeLayout } from './layout.js';
import { paper, grain } from './paper.js';
import { GRAPHITE, RED, DEEP_RED, CYAN, PAPER, ink, line, lines, ellipse } from './pencil.js';
import { write } from './lettering.js';
import { rng, clamp, smooth, lerp } from './random.js';
import { Theatre, ZONE, ZONE_NAMES } from './theatre.js';
import { Stage } from './stage.js';
import { Margins, SPEEDS } from './margins.js';
import { Pulse } from './pulse.js';
import { notesSheet } from './notes.js';

const canvas = document.getElementById('sheet');
const layer = document.getElementById('controls');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const world = new World();
const recorder = new Recorder(world);
const theatre = new Theatre(world);
const stage = new Stage(world);
const pulse = new Pulse(world);
const margins = new Margins();
const zoneKey = Object.fromEntries(Object.entries(ZONE).map(([k, v]) => [v, k]));

/** A setting kept between visits, where the browser allows it. */
function remembered(key, value) {
	try {
		if (value === undefined) return localStorage.getItem(key);
		localStorage.setItem(key, value);
	} catch {
		// Private windows and sandboxed frames keep nothing. That's fine.
	}
	return value ?? null;
}

const state = {
	paused: false,
	speed: 1,
	selected: -1,
	selectedSince: 0,
	hover: null,
	hoverFigure: -1,
	holding: false,
	notes: false,
	notesSince: 0,
	labels: remembered('elegans.labels') === 'on',
	labelsSince: -9,
	time: 0,
	intro: reduced.matches ? 1 : 0,
};

// ---- Layers -------------------------------------------------------------------------

let L;
let dpr = 1;
/** The whole sheet in sheet units, including what runs under a notch or home bar. */
let full = [0, 0];
let paperLayer;
let staticLayer;
let staticEroded;
let inkLayer;
let inkCtx;
let grainPattern;
const grainTile = grain();

/** A layer the size of the whole sheet, drawn on in the safe area's units. */
function surface() {
	const c = document.createElement('canvas');
	c.width = Math.round(full[0] * dpr);
	c.height = Math.round(full[1] * dpr);
	const g = c.getContext('2d');
	g.setTransform(dpr, 0, 0, dpr, L.bleed.l * dpr, L.bleed.t * dpr);
	return [c, g];
}

/** Draw a whole-sheet layer where it belongs. */
function whole(g, img) {
	g.drawImage(img, -L.bleed.l, -L.bleed.t, full[0], full[1]);
}

/** Draw just the piece of a whole-sheet layer inside a box, given in sheet units. */
function part(g, img, x, y, w, h) {
	const k = img.width / full[0];
	const x0 = Math.max(0, (x + L.bleed.l) * k);
	const y0 = Math.max(0, (y + L.bleed.t) * k);
	const x1 = Math.min(img.width, (x + w + L.bleed.l) * k);
	const y1 = Math.min(img.height, (y + h + L.bleed.t) * k);
	if (x1 <= x0 || y1 <= y0) return;
	g.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0 / k - L.bleed.l, y0 / k - L.bleed.t, (x1 - x0) / k, (y1 - y0) / k);
}

/** Break up strokes with the tooth of the paper. */
function erode(g) {
	g.save();
	g.setTransform(1, 0, 0, 1, 0, 0);
	g.globalCompositeOperation = 'destination-out';
	g.fillStyle = grainPattern;
	g.fillRect(0, 0, g.canvas.width, g.canvas.height);
	g.restore();
}

function drawRules(g, upto = 1) {
	const r = rng(5);
	// The rules run edge to edge, under a notch or home bar too.
	const x0 = -20 - L.bleed.l;
	const xEnd = L.W + 20 + L.bleed.r;
	for (const [y, heavy] of [[L.ruleTop, 1], [L.ruleBot, 1.1]]) {
		const x1 = lerp(x0, xEnd, upto);
		for (let k = 0; k < 5; k++) {
			const dy = (r() - 0.5) * 2.2 * heavy;
			line(g, [[x0, y + dy], [x1, y + dy + (r() - 0.5) * 1.5]], { w: 1.6 + r() * 1.6, color: k % 2 ? DEEP_RED : RED, alpha: 0.5, passes: 1, wander: 0.6, seed: 200 + k });
		}
		// Heavier where the pencil was pressed harder.
		line(g, [[L.W * 0.78, y], [Math.min(x1, xEnd), y + 0.6]], { w: 3.2, color: DEEP_RED, alpha: 0.3, passes: 2, seed: 210 });
		line(g, [[x0, y - 3.2], [x1, y - 3.6]], { w: 0.7, color: GRAPHITE, alpha: 0.35, passes: 1, seed: 220 });
	}
}

let ready = false;
/** On a tall narrow screen the sheet is laid on its side; turning the phone sets it upright. */
let turned = false;
let base = new DOMMatrix();

function sheetSize() {
	turned = innerHeight > innerWidth * 1.1 && innerWidth < 760;
	return turned ? [innerHeight, innerWidth] : [innerWidth, innerHeight];
}

/** Screen point to sheet point. */
function toSheet(x, y) {
	const [sx, sy] = turned ? [y, innerWidth - x] : [x, y];
	return L ? [sx - L.bleed.l, sy - L.bleed.t] : [sx, sy];
}

const coarse = matchMedia('(pointer: coarse)');
const safeProbe = document.getElementById('safe');

/** How much of each screen edge a notch, a Dynamic Island or a home bar covers. */
function insets() {
	if (!safeProbe) return { top: 0, right: 0, bottom: 0, left: 0 };
	const cs = getComputedStyle(safeProbe);
	const px = (v) => parseFloat(v) || 0;
	return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
}

function rebuild() {
	const [W, H] = sheetSize();
	// A hidden or collapsed window has no size to draw at. Wait for one.
	ready = W >= 2 && H >= 2;
	if (!ready) return;
	full = [W, H];
	// The screen's covered edges, turned with the sheet when it lies on its side.
	const s = insets();
	const bleed = turned ? { l: s.top, r: s.bottom, t: s.right, b: s.left } : { l: s.left, r: s.right, t: s.top, b: s.bottom };
	const touch = coarse.matches;
	// A phone is drawn at its full resolution, which is still fewer pixels than a desktop at 2x.
	dpr = Math.min(touch ? 3 : 2, devicePixelRatio || 1);
	const budget = 6.5e6;
	if (innerWidth * innerHeight * dpr * dpr > budget) dpr = Math.max(1, Math.sqrt(budget / (innerWidth * innerHeight)));
	canvas.width = Math.round(innerWidth * dpr);
	canvas.height = Math.round(innerHeight * dpr);
	base = (turned ? new DOMMatrix([0, dpr, -dpr, 0, innerWidth * dpr, 0]) : new DOMMatrix([dpr, 0, 0, dpr, 0, 0])).translate(bleed.l, bleed.t);
	L = computeLayout(W - bleed.l - bleed.r, H - bleed.t - bleed.b, { bleed, touch });
	layer.style.width = `${L.W}px`;
	layer.style.height = `${L.H}px`;
	layer.style.transform = `${turned ? `translate(${innerWidth}px, 0) rotate(90deg) ` : ''}translate(${bleed.l}px, ${bleed.t}px)`;
	theatre.layout(L);
	stage.layout(L, dpr);
	margins.layout(L);
	paperLayer = paper(W, H, dpr);
	const [marks, sg] = surface();
	staticLayer = marks;
	[inkLayer, inkCtx] = surface();
	grainPattern = inkCtx.createPattern(grainTile, 'repeat');
	if (state.intro >= 1) {
		drawRules(sg);
		theatre.drawMarks(sg);
		bake();
	} else {
		staticEroded = null;
		introDrawn = 0;
	}
}

function bake() {
	const [c, g] = surface();
	g.setTransform(1, 0, 0, 1, 0, 0);
	g.drawImage(staticLayer, 0, 0);
	erode(g);
	staticEroded = c;
}

// ---- The intro: the sheet draws itself ----------------------------------------------------------

let introDrawn = 0;
const INTRO = 4.2;

function advanceIntro() {
	const sg = staticLayer.getContext('2d');
	const t = state.intro;
	const target = smooth(0.08, 0.62, t) * theatre.totalWeight;
	if (t < 0.14) return;
	if (introDrawn === 0) drawRules(sg);
	theatre.drawMarks(sg, introDrawn, target);
	introDrawn = target;
	if (t >= 1) {
		theatre.drawMarks(sg, introDrawn);
		bake();
	}
}

// ---- Neurons ----------------------------------------------------------------------------------

const neurons = world.neurons;
/** How each figure looks this frame: arm height, the red spark, its beam, or erased. */
function looks(i) {
	const k = state.intro < 1 ? smooth(0.5, 0.75, state.intro) : 1;
	return { a: pulse.lift(i) * k, flash: pulse.flash[i] * k, glow: pulse.glow[i] * k, silenced: world.silenced.has(neurons[i].id) };
}
const byId = new Map(neurons.map((n, i) => [n.id, i]));

function partners(i) {
	const { brain } = world;
	const me = neurons[i].id;
	const out = [];
	for (let k = brain.rowPtr[me]; k < brain.rowPtr[me + 1]; k++) {
		const j = byId.get(brain.cols[k]);
		if (j !== undefined && j !== i) out.push({ j, w: Math.abs(brain.vals[k]) });
	}
	const into = [];
	neurons.forEach((n, j) => {
		if (j === i) return;
		for (let k = brain.rowPtr[n.id]; k < brain.rowPtr[n.id + 1]; k++) if (brain.cols[k] === me) into.push({ j, w: Math.abs(brain.vals[k]) });
	});
	out.sort((a, b) => b.w - a.w);
	into.sort((a, b) => b.w - a.w);
	return { out, into };
}
let links = { out: [], into: [] };

/** Marks left where the worm was touched: a few strokes jabbed outward. */
const jabs = [];
function jab(x, y) {
	jabs.push({ x, y, t: state.time, seed: Math.floor(Math.random() * 1e6) });
	if (jabs.length > 6) jabs.shift();
}

function drawJabs(g) {
	for (const j of jabs) {
		const age = state.time - j.t;
		if (age > 1.2) continue;
		const r = rng(j.seed);
		const grow = smooth(0, 0.18, age);
		const fade = 1 - smooth(0.5, 1.2, age);
		const paths = [];
		for (let k = 0; k < 9; k++) {
			const a = (k / 9) * Math.PI * 2 + r() * 0.4;
			const r0 = 6 + r() * 3;
			const r1 = r0 + (8 + r() * 10) * grow;
			paths.push([[j.x + Math.cos(a) * r0, j.y + Math.sin(a) * r0], [j.x + Math.cos(a) * r1, j.y + Math.sin(a) * r1]]);
		}
		lines(g, paths, { w: 1.1, alpha: 0.75 * fade, wander: 0.3, seed: j.seed });
	}
}

function select(i) {
	if (i === state.selected) return;
	world.release();
	state.holding = false;
	state.selected = i;
	state.selectedSince = state.time;
	links = i >= 0 ? partners(i) : { out: [], into: [] };
	if (i >= 0) announce(`${neurons[i].name}. ${neurons[i].blurb}`);
}

// ---- Drawing a frame ----------------------------------------------------------------------------

function drawLinks(g) {
	const i = state.selected;
	if (i < 0) return;
	const age = state.time - state.selectedSince;
	const [sx, sy] = theatre.headOf(i);
	const strongest = Math.max(1, ...links.out.map((l) => l.w), ...links.into.map((l) => l.w));
	const draw = (list, out, delay) => {
		list.slice(0, 28).forEach((l, k) => {
			const p = smooth(delay + k * 0.012, delay + k * 0.012 + 0.35, age);
			if (p <= 0) return;
			const [tx, ty] = theatre.headOf(l.j);
			const bend = (tx - sx) * 0.18;
			const cx = (sx + tx) / 2 - (ty - sy) * 0.15 + bend * 0.2;
			const cy = Math.min(sy, ty) - 30 - Math.abs(tx - sx) * 0.12;
			const pts = [];
			for (let q = 0; q <= 20 * p; q++) {
				const t = q / 20;
				const a = out ? [sx, sy] : [tx, ty];
				const b = out ? [tx, ty] : [sx, sy];
				pts.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * cx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * cy + t * t * b[1]]);
			}
			const wgt = l.w / strongest;
			line(g, pts, { w: 0.6 + 1.2 * wgt, color: out ? GRAPHITE : DEEP_RED, alpha: (out ? 0.25 : 0.2) + 0.45 * wgt, passes: 1, wander: 0.4, seed: l.j * 7 + (out ? 1 : 2) });
			if (p >= 1) {
				g.strokeStyle = ink(out ? GRAPHITE : DEEP_RED, 0.55);
				g.lineWidth = 0.8;
				g.beginPath();
				g.arc(tx, ty, theatre.h[l.j] * 0.22 + 2, 0, Math.PI * 2);
				g.stroke();
			}
		});
	};
	draw(links.into, false, 0.15);
	draw(links.out, true, 0.05);
}

function drawHover(g) {
	const i = state.hoverFigure;
	if (i < 0 || i === state.selected) return;
	const [x, y] = theatre.headOf(i);
	const s = clamp(L.Hc * 0.012, 6, 9);
	g.strokeStyle = ink(GRAPHITE, 0.55);
	g.lineWidth = 0.8;
	g.beginPath();
	g.arc(x, y + theatre.h[i] * 0.35, theatre.h[i] * 0.62 + 3, 0, Math.PI * 2);
	g.stroke();
	line(g, [[x, y - theatre.h[i] * 0.3 - 2], [x + 8, y - theatre.h[i] * 0.3 - 12]], { w: 0.7, alpha: 0.5, passes: 1, seed: i });
	write(g, neurons[i].name, x + 10, y - theatre.h[i] * 0.3 - 13, s, { tracking: 2, seed: i + 1 });
}

/** The compass circle: the one cyan mark on the sheet, around what you're looking at. */
function drawCompass(g) {
	const i = state.selected;
	if (i < 0) return;
	const age = state.time - state.selectedSince;
	const [cx, cy] = theatre.centerOf(i);
	const r = theatre.h[i] * 0.75 + 8;
	const sweep = smooth(0, 0.4, age);
	g.save();
	g.lineCap = 'round';
	g.strokeStyle = ink(CYAN, 0.92);
	g.lineWidth = 1.8;
	g.beginPath();
	g.arc(cx, cy, r, -2.2, -2.2 + (Math.PI * 2 + 0.22) * sweep);
	g.stroke();
	g.fillStyle = ink(GRAPHITE, 0.7);
	g.fillRect(cx - 0.75, cy - 0.75, 1.5, 1.5);

	// Where this neuron lives in the worm, joined by a thin cyan line.
	const n = neurons[i];
	const p = smooth(0.35, 0.8, age);
	if (p > 0) {
		const [wx, wy] = stage.inWorm(n.s, n.dv);
		const a = Math.atan2(wy - cy, wx - cx);
		const sx = cx + Math.cos(a) * r;
		const sy = cy + Math.sin(a) * r;
		g.lineWidth = 0.9;
		g.strokeStyle = ink(CYAN, 0.75);
		g.setLineDash([5, 4]);
		g.beginPath();
		g.moveTo(sx, sy);
		g.lineTo(sx + (wx - sx) * p, sy + (wy - sy) * p);
		g.stroke();
		g.setLineDash([]);
		if (p >= 1) {
			g.lineWidth = 1.4;
			g.beginPath();
			g.arc(wx, wy, 6, 0, Math.PI * 2);
			g.stroke();
		}
	}
	if (state.holding) {
		const pulse = 0.5 + 0.5 * Math.sin(state.time * 18);
		g.strokeStyle = ink(RED, 0.5 + 0.4 * pulse);
		g.lineWidth = 1.2;
		g.beginPath();
		g.arc(cx, cy, r + 5 + pulse * 3, 0, Math.PI * 2);
		g.stroke();
	}
	g.restore();
}

/**
 * The loupe: what is under a finger, magnified and held just above it, so one
 * figure can be picked out of a crowd. A red arc fills while the finger rests;
 * when it closes, the figure fires.
 */
const lens = document.createElement('canvas');

function drawLoupe(g) {
	if (!pick) return;
	const grow = smooth(0, 0.14, state.time - pick.t0);
	const R = clamp(L.Hc * 0.24, 46, 72) * (0.7 + 0.3 * grow);
	const m = 2.4;
	const fx = pick.x;
	const fy = pick.y - FINGER;
	// Above the finger if there is room, below it if not, and never off the screen.
	const cx = clamp(fx, R + 6 - L.bleed.l, L.W + L.bleed.r - R - 6);
	let cy = fy - R - 34;
	if (cy - R < 4 - L.bleed.t) cy = fy + R + 34;

	// The view through the glass is put together on its own small canvas, then laid in.
	const size = Math.ceil(R * 2 * dpr);
	if (lens.width !== size) lens.width = lens.height = size;
	const lg = lens.getContext('2d');
	const w = R / m;
	lg.setTransform(1, 0, 0, 1, 0, 0);
	lg.globalCompositeOperation = 'source-over';
	lg.clearRect(0, 0, size, size);
	lg.setTransform(dpr * m, 0, 0, dpr * m, size / 2 - fx * dpr * m, size / 2 - fy * dpr * m);
	part(lg, paperLayer, fx - w, fy - w, w * 2, w * 2);
	lg.globalCompositeOperation = 'multiply';
	part(lg, staticEroded ?? staticLayer, fx - w, fy - w, w * 2, w * 2);
	part(lg, inkLayer, fx - w, fy - w, w * 2, w * 2);
	lg.globalCompositeOperation = 'source-over';
	drawCompass(lg);

	g.save();
	g.globalAlpha = grow;
	g.shadowColor = 'rgba(40, 32, 24, 0.3)';
	g.shadowBlur = 16;
	g.shadowOffsetY = 5;
	g.beginPath();
	g.arc(cx, cy, R, 0, Math.PI * 2);
	g.fillStyle = ink(PAPER, 1);
	g.fill();
	g.shadowColor = 'transparent';
	g.clip();
	g.drawImage(lens, cx - R, cy - R, R * 2, R * 2);
	g.restore();

	// The glass's rim and a stub of handle toward the finger, in pencil.
	const a = Math.atan2(fy - cy, fx - cx);
	line(g, ellipse(cx, cy, R, R, 0, 360, 64), { w: 1.3, alpha: 0.75 * grow, passes: 2, wander: 0.3, seed: 700 });
	line(g, [[cx + Math.cos(a) * (R + 1), cy + Math.sin(a) * (R + 1)], [cx + Math.cos(a) * (R + 15), cy + Math.sin(a) * (R + 15)]], { w: 2.6, alpha: 0.6 * grow, passes: 2, seed: 701 });
	if (pick.cand >= 0) {
		const held = state.holding ? 1 : clamp((state.time - pick.still) / PICK_HOLD, 0, 1);
		if (held > 0.04) {
			const k = Math.max(2, Math.ceil(48 * held));
			line(g, ellipse(cx, cy, R + 4.5, R + 4.5, -90, -90 + 360 * held, k), { w: 1.7, color: RED, alpha: 0.85 * grow, passes: 1, wander: 0.2, seed: 702 });
		}
	}
}

/** How much of the labels is written: they write themselves in, and rub out faster. */
function labelsAmount() {
	const t = state.time - state.labelsSince;
	return state.labels ? smooth(0, 0.9, t) : 1 - smooth(0, 0.4, t);
}

/** What each part of the theatre is, written beside it while labels are on. */
function drawLabels(g) {
	const amount = labelsAmount();
	if (amount <= 0) return;
	const { s, faceX, faceY } = L;
	const P = (x, y) => [faceX + x * s, faceY + y * s];
	const ls = clamp(L.Hc * 0.0105, 5.5, 8);
	const fade = smooth(0.7, 0.95, state.intro) * amount;
	const note = (text, [x, y], [tx, ty], align, seed) => {
		line(g, [[x + (align === 'right' ? 4 : -4), y - ls * 0.4], [tx, ty]], { w: 0.6, alpha: 0.35 * fade, passes: 1, seed });
		write(g, text, x, y, ls, { tracking: 2, align, color: ink(GRAPHITE, 0.5), progress: fade, seed });
	};
	note('Amphid · 12 sensory', P(-470, -130), P(-262, -100), 'right', 301);
	note('Amphid · 12 sensory', P(470, -130), P(262, -100), 'left', 302);
	write(g, 'Nerve ring · 68 interneurons', ...P(0, 262), ls, { tracking: 2, align: 'center', color: ink(GRAPHITE, 0.5), progress: fade, seed: 303 });
	note('Pharynx', P(-470, 60), P(-30, 70), 'right', 304);
	// On a short sheet the lips' label would sit on the top rule; it drops to just below it.
	const [lx, ly] = P(-470, -250);
	note('Lips · sensory', [lx, Math.max(ly, L.ruleTop + ls * 2.6)], P(-150, -190), 'right', 305);
	note('Head motor', P(470, 0), P(280, 30), 'left', 306);
	write(g, 'Backward · A-type motor', L.margin, theatre.wingTopLeft - 10, ls, { tracking: 2, color: ink(DEEP_RED, 0.65), progress: fade, seed: 307 });
	write(g, 'Forward · B-type motor', L.W - L.margin, theatre.wingTopRight - 10, ls, { tracking: 2, align: 'right', color: ink(DEEP_RED, 0.65), progress: fade, seed: 308 });
	theatre.drawChorusNames(g, ls, fade);
}

function scaleBar(g) {
	const px = stage.pixelsFor(204 * 0.2); // 200 microns
	const x = L.W - L.margin - px - 8;
	const y = L.ruleBot - L.Hc * 0.11;
	const ls = clamp(L.Hc * 0.01, 5.5, 7.5);
	g.fillStyle = ink(GRAPHITE, 0.6);
	g.fillRect(x, y - 2.5, px / 2, 2.5);
	line(g, [[x, y], [x + px, y]], { w: 0.8, alpha: 0.7, passes: 1, seed: 401 });
	line(g, [[x, y - 2.5], [x + px, y - 2.5]], { w: 0.6, alpha: 0.5, passes: 1, seed: 402 });
	for (const t of [0, 0.5, 1]) line(g, [[x + px * t, y + 2], [x + px * t, y - 5]], { w: 0.7, alpha: 0.6, passes: 1, seed: 403 + t * 10 });
	write(g, '0', x - 2, y + ls + 5, ls, { color: ink(GRAPHITE, 0.55), seed: 410 });
	write(g, '200 microns', x + px + 2, y + ls + 5, ls, { align: 'right', color: ink(GRAPHITE, 0.55), seed: 411 });
}

function frame(dt) {
	const g = inkCtx;
	g.setTransform(1, 0, 0, 1, 0, 0);
	g.clearRect(0, 0, inkLayer.width, inkLayer.height);
	g.setTransform(dpr, 0, 0, dpr, L.bleed.l * dpr, L.bleed.t * dpr);

	if (state.intro < 1) {
		advanceIntro();
		g.save();
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.drawImage(staticLayer, 0, 0);
		g.restore();
	}

	const show = smooth(0.5, 0.72, state.intro);
	if (show > 0) {
		g.globalAlpha = show;
		stage.draw(g);
		theatre.drawWings(g, looks);
		theatre.drawFigures(g, looks, new Set([ZONE.ring, ZONE.eyeL, ZONE.eyeR, ZONE.mouth, ZONE.rimOuter, ZONE.rimInner]));
		theatre.drawFigures(g, looks, new Set([ZONE.front]));
		g.globalAlpha = 1;
		drawLinks(g);
		drawJabs(g);
		drawLabels(g);
		scaleBar(g);
		drawHover(g);
	}

	const sel = state.selected >= 0 ? neurons[state.selected] : null;
	const history = [];
	if (sel) for (let ago = 359; ago >= 0; ago--) history.push(recorder.at(state.selected, ago));
	margins.draw(g, {
		intro: state.intro,
		time: state.time,
		paused: state.paused,
		speed: state.speed,
		labels: labelsAmount(),
		labelsOn: state.labels,
		food: world.food.length > 0,
		erased: world.silenced.size > 0,
		hover: state.hover,
		selected: sel,
		zoneName: sel ? ZONE_NAMES[zoneKey[theatre.zone[state.selected]]] : '',
		rate: sel ? recorder.rate(state.selected) : 0,
		silenced: sel ? world.silenced.has(sel.id) : false,
		holding: state.holding,
		outs: links.out.length,
		ins: links.into.length,
		trace: { history, filled: recorder.filled > 2 },
	});
	erode(g);

	// Compose: paper, then pencil multiplied into it, then the cyan ink on top.
	ctx.setTransform(base);
	ctx.globalCompositeOperation = 'source-over';
	whole(ctx, paperLayer);
	ctx.globalCompositeOperation = 'multiply';
	if (staticEroded) whole(ctx, staticEroded);
	whole(ctx, inkLayer);
	ctx.globalCompositeOperation = 'source-over';
	drawCompass(ctx);
	drawLoupe(ctx);
	if (state.notes || notes.amount > 0.001) notes.draw(ctx, L, paperLayer, base, state.time, dt);
}

// ---- The loop ---------------------------------------------------------------------------------

let last = performance.now();
let debt = 0;

function loop(now) {
	requestAnimationFrame(loop);
	if (!L && innerWidth >= 2 && innerHeight >= 2) rebuild();
	if (!L) return;
	const dt = Math.min(0.1, (now - last) / 1000);
	last = now;
	state.time += dt;
	if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO);
	if (state.intro >= 1 && !staticEroded) {
		const sg = staticLayer.getContext('2d');
		if (introDrawn === 0) drawRules(sg);
		theatre.drawMarks(sg, introDrawn);
		bake();
	}

	if (!state.paused && state.intro > 0.5) {
		debt += dt * state.speed;
		let budget = 24;
		while (debt >= TICK && budget-- > 0) {
			world.step();
			pulse.step();
			recorder.push();
			margins.record(state.time, world.lean);
			margins.pushLean(world.lean);
			debt -= TICK;
		}
		if (debt > TICK) debt = 0;
	}
	settlePick();
	const [sw, sh] = sheetSize();
	if (!ready || sw !== full[0] || sh !== full[1] || coarse.matches !== L.touch) {
		if (innerWidth >= 2 && innerHeight >= 2 && !rebuild.timer) rebuild();
		if (!ready) return;
	}
	stage.update(dt, state.paused ? 1 : clamp(debt / TICK, 0, 1), state.paused ? 1 : state.speed);
	frame(dt);
	syncButtons();
}

// ---- Input -------------------------------------------------------------------------------------

const notes = notesSheet(() => {
	state.notes = false;
});

function act(id) {
	if (id === 'play') togglePause();
	else if (id.startsWith('speed:')) setSpeed(Number(id.slice(6)));
	else if (id === 'speed') setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]);
	else if (id === 'clear') {
		world.clearFood();
		announce('Food cleared');
	} else if (id === 'restore') {
		world.healAll();
		announce('Every neuron redrawn');
	} else if (id === 'new') newWorm();
	else if (id === 'labels') toggleLabels();
	else if (id === 'notes') openNotes();
	else if (id === 'microscope') location.href = './microscope.html';
	else if (id === 'erase' && state.selected >= 0) {
		const n = neurons[state.selected];
		const on = !world.silenced.has(n.id);
		world.setSilenced(n.id, on);
		announce(on ? `${n.name} erased` : `${n.name} redrawn`);
	} else if (id === 'deselect') select(-1);
}

function togglePause() {
	state.paused = !state.paused;
	announce(state.paused ? 'Paused' : 'Playing');
}

function toggleLabels() {
	state.labels = !state.labels;
	state.labelsSince = state.time;
	remembered('elegans.labels', state.labels ? 'on' : 'off');
	announce(state.labels ? 'Labels shown' : 'Labels hidden');
}

function setSpeed(v) {
	state.speed = v;
	announce(`Speed ${v}`);
}

function newWorm() {
	world.reset();
	pulse.reset();
	stage.snapCamera();
	select(-1);
	announce('A new worm');
}

function openNotes() {
	state.notes = true;
	notes.open(state.time);
}

function pointAt(e) {
	return toSheet(e.clientX, e.clientY);
}

/** A fingertip lands a little below where its owner is looking. */
const FINGER = 5;
/** How long a finger rests on a figure before the figure starts to fire. */
const PICK_HOLD = 0.5;

function pickAt(x, y) {
	return theatre.hit(x, y - FINGER, 16);
}

function target(x, y, touch = false) {
	const region = margins.hit(x, y);
	if (region) return { kind: 'region', id: region.id };
	if (state.intro < 0.7) return { kind: 'none' };
	if (touch) {
		// A finger is broad: the worm right under it first, then the nearest figure, then the worm nearby.
		const on = stage.hitWorm(x, y, 3);
		if (on >= 0) return { kind: 'worm', s: on };
		const fig = pickAt(x, y);
		if (fig >= 0) return { kind: 'figure', i: fig };
		const near = stage.hitWorm(x, y, 16);
		if (near >= 0) return { kind: 'worm', s: near };
	} else {
		const fig = theatre.hit(x, y);
		if (fig >= 0) return { kind: 'figure', i: fig };
		const s = stage.hitWorm(x, y);
		if (s >= 0) return { kind: 'worm', s };
	}
	const floor = stage.unproject(x, y);
	if (floor && y > L.horizon && y < L.ruleBot && Math.hypot(floor.x, floor.y) < 520) return { kind: 'floor', ...floor };
	return { kind: 'none' };
}

/** The one pointer being followed. A second finger is ignored until the first lifts. */
let pointer = null;
let press = null;

/**
 * A finger on the theatre picks rather than clicks. A loupe shows what is
 * under it; sliding moves to the next figure; resting on one makes it fire;
 * lifting chooses it.
 */
let pick = null;

function startPick(x, y, i) {
	pick = { x, y, ax: x, ay: y, cand: i, t0: state.time, still: state.time, tried: false };
	state.hoverFigure = i;
}

function movePick(x, y) {
	pick.x = x;
	pick.y = y;
	// A resting finger drifts a little; firing gives it more room before it stops.
	if (Math.hypot(x - pick.ax, y - pick.ay) > (state.holding ? 14 : 7)) {
		pick.ax = x;
		pick.ay = y;
		restPick();
	}
	const i = pickAt(x, y);
	if (i !== pick.cand) {
		pick.cand = i;
		restPick();
	}
	state.hoverFigure = i;
}

function restPick() {
	pick.still = state.time;
	pick.tried = false;
	endHold();
}

/** Called every frame: a finger that has rested long enough makes its figure fire. */
function settlePick() {
	if (!pick || pick.tried || pick.cand < 0 || state.time - pick.still < PICK_HOLD) return;
	pick.tried = true;
	select(pick.cand);
	startHold();
}

function endPick(choose) {
	const p = pick;
	pick = null;
	state.hoverFigure = -1;
	if (state.holding) return endHold();
	if (choose && p.cand >= 0) select(p.cand);
}

canvas.addEventListener('pointermove', (e) => {
	if (pointer !== null && e.pointerId !== pointer) return;
	const [x, y] = pointAt(e);
	if (pick) return movePick(x, y);
	// Fingers don't hover.
	if (e.pointerType !== 'mouse') return;
	const t = target(x, y);
	state.hover = t.kind === 'region' ? t.id : null;
	state.hoverFigure = t.kind === 'figure' ? t.i : -1;
	canvas.dataset.over = t.kind;
});

canvas.addEventListener('pointerleave', (e) => {
	if (e.pointerType !== 'mouse') return;
	state.hover = null;
	state.hoverFigure = -1;
});

canvas.addEventListener('pointerdown', (e) => {
	if (pointer !== null) return;
	if (state.intro < 1) {
		state.intro = 1;
		return;
	}
	if (state.notes) {
		notes.close();
		return;
	}
	const touch = e.pointerType !== 'mouse';
	const [x, y] = pointAt(e);
	const t = target(x, y, touch);
	try {
		canvas.setPointerCapture(e.pointerId);
	} catch {
		// Synthetic pointers can't be captured. Nothing is lost.
	}
	pointer = e.pointerId;
	if (touch && t.kind === 'figure') return startPick(x, y, t.i);
	press = { t, at: performance.now(), timer: null };
	if (t.kind === 'figure') {
		select(t.i);
		press.timer = setTimeout(() => startHold(), 280);
	} else if (t.kind === 'region' && t.id === 'stimulate') {
		startHold();
	}
});

function startHold() {
	if (state.selected < 0) return;
	const n = neurons[state.selected];
	if (world.silenced.has(n.id)) return;
	state.holding = true;
	world.hold(n.id);
}

function endHold() {
	if (!state.holding) return;
	state.holding = false;
	world.release();
}

canvas.addEventListener('pointerup', (e) => {
	if (e.pointerId !== pointer) return;
	pointer = null;
	if (pick) return endPick(true);
	if (e.pointerType !== 'mouse') state.hover = null;
	if (!press) return;
	clearTimeout(press.timer);
	const { t } = press;
	press = null;
	if (state.holding) return endHold();
	if (t.kind === 'region' && t.id !== 'stimulate') act(t.id);
	else if (t.kind === 'worm') {
		const [jx, jy] = pointAt(e);
		jab(jx, jy);
		const where = world.touch(t.s);
		announce(`Touched the ${where}`);
	} else if (t.kind === 'floor') {
		if (world.addFood(t.x, t.y)) announce('Food placed');
	} else if (t.kind === 'none') select(-1);
});

canvas.addEventListener('pointercancel', (e) => {
	if (e.pointerId !== pointer) return;
	pointer = null;
	if (pick) endPick(false);
	if (press) clearTimeout(press.timer);
	press = null;
	endHold();
});

// iOS: a finger held on the sheet must not bring up the magnifier, select the
// page, open a menu, or zoom. The pointer events above still arrive.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
for (const type of ['contextmenu', 'selectstart', 'gesturestart', 'gesturechange', 'dblclick']) {
	document.addEventListener(type, (e) => e.preventDefault());
}

addEventListener('keydown', (e) => {
	if (e.metaKey || e.ctrlKey || e.altKey) return;
	if (e.target.matches?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
	if (state.intro < 1) state.intro = 1;
	if (state.notes) {
		if (e.key === 'Escape' || e.key === ' ') {
			notes.close();
			e.preventDefault();
		}
		return;
	}
	const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
	const go = {
		' ': togglePause,
		f: () => {
			const a = world.heading + (Math.random() - 0.5) * 1.4;
			world.addFood(world.body.x[0] + Math.cos(a) * 110, world.body.y[0] + Math.sin(a) * 110);
		},
		t: () => {
			const [x, y] = stage.inWorm(0.02, 0);
			jab(x, y);
			world.touch(0.03);
		},
		n: newWorm,
		l: toggleLabels,
		'[': () => setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(state.speed) - 1)]),
		']': () => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(state.speed) + 1)]),
		Backspace: () => act('clear'),
		Escape: () => select(-1),
		'?': openNotes,
		ArrowRight: () => step(1),
		ArrowLeft: () => step(-1),
		e: () => act('erase'),
		s: () => (state.selected >= 0 ? startHold() : null),
	}[k];
	if (!go) return;
	e.preventDefault();
	go();
});
addEventListener('keyup', (e) => {
	if (e.key.toLowerCase() === 's') endHold();
});

/** Walk through the neurons zone by zone with the arrow keys. */
const order = Object.values(theatre.groups).flat();
function step(d) {
	const at = order.indexOf(state.selected);
	select(order[(at + d + order.length) % order.length]);
}

// ---- Accessibility: real buttons over the written words -----------------------------------------

const live = document.getElementById('announce');
const buttons = new Map();
let syncClock = 0;

function announce(text) {
	live.textContent = '';
	setTimeout(() => (live.textContent = text), 30);
}

function syncButtons() {
	if (++syncClock % 8) return;
	const seen = new Set();
	for (const r of margins.regions) {
		seen.add(r.id);
		let b = buttons.get(r.id);
		if (!b) {
			b = document.createElement('button');
			b.type = 'button';
			b.addEventListener('click', () => act(r.id === 'stimulate' ? 'noop' : r.id));
			if (r.id === 'stimulate') {
				b.addEventListener('keydown', (e) => {
					if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
						e.preventDefault();
						startHold();
					}
				});
				b.addEventListener('keyup', endHold);
				b.addEventListener('blur', endHold);
			}
			layer.append(b);
			buttons.set(r.id, b);
		}
		b.textContent = r.label;
		b.disabled = !!r.disabled;
		b.style.transform = `translate(${r.x0}px, ${r.y0}px)`;
		b.style.width = `${r.x1 - r.x0}px`;
		b.style.height = `${r.y1 - r.y0}px`;
		if (r.id.startsWith('speed:')) b.setAttribute('aria-pressed', String(Number(r.id.slice(6)) === state.speed));
		if (r.id === 'labels') b.setAttribute('aria-pressed', String(state.labels));
	}
	for (const [id, b] of buttons) {
		if (!seen.has(id)) {
			b.remove();
			buttons.delete(id);
		}
	}
}

// ---- Begin ------------------------------------------------------------------------------------

addEventListener('resize', () => {
	clearTimeout(rebuild.timer);
	rebuild.timer = setTimeout(() => {
		rebuild.timer = null;
		rebuild();
	}, 120);
});
rebuild();
stage.snapCamera();
requestAnimationFrame(loop);
Object.assign(window, { world, theatre, stage, state });

// Added to a home screen, it opens without a connection.
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
