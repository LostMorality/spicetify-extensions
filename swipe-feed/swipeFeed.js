// NAME: Swipe Feed
// AUTHOR: Pops
// DESCRIPTION: The swipeable hashtag feed from the Spotify mobile app, on desktop.

(async function swipeFeed() {
	"use strict";

	// The feed can't do without these. A Spotify update can take the others away for a while, so they
	// only get a moment to show up, and then just the part that uses them is missing.
	const needed = () =>
		globalThis.Spicetify?.Platform &&
		Spicetify.GraphQL?.Request &&
		Spicetify.Player?.addEventListener &&
		Spicetify.LocalStorage &&
		document.body;
	const wanted = () =>
		Spicetify.Platform.History &&
		Spicetify.Platform.LibraryAPI &&
		Spicetify.Topbar?.Button &&
		Spicetify.ContextMenu?.Item;
	const started = performance.now();
	let warned = false;
	for (;;) {
		const waited = performance.now() - started;
		if (needed() && (wanted() || waited > 20000)) break;
		if (waited > 60000 && !warned) {
			warned = true;
			console.warn("[Swipe Feed] Spicetify is missing something the feed needs");
			globalThis.Spicetify?.showNotification?.("Swipe Feed doesn't work with this Spotify version yet", true);
		}
		await new Promise((resolve) => setTimeout(resolve, warned ? 2000 : 100));
	}

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__swipeFeed?.destroy();

	const STORE_TAGS = "swipe-feed:tags";
	const STORE_MUTED = "swipe-feed:muted";
	const STORE_BACKGROUND = "swipe-feed:background";
	const STORE_HEARD = "swipe-feed:heard";
	const HEARD_KEEP = 2000;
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

	const FALLBACK_TAGS = [
		["80s pop", "37i9dQZF1F4AnpvdQKCKec"],
		["r&b", "37i9dQZF1F4BNbTKnaFBL0"],
		["phonk", "37i9dQZF1F4AjeVOIoyBaD"],
		["funk", "37i9dQZF1F4CvTkCN2jbhY"],
		["70s disco", "37i9dQZF1F4yO64jnYKyH0"],
		["soul", "37i9dQZF1F4AGn4AzSSRWN"],
	].map(([title, id]) => ({ title, uri: `spotify:watch-feed:discovery-feed:${id}` }));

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
.sf-info{position:absolute;left:0;right:0;bottom:0;padding:0 calc(var(--sf-u)*8px) calc(var(--sf-u)*9px)}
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
.sf-taglist{display:flex;min-width:0;overflow:hidden;gap:calc(var(--sf-u)*18px);padding-left:calc(var(--sf-u)*4px)}
.sf-root .sf-tag{font-size:calc(var(--sf-u)*13.5px);font-weight:700;white-space:nowrap;line-height:2;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis}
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
.sf-progress{height:3px;margin:calc(var(--sf-u)*10px) calc(var(--sf-u)*22px) 0;border-radius:9px;background:rgba(255,255,255,.35);overflow:hidden}
.sf-progress i{display:block;height:100%;background:#fff;border-radius:9px;transform:translateX(-100%)}
.sf-paused{position:absolute;left:50%;top:44%;width:calc(var(--sf-u)*72px);height:calc(var(--sf-u)*72px);margin:calc(var(--sf-u)*-36px);display:grid;place-items:center;border-radius:50%;background:rgba(0,0,0,.55);opacity:0;transform:scale(.8);transition:.15s ease;pointer-events:none}
.sf-paused svg{width:50%;height:50%}
.sf-slide.sf-active.sf-is-paused .sf-paused{opacity:1;transform:none}
.sf-head{position:absolute;left:0;right:0;top:0;padding:calc(var(--sf-u)*12px) calc(var(--sf-u)*16px);display:grid;grid-template-columns:calc(var(--sf-u)*36px) 1fr calc(var(--sf-u)*36px);align-items:center;pointer-events:none;z-index:2}
.sf-head button{pointer-events:auto}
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
			console.warn(`[Swipe Feed] ${what}:`, error);
			return null;
		}
	}
	const onNavigate = (handler) => attempt("navigation", () => P.History.listen(handler)) ?? (() => {});

	let view = null;
	let resuming = 0; // the music was told to go on, but Spotify may not report it as playing yet
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
	const h = (tag, className, props) => Object.assign(document.createElement(tag), className && { className }, props);
	// Spotify draws its own notifications underneath the feed, so an open feed shows them itself.
	const notify = (text, isError) => (view ? view.toast(text, isError) : Spicetify.showNotification(text, !!isError));
	const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
	const idOf = (uri) => uri.split("?")[0].split(":").pop();

	/* ---------- data ---------- */

	const foundHashes = new Map();

	function definition(name) {
		const known = Spicetify.GraphQL.Definitions?.[name] ?? { name, operation: "query", sha256Hash: QUERY_HASHES[name], value: null };
		return foundHashes.has(name) ? { ...known, sha256Hash: foundHashes.get(name) } : known;
	}

	// Without a connection Spotify leaves a request hanging, so each one gets a time limit.
	function timed(name, request) {
		let timer;
		const limit = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error(`${name} took too long`)), 12000);
		});
		return Promise.race([request, limit]).finally(() => clearTimeout(timer));
	}

	// Spotify's own files name the queries this version uses. They are only read when the server
	// no longer knows the one above.
	async function findHashes() {
		const missing = new Map(
			Object.keys(QUERY_HASHES).map((name) => [name, new RegExp(`"${name}","query","([0-9a-f]{64})"`)])
		);
		const main = [...document.scripts].map((script) => script.src).filter((src) => src.startsWith(`${location.origin}/`));
		const files = new Set([...main, "/xpui.js"]);
		const listed = files.size;
		// The main file has one long list with the names of all the others, which are added while this goes on.
		for (const file of files) {
			const text = await fetch(file)
				.then((response) => (response.ok ? response.text() : ""))
				.catch(() => "");
			for (const [name, pattern] of missing) {
				const hash = pattern.exec(text)?.[1];
				if (!hash) continue;
				foundHashes.set(name, hash);
				missing.delete(name);
			}
			if (!missing.size) return;
			if (files.size > listed) continue;
			const lists = text.match(/(?:\d+:"[\w-]+",){20,}/g) ?? [];
			const names = lists.flatMap((list) => [...list.matchAll(/:"([\w-]+)"/g)].map(([, found]) => found));
			const likely = (found) => /watch-?feed/i.test(found);
			names.sort((x, y) => likely(y) - likely(x));
			for (const found of names.slice(0, 600)) files.add(`/${found}.js`);
		}
	}

	let hashSearch = null;

	async function query(name, variables) {
		let used;
		const send = () => {
			used = definition(name);
			return timed(name, Spicetify.GraphQL.Request(used, variables));
		};
		const outdated = (problem) => /persisted|fallback/i.test(`${problem?.name} ${problem?.message}`);
		let response = await send().catch((error) => {
			if (!outdated(error)) throw error;
			return { errors: [error] };
		});
		if (!response?.data && response?.errors?.some(outdated)) {
			hashSearch ??= findHashes();
			await hashSearch;
			if (foundHashes.has(name) && foundHashes.get(name) !== used.sha256Hash) response = await send();
		}
		if (!response?.data) throw new Error(response?.errors?.[0]?.message ?? `${name} returned nothing`);
		return response.data;
	}

	let countryPromise;
	function userCountry() {
		countryPromise ??= (async () => {
			try {
				const user = await P.UserAPI?.getUser?.();
				const fromUser = user?.country ?? user?.market;
				if (/^[A-Z]{2}$/.test(fromUser ?? "")) return fromUser;
				const state = await P.ProductStateAPI?.getValues?.();
				if (/^[A-Z]{2}$/.test(state?.country ?? "")) return state.country;
			} catch {}
			return /^[A-Z]{2}$/.test(P.initialProductState?.country ?? "") ? P.initialProductState.country : "US";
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
					console.warn("[Swipe Feed] can't remember this song:", error.message);
				}
			},
			oldestFirst(items) {
				const order = new Map([...ids].map((id, i) => [id, i]));
				const rank = (item) => order.get(idOf(item.uri)) ?? -1;
				return items.sort((a, b) => rank(a) - rank(b));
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

	// Spotify keeps a playlist of similar songs for every artist and song.
	async function fetchRadio(seed) {
		const found = await timed("radio", Spicetify.CosmosAsync.get(`${RADIO_HOST}/${seed}?response-format=json`));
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
				console.error("[Swipe Feed]", error);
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

	const songOf = (item) => {
		const artist = item?.artists?.[0];
		const usable = /^spotify:track:\w+$/.test(item?.uri ?? "") && /^spotify:artist:\w+$/.test(artist?.uri ?? "");
		return usable && item.name && artist.name ? { uri: item.uri, name: item.name, artist } : null;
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
			this.root.setAttribute("aria-label", "Swipe Feed");
			this.style = h("style", "", { textContent: CSS });
			this.backdrop = h("div", "sf-backdrop");
			this.stage = h("div", "sf-stage");
			this.strip = h("div", "sf-strip");

			const head = h("div", "sf-head");
			this.backButton = this.button("sf-round", "back", "Close", () => this.close());
			this.backButton.style.margin = "0";
			const titleBox = h("div", "sf-titlebox");
			this.dots = h("div", "sf-dots");
			this.title = h("div", "sf-title");
			this.title.setAttribute("aria-live", "polite");
			titleBox.append(this.dots, this.title);
			this.muteButton = this.button("sf-round", "sound", "Mute", () => this.toggleMute());
			head.append(this.backButton, titleBox, this.muteButton);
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
					if (old && old.item !== item) {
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
				if (Math.abs(this.pages.indexOf(page) - this.pageIndex) > 1) {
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
			this.title.textContent = page.kind === "tag" ? `#${page.title}` : page.title;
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
			const tagList = h("div", "sf-taglist");
			for (const tag of item.tags.filter((t) => t.uri !== page.uri).slice(0, 3)) {
				const button = h("button", "sf-tag", { type: "button", textContent: `#${tag.title}`, title: `#${tag.title}` });
				button.addEventListener("click", () => this.openTag(tag));
				tagList.append(button);
			}
			slide.more = this.button("sf-round", "more", "More options", () => this.openMenu(item));
			slide.more.setAttribute("aria-haspopup", "menu");
			tagRow.append(tagList);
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
			info.append(artistRow, tagRow, card, progress);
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
				this.backdrop.style.backgroundColor = item.colour;
				this.preview.load(item.preview);
				this.syncPlayback();
				if (!document.hidden) this.startVideo(slide);
				this.loadDetails(slide, visit);
				this.preview.prepare(page.items[page.index + 1]?.preview);
				const upcoming = this.slides.get(`${page.uri}|${page.index + 1}`);
				if (upcoming && !document.hidden) this.prepareVideo(upcoming);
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
			// Nothing came. In the background nobody is there to swipe on.
			if (document.hidden && this.background && !this.paused) this.nextPlayable();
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
			// On screen a preview repeats until the next swipe. With nobody there to swipe, it moves on.
			this.preview.audio.loop = !hidden;
			slide?.element.classList.toggle("sf-is-paused", this.paused);
			if (shouldPlay) {
				this.preview.play().catch((error) => {
					console.error("[Swipe Feed]", error);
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
			if (this.closed || this.paused || !this.item || !document.hidden) return;
			this.failures = 0;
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
			this.pageIndex = this.pages.indexOf(next);
			this.render();
			this.place(false);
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
				console.warn("[Swipe Feed] canvas:", error.message);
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
				if (error.name !== "AbortError") console.warn("[Swipe Feed] canvas:", error.message);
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
					.catch((error) => console.warn("[Swipe Feed] library:", error));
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
			this.openPage(makePage("tag", tag.uri, tag.title));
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
			const buttons = [...(this.menu ?? this.root).querySelectorAll("button:not(:disabled), a[href]")].filter(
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
				const buttons = [...this.menu.querySelectorAll("button:not([hidden])")];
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

		async setSaved(uris, value, done) {
			const before = uris.map((uri) => [uri, this.saved.get(uri)]);
			for (const uri of uris) this.saving.add(uri);
			for (const uri of uris) this.saved.set(uri, value);
			this.paintAll();
			try {
				await P.LibraryAPI[value ? "add" : "remove"]({ uris, silent: true });
				notify(done);
			} catch (error) {
				console.error("[Swipe Feed]", error);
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
				console.error("[Swipe Feed]", error);
				notify("Couldn't copy the link", true);
			}
		}

		go(uri) {
			const match = /^spotify:(artist|album|track):(\w+)$/.exec(uri ?? "");
			if (!match) return;
			try {
				P.History.push(`/${match[1]}/${match[2]}`);
			} catch (error) {
				console.error("[Swipe Feed]", error);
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
				console.error("[Swipe Feed]", error);
				if (resumeMusic && !view) Spicetify.Player.play();
				notify("Couldn't play that song", true);
			}
		}

		async queue(item) {
			try {
				await Spicetify.addToQueue([{ uri: item.uri }]);
				notify("Added to queue");
			} catch (error) {
				console.error("[Swipe Feed]", error);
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

		openExplore(song) {
			const open = this.menu?.classList.contains("sf-explorer");
			if (this.menu) this.closeMenu(true);
			if (open) return;
			this.rememberOpener();
			const menu = this.showMenu([]);
			menu.classList.add("sf-explorer");
			menu.setAttribute("aria-label", `Explore ${song.artist.name}`);
			const tiles = exploreTiles(explorePages(song), (page) => {
				this.closeMenu(true);
				this.openPage(page);
			});
			for (const tile of tiles.children) tile.setAttribute("role", "menuitem");
			menu.append(h("h2", "", { textContent: `Explore ${song.artist.name}` }), tiles);
			tiles.firstChild.focus({ preventScroll: true });
		}

		toggleBackground(button) {
			this.background = !this.background;
			Spicetify.LocalStorage.set(STORE_BACKGROUND, String(this.background));
			button.setAttribute("aria-checked", String(this.background));
			this.syncPlayback();
		}

		openMenu(item) {
			const open = this.menu && !this.menu.classList.contains("sf-explorer");
			if (this.menu) this.closeMenu(true);
			if (open) return;
			this.rememberOpener();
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
								console.error("[Swipe Feed]", error);
								notify(`Couldn't add to ${playlist.name}`, true);
							}
						},
					])
				);
			} catch (error) {
				console.error("[Swipe Feed]", error);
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
				console.warn("[Swipe Feed] hashtags:", error);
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
			console.error("[Swipe Feed]", error);
			notify("Swipe Feed doesn't work with this Spotify version yet", true);
		}
	}

	async function openHome() {
		const turn = ++opens;
		if (view) return view.close();
		const saved = readTags();
		const fresh = refreshTags();
		if (saved.length) {
			openView(pickTags(saved).map((t) => makePage("tag", t.uri, t.title)));
			return;
		}
		setBusy(true);
		const limit = new Promise((resolve) => setTimeout(resolve, 6000, []));
		const tags = await Promise.race([fresh, limit]);
		setBusy(false);
		if (turn === opens) openView(pickTags(tags.length ? tags : FALLBACK_TAGS).map((t) => makePage("tag", t.uri, t.title)));
	}

	// The music waits for the last feed to close, not for this one to take its place.
	function replaceView(pages, start) {
		const resumeMusic = view?.resumeMusic;
		if (view) view.resumeMusic = false;
		view?.close();
		openView(pages, resumeMusic, start);
	}

	function openExplore(song, start) {
		opens++;
		replaceView(explorePages(song), start);
	}

	async function openSong(uri) {
		const turn = ++opens;
		let song;
		try {
			const [track] = (await query("decorateContextTracks", { uris: [uri] })).tracks ?? [];
			const artists = (track?.artists?.items ?? []).map((a) => ({ uri: a.uri, name: a.profile?.name }));
			song = songOf({ uri, name: track?.name, artists });
		} catch (error) {
			console.error("[Swipe Feed]", error);
			if (turn === opens) notify("Couldn't load the feed, try again", true);
			return;
		}
		if (turn !== opens) return;
		if (song) openExplore(song, 2);
		else notify("No swipe feed for this one");
	}

	async function openEntity([uri]) {
		if (uri.startsWith("spotify:track:")) return openSong(uri);
		const turn = ++opens;
		const [, type, id] = uri.split(":");
		const page = makePage("entity", `spotify:watch-feed:${type}:${id}`, "");
		await loadMore(page);
		if (turn !== opens) return;
		if (page.error && !page.items.length) return notify("Couldn't load the feed, try again", true);
		if (!page.items.length) return notify("No swipe feed for this one");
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
		page.title ||= "Swipe Feed";
		const tags = new Map(page.items.flatMap((i) => i.tags).map((t) => [t.uri, t]));
		replaceView([page, ...[...tags.values()].slice(0, 6).map((t) => makePage("tag", t.uri, t.title))], 0);
	}

	/* ---------- now playing card ---------- */

	// The "Explore" card under the song in the Now Playing view, where mobile has it too.
	class NowPlayingCard {
		constructor() {
			this.element = h("section", "sf-explorer sf-nowcard", { hidden: true });
			this.heading = h("h2");
			this.element.append(h("style", "", { textContent: CARD_CSS }), this.heading, h("div"));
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
			this.element.lastChild.replaceWith(blank);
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
			const pages = explorePages(song);
			this.element.lastChild.replaceWith(exploreTiles(pages, (page) => openExplore(song, pages.indexOf(page))));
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
		() => new Spicetify.Topbar.Button("Swipe Feed", svg("feed", 16, 16), () => openHome(), false)
	);
	const menuItem = attempt("menu", () => {
		const item = new Spicetify.ContextMenu.Item(
			"Open Swipe Feed",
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
