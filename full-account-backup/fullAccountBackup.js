// NAME: Full Account Backup
// AUTHOR: Pops
// VERSION: 1.0.0
// DESCRIPTION: Saves your whole account to a file: playlists, Liked Songs, library, profile, follows and settings. Brings it all back, also into a new account.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"full-account-backup","name":"Full Account Backup","version":"1.0.0","files":["fullAccountBackup.js"],"icon":"<path d=\"M8.75 1.75a.75.75 0 0 0-1.5 0v5.94L5.03 5.47a.75.75 0 0 0-1.06 1.06L8 10.56l4.03-4.03a.75.75 0 0 0-1.06-1.06L8.75 7.69V1.75z\"/><path d=\"M1.75 9a.75.75 0 0 1 .75.75v3.75h11V9.75a.75.75 0 0 1 1.5 0v4.5a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75v-4.5A.75.75 0 0 1 1.75 9z\"/>"};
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

(async function fullAccountBackup() {
	"use strict";

	while (!(globalThis.Spicetify?.Platform && Spicetify.Player && Spicetify.LocalStorage && document.body && document.head))
		await new Promise((resolve) => setTimeout(resolve, 50));

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__fullAccountBackup?.destroy();

	const VERSION = "1.0.0";
	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8.75 1.75a.75.75 0 0 0-1.5 0v5.94L5.03 5.47a.75.75 0 0 0-1.06 1.06L8 10.56l4.03-4.03a.75.75 0 0 0-1.06-1.06L8.75 7.69V1.75z"/><path d="M1.75 9a.75.75 0 0 1 .75.75v3.75h11V9.75a.75.75 0 0 1 1.5 0v4.5a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75v-4.5A.75.75 0 0 1 1.75 9z"/></svg>`;
	const NAME = "Full Account Backup";
	const STORE = "full-account-backup:settings";
	const COPIES = "full-account-backup:restored";
	const FILE_FORMAT = 1;
	const PAGE = 100;
	const BIGGEST = 300 * 1024 * 1024;
	const BIGGEST_PICTURE = 10 * 1024 * 1024;
	// "set" is what Spotify calls the list these are kept in.
	const KINDS = {
		album: { name: "Albums", unit: ["album", "albums"], set: "collection" },
		artist: { name: "Artists", unit: ["artist", "artists"], set: "artist" },
		show: { name: "Podcasts", unit: ["podcast", "podcasts"], set: "show" },
		episode: { name: "Saved episodes", unit: ["episode", "episodes"], set: "listenlater" },
	};
	// Lists that belong to the account, by the name Spotify has for them.
	const SETS = {
		artistban: { name: "Blocked artists", unit: ["artist", "artists"], fits: /^spotify:artist:[A-Za-z0-9]+$/ },
		// Only songs and playlists. With anything else among them Spotify quietly drops the whole lot.
		ignoreinrecs: { name: "Excluded from your taste", unit: ["item", "items"], fits: /^spotify:(?:track|playlist):[A-Za-z0-9]+$/ },
		concerts: { name: "Saved concerts", unit: ["concert", "concerts"], fits: /^spotify:concert:[A-Za-z0-9]+$/ },
	};
	const SONGS = ["song", "songs"];
	const PEOPLE = ["person", "people"];
	const CHOICES = ["setting", "settings"];
	const FORMATS = [
		["full", "Full backup", "One file with everything you tick. You can restore from it."],
		["csv", "Spreadsheet", "Your lists as CSV files for Excel, Google Sheets and other music services."],
		["text", "Text list", "Your lists as text. Artist and title, one song per line."],
	];
	const SONG = /^spotify:(?:(?:track|episode):[A-Za-z0-9]+|local:.+)$/;
	const SAVED = /^spotify:(album|artist|show|episode):[A-Za-z0-9]+$/;
	const PLAYLIST = /^spotify:playlist:[A-Za-z0-9]+$/;
	const PERSON = /^spotify:user:[^:\s]+$/;
	const PICTURE = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
	// Everyone's saved podcast episodes are in a playlist with this address.
	const EPISODES = "spotify:playlist:37i9dQZF1FgnTBfUlzkeKt";
	const SERVICE = "https://spclient.wg.spotify.com";
	const UPLOADS = "https://image-upload.spotify.com/v4";
	// Never saved and never changed: passwords, places on this computer, and what only fits this moment.
	const PRIVATE = /proxy|password|token|secret|storage|employee|private|maxSupported|remote|disallow/i;

	const cleanup = [];
	let destroyed = false;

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

	function attempt(what, action) {
		try {
			return action();
		} catch (error) {
			console.warn(`[${NAME}] ${what}:`, error);
			return null;
		}
	}

	const many = (count, [one, more]) => `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
	const say = (text, bad = false) => attempt("notification", () => Spicetify.showNotification(text, bad));

	/* ---------- settings ---------- */

	const settings = { format: "full", covers: true, isrc: false, last: 0 };
	attempt("reading the settings", () => {
		const saved = JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}") ?? {};
		if (FORMATS.some(([format]) => format === saved.format)) settings.format = saved.format;
		for (const name of ["covers", "isrc"]) if (typeof saved[name] === "boolean") settings[name] = saved[name];
		if (Number.isFinite(saved.last) && saved.last > 0) settings.last = saved.last;
	});

	function change(values) {
		Object.assign(settings, values);
		attempt("saving the settings", () => Spicetify.LocalStorage.set(STORE, JSON.stringify(settings)));
		draw();
	}

	// Which playlist was made for which one in a backup, so restoring twice doesn't make a second copy.
	// Each account has its own.
	let owner = "";
	const copies = new Map();
	attempt("reading the restored playlists", () => {
		for (const [from, to] of Object.entries(JSON.parse(Spicetify.LocalStorage.get(COPIES) ?? "{}") ?? {})) if (typeof to === "string") copies.set(from, to);
	});

	async function whose(job) {
		if (owner) return owner;
		try {
			owner = (await readUser(job)).username;
		} catch (error) {
			job.check();
			// Spotify keeps its own things on this computer under the same name.
			owner = text(api.LocalStorageAPI?.namespace);
			if (!owner) throw error;
		}
		return owner;
	}

	const copyOf = (from) => copies.get(`${owner} ${from}`);

	// What a new playlist still needs is remembered too, so a second time finishes it.
	const unfinished = (from) => (copies.get(`${owner} ${from} unfinished`) ?? "").split(",").filter(Boolean);

	function rememberCopy(from, to, still, who = owner) {
		if (!from) return;
		copies.set(`${who} ${from}`, to);
		if (still.length) copies.set(`${who} ${from} unfinished`, still.join(","));
		else copies.delete(`${who} ${from} unfinished`);
		attempt("remembering a restored playlist", () => Spicetify.LocalStorage.set(COPIES, JSON.stringify(Object.fromEntries(copies))));
	}

	/* ---------- asking Spotify ---------- */

	class Stopped extends Error {}

	const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));

	function newJob() {
		return {
			stopped: false,
			check() {
				if (this.stopped || destroyed) throw new Stopped("stopped");
			},
		};
	}

	function timed(answer, time = 30000) {
		let timer;
		const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("Spotify didn't answer")), time)));
		return Promise.race([answer, late]).finally(() => clearTimeout(timer));
	}

	// An error can come back as an ordinary answer.
	function good(answer, status) {
		if (status >= 400 || !answer || typeof answer !== "object" || answer.error) throw Object.assign(new Error(`Spotify said ${status ?? "nothing"}`), { status });
		return answer;
	}

	// Spicetify's own way to ask Spotify isn't there after every start, and answers 401 when the sign-in ran out.
	// Spotify's is there and renews the sign-in, so it steps in.
	async function getJson(link) {
		if (typeof Spicetify.CosmosAsync?.get === "function") {
			const answer = await Spicetify.CosmosAsync.get(link);
			if (answer?.code !== 401 || !api.RequestBuilder) return good(answer, answer?.code);
		}
		const { origin, pathname, searchParams } = new URL(link);
		const { body, status } = await api.RequestBuilder.build().withHost(origin).withPath(pathname).withQueryParameters(Object.fromEntries(searchParams)).send();
		return good(body, status);
	}

	async function tryAgain(ask, job, tries = 4, time = 30000) {
		for (let i = 1; ; i++) {
			job.check();
			try {
				return await timed(ask(), time);
			} catch (error) {
				job.check();
				if (i >= tries) throw error;
				await pause(1000 * 2 ** (i - 1));
			}
		}
	}

	// Runs the work on several things at once, in order, and stops at the first error.
	async function together(things, most, work) {
		let next = 0;
		let failed = false;
		const lane = async () => {
			while (!failed && next < things.length) {
				const at = next++;
				try {
					await work(things[at], at);
				} catch (error) {
					failed = true;
					throw error;
				}
			}
		};
		await Promise.all(Array.from({ length: Math.min(most, things.length) }, lane));
	}

	// Every page of a list. Starts over when the list changed while it was being read. Each page begins with
	// the last one of the page before, because something can go and come without changing how many there are.
	async function readAll(ask, job, seen = () => {}) {
		for (let round = 1; ; round++) {
			const items = [];
			let total = null;
			let changed = false;
			let again = 0;
			for (;;) {
				const page = await tryAgain(() => ask({ offset: items.length - again, limit: PAGE }), job);
				if (!Array.isArray(page?.items)) throw new Error("Spotify answered with something unknown");
				const now = Number.isFinite(page.totalLength) ? page.totalLength : null;
				changed = items.length > 0 && (now !== total || (again > 0 && page.items[0]?.uri !== items.at(-1)?.uri));
				total = now;
				if (changed) break;
				const fresh = page.items.slice(again);
				items.push(...fresh);
				again = page.items.length === PAGE ? 1 : 0;
				seen(items.length);
				if (!fresh.length || (total === null ? page.items.length < PAGE : items.length >= total)) break;
			}
			if (changed && round < 4) continue;
			return { items: items.filter(Boolean), missing: changed ? 1 : Math.max(0, (total ?? 0) - items.length) };
		}
	}

	// Looked up each time, so a part that Spotify adds late or takes away only costs what needs it.
	const api = Spicetify.Platform;

	const text = (value) => (typeof value === "string" ? value : "");
	const number = (value) => (Number.isFinite(value) ? value : null);
	const names = (list) => (Array.isArray(list) ? list.map((one) => text(one?.name)).filter(Boolean) : []);

	function day(value) {
		const date = value instanceof Date ? value : new Date(value ?? NaN);
		return Number.isNaN(date.getTime()) ? "" : date.toISOString();
	}

	// Spotify hands descriptions out as HTML.
	// Descriptions can come with links and codes like "&amp;" in them. Any other "<" was typed by a person and stays.
	const plain = (html) => new DOMParser().parseFromString(text(html).replace(/<\/?a\b[^>]*>/gi, "").replaceAll("<", "&lt;"), "text/html").body.textContent.trim();

	const songOf = (item) => ({
		uri: item.uri,
		name: text(item.name),
		artists: names(item.artists).length ? names(item.artists) : names([item.show]),
		album: text(item.album?.name),
		released: day(item.release?.isoString ?? item.releaseDate?.isoString).slice(0, 10),
		ms: number(item.duration?.milliseconds),
		explicit: item.isExplicit === true,
		disc: number(item.discNumber),
		track: number(item.trackNumber),
		added: day(item.addedAt),
	});

	const savedOf = (item) => ({
		uri: item.uri,
		name: text(item.name),
		by: names(item.artists).join(", ") || text(item.artist?.name) || text(item.publisher),
		added: day(item.addedAt),
	});

	function pictureUrl(url) {
		const id = /^spotify:image:([A-Za-z0-9]+)$/.exec(url)?.[1];
		return id ? `https://i.scdn.co/image/${id}` : /^https:/.test(url) ? url : "";
	}

	function biggest(images) {
		const list = (Array.isArray(images) ? images : []).filter((one) => typeof one?.url === "string");
		return pictureUrl(list.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? "");
	}

	// Without a cover of its own, a playlist shows the ones of its albums. Spotify makes those again by itself.
	function ownCover(images) {
		const url = biggest(images);
		return /mosaic|\/image\/ab67616d/.test(url) ? "" : url;
	}

	const playlistOf = (item, folder = null) => ({
		uri: item.uri,
		name: text(item.name),
		description: plain(item.description),
		owner: text(item.owner?.displayName),
		own: item.isOwnedBySelf === true,
		public: item.isPublished === true,
		count: number(item.totalLength),
		folder,
		picture: item.isOwnedBySelf === true ? ownCover(item.images) : "",
	});

	// The folders and playlists on the left, as two flat lists. A folder knows its parent, a playlist its folder.
	function flat(root) {
		const folders = [];
		const playlists = [];
		(function walk(items, parent) {
			for (const item of Array.isArray(items) ? items : []) {
				if (item?.type === "folder") {
					folders.push({ uri: text(item.uri), name: text(item.name), parent });
					walk(item.items, folders.length - 1);
				} else if (item?.type === "playlist" && PLAYLIST.test(item.uri)) playlists.push(playlistOf(item, parent));
			}
		})(root?.items, null);
		return { folders, playlists };
	}

	const readEpisodes = (job) => readAll((page) => api.PlaylistAPI.getContents(EPISODES, page), job);

	/* ---------- the profile and the settings ---------- */

	// These answer at once or not at all, so nothing waits long for them.
	const quick = (ask, job) => tryAgain(ask, job, 2, 8000);

	// The settings are a tree. Each one at the end of a branch can be asked for its value.
	function settingsIn(node, path = [], found = [], seen = new Set()) {
		if (!node || typeof node !== "object" || seen.has(node) || path.length > 6) return found;
		seen.add(node);
		const one = typeof node.getValue === "function";
		if (one) {
			if (typeof node.setValue === "function" && !PRIVATE.test(text(node.key))) found.push({ id: path.join("."), key: text(node.key), at: node });
			if (node.subValue) settingsIn(node.subValue, [...path, "subValue"], found, seen);
			return found;
		}
		for (const [name, value] of Object.entries(node)) if (!name.startsWith("_") && !PRIVATE.test(name)) settingsIn(value, [...path, name], found, seen);
		return found;
	}

	const simple = (value) => typeof value === "boolean" || Number.isFinite(value) || (typeof value === "string" && value !== "" && value.length <= 200);

	// A setting this computer or account doesn't have answers with an error, and is left out.
	const valueOf = (at) => timed(Promise.resolve().then(() => at.getValue()), 8000).then((value) => (simple(value) ? value : null), () => null);

	async function readSettings() {
		if (!api.SettingsAPI) throw new Error("no settings");
		const all = await Promise.all(settingsIn(api.SettingsAPI).map(async ({ id, key, at }) => ({ id, key, value: await valueOf(at) })));
		return all.filter(({ value }) => value !== null);
	}

	const gainsOf = (preset) => Object.fromEntries((Array.isArray(preset?.filters) ? preset.filters : []).filter(({ key, gain }) => typeof key === "string" && Number.isFinite(gain)).map(({ key, gain }) => [key, gain]));

	async function equalizerIsOn() {
		let stop;
		try {
			return await timed(new Promise((resolve) => (stop = api.EqualizerAPI.subscribeToEnabledState((on) => resolve(typeof on === "boolean" ? on : null)))), 8000);
		} catch {
			return null;
		} finally {
			attempt("letting go of the equalizer", () => (typeof stop === "function" ? stop() : stop?.cancel?.()));
		}
	}

	async function readEqualizer(job) {
		if (!(await quick(() => api.EqualizerAPI.isSupported(), job))) return null;
		const preset = await quick(() => api.EqualizerAPI.getActivePreset(), job);
		const gains = gainsOf(preset);
		if (!Object.keys(gains).length) return null;
		return { on: await equalizerIsOn(), preset: text(preset.key), name: text(preset.displayName), gains };
	}

	async function readUser(job) {
		const user = await quick(() => api.UserAPI.getUser(), job);
		if (!text(user?.username)) throw new Error("no account came back");
		return user;
	}

	async function readFollows(username, job) {
		const answer = await quick(() => getJson(`${SERVICE}/user-profile-view/v3/profile/${encodeURIComponent(username)}/following?market=from_token`), job);
		return (answer.profiles ?? []).filter(({ uri }) => PERSON.test(uri)).map(({ uri, name }) => ({ uri, name: text(name) }));
	}

	async function readSet(name, job) {
		const items = await quick(() => api.CollectionPlatformAPI.get(name), job);
		if (!Array.isArray(items)) throw new Error("no list came back");
		return [...new Set(items.map((item) => (typeof item === "string" ? item : item?.uri)))].filter((uri) => typeof uri === "string" && SETS[name].fits.test(uri));
	}

	async function readAccount(job) {
		const problems = new Set();
		const part = async (name, action) => {
			try {
				return await action();
			} catch (error) {
				job.check();
				console.warn(`[${NAME}] reading ${name}:`, error);
				problems.add(name);
				return null;
			}
		};
		const user = part("profile", () => readUser(job));
		const [about, follows, choices, equalizer, ...sets] = await Promise.all([
			user,
			user.then((one) => one && part("people you follow", () => readFollows(one.username, job))),
			part("settings", readSettings),
			part("equalizer", () => readEqualizer(job)),
			...Object.entries(SETS).map(([name, set]) => part(set.name.toLowerCase(), () => readSet(name, job))),
		]);
		const name = text(about?.displayName);
		return {
			// Without a name of its own, a profile shows the letters and numbers Spotify gave it.
			name: name === about?.username ? "" : name,
			picture: biggest(about?.images),
			follows: follows ?? [],
			settings: choices ?? [],
			equalizer,
			sets: Object.fromEntries(Object.keys(SETS).map((key, at) => [key, sets[at] ?? []])),
			problems: [...problems],
		};
	}

	/* ---------- pictures ---------- */

	const toText = (blob) =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result);
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(blob);
		});

	async function getPicture(url, job) {
		const blob = await tryAgain(async () => {
			const answer = await fetch(url, { signal: AbortSignal.timeout(20000) });
			if (!answer.ok) throw new Error(`${answer.status}`);
			return answer.blob();
		}, job, 3);
		const picture = await toText(/^image\/(?:jpeg|png)$/.test(blob.type) ? blob : await redraw(blob));
		if (!PICTURE.test(picture)) throw new Error("not a picture");
		return picture;
	}

	// As a JPEG of a size that Spotify takes.
	async function redraw(blob) {
		const image = await createImageBitmap(blob);
		const scale = Math.min(Math.max(1, 300 / Math.min(image.width, image.height)), 4096 / Math.max(image.width, image.height));
		const canvas = el("canvas", "", { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
		const paint = canvas.getContext("2d");
		paint.fillStyle = "#fff";
		paint.fillRect(0, 0, canvas.width, canvas.height);
		paint.imageSmoothingQuality = "high";
		paint.drawImage(image, 0, 0, canvas.width, canvas.height);
		image.close();
		return new Promise((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("no picture came out"))), "image/jpeg", 0.92));
	}

	async function toUpload(picture, { jpeg = false } = {}) {
		const [head, content] = picture.split(",");
		const blob = new Blob([Uint8Array.from(atob(content), (letter) => letter.charCodeAt(0))], { type: head.slice(5, head.indexOf(";")) });
		const image = await createImageBitmap(blob);
		const { width, height } = image;
		image.close();
		const fits = Math.min(width, height) >= 300 && Math.max(width, height) <= 10000 && blob.size < BIGGEST_PICTURE && (!jpeg || blob.type === "image/jpeg");
		return fits ? blob : redraw(blob);
	}

	async function send(build) {
		const answer = await timed(build(api.RequestBuilder.build().withMethod("POST")).withoutMarket().send(), 60000);
		if (answer?.status >= 400) throw new Error(`Spotify said ${answer.status}`);
		return answer;
	}

	async function upload(blob, kind) {
		const { body } = await send((ask) =>
			ask.withHost(UPLOADS).withPath(`/${kind}`).withEndpointIdentifier(`image-upload/v4/${kind}`).withBody(blob).withoutGlobalHeaders().withHeaders([{ key: "Content-Type", value: blob.type }])
		);
		if (!text(body?.uploadToken)) throw new Error("the picture wasn't taken");
		return body.uploadToken;
	}

	const setPicture = async (username, picture) => {
		const token = await upload(await toUpload(picture), "user-profile");
		await send((ask) => ask.withHost(`${SERVICE}/identity`).withPath(`/v3/profile-image/${encodeURIComponent(username)}/${token}`).withEndpointIdentifier("/v3/profile-image/{username}/{uploadToken}"));
	};

	const setCover = async (uri, picture) => timed(api.PlaylistAPI.updateDetails(uri, { imageUploadToken: await upload(await toUpload(picture, { jpeg: true }), "playlist") }), 60000);

	/* Messages the way these parts of Spotify want them: numbered fields, with numbers in groups of 7 bits. */

	const letters = (value) => [...new TextEncoder().encode(value)];

	function digits(value) {
		const out = [];
		let left = value;
		for (; left > 127; left = Math.floor(left / 128)) out.push((left % 128) | 128);
		return [...out, left];
	}

	const field = (at, content) => [at * 8 + 2, ...digits(content.length), ...content];

	// Which field changes, then its value.
	const nameChange = (name) => Uint8Array.from([...field(1, field(1, letters("name"))), ...field(2, field(2, field(1, letters(name))))]);

	// Saves things with the day they were first saved on, in seconds. Spotify sorts by it.
	const saveWithDates = (username, set, items) =>
		send((ask) =>
			ask
				.withHost(SERVICE)
				.withPath("/collection/v2/write")
				.withEndpointIdentifier("/collection/v2/write")
				.withHeaders([{ key: "Content-Type", value: "application/vnd.collection-v2.spotify.proto" }])
				.withBody(Uint8Array.from([...field(1, letters(username)), ...field(2, letters(set)), ...items.flatMap(({ uri, time }) => field(3, [...field(1, letters(uri)), 16, ...digits(time)]))]))
		);

	const setName = (username, name) =>
		send((ask) => ask.withHost(`${SERVICE}/identity`).withPath(`/v3/user/username/${encodeURIComponent(username)}`).withEndpointIdentifier("/v3/user/username/{username}").withBody(nameChange(name)));

	/* ---------- the library ---------- */

	// What there is to back up, without the songs. A part that can't be read doesn't take the others with it.
	async function readLibrary(job) {
		const reading = readAccount(job);
		reading.catch(() => {});
		const [root, liked, saved, episodes] = await Promise.allSettled([
			tryAgain(() => api.RootlistAPI.getContents(), job),
			tryAgain(() => api.LibraryAPI.getTracks({ offset: 0, limit: 1 }), job),
			readAll((page) => api.LibraryAPI.getContents(page), job),
			readEpisodes(job),
		]);
		const account = await reading;
		job.check();
		for (const { reason } of [root, liked, saved, episodes]) if (reason) console.warn(`[${NAME}] reading the library:`, reason);
		const nothing = !account.name && !account.picture && !account.settings.length;
		if (root.reason && liked.reason && saved.reason && episodes.reason && nothing) throw root.reason;
		const problems = [root.reason && "playlists", liked.reason && "Liked Songs", saved.reason && "albums, artists and podcasts", episodes.reason && "saved episodes", ...account.problems].filter(Boolean);
		const kinds = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));
		for (const item of saved.value?.items ?? []) {
			const kind = SAVED.exec(item.uri)?.[1];
			if (kind && kind !== "episode") kinds[kind].push(savedOf(item));
		}
		kinds.episode = (episodes.value?.items ?? []).filter(({ uri }) => SAVED.exec(uri)?.[1] === "episode").map((item) => ({ ...savedOf(item), by: text(item.show?.name) }));
		const short = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, (kind === "episode" ? episodes : saved).value?.missing > 0]));
		return { ...flat(root.value), account, liked: liked.value?.totalLength ?? 0, saved: kinds, short, problems };
	}

	/* ---------- making a backup ---------- */

	// Spotify's song IDs are the same number as in its catalog, only written with more letters.
	function catalogId(id) {
		const letters = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
		let value = 0n;
		for (const letter of id) value = value * 62n + BigInt(letters.indexOf(letter));
		return value.toString(16).padStart(32, "0");
	}

	// The ISRC is the code a recording has everywhere, not only on Spotify.
	async function addCodes(songs, job, seen) {
		const byId = new Map();
		for (const song of songs) {
			const id = /^spotify:track:([A-Za-z0-9]{22})$/.exec(song.uri)?.[1];
			if (id) byId.set(id, [...(byId.get(id) ?? []), song]);
		}
		let done = 0;
		let inARow = 0;
		let missing = 0;
		await together([...byId], 6, async ([id, same]) => {
			job.check();
			// After this many in a row Spotify isn't answering at all.
			if (inARow >= 15) return void missing++;
			try {
				const link = `https://spclient.wg.spotify.com/metadata/4/track/${catalogId(id)}?market=from_token&alt=json`;
				// A song Spotify doesn't know is an answer too: it has no code.
				const about = await tryAgain(() => getJson(link).catch((error) => {
					if (isRefusal(error)) return {};
					throw error;
				}), job, 2);
				if (!Array.isArray(about.external_id ?? [])) throw new Error("no answer");
				const code = (about.external_id ?? []).find((one) => one?.type === "isrc")?.id;
				inARow = 0;
				if (typeof code === "string") for (const song of same) song.isrc = code;
				else missing++;
			} catch (error) {
				job.check();
				inARow++;
				missing++;
			}
			seen(++done, byId.size);
		});
		return missing;
	}

	const PROFILE = ["name", "picture", "follows", "settings", "equalizer"];

	async function collectAccount(account, picked, job, progress, problems) {
		const out = {};
		for (const part of ["name", "follows", "settings", "equalizer"]) if (picked.has(part)) out[part] = account[part];
		if (picked.has("picture")) {
			progress("Reading your picture", null);
			try {
				out.picture = await getPicture(account.picture, job);
			} catch (error) {
				job.check();
				console.warn(`[${NAME}] reading the profile picture:`, error);
				problems.push("Profile picture: couldn't be read.");
			}
		}
		const sets = Object.keys(SETS).filter((set) => picked.has(set));
		if (sets.length) out.sets = Object.fromEntries(sets.map((set) => [set, account.sets[set]]));
		return Object.keys(out).length ? out : null;
	}

	async function collect(library, picked, job, progress) {
		const lists = library.playlists.filter(({ uri }) => picked.has(uri));
		const total = lists.reduce((sum, { count }) => sum + (count ?? 0), picked.has("liked") ? library.liked : 0);
		const problems = [];
		const read = new Map();
		const songsIn = async (key, name, ask) => {
			try {
				const { items, missing } = await readAll(ask, job, (count) => {
					read.set(key, count);
					const sum = [...read.values()].reduce((a, b) => a + b, 0);
					progress(`Reading ${name}`, total ? sum / total : null);
				});
				if (missing) problems.push(`${name}: not every song could be read.`);
				return items.filter(({ uri }) => typeof uri === "string").map(songOf);
			} catch (error) {
				if (error instanceof Stopped) throw error;
				console.warn(`[${NAME}] reading ${name}:`, error);
				problems.push(`${name}: couldn't be read.`);
				return null;
			}
		};

		const backup = { app: NAME, format: FILE_FORMAT, version: VERSION, made: new Date().toISOString() };
		const full = settings.format === "full";
		const account = full ? await collectAccount(library.account, picked, job, progress, problems) : null;
		if (account) backup.account = account;
		if (picked.has("liked")) {
			const songs = await songsIn("liked", "Liked Songs", (page) => api.LibraryAPI.getTracks(page));
			if (songs) backup.liked = songs;
		}
		backup.saved = {};
		for (const kind of Object.keys(KINDS)) {
			if (!picked.has(kind)) continue;
			backup.saved[kind] = library.saved[kind];
			if (library.short[kind]) problems.push(`${KINDS[kind].name}: not everything could be read.`);
		}
		const done = [];
		await together(lists, 3, async (list, at) => {
			const songs = await songsIn(list.uri, list.name, (page) => api.PlaylistAPI.getContents(list.uri, page));
			if (!songs) return;
			const { picture, ...about } = list;
			done[at] = { ...about, count: songs.length, songs };
			if (!picture || !full || !settings.covers) return;
			try {
				done[at].cover = await getPicture(picture, job);
			} catch (error) {
				job.check();
				console.warn(`[${NAME}] reading the cover of ${list.name}:`, error);
				problems.push(`${list.name}: its cover couldn't be read.`);
			}
		});
		backup.playlists = done.filter(Boolean);
		const empty = picked.has("folders") ? emptyFolders(library) : [];
		const kept = [...foldersOf(library.folders, [...backup.playlists, ...empty.map((folder) => ({ folder }))])].sort((a, b) => a - b);
		const move = (at) => (at === null ? null : kept.indexOf(at));
		backup.folders = kept.map((at) => ({ ...library.folders[at], parent: move(library.folders[at].parent) }));
		for (const list of backup.playlists) list.folder = move(list.folder);

		if (settings.isrc && settings.format !== "text") {
			const songs = [...(backup.liked ?? []), ...backup.playlists.flatMap((list) => list.songs)];
			const missing = await addCodes(songs, job, (count, all) => progress("Looking up ISRC codes", count / all));
			if (missing) problems.push(`${many(missing, SONGS)} without an ISRC code.`);
		}
		return { backup, problems };
	}

	/* ---------- the files ---------- */

	// A cell that starts like a formula would be run by a spreadsheet, so it gets an apostrophe in front.
	function cell(value) {
		let content = String(value ?? "");
		if (/^[=+\-@\t\r]/.test(content)) content = `'${content}`;
		return /[",\r\n]/.test(content) ? `"${content.replaceAll('"', '""')}"` : content;
	}

	const sheet = (rows) => `\ufeff${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;

	const songSheet = (songs) =>
		sheet([
			["Track URI", "Track Name", "Album Name", "Artist Name(s)", "Release Date", "Duration (ms)", "Explicit", "Added At", "Disc Number", "Track Number", "ISRC"],
			...songs.map((one) => [one.uri, one.name, one.album, one.artists.join(", "), one.released, one.ms, one.explicit, one.added, one.disc, one.track, one.isrc]),
		]);

	const SAVED_HEAD = ["URI", "Name", "By", "Added At"];
	const savedSheet = (items) => sheet([SAVED_HEAD, ...items.map((one) => [one.uri, one.name, one.by, one.added])]);

	const lines = (items) => items.map((one) => [one.artists?.join(", ") ?? one.by, one.name || one.uri].filter(Boolean).join(" - ").replace(/\s+/g, " ")).join("\r\n") + "\r\n";

	// A name every system accepts as a file name.
	function fileName(name) {
		const clean = Array.from(name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_").trim()).slice(0, 100).join("").replace(/[. ]+$/, "");
		if (!clean) return "Untitled";
		return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(clean) ? `_${clean}` : clean;
	}

	function folderPath(folders, at) {
		const path = [];
		for (let i = at; folders[i] && path.length < 50; i = folders[i].parent) path.unshift(folders[i].name);
		return path;
	}

	// The folders these playlists are in, with the ones around them.
	function foldersOf(folders, lists) {
		const used = new Set();
		for (const { folder } of lists) for (let at = folder; folders[at] && !used.has(at); at = folders[at].parent) used.add(at);
		return used;
	}

	const emptyFolders = ({ folders, playlists }) => {
		const used = foldersOf(folders, playlists);
		return [...folders.keys()].filter((at) => !used.has(at));
	};

	// A file with this name goes back into the Liked Songs. Exportify writes it with a line between the words.
	const LIKED_FILE = /^liked[ _]songs$/i;

	function filesOf(backup, format) {
		const ending = format === "csv" ? "csv" : "txt";
		const used = new Set();
		const files = [];
		const put = (path, content) => {
			const base = path.map(fileName).join("/");
			let name = `${base}.${ending}`;
			for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i}).${ending}`;
			used.add(name.toLowerCase());
			files.push({ name, content });
		};
		const songs = format === "csv" ? songSheet : lines;
		const saved = format === "csv" ? savedSheet : lines;
		if (backup.liked) put(["Liked Songs"], songs(backup.liked));
		for (const [kind, items] of Object.entries(backup.saved)) put([KINDS[kind].name], saved(items));
		for (const list of backup.playlists) put([...folderPath(backup.folders, list.folder), LIKED_FILE.test(fileName(list.name)) ? `${list.name} (playlist)` : list.name], songs(list.songs));
		return files;
	}

	const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
		for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
		return n >>> 0;
	});

	function crc(bytes) {
		let sum = 0xffffffff;
		for (const byte of bytes) sum = crcTable[(sum ^ byte) & 255] ^ (sum >>> 8);
		return (sum ^ 0xffffffff) >>> 0;
	}

	function zip(files) {
		const encoder = new TextEncoder();
		const now = new Date();
		const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		const parts = [];
		const index = [];
		let at = 0;
		let indexSize = 0;
		for (const file of files) {
			const name = encoder.encode(file.name);
			const content = encoder.encode(file.content);
			// The same 26 bytes stand in front of the file and in the index: UTF-8 names, not packed.
			const about = new DataView(new ArrayBuffer(26));
			[[0, 20], [2, 0x800], [4, 0], [6, time], [8, date], [22, name.length], [24, 0]].forEach(([to, value]) => about.setUint16(to, value, true));
			[[10, crc(content)], [14, content.length], [18, content.length]].forEach(([to, value]) => about.setUint32(to, value, true));
			parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), about.buffer, name, content);
			const where = new DataView(new ArrayBuffer(14));
			where.setUint32(10, at, true);
			index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), about.buffer, where.buffer, name);
			at += 30 + name.length + content.length;
			indexSize += 46 + name.length;
		}
		const end = new DataView(new ArrayBuffer(22));
		end.setUint32(0, 0x06054b50, true);
		end.setUint16(8, files.length, true);
		end.setUint16(10, files.length, true);
		end.setUint32(12, indexSize, true);
		end.setUint32(16, at, true);
		return new Blob([...parts, ...index, end.buffer], { type: "application/zip" });
	}

	function saveFile(blob, name) {
		const url = URL.createObjectURL(blob);
		const link = el("a", "", { href: url, download: name, hidden: true });
		document.body.append(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
	}

	function saveBackup(backup, format) {
		const now = new Date();
		const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
		if (format === "full") {
			const name = `Full Account Backup ${today}.json`;
			saveFile(new Blob([JSON.stringify(backup, null, "\t")], { type: "application/json" }), name);
			return name;
		}
		const files = filesOf(backup, format);
		if (files.length > 65000) throw new Error("too many files for one ZIP");
		const [only] = files;
		const name = files.length === 1 ? only.name.split("/").pop() : `Full Account Backup ${today}.zip`;
		saveFile(files.length === 1 ? new Blob([only.content], { type: "text/plain;charset=utf-8" }) : zip(files), name);
		return name;
	}

	/* ---------- opening a backup ---------- */

	// Mistakes that are explained to the person in front of the screen.
	class Unusable extends Error {}

	function table(content) {
		const rows = [[]];
		let value = "";
		let quoted = false;
		const close = () => {
			rows.at(-1).push(value);
			value = "";
		};
		for (let i = 0; i < content.length; i++) {
			const letter = content[i];
			if (quoted) {
				if (letter !== '"') value += letter;
				else if (content[i + 1] === '"') value += content[++i];
				else quoted = false;
			} else if (letter === '"' && !value) quoted = true;
			else if (letter === ",") close();
			else if (letter === "\n") {
				close();
				rows.push([]);
			} else if (letter !== "\r") value += letter;
		}
		close();
		return rows.filter((row) => row.some(Boolean));
	}

	// CSV files from here, from Exportify and from others that write the Spotify address of each song.
	function fromSheet(content, name) {
		const [head = [], ...rows] = table(content);
		const at = head.findIndex((title) => /^(?:(?:spotify|track|episode)[ _-]?)?(?:track[ _-]?)?(?:uri|id|url)$/i.test(title.trim()));
		if (at < 0) throw new Unusable(`${name} has no column with Spotify addresses`);
		// The library files from here. In other files an episode is part of a playlist.
		const library = head.join() === SAVED_HEAD.join();
		const title = name.replace(/\.csv$/i, "");
		const isLiked = LIKED_FILE.test(title);
		const dates = head.findIndex((one) => /^added[ _]at$/i.test(one.trim()));
		const songs = [];
		const saved = {};
		for (const row of rows) {
			const value = (row[at] ?? "").trim().replace(/^https:\/\/open\.spotify\.com\/(?:intl-\w+\/)?(\w+)\/(\w+).*$/, "spotify:$1:$2");
			const uri = /^[A-Za-z0-9]{22}$/.test(value) ? `spotify:track:${value}` : value;
			const kind = SAVED.exec(uri)?.[1];
			if (kind && (library || isLiked)) (saved[kind] ??= []).push({ uri, added: day(row[dates]) });
			else if (SONG.test(uri)) songs.push(isLiked ? { uri, added: day(row[dates]) } : { uri });
			else if (kind) (saved[kind] ??= []).push({ uri });
		}
		if (!songs.length && !Object.keys(saved).length) throw new Unusable(`${name} has no songs in it`);
		if (isLiked) return { account: {}, liked: songs, saved, folders: [], playlists: [] };
		// The file doesn't say which playlist it was, so its name has to do to find the copy again.
		return { account: {}, liked: null, saved, folders: [], playlists: songs.length ? [{ uri: `csv:${title}`, name: title, description: "", own: true, public: false, folder: null, songs }] : [] };
	}

	const picture = (value) => (typeof value === "string" && value.length < BIGGEST_PICTURE * 1.4 && PICTURE.test(value) ? value : "");

	function accountFrom(value) {
		const from = value && typeof value === "object" ? value : {};
		const list = (items) => (Array.isArray(items) ? items.filter((one) => one && typeof one === "object") : []);
		const account = {};
		const name = text(from.name).trim().slice(0, 100);
		if (name) account.name = name;
		if (picture(from.picture)) account.picture = from.picture;
		const follows = list(from.follows).filter(({ uri }) => PERSON.test(uri)).map(({ uri }) => ({ uri }));
		if (follows.length) account.follows = follows;
		const choices = list(from.settings).filter(({ id, key, value: to }) => text(id) && !PRIVATE.test(`${id} ${text(key)}`) && simple(to)).map(({ id, key, value: to }) => ({ id, key: text(key), value: to }));
		if (choices.length) account.settings = choices;
		const gains = Object.entries(from.equalizer?.gains ?? {}).filter(([, gain]) => Number.isFinite(gain)).map(([key, gain]) => [key, Math.min(12, Math.max(-12, gain))]);
		if (gains.length) account.equalizer = { on: typeof from.equalizer.on === "boolean" ? from.equalizer.on : null, preset: text(from.equalizer.preset), name: text(from.equalizer.name), gains: Object.fromEntries(gains) };
		account.sets = {};
		for (const [set, { fits }] of Object.entries(SETS)) {
			const uris = Array.isArray(from.sets?.[set]) ? from.sets[set].filter((uri) => typeof uri === "string" && fits.test(uri)) : [];
			if (uris.length) account.sets[set] = [...new Set(uris)];
		}
		return account;
	}

	// Only what fits is taken from a file, whoever wrote it.
	function fromBackup(content, name) {
		let file;
		try {
			file = JSON.parse(content);
		} catch {
			throw new Unusable(`${name} is damaged or not a backup`);
		}
		if (file?.app !== NAME || !Number.isInteger(file.format)) throw new Unusable(`${name} isn't a backup from ${NAME}`);
		if (file.format > FILE_FORMAT) throw new Unusable(`${name} needs a newer version of ${NAME}`);
		const list = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === "object") : []);
		const songs = (value) => list(value).filter(({ uri }) => typeof uri === "string" && SONG.test(uri)).map(({ uri, added }) => ({ uri, added: text(added) }));
		const folders = list(file.folders).map(({ uri, name: title, parent }, at) => ({
			uri: text(uri),
			name: text(title) || "Folder",
			// A folder always comes after the one it is in, so there can't be a circle.
			parent: Number.isInteger(parent) && parent >= 0 && parent < at ? parent : null,
		}));
		// An episode among the Liked Songs would make Spotify refuse all that are sent with it.
		const isEpisode = ({ uri }) => uri.startsWith("spotify:episode:");
		const liked = Array.isArray(file.liked) ? songs(file.liked) : null;
		const saved = {};
		for (const kind of Object.keys(KINDS)) {
			const items = list(file.saved?.[kind]).filter(({ uri }) => typeof uri === "string" && SAVED.exec(uri)?.[1] === kind).map(({ uri, added }) => ({ uri, added: text(added) }));
			if (kind === "episode") items.push(...(liked ?? []).filter(isEpisode));
			if (items.length) saved[kind] = items;
		}
		return {
			account: accountFrom(file.account),
			liked: liked?.filter((one) => !isEpisode(one)) ?? null,
			saved,
			folders,
			playlists: list(file.playlists).map((one) => ({
				uri: PLAYLIST.test(one.uri) ? one.uri : "",
				name: text(one.name) || "Playlist",
				description: text(one.description),
				own: one.own !== false,
				public: one.public === true,
				folder: Number.isInteger(one.folder) && folders[one.folder] ? one.folder : null,
				songs: songs(one.songs),
				cover: picture(one.cover),
			})),
		};
	}

	async function openFiles(files) {
		const all = { account: {}, liked: null, saved: {}, folders: [], playlists: [] };
		const sheets = new Map();
		for (const file of files) {
			if (file.size > BIGGEST) throw new Unusable(`${file.name} is too big for a backup`);
			if (/\.zip$/i.test(file.name)) throw new Unusable("Unzip the file first, then choose the CSV files in it");
			const content = (await file.text()).replace(/^\ufeff/, "");
			const one = /\.csv$/i.test(file.name) ? fromSheet(content, file.name) : fromBackup(content, file.name);
			// Files from two folders can have the same name.
			for (const list of one.playlists.filter(({ uri }) => uri.startsWith("csv:"))) {
				const times = (sheets.get(list.uri) ?? 0) + 1;
				sheets.set(list.uri, times);
				if (times > 1) list.uri += ` (${times})`;
			}
			const moved = all.folders.length;
			const move = (at) => (at === null ? null : at + moved);
			// With several backups the last one has the profile. Lists are put together.
			const { follows: before = [], sets = {} } = all.account;
			const { follows = [], sets: more = {} } = one.account;
			Object.assign(all.account, one.account, { sets: { ...sets } });
			for (const [set, uris] of Object.entries(more)) all.account.sets[set] = [...new Set([...(sets[set] ?? []), ...uris])];
			const people = new Map([...before, ...follows].map((person) => [person.uri, person]));
			if (people.size) all.account.follows = [...people.values()];
			all.folders.push(...one.folders.map((folder) => ({ ...folder, parent: move(folder.parent) })));
			all.playlists.push(...one.playlists.map((list) => ({ ...list, folder: move(list.folder) })));
			if (one.liked) all.liked = [...(all.liked ?? []), ...one.liked];
			for (const [kind, items] of Object.entries(one.saved)) all.saved[kind] = [...(all.saved[kind] ?? []), ...items];
		}
		all.playlists.forEach((list, at) => (list.key = `list ${at}`));
		if (!all.playlists.length && !all.liked?.length && !Object.keys(all.saved).length && !all.folders.length && !rowsOfAccount(all.account).length) throw new Unusable("There is nothing in this backup");
		return all;
	}

	/* ---------- restoring ---------- */

	function counted(uris) {
		const counts = new Map();
		for (const uri of uris) counts.set(uri, (counts.get(uri) ?? 0) + 1);
		return counts;
	}

	// A "no" to these songs themselves. Anything else can be a bad connection or too many questions.
	const isRefusal = (error) => ([400, 404, 422].includes(error?.status) || /\binvalid\b/i.test(error?.message));

	// A late answer can still do its work, so nothing is sent again before it's there.
	async function settled(sent, job) {
		const over = sent.then(() => true, () => true);
		for (let i = 0; i < 60; i++) {
			if (await Promise.race([over, pause(1000).then(() => false)])) return;
			job.check();
		}
		throw new Error("Spotify didn't answer");
	}

	// Adds everything in small parts. When Spotify refuses a part, it is halved until only the song it
	// doesn't want is left out. "list" reads a playlist, so after an error it is known which songs did
	// arrive and nothing goes in twice. The library needs none, there a second time changes nothing.
	async function addAll(uris, add, list, job, seen) {
		const refused = [];
		let before = list && counted(await list.all());
		let length = list && [...before.values()].reduce((sum, count) => sum + count, 0);
		let inARow = 0;
		async function arrived(part) {
			if (!list) return [];
			// Reading all of a long playlist takes a while, and mostly nothing arrived. The number only tells
			// that after a real look: Spotify can say yes to songs and leave some out.
			if (length !== null && (await tryAgain(list.count, job)) === length) return [];
			const uris = await list.all();
			const now = counted(uris);
			length = uris.length;
			const there = [];
			for (const uri of part) {
				const had = (before.get(uri) ?? 0) + there.filter((one) => one === uri).length;
				if ((now.get(uri) ?? 0) > had) there.push(uri);
			}
			before = now;
			return there;
		}
		async function put(part) {
			job.check();
			let sure = false;
			for (let i = 0; i < 2; i++) {
				let sent = null;
				try {
					sent = Promise.resolve(add(part));
					await timed(sent, 60000);
					if (list) {
						for (const uri of part) before.set(uri, (before.get(uri) ?? 0) + 1);
						length = null;
					}
					inARow = 0;
					return seen(part.length);
				} catch (error) {
					job.check();
					if (isRefusal(error)) {
						sure = true;
						break;
					}
					if (list && sent) await settled(sent, job);
					await pause(1500);
					const went = counted(await arrived(part));
					const left = part.filter((uri) => !takeOne(went, uri));
					if (left.length < part.length) {
						seen(part.length - left.length);
						part = left;
						i = -1;
					}
					if (!part.length) return;
				}
			}
			if (part.length > 1) {
				const half = Math.ceil(part.length / 2);
				await put(part.slice(0, half));
				return put(part.slice(half));
			}
			refused.push(part[0]);
			// Many in a row can be songs that are all gone, or Spotify not taking anything right now.
			if (!sure && ++inARow % 8 === 0 && (inARow >= 40 || !(await answers()))) throw new Error("Spotify doesn't take any more right now");
			seen(1);
		}
		for (let at = 0; at < uris.length; at += PAGE) await put(uris.slice(at, at + PAGE));
		return refused;
	}

	const answers = () => timed(Promise.resolve().then(() => api.LibraryAPI.getTracks({ offset: 0, limit: 1 })), 15000).then((page) => Array.isArray(page?.items), () => false);

	// Spotify can say yes to a song it doesn't have any more and leave it out, so it is read again.
	// New things can take a moment to show up. When it can't be read, nobody knows, and null comes back.
	async function notThere(uris, read, job) {
		for (let i = 1; uris.length; i++) {
			let left;
			try {
				const now = counted(await read());
				left = uris.filter((uri) => !takeOne(now, uri));
			} catch (error) {
				job.check();
				console.warn(`[${NAME}] reading it again:`, error);
				return null;
			}
			if (!left.length || i >= 5) return left;
			job.check();
			await pause(400 * 2 ** (i - 1));
		}
		return [];
	}

	function takeOne(counts, uri) {
		const count = counts.get(uri) ?? 0;
		if (count) counts.set(uri, count - 1);
		return count > 0;
	}

	// Each one once, oldest first. Without a date, the order in the backup counts: newest first.
	function withTimes(items) {
		const now = Math.floor(Date.now() / 1000);
		const all = items.map(({ uri, added }, at) => {
			const time = Math.floor(Date.parse(added) / 1000);
			return { uri, at, time: time > 0 ? Math.min(time, now) : now - at };
		});
		all.sort((a, b) => a.time - b.time || b.at - a.at);
		const had = new Set();
		return all.filter(({ uri }) => !had.has(uri) && had.add(uri));
	}

	async function restore(backup, picked, job, progress) {
		owner = "";
		const results = [];
		const lists = backup.playlists.filter(({ key }) => picked.has(key));
		const empty = picked.has("folders") ? emptyFolders(backup) : [];
		const saved = Object.entries(backup.saved).filter(([kind]) => picked.has(kind));
		const { account } = backup;
		const profile = PROFILE.filter((key) => picked.has(key) && account[key]);
		const sets = Object.entries(account.sets ?? {}).filter(([set]) => picked.has(set));
		const total = profile.reduce((sum, key) => sum + (key === "follows" ? account.follows.length : 1), 0) + sets.reduce((sum, [, uris]) => sum + uris.length, 0) + lists.reduce((sum, { songs }) => sum + songs.length + 1, 0) + empty.length + (picked.has("liked") ? backup.liked.length : 0) + saved.reduce((sum, [, items]) => sum + items.length, 0);
		let done = 0;
		const step = (name, count) => {
			done += count;
			progress(`Restoring ${name}`, total ? Math.min(1, done / total) : null);
		};
		const part = async (name, action) => {
			job.check();
			step(name, 0);
			try {
				results.push({ name, ok: true, ...(await action()) });
			} catch (error) {
				if (error instanceof Stopped) throw error;
				console.warn(`[${NAME}] restoring ${name}:`, error);
				results.push({ name, ok: false, text: "Couldn't be restored" });
			}
		};
		const outcome = (added, there, refused, unit, sure = true) => ({
			ok: !refused && sure,
			text: [added || !(there || refused) ? `${many(added, unit)} added` : "", there ? `${there.toLocaleString("en-US")} already there` : "", refused ? `${refused.toLocaleString("en-US")} not accepted` : "", sure ? "" : "couldn't be checked"].filter(Boolean).join(", "),
		});
		// Adds what is missing and looks if it arrived. Here a second time changes nothing, so it needs no counting.
		const addMissing = async (wanted, read, add, name, unit) => {
			const there = new Set(await read());
			const missing = wanted.filter((uri) => !there.has(uri));
			step(name, wanted.length - missing.length);
			const refused = new Set(await addAll(missing, add, null, job, (count) => step(name, count)));
			const lost = await notThere(missing.filter((uri) => !refused.has(uri)), read, job);
			const not = refused.size + (lost?.length ?? 0);
			return outcome(missing.length - not, wanted.length - missing.length, not, unit, !!lost);
		};
		const addToLibrary = async (items, set, read, name, unit) => {
			const all = withTimes(items);
			const times = new Map(all.map((one) => [one.uri, one]));
			step(name, items.length - all.length);
			const dated = new Set(items.filter(({ added }) => Date.parse(added) > 0).map(({ uri }) => uri));
			let today = false;
			// Asked for here, so the first part doesn't lose time with it. Without an answer each part asks again.
			await whose(job).catch(() => job.check());
			const add = async (part) => {
				try {
					const username = await whose(job);
					// Short enough to leave time for the ordinary way, because a part gets a minute for both.
					await tryAgain(() => saveWithDates(username, set, part.map((uri) => times.get(uri))), job, 2, 15000);
				} catch (error) {
					job.check();
					console.warn(`[${NAME}] saving ${name} with their dates:`, error);
					// The ordinary way gives them today's date.
					await api.LibraryAPI.add({ uris: part, silent: true });
					today ||= part.some((uri) => dated.has(uri));
				}
			};
			const result = await addMissing(all.map(({ uri }) => uri), read, add, name, unit);
			return today ? { ok: false, text: `${result.text}, with today's date` } : result;
		};

		const addToSet = async (set, uris) => {
			const { name, unit } = SETS[set];
			// A playlist that was made again has another address now.
			if (uris.some((uri) => PLAYLIST.test(uri))) await whose(job);
			const wanted = [...new Set(uris.map((uri) => copyOf(uri) ?? uri))];
			step(name, uris.length - wanted.length);
			return addMissing(wanted, () => readSet(set, job), (part) => api.CollectionPlatformAPI.add(set, part), name, unit);
		};

		try {
			for (const key of profile) {
				await part(PARTS[key].name, async () => {
					const result = await PARTS[key].restore(account[key], job, addMissing);
					step(PARTS[key].name, key === "follows" ? 0 : 1);
					return result;
				});
			}
			if (picked.has("liked")) {
				const read = async () => (await readAll((page) => api.LibraryAPI.getTracks(page), job)).items.map(({ uri }) => uri);
				await part("Liked Songs", () => addToLibrary(backup.liked, "collection", read, "Liked Songs", SONGS));
			}
			for (const [kind, items] of saved) {
				const { name, unit, set } = KINDS[kind];
				const read = async () => (await (kind === "episode" ? readEpisodes(job) : readAll((page) => api.LibraryAPI.getContents(page), job))).items.map(({ uri }) => uri);
				await part(name, () => addToLibrary(items, set, read, name, unit));
			}
			if (lists.length || empty.length) {
				await restoreLists(backup, lists, empty, job, step, part, outcome).catch((error) => {
					if (error instanceof Stopped) throw error;
					console.warn(`[${NAME}] restoring playlists:`, error);
					results.push({ name: "Playlists", ok: false, text: "Couldn't be restored" });
				});
			}
			for (const [set, uris] of sets) await part(SETS[set].name, () => addToSet(set, uris));
		} catch (error) {
			if (!(error instanceof Stopped)) throw error;
			return { results, stopped: true };
		}
		return { results, stopped: false };
	}

	const PARTS = {
		name: {
			name: "Profile name",
			async restore(name, job) {
				const { username, displayName } = await readUser(job);
				if (displayName === name) return { text: "Already set" };
				await setName(username, name);
				return { text: `Changed to ${name}` };
			},
		},
		picture: {
			name: "Profile picture",
			async restore(picture, job) {
				const { username } = await readUser(job);
				job.check();
				await setPicture(username, picture);
				return { text: "Changed" };
			},
		},
		follows: {
			name: "People you follow",
			async restore(people, job, addMissing) {
				const { username } = await readUser(job);
				const uris = [...new Set(people.map(({ uri }) => uri))].filter((uri) => uri !== `spotify:user:${username}`);
				return addMissing(uris, async () => (await readFollows(username, job)).map(({ uri }) => uri), (some) => api.FollowAPI.followUsers(some), "People you follow", PEOPLE);
			},
		},
		settings: {
			name: "Spotify settings",
			async restore(choices, job) {
				if (!api.SettingsAPI) throw new Error("no settings");
				const here = settingsIn(api.SettingsAPI);
				let changed = 0;
				let same = 0;
				let refused = 0;
				for (const { id, key, value } of choices) {
					job.check();
					const at = (here.find((one) => one.id === id) ?? here.find((one) => key && one.key === key))?.at;
					const now = at ? await valueOf(at) : null;
					if (now === value) same++;
					else if (typeof now === typeof value && (await setTo(at, value))) changed++;
					else {
						refused++;
						console.warn(`[${NAME}] setting ${id} stays as it is`);
					}
				}
				return {
					// Some only work with Premium or on another kind of computer. That is no reason to worry.
					ok: changed + same > 0,
					text: [changed ? `${changed} changed, restart Spotify` : "", same ? `${same} already set` : "", refused ? `${refused} not available` : ""].filter(Boolean).join(", "),
				};
			},
		},
		equalizer: {
			name: "Equalizer",
			async restore({ on, preset, gains }, job) {
				const eq = api.EqualizerAPI;
				if (!(await quick(() => eq.isSupported(), job))) throw new Error("no equalizer");
				const now = async () => gainsOf(await quick(() => eq.getActivePreset(), job));
				const wrong = (bands) => Object.entries(gains).filter(([key, gain]) => key in bands && Math.abs(bands[key] - gain) > 0.05);
				const bands = await now();
				if (!Object.keys(gains).some((key) => key in bands)) throw new Error("other bands");
				if (wrong(bands).length) {
					// The preset by its name first, so it is picked in the menu too. Your own one is set band by band.
					if (preset) await timed(Promise.resolve().then(() => eq.setActivePreset(preset)), 8000).catch(() => {});
					for (const [key, gain] of wrong(await now())) await timed(Promise.resolve(eq.setFilterGain(key, gain)), 8000);
				}
				if (on !== null) await timed(Promise.resolve(eq.setEnabledState(on)), 8000);
				return { text: on === false ? "Set, turned off" : "Set" };
			},
		},
	};

	// Spotify keeps quiet about a value it doesn't take, so it is read again.
	async function setTo(at, value) {
		try {
			await timed(Promise.resolve().then(() => at.setValue(value)), 8000);
		} catch {
			return false;
		}
		for (let i = 0; i < 6; i++) {
			if ((await valueOf(at)) === value) return true;
			await pause(250);
		}
		return false;
	}

	// Spotify's own error is the same for a playlist that is gone and for a bad connection. Its server knows.
	async function isGone(uri) {
		const status = await timed(Promise.resolve().then(() => api.RequestBuilder.build().withHost(SERVICE).withPath(`/playlist/v2/playlist/${uri.split(":")[2]}/metadata`).withEndpointIdentifier("/playlist/v2/playlist/{id}/metadata").send())).then((answer) => answer?.status, (error) => error?.status);
		return [403, 404, 410, 451].includes(status);
	}

	// What a new playlist gets besides its songs, and what is said when that didn't work.
	const DETAILS = {
		// New playlists can show up on the profile. This one is only public if it was before.
		public: { name: "privacy setting", wanted: () => true, set: (uri, list, job) => tryAgain(() => api.RootlistAPI.setPublishedState(uri, list.public), job, 2) },
		description: { name: "description", wanted: (list) => !!list.description, set: (uri, list, job) => tryAgain(() => api.PlaylistAPI.setAttributes(uri, { description: list.description }), job, 2) },
		cover: { name: "cover", wanted: (list) => !!list.cover, set: (uri, list) => setCover(uri, list.cover) },
	};

	async function finish(uri, list, still, job) {
		const left = still.filter((key) => DETAILS[key]?.wanted(list));
		for (const key of [...left]) {
			job.check();
			try {
				await DETAILS[key].set(uri, list, job);
				left.splice(left.indexOf(key), 1);
				rememberCopy(list.uri, uri, left);
			} catch (error) {
				job.check();
				console.warn(`[${NAME}] ${DETAILS[key].name} of ${list.name}:`, error);
			}
		}
		return left.length > 1 ? ", without some details" : left.length ? `, without its ${DETAILS[left[0]].name}` : "";
	}

	// Spotify can take too long to say where a new playlist is. A late answer still counts, so the next restore
	// goes on with that playlist and doesn't make another one.
	const creating = new Map();
	function newPlaylist(list, after) {
		const who = owner;
		const key = `${who} ${list.uri}`;
		let sent = list.uri ? creating.get(key) : null;
		if (!sent) {
			sent = Promise.resolve(api.RootlistAPI.createPlaylist(list.name, { after }))
				.then((uri) => {
					if (uri) rememberCopy(list.uri, uri, Object.keys(DETAILS), who);
					return uri;
				})
				.finally(() => creating.delete(key));
			sent.catch(() => {});
			if (list.uri) creating.set(key, sent);
		}
		return timed(sent);
	}

	async function restoreLists(backup, lists, empty, job, step, part, outcome) {
		// Without knowing whose copies to look for, everything could be made a second time.
		await whose(job);
		const now = flat(await tryAgain(() => api.RootlistAPI.getContents(), job));
		const mine = new Map(now.playlists.map((list) => [list.uri, list]));
		const folders = new Map();
		const made = new Set();

		// The folder from the backup if it is still there, otherwise a new one with its name.
		async function folderFor(at) {
			if (at === null) return null;
			if (folders.has(at)) return folders.get(at);
			const { uri, name, parent } = backup.folders[at];
			const inside = await folderFor(parent);
			const parentOf = (folder) => now.folders[folder.parent]?.uri ?? null;
			const same = now.folders.find((folder) => uri && folder.uri === uri);
			let found = (same ?? now.folders.find((folder) => folder.name === name && parentOf(folder) === inside))?.uri;
			if (!found) {
				job.check();
				found = (await timed(api.RootlistAPI.createFolder(name, { after: inside ? { uri: inside } : "end" })))?.uri;
				if (!found) throw new Error("no folder came back");
				made.add(at);
			}
			folders.set(at, found);
			return found;
		}

		// New folders go to the end, so the outer ones are made in the order of the backup, before anything goes into them.
		let outerDone = false;
		async function outerFolders() {
			if (outerDone) return;
			outerDone = true;
			const outer = new Set();
			for (let at of [...lists.map(({ folder }) => folder), ...empty]) {
				while (at !== null && backup.folders[at].parent !== null) at = backup.folders[at].parent;
				if (at !== null) outer.add(at);
			}
			for (const at of [...outer].sort((a, b) => a - b)) {
				try {
					await folderFor(at);
				} catch {
					// It's tried again, and told, with what goes into it.
					job.check();
				}
			}
		}

		async function songsOf(uri) {
			const { items, missing } = await readAll((page) => api.PlaylistAPI.getContents(uri, page), job);
			// Without all of them it isn't known what is missing, and songs would go in twice.
			if (missing) throw new Error("not every song could be read");
			return items.map((item) => item.uri);
		}

		// "whole" is every song that should be in it in the end.
		async function fill(uri, songs, name, there, whole) {
			const count = async () => {
				const total = (await api.PlaylistAPI.getContents(uri, { offset: 0, limit: 1 }))?.totalLength;
				if (!Number.isFinite(total)) throw new Error("no count came back");
				return total;
			};
			const refused = await addAll(
				songs,
				(some) => api.PlaylistAPI.add(uri, some, { after: "end" }, { silent: true }),
				{ all: () => songsOf(uri), count },
				job,
				(some) => step(name, some)
			);
			const no = counted(refused);
			const sent = whole.filter((uri) => !takeOne(no, uri));
			// The number of songs alone can be right by accident, when something else was added at the same time.
			const lost = songs.length ? await notThere(sent, () => songsOf(uri), job) : [];
			const not = refused.length + (lost?.length ?? 0);
			return outcome(songs.length - not, there, not, SONGS, !!lost);
		}

		async function follow({ uri }, after) {
			const about = await tryAgain(() => api.PlaylistAPI.getMetadata(uri, {}), job, 2).catch(() => null);
			job.check();
			if (!about?.name) {
				if (about || (await isGone(uri))) return false;
				throw new Error("it can't be read right now");
			}
			await timed(api.RootlistAPI.add([uri], { after }));
			// Spotify keeps quiet when this fails.
			if (!flat(await tryAgain(() => api.RootlistAPI.getContents(), job)).playlists.some((list) => list.uri === uri)) throw new Error("Spotify didn't add it");
			return true;
		}

		// New ones go right after their folder's name, so the ones in folders come in from last to first.
		const order = [...lists.filter(({ folder }) => folder === null), ...lists.filter(({ folder }) => folder !== null).reverse()];
		for (const list of order) {
			await part(list.name, async () => {
				step(list.name, 1);
				const songs = list.songs.map(({ uri }) => uri);
				const found = mine.get(copyOf(list.uri)) ?? mine.get(list.uri);
				// Following the one in the old account isn't enough, because it goes away with that account.
				const still = list.own && !found?.own ? null : found;
				if (still && !still.own) {
					step(list.name, songs.length);
					return { text: "Still in your library" };
				}
				if (still) {
					// A song can be in a playlist more than once.
					const now = await songsOf(still.uri);
					const there = counted(now);
					const missing = songs.filter((uri) => !takeOne(there, uri));
					step(list.name, songs.length - missing.length);
					const without = still.uri === copyOf(list.uri) ? await finish(still.uri, list, unfinished(list.uri), job) : "";
					const result = await fill(still.uri, missing, list.name, songs.length - missing.length, songs);
					return { ok: result.ok && !without, text: `${result.text}${without}` };
				}
				if (list.folder !== null) await outerFolders();
				const folder = await folderFor(list.folder);
				const after = folder ? { uri: folder } : "end";
				if (!list.own && list.uri && (await follow(list, after))) {
					mine.set(list.uri, { ...list, own: false });
					step(list.name, songs.length);
					return { text: "Back in your library" };
				}
				job.check();
				const uri = await newPlaylist(list, after);
				if (!uri) throw new Error("no playlist came back");
				// The same playlist can be in the next backup that was opened with this one.
				mine.set(uri, { ...list, uri, own: true });
				const without = await finish(uri, list, Object.keys(DETAILS), job);
				const result = await fill(uri, songs, list.name, 0, songs);
				return { ok: result.ok && !without, text: `New playlist, ${result.text}${without}` };
			});
		}
		if (!empty.length) return;
		await part(FOLDERS, async () => {
			let failed = 0;
			await outerFolders();
			// The ones inside others go right after the name of the outer one, so the last comes first.
			for (const at of [...empty].reverse()) {
				try {
					await folderFor(at);
				} catch (error) {
					job.check();
					failed++;
					console.warn(`[${NAME}] folder ${backup.folders[at].name}:`, error);
				}
				step(FOLDERS, 1);
			}
			const added = empty.filter((at) => made.has(at)).length;
			return outcome(added, empty.length - added - failed, failed, ["folder", "folders"]);
		});
	}

	/* ---------- the window ---------- */

	const style = el("style");
	style.textContent = `
.fab-window {
	box-sizing: border-box; width: min(560px, calc(100vw - 32px)); height: min(720px, calc(100vh - 32px)); margin: auto; padding: 24px; border: 0;
	border-radius: 8px; overflow: hidden; background: var(--spice-card); color: var(--spice-text); font-size: .875rem; line-height: 1.4;
	box-shadow: 0 16px 24px rgba(0, 0, 0, .35), 0 6px 8px rgba(0, 0, 0, .25); user-select: none;
}
.fab-window[open] { display: flex; flex-direction: column; gap: 16px; }
.fab-window:focus { outline: none; }
.fab-window::backdrop { background: rgba(0, 0, 0, .6); }
.fab-window [hidden] { display: none !important; }
.fab-window h2 { flex: 1; margin: 0; font-size: 1.25rem; font-weight: 700; }
.fab-window p { margin: 0; color: var(--spice-subtext); font-size: .8125rem; }
.fab-window button { border: 0; font: inherit; cursor: pointer; }
.fab-window :focus-visible { outline: 2px solid var(--spice-text); outline-offset: 2px; }
.fab-bar { display: flex; align-items: center; gap: 12px; }
.fab-close { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-radius: 50%; background: none; color: var(--spice-subtext); }
.fab-close:hover { background: rgba(var(--spice-rgb-text), .1); color: var(--spice-text); }
.fab-choice { display: flex; gap: 2px; padding: 2px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .07); }
.fab-choice button { flex: 1; min-height: 32px; padding: 0 8px; border-radius: 4px; background: none; color: var(--spice-subtext); white-space: nowrap; }
.fab-choice button:hover { color: var(--spice-text); }
.fab-choice button[aria-pressed="true"] { background: rgba(var(--spice-rgb-text), .16); color: var(--spice-text); font-weight: 700; }
.fab-find { flex: 1; min-width: 0; height: 32px; box-sizing: border-box; padding: 0 12px; border: 0; border-radius: 4px; background: rgba(var(--spice-rgb-text), .1); color: var(--spice-text); font: inherit; }
.fab-find::placeholder { color: var(--spice-subtext); }
.fab-list { flex: 1; min-height: 0; margin: 0 -8px; padding: 0; overflow-y: auto; list-style: none; }
.fab-list h3 { margin: 12px 8px 4px; color: var(--spice-subtext); font-size: .8125rem; font-weight: 700; }
.fab-row { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 8px; border-radius: 4px; }
label.fab-row { cursor: pointer; }
label.fab-row:hover { background: rgba(var(--spice-rgb-text), .07); }
.fab-row > span:nth-of-type(1) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fab-row small { flex: none; color: var(--spice-subtext); font-size: .8125rem; font-variant-numeric: tabular-nums; }
.fab-row img { flex: none; width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
.fab-row input, .fab-bar input[type="checkbox"] { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--spice-button-active); cursor: pointer; }
.fab-all { display: flex; align-items: center; gap: 8px; cursor: pointer; white-space: nowrap; }
.fab-bad small { color: var(--spice-notification-error, #f15e6c); }
.fab-empty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 0 32px; border-radius: 8px; text-align: center; }
.fab-drop { outline: 1px dashed rgba(var(--spice-rgb-text), .3); }
.fab-drop.fab-over { background: rgba(var(--spice-rgb-text), .1); }
.fab-switch { position: relative; flex: none; width: 40px; height: 22px; padding: 0; border-radius: 11px; background: rgba(var(--spice-rgb-text), .3) !important; transition: background .15s; }
.fab-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .15s; }
.fab-switch[aria-checked="true"] { background: var(--spice-button-active) !important; }
.fab-switch[aria-checked="true"]::after { transform: translateX(18px); }
.fab-options { display: flex; flex-direction: column; gap: 8px; }
.fab-options .fab-bar { justify-content: space-between; min-height: 32px; }
.fab-foot { display: flex; align-items: center; gap: 16px; min-height: 40px; }
.fab-foot > div { flex: 1; min-width: 0; }
.fab-foot p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fab-track { height: 4px; margin-top: 8px; border-radius: 2px; overflow: hidden; background: rgba(var(--spice-rgb-text), .15); }
.fab-track i { display: block; width: 100%; height: 100%; border-radius: 2px; background: var(--spice-button-active); transform-origin: left; transition: transform .2s; }
.fab-window .fab-main, .fab-window .fab-plain { flex: none; min-height: 40px; padding: 0 24px; border-radius: 20px; font-weight: 700; white-space: nowrap; }
.fab-window .fab-main { background: var(--spice-text); color: var(--spice-card); }
.fab-window .fab-main:hover { opacity: .9; }
.fab-window .fab-main:disabled { opacity: .4; cursor: default; }
.fab-window .fab-plain { padding: 0 12px; background: none; color: var(--spice-text); }
@media (prefers-reduced-motion: reduce) { .fab-window * { transition: none !important; } }
`;
	document.head.append(style);
	cleanup.push(() => style.remove());

	const picks = () => ({ rows: null, chosen: new Set(), query: "" });
	const view = {
		tab: "save",
		save: { ...picks(), library: null, error: "" },
		load: { ...picks(), backup: null, error: "", results: null },
		// What is running right now. It goes on when the window is closed.
		work: null,
	};
	let win = null;
	let loading = null;

	const rowsOfAccount = ({ name, picture: image, follows, settings: choices, equalizer, sets = {} }) =>
		[
			name && { id: "name", note: name },
			image && { id: "picture", note: "", image },
			choices?.length && { id: "settings", note: many(choices.length, CHOICES) },
			equalizer && { id: "equalizer", note: equalizer.on === false ? "Off" : equalizer.name || "On" },
			follows?.length && { id: "follows", note: many(follows.length, PEOPLE) },
			...Object.entries(SETS).map(([id, { name: title, unit }]) => sets[id]?.length && { id, name: title, note: many(sets[id].length, unit) }),
		]
			.filter(Boolean)
			.map((row) => ({ name: PARTS[row.id]?.name, group: "Account", full: true, ...row }));

	const FOLDERS = "Empty folders";
	const rowOfFolders = (from) => {
		const { length } = emptyFolders(from);
		return length ? [{ id: "folders", name: FOLDERS, group: "Library", full: true, note: many(length, ["folder", "folders"]) }] : [];
	};

	const rowsOfLibrary = ({ account, liked, saved, playlists, folders }) => [
		...rowsOfAccount(account),
		...(liked ? [{ id: "liked", name: "Liked Songs", group: "Library", note: many(liked, SONGS) }] : []),
		...Object.entries(KINDS).filter(([kind]) => saved[kind].length).map(([kind, { name, unit }]) => ({ id: kind, name, group: "Library", note: many(saved[kind].length, unit) })),
		...rowOfFolders({ folders, playlists }),
		...playlists.map((list) => ({ id: list.uri, name: list.name, group: folderPath(folders, list.folder).join(" / ") || "Playlists", note: list.count === null ? "" : many(list.count, SONGS) })),
	];

	const rowsOfBackup = ({ account, liked, saved, playlists, folders }) => [
		...rowsOfAccount(account),
		...(liked?.length ? [{ id: "liked", name: "Liked Songs", group: "Library", note: many(liked.length, SONGS) }] : []),
		...Object.entries(saved).map(([kind, items]) => ({ id: kind, name: KINDS[kind].name, group: "Library", note: many(items.length, KINDS[kind].unit) })),
		...rowOfFolders({ folders, playlists }),
		...playlists.map((list) => ({ id: list.key, name: list.name, group: folderPath(folders, list.folder).join(" / ") || "Playlists", note: many(list.songs.length, SONGS) })),
	];

	// Only a full backup has room for the profile, the settings and empty folders.
	const offered = (state) => (state.rows ?? []).filter(({ full }) => !full || state !== view.save || settings.format === "full");
	const chosenIn = (state) => new Set(offered(state).map(({ id }) => id).filter((id) => state.chosen.has(id)));

	// Reads the library again each time the window opens. "only" is the one playlist to tick.
	async function refresh(only = null) {
		const job = newJob();
		if (loading) loading.stopped = true;
		loading = job;
		const { save } = view;
		save.error = "";
		save.problems = null;
		save.rows = null;
		draw();
		try {
			const library = await readLibrary(job);
			if (only && !library.playlists.some(({ uri }) => uri === only)) {
				library.playlists.unshift(playlistOf({ ...(await tryAgain(() => api.PlaylistAPI.getMetadata(only, {}), job)), uri: only }));
			}
			job.check();
			save.library = library;
			save.rows = rowsOfLibrary(library);
			save.chosen = new Set(only ? [only] : save.rows.map(({ id }) => id));
			save.query = "";
			if (library.problems.length) save.error = `Couldn't read: ${library.problems.join(", ")}`;
		} catch (error) {
			if (error instanceof Stopped) return;
			console.warn(`[${NAME}] reading the library:`, error);
			save.error = "Your library couldn't be read";
			save.rows = [];
		} finally {
			if (loading === job) loading = null;
		}
		draw();
	}

	// Runs one thing at a time and shows how far it is.
	async function run(action, failed) {
		if (view.work) return;
		const job = newJob();
		const work = { job, text: "Starting", share: null };
		view.work = work;
		draw();
		try {
			await action(job, (now, share) => {
				work.text = now;
				work.share = share;
				win?.progress();
			});
		} catch (error) {
			if (error instanceof Stopped) {
				if (!destroyed) say("Canceled");
			} else {
				console.warn(`[${NAME}]`, error);
				if (!destroyed) say(failed, true);
			}
		} finally {
			view.work = null;
			draw();
		}
	}

	const startBackup = () =>
		run(async (job, progress) => {
			const { library } = view.save;
			const { format } = settings;
			const chosen = chosenIn(view.save);
			// The list can be read again for one playlist while this is running.
			const everything = chosen.size === offered(view.save).length;
			const { backup, problems } = await collect(library, chosen, job, progress);
			job.check();
			// What couldn't be read had no row to tick. Someone who only wants one thing doesn't need to know.
			const unread = library.problems.filter((one) => format === "full" || !library.account.problems.includes(one));
			if (unread.length && (chosen.size > 1 || everything)) problems.unshift(`Couldn't read: ${unread.join(", ")}.`);
			if (!backup.account && !backup.liked && !backup.playlists.length && !backup.folders.length && !Object.keys(backup.saved).length) throw new Error("nothing could be read");
			const name = saveBackup(backup, format);
			view.save.error = problems.length > 1 ? `${problems[0]} And ${many(problems.length - 1, ["more problem", "more problems"])}.` : (problems[0] ?? "");
			view.save.problems = problems;
			change({ last: Date.now() });
			say(problems.length ? `Saved ${name}, but not everything` : `Saved ${name}`, problems.length > 0);
		}, "The backup didn't work");

	const startRestore = () =>
		run(async (job, progress) => {
			const { backup } = view.load;
			const { results, stopped } = await restore(backup, chosenIn(view.load), job, progress);
			view.load.results = results;
			const bad = results.filter(({ ok }) => !ok).length;
			say(stopped ? "Canceled. What is already back stays" : bad ? `Restored, but ${many(bad, ["thing needs", "things need"])} a look` : "Everything is back", bad > 0);
		}, "Restoring didn't work");

	// Of two files picked right after each other, the last one counts, whichever opens first.
	let opening = 0;
	async function choose(files) {
		if (view.work || !files.length) return;
		const { load } = view;
		const mine = ++opening;
		Object.assign(load, picks(), { backup: null, error: "", results: null });
		// A big file takes a moment, and the one before can't be restored any more.
		draw();
		try {
			const backup = await openFiles([...files]);
			if (mine !== opening) return;
			load.backup = backup;
			load.rows = rowsOfBackup(backup);
			load.chosen = new Set(load.rows.map(({ id }) => id));
		} catch (error) {
			if (mine !== opening) return;
			if (!(error instanceof Unusable)) console.warn(`[${NAME}] opening a file:`, error);
			load.error = error instanceof Unusable ? error.message : "The file couldn't be opened";
		}
		draw();
	}

	function lastTime() {
		if (!settings.last) return "No backup made yet";
		const date = new Date(settings.last);
		const today = date.toDateString() === new Date().toDateString();
		return `Last backup: ${today ? "today" : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
	}

	// A search field, "select all" and the rows to tick.
	function pickList(state) {
		const find = el("input", "fab-find", { type: "search", placeholder: "Search", "aria-label": "Search", on: { input: () => ((state.query = find.value), fill(), draw()) } });
		const all = el("input", "", { type: "checkbox", on: { change: () => (shown().forEach(({ id }) => (all.checked ? state.chosen.add(id) : state.chosen.delete(id))), fill(), draw()) } });
		const count = el("span");
		const list = el("div", "fab-list", { role: "group", "aria-label": "What to include" });
		const bar = el("div", "fab-bar", {}, find, el("label", "fab-all", {}, count, all));
		const shown = () => {
			const query = state.query.trim().toLowerCase();
			return offered(state).filter(({ name, group = "" }) => `${name}\n${group}`.toLowerCase().includes(query));
		};
		function fill() {
			const rows = shown();
			const nodes = [];
			let group;
			for (const row of rows) {
				if (row.group !== group) nodes.push(el("h3", "", {}, row.group));
				group = row.group;
				const box = el("input", "", { type: "checkbox", checked: state.chosen.has(row.id), on: { change: () => (box.checked ? state.chosen.add(row.id) : state.chosen.delete(row.id), draw()) } });
				const image = row.image ? [el("img", "", { src: row.image, alt: "" })] : [];
				nodes.push(el("label", "fab-row", { title: row.name }, box, el("span", "", {}, row.name), el("small", "", {}, row.note), ...image));
			}
			list.replaceChildren(...(nodes.length ? nodes : [el("p", "fab-row", {}, state.query ? "Nothing found." : "Your library is empty.")]));
		}
		let filled = null;
		let size = 0;
		return {
			nodes: [bar, list],
			render() {
				bar.hidden = list.hidden = !state.rows;
				if (!state.rows) return void (filled = null);
				const { length } = offered(state);
				if (filled !== state.rows || length !== size) {
					filled = state.rows;
					size = length;
					find.value = state.query;
					fill();
				}
				const rows = shown();
				const picked = rows.filter(({ id }) => state.chosen.has(id)).length;
				count.textContent = `${chosenIn(state).size} of ${length}`;
				all.checked = rows.length > 0 && picked === rows.length;
				all.indeterminate = picked > 0 && picked < rows.length;
				all.setAttribute("aria-label", "Select all");
				for (const box of [all, ...list.querySelectorAll("input")]) box.disabled = !!view.work;
			},
		};
	}

	function choice(title, options, current, pick) {
		const buttons = options.map(([value, name, hint = ""]) => [value, el("button", "", { type: "button", title: hint, on: { click: () => pick(value) } }, name)]);
		return {
			node: el("div", "fab-choice", { role: "group", "aria-label": title }, ...buttons.map(([, button]) => button)),
			render: () => buttons.forEach(([value, button]) => {
				button.setAttribute("aria-pressed", current() === value);
				button.disabled = !!view.work;
			}),
		};
	}

	function openWindow(only = null) {
		if (destroyed) return;
		if (!win) {
			win = makeWindow();
			document.body.append(win.node);
			win.node.showModal();
			win.node.focus({ focusVisible: false });
		}
		const one = typeof only === "string" ? only : null;
		if (one) view.tab = "save";
		// Closing the window stops the reading, so without a list it has to start again, also next to other work.
		else if (view.work && (view.save.rows || (loading && !loading.stopped))) return draw();
		void refresh(one);
	}

	function makeWindow() {
		const tabs = choice("What to do", [["save", "Back up"], ["load", "Restore"]], () => view.tab, (tab) => ((view.tab = tab), draw()));
		const close = el("button", "fab-close", { type: "button", title: "Close", "aria-label": "Close", on: { click: closeWindow } });
		close.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2.47 2.47a.75.75 0 0 1 1.06 0L8 6.94l4.47-4.47a.75.75 0 1 1 1.06 1.06L9.06 8l4.47 4.47a.75.75 0 1 1-1.06 1.06L8 9.06l-4.47 4.47a.75.75 0 0 1-1.06-1.06L6.94 8 2.47 3.53a.75.75 0 0 1 0-1.06z"/></svg>';

		const saveList = pickList(view.save);
		const wait = el("div", "fab-empty", {}, el("p", "", {}, "Reading your library..."));
		const formats = choice("Save as", FORMATS, () => settings.format, (format) => change({ format }));
		const hint = el("p");
		const codes = el("button", "fab-switch", { type: "button", role: "switch", "aria-label": "Add ISRC codes", on: { click: () => change({ isrc: !settings.isrc }) } });
		const covers = el("button", "fab-switch", { type: "button", role: "switch", "aria-label": "Playlist covers", on: { click: () => change({ covers: !settings.covers }) } });
		const coversRow = el("div", "fab-bar", { title: "The pictures you gave your own playlists. Makes the file bigger." }, el("span", "", {}, "Playlist covers"), covers);
		const codesRow = el("div", "fab-bar", { title: "Helps other music services find the exact song. Takes longer." }, el("span", "", {}, "Add ISRC codes"), codes);
		const options = el("div", "fab-options", {}, formats.node, hint, coversRow, codesRow);

		const loadList = pickList(view.load);
		const input = el("input", "", { type: "file", accept: ".json,.csv", multiple: true, hidden: true, on: { change: () => void choose(input.files).finally(() => (input.value = "")) } });
		const chooseFile = () => input.click();
		const over = (on) => (event) => {
			event.preventDefault();
			drop.classList.toggle("fab-over", on);
		};
		const drop = el(
			"div",
			"fab-empty fab-drop",
			{ on: { dragenter: over(true), dragover: over(true), dragleave: over(false), drop: (event) => (over(false)(event), void choose(event.dataTransfer?.files ?? [])) } },
			el("p", "", {}, "Choose a full backup, or CSV files with the Spotify address of each song. You can pick what comes back before anything happens."),
			el("button", "fab-main", { type: "button", on: { click: chooseFile } }, "Choose file")
		);
		const warning = el("p", "", {}, "Your profile, settings and equalizer are replaced. Everything else is only added to.");
		const results = el("div", "fab-list");

		const status = el("p", "", { role: "status" });
		const bar = el("i");
		const track = el("div", "fab-track", {}, bar);
		const other = el("button", "fab-plain", { type: "button", on: { click: chooseFile } }, "Other file");
		const main = el("button", "fab-main", { type: "button", on: { click: act } });

		function act() {
			if (view.work) {
				view.work.job.stopped = true;
				view.work.text = "Canceling";
				draw();
			} else if (view.tab === "save") void startBackup();
			else if (view.load.results) {
				Object.assign(view.load, picks(), { backup: null, results: null });
				draw();
			} else void startRestore();
		}

		const node = el(
			"dialog",
			"fab-window",
			{
				"aria-label": NAME,
				tabIndex: -1,
				on: {
					cancel: (event) => (event.preventDefault(), closeWindow()),
					// Arrives a moment later, when a new window can already be open.
					close: () => win?.node === node && closeWindow(),
					pointerdown: (event) => event.target === node && outside(event) && closeWindow(),
					// Keeps space and the arrows from also controlling the music.
					keydown: (event) => event.key !== "Escape" && event.stopPropagation(),
				},
			},
			el("div", "fab-bar", {}, el("h2", "", {}, NAME), close),
			tabs.node,
			wait,
			...saveList.nodes,
			options,
			drop,
			...loadList.nodes,
			warning,
			results,
			input,
			el("div", "fab-foot", {}, el("div", "", {}, status, track), other, main)
		);

		function outside({ clientX, clientY }) {
			const box = node.getBoundingClientRect();
			return clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom;
		}

		let shownResults = null;
		return {
			node,
			progress() {
				const { work } = view;
				track.hidden = !work;
				if (!work) return;
				status.textContent = status.title = work.job.stopped ? "Canceling" : work.text;
				bar.style.transform = `scaleX(${work.share ?? 0})`;
			},
			render() {
				const { save, load, work } = view;
				const saving = view.tab === "save";
				tabs.render();
				saveList.render();
				loadList.render();
				formats.render();
				codes.setAttribute("aria-checked", settings.isrc);
				codes.disabled = covers.disabled = !!work;
				covers.setAttribute("aria-checked", settings.covers);
				coversRow.hidden = settings.format !== "full";
				codesRow.hidden = settings.format === "text";
				hint.textContent = FORMATS.find(([format]) => format === settings.format)[2];
				wait.hidden = !saving || !!save.rows;
				options.hidden = !saving || !save.rows;
				if (!saving) saveList.nodes.forEach((one) => (one.hidden = true));
				if (saving || load.results) loadList.nodes.forEach((one) => (one.hidden = true));
				drop.hidden = saving || !!load.rows;
				results.hidden = saving || !load.results;
				const ticked = chosenIn(load);
				warning.hidden = saving || !!load.results || !["name", "picture", "settings", "equalizer"].some((id) => ticked.has(id));
				if (load.results && shownResults !== load.results) {
					results.replaceChildren(
						...load.results.map(({ name, ok, text: what }) => el("div", `fab-row${ok ? "" : " fab-bad"}`, { title: name }, el("span", "", {}, name), el("small", "", {}, what)))
					);
				}
				shownResults = load.results;

				main.textContent = work ? "Cancel" : saving ? "Save backup" : load.results ? "Done" : "Restore";
				main.hidden = !work && (saving ? !save.rows : !load.rows);
				main.disabled = work ? work.job.stopped : saving ? !chosenIn(save).size || !save.library : !load.results && !ticked.size;
				other.hidden = saving || !!work || !load.rows || !!load.results;
				status.textContent = (saving ? save.error || lastTime() : load.error) || "";
				status.title = saving && save.problems?.length ? save.problems.join("\n") : status.textContent;
				this.progress();
			},
		};
	}

	function draw() {
		if (!win || destroyed) return;
		win.render();
	}

	function closeWindow() {
		if (!win) return;
		const { node } = win;
		win = null;
		if (node.open) node.close();
		node.remove();
		if (loading) loading.stopped = true;
	}

	/* ---------- the menus ---------- */

	// In the menu under your picture, and on every playlist. The top bar is the backup for versions without it.
	async function addMenu() {
		for (let i = 0; i < 100 && !destroyed && !(Spicetify.Menu?.Item && Spicetify.ContextMenu?.Item); i++) await pause(100);
		if (destroyed) return;
		const open = () => setTimeout(openWindow, 0);
		const item = attempt("menu", () => {
			const one = new Spicetify.Menu.Item(NAME, false, open, ICON);
			one.register();
			return one;
		});
		if (item) cleanup.push(() => item.deregister());
		else {
			const button = attempt("button", () => new Spicetify.Topbar.Button(NAME, ICON, open, false));
			if (button) cleanup.push(() => button.element.remove());
		}
		const onPlaylist = attempt("playlist menu", () => {
			const one = new Spicetify.ContextMenu.Item("Back up playlist", ([uri]) => setTimeout(openWindow, 0, uri), (uris) => uris?.length === 1 && PLAYLIST.test(uris[0]), ICON);
			one.register();
			return one;
		});
		if (onPlaylist) cleanup.push(() => onPlaylist.deregister());
	}

	/* ---------- start ---------- */

	function destroy() {
		if (destroyed) return;
		closeWindow();
		destroyed = true;
		for (const remove of cleanup.splice(0).reverse()) attempt("cleanup", remove);
		if (globalThis.__fullAccountBackup?.destroy === destroy) delete globalThis.__fullAccountBackup;
	}

	globalThis.__fullAccountBackup = { version: VERSION, settings, open: openWindow, destroy };

	void addMenu();
})();
