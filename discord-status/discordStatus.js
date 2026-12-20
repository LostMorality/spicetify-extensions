// NAME: Discord Status
// AUTHOR: Pops
// DESCRIPTION: Shows your song on Discord with cover, links and time bar, and when you browse the Discover Feed. Windows only, uses a small helper.

(async function discordStatus() {
	"use strict";

	// A Spotify update can take the button's place away for a while. It gets a moment to show up,
	// and then the rest starts without it.
	const needed = () =>
		globalThis.Spicetify?.Player?.addEventListener && Spicetify.LocalStorage && Spicetify.showNotification && document.body;
	const started = performance.now();
	let warned = false;
	for (;;) {
		const waited = performance.now() - started;
		if (needed() && (Spicetify.Topbar?.Button || waited > 20000)) break;
		if (waited > 60000 && !warned) {
			warned = true;
			console.warn("[Discord Status] Spicetify is missing something the status needs");
			globalThis.Spicetify?.showNotification?.("Discord Status doesn't work with this Spotify version yet", true);
		}
		await new Promise((resolve) => setTimeout(resolve, warned ? 2000 : 100));
	}

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__discordStatus?.destroy();

	const APP = "1584025066138767394"; // the Discord application named "Spotify"; its ID is public
	const LOGO = "spotify"; // the picture uploaded there, for songs without a cover
	const PORTS = [47923, 47924, 47925]; // the helper takes the first free one
	const HELPER_VERSION = "1.0.2";
	const HELPER_URL =
		"https://github.com/LostMorality/spicetify-extensions/releases/latest/download/DiscordStatus.exe";
	const STORE = "discord-status:settings";
	const IS_WINDOWS = /Windows/i.test(navigator.userAgent);
	const LISTENING = 2;
	const MEMBER_LIST = { app: 0, artist: 1, song: 2 }; // Discord's numbers for which line stands under the name

	const { Player } = Spicetify;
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

	// Keeps one missing part of Spotify from taking everything else with it. Says so only once.
	const told = new Set();
	function attempt(what, action) {
		try {
			return action();
		} catch (error) {
			if (!told.has(what)) console.warn(`[Discord Status] ${what}:`, error);
			told.add(what);
			return null;
		}
	}

	/* ---------- settings ---------- */

	const settings = { enabled: true, feed: true, paused: false, link: true, list: "song", welcomed: false, setup: 0 };
	try {
		const saved = JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}");
		for (const key of Object.keys(settings))
			if (typeof settings[key] === "boolean" && typeof saved[key] === "boolean") settings[key] = saved[key];
		if (Object.hasOwn(MEMBER_LIST, saved.list)) settings.list = saved.list;
		if (Number.isFinite(saved.setup)) settings.setup = saved.setup;
	} catch {
		// Unreadable settings fall back to the defaults.
	}

	const keepSettings = () => attempt("settings", () => Spicetify.LocalStorage.set(STORE, JSON.stringify(settings)));

	function saveSettings(change) {
		Object.assign(settings, change);
		keepSettings();
		update(0);
		render();
	}

	/* ---------- what is on right now ---------- */

	const names = (artists) =>
		(Array.isArray(artists) ? artists : [])
			.map((artist) => artist?.name)
			.filter(Boolean)
			.join(", ");

	// Only Spotify's public pages. Local files have none.
	function link(uri) {
		const [, type, id] = /^spotify:(track|episode|album|artist|show):(\w+)$/.exec(uri ?? "") ?? [];
		return id && `https://open.spotify.com/${type}/${id}`;
	}

	function picture(image) {
		const [, id] = /^spotify:image:(\w+)$/.exec(image ?? "") ?? [];
		const url = id ? `https://i.scdn.co/image/${id}` : image;
		return typeof url === "string" && /^https:\/\//.test(url) && url.length <= 256 ? url : undefined;
	}

	// Nothing is shown before Spotify has said whether this is a private session. If it never says,
	// the status comes up after a few seconds.
	let secret = true;
	const unknown = setTimeout(() => setSecret(false), 5000);
	cleanup.push(() => clearTimeout(unknown));

	function setSecret(value) {
		clearTimeout(unknown);
		secret = value;
		if (!destroyed) update(0);
	}

	// Spotify also says so at the top of its window, which still counts if the signal above ever goes away.
	function badge() {
		const text = Spicetify.Platform.Translations?.["private-session.badge"] || "Private session";
		return [...document.querySelectorAll("button")].some((one) => one.textContent.trim() === text);
	}

	const isPrivate = () => secret || attempt("private session badge", badge) === true;

	function playing() {
		const { data } = Player;
		const item = data?.item;
		if (!item?.uri || item.type === "ad" || item.uri.startsWith("spotify:ad:") || item.provider === "ad") return null;
		const details = item.metadata ?? {};
		const covers = item.album?.images ?? item.images ?? [];
		const artists = names(item.artists) || details.artist_name || item.show?.name || details.album_title || "";
		const name = item.name || details.title;
		if (!name) return null;
		const duration = Number(item.duration?.milliseconds ?? Player.getDuration());
		const position = Number(Player.getProgress());
		const speed = Number(data.speed) > 0 ? Number(data.speed) : 1;
		return {
			uri: item.uri,
			name,
			artists,
			artistLink: link(item.artists?.[0]?.uri),
			album: item.album?.name || details.album_title || "",
			albumLink: link(item.album?.uri ?? details.album_uri),
			cover: [details.image_xlarge_url, details.image_large_url, details.image_url, ...covers.map((image) => image?.url)]
				.map(picture)
				.find(Boolean),
			paused: !Player.isPlaying(),
			start: Date.now() - position / speed,
			length: duration > 0 ? duration / speed : 0,
		};
	}

	let feedSince = 0;

	function browsing() {
		const current = globalThis.__swipeFeed?.current;
		if (!current) {
			feedSince = 0;
			return null;
		}
		feedSince ||= Date.now();
		return current;
	}

	/* ---------- the card ---------- */

	// Discord wants 2 to 128 characters.
	function line(text) {
		const letters = [...String(text ?? "").replace(/\s+/g, " ").trim()];
		if (!letters.length) return undefined;
		let short = letters.join("");
		if (short.length > 128) {
			while (letters.join("").length > 127) letters.pop();
			short = `${letters.join("")}…`;
		}
		return short.length < 2 ? `${short}\u200b` : short;
	}

	function card() {
		if (!settings.enabled || isPrivate()) return null;
		const feed = attempt("Discover Feed", browsing);
		if (feed && settings.feed) return feedCard(feed);
		const song = attempt("song", playing);
		if (!song || (song.paused && !settings.paused)) return null;
		return songCard(song);
	}

	// A single is usually named after its song; no need to say it twice.
	const bare = (text) => String(text ?? "").toLowerCase().replace(/[\s\p{P}]/gu, "");

	function songCard(song) {
		const page = link(song.uri);
		const album = bare(song.album) === bare(song.name) ? "" : song.album;
		const start = Math.round(song.start);
		return {
			type: LISTENING,
			status_display_type: MEMBER_LIST[settings.list],
			details: line(song.name),
			details_url: page,
			state: line(song.artists),
			state_url: song.artistLink,
			timestamps: song.paused || !song.length ? undefined : { start, end: Math.round(start + song.length) },
			assets: {
				large_image: song.cover ?? LOGO,
				large_text: line(song.paused ? ["Paused", album].filter(Boolean).join(" · ") : album),
				large_url: song.albumLink,
			},
			buttons: settings.link && page ? [{ label: "Play on Spotify", url: page }] : undefined,
		};
	}

	function feedCard({ feed, song }) {
		const page = link(song?.uri);
		return {
			type: LISTENING,
			status_display_type: MEMBER_LIST[settings.list],
			details: "Browsing the Discover Feed",
			state: line(song ? [song.name, names(song.artists)].filter(Boolean).join(" · ") : feed),
			state_url: page,
			timestamps: { start: feedSince },
			assets: {
				large_image: picture(song?.cover) ?? LOGO,
				large_text: line(feed),
				large_url: link(song?.album?.uri),
			},
			buttons: settings.link && page ? [{ label: "Play on Spotify", url: page }] : undefined,
		};
	}

	// A Discord that no longer takes one of the extras still gets the rest.
	let plain = 0;
	function simplified(full) {
		if (!full || !plain) return full;
		const { type, details, state, timestamps, assets } = full;
		const { large_image, large_text } = assets;
		return { type, details, state, timestamps, ...(plain < 2 && { assets: { large_image, large_text } }) };
	}

	// The same card, but for the clock: that only counts once somebody has skipped ahead.
	const looks = (one) => one && JSON.stringify({ ...one, timestamps: !!one.timestamps });
	const same = (a, b) =>
		a === b ||
		(!!a && !!b && looks(a) === looks(b) && Math.abs((a.timestamps?.start ?? 0) - (b.timestamps?.start ?? 0)) < 2500);

	/* ---------- helper ---------- */

	const helper = { present: false, checked: false, port: PORTS[0], version: "", discord: "", misses: 0 };
	let shown; // what the helper has; undefined means not known
	let latest = null;
	let busy = false;
	let askedAt = -Infinity;
	let updateTimer = 0;

	const address = (port, path) => `http://127.0.0.1:${port}/v1${path}`;
	const outdated = () => helper.version.localeCompare(HELPER_VERSION, undefined, { numeric: true }) < 0;

	async function ask(path, options, port = helper.port) {
		const response = await fetch(address(port, path), { cache: "no-store", signal: AbortSignal.timeout(2500), ...options });
		const status = await response.json();
		if (status?.app !== "discord-status" && response.ok) throw new Error("unexpected answer");
		if (!response.ok) throw Object.assign(new Error(status?.error ?? response.status), { refused: true });
		helper.port = port;
		return status;
	}

	const find = () =>
		helper.present && !helper.misses
			? ask("/status")
			: Promise.any(PORTS.map((port) => ask("/status", undefined, port)));

	function accept(status) {
		Object.assign(helper, { present: true, checked: true, misses: 0 });
		helper.version = String(status.version ?? "");
		helper.discord = String(status.discord ?? "");
		checkSetup();
		// It was restarted, or had not heard from here for long.
		if (shown && !status.active) shown = undefined;
		if (status.rejected && shown && plain < 2) {
			plain++;
			shown = undefined;
			console.warn("[Discord Status] Discord refused the status, trying a simpler one");
		}
	}

	function missed() {
		helper.checked = true;
		shown = undefined;
		// It restarts by itself within seconds after a crash, and one late answer means nothing.
		if (helper.present && ++helper.misses < 3) return;
		helper.present = false;
	}

	// Opens the download in the browser, then watches for the helper so the rest needs no more clicks here.
	const SETUP_TIME = 15 * 60000;
	// Kept in the settings, so reloading Spotify halfway doesn't forget it.
	const settingUp = () => settings.setup > Date.now() && settings.setup <= Date.now() + SETUP_TIME;

	function download() {
		settings.setup = Date.now() + SETUP_TIME;
		keepSettings();
		window.open(HELPER_URL, "_blank", "noopener");
		render();
	}

	function checkSetup() {
		const done = settingUp() && !outdated();
		if (settings.welcomed && !done) return;
		// Whoever has had the helper once is never seen as new again.
		settings.welcomed = true;
		if (done) settings.setup = 0;
		keepSettings();
		if (done) attempt("ready", () => Spicetify.showNotification("Discord Status is ready."));
	}

	// Right after installing: shows the menu and starts the download, once ever.
	function firstStart() {
		if (!IS_WINDOWS || !helper.checked || helper.present || settings.welcomed || destroyed) return;
		saveSettings({ welcomed: true });
		if (!panel) openPanel();
		// If Spotify didn't keep that, every start would download it again.
		if (/"welcomed":true/.test(Spicetify.LocalStorage.get(STORE) ?? "")) download();
	}

	const waiting = () => (panel || settingUp() ? 2000 : helper.misses ? 3000 : 15000);

	// One request at a time, and whatever is newest goes next.
	async function talk() {
		if (busy || destroyed || !IS_WINDOWS) return;
		const changed = helper.present && !helper.misses && !same(shown, latest);
		if (!changed && performance.now() - askedAt < waiting()) return;
		busy = true;
		askedAt = performance.now();
		const next = latest;
		try {
			if (changed) {
				accept(await ask(`/activity?app=${APP}`, { method: "POST", body: next ? JSON.stringify(next) : "" }));
				shown = next;
				askedAt = Math.min(askedAt, performance.now() - waiting() + 1500); // has Discord taken it?
			} else accept(await find());
		} catch (error) {
			if (error.refused) {
				attempt("helper", () => {
					throw error;
				});
				shown = next; // the same again would be refused again
			} else missed();
		}
		busy = false;
		if (destroyed) return void clear();
		render();
		if (helper.present && !helper.misses && !same(shown, latest)) talk();
	}

	function clear() {
		if (!helper.present) return;
		fetch(address(helper.port, `/activity?app=${APP}`), { method: "POST", body: "", keepalive: true }).catch(() => {});
	}

	// Swiping on quickly, or skipping through songs, only sends the one somebody stays at.
	function update(delay) {
		const next = attempt("card", () => simplified(card())) ?? null;
		const changed = !same(next, latest);
		if (changed) latest = next;
		if (changed && delay) {
			clearTimeout(updateTimer);
			updateTimer = setTimeout(() => {
				updateTimer = 0;
				talk();
			}, delay);
		} else if (!updateTimer || !delay) talk();
		if (changed) render();
	}

	const settle = () => (feedSince ? 1200 : 500);
	const tick = () => update(settle());

	/* ---------- panel ---------- */

	let panel = null;

	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2.75 1h10.5C14.22 1 15 1.78 15 2.75v7.5c0 .97-.78 1.75-1.75 1.75H8.9l-3.43 2.86A.75.75 0 0 1 4.25 14.3V12h-1.5C1.78 12 1 11.22 1 10.25v-7.5C1 1.78 1.78 1 2.75 1zm0 1.5a.25.25 0 0 0-.25.25v7.5c0 .14.11.25.25.25H5c.41 0 .75.34.75.75v1.45l2.4-2.03a.75.75 0 0 1 .48-.17h4.62c.14 0 .25-.11.25-.25v-7.5a.25.25 0 0 0-.25-.25z"/><path d="M10.6 3.9a.6.6 0 0 1 .2.45v3.4a1.35 1.35 0 1 1-1.2-1.34V5.6l-2.4.5v2.4A1.35 1.35 0 1 1 6 7.16V5.1c0-.28.2-.53.48-.59l3.6-.75a.6.6 0 0 1 .52.14z"/></svg>`;

	function toggle(label, hint, key) {
		const button = el("button", "ds-switch", {
			type: "button",
			role: "switch",
			title: hint,
			"aria-label": label,
			on: { click: () => saveSettings({ [key]: !settings[key] }) },
		});
		return {
			row: el("div", "ds-row", { title: hint }, el("span", "", {}, label), button),
			render: () => button.setAttribute("aria-checked", settings[key]),
		};
	}

	function stateText() {
		if (!IS_WINDOWS) return "Windows only";
		if (!helper.checked) return "Checking";
		if (!helper.present) return settingUp() ? "Setting up" : "Helper missing";
		if (!settings.enabled) return "Off";
		if (isPrivate()) return "Private session";
		if (!latest) return "Nothing to show";
		if (helper.discord === "missing") return "Discord isn't open";
		if (helper.discord === "refused") return "Discord said no";
		return helper.discord === "connected" ? "Showing" : "Connecting";
	}

	const clock = (ms) => {
		const seconds = Math.max(0, Math.floor(ms / 1000));
		return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
	};

	function openPanel() {
		const status = el("span", "ds-status");
		const cover = el("img", "", { alt: "", draggable: false, on: { error: () => (cover.hidden = true) } });
		const lines = [el("b"), el("span"), el("span")];
		const bar = el("i");
		const times = [el("small"), el("small")];
		const timeRow = el("div", "ds-time", {}, times[0], el("div", "", {}, bar), times[1]);
		const preview = el("div", "ds-card", {}, el("div", "ds-cover", { innerHTML: ICON }, cover), el("div", "ds-lines", {}, ...lines, timeRow));
		const enabled = toggle("Show on Discord", "Turns the status on or off.", "enabled");
		const rows = [
			toggle("Discover Feed", "Says when you browse the Discover Feed.", "feed"),
			toggle("Paused songs", "Keeps the song up while it's paused.", "paused"),
			toggle("Play button", "Lets others open the song. You can't see it on yourself.", "link"),
		];
		const choices = Object.entries({ song: "Song", artist: "Artist", app: "Spotify" }).map(([value, label]) => ({
			value,
			node: el("button", "ds-choice", { type: "button", role: "radio", on: { click: () => saveSettings({ list: value }) } }, label),
		}));
		const list = el(
			"div",
			"ds-row",
			{ title: "What stands under your name in Discord." },
			el("span", "", {}, "Under your name"),
			el("div", "ds-choices", { role: "radiogroup", "aria-label": "Under your name" }, ...choices.map((choice) => choice.node))
		);
		const missingText = el("p");
		const getButton = el("button", "ds-get", {
			type: "button",
			on: { click: download },
		});
		const missing = el("div", "ds-missing", {}, missingText, getButton);
		const hint = el(
			"p",
			"ds-hint",
			{},
			'Two Spotify cards? In Discord, open Settings, Connections and turn off "Display Spotify as your status".'
		);
		const options = [preview, enabled.row, ...rows.map((row) => row.row), list, hint];
		const node = el(
			"div",
			"ds-panel",
			{ role: "dialog", "aria-label": "Discord Status" },
			el("header", "", {}, el("h2", "", {}, "Discord Status"), status),
			missing,
			...options
		);

		const showTime = () => {
			const { start, end } = latest?.timestamps ?? {};
			timeRow.hidden = !start;
			if (!start) return;
			const gone = Math.min(Date.now() - start, end ? end - start : Infinity);
			times[0].textContent = clock(gone);
			times[1].textContent = end ? clock(end - start) : "";
			bar.parentNode.hidden = times[1].hidden = !end;
			if (end) bar.style.width = `${(gone / (end - start)) * 100}%`;
		};

		panel = {
			node,
			timer: setInterval(showTime, 500),
			render() {
				const ready = helper.present && IS_WINDOWS;
				const old = ready && outdated();
				status.textContent = stateText();
				status.classList.toggle("ds-on", status.textContent === "Showing");
				preview.hidden = !latest;
				if (latest) {
					const url = picture(latest.assets?.large_image) ?? "";
					if (cover.getAttribute("src") !== url) {
						cover.hidden = !url;
						cover.setAttribute("src", url);
					}
					for (const [i, text] of [latest.details, latest.state, latest.assets?.large_text].entries()) {
						lines[i].textContent = lines[i].title = text ?? "";
						lines[i].hidden = !text;
					}
					showTime();
				}
				enabled.render();
				for (const row of rows) {
					row.render();
					row.row.classList.toggle("ds-dim", !settings.enabled);
				}
				list.classList.toggle("ds-dim", !settings.enabled);
				for (const { value, node: choice } of choices) choice.setAttribute("aria-checked", value === settings.list);
				missing.hidden = IS_WINDOWS && (!helper.checked || (ready && !old));
				getButton.hidden = !IS_WINDOWS;
				const waits = !ready && settingUp();
				missingText.textContent = !IS_WINDOWS
					? "Spotify can't reach Discord by itself, and the helper that does it only runs on Windows."
					: old
						? "There is a newer helper. Download it and open it once."
						: waits
							? "The helper is downloading in your browser. Open DiscordStatus.exe when it's there, and the rest happens by itself."
							: "Spotify can't reach Discord by itself. Download the small helper and open it once. It starts with Windows after that.";
				getButton.textContent = old ? "Update the helper" : waits ? "Download again" : "Get the helper";
				place();
			},
		};

		function place() {
			const visible = button.element.checkVisibility();
			const box = visible ? button.element.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: 56, bottom: 56 };
			const below = box.top < innerHeight / 2;
			const clamp = (value, high) => Math.max(8, Math.min(high - 8, value));
			node.style.left = `${clamp(box.left + box.width / 2 - node.offsetWidth / 2, innerWidth - node.offsetWidth)}px`;
			node.style.top = `${clamp(below ? box.bottom + 8 : box.top - 8 - node.offsetHeight, innerHeight - node.offsetHeight)}px`;
		}

		document.body.append(node);
		control().setAttribute("aria-expanded", "true");
		panel.render();
		askedAt = -Infinity;
		talk();
	}

	function closePanel() {
		if (!panel) return;
		const hadFocus = panel.node.contains(document.activeElement);
		clearInterval(panel.timer);
		panel.node.remove();
		panel = null;
		control().setAttribute("aria-expanded", "false");
		if (hadFocus) control().focus();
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
	listen(window, "resize", () => render());

	function render() {
		if (!destroyed) panel?.render();
	}

	/* ---------- start ---------- */

	const makeButton = (place, ...options) =>
		attempt("button", () => new Spicetify[place].Button("Discord Status", ICON, () => (panel ? closePanel() : openPanel()), ...options));
	const button = makeButton("Topbar", false) ?? makeButton("Playbar", false, false) ?? { element: el("button") };
	// In the top bar the real button sits inside a wrapper.
	const control = () => button.element.querySelector("button") ?? button.element;
	control().setAttribute("aria-label", "Discord Status");
	control().setAttribute("aria-haspopup", "dialog");
	control().setAttribute("aria-expanded", "false");
	cleanup.push(() => {
		button.tippy?.destroy();
		if (button.deregister) return button.deregister();
		// Spicetify puts every top bar button back after each page change, so it also has to stay hidden.
		button.onClick = () => {};
		button.element.style.display = "none";
		button.element.remove();
	});

	const style = el("style");
	style.textContent = `
.ds-panel {
	position: fixed; z-index: 10000; box-sizing: border-box; width: min(328px, calc(100vw - 16px)); padding: 16px;
	max-height: calc(100vh - 16px); overflow-y: auto; -webkit-app-region: no-drag;
	border-radius: 8px; background: var(--spice-card); color: var(--spice-text); font-size: .875rem; line-height: 1.4;
	box-shadow: 0 16px 24px rgba(0, 0, 0, .35), 0 6px 8px rgba(0, 0, 0, .25); user-select: none;
}
.ds-panel [hidden] { display: none !important; }
.ds-panel header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.ds-panel h2 { margin: 0; font-size: 1rem; font-weight: 700; }
.ds-panel p { margin: 0; color: var(--spice-subtext); font-size: .8125rem; }
.ds-status { color: var(--spice-subtext); font-size: .8125rem; white-space: nowrap; }
.ds-status.ds-on { color: var(--spice-button-active); font-weight: 700; }
.ds-card, .ds-missing { margin-bottom: 8px; padding: 12px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .07); }
.ds-card { display: flex; align-items: center; gap: 12px; }
.ds-cover {
	position: relative; display: grid; flex: none; place-items: center; width: 64px; height: 64px; overflow: hidden;
	border-radius: 6px; background: rgba(var(--spice-rgb-text), .1);
}
.ds-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.ds-lines { display: flex; flex: 1; flex-direction: column; min-width: 0; font-size: .8125rem; }
.ds-lines > b, .ds-lines > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-lines > span { color: var(--spice-subtext); }
.ds-time { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: .75rem; font-variant-numeric: tabular-nums; }
.ds-time div { flex: 1; height: 3px; overflow: hidden; border-radius: 2px; background: rgba(var(--spice-rgb-text), .3); }
.ds-time i { display: block; height: 100%; background: var(--spice-text); }
.ds-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; }
.ds-dim { opacity: .45; }
.ds-panel .ds-hint { margin-top: 6px; }
.ds-panel button { border: 0; font: inherit; cursor: pointer; }
.ds-panel :focus-visible { outline: 2px solid var(--spice-text); outline-offset: 2px; }
.ds-switch {
	position: relative; flex: none; width: 40px; height: 22px; padding: 0; border-radius: 11px;
	background: rgba(var(--spice-rgb-text), .3); transition: background .15s;
}
.ds-switch::after {
	content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
	background: #fff; transition: transform .15s;
}
.ds-switch[aria-checked="true"] { background: var(--spice-button-active); }
.ds-switch[aria-checked="true"]::after { transform: translateX(18px); }
.ds-choices { display: flex; gap: 2px; padding: 2px; border-radius: 6px; background: rgba(var(--spice-rgb-text), .1); }
.ds-choice { padding: 4px 8px; border-radius: 4px; background: none; color: var(--spice-subtext); font-size: .8125rem !important; }
.ds-choice:hover { color: var(--spice-text); }
.ds-choice[aria-checked="true"] { background: var(--spice-text); color: var(--spice-card); font-weight: 700; }
.ds-get {
	display: block; width: 100%; margin-top: 10px; padding: 8px 16px; border-radius: 20px;
	background: var(--spice-text); color: var(--spice-card); font-weight: 700 !important;
}
.ds-get:hover { transform: scale(1.02); }
@media (prefers-reduced-motion: reduce) { .ds-panel * { transition: none !important; } }
`;
	document.head.append(style);
	cleanup.push(() => style.remove());

	// The events only make it quicker. Looking once a second catches everything, whatever Spotify renames.
	for (const type of ["songchange", "onplaypause"]) {
		attempt(type, () => Player.addEventListener(type, tick));
		cleanup.push(() => Player.removeEventListener?.(type, tick));
	}
	attempt("private session", () => {
		const stop = Spicetify.Platform.PrivateSessionAPI.subscribeToPrivateSession((on) => setSecret(on === true));
		if (typeof stop === "function") cleanup.push(stop);
	});
	const ticker = setInterval(tick, 1000);
	cleanup.push(() => clearInterval(ticker));
	listen(window, "pagehide", clear);

	function destroy() {
		if (destroyed) return;
		closePanel();
		destroyed = true;
		clearTimeout(updateTimer);
		for (const undo of cleanup.splice(0).reverse()) attempt("cleanup", undo);
		if (!busy) clear();
		if (globalThis.__discordStatus?.destroy === destroy) delete globalThis.__discordStatus;
	}

	globalThis.__discordStatus = {
		destroy,
		settings,
		helper,
		get card() {
			return latest;
		},
	};

	tick();
	// Right after the PC starts, a helper that is there can need a moment.
	for (let i = 0; i < 10 && IS_WINDOWS && !helper.present && !settings.welcomed && !destroyed; i++) {
		await new Promise((resolve) => setTimeout(resolve, 500));
		askedAt = -Infinity;
		await talk();
	}
	attempt("first start", firstStart);
})();
