/** A second sheet of tracing paper, laid over the drawing, with notes on it. */

import { GRAPHITE, RED, DEEP_RED, ink, line } from './pencil.js';
import { write, measure } from './lettering.js';
import { clamp, smooth } from './random.js';

const NOTES = [
	['h', 'Notes on the set'],
	['p', 'C. elegans is a worm one millimeter long. In 1986 it became the first animal to have every connection between its neurons mapped. This sheet runs that map: 300 neurons and 3,689 connections, sixty times a second.'],
	['h', 'The house'],
	['p', 'The facade is the worm’s own head, seen nose-on. Its two eyes are the amphids, where twelve chemosensory neurons stand on each balcony. The mouth is the three-armed opening of the pharynx. The catwalk is the nerve ring, which really does encircle the pharynx; its interneurons stand on it. Motor neurons of the ventral cord fill the colonnades: backward on the left, forward on the right. Body and tail stand at the front.'],
	['h', 'The performance'],
	['p', 'A figure shows its neuron’s news, not its routine. One firing at its usual pace holds its arms a little out; when it fires faster than usual its arms go up and a red spark strikes at its head. Each motor neuron in the colonnades has a beam of red light that comes up as it bends the body, so the wave of crawling runs from niche to niche. What the worm senses stimulates the neurons that sense it; the wiring decides the rest. When the backward command neurons outweigh the forward ones, the worm backs away. Erase them and it cannot.'],
	['h', 'What is modeled'],
	['p', 'The rhythm of crawling, steering toward food and the push of the body against the agar come from studies of real worms, and act through the worm’s own motor neurons. Signs of the touch and command circuits follow Chalfie (1985) and Roberts (2016). Positions are approximate. Connectome by the GoPiGo project, ported by Zach Rispoli.'],
	['s', 'Click anywhere to put these notes away.'],
];

function wrap(text, size, width, tracking = 1.8) {
	const words = text.split(' ');
	const out = [];
	let cur = '';
	for (const w of words) {
		const next = cur ? `${cur} ${w}` : w;
		if (measure(next, size, tracking) > width && cur) {
			out.push(cur);
			cur = w;
		} else cur = next;
	}
	if (cur) out.push(cur);
	return out;
}

/** Lay the notes out on the sheet at a given body size. */
function setNotes(L, body) {
	const width = Math.min(780, L.W - L.margin * 4);
	const x = (L.W - width) / 2;
	let y = clamp(L.H * 0.12, 60, 120);
	if (L.H < 500) y = Math.max(30, L.H * 0.08);
	let delay = 0.15;
	const out = [];
	for (const [kind, said] of NOTES) {
		const text = L.touch ? said.replace('Click anywhere', 'Tap anywhere') : said;
		if (kind === 'h') {
			const first = text === NOTES[0][1];
			y += body * (first ? 2.4 : 3.6);
			out.push({ kind, text, x, y, size: first ? body * 2.6 : body * 1.35, delay });
			if (first) {
				out.push({ kind: 'rule', x: x - 20, x2: x + width + 20, y: y + body * 1.2, delay });
				y += body * 1.4;
			}
			y += body * 1.2;
		} else {
			const size = kind === 's' ? body * 0.85 : body;
			for (const row of wrap(text, size, width)) {
				y += size * 2.05;
				out.push({ kind, text: row, x, y, size, delay });
				delay += 0.06;
			}
		}
		delay += 0.08;
	}
	return { items: out, bottom: y };
}

/** The notes at the largest size that fits the sheet, worked out once per sheet size. */
let fitted = { key: '', items: [] };
function placed(L) {
	const key = `${L.W}x${L.H}${L.touch ? ' touch' : ''}`;
	if (fitted.key === key) return fitted.items;
	let body = clamp(L.H * 0.0135, 8, 11);
	let set = setNotes(L, body);
	while (set.bottom > L.H - 14 && body > 5) {
		body -= 0.25;
		set = setNotes(L, body);
	}
	fitted = { key, items: set.items };
	return set.items;
}

export function notesSheet(onClose) {
	const sheet = { amount: 0, target: 0, since: 0 };
	return {
		get amount() {
			return sheet.amount;
		},
		open(now) {
			sheet.target = 1;
			sheet.since = now;
		},
		close() {
			sheet.target = 0;
			onClose();
		},
		draw(ctx, L, paperLayer, base, now, dt) {
			sheet.amount += (sheet.target - sheet.amount) * (1 - Math.exp(-dt * 9));
			const a = sheet.amount;
			if (a < 0.001) return;
			const drop = (1 - a) * -L.H * 0.35;
			ctx.save();
			ctx.setTransform(base.translate(0, drop));
			ctx.globalAlpha = 0.93 * a;
			const bleed = L.bleed;
			ctx.drawImage(paperLayer, -bleed.l, -bleed.t, L.W + bleed.l + bleed.r, L.H + bleed.t + bleed.b);
			ctx.globalAlpha = a;
			// The sheet's own edge and a strip of tape.
			line(ctx, [[-10 - bleed.l, L.H + bleed.b - 2], [L.W + bleed.r + 10, L.H + bleed.b - 3]], { w: 1, alpha: 0.25, passes: 1, seed: 600 });
			ctx.fillStyle = 'rgba(214, 205, 170, 0.55)';
			ctx.save();
			ctx.translate(L.W / 2, 6);
			ctx.rotate(-0.03);
			ctx.fillRect(-60, -14, 120, 30);
			ctx.restore();

			const t = now - sheet.since;
			for (const it of placed(L)) {
				const progress = smooth(it.delay, it.delay + (it.kind === 'h' ? 0.4 : 0.25), t);
				if (it.kind === 'h') write(ctx, it.text, it.x, it.y, it.size, { tracking: 2.2, width: it.size * 0.08, progress, seed: it.y });
				else if (it.kind === 'rule') line(ctx, [[it.x, it.y], [it.x2, it.y]], { w: 2.6, color: RED, alpha: 0.5, passes: 2, seed: 601 });
				else {
					write(ctx, it.text, it.x, it.y, it.size, {
						tracking: 1.8,
						color: ink(it.kind === 's' ? DEEP_RED : GRAPHITE, it.kind === 's' ? 0.7 : 0.85),
						progress,
						seed: it.y * 3,
					});
				}
			}
			ctx.restore();
		},
	};
}
