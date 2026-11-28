/**
 * Tells the renderer where the glass is. Each surface is an ordinary element
 * whose on-screen box is read every frame, so the glass follows any animation.
 */

export class Glass {
	constructor() {
		this.surfaces = [];
	}

	/**
	 * @param {HTMLElement} element
	 * @param {object} options
	 * @param {number} options.radius corner radius in CSS pixels
	 * @param {number} [options.frost] 0 is clear, 1 is thick
	 * @param {boolean} [options.above] sits over the scrim
	 * @param {() => number} [options.presence] how materialized it is, 0 to 1
	 */
	add(element, options) {
		this.surfaces.push({ element, frost: 0, above: false, presence: () => 1, ...options });
	}

	collect() {
		const list = [];
		for (const s of this.surfaces) {
			const presence = Math.max(0, Math.min(1, s.presence()));
			if (presence < 0.004) continue;
			const box = s.element.getBoundingClientRect();
			if (box.width < 1 || box.height < 1) continue;
			const grow = s.element.offsetWidth ? box.width / s.element.offsetWidth : 1;
			list.push({
				x: box.left,
				y: box.top,
				width: box.width,
				height: box.height,
				radius: s.radius * grow,
				frost: s.frost,
				presence,
				above: s.above,
			});
		}
		return list;
	}
}
