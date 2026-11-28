/**
 * The margins of the sheet: the title block, the controls (written words that
 * get circled when chosen), the record of command-neuron spikes along the
 * bottom rule, and a written note about whichever neuron you're looking at.
 * The explanations (how to use it, what the rule means) are labels, written
 * only while labels are on.
 */

import { clamp, smooth } from './random.js';
import { GRAPHITE, RED, DEEP_RED, ink, line, ellipse } from './pencil.js';
import { write, measure } from './lettering.js';
import { TYPES } from '../data/neurons.js';

const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];
const SPEED_LABEL = { 0.25: '¼', 0.5: '½', 1: '1', 2: '2', 5: '5', 10: '10' };

/** A rough rectangle, the way you'd box a word. */
function box(ctx, x0, y0, x1, y1, o) {
	line(ctx, [[x0, y0], [x1, y0]], { ...o, overshoot: 4 });
	line(ctx, [[x1, y0], [x1, y1]], { ...o, overshoot: 3, seed: o.seed + 1 });
	line(ctx, [[x1, y1], [x0, y1]], { ...o, overshoot: 4, seed: o.seed + 2 });
	line(ctx, [[x0, y1], [x0, y0]], { ...o, overshoot: 3, seed: o.seed + 3 });
}

export class Margins {
	constructor() {
		this.regions = [];
		this.ticks = [];
		this.history = new Float32Array(360);
		this.historyHead = 0;
		this.note = { key: '', since: -9 };
	}

	layout(L) {
		this.L = L;
	}

	/** Note how hard the command neurons lean, a tenth of a second at a time. */
	record(now, lean) {
		if (now - (this.lastTick ?? -1) < 0.09) return;
		this.lastTick = now;
		this.ticks.push({ t: now, lean, r: Math.random() });
		if (this.ticks.length > 400) this.ticks.shift();
	}

	pushLean(lean) {
		this.history[this.historyHead] = lean;
		this.historyHead = (this.historyHead + 1) % this.history.length;
	}

	// ---- Drawing ---------------------------------------------------------------

	draw(ctx, S) {
		this.regions = [];
		this.drawTitle(ctx, S);
		this.drawControls(ctx, S);
		this.drawRecord(ctx, S);
		this.drawNote(ctx, S);
	}

	region(id, x0, y0, x1, y1, extra = {}) {
		this.regions.push({ id, x0, y0, x1, y1, ...extra });
	}

	drawTitle(ctx, S) {
		const { L } = this;
		const m = L.margin;
		const big = clamp(L.ruleTop * 0.27, 15, 28);
		const y = L.ruleTop - big * 1.25 - 6;
		const intro = S.intro;
		write(ctx, 'Elegans', m, y, big, { tracking: 2.4, width: big * 0.075, progress: smooth(0.55, 0.85, intro), seed: 11 });
		write(ctx, 'A theatre for three hundred neurons', m, y + big * 0.95, big * 0.3, { tracking: 2.3, color: ink(GRAPHITE, 0.62), progress: smooth(0.8, 0.95, intro), seed: 12 });
	}

	drawControls(ctx, S) {
		const { L } = this;
		const { touch } = L;
		const big = clamp(L.ruleTop * 0.27, 15, 28);
		const y = L.ruleTop - big * 1.25 - 6;
		// On a touch screen there are fewer, larger words: speed is one word you
		// tap through, and clearing food is only offered once there is some.
		const items = [
			{ id: 'play', text: S.paused ? 'Play' : 'Pause' },
			...(touch
				? [{ id: 'speed', text: `Speed ${SPEED_LABEL[S.speed]}`, circled: SPEED_LABEL[S.speed] }]
				: [{ id: 'speedLabel', text: 'Speed', inert: true }, ...SPEEDS.map((v) => ({ id: `speed:${v}`, text: SPEED_LABEL[v], speed: v, tight: true }))]),
			{ id: 'clear', text: 'Clear food', disabled: !S.food, hidden: touch && !S.food },
			{ id: 'restore', text: 'Redraw all', disabled: !S.erased, hidden: !S.erased },
			{ id: 'new', text: 'New worm' },
			{ id: 'labels', text: 'Labels', on: S.labelsOn },
			{ id: 'notes', text: 'Notes' },
			{ id: 'microscope', text: 'Microscope ↗' },
		].filter((it) => !it.hidden);

		// As large as fits beside the title.
		const titleW = Math.max(measure('Elegans', big, 2.4), measure('A theatre for three hundred neurons', big * 0.3, 2.3));
		const room = L.W - L.margin * 2 - titleW - 24;
		const widthAt = (size) => items.reduce((sum, it) => sum + measure(it.text, size, 2) + (it.tight ? size * 1.1 : size * 2.2), 0) - size * 2.2;
		let size = touch ? clamp(L.ruleTop * 0.16, 8.5, 12) : clamp(L.ruleTop * 0.095, 6.5, 10);
		if (widthAt(size) > room) size = Math.max(6.5, (size * room) / widthAt(size));
		const gap = size * 2.2;
		let x = L.W - L.margin - widthAt(size);
		const fade = smooth(0.85, 1, S.intro);
		items.forEach((it, k) => {
			const w = measure(it.text, size, 2);
			const hover = S.hover === it.id;
			const alpha = it.disabled ? 0.28 : it.inert ? 0.5 : 0.85;
			write(ctx, it.text, x, y, size, { tracking: 2, color: ink(GRAPHITE, alpha), progress: fade, seed: 30 + k });
			if (!it.inert) {
				// A fingertip gets the whole gap around a word, and the sky below the rule.
				if (touch) this.region(it.id, x - gap / 2, -L.bleed.t, x + w + gap / 2, L.ruleTop + 16, { label: it.text, disabled: it.disabled });
				else this.region(it.id, x - 5, y - size - 7, x + w + 5, y + 7, { label: it.text, disabled: it.disabled });
			}
			if (hover && !it.disabled && !it.inert) line(ctx, [[x - 2, y + 4], [x + w + 3, y + 3]], { w: 1, alpha: 0.6, passes: 1, seed: 40 + k });
			if (it.speed === S.speed || it.circled) {
				const nw = it.circled ? measure(it.circled, size, 2) : w;
				const cx = x + w - nw / 2;
				line(ctx, ellipse(cx, y - size / 2, nw / 2 + size * 0.75, size * 0.95, -110, 260, 26), { w: 1.1, color: RED, alpha: 0.85, passes: 1, seed: 50 });
			}
			if (it.id === 'labels' && S.labels > 0) {
				// Circled when on, the circle drawn and rubbed out with the labels.
				const ring = ellipse(x + w / 2, y - size / 2, w / 2 + size * 0.7, size * 1.05, -110, 260, 30);
				line(ctx, ring.slice(0, Math.max(2, Math.ceil(ring.length * S.labels))), { w: 1.1, color: RED, alpha: 0.85, passes: 1, seed: 52 });
			}
			if (it.id === 'play' && S.paused) {
				line(ctx, [[x - 3, y + 4], [x + w + 4, y + 2]], { w: 1.4, color: RED, alpha: 0.85, passes: 2, seed: 51 });
			}
			x += w + (it.tight ? size * 1.1 : gap);
		});

		// How to use it, as a designer's note under the controls.
		if (S.labels > 0) {
			const hint = touch
				? 'Tap the stage to feed it · the worm to touch it · a figure to meet it · hold one to make it fire'
				: 'Click the stage to feed it · click the worm to touch it · click a figure to meet a neuron · hold one to make it fire';
			// Never so wide that it runs into the title.
			const hs = Math.max(4.5, Math.min(size * 0.72, (size * 0.72 * room) / measure(hint, size * 0.72, 1.9)));
			write(ctx, hint, L.W - L.margin, y + size * 1.9, hs, { tracking: 1.9, align: 'right', color: ink(GRAPHITE, 0.5), progress: fade * S.labels, seed: 60 });
		}
	}

	/**
	 * The command neurons' balance, ticked across the bottom rule like a
	 * seismograph: up when they lean forward, down when they lean backward.
	 */
	drawRecord(ctx, S) {
		const { L } = this;
		const speed = 56;
		const y = L.ruleBot;
		ctx.lineCap = 'round';
		const up = new Path2D();
		const down = new Path2D();
		for (const t of this.ticks) {
			const x = L.W - L.margin - (S.time - t.t) * speed;
			if (x < -10) continue;
			const wob = (t.r - 0.5) * 1.6;
			const fwd = Math.max(0, -t.lean);
			const back = Math.max(0, t.lean);
			up.moveTo(x, y + 2);
			up.lineTo(x + wob, y - 4 - t.r * 3 - fwd * 140);
			down.moveTo(x, y - 2);
			down.lineTo(x + wob, y + 5 + t.r * 4 + back * 140);
		}
		ctx.lineWidth = 0.9;
		ctx.strokeStyle = ink(GRAPHITE, 0.55);
		ctx.stroke(up);
		ctx.strokeStyle = ink(DEEP_RED, 0.6);
		ctx.stroke(down);
	}

	drawNote(ctx, S) {
		const { L } = this;
		const m = L.margin;
		const base = L.ruleBot + clamp((L.H - L.ruleBot) * 0.48, 40, 66);
		const s = clamp((L.H - L.ruleBot) * 0.078, 7, 11);
		const key = S.selected ? S.selected.name : '';
		if (key !== this.note.key) {
			this.note.key = key;
			this.note.since = S.time;
		}
		const p = (d) => smooth(d, d + 0.55, S.time - this.note.since) * smooth(0.9, 1, S.intro);
		const boxW = Math.min(300, L.W * 0.24);
		const textRight = L.W - m - boxW - 40;

		if (!S.selected) {
			if (S.labels <= 0) return;
			// Each line no wider than the room left of the balance box.
			const fit = (text, size) => Math.max(4.5, Math.min(size, (size * (textRight + 20 - m)) / measure(text, size, 1.9)));
			const legend = 'Every figure is a neuron. Arms raised: firing above its usual pace. Red light: a motor neuron bending the body.';
			const rule = 'Ticked along the red rule: the command neurons deciding which way to crawl. Up: forward. Down: backward.';
			write(ctx, legend, m, base, fit(legend, s), {
				tracking: 1.9,
				progress: p(0) * S.labels,
				seed: 80,
			});
			write(ctx, rule, m, base + s * 2.3, fit(rule, s * 0.82), {
				tracking: 1.9,
				color: ink(GRAPHITE, 0.6),
				progress: p(0.2) * S.labels,
				seed: 81,
			});
			if (S.labels >= 1) this.drawBalance(ctx, S, L.W - m - boxW, base - s * 1.9, boxW, L.H - (base - s * 1.9) - 14);
			return;
		}

		const n = S.selected;
		const big = s * 2.1;
		const nameW = write(ctx, n.name, m, base + s * 0.4, big, { tracking: 2.2, width: big * 0.08, progress: p(0), seed: 90 });
		const kind = `${TYPES[n.type]}${n.side < 0 ? ', left' : n.side > 0 ? ', right' : ''} · ${S.zoneName} · sends to ${S.outs}, hears from ${S.ins}`;
		write(ctx, kind, m + nameW + s * 1.6, base - s * 0.9, s * 0.78, { tracking: 2, color: ink(GRAPHITE, 0.6), progress: p(0.1), seed: 91 });
		write(ctx, n.blurb, m + nameW + s * 1.6, base + s * 0.6, s, { tracking: 1.8, progress: p(0.15), seed: 92 });

		// Things you can do to it, written and boxed.
		const ay = base + s * 3.2;
		let ax = m + nameW + s * 1.6;
		const rate = Math.round(S.rate);
		const rateText = S.silenced ? 'Erased' : rate === 0 ? 'Quiet' : `Firing ${rate} times a second`;
		const rw = write(ctx, rateText, ax, ay, s * 0.85, { tracking: 2, color: ink(S.silenced ? GRAPHITE : DEEP_RED, 0.85), progress: p(0.3), seed: 93 });
		// The boxes keep their places however the words beside them change, so a finger can find them.
		ax += Math.max(rw, measure('Firing 00 times a second', s * 0.85, 2)) + s * 2.4;
		for (const [id, text] of [
			['stimulate', S.holding ? 'Firing…' : 'Hold to stimulate'],
			['erase', S.silenced ? 'Redraw' : 'Erase'],
			['deselect', 'Put away'],
		]) {
			if (ax > textRight) break;
			const w = measure({ stimulate: 'Hold to stimulate', erase: 'Redraw' }[id] ?? text, s * 0.85, 2);
			const off = id === 'stimulate' && S.silenced;
			write(ctx, text, ax, ay, s * 0.85, { tracking: 2, color: ink(GRAPHITE, off ? 0.25 : 0.85), progress: p(0.4), seed: 94 + ax });
			const pad = s * 0.6;
			if (p(0.4) > 0.9) {
				box(ctx, ax - pad, ay - s * 0.85 - pad, ax + w + pad, ay + pad, {
					w: S.hover === id || (id === 'stimulate' && S.holding) ? 1.3 : 0.8,
					alpha: S.hover === id ? 0.75 : 0.4,
					color: id === 'stimulate' && S.holding ? RED : GRAPHITE,
					passes: 1,
					seed: 97 + Math.round(ax),
				});
			}
			if (!off) {
				// For a finger, each box reaches its neighbours and runs down to the edge of the screen.
				if (L.touch) this.region(id, ax - pad - s * 1.1, ay - s - pad - 10, ax + w + pad + s * 1.1, L.H + L.bleed.b, { label: text });
				else this.region(id, ax - pad, ay - s - pad, ax + w + pad, ay + pad * 1.4, { label: text });
			}
			ax += w + s * (L.touch ? 3.4 : 2.6);
		}
		this.drawTrace(ctx, S, L.W - m - boxW, base - s * 1.9, boxW, L.H - (base - s * 1.9) - 14);
	}

	frame(ctx, x, y, w, h, title, seed, fade = 1) {
		if (fade < 1) return;
		box(ctx, x, y, x + w, y + h, { w: 0.8, alpha: 0.4, passes: 1, seed });
		write(ctx, title, x, y - 6, clamp(h * 0.12, 5.5, 7.5), { tracking: 2, color: ink(GRAPHITE, 0.55), seed: seed + 9 });
	}

	drawTrace(ctx, S, x, y, w, h) {
		this.frame(ctx, x, y, w, h, 'Firing rate · last six seconds', 120, S.intro);
		const { history, filled } = S.trace;
		const pts = [];
		const n = history.length;
		for (let k = 0; k < n; k++) {
			const v = history[k];
			if (v === null) continue;
			pts.push([x + 4 + (w - 8) * (k / (n - 1)), y + h - 4 - (h - 10) * clamp(v / 60, 0, 1)]);
		}
		if (pts.length > 1 && filled) line(ctx, pts, { w: 1.1, alpha: 0.8, passes: 1, wander: 0.3, seed: 121 });
		if (pts.length) {
			const [lx, ly] = pts[pts.length - 1];
			ctx.fillStyle = ink(RED, 0.9);
			ctx.beginPath();
			ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
			ctx.fill();
		}
		const ts = clamp(h * 0.1, 5, 7);
		write(ctx, '60', x + w + 5, y + ts + 2, ts, { color: ink(GRAPHITE, 0.45), seed: 122 });
		write(ctx, '0', x + w + 5, y + h, ts, { color: ink(GRAPHITE, 0.45), seed: 123 });
	}

	drawBalance(ctx, S, x, y, w, h) {
		if (S.intro < 1) return;
		this.frame(ctx, x, y, w, h, 'Command balance · last six seconds', 130);
		const n = this.history.length;
		const mid = y + h / 2;
		line(ctx, [[x + 3, mid], [x + w - 3, mid]], { w: 0.6, alpha: 0.25, passes: 1, seed: 131 });
		const pts = [];
		for (let k = 0; k < n; k++) {
			const v = this.history[(this.historyHead + k) % n];
			pts.push([x + 4 + (w - 8) * (k / (n - 1)), mid + clamp(v / 0.3, -1, 1) * (h / 2 - 5)]);
		}
		line(ctx, pts, { w: 1.1, alpha: 0.75, passes: 1, wander: 0.3, seed: 132 });
		const ts = clamp(h * 0.1, 5, 7);
		write(ctx, 'Fwd', x + w + 5, y + ts + 2, ts, { color: ink(GRAPHITE, 0.45), seed: 133 });
		write(ctx, 'Back', x + w + 5, y + h, ts, { color: ink(DEEP_RED, 0.6), seed: 134 });
	}

	hit(x, y) {
		for (const r of this.regions) if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1 && !r.disabled) return r;
		return null;
	}
}

export { SPEEDS };
