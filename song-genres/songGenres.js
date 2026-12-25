// NAME: Song Genres
// AUTHOR: Pops
// VERSION: 1.1.0
// DESCRIPTION: Shows the genres of the song you're playing, right under the artist.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"song-genres","name":"Song Genres","version":"1.1.0","files":["songGenres.js"],"icon":"<path fill-rule=\"evenodd\" d=\"M1 2.5A1.5 1.5 0 0 1 2.5 1h5.17c.4 0 .78.16 1.06.44l5.83 5.83a1.5 1.5 0 0 1 0 2.12l-5.17 5.17a1.5 1.5 0 0 1-2.12 0L1.44 8.73A1.5 1.5 0 0 1 1 7.67V2.5zm3.75 3.75a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z\"/>"};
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

(async function songGenres() {
	"use strict";

	while (!(globalThis.Spicetify?.Platform && Spicetify.Player && Spicetify.LocalStorage && document.body && document.head))
		await new Promise((resolve) => setTimeout(resolve, 50));

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__songGenres?.destroy();

	const VERSION = "1.1.0";
	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M1 2.5A1.5 1.5 0 0 1 2.5 1h5.17c.4 0 .78.16 1.06.44l5.83 5.83a1.5 1.5 0 0 1 0 2.12l-5.17 5.17a1.5 1.5 0 0 1-2.12 0L1.44 8.73A1.5 1.5 0 0 1 1 7.67V2.5zm3.75 3.75a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg>`;
	const STORE = "song-genres:settings";
	const WIDGET = '[data-testid="now-playing-widget-v2"], [data-testid="now-playing-widget"], .main-nowPlayingWidget-nowPlaying';
	const ARTIST = '[data-testid="now-playing-widget-v2-byline"], [data-testid="context-item-info-subtitles"], [data-testid="context-item-info-artist"]';
	const TITLE = '[data-testid="context-item-link"], [data-testid="context-item-info-title"], .main-trackInfo-name';
	const PLACES = [
		["line", "Under artist", "On their own line, if there is room."],
		["artist", "After artist", "Next to the artist's name."],
		["title", "After title", "Next to the name of the song."],
	];
	const MOST = 3;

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

	function listen(target, type, handler, options) {
		target.addEventListener(type, handler, options);
		cleanup.push(() => target.removeEventListener(type, handler, options));
	}

	function attempt(what, action) {
		try {
			return action();
		} catch (error) {
			console.warn(`[Song Genres] ${what}:`, error);
			return null;
		}
	}

	/* ---------- settings ---------- */

	const settings = { show: true, place: "line", count: 2 };
	try {
		const saved = JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}");
		if (typeof saved.show === "boolean") settings.show = saved.show;
		if (PLACES.some(([place]) => place === saved.place)) settings.place = saved.place;
		if (Number.isInteger(saved.count) && saved.count >= 1 && saved.count <= MOST) settings.count = saved.count;
	} catch {
		// Unreadable settings fall back to the defaults.
	}

	function change(values) {
		Object.assign(settings, values);
		attempt("settings", () => Spicetify.LocalStorage.set(STORE, JSON.stringify(settings)));
		update();
		draw();
	}

	/* ---------- the genres of a song ---------- */

	// Genre finder: start (shared by Discover Feed, Song Genres and Wallpaper Studio)
	const genreFinder = (() => {
		let stopped = false;
		const mine = new Set();
		const idOf = (uri) => String(uri ?? "").split(":")[2] ?? "";
		const words = (text) => String(text ?? "").replace(/^#/, "").replace(/\s+/g, " ").trim().toLowerCase();

		// Without a connection a request can hang, so each one gets a time limit.
		function timed(request, time) {
			let timer = 0;
			const limit = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("it took too long")), time)));
			return Promise.race([request, limit]).finally(() => clearTimeout(timer));
		}

		// Remembers the last answers. One that failed gets asked again.
		function remembering(ask, most) {
			const known = new Map();
			return (key, ...more) => {
				if (known.has(key)) return known.get(key);
				const answer = ask(key, ...more);
				known.set(key, answer);
				answer.catch(() => known.get(key) === answer && known.delete(key));
				if (known.size > most) known.delete(known.keys().next().value);
				return answer;
			};
		}

		/* Spotify: a few hashtags per song, made for its own short-video feed. */

		const FEED = "watchFeedEntity";
		const FEED_HASH = "d1a805f815ee0c20281330317d8c00c8fce9026686a86c38bc700ccaefb9ac5c";
		let foundHash = "";
		let hashSearch = null;

		// Spotify's own files name the request this version uses. They are only read when the server
		// no longer knows the one above.
		async function findHash() {
			const pattern = new RegExp(`"${FEED}","query","([0-9a-f]{64})"`);
			const main = [...document.scripts].map((script) => script.src).filter((src) => src.startsWith(`${location.origin}/`));
			const files = new Set([...main, "/xpui.js"]);
			const listed = files.size;
			const stopAt = performance.now() + 45000;
			// The main file has one long list with the names of all the others, which are added while this goes on.
			for (const file of files) {
				if (stopped || performance.now() > stopAt) return;
				const text = await fetch(file, { signal: AbortSignal.timeout(8000) })
					.then((response) => (response.ok ? response.text() : ""))
					.catch(() => "");
				const hash = pattern.exec(text)?.[1];
				if (hash) {
					foundHash = hash;
					return;
				}
				if (files.size > listed) continue;
				const lists = text.match(/(?:\d+:"[\w-]+",){20,}/g) ?? [];
				const names = lists.flatMap((list) => [...list.matchAll(/:"([\w-]+)"/g)].map(([, name]) => name));
				const likely = (name) => /watch-?feed/i.test(name);
				names.sort((x, y) => likely(y) - likely(x));
				for (const name of names.slice(0, 600)) files.add(`/${name}.js`);
			}
		}

		// Spicetify's own way to ask Spotify isn't there after every start. Spotify's is, so it steps in.
		const canAsk = () => Spicetify.GraphQL?.Request ?? Spicetify.Platform?.GraphQLLoader;

		async function ask(variables) {
			let used = "";
			const send = () => {
				const known = Spicetify.GraphQL?.Definitions?.[FEED] ?? { name: FEED, operation: "query", sha256Hash: FEED_HASH, value: null };
				const query = foundHash ? { ...known, sha256Hash: foundHash } : known;
				used = query.sha256Hash;
				return timed(canAsk()(query, variables), 12000);
			};
			const outdated = (problem) => /persisted|fallback/i.test(`${problem?.name} ${problem?.message}`);
			let answer = await send().catch((error) => {
				if (!outdated(error)) throw error;
				return { errors: [error] };
			});
			if (!answer?.data && answer?.errors?.some(outdated)) {
				// Cut short, it may be tried again later.
				hashSearch ??= findHash().finally(() => setTimeout(() => (hashSearch = null), 300000));
				await hashSearch;
				if (foundHash && foundHash !== used) answer = await send();
			}
			// A song without a feed gets an empty one. Nothing at all, with an error next to it, is worth another try.
			if (!answer?.data || (answer.errors?.length && !answer.data.getWatchFeedForEntity)) throw new Error(answer?.errors?.[0]?.message ?? "nothing came back");
			return answer.data;
		}

		async function feedOf(uri, offset = 0) {
			const feed = (await ask({ watchFeedUri: uri, limit: 25, offset })).getWatchFeedForEntity;
			const songs = (feed?.items ?? []).map((item) => item?.data ?? item?.content?.data).filter((song) => song?.uri);
			const feeds = (shared.feeds ??= new Map());
			for (const tag of songs.flatMap((song) => song.discoveryFeedHashtags ?? [])) if (typeof tag?.title === "string" && tag.uri && feeds.size < 500) feeds.set(tag.uri, tag.title.replace(/^#/, "").trim());
			return {
				songs: songs.map((song) => ({
					uri: song.uri,
					name: song.name,
					tags: (song.discoveryFeedHashtags ?? []).map((tag) => words(tag?.title)).filter(Boolean),
				})),
				next: feed?.pagingInfo?.nextOffset ?? 0,
			};
		}

		// Spotify tags songs with moods as well ("romcom", "cocktail hour"). These are the ones that name no music.
		const MOODS = new Set(
			`1920s|70s movies|academic|acceptance|admiration|advent|adventurecore|affectionate|after hours|aggressive|agitated|alien|aliencore|alone|always single|
amazed|ambivalent|amped|anemoiacore|angelcore|angry|angst|animal singing|animecore|annoyed|anti-anxiety|anti-depression|apathetic|apocalyptic|appreciation|
aquacore|art deco|artisan|athleisure|atmospheric|atompunk|authentic|autumn|avoidant|backwoods|baddie|balletcore|bitter|bittersweet|black cat|black comedy|
black noise|bliss|blokecore|blood boiling|bold|borscht|boujee|brat autumn|bravado|breakup|brutalism|calm|calm before the storm|calm meditation|campfire|
campy|cathartic|charming|chatty|cheerful|children's stories|chill|chill baile|chill dinner|chill guitar|chill instrumental|chill lounge|chill morning|
cinnamon roll|classic cinema vibes|classical dinner|classical sleep|classy|clean comedy|clean girl|cleancore|cleansing|clowncore|club|coastal cowgirl|
coastal grandmother|cocktail hour|cold|combative|comedy|comforting|coming of age|compassionate|confidence|conquering|contented|copium|corecore|corporate|
cottagecore|cottagegoth|country party|courageous|cowboy|cowboy western|coy|cozy|cray cray|creamy|creative|creepypasta|cringe|crying|crypto|cubism|
cuddlecore|cuddly|curious|cutecore|cutesy|cybercore|cybergoth|cyberpunk|cynical|czech fairy tales|dadaism|dance party|dark|dark academia|de stijl|decora|
deep flow|defiant|delightful|delulu|desiderium|desperate|determination|diner|disappointed|distant|dollcore|doomscrolling|dopamine|downtown vibes|draincore|
drained|dramatic|dreamcore|dreamy|drippy|druid|dynamic|dystopian|e-questrian|ecstatic|edgy|eerie|eldritch|emotional|empathy|empowering|energetic|
energizing|energy|enigmatic|enlightened|entertaining|enthusiastic|epic|epic battle|equestrian|escapism|ethereal|euphoric|evocative|exciting|
existential dread|expressionism|expressive|fairycore|fancy|fanficore|fantasizing|far out|farmers market|fast|fast fashion|fatigued|fearful|feel good|
feel happy|femme fatale|film feels|film noir|flannel|flapper|flopcore|fogcore|fomo|foodie|forceful|forlorn|freaky|freedom|french cafe|frenetic|friendly|
frustrated|frutiger aero|frutiger metro|fun|funny|futurism|game night|gamecore|gearhead|geeky|gentle|genuine|ghostly|gloomcore|gloomy|goblin mode|
goblincore|golden hour|golden oldies|golden retriever|good mood|good vibes|gorpcore|granola vibes|grimdark|grind time|gurokawa|gurokawaii|guttural|gyaru|
hacker|hallyu|happy|happy instrumental|happy monday|happy morning|happy pop|heartache|heartbroken|hectic|heist|high vibe|hopecore|hopeful|hopeless|
hopeless romantic|hot chocolate|hubris|hugot|hype|ikigai|impressionism|independence|indieheads|infatuated|influential|innocence|innovative|inspirational|
intense|introspective|irreverent|island vibes|isolated|iykyk|jazzy|jilted|jirai kei|joyful|joyride|kidcore|kindness|kitsch|kogal|kvlt|lagom|laid back|
late night|latin dinner|latkes|lethargic|light|light academia|lighthearted|limerence|liminal|lit|lonely|loud|lounging|love|lovecore|lovecraftian|lovesick|
low energy|lowkey|lycanthropic|magical|maidcore|main character|make out|malay|mallgoth|manga|manifesting|mashed potatoes|mayhem|mcbling|mcbling baddie|
melancholy|melatonin|mellow|melodramatic|metalheads|mid-century|mid-century modern|mindful|misanthropic|modernism|monk|monologue|mood|mood music|
mood swing|moody|mordant|morning classical|morning jazz|morute|motivation|museum|mushy|muted|mysterious|mystical|nature sounds|nautical|nerdy|nervous|
neutral|new comedy|night drive|night music|nonchalant|none of your business|northern lights|nostalgia|nostalgiacore|obsessed|odecore|old money|old west|
oldies|optimistic|otherkin|outsider|over caffeinated|overthinking|paladin|pampering|panicked|party animal|passenger princess|passionate|pastel|pastoral|
patient|peaceful|pensive|peppy|perseverance|perspective|pessimistic|pet calming|pink pilates princess|pink princess|pirate|pixie|plaintive|plastique chic|
playful|pleasant|poetic|poptimism|posi|posicore|positive|post-apocalyptic|post-modern|power duo|power trio|powerful|princesscore|procrastinating|profound|
prohibition|protest songs|proud|pump up|pumpkin spice|punchy|puppy love|quiet|radio drama|rainy day|rebellious|reflective|relaxing|relaxing acoustic|
relaxing ambient|relaxing classical|relaxing electronic|relaxing guitar|relaxing indian|relaxing instrumental|relaxing jazz|relaxing lounge|
relaxing meditation|relaxing morning|relaxing piano|relaxing pop|relaxing rain|relaxing reading|relaxing spa|relaxing strings|relaxing violin|relief|
reminiscing|restorative|retrofuturism|rivethead|rock legend|romantasy|romantic|romanticized|romcom|royalcore|sad|sad girl|scene|sci-fi|seclusion|
secret admirer|sehnsucht|self-sabotaging|sensational|serotonin|shabby chic|shrine|silly|sillycore|sincere|sirencore|skatecore|sleep|sleeping in|
sleepy weepy|slow|slowed|slushy|small room|smooth|smorgasbord|snowdrop|snowy|social media pop|soft|softie|soggy|solace|solarpunk|solitude|somber|soothing|
soppy|sorcerer|soulful|spacious|speakeasy|spiritual|spooky|spring|steampunk|sticky|stimming|stomping grounds|stressed|suburbia|summer|sunday morning jazz|
sunrise|sunset|surf crush|surreal|surrealism|suspense|sweater weather|tailspin|tasty|teddy bear|tender|tenebrous|terror|theatrical|theme songs|thrilled|
tiki|time travel|tough|tranquil|transcendental|travel|twilight|twinkly|uncanny|unenthused|uninhibited|unrequited love|unsettled|unwinding|upbeat|uplifting|
upset|uptown vibes|vampiric|van life|vegan straight edge|velvety|ventcore|venting|vibing|victorian|viking|villain|vintage|vintage hollywood|
vintage western|vlog|voicemail|voidcore|volatile|vulnerable|wanderlust|warlock|warm|warm fuzzy feeling|webcore|weightless|weirdcore|whale song|whalecore|
whimsical|whimsigoth|wild|wild & free|wild west|winter|winter classical|wistful|witchcore|witchy|wizardcore|yami kawaii|yearning|yeeted|yuletide|zen`.split(/\|\s*/)
		);
		const genresIn = (tags) => tags.filter((tag) => !MOODS.has(tag) && !saysNothing(placeless(keyOf(tag))));

		function mostCommon(songs) {
			const counts = new Map();
			for (const tag of songs.flatMap((song) => genresIn(song.tags))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
			return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag);
		}

		// The song's own tags, or else the ones of its album or artist. Whoever has the tags already can bring them.
		async function tagsOf({ uri, title, album, artist, tags: brought }) {
			const given = (brought ?? []).map(words).filter(Boolean);
			if (given.length && genresIn(given).length === given.length) return { tags: given, own: true };
			// This part of Spicetify can be ready later than the rest.
			for (let i = 0; i < 100 && !stopped && !canAsk(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
			if (idOf(album)) {
				const from = `spotify:watch-feed:album:${idOf(album)}`;
				const all = [];
				let song = null;
				let page = 0;
				let missed = false;
				for (let offset = 0, i = 0; i < 4 && song?.uri !== uri; i++) {
					const part = await feedOf(from, offset).catch((error) => {
						if (!all.length && !genresIn(given).length) throw error;
					});
					// What came before still counts, and the rest is asked for again later.
					if (!part) {
						missed = true;
						break;
					}
					const { songs, next } = part;
					all.push(...songs);
					// An album can have two songs of the same name, so the name only counts when the song itself isn't there.
					const found = songs.find((one) => one.uri === uri) ?? (song ? null : songs.find((one) => one.name === title));
					if (found) [song, page] = [found, offset];
					if (!(next > offset)) break;
					offset = next;
				}
				if (song) {
					let tags = genresIn(song.tags);
					// Spotify sends three tags of the ones it has, and not always the same three. When moods
					// took some of the places, a second look finds more genres.
					if (tags.length < song.tags.length) {
						const again = await feedOf(from, page).catch(() => null);
						tags = [...new Set([...tags, ...genresIn(again?.songs.find((one) => one.uri === song.uri)?.tags ?? [])])];
					}
					tags = [...new Set([...genresIn(given), ...tags])];
					if (tags.length) return { tags, own: true, missed };
				}
				if (genresIn(given).length) return { tags: genresIn(given), own: true, missed };
				const near = mostCommon(all);
				if (near.length) return { tags: near, own: false, missed };
				if (missed) throw new Error("a part of the album is missing");
			}
			if (genresIn(given).length) return { tags: genresIn(given), own: true };
			return { tags: idOf(artist) ? mostCommon((await feedOf(`spotify:watch-feed:artist:${idOf(artist)}`)).songs) : [], own: false };
		}

		/* Wikidata: the free database behind Wikipedia. It knows Spotify's ids, so nothing is matched by name. */

		// Its search is often too busy. Then it gets a break, a longer one each time, and the songs asked for
		// meanwhile go on without it. That is a failure, not "nothing found", so they are asked again later.
		const wikidata = async (question) => {
			const rest = (shared.rest ??= { until: 0, times: 0 });
			if (Date.now() < rest.until) throw new Error("Wikidata is busy");
			const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: "json", origin: "*", ...question })}`;
			const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
			const answer = await response.json().catch(() => null);
			const { code = "", info = code } = answer?.error ?? {};
			if ([429, 503].includes(response.status) || /busy|maxlag|ratelimit/i.test(`${code} ${info}`)) {
				// Either a number of seconds or a date.
				const later = response.headers?.get?.("retry-after") ?? "";
				const asked = Number(later) * 1000 || Date.parse(later) - Date.now() || 0;
				// Several questions run at once. A shorter wait never cuts a longer one short.
				rest.until = Math.max(rest.until, Date.now() + Math.min(900000, Math.max(asked, 30000 * 2 ** Math.min(rest.times++, 5))));
				throw new Error("Wikidata is busy");
			}
			if (!response.ok || !answer) throw new Error(`Wikidata answered ${response.status}`);
			if (answer.error) throw new Error(`Wikidata: ${info}`);
			if (question.list === "search") rest.times = 0;
			return answer;
		};

		const factsOf = remembering(async (key) => {
			const found = await wikidata({ action: "query", list: "search", srlimit: 1, srsearch: `haswbstatement:${key}` });
			// An answer without a list isn't "nothing found".
			if (!Array.isArray(found.query?.search)) throw new Error("Wikidata gave no list");
			const entity = found.query.search[0]?.title;
			if (!/^Q\d+$/.test(entity ?? "")) return [];
			const claims = (await wikidata({ action: "wbgetclaims", property: "P136", entity })).claims?.P136 ?? [];
			const rank = (claim) => (claim.rank === "preferred" ? 0 : 1);
			const ids = claims
				.filter((claim) => claim.rank !== "deprecated")
				.sort((a, b) => rank(a) - rank(b))
				.map((claim) => claim.mainsnak?.datavalue?.value?.id)
				.filter(Boolean)
				.slice(0, 50);
			if (!ids.length) return [];
			const { entities } = await wikidata({ action: "wbgetentities", props: "labels", languages: "en", ids: ids.join("|") });
			return ids.map((id) => words(entities?.[id]?.labels?.en?.value)).filter(Boolean);
		}, 200);

		/* MusicBrainz: what its users call the artists. Its server is too slow to be asked for every song, so
		   build-artists.mjs makes one small file out of its data. Only that file is loaded, no names or ids are sent.
		   The file has its own license (CC BY-NC-SA 3.0), see the README next to it. */

		const ARTISTS_URL = "https://cdn.jsdelivr.net/gh/LostMorality/spicetify-extensions@main/genre-data/artists.txt";
		const ID_PART = 8;
		const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

		// The first line names the genres. Every other one is an artist: the start of the Spotify id, then three
		// letters for each genre, two for which and one for how many say so. The lines are sorted.
		function readArtists(text) {
			const end = text.indexOf("\n");
			const [mark, ...list] = text.slice(0, end).split("|");
			if (mark !== "artists 1") throw new Error("the artist file has another format");
			return (id) => {
				const wanted = id.slice(0, ID_PART);
				let [low, high] = [end + 1, text.length];
				while (low < high) {
					const start = text.lastIndexOf("\n", (low + high) >> 1) + 1;
					const line = Math.max(start, low);
					const stop = text.indexOf("\n", line) < 0 ? text.length : text.indexOf("\n", line);
					const key = text.slice(line, line + ID_PART);
					if (key === wanted) {
						const codes = text.slice(line + ID_PART, stop).match(/.{3}/g) ?? [];
						return codes.map((code) => ({ name: words(list[LETTERS.indexOf(code[0]) * LETTERS.length + LETTERS.indexOf(code[1])]), share: Number(code[2]) / 9 })).filter(({ name }) => name);
					}
					if (key < wanted) low = stop + 1;
					else high = line;
				}
				return [];
			};
		}

		// One copy for all extensions, loaded when the first song needs it. No file there is an answer as well.
		function artistFile() {
			shared.artists ??= (async () => {
				const response = await fetch(ARTISTS_URL, { signal: AbortSignal.timeout(20000) });
				if (response.status === 404) return () => [];
				if (!response.ok) throw new Error(`the artist file answered ${response.status}`);
				return readArtists(await response.text());
			})().catch((error) => {
				console.warn("[Genres]", error?.message ?? error);
				setTimeout(() => (shared.artists = null), 300000);
				throw error;
			});
			return shared.artists;
		}
		async function listedFor(artist) {
			const id = /^spotify:artist:(\w{22})$/.exec(artist ?? "")?.[1];
			return id ? (await artistFile())(id) : [];
		}

		// The property for the Spotify id of a song, an album and an artist.
		async function facts({ uri, album, artist }) {
			// Only real ids: the address of a local file has names in it.
			const about = (property, kind, from) => {
				const id = new RegExp(`^spotify:${kind}:(\\w+)$`).exec(from ?? "")?.[1];
				return id ? factsOf(`${property}=${id}`) : [];
			};
			// A slow one doesn't hold up what the others know.
			const inTime = (request) => timed(Promise.resolve(request), 4500);
			const answers = await Promise.allSettled([about("P2207", "track", uri), about("P2205", "album", album), about("P1902", "artist", artist), listedFor(artist)].map(inTime));
			const [song, record, person, listed] = answers.map((answer) => answer.value ?? []);
			return { song, album: record, artist: person, listed, complete: answers.every((answer) => answer.status === "fulfilled") };
		}

		/* Both together. A genre that several of them name counts more than one that only a single one does. */

		const SAME = { "synth pop": "synthpop", "electro pop": "electropop", dnb: "drum and bass", "drum n bass": "drum and bass", "gangsta rap": "gangster rap", "corrido tumbado": "corridos tumbados", "contemporary r&b": "r&b", "contemporary rhythm and blues": "r&b", "korean hip hop": "k rap", "k hip hop": "k rap", "korean rock": "k rock", "japanese rock": "j rock", "anime song": "anime", anisong: "anime", "funk brasileiro": "brazilian funk", "regional mexican": "musica mexicana", "psychedelic trance": "psytrance", "goa trance": "goa psytrance", "euro disco": "eurodisco", "rock & roll": "rock and roll", "rock n roll": "rock and roll", "doowop": "doo wop", "hiphop rap": "hip hop", "baile funk": "brazilian funk", "funk carioca": "brazilian funk", "favela funk": "brazilian funk", "rhythm and blues": "r&b", rnb: "r&b", "korean pop": "k pop", "japanese pop": "j pop", "electronic dance": "edm", "intelligent dance": "idm", "jazzy pop": "jazz pop", "heavy metal": "metal", "african popular": "afropop", hiphop: "hip hop", alternative: "alternative rock", "punk rock": "punk", "traditional heavy metal": "metal", happycore: "happy hardcore", "indian film": "filmi", "stage and screen": "soundtrack", "film soundtrack": "soundtrack", "movie soundtrack": "soundtrack", "television soundtrack": "soundtrack", musical: "musicals", "show tune": "show tunes", nederhop: "dutch hip hop", minimalist: "minimalism", rapping: "rap", "ethiopian jazz": "ethio jazz", "musica popular brasileira": "mpb", "western classical": "classical", "classical chillout": "classical", "trap latino": "latin trap", schlagerparty: "party schlager", "punk international": "punk", "elevator music": "elevator" };
		// "00s pop" is pop, "relaxing jazz" is jazz, "uk post-punk" is post-punk, and Spotify calls songs from all
		// over the world "english hip hop". Some of these are genres of their own, though.
		const PLACED = /^(?:\d0s|american|english|british|canadian|australian|uk|classic|early|old school|modern|vintage|underground|relaxing|relax|chill|calm|happy|sad|slow) (?=.)/;
		const OWN_KIND = new Set(["classic rock", "modern rock", "american folk", "uk drill", "uk hip hop", "uk grime", "uk hardcore", "uk dance", "uk house"]);
		// These say something only together with the word in front of them.
		const VAGUE = new Set(["wave", "core", "group", "band", "era", "step", "club", "style", "bass", "beats", "beat", "hardcore", "classics", "oldies", "worship", "gaze", "boy group", "girl group", "gen k pop", "espanol", "nova", "up", "piano", "guitar"]);
		// Where somebody is from or what they sing in is no kind of music by itself. "French house" still is one.
		const FROM = "american|arabic|argentinian|australian|austrian|belgian|brazilian|british|canadian|chilean|chinese|colombian|croatian|czech|danish|dutch|english|estonian|filipino|finnish|french|german|greek|hebrew|hindi|hungarian|icelandic|indian|indonesian|irish|israeli|italian|japanese|korean|malay|mexican|norwegian|persian|polish|portuguese|romanian|russian|scottish|serbian|slovak|spanish|swedish|swiss|taiwanese|tamil|telugu|thai|turkish|uk|ukrainian|usa|vietnamese|welsh";
		const NO_GENRE = new Set(["", "popular", "vocal", "music", "singing", "song", "album", "world", "roots", "groove", "hauntology", ...FROM.split("|")]);
		const NAMES = { "k pop": "k-pop", "j pop": "j-pop" };
		const spelled = (genre) => genre.replace(/(?<=.) music$/, "").replace("hip-hop", "hip hop").trim();
		function keyOf(genre) {
			const plain = spelled(genre).normalize("NFD").replace(/\p{M}/gu, "").replace(/[-‐‑–]/g, " ").replace(/\bdnb$/, "drum and bass");
			return Object.hasOwn(SAME, plain) ? SAME[plain] : plain;
		}
		// Which genre belongs to which, for those whose name doesn't say it. "Thrash metal" ends with "metal", so it isn't here.
		const PARENTS = new Map(
			`tekk<hardtekk|hard techno<hardtekk,tekk,tekno,schranz,freetekno,hardtek,tribecore|techno<hard techno,minimal,acid techno,detroit techno,bleep|hard dance<hardstyle,jumpstyle,hands up,donk,makina|hardstyle<rawstyle,gym hardstyle,euphoric hardstyle,reverse bass|
hardcore techno<gabber,happy hardcore,speedcore,frenchcore,uptempo hardcore,terrorcore,mainstream hardcore,industrial hardcore,early hardcore|gabber<hardcore techno|electronic<techno,house,trance,edm,ambient,idm,electro,electronica,drum and bass,dubstep,breakbeat,downtempo,trip hop,hard dance,uk garage,bass,synthwave,breakcore,footwork,vaporwave,hyperpop,chiptune,glitch,witch house,future bass,indietronica,synthpop,dance,eurodance,electroclash,club|
edm<big room,electro house,brostep,moombahton,complextro,future bass,slap house,future house,bass house,midtempo bass|drum and bass<jungle,neurofunk,liquid funk,jump up,dnb,techstep,breakcore,sambass|dubstep<brostep,riddim,riddim dubstep,melodic dubstep,deathstep,future garage|uk garage<2 step,speed garage,future garage,uk bass,bassline,grime,uk funky|house<garage house,big room,french touch,amapiano,gqom,kwaito,afro house,uk funky,balearic,jersey club|trance<goa,psy trance,psytrance,dream trance|
ambient<drone,dark ambient,new age,space|breakbeat<big beat,nu skool breaks,breakbeat hardcore|synthwave<outrun,darksynth,retrowave,vapor synth|chillwave<vaporwave|vaporwave<mallsoft,future funk,vaporwave trap|dance<disco,house,eurodance,edm,club,hi nrg,freestyle|disco<italo disco,hi nrg,nu disco,eurodisco,euro disco|eurodance<italo dance,bubblegum dance,hands up,eurobeat|
hip hop<rap,trap,drill,boom bap,gangster rap,gangsta rap,g funk,crunk,grime,phonk,memphis rap,horrorcore,plugg,rage,hyphy,east coast hip hop,west coast hip hop,conscious hip hop,cloud rap,emo rap,trip hop,lo fi beats,lo fi hip hop,chillhop,snap,bounce,turntablism|trap<rage,plugg,drill,mumble rap,trap soul,latin trap|chill beats<lo fi beats,lo fi hip hop,lofi,lo fi,chillhop|phonk<drift phonk,brazilian phonk,gym phonk,phonk brasileiro,house phonk|lo fi beats<chillhop,lo fi hip hop,lofi|rap<gangster rap,gangsta rap,melodic rap,mumble rap,drill|
r&b<soul,new jack swing,quiet storm,trap soul,doo wop,funk,motown|soul<motown,neo soul,quiet storm,northern soul,philly soul|funk<p funk,go go,boogie,disco,brazilian funk|brazilian funk<funk mtg,funk mandelao,mandelao,funk automotivo,funk ostentacao,funk de bh|jazz<bebop,hard bop,swing,big band,bossa nova,ragtime,dixieland,fusion,crooner,gypsy jazz,vocal jazz,ethio jazz|swing<big band,electro swing|blues<boogie woogie,delta blues,jump blues,doo wop|
rock<grunge,punk,metal,shoegaze,britpop,rockabilly,rock and roll,emo,krautrock,new wave,alternative,indie,post punk,surf,visual kei,aor,math rock,goth|rock and roll<rockabilly,surf rock,doo wop|alternative rock<grunge,britpop,shoegaze,indie rock,alternative,emo|punk<hardcore,oi,emo,ska punk,post punk,pop punk,crust,riot grrrl,screamo,no wave|post hardcore<screamo,emo,metalcore|emo<midwest emo,screamo,emo rap|post punk<cold wave,gothic rock,darkwave,new wave,goth|new wave<synthpop,neue deutsche welle,new romantic|cold wave<minimal wave|
metal<metalcore,deathcore,djent,grindcore,nwobhm,mathcore,doom,sludge,nu metal,kawaii metal|metalcore<deathcore,mathcore|progressive metal<djent|death metal<deathcore,grindcore,goregrind|industrial<ebm,aggrotech,neue deutsche harte,electro industrial,industrial metal|industrial metal<neue deutsche harte|
pop<k pop,j pop,c pop,mandopop,cantopop,synthpop,city pop,hyperpop,schlager,chanson,europop,afropop,bubblegum,teen pop,dance pop,electropop,latin pop,singer songwriter,turkish pop,arabesque,v pop,p pop,opm,ccm,girl group,boy band,a pop,t pop,i pop,q pop,mpb|k pop<k pop boy group,k pop girl group,korean ost,1st gen k pop,2nd gen k pop,3rd gen k pop,4th gen k pop,5th gen k pop|j pop<anime,j idol,city pop,vocaloid,shibuya kei,kayokyoku,enka,visual kei,anisong|j rock<visual kei|c pop<mandopop,cantopop,taiwanese pop|synthpop<electropop,futurepop,synthwave|electropop<hyperpop,indietronica|hyperpop<digicore,bubblegum bass,glitchcore|europop<eurodance|anime<anisong,anime rap,vocaloid|
folk<singer songwriter,bluegrass,americana,fado,klezmer,neofolk,celtic,celtic folk,sea shanties,flamenco,nueva cancion,joropo,balkan brass,throat singing,mongolian folk,polka|country<bluegrass,americana,honky tonk,outlaw country,nashville sound,western swing,red dirt,cowboy western,bro country|americana<bluegrass,alt country|
latin pop<latin|latin<salsa,bachata,merengue,cumbia,reggaeton,latin pop,urbano latino,bolero,son cubano,mariachi,ranchera,regional mexican,tango,vallenato,musica mexicana,tejano,latin trap,mambo,timba,corrido,norteno,banda,latin rock,bossa nova,samba,rock en espanol|urbano latino<reggaeton,latin trap,dembow,neoperreo|reggaeton<neoperreo,dembow,perreo|musica mexicana<corrido,corridos tumbados,norteno,banda,ranchera,mariachi,sierreno,regional mexican,tejano,corridos belicos|corrido<corridos tumbados,narcocorrido,corridos belicos|ranchera<mariachi|mariachi<ranchera|salsa<timba,boogaloo,salsa romantica|son cubano<mambo,trova|
brazilian pop<brazilian|brazilian<samba,bossa nova,mpb,sertanejo,forro,pagode,axe,brazilian funk,tropicalia,brega,piseiro,choro|sertanejo<sertanejo universitario,agronejo|samba<pagode,samba rock,bossa nova|reggae<ska,dub,dancehall,rocksteady,roots reggae,lovers rock,ragga|dancehall<ragga,soca|afrobeats<afro pop,alte,afroswing,afro r&b|afropop<afrobeats,highlife,makossa,soukous,juju,mbalax,bongo flava,benga|afro house<amapiano,gqom|afropop<african|african<afrobeats,afrobeat,highlife,makossa,soukous,mbalax,benga,mbaqanga,bongo flava,isicathamiya,kwaito,amapiano|funk<afrobeat|
classical<opera,baroque,romantic era,impressionist,contemporary classical,neoclassical,minimalism,chamber,choral,orchestral,solo piano,orchestra,early romantic era,late romantic era,symphony,string quartet,concerto,modern classical,20th century classical,medieval,renaissance|contemporary classical<minimalism,holy minimalism,compositional ambient,neoclassical,modern classical|neoclassical<modern classical|soundtrack<film score,score,video game,vgm,anime score,musicals,show tunes,movie tunes,disney,cinematic,epic|video game<chiptune,vgm,8 bit|vgm<chiptune,video game|musicals<show tunes,disney|
indian folk<indian|bollywood<filmi,modern bollywood|indian<bollywood,filmi,bhangra,tollywood,kollywood,carnatic,hindustani classical,ghazal,punjabi pop,desi pop,indian pop,sufi,mollywood,tamil pop,telugu pop|bollywood<hindi pop|punjabi<bhangra,punjabi pop,punjabi hip hop|arabic pop<arabic|arabic<rai,khaleeji,dabke,shaabi,mahraganat,tarab|gospel<ccm,worship,spirituals|easy listening<lounge,exotica,crooner,elevator|schlager<volksmusik,discofox,party schlager,levenslied`
				.split(/\|\s*/)
				.flatMap((line) => {
					const [parent, children] = line.split("<");
					return children.split(",").map((child) => [child, parent]);
				})
				.reduce((all, [child, parent]) => all.set(child, [...(all.get(child) ?? []), parent]), new Map())
		);

		// The wider genres around one, closest first: "melodic death metal", then "death metal", "metal", "rock".
		function broader(key) {
			const found = [];
			let near = [key];
			while (near.length && found.length < 30) {
				const next = [];
				for (const one of near) {
					const parts = one.split(" ");
					next.push(...parts.slice(1).map((_, i) => parts.slice(i + 1).join(" ")).filter((part) => part.length > 2 && !NO_GENRE.has(part) && !VAGUE.has(part)), ...(PARENTS.get(one) ?? []));
				}
				near = [...new Set(next)].filter((one) => one !== key && !found.includes(one));
				found.push(...near);
			}
			return found;
		}

		const partOf = (small, big) => big.length > small.length && big.endsWith(` ${small}`);
		// These say so little that a narrower genre goes first when they are close.
		const WIDE = new Set("pop|rock|electronic|dance|edm|alternative rock|indie|folk|jazz|latin|hip hop|rap|r&b|metal|electronica|classical|soundtrack|singer songwriter|ballad|experimental|african|brazilian|indian|arabic|pop rock|indie pop|dance pop|indie rock".split("|"));
		const widerOnes = new Map();
		function belongsTo(small, big) {
			if (!widerOnes.has(small)) {
				widerOnes.set(small, new Set(broader(small)));
				if (widerOnes.size > 1000) widerOnes.delete(widerOnes.keys().next().value);
			}
			return partOf(big, small) || widerOnes.get(small)?.has(big) === true;
		}
		let parentNames = null;
		const isKnown = (key) => PARENTS.has(key) || WIDE.has(key) || (parentNames ??= new Set([...PARENTS.values()].flat())).has(key);
		function placeless(key) {
			if (OWN_KIND.has(key) || isKnown(key)) return key;
			const rest = keyOf(key.replace(PLACED, ""));
			return rest !== key && isKnown(rest) ? rest : key;
		}

		const saysNothing = (key) => NO_GENRE.has(key) || /^(?:music )?of |^(?:\d\d)?\d0s$/.test(key);

		// How much each source counts was measured with real songs, see scoring/score.mjs. The numbers can be off
		// by a third without changing much.
		function rank({ tags = [], own = true, song = [], album = [], artist = [], listed = [] }) {
			// A long list says little about one song, and its later genres a little less.
			const spread = (list, weight) => list.map((genre, i) => [genre, weight * Math.min(1, 3 / list.length) * 0.95 ** i]);
			const sources = [
				tags.map((tag) => [tag, own ? 2 : 1]),
				spread(song, 5),
				spread(album, 2.5),
				spread(artist, 2),
				listed.slice(0, 6).map(({ name, share }) => [name, 3 * share ** 0.7]),
			];
			const names = new Map();
			const votes = sources.map((list, which) => {
				const vote = new Map();
				for (const [text, weight] of list) {
					const genre = words(text);
					const full = keyOf(genre);
					const key = which ? full : placeless(full);
					// Only Spotify mixes moods in. Elsewhere "minimalism" or "club" is meant as music.
					if (saysNothing(key) || (!which && MOODS.has(genre)) || vote.has(key)) continue;
					vote.set(key, weight);
					// Spotify's own spelling finds the most playlists, so the hashtags come first here.
					if (!names.has(key)) names.set(key, key === spelled(genre).replace(/[-‐‑–]/g, " ") ? spelled(genre) : NAMES[key] ?? key);
				}
				return vote;
			});
			const keys = [...names.keys()];
			return keys
				.map((key, place) => {
					let score = 0;
					for (const vote of votes) {
						// "Thrash metal" backs up "metal", and "metal" backs up "thrash metal" a little.
						const near = [...vote].map(([other, weight]) => (other === key ? 0 : belongsTo(key, other) ? weight * 0.4 : belongsTo(other, key) ? weight * 0.25 : 0));
						score += vote.get(key) ?? Math.max(0, ...near);
					}
					if (WIDE.has(key) && keys.some((other) => other !== key && belongsTo(other, key))) score *= 0.85;
					return { name: names.get(key), score, place };
				})
				.sort((a, b) => b.score - a.score || a.place - b.place)
				.filter((one, i, all) => i < 2 || one.score >= all[0].score * 0.3)
				.slice(0, 6)
				.map(({ name }) => name);
		}

		/* The answers are shared. Two extensions that ask for the same song get the same genres, in the same
		   order, whichever asked first. The number goes up when this part changes, so two versions don't mix. */

		const EDITION = 3;
		const shared = ((globalThis.__lostMoralityGenres ??= {})[EDITION] ??= { answers: new Map(), watchers: new Set() });
		const known = shared.answers;
		function announce(uri, genres) {
			for (const watcher of [...shared.watchers]) {
				try {
					watcher(uri, [...genres]);
				} catch (error) {
					console.warn("[Genres]", error);
				}
			}
		}

		async function lookUp(about) {
			const [spotify, wiki] = await Promise.allSettled([tagsOf(about), timed(facts(about), 5000)]);
			const more = wiki.value ?? { complete: false };
			const genres = rank({ ...spotify.value, ...more });
			// "90s rock" is shown as rock, and "punk rock" as punk. Who looks for the longer name can still find it.
			const placed = (spotify.value?.tags ?? []).filter((tag) => {
				const wide = placeless(keyOf(tag));
				return genres.some((genre) => keyOf(words(genre)) === wide && words(genre) !== tag);
			});
			// Spotify can name the album and the artist a little after the song.
			const identified = !/^spotify:track:/.test(about.uri) || (!!about.album && !!about.artist);
			const complete = identified && spotify.status === "fulfilled" && !spotify.value.missed && more.complete === true;
			// Nothing found is only an answer when everybody was asked.
			if (!genres.length && !complete) throw spotify.reason ?? wiki.reason ?? new Error("not everything could be looked up");
			return { genres, placed, tags: spotify.value?.tags ?? [], complete, own: genres.length > 0 && spotify.value?.own === true };
		}

		return {
			// The genres of a song, best first. An answer that misses a part isn't kept, so the next time asks again.
			genresOf(about) {
				let answer = known.get(about.uri);
				// Whoever asks now may bring tags of the song. An answer without one of them, also one still on its way, isn't the last word then.
				const brought = genresIn((about.tags ?? []).map(words).filter(Boolean));
				// The song's own tags also count more than the same ones guessed from its album or artist.
				const covers = (one) => !brought.length || (brought.every((tag) => one.tags.has(tag)) && (one.brought || one.weak === false));
				if (answer && !covers(answer)) {
					const early = answer;
					const more = () => ({ ...about, tags: [...new Set([...about.tags.map(words), ...(early.weak === false ? early.tags : [])])] });
					if (early.weak === undefined) return early.then((genres) => (covers(early) ? genres : this.genresOf(more())), () => this.genresOf(about));
					about = more();
					answer = null;
				}
				if (!answer) {
					const forget = () => known.get(about.uri) === answer && known.delete(about.uri);
					const asked = lookUp(about);
					answer = asked.then(({ genres }) => genres);
					answer.tags = new Set(brought);
					answer.brought = brought.length > 0;
					known.set(about.uri, answer);
					asked.then(({ genres, placed, tags, complete, own }) => {
						if (!complete) forget();
						answer.placed = placed;
						for (const tag of tags) answer.tags.add(tag);
						// Half an answer isn't kept, but its song is on now and its names are needed.
						shared.latest = { uri: about.uri, placed };
						answer.weak = !own;
						announce(about.uri, genres);
					}, forget);
					if (known.size > 200) known.delete(known.keys().next().value);
				}
				return answer;
			},
			// Whether everybody answered. If not, there may be better genres a little later.
			finished: (uri) => typeof known.get(uri)?.weak === "boolean",
			// Spotify's names with a time or place in front, such as "90s rock", as far as they fit the genres.
			placedOf: (uri) => known.get(uri)?.placed ?? (shared.latest?.uri === uri ? shared.latest.placed : []),
			// The feeds that came along with the songs, for whoever opens feeds by their genre.
			feeds: () => [...(shared.feeds ?? [])].map(([uri, title]) => ({ uri, title })),
			facts,
			rank,
			keyOf: (genre) => keyOf(words(genre)),
			// Calls back with every new answer, also one that another extension asked for.
			watch(handler) {
				mine.add(handler);
				shared.watchers.add(handler);
			},
			isMood: (tag) => MOODS.has(words(tag)),
			broader: (genre) => broader(keyOf(words(genre))),
			stop() {
				stopped = true;
				for (const handler of mine) shared.watchers.delete(handler);
				mine.clear();
				if (!shared.watchers.size) shared.artists = null;
			},
		};
	})();
	// Genre finder: end
	cleanup.push(genreFinder.stop);

	// Spotify writes them small. Names next to an artist look better with capitals.
	const LETTERS = new Set(["edm", "idm", "ebm", "uk", "us", "nyc", "la", "dj", "mpb", "opm", "dnb", "r&b", "rnb", "bgm", "ost", "tv", "nz", "asmr"]);
	const pretty = (genre) =>
		genre
			.split(" ")
			.map((word) => (LETTERS.has(word.toLowerCase()) ? word.toUpperCase() : word.replace(/(^|[-/(])(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase())))
			.join(" ");

	function songNow() {
		const item = attempt("song", () => Spicetify.Player.data?.item);
		if (!/^spotify:track:\w+$/.test(item?.uri ?? "")) return null;
		const about = item.metadata ?? {};
		return {
			uri: item.uri,
			title: about.title ?? item.name,
			album: about.album_uri ?? item.album?.uri,
			artist: about.artist_uri ?? item.artists?.[0]?.uri,
		};
	}

	let current = { uri: "", genres: [], state: "none" };
	let timer = 0;
	let tries = 0;

	function update() {
		const song = songNow();
		if (current.uri !== (song?.uri ?? "")) {
			clearTimeout(timer);
			tries = 0;
			current = { uri: song?.uri ?? "", genres: [], state: song ? "waiting" : "none" };
			draw();
			// Skipping through songs only looks up the one it stops at.
			if (song) timer = setTimeout(learn, 400, song, current);
		}
		mount();
	}

	async function learn(song, mine) {
		// Nobody sees it, so it can wait until somebody does.
		if (!settings.show && !panel) return void (current === mine && (current = { uri: "", genres: [], state: "none" }));
		const now = songNow();
		if (now?.uri === song.uri) song = now; // It may know its album and artist by now.
		try {
			const genres = await genreFinder.genresOf(song);
			if (mine !== current || destroyed) return;
			mine.genres = genres;
			mine.state = genres.length ? "ready" : "empty";
			// Half an answer is shown for now.
			if (!genreFinder.finished(song.uri)) timer = setTimeout(learn, 30000 * 2 ** Math.min(tries++, 3), song, mine);
		} catch (error) {
			if (mine !== current || destroyed) return;
			console.warn("[Song Genres]", error?.message ?? error);
			if (!mine.genres.length) mine.state = "failed";
			timer = setTimeout(learn, 30000 * 2 ** Math.min(tries++, 3), song, mine);
		}
		draw();
	}

	// Every new answer comes by here, also one that Discover Feed asked for. So both show the same genres.
	genreFinder.watch((uri, genres) => {
		if (destroyed || uri !== current.uri || String(genres) === String(current.genres)) return;
		if (!genres.length && current.state === "waiting") return;
		current.genres = genres;
		current.state = genres.length ? "ready" : "empty";
		draw();
	});

	function search(genre) {
		closePanel();
		attempt("search", () => Spicetify.Platform.History.push(`/search/${encodeURIComponent(genre)}/playlists`));
	}

	/* ---------- Discover Feed ---------- */

	// It can come, go or get updated at any time, so it is looked for when it is needed. Older versions can't open a genre.
	function discoverFeed() {
		const feed = globalThis.__swipeFeed;
		return typeof feed?.openGenre === "function" && typeof feed.feedOf === "function" ? feed : null;
	}

	// What a right-click does: opens the genre's feed, or its playlists when no feed fits. False without Discover Feed.
	function openFeed(genre) {
		const feed = discoverFeed();
		if (!feed) return false;
		closePanel();
		if (attempt("Discover Feed", () => feed.openGenre(genre)) !== true) search(genre);
		return true;
	}

	function hint(genre, inPanel) {
		const feed = discoverFeed();
		if (!feed) return inPanel ? "Click: playlists" : "Click: playlists. Right-click: settings";
		const match = attempt("Discover Feed", () => feed.feedOf(genre));
		if (!match) return "Click or right-click: playlists";
		return match.exact ? "Click: playlists. Right-click: Discover Feed" : `Click: playlists. Right-click: #${match.title} in Discover Feed`;
	}

	// One genre that can be clicked, in the player bar or in the menu.
	function genreButton(genre, className, inPanel) {
		let byKey = 0;
		const pick = () => openFeed(genre) || inPanel || openPanel();
		const refresh = () => (button.title = hint(genre, inPanel));
		const button = el("button", className, {
			type: "button",
			on: {
				click: () => search(genre),
				pointerenter: refresh,
				focus: refresh,
				contextmenu: (event) => {
					event.preventDefault();
					event.stopPropagation();
					// Some systems send this one as well after the menu key was handled below.
					if (event.timeStamp - byKey < 700 && event.button !== 2) return;
					pick();
				},
				keydown: (event) => {
					if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
					event.preventDefault();
					event.stopPropagation();
					if (event.repeat) return;
					byKey = event.timeStamp;
					pick();
				},
			},
		}, pretty(genre));
		refresh();
		return button;
	}

	/* ---------- the text in the player bar ---------- */

	const style = el("style", "", { id: "song-genres-style" });
	style.textContent = `
[data-song-genres="row"] { display: flex !important; align-items: center; min-width: 0; }
[data-song-genres="name"] { flex: 0 1 auto !important; min-width: 0; }
.sgn-genres { flex: 0 1000 auto; min-width: 0; overflow: hidden; color: var(--spice-subtext); font-size: .6875rem; font-weight: 400; line-height: 16px; white-space: nowrap; }
.sgn-genres[hidden], .sgn-genres [hidden] { display: none !important; }
.sgn-genres.sgn-line { display: block; margin-top: 2px; }
.sgn-genres.sgn-tight { visibility: hidden; width: 0; }
.sgn-text { display: inline-flex; gap: 4px; vertical-align: top; }
.sgn-genre { display: block; height: 16px; padding: 0 7px; border: 0; border-radius: 8px; background: rgba(var(--spice-rgb-text), .1); color: inherit; font: inherit; cursor: pointer; }
.sgn-genre:hover, .sgn-genre:focus-visible { background: rgba(var(--spice-rgb-text), .2); color: var(--spice-text); }
.sgn-genre:focus-visible { outline: 1px solid var(--spice-text); outline-offset: -1px; }
.sgn-panel {
	position: fixed; z-index: 10000; box-sizing: border-box; width: min(320px, calc(100vw - 16px)); padding: 16px;
	border-radius: 8px; background: var(--spice-card); color: var(--spice-text); font-size: .875rem; line-height: 1.4;
	box-shadow: 0 16px 24px rgba(0, 0, 0, .35), 0 6px 8px rgba(0, 0, 0, .25); user-select: none;
	max-height: calc(100vh - 16px); overflow-y: auto;
}
.sgn-panel:focus { outline: none; }
.sgn-panel h2 { margin: 0 0 8px; font-size: 1rem; font-weight: 700; }
.sgn-panel h3 { margin: 12px 0 8px; color: var(--spice-subtext); font-size: .8125rem; font-weight: 400; }
.sgn-panel p { margin: 0; color: var(--spice-subtext); font-size: .8125rem; }
.sgn-panel button { border: 0; font: inherit; cursor: pointer; }
.sgn-panel :focus-visible { outline: 2px solid var(--spice-text); outline-offset: 2px; }
.sgn-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; }
.sgn-switch { position: relative; flex: none; width: 40px; height: 22px; padding: 0; border-radius: 11px; background: rgba(var(--spice-rgb-text), .3); transition: background .15s; }
.sgn-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .15s; }
.sgn-switch[aria-checked="true"] { background: var(--spice-button-active); }
.sgn-switch[aria-checked="true"]::after { transform: translateX(18px); }
.sgn-choice { display: flex; gap: 2px; padding: 2px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .07); }
.sgn-choice button { flex: 1; min-height: 30px; padding: 0 6px; border-radius: 4px; background: none; color: var(--spice-subtext); font-size: .8125rem !important; white-space: nowrap; }
.sgn-choice button:hover { color: var(--spice-text); }
.sgn-choice button[aria-pressed="true"] { background: rgba(var(--spice-rgb-text), .16); color: var(--spice-text); font-weight: 700; }
.sgn-dim { opacity: .45; }
.sgn-chips { display: flex; flex-wrap: wrap; gap: 6px; min-height: 28px; align-items: center; }
.sgn-chips button { max-width: 100%; padding: 4px 12px; border-radius: 14px; overflow: hidden; background: rgba(var(--spice-rgb-text), .1); color: var(--spice-text); font-size: .8125rem !important; text-overflow: ellipsis; white-space: nowrap; }
.sgn-chips button:hover { background: rgba(var(--spice-rgb-text), .18); }
@media (prefers-reduced-motion: reduce) { .sgn-panel * { transition: none !important; } }
`;
	document.head.append(style);
	cleanup.push(() => style.remove());

	const text = el("span", "sgn-text");
	const label = el("div", "sgn-genres", { hidden: true, role: "group", "aria-label": "Genres" }, text);
	listen(label, "contextmenu", (event) => {
		event.preventDefault();
		event.stopPropagation();
		openPanel();
	});

	// The line that holds a name, and the box in that line around the name itself.
	function rowOf(name, widget) {
		let row = name.closest(".main-trackInfo-artists");
		if (!row || !widget.contains(row)) {
			const all = [widget.querySelector(TITLE), widget.querySelector(ARTIST)].filter(Boolean);
			row = name;
			while (row.parentElement !== widget && !row.parentElement.matches("[data-npb-secondary]") && !(all.length > 1 && all.every((one) => row.parentElement.contains(one)))) row = row.parentElement;
		}
		const part = [...row.children].find((child) => child !== label && child.contains(name)) ?? [...row.children].find((child) => child !== label);
		return part ? { row, part } : null;
	}

	let marked = [];
	function mark(row, part) {
		if (marked[0] === row && marked[1] === part) return;
		unmark();
		marked = [row, part];
		row?.setAttribute("data-song-genres", "row");
		part?.setAttribute("data-song-genres", "name");
	}
	function unmark() {
		for (const node of marked) node?.removeAttribute("data-song-genres");
		marked = [];
	}

	let bar = null;
	let root = null;
	let pending = 0;
	const changes = new MutationObserver(() => {
		pending ||= requestAnimationFrame(() => {
			pending = 0;
			update();
		});
	});
	const sizes = globalThis.ResizeObserver ? new ResizeObserver(() => fit()) : null;

	// Spotify builds this part of the page anew all the time, so the text gets put back.
	function mount() {
		if (destroyed) return;
		const widget = document.querySelector(WIDGET);
		const nowBar = widget?.closest('[data-testid="now-playing-bar"], .main-nowPlayingBar-container, footer') ?? widget?.parentElement ?? null;
		const nowRoot = document.querySelector(".Root__top-container") ?? document.body;
		if (nowBar !== bar || nowRoot !== root) {
			bar = nowBar;
			root = nowRoot;
			changes.disconnect();
			sizes?.disconnect();
			// Without a player bar, wait for one anywhere on the page.
			changes.observe(bar ?? root, { childList: true, subtree: true });
			if (bar) {
				for (let box = bar.parentElement; box && box !== root; box = box.parentElement) changes.observe(box, { childList: true });
				changes.observe(root, { childList: true });
				sizes?.observe(bar);
			}
		}
		const name = settings.show && widget?.querySelector(settings.place === "title" ? TITLE : ARTIST);
		const spot = name && rowOf(name, widget);
		if (!spot) {
			unmark();
			label.remove();
			return;
		}
		const { row, part } = spot;
		// Spotify has a third line at times, for the quality or the speaker. There is no room for a fourth.
		const lines = [...row.parentElement.children];
		const third = lines.slice(lines.indexOf(row) + 1).some((node) => node !== label && node.childNodes.length);
		const line = settings.place === "line" && !third && row.parentElement !== widget;
		label.classList.toggle("sgn-line", line);
		if (line) {
			unmark();
			if (row.nextElementSibling !== label) row.after(label);
		} else {
			mark(row, part);
			if (part.nextElementSibling !== label) part.after(label);
		}
		fit();
	}

	// Shows as many genres as there is room for. The name always comes first.
	function fit() {
		if (label.hidden || !label.isConnected) return;
		const parts = [...text.querySelectorAll("[data-genre]")];
		label.classList.remove("sgn-tight");
		for (const part of parts) part.hidden = false;
		for (let i = parts.length - 1; i >= 0; i--) {
			if (text.offsetWidth <= label.clientWidth + 1) return;
			if (i > 0) parts[i].hidden = true;
		}
		label.classList.toggle("sgn-tight", text.offsetWidth > label.clientWidth + 1);
	}

	let drawn = "";
	function draw() {
		const genres = settings.show ? current.genres.slice(0, settings.count) : [];
		if (drawn !== genres.join("\n")) {
			drawn = genres.join("\n");
			text.replaceChildren(
				...genres.map((genre) => el("span", "", { "data-genre": "" }, genreButton(genre, "sgn-genre", false)))
			);
			label.hidden = !genres.length;
		}
		mount();
		panel?.render();
	}

	/* ---------- the menu ---------- */

	let panel = null;

	function choice(title, options, key) {
		const buttons = options.map(([value, name, hint]) => [
			value,
			el("button", "", { type: "button", title: hint, on: { click: () => change({ [key]: value }) } }, name),
		]);
		return {
			node: el("div", "", {}, el("h3", "", {}, title), el("div", "sgn-choice", { role: "group", "aria-label": title }, ...buttons.map(([, button]) => button))),
			render: () => buttons.forEach(([value, button]) => button.setAttribute("aria-pressed", settings[key] === value)),
		};
	}

	const NOTES = {
		none: "Play a song to see its genres.",
		waiting: "Looking...",
		empty: "No genres found for this one.",
		failed: "Couldn't get them. It tries again soon.",
	};

	function openPanel() {
		if (panel || destroyed) return;
		const from = document.activeElement;
		const show = el("button", "sgn-switch", { type: "button", role: "switch", "aria-label": "Show genres", on: { click: () => change({ show: !settings.show }) } });
		const place = choice("Where", PLACES, "place");
		const count = choice("How many", [1, 2, 3].map((many) => [many, String(many), many === 1 ? "Only the first one." : `Up to ${many}, if there is room.`]), "count");
		const chips = el("div", "sgn-chips");
		const node = el(
			"div",
			"sgn-panel",
			{ role: "dialog", "aria-label": "Song Genres", tabIndex: -1 },
			el("h2", "", {}, "Song Genres"),
			el("div", "sgn-row", { title: "Shows or hides them in the player bar." }, el("span", "", {}, "Show genres"), show),
			place.node,
			count.node,
			el("h3", "", {}, "This song"),
			chips
		);
		let chipsFor = null;
		panel = {
			node,
			from,
			render() {
				show.setAttribute("aria-checked", settings.show);
				for (const one of [place, count]) {
					one.render();
					one.node.classList.toggle("sgn-dim", !settings.show);
				}
				const now = `${current.state} ${current.genres.join("\n")}`;
				if (chipsFor !== now) {
					chipsFor = now;
					chips.replaceChildren(
						...(current.genres.length
							? current.genres.map((genre) => genreButton(genre, "", true))
							: [el("p", "", {}, NOTES[current.state] ?? "")])
					);
				}
				position();
			},
		};

		function position() {
			const near = [label, document.querySelector(WIDGET)].find((one) => one?.isConnected && one.getBoundingClientRect().width > 0);
			const box = near?.getBoundingClientRect() ?? { left: innerWidth / 2 - node.offsetWidth / 2, top: innerHeight / 2 + node.offsetHeight / 2, bottom: 0 };
			const clamp = (value, high) => Math.max(8, Math.min(high - 8, value));
			node.style.left = `${clamp(box.left, innerWidth - node.offsetWidth)}px`;
			const top = box.top > innerHeight / 2 ? box.top - 12 - node.offsetHeight : box.bottom + 12;
			node.style.top = `${clamp(top, innerHeight - node.offsetHeight)}px`;
		}

		document.body.append(node);
		panel.render();
		node.focus({ focusVisible: false });
		update();
	}

	function closePanel() {
		if (!panel) return;
		const { node, from } = panel;
		const hadFocus = node.contains(document.activeElement);
		node.remove();
		panel = null;
		if (hadFocus && from?.isConnected) from.focus?.();
	}

	listen(document, "pointerdown", (event) => {
		if (panel && !panel.node.contains(event.target)) closePanel();
	}, true);
	listen(document, "keydown", (event) => {
		if (!panel) return;
		if (event.key === "Escape") {
			event.stopPropagation();
			closePanel();
		} else if (panel.node.contains(event.target) && event.key !== "ContextMenu" && event.key !== "F10") {
			// Keeps space and the arrows from also controlling the music. The menu keys go on to the genre.
			event.stopPropagation();
		}
	}, true);
	listen(window, "resize", () => panel?.render());

	// In the menu under your picture. The top bar is the backup for versions without it.
	async function addMenu() {
		for (let i = 0; i < 100 && !destroyed && !(Spicetify.Menu?.Item && Spicetify.ContextMenu); i++) await new Promise((resolve) => setTimeout(resolve, 100));
		if (destroyed) return;
		const open = () => setTimeout(openPanel, 0);
		const item = attempt("menu", () => {
			const one = new Spicetify.Menu.Item("Song Genres", false, open, ICON);
			one.register();
			return one;
		});
		if (item) return void cleanup.push(() => item.deregister());
		const button = attempt("button", () => new Spicetify.Topbar.Button("Song Genres", ICON, open, false));
		if (button) cleanup.push(() => button.element.remove());
	}

	/* ---------- start ---------- */

	function destroy() {
		if (destroyed) return;
		destroyed = true;
		closePanel();
		clearTimeout(timer);
		cancelAnimationFrame(pending);
		changes.disconnect();
		sizes?.disconnect();
		unmark();
		label.remove();
		for (const remove of cleanup.splice(0).reverse()) attempt("cleanup", remove);
		if (globalThis.__songGenres?.destroy === destroy) delete globalThis.__songGenres;
	}

	globalThis.__songGenres = {
		version: VERSION,
		settings,
		destroy,
		get current() {
			return { uri: current.uri, state: current.state, genres: [...current.genres] };
		},
	};

	attempt("song changes", () => {
		Spicetify.Player.addEventListener("songchange", update);
		cleanup.push(() => Spicetify.Player.removeEventListener("songchange", update));
	});
	update();
	void addMenu();
})();
