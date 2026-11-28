/** A menu that grows out of the button that opened it. */

import { icon } from './icons.js';
import { Spring, reducedMotion } from './spring.js';

export class Menu {
	constructor(element, glass) {
		this.element = element;
		this.spring = new Spring(0, { response: 0.32, damping: 0.8 });
		this.anchor = null;
		glass.add(element, { radius: 22, frost: 0.5, presence: () => this.spring.value * 1.5 - 0.1 });

		element.addEventListener('keydown', (e) => this.onKey(e));
		element.addEventListener('click', (e) => {
			const item = e.target.closest('[role^="menuitem"]');
			if (item && item.getAttribute('aria-disabled') !== 'true') {
				const { action } = this.items[Number(item.dataset.index)];
				this.close();
				action?.();
			}
		});
		element.addEventListener('pointerover', (e) => {
			e.target.closest('[role^="menuitem"]')?.focus({ preventScroll: true });
		});
		document.addEventListener(
			'pointerdown',
			(e) => {
				if (!this.isOpen || element.contains(e.target)) return;
				if (this.anchor.contains(e.target)) return;
				this.close({ restoreFocus: false });
				// The tap that dismisses a menu does nothing else.
				e.stopPropagation();
				e.preventDefault();
			},
			true,
		);
		window.addEventListener('blur', () => this.close({ restoreFocus: false }));
		window.addEventListener('resize', () => this.close({ restoreFocus: false }));
	}

	get isOpen() {
		return this.anchor !== null;
	}

	toggle(anchor, items, options) {
		if (this.anchor === anchor) this.close();
		else this.open(anchor, items, options);
	}

	open(anchor, items, { above = false, align = 'end', compact = false } = {}) {
		if (this.anchor) this.anchor.setAttribute('aria-expanded', 'false');
		this.items = items;
		this.anchor = anchor;
		const { element } = this;
		element.classList.toggle('compact', compact);
		element.setAttribute('aria-label', anchor.getAttribute('aria-label') || '');
		element.innerHTML = items
			.map((item, i) => {
				if (item.separator) return '<hr role="separator">';
				const radio = item.checked !== undefined;
				const attrs = [
					`role="${radio ? 'menuitemradio' : 'menuitem'}"`,
					'tabindex="-1"',
					`data-index="${i}"`,
					radio ? `aria-checked="${item.checked}"` : '',
					item.disabled ? 'aria-disabled="true"' : '',
				].join(' ');
				const body = `${radio ? `<i class="check">${icon('check')}</i>` : `<i>${icon(item.icon)}</i>`}<span>${item.label}</span>${item.key ? `<kbd>${item.key}</kbd>` : ''}`;
				return item.href
					? `<a ${attrs} href="${item.href}" target="_blank" rel="noopener">${body}</a>`
					: `<button type="button" ${attrs}>${body}</button>`;
			})
			.join('');
		element.hidden = false;
		element.style.transform = 'none';

		const a = anchor.getBoundingClientRect();
		const w = element.offsetWidth;
		const h = element.offsetHeight;
		let left = align === 'end' ? a.right - w + 4 : a.left + a.width / 2 - w / 2;
		left = Math.max(10, Math.min(innerWidth - w - 10, left));
		const top = above ? a.top - h - 12 : a.bottom + 12;
		element.style.left = `${left}px`;
		element.style.top = `${top}px`;
		element.style.transformOrigin = `${a.left + a.width / 2 - left}px ${above ? h + 34 : -34}px`;

		anchor.setAttribute('aria-expanded', 'true');
		this.spring.set(1);
		if (reducedMotion()) this.spring.jump(1);
		// A list of choices opens on the current one. A list of commands opens on none.
		(element.querySelector('[aria-checked="true"]') ?? element).focus({ preventScroll: true });
	}

	close({ restoreFocus = true } = {}) {
		if (!this.anchor) return;
		this.anchor.setAttribute('aria-expanded', 'false');
		if (restoreFocus && this.element.contains(document.activeElement)) this.anchor.focus({ preventScroll: true });
		else document.activeElement?.blur?.();
		this.anchor = null;
		this.spring.set(0);
		if (reducedMotion()) this.spring.jump(0);
	}

	onKey(e) {
		const all = [...this.element.querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];
		const at = all.indexOf(document.activeElement);
		const go = (i) => all[(i + all.length) % all.length]?.focus();
		if (e.key === 'ArrowDown') go(at + 1);
		else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
		else if (e.key === 'Home') go(0);
		else if (e.key === 'End') go(all.length - 1);
		else if (e.key === 'Escape' || e.key === 'Tab') this.close();
		else if (e.key.length === 1 && /\S/.test(e.key)) {
			const match = all.find((el) => el.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()));
			match?.focus();
		} else return;
		if (e.key !== ' ' && e.key !== 'Enter') e.preventDefault();
		e.stopPropagation();
	}

	step(dt) {
		const p = this.spring.step(dt);
		const { element } = this;
		if (!this.anchor && p < 0.01) {
			element.hidden = true;
			return;
		}
		element.style.transform = `scale(${(0.3 + 0.7 * p).toFixed(4)})`;
		element.style.opacity = Math.max(0, Math.min(1, p * 1.6 - 0.35)).toFixed(3);
	}
}
