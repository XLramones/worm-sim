/** The last few seconds of one neuron, as how often it fires. */

const TICKS = 360; // six seconds
const PER_SECOND = 60;

/** Remembers the recent firing rate of every neuron. */
export class Recorder {
	constructor(world) {
		this.world = world;
		this.count = world.neurons.length;
		this.smooth = new Float32Array(this.count);
		this.history = new Float32Array(this.count * TICKS);
		this.head = 0;
		this.filled = 0;
	}

	push() {
		const { world, count, smooth, head } = this;
		const { fired } = world.brain;
		for (let i = 0; i < count; i++) {
			smooth[i] += (fired[world.neurons[i].id] * PER_SECOND - smooth[i]) * 0.09;
			this.history[head * count + i] = smooth[i];
		}
		this.head = (head + 1) % TICKS;
		this.filled = Math.min(TICKS, this.filled + 1);
	}

	/** Firings per second, `ago` ticks before now. */
	at(neuron, ago) {
		if (ago >= this.filled) return null;
		const k = (((this.head - 1 - ago) % TICKS) + TICKS) % TICKS;
		return this.history[k * this.count + neuron];
	}

	/** Average firings per second over the last second. */
	rate(neuron) {
		const span = Math.min(PER_SECOND, this.filled);
		let sum = 0;
		for (let ago = 0; ago < span; ago++) sum += this.at(neuron, ago);
		return span ? sum / span : 0;
	}
}

export function drawTrace(canvas, recorder, neuron, { color, ink, grid, hoverX }) {
	const w = canvas.clientWidth;
	const h = canvas.clientHeight;
	if (!w || !h) return null;
	const dpr = Math.min(2, devicePixelRatio || 1);
	if (canvas.width !== Math.round(w * dpr)) {
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
	}
	const ctx = canvas.getContext('2d');
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, w, h);

	const left = 12;
	const right = w - 12;
	const base = h - 11;
	const top = 30;
	const x = (ago) => right - (ago / (TICKS - 1)) * (right - left);
	const y = (rate) => base - (Math.min(PER_SECOND, rate) / PER_SECOND) * (base - top);

	ctx.strokeStyle = grid;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(left, base + 0.5);
	ctx.lineTo(right, base + 0.5);
	ctx.stroke();

	const oldest = Math.min(TICKS, recorder.filled) - 1;
	if (oldest > 0) {
		ctx.beginPath();
		for (let ago = oldest; ago >= 0; ago--) ctx.lineTo(x(ago), y(recorder.at(neuron, ago)));
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		ctx.stroke();
		ctx.lineTo(x(0), base);
		ctx.lineTo(x(oldest), base);
		ctx.closePath();
		ctx.globalAlpha = 0.13;
		ctx.fillStyle = color;
		ctx.fill();
		ctx.globalAlpha = 1;
	}

	if (hoverX === null) return null;
	const ago = Math.round(((right - hoverX) / (right - left)) * (TICKS - 1));
	const rate = ago >= 0 && ago < TICKS ? recorder.at(neuron, ago) : null;
	if (rate === null) return null;
	ctx.strokeStyle = ink;
	ctx.globalAlpha = 0.35;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(x(ago), top - 4);
	ctx.lineTo(x(ago), base);
	ctx.stroke();
	ctx.globalAlpha = 1;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.arc(x(ago), y(rate), 4, 0, Math.PI * 2);
	ctx.fill();
	return { seconds: ago / PER_SECOND, rate };
}
