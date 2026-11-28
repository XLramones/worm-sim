/** Tracing vellum: warm, slightly translucent, with fibers and old smudges. */

import { rng } from './random.js';
import { GRAPHITE, PAPER, ink, smudge } from './pencil.js';

function tile(size, paint) {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	paint(c.getContext('2d'), size);
	return c;
}

/** Fibers and tooth, as a repeating tile. */
function fibers(seed) {
	return tile(512, (g, n) => {
		const r = rng(seed);
		const img = g.createImageData(n, n);
		for (let i = 0; i < n * n; i++) {
			const v = (r() - 0.5) * 9;
			img.data[i * 4] = PAPER[0] + v;
			img.data[i * 4 + 1] = PAPER[1] + v;
			img.data[i * 4 + 2] = PAPER[2] + v * 0.9;
			img.data[i * 4 + 3] = 255;
		}
		g.putImageData(img, 0, 0);
		g.lineCap = 'round';
		for (let i = 0; i < 900; i++) {
			const x = r() * n;
			const y = r() * n;
			const a = r() * Math.PI;
			const l = 4 + r() * 22;
			g.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${0.12 + r() * 0.18})` : `rgba(120,110,95,${0.04 + r() * 0.06})`;
			g.lineWidth = 0.5 + r() * 0.8;
			g.beginPath();
			g.moveTo(x, y);
			g.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
			g.stroke();
		}
	});
}

/** The tooth of the paper, used to break up pencil strokes. */
export function grain(seed = 7) {
	return tile(256, (g, n) => {
		const r = rng(seed);
		const img = g.createImageData(n, n);
		for (let i = 0; i < n * n; i++) {
			const v = r();
			img.data[i * 4 + 3] = Math.round(Math.pow(v, 2.6) * 200);
		}
		g.putImageData(img, 0, 0);
	});
}

/** A full sheet at the given size, in CSS pixels. */
export function paper(width, height, dpr, seed = 3) {
	const c = document.createElement('canvas');
	c.width = Math.round(width * dpr);
	c.height = Math.round(height * dpr);
	const g = c.getContext('2d');
	g.scale(dpr, dpr);
	g.fillStyle = g.createPattern(fibers(seed), 'repeat');
	g.save();
	g.scale(1 / Math.max(1, dpr * 0.75), 1 / Math.max(1, dpr * 0.75));
	g.fillRect(0, 0, width * dpr, height * dpr);
	g.restore();

	// Light from a window on the left, and the edges of the sheet in shadow.
	const light = g.createLinearGradient(0, 0, width, height);
	light.addColorStop(0, 'rgba(255, 252, 245, 0.35)');
	light.addColorStop(0.6, 'rgba(255, 252, 245, 0)');
	light.addColorStop(1, 'rgba(90, 80, 66, 0.07)');
	g.fillStyle = light;
	g.fillRect(0, 0, width, height);
	const edge = g.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.45, width / 2, height / 2, Math.hypot(width, height) * 0.62);
	edge.addColorStop(0, 'rgba(80, 70, 56, 0)');
	edge.addColorStop(1, 'rgba(80, 70, 56, 0.09)');
	g.fillStyle = edge;
	g.fillRect(0, 0, width, height);

	// The sheet has been worked on: dust, thumbprints, a ghost of an erased line.
	const r = rng(seed * 31);
	for (let i = 0; i < 26; i++) {
		smudge(g, r() * width, r() * height, 40 + r() * 160, 20 + r() * 90, 0.015 + r() * 0.03);
	}
	g.lineCap = 'round';
	for (let i = 0; i < 7; i++) {
		const x = r() * width;
		const y = r() * height;
		const a = (r() - 0.5) * 0.6;
		const l = 80 + r() * 300;
		g.strokeStyle = ink(GRAPHITE, 0.035);
		g.lineWidth = 1.2;
		g.beginPath();
		g.moveTo(x, y);
		g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
		g.stroke();
	}
	return c;
}
