// NAME: Discover Feed
// AUTHOR: Pops
// VERSION: 1.2.0
// DESCRIPTION: Swipe through songs, look up genres and find similar music.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"discover-feed","name":"Discover Feed","version":"1.2.0","files":["swipeFeed.js"],"icon":"<path d=\"M4.5 1.5h7A1.5 1.5 0 0 1 13 3v7.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 10.500V3a1.5 1.5 0 0 1 1.5-1.5zm0 1.5v7.5h7V3zM5 13.5h6V15H5z\"/><path d=\"M7 4.7v4l3.2-2z\"/>"};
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

(async function swipeFeed() {
	"use strict";

	// The feed can't do without these. A Spotify update can take the others away for a while, so they
	// only get a moment to show up, and then just the part that uses them is missing.
	// Spicetify's own way to ask Spotify isn't there after every start. Spotify's is, so it steps in.
	const asker = () => Spicetify.GraphQL?.Request ?? Spicetify.Platform?.GraphQLLoader;
	const needed = () =>
		globalThis.Spicetify?.Platform &&
		asker() &&
		Spicetify.Player?.addEventListener &&
		Spicetify.LocalStorage &&
		document.body;
	const wanted = () =>
		Spicetify.Platform.History &&
		Spicetify.Platform.LibraryAPI &&
		(Spicetify.CosmosAsync?.get || Spicetify.Platform.RequestBuilder) &&
		Spicetify.Topbar?.Button &&
		Spicetify.ContextMenu?.Item;
	const started = performance.now();
	let warned = false;
	for (;;) {
		const waited = performance.now() - started;
		if (needed() && (wanted() || waited > 20000)) break;
		if (waited > 60000 && !warned) {
			warned = true;
			console.warn("[Discover Feed] Spicetify is missing something the feed needs");
			globalThis.Spicetify?.showNotification?.("Discover Feed doesn't work with this Spotify version yet", true);
		}
		await new Promise((resolve) => setTimeout(resolve, warned ? 2000 : 100));
	}

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__swipeFeed?.destroy();

	const STORE_TAGS = "swipe-feed:tags";
	const STORE_MUTED = "swipe-feed:muted";
	const STORE_BACKGROUND = "swipe-feed:background";
	const STORE_HEARD = "swipe-feed:heard";
	const STORE_HISTORY = "swipe-feed:history";
	const STORE_REPEAT = "swipe-feed:repeat";
	const STORE_GENRES = "swipe-feed:genres";
	const HEARD_KEEP = 2000;
	const HISTORY_KEEP = 100;
	const GENRES_KEEP = 1500;
	const HISTORY_URI = "swipe-feed:history";
	const REPEATS = 10;
	const GAP = 10;
	const MAX_HOME_TAGS = 8;
	const MAX_STORED_TAGS = 20;
	const MAX_PAGES = 24;
	const MAX_PAGE_ITEMS = 400;
	const PREFETCH_AT = 6;
	const SLIDE_MS = 340;
	const SECTION_URI = "spotify:section:0JQ5DABRtFWApcy61XJEvU";
	const MANIFEST_HOST = "https://spclient.wg.spotify.com/manifests";
	const RADIO_HOST = "https://spclient.wg.spotify.com/inspiredby-mix/v2/seed_to_playlist";
	const MAX_BARREN = 5;
	const EXPLORE_KEEP = 12;

	// Used when the client has not registered the query yet.
	const QUERY_HASHES = {
		watchFeedView: "ce10864fccc53ca77c422143ee027bacf220f9d714e27ec592905334079ad743",
		watchFeedEntity: "d1a805f815ee0c20281330317d8c00c8fce9026686a86c38bc700ccaefb9ac5c",
		decorateContextTracks: "383de00240775c39a6afe0b1055dc562b2a3930894201f9762f3fc32a74971c7",
	};

	const GENRE_URI = "spotify:watch-feed:discovery-feed:";
	const GENRE_ID = "37i9dQZF1F4"; // every hashtag's id starts with this

	// Every hashtag Spotify had a feed for in December 2026. New ones are added as they come by.
	const GENRE_LIST = `00s alternativex5HXzL46L1s
00s indieAYNMoWVfCDc
00s popAZC2Zi0MEdJ
00s r&bzhxINU6Wxdy
12 bar bluesA5Hs6efyNhY
1920sAH1ENZ2ATMp
1970s jazz fusionxATAHKxQMWn
1st gen k-popxQzE4JF6pf7
2-step garageBjxR3VaErsT
20s-30s jazzy9Pt58cZQF6
20th century classicalBVwTOZTGEH1
21st century classicalB1b9b298H8K
2nd gen k-popykYS3vcg79e
3 stepyabxVgJtomf
30coreyqC5t9dadVb
3rd gen k-popC1ugdOX9HND
4-beatCbHzeJLwbpR
50s r&bBzSBXQdY93Z
50s rock and rollziiId8Madui
5th gen k-popzJfksqrpBhn
5th wave emoyrsHx1gx8yC
60s british rockB6tOmG3HInk
60s countryzCSP8LgEldu
60s garageBuXg88F2dsl
60s popArwsfVpwBhM
60s psychedelicAiCywHTQbmQ
60s r&bxEt4ljEgerR
60s rockyboHCrOjUMU
60s soulxb2OHMfCRmi
70s countryyQbi7Q6mPjD
70s discoyO64jnYKyH0
70s hard rockxjwUN2vfJyp
70s metalC1gjIPgNzb8
70s moviesBqYvxXaR6Pk
70s popAi03DXIG86S
70s progBd7DCkbYVjY
70s punkz2itO9zvv6L
70s r&bzjNhKslqRck
70s rockB3tQBK8CnUh
70s soulzACuk7kXXxJ
77-style punkAEAiNVcSABf
80s alternativeBa2TVitRHgK
80s countryx7AfY8cjNuy
80s dancezO2d1B4ugXQ
80s discoBV7KUlhDD4B
80s funkA7Gm3NO1iJ4
80s gothBDj265s70I8
80s hair metalA8xDe1PJWqg
80s hard rockzynLGmLZoZs
80s hardcorexQnDs7sPTYk
80s indiexXE1S0OVOsB
80s j-popBGEzE2DK5hj
80s metalxqhhJWhUj2Y
80s new wavexqq4iayfGfr
80s popAnpvdQKCKec
80s punkyoAeY3HxE4O
80s r&bAJ9GZtNeil7
80s rockCvrzt515c4v
80s soft rockAHi9idr35uO
80s soulxOK75colDTS
80s thrash metalzMXUB7HaBXB
90s alternativezEPazy0MwlT
90s countryBMVpSrNjiM2
90s danceA9zh3Rc1heW
90s emoBTtEr1EUhra
90s eurodanceAnPYP8bKBp9
90s grungezMpIQPEYe5p
90s hardcoreC1krKlCvyA0
90s hip hopA5f9774Hwm5
90s housez7uToYXaGG7
90s indieChkfCB9KI7m
90s j-popC5ec3GrseCs
90s metalcorezPkVhqg7xsX
90s popyAB0jjNuAMo
90s punkBaIr1AzeJ5T
90s r&bzjwTrq2b2Bc
90s raveztx1xlWU1Ps
90s rockyNPJMAplEtf
90s soft rocky29wXLSlb1C
90s soulxMdOqSJXGsp
GialloxbYqwYW6cQI
a cappellaz9iZgfdrIEZ
abhangxPHOby6Eqzu
abstract hip hopxO9wx54Risj
academicxaQVNKkql37
acceptanceA9LpkfM5xzp
acid breakszCuhp62oHnS
acid cabaretzwfzaRrcpiu
acid croftzhX9lNrQy6J
acid housey6bL1e5Wshf
acid jazzzrk6HEBQVjA
acid punkA7xNlodsXQv
acid rapziFEyEVnV2l
acid rockBDybStBMsbH
acid technoy84VyONWaKP
acid tranceCiXfTjsZ1DD
acidcoreAYszyfwKyUQ
acousmaticxHZvciG6n9A
acoustic black metalyGvjPuptxMA
acoustic blueszQAqXcQblec
acoustic countryyESNgcYq3GE
acoustic emoA7QDLKxSKIN
acoustic folkyo0sWFwUGli
acoustic hip hopCcAW9fflQGg
acoustic jazzyXJNGNCgS2l
acoustic popAwICT1LsS5p
acoustic punkzOa31vlRGYr
acoustic rockzakDCdQzfu6
acoustic soulyPSVT90Pq5s
action rockzxHiO6CJpP2
active rockzIik0LzTaBZ
adelaide indiez6mLQVtGviY
admirationBnPCgatCkhw
adult alternativez7GG563LlSy
adult contemporaryBB7m4hf79yn
adult popyV5sVXi5QSw
adult standardsAZEg1maxhDK
adventBD6z4UV9sjG
adventurecorexMcwmFDCjfQ
aesthetic rapAVegxoaoKuo
affectionateyULAHKl7N0s
afghan popxTUXEQs42o6
african american classicalBaXv2C9jVx0
african blueszXLdtdI7Uax
african electronicBsRi6x9yJzp
african folkBevU8EBdr7I
african funkyUoNUFnETpn
african gospelxq4x3w26GuR
african hip hopzMdflZBXMy3
african jazzC1si1U4rE7n
african metalzt58VZ1ADEi
african reggaeAOdo2HUrqRo
african soulxfve0JaflIH
afrikaans gqomC5H1hcRHcyN
afrikaans hip hopyR7wtgcco9r
afrikaans popz8Hlp8Fht2q
afro cuban percussionAYVu3fiWiD5
afro dancehallznZnvbsGmjv
afro drillxnHG2bzEg70
afro houseBAKDokIVBJ3
afro jujuAKgFPDJFnF1
afro psychC07gRtS2N5A
afro r&bzVaEDetOYvJ
afro rockyBjOOUETwQg
afro soulBuMFmF6YJ27
afro techykKhnB5BGX8
afro-cuban jazzAW4sY2COAgA
afrobeatxyaJOWovpl9
afrobeatsx9cLhbQ4tLJ
afrofuturismyfstBxplzMk
afropopyFdoZgL47Xe
afropunkBrE1X2ZvZHF
afroswingBIrhIpC7Mzx
after hoursAyoXdUFnNuR
aggressiveAhbtF6viQYD
aggressive hip hopAbJZ0QSBFd0
aggressive phonkxPhn2ZoiRJn
aggressive rockxUciSk7GBfG
aggrometalzvTyxRz9UfP
aggrotechAWqKzguyOkY
agitatedAU6k0RZFazu
agronejoC3rnJOjcF16
aguinaldoxCH3QXx7oSI
al jeelywRnM37tMq9
alabama rapASJXB87qqk2
albanian hip hopyJQ6jqH6PJi
albanian popzF8uHzmoFMH
algerian chaabiAxxkuPXPslq
alienyjjRQ6CKjOB
aliencoreBEG8JFsmQ7F
aloneBabw0MckIKo
alpenrockA5PBNiLumQL
alt countryC7h5QcgPZnQ
alt idolxMG7Bf97uCy
alternativezfTOERppBDj
alternative americanaAPqJ8Wfh0D1
alternative bluegrassBaR7xZAsSQb
alternative blueszfz3vGVixKn
alternative country-rockxv2pNuNgUTI
alternative danceCkBPcAukzgb
alternative electrozssXbSpJ6vE
alternative electronicyv50trpn7km
alternative electronicaBth6DyO8AeS
alternative emoAYWYVEugUDt
alternative french rockCmb6rMDDLZg
alternative funkxi88OZjqsu0
alternative gospelxgKnLv41nCZ
alternative hard rockAQNjYiL7cCM
alternative hardcoreC5BwIpoFXml
alternative hip hopxNboYgrmT20
alternative indiex9sACxhozS1
alternative metalx5JKqYJ3wZD
alternative metalcorezmjrgZUsKid
alternative popBoxvYkx3xLX
alternative pop rockz4ptGNRaFHC
alternative r&bxdbTBnJ9Wjs
alternative reggaetonxDfMbNCmu1w
alternative rockAcbO2ZIVHDx
alternative roots rocky61Hqhvap7a
alternative soulxlzbUXVmPzH
alternative tropicalzyd59PAULuT
altéB00BqrgMd3P
always singleCvERpbxJWIr
amapianoxi5qLPP9LlA
amazedzkoJlQNbxQa
amazonian cumbiaxWn2nR8Wff1
ambientBjPFglWCzaP
ambient atmosphericBjhOXPno9bU
ambient black metalAJWkA5i4LFI
ambient chillBLJprPY04BW
ambient countryyjK192zyk1D
ambient dronezb8CMCxpFFF
ambient duby8NAGRb7oxI
ambient dub technoxNuh1ayM3eg
ambient electroAgXkEarLdJk
ambient electronicBgD2BfJ1sBO
ambient electronicaxkk3BXz0t9G
ambient folkC9EiAxMrszN
ambient houseAfKPn5kCoBE
ambient idmx6FpdmUVHPX
ambient industrialx5uH8aLZITU
ambient jazzyssFVhfIrSW
ambient metalzBuChKBbrwb
ambient noisezrnGyE0lxXq
ambient popxDI9dlWgw3C
ambient post-rockzPW7tTkDSvs
ambient rockC2KpMVRR8Kp
ambient synthzLMKWKDUCyp
ambient technoycQKwW7r4XI
ambient tranceBsOlZpqO92S
ambivalentyhytr54kHVb
american alternativey98gQPhj3bf
american classicalB0Kum7b6wit
american contemporary classicalzP4nxR69EtW
american countryCfyGQtQ67pb
american death metalBqcG6j2XRAO
american early musicCtxn1kfTRn8
american folky90irLQPB5I
american folk revivalzsuqjK0erz3
american gothiczXaap1MBBZ6
american hardcoreAguMcSPspvz
american hardcore punkBDvlUGrACyo
american hip hopA1LzfaMcy4H
american indiexaT8PTSMIzP
american indie popzwYXvtdJDSs
american melodeathC6joTJeYSge
american metalzWTHuyBAXe4
american metalcoreAQpBJw8mOu5
american post-rockAp6BDakBIDd
american power metalAqWW5x7lfgx
american primitivismBLo3AyDZ9TJ
american punkAdvInPpGzQi
american rockBfgPZx2fOjr
american rootsxkfZpOkJs3a
american skaxKhc2p3GgiO
american thrash metalxsJC7u93LZj
american trapzGvIvsv5Yjz
americanaxxJoQSFOWyC
amharic popCtMVoVPeXXj
ampedy9hpswqoLk8
anarcho-punkyKswYYpukBJ
anatolian rockx8mjgqOC2rz
anemoiacorezaiLl1F7HFd
angelcorexC1gCMANOaY
angryz3UUNGgwnha
angstyCFsYjk4IGj
angst popzBwNIGpaZdz
anguraB1g5Kt1AyUa
anhalt ebmCssXBs3IerY
animal singingAnjDo92z9jq
animeBUuaq6Ty3QU
anime gameBtUmu9nxTDU
anime latinoCr996VLHEJ4
anime rapAYLqODoJNCJ
anime rockztvBgKUZRde
animecoreCu5h7K1CPwS
annoyedy5rlKnqShaD
anti-anxietyzei6DlaSHZi
anti-depressionAhJpulJFASA
anti-folkxm2a7wABuzV
aoryhQwxFmFJNo
apalaAXBiZx3owAX
apatheticxtfw9ZcDYDN
apocalypticzdJD50bJves
appalachian folkxrgb1YyOp0S
appreciationBi4luOTy00v
aquacoreAE8j08LlSQP
arabeskyz3ud7rSkO3
arabic alternativezBLzlqyS4aw
arabic classicszZ1VzUKGbFS
arabic electronicAj5JG0SDUtB
arabic experimentalAg5qcotKNDs
arabic folkCeYLLUt7Emj
arabic funkxWbMw4Gzshr
arabic hip hopyANKSXHYWSt
arabic indieBQahCbN3tFU
arabic jazzAizS3XtyzBC
arabic metalA1KD74dDL4S
arabic popxVnGLfMbbGx
arabic trapxOicfKYvshx
arctic ambientxL4RTOE8HiM
arena rockBVd3RRxcXcX
argentine alternative rockxXwteHPvFAg
argentine folkx3YI89zT4nu
argentine hardcoreBRmvsx5eb6r
argentine heavy metalxukGWkcqZ0z
argentine hip hopytuqyYkJswa
argentine indieBtn0KPNRqif
argentine jazzxIpUkJbKkwT
argentine post-punkySw0RoKlU3y
argentine punkz7BHch96UH5
argentine r&bAVR6DPI0y8Y
argentine reggaezaI0ezREYYB
argentine rockyrfVPQP2HRe
argentine underground rapyBX0b6hMXUr
argentinian metalxxTmtMPrr4p
argentinian rock 80sxYTwy0F36iT
arkansas countryAXImbThNrWN
arkansas indieBOviM6WLM0Q
armenian folky5KBY5Y4hLu
armenian hip hopBPrAbm7YLMl
armenian popBhSsrgD9UI8
arrochazabBPc6KNZK
ars novazoLYmGVscwh
ars subtiliorBUC6BqsxJ3a
art decoyTErdwuBKIW
art folkznyjRickPfX
art metalzruBGxWeWGU
art musicA2miR5wpAI8
art popzKbBW8P81k3
art punkyVmx82SkZyL
art rockzFi706qgi05
art songBmzuJoicdZg
artcoreA4hWio7mY5f
artisanADMjOjtUMCS
asakaaAR82vCrPtC2
asbury park indieye8OSbWiUch
asheville indieyoUyifQrSjP
asian american hip hopC9l1sw9mhx0
asian hip hopBbBIU4zG1Z1
assamese hip hopxQXIvREwtOY
assamese popx3jNmYPGw5n
athens indieyBsQPv2oqHy
athleisureBmCb5ZYgoiQ
atl hip hopBSEFem3B3e5
atl trapzmJ9UYpZU2d
atlanta drillyZMYYB43hbw
atlanta indiez3mizwXOxOp
atlanta metalxBPaXcWA9cd
atmosphericxqJ6jmmtrXk
atmospheric black metalybO9dbghq3u
atmospheric dnbBDqIUQqFT3d
atmospheric doomyFUun7gpgwK
atmospheric sludgeALEvRf2oErM
atompunkBEMiv1VSc7h
auckland indieBMQ789g3pzX
aussie drillx6lit6SFlCW
aussie emoAYJzcfnMOJ5
austin hip hopxdso2FxMApl
austin indieChCPJcKVVkj
austin rockyQac1H5Dhot
australian alternative rockzEahIOSN2id
australian black metalB3A41MbBfN2
australian classicalz4QfNtQFkbH
australian countryz4bhMQXiCfB
australian dancey7usVnCq8qA
australian death metalCfjikMPLW2G
australian electronicayJVXOLWpv9t
australian electropopBjapJ3xjPJp
australian experimentalAd8SvcWU2Uk
australian garage punkzvfcCE5vgOt
australian hardcorex52eBtxhvyD
australian hip hopxU5UxyKsv8S
australian houseAgl9iHg2gjp
australian indiezfpmGBU1uCp
australian indie rockATls16S1mOi
australian jazzzut1CuwI1Uc
australian metalxbSRgjX4C3e
australian metalcorexuxOo6xT80J
australian popB3byWX8DdV8
australian post-punkCwlENWr32Ex
australian psychzBlIGZH8hTT
australian pub rockBUGOFEkkIp4
australian r&bCwUOKAB31kr
australian reggae fusionBGKQOmejwEP
australian rockxVo0gHkC0R6
australian singer-songwriterAuepIBalT7T
australian skaBmKdoyH3Fdj
australian technoAxOBv7AkGPV
australian trapBBInlwhwfZb
austrian black metalzK1lSvMENEQ
austrian hip hopziP0YDWTSIg
austrian indieC3N2wgWS76e
austrian metalBXNzCBZgd3c
austrian popAforL4NFgPr
austrian punkxJHl3Y9ZGva
austrian rockBBSjHtpcON3
austrian technoxUH7Ix36F0D
authenticy705b9pR8zV
autonomous black metalBpJQOqi7Alu
autumnBYXEVlj3YH7
avant-folkBSvGa4pkZvU
avant-funkCpCi9b1QIJz
avant-gardeytkGIshYZFW
avant-garde black metalCeAEiNbLiPj
avant-garde death metalC5VsfVoFhol
avant-garde jazzxZZ72hqcQeL
avant-garde rapxJLehYqjEbh
avant-garde rockzssCvaesjvK
avant-hopyTqmLI6zdfC
avant-popyKCZ6NV7dxX
avant-progyFszQFSWOAD
avoidantxfMCK8nzgoI
axézIgHTb9FFoa
azeri popyRfOnjFUzKe
azeri rapAgY9pDZ5iuH
azeri traditionaly5visq7zrHs
azontoxVLtQz2zn3f
bachataByxudjkKnfv
backpack hip hopyIwiDYYQ46n
backwoodsBg26tcS2LAC
baddiexm1NrJS6pK7
bagpipe rockyNqoKNtzKkD
bahai songsyPN7z9JehP3
baithak ganaxeJaP4GbA9h
baiãoxlzaCiQ4o5d
baja indiezH7Oxjx4ikz
bakersfield soundAMQRZYHy3yl
bal-musettezpx8tMurXEL
balearic beatz6E2m0q38yu
balinese traditionalxQs9cHD2iQQ
balkan beatzQjjtKxj8Ta
balkan brassxGRrYzFRPGP
balkan folk metalxUxublvTxzX
balkan hip hopxQHjdsv4NV6
balkan metalC73jTCC5opJ
balkan punkCaMymNDmpgp
balkan rockxt74JW9LFoh
balkan trapB36xMlIDwNz
balletzPZDHXKvFuk
balletcoreB6uQGi4yTpy
baltic classicalzD6U4mNhQI4
baltic folkB4votHNglWB
baltic metalAF0aABX0l2x
baltic post-punky9ZDjphIHwD
baltimore clubzE2nPaGpr8U
baltimore hip hopAntNu3cR9oK
baltimore indieyUsGeQl8naU
bambucoxjNPPyPAJ9x
bandaygmD3XimQNO
banda carnavaleraxOwaQpaXX0y
bandinha do sulxEplkZpnHWp
bangla classicsAvgdHldJbom
bangla metalAr3rlEBGNjB
bangla popBy2Y6U0Nssj
bangla rockBb8xDq28PIc
bangladeshi indieASzuwRlbljl
barbadian popx3mJiJYIsn2
barbershop quartetzFmKLSR49ob
bardBz8nQPuP2Wd
bardcoreAROE45GUNgw
baroquex3F89bgdsGd
baroque classicalCk9qiGlUAWn
baroque ensembleB2jWAHF1yyX
baroque pianoAExBqwn22yc
baroque popxRDO7jVhqsH
baroque rockz7SgVaXI8Hv
baroque violinCwMcOEzUqbC
barrelhouse pianoxlfrD92xsnS
basque folkxYQaNWNaEy2
basque metalza9yaP3p8Qj
basque punkBu8235u1Rdu
basque reggaezDOdZJUzKXl
basque rockxpw2DDSiSx7
bass housexnle5w518IG
bass musicze5nXaPM1of
basshallAvM7Da8BwmZ
basslinexbqq2iNGjBD
batakz1odz8nfzn1
bath indieyyD8JAsw47L
batidayEuw36HmqxS
batidão românticoypPCVhwSlFF
baton rouge rapz9ITf0uV6LL
battle metalz7ML66PINYq
battle rapCkRys8g2amh
batucadaxGyFSQibZ8r
bavarian hip hopB7VxL3lh1sa
bay area hardcoreyq9K0hpqJ2H
bay area hip hopC6CUtNvj4Zr
bay area indiexxzKapdVXDG
bay area thrash metalBsEZwY6nCuF
bbeA9LO60dDjpa
bc underground hip hopBWLNGy1pz6J
beach gothAv7DBnY4uGw
beach housexzz6XFmsdrO
beach musicxPtBZCqArs0
beatboxingzljeBds6rW9
beatdown hardcoreBx9twWha7X9
bebopBj5w5HKAIfq
bedroom popxC87TMkSfzB
bedroom rockB4bVvQtzyWY
bedroom skramzBYL6xC4WwtV
bedroom soulB41lzf91H4n
belarusian electronicz1kpkGGD2GI
belarusian folkyWt7Bn0Mu8X
belarusian indiezC45AqWYCeB
belarusian metalxZRIIRvEmi0
belarusian popC6p8zA45ljY
belarusian punkxCmmJAMUz9L
belarusian rockB1C72Y5wavh
belgian dancezIe4Kq8A2FJ
belgian hip hopyjq4LMECMCH
belgian indieCbYBXYosn1u
belgian jazzBL6ULWyWrbD
belgian metalz51MS8ILz6C
belgian popcornyazZ1rQ6K9A
belgian punkzi2yMWs031C
belgian rockAD4hTsAspVe
belgian singer-songwriteryGO6MvEI22U
belgian technoADX3GuWIgKM
belpopA5ShbsLuOdD
bengali folkApGzckVdOaY
bennaC3DCU34veoa
bergen indieA5n3pgXU6sX
berlin hip hopyXoMoamFNE3
berlin minimalBiU8DUblACI
berlin minimal technoyiGp0JwdI6o
berlin schoolBFMfIOzT6ih
berlin technozz1nXJ2DFIl
bern indieAQ1ypdHBg7z
bhairavAbpVo9Q2S41
bhajanBLmJo5Mtpq8
bhangraA7lONmQxwTH
bhojpuri popxkN1ZFc1gVo
bhoopaliAwqhZX15aLD
big bandxtTo6Xdz3fY
big beatzhBvM5sAo8q
big roomyfijOiX1gG3
bike-punkywCrF6jNPDV
biker metalAGVIQsOTMpF
birmingham metalyxnCYuqPEU8
birmingham technox6B5xnKPI1p
bisaya hip hopzVXrUCeycVn
bisrockyl9gOwEsge2
bitpopC0MRF2dkt7o
bitteryPqKGTnu2IZ
bittersweetCw37yQf0Ovv
black 'n' rollxexLnNRZxiF
black americanaBZOcbGosnuE
black catzS7tDwJaEXl
black comedyyebwKKh1xSt
black doomAAfpV793bzg
black metalAxODdhUtOMl
black midixSvIrB0dN0I
black noiseC303Z1XAXAY
black sludgeyHFxbb2KnDx
black thrashxxf2SbWSsNd
blackened crustAOTMlgM6pDF
blackened death metalyx4lC5QsSwb
blackened deathcoreBwyni2ZCxdB
blackened hardcoreygBTsaKfoiD
blackened punkBdF3qkKITv1
blackened speedyJSf3yM5j3i
blackgazexnyfQe9GOQh
blackwaveA2HgIjO3q5Y
blasmusikA4hUURN8Nre
bleepxnTDUjCS4Ih
bleep technoBYqBMgjjiWe
blissA1s4N9YqDOm
blokecoreBPyrUWeTTPe
blood boilingAHYOGnDDEpP
blue-eyed soulA14SD9vQDXH
bluegrassAKQU6Ufwg76
bluesyBwNRTRlRfP
blues balladxE13po25fYu
blues metalyWuIY0ODL7y
blues rockzfK9v2rrxpK
blues rootsxbS6bxE49AL
bluesy rockyKdcIEJ9HwP
bodo popC6MD1er3uqt
boerenrockAV7iuLByGAU
bohemian baroqueB6UBBiPIDT8
boldzg3NSt1057c
boleroyj0sWmPFKLU
bolivian hip hopyu8BQ15DAac
bolivian metalyryoi3of43x
bolivian popyr9HVztPXz9
bolivian reggaeBTBRst8kIKa
bolivian rockCrqKzEGsHnm
bolivian trapCsYs2tsTKna
bollywoodC9gvUZwp4mJ
bollywood lofiyBNWR33Kbpe
bolobedu houseyTbrJHWan9Q
bombaCdrddAJj8iT
bomba y plenaxfZV3rdtvvQ
bongo flavay5Uxf3MnwMs
bongo pianozTRa1yP1zuK
boogaloozGAaHoPtAel
boogieBQsiUmFEb69
boogie rockxSC3w3STScl
boogie-woogieBTnOy4FZMLf
boom bapzgdLXddrGLJ
borschtBFFUCJjYWb2
bosnian popzNoXgffdPCS
bossa novaAspgX90V0SB
bossa nova jazzxEZFHuNwZ14
bossa popzo6GiQRiy1h
boston folkyKiEWGlCvIf
boston hardcoreyQ4BmhvcqXp
boston hip hopCnSFgvgjMUi
boston indieyWMbAyhlwyU
boston punkAXBPhfYgtUT
boston rockxaeGAIZCGGO
boujeexF8cD09liUQ
bouncex3IzoEfk3Dh
bouncy housezpHqVF69Puc
bouncy technozRfPk070EFw
bouyonz9zjc7yRA15
bozlakBNXZ4w5ujEE
braindanceAlXEo3sT5f2
brass bandCmSnFuy2kNm
brat autumny9boSAujOcY
bravadoxFPKjJrnyUu
brazilian bassy1wjqJTt6JL
brazilian black metalzvt8NelPWhs
brazilian bluesByjZAzIwfYl
brazilian boogieyKVWYfpQeMO
brazilian christian rockAJiFpr8iTrY
brazilian classicalByWT26XIhEL
brazilian contemporary christian musicztFLDN2zvSG
brazilian death metaly0o3VgobQ6s
brazilian detroit trapxQxMHOqSdwH
brazilian dnbA7EkeLzKda5
brazilian drillzeqgZLq9XVM
brazilian electroBzpoPFxPnzb
brazilian electronicz3PyCK6cBx3
brazilian emoA4xeOUSakns
brazilian experimentalyFjlYK6m0oD
brazilian folkC3oQm0ngpui
brazilian funkABej6zqACac
brazilian gospelzQxoMJn7Rhd
brazilian grimexMr11s5eUmu
brazilian hardcoreyBwdaPWfrm2
brazilian heavy metalzVHXDtrhYS0
brazilian hip hopBEt3dBrYC3G
brazilian housexkhch8ksNyS
brazilian indieAhH9TfHSR2V
brazilian indie rockAeBxYr0tKLJ
brazilian instrumentalytVpTpcbrua
brazilian jazzBgcMHoCi9dg
brazilian metalCxiF6eeKY0W
brazilian metalcoreA8VnixtMCxA
brazilian neo-psychedeliaytV4Lickv46
brazilian oldiesBFEHZEhMMn4
brazilian plugA8yttxrkpsa
brazilian popzAatO7tKw3l
brazilian pop rockyQZAj2ihweg
brazilian post-punkB2eijVSIrcg
brazilian post-rockyUhRNbQnTzg
brazilian power metalxlbR9oX8j1A
brazilian progressive rockC4UXyasRO2J
brazilian psychedeliczeY4zjdqDID
brazilian punkBTai9ij7RR7
brazilian reggaez4SglzUEMzl
brazilian rockA9tgfbscitG
brazilian skaAoLj7OxPAgZ
brazilian soulAg7JrD1A42I
brazilian speed plugAmj4WKaafZq
brazilian stoner rockAMJ6gH8xBRb
brazilian tech housey2YCTtz33KH
brazilian thrash metalzqi05JAUgqX
brazilian tranceyHlkJLgXc5A
brazilian worshipAbOB7b207Hy
breakbeatxvQaYCGTc57
breakbeat hardcoreActhnG18DWK
breakcoreyolsIJWEZmU
breakupyVi2hjxmwNA
bregaAzndX71iD91
brega funkAIPGPnJzOA5
brega românticoyKVnzHxvoeo
bregadeirazkZzlymLfJq
breton folkxlI88lb66e2
brighton indieyJUCxWoTOcV
brill building popBic3rbynadH
brisbane indieyurvfggojpK
bristol electronicywF6BcVWqjb
bristol indiexD981lLEaNp
british alternative rockx3QLkEsPN7C
british black metalxcebu2Gn55K
british blueszzjDWhfDxT0
british blues rockAc54iBerkha
british countryzuWjBcwMboQ
british dance bandzXdzcE6CpsB
british death metalxlfvdmaSs9x
british experimentalySDz2sLeESy
british folkxXqjuWwmbPs
british folk revivalAX44L1OK0H5
british folk rockBHpjUFtvy2H
british funkCeWmRoL5lzr
british hard rockA5gCzGYzzEZ
british heavy metalzXI33f7HRAn
british indiexhi9PbOSMkf
british jazzz0Yu4MZcmVN
british metalySq68uGCMAw
british modALvgxDFKONb
british modern classicalC9nVBnjjpvs
british pop rockC8BkIQX2ero
british post-rockyNVA0wd52ns
british power metalxt6fDy0TPgp
british psychedeliaBnMzQMeLbAD
british rockB6mxElkHP8j
british singer-songwriterBJpuK1OLCeT
british soulAp5LyomvU7w
british soundtrackyMRv9boXTgG
britpopzBJowftyHC5
broadwayxm4kX0GkrN1
broken transmissionyi6Jm8nakmw
bronx hip hopAkg2PgjAV36
brooklyn drillznKVddIime9
brooklyn indiey1v8DedB6eI
brutal death metalBHBowKmlVmW
brutal progAiEsGiX6DJM
brutalismxtDkAyYiCZJ
bubblegrungezlCYxHkxWae
bubblegum bassATry6W1xtOB
bubblegum danceC3SZ0mDHnbn
bubblegum popAI4qzQjCQxe
bubblegum punkxA7VP2P0EvI
bubblegum trapAy3mJjzE4aX
budotszqCdZUloLyb
buffalo hip hopxhX9qZBoexb
bulgarian folkylaX2NQYVVU
bulgarian hip hopAEcqjsoIbC4
bulgarian indieyB22K6xqr7y
bulgarian metalBx2weMn9euq
bulgarian popAyuugeHWWS9
bulgarian rockAUcq6cB6LAU
bulgarian trapybwZ3c39fbj
bullerengueA8gNKn0ax7y
burmese popyig8SxEXnOK
c-popx7UjqB4Bb1Y
cabaretzQYgclmIJYV
cachengueAn21xKd2lvu
cagoleBHurcaGmfYs
cajunyw8jc4Lplt5
calgary indieyfhQyZruaCv
cali hip hopyisVutuLFZW
california hardcoreA0VxIUP5Hxn
california punkykFxjEkxn9d
california soulAIssKPMwbUh
california soundCqm3RK2ysY6
calmAuNm8b3UCKb
calm before the stormx3rb2OFOr3h
calm classicalAgmRjAtVjDu
calm meditationx5ZBkvagedB
calypsoyUElSQSDiJi
cambodian popAvVNt1uKRyV
cambodian rockyuLE19lPw6M
cambridge choirx9Z3GrsSEIu
campfireBcKGZ8FjtFJ
campyA3ZKkC1gK62
canadian americanaBrA7HHGZjGn
canadian black metalzmROCbhAYbe
canadian celticzppWGeE1ku0
canadian countryzCwK6alHJ9X
canadian death metalBWZd7urCDMt
canadian drillzRzVtDsYVEI
canadian electronicxlModlXGN9i
canadian electropopAGUf0ZjyeAk
canadian folkygpOSisAN9H
canadian garage rockyUZ4qQGrcUb
canadian hardcoreBeeb5AAQXb2
canadian hip hopB9oyZv45zJB
canadian indieC7B8XOJRoo5
canadian indie rockzBHpJBrxcGp
canadian metalBNVjfkxE7o7
canadian popzm0a8FcsmjB
canadian pop punkAWa9RAxlIKV
canadian punkBiMcGADQuBs
canadian r&bx4k8KbPeSLU
canadian rockxKuX4HgI4OZ
canadian shoegazeBYP4moNDBr9
canadian singer-songwriterAhPe0JtvtQZ
canadian stoner rockyiBxgmuVEdl
canadian thrashz98pr2rsLjU
canadian trapzTv0FyesCnh
canarian hip hopBzPJrnDsAZH
canción melódicaz7wUl7BokZp
candombezA3pQlk5oYi
cantaditasz9eYD5Wk35N
cantataACqD7x3Y3ap
cante alentejanoAbBTyHSP8Uf
canterbury scenexowxedbGeDd
cantigay6ws9b05ypA
canto nuevoyQNQnMOAybY
cantonese hip hopyToiYIKtjHu
cantopopAk8dgZ9CnUY
cape town indieBNMsv1lDaNT
cardiff indieycGECsz8TqL
caribbean metalAZjHAnQ6Dcy
caribbean soulByp2hre7UmO
carimbóAv4VCI5kdIU
carnaticxlRnDcTxM3a
carnatic instrumentalAQHelZHj7z0
carnatic vocaly8IkI6CJPN1
carrangazkNXEz4Rh6o
cascadian black metalyJ0uTpbje6W
catalan folkyJRpm81kGas
catalan metalAXphyWiT90d
catalan popBjYEBz5b7Tb
catalan rockxFiRxPyrDhB
catharticxpiXabuUQj3
cavernous death metalBAsnGrskWXZ
ccmxi3tpRFtUbZ
cello metalzhFdpcJ58uD
cello rockz5I3gd5g3s0
celticyNIYQ7L5FtT
celtic folkBCdTHyfH6aG
celtic folk metalC8SSI7bTfOu
celtic folk rockBR22l7PcnFU
celtic fusionBjo9pG98LeA
celtic metalBXCtHK88w8i
celtic new agezXElz4Kq9x6
celtic punkBQNB009DmRy
celtic rockx866O3wQNBB
celtic technoAPg4QMU3jiA
central asian folky8IsVgghuWn
cha cha chazcalOCnxwg8
chaabizUAibndws6Y
chacareraywpPhl6tQf0
chain punkAB6MpmO6Glr
chalgayNAcXrYc44H
chamaméA57twMgJ49E
chamber jazzCiETgkKXhe3
chamber musicyGs8Hiy4wew
chamber popy3SJO1FwHrQ
chamber psychCihvtBwDhCT
chamber rockCheseOKYylQ
chamber-folky8jDCo8ueLH
champetaAgCBE4sMLQR
chansonxgKuJ5786Ql
chanson paillardexKBVy8DIB7L
chanson québécoisexyw3bhFL8Kc
chaouizdy4pGVeRHA
chap hopAFyS61KzOxx
charlotte nc indieAWAmiVH74jo
charmingA9WhxIV3IWD
chattanooga indieBrQEpPXioGn
chattyzIApw1ZVui2
cheerfulAKuuQcKswoW
chhattisgarhi popxPSWcoka3HT
chicago bluesC7iWTUP9Fos
chicago bopBLNHqxIoTGh
chicago drillzJx3k7SE5Ta
chicago hardcoreBke5hS9BB9p
chicago hip hopz3JP6h3Q3gs
chicago housexhyNWmX6iF5
chicago indieyT4KH2aoGad
chicago jazzxnooMuqIdHe
chicago pop punkC1f1D6NBAsq
chicago punkzABUCMyLDFK
chicago rockyq9RQQ9YbiE
chicago soulBYbs0SsYgFn
chicano punkBDuflWEr4Mr
chicano rapzju27qGAiL6
chicano rockC3bZDFYGkP3
chichazZ1l9xJ8OTs
chihuahua indiezAOw5OxOGpj
children's storiesAzhna0ze2PP
chilean dancehallzL91bNs1Epu
chilean drillBDO578u2XKI
chilean female hip hopA3dEDVdMOeu
chilean folkzh3MvcEfwct
chilean hardcoreySwtf3wbL5H
chilean indieCdw7itpEWEZ
chilean metalyEz6jmT1LNF
chilean popyQ21lbKdQLE
chilean pop rockAsw3ResFrpg
chilean psychedelicCdtA1n36mJb
chilean rockx4L49ymLaQE
chilean trapx4a4YAOPEnG
chilenayIL2mWR7C76
chillxyBffLmjhwO
chill alternativexHvkjpjkEgw
chill baileAmgGyIvXZwa
chill beatsAqYXxkpsTA1
chill dinnerznGSe57mAN9
chill dnbAebIDfkkKYB
chill electronicyH4dHK5MjMp
chill guitarClvQRrzn6um
chill hip hopxs407bTHibF
chill houseAMZUBnZPKdj
chill instrumentalysotXa1KD69
chill jazzAAlMKRbwCm1
chill loungeBUsmO3AYAuR
chill morningyZLc0p9qG9i
chill popy469VEIaJKz
chill r&bxxT6enKQ4wB
chill rockxcUr2E5Z9YV
chillout tranceAI2iEEdXzv1
chillstepBuhByv3tURL
chillwavezAYfMbea75o
chimurengayBETIpYfaMg
chinese black metalApb6cjRl6TE
chinese classicalykq8k4kDNa3
chinese drama ostzv7gkU0lUEi
chinese electroniczataEFyuZBw
chinese experimentalzm4A7uJZhmU
chinese folkxXB1bkblK8B
chinese hip hopC2AWSNvftfa
chinese indieyRFauTYvWPE
chinese indie rockzi6QwgDNKBz
chinese instrumentalzCP5ghoN1Pj
chinese jazzyA4rYjL3K99
chinese manyaoysdLVmWCCvP
chinese metalyNauUydQzKE
chinese metalcoreAf8Ed8yvDpM
chinese oldieszAHZkLgfilL
chinese operaBshMQrpKhWn
chinese post-punkxIbPLDAonu5
chinese post-rockyMBXEfHk2f3
chinese punkzgPvNLU20th
chinese r&bytpbk9OHyCw
chinese rockytaqjlctsxw
chinese shoegazeAGVmxJO2df5
chinese soundtrackxeDQaJgsGlJ
chinese traditionalz9qq5ofw32T
chinese worshipBLKONB49Vsa
chipmunk soulxzKtiYWV0a7
chiptuneBZswUUDwVeO
chiqui chiquiz3GkqkcbqJy
chopped and screwedCakW1DqMJLG
choralC8LWgS3PrYn
choroAcokjrl2Z3q
christchurch indiezhvXSkmWhkT
christianBthW3iTxI4s
christian afrobeatsxhYHsvddOsz
christian alternative rockB6VKjXwPben
christian black metalzBf9B72URtV
christian bluegrassAPepod9wq2f
christian bluesBSEfwnKxQFd
christian death metalyMR3creIiDi
christian deathcoreC7XDDYkNqjt
christian doom metalAMiXDxdZfFb
christian edmCdecJgL9Q5U
christian electronicaCndMsFCh6tm
christian folkzWos3BSs1Tr
christian gothAeSUEnmiYLG
christian hard rockCoS8PzIUPpB
christian hardcorezu4L20Z0CwS
christian heavy metalAiPzkf2iZUt
christian hip hopzS9YkFIrWBY
christian indiexamV8k1Uc0f
christian industrialAxlvGgD3jLA
christian jazzB83n7V9amqe
christian kompaCfsmu9RTE6f
christian metalB9Ey4wj4XVx
christian metalcorexFgyd5OiWje
christian nu metalzLqytPpb7r7
christian popApxSjvgkXPL
christian pop punkC3KsCkNC5lD
christian post-hardcoreAxY1mq9o1ft
christian power metalAG68LhKMXsk
christian punkyWCj3RWFcqV
christian r&bzN6RIotm1xg
christian reggaeC20HLDMNu9S
christian rockx8ujkXGuMVQ
christian rock-metalxCwVKKu60Al
christian screamoAlbzzsjUzYP
christian skaxxeZjUn55Gz
christian soulyURSCL68guq
christian symphonic metalzfPsNvUHHNC
christian thrash metalxDHX45yfMVR
christian trapyrvYm5fi5MF
chumbaCohSJmEltMi
chunchacaxgphNr63WGj
church choiryqDYj5wLdEL
chutneyzyd1ok2mREp
chutney socaBnEFbK6U8fo
chèoAdWshZ8e5ku
cincinnati rapByE2AcY1EPp
cinematic post-rockxNdQNSiBM2O
cinematic rockAkYGXvEYmeF
cinnamon rollCodYcuc5SlE
circassian folkCt8birQh0rJ
circuitBfASn8OQTe5
circus metalB1gEzvuesih
circus musiczK7w61YpkBk
circus punkzj9rdOYe6N7
city popxWbbuqU5vV6
clap and tapAId6HtJhQGF
classic alternativezgxX80tMvaj
classic belgian popzRzpjDbFzT3
classic bhangrazOoQihdzQx5
classic black metalBEeZU13jh7l
classic bluesBNBuSsxDX7L
classic bollywoodBrnydSQpxqJ
classic bubblegum popxGu1Jkh8aum
classic canadian rockBsANNJC1hw9
classic christianzeEUHPbbWWm
classic cinema vibesBwT6K03pGpd
classic city popxyBHk3lpADE
classic classicalCvYgaR8dkXr
classic corridosxR3jDPs88aS
classic countryCeYoSNG9JNC
classic dancexj09DRsmokF
classic dancehallAAEDJ8r9dt2
classic death metalADCwjUL1VWs
classic drillBEKmprv5j0Y
classic dubstepBZYNbaldIh4
classic electrozmFvYiBEbIV
classic finnish popzpsY43vwfhA
classic folky4yejkk3DOW
classic french popBGsdXJD4KvH
classic goazt7HR9Sz4ar
classic greek rockAa56zb3FChC
classic hard rockB0Ybur9mFLh
classic hardcoreB2XTIeseFaZ
classic hardcore punkAtR7SEm56L2
classic hardstyleCkr3HAHRY3Q
classic heavy metalBPfTlvxCGt9
classic houseA1DBYAeZgs7
classic iskelmäxzXRL1GGlET
classic j-popy3a9h6Ee5Ml
classic j-rockyzGCXvwKWTA
classic jazzysx3Nxa0W4V
classic k-popAp1qlAYFW57
classic kizombay9K0G0iwxJw
classic korean popA2UmoQjY0XD
classic malaysian popyhfqkPWRwVX
classic mandopopyNixxXaqEZR
classic metalyKRkBJzcNLI
classic nepali popBYmOIMnjFFZ
classic norwegian popxRFkNsddV3y
classic oldieszlY50Z7R3Nd
classic opmATsuIOvg1FT
classic orchestraB6JPsJLltI7
classic persian popB5yDKsYrfwo
classic peruvian popy8efpAHAImu
classic popxVIYTMSiYoh
classic portuguese popxdrBEOl1ibS
classic progCau1MXHeJfv
classic progressive rockywSJ5Xnqfgd
classic punkyAx0UwdvMow
classic reggaeC1iY7JEeAp3
classic rockxu1GNbztcPj
classic romanian popxpyfpYUv2JL
classic schlagerAqeW25RQ3aC
classic skazza4m3Rzlu2
classic soulAAnuwfnxT74
classic soundtrackANhcHxAlTrn
classic surfyPYyMuok25C
classic swedish popAhii8I3zOu5
classic technozUyuMT1AvFM
classic thai popz3ASKBTJmrC
classic thrashyzzr9A72XrE
classic tranceyrY0z2yEmDg
classic turkish popyQpG836sMHz
classic venezuelan popznj2zJ7lmzw
classicalyTAKXQsqCTe
classical ambientBSsFqim5R2C
classical celloAfbAbeO8TJD
classical chilloutzV83hdFt1zb
classical countertenorxgOBbN4YPcg
classical crossoveryC3myNwdb7X
classical danceCfz0pg1thEp
classical dinneryYdYU4TaLhO
classical fluteyqNm7xjxyi3
classical fusionBosGoXxjF2m
classical harpzqem533aIet
classical hip hopzRVzIguf5ch
classical jazz fusionC5FjZuIwvlb
classical mandolinBuCeob1UVmQ
classical metalCjJnMTtUthV
classical operaymrfnCaifIT
classical organAjr9k0cN0Rl
classical performancexpSNVnciCYy
classical pianoyxNlttmAYDU
classical readingxqPOFPzr3GR
classical saxophoneA5VMklmZkTm
classical sleepBdWp2RY12H0
classical trancexkaZaxqyjst
classical trumpetyCwkLhIexfs
classical violinxUq4JF3jbGv
classical vocalC8NiXSA1Pqp
classyxWG3Kw33nSM
clean comedyx3FmjrYs8A5
clean girly8kGLE9UtF1
clean rapBhvxJDUtrlU
cleancorexgBsuFdwOv1
cleansingB1eMN8ijFlq
cleveland hardcorexwppsbpT752
cleveland metalyoirKv26adS
cloud rapAlsMiCn2uJT
clowncorez9u5DMGN5h6
clubxQLIwT2q6LD
club jazzyEfik4dLZWE
coastal cowgirlBiyGmbwhHig
coastal grandmothery44YMudEjob
cocktail hourA10GxYf0DJ4
cocoBRbTnmrNJVO
coimbra fadoCw41YpXBo0d
coldB2ZOMyMTMvc
cold rockBKo8eclSWeB
cold waveA515QIQGdEj
collage popAKe2ZAWrotQ
college rockBxhWeBRVE1R
cologne hip hopBcr0MNyQ7cU
cologne indiexWuoYNKJKPH
colombian black metalBHVIvXfnKDR
colombian electronicxbPbOUicbRw
colombian folkBoj5KcvYaae
colombian hardcoreAe4MqbBzwA3
colombian hip hopyImOyRlq270
colombian indiexxy675oh7Zs
colombian metalzjomVBIsyJH
colombian popz76KxYx6t8C
colombian punkC5J5QQ6rgeX
colombian trapxyQ3L1666YP
colorado hardcorey8ftzUwH9vG
combativeBeKujPrHtWg
comedyALZHuxO05f3
comedy metalAbMBtBidHjw
comedy rapxkTUFuYS8bT
comedy rockASL8nZxDlsV
comfortingxUgeMX2ouqu
comfy synthAYonIndfE8X
comic operaxnZhjTAV06j
coming of agezkG7Pd72yuC
commercial countryALm0hi9ZvKo
compassionateCrPcg9yQFH2
complextroAGhY5ku3D88
compositional ambientyGuLARklH6K
computer musicAb1SCvGz429
concertoAaWJcvDr2et
confidenceBeqWIsBrpwq
congolese gospelyym970PmhOV
connecticut hardcoreC7qq9N5tMQt
connecticut indieBaZxvbKVx3t
conqueringCr68ZWy6HI4
conscious hip hopAOSu2BWMILX
conscious reggaeA3dakpZWSXL
consortxVjycpdau1Z
contemporary celticxz0519GaEcE
contemporary classicalxLS6DfifDyG
contemporary danceCpwRzUHCAiw
contemporary folkx65QdYB9rUi
contemporary gospelzgK3JJFewUD
contemporary jazzzUIX13cxPPK
contemporary popy1wHDBHRnAU
contemporary portuguese musicA6RQcsJ3VNc
contemporary r&bBmue3gZ6HZv
contemporary rockCu0jmO5kdbG
contemporary worshipBOP9ycsiI6I
contentedAZqKYWMtf8U
cook islands popyigq2mHPgJk
cool jazzBp5As6VRcTI
copiumC0LrOFcdJNp
coplaxQlVnqMp0er
coptic hymnsyrOdyySE2e7
corecoreyuGM7EQcZE0
cork indiexxA42BkCN6m
cornwall indieAZukfimkqql
corporatezwZyHIVgxdv
corridozONlemRumZ6
corridos bélicosAkwQq7vwlSq
corridos tumbadoszKvzRW5GdJp
corsican folkxofFsHtI9Iz
cosmic americanxdi4Dav7q0W
cosmic black metalx43Wrjid32Q
cosmic death metalB1ve1P0H7mm
cosmic discoASnb2OveCWa
cosmic jazzxTBlMrHJNm6
cosmic post-rockxkJsW5h0ZSz
costa rican indieCcXwLNdvt7f
costa rican metalxCIFDrgZnCq
costa rican rockyXSh47tzVZB
cottagecoreyrmtaQUytAd
cottagegothzerHutSjiXe
countryAiVg1IVsGEK
country americanazSJPZ9QOmcd
country bluesy3sCXVtNSTc
country christianyVEEbHp894h
country dancezREpu3j22Jo
country duetszhavNr5hfGb
country folkBx6iq23kVlY
country hip hopANgE0CGbaJg
country love songsAjCsuZBwHvw
country metalAYiMGruV5ST
country noirA49SutMqiTK
country partyymC29puls1i
country punkzPUZ958aYQZ
country quebecoisAYtDb3LmDWD
country rockAm0f7lNRplq
country rootsCszZIOps1oj
country trapAnAVSkLfAmd
country worshipzISYkJV6git
coupé décaléyuoAqSjp1IB
courageousAxvgbVvC4C8
coventry indiezGvhgwAhKUa
cowboyyGyotZ2acgX
cowboy countryzKfZVTKt66G
cowboy rockzLDsJNuQCxW
cowboy westernAzjcX1mxqkL
cowpunkBRxRLf6fuaL
coyyBvAT1KOElh
cozyzwfpBcdeMbE
crank wavexLEPwPD5DUa
cray crayzvARpuxElw6
creamyCj9wOmNyEmW
creativeCpayd7vRH3b
creepypastaxFgjq9zPXl1
cringeAEvx7pDWYS2
croatian electroniczEBFJw4crL1
croatian folkC6ck4KyMMjm
croatian hip hopzSmKomFTlWs
croatian indiez1Pu82xct5U
croatian metalBlrcqdjjLNW
croatian popzxCGVJBahXd
croatian punkCxvNq1Dzvy8
croatian rockxHJStrtT9Em
crossover metalzZv1GGhR7ae
crossover popCgIbpTKnrV0
crossover progyHs9U6ewAhD
crossover thrashCkSu6xuX2Uc
crunkCm3tyOL7toA
crunk&bCbxlRbVrnY3
crunkcoreAwCbOqX6QCn
crust punkxdNrW4d9qZy
crustcoreyDB1uEUtrS8
crustgrindyEOBX2P7mwe
cryingAGpzYmVyTbs
cryptoBPqwAd5ObdE
cuartetozlfcgeq76GL
cuban alternativeBWwgDMk598l
cuban funkxFC7nmza1Yv
cuban hip hopAnHgGD1TROa
cuban jazzzo68Cc1ftfn
cuban rumbaBUInxpPzwLl
cubatonxIVnWT6ogZK
cubismzkPJcLtijm3
cuddlecorexODTd4JzZSp
cuddlyAlQBq2iysP7
cuecaxRX77UJhb9e
cumbiayKMOz1Ayfk6
cumbia 420zZiWqjoLCES
cumbia norteñayY25Vtq8P0N
cumbia popAOdneU2zoKh
cumbia rapBRsbxM7yoAt
cumbia santafesinaA1axCpL7Yj8
cumbia sonideraxc54KGwEOm4
cumbia sonorenseAhId92IQKnT
cumbia sureñazVvgEatMm3G
cumbia villeraBBs8RHKsSn6
curiousy6PkBq8u4Sg
currulaoBj5EdJ9Jsip
cutecoreCfItxewPtxH
cutesyAW4INvES8IV
cyber metalAaznb3rXL0f
cybercoreAN9rH3XkhGY
cybergothys1EuqF5Vc7
cybergrindCjMBduxfYdu
cyberpopz5mcAfFrA71
cyberpunkAO5aT9VwDhD
cyberpunk metalCtNOF5dwqw8
cyberpunk rockAujCUu8SSjA
cynicalBA6iivpXp7g
cz/sk rapA4RJga2KemR
czech alternativeBA23fbVv8Ds
czech black metalCgEAsaTFV7D
czech classicalCe3bVRJzmxH
czech countryz3H0FMtifWH
czech drillAJlZ24ognB7
czech fairy talesBIssSvY9YY7
czech folkxy1cHHQ5aPE
czech hardcoreAcLGQXCOcqQ
czech hip hopA7rLXMQjXpi
czech indiex6eUZ5eNQsW
czech metalAzphgVAe9dB
czech popBfLW7mvfiiU
czech pop rockyUiUyz5EULi
czech punky3h6VSHOhx4
czech rockB3K1901txfj
czech singer-songwriterzQ8tyLOwZcN
d-beatyx3ikOsOQEN
dabkeyIzkTJTjfFU
dad rockzmcrsjoVe5c
dadaismBGX6wiET5af
dainay4zKFrNAlGj
dallas indieyy8EW794zG9
danceBk42XFUd8T8
dance coversxD9qHvuBjoQ
dance metalywh0vCB2dfY
dance partyyR2wcF14RvK
dance popyOnIhLI9yTC
dance rapxu7jTWR36Hb
dance rockA8Wpr3yh8MG
dance tranceADVAydPXuu9
dance-funkBHwMD9B5FtR
dance-punkB5vAEypfnPY
dancefloor dnbyJpjBHM2XS1
dancefloor jazzAzbzcN2uDxe
dancehallyLbsP5WeVYB
dangdutyuUWEKVXKtB
dangdut remixBmyKxHOgPkz
danish black metalAfJIu3beQuP
danish death metalzKj9CiQqhf1
danish folkx707BgL07Qh
danish hardcorezaNbz9FGa6W
danish indieC8bSmJHHzbZ
danish jazzCmwnGgHquGZ
danish metalB60m7sqEzZX
danish pop rockBCdAqYQIqLl
danish punkz80Dus5pDXD
danish rockCxf2PeyULCc
danish technoByevUEC2wyj
dansbandyQVVIGBsqpB
dansk popBie6LygWhFW
dansk rapz13Bqs4GNV9
dansktopArzUX0Jcdoo
danzónCiwenUid88d
dappankuthuzO3ea8Z3pLJ
dariacorexKra1h5rYkr
darkzFBRC7ue7ru
dark academiayUCZEsqovqD
dark acousticyM9LNuZXHkZ
dark ambientxDxwxA3tQaR
dark americanazyFj8bwFVPO
dark and new waveyRh1KEsDn7m
dark cabaretyhT03K9rqvF
dark classicalyzCupGzrpQy
dark discoxyvVI5pjHFd
dark dnbBNU6fI0REdX
dark electroAbhLdMr4CU6
dark electro-industrialB7WMxEja90f
dark electronicaAbXy0lVewT9
dark folkBI581ARvxy6
dark hardcoreyTPSXuTL2QD
dark hip hopy7NmagLpOcJ
dark industrialxQLC1pwirXq
dark jazzxscRIXNi40C
dark melodic metalyak8jMOCedf
dark metalxl7PlDQzJGZ
dark minimal technoycx5S7BYHIs
dark popACdGNCAXBDt
dark progressiveAg0Sc6sXtvU
dark punkxISFWWjYMMd
dark r&bCoZQkVI2GaH
dark ravezWvf1UFj6UJ
dark rockAH2n3ufzkoD
dark synthpopx5a1eqMYkPv
dark technoBteMJJTGqRh
dark trapyJbL5yOHeN8
darkcoreApwzUY23djv
darkpluggBBKFsLBGxRa
darkpsyBUKrwAs6kqF
darkstepC8BEOPsLQrh
darksynthzeH0o6puxCV
darkwavex3FF4eaD0Ie
darkwave industrialzedgtkW8r8S
dc hardcoreAytWlsHWyqH
dc punkzzszmqXopxJ
de dragostexe2X0CCAa1G
de stijlxXbgjHsNcSB
death 'n' rollBBWbb4vxGPb
death black metalCiqcMSxYyMP
death countryAxCr5zaLdDB
death doomyD0QtBeZLTG
death industrialxPZE5E7eZLj
death jazzBnu5BX6ob8D
death metalysXW1jhTK1x
death metalcorexxZTNadJkFb
death punkyuNzCmCJ62V
death thrashybO2J42yiOv
deathchantzg8YtZM84Mr
deathcorezZo3DiqoBcs
deathgrassAVkh8qWUOwY
deathgrindx8nlKTpJRuT
deathrockAognYyEfuMs
deathstepxQv7Fix5VOo
dechovkaAPUYyfnaSo4
deconstructed clubxBCAVQ7PBNo
decorazub2RbBQioQ
deep duby38j448UtSv
deep flowxIOyePorrVI
deep funky4mZYEsgpdi
deep houseA8DDSy9aJOH
deep techyfkbUxHxvwg
deep technoBHHi4q9tZSD
deep trancexuWvXp2tdnY
defiantxYebsv8usJf
delightfulxDW2gvgTJhk
delta bluesxL6NmS4jD01
deluluzIapOGmMcVH
dembowzbEap5xs9CI
demoscenexMBaGAdqEYW
dennery segmentxdcx2dbN1Nx
denpa-keiCeH3h9pVars
denton tx indieC1RgFsxC6YH
denver indiexAFNRU0JxlI
denver metaly21AbPWJ7z4
denver rapA3PXF1sDkoA
descargaxW679YDq9NX
desert bluesCkL8tuOxmeK
desert metalAfxaZo4Na4i
desi hip hopAphTwfJPeCH
desi popyMiL5EUJmaH
desi trapC3eOWVqXc5j
desideriumAGyX9QJQSC7
desperateBs68HdDXLWa
determinationAyWfPF0bDDx
detroit electrozcDbDZlnthH
detroit hip hopzI4vt5WRBpw
detroit housezrbejYPcHZd
detroit indiez6qCDW3mcyb
detroit rockAhYeXUy7MBM
detroit soulxxDsobyy0qX
detroit technozNLBwIWZ1eH
detroit trapBVFwOEtyfWu
devocoreB1eHsc7I91U
devotionalyDjiQT36fvp
dfw hip hopzrCsXKmFso6
dhrupadzkVxs2mTclj
digicorexI5iGCwOa30
digital hardcoreAFpCv6P9qmP
dikir baratCqY7mwtn3EM
dineryrJlRRX5uCU
dirty discoC3UiVfiWrlN
dirty electroAV7mah67lR2
dirty popxAtVQiojzkC
dirty punkCp8uwQFb9Wc
dirty rapybEbmNCmFsV
dirty rockzrmxwTLQJOF
disappointedASrynDOzlem
discozpgj0wB575C
disco funkzNASE8CsjRt
disco houseCxdLroxqdC6
disco metalBcWguea8OWj
disco rockxk8YoK0IGlG
dissonant black metalxIRL6pNtZWp
dissonant death metalAb8gxbDK0T2
distantBNs3SgEDEjd
diva houseBZ5wZL3DNSS
dixielandy6kAzRceGOr
diy emozFRIuEtW0wl
diy punkCrGSMBED92j
diziCdAeQw7V2Gg
djazzApQ5qTBMuAh
djentCiRubXRf2B6
djentcoreACXtWFGjXBv
dmv hip hopzTpt3jUhic3
doinayaB1v99Y7Ac
dollcorey7XCkoPJ7kf
domaci rockClmXEpMTuVz
dominican drillAInpEFzJ1Vh
dominican indieCqtWGunT4cx
dominican popyqpg1KrUVY1
dominican trapAOEJ6gDcfJE
don ca tai tuBH6oIWqBfmS
donkz2zOLQwntda
doo-wopxLUsnCTFlDd
doomxv2W8D8fB4O
doom dronezdtkGFRaXs9
doom folk metalzWy3Z0veodM
doom metalCvxJkIPhxPB
doom popzpdJorzs18l
doom punkC6MEerYU5rG
doom rockyHOOPPpmH4c
doomcoreA2cJgiFFakL
doomgazeysJM6K8Bi9R
doomscrollingxcHUREFusry
dopamineAZXXuChe3cZ
doujin musicxNfng7OBQn9
downtempoB0Qwdr4FQrj
downtempo bassAofM2GczgOr
downtempo deathcorezYz9iWMbFDj
downtempo electronicaCc9Qvp7lKuy
downtown vibesy3cowiHOD18
draincoreAcVEPnSeZc3
drainedzbG3UXjbdW2
dramaticyf4ZiXzDSfl
dream folkySGZn3enL1a
dream houseyHGzYKcfECc
dream musicAkgLAWM6Lga
dream popAszUNygsTpi
dream rockyadqHa5obR3
dream tranceyfzQEsa3fod
dreamcoreywThByJ3222
dreamgazeB48nm4npUKb
dreamoybC9XODQcDQ
dreampunkxwAi0de2K0o
dreamtronicaAGdECJhB1RK
dreamwavexwpcsNzny7J
dreamyz7eotZW6MD3
drift phonkBNcB6NsbPGs
drillB04CnIpOeVU
drill 'n' bassA7XMxthiGZY
drill beatsyhijKFWrCvv
drippyBCC0xELDgc5
droneBiF6rlAEtSz
drone folkxLw7Rz5Nntg
drone metalxl6nusWvRrA
drone rockxTP67TPW3pa
druidyfL3CFORXzH
drum and bassxPod6ktBE7o
drumless hip hopCipPOY5j3s6
drumstepxMRciDJGIpw
dubypfEsE7E3mI
dub chillC9Wz2whzMib
dub metalxtf1v1HNSmp
dub poetryyJYHxwOVZqd
dub punkAZQ5ruL0PD8
dub rockzfHBzozxouK
dub technozutJZAZgmYb
dubstepB7vsByoSMll
dubstyleBbKjrPX1pm5
dunedin indieAS0wYXZfoQz
dungeon rapzirZJUUETV8
dungeon synthA3LpyiS028I
duranguenseyOxl6tTaG8K
dutch baroquezI23O5k6E5E
dutch black metaly6RTsRCdefb
dutch bluesCuTmZKnKbaZ
dutch death metalzdffC97eh2l
dutch dnbCcLBVrsxEd7
dutch drilly4QRQYFr6Is
dutch folkAIz1zTHk9uB
dutch hardcoreAEeeiXRtcEz
dutch heavy metalzXSZKBCmF21
dutch hip hopxTinfxeXKVB
dutch houseyFKZxlV1i4Q
dutch indieCt6whWFEG7w
dutch indie rocky21XhvLZIYe
dutch jazzzFhyVjx5UKJ
dutch popzvHtm0PHVNm
dutch pop rapx3iIKf4P8zy
dutch progAtzbPZkN3gA
dutch punkzHkeI3bXLPS
dutch r&byqEWDzy6lI1
dutch reggaeyCX9k9YaHJN
dutch rockyTXzj7Jq1g8
dutch technoCwn0WN7rluy
dutch tranceBFVqZeeZWRn
dutch trapzLOZiq5xer7
dynamiczyxRtcQwhRm
dystopianBSfKkRuCO0O
e-questrianxu4uD82NYWN
early bluesAPUUhIPUJwz
early brazilian funkBqbr18AaOVa
early choralBtTgYTncgqq
early classicalxiC1PFLVZQy
early electroniczLvoB1qXQcA
early forróBtx970DXz8Z
early metalxqhvKCQgKzT
early modern classicalAJmh7A8SsA5
early musiczjsfFdKIQud
early pagodexHokVT72LTy
early punkAboh2hqUGOb
early reggaez3HaCdDz3kn
early romanticChAvnIzDTh7
early sambaBQ7O3xXJ66t
early soulCkWgYcx6j39
east anglia indieynfUh8Chvr6
east bay punkxNYPkqk41vc
east coast hardcorezhKe31KD4Hm
east coast hip hopxQbnGzSEK2f
eastern bloc groovezdJesmx1jb8
eastern european folkB047NL2lZtu
eastern european rockx5dE7gH2ith
easy countryBc0aQSPeMz3
easy housexbpDGoda6t4
easy listeningybdBEsn1ZLO
easy rockCvGddbdrhFP
easycorey6Y9kMsec9q
ebmASXOL4DPeEU
ebsmyFmYWZ4FREc
eclectic rockAaNCZeIJOUU
ecm-style jazzzuVhBmYAANG
ecstaticy2GEiPcqrBF
ecuadorian indiexV8HbRZiNRF
ecuadorian popC2mPESPoafF
ecuadorian rapxuaWXMSrwGr
edge metalC1TDAmtOw23
edgyzgVrg9xlKGw
edinburgh indiexjwAMV1w6Mz
edinburgh metalCgeO1TeMPcz
edmxzd4e2VzAvT
edm trapBkyDhsLFcgs
edmetalzSin3LGjNAj
edmonton indieBUYqQyfSzbf
eerieBD0RGt5XRXw
egg punkyjHXgQ3W25F
egyptian alternativexpPDfhU3J4Y
egyptian hip hopyzd9d0iYK4T
egyptian indieygKRzg0s6eQ
egyptian metalBw9j0VUJvPi
egyptian oldiesALqHajszVbJ
egyptian popAJBTTnDddW1
egyptian rockxQ0OucqUtts
egyptian trapAWsOZMYQRSh
eldritchyHIMNOBlTCM
electric bluesxVzdpSiFm3N
electric folkzAxXX9uhHbo
electric jazzzE46JKORuFB
electric soulzFyYQWk706X
electric texas bluesATClUZX8Dpj
electroynV4VKkTiHy
electro bassx3DmzWwTDii
electro beatxDeItgC2Tv2
electro breaksxeWi6vvXbsY
electro discoBOdDMxR32EG
electro dubBQjP0JAz0Co
electro flamencoAOq70CK2rBH
electro gothBuIc1WGYYGw
electro hip hopxMTjkN7dDX8
electro housexT80TEroihr
electro latinoyBxBEd9qQH8
electro loungeze8LDi9t79F
electro medievalzgBpgVn33oU
electro minimalBM8A9y6Oy0v
electro soulBKl0cnlKXaB
electro swingxoIzo4yMyw8
electro synthzqJBVTJuc6n
electro wavezbNYcb7Yzzi
electro worldxcXKaurcTlF
electro-darkAySpZdBB9jj
electro-industrialAE5ARYeZ14G
electroacousticzynj8t2TWtH
electrochillyJ4Klq4Vd62
electroclashBFSwO9RYrGA
electrocumbiazVCLpsntrq8
electronicys98PVlVUaF
electronic beatsxmcOge2atkw
electronic classicalzoB05qFLq7y
electronic djentxK1UyIN8REA
electronic hip hopxTd4ly1N8Jc
electronic industrialBvnqwpkOVk1
electronic instrumentalBwaT9QXmvbc
electronic metalyuFtjD0hB0Z
electronic rockyn8iWe6fTQA
electronicaAQNQNKQdUky
electronicoreyPbN7AyG2As
electropopAOtSy8F5rIM
electropowerpopAkCo4XfUbNE
electropunkz14B8g5Dvn5
elevator musicyBqJWQg89uH
emoyloGdK6LiLw
emo anthemy1getk4T35Y
emo metalcorexVmBuVZC5nL
emo popySIsquUQkta
emo rapBxf2pAoon5U
emo revivalBJ5qgOoWVnz
emocoreyju634CVO9Y
emopluggAG6pAx3UKnq
emotionalCaMfkl9kdBf
emotional electroniczyYOenuE5Rk
emotional hardcorexjih1Y7Z8rr
emoviolencexAg8Kt6ySkj
empathyy2RwDijHWC3
empoweringCa4zNIaaCBU
energeticywt0VdUfvr0
energizingA3fCkd5qan0
energyCmIm80JShn5
english baroquez2btwvjnBmm
english classicalz8i7kXVqPie
english folkx5v27ppv2qQ
english hip hopyz52HNgF88g
english indie rockC32shcsGzi5
english metalAQhxkL7td9Q
english renaissancezYLWXaQCCit
english rockBDRWM9s3sue
enigmaticApLroPTZfT7
enkaC6bY679wBAF
enlightenedBJJfzsTl6St
entehnoyvx4GaKUBjR
entertainingAb06e7See5s
enthusiasticBD8tFCp7D34
epadunkAZ5EMxISPnC
epicB65LRjnh6aD
epic battleBPL34l0q5pM
epic black metalyNpPhnVhY5I
epic collagexqSQnibl7lV
epic doomAqHMDHtntH9
epic power metalB7CdyqISZx4
equatorial guinea hip hopAboAwlzE15N
equestrianzRNiOz54voi
escapismBGVryaouAmc
estonian folkxyshf65qz7O
estonian hip hopAgaUfKy9yUt
estonian indieBw2UYo0D7d6
estonian jazzz0L04oYQcyB
estonian metalBgKsd1atiCZ
estonian popyeOi9K95hLP
estonian punkyJfQdgu1drG
estonian rockxnNBoFihsfC
etherealxyBxEdV9e1E
ethereal folkx9tHUHPq6F0
ethereal popBZyIhO8dzg4
ethereal wavez5Y4dv96Xce
ethiopian hip hopyTd5xXlX0Qd
ethiopian jazzzd2XQ4GsrSc
ethiopian popy8BRzhe8NbS
ethnic electronicaAW9Vncg3rr1
ethnic fusionxIasKFaWDL2
ethnic metalzA9XqxzNbUD
ethno jazzyRRGwGEccKv
ethno popzqzEu2inkQD
euphoricC2wyzBGGsl2
euphoric hardstyleyuqBXOto9DI
euro metalzh5D6fzAHtH
euro reggaeBzsAhLuHc8h
euro rockxUc7rKpVg1v
eurobeatB3burI0fcyg
eurodancezzIySzuaBfE
eurodiscozIFLzatUsAt
european folkyHzUhx4KrZm
european hardcoreyNYGvStA6p3
european hip hopAGke9l242v6
european jazzCfRvrtTlXWl
europopBy1w5UCt83W
eurotechnoAwwqHg3xydW
eurotrancezBsuT1SfzlE
evening jazzxY5UAHQYUvr
evocativeAuNAZIYfWqE
excitingz3hUZPKCEH0
existential dreadAAvYWMhtnCo
exoticays5AnvxLl6O
experimentaly7vKp7ihNhI
experimental ambientALewUaduNQ3
experimental bassyjgah6mzbed
experimental big bandzDcEYniXjwW
experimental black metalAuxC4fhp1mC
experimental classicalyShR0sQVljJ
experimental clubAjpb058fugd
experimental electronicyusCYO7swYe
experimental electronicaAgzlHB2Ad3l
experimental folkAd0ETwuI3hW
experimental hip hopAmKm9QjuZ34
experimental houseBe78OHGNaRg
experimental indieBFB8oZsTbTs
experimental industrialCaSVZkc2lCO
experimental jazzzujrKxcZK1w
experimental metalz7Vz44mQQkq
experimental noisezBRFMQ0h9IW
experimental popzYJEbcvDAII
experimental post-rocky4MmnZhYU1C
experimental punkBiP6Apxh2rp
experimental r&bzqxrQ4CrnK3
experimental rockAY5KMg4NtpY
experimental technozDkiopCLsHA
expressionismyUwCnbl7Zqo
expressiveAmDacF3Vkog
extratoneyJG1nWOFppl
extreme death metalBAmcEA6y589
extreme metalzFjkA4x2ZXt
extreme noisezqJe9TU9wGb
extreme power metalzAwx8eaZB18
extreme progressive metalBgpjjfxQVhR
fadoxrq5gniVymT
fairycoreBecTJjD8TcX
falakzrvYr0V8uE0
famous classicalB92q7CkcXVN
fancyxXw4iAzbVRc
fanfareClVc8Y0ZX63
fanficorexUQKqD7Q1dY
fantasizingzBYsmPO5nLP
fantasy metalz1obPafph5o
fantasy rockCbB0od8tLxu
fantasy synthzy2a9q6OxxT
far outyvxeCM5lZaJ
farmers marketyHKqd0smPns
faroese folkCdkBeGOxxWs
faroese indieAwQWQ8vimyH
faroese popyHFd4ibhuxu
fastBqy430u3Mpp
fast fashionBjvh2HggXaF
fast hardcorezi6gzWNWohQ
fast melodic hardcoreBRRMgYnPT8q
fast melodic punkCgY3AN8NCQS
fast punkzkiIE6S3Sfr
fast thrashxO1RIKwKCm9
fastcorexTFNVG5qgn6
fatiguedySMTQr5hthp
fearfulyHXIZ2cTV0w
feel goodB8PPhZ7B1y5
feel happyChi3PTE3Bby
female countryA1isL9lMR99
female dancehallxsOWhTlxqJl
female jazzCnPo8bHnmW7
female regional mexicanzRcLIfxBGnh
femme fatalezVvlTzp6hRa
fidget houseAG4XTWGL3XX
filkAUHSeLN774q
film feelsCfuiZZsvjCK
film noirxB9f28xbh2Z
filmiBuX12mkYz7p
finnish black metalzPDOf7HevMt
finnish classicalyB0WDKVghph
finnish death metalAjKdJBAnOe2
finnish drillAgbP4yrHREZ
finnish electrozucSvwQzOUn
finnish folkC40O6JIKrCD
finnish folk metalCeDfge9Zz1v
finnish gothic metalAPywnj1IOfe
finnish hard rockzR2jl0dUOqq
finnish hardcorezi0Fz3fnq9r
finnish heavy metalC591JHx8fKZ
finnish hip hopA6XWeJuTWKI
finnish indieyE5HUFHulQI
finnish jazzz6aSXoQWN0T
finnish melodeathyzeuyp12jSJ
finnish metalzncHbdGnIoO
finnish popxr6UBO9QMu8
finnish power metalzakAKzctZGj
finnish punkARnPgK64QC7
finnish tangoAtBgO2lWgFN
finnish trapz7hYnrDklM4
first wave black metalyoifKJGwALT
first wave emozH29c4MZ0Rx
first wave punkzHTqgrvBb2f
flamencoA8Db5q4Al4C
flamenco chillyst2gH6JRfK
flamenco fusionxMYBhTXTBhI
flamenco jazzyfsJc20bwav
flamenco metalxtuUZXZWdMa
flamenco popz5PeZCENZ6S
flamenco rockBKsXoHaIGTm
flannelxJGG8SgRfK9
flapperBXGefBTGnUW
flashcoreCmQDXJRJDEe
flemish cabaretxQiFbXI81Cy
flemish folkAnXkcTlW4Zz
flemish rapyQdDwX7qWci
flhcxmI2WauB0pz
flint hip hopCvbSwNO5r4U
float housezoCRolU3kod
flopcoreA6KHIJYGH5A
florida breakszWhJ9zVcPIz
florida death metalxfzK1PJF1I6
florida drillB9ssXoRHRZl
florida hip hopBEchdstem3R
flute rockxtKbJIP9Kko
fogcoreC1fN4bokVa2
folclor andinoBTH0OjKtzmA
folclore portuguêsx83m8APEpBJ
folkxfY1xjn6kqv
folk black metalyzJqbYPF1KS
folk danceyQ1zt7lwcpP
folk death metalystMSwRt8cq
folk fusionARCCxYG0Bf4
folk horrory1t0yKfBjhB
folk jazzAn2XRwqWitB
folk metalzEdRObRqOuG
folk popB7bRWt2ZPtv
folk pop rockBdZWZwQZqh6
folk power metalyJ4jSPsWqCR
folk punkykOPncJbi2k
folk rapyx3eJccfw9r
folk revivalBtM1QE0Rstn
folk rockA3c1mcAv6aT
folk-poweryqjNcj8umIr
folkishzGeGcWUCX6y
folktronicaxLjM4tZiD9Y
fomoxrubHHHSxQb
foodieyfcc4aK7wl1
footworkz42yheelXfS
forcefulCpUJEPgRHEB
foreign hip hopxr0wJYQxjnv
forest psyyQryf6RTDZ6
forest synthyGL3l280FJE
forlornCjqORks7bou
forróC06wxLbaQ60
forró de favelaxLMcTjvuK9E
forró tradicionalxAkk7dY0dYt
forró universitárioyoqQA7U9AbM
fourth worldzelPyhuPVDL
frat rockxjjnAYTRoMA
freak folkCsiHaTK1rWR
freakbeatAA9PQaM6Qm0
freakyxMzp52D5EUy
free folkzrzC31Zae6E
free improvisationyaKefDIoZfl
free jazzCdTbQOfpA8E
freedomBR9CwYDVb3w
freeform hardcoreC15f9uL0liN
freestyleBSWFaxWmBGm
freestyle rapzhAyADFht1n
french 60sxIlLDqHq82d
french 60s popBWJ6YVWPSRi
french 80sAwzDEnBIOJU
french alternativezTQijFAW1MN
french baroqueCf2iQ6gvrfd
french black metalxKobbzWAQt1
french cafeBxFd3IkcV6a
french chill hip hopzDUJqeUPLfL
french classicaly2TiaZDRRnn
french cold wavezBOtaF616QI
french drillC9MYCZH7kFh
french dubAxk702gNJAb
french electroBBVeTqxl95t
french electropopyNku7D3wDLM
french emoAxqE5M5aZJ8
french folky67fBTyZNpj
french funkzR6cyEzlAdr
french hardcoreBXBVOCTDZoC
french housexsrFj3yVlTR
french hyperpopy393OErKYQa
french indiexSNpz10idfZ
french indie popx6jAf0190p8
french indie rockxOHpV5DgTBA
french indietronicaBZn7ztFG28v
french jazzAsyICfaVelC
french metaly3aausdTNNB
french musicAJ9EtpdXZ8r
french musicalsC8dtVgHgciw
french new waveCvDkpHvnfmZ
french new wave rapADeKNP6nG7F
french operaC8NifSE9t2r
french popBpGfFNuSELg
french post-punkzGFn2XyFEBF
french post-rockBRHU2PY59Om
french progressive rocky4tNOS1SKq0
french psychedelicyrGDQxR5Pb6
french punkCnT2nXzutBc
french r&by9lhEAOpSc7
french rapBO03gNLCeNh
french reggaeztwu12CWamT
french renaissancezCOHf8gtyu2
french rockC15auz7I8UW
french screamoynfTZvHq1XZ
french soundtrackC4lK3T2D79e
french synthpopzZnRbLVe5Co
french technozlAKwzgVMYm
french trapB1JL5H7rRFG
frenchcoreBUv8c4LfLn5
freneticA9ybMuZRaKL
frevoC80Otld3QtE
friendlyByAdwF2XOQn
frustratedzB6bgONAGUq
frutiger aeroBAramFyLsYO
frutiger metroC2Apxqk7Ubp
full onBf0c2aphcwr
funA0qcOHdUZqP
fun dancezVord3kpk5L
fun metalCw1we2f38Ik
fun punkx5cuVu6b3e9
funeral doomxmsgawW8mG2
funkCvTkCN2jbhY
funk automotivoASOBBAoI0SI
funk conscienteAvRzcev0Uee
funk de bhzvdjDbbPkjh
funk deboxeycMBlGNGR01
funk fusionyrge9MMJZYA
funk melodyxRxNcCOhuVa
funk metalAwqtYp967E5
funk ostentaçãoBlr4HS7Ugqa
funk popzsAKk89yHAf
funk rockxWN9yzPEzci
funkcoreBS9M1Mt8t78
funkotxIJ194UV0On
funktronicaAhKwB2swcp3
funky bluesyD9O1Ne3Rs1
funky breaksAOOEKgZbX6U
funky discoym6t5IOtE2r
funky electrozC4qtYKJpnd
funky hip hopAb3AjiYXPHU
funky housexNckr94Hv7p
funky rockxutvh7b3Jl3
funky soulx3S5SkYl9KO
funky technoxTYSPdnNKzx
funnyy05PqefMOad
future bassAlopLHdmoqm
future beatsxWDeikZn9Sk
future bounceB4AterfBRKM
future funkAYBGb69Qlt5
future garagexnhxaKUVxvZ
future houseycs627CirjO
future jazzBYI46DOE1DW
future riddimAKA3djcE5k2
future rocky7dzODQUSFv
future technoCaIwCygJ6wg
future tranceBr5MmaLqTe2
future trapzJTAw0E95vg
futurepopA3wDMwEi3nx
futurismypkr5iwFXOX
futuristic swagAQMCyMk2ziP
fuzz rockBt147bmmrdD
fuzzpopyrL6e1VDCzG
g-funkCdRbk5QflbW
g-housexpgqfbujBAe
gabberBjYUiUu1UP3
gabonese hip hopz1LCKi4ScOb
gaelic folkAZc3kzjEW5E
gagakuznUVTh1Sfma
gainesville indiezphf3EAGLxk
gaita zulianaCgcYjIygXYz
galant musicxzNHts142gt
galician folkyIEIbjysDUO
galician metalAhocQShBJlk
galician rocky9l2s4CJAkB
gambusAgUXbmDUIjh
game nightCoosFu5aNmC
gamecoreyOk4jEdKhpg
gamelanCajj571MmMj
gaming dubstepBI5PYtHQahC
gaming edmxcfh0bcqmOb
gangster rapALzX9BaSmsY
garageBlLFjbbPXRX
garage bluesATrZHVRdcVK
garage popzIXOiavU4GO
garage psychzvrHd1unlIo
garage punkzVYO35IHPld
garage revivalCiDf86WPjer
garage rockAb1SH0e58Fw
garage rock revivalzZWc5Z4lNJL
garage surfxxkB3GPzzCX
garhwali popx8doSIdLqRZ
garifuna musicxKME6LeQsyn
garo popzRdsc00Cjys
gavotteAzrR6VuWq2a
gearheadxUEHEzvQGKW
geek rockBOl8EEoy4jV
geekyyQmWpGiAiio
gengetoneBUk5FBRdHHK
gentleyvCVjbnyfsM
gentle classicalBW0uZnE10Ki
genuineAYK9aj9ldDE
georgian alternativeCbGQ9nyHMjO
georgian electronicAB4lObT2yhz
georgian folkxoCuWfEvMbs
georgian hip hopzEB80z7iqxU
georgian popAzcBrlPWhtO
georgian rockAsQODdAZHTA
german alternative hip hopxyXT7wraYlX
german baroqueyfgDUS2tak1
german black metalCaqsbM5Nxfr
german boom bapyCcnRnnexh0
german ccmxmgAc8k4zeC
german christian rapxLPz4Fe0Lq1
german classicalC5FOthvKJ4q
german cloud rapxn0n9NUeNQU
german countryx3z3HJGOCYy
german dancexIqCTex9VAk
german death metalzqXrEOgxyO4
german drillBkNyGEu61ZS
german electroAbVdEXPxo3e
german electronicaAay98TBpRG1
german folkCmgQTOgJxrd
german folk metalAMcYphDI32S
german gothicBX7GRD7fh5S
german hard rockxLLfLmJjlXc
german hardcoreBeEoq8EsDFk
german heavy metaly9mpqsK0PGL
german hip hopxz70MtINDzt
german houseCojOjb68GnI
german hyperpopyTNNZmQOmhU
german indieCg4n1TpNxsm
german indie popzumjj6wI7rh
german indie rockzCascxoKMEh
german industrialByTrz06PIP6
german industrial metalA3JMzRVF4JL
german jazzxXyDnI3M6HG
german metalCnQi3BE9TuT
german metalcoreyURVdezABva
german oldieszboml7xPh0F
german operayjtYkiRqkkL
german popywdFq60qV9Y
german pop rockBMABnqYEGSF
german post-hardcorey8XZbmEeSmA
german post-punkxvi9mSYdbro
german power metalAn8KPOcpBfT
german progxrjCGnHW2VA
german punkx4CZlMBmneS
german reggaeC2LpiYb5yR7
german rnbBgmeKEJC1ER
german rockzE6BQ85nWXc
german romanticismz3QYEJ52xDg
german singer-songwriterBv5OSfzmaSn
german soulBNpaB4JTInA
german soundtrackAxoiLdhes1M
german stoner rockyvPKPsQ057P
german synthpopBEF69so4hWw
german technoBV4oMMr0Q9t
german thrash metalyO5ZD7uQk39
german trapxA1zqWMbywt
german underground rapBC8YLEiIVEY
ghanaian gospelycOSH36BAXX
ghanaian hip hopxkpOSIuDCsF
ghanaian popyQpOWb2rAsG
ghazalzgK85uFK4Ul
ghent indiezKIjY1nTIfq
ghostlyyYqc7PtsUdu
glam metalAYdCb8OYU3z
glam punkziAYJP5ejw4
glam rockyiLlPEK15sX
glasgow indieyWtdor6pPZV
glitchyPTIzE7J6Hd
glitch beatszmlYK37iQdL
glitch hopxsWjfIDw89Z
glitch popBotcAPs7VGN
glitchbreakB4NSvivXcGv
glitchcoreAyPvzAM6cDz
glitter rockBnN2bPI6kZi
gloomcoreBcp5lgopU4G
gloomyB5MqFVLpVzh
gnawaxMqXLgy1iVw
go-goBF9PEGJcUm5
goa hip hopxaU2sXIi3BM
goa psytranceBJjCgHPx3ad
goa tranceAn5Hcwdn9AR
goblin modeAydvbESNDJ4
goblincoreAjq5QwT1UHH
golden age hip hopzJcI3VXBEDI
golden hourz5b9RxsXLx1
golden oldiesBjS4asACsUB
golden retrieverxY6WLN6q9gi
good moodASpODjzGqLH
good vibesBWLOncU2EVP
goombayzVEJR8WjNXf
goralskizXiAdyR3Ifl
gorpcoreAE2U0xWFFYh
gospelz3NXAjt3mwz
gospel amapianozWK7QLdf3nw
gospel bluesyauMyETgnkG
gospel choirCnMWxM75bYn
gospel drillB6WgYVTGtSp
gospel jamsz2D5H90F0py
gospel praiseCtb6d6McFVP
gospel reggaeBlJ3DgMSrsQ
gospel rootsCmnXijNjHkB
gospel soulxSPAIdC0ozo
gothAhW6EcB1wQE
goth and rollxx4GeHpWBo7
gothabillyBYBtowa7P7L
gothcorezj6xH4mEc2r
gothenburg hip hopCkvsMjYFQRS
gothenburg metalB6QjPuNE5nV
gothic alternativezMsLzcDJl4P
gothic ambientyUFDjPvNF0s
gothic black metalzF3Jq3dUxWU
gothic countryzHYJy8Asxoh
gothic darkwavex49gOAD3nmI
gothic doomzvyKTUDSHPj
gothic folkAo82I2ThI5x
gothic love metalAFvMMxrnw2U
gothic metalyRpo3BZntOd
gothic popzkq7G35ovQz
gothic post-punkBODZAxw22Am
gothic punkAyfrWdIQvKG
gothic rockyWWw55ga9Ku
gothic synthzstqB49OReW
gqomBL8915UJf5L
granola vibeszFUPTG5zdfu
grave waveCoqEJAoQK9r
greboxqLDAcNVl4W
greek black metalzUqafpYl6Sw
greek drillCvvVNqTOU7F
greek electronicCpmCXTDNbCw
greek female hip hopzG93rc0K9L5
greek folkzRrxtT1sTJC
greek hip hopCiE4row01Wf
greek houseCkxXNLqXRjf
greek indieAN0SrHVLw41
greek jazzBgaXHjkU9dR
greek metalzvELmhX1oPX
greek new wavey1H1JTk2vyA
greek popA1O5Gn68QG1
greek post-punkzxyv5HAJ0vd
greek punkxBwTzamSrsp
greek rockB0Ad75Ui1Ax
greek swingynGUCmOT2dy
greek traditionalzNts08WAigb
greek trapC5GaNtBiksj
greek underground hip hopBAVpl4rb8UE
gregorian chantChiA2r6m6LM
grenada socaykStLPpzwqC
grimdarkA3ABrBVDrGv
grimexCoUYx5VFDa
grimewaveybTrFEx4JVW
grind death metalBaObS7Llw2q
grind metalBD1zP8G4H5y
grind timezGOpm4syUAy
grindcoreCoMqhx4zzYy
grindhousezRYq9wqDxYb
grindpunkAz8ROn1sdFW
groove metalBfSEasMefyX
groove rockAiHEZci54IO
groove thrash metalySAKrnojy00
groovecoreAGHIrw9o6rD
groovy death metalxftBp2YtXhT
groovy jazzzTX9udjdaKk
groovy socaAofU1ys8WoC
groovy technoxQOIXJKLFgs
group soundsxBSLAsSF8Ey
grungey7m3vjx4uDH
grunge metalza0KnNKayGP
grunge popBGGpsiLmyvL
grunge revivalz5hDsxwrkFd
grungegazeyWCHZfKaf8M
gruperayMIWnvuGnEr
grupera classicsycOWP5gAFmM
guabinaB4gs0cz1WYg
guaguancóybMcxsvhLLr
guajiraAbwTKltNNt9
guarachaBBfEEUjuFzI
guarapoybRbEB1wZ1C
guatemalan metalxOgi7yuIURD
guinean hip hopAilytn1gcWL
guitar popyulixOmWa6x
guitar rockxlfCLwRoajz
guitar trapzwrzFZFIRG9
gujarati garbaAkE41sFBWYm
gujarati popyCeR72rZQOC
gulf hip hopztuy7IGriQ6
gumbéyXzlU5PBthW
guoyueBpkCd35UIh1
gurokawaybbxrq7MTfE
gurokawaiizk6iy6810BI
guslexdGXaSXfWqv
gutter punkAtXHqB7JMbW
gutturalAKzCI59sVyC
gyaruxnGlmgxAv9r
gym hardstyleBBwPzBr6rdj
gym phonkyMCszEpQmpd
gypsy balkanAeYvJXpacRW
gypsy folkB7VVIUVlDxh
gypsy fusionAINQ0JFDWcx
gypsy jazzxiLZlScZnxx
gypsy punkxTzRwv08Fnl
h8000APuOpMxd3pD
habaneraxroRbCaEuQZ
hackerCqQyeqYDM6k
haitian gospelATmDwZcvq6k
haitian rapBXKx8jhXDQl
hallyuClQPU9sEcDh
hamburg hip hopBnGz3Uq8WHN
hamilton on indieympu2Cxl1dl
hands upBgauxavEdbH
happyA6TfZHc6vq2
happy classicalxMB7lYwvhgz
happy danceyRCpxkB6pPf
happy emoA04ZtvadXZO
happy folkxH6qYI0nk4K
happy hardcoreCaIOa9481z2
happy indieC7w58uPUFIy
happy instrumentalARGfLo3zxPw
happy metalAndsCZsqV9L
happy mondayB4JbvXbcSLT
happy morningzMzXgFepJaH
happy popAqNvYsN0ads
happy rocky86JpPqc6x5
happycoreyzTvqrT3eYs
haranazhztTQjI475
hard alternativeCegN5jfbjzH
hard bluesz53K0y0HVOD
hard blues rockAevYRaw5EjJ
hard bopy1KysmVLFw7
hard danceBSib7Chimya
hard electroy9gSaJIrqMt
hard glamC1eVgRzVg67
hard gospelzFDzTmpvbWY
hard houseyrcm5cO6dmX
hard rockxbKxQDmVEfA
hard technox7kvtJB7zno
hard tranceAk1eEJCmMHZ
hard trapzkjRDmjvHlj
hardbassAP90JCgE3mf
hardcoreAmn8ceTDjtp
hardcore breaksBdW9dLoozm9
hardcore hip hopzeI35RjPnQK
hardcore metalzCEI0kLhx93
hardcore punkzeaaCOX7pMy
hardcore technozdJS8d6EbQQ
hardcore thrashzEMuGkA9MJ6
hardcore trapxVVFyTNRAyw
hardgrooveA13vsjKN1CW
hardpopyavBXPSm2cf
hardstepxZziE30uB7x
hardstylezUHiUIwYvCv
hardstyle trancexMk43fg6gfY
hardvapourAM3EF7IwCWD
hardwavezC2t84Tbutb
harmonica bluesBzIFoLmJrRa
harmonica jazzzPcsyBUuRBh
harsh electroyBLK3lvMwDG
harsh noiseATlH5q3zxJU
harsh noise wallBu4L3NNrRnN
haryanvi folkC7heAnm2Xhq
haryanvi hip hopAFTvDH1P8Hg
haryanvi popzqMYAsgxi0B
hauntologyy0L7yPriVLc
hazaragi popCo7oG0BHPEK
health gothzWH36V6Ii7Y
heartacheA5IitjzPBLr
heartbrokenCeKD6Mt8lhh
heartland rockyK5Y90SyF00
heat wavexZj85fgVPSa
heavy alternativeCtae0BmBKI9
heavy bluesArm67w4hMzK
heavy dubyH6IBQ5CKpz
heavy dubstepy3UJxi1zIXH
heavy folkzdyEbRJ3sJ9
heavy funkyVDzu1G10ja
heavy gothic rockzjB2dCFlwOf
heavy grungexOc9qHcfkAU
heavy hardcoreBI0TFNl4yGu
heavy metalBvC8X2Ke4MW
heavy power metalzNNutIdYR8F
heavy progAcK0Mq4zZHB
heavy psychyaNa81R5dXx
heavy speed metalyDJOKJBvQUh
hebrew popC69CUSM5B7y
hecticx3HuxJZm40O
heistC40RunVZzfh
hellectrozQtDXkSSlvO
hellenic metalBDNrcty76dx
hexdzTh7NYtfkqm
hi-nrgx6TGO8pjKuu
hi-techBXsCqUD25yX
high vibeyzAmTiB1rHz
high-tech minimalxPNKIUOMz4Y
highlifeC2LisBVU3dN
hill country blueszPsJTs5ogD7
himachali popBX2aCdE1nak
hindi classicsxhjH7TPaZcH
hindi hip hopxnVO3TnbDNs
hindi indieyRQd6VgL1ub
hindi lofiCqFtmsdzqLj
hindi oldiesynnWsEVUm69
hindi popAdoq06qqowX
hindi rockx696h2XyAkz
hindu devotionalAQ15uNUohxJ
hindustani classicalxnWi6yYB5Cu
hindustani instrumentalxYzeiPVjfoS
hindustani vocalyA9u1TbUKN2
hip hopzApJGLhNzZa
hip hop dfAIeDFuL1oy6
hip hop marombay9UK7Tboiy1
hip hop soulC4etIJfDlfi
hip hoperaB0DS6HXhQ0V
hip housex9gyAnm1Ks8
hip-rockAtrScGfRogM
hiplifexEG0q1CH1LT
hippie rockzjEbLcyHsrP
hipster hopBrd9P7I2jMn
hipster metalyPSgKj5pdq0
hit emy6nntqGigdl
hofiixKkH0k38bBN
honduran rockBnfQiqsTzhP
hong kong hip hopC6cSKP4Ec6F
hong kong indieANBumAFEeX7
hong kong rockCchMkXVHyTB
honky tonkyWpdXxI8h2P
honky-tonk pianoAj7thzsok8Z
hood anthemszU2OaPjrwOX
hopebeatA8X646AW7Sq
hopecorexN1HG7ugm1f
hopefulyoGhkpKEIzf
hopelesszKhhcFj05v8
hopeless romanticzSJOaksA9qy
horoBU5bmPMMQLV
horror metalxiTX5zS39fp
horror punkAbaBSpBJFvX
horror rockzC5zr31ceqj
horror soundtrackxUIHLK3ap6c
horror synthygu7s8W9UMl
horrorcorey6xyhzqPQq4
hot chocolatezmJYt2EDjgX
hot rod rockAxrRthlEX44
housez1usOSZVOLO
house classicsBthZRb6VAoU
houston hip hopyFLnZsZ738U
houston indiezJwL0uCXQJi
huapangoAGqtkXch9NL
huaynoBbu6zdfCsl6
hubrisBTGU8pf8jif
hugotysUAOq8fjCW
humppaBEyA5aWfUEU
hungarian alternativeziYeST9z1fo
hungarian classicalywsbHyVd0dY
hungarian edmxGaTYmUOz8m
hungarian folkB0CFsDI9yCv
hungarian hip hopyq4gYsOioEE
hungarian indieANBqBUnj9Kw
hungarian jazzxCgKFRHdNaJ
hungarian metalBe3qufhOk6U
hungarian musicalszDi5I9DZNCz
hungarian popBd82OyEgBnQ
hungarian punkBZWWwwipbvW
hungarian rockBTKYbm661w8
hungarian trapy1oJFy4PW9C
hungarian underground hip hopxCpvtzu5ZqM
hybrid metalyNvWpdQZyq2
hyderabad indieApOBBclf4Ow
hymnsA800kqgeZvc
hypeBtKojEVCATC
hyper-rockygQs9zckyAh
hyperpopzyAfYz1e4Tk
hypertechnoCqWRsqlM3fo
hypertrapxW2grqBj3Nh
hyphyzDN3C4Y2BxU
hypnagogicBUEyngvL318
hypnagogic popC2SEmKWnmeb
hypnotic technoARgtnt7KWDo
icelandic black metalyXsYtBwczZ2
icelandic classicalxj90d3ThxSJ
icelandic electronicCjcamfCPFuT
icelandic experimentalANztSpk1tNS
icelandic folkzQddW42UJyH
icelandic hip hopA3A2IXDJjRK
icelandic indieARCgs9tYbyQ
icelandic jazzALgpXgoxmzi
icelandic metalArFCmppGcPT
icelandic popxyoI8yMkSeH
icelandic punkBELeHkOtcMn
icelandic rockAJEiQACKD3C
icelandic traditionalxy1Bw3GRgnm
idmxeAwnyR2VfK
idol kayozFfpiFN0P75
idol rockxpsnsJu0U5F
igbo hip hopxZEtbT4qccL
igbo traditionalBsnBmADcGXA
igbo trapBEQ2vEjLiSX
ikigaixbboIfP5W4E
ilahileryLZq5ra6oGB
illbientAuMgh4NJzev
imaginary soundtrackyq8hboxWK6l
impressionismAjbGpJtAM8m
independencez7x7WxS7Xgb
independent rockAocryMiWknb
indian classicalBXNqFmarhOc
indian edmxv0dOQFfEsD
indian electronicCwrlBm1vQkJ
indian electronicaBFzllIGBCj2
indian folkz9pOvEy6dlq
indian fusionxzUfSzAUkmz
indian indieAqqlxHueFwd
indian instrumentalAdpyPQ2NVyy
indian jazzxo3etlHe7Av
indian metalxSgf32FJVCY
indian rockxGYThOy0Oy0
indian singer-songwriterAjpDRpYG9UQ
indian technozCHhwSqg0LW
indian underground rapyLEj9FWd0zq
indian violinBts3Vw21mmW
indieyC4GaxCZfRn
indie acousticBQTfES54PHf
indie ambientxlONMAWbsK2
indie chillBdGzUDDsMzV
indie countryzFaxjGAx2y6
indie dancexrOmRq2mcQB
indie discoy5p6N813SH1
indie dream popBHI4PypTXGE
indie electrox3EtRNpSs00
indie electroniczdZ9543Br7u
indie electropopAq0TkFvmSdt
indie emozukV0dcKqIY
indie folkzKjoRw2VL7P
indie folk rockBmktBDW8ZiX
indie fuzzpopybOXThNEm4a
indie garage rockAX7M1S4oiqa
indie instrumentalznl7UA3tMUO
indie jazzxPDf4aE1wdp
indie metalAMdnV0adhnS
indie noisexhfS0V5QsMY
indie popyd9I3mIzShd
indie pop rapzZipQxofLme
indie pop rockC21AoWobt6o
indie poptimismAz2QgMNvPQ5
indie progz45wAgr9iDT
indie psych-popzl3gm4JXYez
indie psychedelic rockBe2rewPMC4j
indie punkzco4CbdNo8m
indie québécoisxIpeTPO7fa0
indie r&bAIw1k4M6KN8
indie rockAWNWare4DBT
indie rockismxhxOhqz3eOl
indie shoegazezPQ62IYPjoP
indie singer-songwriterCqIm1EE2F7r
indie sleazeyOeVFge7fTb
indie souly5rUrHdOtPK
indie surfyisUUlpPB3r
indie worshipydOEuEEmdfl
indiecoreAaNJZAjKjY8
indieheadsy3OaMEGyeJ7
indietronicazqJjftCAM2r
indo jazzyKAOGjTdhyx
indonesian bluesySUwFZuhVop
indonesian city popByjE53LlxYW
indonesian death metalxfr8k63pypm
indonesian emox5cvKcsHEN4
indonesian folkBYuDSkc2uEL
indonesian hip hopyaqypXfQP8e
indonesian indieC7iFqPmVW4W
indonesian jazzz5pFbKqZxeL
indonesian metalzcEGgTxd4lT
indonesian popzZGwGc9Xeew
indonesian pop punkAtUFX84CZwF
indonesian pop rockC1ayyCLfYjy
indonesian punkxZvqt695JSc
indonesian r&bCwHPAbwz1ST
indonesian reggaeAR2oNPGH6bH
indonesian rockBnC4ZeLnMMl
indonesian shoegazeCqNrFRgOMqt
indonesian skayCXTTkt2sq2
indorockBx5o9FwCGBo
industrialzCBtF10W9bd
industrial black metalAGkvvheXYHn
industrial dancexjHJDV7c0ug
industrial death metalB2uV88Ehgea
industrial doomzpKOFjyATqj
industrial dubyZA6hEb28Oz
industrial gothicBqLZAaHg8bz
industrial gothic metalxTHTQQCw2XE
industrial hardcoreAfj5NB2RVvw
industrial hip hopAb7uxLx0SE2
industrial metalxBu2Pk9SDrh
industrial noisez6XeM8wn6u8
industrial popCiBaL81yk4M
industrial punkxhT8DrjGBG7
industrial rockAxEHNJNmIum
industrial technoBtE2YTvavxm
industrial thrash metalxGw8Tpo4kGk
industrial trapCnC9lwSixE6
industrisynthC50yCdK8CTl
infatuatedxY8G8lVNeZL
influentialAWUPrVWYQx4
innocencez17ZIkDSX9y
innovativeBuZ3Qcw8fBy
inspirationalACDikOesOQ2
instrumental ambientCuEUz9VcYfr
instrumental bluegrassybKEHxQU2WC
instrumental death metalyVuatx0ndQW
instrumental deathcorexUbdXvbQdnn
instrumental djentBkzOl8WYGX0
instrumental dubC3LqSHYk8K0
instrumental fadoyYknkRFjdNb
instrumental folkxQdTobdYGq6
instrumental forróxP64oMzeD8V
instrumental funkBl1plvcXe9s
instrumental hip hopxoy6SaKXq1s
instrumental industrialyUiHcrr5wDs
instrumental jazzzMi0clGXDbq
instrumental math rockxNstqIJzT7D
instrumental metalz5zr98yHuzd
instrumental mpbCrN4eNXwp03
instrumental popxMckwT7ro8D
instrumental post-rockzpOXwO7MBP1
instrumental progressive metalyyMiBVEFwvU
instrumental progressive rockzcjKcCGRWzo
instrumental reggaeyeryiyrtdGy
instrumental rockyU2WFxO5RzB
instrumental skazGAdgHYD6oA
instrumental soulxBxGgGn46eJ
instrumental stoner rockzl677moTnlu
instrumental surfyXk8kli81UM
instrumental technical death metalBw70leVvv0m
instrumental worshipBOlZIsvmmUr
intellectual rapyQty3qn5Eig
intensexDkuVI3xfZj
international folkxNPnLqeQTqV
international hip hopyZudivWWnLS
introspectiveCeiDZ8Scbxn
iowa hip hopBT9oduToYj6
iowa indiezZ7nqAtmbSq
iranian folkAvjtwPdXurx
iranian metalBgw6SMI417y
iranian rockzbDywrT9QQs
iranian traditionalAwu8RbE4YQu
irish black metalxEf33t9Xmp0
irish drillCxaWpBCVVA7
irish electronicxPb43tK2OqY
irish folkAPXbfyHLyLZ
irish folk punkz14ysGEBOJY
irish folk rockzgSIdodh3Jx
irish hardcoreA1ZqPKoltQo
irish hip hopC0ZWNHfbGMn
irish indieA1LqvANSyoN
irish indie rockyB1HeRLtc8D
irish metalzzDDb0ilSmH
irish neo-traditionaly3mYPlzMCBI
irish popxz3HGrPyX5T
irish post-punkCx4b73kQsg9
irish punkBKD4UwqUApV
irish rebel songBjUnt8o8QUp
irish rockBdKCSx6HwL5
irish singer-songwriterAROajQnOtzB
irreverentyZKkAqcaYQy
isicathamiyazXPNgERMeVG
iskelmäxedQDhOiXNl
island vibesCpZ2aYVR5Mk
isle of wight indiezPC3ZwZ7RuC
isolatedB6LMackBmjL
israeli folkA9Y4nRUOtau
israeli hip hopzEQME3l7Uxo
israeli indiexK1us9yTETf
israeli jazzzM19eLrG7dl
israeli metalyDFJpYY2K6F
israeli popB7cOu2bp8yI
israeli punkB9Esx9ofdqF
israeli rockBp9lPA0x9WJ
israeli singer-songwriterxa7yqAnwb8p
israeli trapyturqQtrb2b
italian alternativexs5KokxuoUG
italian alternative rockAXdHvWBIFWL
italian baroqueBbWe7Zb89hR
italian black metalxJOWIVYKRYm
italian classicalBmS2cDYqbs2
italian discoAAol7SF2Cxr
italian drillBeLzeSsi5yy
italian emozURmOxYL9Uc
italian folkB55Ep91Zzll
italian folk metalykSaorX8eoY
italian funkCnc0ddveRqZ
italian gothicxwtpQxEMKXB
italian gothic metaly2UlqAG5nPi
italian hardcoreBAOD2Sz8gxu
italian hardcore punkBOaUw2F1t37
italian hardstyleA1PuFNx3drf
italian hip hopxWhT6PuLFaH
italian hyperpopyat4fKRLJkf
italian indieBson2c8Zj1H
italian indie popAgZPT6UB4tz
italian jazzx88UzAszCZh
italian loungeyra4zqb8JgJ
italian metalBrtLfYVvgX2
italian new waveyQGG8ewFWFF
italian oldiesAnvqAHN9NPK
italian operazyYmxR8Adm4
italian popAiZe9u6fFKI
italian pop punkCvNtT3r43sb
italian post-punkxQmHpVHjbi7
italian power metalxLDfj10sYuT
italian progressive rockC3UIyhVdz6y
italian punkyXF2UOhJuiB
italian r&bBSCEIPCB2l1
italian reggaeCe5tdHg1RFD
italian renaissanceBIaZOCB1jLm
italian rockyNltj0RdCLS
italian romanticismzOwjUfJwpzk
italian screamoynC3JrvpGdG
italian singer-songwriterzRgln6Wtbnh
italian skaAQpeg28trie
italian soundtrackzZhRjye4qm4
italian swingAfb7MWD3ROE
italian technoB5EdA70CvFG
italian trapzgTASXA03F4
italo dancexJq5lmpDmlN
italo discoxVQoNNqzCXg
italo funkALBSr0JzZ70
italo houseBxPN7i2hdMs
iykykzRzE1UWEmXw
j-corey8H9h6wuTFw
j-popAPv6205lngJ
j-r&bBGAt0VpKcw1
j-rapBlGxZHmzE32
j-rockCipkBj93oBC
jackin' housexpQmabbJzEK
jacksonville indiez0x6OeNCMwU
jam bandydP5opbC5S4
jam funkAY52G9J2B7z
jamaican dubydmNTNRTGhA
jamaican reggaexTs8XUGwTZB
jamaican skay62rYAmwzyf
jamtronicaBoZP69TBkE0
jangle popyOQj7eu7n5p
japanese alternativeAkwOHTJnJDM
japanese alternative rockAgXMAY3DzAb
japanese ambientBXunA6Q4qiR
japanese black metalBKsVzQJO9UC
japanese bluesAeYkZIB0lJt
japanese bossa novaCbBRMxLxMcF
japanese chill rapCgCEhirH2TP
japanese classicalADDi8yegSfd
japanese death metalBysFtDf1eAu
japanese dream popAHBeF3xQiwH
japanese drillBqCHkfx7Hss
japanese edmB7XmyFal2Wj
japanese electronicx8y4Jy3XnNn
japanese electropopAUnluJhHHFH
japanese emoCrxFsamn6G1
japanese experimentalAK9nzW725eL
japanese female hip hopyNNyqjchJtm
japanese folkzvnXfWD5PH5
japanese fusionBUXrXU3x5oO
japanese garage rockzlNAqR1oydv
japanese gothicxe0px8SMi6b
japanese hard rockAjh1PrAqwBV
japanese hardcorezCCZrqCzyG7
japanese heavy metalxokQJdbguuf
japanese houseya8UX8so4Ks
japanese hyperpopz0kAq3pU1mD
japanese idmBY2Jswysaia
japanese indiey3XGMRLzQbp
japanese indie folkzxOx2FjNDL1
japanese indie popC1cw54CS9z5
japanese indie rockAbUDcpH0xsB
japanese instrumentalCikNZ0lCbOt
japanese jazzApUhqWJD5uu
japanese jazz fusionzX2ONt57rjk
japanese jazztronicayGBlhTgTDVR
japanese math rockzUt1PSjjWdg
japanese melodic death metalAH5Eyzb6poA
japanese metalAAJjMY0BA6f
japanese metalcorey7wBI0vjaZ6
japanese new waveCoX3AvrFDur
japanese old school hip hopASKL3GQlHEY
japanese oldieszhgfqAveH5o
japanese pop punkyzQETRUvili
japanese pop rockBa25KSafh8R
japanese post-hardcoreCc59jZhTke9
japanese post-punkzBiVqr2pDNG
japanese post-rockxDfB7ZPdWNc
japanese power metalBzyuJBeJLeF
japanese psychedelicCihUmrZ1WGh
japanese psychedelic rockBNxjEZsTx2r
japanese punkASLPehULrKP
japanese reggaezTYCnMiOHCC
japanese screamoymI6fOcg6tH
japanese shoegazexGSSCUrOD7d
japanese singer-songwriterAm5jVTNSxkE
japanese skaBXIiVTgRJLR
japanese soulyM9OwuxNnk6
japanese soundtrackBnTflQk8OrX
japanese speedcoreztxV0JaEKQ2
japanese technoBEAiqaImk9y
japanese traditionalyuqEeESTrWF
japanese trapx7f0l5Qeo1N
japanese vgmydkNvLZcOsN
japanoisezMv1oQQBvJS
javanese dangdutBfxPVPbPc2g
javanese gamelanxnq8Vf4PCz6
jazzx7NpNSKD6jg
jazz balladsB0FN51yfCY3
jazz beatsBcnlQkXMnGq
jazz bluesyS4aWCvQnJJ
jazz dubABzTlNbTRHo
jazz funkzvjxM6qWRXU
jazz fusionC4SsoObuO4b
jazz houseBKseF6jUxoZ
jazz jamaicazizKpO0ADni
jazz metalBtioXr7Iu9o
jazz mughamybQnVh8pJAn
jazz popAA7ik1YopVe
jazz rapBWKFHJqoJ7P
jazz rockCsfBCAkqaVw
jazz rootsyXwzq1XQObk
jazzcorexhoiwia26Zz
jazzdanceygBx8uyCpQq
jazzgrindAOaNN2cPzpV
jazzstepzLxuVbMFYGq
jazzyx4Nwm9y5VnX
jazzy blueszUwj4PEMg39
jazzy popxeGHQc6LJ6R
jazzy rockAGZbxDC7KHT
jersey clubzrRCMqp9N1C
jersey soundB42LsACLYdc
jewish cantorialxKnBX4uDfxy
jewish folkzcdnriKttLk
jewish hip hopxND4ZnipA6l
jewish popC9SyO3C7ImC
jewish rockxEEsXtvur7T
jiltedyrczRQY1h4j
jirai keixQKnajR2pqG
joikxFDH9Fegp1T
jordanian alternativeynGGfk0bkw0
joropoya5H3UGWIDA
joseon popxgT9UfsdrA3
jovem guardaCr9qtTZAWhC
joyfulBmR9EFlbkfz
joyrideC6xL1RW4AQD
juggalo rapzOZfP8WQypd
juke joint bluesBYQrCz7KoCu
jump bluesxXsCy6GwZIV
jump upCp7BpPVI3Bi
jumpstylexX2Eg103OJA
junglezZp05GTdGcu
jùjúCoA9Zwl3Lcd
k-balladySlH5wtwbTK
k-indieCn0Qlv2aUN7
k-popAwWJ20wjYKg
k-rapzse0LS6qSmf
k-rockC6l3RgNiEmx
kacapi sulingxo9WZqwAddo
kafiCp5LbtSE8IJ
kaisoybu7KWeCzkk
kankyō ongakuxaCzrN6DyTL
kannada bhavageetheyU6nPstxZsC
kannada hip hopyt4XkXNcVa4
kannada indiezkbH1rXivuj
kannada popy8idrCosKzl
kansas city hip hopy7zEtfwokl6
kansas hip hopBiNhwMrmzh7
kapa hakaBLThe1tRcLI
karenic popxPc7GbIccC5
kasekoxe65G6siZjr
kashmiri popBtT6naXcMVL
kasi rapAnfREHiefx5
kawaii edmymFJAgA6fiQ
kawaii future bassA5S9IV4gR65
kawaii metalybuL4xiYz1l
kayōkyokuBpuQ2NLPugv
kazakh hip hopzWRH00i1sqt
kazakh indieAXayGHw2Hzq
kazakh popBaRPZaAq9NM
kc indiexOs561vc7oB
keller synthBkjn5z5XeuN
kent indieziLiXGnHQ8z
kentucky hip hopB5LoDUebxQW
kentucky punkAK0cbLSLXQ0
kentucky rootsAu7gZKRqIPp
kenyan alternativezVkaaJQVxMb
kenyan drillB5bIWeUjHFd
kenyan hip hopxVN4XNmOvJN
kenyan popyUDVPaHTK5l
kenyan r&bB4Wv0VJTwD2
khasi popxfEjnDSruCZ
khayalBvLK7b70vLK
khmer hip hopAdlzC4WedND
kidcorezJGVtmXlx8T
kindnessAbMrsnSmWDV
kirtanB8ztbfwlkMj
kitschxCAiiCVtYBH
kiwi dubxPqzSUIDEy2
kiwi rockyeMEuJh6ycT
kizombaxJY5WSfKpZ3
klapaAxqv4kwdnGb
kleinkunstyCugVhwa0we
klezmerCrgdztzGigH
klezmer jazzBZIS0duInd8
klezmer punkzPp0M6Rbr1p
knoxville indieClga6oLMnpc
kogalBqn8tFfIF6x
kollywoodBlnKUn0EYIM
kompaBhlPxHeaGUn
koploA3sM8TF77NB
korean alternativeyFgIjxRqJPt
korean city popBtyvK20rfZa
korean dream popzWsUZSGWK8w
korean drillAGfY67uur14
korean electroniczMXDVUfp9xl
korean hardcorexqjR5weayLs
korean hyperpopxRddWo9ZNcY
korean indie rockClKpoCF3ZvM
korean jazzyDyhhjuMhr0
korean metalAgHvFZSHEOj
korean ostBUmHX9CPLbL
korean popxqsf7Tlvl7K
korean punkx8Q3fo3DgmG
korean r&bCwvaO50TCzN
korean shoegazezkcAbrYwQIN
korean traditionalAFO0Am10H5B
korean trapzCHZBz0k7QL
korean trotyTGjCVuPrkv
korean underground rapACdEqAfm6JH
kotekotey7E66N4Ygi3
krautrockynwCGhDbA2t
krishnacorexJ2cfGkYQlr
kritikay56rsZSBQiE
krushclubzKcHkmeTj67
krushfunkAdLyXyTEteG
kuduroAM7hNrjoATS
kulintangz2msFK4mJtt
kumaoni popyJSmnfKKNtn
kundimanBjjLcyy7PZJ
kurdish hip hopBi8yswuNFoL
kurdish remixAtl0RcUQe5Y
kvltzec3GGSexMb
kvæðiAZGDDM2SvKV
kwaitox7Ij6AtFGGh
kwelayC6iqjdhrrB
l.a. popA82GRD3PoC7
la indiezuTF8rG89id
la punkAUjV8hQBYWd
la rockyZ5qUunxYnk
lagomy5rzQ9d6B4N
lagu jawazkzyDUOPFDo
lagu karozsjdFboVE6G
lagu timurAXTcHyVQB3j
lai hlazioQtI7tz8F
laid backByxy4r1EpkD
lambadãoC2u1Mlp4hZB
late nightyX7H0kRlzfR
late romanticy9AMTzbXCef
latin afrobeatAlvy0DXNdAC
latin alternativeyOGivKt94eJ
latin alternative rockCdwTW2fhiZ2
latin american baroqueBlXoMQGRO7S
latin american post-punkyCZ1CwJeBuq
latin ballady4rO2CyOgSZ
latin bluesCwKUwQ6vHA4
latin christianxDheYLzocj4
latin christian popBqD5dvfQ5mO
latin classicalAkORnqP8ti4
latin danceyK4kHEr021W
latin dinnerzf75iwRbPNu
latin electronicAOEJWYGBmPQ
latin electronicaCgtBFE9RaKS
latin folkxaGGZngWnXF
latin freestyleAx0cxui4CWf
latin funkxOpGDelbK1r
latin fusionzeTODex5f3x
latin hardcorexhPai6fpUGp
latin hip hopx6gv1B5jz0O
latin housezeMwNK266PV
latin indieAqDJlGcaqCw
latin instrumentalAxJFAoSqkRi
latin jazzCcvfwYPlQ1C
latin metalCntq6SWqiRg
latin popBTtcnFETkUL
latin pop rockAny5OLuA4dW
latin punkAnTYrCBQZuX
latin reggaeAjj38e3za4M
latin rockzNFZTPuOtbd
latin shoegazexo4Tane8gCl
latin skazvReN8h8kCf
latin soulBqDrPdlkgs2
latin surf rockAM6zQV7Tytt
latin swingBOaKFKbsdf6
latin talent showyZanLcDDvJj
latin tech houseC3sQiemFLSB
latin viral popCwLzJOc4Rwg
latincoreCfwAMvlZjOV
latino loungeCwiyAfw54Nu
latintronicazHpXpSXn0AS
latkesyhejMHwtINQ
latvian folkxl7wym2k64c
latvian hip hopz9GzIYvnWYo
latvian indieyJO8LaijlNl
latvian metalAdCFHH0cCjH
latvian popC8HaC1E5Omy
latvian punkA5HkwU8n0lR
latvian rockAbeE8acWmrH
lavaniAn8UaloIS02
laïkoBTXsyOvzOm1
lebanese indieAfF0cSy9Kzo
lebanese popAOLCyHaIYRp
leeds indieAd0V0sd4uBI
lethargicxMjl4mg3HmJ
library musicBHQIz6g4gs4
lightAWDgGqrHBQp
light academiaxUD5OXmxbKW
light classicalxpbFZdgp9hY
light popyrDCGv3Vfsj
lightheartedyZdyC6RfUOh
limerenceAUYBORlJnAJ
liminalyaiXSeDJOvl
liquid funkynltWMIQ9Gb
liscioA1rD64TrTRQ
litABkXJsMmIxl
lithuanian edmBCewzDprrkI
lithuanian electronicxAM116eb5xU
lithuanian folkCvE8KHmiXkY
lithuanian hip hopyb4ybOum7d9
lithuanian indiexHvzEZIud4U
lithuanian metalAJsrLR5LQje
lithuanian popBCFB4xPycHB
lithuanian rockCrZe9iMPmCP
lithuanian sung poetryCgqxRsbQebx
lithuanian trapyA6SesJN97h
liverpool indiexukQaVY8x79
livetronicaC7tvKm6OpQp
logobixGCpaurYVZZ
lok dohorixUGmhySmPtf
london hip hopyduhKtca9e5
london indieAlDanLAUMJU
lonelyAubieluIqlb
los angeles hip hopy0M18ZtrSqp
loudyAKNHqOYUFc
louisiana bluesyV01tTdImZn
louisiana hip hopx9ogDpvnWPe
louisiana metalBXqNdf1Y4Q3
louisville hardcoreBGJB4yzH8Ct
louisville indiexHIaxpcJHOJ
loungezipHUrPV1fa
lounge ambientAgIMuMbpIoa
lounge houseBItP4SsU3ib
lounge rockx6vmwRE2Q2T
lounge-dancey7r0D4x7dhJ
loungingyhXQGOXkm2Z
lovezLAwvMnZ0ej
lovecorezKuKEqt3owR
lovecraftianAO4MrkIKn3c
lovecraftian metalByycjeXXFYV
lovers rockydsvmDdqRvh
lovesickzbLH9YUMMGS
low bapA6BcNiqu9yN
low energyAXF1I9mFxWZ
lowercasezT2D7jVSPkv
lowkeyBIzTnccWZPz
luk krungAsRbl0pxgao
luk thungAZYdu6isCpS
lunduyQhd4Xt6btO
luxembourg hip hopAtSK9T2fm24
luxembourg indieyVopIwsj5t0
luxembourg popAMqEF6QWLoq
lycanthropicxfhSyx9BitX
lăutărească musicA8dXfQa4ros
ma'lufBLnxdQ4XyZj
macedonian hip hopAySfwF6uoaP
macedonian indieyrllCl0kEug
macedonian popxxa1ZTM0GHh
macedonian rockA6RcVCHiCQU
madchesterACHGRSApOgN
madrigalx8ixw4EpLgK
mafioso rapxc6NqEtJOHl
maghreb metalB2s7sFLzY5I
magicalyonudF54lJY
mahraganatBwRVmFBxpKE
maidcoreAXWiFWigE59
main characterBdmzw4vAXFB
mainstyleBxUJ7w4TVNi
make outyHhTqjcwC0p
malagasy popB7zRd4YIl0b
malagasy rapxIk5sUePJ5K
malawian hip hopzvqh1Vjv1PQ
malawian popzCB1b0XAV9r
malayBUUVDgwaMAB
malay popAaVqsRP6BTu
malay rapzLSWAtv33qW
malayalam devotionalBKw2UcVAfEE
malayalam hip hopAtXyC90g3sG
malayalam indieASkF3tkbpRX
malayalam popBIkTaSAKl77
malaysian hip hopyieFxaoOXz9
malaysian indiexyiulgw9QxH
malaysian popzyOyqlqchPH
malaysian tamil popzZdw2KzVc6A
malaysian traditionalzN1Xzpguimv
malhounxZAfQLVRD2W
malian bluesyCyWHcqIgXT
malkaunsy7jlyK74ehC
mall emoCoQRJ86I0Cx
mallgothykOvrepLZ8o
mallsoftyrR8o405UEU
maloyaCcGgWPYyBKi
maltese metalBkZVkc9vLnX
malukuBGxgtLvddH4
mamboyhWeik1d20p
manaus forróyHQbwE5Kl3n
manchester indieAFjzHglRSdN
mandarin hip hopzEAlTtHk2aG
mandopopyDlmVclDZkU
manelex9bRVuJBdIA
mangaz5UMdLZDh5v
manguebeatACbs0L3uaqO
manifestingyQhPRl8N77X
manila soundyclFmQPwiuL
manipuri popy88auYBxIjJ
manso indieyFByU267Pum
mappila paattuyrrbN8fXRBI
marabiyGy59unFBFf
maracatuAHKImO8hY0a
maranhão reggaeAhmkvgHYKiZ
marathi devotionalC16F7M9pShi
marathi hip hopCuReC1OoNIS
marathi popyUds9uG2TCv
marchinha de carnavalAXzXzuWyGBH
mariachiBJmTqyia3TU
marseille hip hopBsZyvPRDE4Y
martial industrialC84Lq9MS6wv
marwadi popBMzOkTFygyb
mashcoreysCxOb5Ztb1
mashed potatoesxNCbiiTk3zP
math jazzydxRONKbbVY
math metalyeaaLyadcjg
math popy5jjvmmVIBx
math rockzMjh7LGxQFu
mathcorexXQkGdKM1uF
mathgrindBjaDRisKosh
mauritian dancehallxOkRauVZfdL
mawwalA106z7J7sCY
mayhemxTLL1obcSNn
mbalaxCe1NTriDmzG
mbaqangaBBGbp9OtBXR
mbubeyQJu4IlhudB
mcblingxEe9q89ZMc0
mcbling baddieBkOv0KSKsZU
medievalxSdOCfaJWrR
medieval ambientBNwF8Hi7Kp4
medieval black metalAwITzDOLAeX
medieval folkAoz3xJQZDAC
medieval folk rockxEZBG6QmWH4
medieval metalzokIcMRDXy1
medway soundAKNlhNfNZlV
meena folkBoiXTOH7N9w
melancholic metalySXeSmWre2u
melancholic popB2r8VIASgT3
melancholic rockBu3dTphxdWQ
melancholyx4HnacCIOmh
melatoninyQyOqAkA4yQ
melbourne bounceAuSaWxe6SSb
melbourne indiezY5neQOpNco
mellowCljXDTb8tyC
mellow classicalAxVQKI4bVeY
mellow electronicBKlvUU4Lw8N
mellow indieycOr6WdnkzW
mellow popyG8QpRza62p
mellow rockBAeNwQR9mNs
mellow tranceyJXrlM0Quzg
melodic black metalzrE1yVw8Oil
melodic death metalAfFkoYIyZh8
melodic deathcorexi86JYmpbLr
melodic doomzR7rsjTQiQv
melodic drillxJM9LmjcfjM
melodic dubstepxTWMUhrctOY
melodic electronicAmosjmCU1HD
melodic hard rocky3blM1HgWW7
melodic hardcorex4d6kPXJmZN
melodic hardcore punkzeBLjiIg9ue
melodic heavy metalBAUCL2NlB5I
melodic houseCgLlyP3UYsx
melodic metalxkEbvm4nHCl
melodic metalcorexfqrigqMo7I
melodic popAmYcgY3Lkdl
melodic post-hardcorexpA1pLIEe6K
melodic power metalBxaWJCtOEc7
melodic progressive metalxAIZilMlnbL
melodic punkBWf4tlUmyx8
melodic rapATmaKNug3SM
melodic technoBWmLc1PH9uG
melodic thrashA0lM2Yrc5TM
melodipopzmaorEkoik6
melodramaticyuP2WM0xJsL
memphis blueszWjRbsEGlXy
memphis indiexN7RZEQBemZ
memphis phonkA5O01POBn3j
memphis punkArl8RS7Ccts
memphis rapxuZWFiuDqNP
memphis soulAi6jRhxH4Yn
mentozBLv7dCfx2D
merenguezJp0VHy1b3P
merengue típicoxE2gOYBafh6
merengue urbanoBn6jG7oWhhq
merenhousezBjoYq42U6y
merseybeatzRhiIT1rOVF
messianic praiseBB869hMWeI8
metalxbgfiTn26VM
metalcorexJhpMjruVSS
metalgazeAc8piO8A0dz
metalheadsBNupvTUkca1
metallic hardcoreAuNPgMg9GtH
metalstepzvFEIlfdvFX
mexican black metalxdoal8KBwFP
mexican bolerosCwQ1bOLFr9F
mexican classic rocky0zcEGGiuv3
mexican classicalAlHvaRpgaX3
mexican cumbiaBoluYo8VT2k
mexican death metalByxDWwmxKNn
mexican edmB3VvAVxHXYi
mexican electronicBjlg30AnZcW
mexican experimentalxkvTOhFet1t
mexican folkyw0U9XBx98D
mexican funky1yjMrkWSnN
mexican hardcorez1RJNzhVm16
mexican hip hopxXqFEQ5Wm5B
mexican indieABwAchVvQTF
mexican metalzHvCyLOnlqh
mexican popycz1UPkXxcM
mexican pop punkAy2d3ftXUsA
mexican punkBkg8h2AFa6J
mexican rockAu5fonhbolQ
mexican rock-and-rollzR2FLW9PUly
mexican skaC27YOaByVD8
mexican technoz7QEjNkoqnr
mexican traditionalyxu6TVP6NZS
mexican urbanyVkGPj0ltqm
meyxanaydSgDeamq54
mezwedC5ffgKuwTSc
miami basszwHPeoLERnx
miami hip hopxyvubdU70PJ
miami soundBVV56RCXOy3
microcoreyBBEgRCJhny
micromusicB191QRP4Lbv
microsoundB6NUFdwNd7J
mid-centuryC1AnBVSFeE2
mid-century modernBz0imfzf9oo
middle east hip hopxZUrH7EKR1u
middle eastern folkxszX6zkKBaK
middle eastern traditionalxHVeGkZCGoS
midnight jazzzNLA2E7NqgF
midtempo bassBQJJKcDcQ5f
midwest emoBG8Y5IfRwTi
midwest hip hopyyhP9gqq7Ie
midwest rockAL7voceMAO9
midwest shoegazeAjZUixMJPa3
midwestern punkzfe1tNedHbq
military rapAJ5fxRio5Sx
milongaybpKo8lvyOg
milwaukee hip hopAi3FOQ3J98Z
min'yōBSoGZS5CGB6
mincecorezuehGOYyoNO
mindfulBVLsdlIBTyR
minimalCdDZQBYKoyb
minimal dubxvzjskLII26
minimal electroA89NG2hHKi3
minimal housexd3e60UxIkj
minimal melodic technoztFHe38N4Qu
minimal synthzSxhtGdhsxO
minimal tech houseyTNjWD5SWy8
minimal technoBMUZmhevNgw
minimal waveyIZFpztDhQq
minimalismxonO7X58VbI
minneapolis hip hopBCQDWZqZzL2
minneapolis indiez0hjKdiqfFG
minneapolis metalzEVcXov9XbR
minneapolis punkAFf05jczZnS
minneapolis soundzGIZbpLBqgP
minnesangxDwkwJknUPH
minnesota hip hopAG2U5iuDu4W
minnesota metalBYeOT5YlO5T
minnesota rockyQWCFW6uxE9
misanthropicyAYlI474quu
mississippi bluesySrkf1sq5xD
mississippi hip hopCdAIPNhkU4U
mizo gospelx5sJcebng4H
mizo popC20Jd7M1QIY
mizrahiCojNsRpmYJH
mobb musicxeFFgS14ti0
mod jazzxRvpq8vhrsQ
mod revivalBINyuShHY9F
mod rockzN9HvbnO9sG
moda de violaxG8B9cCc9sT
modern alternative rockxBsQT3mvqtZ
modern big bandzJVyDRYlFT3
modern black metalyb3bDEcB4JK
modern blueszpbUMYMgqCw
modern blues rockzGRQNzdZl4E
modern chamber musiczkZFXMvUyRo
modern classicalxhgJtop6BzP
modern countryzonbuVghOaH
modern darkwavey8fiCwJdzNg
modern death metalxD1Zw0CKgeD
modern dream popADvFWNw2ole
modern folkBhBM4SnMsbM
modern folk rockyeKXxzLBheR
modern funkxdVtigzrQ20
modern gothzoaDrecE0pd
modern hard rockBH417KqACnc
modern hardcorezCXRrZyZWOn
modern heavy metalxx755Ung9xR
modern indie popy3tQjWCqDVx
modern j-rockCbhJyxWQD2Z
modern jazzBGGzqK5NI60
modern junglezAx0CBcwfl3
modern metaly2md8Qgrkwb
modern metalcoreyrUvwtV2YHq
modern modAR0A7IBsgOI
modern old-timeA5EThAnRRtY
modern power popA8F6rH1nf23
modern progyqIYlpkb33i
modern prog metalBagA0qgYGsr
modern progressive rockyPHs932EEPe
modern psychedelicByR9pfA879U
modern punkyafs3prUztH
modern r&bz17Fk24uyN1
modern reggaexkGJawXA2sM
modern rockzMhkAvkFHAk
modern rootszfgHGLYU1yR
modern salsaCtLjzx5NT7i
modern soulBR1RN8iPc9U
modern southern rockBEKaifSyjDQ
modern swingC4TUEKeORP6
modern thrashC9xlQXbRI1l
modern thrash metalA7nVv2EcpzI
modernismzfLWNFSrtDy
modinhazDkmpRQGpm2
modular technoCccdp4qsnD1
molamxo3kw7brhoZ
moldovan folkzkv1mpp6BiZ
moldovan hip hopC1Ozn9LozWM
moldovan popymrwc5qoQeA
mollywoodAg4kRuwmqAn
mom rockxFLV1q1zrjF
mongolian alternativeyPoeX5Vxi72
mongolian folkz5LLKGBipjM
mongolian hip hopBlvCJdylKpM
mongolian popAbuJi3XckZl
monkyi7iAh8ZCRK
monologueCakzamsKrlz
montana metalyaeds3lTWsY
montreal hip hopzT2jrFtFPw3
montreal indieCmwjA0Oul5E
moodAa3PSdwkstF
mood musicx3K5OjUzVAx
mood swingChZM5yf6A5V
moodyz4EPi2xvyQC
moombahtonAhL9KnjDpVo
mor lamCc7OhZDF1AK
moravian folkAVrjn1N8FG0
mordantBexIcKpt9ow
mori keiC4xpOlVNeAb
morning classicalzVjXME4Z3QU
morning jazzBghwKYW1j1g
moroccan chaabiBMQl1dHSIOo
moroccan popyxXpxUbDt06
moroccan rapynwioR1Xllv
moroccan trapAGH6nyNQr89
morutezi3YkxryLde
moshcorexpNQrSJcaBu
motivationzYXswyTvuLM
motivational hip hopzazs810m479
motownB4R9LHIwYH2
movie soundtrackzeCAa4rB3zz
mpbzsJQdlanmRB
mpb gospelzR84OA4Xkjl
mughamx9SPqwJvprP
murder balladxWenMCAMkPz
murgaAydq2sqsLkh
museumCj3zTlXWG70
mushroom jazzA4UKlwJ3iNz
mushyxjoMNJxUyfc
music dramaC3ZpbkYcrTh
music hallAHoiyFu5D3l
musicalsCvD7xoYVssu
musique concrèteAvCN5P2lj3H
mutedyf3utOyzATe
muwashshahxfbuvKk5UUv
myanmar gospelCa8oFrPEwm9
myanmar hip hopBw5VngB9mQ5
myanmar indiexSHvyoMT8mF
mysteriousBOkqfh0OwNT
mysticalCkcE6xCBt72
mákinaABgETGYjCOc
música mexicanaC052QB1Hz4E
naatyXn45AFEE5U
nagoya keiynvwrhmvHcG
nagpuri popzNzN6u6mWA2
naija old schoolz3VdNJNXzPU
nakasiy4hDC8fYrMT
narco corridosALAAqzGVwHN
nardcorexB6PiX2i7fk
narodna muzikazvnT9dq77BT
nasheedyyEH3nnypj3
nashville hip hopAubdZoBd70Z
nashville indiexC3ZFBsSMih
nashville soundzhDgbnMufbi
nasyidBt2Fu7Wc6Di
national folkAMQdoxUqOQD
native american fluteyLMWhTbmMEh
native american hip hopz8yB45BSUtb
native american metalyLrykqoh3By
native american spiritualyoLtOvGZuC1
natowavexAnfFizUdiX
natural trancezpI7Bpi6K5D
nature soundsAsJvxs0aFr5
naturjodely1WIFF1OUi5
nauticalztrj9dXr6KX
neapolitan funkzqq2JWFPoGI
necrotrapCnN3QBw5QaB
nederbeatAX1yRWoaXtt
nederpopz6IB56LGXWR
neo funkyHdUSmLDVcY
neo grimeAltzDmYYUXU
neo jazzC87rDXAASrr
neo kymaAQEQ1MmLSSE
neo popzrjvCnUbUeb
neo punkxs27iSPXIWP
neo soulzx3bjbw0Tps
neo-acousticzIKqUpkVlvu
neo-baroquezvNosajllcj
neo-celticxz6OTt1vuWy
neo-countryz7bXwqyWrLJ
neo-glamyoldD064uGO
neo-krautACEfJwhuAli
neo-manelexqOKvkO8OhM
neo-medievalAgAi4H05NjZ
neo-progressiveyVnDWWZcbje
neo-psychedelicCgZfwfWdGA9
neo-rockabillyAsN1LJAtqS9
neo-shibuya-keiB0MpvP5u9UJ
neo-synthpopBhHSoZ2LDGO
neoclassicalA6bWh3hDi5p
neoclassical darkwaveynJZJuT7w52
neoclassical metalzp8QAH66elq
neoclassical new agexjZDuR0MupT
neoclassical power metalzQIh6nJ8G2t
neocrustBKJhUw0yw19
neofolkyCThNmsYuSh
neon pop punkyUoDcCW8edx
neoperreoASCqiYDkgTu
neotangoxxLxAtGQo5V
neotranceym8WLelhy5b
nepali folkyFH890qJYmn
nepali indieC13VgmePHcy
nepali popCxwBdIlfrjx
nepali rockChySBkoRORs
nephopC7kJxxbYxjC
nerd metalAPIx8dAW4wE
nerd punkA7imcdASWOA
nerd rockz9HR0uqDCbd
nerdcorexe7QDVL2a1Q
nerdyz8zknmXTQOo
nervousxQsfcal4ngs
neue deutsche härtexOzkIaJMi3q
neue deutsche todeskunstBHgWY9c7jvZ
neue deutsche welleBy5X9CiTJUI
neue volksmusikxFyNzZtXuWp
neurofunkzFijac3NQ8m
neurohopxmNtxlgXRPF
neutralBtyYLX94OrM
new ageyfiQGzvD6TY
new age classicaly9yv1I7OfaU
new age pianoBkZOrqLACj1
new age rockyV0QhSgPLOu
new beatxDBTlWQr7un
new comedyC6AlkAFPMBV
new england americanaz2zgiD9p5j9
new england emoAmUXW25UTcQ
new england metalxh2fn2ksg70
new flamencozJAFNu2x4Xd
new jack swingyVkuJRDdthC
new jersey hardcoreB2xK1pmEjCE
new jersey indieB4gbq1UO3CB
new jersey punkxNGJ238qYFS
new jersey rapxBrPA71AQ8q
new orleans bluesBckOrg0oEvt
new orleans bouncexgvel9PitWd
new orleans brasszBw0YhVOL7z
new orleans funkx83t5qDSs1e
new orleans hip hopACTo6Bpgh0L
new orleans jazzBeuTjls801e
new orleans r&bzXsyoW3aV6S
new orleans soulA5Pi2oM3BgE
new raveBgH78kHMb3h
new romanticzUekghwwoqS
new school goayZgEt4jSgFj
new school hardcoreAygDLXpvyMM
new school hip hopzxms3oaUTzk
new school turkish hip hopyqRgAWnLPxN
new waveCsX54hdXDza
new wave of american metalBQNCDe1ogYj
new wave of osdmBgcmuTEeAdg
new wave of recession popyuj77fEC3PZ
new wave of thrash metalyS5dNJGvMQH
new wave punkBt0dn6J2VGu
new wave rapy80BHfo47xm
new wave revivalxLhprJH6LKy
new york death metalyhZno5PVlcS
new york drillzodliVWri8y
new york hardcoreB3G4BEs6dtY
new york hip hopzNkt4qZUUmW
new york punkyJ1EVYVYSSW
new york salsaCnDpxTfmxxU
newcastle nsw indieBBqwip6HbA9
newfoundland indieznsh0LVi8H1
newgrassyqC1DujN6WC
nicaraguan indieBHd3KtLPGvH
nicaraguan rockzDo3s8LHATk
nigerian gospelBG7p9pBbEuB
nigerian hip hopztVhsfTYvTh
nigerian popAssUQa3TBhy
night driveAgykcnR6IY5
night musicx9qQhD1DIDM
nightcoreAvbAgskYRET
nightrunCmc6UH42sWV
nisiotikaAoWxCAWVi5N
nitzhonotxGGQmfAid20
nl folkAu4GvN7Nu1r
no waveymRfNhXHOrG
no-fiBbNOXPpmaQP
noel quebecoisB2rJKilSGkF
nohBfvi55gWkMO
nohayADVCP9i7GYY
noise grindATEwjbKDjKJ
noise jazzBiOr63zn1M7
noise metalzM3E28ENpL6
noise musicB4LQyvh4ohr
noise popxDbSMcvAXPI
noise rockzTtl4r4aPUd
noisecorezKSQBYN06wZ
noisy popybHioEPp036
nonchalantxKQxmQ2UgAq
none of your businesszjNAmO1tPJe
nordic ambientzagXtucRYKS
nordic folkAmkWYUupVAo
nordic folk metalxwGtImS1Ggn
nordic jazzySXt9Tfi6Rb
nordic metalAY5Z29iVhRP
norman ok indieAVUBugKDEiR
norsk rockziX6DdH9hOp
nortecAfIwUsTdEf0
norteñoAkZG95VekEi
norteño saxAmH8kMigOIr
north carolina emoy5gPEPqEeaU
north carolina hip hopy24fFuP5TYS
north carolina metalChvqRtFE5Nz
north dakota indieC9rQmvhU5Wb
northeast indian hip hopAiTawGgr5W8
northeast indian indieysW79bH7MLu
northern irish punkBASllAFtIvs
northern lightsxwj96Ba7Yx9
northern soulxIPBXGZrmvd
northwest hip hopyttRLnTUxVn
norwegian americanaymYzq4lV31q
norwegian black metalBtmcrwIQ4xX
norwegian classicalzzw10cPnRIY
norwegian death metalBM4a2Z04IS5
norwegian folkANSf6IPuq4Q
norwegian hardcoreyCHPvhA2Hqe
norwegian hip hopxcML9tAoPPU
norwegian indieBA5oHFT204A
norwegian jazzyNNa8455GYs
norwegian metalyGJQwo8ojED
norwegian popy22yAKe8mx4
norwegian progApIXpVBhydN
norwegian punky99C1xexfMa
norwegian space discoxslMCiP8boX
norwegian technoxWd6VwwKcMK
norwegian trapzHFgN0Mmjqx
nostalgiaz4ch8FBKsRm
nostalgiacorexM3AaXUKGxZ
nrgxHOPVcRNzpm
nu bluesz3SBxJBuP2q
nu bossaCsPqmqH3cap
nu cumbiaylefMEmYK3Z
nu discoA6lswqg1VNx
nu electroxSOSqktmR2g
nu folkyn7QgMBIJTm
nu funkC1naAtgcpwE
nu gabberzzz5vhVI8Bt
nu gazeBwDX597RAFa
nu gothz6pI98g2UyF
nu jazzCt3Lefa6J5e
nu metalztxBfXFDIDh
nu metalcoreAV9ODiixAVW
nu popA8Zcd21fG4r
nu rockxOFNfcuVd7T
nu skool breaksxoFz9Cb1LEt
nueva trovaA3c2kf9OB5A
nuevo tangoxTJMZD4PsJI
nwoahmArkQFhrqXJC
nwobhmzCethxa9hHJ
nwothmxpsfg7AXy4c
nyc popBde60QzOTDE
nz alternative rockxwpjPAP0F9u
nz dnbBujJaJr58nl
nz electronicAlqWWihXSd0
nz folkxGe52lKNnFb
nz hardcorezXEsAfIJ3S0
nz hip hopx9k9VROfsYm
nz indiexPOa3lgDdl3
nz metalzRzojA4saQE
nz popCscdOqQS8Xs
nz punkBo3u2E1uUoX
nz reggaeAZ0OyNPZ6dK
nz singer-songwriterxMaEfLoIVG5
oakland hip hopA8TdIufwub8
oakland indieAXnHDPEWZPZ
oberkrainerAS4hEFB8TKG
obsessedyu6b28PGMg5
oc hardcorexgu92LJ2tY2
oc indieAzP4LM0cuMH
occult black metalxh8ZJ8VAs9M
occult metalzXafzzgu4Sy
odecoreB4z3lPR7xDX
odia popy8A44NHN9Af
off-broadwayzin1xgjyxWC
ogeneCj7damikzz9
ohio hardcoreBNvWJAqX4GF
ohio hip hopA7kh1rm8yQy
ohio rockBNxL2d8RinJ
okc indieyJHwKOfzfdl
okinawan popB29wbJQQrbZ
oklahoma countryzbszHQlHoV6
oklahoma indiexcFJIAEiggv
old countryxkUyuf7K5Bl
old hardcorez0L579wAEFM
old jazzzzwqKSkamtW
old moneyB2N3u6NEx9V
old punkxrOz8NhO9Tj
old school dancehallCqsnVQ142hU
old school death metalB3WyPOTM2w6
old school ebmAKXDi54PPjj
old school electroA74D2IuNTkv
old school electronicxLPbnSZMtus
old school emoCx5CGUMbXir
old school funkCc2ntVTdWaY
old school goaAELl06mSLaI
old school gothAgnNRiwpXSF
old school hardcoreyrydc6hrJTM
old school heavy metalCb3sJAaW56l
old school hip hopyZINhjQrNmn
old school housezmONicL8OFV
old school industrialAYkhePBEDeT
old school jazzAicplbaKAv2
old school metalCrh2djVjEhN
old school metalcoreB2AR3zfo5Hy
old school punkAbDsbGF8Fxn
old school r&bA4zPaFjJRDP
old school rap francaisycDsV587B8i
old school ravezRI6C8xioEw
old school reggaeyJ3xcpnD9yn
old school rockBuKiuZoK5d0
old school skayd3ezgcnZeQ
old school slow jamszHjdQ5YiOJv
old school soulC5d1wAgNkHQ
old school technoxkEVAFVhVk6
old school thrashBI101dA71Mx
old technoC28bICLtKx1
old westB88KYiHPdsi
old-timeyzQkjJzmhoA
oldiesA7AeCIzNcvD
oldschool hardcore punkA3BiUDDYYl1
olympia wa indiexJywNiMszQc
omaha indiez8s8OR9BM9i
ondoAckO3Yikty9
onkyokeixsTofh2lqkw
ontario indieysd8QcSQkkK
operaylJBqHPnaqv
opera metaly9B5cY6fJyl
opera seriazGNFXFTzkFq
operatic popxaTR4MUSuhk
operatic rockyE8MEwcnAQu
operettaAAUir4gGH0S
opmAwLBejuN3vi
optimisticyLUnyAoLHUR
orchestralxMsmdmCM9jd
orchestral popAwFoe1jOQ7q
orchestral rockAIwjiY3MJNL
orchestral soundtrackCnle3AyBDg3
organic electronicy4ugdk6JGKI
organic housezsPfCdILtmF
organic rockBpBLzY0b68D
original skaARCwewtcCC2
orkney and shetland folkyn5jflspqSN
orthodox black metalxwYIKiU5qoH
orthodox chantzT8KSMNZtlL
oshare keiAVijkbz2tug
ostrockBI8diTnEZy9
otacorezRXFajQBVvV
otherkinyiHWKeQDwqY
ottawa indiezd8fxMw3PO9
outlaw countryASjGa0xNz4S
outsiderAeiBWtl9XBT
outsider houseyWp53gEoArd
over caffeinatedC7Yl1yEW2f7
overthinkingA1xiDBPY6yH
oxford choiryYiJ14jfox9
oxford indiexP5JjiELYfi
oyun havasıCwwGvMLdjsL
p-funkA7ukH7cO47Z
p-popyiUZuSuqoau
pachangaB7jlCNxFWIp
pachucoB1Kahix4KEQ
pacific islands popBEXi4jw6wSf
pagan ambientxx34AHYLorc
pagan black metalzBqPOCUvFRq
pagan folkB5BnvsBdGst
pagan folk metalAw5wTxWq1Xl
pagan metalzeuAq7VnFQT
pagan rockzHnbV0hUlrA
pagan viking folkxyex2SwTypu
pagodeyEXwYIj4XU2
pahadi popx7IBnC8tlSh
paisley undergroundxzCqjOIVTrT
pakistani classicsCwTpRdwphLX
pakistani hip hopxBENkZN0UAr
pakistani indieBa03KSxSbQH
pakistani popBGyVPhvBpUC
pakistani rockyO2VTuCdwRA
paladinzFzt9Ho0Mxo
palm desert sceneyjOzVE6RVoo
palm winez4E3akbcWYY
pamperingyJL34L1cEJk
panama reggaexqQ9T3CqQQe
panamanian indiezzGw8ojmwo7
panamanian popxMGh8fkOuJS
panamanian rocky3XIgDsxyc3
panickedxKX31UoisDR
pansoriCnagy3j5FCC
papua new guinea popzSYcev2sxDV
papurizHLXav7essG
para parayT4YMpmy5Qu
paraguayan indieBTYRsOZvCe1
paraguayan polkaA1zzpxfI0NV
paraguayan popAulzYQfXbnZ
paraguayan rockC8dIoA6TO0C
paraná funkxZs1zmpwZVC
parrandaAz2FhcsR5wP
partido altoBQJnGFGF61L
party animalxR8QZgSSAQA
party rapyqTbMA7IM09
party rockyi3OM1TmCBy
pará bregaAyKegmwFm9x
pasodoblesAL8dGiSnqsw
passenger princesszbWmHviLwiu
passionateyVmFzlXz43J
pastelxfXH6EGEw6t
pastel gothB6zxPqdF9hN
pastoralyGh9Nyc2Z5m
patientzEsLgAVyEen
patriotic rockAu75Pa0gjFM
peacefulyrHPygvOQm5
peking operayZXV35NgqYP
pennsylvania hardcorezSt900Ji9pt
pensiveyhz73a0KTHn
peppyBSIhjkyAHUC
perreoBLy1ZUFCaFv
perseveranceBBN3ebwc4LK
persian alternativeyEaYvmZmx9s
persian drillAqWRyXmMcVg
persian electronicBfEsuxVjzzs
persian hip hopCxCQ89ceS8t
persian metalyUfg8cXT1eD
persian poetryAGBLyGJimkr
persian popB9ECh2xyM8L
persian rockxK7qolyUbSr
persian sad rapBMllt8rWfWG
persian traditionalyFPKBiRNHq9
persian trapBWBtFqZz2BW
persian underground hip hopykP1dduvtZG
perspectiveADtzQCciARI
perth hip hopCi69WteQHlL
perth indieC8CSE8N6B1G
peruvian cumbiaCj3gwLqWNFp
peruvian folkBEWCvNFhqcO
peruvian hip hopxZYE6Sn1KwO
peruvian indieyMCFEi9EKbu
peruvian indie rockAdoSxso9Buw
peruvian metalAYuGfVnNMZf
peruvian popxDujITsPp3J
peruvian punkBqyeuNwzQIu
peruvian rockzxwrZRwMB7U
peruvian trapBscNDtChLjQ
pessimisticBmNkGcITmkq
pet calmingzu0qXIvsViE
philly drillC8sZBaBxpaR
philly hip hopxMpgLJ7rS1e
philly indiezjuoe5cHKJD
philly soulA1W7Fx6Ri1a
phleng phuea chiwityz1TeFc6fHq
phleng thai sakonzBlXvXOwgVM
phoenix indiezcIXKqmhfSL
phonkAjeVOIoyBaD
phonk metalCpbTqHtma1z
piano bluesBSLAKjjcTIR
piano houseAw1CTVtFhg9
piano mpbybv36XXbvLf
piano popxHnQgW29uxN
piano rockzNBPj0Tbhlg
piano worshipAF8Ni9ifqtc
pibrochBNO1l32fc3m
picopopBMl16ujaBF1
piedmont bluesBo8qOxLCsK8
pimbaBlfkR5GfgjU
pink pilates princessAVi2a6raWAk
pink princessAPlItroUvZo
pinoy alternativeAF5rAeRn4At
pinoy alternative rockA6lLzb8YKlI
pinoy drillBivXLdgnjSA
pinoy hip hopAUm1Xs4ecST
pinoy indieAOt6WF3vYky
pinoy indie rockyXn3KCtKf5G
pinoy jazzAxMCaAdYC8c
pinoy metalCdRqbhf9rMT
pinoy r&bAm3JcQzrUib
pinoy reggaeAfuLR0gyRbi
pinoy rockzYk84HrH3Tq
pinoy shoegazeyNgDYFOLfWd
pinoy trapz2KoJbnc4jQ
pipe bandz8ZnQHjGDt0
piratezHdXzR4zFf0
pirate metalxgJCALdxXiC
pirate punkAatX5lyEujJ
pirate rockAHU2Q2UsMKV
piratenmuzieky6jNTIzNZgu
piseiroAQyzoOGUJJ0
pittsburgh indieyJFYOnVkzWM
pittsburgh rapBTqGV98b5sg
pittsburgh rockBNz0NR9S5Cg
pixieyq6Kvyz2SjF
piyyutimxtOiLC6eRfH
plaintivez7N4a9r4rte
plastique chicy597emY01md
playfulyb3383Hz222
pleasantB3NcIcr2w3A
plenaziC1QVvSNcF
pluggAXGymc2vz0N
plunderphonicsBhalI2Qdx0K
poeticzIwbXNFIqlG
polish alternativeAoFUTVW86xk
polish alternative rockxoNIiexI5ZS
polish black metalxrqjHCmQksZ
polish bluesALnBlvC2tuL
polish carolsBhCQ0tmvMvk
polish classicalC8Fdpnnyrn6
polish death metalAijz4qNFJ2O
polish drillCsIV6ZV1LUI
polish folkx76YigFG9JX
polish folk metalByT9aGQKyKD
polish hardcoreyoVPFxLjw4q
polish heavy metalxxHBSQuuPJd
polish hip hopx4eQ0b6tzaI
polish houseC3X4n0T2u9W
polish indiezup2jEscxPi
polish indie rockBbMsc9XJ1nt
polish jazzBgnkeyILrZL
polish metalyFLoQ69iUA8
polish modern jazzChEpU7FlLvi
polish popC9anu5L95Y6
polish post-punkzut9zRtYNse
polish post-rockxzLNQG5zu37
polish progBm01PDQv75q
polish punky4aj6joGcFJ
polish reggaeyOmsTQigFmm
polish rockCw0HtUvJeif
polish sung poetryxz3yQoRbAY5
polish symphony orchestrazYSv88aBQ1r
polish technoC8DIQeHAMte
polish traditionalBp2Qwli9f8i
polish trapA0b1o5gEAxp
polish viral hip hopArZ7N1MYKMK
polish viral popzTNoE7YHhmD
polish worship musicxe8Jnbi7TnU
political folkyqTEwQ23VFh
political hip hopzSlwSOEUFob
political punkzVvY4NdrQSY
political rockzLMt7rvA5hR
polkaBsG0Zzy4Pgx
polynesian hip hopBdaRPcAJbo0
polynesian traditionalyAkA4pmzQwt
polyphonies corsesC3s9FnL8zBb
popzc7yqUQZyIh
pop artzKJc4szlaaD
pop countryCp7gMHbo3wt
pop edmBRGWuprhJ4i
pop goes classicalAO4wxvuhtON
pop lifeALy4NWSwQ7O
pop montrealAcscvLzE5P5
pop noirCgpXkrBqV2P
pop punkzXayoa0gnBP
pop québécoisezNC6qVqtLFE
pop r&bBpu9abFIYsa
pop rapAdrB6Xxdjvf
pop reggaetonxIoFi8CcFF7
pop rockBTyZD5MSufk
pop romanticoyoeghEyVEJw
pop singer-songwriterA1FwFFqBLEx
pop soulB6OJNr7w5LE
pop sundaxYw8Zc4qXiM
pop urbaineBsDUKNxgEcn
pop worshipArsDgj3erEk
popgazeBGlMDgdaBRf
poptimismzT1AdlAZiaZ
popwaveyny0culgliX
porroxkNk83tbAUu
portland hip hopBTNDjKqvJm8
portland indieBLkKEnwHARG
portland punkzIlLEOJwLz6
portuguese black metalysXcz7NJnVL
portuguese classicalBfstJZ2wUL2
portuguese contemporary classicalCgFQNflHs6V
portuguese death metalybHHGKTAwjM
portuguese folkyHModrv1CnA
portuguese hip hopBRWV4UncPzJ
portuguese indieA9VDlkSgvsT
portuguese indie rockyz7uePt7vsc
portuguese jazzBIyC1L79npg
portuguese metalAYZsgaZJkHi
portuguese popzXYbihQxQx6
portuguese post-rockBVj8VGWGq6k
portuguese punkC7LjQhqngLs
portuguese rockBzZPJr81ZIw
portuguese trapyHOXwanjTjK
posiy0jh2zNw06O
posicorezR77oxzoDYb
positiveB8jUwW19E7x
positive hip hopyAzCur0SfY8
post pop punkxKs1JyKEy9q
post-apocalypticyn3g1FOQMgB
post-black metalyBvCPHvWdQx
post-bopzPetpfZ7SCm
post-britpopxq9mKBYuuJW
post-discoAA895p7LAeA
post-dubstepAxOiQwhk1iR
post-emozp3gDinvwJl
post-folkAAWgmVZwwWG
post-grungeyDXQMkDWDO7
post-hardcoreBwds6zR2fCy
post-indieynB9kFm8FCP
post-industrialzkHFiNhlQqs
post-jazzzf46TpoxyWi
post-metalATEniJfAmEb
post-metalcoreBjxkBNjSJcV
post-minimalismBx8gVwjFX5c
post-modernAoJvFsksOLz
post-popzgXosJNTVn0
post-progressiveyOkEPUTVHo1
post-punkxC9A4sKER5X
post-punk mexicanoCu8LeTsqCcH
post-punk revivalAmkuHFt37xz
post-rockyfkWjLHhWPb
post-screamoADQVrf0lhjG
post-shoegazeAuFt5dLmxZH
post-wavezch3uDlSKRF
postcorezbZU7T3ETwn
power balladxtXsYokENnR
power duozZWaS5bLGLY
power electronicsxeAb0jTEOx6
power folkzs0lo0GHa3j
power folk metalA92DDlbZjzd
power metalA2cRu7HOZn6
power noiseyJ7Dry61Tjg
power popxMvCKgSeKLu
power pop punkA6vXwvQ2L9f
power rockyWYN3ToFJyA
power trioAtuoybOKE5r
powerfulyV4bLeanDiN
poznań indieBtw33wTEp2K
pre-punkzYBgSkLbWsj
pre-war bluesyGqwAfvwis9
prehispanic musicBAKzj9UoLQu
princesscorezO79U8wGHfp
private school pianozbkBzRkQXMG
procrastinatingBqGonlCwkBQ
profoundy7j0aLiM7md
prog guitarxlTqWipi4V1
program musiczBVjE2g3SsF
progressive alternativeBMNkhJ883dQ
progressive black metalBUyVOnwyyJV
progressive bluegrassC4gFIyB3Klb
progressive breaksCqrCrMZwdKA
progressive countryANJaCt59UGU
progressive danceCmob8frJyPS
progressive death metalymJxp8beX78
progressive doomyaBg4u90VHM
progressive electro housexXzb29JcbzM
progressive electronicz8Ax0kYeZ06
progressive folkA35XcD7q4YP
progressive fusionAefckcml9qN
progressive hip hopyAfSexlN11w
progressive housexjm6RhmXjCk
progressive jazzzacGgvPCase
progressive jazz fusionzuWhITgG7s6
progressive melodic death metalzztkxM6gLw1
progressive metalC9Cl4UpGwel
progressive metalcoreziV43bF1IoB
progressive popxdLmXDgBN6W
progressive post-hardcoreC7XYmL00ETC
progressive power metalA9eyD1ndT2p
progressive psytranceAa3qCD39YCT
progressive punkxptNk7QLJJ6
progressive rockCltIFFfm2nM
progressive sludgeC1MN1A4x8ay
progressive technical death metalAHbaYtDgcEg
progressive thrashA6o9Z8gDxAT
progressive tranceBpsTa7EzpUY
prohibitionxxVMqxsPLoC
protest rockANC7squA6At
protest songsyN48TppZWcW
proto-doomzRymRxy6wSo
proto-gothx3DoM7Vg8xC
proto-hyperpopAvqrgmcllEM
proto-metalBegh8hbbCTN
proto-progyaOnxJI3w7C
proto-punkBNetxErZ0KU
proudBZeSAX3XnmJ
psybassAK51a52ZycU
psybreaksxe72HmX1OyM
psych gazeywNPnkUHxts
psychedeliczOAZ01Sjb6t
psychedelic black metalBk8L0hm2VfE
psychedelic bluesBey1FB1z54f
psychedelic countryAX9MiVh6pbR
psychedelic doomxJB8WsdDcnn
psychedelic dubxD7SdPtW2l5
psychedelic electronicAATIaM3J5sc
psychedelic folkCachXJLCfex
psychedelic garageB8gYVYvD8u6
psychedelic hip hopBs7gykeaENB
psychedelic indiezqahcM2Bv8S
psychedelic jazzyfLH2aese4T
psychedelic metalxRN0i73nNGa
psychedelic popzzcvCyHWhVa
psychedelic punkyLnV1i9nMNO
psychedelic rockx4q5ylZtITP
psychedelic soulAIZ4ujRPPmh
psychedelic space rockzkbUbLdhs5u
psychedelic surfxutKmvWh3PI
psychedelic technoBu9kCxTBxOf
psychillyDI76vyqwcW
psycho rapxHDd09Hfixb
psycho tranceBztje0Xjv9J
psychobillyzcULw5v8Zd9
psychokorexpjXh92F2q9
psycoreCjf88QIxNZj
psydubxNfiHwrvmbM
psystylex4B5ioDxcSG
psytechBDWdqgl0uh8
psytranceykDQbJqqrXB
pub rockxviv1l3eLwE
puerto rican folkxbKdZ1Jg4Gd
puerto rican hip hopzPWPXZ09rLs
puerto rican indieBXlBLz6kV8Z
puerto rican jazzCxONccEsvL6
puerto rican metalxTZQG6WWx34
puerto rican rockyXRKvvfFeYF
puerto rican trapy6IXHKEDSyy
puglia indieB0tZkbH6i8S
puirt à beulA3YUMw5Lndy
pump upxYcVfr5ZP5P
pumpkin spiceBPTkMXfr7eR
punchyABat4huAkkM
punjabi classicsxIghY56KROn
punjabi danceAsRniF6rK0l
punjabi folkAZZ0HKNfAeR
punjabi hip hopxIYC6qetNCI
punjabi lofiCg1iWXmMaQv
punjabi popze1TVnj3UNr
punkzb7cHrKIqpJ
punk and post-punkzBXgu8nHUwS
punk blueszRG7jaBQC5G
punk coverCnOE76BI1ju
punk funkzridAVrwVya
punk internationalzRB6LgO7NCR
punk jazzBWfW1CFeAUB
punk metalAg9DX5qlGND
punk noisexmd3YRHzCd2
punk rapCx6YslvYNmB
punk revivalC4Zi23uadOm
punk rock and rollB9yODKHvEAD
punk ska hardcoreAzR93LOMiCo
punkabillyy83cdjBe685
punkcorezsH32w7TOMe
punktasticBDX5VCundgw
puntaCsV3J69lst1
punta rockzHm7rsdszPP
puppy loveCfHqrgpJGQU
pure grungexnEtWyKny0X
purple soundxARcxDqeqoK
purulia popyfh0mmQ60yx
q-popxLuEwyvO3s1
qasidahxT6bww6mwaw
qawwaliA0x4pdWguiS
quan hoBkIdSi0DgPr
quebec black metalApogxwtezbT
quebec folkloreCxrnuV75TeT
quebec metaly65EQvORdpS
quebec punkAJfUOtsbjQS
quebec traditionalC7VPFpYOSj8
queens hip hopz3MUVJWO8Gp
quietBKCeZvOR21i
quiet indieANaA7x1XiyK
quiet stormByC94lTYWKD
r&bBNbTKnaFBL0
rabodayxD3eWJ3DPat
radio dramaCcUIJnmtMPg
raga fusionxMVJYa1fPN8
raga rockzqq2kdnCaZZ
rageyobRwzlKsVt
rage rapxzJpgSJa4se
raggaAxBKcH2N7UL
ragga jungleAZpxK9C36wI
raggacoreAzRO0q3DGUp
raggatekAQzpVU7Gizf
ragtimeyQpKqv3N3k7
rainy dayzPb0ZXAGyOn
rajasthani folkzXzOkim5rC0
rake-and-scrapeyk4mU2hUdMB
ramonescorexICvTeXbig7
rancherazJUZZJeZB8s
random classicalBPADfDuqM87
rapCwZuM4twB5p
rap chilenoCvyq1pOYpam
rap metalzE95u7Qu65H
rap québécoisBYrFzdKoHcY
rap regioA0q53UX09iN
rap rockAYaeHQKKpXH
rapcoreClOjQYKmEZ2
rarayQ1eIfPe2vJ
rare groovezTTnOoYny1U
rasiyaxTaZRNR7FZk
raspaA4fiTMGkVEh
raspeA2zxv4MOyhw
rautalankaz3Bqfe2toNl
ravexqhNxtbql9S
rave funkBkx7pEwNCwF
ravecoreAlF2YZpGnY5
raw black metalCssS4iaFd9Z
raw funkBtLyftdPhJa
raw hip hopBExfE7QnJxH
raw punkzagQn3KUrW4
raw rockymzZsEHqfdf
raw technoAS3CoI3siqH
rawstyleAKmQ5NAbMOj
raïyKb6QyXo4vf
raï'n'bxZrrTGi72yW
rebel bluesBgJU91uxz1Z
rebelliousz1PkirNGPus
rebetikoBFUfOgHcBY0
recession popy7EyRmRJkTN
red dirtx5Qf8WbqB5L
reflectivexdo3og3H6i2
reggaeznh55nSrwcu
reggae covery4n1HB1KLw1
reggae essentialBWoyGgTrpmz
reggae funkzBUovQ8Kvs0
reggae fusionAXbCYPB4Ae9
reggae metalxLq1NJl6aAy
reggae popAo5MY4wvrRQ
reggae punky6qy7H4rKDB
reggae rapyDtYFMwIdv1
reggae rockC1ZmlHDEYj1
reggae-dub-skaC8aF4aiyXdE
reggae-jazzCtnQe7fMutd
reggaesoundCwi4womhVHd
reggaetonxcG7jiUM7n1
reggaeton cristianoAnv916fe6Ll
reggaeton mexaAUHQk6kndS4
relax tranceBp15OXo0ExQ
relaxingyIUMHbMrjZo
relaxing acousticxPJLCyNfKAE
relaxing ambientxDXCZsSkSRu
relaxing classicalBfkwme8WDjt
relaxing electronicy4TVDicEGvI
relaxing guitarB4Ww2gqViFj
relaxing indianxfvoIUswUp7
relaxing instrumentalAoEU3l9ua5I
relaxing jazzzI00TGdVrbm
relaxing loungexKxCAoSw5TC
relaxing meditationBOTDBRj7kTZ
relaxing morningCjhdnMDM21p
relaxing pianozjV8o8aKDV7
relaxing popBOMifl3SCQR
relaxing rainymF9g8r4OlI
relaxing readingB9tDJtVKyQg
relaxing spazHM3T7akcXu
relaxing stringsB4xi1cktwxp
relaxing violinCqG8EwHwzqv
reliefA6dIvV5LLpD
reminiscingxOfEGYVRRbq
renaissanceAUo6QDZED7o
repartoC6skrTYf9DA
requiemBlgP4RLg35G
restorativeyZffabE5QV4
retro electroyxUs3fmPetK
retro housexEelNlkoDA1
retro jazzxVsgtI4fENR
retro metalAMN1jQjNPkt
retro popADKGs42Gcyw
retro rockyKPdeyOES4P
retro soulxUwoAniP0vL
retrofuturismB5O0kByXd7I
rhode island indiezf3mOY3ZlJC
riddimB26rysIYcDT
riff rockAcTHRsI1meA
rio grande do sul metalCiBpZUULaDT
rio grande do sul reggaezTlyW8pKMDT
riot folkz5NIFbJhlTs
ritual ambientzSZ1y2DYfkO
ritual folkA3SccQRSqGY
rivetheadzu1IHgoUWMO
rktz573lVN8B7C
rnbassyuD3er7HN7t
road rapzbxoVrnpsy0
robot rockxx9QgVDD73a
rockz3uXWsW7Jhr
rock americanazTYvXUjQFWn
rock and rollxeuWJPZEE41
rock anthemsxEYgqmtm78N
rock balladyHgo0jpTIii
rock castellanozX3QCfsIytv
rock chapinyQI8E61VY4Z
rock colombianoBu077e6wCcr
rock demenzialeBB5Dxxwchx5
rock en españolyrQv8kRMU4i
rock fusionAMNlZlbnsPh
rock gaúchoznrYMPXDo4E
rock in oppositionzMikssQWMrX
rock kapakyEnh8yBAW9C
rock keyboardxxrFiavm6gN
rock legendAVTFfH38EiL
rock operaytTy67wFS18
rock potiguarBCHNAK0MqLC
rock québécoisxHmJtzWuSL9
rock ticoAGy2Q0QqRvs
rock urbanoC44oC8NotlJ
rockabillyBbJ27AGjouP
rockabilly revivalzjS80rz0jiF
rocksteadyzPsQhrziR1i
romanian easy listeningxr8bUbMGZgN
romanian folkAS228L29UXl
romanian hip hopzGOHtF80lz4
romanian housezX2PkEJNqfx
romanian indieyZLEpbWrXZY
romanian metalzwjrjv6V34a
romanian popxL9kghZfVu9
romanian popular musicyziat0TvMsq
romanian punkCniohGzjD8t
romanian rockxYy8DksqrNl
romanian traditionalxi0ZGizsu5u
romanian trapAhHYciwIIaI
romantasyAl6lpGz2TVt
romanticxGC1vTJmzKT
romantic black metalxkLgKIM125K
romantic classicalzOgkMeyPQPe
romantic composeryQ8yvVzLbvh
romantic forróBnr20ou7y4j
romantic gothCpgX3lSuEst
romantic gruperayMta8tpJ4Do
romantic jazzypXnG7XEDtv
romantic pagodeC0oHeVOwYA0
romantic rapAkGfzOxgjeX
romantic rockxdGWMM3JmQJ
romanticismzHuxRktcP8T
romanticizedxGqn3P3G4aL
romcomAA2twFQ2vJc
rome indieygd2PyR5AAX
rominimalxCa4jxVJ0l7
romoA9AGfsMqJbI
rootsBptS4spdvn5
roots and cultureyz6EQ9YHKgj
roots reggaey68l7yiDONF
roots revivalBB6whwpaPUZ
roots rockxKNNiJDta1s
roots rock reggaeBcElHIwr3lo
royalcoreAqxuRtIAt9P
rumbaAaeNociH89e
rumba congolaiseyPWpukITrjD
rumba flamencaz2Sbjvr6mrx
rumbapopzQXxWkk87Cs
rumelian folkzBshwHtZpzY
rune folkBmb72pXnv8s
russelåterA4aSPy17wFW
ruta destroyxxFKlIOrg5t
rva drillA7wR39sytwW
rwandan hip hopyBs7Rd4jS4X
rwandan popyyZ9ZCvJ0tO
ryukokaB1Hgc5VNMMf
réunion hip hopyrRZ8rcw9gN
réunion island popzmbIrCqc8v3
sabahanyNZuq2d6e35
sacramento hip hopxkBNA4HF3JV
sacramento indieAG4F313a3Lc
sacred chantyD8DhytairO
sacred harpyJOu3aHkcbP
sadzTPxIqSffSB
sad boi rapycilecpPEHw
sad classicalAyiJijcKsx9
sad countryy1Yc6FVPGnh
sad egyptian hip hopCpSb08sIOxN
sad girlxs1KTcFvps8
sad girl indieAu9KphPmEPC
sad polish rapAuIzW3Q33Ve
sad rapxNLNsY0ARFJ
sad sierreñozVFeLLRaLbr
sad trapxP4iTlONuBP
salsaBgYyqUDVqeA
salsa chokeykaXOqWXnvX
salsa cubanaB6w26Z95KID
salsa durayezgErlj8QJ
salsa romanticayTrEx63RTgc
salsa urbanayfG4bS3XbKm
salsatonxnEadm1RVCc
sambazASKW18btwI
samba de gafieirazPXpJD1wXVX
samba de rodax3Gwxy44lIC
samba paulistaCgSxazu5eBM
samba reggaeA2jywcpmkF6
samba soulxDFfG9yLkry
samba-jazzyD9bxqeLPJx
samba-rockzf1XnCdA13J
sambassAa2iGqezfbC
sampledeliayCOMsNc7hLu
samurai trapz2hvRPbdCEi
san antonio indieAW1XT5XofSq
san diego indieyoPTtqHXB56
sandalwoodB2Rs8F1Fx54
sanjoAjVCLJTBDDg
sardanaAg9cmFa2ylc
sasscoreATC7msWx59f
satanic black metalyWdCzNbuxZx
satanic metalBBFakeWPmLc
saxophone houseBJ826a0XnCy
scandinavian folkAoRWgHeIwUz
scandinavian hip hopxZv5TgcuZDI
scandinavian jazzA14TewQmlOZ
scandinavian metalzYdXtxchpLo
scandinavian progBp1laX3arSq
scandinavian rockzze4DTZJNIg
scandipopxGeLquXQgp0
scatAaQW7OGSZn5
scenexVxJZx7tb05
scene francaisexFdiefBzZEg
scenecoreC9PX8d2k2DT
scenepopAH5xdpymjZZ
schaffelAc5SJsgWhdy
schlagerAVWbebfere6
schlager oldiesC8X2qgPROvw
schlagerpartyCs2DYtrvTLo
schranzzJjEKiyWCmA
sci-fiC4No4Jp6LN0
sci-fi metalzFlsGbSJsJC
sci-fi rockxUu1qy3xDY3
scottish drillB5kWpBQjZP7
scottish electronicxZB19EnOGRv
scottish fiddlexciQtpUhBiK
scottish folkxLLBodnlJDD
scottish gaelic folkyIhSuLSOlFY
scottish hip hopAfhzA2wX0mk
scottish indiezIMNu84vGqc
scottish indie rockB1HTHbFBAoE
scottish metalB1GxLHEQDbj
scottish new waveCjpITnl7ypZ
scottish popyP3dlfotmNx
scottish punkzvNAh7mBsIV
scottish rockB0jgFSrNNLD
scouse hip hopBI8CiYbKRA0
screamcorey75ULvOetdl
screamoxNhfhH6fFnc
screamo post-hardcorezS38eBId0IP
sea shantiesxY7hBYbobtS
sean nósBHraDaKnXVi
sean-nos singingBsZj1EZMTfo
seapunkx7Zc5YZhdPN
seattle hip hopxZR4mAQyohN
seattle indieCvkYLsOzw96
seattle rockCaifr8QBIHL
seclusionCtHRuNhhyPG
second wave black metalAg8yJWuqttR
second wave emoxbCbDUiB81v
second-wave skaALbb95aycMU
secret admirerxcbfgRoeNo5
seggaeAiPRjoPDor1
sehnsuchtxJXv5vHic43
self-sabotagingyriCp4RFnvR
sembaAbita3XS90P
senegalese hip hopCxERdS6N5Dh
sensationalBaWrAnxPujY
serbian folkzHjlYB3GesO
serbian hip hopxp0yCv0vCfv
serbian metalChYtfmWRZqb
serbian popxqO53XaIQ97
serbian punkyb7pCqgXYb7
serbian rockxrWVyziTVSu
serestaBEVJ9TRkcxD
serotoninzc7ZRkwyi62
sertanejoCmr6C5ymsxH
sertanejo tradicionalxJoZBcalhHY
sertanejo universitáriozlwQu6uegDG
sesotho hip hopBY7lKBv9PLF
sesotho popAp6nWPUGIkz
sevdahABuoOQYLTaz
sgijaykWNYn2pejC
sgubhuxwJfPl5BRbZ
shabby chicyYHDK6hrb0t
shamstepBaIPGTJVdyM
shattazEryu4xjUWh
sheffield indieCfnUoB0TmFU
sheilatyKPSvG2k7bt
shibuya punkAzlp9YvRiGH
shibuya-keiy9WuoC63WI4
shidaiquzqn5zNTnVTr
shock rockAiTROYhJdiD
shoegazexodJIJi82NL
shoegaze dreampopA5BCUpLYUf7
shokaAgjSdJsep0E
sholawatBb3NOcV0fOc
shrinexSd6PoRtnd0
shōmyōxTM43FnDOL0
siberian folkA1RhRYlpAXW
sierreñoyA9HRihxQOY
sigilkoreAjWFERWaQ2I
sikh musicA3OomC9W3fb
sillyCsz0m97HyAb
sillycoreBrxX6Da9P6M
sincereBZExPanBEwU
singaporean indiezfiarf2rv1r
singaporean mandopopC5waJ3Yk9Ql
singaporean popBLLDMv0pSEW
singelizb8BECjFA4L
singer-songwriterz6QOFnqjFXK
sinhala popxPQHrWmUkAx
sinhala rapBUtroMJB8Ej
sirencoreANDouKgjg87
skayDS1Jsk8fT6
ska argentinoAYWcqcHIcqE
ska jazzBGiXFQRzHY9
ska popz8Pi8ZLJSZj
ska punkxq0oogfYqUc
ska reggaeBrIMsqgk4l9
ska rocksteadyxCKNscTyUmY
skacoreAg5HS13vN41
skate punkyKsVRQcCT7z
skatecoreys2ZJ18LisT
skiffleyDEM6ylyk5x
skullstepBg1vnXNsUjO
skweeezzjoDcGag9R
slacker rockxDoxb2nDbhN
slam deathC9sgBJivRab
slam death metalyfjqt98XSUc
slam metalxku4BsSzzt8
slamcoreAnKbovxWnW7
slap houseyoMdQjGK8s5
slavic folkypQDeEcrnIw
slavic folk metalAOF2b4ND0sY
slavic metalyRmCRf1HKiJ
slc hardcoreAgsOYEx7A9G
sleaze rockCx0g0kR2Ci5
sleepCvExi5h0zFR
sleeping inzQVY5khSI65
sleepy weepyBum59ETMUmm
slovak folkCc3wYHoGKYQ
slovak hip hopy4V1aXhtchG
slovak indieBWdxmnjghjX
slovak modern folkA9ekFoYRyvR
slovak popAL8paKu8B8c
slovak punkzq7ZYKpXj2i
slovak rockxTn3X1fSd5J
slovenian folkzgB4fp2F4Rv
slovenian hip hopC2GEdhclXpj
slovenian metalC5ZcLEIVQYE
slovenian polkaA5YVwzOdCnK
slovenian popAv35Kpz1xeq
slovenian rockzTAX7ZPg5rR
slowzDv8slP8D0A
slow jamsC3U5zuQAfW8
slow jazzz3E08rFd4pi
slow popBpB3akr3nGl
slow r&bxbQxDYAeiAO
slow rockAXeVQ1hxNLe
slowcoreAB4WDyFbH01
slowedy9jdmhdey17
sludge metalxuJ8yXIUrOR
sludge rockAUdBkGK8C27
sludgecorexzjn5eeBebo
slushwavexw50YwYT2Ny
slushyyyTMtYcTo7S
slängpolskaACOcF8rgVQB
small roomy1WAtO0pnlq
smoothxxwKfEihadt
smooth funkzBEViTRRbJv
smooth jazzxIT7WGlml1O
smooth r&bA4QKAN6YZH9
smooth reggaexnh3ZAYy1PI
smooth soulB1ycNGCUpOo
smorgasbordxc6WsO6e45F
snap musiczrdKrWhQTj2
snowdropxHFtkC1iH0d
snowyANok05WVHtM
socaxLFbCkTSSJa
soca parangzEBaymqpyJw
socal indieA5GcEBhNxxe
socal punkyORavCSU0nN
social media popA571dWuatYy
softy7NsiNEyDjy
soft countryxbpXM4s8YBt
soft dnbxm00VfGjCnP
soft electroniczq97Fm3GTJI
soft indiexxmhcrlcjxs
soft jazzCgKCAj77Eij
soft popCsxURHXqzTj
soft rockzi7XRoXH6D8
softiezksKn78E6VN
soggyAtGIb1JCo4w
solaceA5F6lfpO9pA
solarpunkBx9HAVOcF95
solitudeCjHqfg4tcpR
somberyz3jK8W7N3N
son jarochoA3yJyxQQ1OO
son mexicanoxaV8ctZzrSR
son montunoyRiD88EotmJ
sonora indiezbmHnOddm2z
soothingyqbx0ha0yOq
sophisti-popC0XVHz18mmR
soppyzwLfnM1sC9s
sorcererydEY61Km0XV
soukousyP5h5oerIAj
soulAGn4AzSSRWN
soul bluesz1syPCEfr0D
soul crushingyMAMt9FvyHK
soul folkxtzVy7Sogz5
soul funkBIUHlIbOnzG
soul housez8bAOckBlpC
soul jazzApreCwdC4Aw
soul rockAGSX0UIBaOb
soul soothingBDRHWfjTQBm
souldieszkXUJs0NIAj
soulfulyPQiOG7vySw
soulful dnbxmcZPcQjXkq
soulful hip hopBQrZ9fQygMs
soulful houseANKsULlCtO9
soulful reggaezzw1B1AcRHP
soultronicyzCufjXtnSX
sound designAcbkflBeK1h
sound poetryyJG67FN20fL
soundtrackBFiA6e8HqEI
south african alternativey5YyR1MjrQF
south african choralAFmrr3Fe3r1
south african deep houseBiaK99hxCxR
south african electronicAl005Of23BA
south african gospelBHB9R9MGhfb
south african hip hopxiKj5Dtsfea
south african houseywWFhimjKF8
south african jazzxM6LkuvciG2
south african metalyM4B89IS83D
south african popBM2w3nZzNe1
south african pop dancezWUqxxfd5k9
south african punkA12AgKFgQZB
south african r&bzymRvRA0nt9
south african rockCxqA5iU59qI
south african trapyBsyvzEXkrY
south asian metalxOHGeqNtptP
south asian popzRQDpB5vnm8
south asian sufiyTHIhiakyx7
south carolina hip hopygb74njQiXv
south carolina indiezkdvk4kBEHF
southeast asian post-rockAZ6JklF0cEE
southern bluesB2czpZqCWcA
southern blues rockxhJQr2tojNu
southern gospelBQ7gdSffNDc
southern gothicxBDxE1SBLyV
southern hardcoreB84DckVTccV
southern harmonyCkGUNpjgA6i
southern hip hopzphMtuW5QAG
southern metalBZTnii9FiyS
southern metalcoreymLWyRwjjEU
southern rockAYrDEdGDm2o
southern soulxTz8it3L5SC
southern soul bluesxxS4DPa0xLE
southern trapzsyNa8CCwAW
soviet popzUhpHdGruqu
soviet rockxbssR94eEiJ
soviet synthpopxJjGAKSKW44
space age popy0vV7735Hwn
space bassxAUStHWXCfl
space discoACzacTXjJdz
space funkxGCEbpIl8Sm
space jazzyKyCx9TVspd
space metalyPWhCD694kW
space musicAvJRLg46xF5
space rockz3dLkerL4W6
spacegrungeAGXK3vEGxHq
spacewaveACEIMIOvB7W
spaciouszlzHhh8ncle
spaghetti westernzhEYPLRkyUh
spanish balladxfu92Lsfc2g
spanish baroqueAuTBNtH3RG5
spanish black metalxRIlC2MLlRK
spanish bluesAKrR5o67Fr1
spanish classicalAFzK6zVDufB
spanish death metalxKytczWdy1e
spanish electro popCloMStNdfWO
spanish electronicxoN5fN5jV0M
spanish folky8aqwJUQ8jK
spanish folk metalzVjoJy7U99S
spanish gothAoNFzmlO2uH
spanish hard rockyRGqWQJ9TXw
spanish hardcoreA5R66w53FRW
spanish heavy metalBbXP4Gy0utN
spanish hip hopAN7MTbOANi4
spanish indiezJw3B7p2asV
spanish indie popBxBVROuiZwH
spanish indie rockBllzKx4OQ9L
spanish jazzzWUzq1tdlMP
spanish metalAoFEc2yicLR
spanish metalcoreBM2C95wSbho
spanish new wavexJA9GNK3LOM
spanish noise popA4ua7rlsjMD
spanish popztotS8VOkYj
spanish pop rockBNZ2o6bEcU2
spanish post-punkAlK6TvXNjso
spanish power metalAnPzRqjXTPd
spanish punkzL5AlFXCS3z
spanish rap metalBMJ9oXtzxDw
spanish reggaexgzS5sJKmiD
spanish renaissancezQM1Tx0CjOm
spanish rockAI2UXFUYz2x
spanish rockabillyzTWgrGsuDkq
spanish singer-songwriterB1OyIHRPNvE
spanish skaBK7NfSNbgB1
spanish soulAMp4bWiSh9D
spanish synthpopyudtFqrfTY9
spanish technoyiAFRNBVOvE
spanish trapx86OwjG6f03
spanish worshipBuwBQYn0nwl
spanish-language alternative rockAVa9SKA7T2Z
spanish-language boom bapzo2G9tLbXjn
spanish-language christian rapzRmw2rmNUJX
spanish-language drillxu4SvfnVZGe
spanish-language hyperpopztB0zoMCcH9
spanish-language pluggA2GujwR6q0i
spanish-language punkBmDxlivEbgR
spanish-language rockabillyya5uvjH1V33
spanish-language soft rockzNNYmJrvmvS
spanish-language underground hip hopBf449nqJUNx
speakeasyCmGpHSy4VL7
speed garageybJRoMk8QtG
speed housezXXEcqXlvYk
speed metalzCBZRF3q6Fm
speed punkBvHr6NcycKk
speed rapBCYt9kKowCt
speed thrashBqLqYPHDwiA
speedcoreC4F3y83yjku
speedrockzlcif7aeavW
spiritualCdBZuVRcRm2
spiritual hip hopx5KzAhK403j
spiritual jazzz5XIwtflJ5u
splittercoreAK9LBBty2wJ
spoken wordBFgfspL3BlO
spookyAS6wv7RBt8k
springBdMDp1mrtXM
st louis drillzk7pSGlNtDi
st louis indiexr5Mhx7gvDj
st louis rapzIRcMIfOsFs
staifiCuF6t5gB1zJ
starogradskayDs3QzGXp2A
steampunkAqY4FfQqdca
stickyzkMtBPy0GmD
stimmingxnyTHSpmutj
stockholm indieB6HQekr0uOg
stomp and holleryMkVXuMF92P
stomp popxndxNNt1gst
stomping groundszW19pkhDUvO
stoner metalxXjPlmSbhrp
stoner popCvmJjiJswpj
stoner punkzAtDurxtJSn
stoner rapzdgm7gDzGrW
stoner rockzjqIkaNdTGw
stotraBqwl2GHbHkG
straight edge hardcorexAoxHGfhjDC
street punkC1Abat2VZXj
street rapB1e9T9FUEqz
street rocky7Myro6FmWD
stressedyU6ba7dY4Uk
strideAo28h7ML76P
string folkyzGArjJ4s4Q
stuttgart indieCeuqWN3wcWK
substepA6lPqCrfyR5
suburbiaBNZeTa3io1g
sudanese hip hopBMznFET2tUx
sudanese popz3LRn2UgrPS
summerAu5pczhU3d3
sunday morning jazzAVsx0RsAPac
sung poetryxh37EFksjGo
sunguraz9v1GcTiQUw
sunrisexptxlr009e3
sunsetC1NpPfhrRA3
sunshine popz6KVh9jAIcn
surf crushyw4VaqeAFhB
surf punkxCAx5amy62M
surf revivalCow1hQXrQxk
surf rockxP4NPGTs5W2
surf skaBMiSUqPgFvu
surfabillyANU0Txqs5D0
surrealBcy41IJ7iTe
surrealismBtMmx61Fg9J
suspensex671Nsl05YU
swahili gospelBuMlVDK2h4t
swamp blueszdoFNGQtG1H
swamp metalAYWMntnv13M
swamp popC5ruUeD73PU
swamp rockyDCDQLAi7Ut
swancoreC4TEc6e3JnQ
sweater weatherxL7z8fIORGQ
swedish alternative rockzwHx0FqOqfH
swedish balladsxgXq3eMXMtb
swedish black metalCbkaCq6PQIT
swedish classicalxA7cRrOY8Qy
swedish countryA3CCFhFe0eK
swedish dance-punkzW756WMvSHv
swedish death metalyN94y1IATks
swedish drillATqRWzrdXzz
swedish ebmzBwFW7z5ulI
swedish electronicxq692NnT6DT
swedish experimentalxlU7xmMZ3k7
swedish folkBYBGLmXa7mD
swedish folk popyDaavN34EEv
swedish gangsta rapAqc9s2w3yah
swedish hard rockBNxNL2d0Lqs
swedish hardcoreB8y64nkQ87B
swedish heavy metalyq5GmC33Maj
swedish hip hopzjVb10pXJzL
swedish houseBMxaIjkGBpO
swedish indieAczAdoo7BRH
swedish indie popzJxJmVqfllx
swedish indie rockz6RWqbzEch0
swedish jazzxolmOAy99kQ
swedish melodic death metalxVYaoyRcfUO
swedish metalxkFDdTnILNm
swedish popBCqmw3Ui6ii
swedish power metalAiHytn2JUTT
swedish progB3hJlfTyJSh
swedish progressive metalzOGu6CxPlPI
swedish psychedelic rockxplIh9RRGSP
swedish punkCcUcVO5yhw9
swedish reggaeySMOsGTiBJC
swedish rockCadcc6gzq3i
swedish rockabillyxXDiuATgMTb
swedish singer-songwriterypWzwB79yAL
swedish stonerzXAt4M6Mrlw
swedish stoner rockzLth52PlK3F
swedish technoB7Aub5VWUTh
swedish trapy1H4yEANWSw
swing musicxBPqrwTtNGO
swing revivalBRNOVOP50rv
swiss black metalxc7DQnxw8bw
swiss folkCi4IxJoqO0R
swiss hip hopx6GFcXymgmR
swiss indiexcRtv0isFVN
swiss jazzC3b6wWsLzvG
swiss metalzKgNgPQq7qW
swiss popAv02bNHzf1X
swiss punkAowVbIoRQmk
swiss reggaeyR10SJXj4tO
swiss rockylNJ3MaXlOh
swiss trapzgWy9umsz51
sydney indieBWhmz2dDrcg
symphonic black metalzFrWDxeTCJG
symphonic death metalxLgYQO7uEMw
symphonic deathcorey60g8ttkwUd
symphonic extreme metalAsqGPx0tFEm
symphonic gothic metalAhMCHty19Tq
symphonic heavy metalB8UIdIk3wlb
symphonic melodic death metalBdjgr1GXDJF
symphonic melodic metalBtDUP2uDqOW
symphonic metalAp06Rz8X1z8
symphonic poemBwY3lOphxhA
symphonic popC8tRI9YoT51
symphonic power metalzdpCnJFu9qa
symphonic progx9xNLslx01n
symphonic rockAD8snHRj9WK
synth classicalxHOhZu19if5
synth funkClIwPPKnnyX
synth metalzeMel0nsPrj
synth rockyZX20jI2MiO
synthcoreAClR66ppVfW
synthgothy6Ko3Y9vD8b
synthpopzrBYx2xZzle
synthwaveCqTcWGyTQeH
syrian hip hopCptmBToYeYV
ségazSdzs2exL3W
t-popy2saDTOKPaS
taarabzPtp87sTrAG
tagalog rapCe5xcrvWKDM
tailspinzedqpzSUVXv
taiwan electronicB0bswUbs2bQ
taiwan experimentalAVfd2zYEbGb
taiwan instrumentalB2auxBJpB38
taiwan metalAtvOptkyFj3
taiwan punkxSjNwHaIbZS
taiwan rockBFZJrqx4x5Q
taiwan singer-songwriterC2e0t34Ces6
taiwanese hip hopzilXkzetDv0
taiwanese indieC4q7VFG2WJi
taiwanese popA0t5GRLS9Kg
tallavaBcdBHBZMkr4
tamaulipas hip hopzBKMcX93IK6
tamborazoC5v1XE4INS7
tamil classicszOSkr284d4D
tamil danceBCnHW94oorI
tamil hip hopA9n3gu6ZT7N
tamil indieBeOwG0ntqGt
tamil oldiesyuy5cHydnvQ
tamil popyrFmTPgPGM6
tancixGM7ZrLi8Il
tangoBhuhjY9OHny
tango fusionAWXQgcZf8eg
tango jazzBKM2AuuSGBE
tanzanian popA7SIXI134Xm
tanzlmusiy4azgtcM9NF
tape musicAFy0bNfu7mQ
tappaCoMmrkuPhvR
taqwacorezEhQ5ZVrV4w
tarabylwoD3wNqfV
taraneemytrkmWltHpr
tarantellaAitWFkMrCF0
tasmanian indieA0IaTMFOd2u
tastyB4wHT5MqMHX
tatar folkBHUjxb5jaIP
tatar popAONbMjX87ON
tearoutyILXsQTicIU
tech funkzU0E8cDtFcP
tech housezSqKXlW3i48
tech metalzb4nlJHqWQi
tech tranceBjX4TAkK2S0
techengueBsgYcSnnqPh
technical black metalz1Qe77D9n2C
technical brutal death metalAzWPdKyHmcZ
technical death metalBwdWefW3lGn
technical deathcorey4XGUEbi1IK
technical melodic death metalxByRxipTbc8
technical thrashBbjUdlHeUlv
technical thrash metalyTJJYNOA1zo
technoywNNu64dlMm
techno basszYUeE6QFe0O
techno folkzBGvIYvNRTl
techno hardcoreCvpj73BF3Xi
techno kayoA3PBOxY0iMD
techno punkArgBkRCHsks
techno rockBY6BlicGFde
techno-rapAqv6QmGR7Oz
technoidBqEOouZQuus
technojazzzDxRqNt8umC
techstepzMlcqlBiHK3
tecktonikyHFGscsD3MV
tecnobandaxBaZ0VCPwmP
tecnobregaBAx7IZfVGic
teddy bearADycFvahM68
teen popCnHrdJeD3cl
teen rockBsliT0XY3Qp
tejanoCjODoNkimzi
tekkznsiP2iwbPe
teknozXnAT7fcJBp
tekstyleAp9TXRkOCF1
television soundtrackzyezMkWyxew
telugu classicsBAQDzILR6mx
telugu danceBtpHwV5RC8Q
telugu folkzQyqouzM9Gr
telugu hip hopCv37zvVrK9D
telugu indiey1PBXhhogZF
telugu oldiesxykMUDQK2O1
telugu popy86Lz44UOih
telugu remixBzKwu4BTIlZ
tembang sundaC0wV8nBM2Vc
tenderzQO6RuwL6v6
tenderpunkzzKyFi7vvAB
tenebrousAONnafzBNKU
tennessee hip hopyFozaH1KF1Z
tennessee metalAd9D5mXjWAi
terrorxnCbETqJCt3
terrorcorezArSS46WgpC
teutonic thrash metalAtT5fICtc3B
texas bluesAND8P5cbGaq
texas countryB5nssK6kj1n
texas death metalBcjHXIVtGtQ
texas hardcoreBZVhA8W6Bnh
texas latin rapBqX3GXgys0Q
texas metalzG3fZU8l1nj
texas pop punkzouoeT0UnEK
texas punkAXtbqkPE4bl
texas rapCcLadNoBTQD
texas rockxuoMla5zAQX
texas swingAHjChcTlUWb
thai bl osty9kterXRnaW
thai folkCc3HR2lPbmR
thai folk popz75wLxlwiTN
thai funkye1lRfdXPJ3
thai hip hopBWKJ4azpQ0p
thai indieB8JtNL9ywAn
thai indie popARj7nnmN56e
thai indie rockBFVgLVgBTjX
thai instrumentalyvOEWI93xT1
thai metalAPckjfyJZoZ
thai ostxxFyXbna9Ma
thai popBs3Tql44cKU
thai post-rockxdeWe49jtUq
thai rockzrUlgMDnNNQ
thai shoegazezaHMb0bY5R0
thai traditionalBLxKnJGNHW4
thai trapxRjMBLLEk6q
thallBt9RHgNnw2o
the black legionsyjrBKoYzJMM
theatricaly5ZuIBuwIVj
theme songsBYgbmHgSKOj
third streamATfhaSNlbpO
third wave emoC4eThNlPA88
thizzyAbp1VjOcuB
thrash metalxrtokNbLlKR
thrash revivalxQS2Tlt6MCp
thrash-groove metalynYxRxtXqSc
thrashcorexd7iHJBWi6w
thrilledyVBcTD5NMvE
throat singingA15E67eN7jw
throwback popzYgavLZbMxJ
throwback r&bBAeGsc3Gn21
thumrizaPOd3nkdqS
tibetan mantraBVzEiVIxYVp
tijuana indieCgrohzkME91
tikiAFw46MZlA7p
timbayXDKpblmVt5
time travelA7Keln59ICN
timor hip hopxIGGAWgwerX
tokusatsuz2Mv50M7wYq
tolkien metalydkNMdhWK1C
tollywoodxz6F037HjfB
tontipopxTdB40Fph5B
toronto indiey80nsynNp42
toronto rapzxN56futSiU
totalismzACxHnnFv8c
toughxiMpVYxlxXH
tough guy hardcorey2yx6M7kg7n
township musicyoCMAddQI4w
trad gothxGFTJTd1SLy
traditional bachataxJni122WcHt
traditional classicalywXhlTrLmNI
traditional countryBi5iIAs3mQe
traditional doomzlOxvL5NAOt
traditional english folkzQmm8v9fp2r
traditional folkzbLHWgK5Mls
traditional funkBvkvqZiS5Vn
traditional gospelx9Ewh4UJEUn
traditional heavy metalA8YPLtlj7O7
traditional metalxFm7iRgleWJ
traditional musicBxbNlVS5ce2
traditional popxEsq0qM2T2x
traditional rockC44tXLK1ftr
traditional salsaAThDF31q7fx
traditional scottish folkxXIe3BVkgiN
traditional skazA5ULcgjDM1
trallpunkxFm8FO5iQ4G
trancex5TDfWuyc7M
trance housex5B1stgHUDu
trance metaly6mG3jtX9J3
trancecorezCdWjKnsikF
tranquilzZFXJv84sKJ
transcendentalAdboecPuhby
trapBhdeEUSPiit
trap funkzPAh9YCyyDN
trap latinoyvGtAi20Ip0
trap metalyiniSaQAMLp
trap pesadoy8n6kz5uiAs
trap soulyXnvVX0ZXVJ
trapetonzNFTabbTQiT
traphallB3V58dWhCjG
trapstepyRFlZasnE1i
trash rapxwJIP68gRKU
trash rockxEhfVDlxX1a
travelB7UWZ8mIwUO
trecentoxIbksH0wy2F
tribal ambientyfZ74SjhmEb
tribal folky4Z2f7scNKi
tribal houseywfyev4dut6
tribal metalzv8awDunMUK
tribal technozWasLCf7S43
tribal tranceARq9fsI4HWC
trillwaveADnHn4EY8Zs
trinibady3xcA1qAFX1
trip hopzZj0ByTFfgT
trip popASn8rCsj8Kk
trip rockzEa88x8iLpX
trivalBQkLakonC0v
troll metalAhRbNKm7wmO
trop rockBVVCJ2X2jD1
tropical houseztteF7TaMyW
tropicáliaylvVibilXuB
trouverez9QjNgne4w9
trovaz5fyy6xr2Qw
truck-driving countryCnFw5g0e4BW
true blackydgExJ8JWmi
true death metalAPtMruF4I17
true hip hopAuQuJ58dFbU
true metalxGwX3R4tiaP
tsugaru shamisenC4f4cTQj2Aw
tulsa soundzG8iKuxdjhm
tuna universitariaCepp8XtDr03
tunantadaBR8iJNqlow2
tunisian alternativeBq0JRgQ5FNq
tunisian popAhwxjRhGFXa
turbo-folkyTpz985W4Me
turkish alternativeACU5VggGpn4
turkish alternative rocky1YTfoZEyNH
turkish art musiczg9prdxHhr4
turkish black metalACh140iEb3Q
turkish classicalxmjM4BgQBIc
turkish death metalxf7WkLWcEJ0
turkish deep houseC9WkSanpsEj
turkish drillCooi7ysNWd8
turkish edmxXxv2r63gdk
turkish electronicyDvkZykqIRj
turkish folkAFRiCZQjU3x
turkish heavy metalyfIQY1B5Jua
turkish hip hopBxaiJOKEoqi
turkish housexQ3QC7uqdEu
turkish jazzAQgCvjc1WGE
turkish metalBz2Kdt9is2N
turkish popzA30LXcpwoc
turkish post-punkBW1Va5Y8p4L
turkish psychAlRFRFZDosh
turkish punkxmoCVsVLsii
turkish reggaeyBJTQ288fdU
turkish rockBMR5oAUx2vd
turkish soundtrackymk2uk8cp72
turkish trapxwsdZJ8KkDf
turreozSBimkelavk
tuvan folkz4ataWFiW5o
tuvan-mongol throat singingyeuwKMgkRQb
tv series soundtrackzN5SiZE7YTs
twee popyi4d3QnmoCW
twilightxnEGtbsOObe
twin cities indiexJuJitFboSu
twinklecoreyM9VTf0Z7hw
twinklyzvUOGgOFTV9
two tonexnPL0epIM9t
tân cổxA5bXTNhNJ9
típicoxb7Nur8pDJq
ugandan popBMFtb6G0rtW
uk alternativeAxVPNeAytv6
uk alternative hip hopy15zcR2Wvcx
uk alternative popziyu7KyYW9B
uk americanayHCJ1OnjFu3
uk bassyYlCLTgUjuP
uk christian rapx4bASXI6LSk
uk contemporary r&bAz3VekQUrzx
uk danceAThPNS4T014
uk dnbCjJna9iY8K7
uk doom metalA6p5U5SkbDM
uk drillyBxbW36UNl7
uk dubyAJ293qxtyX
uk funkyADM21gNZYRq
uk garageAK1JZUs72IV
uk grimeAccEkI4SSVi
uk hardcorexl3jYV2CbQ9
uk hip hopzmXVbp2MmNe
uk houseAjsYa0rQfov
uk melodic rapC6FIcbUlP4D
uk metalcoreB04rRvLLKY0
uk pop punkAy1429dPISx
uk post-hardcoreCbKoUMbhG24
uk post-punky4QK4ypGo75
uk post-punk revivalxyhKxmCDewc
uk psychCkihg1YIWGo
uk punkzaBYy7piavl
uk reggaeycD2z3GFhYg
uk skaCgiUNjiVfCC
uk thrashzFMToUMA8IN
ukg revivalxLUtRs5jhEr
ultra heavy beatyZGIdXAckaE
uncannyxplF0RZRB7O
underground black metalA7rMPaUpoKD
underground boom bapy45WwsRTavt
underground hip hopBlhkFqR3Upw
underground houseAtBWe4c8ATQ
underground metalxfkwMs4abUP
underground popxetTKvjmP51
underground pop punkCo2NWduAYYB
underground punkxWQA23WOpgP
underground rockAJv2eKmsCwb
underground technoAB6DNuEdetk
unenthusedxaHAFN9TpVv
uninhibitedCks88mFdaV2
unrequited loveyAcZf5dL9Iq
unsettledChnuSCX7iSH
unwindingxD4jP6IaNCm
upbeatx6dXZqqonEr
upbeat classicalyqxXrY2N22n
upbeat countryAB9Cfdwtz28
upbeat jazzA9nGjUakDoJ
upliftingxY5nUYAaihP
uplifting trancexW3W2CJFa8N
upsetCkFiXSvdsav
uptown vibeszh6mbRioKW0
urban contemporaryy7AhzdpV2Mh
urban kizynStlPhu1oI
urbano latinozOOOws1iLKu
urdu hip hopAhNyspgfLxu
uruguayan indiextjQ1qYk6nC
uruguayan rockxJ0jDd202CC
usbmBgmHD6xwJTZ
v-popAIbOeg0ohgz
valencian indieAk2TgVa4yJ5
vampyjK8o65yPYD
vampire rockBosH751CIQ3
vampiricBs3RSNcAq8S
vampiric black metalA7zx9t86jch
van lifexv3qoRWpKCG
vancouver indieBzf0e5dMGr4
vancouver metaly79qH2GlCfI
vancouver punkAU6HBuXXq17
vaneirazNw8S6qlb74
vanuatu musicztv0zvpMvk8
vapor soulAdH1Mv3KOXv
vapor twitchxRi6ZKQyRu6
vaporgothxqKBJaPeemz
vapornoiseyzQDWMf6PiX
vaportrapAQbKTGrzVDC
vaporwaveyIiVKDADSKx
various jazzAcp6CqTfK0z
various punkyQFgTYBNYrB
variété françaisezSouoiJD9Ku
vaudevilleyubJqYhfQqc
vegan straight edgeAtcuHgKG2KO
velvetyzb3Mi7NSXbZ
venezuelan folkBjgoRXvEYEI
venezuelan hip hopBwvip3rSUMq
venezuelan indieB2NT0NY4cyd
venezuelan metalxuHh16jfeaz
venezuelan popyFSE1GyWbCZ
venezuelan rockzcChhh1nj9j
venezuelan trapBn0ZERYQXos
ventcoreAnKqpPrzWvD
ventingChhyvDDibmH
veracruz indieybaV4IByzOi
verismozCzbg3oijVj
vibingxqFKF0IAp4C
victorianAf3cStYsOjI
victorian gothzhFuJ4diLx9
video game arrangementsyYt805XoudF
video game metalAAvnxclWk2E
video game musicCwoGCwTn7xs
video game rockB0Iz98WwU0X
vienna indieA5RWeEJKxlO
vietnam indiezGlYSgrSIpd
vietnamese boleroxbLjPAIUZR9
vietnamese electronicy4kMC5oSggM
vietnamese hip hopBndEHvl1iJv
vietnamese rockAGjgpoBDoNB
vietnamese traditionalBCbRZlPmBD2
vikingBrnXVOUiQNq
viking black metalyOY8Pg8DwZN
viking death metalAxyrLNuZTEH
viking folkyEfexPzdnz7
viking folk metalBJJsvCl9jrY
viking metalBxq6cu444ZX
villainyuD1G97nXSs
vinahousezU2KxPqoxbQ
vincy socaxlAUeVNWdD2
vintageB7hvvbXousd
vintage countryBiImVUNvn3q
vintage french electronicBCHPZBHr4c1
vintage gospelAb3ZxRJg5SY
vintage hollywoodzxP4A6a20Ct
vintage italian soundtrackBOGLpbCKaZc
vintage jazzzlhXFIfEK7H
vintage reggaeAta322WeCKx
vintage rockBowHah7bCto
vintage westernzg8t1XcN1Bc
violin metalA5DNlRVfAKO
violin rockzJRGVv1xEoG
viral popzzlcAicWv5K
viral rapBZrJPCp4gCu
viral trapxgA0K7adL5y
virginia indiez1uuRcGeYsJ
virginia metalxXXVympohWS
viscous jazzzIKjy82Httl
vispopCvAXWN1UOAX
visual keiBdVwETLMj6M
vlogxqDuWP6r8wG
vocal dnbB1IlX3i60Mt
vocal houseyuV6E3adtaZ
vocal jazzzc0S3jobQen
vocal rockAaQX1QeOLWI
vocal synth metalyeqqYn7q89C
vocal synth rockzX9F6ngqEmQ
vocal technozgy2MHnOFfp
vocal trancexThx141X2Xd
vocaloidxzNJ0XltNMn
voicemailAWlu51S7dQV
voidcoreB0giPnn8F5n
volatilezaQS3MAqjuj
volksmusikB2RIzyi1PD1
volkspopzu3oTYptbT8
volkstümliche musikxjnNM7abmn5
vulnerablexbP9FI9JSOg
wanderlustBqnGaiZVaet
war metalyWTLy4iBQrC
warlockyP3jrrRANGB
warmADjWYOYjUaE
warm fuzzy feelingxVQwSepJan9
washington indieCnhYNW4Lvx6
waveATpPhQH6hB2
wave rockAt9JE7a19vy
webcorezycFfIwTyMK
weightlessxJ7fztQUW5b
weird metalyNG7ksIbbd8
weirdcoreBOJ1Pv6zQd4
welsh folkx3Ekcf1hc6I
welsh hip hopyNzrjjcBWCe
welsh indiexqGMwRe9IhO
welsh metalBi1HSBlaWc5
welsh rockB6aiNSSWVHh
west african jazzAMn7QyTuGxk
west coast bluesA80PgnZJOQK
west coast gangsta rapzFpCpimeq6d
west coast hip hopxBnoCBRDT66
west coast jazzBiJwLDiM7hB
west coast punkyADeKNKMk6O
west coast r&bxHX6QGy7GOX
west coast reggaeBbNXHs1d1Bb
west coast rockAEYHoYdz1wi
west coast trapBYstC0jN1aO
western americanayM3Q8dkGexw
western bluesAdXiaCAgAN4
western classicalAXZvb1KgIHk
western gothicBW1xdvy1ZF3
western mass indieCukO7BQA5KQ
western metalBT0vMOOSyc0
western swingBbk75HD4y1y
whale songAzNiDqvFGuu
whalecorexxsTCmfO0gD
whimsicalBlx8zbKkDVr
whimsigothzU0YAaZISoU
wildzTrhBJ2I87v
wild & freeCrKwwp9Sl0w
wild westADhbPZh60e4
winnipeg hip hopyz2tMYQFW9w
winterC3zI6BT0Xj4
winter classicalBhptEIgD4Jy
winter synthzWXWVnrohOv
wisconsin metalzOqiFpfqZug
wistfulBJMtKb62SGz
witch housezxSqrTO6qFv
witchcorezuXRxEuYwQO
witchyCgy6O4EADwv
wizardcoreyTNUIbQSsWr
wonkyzGxjnpOrNQM
worldBxdFLQCYhX8
world ambientBewRtJIR6EY
world beatCrbdywltICm
world folkxciqxJwW7VL
world fusionACzG2hyGD19
world jazzzGvJMU8s2tJ
world popAQcW8hzX7jU
world reggaeCjkZ02jbGCV
worshipyZ2qsmUATMS
worship rockAa9CmIuVOOT
wrockyNHeFQNlLku
xamAtDARjPRBeI
xinyaoA1fkpB8ZXhq
xoteAx9RHRB1dqb
xtra rawBsLEeYBBnT2
yacht rockztJXyhT2XaH
yaman kalyanxXdYuepJWEJ
yami kawaiiAbdLnVuZnN0
yearningxRsoAQjmyDC
yeetedzNtvtFHIt8k
yiddish folkzeeSGb85K04
yodelingzXhdj5TtRy0
yoruba worshipAj0QBp6gqgY
youth crewzAUHzHjO5Fj
yu-mexAsVnoj4w10p
yugoslav new waveAxWnmyEnOM4
yuletidezwQnrGIDJbJ
yé-yéBkxBve7bcLU
zambaxOLBfHxzBdW
zambian hip hopyAyFvatweIc
zambian popx9LI7PGTMVx
zamrockAZAN3G15UaQ
zapinB21xmVcfwDN
zarzuelaxx2k3b3t0z8
zazouxHQO47am2qM
zeibekikoxi2Y8iyQuNe
zemer ivriyHbKccVm8xM
zenBG4G80nl2ke
zenonesqueBh0PFY1KUQR
zeuhlAQJ00R7AFJl
zhongguo fengzHQwyTbiWnO
zikirCkbJnpowaXr
zim hip hopycrdLKaVab0
zimbabwe urban groovesAYViJzLsFt9
zimdancehallCgPLGCI5we4
zouglouACtXVKi1sbb
zoukAGNum1RnrI5
zouk-lovexsNfbo9fm5k
zurich indieBIYlYDJJd56
zxcAUy5NykfM0P
zydecozXOKPtU3pSb
čalgijaxy2WQqn06S5`;

	const FALLBACK_TAGS = [
		["80s pop", "37i9dQZF1F4AnpvdQKCKec"],
		["r&b", "37i9dQZF1F4BNbTKnaFBL0"],
		["phonk", "37i9dQZF1F4AjeVOIoyBaD"],
		["funk", "37i9dQZF1F4CvTkCN2jbhY"],
		["70s disco", "37i9dQZF1F4yO64jnYKyH0"],
		["soul", "37i9dQZF1F4AGn4AzSSRWN"],
	].map(([title, id]) => ({ title, uri: GENRE_URI + id }));

	const ICON = {
		feed: '<path d="M4.5 1.5h7A1.5 1.5 0 0 1 13 3v7.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 10.500V3a1.5 1.5 0 0 1 1.5-1.5zm0 1.5v7.5h7V3zM5 13.5h6V15H5z"/><path d="M7 4.7v4l3.2-2z"/>',
		back: '<path d="M11 4.5 3.5 12l7.5 7.500M3.5 12H21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
		sound:
			'<path d="M13.5 3.6v16.800L4.7 15.3a3.8 3.8 0 0 1 0-6.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 8.5a4 4 0 0 1 0 7M16.5 4.7a7.7 7.7 0 0 1 0 14.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
		muted:
			'<path d="M13.5 3.6v16.800L4.7 15.3a3.8 3.8 0 0 1 0-6.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m17 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
		share:
			'<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="2.6"/><circle cx="5.5" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m7.9 10.7 7.8-4.400M7.9 13.3l7.8 4.4"/></g>',
		more: '<circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/>',
		explore:
			'<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16.6 7.4-2.7 6.5-6.5 2.7 2.7-6.5z"/>',
		add: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 7.5v9M7.5 12h9"/></g>',
		added:
			'<circle cx="12" cy="12" r="11"/><path d="m7.3 12.3 3.2 3.2 6.2-6.5" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
		search: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7"/><path d="m15.8 15.8 5.2 5.2"/></g>',
		history:
			'<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5M12 7.5V12l3.2 2"/></g>',
		repeat:
			'<path d="M17 2.5 20.5 6 17 9.5M3.5 11.5V9a3 3 0 0 1 3-3h14M7 21.5 3.5 18 7 14.5M20.5 12.5V15a3 3 0 0 1-3 3h-14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
		play: '<path d="M7 4.2v15.6a.8.8 0 0 0 1.200.7l13-7.8a.8.8 0 0 0 0-1.4l-13-7.8a.8.8 0 0 0-1.200.7z"/>',
		up: '<path d="m5 15 7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
		down: '<path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
		left: '<path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
		right: '<path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
	};
	const svg = (name, size = 24, box = 24) =>
		`<svg viewBox="0 0 ${box} ${box}" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${ICON[name]}</svg>`;

	// The "Explore" tiles look the same inside the feed and in the Now Playing view.
	const TILE_CSS = `
.sf-explorer h2{margin:0;font-size:16px;line-height:1.3;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;container-type:inline-size}
.sf-explorer .sf-tiles button.sf-tile{appearance:none;position:relative;display:block;width:100%;aspect-ratio:9/16;margin:0;padding:0;border:0;border-radius:8px;overflow:hidden;background:#3d3d3d;color:#fff;font:inherit;text-align:left;white-space:normal;cursor:pointer}
.sf-explorer .sf-tiles button.sf-tile:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.sf-tile img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .2s ease,transform .2s ease}
.sf-tile img.sf-ready{opacity:1}
.sf-tile:hover img{transform:scale(1.04)}
.sf-tile::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 25%,rgba(0,0,0,.6) 60%,rgba(0,0,0,.85) 100%)}
.sf-tile span{position:absolute;z-index:1;left:7%;right:3%;bottom:6%;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;font-size:clamp(10.5px,4.7cqw,16px);line-height:1.25;font-weight:700;overflow-wrap:break-word;text-shadow:0 1px 3px rgba(0,0,0,.5)}
.sf-genres{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sf-genres:empty{display:none}
.sf-explorer .sf-genres button.sf-genre{appearance:none;width:auto;max-width:100%;margin:0;padding:6px 12px;border:0;border-radius:99px;background:color-mix(in srgb,currentColor 12%,transparent);color:inherit;font:inherit;font-size:13px;line-height:1.35;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
.sf-explorer .sf-genres button.sf-genre:hover{background:color-mix(in srgb,currentColor 22%,transparent)}
.sf-explorer .sf-genres button.sf-genre:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sf-tile img{transition:none}.sf-tile:hover img{transform:none}}
`;
	const CARD_CSS = `${TILE_CSS}
.sf-nowcard{flex:none;box-sizing:border-box;width:100%;margin-top:16px;padding:16px;border-radius:8px;background:var(--background-elevated-base,#1f1f1f);color:var(--text-base,#fff)}
.sf-nowcard[hidden]{display:none}
`;

	const CSS = `
.sf-root{position:fixed;z-index:90;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#0b0b0b;color:#fff;opacity:0;transition:opacity .18s ease;outline:none;user-select:none;-webkit-app-region:no-drag;border-radius:8px}
.sf-root.sf-open{opacity:1}
.sf-root *{box-sizing:border-box}
.sf-root button{appearance:none;background:none;border:0;padding:0;margin:0;color:inherit;font:inherit;cursor:pointer}
.sf-root button:focus-visible{outline:2px solid #fff;outline-offset:3px}
.sf-root button[disabled]{opacity:.25;cursor:default}
.sf-backdrop{position:absolute;inset:0;transition:background-color .5s ease;opacity:.32}
.sf-stage{position:relative;width:var(--sf-w);height:100%;overflow:clip;touch-action:none;cursor:grab;font-size:calc(var(--sf-u)*1px)}
.sf-stage.sf-dragging{cursor:grabbing}
.sf-strip,.sf-column{position:absolute;inset:0;will-change:transform}
.sf-column{width:100%}
.sf-slide{position:absolute;left:0;width:100%;height:var(--sf-h);overflow:hidden;border-radius:calc(var(--sf-u)*26px);background:#282828;contain:strict}
.sf-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
video.sf-media{opacity:0;transition:opacity .25s ease}
video.sf-media.sf-ready{opacity:1}
.sf-shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,.5) 0,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 52%,rgba(0,0,0,.72) 100%)}
.sf-art{position:absolute;left:18.75%;width:62.5%;top:24%;aspect-ratio:1;border-radius:calc(var(--sf-u)*9px);object-fit:cover;pointer-events:none;box-shadow:0 6px 30px rgba(0,0,0,.18)}
.sf-bars{position:absolute;top:24%;height:calc(var(--sf-w)*.625);width:18.75%;display:flex;align-items:center;justify-content:space-evenly;pointer-events:none}
.sf-bars.sf-l{left:0}.sf-bars.sf-r{right:0}
.sf-bars i{display:block;width:calc(var(--sf-u)*5px);height:calc(var(--sf-u)*64px);border-radius:99px;background:#fff;clip-path:inset(42% 0 round 99px)}
.sf-info{position:absolute;left:0;right:0;bottom:0;padding:0 calc(var(--sf-u)*8px) calc(var(--sf-u)*5px)}
.sf-row{display:flex;align-items:center;padding:0 calc(var(--sf-u)*9px);min-width:0}
.sf-avatars{display:flex;flex:none;border-radius:99px}
.sf-avatars img,.sf-avatars span{width:calc(var(--sf-u)*33px);height:calc(var(--sf-u)*33px);border-radius:50%;object-fit:cover;background:rgba(255,255,255,.15)}
.sf-avatars>*+*{margin-left:calc(var(--sf-u)*-5px)}
.sf-artist{min-width:0;text-align:left;margin:0 calc(var(--sf-u)*9px)!important}
.sf-artist b{display:block;font-size:calc(var(--sf-u)*16px);line-height:1.25;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-artist small{display:block;font-size:calc(var(--sf-u)*11.5px);line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf-artist small:empty{display:none}
.sf-root .sf-follow{flex:none;height:calc(var(--sf-u)*27px);padding:0 calc(var(--sf-u)*9px);border:1px solid rgba(255,255,255,.65);border-radius:99px;font-size:calc(var(--sf-u)*13px);font-weight:700;white-space:nowrap}
.sf-root .sf-follow:hover{border-color:#fff}
.sf-root .sf-round{flex:none;margin-left:auto;width:calc(var(--sf-u)*36px);height:calc(var(--sf-u)*36px);display:grid;place-items:center;border-radius:50%}
.sf-root .sf-round+.sf-round{margin-left:0}
.sf-round svg{width:calc(var(--sf-u)*24px);height:calc(var(--sf-u)*24px)}
.sf-root .sf-round:hover{background:rgba(255,255,255,.14)}
.sf-tags{margin-top:calc(var(--sf-u)*6px)}
.sf-taglist{display:flex;flex-wrap:wrap;height:calc(var(--sf-u)*27px);min-width:0;overflow:hidden;gap:0 calc(var(--sf-u)*18px);padding-left:calc(var(--sf-u)*4px)}
.sf-root .sf-tag{font-size:calc(var(--sf-u)*13.5px);font-weight:700;white-space:nowrap;line-height:2;flex:0 1 auto;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.sf-root .sf-tag:hover{text-decoration:underline}
.sf-card{display:flex;align-items:center;margin-top:calc(var(--sf-u)*8px);padding:calc(var(--sf-u)*8px);padding-right:calc(var(--sf-u)*12px);min-height:calc(var(--sf-u)*76px);border-radius:calc(var(--sf-u)*16px);background:rgba(255,255,255,.14)}
.sf-root .sf-track{display:flex;align-items:center;flex:1;min-width:0;text-align:left}
.sf-track img{flex:none;width:calc(var(--sf-u)*58px);height:calc(var(--sf-u)*58px);border-radius:calc(var(--sf-u)*8px);object-fit:cover}
.sf-track>span{min-width:0;margin:0 calc(var(--sf-u)*9px)}
.sf-track b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:calc(var(--sf-u)*15.5px);line-height:1.3;font-weight:700;overflow-wrap:anywhere}
.sf-track small{display:block;margin-top:2px;font-size:calc(var(--sf-u)*12.5px);line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf-track em{font-style:normal;font-size:.75em;font-weight:700;padding:0 .4em;border-radius:2px;background:rgba(255,255,255,.65);color:#111;margin-right:.5em}
.sf-root .sf-save svg{width:calc(var(--sf-u)*30px);height:calc(var(--sf-u)*30px)}
.sf-save.sf-on{color:#1ed760}
.sf-foot{display:flex;align-items:center;gap:calc(var(--sf-u)*8px);margin:calc(var(--sf-u)*4px) calc(var(--sf-u)*9px) 0 calc(var(--sf-u)*22px)}
.sf-root .sf-repeat{width:calc(var(--sf-u)*28px);height:calc(var(--sf-u)*28px);margin:0;opacity:.75}
.sf-repeat svg{width:calc(var(--sf-u)*18px);height:calc(var(--sf-u)*18px)}
.sf-root .sf-repeat:hover{opacity:1}
.sf-root .sf-repeat[aria-pressed=true]{color:#1ed760;opacity:1}
.sf-progress{flex:1;height:3px;border-radius:9px;background:rgba(255,255,255,.35);overflow:hidden}
.sf-progress i{display:block;height:100%;background:#fff;border-radius:9px;transform:translateX(-100%)}
.sf-paused{position:absolute;left:50%;top:44%;width:calc(var(--sf-u)*72px);height:calc(var(--sf-u)*72px);margin:calc(var(--sf-u)*-36px);display:grid;place-items:center;border-radius:50%;background:rgba(0,0,0,.55);opacity:0;transform:scale(.8);transition:.15s ease;pointer-events:none}
.sf-paused svg{width:50%;height:50%}
.sf-slide.sf-active.sf-is-paused .sf-paused{opacity:1;transform:none}
.sf-head{position:absolute;left:0;right:0;top:0;padding:calc(var(--sf-u)*12px) calc(var(--sf-u)*16px);display:grid;grid-template-columns:calc(var(--sf-u)*72px) 1fr calc(var(--sf-u)*72px);align-items:center;pointer-events:none;z-index:2}
.sf-head button{pointer-events:auto}
.sf-head>span{display:flex}
.sf-root .sf-head .sf-round{margin:0}
.sf-titlebox{text-align:center;min-width:0}
.sf-dots{display:flex;justify-content:center;align-items:center;gap:calc(var(--sf-u)*6px);height:calc(var(--sf-u)*8px)}
.sf-dots i{width:calc(var(--sf-u)*6px);height:calc(var(--sf-u)*6px);border-radius:9px;background:rgba(255,255,255,.35);transition:.25s ease}
.sf-dots i.sf-on{width:calc(var(--sf-u)*25px);background:#fff}
.sf-dots i.sf-tiny{transform:scale(.65)}
.sf-title{font-size:calc(var(--sf-u)*17px);line-height:1.4;font-weight:700;margin-top:calc(var(--sf-u)*8px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 0 8px rgba(0,0,0,.25)}
.sf-state{position:absolute;inset:0 0 auto;height:var(--sf-h);border-radius:calc(var(--sf-u)*26px);background:#1f1f1f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:32px;font-size:15px}
.sf-state p{margin:0;font-weight:700;font-size:17px}
.sf-state small{font-size:13px;color:#b3b3b3}
.sf-root .sf-pill{background:#fff;color:#000;font-weight:700;border-radius:99px;padding:10px 22px;font-size:14px}
.sf-spin{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.2);border-top-color:#fff;animation:sf-spin .8s linear infinite}
@keyframes sf-spin{to{transform:rotate(1turn)}}
.sf-nav{position:absolute;z-index:2;display:flex;gap:10px}
.sf-nav.sf-v{flex-direction:column;left:calc(50% + var(--sf-w)/2 + 18px);top:50%;transform:translateY(-50%)}
.sf-nav.sf-hl{right:calc(50% + var(--sf-w)/2 + 18px);top:50%;transform:translateY(-50%)}
.sf-nav.sf-hr{left:calc(50% + var(--sf-w)/2 + 76px);top:50%;transform:translateY(-50%)}
.sf-root .sf-nav button{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.1)}
.sf-root .sf-nav button:not([disabled]):hover{background:rgba(255,255,255,.2)}
.sf-narrow .sf-nav{display:none}
.sf-menu{position:absolute;z-index:4;right:calc(var(--sf-u)*14px);bottom:calc(var(--sf-u)*158px);width:min(250px,calc(100% - 28px));max-height:60%;overflow-y:auto;padding:4px;border-radius:6px;background:#282828;box-shadow:0 12px 32px rgba(0,0,0,.6);font-size:14px;cursor:default}
.sf-root .sf-menu button{display:block;width:100%;text-align:left;padding:10px 12px;border-radius:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf-root .sf-menu button:hover,.sf-root .sf-menu button:focus-visible{background:rgba(255,255,255,.12);outline:none}
.sf-root .sf-menu button.sf-switch{display:flex;align-items:center;justify-content:space-between;gap:12px}
.sf-line{height:1px;margin:4px 0;background:rgba(255,255,255,.12)}
.sf-switch i{flex:none;position:relative;width:32px;height:18px;border-radius:99px;background:#7c7c7c;transition:background-color .15s ease}
.sf-switch i::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .15s ease}
.sf-switch[aria-checked=true] i{background:#1ed760}
.sf-switch[aria-checked=true] i::after{transform:translateX(14px)}
.sf-menu.sf-explorer{left:calc(var(--sf-u)*14px);width:auto;max-height:calc(100% - var(--sf-u)*230px);padding:14px;border-radius:12px}
.sf-menu p{margin:0;padding:10px 12px;color:#b3b3b3}
.sf-menu.sf-panel{left:calc(var(--sf-u)*10px);right:calc(var(--sf-u)*10px);top:calc(var(--sf-u)*62px);bottom:auto;max-height:calc(var(--sf-h) - var(--sf-u)*72px);width:auto;display:flex;flex-direction:column;overflow:hidden;padding:14px 8px 8px;border-radius:14px}
.sf-top{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 8px 10px}
.sf-top h2{margin:0;font-size:18px;line-height:1.4;font-weight:700}
.sf-root .sf-top button{width:auto;flex:none;padding:5px 12px;border-radius:99px;font-size:13px;font-weight:700;color:#b3b3b3}
.sf-root .sf-top button:hover{color:#fff}
.sf-search{flex:none;position:relative;margin:0 8px 8px}
.sf-search svg{position:absolute;left:12px;top:50%;width:18px;height:18px;transform:translateY(-50%);color:#b3b3b3;pointer-events:none}
.sf-root .sf-search input{appearance:none;width:100%;height:42px;padding:0 14px 0 40px;border:0;border-radius:8px;background:#3d3d3d;color:#fff;font:inherit;font-size:15px;outline:none;user-select:text;cursor:text}
.sf-root .sf-search input:focus{box-shadow:0 0 0 2px #fff}
.sf-search input::placeholder{color:#b3b3b3}
.sf-panel:has(.sf-search){height:calc(var(--sf-h) - var(--sf-u)*72px)}
.sf-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.sf-list p{font-size:13px;font-weight:700;padding:12px 12px 6px}
.sf-root .sf-menu .sf-list button{font-size:15px;font-weight:500;border-radius:6px}
.sf-root .sf-menu .sf-list button.sf-past{display:flex;align-items:center;gap:12px;padding:7px 8px}
.sf-past img,.sf-past>i{flex:none;width:44px;height:44px;border-radius:5px;object-fit:cover;background:#3d3d3d}
.sf-past span{min-width:0}
.sf-past b,.sf-past small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-past b{font-size:14.5px;font-weight:700}
.sf-past small{margin-top:2px;font-size:12.5px;color:#b3b3b3}
.sf-toast{position:absolute;z-index:5;left:50%;bottom:24px;max-width:calc(100% - 32px);transform:translate(-50%,12px);padding:12px 20px;border-radius:8px;background:#fff;color:#000;font-size:14px;font-weight:500;box-shadow:0 4px 16px rgba(0,0,0,.4);opacity:0;transition:.18s ease;pointer-events:none;text-align:center}
.sf-toast.sf-on{opacity:1;transform:translate(-50%,0)}
.sf-toast.sf-error{background:#e91429;color:#fff}
@media (prefers-reduced-motion:reduce){.sf-root,.sf-root *{transition-duration:.01ms!important}}
${TILE_CSS}`;

	const P = Spicetify.Platform;

	// Keeps one missing part of Spotify from taking the whole feed with it.
	function attempt(what, action) {
		try {
			return action();
		} catch (error) {
			console.warn(`[Discover Feed] ${what}:`, error);
			return null;
		}
	}
	const onNavigate = (handler) => attempt("navigation", () => P.History.listen(handler)) ?? (() => {});

	let view = null;
	let resuming = 0; // the music was told to go on, but Spotify may not report it as playing yet
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
	const h = (tag, className, props) => Object.assign(document.createElement(tag), className && { className }, props);
	// Spotify draws its own notifications underneath the feed, so an open feed shows them itself.
	const notify = (text, isError) => (view ? view.toast(text, isError) : Spicetify.showNotification?.(text, !!isError));
	const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
	const idOf = (uri) => uri.split("?")[0].split(":").pop();

	/* ---------- data ---------- */

	const foundHashes = new Map();

	function definition(name) {
		const known = Spicetify.GraphQL?.Definitions?.[name] ?? { name, operation: "query", sha256Hash: QUERY_HASHES[name], value: null };
		return foundHashes.has(name) ? { ...known, sha256Hash: foundHashes.get(name) } : known;
	}

	// Without a connection Spotify leaves a request hanging, so each one gets a time limit.
	function timed(name, request, time = 12000) {
		let timer;
		const limit = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error(`${name} took too long`)), time);
		});
		return Promise.race([request, limit]).finally(() => clearTimeout(timer));
	}

	// Spotify's own files name the queries this version uses. They are only read when the server
	// no longer knows the one above.
	const searched = new Set(); // a search that ran out of time goes on after these
	const failed = new Map(); // and takes these last, the ones that failed most at the very end
	async function findHashes() {
		const missing = new Map(
			Object.keys(QUERY_HASHES).map((name) => [name, new RegExp(`"${name}","query","([0-9a-f]{64})"`)])
		);
		const main = [...document.scripts].map((script) => script.src).filter((src) => src.startsWith(`${location.origin}/`));
		const files = new Set([...main, "/xpui.js"]);
		const listed = files.size;
		const stopAt = performance.now() + 45000;
		// The main file has one long list with the names of all the others, which are added while this goes on.
		for (const file of files) {
			if (searched.has(file)) continue;
			if (performance.now() > stopAt) return;
			const text = await fetch(file, { signal: AbortSignal.timeout(8000) })
				.then((response) => (response.ok ? response.text() : ""))
				.catch(() => "");
			for (const [name, pattern] of missing) {
				const hash = pattern.exec(text)?.[1];
				if (!hash) continue;
				foundHashes.set(name, hash);
				missing.delete(name);
			}
			if (!missing.size) return;
			if (files.size > listed) {
				if (text) searched.add(file);
				else failed.set(file, (failed.get(file) ?? 0) + 1);
				continue;
			}
			const lists = text.match(/(?:\d+:"[\w-]+",){20,}/g) ?? [];
			const names = lists.flatMap((list) => [...list.matchAll(/:"([\w-]+)"/g)].map(([, found]) => found));
			const likely = (found) => /watch-?feed/i.test(found);
			const fails = (found) => failed.get(`/${found}.js`) ?? 0;
			names.sort((x, y) => fails(x) - fails(y) || likely(y) - likely(x));
			for (const found of names.slice(0, 600)) files.add(`/${found}.js`);
		}
	}

	let hashSearch = null;

	async function query(name, variables) {
		let used;
		const send = () => {
			used = definition(name);
			return timed(name, asker()(used, variables));
		};
		const outdated = (problem) => /persisted|fallback/i.test(`${problem?.name} ${problem?.message}`);
		let response = await send().catch((error) => {
			if (!outdated(error)) throw error;
			return { errors: [error] };
		});
		if (!response?.data && response?.errors?.some(outdated)) {
			// Cut short, it may be tried again later.
			hashSearch ??= findHashes().finally(() => setTimeout(() => (hashSearch = null), 300000));
			await hashSearch;
			if (foundHashes.has(name) && foundHashes.get(name) !== used.sha256Hash) response = await send();
		}
		if (!response?.data) throw new Error(response?.errors?.[0]?.message ?? `${name} returned nothing`);
		return response.data;
	}

	let countryPromise;
	function userCountry() {
		countryPromise ??= (async () => {
			// Each place can fail by itself.
			const places = [
				async () => {
					const user = await P.UserAPI?.getUser?.();
					return user?.country || user?.market;
				},
				async () => (await P.ProductStateAPI?.getValues?.())?.country,
				async () => P.initialProductState?.country,
			];
			for (const look of places) {
				const country = await timed("country", look()).catch(() => null);
				if (/^[A-Z]{2}$/.test(country ?? "")) return country;
			}
			return "US";
		})();
		return countryPromise;
	}

	function shuffle(list) {
		for (let i = list.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	}

	// Songs already shown in a feed, oldest first. Spotify sends much the same list each time, so
	// these are set aside until a feed has nothing new left.
	const heard = (() => {
		let ids;
		try {
			ids = new Set(JSON.parse(Spicetify.LocalStorage.get(STORE_HEARD) ?? "[]").filter((id) => typeof id === "string"));
		} catch {
			ids = new Set();
		}
		return {
			has: (item) => ids.has(idOf(item.uri)),
			add(item) {
				const id = idOf(item.uri);
				ids.delete(id);
				ids.add(id);
				if (ids.size > HEARD_KEEP) ids.delete(ids.values().next().value);
				try {
					Spicetify.LocalStorage.set(STORE_HEARD, JSON.stringify([...ids]));
				} catch (error) {
					console.warn("[Discover Feed] can't remember this song:", error.message);
				}
			},
			oldestFirst(items) {
				const order = new Map([...ids].map((id, i) => [id, i]));
				const rank = (item) => order.get(idOf(item.uri)) ?? -1;
				return items.sort((a, b) => rank(a) - rank(b));
			},
		};
	})();

	// The last cards that were on screen, newest first, with all it takes to show them again.
	const history = (() => {
		const usable = (item) =>
			typeof item?.uri === "string" &&
			typeof item.name === "string" &&
			/^https:/.test(item.preview) &&
			Array.isArray(item.artists) &&
			item.artists.every((artist) => typeof artist?.uri === "string" && typeof artist.name === "string") &&
			Array.isArray(item.tags) &&
			item.tags.every((tag) => typeof tag?.uri === "string" && typeof tag.title === "string");
		let items;
		try {
			items = JSON.parse(Spicetify.LocalStorage.get(STORE_HISTORY) ?? "[]").filter(usable).slice(0, HISTORY_KEEP);
		} catch {
			items = [];
		}
		const save = () => {
			try {
				Spicetify.LocalStorage.set(STORE_HISTORY, JSON.stringify(items));
			} catch (error) {
				console.warn("[Discover Feed] can't save the history:", error.message);
			}
		};
		return {
			get items() {
				return items;
			},
			add(item) {
				if (items[0]?.uri === item.uri) return;
				items = [item, ...items.filter((old) => old.uri !== item.uri)].slice(0, HISTORY_KEEP);
				save();
			},
			clear() {
				items = [];
				save();
			},
		};
	})();

	// "r&b", "R and B" and "rnb" all count as the same.
	const simplify = (text) =>
		text
			.normalize("NFD")
			.replace(/\p{M}/gu, "")
			.toLowerCase()
			.replace(/&/g, " and ")
			.replace(/\band\b/g, "n")
			.replace(/[^\p{L}\p{N}]+/gu, " ")
			.trim();

	// How many letters are wrong, missing, extra or swapped.
	function typos(a, b) {
		const rows = [[...Array(b.length + 1).keys()]];
		for (let i = 1; i <= a.length; i++) {
			rows[i] = [i];
			for (let j = 1; j <= b.length; j++) {
				const same = a[i - 1] === b[j - 1];
				rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + !same);
				if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
					rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
			}
		}
		return rows[a.length][b.length];
	}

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

	const genres = (() => {
		const known = new Map();
		const learned = new Map();
		const add = (title, id) => known.set(id, { title, uri: GENRE_URI + id });
		for (const line of GENRE_LIST.split("\n")) {
			const cut = line.length - 11;
			if (cut > 0) add(line.slice(0, cut), GENRE_ID + line.slice(cut));
		}
		try {
			for (const [title, id] of JSON.parse(Spicetify.LocalStorage.get(STORE_GENRES) ?? "[]"))
				if (typeof title === "string" && /^\w+$/.test(id) && !known.has(id)) {
					add(title, id);
					learned.set(id, title);
				}
		} catch {}
		const collator = new Intl.Collator("en", { numeric: true });
		let sorted = null;
		let byKey = null;
		return {
			learn(tags) {
				let news = false;
				for (const { title, uri } of tags) {
					const id = idOf(uri);
					if (known.has(id) || uri !== GENRE_URI + id || learned.size >= GENRES_KEEP) continue;
					add(title, id);
					learned.set(id, title);
					news = true;
				}
				if (!news) return;
				sorted = byKey = null;
				try {
					Spicetify.LocalStorage.set(STORE_GENRES, JSON.stringify([...learned].map(([id, title]) => [title, id])));
				} catch (error) {
					console.warn("[Discover Feed] can't remember new genres:", error.message);
				}
			},
			get all() {
				sorted ??= [...known.values()].sort((a, b) => collator.compare(a.title, b.title));
				return sorted;
			},
			// The feed of a genre by its name, if there is one.
			named(name) {
				if (!byKey) {
					byKey = new Map();
					for (const genre of this.all) if (!byKey.has(genreFinder.keyOf(genre.title))) byKey.set(genreFinder.keyOf(genre.title), genre);
				}
				return byKey.get(genreFinder.keyOf(name));
			},
			search(text) {
				// Thousands of names, so they are only prepared once somebody searches.
				for (const genre of this.all) {
					if (genre.words !== undefined) continue;
					genre.words = simplify(genre.title);
					genre.joined = genre.words.replaceAll(" ", "");
				}
				const words = simplify(text);
				const joined = words.replaceAll(" ", "");
				if (!joined) return text.trim() ? [] : this.all;
				const parts = words.split(" ");
				const rank = (genre) => {
					if (genre.joined === joined) return 0;
					if (genre.joined.startsWith(joined)) return 1;
					if (` ${genre.words}`.includes(` ${words}`)) return 2;
					if (genre.joined.includes(joined)) return 3;
					return parts.every((part) => genre.words.includes(part)) ? 4 : Infinity;
				};
				const best = (score) =>
					this.all
						.map((genre) => ({ genre, score: score(genre) }))
						.filter((match) => match.score < Infinity)
						.sort((a, b) => a.score - b.score || a.genre.joined.length - b.genre.joined.length)
						.map((match) => match.genre);
				const found = best(rank);
				if (found.length || joined.length < 4) return found;
				const allowed = joined.length < 8 ? 1 : 2;
				return best((genre) => {
					let least = Infinity;
					for (const word of [genre.joined, ...genre.words.split(" ")])
						if (Math.abs(word.length - joined.length) <= allowed) least = Math.min(least, typos(joined, word));
					return least <= allowed ? least : Infinity;
				});
			},
		};
	})();

	const pickImage = (sources, wanted) => {
		const sorted = [...(sources ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
		return (sorted.find((s) => (s.width ?? 0) >= wanted) ?? sorted.at(-1))?.url ?? "";
	};

	// White text has to stay readable, so light cover colours are darkened until it is.
	function readableColour(hex) {
		let rgb = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [40, 40, 40];
		const luminance = (c) =>
			c.reduce((sum, v, i) => {
				const s = v / 255;
				return sum + (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
			}, 0);
		for (let i = 0; i < 30 && 1.05 / (luminance(rgb) + 0.05) < 4.5; i++) rgb = rgb.map((v) => v * 0.94);
		return `rgb(${rgb.map(Math.round).join(",")})`;
	}

	function toItem(track) {
		if (track?.__typename !== "Track" || !track.uri) return null;
		const preview = track.previews?.audioPreviews?.items?.find((p) => p?.url)?.url;
		if (!preview) return null;
		const cover = track.albumOfTrack?.coverArt;
		const canvas = track.canvas?.url ? track.canvas : null;
		return {
			uri: track.uri,
			name: track.name ?? "",
			album: track.albumOfTrack?.uri,
			albumName: track.albumOfTrack?.name ?? "",
			cover: pickImage(cover?.sources, 600),
			thumb: pickImage(cover?.sources, 150),
			colour: readableColour(cover?.extractedColors?.colorDark?.hex),
			artists: (track.artists?.items ?? []).map((a) => ({
				uri: a.uri,
				name: a.profile?.name ?? "",
				avatar: pickImage(a.visuals?.avatarImage?.sources, 100),
				listeners: a.stats?.monthlyListeners ?? null,
			})),
			canvas: canvas && {
				fileId: canvas.fileId,
				url: canvas.url,
				isImage: canvas.type === "IMAGE" || canvas.type === "GIF",
				poster: pickImage(canvas.thumbnail?.sources, 280),
			},
			explicit: track.contentRating?.label === "EXPLICIT",
			tags: (track.discoveryFeedHashtags ?? []).filter((t) => t?.uri && t.title),
			preview,
			link: track.sharingInfo?.shareUrl || `https://open.spotify.com/track/${idOf(track.uri)}`,
		};
	}

	async function fetchTag(uri, offset, previousItems) {
		const data = await query("watchFeedView", {
			homeEndUserIntegration: "INTEGRATION_WEB_PLAYER",
			sp_t: "",
			country: await userCountry(),
			discoveryFeedUri: uri,
			uri: SECTION_URI,
			firstItemUri: "",
			offset,
			limit: 40,
			previousItems,
		});
		const section = data.homeSections?.sections?.find((s) => s.sectionItems);
		if (!section) throw new Error("This hashtag has no feed right now");
		return {
			title: section.data?.title?.transformedLabel?.replace(/^#/, ""),
			items: (section.sectionItems.items ?? []).map((i) => toItem(i.content?.data)).filter(Boolean),
			next: section.sectionItems.pagingInfo?.nextOffset ?? null,
		};
	}

	async function fetchEntity(uri, offset) {
		const feed = (await query("watchFeedEntity", { watchFeedUri: uri, limit: 25, offset })).getWatchFeedForEntity;
		return {
			items: (feed?.items ?? []).map((i) => toItem(i.data ?? i.content?.data)).filter(Boolean),
			next: feed?.pagingInfo?.nextOffset ?? null,
		};
	}

	// Spicetify's own way to ask Spotify isn't there after every start, and answers 401 when the sign-in ran out.
	// Spotify's is there and renews the sign-in, so it steps in.
	async function getJson(link) {
		if (typeof Spicetify.CosmosAsync?.get === "function") {
			const answer = await Spicetify.CosmosAsync.get(link);
			if (answer?.code !== 401 || !P.RequestBuilder) return answer;
		}
		const { origin, pathname, searchParams } = new URL(link);
		const { body } = await P.RequestBuilder.build().withHost(origin).withPath(pathname).withQueryParameters(Object.fromEntries(searchParams)).send();
		return body;
	}

	// Spotify keeps a playlist of similar songs for every artist and song.
	async function fetchRadio(seed) {
		const found = await timed("radio", getJson(`${RADIO_HOST}/${seed}?response-format=json`));
		if (!Array.isArray(found?.mediaItems)) throw new Error(`No similar songs for ${seed}`);
		const id = /^spotify:playlist:(\w+)$/.exec(found.mediaItems[0]?.uri ?? "")?.[1];
		return id ? fetchEntity(`spotify:watch-feed:playlist:${id}`, 0) : { items: [], next: null };
	}

	// Kinds: "tag" for a hashtag, "entity" for an artist, album or playlist, "radio" for similar songs.
	const makePage = (kind, uri, title) => ({
		kind,
		uri,
		title,
		items: [],
		found: [], // every song in the order it came, shown or not
		repeats: [], // songs from earlier visits, kept for when the new ones run out
		visited: false,
		seen: new Set(),
		index: 0,
		offset: 0,
		related: new Map(),
		sources: [],
		usedSources: new Set([uri]),
		barren: 0,
		skip: null,
		done: false,
		error: null,
		loading: null,
	});

	// Spotify repeats a hashtag's songs once its short list runs out. When a request brings
	// nothing new, the page carries on with the hashtags its own songs mention most.
	function nextSource(page) {
		if (page.found.length >= MAX_PAGE_ITEMS) return false;
		const [next] = [...page.related.values()]
			.filter((t) => !page.usedSources.has(t.uri))
			.sort((a, b) => b.count - a.count);
		if (!next) return false;
		page.usedSources.add(next.uri);
		page.sources = [next.uri];
		return true;
	}

	// One radio has about 20 songs. After that the page goes on with the radio of its own songs, closest first.
	function nextSeed(page) {
		if (page.found.length >= MAX_PAGE_ITEMS || page.barren >= MAX_BARREN) return false;
		const next = page.found.find((item) => !page.usedSources.has(item.uri));
		if (!next) return false;
		page.usedSources.add(next.uri);
		page.sources = [next.uri];
		return true;
	}

	function loadPart(page) {
		const source = page.sources[0];
		if (page.kind === "radio") return fetchRadio(source);
		if (page.kind === "entity") return fetchEntity(page.uri, page.offset);
		return source ? fetchTag(source, 0, []) : fetchTag(page.uri, page.offset, page.found.map((i) => i.uri));
	}

	function addRepeats(page, count) {
		page.items.push(...heard.oldestFirst(page.repeats).splice(0, count));
	}

	// A feed loaded ahead of time can hold songs that another feed has shown since.
	function setAsideRepeats(page) {
		const known = page.items.filter(heard.has);
		if (!known.length || known.length === page.items.length) return;
		page.items = page.items.filter((item) => !known.includes(item));
		if (page.done) page.items.push(...heard.oldestFirst(known));
		else page.repeats.push(...known);
	}

	function loadMore(page) {
		if (page.done) return Promise.resolve();
		page.loading ??= (async () => {
			page.error = null;
			let added = 0;
			try {
				for (let attempt = 0; attempt < 4 && added < 5 && !page.done; attempt++) {
					const source = page.sources[0];
					const result = await loadPart(page);
					if (!source && result.title) page.title = result.title;
					let fresh = 0;
					const unheard = [];
					for (const item of result.items) {
						if (page.seen.has(item.uri) || page.skip?.(item)) continue;
						page.seen.add(item.uri);
						page.found.push(item);
						(heard.has(item) ? page.repeats : unheard).push(item);
						fresh++;
						for (const tag of item.tags) {
							const known = page.related.get(tag.uri);
							page.related.set(tag.uri, { uri: tag.uri, count: (known?.count ?? 0) + 1 });
						}
					}
					genres.learn(result.items.flatMap((item) => item.tags));
					page.items.push(...shuffle(unheard));
					added += unheard.length;
					const more = result.next > page.offset;
					page.offset = result.next ?? 0;
					// An artist, album or playlist ends with its own songs.
					if (page.kind === "entity") page.done = !more;
					else if (page.kind === "radio") {
						page.barren = fresh ? 0 : page.barren + 1;
						page.done = !nextSeed(page);
					} else if ((source || !result.next || fresh < 5) && !nextSource(page)) page.done = true;
				}
			} catch (error) {
				console.error("[Discover Feed]", error);
				// "Try again" moves past a broken follow-up source when there is another one.
				if (page.kind === "radio") nextSeed(page);
				else if (page.sources.length) nextSource(page);
				page.error = error;
			} finally {
				if (page.done) addRepeats(page, Infinity);
				else if (!added) addRepeats(page, REPEATS);
				page.loading = null;
			}
		})();
		return page.loading;
	}

	/* ---------- explore ---------- */

	// Same three feeds as the "Explore" card on mobile. They are kept for a while, so a tile that
	// already shows its picture opens without loading again.
	const exploreCache = new Map();
	function explorePage(kind, uri, title, setUp) {
		let page = exploreCache.get(uri);
		exploreCache.delete(uri);
		// Once it has been looked at, the next visit gets a new one with other songs.
		if (!page || (page.visited && !view?.pages.includes(page))) {
			page = makePage(kind, uri, title);
			setUp?.(page);
		}
		exploreCache.set(uri, page);
		if (exploreCache.size > EXPLORE_KEEP) exploreCache.delete(exploreCache.keys().next().value);
		return page;
	}

	function explorePages({ uri, name, artist }) {
		const radio = (seed, label, skip) =>
			explorePage("radio", `swipe-feed:radio:${seed}`, `Similar to ${label}`, (page) => {
				page.sources = [seed];
				page.usedSources.add(seed);
				page.skip = skip;
			});
		return [
			explorePage("entity", `spotify:watch-feed:artist:${idOf(artist.uri)}`, `Songs by ${artist.name}`),
			radio(artist.uri, artist.name, (item) => item.artists.some((a) => a.uri === artist.uri)),
			radio(uri, name, (item) => item.uri === uri),
		];
	}

	const tagPage = (tag) => makePage("tag", tag.uri, tag.title);

	function commonTags(items) {
		const counts = new Map();
		for (const tag of items.flatMap((item) => item.tags)) {
			const known = counts.get(tag.uri);
			counts.set(tag.uri, { tag, count: (known?.count ?? 0) + 1 });
		}
		return [...counts.values()]
			.sort((a, b) => b.count - a.count)
			.slice(0, 3)
			.map(({ tag }) => tag);
	}

	// A song's hashtags only come with a feed that has the song in it, which its album's feed does.
	async function spotifyTags({ uri, name, artist, album, tags }) {
		if (tags?.length) return { tags, own: true };
		const songs = [];
		if (/^spotify:album:\w+$/.test(album ?? "")) {
			let namesake = null;
			let found = false;
			let failed = null;
			for (let offset = 0, i = 0; i < 4; i++) {
				const part = await fetchEntity(`spotify:watch-feed:album:${idOf(album)}`, offset).catch((error) => void (failed = error));
				if (!part) break;
				songs.push(...part.items);
				const song = part.items.find((item) => item.uri === uri);
				if (song?.tags.length) return { tags: song.tags, own: true };
				found ||= !!song;
				namesake ??= part.items.find((item) => item.name === name && item.tags.length);
				if (!(part.next > offset)) break;
				offset = part.next;
			}
			// The same song under another address. When the song itself is there, it is another one with that name.
			if (namesake && !found) return { tags: namesake.tags, own: true, partial: !!failed };
			if (failed) {
				// What came before is better than nothing, and the next time asks again.
				const some = commonTags(songs);
				if (!some.length) throw failed;
				return { tags: some, own: false, partial: true };
			}
		}
		const near = commonTags(songs);
		return { tags: near.length ? near : commonTags((await fetchEntity(`spotify:watch-feed:artist:${idOf(artist.uri)}`, 0)).items), own: false };
	}

	// Spotify's hashtags alone are often off, so they get checked. The genres come first, then the moods.
	async function findTags(song) {
		const [spotify, checked] = await Promise.allSettled([
			spotifyTags(song),
			timed("genres", genreFinder.facts({ uri: song.uri, album: song.album, artist: song.artist.uri }), 5000),
		]);
		const { tags, own } = spotify.value ?? { tags: [], own: false };
		const best = genreFinder.rank({ ...checked.value, tags: tags.map((tag) => tag.title), own });
		const feeds = best.map((name) => tags.find((tag) => genreFinder.keyOf(tag.title) === genreFinder.keyOf(name)) ?? genres.named(name)).filter(Boolean);
		const all = new Map([...feeds.slice(0, 4), ...tags].map(({ title, uri }) => [uri, { title, uri }]));
		if (!all.size && spotify.status === "rejected") throw spotify.reason;
		return { tags: [...all.values()].slice(0, 6), complete: spotify.status === "fulfilled" && !spotify.value.partial && checked.value?.complete === true && !!song.album };
	}

	const songTagCache = new Map();
	function songTags(song) {
		if (song.checked) return Promise.resolve(song.tags);
		// The same song can come with its own hashtags or its album here and without them there. Those are different questions.
		const tags = song.ownTags ?? song.tags ?? [];
		const key = [song.uri, song.album, ...tags.map((tag) => tag.uri)].join(" ");
		let request = songTagCache.get(key);
		if (!request) {
			const forget = () => songTagCache.get(key) === request && songTagCache.delete(key);
			// An answer that misses a part is shown, but the next time asks again.
			request = findTags({ ...song, tags }).then((found) => {
				genres.learn(found.tags);
				if (!found.complete) forget();
				return found;
			});
			request.catch((error) => {
				console.warn("[Discover Feed] genres:", error.message);
				forget();
			});
			songTagCache.set(key, request);
			if (songTagCache.size > 100) songTagCache.delete(songTagCache.keys().next().value);
		}
		return request.then(({ tags, complete }) => {
			song.ownTags ??= song.tags ?? [];
			song.checked = complete;
			return (song.tags = tags);
		});
	}

	// The song's own #genres, under its "Explore" tiles.
	function genreRow(song, onPick) {
		const row = h("div", "sf-genres");
		songTags(song)
			.then((tags) => {
				for (const tag of tags) {
					const label = `#${tag.title}`;
					const button = h("button", "sf-genre", { type: "button", textContent: label, title: label });
					button.addEventListener("click", () => onPick(tag));
					row.append(button);
				}
			})
			.catch(() => {});
		return row;
	}

	const songOf = (item) => {
		const artist = item?.artists?.[0];
		const usable = /^spotify:track:\w+$/.test(item?.uri ?? "") && /^spotify:artist:\w+$/.test(artist?.uri ?? "");
		return usable && item.name && artist.name ? { uri: item.uri, name: item.name, artist, album: item.album?.uri ?? item.album, tags: item.tags } : null;
	};

	const pictureOf = ({ canvas, cover }) => (canvas?.isImage ? canvas.url : canvas?.poster) || cover;

	function exploreTiles(pages, onPick) {
		const grid = h("div", "sf-tiles");
		const shown = new Set();
		let before = Promise.resolve();
		for (const page of pages) {
			const tile = h("button", "sf-tile", { type: "button", title: page.title });
			tile.append(h("span", "", { textContent: page.title }));
			tile.addEventListener("click", () => onPick(page));
			grid.append(tile);
			const loaded = page.items.length ? null : loadMore(page);
			before = before.then(async () => {
				await loaded;
				if (!page.items.length) return void (tile.hidden = page.done);
				// Similar feeds often begin with the same song. Each tile leads with one of its own.
				if (!view?.pages.includes(page)) {
					const own = page.items.findIndex((item) => !shown.has(pictureOf(item)));
					if (own > 0) page.items.unshift(...page.items.splice(own, 1));
				}
				const src = pictureOf(page.items[0]);
				shown.add(src);
				if (!src) return;
				const image = h("img", "", { alt: "", draggable: false, onload: () => image.classList.add("sf-ready"), src });
				tile.prepend(image);
			});
		}
		return grid;
	}

	const readTags = () => {
		try {
			const list = JSON.parse(Spicetify.LocalStorage.get(STORE_TAGS) ?? "[]");
			return list.filter((t) => typeof t?.title === "string" && /^spotify:watch-feed:discovery-feed:\w+$/.test(t.uri));
		} catch {
			return [];
		}
	};

	// A different pick and order on each visit. Favourites stay the most likely.
	const pickTags = (tags) =>
		tags
			.map((tag, i) => ({ tag, place: i + Math.random() * MAX_HOME_TAGS }))
			.sort((a, b) => a.place - b.place)
			.slice(0, MAX_HOME_TAGS)
			.map(({ tag }) => tag);

	// The mobile app picks the hashtags from what you listen to. This does the same from the
	// song that is playing and the last things you played.
	async function personalTags() {
		const sources = [];
		const add = (uri) => {
			const match = /^spotify:(artist|album|playlist):(\w+)$/.exec(uri ?? "");
			const feed = match && `spotify:watch-feed:${match[1]}:${match[2]}`;
			if (feed && !sources.includes(feed)) sources.push(feed);
		};
		add(Spicetify.Player.data?.item?.artists?.[0]?.uri);
		add(Spicetify.Player.data?.context?.uri);
		try {
			const recent = await P.RecentlyPlayedAPI?.getContexts?.({ limit: 12 });
			const list = Array.isArray(recent) ? recent : (recent?.items ?? []);
			for (const context of list) add(context?.uri);
		} catch {}
		const scores = new Map();
		const feeds = await Promise.allSettled(sources.slice(0, 6).map((uri) => fetchEntity(uri, 0)));
		for (const [rank, feed] of feeds.entries()) {
			if (feed.status !== "fulfilled" || !feed.value.items.length) continue;
			const weight = (feeds.length - rank) / feed.value.items.length;
			for (const item of feed.value.items)
				for (const tag of item.tags)
					scores.set(tag.uri, {
						title: tag.title,
						uri: tag.uri,
						score: (scores.get(tag.uri)?.score ?? 0) + weight,
					});
		}
		return [...scores.values()]
			.sort((a, b) => b.score - a.score)
			.slice(0, MAX_STORED_TAGS)
			.map(({ title, uri }) => ({ title, uri }));
	}

	/* ---------- canvas video ---------- */

	// The client cannot decode the plain MP4 canvas, so this uses the WebM or AV1 version that
	// Spotify's own player gets from the video manifest, joined into one loopable file.
	const canvasCache = new Map();
	const CANVAS_KEEP = 8;

	function canvasSource(fileId) {
		let entry = canvasCache.get(fileId);
		if (entry) {
			canvasCache.delete(fileId);
			canvasCache.set(fileId, entry);
			return entry.promise;
		}
		entry = { url: null, dropped: false };
		entry.promise = (async () => {
			const { body } = await P.RequestBuilder.build()
				.withHost(MANIFEST_HOST)
				.withPath(`/v9/json/sources/${fileId}/options/supports_drm`)
				.send();
			const content = body.contents[0];
			const usable = content.profiles.filter(
				(p) =>
					p.encryption_index === undefined &&
					p.video_resolution <= 720 &&
					["webm", "mp4"].includes(p.file_type) &&
					MediaSource.isTypeSupported(`${p.mime_type}; codecs="${p.video_codec}"`)
			);
			usable.sort(
				(a, b) => (b.file_type === "webm") - (a.file_type === "webm") || b.video_resolution - a.video_resolution
			);
			const profile = usable[0];
			if (!profile) throw new Error("No playable canvas format");
			const address = (template, time) =>
				template
					.replaceAll("{{profile_id}}", profile.id)
					.replaceAll("{{file_type}}", profile.file_type)
					.replaceAll("{{segment_timestamp}}", time);
			const paths = [address(body.initialization_template, 0)];
			for (let t = 0; t * 1000 < body.end_time_millis; t += content.segment_length)
				paths.push(address(body.segment_template, t));
			const parts = await Promise.all(
				paths.map(async (path) => {
					for (const base of body.base_urls) {
						const response = await fetch(base + path).catch(() => null);
						if (response?.ok) return response.arrayBuffer();
					}
					throw new Error("Canvas download failed");
				})
			);
			const url = URL.createObjectURL(new Blob(parts, { type: profile.mime_type }));
			if (entry.dropped) {
				URL.revokeObjectURL(url);
				throw new Error("Canvas no longer needed");
			}
			entry.url = url;
			return url;
		})();
		entry.promise.catch(() => canvasCache.get(fileId) === entry && canvasCache.delete(fileId));
		canvasCache.set(fileId, entry);
		for (const [key, old] of canvasCache) {
			if (canvasCache.size <= CANVAS_KEEP) break;
			dropCanvas(key, old);
		}
		return entry.promise;
	}

	function dropCanvas(key, entry) {
		entry.dropped = true;
		if (entry.url) URL.revokeObjectURL(entry.url);
		canvasCache.delete(key);
	}

	/* ---------- preview sound ---------- */

	// Spotify's volume slider covers 50 dB in a straight line. Following the same curve keeps
	// previews in step with the music.
	const sliderToGain = (volume) => (volume <= 0.001 ? 0 : 10 ** (2.5 * (Math.min(volume, 1) - 1)));

	class Preview {
		constructor() {
			this.audio = new Audio();
			this.audio.loop = true;
			this.audio.crossOrigin = "anonymous";
			this.next = new Audio();
			this.next.preload = "auto";
			this.next.crossOrigin = "anonymous";
			this.next.muted = true;
			this.volume = 1;
			this.muted = false;
			this.wanted = false;
			this.context = new AudioContext();
			this.gain = this.context.createGain();
			this.gain.gain.value = 0;
			this.analyser = this.context.createAnalyser();
			this.analyser.fftSize = 256;
			this.analyser.smoothingTimeConstant = 0.7;
			this.bins = new Uint8Array(this.analyser.frequencyBinCount);
			const source = this.context.createMediaElementSource(this.audio);
			source.connect(this.analyser);
			source.connect(this.gain).connect(this.context.destination);
		}
		level() {
			return this.muted || !this.wanted ? 0 : sliderToGain(this.volume);
		}
		applyLevel(seconds = 0.04) {
			const now = this.context.currentTime;
			this.gain.gain.cancelScheduledValues(now);
			this.gain.gain.setTargetAtTime(this.level(), now, seconds);
		}
		load(url) {
			if (this.audio.src === url) {
				this.audio.currentTime = 0;
				return;
			}
			this.gain.gain.cancelScheduledValues(0);
			this.gain.gain.value = 0;
			this.audio.src = url;
		}
		async play() {
			this.wanted = true;
			if (this.context.state !== "running") this.context.resume().catch(() => {});
			this.applyLevel(0.09);
			if (this.audio.error) this.audio.load(); // a failed download is only retried on request
			try {
				await this.audio.play();
			} catch (error) {
				if (error.name !== "AbortError") throw error;
			}
		}
		pause() {
			this.wanted = false;
			this.audio.pause();
		}
		prepare(url) {
			if (url && this.next.src !== url) this.next.src = url;
		}
		get progress() {
			const { currentTime, duration } = this.audio;
			return duration > 0 && Number.isFinite(duration) ? currentTime / duration : 0;
		}
		spectrum() {
			this.analyser.getByteFrequencyData(this.bins);
			return this.bins;
		}
		close() {
			this.pause();
			for (const element of [this.audio, this.next]) {
				element.removeAttribute("src");
				element.load();
			}
			this.context.close().catch(() => {});
		}
	}

	/* ---------- artist details ---------- */

	const followerCache = new Map();
	function followers(uri) {
		if (!followerCache.has(uri)) {
			const request = query("queryArtistOverview", { uri, locale: "", preReleaseV2: false }).then(
				(data) => data.artistUnion?.stats?.followers ?? null
			);
			request.catch(() => followerCache.delete(uri));
			followerCache.set(uri, request);
		}
		return followerCache.get(uri);
	}

	function shortCount(value) {
		const steps = [
			[1e9, "B"],
			[1e6, "M"],
			[1e3, "K"],
		];
		for (const [size, suffix] of steps)
			if (value >= size) {
				const scaled = value / size;
				return `${scaled < 10 && size > 1e3 ? Math.floor(scaled * 10) / 10 : Math.floor(scaled)}${suffix}`;
			}
		return String(value);
	}

	/* ---------- feed view ---------- */

	class FeedView {
		constructor(pages, resumeMusic = false, start = 0) {
			this.pages = pages;
			this.pageIndex = start;
			this.slides = new Map();
			this.columns = new Map();
			this.saved = new Map();
			this.saving = new Set(); // still being sent; the same artist can be on several cards
			this.cleanups = [];
			this.filling = new Set();
			this.background = Spicetify.LocalStorage.get(STORE_BACKGROUND) !== "false";
			this.repeat = Spicetify.LocalStorage.get(STORE_REPEAT) !== "false";
			this.paused = false;
			this.closed = false;
			this.visit = 0;
			this.preview = new Preview();
			this.preview.muted = Spicetify.LocalStorage.get(STORE_MUTED) === "true";
			const late = performance.now() < resuming;
			this.resumeMusic = resumeMusic || late || Spicetify.Player.isPlaying();
			this.settled = late ? resuming : 0;
			try {
				this.build();
				if (this.resumeMusic) Spicetify.Player.pause();
				this.layout();
				this.render();
				this.activate();
				this.frame = requestAnimationFrame((t) => this.tick(t));
			} catch (error) {
				// Half a feed would be stuck on screen.
				this.close();
				throw error;
			}
		}

		get page() {
			return this.pages[this.pageIndex];
		}
		get item() {
			return this.page.items[this.page.index];
		}

		listen(target, type, handler, options) {
			target.addEventListener(type, handler, options);
			this.cleanups.push(() => target.removeEventListener(type, handler, options));
		}

		button(className, icon, label, onClick) {
			const button = h("button", className, { type: "button", title: label });
			button.setAttribute("aria-label", label);
			button.innerHTML = svg(icon);
			button.addEventListener("click", onClick);
			return button;
		}

		build() {
			this.previousFocus = document.activeElement;
			this.root = h("div", "sf-root encore-dark-theme", { tabIndex: -1 });
			this.root.setAttribute("role", "dialog");
			this.root.setAttribute("aria-label", "Discover Feed");
			this.style = h("style", "", { textContent: CSS });
			this.backdrop = h("div", "sf-backdrop");
			this.stage = h("div", "sf-stage");
			this.strip = h("div", "sf-strip");

			const head = h("div", "sf-head");
			this.backButton = this.button("sf-round", "back", "Close", () => this.close());
			this.searchButton = this.button("sf-round", "search", "Search genres", () => this.openGenres());
			this.historyButton = this.button("sf-round", "history", "History", () => this.openHistory());
			for (const button of [this.searchButton, this.historyButton]) button.setAttribute("aria-haspopup", "dialog");
			const leftSide = h("span");
			leftSide.append(this.backButton, this.searchButton);
			const titleBox = h("div", "sf-titlebox");
			this.dots = h("div", "sf-dots");
			this.title = h("div", "sf-title");
			this.title.setAttribute("aria-live", "polite");
			titleBox.append(this.dots, this.title);
			this.muteButton = this.button("sf-round", "sound", "Mute", () => this.toggleMute());
			const rightSide = h("span");
			rightSide.append(this.historyButton, this.muteButton);
			head.append(leftSide, titleBox, rightSide);
			this.stage.append(this.strip, head);

			const vertical = h("div", "sf-nav sf-v");
			this.upButton = this.button("", "up", "Previous song", () => this.step(-1));
			this.downButton = this.button("", "down", "Next song", () => this.step(1));
			vertical.append(this.upButton, this.downButton);
			const left = h("div", "sf-nav sf-hl");
			this.leftButton = this.button("", "left", "Previous feed", () => this.turn(-1));
			left.append(this.leftButton);
			const right = h("div", "sf-nav sf-hr");
			this.rightButton = this.button("", "right", "Next feed", () => this.turn(1));
			right.append(this.rightButton);

			this.toastBox = h("div", "sf-toast");
			this.toastBox.setAttribute("role", "status");
			this.root.append(this.style, this.backdrop, left, this.stage, vertical, right, this.toastBox);
			document.body.append(this.root);
			this.updateMute();

			this.listen(this.stage, "pointerdown", (e) => this.dragStart(e));
			this.listen(window, "pointermove", (e) => this.dragMove(e));
			this.listen(window, "pointerup", (e) => this.dragEnd(e));
			this.listen(window, "pointercancel", (e) => this.dragEnd(e, true));
			this.listen(this.stage, "click", (e) => this.suppressClick(e), true);
			this.listen(this.stage, "click", (e) => this.stageClick(e));
			this.listen(this.stage, "dragstart", (e) => e.preventDefault());
			this.listen(this.root, "wheel", (e) => this.wheel(e), { passive: false });
			this.listen(this.root, "contextmenu", (e) => e.preventDefault());
			this.listen(window, "keydown", (e) => this.key(e), true);
			this.listen(window, "keyup", (e) => this.keyUp(e), true);
			this.listen(document, "visibilitychange", () => this.syncPlayback());
			this.listen(this.preview.audio, "error", () => this.previewFailed());
			this.listen(this.preview.audio, "ended", () => this.previewEnded());

			this.onPlayPause = () => {
				// Pressing play on the normal player hands the sound over to it.
				if (this.closed || !Spicetify.Player.isPlaying()) return;
				// Unless it is only the last feed's music coming back late.
				if (performance.now() < this.settled) return void Spicetify.Player.pause();
				this.resumeMusic = false;
				if (this.paused) return;
				this.paused = true;
				this.syncPlayback();
			};
			Spicetify.Player.addEventListener("onplaypause", this.onPlayPause);
			this.cleanups.push(() => Spicetify.Player.removeEventListener("onplaypause", this.onPlayPause));
			this.cleanups.push(
				onNavigate(() => {
					if (!this.closed) this.close();
				})
			);

			const onVolume = (event) => {
				const volume = event?.data?.volume ?? event?.volume;
				if (typeof volume === "number") {
					this.preview.volume = volume;
					this.preview.applyLevel();
				}
			};
			const events = P.PlaybackAPI?.getEvents?.();
			events?.addListener?.("volume", onVolume);
			this.cleanups.push(() => events?.removeListener?.("volume", onVolume));
			this.preview.volume = clamp(Spicetify.Player.getVolume?.() ?? 1, 0, 1);

			this.resizeObserver = new ResizeObserver(() => this.layout());
			for (const element of [
				document.documentElement,
				document.querySelector(".Root__now-playing-bar"),
				document.querySelector(".Root__globalNav"),
			])
				if (element) this.resizeObserver.observe(element);
			this.cleanups.push(() => this.resizeObserver.disconnect());

			requestAnimationFrame(() => {
				this.root.classList.add("sf-open");
				this.root.focus({ preventScroll: true });
			});
		}

		// Sits between the top bar and the player bar, so window buttons and volume stay usable.
		layout() {
			if (this.closed) return;
			const nav = document.querySelector(".Root__globalNav")?.getBoundingClientRect();
			const bar = document.querySelector(".Root__now-playing-bar")?.getBoundingClientRect();
			const top = nav && nav.height < innerHeight * 0.3 ? Math.max(0, nav.bottom) : 0;
			const bottom = bar && bar.top > innerHeight * 0.5 ? innerHeight - bar.top : 0;
			Object.assign(this.root.style, { top: `${top}px`, bottom: `${bottom}px`, left: "8px", right: "8px" });
			const height = innerHeight - top - bottom;
			const peek = clamp(height * 0.05, 18, 44);
			this.cardHeight = Math.max(200, height - GAP - peek);
			this.width = Math.round(Math.min(clamp(this.cardHeight * 0.56, 300, 520), innerWidth - 24));
			this.root.style.setProperty("--sf-w", `${this.width}px`);
			this.root.style.setProperty("--sf-h", `${this.cardHeight}px`);
			const scale = Math.min(this.width / 390, this.cardHeight / 640);
			this.root.style.setProperty("--sf-u", clamp(scale, 0.72, 1.35).toFixed(4));
			this.root.classList.toggle("sf-narrow", innerWidth < this.width + 290);
			for (const [key, slide] of this.slides) slide.element.style.top = `${Number(key.split("|")[1]) * (this.cardHeight + GAP)}px`;
			this.columns.forEach((column, page) => {
				column.style.left = `${this.pages.indexOf(page) * (this.width + GAP)}px`;
				column.style.transition = "none";
				column.style.transform = `translate3d(0,${-page.index * (this.cardHeight + GAP)}px,0)`;
				const state = column.querySelector(":scope > .sf-state");
				if (state) state.style.top = `${page.items.length * (this.cardHeight + GAP)}px`;
			});
			this.place(false);
		}

		place(animate, dx = 0, dy = 0) {
			const transition = animate && !reducedMotion.matches ? `transform ${SLIDE_MS}ms cubic-bezier(.22,.8,.26,1)` : "none";
			this.strip.style.transition = transition;
			this.strip.style.transform = `translate3d(${-this.pageIndex * (this.width + GAP) + dx}px,0,0)`;
			const column = this.columns.get(this.page);
			if (column) {
				column.style.transition = transition;
				column.style.transform = `translate3d(0,${-this.page.index * (this.cardHeight + GAP) + dy}px,0)`;
			}
		}

		/* Only the cards around the current one exist, whatever the length of the feed. */
		render() {
			const wanted = new Set();
			for (let p = this.pageIndex - 1; p <= this.pageIndex + 1; p++) {
				const page = this.pages[p];
				if (!page) continue;
				if (!page.visited) setAsideRepeats(page);
				let column = this.columns.get(page);
				if (!column) {
					column = h("div", "sf-column");
					column.style.transform = `translate3d(0,${-page.index * (this.cardHeight + GAP)}px,0)`;
					this.columns.set(page, column);
					this.strip.append(column);
				}
				column.style.left = `${p * (this.width + GAP)}px`;
				const range = p === this.pageIndex ? [-1, 2] : [0, 1];
				for (let i = page.index + range[0]; i <= page.index + range[1]; i++) {
					const item = page.items[i];
					if (!item) continue;
					const key = `${page.uri}|${i}`;
					wanted.add(key);
					const old = this.slides.get(key);
					if (old && (old.item !== item || old.element.parentNode !== column)) {
						this.releaseVideo(old);
						old.element.remove();
						this.slides.delete(key);
					}
					if (!this.slides.has(key)) {
						const slide = this.createSlide(item, page);
						slide.element.style.top = `${i * (this.cardHeight + GAP)}px`;
						column.append(slide.element);
						this.slides.set(key, slide);
					}
				}
				this.renderState(page, column);
			}
			for (const [key, slide] of this.slides)
				if (!wanted.has(key)) {
					this.releaseVideo(slide);
					slide.element.remove();
					this.slides.delete(key);
				}
			for (const [page, column] of this.columns)
				if (!this.pages.includes(page) || Math.abs(this.pages.indexOf(page) - this.pageIndex) > 1) {
					column.remove();
					this.columns.delete(page);
				}
			// Only the card on screen can be reached with the keyboard.
			for (const slide of this.slides.values()) slide.element.inert = slide !== this.slide;
			this.renderHead();
		}

		// The card after the last song: loading, a problem with a retry, or the end.
		renderState(page, column) {
			column.querySelector(":scope > .sf-state")?.remove();
			if (page.index < page.items.length - 2 && page.items.length) return;
			const box = h("div", "sf-state");
			box.style.top = `${page.items.length * (this.cardHeight + GAP)}px`;
			box.inert = page !== this.page || page.index < page.items.length;
			if (page.error) {
				box.append(
					h("p", "", { textContent: "Couldn't load songs" }),
					h("small", "", { textContent: "Check your connection and try again." }),
					h("button", "sf-pill", { type: "button", textContent: "Try again", onclick: () => this.fill(page, true) })
				);
			} else if (page.done) {
				const last = this.pageIndex >= this.pages.length - 1;
				box.append(
					h("p", "", { textContent: page.items.length ? "That's everything here" : "No songs here yet" }),
					h("button", "sf-pill", {
						type: "button",
						textContent: last ? "Close" : "Next feed",
						onclick: () => (last ? this.close() : this.turn(1)),
					})
				);
			} else box.append(h("div", "sf-spin"));
			column.append(box);
		}

		renderHead() {
			const { page } = this;
			const atEnd = page.index >= page.items.length;
			this.title.textContent = this.title.title = page.kind === "tag" ? `#${page.title}` : page.title;
			const count = this.pages.length;
			const first = clamp(this.pageIndex - 1, 0, Math.max(0, count - 4));
			this.dots.replaceChildren();
			if (count > 1)
				for (let i = first; i < Math.min(count, first + 4); i++) {
					const edge = (i === first && first > 0) || (i === first + 3 && i < count - 1);
					this.dots.append(h("i", i === this.pageIndex ? "sf-on" : edge ? "sf-tiny" : ""));
				}
			this.upButton.disabled = page.index <= 0;
			this.downButton.disabled = atEnd;
			this.leftButton.disabled = this.pageIndex <= 0;
			this.rightButton.disabled = this.pageIndex >= count - 1;
		}

		createSlide(item, page) {
			const element = h("article", "sf-slide");
			const slide = { element, item, video: null, bars: [] };
			element.style.backgroundColor = item.canvas ? "#000" : item.colour;

			if (item.canvas) {
				const poster = item.canvas.isImage ? item.canvas.url : item.canvas.poster || item.cover;
				if (poster) element.append(h("img", "sf-media", { src: poster, alt: "", draggable: false }));
				element.append(h("div", "sf-shade"));
			} else {
				if (item.cover) element.append(h("img", "sf-art", { src: item.cover, alt: "", draggable: false }));
				for (const side of ["sf-l", "sf-r"]) {
					const bars = h("div", `sf-bars ${side}`);
					for (let i = 0; i < 4; i++) bars.append(h("i"));
					slide.bars.push(...bars.children);
					element.append(bars);
				}
			}
			element.append(h("div", "sf-paused", { innerHTML: svg("play") }));

			const info = h("div", "sf-info");
			const names = item.artists.map((a) => a.name).join(", ");

			const artistRow = h("div", "sf-row");
			const avatars = h("button", "sf-avatars", { type: "button", title: names, tabIndex: -1 });
			avatars.setAttribute("aria-hidden", "true");
			for (const artist of item.artists.slice(0, 2))
				avatars.append(
					artist.avatar ? h("img", "", { src: artist.avatar, alt: "", draggable: false }) : h("span")
				);
			const openArtist = () => this.go(item.artists[0]?.uri);
			avatars.addEventListener("click", openArtist);
			const artistButton = h("button", "sf-artist", { type: "button", title: names });
			slide.count = h("small");
			artistButton.append(h("b", "", { textContent: names }), slide.count);
			artistButton.addEventListener("click", openArtist);
			slide.follow = h("button", "sf-follow", { type: "button", textContent: "Follow" });
			slide.follow.addEventListener("click", () => this.toggleFollow(slide));
			artistRow.append(
				avatars,
				artistButton,
				slide.follow,
				this.button("sf-round", "share", "Copy song link", () => this.share(item))
			);

			const tagRow = h("div", "sf-row sf-tags");
			slide.tagList = h("div", "sf-taglist");
			slide.page = page;
			for (const type of ["mouseleave", "focusout"]) slide.tagList.addEventListener(type, () => setTimeout(() => this.paintLate(slide)));
			this.paintTags(slide);
			slide.more = this.button("sf-round", "more", "More options", () => this.openMenu(item));
			slide.more.setAttribute("aria-haspopup", "menu");
			tagRow.append(slide.tagList);
			const song = songOf(item);
			if (song) {
				const explore = this.button("sf-round", "explore", "Find similar music", () => this.openExplore(song));
				explore.setAttribute("aria-haspopup", "menu");
				tagRow.append(explore);
			}
			tagRow.append(slide.more);

			const card = h("div", "sf-card");
			const track = h("button", "sf-track", { type: "button", title: `${item.name} - ${names}` });
			const text = h("span");
			const artistLine = h("small", "", { textContent: names });
			if (item.explicit) artistLine.prepend(h("em", "", { textContent: "E", title: "Explicit" }));
			text.append(h("b", "", { textContent: item.name }), artistLine);
			if (item.thumb) track.append(h("img", "", { src: item.thumb, alt: "", draggable: false }));
			track.append(text);
			track.addEventListener("click", () => this.go(item.album));
			slide.save = this.button("sf-round sf-save", "add", "Save to Liked Songs", () => this.toggleSave(slide));
			card.append(track, slide.save);

			slide.bar = h("i");
			const progress = h("div", "sf-progress");
			progress.append(slide.bar);
			slide.repeat = this.button("sf-round sf-repeat", "repeat", "Repeat this song", () => this.toggleRepeat());
			const foot = h("div", "sf-foot");
			foot.append(progress, slide.repeat);
			info.append(artistRow, tagRow, card, foot);
			element.append(info);
			this.paintState(slide);
			return slide;
		}

		paintState(slide) {
			const { item } = slide;
			const isSaved = this.saved.get(item.uri) === true;
			slide.save.innerHTML = svg(isSaved ? "added" : "add");
			slide.save.classList.toggle("sf-on", isSaved);
			slide.save.title = isSaved ? "Remove from Liked Songs" : "Save to Liked Songs";
			slide.save.setAttribute("aria-label", slide.save.title);
			slide.save.setAttribute("aria-pressed", String(isSaved));
			const follows = item.artists.length > 0 && item.artists.every((a) => this.saved.get(a.uri) === true);
			slide.follow.textContent = follows ? "Following" : "Follow";
			slide.follow.setAttribute("aria-pressed", String(follows));
			slide.follow.hidden = !item.artists.length;
			slide.repeat.setAttribute("aria-pressed", String(this.repeat));
			slide.repeat.title = this.repeat ? "Repeat is on" : "Repeat is off";
		}

		paintTags({ item, page, tagList, found }) {
			const tags = (item.genres ?? found ?? item.tags).filter((tag) => tag.uri !== page.uri).slice(0, 3);
			tagList.replaceChildren(
				...tags.map((tag) => {
					const button = h("button", "sf-tag", { type: "button", textContent: `#${tag.title}`, title: `#${tag.title}` });
					button.addEventListener("click", () => this.openTag(tag));
					return button;
				})
			);
		}

		// Spotify's hashtags show at once, the checked genres take their place.
		async checkTags(slide) {
			const song = slide && songOf(slide.item);
			if (!song || slide.item.genres) return;
			const tags = await songTags(song).catch(() => null);
			if (!tags?.length || this.closed) return;
			if (song.checked) slide.item.genres = tags;
			slide.found = tags;
			slide.late = true;
			this.paintLate(slide);
		}

		// Not while someone is about to click one. Then it waits until the mouse or the keyboard moves on.
		paintLate(slide) {
			if (!slide.late || slide.tagList.matches(":hover, :focus-within")) return;
			slide.late = false;
			this.paintTags(slide);
		}

		paintAll() {
			for (const slide of this.slides.values()) this.paintState(slide);
		}

		get slide() {
			return this.slides.get(`${this.page.uri}|${this.page.index}`);
		}

		/* Runs each time a different card becomes the current one. */
		activate(paused = false) {
			const visit = ++this.visit;
			const { page, item, slide } = this;
			this.closeMenu();
			this.paused = paused;
			this.shown = item;
			if (item && !paused) this.takeOver();
			for (const other of this.slides.values()) {
				other.element.classList.toggle("sf-active", other === slide);
				other.element.classList.remove("sf-is-paused");
				other.element.inert = other !== slide;
				if (other !== slide) {
					other.video?.pause();
					other.bar.style.transform = "";
				}
			}
			if (item) {
				page.visited = true;
				heard.add(item);
				if (page.kind !== "history") history.add(item);
				this.backdrop.style.backgroundColor = item.colour;
				this.preview.load(item.preview);
				this.syncPlayback();
				if (!document.hidden) this.startVideo(slide);
				this.loadDetails(slide, visit);
				this.preview.prepare(page.items[page.index + 1]?.preview);
				const upcoming = this.slides.get(`${page.uri}|${page.index + 1}`);
				if (upcoming && !document.hidden) this.prepareVideo(upcoming);
				// Songs that are swiped past at once need no check.
				setTimeout(() => {
					if (this.closed || visit !== this.visit) return;
					void this.checkTags(slide);
					void this.checkTags(upcoming);
				}, 200);
			} else this.preview.pause();
			if (page.items.length - page.index <= PREFETCH_AT) this.fill(page);
			const neighbour = this.pages[this.pageIndex + 1];
			if (neighbour && !neighbour.items.length) this.fill(neighbour);
		}

		// The loading or error card on screen may have just become a song.
		showArrived(page) {
			if (page !== this.page || !this.item || this.item === this.shown) return false;
			this.render();
			this.place(false);
			this.activate(this.paused);
			return true;
		}

		async fill(page, force) {
			if (force && this.showArrived(page)) return;
			if (page.done || this.filling.has(page) || (page.error && !force && page.items.length)) return;
			this.filling.add(page);
			const request = loadMore(page); // an "Explore" tile may already be loading it
			if (force) this.render();
			await request;
			this.filling.delete(page);
			if (this.closed || !this.pages.includes(page)) return;
			this.render();
			if (this.showArrived(page) || page !== this.page || this.item) return;
			// Several requests in a row can bring only known songs. Someone waiting here needs the next ones.
			if (!page.error && !page.done) return this.fill(page);
			// Nothing came. In the background nobody is there to swipe on, unless it should stay anyway.
			if (document.hidden && this.background && !this.repeat && !this.paused) this.nextPlayable();
		}

		// A preview never plays over the music.
		takeOver() {
			if (!Spicetify.Player.isPlaying()) return;
			this.resumeMusic = true;
			Spicetify.Player.pause();
		}

		syncPlayback() {
			const { item, slide } = this;
			const { hidden } = document;
			const shouldPlay = !!slide && item === this.shown && !this.paused && !(hidden && !this.background) && !this.closed;
			this.preview.audio.loop = this.repeat;
			slide?.element.classList.toggle("sf-is-paused", this.paused);
			if (shouldPlay) {
				this.preview.play().catch((error) => {
					console.error("[Discover Feed]", error);
				});
				if (hidden) slide.video?.pause();
				else this.startVideo(slide);
			} else {
				this.preview.pause();
				slide?.video?.pause();
			}
		}

		setPaused(paused) {
			if (!this.item) return;
			this.paused = paused;
			if (!paused) this.takeOver();
			this.syncPlayback();
		}

		previewEnded() {
			if (this.closed || this.paused || !this.item) return;
			this.failures = 0;
			// Not while someone is using this card. The same song starts over instead.
			if (this.repeat || (!document.hidden && (this.menu || this.drag))) return this.syncPlayback();
			const { page } = this;
			if (page.index < page.items.length - 1 || !(page.done || page.error)) this.step(1);
			else this.nextPlayable();
		}

		// Goes on with the next feed that has songs, or may have. After the last feed comes the first.
		nextPlayable() {
			const order = [...this.pages.slice(this.pageIndex + 1), ...this.pages.slice(0, this.pageIndex + 1)];
			const next = order.find((page) => page.items.length || !(page.done || page.error));
			if (!next) return;
			if (next === this.page || next.index >= next.items.length) next.index = 0;
			const near = this.pages.indexOf(next) === this.pageIndex + 1;
			this.pageIndex = this.pages.indexOf(next);
			this.render();
			this.place(near);
			this.activate();
		}

		previewFailed() {
			const { item } = this;
			if (this.closed || !item || !this.preview.audio.error) return;
			// Skip a broken preview, but never run away through a whole feed while offline.
			this.failures = (this.failures ?? 0) + 1;
			if (this.failures <= 3 && navigator.onLine) this.step(1);
			else {
				this.paused = true;
				this.slide?.element.classList.add("sf-is-paused");
				notify("Can't play previews right now", true);
			}
		}

		async prepareVideo(slide) {
			const { canvas } = slide.item;
			if (!canvas || canvas.isImage || slide.video || reducedMotion.matches) return;
			const video = h("video", "sf-media", { muted: true, loop: true, playsInline: true, preload: "auto" });
			slide.video = video;
			slide.element.querySelector(".sf-shade").before(video);
			video.addEventListener("playing", () => video.classList.add("sf-ready"));
			let url;
			try {
				url = await canvasSource(canvas.fileId);
			} catch (error) {
				console.warn("[Discover Feed] canvas:", error.message);
				video.remove();
				// Coming back to this song tries again.
				if (slide.video === video) slide.video = null;
				return;
			}
			try {
				if (slide.video !== video) return;
				video.src = url;
				if (slide === this.slide && !this.paused && !document.hidden) await video.play();
			} catch (error) {
				// The still image behind it stays visible.
				if (error.name !== "AbortError") console.warn("[Discover Feed] canvas:", error.message);
			}
		}

		startVideo(slide) {
			if (!slide.video) this.prepareVideo(slide);
			else if (slide.video.src && !this.paused && !document.hidden) slide.video.play().catch(() => {});
		}

		releaseVideo(slide) {
			const { video } = slide;
			slide.video = null;
			if (!video) return;
			video.pause();
			video.removeAttribute("src");
			video.load();
		}

		async loadDetails(slide, visit) {
			const { item } = slide;
			const uris = [item.uri, ...item.artists.map((a) => a.uri)];
			const unknown = uris.filter((uri) => !this.saved.has(uri));
			if (unknown.length)
				Promise.resolve()
					.then(() => P.LibraryAPI.contains(...unknown))
					.then((states) => {
						unknown.forEach((uri, i) => this.saved.has(uri) || this.saved.set(uri, !!states[i]));
						this.paintAll();
					})
					.catch((error) => console.warn("[Discover Feed] library:", error));
			// Same as mobile: the count shows for a single artist only.
			if (item.artists.length !== 1) return;
			const artist = item.artists[0];
			if (!followerCache.has(artist.uri)) {
				await new Promise((resolve) => setTimeout(resolve, 200));
				if (this.closed || visit !== this.visit) return;
			}
			try {
				const count = await followers(artist.uri);
				if (count !== null) slide.count.textContent = `${shortCount(count)} follower${count === 1 ? "" : "s"}`;
			} catch {
				if (artist.listeners) slide.count.textContent = `${shortCount(artist.listeners)} monthly listeners`;
			}
		}

		tick(time) {
			if (this.closed) return;
			const { slide } = this;
			if (slide) {
				slide.bar.style.transform = `translateX(${(this.preview.progress - 1) * 100}%)`;
				if (this.preview.progress > 0.05) this.failures = 0;
				if (slide.bars.length && (!this.lastBars || time - this.lastBars > 33)) {
					this.lastBars = time;
					const playing = !this.paused && !this.preview.audio.paused;
					const bins = playing ? this.preview.spectrum() : null;
					slide.bars.forEach((bar, i) => {
						// Low notes sit next to the cover, higher ones further out.
						const band = i < 4 ? 3 - i : i - 4;
						const from = [1, 4, 10, 22][band];
						const to = [4, 10, 22, 48][band];
						let level = 0;
						if (bins) {
							for (let b = from; b < to; b++) level += bins[b];
							level = clamp((level / (to - from) / 255) * [0.9, 1, 1.15, 1.4][band], 0, 1) ** 1.5;
						}
						bar.style.clipPath = `inset(${(44 - level * 44).toFixed(1)}% 0 round 99px)`;
					});
				}
			}
			this.frame = requestAnimationFrame((t) => this.tick(t));
		}

		/* ---------- moving around ---------- */

		step(direction) {
			const { page } = this;
			const target = page.index + direction;
			if (target < 0 || target > page.items.length) return this.place(true);
			page.index = target;
			this.render();
			this.place(true);
			this.activate();
		}

		turn(direction) {
			const target = this.pageIndex + direction;
			if (target < 0 || target >= this.pages.length) return this.place(true);
			this.pageIndex = target;
			this.render();
			this.place(true);
			this.activate();
		}

		openTag(tag) {
			this.openPage(tagPage(tag));
		}

		// For feeds that are only found once this one is open.
		addPages(pages) {
			const fresh = pages.filter((page) => !this.pages.some((old) => old.uri === page.uri));
			this.pages.push(...fresh.slice(0, MAX_PAGES - this.pages.length));
			this.render();
			const neighbour = this.pages[this.pageIndex + 1];
			if (neighbour && !neighbour.items.length) this.fill(neighbour);
		}

		openPast(index) {
			const page = makePage("history", HISTORY_URI, "History");
			Object.assign(page, { items: [...history.items], index, visited: true, done: true });
			const old = this.pages.findIndex((p) => p.uri === HISTORY_URI);
			if (old < 0) return this.openPage(page);
			this.pages.splice(old, 1);
			if (old !== this.pageIndex) {
				if (old < this.pageIndex) this.pageIndex--;
				return this.openPage(page);
			}
			this.pages.splice(old, 0, page);
			this.render();
			this.place(false);
			this.activate();
		}

		/* Puts a feed next to the current one and turns to it. */
		openPage(page) {
			const existing = this.pages.findIndex((p) => p.uri === page.uri);
			if (existing === this.pageIndex) return;
			if (existing >= 0) {
				// Pages further than one step away are not drawn, so jump next to it first.
				const distance = existing - this.pageIndex;
				if (Math.abs(distance) > 1) {
					this.pageIndex = existing - Math.sign(distance);
					this.render();
					this.place(false);
					void this.strip.offsetWidth;
				}
				return this.turn(Math.sign(existing - this.pageIndex));
			}
			this.pages.splice(this.pageIndex + 1, 0, page);
			if (this.pages.length > MAX_PAGES) {
				if (this.pageIndex + 2 < this.pages.length) this.pages.pop();
				else {
					this.pages.shift();
					this.pageIndex--;
				}
			}
			this.render();
			this.place(false);
			void this.strip.offsetWidth;
			this.turn(1);
		}

		dragStart(event) {
			if (event.button !== 0 || this.drag || event.target.closest(".sf-menu")) return;
			this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, trail: [] };
			this.dragged = false;
		}

		dragMove(event) {
			const { drag } = this;
			if (!drag || event.pointerId !== drag.id) return;
			if (event.pointerType === "mouse" && !(event.buttons & 1)) return this.dragEnd(event, true);
			const dx = event.clientX - drag.x;
			const dy = event.clientY - drag.y;
			if (!drag.axis) {
				if (Math.hypot(dx, dy) < 8) return;
				drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
				this.dragged = true;
				this.closeMenu();
				this.stage.classList.add("sf-dragging");
			}
			const offset = drag.axis === "x" ? dx : dy;
			drag.trail.push([event.timeStamp, offset]);
			while (drag.trail.length > 2 && event.timeStamp - drag.trail[0][0] > 100) drag.trail.shift();
			const blocked =
				drag.axis === "x"
					? offset > 0
						? this.pageIndex === 0
						: this.pageIndex === this.pages.length - 1
					: offset > 0
						? this.page.index === 0
						: this.page.index >= this.page.items.length;
			const moved = blocked ? offset * 0.25 : offset;
			this.place(false, drag.axis === "x" ? moved : 0, drag.axis === "y" ? moved : 0);
		}

		dragEnd(event, cancelled) {
			const { drag } = this;
			if (!drag || event.pointerId !== drag.id) return;
			this.drag = null;
			this.stage.classList.remove("sf-dragging");
			if (!drag.axis) return;
			// The click that follows a drag is swallowed; without one, forget the drag.
			setTimeout(() => {
				this.dragged = false;
			}, 0);
			const horizontal = drag.axis === "x";
			const offset = horizontal ? event.clientX - drag.x : event.clientY - drag.y;
			const [startTime, startOffset] = drag.trail[0] ?? [event.timeStamp, offset];
			const speed = event.timeStamp > startTime ? (offset - startOffset) / (event.timeStamp - startTime) : 0;
			const far = Math.abs(offset) > (horizontal ? this.width : this.cardHeight) * 0.2;
			const flick = Math.abs(speed) > 0.45 && Math.sign(speed) === Math.sign(offset);
			if (cancelled || !(far || flick)) return this.place(true);
			const direction = offset < 0 ? 1 : -1;
			if (horizontal) this.turn(direction);
			else this.step(direction);
		}

		suppressClick(event) {
			if (!this.dragged) return;
			this.dragged = false;
			event.preventDefault();
			event.stopPropagation();
		}

		stageClick(event) {
			if (event.target.closest("button,.sf-menu,.sf-state")) return;
			if (this.menu) return this.closeMenu();
			if (!event.target.closest(".sf-info")) this.setPaused(!this.paused);
		}

		// One gesture moves one card: a mouse notch counts on its own, and the long tail a
		// trackpad sends after a swipe is ignored.
		wheel(event) {
			if (event.target.closest?.(".sf-menu")) return;
			event.preventDefault();
			if (event.ctrlKey || this.drag) return;
			const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
			const sideways = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
			const delta = (sideways ? event.deltaX || event.deltaY : event.deltaY) * unit;
			const size = Math.abs(delta);
			const state = (this.wheelState ??= { last: 0, locked: 0, size: 0, sum: 0 });
			const quiet = event.timeStamp - state.last > 120;
			const growing = size > state.size * 1.6 && size > 20;
			const notch = size >= 90;
			state.last = event.timeStamp;
			state.size = size;
			if (event.timeStamp < state.locked) return;
			if (quiet) state.sum = 0;
			else if (state.fired && !growing && !notch) return;
			state.fired = false;
			state.sum += delta;
			if (Math.abs(state.sum) < 30) return;
			const direction = Math.sign(state.sum);
			state.sum = 0;
			state.fired = true;
			state.locked = event.timeStamp + SLIDE_MS;
			if (sideways) this.turn(direction);
			else this.step(direction);
		}

		// Keys meant for the rest of Spotify: text boxes, sliders, its buttons and its open menus.
		elsewhere(event) {
			const { target } = event;
			if (this.root.contains(target)) return false;
			if (target?.isContentEditable || target?.closest?.("input, textarea, select, [role=slider]")) return true;
			if ((event.key === " " || event.key === "Enter") && target?.closest?.("button, a, [role=button]")) return true;
			return [...document.querySelectorAll("[role=menu], [role=dialog]")].some(
				(box) => !this.root.contains(box) && box.checkVisibility({ visibilityProperty: true })
			);
		}

		// Tab goes round inside the feed instead of on to the buttons hidden under it.
		tab(event) {
			const active = document.activeElement;
			const lost = !active || active === document.body; // the focused button left with its song
			if (!lost && !this.root.contains(active)) return;
			const buttons = [...(this.menu ?? this.root).querySelectorAll("button:not(:disabled), input, a[href]")].filter(
				(button) => button.tabIndex >= 0 && !button.closest("[inert]") && button.checkVisibility({ visibilityProperty: true })
			);
			const current = buttons.indexOf(active);
			if (!buttons.length) event.preventDefault();
			else if (lost || (event.shiftKey ? current <= 0 : current === buttons.length - 1)) {
				event.preventDefault();
				buttons.at(event.shiftKey ? -1 : 0).focus({ preventScroll: true });
			}
		}

		key(event) {
			if (event.ctrlKey || event.metaKey || event.altKey || this.elsewhere(event)) return;
			if (event.key === "Tab") return void this.tab(event);
			if (this.menu && event.key !== "Escape") {
				const field = this.menu.querySelector("input");
				if (field && field === event.target) {
					event.stopImmediatePropagation();
					if (event.isComposing || !["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) return;
					event.preventDefault();
					const rows = [...this.menu.querySelectorAll(".sf-list button")];
					if (event.key === "Enter") rows[0]?.click();
					else rows.at(event.key === "ArrowDown" ? 0 : -1)?.focus();
					return;
				}
				// Typing goes on in the search box from anywhere in the list.
				if (field && (event.key === "Backspace" || (event.key.length === 1 && event.key !== " "))) {
					event.stopImmediatePropagation();
					return field.focus({ preventScroll: true });
				}
				const buttons = [...this.menu.querySelectorAll("input, button:not([hidden])")];
				const current = buttons.indexOf(document.activeElement);
				if (event.key === "ArrowDown" || event.key === "ArrowRight") buttons[(current + 1) % buttons.length]?.focus();
				else if (event.key === "ArrowUp" || event.key === "ArrowLeft") buttons[(current - 1 + buttons.length) % buttons.length]?.focus();
				else if (event.key !== "Enter" && event.key !== " ") return;
				event.stopImmediatePropagation();
				if (event.key.startsWith("Arrow")) event.preventDefault();
				return;
			}
			const onButton = this.root.contains(event.target) && event.target.tagName === "BUTTON";
			if (onButton && (event.key === " " || event.key === "Enter")) return event.stopImmediatePropagation();
			const actions = {
				ArrowDown: () => this.step(1),
				ArrowUp: () => this.step(-1),
				ArrowRight: () => this.turn(1),
				ArrowLeft: () => this.turn(-1),
				" ": () => this.setPaused(!this.paused),
				m: () => this.toggleMute(),
				l: () => this.slide && this.toggleSave(this.slide),
				e: () => this.item && songOf(this.item) && this.openExplore(songOf(this.item)),
				g: () => this.openGenres(),
				h: () => this.openHistory(),
				r: () => this.toggleRepeat(),
				Escape: () => (this.menu ? this.closeMenu(true) : this.close()),
			};
			// On keyboards with another alphabet the letters go by their place.
			const letter = /^[ -~]$/.test(event.key) ? event.key : event.code.replace("Key", "");
			const action = actions[event.key.length === 1 ? letter.toLowerCase() : event.key];
			if (!action) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.repeat && !(event.key.startsWith("Arrow") && performance.now() - (this.lastKey ?? 0) > SLIDE_MS)) return;
			this.lastKey = performance.now();
			action();
		}

		keyUp(event) {
			if (event.key === " " && !this.elsewhere(event)) event.stopImmediatePropagation();
		}

		/* ---------- actions ---------- */

		updateMute() {
			const { muted } = this.preview;
			this.muteButton.innerHTML = svg(muted ? "muted" : "sound");
			this.muteButton.title = muted ? "Unmute" : "Mute";
			this.muteButton.setAttribute("aria-label", this.muteButton.title);
			this.muteButton.setAttribute("aria-pressed", String(muted));
		}

		toggleMute() {
			this.preview.muted = !this.preview.muted;
			Spicetify.LocalStorage.set(STORE_MUTED, String(this.preview.muted));
			this.preview.applyLevel();
			this.updateMute();
		}

		toggleRepeat() {
			this.repeat = !this.repeat;
			Spicetify.LocalStorage.set(STORE_REPEAT, String(this.repeat));
			this.paintAll();
			this.syncPlayback();
			notify(this.repeat ? "Repeats this song until you swipe" : "Goes to the next song by itself");
		}

		async setSaved(uris, value, done) {
			const before = uris.map((uri) => [uri, this.saved.get(uri)]);
			for (const uri of uris) this.saving.add(uri);
			for (const uri of uris) this.saved.set(uri, value);
			this.paintAll();
			try {
				await P.LibraryAPI[value ? "add" : "remove"]({ uris, silent: true });
				notify(done);
			} catch (error) {
				console.error("[Discover Feed]", error);
				for (const [uri, old] of before) {
					if (old === undefined) this.saved.delete(uri);
					else this.saved.set(uri, old);
				}
				if (!this.closed) this.paintAll();
				notify("That didn't work, try again", true);
			} finally {
				for (const uri of uris) this.saving.delete(uri);
			}
		}

		async toggleSave({ item }) {
			if (this.saving.has(item.uri)) return;
			const value = this.saved.get(item.uri) !== true;
			await this.setSaved([item.uri], value, value ? "Added to Liked Songs" : "Removed from Liked Songs");
		}

		async toggleFollow({ item }) {
			const all = item.artists.map((a) => a.uri);
			if (all.some((uri) => this.saving.has(uri))) return;
			const missing = all.filter((uri) => this.saved.get(uri) !== true);
			const names = item.artists.map((a) => a.name).join(", ");
			if (missing.length) await this.setSaved(missing, true, `Following ${names}`);
			else await this.setSaved(all, false, `Unfollowed ${names}`);
		}

		async copy(text) {
			try {
				await P.ClipboardAPI.copy(text);
			} catch {
				await navigator.clipboard.writeText(text);
			}
		}

		async share(item) {
			try {
				await this.copy(item.link);
				notify("Link copied to clipboard");
			} catch (error) {
				console.error("[Discover Feed]", error);
				notify("Couldn't copy the link", true);
			}
		}

		go(uri) {
			const match = /^spotify:(artist|album|track):(\w+)$/.exec(uri ?? "");
			if (!match) return;
			try {
				P.History.push(`/${match[1]}/${match[2]}`);
			} catch (error) {
				console.error("[Discover Feed]", error);
				return notify("Couldn't open that page", true);
			}
			this.close();
		}

		async playFull(item) {
			const { resumeMusic } = this;
			this.resumeMusic = false;
			this.close();
			try {
				await Spicetify.Player.playUri(item.uri);
			} catch (error) {
				console.error("[Discover Feed]", error);
				if (resumeMusic && !view) Spicetify.Player.play();
				notify("Couldn't play that song", true);
			}
		}

		async queue(item) {
			try {
				await Spicetify.addToQueue([{ uri: item.uri }]);
				notify("Added to queue");
			} catch (error) {
				console.error("[Discover Feed]", error);
				notify("Couldn't add to the queue", true);
			}
		}

		showMenu(entries) {
			this.closeMenu();
			this.menu = h("div", "sf-menu");
			this.menu.setAttribute("role", "menu");
			for (const [label, action] of entries) {
				const button = h("button", "", { type: "button", textContent: label, title: label });
				button.setAttribute("role", "menuitem");
				button.addEventListener("click", action);
				this.menu.append(button);
			}
			this.stage.append(this.menu);
			this.menu.querySelector("button")?.focus({ preventScroll: true });
			return this.menu;
		}

		// Someone on the keyboard goes back to the same button afterwards.
		rememberOpener() {
			const { activeElement } = document;
			this.opener = this.root.contains(activeElement) && activeElement.matches(":focus-visible") ? activeElement : null;
		}

		// Each menu's button also closes it again.
		startMenu(kind) {
			const same = this.menu && this.menuKind === kind;
			if (this.menu) this.closeMenu(true);
			if (same) return false;
			this.menuKind = kind;
			this.rememberOpener();
			return true;
		}

		openExplore(song) {
			if (!this.startMenu("explore")) return;
			const menu = this.showMenu([]);
			menu.classList.add("sf-explorer");
			menu.setAttribute("aria-label", `Explore ${song.artist.name}`);
			const tiles = exploreTiles(explorePages(song), (page) => {
				this.closeMenu(true);
				this.openPage(page);
			});
			for (const tile of tiles.children) tile.setAttribute("role", "menuitem");
			const row = genreRow(song, (tag) => {
				this.closeMenu(true);
				this.openTag(tag);
			});
			menu.append(h("h2", "", { textContent: `Explore ${song.artist.name}` }), tiles, row);
			tiles.firstChild.focus({ preventScroll: true });
		}

		openPanel(title) {
			const panel = this.showMenu([]);
			panel.classList.add("sf-panel");
			panel.setAttribute("role", "dialog");
			panel.setAttribute("aria-label", title);
			const top = h("div", "sf-top");
			top.append(h("h2", "", { textContent: title }));
			panel.append(top);
			return { panel, top };
		}

		// Thousands of rows at once would be slow, so more are added on the way down.
		fillList(list, rows) {
			let shown = 0;
			const more = () => {
				while (shown < rows.length && list.scrollHeight - list.scrollTop - list.clientHeight < 600) {
					list.append(...rows.slice(shown, shown + 60).map((row) => row()));
					shown += 60;
				}
			};
			list.replaceChildren();
			list.onscroll = more;
			list.scrollTop = 0;
			more();
		}

		openGenres() {
			if (!this.startMenu("genres")) return;
			const { panel } = this.openPanel("Genres");
			const box = h("div", "sf-search", { innerHTML: svg("search") });
			const count = genres.all.length;
			const field = h("input", "", {
				type: "text",
				placeholder: `Search ${count.toLocaleString("en-US")} genres`,
				maxLength: 60,
				spellcheck: false,
				autocomplete: "off",
			});
			field.setAttribute("aria-label", "Search genres");
			box.append(field);
			const list = h("div", "sf-list");
			panel.append(box, list);
			const heading = (text) => () => h("p", "", { textContent: text });
			const row = (tag) => () => {
				const button = h("button", "", { type: "button", textContent: `#${tag.title}`, title: `#${tag.title}` });
				button.addEventListener("click", () => {
					this.closeMenu(true);
					this.openTag(tag);
				});
				return button;
			};
			const update = () => {
				const found = genres.search(field.value).map(row);
				if (field.value.trim()) return this.fillList(list, found.length ? found : [heading("No genre with that name")]);
				const sections = [
					["This song", this.item?.genres ?? this.item?.tags ?? []],
					["For you", readTags().slice(0, 8)],
				];
				this.fillList(list, [
					...sections.flatMap(([title, tags]) => (tags.length ? [heading(title), ...tags.map(row)] : [])),
					heading("All genres"),
					...found,
				]);
			};
			field.addEventListener("input", update);
			update();
			field.focus({ preventScroll: true });
		}

		openHistory() {
			if (!this.startMenu("history")) return;
			const { panel, top } = this.openPanel("History");
			const list = h("div", "sf-list");
			panel.append(list);
			const empty = () => this.fillList(list, [() => h("p", "", { textContent: "Songs you swipe past show up here" })]);
			if (!history.items.length) return empty();
			const clear = h("button", "", { type: "button", textContent: "Clear" });
			clear.addEventListener("click", () => {
				if (clear.textContent === "Clear") return void (clear.textContent = "Clear all?");
				history.clear();
				clear.remove();
				empty();
				this.root.focus({ preventScroll: true });
			});
			top.append(clear);
			this.fillList(
				list,
				history.items.map((item, i) => () => {
					const names = item.artists.map((a) => a.name).join(", ");
					const button = h("button", "sf-past", { type: "button", title: `${item.name} - ${names}` });
					const text = h("span");
					text.append(h("b", "", { textContent: item.name }), h("small", "", { textContent: names }));
					button.append(item.thumb ? h("img", "", { src: item.thumb, alt: "", draggable: false, loading: "lazy" }) : h("i"), text);
					button.addEventListener("click", () => {
						this.closeMenu(true);
						this.openPast(i);
					});
					return button;
				})
			);
			list.querySelector("button")?.focus({ preventScroll: true });
		}

		toggleBackground(button) {
			this.background = !this.background;
			Spicetify.LocalStorage.set(STORE_BACKGROUND, String(this.background));
			button.setAttribute("aria-checked", String(this.background));
			this.syncPlayback();
		}

		openMenu(item) {
			if (!this.startMenu("options")) return;
			const then = (action) => () => {
				this.closeMenu(true);
				action();
			};
			this.showMenu([
				["Play full song", then(() => this.playFull(item))],
				["Add to queue", then(() => this.queue(item))],
				["Add to playlist", () => this.openPlaylists(item)],
				["Go to artist", then(() => this.go(item.artists[0]?.uri))],
				["Go to album", then(() => this.go(item.album))],
			]);
			const toggle = h("button", "sf-switch", {
				type: "button",
				title: "Keeps the feed playing while Spotify is minimized",
				onclick: () => this.toggleBackground(toggle),
			});
			toggle.setAttribute("role", "menuitemcheckbox");
			toggle.setAttribute("aria-checked", String(this.background));
			toggle.append(h("span", "", { textContent: "Play in background" }), h("i"));
			this.menu.append(h("div", "sf-line"), toggle);
		}

		async openPlaylists(item) {
			const menu = this.showMenu([]);
			menu.append(h("p", "", { textContent: "Loading playlists..." }));
			try {
				const contents = await P.RootlistAPI.getContents({ limit: 1000 });
				if (this.menu !== menu) return;
				const playlists = [];
				const collect = (items) => {
					for (const entry of items ?? [])
						if (entry.type === "folder") collect(entry.items);
						else if (entry.type === "playlist" && entry.canAdd) playlists.push(entry);
				};
				collect(contents.items);
				if (!playlists.length) return menu.replaceChildren(h("p", "", { textContent: "No playlists you can edit" }));
				this.showMenu(
					playlists.map((playlist) => [
						playlist.name,
						async () => {
							this.closeMenu(true);
							try {
								await P.PlaylistAPI.add(playlist.uri, [item.uri], { after: "end" });
								notify(`Added to ${playlist.name}`);
							} catch (error) {
								console.error("[Discover Feed]", error);
								notify(`Couldn't add to ${playlist.name}`, true);
							}
						},
					])
				);
			} catch (error) {
				console.error("[Discover Feed]", error);
				if (this.menu === menu) menu.replaceChildren(h("p", "", { textContent: "Couldn't load your playlists" }));
			}
		}

		toast(text, isError) {
			clearTimeout(this.toastTimer);
			this.toastBox.textContent = text;
			this.toastBox.className = `sf-toast sf-on${isError ? " sf-error" : ""}`;
			this.toastTimer = setTimeout(() => this.toastBox.classList.remove("sf-on"), 3000);
		}

		closeMenu(returnFocus) {
			if (!this.menu) return;
			this.menu.remove();
			this.menu = null;
			if (returnFocus) (this.opener?.isConnected ? this.opener : this.root).focus({ preventScroll: true });
		}

		close() {
			if (this.closed) return;
			this.closed = true;
			cancelAnimationFrame(this.frame);
			clearTimeout(this.toastTimer);
			for (const cleanup of this.cleanups) cleanup();
			for (const slide of this.slides.values()) this.releaseVideo(slide);
			this.preview.close();
			for (const [key, entry] of [...canvasCache]) dropCanvas(key, entry);
			if (this.root) {
				this.root.classList.remove("sf-open");
				this.root.inert = true;
				setTimeout(() => this.root.remove(), 200);
			}
			if (this.previousFocus?.isConnected) this.previousFocus.focus?.({ preventScroll: true });
			if (this.resumeMusic) {
				resuming = performance.now() + 1500;
				Spicetify.Player.play();
			}
			if (view === this) view = null;
			// Not when another feed takes its place.
			setTimeout(() => view || nowPlayingCard?.refresh());
		}
	}

	/* ---------- entry points ---------- */

	function refreshTags() {
		return personalTags()
			.then((tags) => {
				if (tags.length >= 3) Spicetify.LocalStorage.set(STORE_TAGS, JSON.stringify(tags));
				return tags;
			})
			.catch((error) => {
				console.warn("[Discover Feed] hashtags:", error);
				return [];
			});
	}

	// Only the latest request may open a feed.
	let opens = 0;
	const setBusy = (busy) => {
		if (topbarButton) topbarButton.disabled = busy;
	};
	const stopListening = onNavigate(() => {
		// Whoever moved on to another page doesn't want it to pop up there.
		opens++;
		setBusy(false);
	});

	function openView(...args) {
		try {
			view = new FeedView(...args);
		} catch (error) {
			view = null;
			console.error("[Discover Feed]", error);
			notify("Discover Feed doesn't work with this Spotify version yet", true);
		}
	}

	async function openHome() {
		const turn = ++opens;
		if (view) return view.close();
		const saved = readTags();
		const fresh = refreshTags();
		if (saved.length) {
			openView(pickTags(saved).map(tagPage));
			return;
		}
		setBusy(true);
		const limit = new Promise((resolve) => setTimeout(resolve, 6000, []));
		const tags = await Promise.race([fresh, limit]);
		setBusy(false);
		if (turn === opens) openView(pickTags(tags.length ? tags : FALLBACK_TAGS).map(tagPage));
	}

	// The music waits for the last feed to close, not for this one to take its place.
	function replaceView(pages, start) {
		const resumeMusic = view?.resumeMusic;
		if (view) view.resumeMusic = false;
		view?.close();
		openView(pages, resumeMusic, start);
	}

	// Three feeds around the song, then one for each of its own hashtags.
	function openExplore(song, first) {
		opens++;
		const pages = [...explorePages(song), ...(song.tags ?? []).map(tagPage)];
		replaceView(pages, Math.max(0, pages.findIndex((page) => page.uri === first)));
		if (song.checked) return;
		const opened = view;
		songTags(song)
			.then((tags) => opened && opened === view && opened.addPages(tags.map(tagPage)))
			.catch(() => {});
	}

	async function openSong(uri) {
		const turn = ++opens;
		let song;
		try {
			const [track] = (await query("decorateContextTracks", { uris: [uri] })).tracks ?? [];
			const artists = (track?.artists?.items ?? []).map((a) => ({ uri: a.uri, name: a.profile?.name }));
			song = songOf({ uri, name: track?.name, artists, album: track?.albumOfTrack?.uri });
		} catch (error) {
			console.error("[Discover Feed]", error);
			if (turn === opens) notify("Couldn't load the feed, try again", true);
			return;
		}
		if (turn !== opens) return;
		if (song) openExplore(song, `swipe-feed:radio:${uri}`);
		else notify("No feed for this one");
	}

	async function openEntity([uri]) {
		if (uri.startsWith("spotify:track:")) return openSong(uri);
		const turn = ++opens;
		const [, type, id] = uri.split(":");
		const page = makePage("entity", `spotify:watch-feed:${type}:${id}`, "");
		await loadMore(page);
		if (turn !== opens) return;
		if (page.error && !page.items.length) return notify("Couldn't load the feed, try again", true);
		if (!page.items.length) return notify("No feed for this one");
		const [first] = page.items;
		if (type === "artist") page.title = page.items.flatMap((i) => i.artists).find((a) => a.uri === uri)?.name ?? "";
		else if (type === "album") page.title = first.albumName;
		else {
			const details = await Promise.resolve()
				.then(() => P.PlaylistAPI.getMetadata(uri))
				.catch(() => null);
			page.title = details?.name ?? "";
		}
		if (turn !== opens) return;
		page.title ||= "Discover Feed";
		const tags = new Map(page.items.flatMap((i) => i.tags).map((t) => [t.uri, t]));
		replaceView([page, ...[...tags.values()].slice(0, 6).map(tagPage)], 0);
	}

	/* ---------- now playing card ---------- */

	// The "Explore" card under the song in the Now Playing view, where mobile has it too.
	class NowPlayingCard {
		constructor() {
			this.element = h("section", "sf-explorer sf-nowcard", { hidden: true });
			this.heading = h("h2");
			this.tiles = h("div");
			this.genres = h("div");
			this.element.append(h("style", "", { textContent: CARD_CSS }), this.heading, this.tiles, this.genres);
			this.visible = false;
			this.song = null;
			this.onSong = () => this.update();
			this.onShown = () => this.fill();
			Spicetify.Player.addEventListener("songchange", this.onSong);
			document.addEventListener("visibilitychange", this.onShown);
			// Songs are only looked up while the card can be seen.
			this.sight = new IntersectionObserver((entries) => {
				this.visible = entries.at(-1).isIntersecting;
				this.fill();
			});
			this.sight.observe(this.element);
			// Spotify builds the side panel anew when it opens or changes.
			this.changes = new MutationObserver(() => {
				this.pending ??= requestAnimationFrame(() => {
					this.pending = null;
					this.mount();
				});
			});
			this.mount();
		}

		mount() {
			const sidebar = document.querySelector(".Root__right-sidebar");
			const container = document.querySelector(".Root__top-container");
			if (sidebar !== this.sidebar || container !== this.container) {
				Object.assign(this, { sidebar, container });
				this.changes.disconnect();
				if (sidebar) this.changes.observe(sidebar, { childList: true, subtree: true });
				this.changes.observe(container ?? document.body, { childList: true });
			}
			const info = sidebar?.querySelector(".main-nowPlayingView-contextItemInfo");
			const panel = info?.parentElement ?? sidebar?.querySelector(".main-nowPlayingView-panel");
			if (!panel) this.element.remove();
			else if (this.element.parentElement !== panel) {
				if (info) info.after(this.element);
				else panel.append(this.element);
			}
			// No songchange comes for the paused song that Spotify starts with.
			this.update();
		}

		update() {
			const song = songOf(Spicetify.Player.data?.item);
			if (song && song.uri === this.song?.uri) return;
			this.song = song;
			this.filled = false;
			this.element.hidden = !song;
			clearTimeout(this.timer);
			if (!song) return;
			this.heading.textContent = this.heading.title = `Explore ${song.artist.name}`;
			const blank = h("div", "sf-tiles");
			for (let i = 0; i < 3; i++) blank.append(h("button", "sf-tile", { type: "button", disabled: true }));
			this.show(blank, h("div"));
			// Skipping through songs only looks up the one it stops at.
			this.ready = false;
			this.timer = setTimeout(() => {
				this.ready = true;
				this.fill();
			}, 400);
		}

		fill() {
			const { song } = this;
			if (!song || !this.ready || this.filled || !this.visible || document.hidden) return;
			this.filled = true;
			const open = ({ uri }) => openExplore(song, uri);
			this.show(exploreTiles(explorePages(song), open), genreRow(song, open));
		}

		show(tiles, row) {
			this.tiles.replaceWith(tiles);
			this.genres.replaceWith(row);
			Object.assign(this, { tiles, genres: row });
		}

		// After a visit the tiles get new songs.
		refresh() {
			this.filled = false;
			this.fill();
		}

		destroy() {
			this.song = null;
			Spicetify.Player.removeEventListener("songchange", this.onSong);
			document.removeEventListener("visibilitychange", this.onShown);
			clearTimeout(this.timer);
			cancelAnimationFrame(this.pending);
			this.sight.disconnect();
			this.changes.disconnect();
			this.element.remove();
		}
	}

	const topbarButton = attempt(
		"top bar button",
		() => new Spicetify.Topbar.Button("Discover Feed", svg("feed", 16, 16), () => openHome(), false)
	);
	const menuItem = attempt("menu", () => {
		const item = new Spicetify.ContextMenu.Item(
			"Open Discover Feed",
			(uris) => openEntity(uris),
			(uris) => uris.length === 1 && /^spotify:(artist|album|playlist|track):\w+$/.test(uris[0]),
			svg("feed", 16, 16)
		);
		item.register();
		return item;
	});
	const nowPlayingCard = attempt("now playing card", () => new NowPlayingCard());

	globalThis.__swipeFeed = {
		open: openHome,
		openEntity: (uri) => openEntity([uri]),
		get view() {
			return view;
		},
		// For other extensions, such as Discord Status. Keep these names.
		get current() {
			if (!view || view.closed) return null;
			const { page, item, paused } = view;
			return {
				feed: page.kind === "tag" ? `#${page.title}` : page.title,
				paused,
				song: item && {
					uri: item.uri,
					name: item.name,
					artists: item.artists.map(({ uri, name }) => ({ uri, name })),
					album: { uri: item.album, name: item.albumName },
					cover: item.cover,
				},
			};
		},
		destroy() {
			opens++;
			genreFinder.stop();
			nowPlayingCard?.destroy();
			view?.close();
			menuItem?.deregister();
			stopListening();
			if (!topbarButton) return;
			// Spicetify puts every top bar button back after each page change, so it also has to stay hidden.
			topbarButton.tippy?.destroy();
			topbarButton.onClick = () => {};
			topbarButton.element.style.display = "none";
			topbarButton.element.remove();
		},
	};
})();
