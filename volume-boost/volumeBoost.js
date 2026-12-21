// NAME: Volume Boost
// AUTHOR: Pops
// VERSION: 1.1.0
// DESCRIPTION: Turns Spotify's volume bar up to 200% without crackling. Windows only, uses a small helper.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"volume-boost","name":"Volume Boost","version":"1.1.0","files":["volumeBoost.js"],"icon":"<path d=\"M8.2 1.6a.75.75 0 0 1 .4.67v11.46a.75.75 0 0 1-1.16.63L3.2 11.5H1.75A1.75 1.75 0 0 1 0 9.75v-3.5C0 5.28.78 4.5 1.75 4.5H3.2l4.24-2.86a.75.75 0 0 1 .76-.04zM7.1 3.66 3.85 5.87A.75.75 0 0 1 3.43 6H1.75a.25.25 0 0 0-.25.25v3.5c0 .14.11.25.25.25h1.68c.15 0 .3.05.42.13L7.1 12.34z\"/><path d=\"M12.25 4.5a.75.75 0 0 1 .75.75v2h2a.75.75 0 0 1 0 1.5h-2v2a.75.75 0 0 1-1.5 0v-2h-2a.75.75 0 0 1 0-1.5h2v-2a.75.75 0 0 1 .75-.75z\"/>"};
	const REPO = "LostMorality/spicetify-extensions";
	const NOTES = [
		`https://raw.githubusercontent.com/${REPO}/main/versions.json`,
		`https://cdn.jsdelivr.net/gh/${REPO}@main/versions.json`
	];
	const STORE = "lostmorality:updates";
	const MINUTE = 60000;
	const EVERY = 360 * MINUTE;
	const SOON = 30 * MINUTE;
	// How long a version is left alone when Spotify came back without it.
	const REST = 720 * MINUTE;

	const loaded = document.currentScript?.src ?? "";
	// A script from another site is always loaded fresh, so a reload is all it needs. One from
	// Spotify's own folder was put there by hand and has to be replaced by hand.
	const remote = /^https?:/.test(loaded) && new URL(loaded).origin !== location.origin;
	const files = remote ? ME.files.map((name) => new URL(name, loaded.split("?")[0]).href) : [];

	function makeHub() {
		const items = new Map();
		let nextCheck = 0;
		let busy = false;
		let open = null;

		const read = () => {
			try {
				const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}");
				return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
			} catch {
				return {};
			}
		};
		const remember = (list, what) => {
			try {
				const saved = read();
				for (const { id, version } of list) saved[id] = { version, what, at: Date.now() };
				localStorage.setItem(STORE, JSON.stringify(saved));
			} catch {}
		};
		const newer = (a, b) => {
			const [x, y] = [a, b].map((version) => version.split(".").map(Number));
			for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
			return false;
		};
		const get = async (url) => {
			const answer = await fetch(`${url}?time=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
			if (!answer.ok) throw new Error(`${answer.status}`);
			return answer.text();
		};
		async function getNotes() {
			for (const url of NOTES) {
				try {
					const notes = JSON.parse(await get(url));
					if (notes && typeof notes === "object") return notes;
				} catch {}
			}
			return null;
		}
		// The site that hands out the files can be hours behind. Until it has the new ones, a reload
		// would only bring the old version back.
		async function ready(item, version) {
			try {
				const texts = await Promise.all(item.files.map(get));
				return texts.every((text) => text.slice(0, 600).split(/\r?\n/).some((line) => line.endsWith(`VERSION: ${version}`)));
			} catch {
				return false;
			}
		}

		async function check() {
			if (busy || open || Date.now() < nextCheck || navigator.onLine === false) return;
			busy = true;
			nextCheck = Date.now() + SOON;
			try {
				const notes = await getNotes();
				if (!notes) return;
				const saved = read();
				let waiting = false;
				const found = [];
				for (const item of [...items.values()]) {
					const note = notes[item.id];
					if (typeof note?.version !== "string" || !/^\d+(\.\d+){1,2}$/.test(note.version)) continue;
					if (!newer(note.version, item.version)) continue;
					const before = saved[item.id];
					if (before?.version === note.version) {
						if (before.what === "dismissed") continue;
						const since = Date.now() - before.at;
						if (since >= 0 && since < REST) continue;
					}
					if (item.remote && !(await ready(item, note.version))) {
						waiting = true;
						continue;
					}
					const news = (Array.isArray(note.news) ? note.news : []).filter((line) => typeof line === "string" && line);
					found.push({ ...item, version: note.version, news: news.slice(0, 4).map((line) => line.slice(0, 120)) });
				}
				if (!waiting) nextCheck = Date.now() + EVERY;
				// Those a reload can update go first. The others get their turn at the next check.
				const byReload = found.filter((item) => item.remote);
				const list = byReload.length ? byReload : found;
				if (!list.length) return;
				if (byReload.length && byReload.length < found.length) nextCheck = Date.now() + SOON;
				await calm();
				// That can take long, and one of them may have been replaced by its new version meanwhile.
				const still = list.filter(({ id, version }) => newer(version, items.get(id).version));
				if (still.length) show(still);
			} catch {
			} finally {
				busy = false;
			}
		}

		// Never pops up over typing, another dialog, or while nobody can see it. After half an hour it
		// no longer waits for dialogs, in case one of them never goes away.
		async function calm() {
			const from = Date.now();
			const dialog = () =>
				[...document.querySelectorAll("dialog[open], [role=dialog], [aria-modal=true], generic-modal")].some(
					(box) => box.checkVisibility({ visibilityProperty: true })
				);
			const taken = () =>
				document.visibilityState !== "visible" ||
				document.fullscreenElement ||
				document.activeElement?.matches?.("input:not([type=range], [type=checkbox]), textarea, [contenteditable=true]") ||
				(Date.now() - from < SOON && dialog());
			while (taken()) await new Promise((done) => setTimeout(done, 3000));
		}

		const make = (tag, name, ...inside) => {
			const node = document.createElement(tag);
			if (name) node.className = name;
			node.append(...inside);
			return node;
		};
		const draw = (icon) => {
			const box = make("span", "lmu-icon");
			box.setAttribute("aria-hidden", "true");
			box.innerHTML = `<svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor">${icon}</svg>`;
			return box;
		};

		function show(list) {
			const byReload = list[0].remote;
			if (!document.getElementById("lmu-style")) {
				const style = make("style", "", CSS);
				style.id = "lmu-style";
				document.head.append(style);
			}
			const title = make("h2", "", list.length === 1 ? "Update available" : `${list.length} updates available`);
			title.id = "lmu-title";
			title.tabIndex = -1;
			title.autofocus = true;
			const rows = list.map(({ name, icon, version, news }) => {
				const text = make("div", "lmu-text", make("h3", "", name, make("span", "", version)));
				if (news.length) text.append(make("ul", "", ...news.map((line) => make("li", "", line))));
				return make("li", "lmu-row", draw(icon), text);
			});
			const dismiss = make("button", "lmu-button", "Dismiss");
			const update = make("button", "lmu-button lmu-main", "Update");
			dismiss.type = update.type = "button";
			const hint = byReload ? "Spotify reloads for a moment." : "Opens the download page.";
			const box = make(
				"dialog",
				"lmu-box",
				make("header", "", title),
				make("ul", "lmu-list", ...rows),
				make("footer", "", make("p", "", hint), dismiss, update)
			);
			box.setAttribute("role", "dialog"); // the feed looks for this and leaves the keys alone
			box.setAttribute("aria-labelledby", title.id);

			const close = () => {
				box.close();
				box.remove();
				open = null;
			};
			const no = () => {
				remember(list, "dismissed");
				close();
			};
			dismiss.addEventListener("click", no);
			box.addEventListener("cancel", (event) => {
				event.preventDefault();
				if (!update.disabled) no();
			});
			for (const kind of ["keydown", "keyup"]) box.addEventListener(kind, (event) => event.stopPropagation());
			update.addEventListener("click", () => {
				if (byReload) {
					remember(list, "tried");
					dismiss.disabled = update.disabled = true;
					update.textContent = "Updating";
					location.reload();
				} else {
					remember(list, "dismissed");
					window.open(`https://github.com/${REPO}#readme`, "_blank", "noopener");
					close();
				}
			});
			document.body.append(box);
			open = box;
			box.showModal();
		}

		setTimeout(check, 12000);
		setInterval(check, 5 * MINUTE);
		return { add: (item) => void items.set(item.id, item) };
	}

	const CSS = `
.lmu-box {
	box-sizing: border-box; width: min(440px, calc(100vw - 32px)); max-height: min(560px, calc(100vh - 32px)); margin: auto; padding: 0;
	border: 1px solid rgba(var(--spice-rgb-text, 255, 255, 255), .12); border-radius: 12px; overflow: hidden;
	background: linear-gradient(var(--spice-card, #282828), var(--spice-card, #282828)), #181818;
	color: var(--spice-text, #fff); font-size: .875rem; line-height: 1.45; box-shadow: 0 24px 64px rgba(0, 0, 0, .55);
}
.lmu-box[open] { display: flex; flex-direction: column; animation: lmu-in .2s ease-out; }
.lmu-box::backdrop { background: rgba(0, 0, 0, .6); animation: lmu-fade .2s ease-out; }
@keyframes lmu-in { from { opacity: 0; transform: translateY(12px); } }
@keyframes lmu-fade { from { opacity: 0; } }
.lmu-box :is(h2, h3, p, ul, li) { margin: 0; padding: 0; list-style: none; }
.lmu-box header { padding: 20px 24px 4px; }
.lmu-box h2 { color: inherit; font-size: 1.25rem; font-weight: 700; line-height: 1.3; outline: none; }
.lmu-box .lmu-list { padding: 0 24px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(var(--spice-rgb-text, 255, 255, 255), .3) transparent; }
.lmu-box .lmu-row { display: flex; gap: 14px; padding: 14px 0; }
.lmu-box .lmu-row + .lmu-row { border-top: 1px solid rgba(var(--spice-rgb-text, 255, 255, 255), .1); }
.lmu-icon {
	display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 8px;
	background: rgba(var(--spice-rgb-text, 255, 255, 255), .1); color: var(--spice-text, #fff);
}
.lmu-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.lmu-box h3 { display: flex; align-items: baseline; gap: 8px; color: inherit; font-size: .9375rem; font-weight: 700; }
.lmu-box h3 span { color: var(--spice-subtext, #b3b3b3); font-size: .75rem; font-weight: 400; font-variant-numeric: tabular-nums; }
.lmu-box .lmu-text ul { margin-top: 4px; color: var(--spice-subtext, #b3b3b3); }
.lmu-box .lmu-text li { position: relative; padding-left: 14px; }
.lmu-box .lmu-text li::before { content: ""; position: absolute; left: 2px; top: .6em; width: 4px; height: 4px; border-radius: 50%; background: currentColor; }
.lmu-box footer { display: flex; align-items: center; gap: 8px; padding: 14px 24px 20px; }
.lmu-box footer p { flex: 1; color: var(--spice-subtext, #b3b3b3); font-size: .75rem; }
.lmu-button {
	flex: none; min-height: 36px; padding: 0 18px; border: 0; border-radius: 18px; background: none; color: var(--spice-text, #fff);
	font: inherit; font-weight: 700; cursor: pointer; transition: background .15s, transform .1s;
}
.lmu-button:hover { background: rgba(var(--spice-rgb-text, 255, 255, 255), .1); }
.lmu-button.lmu-main { min-width: 96px; background: var(--spice-text, #fff); color: var(--spice-card, #181818); }
.lmu-button.lmu-main:hover { transform: scale(1.03); }
.lmu-button:disabled { opacity: .6; cursor: default; transform: none; }
.lmu-button:focus-visible { outline: 2px solid var(--spice-text, #fff); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .lmu-box, .lmu-box::backdrop, .lmu-button { animation: none !important; transition: none; } }`;

	try {
		const hub = (globalThis.__lostMoralityUpdates ??= makeHub());
		hub.add({ id: ME.id, name: ME.name, version: ME.version, icon: ME.icon, remote, files });
	} catch {}
})();
// Update notice: end

(async function volumeBoost() {
	"use strict";

	// A Spotify update can take the button's place away for a while. It gets a moment to show up,
	// and then the rest starts without it.
	const needed = () =>
		globalThis.Spicetify?.Platform?.PlaybackAPI?.getEvents &&
		Spicetify.Platform.PlaybackAPI.setVolume &&
		Spicetify.LocalStorage &&
		Spicetify.showNotification &&
		document.body;
	const started = performance.now();
	let warned = false;
	for (;;) {
		const waited = performance.now() - started;
		if (needed() && (Spicetify.Playbar?.Button || waited > 20000)) break;
		if (waited > 60000 && !warned) {
			warned = true;
			console.warn("[Volume Boost] Spicetify is missing something the boost needs");
			globalThis.Spicetify?.showNotification?.("Volume Boost doesn't work with this Spotify version yet", true);
		}
		await new Promise((resolve) => setTimeout(resolve, warned ? 2000 : 100));
	}

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__volumeBoost?.destroy();

	const PORTS = [47913, 47914, 47915]; // the helper takes the first free one
	const HELPER_VERSION = "1.0.1";
	const HELPER_URL =
		"https://github.com/LostMorality/spicetify-extensions/releases/latest/download/VolumeBoost.exe";
	const STORE = "volume-boost:settings";
	const LIMITS = [1.25, 1.5, 2];
	const KEY_STEP = 1 / 16; // the step Spotify's own volume keys use
	const ARROW_STEP = 0.05;
	const SNAP = 0.02; // how close to 100% a drag has to be to land on it
	const IS_WINDOWS = /Windows/i.test(navigator.userAgent);

	const playback = Spicetify.Platform.PlaybackAPI;
	const events = playback.getEvents();
	const cleanup = [];
	const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
	const percent = (value) => Math.round(value * 100);

	function el(tag, className, props = {}, ...children) {
		const node = document.createElement(tag);
		if (className) node.className = className;
		for (const [key, value] of Object.entries(props)) {
			if (key === "on") for (const [type, handler] of Object.entries(value)) node.addEventListener(type, handler);
			else if (key in node && key !== "role") node[key] = value;
			else node.setAttribute(key, value);
		}
		node.append(...children);
		return node;
	}

	function listen(target, type, handler, options) {
		target.addEventListener(type, handler, options);
		cleanup.push(() => target.removeEventListener(type, handler, options));
	}

	// Keeps one missing part of Spotify from taking everything else with it.
	function attempt(what, action) {
		try {
			return action();
		} catch (error) {
			console.warn(`[Volume Boost] ${what}:`, error);
			return null;
		}
	}

	/* ---------- settings ---------- */

	const settings = { enabled: true, replaceBar: true, max: 1.5, welcomed: false, setup: 0 };
	try {
		const saved = JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}");
		for (const key of ["enabled", "replaceBar", "welcomed"]) if (typeof saved[key] === "boolean") settings[key] = saved[key];
		if (LIMITS.includes(saved.max)) settings.max = saved.max;
		if (Number.isFinite(saved.setup)) settings.setup = saved.setup;
	} catch {
		// Unreadable settings fall back to the defaults.
	}

	const keepSettings = () => attempt("settings", () => Spicetify.LocalStorage.set(STORE, JSON.stringify(settings)));

	function saveSettings(change) {
		Object.assign(settings, change);
		keepSettings();
		if (!usable()) gain = 1;
		gain = Math.min(gain, limit());
		pushGain();
		render();
	}

	/* ---------- volume: up to 100% is Spotify's own, the rest is the helper's ---------- */

	const helper = { present: false, checked: false, port: PORTS[0], version: "", failures: 0, misses: 0, sent: 1, busy: false, again: false };
	let base = 1;
	let gain = 1;
	// The player itself also says "not here" while nothing has been played yet, so the device list goes first.
	const connect = Spicetify.Platform.ConnectAPI;
	const isHere = () => connect?.state?.activeDevice?.isLocal ?? playback._isLocal !== false;
	let local = isHere();
	let adjustable = playback._isVolumeAdjustable !== false;
	let destroyed = false;

	const usable = () => settings.enabled && helper.present && local && adjustable;
	const limit = () => (usable() ? settings.max : 1);
	const level = () => (base > 0 && gain > 1 ? gain : base);

	// Volume events arrive late, so each change of ours waits here until its event has come in.
	let pending = [];
	let confirmed = -1;
	let volumeTimer = 0;
	let volumeNext = null;

	function flushVolume() {
		volumeTimer = 0;
		if (volumeNext === null) return;
		const value = volumeNext;
		volumeNext = null;
		pending.push({ value, until: performance.now() + 1500 });
		playback.setVolume(value);
		volumeTimer = setTimeout(flushVolume, 40);
	}

	function sendVolume(value) {
		volumeNext = value;
		if (!volumeTimer) flushVolume();
	}

	function setLevel(value) {
		if (!Number.isFinite(value)) return;
		let next = Math.round(clamp(value, 0, limit()) * 1000) / 1000;
		if (Math.abs(next - 1) < 0.005) next = 1; // what reads as 100% is exactly 100%
		const nextBase = Math.min(1, next);
		gain = Math.max(1, next);
		if (nextBase !== base || volumeNext !== null) {
			base = nextBase;
			sendVolume(nextBase);
		}
		pushGain();
		render();
	}

	function onVolume(event) {
		const { volume } = event.data ?? {};
		adjustable = playback._isVolumeAdjustable !== false;
		local = isHere();
		if (typeof volume === "number" && volume >= 0) {
			const now = performance.now();
			const same = (value) => Math.abs(value - volume) < 0.004;
			pending = pending.filter((change) => change.until > now);
			const mine = pending.findIndex((change) => same(change.value));
			if (mine >= 0) {
				pending.splice(0, mine + 1);
				confirmed = volume;
			} else if (!pending.length || !same(confirmed)) {
				// Changed somewhere else. Muting keeps the boost, turning it down ends it.
				pending = [];
				volumeNext = null; // the newer change counts
				const before = level();
				const turnedOff = volume === 0 && base > 0 && now - mutePressed > 3000;
				base = volume;
				if (turnedOff || (volume > 0 && volume < 0.995)) gain = 1;
				if (volume === 0 && mutePressed !== Infinity) mutePressed = -Infinity; // one press, one mute
				if (Math.abs(level() - before) > 0.004) for (const bar of bars.values()) bar.flash();
			}
		}
		if (!usable()) gain = 1;
		pushGain();
		render();
	}

	// Muted from 100% the boost waits for the unmute. A volume that was turned down to 0 has ended it.
	// Spotify's "muted" event says the same for both and comes late, so the mute itself is noted.
	let mutePressed = Infinity; // can't tell, so the boost stays
	const muter = playback._muteHelper;

	function watchMute() {
		if (typeof muter?.mute !== "function") return;
		const original = muter.mute;
		const own = Object.hasOwn(muter, "mute");
		const mute = function (...args) {
			mutePressed = performance.now();
			// A change still waiting goes out first, or it would land on top of the mute.
			if (volumeNext !== null) {
				clearTimeout(volumeTimer);
				flushVolume();
			}
			return original.apply(this, args);
		};
		muter.mute = mute;
		mutePressed = -Infinity;
		cleanup.push(() => {
			if (muter.mute !== mute) return;
			if (own) muter.mute = original;
			else delete muter.mute;
		});
	}

	function onDevices() {
		if (local === isHere()) return;
		local = isHere();
		volumeNext = null; // meant for the device before
		if (!usable()) gain = 1;
		pushGain();
		render();
	}

	// Ctrl+Up and Ctrl+Down carry on past 100%.
	const ownRaise = Object.getOwnPropertyDescriptor(playback, "raiseVolume");
	const ownLower = Object.getOwnPropertyDescriptor(playback, "lowerVolume");
	const raise = playback.raiseVolume;
	const lower = playback.lowerVolume;

	function step(value) {
		setLevel(value);
		for (const bar of bars.values()) bar.flash();
	}

	async function raiseVolume(...args) {
		if (usable() && base >= 0.995) return step(level() + KEY_STEP);
		return raise.apply(playback, args);
	}

	async function lowerVolume(...args) {
		if (base > 0 && gain > 1) return step(Math.max(1, level() - KEY_STEP));
		return lower.apply(playback, args);
	}

	if (typeof raise === "function" && typeof lower === "function")
		attempt("volume keys", () => Object.assign(playback, { raiseVolume, lowerVolume }));
	cleanup.push(() => {
		for (const [name, patched, own] of [
			["raiseVolume", raiseVolume, ownRaise],
			["lowerVolume", lowerVolume, ownLower],
		]) {
			if (playback[name] !== patched) continue;
			if (own) Object.defineProperty(playback, name, own);
			else delete playback[name];
		}
	});

	/* ---------- helper ---------- */

	let pollTimer = 0;

	const reset = () => void fetch(address(helper.port, "/gain?value=1"), { method: "POST", keepalive: true }).catch(() => {});
	const address = (port, path) => `http://127.0.0.1:${port}/v1${path}`;

	async function ask(path, options, port = helper.port) {
		const response = await fetch(address(port, path), { cache: "no-store", signal: AbortSignal.timeout(1500), ...options });
		const status = await response.json();
		if (!response.ok || status?.app !== "volume-boost") throw new Error("unexpected answer");
		helper.port = port;
		return status;
	}

	const find = () =>
		helper.present && !helper.misses
			? ask("/status")
			: Promise.any(PORTS.map((port) => ask("/status", undefined, port)));

	function accept(status) {
		helper.present = true;
		helper.checked = true;
		helper.misses = 0;
		helper.version = String(status.version ?? "");
		helper.sent = Number(status.gain) || 1;
		checkSetup();
	}

	// The helper keeps trying by itself, so only a problem that lasts ends the boost.
	function checkBoost(status) {
		const failing = gain > 1 && !status.boosting && Number(status.error) !== 0;
		helper.failures = failing ? helper.failures + 1 : 0;
		if (helper.failures < 4) return;
		helper.failures = 0;
		gain = 1;
		const mixed = Number(status.error) === 0x800700aa;
		Spicetify.showNotification(
			mixed
				? "A program opened from Spotify is playing sound, which can't be boosted apart. The volume is back at 100%."
				: "Windows wouldn't let Volume Boost use this sound device, so the volume is back at 100%.",
			true
		);
	}

	function missed() {
		helper.checked = true;
		helper.misses++;
		// It restarts by itself within seconds after a crash, and one late answer means nothing.
		if (helper.present && helper.misses < (gain > 1 || helper.sent > 1 ? 6 : 3)) return;
		if (gain > 1) Spicetify.showNotification("The Volume Boost helper stopped, so the volume is back at 100%.", true);
		helper.present = false;
		helper.sent = 1;
		gain = 1;
	}

	function pushGain() {
		if (!helper.present) return;
		if (helper.busy) {
			helper.again = true;
			return;
		}
		if (Math.abs(helper.sent - gain) < 0.0005) return;
		helper.busy = true;
		ask(`/gain?value=${gain.toFixed(3)}`, { method: "POST" })
			.then(accept, () => {
				missed();
				helper.again = false;
			})
			.finally(() => {
				helper.busy = false;
				// This one may have reached the helper after the reset.
				if (destroyed) return reset();
				if (helper.again) {
					helper.again = false;
					pushGain();
				}
				schedule();
				render();
			});
	}

	async function poll() {
		clearTimeout(pollTimer);
		if (destroyed || !IS_WINDOWS) return;
		if (!helper.busy) {
			const first = !helper.checked;
			try {
				const status = await find();
				if (destroyed) return;
				accept(status);
				// If the page crashed the helper can still be boosting: carry on from there.
				if (first && gain === 1 && base >= 0.995 && usable()) gain = clamp(helper.sent, 1, limit());
				checkBoost(status);
				pushGain();
			} catch {
				if (destroyed) return;
				missed();
			}
			render();
		}
		schedule();
	}

	// Only checks back while there is something to wait for.
	function schedule() {
		clearTimeout(pollTimer);
		if (destroyed || !IS_WINDOWS) return;
		if (helper.misses && helper.present) pollTimer = setTimeout(poll, 1000);
		else if (panel || gain > 1 || settingUp()) pollTimer = setTimeout(poll, 2000);
		else if (!helper.present) pollTimer = setTimeout(poll, 30000);
	}

	const outdated = () => {
		const have = helper.version.split(".").map(Number);
		const need = HELPER_VERSION.split(".").map(Number);
		for (let i = 0; i < need.length; i++) if ((have[i] || 0) !== need[i]) return (have[i] || 0) < need[i];
		return false;
	};

	// Opens the download in the browser, then watches for the helper so the rest needs no more clicks here.
	const SETUP_TIME = 15 * 60000;
	// Kept in the settings, so reloading Spotify halfway doesn't forget it.
	const settingUp = () => settings.setup > Date.now() && settings.setup <= Date.now() + SETUP_TIME;

	function download() {
		settings.setup = Date.now() + SETUP_TIME;
		keepSettings();
		window.open(HELPER_URL, "_blank", "noopener");
		schedule();
		render();
	}

	function checkSetup() {
		const done = settingUp() && !outdated();
		if (settings.welcomed && !done) return;
		// Whoever has had the helper once is never seen as new again.
		settings.welcomed = true;
		if (done) settings.setup = 0;
		keepSettings();
		if (done) attempt("ready", () => Spicetify.showNotification("Volume Boost is ready. You can turn the volume past 100% now."));
	}

	// Right after installing: shows the menu and starts the download, once ever.
	function firstStart() {
		if (!IS_WINDOWS || !helper.checked || helper.present || settings.welcomed || destroyed) return;
		saveSettings({ welcomed: true });
		if (!panel) openPanel(false);
		// If Spotify didn't keep that, every start would download it again.
		if (/"welcomed":true/.test(Spicetify.LocalStorage.get(STORE) ?? "")) download();
	}

	/* ---------- volume bar ---------- */

	const BAR = '[data-testid="volume-bar"], .main-nowPlayingBar-volumeBar';
	const ORIGINAL = ".playback-progressbar:not(.vb-bar)";
	const MIN_BAR = 56;
	const BUTTON_WIDTH = 32;
	const bars = new Map();

	// A copy of Spotify's own bar laid exactly over it, so themes style it like the original.
	class BoostBar {
		constructor(container, original) {
			this.container = container;
			this.page = container.ownerDocument;
			this.wheelSum = 0;
			this.original = original;
			this.frame = original.parentElement;
			this.node = original.cloneNode(true);
			this.node.classList.add("vb-bar");
			this.node.querySelector("label")?.remove();
			for (const node of [this.node, ...this.node.querySelectorAll("*")]) {
				for (const { name } of [...node.attributes]) if (name !== "class" && name !== "style") node.removeAttribute(name);
			}
			this.track = this.node.querySelector(".progress-bar");
			this.track.tabIndex = 0;
			this.track.setAttribute("role", "slider");
			this.track.setAttribute("aria-label", "Volume");
			this.track.setAttribute("aria-valuemin", "0");
			this.track.style.setProperty("--hover-bar-transform", "0%");
			this.tick = el("div", "vb-tick");
			this.track.append(this.tick);
			this.buildTip();

			this.track.addEventListener("pointerdown", (event) => this.onDown(event));
			this.track.addEventListener("pointermove", (event) => this.onMove(event));
			for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
				this.track.addEventListener(type, () => this.onUp());
			this.track.addEventListener("pointerenter", () => this.showTip());
			this.track.addEventListener("pointerleave", () => this.dragging || this.hideTip(250));
			this.wheelListener = (event) => this.onWheel(event);
			container.addEventListener("wheel", this.wheelListener, { passive: false });
			this.track.addEventListener("keydown", (event) => this.onKey(event));
			this.node.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.hideTip(0);
				if (!panel && this.page === document) openPanel();
			});

			try {
				container.dataset.volumeBoost = "";
				this.frame.classList.add("vb-frame");
				original.after(this.node);
				this.room = new ResizeObserver(fitButton);
				this.room.observe(this.frame);
				this.render();
			} catch (error) {
				// Half a bar would leave Spotify's own hidden.
				this.destroy();
				throw error;
			}
		}

		attached() {
			return this.node.isConnected && this.original.isConnected && this.node.parentElement === this.original.parentElement;
		}

		buildTip() {
			this.input = el("input", "", {
				type: "text",
				inputMode: "numeric",
				maxLength: 3,
				"aria-label": "Volume in percent",
				on: {
					keydown: (event) => {
						event.stopPropagation();
						if (event.key === "Enter") this.input.blur();
						else if (event.key === "Escape") {
							this.input.value = percent(level());
							this.input.blur();
						} else if (event.key.length === 1 && !/\d/.test(event.key) && !event.ctrlKey) event.preventDefault();
					},
					change: () => {
						if (/^\d+$/.test(this.input.value)) setLevel(Number(this.input.value) / 100);
						this.input.value = percent(level());
					},
					blur: () => {
						this.renderTip();
						if (!this.tip.matches(":hover")) this.hideTip(600);
					},
					input: () => this.fitInput(),
				},
			});
			this.tip = el(
				"div",
				"vb-tip",
				{ on: { pointerenter: () => this.showTip(), pointerleave: () => this.hideTip(250) } },
				this.input,
				"%"
			);
		}

		fitInput() {
			this.input.style.width = `${Math.max(1, this.input.value.length)}ch`;
		}

		showTip(hideAfter) {
			this.muteOthers();
			clearTimeout(this.tipTimer);
			if (!this.tip.isConnected) this.page.body.append(this.tip);
			this.renderTip();
			if (hideAfter) this.hideTip(hideAfter);
		}

		hideTip(delay) {
			clearTimeout(this.tipTimer);
			this.tipTimer = setTimeout(() => {
				if (this.page.activeElement !== this.input) this.tip.remove();
			}, delay);
		}

		// Shows the level for a moment when it was changed by a key or another app.
		flash() {
			if (!this.track.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
			if (!this.dragging && !this.track.matches(":hover") && !this.tip.matches(":hover")) this.showTip(1000);
		}

		renderTip() {
			if (!this.tip.isConnected) return;
			if (this.page.activeElement !== this.input) this.input.value = percent(level());
			this.fitInput();
			const box = this.track.getBoundingClientRect();
			const width = this.tip.offsetWidth;
			this.tip.style.left = `${clamp(box.left + box.width / 2 - width / 2, 4, this.page.documentElement.clientWidth - width - 4)}px`;
			this.tip.style.top = `${Math.max(4, box.top - this.tip.offsetHeight - 8)}px`;
		}

		// Tooltips other extensions put on the covered bar would show a second, capped number.
		muteOthers() {
			for (const node of [this.original, ...this.original.querySelectorAll("*")]) {
				if (!node._tippy?.state.isEnabled) continue;
				node._tippy.disable();
				node._tippy.unmount?.(); // one caught fading out would stay on screen
			}
		}

		// Spotify can also stand its bar upright.
		placeOf(event) {
			const box = this.track.getBoundingClientRect();
			const place = box.height > box.width ? (box.bottom - event.clientY) / box.height : (event.clientX - box.left) / box.width;
			return clamp(place, 0, 1);
		}

		levelAt(event) {
			const value = this.placeOf(event) * limit();
			return limit() > 1 && Math.abs(value - 1) < limit() * SNAP ? 1 : value;
		}

		onDown(event) {
			if (event.button !== 0 || !event.isPrimary) return;
			event.preventDefault();
			this.dragging = true;
			this.track.setPointerCapture(event.pointerId);
			setLevel(this.levelAt(event));
			this.showTip();
		}

		onMove(event) {
			this.track.style.setProperty("--hover-bar-transform", `${this.placeOf(event) * 100}%`);
			if (this.dragging) setLevel(this.levelAt(event));
		}

		onUp() {
			if (!this.dragging) return;
			this.dragging = false;
			if (!this.track.matches(":hover")) this.hideTip(250);
		}

		// Same distance per notch as Spotify, whose own handler would otherwise move the volume again.
		onWheel(event) {
			event.preventDefault();
			event.stopPropagation();
			const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
			const turn = clamp(event.wheelDelta || -delta, -120, 120);
			// Touchpads send many tiny steps, too small to count one by one.
			this.wheelSum = this.wheelSum * turn < 0 ? turn : this.wheelSum + turn;
			if (Math.abs(this.wheelSum) < 12) return;
			const from = level();
			const to = from + clamp(this.wheelSum, -120, 120) / 1200;
			this.wheelSum = 0;
			setLevel((from < 1 && to > 1) || (from > 1 && to < 1) ? 1 : to);
			this.showTip(1200);
		}

		onKey(event) {
			const moves = {
				ArrowUp: level() + ARROW_STEP,
				ArrowRight: level() + ARROW_STEP,
				ArrowDown: level() - ARROW_STEP,
				ArrowLeft: level() - ARROW_STEP,
				Home: 0,
				End: limit(),
			};
			if (!(event.key in moves) || event.ctrlKey || event.altKey || event.metaKey) return;
			event.preventDefault();
			event.stopPropagation();
			setLevel(moves[event.key]);
			this.showTip(1000);
		}

		render() {
			const top = limit();
			this.track.style.setProperty("--progress-bar-transform", `${(level() / top) * 100}%`);
			this.track.setAttribute("aria-valuemax", percent(top));
			this.track.setAttribute("aria-valuenow", percent(level()));
			this.track.setAttribute("aria-valuetext", `${percent(level())}%`);
			this.tick.style.left = `${100 / top}%`;
			this.muteOthers();
			this.renderTip();
		}

		destroy() {
			clearTimeout(this.tipTimer);
			this.dragging = false;
			this.tip.remove();
			this.node.remove();
			this.room?.disconnect();
			this.frame.classList.remove("vb-frame");
			this.container.removeEventListener("wheel", this.wheelListener);
			delete this.container.dataset.volumeBoost;
			for (const node of [this.original, ...this.original.querySelectorAll("*")]) node._tippy?.enable();
		}
	}

	// A narrow window with many buttons leaves the bar no room. Ours gives way then, and a right click on the bar opens the menu.
	function fitButton() {
		if (panel) return;
		if (!button.element.isConnected) return;
		const bar = [...bars.values()].find((one) => one.container.parentElement === button.element.parentElement);
		const hidden = button.element.style.display === "none";
		const tight = Boolean(bar) && bar.frame.offsetWidth < (hidden ? MIN_BAR + BUTTON_WIDTH : MIN_BAR);
		if (tight !== hidden) button.element.style.display = tight ? "none" : "";
	}

	// Covers the bar only when it is built the way ours needs it. Otherwise Spotify's own stays,
	// and the menu has a slider that goes past 100%.
	const unfit = new WeakSet();

	function cover(container) {
		const original = container.querySelector(ORIGINAL);
		const track = original?.querySelector(".progress-bar");
		if (!track || unfit.has(original)) return;
		if (!getComputedStyle(track).getPropertyValue("--progress-bar-transform")) return;
		const bar = attempt("volume bar", () => new BoostBar(container, original));
		if (bar) bars.set(container, bar);
		else unfit.add(original);
	}

	function syncBars() {
		const wanted = settings.replaceBar && usable();
		for (const [container, bar] of bars) {
			if (wanted && container.isConnected && bar.page.defaultView && bar.attached()) continue;
			bar.destroy();
			bars.delete(container);
		}
		if (!wanted) return fitButton();
		const pages = [document, globalThis.documentPictureInPicture?.window?.document].filter(Boolean);
		for (const container of pages.flatMap((page) => [...page.querySelectorAll(BAR)])) {
			if (!bars.has(container)) cover(container);
		}
	}

	// Spotify rebuilds its player bar now and then, for example when going full screen.
	let syncTimer = 0;
	const syncSoon = () => {
		syncTimer ||= setTimeout(() => {
			syncTimer = 0;
			syncBars();
		}, 100);
	};
	const observer = new MutationObserver(syncSoon);
	cleanup.push(() => {
		observer.disconnect();
		clearTimeout(syncTimer);
	});

	/* ---------- panel ---------- */

	let panel = null;

	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8.2 1.6a.75.75 0 0 1 .4.67v11.46a.75.75 0 0 1-1.16.63L3.2 11.5H1.75A1.75 1.75 0 0 1 0 9.75v-3.5C0 5.28.78 4.5 1.75 4.5H3.2l4.24-2.86a.75.75 0 0 1 .76-.04zM7.1 3.66 3.85 5.87A.75.75 0 0 1 3.43 6H1.75a.25.25 0 0 0-.25.25v3.5c0 .14.11.25.25.25h1.68c.15 0 .3.05.42.13L7.1 12.34z"/><path d="M12.25 4.5a.75.75 0 0 1 .75.75v2h2a.75.75 0 0 1 0 1.5h-2v2a.75.75 0 0 1-1.5 0v-2h-2a.75.75 0 0 1 0-1.5h2v-2a.75.75 0 0 1 .75-.75z"/></svg>`;

	function toggle(label, hint, key) {
		const button = el("button", "vb-switch", {
			type: "button",
			role: "switch",
			title: hint,
			"aria-label": label,
			on: { click: () => saveSettings({ [key]: !settings[key] }) },
		});
		return {
			row: el("div", "vb-row", { title: hint }, el("span", "", {}, label), button),
			render: () => button.setAttribute("aria-checked", settings[key]),
		};
	}

	function openPanel(takeFocus = true) {
		const status = el("span", "vb-status");
		const enabled = toggle("Boost past 100%", "Turns the boost on or off.", "enabled");
		const replace = toggle("Boosted volume bar", "Makes Spotify's volume bar go past 100%.", "replaceBar");
		const choices = LIMITS.map((value) =>
			el(
				"button",
				"vb-choice",
				{ type: "button", role: "radio", on: { click: () => saveSettings({ max: value }) } },
				`${percent(value)}%`
			)
		);
		const maximum = el(
			"div",
			"vb-row",
			{ title: "How far the volume can go." },
			el("span", "", {}, "Maximum"),
			el("div", "vb-choices", { role: "radiogroup", "aria-label": "Maximum volume" }, ...choices)
		);
		const slider = el("input", "", {
			type: "range",
			min: 0,
			step: 1,
			"aria-label": "Volume",
			on: { input: () => setLevel(Number(slider.value) / 100) },
		});
		const sliderValue = el("output");
		const sliderRow = el("div", "vb-row vb-slider", {}, slider, sliderValue);
		const missingText = el("p");
		const getButton = el("button", "vb-get", {
			type: "button",
			on: { click: download },
		});
		const missing = el("div", "vb-missing", {}, missingText, getButton);
		const hint = el("p", "vb-hint", {}, "Loud songs are held just under the limit, so they get fuller instead of crackling.");

		const node = el(
			"div",
			"vb-panel",
			{ role: "dialog", "aria-label": "Volume Boost", tabIndex: -1 },
			el("header", "", {}, el("h2", "", {}, "Volume Boost"), status),
			missing,
			sliderRow,
			enabled.row,
			replace.row,
			maximum,
			hint
		);

		panel = {
			node,
			render() {
				const ready = helper.present && IS_WINDOWS;
				const old = ready && outdated();
				status.textContent = !IS_WINDOWS
					? "Windows only"
					: !helper.checked
						? "Checking"
						: !helper.present
							? settingUp()
								? "Setting up"
								: "Helper missing"
							: !local
								? "On another device"
								: !settings.enabled
									? "Off"
									: `${percent(level())}%`;
				status.classList.toggle("vb-on", ready && gain > 1 && base > 0);
				enabled.render();
				replace.render();
				for (const [i, choice] of choices.entries()) choice.setAttribute("aria-checked", LIMITS[i] === settings.max);
				missing.hidden = IS_WINDOWS && (!helper.checked || (ready && !old));
				getButton.hidden = !IS_WINDOWS;
				const waits = !ready && settingUp();
				missingText.textContent = !IS_WINDOWS
					? "Spotify can't go past 100% by itself, and the helper that does it only runs on Windows."
					: old
						? "There is a newer helper. Download it and open it once."
						: waits
							? "The helper is downloading in your browser. Open VolumeBoost.exe when it's there, and the rest happens by itself."
							: "Spotify can't go past 100% by itself. Download the small helper and open it once. It starts with Windows after that.";
				getButton.textContent = old ? "Update the helper" : waits ? "Download again" : "Get the helper";
				sliderRow.hidden = !usable() || [...bars.keys()].some((one) => one.ownerDocument === document);
				slider.max = percent(limit());
				slider.value = percent(level());
				slider.style.setProperty("--fill", `${(level() / limit()) * 100}%`);
				sliderValue.textContent = `${percent(level())}%`;
				for (const row of [enabled.row, replace.row, maximum, hint]) row.classList.toggle("vb-dim", !ready);
				place();
			},
		};

		function place() {
			const hidden = !button.element.checkVisibility();
			const box = ((hidden && document.querySelector(BAR)) || button.element).getBoundingClientRect();
			node.style.left = `${clamp(box.left + box.width / 2 - node.offsetWidth / 2, 8, innerWidth - node.offsetWidth - 8)}px`;
			node.style.bottom = `${clamp(innerHeight - box.top + 12, 8, Math.max(8, innerHeight - node.offsetHeight - 8))}px`;
		}

		document.body.append(node);
		button.element.setAttribute("aria-expanded", "true");
		panel.render();
		if (takeFocus) {
			panel.from = document.activeElement;
			node.focus({ focusVisible: false });
		}
		poll();
	}

	function closePanel() {
		if (!panel) return;
		const hadFocus = panel.node.contains(document.activeElement);
		const { from } = panel;
		panel.node.remove();
		panel = null;
		fitButton();
		button.element.setAttribute("aria-expanded", "false");
		if (!hadFocus) return void schedule();
		button.element.focus();
		if (document.activeElement !== button.element) from?.focus(); // no room for the button
		schedule();
	}

	listen(
		document,
		"pointerdown",
		(event) => {
			if (panel && !panel.node.contains(event.target) && !button.element.contains(event.target)) closePanel();
		},
		true
	);
	listen(
		document,
		"keydown",
		(event) => {
			if (!panel) return;
			if (event.key === "Escape") {
				event.stopPropagation();
				closePanel();
			} else if (panel.node.contains(event.target)) {
				// Keeps space and the arrows from also controlling playback.
				event.stopPropagation();
			}
		},
		true
	);
	// The only way in when Spotify has no place for the button.
	listen(document, "contextmenu", (event) => {
		if (panel || button.element.isConnected || !event.target.closest?.(BAR)) return;
		event.preventDefault();
		openPanel();
	});
	listen(window, "resize", () => render());
	listen(window, "focus", () => poll());
	// Without the extension nothing could turn the boost down again.
	const endBoost = () => {
		if (gain > 1 || helper.sent > 1 || helper.busy) reset();
	};
	cleanup.push(endBoost);
	listen(window, "pagehide", () => {
		endBoost();
	});

	/* ---------- start ---------- */

	// By the volume bar, or else at the top. Without either, a right click on the bar opens the menu.
	const makeButton = (place) =>
		attempt("button", () => new Spicetify[place].Button("Volume Boost", ICON, () => (panel ? closePanel() : openPanel()), false, false));
	const button = makeButton("Playbar") ?? makeButton("Topbar") ?? { element: el("button") };
	button.element.setAttribute("aria-label", "Volume Boost");
	button.element.setAttribute("aria-haspopup", "dialog");
	button.element.setAttribute("aria-expanded", "false");
	cleanup.push(() => {
		button.tippy?.destroy();
		if (button.deregister) button.deregister();
		else button.element.remove();
	});

	function render() {
		if (destroyed) return;
		syncBars();
		for (const bar of bars.values()) bar.render();
		const boosting = gain > 1 && base > 0;
		if (button.active !== boosting) button.active = boosting;
		panel?.render();
	}

	const style = el("style");
	style.textContent = `
.vb-frame { position: relative; }
[data-volume-boost] > button { position: relative; z-index: 2; }
[data-volume-boost] ${ORIGINAL} { visibility: hidden; pointer-events: none; }
.vb-bar.playback-progressbar { position: absolute; inset: 0; }
.vb-bar .progress-bar { outline: none; }
.vb-bar .progress-bar:focus-visible { border-radius: 2px; outline: 2px solid var(--spice-text); outline-offset: 4px; }
.vb-tick {
	position: absolute; top: 50%; width: 2px; height: 8px; margin-left: -1px; border-radius: 1px;
	background: var(--spice-text); opacity: .75; transform: translateY(-50%); pointer-events: none;
}
.vb-tip {
	position: fixed; z-index: 10001; display: flex; align-items: center; padding: 6px 9px; border-radius: 4px;
	background: var(--spice-card); color: var(--spice-text); font-size: .8125rem; line-height: 1.2;
	font-variant-numeric: tabular-nums; box-shadow: 0 8px 24px rgba(0, 0, 0, .5);
}
.vb-tip input {
	min-width: 1ch; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: right; outline: none;
}
.vb-tip input:focus { border-radius: 2px; box-shadow: 0 1px 0 var(--spice-text); }
.vb-panel {
	position: fixed; z-index: 10000; box-sizing: border-box; width: min(304px, calc(100vw - 16px)); padding: 16px;
	border-radius: 8px; background: var(--spice-card); color: var(--spice-text); font-size: .875rem; line-height: 1.4;
	box-shadow: 0 16px 24px rgba(0, 0, 0, .35), 0 6px 8px rgba(0, 0, 0, .25); user-select: none;
}
.vb-panel [hidden] { display: none !important; }
.vb-panel header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.vb-panel h2 { margin: 0; font-size: 1rem; font-weight: 700; }
.vb-panel p { margin: 0; color: var(--spice-subtext); font-size: .8125rem; }
.vb-status { color: var(--spice-subtext); font-size: .8125rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.vb-status.vb-on { color: var(--spice-button-active); font-weight: 700; }
.vb-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; }
.vb-dim { opacity: .45; }
.vb-panel .vb-hint { margin-top: 6px; }
.vb-panel button { border: 0; font: inherit; cursor: pointer; }
.vb-panel :focus-visible { outline: 2px solid var(--spice-text); outline-offset: 2px; }
.vb-switch {
	position: relative; flex: none; width: 40px; height: 22px; padding: 0; border-radius: 11px;
	background: rgba(var(--spice-rgb-text), .3); transition: background .15s;
}
.vb-switch::after {
	content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
	background: #fff; transition: transform .15s;
}
.vb-switch[aria-checked="true"] { background: var(--spice-button-active); }
.vb-switch[aria-checked="true"]::after { transform: translateX(18px); }
.vb-choices { display: flex; gap: 2px; padding: 2px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .1); }
.vb-choice { padding: 4px 10px; border-radius: 4px; background: none; color: var(--spice-subtext); font-size: .8125rem !important; }
.vb-choice:hover { color: var(--spice-text); }
.vb-choice[aria-checked="true"] { background: var(--spice-text); color: var(--spice-card); font-weight: 700; }
.vb-slider output { min-width: 4ch; text-align: right; font-variant-numeric: tabular-nums; }
.vb-slider input {
	flex: 1; min-width: 0; height: 4px; margin: 0; border-radius: 2px; appearance: none; cursor: pointer;
	background: linear-gradient(to right, var(--spice-text) var(--fill), rgba(var(--spice-rgb-text), .3) var(--fill));
}
.vb-slider input::-webkit-slider-thumb {
	appearance: none; width: 12px; height: 12px; border-radius: 50%; background: var(--spice-text);
	box-shadow: 0 2px 4px rgba(0, 0, 0, .5);
}
.vb-missing { margin-bottom: 8px; padding: 12px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .07); }
.vb-get {
	display: block; width: 100%; margin-top: 10px; padding: 8px 16px; border-radius: 20px;
	background: var(--spice-text); color: var(--spice-card); font-weight: 700 !important;
}
.vb-get:hover { transform: scale(1.02); }
@media (prefers-reduced-motion: reduce) { .vb-panel * { transition: none !important; } }
`;
	document.head.append(style);
	cleanup.push(() => style.remove());

	// Spotify's miniplayer is a window with a page and a volume bar of its own.
	const miniplayer = globalThis.documentPictureInPicture;
	let leaveMiniplayer = () => {};
	function onMiniplayer({ window: mini }) {
		const copy = mini.document.importNode(style, true);
		mini.document.head.append(copy);
		mini.addEventListener("pagehide", syncSoon);
		leaveMiniplayer = () => {
			copy.remove();
			mini.removeEventListener("pagehide", syncSoon);
		};
		observer.observe(mini.document.body, { childList: true, subtree: true });
		syncSoon();
	}
	miniplayer?.addEventListener("enter", onMiniplayer);
	cleanup.push(() => {
		miniplayer?.removeEventListener("enter", onMiniplayer);
		leaveMiniplayer();
	});
	if (miniplayer?.window) onMiniplayer(miniplayer);

	events.addListener("volume", onVolume);
	cleanup.push(() => events.removeListener("volume", onVolume));
	attempt("mute", watchMute);
	const devices = connect?.getEvents?.();
	devices?.addListener?.("update", onDevices);
	cleanup.push(() => devices?.removeListener?.("update", onDevices));

	function destroy() {
		if (destroyed) return;
		closePanel();
		destroyed = true;
		clearTimeout(pollTimer);
		clearTimeout(volumeTimer);
		for (const bar of bars.values()) bar.destroy();
		bars.clear();
		for (const undo of cleanup.splice(0).reverse()) undo();
		if (globalThis.__volumeBoost?.destroy === destroy) delete globalThis.__volumeBoost;
	}

	globalThis.__volumeBoost = { destroy, setLevel, level, settings, helper };

	const volume = await Promise.resolve()
		.then(() => playback.getVolume())
		.catch(() => null);
	if (destroyed) return;
	if (typeof volume === "number" && volume >= 0) base = volume;
	observer.observe(document.body, { childList: true, subtree: true });
	await poll();
	render();
	// Right after the PC starts, a helper that is there can need a moment.
	for (let i = 0; i < 10 && IS_WINDOWS && !helper.present && !settings.welcomed && !destroyed; i++) {
		await new Promise((resolve) => setTimeout(resolve, 500));
		await poll();
	}
	attempt("first start", firstStart);
})();
