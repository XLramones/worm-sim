/**
 * Direct manipulation of the stage: tap, drag, pinch, scroll.
 * A press that doesn't move is a tap. Everything else moves the view.
 */

const SLOP = { mouse: 4, pen: 6, touch: 10 };

export function attachGestures(canvas, camera, { onTap, isOver, onStart }) {
	const pointers = new Map();
	let mode = null;
	let samples = [];
	let pinch = null;

	const sample = (e) => {
		samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
		while (samples.length > 2 && e.timeStamp - samples[0].t > 90) samples.shift();
	};

	const pair = () => {
		const [a, b] = [...pointers.values()];
		return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) };
	};

	canvas.addEventListener('pointerdown', (e) => {
		if (e.button > 0) return;
		onStart?.();
		canvas.setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp });
		camera.velocity.x = 0;
		camera.velocity.y = 0;
		if (pointers.size === 1) {
			mode = 'press';
			samples = [];
			sample(e);
		} else if (pointers.size === 2) {
			mode = 'pinch';
			pinch = pair();
			camera.grabbed = true;
			camera.zoomTarget = null;
		}
	});

	canvas.addEventListener('pointermove', (e) => {
		const p = pointers.get(e.pointerId);
		if (!p) {
			if (e.pointerType === 'mouse') canvas.classList.toggle('on-worm', isOver(e.clientX, e.clientY));
			return;
		}
		const dx = e.clientX - p.x;
		const dy = e.clientY - p.y;
		p.x = e.clientX;
		p.y = e.clientY;

		if (mode === 'press') {
			const slop = SLOP[e.pointerType] ?? 6;
			if (Math.hypot(p.x - p.x0, p.y - p.y0) > slop) {
				mode = 'pan';
				camera.grabbed = true;
				canvas.classList.add('dragging');
			}
		}
		if (mode === 'pan') {
			sample(e);
			camera.panBy(dx, dy);
		} else if (mode === 'pinch' && pointers.size === 2) {
			const now = pair();
			if (!camera.following) camera.panBy(now.x - pinch.x, now.y - pinch.y);
			camera.zoomAt((camera.zoom * now.d) / pinch.d, now.x, now.y);
			pinch = now;
		}
	});

	const end = (e) => {
		const p = pointers.get(e.pointerId);
		if (!p) return;
		pointers.delete(e.pointerId);
		canvas.classList.remove('dragging');

		if (mode === 'press' && e.type === 'pointerup') {
			if (e.timeStamp - p.t0 < 600) onTap(e.clientX, e.clientY, e.pointerType);
		} else if (mode === 'pan' && e.type === 'pointerup') {
			const first = samples[0];
			const last = samples[samples.length - 1];
			const span = (last.t - first.t) / 1000;
			if (span > 0.01 && e.timeStamp - last.t < 60) {
				camera.fling((last.x - first.x) / span, (last.y - first.y) / span);
			}
		}

		if (pointers.size === 0) {
			mode = null;
			camera.grabbed = false;
		} else if (mode === 'pinch') {
			// Lifting one finger carries on as a pan rather than jumping.
			mode = camera.following ? 'idle' : 'pan';
			samples = [];
			sample(e);
		}
	};
	canvas.addEventListener('pointerup', end);
	canvas.addEventListener('pointercancel', end);

	canvas.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			onStart?.();
			const unit = e.deltaMode === 1 ? 16 : 1;
			const dx = e.deltaX * unit;
			const dy = e.deltaY * unit;
			// A mouse wheel clicks in whole notches. A trackpad glides.
			const notched = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.wheelDeltaY ?? 0) >= 120 && e.wheelDeltaY % 120 === 0);
			if (e.ctrlKey) {
				camera.zoomTarget = null;
				camera.zoomAt(camera.zoom * Math.exp(-dy * 0.011), e.clientX, e.clientY);
			} else if (notched) {
				camera.zoomTo((camera.zoomTarget ?? camera.zoom) * Math.exp(-dy * 0.0016), e.clientX, e.clientY);
			} else {
				camera.panBy(-dx, -dy);
			}
		},
		{ passive: false },
	);

	// Trackpad pinch in Safari.
	let gestureScale = 1;
	canvas.addEventListener('gesturestart', (e) => {
		e.preventDefault();
		gestureScale = 1;
		camera.zoomTarget = null;
	});
	canvas.addEventListener('gesturechange', (e) => {
		e.preventDefault();
		if (pointers.size) return;
		camera.zoomAt((camera.zoom * e.scale) / gestureScale, e.clientX, e.clientY);
		gestureScale = e.scale;
	});
	document.addEventListener('gesturestart', (e) => e.preventDefault());
	canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}
