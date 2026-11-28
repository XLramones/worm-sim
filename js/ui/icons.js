/** Icons, drawn on a 24-point grid. `.f` marks filled shapes. */

const dots = (points, r) => points.map(([x, y]) => `<circle class="f" cx="${x}" cy="${y}" r="${r}"/>`).join('');
const around = (n, radius, start = 0) =>
	Array.from({ length: n }, (_, i) => {
		const a = start + (i / n) * Math.PI * 2;
		return [(12 + Math.cos(a) * radius).toFixed(2), (12 + Math.sin(a) * radius).toFixed(2)];
	});
const rays = around(8, 1).map((_, i) => {
	const a = (i / 8) * Math.PI * 2;
	const at = (r) => `${(12 + Math.cos(a) * r).toFixed(2)} ${(12 + Math.sin(a) * r).toFixed(2)}`;
	return `M${at(7.1)}L${at(9.3)}`;
});

const ICONS = {
	pause: '<rect class="f" x="6.6" y="5" width="3.9" height="14" rx="1.3"/><rect class="f" x="13.5" y="5" width="3.9" height="14" rx="1.3"/>',
	play: '<path class="f" d="M8 5.9c0-1.1 1.2-1.8 2.1-1.2l9 6.1c.9.6.9 1.8 0 2.4l-9 6.1c-.9.6-2.1-.1-2.1-1.2z"/>',
	brightfield: `<circle cx="12" cy="12" r="3.9"/><path d="${rays.join('')}"/>`,
	darkfield: '<circle cx="12" cy="12" r="8.2"/><path class="f" d="M12 6.3a5.7 5.7 0 0 1 0 11.4z"/>',
	fluorescence: `<circle class="f" cx="12" cy="12" r="2.7"/>${dots(around(8, 7.6, Math.PI / 8), 1.25)}`,
	follow: '<circle cx="12" cy="12" r="6.6"/><path d="M12 2.8v3.4M12 17.8v3.4M2.8 12h3.4M17.8 12h3.4"/><circle class="f dot" cx="12" cy="12" r="2.5"/>',
	neurons: '<path d="M8.3 9.1l7.4-2.3M8 11.6l3.9 4.6M16.9 8.7l-2.6 7.3"/><circle cx="6.1" cy="9.8" r="2.4"/><circle cx="17.9" cy="6.4" r="2.4"/><circle cx="13.4" cy="18" r="2.4"/>',
	more: dots([[5.6, 12], [12, 12], [18.4, 12]], 1.65),
	close: '<path d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"/>',
	search: '<circle cx="10.6" cy="10.6" r="6"/><path d="M15.2 15.2l4.6 4.6"/>',
	trash: '<path d="M5 7h14M9.4 7V5.4c0-.8.6-1.4 1.4-1.4h2.4c.8 0 1.4.6 1.4 1.4V7M7 7l.8 11.2c.1 1 .9 1.8 1.9 1.8h4.6c1 0 1.8-.8 1.9-1.8L17 7M10.4 10.6l.2 5.8M13.6 10.6l-.2 5.8"/>',
	again: '<path d="M5.4 9.6A7.4 7.4 0 1 1 4.7 13M5 5.2v4.6h4.6"/>',
	camera: '<path d="M4 9.2c0-1.1.9-2 2-2h1.6l1.2-1.9c.3-.4.7-.7 1.2-.7h4c.5 0 .9.3 1.2.7l1.2 1.9H18c1.1 0 2 .9 2 2v7.6c0 1.1-.9 2-2 2H6c-1.1 0-2-.9-2-2z"/><circle cx="12" cy="12.8" r="3.2"/>',
	keyboard: '<rect x="2.8" y="6" width="18.4" height="12" rx="2.6"/><path d="M6.4 9.6h.01M9.6 9.6h.01M12.8 9.6h.01M16 9.6h.01M6.4 12.4h.01M9.6 12.4h.01M12.8 12.4h.01M17.6 12.4h.01M8.6 15.2h6.8"/>',
	info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5"/><circle class="f" cx="12" cy="8" r="1.1"/>',
	out: '<path d="M7.4 16.6l9-9M9 7.2h7.6v7.6"/>',
	pencil: '<path d="M4.8 19.2l.9-4L15.8 5.1a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8.8 18.3z"/><path d="M13.9 7l3.1 3.1"/>',
	heal: '<rect x="2.6" y="8" width="18.8" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M10.6 12h.01M13.4 12h.01M12 10.6h.01M12 13.4h.01"/>',
	drop: '<path d="M12 3.6c3 3.5 5.6 6.6 5.6 10.1a5.6 5.6 0 1 1-11.2 0C6.4 10.2 9 7.1 12 3.6z"/><path d="M9.2 14.2c.2 1.5 1.1 2.4 2.5 2.7"/>',
	touch: '<circle class="f" cx="12" cy="12" r="2.6"/><path d="M8.1 15.9a5.5 5.5 0 1 1 7.8 0M5.4 18.6a9.3 9.3 0 1 1 13.2 0"/>',
	bolt: '<path class="f" d="M13.4 3.2L5.6 13c-.3.4 0 1 .5 1h4.5l-1.4 6.4c-.1.6.6 1 1 .5l7.8-9.8c.3-.4 0-1-.5-1H13l1.4-6.4c.1-.6-.6-1-1-.5z"/>',
	silence: '<circle cx="12" cy="12" r="8"/><path d="M6.4 6.4l11.2 11.2"/>',
	check: '<path d="M5.4 12.8l4.4 4.4 8.8-10.4"/>',
};

export function icon(name) {
	return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

/** Fill every element marked with data-icon. */
export function placeIcons(root = document) {
	for (const el of root.querySelectorAll('[data-icon]')) {
		if (!el.querySelector('svg')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
	}
}
