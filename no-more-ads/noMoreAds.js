// NAME: No More Ads
// AUTHOR: Pops
// VERSION: 1.0.0
// DESCRIPTION: Stops the ads between songs, and the banners and ad cards inside Spotify.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"no-more-ads","name":"No More Ads","version":"1.0.0","files":["noMoreAds.js"],"icon":"<path d=\"M8.75 2.25a.75.75 0 0 0-1.1-.66L3.56 3.75H1.75C.78 3.75 0 4.53 0 5.5v3c0 .97.78 1.75 1.75 1.75h.38l.78 3.42c.08.34.38.58.73.58h1.61a.75.75 0 0 0 .73-.92l-.6-2.62 2.27 1.2a.75.75 0 0 0 1.1-.66v-9zM1.5 5.5c0-.14.11-.25.25-.25h2c.12 0 .24-.03.35-.09L7.25 3.5v7L4.1 8.84a.75.75 0 0 0-.35-.09h-2a.25.25 0 0 1-.25-.25v-3zM3.67 10.25h.17l.47 2.5h-.07l-.57-2.5z\"/><path d=\"M10.72 4.72a.75.75 0 0 1 1.06 0L13.25 6.19l1.47-1.47a.75.75 0 1 1 1.06 1.06L14.31 7.25l1.47 1.47a.75.75 0 1 1-1.06 1.06l-1.47-1.47-1.47 1.47a.75.75 0 1 1-1.06-1.06l1.47-1.47-1.47-1.47a.75.75 0 0 1 0-1.06z\"/>"};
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

(async function noMoreAds() {
	"use strict";

	// The guard for ads that slip through can start with very little. Everything else looks for
	// what it needs later on, so one missing part of Spotify costs one part of the blocking.
	while (!(globalThis.Spicetify?.Platform && Spicetify.Player && Spicetify.LocalStorage && document.body && document.head))
		await new Promise((resolve) => setTimeout(resolve, 50));

	// Reloading the script replaces the running copy instead of adding a second one.
	// Looked at again after waiting: another copy can have started in the meantime.
	for (let i = 0; i < 5 && globalThis.__noMoreAds; i++) await globalThis.__noMoreAds.destroy();

	const STORE = "no-more-ads:settings";
	const VOLUME_STORE = "no-more-ads:volume";
	const NOWHERE = "http://localhost/no-more-ads";
	const PLAYLIST_ADS = /\/leavebehinds\/(?:mock\/)?ads(?:[?#]|$)/;
	// Podcast hosts read their own ads, and shows break when their slots go missing.
	const PODCAST = /podcast|episode|show/i;
	const KNOWN_SLOTS = [
		"stream", "preroll", "hpto", "leaderboard", "marquee", "sponsored-playlist",
		"embedded-npv", "embedded-playlist", "embedded-playlist-leavebehind",
	];
	const EVENT_READY = 0;
	const EVENT_GONE = 2;

	const { Platform } = Spicetify;
	const cleanup = [];
	let destroyed = false;
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

	/* ---------- settings ---------- */

	const settings = { enabled: true, offers: true, mute: true, flags: [] };
	try {
		const saved = JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}");
		for (const key of ["enabled", "offers", "mute"]) if (typeof saved[key] === "boolean") settings[key] = saved[key];
		if (Array.isArray(saved.flags)) settings.flags = saved.flags.filter((name) => typeof name === "string");
	} catch {
		// Unreadable settings fall back to the defaults.
	}

	function keepSettings() {
		try {
			Spicetify.LocalStorage.set(STORE, JSON.stringify(settings));
		} catch (error) {
			console.warn("[No More Ads] settings:", error);
		}
	}

	/* ---------- how every part is doing ---------- */

	const PARTS = {
		switch: "Ad switch",
		scheduler: "Ad schedule",
		slots: "Ad slots",
		managers: "Ad players",
		cards: "Banners and cards",
	};
	// Each part is "on", "off", "waiting" or "failed". The switch can also be "ignored": Spotify 1.3.14
	// answers that it's fine and changes nothing. The schedule and the slots don't need it.
	// Slots are "watched" when Spotify keeps them open: an ad that lands in one is cleared.
	const parts = Object.fromEntries(Object.keys(PARTS).map((name) => [name, "waiting"]));
	const problems = new Map();
	// A part that hasn't shown up half a minute after the start isn't coming.
	let startedUp = false;
	const counts = { stopped: 0, caught: 0 };

	async function run(part, action) {
		try {
			const result = await action();
			if (part in parts) parts[part] = typeof result === "string" ? result : result === false ? "waiting" : "on";
			problems.delete(part);
			return true;
		} catch (error) {
			if (part in parts) parts[part] = "failed";
			const text = String(error?.message ?? error).slice(0, 160);
			if (problems.get(part) !== text) console.warn(`[No More Ads] ${part}:`, error);
			problems.set(part, text);
			return false;
		}
	}

	const accepted = (response) => {
		if (response?.status) throw new Error(`Spotify answered ${response.status}`);
		return response;
	};

	/* ---------- Spotify's own ad parts ---------- */

	const active = () => settings.enabled && !destroyed;

	function findManagers() {
		try {
			return Platform.AdManagers ?? Platform.getAdManagers?.() ?? null;
		} catch {
			return null;
		}
	}

	const productState = () =>
		[
			Platform.ProductStateAPI?.productStateApi,
			Platform.UserAPI?._product_state_service,
			Platform.UserAPI?._product_state,
			Platform.ProductStateAPI,
		].find((one) => typeof one?.putOverridesValues === "function");

	const isConnector = (one) => typeof one?.clearSlot === "function" && typeof one.subscribeToSlot === "function";

	// Its usual places first. If Spotify moves it, a short look through the ad parts finds it again.
	function findConnector(managers) {
		if (!managers) return null;
		const usual = [managers.inStreamApi, managers.audio?.inStreamApi, managers.vto?.manager?.inStreamApi];
		for (const one of usual) if (isConnector(one?.adsCoreConnector)) return one.adsCoreConnector;
		const seen = new Set();
		let level = [managers];
		for (let depth = 0; depth < 5 && level.length; depth++) {
			const next = [];
			for (const one of level) {
				if (isConnector(one)) return one;
				for (const key of Object.keys(one)) {
					let value;
					try {
						value = one[key];
					} catch {
						continue;
					}
					if (!value || typeof value !== "object" || value instanceof Node || value === window || seen.has(value)) continue;
					seen.add(value);
					next.push(value);
				}
			}
			if (seen.size > 2000) break;
			level = next;
		}
		return null;
	}

	// The slot settings aren't part of Platform. Only the pieces of Spotify that hold them are opened,
	// because opening all of them would run code that has nothing to do with ads.
	const SERVICES = {
		settings: /^spotify\.ads\.esperanto\.(?:settings\.)?proto\.Settings$/,
		slots: /^spotify\.ads\.esperanto\.(?:slots\.)?proto\.Slots$/,
	};
	let services = null;
	let servicesFor = null;
	let scans = 0;
	let nextScan = 0;

	function findServices(transport) {
		if (typeof transport?.callSingle !== "function") return {};
		if (services && servicesFor === transport && ((services.settings && services.slots) || scans >= 5 || Date.now() < nextScan)) return services;
		if (servicesFor !== transport) scans = 0;
		servicesFor = transport;
		services = null;
		const queue = Object.keys(window)
			.filter((key) => /^(?:rspack|webpack)Chunk/.test(key))
			.map((key) => window[key])
			.find((value) => Array.isArray(value));
		if (!queue) return {};
		let load = null;
		const ask = [[Symbol("no-more-ads")], {}, (value) => (load = value)];
		queue.push(ask);
		if (queue.at(-1) === ask) queue.pop();
		if (!load?.m) return {};
		const found = {};
		for (const [id, code] of Object.entries(load.m)) {
			if (!String(code).includes("spotify.ads.esperanto")) continue;
			let exported;
			try {
				exported = Object.values(load(id) ?? {});
			} catch {
				continue;
			}
			for (const Service of exported) {
				if (typeof Service !== "function" || typeof Service.SERVICE_ID !== "string") continue;
				for (const [name, pattern] of Object.entries(SERVICES))
					if (!found[name] && pattern.test(Service.SERVICE_ID)) found[name] = new Service(transport);
			}
		}
		// Both can load later than this. Looking is slow, so only a few times.
		services = found;
		scans++;
		nextScan = Date.now() + 5000;
		return found;
	}

	/* ---------- the ad switch: Spotify's own value for "this account gets ads" ---------- */

	let switchWatch = null;
	let switchWatched = null;
	let switchSetAt = 0;

	async function readAds(product) {
		const answer = await product.getValues({});
		return (answer?.pairs ?? answer)?.ads;
	}

	async function setSwitch() {
		const product = productState();
		if (!product) return false;
		// Only this one value. The rest of the account stays what it is.
		switchSetAt = performance.now();
		await product.putOverridesValues({ pairs: { ads: "0" } });
		if (typeof product.getValues === "function") {
			const value = await readAds(product);
			if (value !== undefined && value !== "0") return "ignored";
		}
		if (!active()) return false;
		if (switchWatched !== product && typeof product.subValues === "function") {
			switchWatch?.cancel?.();
			switchWatched = null;
			// Spotify sends the account's values again now and then, and that undoes the change.
			switchWatch = product.subValues({}, (message) => {
				const value = (message?.pairs ?? message)?.ads;
				if (value === undefined || value === "0" || !active() || parts.switch === "ignored") return;
				const wait = Math.max(0, 1000 - (performance.now() - switchSetAt));
				clearTimeout(switchTimer);
				switchTimer = setTimeout(refresh, wait);
			});
			switchWatched = product;
		}
		return true;
	}
	let switchTimer = 0;

	// Spotify's pages ask for the same value to start their ad players again. They get the answer "no ads".
	let answering = null;

	function answerPages(connector) {
		const own = connector?.subscribeToProductState;
		if (typeof own !== "function" || answering?.connector === connector) return;
		answering?.stop();
		const had = Object.hasOwn(connector, "subscribeToProductState");
		const answer = function (key, callback, ...rest) {
			if (key !== "ads" || typeof callback !== "function") return own.call(this, key, callback, ...rest);
			const pass = (message, ...more) => callback(active() && message?.ads !== undefined ? { ...message, ads: "0" } : message, ...more);
			return own.call(this, key, pass, ...rest);
		};
		connector.subscribeToProductState = answer;
		answering = {
			connector,
			stop() {
				answering = null;
				if (connector.subscribeToProductState !== answer) return;
				if (had) connector.subscribeToProductState = own;
				else delete connector.subscribeToProductState;
			},
		};
	}

	/* ---------- the schedule: the part that decides when the next ad is due ---------- */

	let scheduleStopped = false; // by this copy, so only then it gets started again
	let stateWatch = null;
	let stateWatched = null;
	const scheduleValue = (message) => message?.state?.ad_enabled?.value;

	async function stopSchedule(connector) {
		if (typeof connector?.putState !== "function") return false;
		const before = typeof connector.getAdState === "function" ? scheduleValue(await connector.getAdState()) : undefined;
		if (!active()) return false;
		if (before !== "false") {
			scheduleStopped = true; // Said first, so turning off in the meantime starts it again.
			accepted(await connector.putState("ad_enabled", "false"));
		}
		if (before !== undefined && scheduleValue(await connector.getAdState()) !== "false")
			throw new Error("Spotify kept its ad schedule");
		if (!active()) return false;
		if (stateWatched !== connector && typeof connector.subscribeToState === "function") {
			stateWatch?.cancel?.();
			stateWatched = null;
			stateWatch = connector.subscribeToState((message) => {
				if (scheduleValue(message) === "true" && active()) refreshSoon();
			});
			stateWatched = connector;
		}
		return true;
	}

	/* ---------- slots: where Spotify puts an ad before it plays or shows it ---------- */

	const watched = new Map();
	const before = new Map();
	const closed = new Set();
	const keptOpen = new Set(); // closed by us, still open for Spotify
	const seenAds = new Set();
	const clearing = new Map();
	let watchedFrom = null;

	const isMine = (slot) => typeof slot === "string" && slot !== "" && !PODCAST.test(slot);

	function watchSlot(connector, slot) {
		if (watched.has(slot)) return;
		watched.set(slot, null);
		try {
			const watch = connector.subscribeToSlot(slot, (message) => {
				const event = message?.adSlotEvent ?? message;
				if (!active() || !event || event.eventType === EVENT_GONE) return;
				closed.delete(slot);
				clearSoon(connector, slot, event.ad?.adId, event.eventType === EVENT_READY);
			});
			watched.set(slot, watch);
		} catch (error) {
			watched.delete(slot);
			throw error;
		}
	}

	function countStopped(ads) {
		for (const [ad, waiting] of ads) {
			if (!ad || !waiting || seenAds.has(ad)) continue;
			seenAds.add(ad);
			if (seenAds.size > 200) seenAds.delete(seenAds.values().next().value);
			counts.stopped++;
		}
		render();
	}

	// Clearing a slot can bring in the next ad, so a slot gets a short rest between two rounds.
	// What arrives in the meantime gets a round of its own.
	function clearSoon(connector, slot, ad, waiting) {
		const round = clearing.get(slot);
		if (!round) {
			const task = clearRounds(connector, slot, new Map([[ad, waiting]])).finally(() => clearTasks.delete(task));
			clearTasks.add(task);
			return;
		}
		if (!round.cleared && round.ads.has(ad)) {
			if (waiting) round.ads.set(ad, true);
			return;
		}
		round.next ??= new Map();
		round.next.set(ad, waiting || round.next.get(ad) === true);
	}

	const clearTasks = new Set();
	const MOST_UNKNOWN = 5; // rounds in a row for ads without an id, in case clearing itself sends such a message

	async function clearRounds(connector, slot, ads) {
		let unknown = 0;
		while (ads && active()) {
			unknown = [...ads.keys()].some(Boolean) ? 0 : unknown + 1;
			if (unknown > MOST_UNKNOWN) break;
			const round = { ads, cleared: false, next: null };
			clearing.set(slot, round);
			if (await run("clear", () => connector.clearSlot(slot))) countStopped(ads);
			round.cleared = true;
			await sleep(250);
			if (clearing.get(slot) !== round) return; // Spotify swapped its ad service, and the slot has a new round.
			ads = round.next;
		}
		clearing.delete(slot);
		if (active()) await run("close", () => closeSlot(connector, slot));
	}

	const settingsOf = async (service, slot) => {
		const answer = await service.getSlotSettings({ slotId: slot });
		return (answer?.slotSettings ?? []).find((one) => (one.id ?? one.slotId) === slot);
	};
	const isZero = (value) => value === undefined || String(value) === "0";
	// Newer versions count in BigInt, older ones in text.
	const like = (value, sample) => (typeof sample === "string" ? String(value) : BigInt(value));

	// Turned off half way: whatever comes after that would undo the undoing.
	async function closeSlot(connector, slot) {
		const service = findServices(productState()?.transport).settings;
		if (!service) {
			if (typeof connector.updateAdServerEndpoint === "function" && !closed.has(slot)) {
				accepted(await connector.updateAdServerEndpoint([slot], NOWHERE));
				if (active()) closed.add(slot);
			}
			return closed.has(slot);
		}
		const now = await settingsOf(service, slot);
		if (!now || !active()) return false; // Spotify makes some slots only when their page opens.
		const shut = now.enabled === false || keptOpen.has(slot);
		if (closed.has(slot) && shut && isZero(now.streamTimeInterval) && isZero(now.displayTimeInterval)) return true;
		// Not changed by this any more: Spotify swapped its ad service or has new values, and those count now.
		const old = before.get(slot);
		const theirs = !old || ((old.enabled === false || now.enabled !== false) && ["streamTimeInterval", "displayTimeInterval"].every((name) => isZero(old[name]) || !isZero(now[name])));
		if (theirs) before.set(slot, { ...now });
		accepted(await service.updateAdServerEndpoint?.({ slotIds: [slot], url: NOWHERE }));
		if (!active()) return false;
		// A value that isn't there is already 0, and nothing says whether this version wants a number or text.
		if (!isZero(now.streamTimeInterval))
			accepted(await service.updateStreamTimeInterval?.({ slotId: slot, timeInterval: like(0, now.streamTimeInterval) }));
		if (!active()) return false;
		if (!isZero(now.displayTimeInterval))
			accepted(await service.updateDisplayTimeInterval?.({ slotId: slot, timeInterval: like(0, now.displayTimeInterval) }));
		if (!active()) return false;
		accepted(await service.updateSlotEnabled({ slotId: slot, enabled: false }));
		// Spotify 1.3.14 says yes here and leaves the slot open, so look instead of asking again and again.
		const after = await settingsOf(service, slot);
		if (!active()) return false;
		if (after?.enabled === false) keptOpen.delete(slot);
		else keptOpen.add(slot);
		closed.add(slot);
		return true;
	}

	async function closeSlots(connector) {
		if (!connector) return false;
		if (watchedFrom !== connector) {
			for (const watch of watched.values()) watch?.cancel?.();
			watched.clear();
			clearing.clear();
			closed.clear();
			keptOpen.clear();
			watchedFrom = connector;
		}
		const names = new Set(KNOWN_SLOTS);
		const list = findServices(productState()?.transport).slots;
		if (typeof list?.getSlots === "function") {
			// The list only adds slots this version has and the known ones don't.
			const answer = await list.getSlots({}).catch(() => null);
			for (const one of answer?.adSlots ?? []) names.add(one.slotId ?? one.slot_id);
		}
		if (!active()) return false;
		const errors = [];
		let done = 0;
		await Promise.all(
			[...names].filter(isMine).map(async (slot) => {
				try {
					watchSlot(connector, slot);
					if (await closeSlot(connector, slot)) done++;
				} catch (error) {
					errors.push(`${slot}: ${error?.message ?? error}`);
				}
			})
		);
		if (errors.length) throw new Error(errors.join(", "));
		return done > 0 && keptOpen.size ? "watched" : done > 0;
	}

	/* ---------- the players for song, video and banner ads ---------- */

	async function stopManagers(managers) {
		if (!managers) return false;
		// The ad switch stops these by itself. This is for the version where it doesn't.
		const errors = [];
		for (const one of [managers.audio, managers.vto?.manager, managers.billboard, managers.sponsoredPlaylist]) {
			try {
				if (typeof one?.disable === "function" && (one.getEnabled?.() ?? one.enabled) !== false) await one.disable();
			} catch (error) {
				errors.push(error?.message ?? error);
			}
		}
		for (const stop of [
			() => managers.leaderboard?.enabled !== false && managers.leaderboard?.disableLeaderboard?.(),
			() => managers.embeddedAd?.embeddedAdManager?.disable?.(),
		]) {
			try {
				await stop();
			} catch (error) {
				errors.push(error?.message ?? error);
			}
		}
		if (errors.length) throw new Error(errors.join(", "));
		return true;
	}

	/* ---------- "Recent ads" under playlists: a request of its own ---------- */

	const ownFetch = window.fetch;
	if (typeof ownFetch === "function") {
		const fetchWithoutAds = function (input, init) {
			const url = typeof input === "string" ? input : (input?.url ?? input?.href);
			if (!active() || typeof url !== "string" || !PLAYLIST_ADS.test(url)) return ownFetch.call(this ?? window, input, init);
			return Promise.resolve(
				new Response('{"leavebehindAds":[]}', { status: 200, headers: { "content-type": "application/json" } })
			);
		};
		window.fetch = fetchWithoutAds;
		cleanup.push(() => {
			// Somebody else may have built on top of it since. Then it stays, and only passes things on.
			if (window.fetch === fetchWithoutAds) window.fetch = ownFetch;
		});
	}

	/* ---------- what is hidden on the page ---------- */

	const label = (key) => {
		try {
			const text = Spicetify.Locale?.get?.(key);
			return typeof text === "string" && text && text !== key ? text : null;
		} catch {
			return null;
		}
	};

	const AD_CARDS = [
		'[data-testid="home-ads-container"]',
		'[data-testid^="home-ad-"]',
		'[data-testid*="hpto"]',
		'[data-testid="embedded-ad"]',
		'[data-testid^="embedded-ad-"]',
		'[data-testid="ad-companion-card"]',
		'[data-testid="leavebehinds-wrapper"]',
		'[data-testid="show-leavebehinds-container"]',
		'[data-testid^="sponsored-playlist"]',
		'[data-testid="sponsored-recommendation-modal-trigger"]',
		'[data-testid^="billboard-"]',
		".main-leaderboardComponent-container",
		"#leaderboard-ad-element",
		"#view-billboard-ad",
		".sponsor-container",
	];

	const premiumOffers = () => {
		const names = [label("upgrade.tooltip.title"), label("upgrade.button"), "Upgrade to Premium", "Explore Premium"];
		const quoted = [...new Set(names.filter(Boolean))].map((name) => JSON.stringify(name));
		return [
			".main-topBar-UpgradeButton",
			'[data-testid="upgrade-button"]',
			'[data-testid="premium-upsell-banner"]',
			'.main-contextMenu-menuItem:has(> a[href^="https://www.spotify.com/premium"])',
			...quoted.flatMap((name) => [`button[aria-label=${name}]`, `button[title=${name}]`, `a[aria-label=${name}]`]),
		];
	};

	const hider = el("style", "", { id: "no-more-ads-hide" });
	cleanup.push(() => hider.remove());

	function hideCards() {
		if (!active()) return void hider.remove();
		// One rule each, so a selector an update breaks doesn't take the others with it.
		const list = [...AD_CARDS, ...(settings.offers ? premiumOffers() : [])];
		const css = list.map((one) => `${one} { display: none !important; }`).join("\n");
		if (hider.textContent !== css) hider.textContent = css;
		if (!hider.isConnected) document.head.append(hider);
		parts.cards = "on";
	}

	// Spotify's own switches for its Premium button and the offers that pop up.
	const FLAGS = { hideUpgradeCTA: true, enableInAppMessaging: false };

	async function setFlags() {
		const api = Platform.RemoteConfigDebugAPI;
		if (typeof api?.getProperties !== "function" || typeof api.setOverride !== "function") return;
		const want = active() && settings.offers;
		if (!want && !settings.flags.length) return;
		const all = await api.getProperties();
		for (const [name, value] of Object.entries(FLAGS)) {
			const ref = all.find((one) => one?.name === name && (!one.source || one.source === "web"));
			if (!ref) continue;
			const mine = settings.flags.includes(name);
			if (want ? ref.localValue === value : !mine) continue;
			// Spotify can only set a switch or clear all of them, other people's too. So it is set back to what it was.
			await api.setOverride({ ref, value: want ? value : !value }, { autoRunOverrideEffects: true });
			// Remembered, so only what was changed here is ever changed back.
			settings.flags = want ? [...new Set([...settings.flags, name])] : settings.flags.filter((one) => one !== name);
			keepSettings();
		}
	}

	/* ---------- an ad that plays anyway ---------- */

	const player = () => Platform.PlayerAPI;
	const playback = () => Platform.PlaybackAPI;

	function currentItem() {
		try {
			const state = player()?.getState?.() ?? Spicetify.Player.data;
			return state?.item ?? state?.track ?? null;
		} catch {
			return null;
		}
	}

	function isAd(item) {
		if (!item) return false;
		const { metadata } = item;
		if (item.isPodcastAd === true || String(metadata?.is_podcast_advertisement) === "true") return false;
		return item.type === "ad" || String(metadata?.is_advertisement) === "true" || /^spotify:ad:/.test(item.uri ?? "");
	}

	const nameOf = (item) => [item?.uid, item?.uri, item?.metadata?.ad_id].filter(Boolean).join("|") || item?.id || "unnamed";
	const isHere = () => Platform.ConnectAPI?.state?.activeDevice?.isLocal !== false;

	let muted = null; // the volume to go back to
	let caught = "";
	let counted = "";
	let skipped = "";
	let tries = 0;
	let checking = false;
	let checkAgain = false;
	let checkTask = null;

	const getVolume = async () => {
		const value = await (playback()?.getVolume?.() ?? Spicetify.Player.getVolume?.());
		return typeof value === "number" && value >= 0 && value <= 1 ? value : null;
	};
	const setVolume = (value) => (playback()?.setVolume ? playback().setVolume(value) : Spicetify.Player.setVolume(value));

	const heard = new Map();
	const hearsVolume = () => heard.has("volume");
	// Spotify 1.3.14 refuses to skip most ads ("ad_disallow"). Those stay silent until they end.
	async function skip() {
		try {
			if (player()?.getState?.()?.restrictions?.canSkipNext === false) return;
			await (player()?.skipToNext ? player().skipToNext() : Spicetify.Player.next?.());
		} catch (error) {
			console.warn("[No More Ads] skip:", error);
		}
	}

	const stillPlaying = (name) => isAd(currentItem()) && nameOf(currentItem()) === name;

	async function mute(name) {
		if (muted?.done || !settings.mute || !isHere()) return;
		if (!muted) {
			const volume = await getVolume();
			if (volume === null) throw new Error("no volume came back");
			// Already silent, or no longer our turn.
			if (!volume || !active() || !settings.mute || !isHere() || !stillPlaying(name)) return;
			// Volume Boost ends its boost when the volume goes to 0, so its level is put back too.
			const boost = globalThis.__volumeBoost?.level?.();
			muted = { volume, boost: boost > 1 ? boost : 0, silent: false, done: false };
			// If Spotify closes during the ad, the next start puts the volume back.
			Spicetify.LocalStorage.set(VOLUME_STORE, String(volume));
		}
		const mine = muted;
		await setVolume(0);
		mine.done = true;
	}

	function forgetVolume() {
		muted = null;
		Spicetify.LocalStorage.remove?.(VOLUME_STORE);
	}

	async function unmute() {
		// Playing on another device now: its volume isn't ours. This one gets its own back when the music returns.
		if (!muted || !isHere()) return;
		const mine = muted;
		// Without news about the volume, or when muting failed, ask: a volume picked by hand stays.
		// Still the old one can be an answer from before the ad, so that one is set again.
		if (!mine.done || !hearsVolume()) {
			const volume = await getVolume().catch(() => null);
			if (muted !== mine || !isHere()) return; // Changed while asking.
			if (volume && Math.abs(volume - mine.volume) >= 0.01) return forgetVolume();
		}
		await setVolume(mine.volume); // If this fails, the next song tries again.
		if (muted === mine) forgetVolume();
		if (mine.boost) setTimeout(() => void boostAgain(mine), 300);
	}

	// Only if nobody picked another volume or boost in the meantime.
	async function boostAgain({ volume, boost }) {
		try {
			const same = Math.abs((await getVolume()) - volume) < 0.01;
			if (same && !(globalThis.__volumeBoost?.level?.() > 1)) await globalThis.__volumeBoost?.setLevel?.(boost);
		} catch (error) {
			console.warn("[No More Ads] boost:", error);
		}
	}

	// Turned up by hand during the ad: that's what counts from then on.
	function onVolume(event) {
		const volume = event?.data?.volume;
		if (!muted || typeof volume !== "number" || !isHere()) return;
		if (volume === 0) muted.silent = true;
		else if (muted.silent) forgetVolume();
	}

	// Whoever asks while a check is running gets that one, so turning off can wait for it.
	function checkPlayer() {
		if (checking) checkAgain = true;
		else checkTask = lookAtPlayer();
		return checkTask;
	}

	async function lookAtPlayer() {
		checking = true;
		try {
			do {
				checkAgain = false;
				const item = currentItem();
				if (!isAd(item) || !active()) {
					// Between two songs there can be nothing for a moment. The volume waits for the next one.
					if (item || !active()) {
						caught = counted = skipped = "";
						tries = 0;
						await unmute();
					}
					continue;
				}
				if (!isHere()) continue; // Another device's ad. If it moves over here, it's a new one.
				const name = nameOf(item);
				if (name === caught) continue;
				caught = name;
				if (name !== counted) {
					counted = name;
					tries = 0;
					counts.caught++;
					render();
				}
				try {
					await mute(name);
				} catch (error) {
					console.warn("[No More Ads] mute:", error);
					if (++tries < 3) caught = ""; // The next news from the player tries again.
				}
				if (!isHere()) caught = ""; // It moved to another device in the meantime, and can come back.
				// The ad may have ended by itself in the meantime, and the song after it must not be skipped.
				// One skip per ad: a second one could arrive late and hit the song.
				if (skipped !== name && settings.mute && active() && isHere() && stillPlaying(name)) {
					skipped = name;
					void skip(); // Not waited for: the volume must never hang on it.
				}
				refreshSoon();
			} while (checkAgain);
		} catch (error) {
			console.warn("[No More Ads] player:", error);
		} finally {
			checking = false;
		}
	}

	const onPlayer = () => void checkPlayer();
	const onSong = () => {
		void checkPlayer();
		refreshSoon();
	};

	// These parts of Spotify can show up late or be replaced, so every refresh looks again.
	function listenTo(events, type, handler) {
		if (typeof events?.addListener !== "function" || heard.get(type)?.events === events) return;
		events.addListener(type, handler);
		heard.get(type)?.stop();
		heard.set(type, { events, stop: () => events.removeListener?.(type, handler) });
	}

	function followPlayer() {
		try {
			listenTo(player()?.getEvents?.(), "update", onPlayer);
			listenTo(playback()?.getEvents?.(), "volume", onVolume);
		} catch (error) {
			console.warn("[No More Ads] events:", error);
		}
	}
	cleanup.push(() => {
		for (const one of heard.values()) one.stop();
		heard.clear();
	});

	/* ---------- keeping it that way ---------- */

	let refreshing = null;
	let refreshAgain = false;
	let soon = 0;

	// Spotify may never answer one of them, and the others have to work without it.
	const busy = new Set();
	function soonEnough(...tasks) {
		for (const task of tasks) {
			busy.add(task);
			void task.finally(() => busy.delete(task));
		}
		return Promise.race([Promise.all(tasks), sleep(5000)]);
	}

	async function refreshNow() {
		followPlayer();
		const managers = findManagers();
		const connector = findConnector(managers);
		hideCards();
		await soonEnough(run("pages", () => answerPages(connector)), run("switch", setSwitch));
		if (!active()) return;
		await soonEnough(
			run("scheduler", () => stopSchedule(connector)),
			run("slots", () => closeSlots(connector)),
			run("offers", setFlags)
		);
		if (active()) await soonEnough(run("managers", () => stopManagers(managers)));
	}

	function refresh() {
		if (!active()) return Promise.resolve();
		if (refreshing) {
			refreshAgain = true;
			return refreshing;
		}
		const mine = (refreshing = (async () => {
			do {
				refreshAgain = false;
				await refreshNow();
			} while (refreshAgain && active());
		})()
			.catch((error) => console.warn("[No More Ads]", error))
			.finally(() => {
				if (refreshing === mine) refreshing = null;
				render();
			}));
		return mine;
	}

	function refreshSoon() {
		if (soon || !active()) return;
		soon = setTimeout(() => {
			soon = 0;
			void refresh();
		}, 1000);
	}

	// Spotify 1.3.14 tells these times in milliseconds and takes them in seconds. So see what became of it,
	// and correct it by as much as it is off.
	async function setTime(service, method, slot, name, wanted) {
		if (isZero(wanted) || typeof service[method] !== "function") return;
		const set = async (time) => accepted(await service[method]({ slotId: slot, timeInterval: like(time, wanted) }));
		await set(wanted);
		const got = Number((await settingsOf(service, slot))?.[name]);
		if (got > 0 && got !== Number(wanted)) await set(Math.round(Number(wanted) ** 2 / got));
	}

	let touched = settings.enabled; // Something here may be changed and not put back yet.

	async function undo() {
		clearTimeout(soon);
		clearTimeout(switchTimer);
		soon = 0;
		hider.remove();
		// A slot that is being closed right now would stay closed otherwise. Spotify may never answer, so not forever.
		await Promise.race([Promise.allSettled([refreshing, ...busy, ...clearTasks]), sleep(5000)]);
		refreshing = null;
		for (const watch of [switchWatch, stateWatch, ...watched.values()]) {
			try {
				watch?.cancel?.();
			} catch {
				// It was gone already.
			}
		}
		switchWatch = switchWatched = stateWatch = watchedFrom = null;
		stateWatched = null;
		watched.clear();
		answering?.stop();
		await checkPlayer();
		const connector = findConnector(findManagers());
		const service = findServices(productState()?.transport).settings;
		for (const [slot, old] of service ? before : [])
			await run(`undo ${slot}`, async () => {
				await setTime(service, "updateStreamTimeInterval", slot, "streamTimeInterval", old.streamTimeInterval);
				await setTime(service, "updateDisplayTimeInterval", slot, "displayTimeInterval", old.displayTimeInterval);
				accepted(await service.updateSlotEnabled?.({ slotId: slot, enabled: old.enabled !== false }));
				before.delete(slot); // One that failed is kept for the next try.
			});
		closed.clear();
		keptOpen.clear();
		if (scheduleStopped)
			await run("undo schedule", async () => {
				if (!connector) return;
				accepted(await connector.putState("ad_enabled", "true"));
				scheduleStopped = false;
			});
		await run("undo switch", () => productState()?.delOverridesValues?.({ keys: ["ads"] }));
		await run("undo offers", setFlags);
		for (const name of Object.keys(parts)) parts[name] = "off";
		touched = false;
	}

	// One change after the other, however fast the toggle is pressed.
	let changes = Promise.resolve();
	function saveSettings(change) {
		const was = settings.enabled;
		Object.assign(settings, change);
		keepSettings();
		render();
		changes = changes
			.then(async () => {
				if (destroyed) return;
				if (!settings.enabled) {
					if (was) await undo();
				} else {
					touched = true;
					for (const name of Object.keys(parts)) if (parts[name] === "off") parts[name] = "waiting";
					if (!settings.mute) {
						await checkTask; // It may be muting right now.
						await unmute();
					} else if (change.mute || change.enabled) {
						caught = ""; // An ad that is playing right now gets muted too.
						await checkPlayer();
					}
					await run("offers", setFlags);
					await refresh();
					startedUp = true;
				}
			})
			.catch((error) => console.warn("[No More Ads]", error))
			.then(render);
		return changes;
	}

	/* ---------- other blockers ---------- */

	function otherBlocker() {
		try {
			const names = [...(Spicetify.Config?.extensions ?? [])];
			names.push(...JSON.parse(localStorage.getItem("marketplace:installed-extensions") ?? "[]"));
			const other = names.find((name) => /ad-?block|adfree/i.test(name) && !/noMoreAds/i.test(name));
			return other ? other.split("/").pop().replace(/\.m?js$/, "") : null;
		} catch {
			return null;
		}
	}

	/* ---------- the button and its menu ---------- */

	const VERSION = "1.0.0";
	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8.75 2.25a.75.75 0 0 0-1.1-.66L3.56 3.75H1.75C.78 3.75 0 4.53 0 5.5v3c0 .97.78 1.75 1.75 1.75h.38l.78 3.42c.08.34.38.58.73.58h1.61a.75.75 0 0 0 .73-.92l-.6-2.62 2.27 1.2a.75.75 0 0 0 1.1-.66v-9zM1.5 5.5c0-.14.11-.25.25-.25h2c.12 0 .24-.03.35-.09L7.25 3.5v7L4.1 8.84a.75.75 0 0 0-.35-.09h-2a.25.25 0 0 1-.25-.25v-3zM3.67 10.25h.17l.47 2.5h-.07l-.57-2.5z"/><path d="M10.72 4.72a.75.75 0 0 1 1.06 0L13.25 6.19l1.47-1.47a.75.75 0 1 1 1.06 1.06L14.31 7.25l1.47 1.47a.75.75 0 1 1-1.06 1.06l-1.47-1.47-1.47 1.47a.75.75 0 1 1-1.06-1.06l1.47-1.47-1.47-1.47a.75.75 0 0 1 0-1.06z"/></svg>`;

	const style = el("style", "", { id: "no-more-ads-style" });
	style.textContent = `
.nma-panel {
	position: fixed; z-index: 10000; box-sizing: border-box; width: min(320px, calc(100vw - 16px)); padding: 16px;
	border-radius: 8px; background: var(--spice-card); color: var(--spice-text); font-size: .875rem; line-height: 1.4;
	box-shadow: 0 16px 24px rgba(0, 0, 0, .35), 0 6px 8px rgba(0, 0, 0, .25); user-select: none;
	max-height: calc(100vh - 16px); overflow-y: auto;
}
.nma-panel:focus { outline: none; }
.nma-panel [hidden] { display: none !important; }
.nma-panel header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.nma-panel h2 { margin: 0; font-size: 1rem; font-weight: 700; }
.nma-panel p { margin: 0; color: var(--spice-subtext); font-size: .8125rem; }
.nma-panel button { border: 0; font: inherit; cursor: pointer; }
.nma-panel :focus-visible { outline: 2px solid var(--spice-text); outline-offset: 2px; }
.nma-status { color: var(--spice-subtext); font-size: .8125rem; white-space: nowrap; }
.nma-status.nma-on { color: var(--spice-button-active); font-weight: 700; }
.nma-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; }
.nma-dim { opacity: .45; }
.nma-switch {
	position: relative; flex: none; width: 40px; height: 22px; padding: 0; border-radius: 11px;
	background: rgba(var(--spice-rgb-text), .3); transition: background .15s;
}
.nma-switch::after {
	content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
	background: #fff; transition: transform .15s;
}
.nma-switch[aria-checked="true"] { background: var(--spice-button-active); }
.nma-switch[aria-checked="true"]::after { transform: translateX(18px); }
.nma-table { width: 100%; margin: 8px 0 12px; border-spacing: 0; border-radius: 6px; background: rgba(var(--spice-rgb-text), .07); font-size: .8125rem; }
.nma-table th { padding: 7px 12px; color: var(--spice-subtext); font-weight: 400; text-align: left; }
.nma-table td { padding: 7px 12px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.nma-table tr + tr > * { border-top: 1px solid rgba(var(--spice-rgb-text), .08); }
.nma-panel .nma-note { margin-bottom: 10px; color: var(--spice-text); }
.nma-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.nma-copy {
	flex: none; padding: 6px 14px; border-radius: 16px; background: rgba(var(--spice-rgb-text), .1);
	color: var(--spice-text); font-size: .8125rem !important; font-weight: 700 !important;
}
.nma-copy:hover { background: rgba(var(--spice-rgb-text), .18); }
@media (prefers-reduced-motion: reduce) { .nma-panel * { transition: none !important; } }
`;
	document.head.append(style);
	cleanup.push(() => style.remove());

	let panel = null;

	function health() {
		if (!settings.enabled) return "Off";
		const core = [parts.scheduler, parts.slots === "watched" ? "on" : parts.slots];
		if (core.every((one) => one === "on")) return "On";
		// The player for song ads being off helps too, but only if there is one.
		const audio = typeof Platform.AdManagers?.audio?.disable === "function" ? parts.managers : "";
		if ([parts.switch, audio, ...core].some((one) => one === "on")) return "Partly on";
		return core.includes("waiting") && !startedUp ? "Starting" : "Not working";
	}

	const songAds = () => {
		const working = health();
		return { On: "Blocked", "Partly on": "Partly blocked", Starting: "Starting", Off: "Not blocked" }[working] ?? "Not blocked";
	};

	// Asks Spotify again instead of trusting what was sent, for the report.
	async function slotsOff() {
		const service = findServices(productState()?.transport).settings;
		const slots = [...closed];
		if (!service) return `${slots.length} (not checked)`;
		const answers = await Promise.all(slots.map((slot) => settingsOf(service, slot).catch(() => null)));
		return `${answers.filter((one) => one?.enabled === false).length} of ${slots.length}`;
	}

	async function report() {
		const lines = [
			`No More Ads ${VERSION}`,
			`Spotify ${Platform.version ?? "unknown"}, Spicetify ${Spicetify.Config?.version ?? "unknown"}`,
			`Status: ${health()}`,
			...Object.entries(PARTS).map(([name, title]) => `${title}: ${parts[name]}`),
			`Slots handled: ${[...closed].sort().join(", ") || "none"}`,
			`Slots Spotify says are off: ${await slotsOff()}`,
			`Ads stopped: ${counts.stopped}, caught while playing: ${counts.caught}`,
			`Other blocker: ${otherBlocker() ?? "none"}`,
			...[...problems].map(([name, text]) => `Problem with ${name}: ${text}`),
		];
		return lines.join("\n");
	}

	async function copyReport() {
		try {
			const text = await report();
			if (Spicetify.Platform.ClipboardAPI?.copy) await Spicetify.Platform.ClipboardAPI.copy(text);
			else await navigator.clipboard.writeText(text);
			Spicetify.showNotification?.("Report copied");
		} catch {
			Spicetify.showNotification?.("Couldn't copy the report", true);
		}
	}

	function toggle(title, hint, key) {
		const button = el("button", "nma-switch", {
			type: "button",
			role: "switch",
			title: hint,
			"aria-label": title,
			on: { click: () => void saveSettings({ [key]: !settings[key] }) },
		});
		return {
			row: el("div", "nma-row", { title: hint }, el("span", "", {}, title), button),
			render: () => button.setAttribute("aria-checked", settings[key]),
		};
	}

	function openPanel() {
		const status = el("span", "nma-status", { role: "status" });
		const enabled = toggle("Block ads", "Turns all blocking on or off.", "enabled");
		const offers = toggle("Hide Premium offers", "Hides the Upgrade button and the offers that pop up.", "offers");
		const mutes = toggle("Mute missed ads", "If an ad plays anyway, it's silent until it ends.", "mute");
		const row = (title, hint) => {
			const value = el("td");
			return { value, node: el("tr", "", { title: hint }, el("th", "", { scope: "row" }, title), value) };
		};
		const songs = row("Between songs", "Audio and video ads.");
		const cards = row("Banners and cards", "Ads on Home, in playlists and next to the song.");
		const stopped = row("Ads stopped", "Ads taken away before they played, since Spotify started.");
		const missed = row("Ads caught playing", "Ads that started anyway, since Spotify started.");
		const note = el("p", "nma-note");
		const copy = el("button", "nma-copy", {
			type: "button",
			title: "Copies what works and what doesn't, to send when you ask for help.",
			on: { click: () => void copyReport() },
		}, "Copy report");

		const node = el(
			"div",
			"nma-panel",
			{ role: "dialog", "aria-label": "No More Ads", tabIndex: -1 },
			el("header", "", {}, el("h2", "", {}, "No More Ads"), status),
			enabled.row,
			offers.row,
			mutes.row,
			el("table", "nma-table", {}, el("tbody", "", {}, songs.node, cards.node, stopped.node, missed.node)),
			note,
			el("div", "nma-foot", {}, el("p", "", {}, "Spotify's rules don't allow ad blockers. Use it at your own risk."), copy)
		);

		const other = otherBlocker();
		panel = {
			node,
			from: document.activeElement,
			render() {
				status.textContent = health();
				status.classList.toggle("nma-on", health() === "On");
				for (const one of [enabled, offers, mutes]) one.render();
				for (const one of [offers, mutes]) one.row.classList.toggle("nma-dim", !settings.enabled);
				songs.value.textContent = songAds();
				cards.value.textContent = settings.enabled ? "Hidden" : "Shown";
				stopped.value.textContent = counts.stopped;
				missed.value.textContent = counts.caught;
				note.textContent = !settings.enabled
					? "Ads come back fully after you close Spotify and open it again."
					: health() === "Not working"
						? "This Spotify version changed something. Press Copy report and send it to nolifepops on Discord."
						: other
							? `${other} is installed too. One ad blocker is enough, so you can remove one of them.`
							: "";
				note.hidden = !note.textContent;
				place();
			},
		};

		function place() {
			const visible = button.element.checkVisibility();
			const box = visible ? button.element.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: 56, bottom: 56 };
			const clamp = (value, high) => Math.max(8, Math.min(high - 8, value));
			node.style.left = `${clamp(box.left + box.width / 2 - node.offsetWidth / 2, innerWidth - node.offsetWidth)}px`;
			const top = box.top < innerHeight / 2 ? box.bottom + 8 : box.top - 8 - node.offsetHeight;
			node.style.top = `${clamp(top, innerHeight - node.offsetHeight)}px`;
		}

		document.body.append(node);
		control().setAttribute("aria-expanded", "true");
		panel.render();
		node.focus({ focusVisible: false });
		void refresh();
	}

	function closePanel() {
		if (!panel) return;
		const { node, from } = panel;
		const hadFocus = node.contains(document.activeElement);
		node.remove();
		panel = null;
		control().setAttribute("aria-expanded", "false");
		if (!hadFocus) return;
		control().focus();
		if (document.activeElement !== control()) from?.focus?.();
	}

	function render() {
		panel?.render();
	}

	listen(document, "pointerdown", (event) => {
		if (panel && !panel.node.contains(event.target) && !button.element.contains(event.target)) closePanel();
	}, true);
	listen(document, "keydown", (event) => {
		if (!panel) return;
		if (event.key === "Escape") {
			event.stopPropagation();
			closePanel();
		} else if (panel.node.contains(event.target)) {
			// Keeps space and the arrows from also controlling the music.
			event.stopPropagation();
		}
	}, true);
	listen(window, "resize", render);
	// The page can go away in the middle of an ad.
	listen(window, "pagehide", () => void unmute());

	const makeButton = (place, ...options) => {
		try {
			return new Spicetify[place].Button("No More Ads", ICON, () => (panel ? closePanel() : openPanel()), ...options);
		} catch {
			return null;
		}
	};
	// Without a place for the button the blocking still runs.
	let button = { element: el("button") };
	// In the top bar, the button sits in a box of its own.
	const control = () => button.element.querySelector("button") ?? button.element;

	async function addButton() {
		for (let i = 0; i < 200 && !destroyed && !Spicetify.Topbar?.Button; i++) await sleep(100);
		if (destroyed) return;
		button = makeButton("Topbar", false) ?? makeButton("Playbar", false, false) ?? button;
		control().setAttribute("aria-label", "No More Ads");
		control().setAttribute("aria-haspopup", "dialog");
		control().setAttribute("aria-expanded", "false");
		cleanup.push(() => {
			button.tippy?.destroy();
			if (button.deregister) button.deregister();
			else button.element.remove();
		});
	}

	/* ---------- start ---------- */

	// Everyone who asks waits for the same ending, and the name is free only after it.
	let ending = null;
	const destroy = () =>
		(ending ??= putAway().finally(() => {
			if (globalThis.__noMoreAds?.destroy === destroy) delete globalThis.__noMoreAds;
		}));

	async function putAway() {
		closePanel();
		destroyed = true;
		for (const remove of cleanup.splice(0).reverse()) {
			try {
				remove();
			} catch (error) {
				console.warn("[No More Ads] cleanup:", error);
			}
		}
		await changes;
		if (touched) await undo();
	}

	globalThis.__noMoreAds = { destroy, refresh, report, settings, parts, counts };

	// Spotify was closed in the middle of a muted ad.
	const left = Number(Spicetify.LocalStorage.get(VOLUME_STORE));
	try {
		if (left > 0 && left <= 1 && !isHere()) muted = { volume: left, boost: 0, silent: true, done: true };
		else {
			if (left > 0 && left <= 1 && (await getVolume()) === 0) await setVolume(left);
			Spicetify.LocalStorage.remove?.(VOLUME_STORE);
		}
	} catch (error) {
		// The next song tries again.
		muted = { volume: left, boost: 0, silent: true, done: true };
		console.warn("[No More Ads] volume:", error);
	}

	// Replaced by a newer copy in the meantime.
	if (destroyed) return;

	followPlayer();
	Spicetify.Player.addEventListener?.("songchange", onSong);
	cleanup.push(() => Spicetify.Player.removeEventListener?.("songchange", onSong));

	void addButton();
	if (!settings.enabled) {
		for (const name of Object.keys(parts)) parts[name] = "off";
		// Turning off couldn't put these back the last time.
		if (settings.flags.length) await setFlags().catch((error) => console.warn("[No More Ads] offers:", error));
		return;
	}
	void checkPlayer();
	await refresh();
	// Parts of Spotify show up late, and the first answers can come before it has signed in.
	for (const seconds of [1, 3, 10, 30]) {
		await sleep(seconds * 1000);
		if (destroyed) return;
		await refresh();
	}
	startedUp = true;
	render();
})();
