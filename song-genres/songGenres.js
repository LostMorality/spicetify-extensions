// NAME: Song Genres
// AUTHOR: Pops
// VERSION: 1.0.0
// DESCRIPTION: Shows the genres of the song you're playing, right under the artist.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"song-genres","name":"Song Genres","version":"1.0.0","files":["songGenres.js"],"icon":"<path fill-rule=\"evenodd\" d=\"M1 2.5A1.5 1.5 0 0 1 2.5 1h5.17c.4 0 .78.16 1.06.44l5.83 5.83a1.5 1.5 0 0 1 0 2.12l-5.17 5.17a1.5 1.5 0 0 1-2.12 0L1.44 8.73A1.5 1.5 0 0 1 1 7.67V2.5zm3.75 3.75a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z\"/>"};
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

	const VERSION = "1.0.0";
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
			`academic|acceptance|admiration|advent|adventurecore|affectionate|after hours|aggressive|agitated|alien|aliencore|alone|always single|amazed|ambivalent|
amped|anemoiacore|angelcore|angry|angst|animal singing|animecore|annoyed|anti-anxiety|anti-depression|apathetic|apocalyptic|appreciation|aquacore|
art deco|artisan|athleisure|authentic|autumn|avoidant|backwoods|baddie|balletcore|bitter|bittersweet|black cat|bliss|blokecore|
blood boiling|bold|borscht|boujee|brat autumn|bravado|breakup|broken transmission|brutalism|calm|calm before the storm|calm meditation|campfire|campy|
cathartic|charming|chatty|cheerful|children's stories|chill|chill dinner|chill guitar|chill instrumental|chill lounge|chill morning|cinnamon roll|
classic cinema vibes|classy|clean girl|cleancore|cleansing|clowncore|club|coastal cowgirl|coastal grandmother|cocktail hour|cold|combative|comforting|
coming of age|compassionate|confidence|conquering|contented|corecore|corporate|cottagecore|courageous|coy|cozy|cray cray|creamy|creative|creepypasta|
cringe|crying|crypto|cubism|cuddlecore|cuddly|curious|cutecore|cutesy|cynical|dadaism|dark|dark academia|de stijl|decora|deep flow|defiant|delightful|
delulu|desiderium|desperate|determination|devocore|diner|disappointed|distant|dollcore|doomscrolling|dopamine|downtown vibes|drained|dramatic|dreamcore|
dreamy|drippy|druid|dynamic|dystopian|e-questrian|ecstatic|edgy|eerie|eldritch|emotional|empathy|empowering|energetic|energizing|energy|enigmatic|
enlightened|entertaining|enthusiastic|epic|epic battle|equestrian|escapism|ethereal|euphoric|evocative|exciting|existential dread|expressionism|
expressive|fairycore|fancy|fanficore|fantasizing|far out|farmers market|fast|fast fashion|fatigued|fearful|feel good|feel happy|femme fatale|film feels|
film noir|flannel|flapper|flashcore|flopcore|fogcore|fomo|foodie|forceful|forlorn|freaky|freedom|french cafe|frenetic|friendly|frustrated|frutiger aero|
frutiger metro|full on|fun|funny|futurism|game night|gamecore|gearhead|geeky|gentle|genuine|ghostly|gloomcore|gloomy|goblin mode|goblincore|golden hour|
golden oldies|golden retriever|good mood|good vibes|gorpcore|granola vibes|grimdark|grind time|gurokawa|gurokawaii|guttural|gyaru|hacker|hallyu|happy|happy pop|
happy instrumental|happy monday|happy morning|heartache|heartbroken|hectic|heist|high vibe|hopecore|hopeful|hopeless|hot chocolate|hubris|hype|ikigai|
impressionism|independence|infatuated|influential|innocence|innovative|inspirational|intense|introspective|irreverent|island vibes|isolated|iykyk|
jilted|joyful|joyride|kidcore|kindness|kitsch|kogal|lagom|laid back|late night|latkes|lethargic|light|light academia|lighthearted|limerence|liminal|lit|
lonely|loud|lounging|love|lovecore|lovecraftian|lovesick|low energy|lowkey|lycanthropic|magical|maidcore|main character|make out|manga|manifesting|
mashed potatoes|mayhem|mcbling|mcbling baddie|melancholy|melatonin|mellow|melodramatic|metalheads|mid-century|mid-century modern|mindful|minimalism|
misanthropic|modernism|monk|monologue|mood|mood music|moody|mordant|morute|motivation|museum|mushy|muted|mysterious|mystical|nature sounds|nautical|
nerdy|nervous|neutral|night drive|night music|nightrun|nonchalant|none of your business|northern lights|nostalgia|nostalgiacore|obsessed|odecore|
old money|old west|oldies|optimistic|otherkin|outsider|over caffeinated|overthinking|paladin|pampering|panicked|party animal|passenger princess|
passionate|pastel|pastoral|patient|peaceful|pensive|peppy|perseverance|perspective|pessimistic|pet calming|pink pilates princess|pink princess|pirate|
pixie|plaintive|plastique chic|playful|pleasant|poetic|poptimism|posi|posicore|positive|post-apocalyptic|post-modern|powerful|princesscore|
procrastinating|profound|prohibition|proud|pump up|pumpkin spice|punchy|puppy love|quiet|rainy day|rebellious|reflective|relaxing|relaxing acoustic|
relaxing guitar|relaxing instrumental|relaxing lounge|relaxing meditation|relaxing morning|relaxing piano|relaxing rain|relaxing reading|relaxing spa|
relaxing strings|relaxing violin|relief|reminiscing|restorative|retrofuturism|romantasy|romantic|romanticized|romcom|roots and culture|royalcore|sad|
sad girl|scenecore|sci-fi|seclusion|secret admirer|sehnsucht|self-sabotaging|sensational|serotonin|shabby chic|shrine|silly|sillycore|sincere|sirencore|
skatecore|sleep|sleeping in|sleepy weepy|slow|slowed|slushy|small room|smooth|smorgasbord|snowdrop|snowy|soft|softie|soggy|solace|solitude|somber|
soothing|soppy|sorcerer|soulful|spacious|speakeasy|spiritual|spooky|spring|sticky|stimming|stomping grounds|stressed|suburbia|summer|sunrise|sunset|
surf crush|surreal|surrealism|suspense|sweater weather|tailspin|tasty|teddy bear|tender|tenebrous|theatrical|thrilled|tiki|time travel|tough|tranquil|
transcendental|travel|twilight|twinkly|uncanny|unenthused|uninhibited|unrequited love|unsettled|unwinding|upbeat|uplifting|upset|uptown vibes|vampiric|
van life|velvety|ventcore|venting|vibing|victorian|villain|vintage|vintage hollywood|vlog|voicemail|voidcore|volatile|vulnerable|wanderlust|warlock|
warm|warm fuzzy feeling|webcore|weightless|weirdcore|whale song|whalecore|whimsical|whimsigoth|wild|wild & free|wild west|winter|wistful|witchcore|
witchy|wizardcore|xtra raw|yami kawaii|yearning|yeeted|yuletide|zen`.split(/\|\s*/)
		);
		const genresIn = (tags) => tags.filter((tag) => !MOODS.has(tag));

		function mostCommon(songs) {
			const counts = new Map();
			for (const tag of songs.flatMap((song) => genresIn(song.tags))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
			return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag);
		}

		// The song's own tags, or else the ones of its album or artist.
		async function tagsOf({ uri, title, album, artist }) {
			// This part of Spicetify can be ready later than the rest.
			for (let i = 0; i < 100 && !stopped && !canAsk(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
			if (idOf(album)) {
				const from = `spotify:watch-feed:album:${idOf(album)}`;
				const all = [];
				let song = null;
				let page = 0;
				for (let offset = 0, i = 0; i < 4 && song?.uri !== uri; i++) {
					const { songs, next } = await feedOf(from, offset);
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
					if (tags.length) return { tags, own: true };
				}
				const near = mostCommon(all);
				if (near.length) return { tags: near, own: false };
			}
			return { tags: idOf(artist) ? mostCommon((await feedOf(`spotify:watch-feed:artist:${idOf(artist)}`)).songs) : [], own: false };
		}

		/* Wikidata: the free database behind Wikipedia. It knows Spotify's ids, so nothing is matched by name. */

		const wikidata = async (question) => {
			const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: "json", origin: "*", ...question })}`;
			const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
			if (!response.ok) throw new Error(`Wikidata answered ${response.status}`);
			const answer = await response.json();
			if (answer?.error) throw new Error(`Wikidata: ${answer.error.info ?? answer.error.code}`);
			return answer;
		};

		const factsOf = remembering(async (key) => {
			const found = await wikidata({ action: "query", list: "search", srlimit: 1, srsearch: `haswbstatement:${key}` });
			const entity = found.query?.search?.[0]?.title;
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

		// The property for the Spotify id of a song, an album and an artist.
		async function facts({ uri, album, artist }) {
			// Only real ids: the address of a local file has names in it.
			const about = (property, kind, from) => {
				const id = new RegExp(`^spotify:${kind}:(\\w+)$`).exec(from ?? "")?.[1];
				return id ? factsOf(`${property}=${id}`) : [];
			};
			const answers = await Promise.allSettled([about("P2207", "track", uri), about("P2205", "album", album), about("P1902", "artist", artist)]);
			const [song, record, person] = answers.map((answer) => answer.value ?? []);
			return { song, album: record, artist: person, complete: answers.every((answer) => answer.status === "fulfilled") };
		}

		/* Both together. A genre that several of them name counts more than one that only a single one does. */

		const SAME = { "rhythm and blues": "r&b", rnb: "r&b", "korean pop": "k pop", "japanese pop": "j pop", "electronic dance": "edm", "intelligent dance": "idm", "jazzy pop": "jazz pop", "heavy metal": "metal", "african popular": "afropop", hiphop: "hip hop" };
		const BROAD = "pop|rock|hip hop|rap|trap|drill|house|metal|punk|indie|r&b|country|soul|folk|jazz|electronic|dance|alternative|edm|reggae";
		// "00s pop" is pop, and Spotify calls songs from all over the world "english hip hop".
		const PLACED = new RegExp(`^(?:\\d0s|american|english|british|canadian|australian) (?=(?:${BROAD})$)`);
		const NO_GENRE = new Set(["", "popular", "vocal", "music", "singing", "song", "album"]);
		const NAMES = { "k pop": "k-pop", "j pop": "j-pop" };
		const spelled = (genre) => genre.replace(/(?<=.) music$/, "").replace("hip-hop", "hip hop").trim();
		function keyOf(genre) {
			const plain = spelled(genre).replace(/[-‐‑–]/g, " ");
			return Object.hasOwn(SAME, plain) ? SAME[plain] : plain;
		}
		const partOf = (small, big) => big.length > small.length && big.endsWith(` ${small}`);

		function rank({ tags = [], own = true, song = [], album = [], artist = [] }) {
			const sources = [
				[song, 4],
				[tags, own ? 2 : 1],
				// A long list says little about one song.
				[album, 2.5 * Math.min(1, 3 / (album.length || 1))],
				[artist, 1],
			];
			const names = new Map();
			const votes = sources.map(([list, weight], which) => {
				const vote = new Map();
				for (const genre of list.map(words)) {
					const full = keyOf(genre);
					const key = which === 1 ? full.replace(PLACED, "") : full;
					if (NO_GENRE.has(key) || MOODS.has(genre) || vote.has(key)) continue;
					vote.set(key, weight);
					// Spotify's own spelling finds the most playlists.
					if (!names.has(key) || which === 1) names.set(key, key === spelled(genre).replace(/[-‐‑–]/g, " ") ? spelled(genre) : NAMES[key] ?? key);
				}
				return vote;
			});
			const checkable = song.length + album.length + artist.length > 1;
			return [...names]
				.map(([key, name], place) => {
					let score = 0;
					let from = 0;
					for (const vote of votes) {
						if (vote.has(key)) {
							score += vote.get(key);
							from++;
							continue;
						}
						// "Thrash metal" and "metal" back each other up.
						const near = [...vote].filter(([other]) => partOf(other, key) || partOf(key, other)).map(([, weight]) => weight / 2);
						if (near.length) {
							score += Math.min(1, Math.max(...near));
							from++;
						}
					}
					if (from < 2 && checkable && votes[1].has(key)) score *= 0.6;
					return { name, score, place };
				})
				.sort((a, b) => b.score - a.score || a.place - b.place)
				.filter((one, i, all) => i < 2 || one.score >= all[0].score * 0.3)
				.slice(0, 6)
				.map(({ name }) => name);
		}

		const known = new Map();
		async function lookUp(about) {
			const [spotify, wiki] = await Promise.allSettled([tagsOf(about), timed(facts(about), 5000)]);
			const more = wiki.value ?? { complete: false };
			const genres = rank({ ...spotify.value, ...more });
			const complete = spotify.status === "fulfilled" && more.complete === true;
			// Nothing found is only an answer when everybody was asked.
			if (!genres.length && !complete) throw spotify.reason ?? wiki.reason ?? new Error("not everything could be looked up");
			// Spotify can name the album and the artist a little after the song.
			const identified = !/^spotify:track:/.test(about.uri) || (!!about.album && !!about.artist);
			return { genres, complete: complete && identified };
		}

		return {
			// The genres of a song, best first. An answer that misses a part isn't kept, so the next time asks again.
			genresOf(about) {
				let answer = known.get(about.uri);
				if (!answer) {
					const forget = () => known.get(about.uri) === answer && known.delete(about.uri);
					const asked = lookUp(about);
					answer = asked.then(({ genres }) => genres);
					known.set(about.uri, answer);
					asked.then(({ complete }) => complete || forget(), forget);
					if (known.size > 200) known.delete(known.keys().next().value);
				}
				return answer;
			},
			// Whether everybody answered. If not, there may be better genres a little later.
			finished: (uri) => known.has(uri),
			facts,
			rank,
			keyOf: (genre) => keyOf(words(genre)),
			stop: () => (stopped = true),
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

	function search(genre) {
		closePanel();
		attempt("search", () => Spicetify.Platform.History.push(`/search/${encodeURIComponent(genre)}/playlists`));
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

	const link = (genre) =>
		el("button", "sgn-genre", { type: "button", title: `See ${pretty(genre)} playlists. Right-click for settings.`, on: { click: () => search(genre) } }, pretty(genre));

	let drawn = "";
	function draw() {
		const genres = settings.show ? current.genres.slice(0, settings.count) : [];
		if (drawn !== genres.join("\n")) {
			drawn = genres.join("\n");
			text.replaceChildren(
				...genres.map((genre) => el("span", "", { "data-genre": "" }, link(genre)))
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
							? current.genres.map((genre) => el("button", "", { type: "button", title: "See playlists.", on: { click: () => search(genre) } }, pretty(genre)))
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
		} else if (panel.node.contains(event.target)) {
			// Keeps space and the arrows from also controlling the music.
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
