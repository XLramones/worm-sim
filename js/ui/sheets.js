/** Modal sheets: the welcome, how it works, and keyboard shortcuts. */

import { icon, placeIcons } from './icons.js';
import { Spring, reducedMotion } from './spring.js';

const touch = matchMedia('(pointer: coarse)');
const Tap = () => (touch.matches ? 'Tap' : 'Click');

const closeButton = '<button class="round x" type="button" data-close data-icon="close" aria-label="Close"></button>';

const SHEETS = {
	welcome: () => `
		<div class="scroll">
			<img class="art" src="./icons/icon-192.png" alt="" width="76" height="76">
			<h2 id="sheetTitle">Welcome to Elegans</h2>
			<p class="lead">Meet C. elegans, the first animal whose nervous system was mapped in full. Here, that map is running.</p>
			<ul class="features">
				<li><i>${icon('drop')}</i><b>Feed it</b><span>${Tap()} anywhere in the dish. It will follow the scent.</span></li>
				<li><i>${icon('touch')}</i><b>Touch it</b><span>${Tap()} the nose, the body or the tail. Each sets off a different reflex.</span></li>
				<li><i>${icon('fluorescence')}</i><b>Watch it think</b><span>Switch to Fluorescence to see its neurons fire as it moves.</span></li>
			</ul>
		</div>
		<div class="foot"><button class="primary" type="button" data-close autofocus>Continue</button></div>`,

	about: () => `
		${closeButton}
		<div class="scroll prose" tabindex="0" autofocus>
			<h2 id="sheetTitle">How It Works</h2>
			<p class="lead">C. elegans is a worm one millimeter long with 302 neurons. In 1986 it became the first animal to have every connection between them mapped.</p>

			<h3>What comes from the map</h3>
			<p>Elegans runs 300 of those neurons and 3,689 connections, sixty times a second. Two cells, called CAN, have no mapped synapses and are left out.</p>
			<p>What the worm senses stimulates the neurons known to sense it. From there the wiring takes over. When the neurons that command backward movement outweigh those for forward, the worm backs up. Silence them, and it can’t.</p>

			<h3>What is modeled</h3>
			<p>The map says which neurons connect, but rarely how strongly, or whether a connection excites or inhibits. Elegans adds the signs that are well established: for the touch circuit, the command neurons and the inhibitory motor neurons.</p>
			<p>The rhythm of crawling, steering toward food, and the push of the body against the agar come from studies of real worms. They act through the worm’s own motor neurons, so a silenced neuron still shows. Neuron positions are approximate.</p>

			<h3>Thanks</h3>
			<p>Timothy Busbice, Gabriel Garrett, Geoffrey Churchill and everyone behind the <a href="https://github.com/Connectome/GoPiGo" target="_blank" rel="noopener">GoPiGo Connectome</a>. <a href="https://github.com/zrispo" target="_blank" rel="noopener">Zach Rispoli</a>, who brought it to JavaScript. <a href="http://jsfiddle.net/user/ARTsinn/fiddles/" target="_blank" rel="noopener">ARTsinn</a>, for the worm that inspired this one. For the full story of any neuron, see <a href="https://www.wormatlas.org" target="_blank" rel="noopener">WormAtlas</a>.</p>
			<p>Available under the MIT License.</p>
		</div>`,

	keys: () => `
		${closeButton}
		<div class="scroll prose" tabindex="0" autofocus>
			<h2 id="sheetTitle">Keyboard Shortcuts</h2>
			<dl class="shortcuts">
				${[
					['Pause or play', ['Space']],
					['Slower, faster', ['[', ']']],
					['Drop food ahead of the worm', ['F']],
					['Touch the nose', ['T']],
					['Change illumination', ['L']],
					['Change magnification', ['1', '2', '3']],
					['Zoom', ['−', '+']],
					['Move the view', ['←', '↑', '↓', '→']],
					['Follow the worm', ['C']],
					['Nervous System', ['N']],
					['Search neurons', ['/']],
					['Save image', ['S']],
					['Clear food', ['⌫']],
				]
					.map(([what, keys]) => `<dt>${what}</dt><dd>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dd>`)
					.join('')}
			</dl>
		</div>`,
};

export class Sheets {
	constructor(dialog, glass) {
		this.dialog = dialog;
		this.spring = new Spring(0, { response: 0.46, damping: 0.88 });
		this.onClose = null;
		this.closing = false;
		glass.add(dialog, { radius: 34, frost: 0.92, above: true, presence: () => this.spring.value * 1.2 });

		dialog.addEventListener('cancel', (e) => {
			e.preventDefault();
			this.close();
		});
		dialog.addEventListener('click', (e) => {
			if (e.target.closest('[data-close]')) this.close();
			else if (e.target === dialog && this.outside(e)) this.close();
		});
	}

	get isOpen() {
		return this.dialog.open && !this.closing;
	}

	outside(e) {
		const b = this.dialog.getBoundingClientRect();
		return e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom;
	}

	open(name, onClose = null) {
		const { dialog } = this;
		dialog.className = `sheet ${name}`;
		dialog.innerHTML = SHEETS[name]();
		placeIcons(dialog);
		this.onClose = onClose;
		this.closing = false;
		if (!dialog.open) dialog.showModal();
		dialog.querySelector('.scroll').scrollTop = 0;
		this.spring.set(1);
		if (reducedMotion()) this.spring.jump(1);
		this.step(0);
	}

	close() {
		if (this.closing || !this.dialog.open) return;
		this.closing = true;
		this.spring.set(0);
		if (reducedMotion()) this.spring.jump(0);
		const { onClose } = this;
		this.onClose = null;
		onClose?.();
	}

	step(dt) {
		const { dialog, spring } = this;
		if (!dialog.open) return 0;
		const p = spring.step(dt);
		if (this.closing && p < 0.01) {
			dialog.close();
			this.closing = false;
			return 0;
		}
		dialog.style.transform = reducedMotion() ? 'none' : `translateY(${((1 - p) * 28).toFixed(2)}px) scale(${(0.94 + 0.06 * p).toFixed(4)})`;
		dialog.style.opacity = Math.max(0, Math.min(1, p * 1.5 - 0.3)).toFixed(3);
		return Math.max(0, Math.min(1, p));
	}
}

export { Tap };
