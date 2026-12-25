// NAME: Wallpaper Studio
// AUTHOR: Pops
// VERSION: 1.2.3
// DESCRIPTION: Your own picture, GIF or video as your Spotify theme. Change everything.

// Update notice: start (shared by all of our extensions)
// The update notice. All of our extensions carry this same part and share one notice between them.
// It runs on its own, so it still works when a Spotify update breaks the rest.
(function updateNotice() {
	"use strict";

	const ME = {"id":"wallpaper-studio","name":"Wallpaper Studio","version":"1.2.3","files":["wallpaperStudio.js","user.css"],"icon":"<path d=\"M2.75 2h10.5C14.22 2 15 2.78 15 3.75v8.5c0 .97-.78 1.75-1.75 1.75H2.75C1.78 14 1 13.22 1 12.25v-8.5C1 2.78 1.78 2 2.75 2zm0 1.5a.25.25 0 0 0-.25.25v6.19l2.72-2.72a.75.75 0 0 1 1.06 0l2.22 2.22 1.22-1.22a.75.75 0 0 1 1.06 0l2.72 2.72V3.75a.25.25 0 0 0-.25-.25H2.75zm10.5 9a.25.25 0 0 0 .25-.25v-.19L10.25 9.81l-1.22 1.22a.75.75 0 0 1-1.06 0L5.75 8.81 2.5 12.06v.19c0 .14.11.25.25.25h10.5zM11 7a1.25 1.25 0 1 0 0-2.5A1.25 1.25 0 0 0 11 7z\"/>"};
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

(async function wallpaperStudio() {
	"use strict";

	// A Spotify update can take the button's place away for a while. It gets a moment to show up,
	// and then the rest starts without it.
	const started = performance.now();
	let warned = false;
	for (;;) {
		const waited = performance.now() - started;
		if (globalThis.Spicetify?.LocalStorage && document.body && (Spicetify.Topbar?.Button || waited > 20000)) break;
		if (waited > 60000 && !warned) {
			warned = true;
			console.warn("[Wallpaper Studio] Spicetify is missing something the theme needs");
		}
		await new Promise((resolve) => setTimeout(resolve, warned ? 2000 : 50));
	}

	// Reloading the script replaces the running copy instead of adding a second one.
	globalThis.__wallpaperStudio?.destroy();

	const FILES = [
		"https://cdn.jsdelivr.net/gh/LostMorality/spicetify-extensions@main/wallpaper-studio/",
		"https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/wallpaper-studio/",
	];
	const MODELS = {
		best: { name: "sharpen-best.bin", sha256: "bd104717d42fdeb311e1699bca3e2b5fe5a7582ea5900b73cad826baab00195f" },
		light: { name: "sharpen-light.bin", sha256: "92997350184e7798527d319ae0a5af889f2154aa5392522c7bc5df567f171e22" },
	};
	// The ready-made wallpapers have a branch of their own, so the theme itself stays small.
	const WALL_FILES = [
		"https://cdn.jsdelivr.net/gh/LostMorality/spicetify-extensions@wallpapers/",
		"https://raw.githubusercontent.com/LostMorality/spicetify-extensions/wallpapers/",
	];
	// From walls/walls.json: every photo, and the sets that take turns. A holiday's photo has the name of that holiday.
	const { walls: WALLS, sets: WALL_SETS } = {"walls":{"newyear":{"sha256":"cc94cbb84b9635223977f0791a44722ff6de0d2315367db52ee2ed1329f41eeb"},"valentine":{"sha256":"dfc5554ea2e1d55cb1e1cf29fbf614abd6feb5ec82278d39b8530bceccc9249d"},"women":{"sha256":"a8a3151d963e62baecd0f7c2b8b3f156d8a8221b222a4896542a49a4196afb74"},"patrick":{"file":"patrick-2.webp","sha256":"eea54e337695624207811d97c5c6f1cc5bbf5a96319eae9306454fbb5e50f422"},"fools":{"file":"fools-2.webp","sha256":"180f3596df4ef5c898babe8a2374144b710a853eb76a7f2d1d0b0ae4f0e07807"},"easter":{"file":"easter-2.webp","sha256":"d1d45e40c6e3a8ce6527e7f9e1df3a44c6a9a800e08cc5542e9d52f17df7ec4a"},"earth":{"file":"earth-2.webp","sha256":"7cd49acd94be73178bd0b9534b457c83a284b3682a66df8dd250c832e835a401"},"mother":{"sha256":"22943d8cbe7fe0cce7b2f6f131f4b6f0aee951ffd8a2130f2c820bb4e0ab2312"},"father":{"file":"father-2.webp","sha256":"03f84f241cb79d0f18370aa7c1c39f59e90b961fb4fd507641d8be6905ee98ca"},"pride":{"file":"pride-2.webp","sha256":"50c4a7de6e580ae38031a6c7fad13674f48bd2016f2342cc6aa052949b492f0e"},"halloween":{"file":"halloween-2.webp","sha256":"ef92199089bc0944f3fa6ba0e45c9f7b2506dd8074188c61f4fc0ddb5d7393f1"},"christmas":{"sha256":"1aa18118e611d99ce814bb812049aabe1f17512cc333ab09f84771738753741f"},"mlk":{"file":"mlk-2.webp","sha256":"026a869c6c06c47811a2196e705c19fafcfbeae142b3409ad8905e1ae035908a"},"blackhistory":{"sha256":"1e6ffa2592013c581323fefe423580e09fdfa4c1bb0aa64e0e8e401d0f8832f6"},"presidents":{"sha256":"6378c3ca51fdbb31502a5692e812653de5e4631569531f6abbef862640701369"},"mardi":{"file":"mardi-2.webp","sha256":"c2c825cee9ed29c8851e355c6f05c8a387cb270b37e59f3a2f97a46a9f92dc16"},"cinco":{"file":"cinco-2.webp","sha256":"a07da7cd57426dfb9a493cba8ce1fbf08f16ca9b15d56cbf475308bfc4d80935"},"memorial":{"sha256":"d9bf26697076b86dc651eaae975457e61a49e0d40f36c895c1f857d137d4eb5f"},"juneteenth":{"file":"juneteenth-2.webp","sha256":"bca6740e129e3cb69eddece18596a76accb021c19c8fa52ca220db273496b619"},"july4":{"sha256":"5722a6b28ca7fed0e68a02fcbfa73eaee726211294f51f4346544e390358daa5"},"labor":{"file":"labor-2.webp","sha256":"9aa3d0e5e410c3aaced6901dbb47267aff51f5aba73577e393e43fb2afa23a69"},"veterans":{"sha256":"093aedaa1a99334544ca1349f248594090e13efd17f3ea259b5f63de84dedf0d"},"thanksgiving":{"sha256":"f3b3aae878e01053b86b2a096a820b0b16088a282f3207f54ee63227260ebe9b"},"lunar":{"sha256":"77d6cf2b4cb5b040ea699a4d00bd3b5e5ff456ed12611ace472537a71219d0ce"},"ramadan":{"sha256":"8284f7c011bb53965f9427b490848ac4a0324d4bc2393d3afa98950507d95def"},"eid":{"file":"eid-2.webp","sha256":"72c4ae19af09bbd33dea68cdb55e78e480b82d089fc40f4c0735c71ad51cef5b"},"nowruz":{"sha256":"129799599f1220f2cc6e622902593ca5fe68d9bb6d30df6024fdfdc8c87f1fe0"},"holi":{"file":"holi-2.webp","sha256":"42f234fde0afa39cfe4b068b424aa596f377d27ba381f1d62090eb994fcf29b9"},"songkran":{"file":"songkran-2.webp","sha256":"e45a76f5ae15d92e1ab653df61f7590034e338fa9f4cf84586d5d644bedf053e"},"vesak":{"sha256":"d7e077daf3d2364c770bca54d4e6ed7c495c44940fa64112847bf26cbd507229"},"canada":{"file":"canada-2.webp","sha256":"fe631985f265d45543e93a7137959b39a858531bf1b578aef3242aaa233b3ec7"},"bastille":{"sha256":"8b16e31536dedcf241f07deb86a36c3b5a5f9bc61c27ae362884041f204893ad"},"rosh":{"file":"rosh-2.webp","sha256":"3ea48cc1b5d267785fe5cd3fcf71eed4f8092faee3640c96a260677e1e0bf0e5"},"midautumn":{"file":"midautumn-2.webp","sha256":"23d5cb747bca9c3e1aaa7d1a782cfb22331cb60963afdebfad7db814e82f9f34"},"oktoberfest":{"file":"oktoberfest-2.webp","sha256":"cb1b317f933abc4cdce229ad9268ace8d331b11fc4e4b7f469813711e75d500c"},"navratri":{"file":"navratri-2.webp","sha256":"41f7f929b6d5c90902ef8e9b8ba266065007dfb48a9819f86773529aad70e7ec"},"diwali":{"file":"diwali-2.webp","sha256":"badad50b6328652f4f6ec9e62865433bf8c817a0648204c6197213e61e4bf255"},"dead":{"file":"dead-2.webp","sha256":"19edf8b040a35c3512b5c20f278fe8fa54dc02f3e9eb16dd6d0bdbbf844b2603"},"bonfire":{"sha256":"2d9ba549f4c79bcd349574ce5f9ce11eca9ec7fdfc95c447dc06328aa8c6464a"},"hanukkah":{"file":"hanukkah-2.webp","sha256":"7f423dd3088bd3f5ba987ff21773f0ad38adb89965180d20f19f9a3b6f9e8c36"},"spring":{"sha256":"5325050f24595b72f8784b079bc931f89f307ac13a6b2a0816f7eae3d7843207"},"summer":{"sha256":"e7a4a6e19e19412a2f8b07c539b4fa0bf0a864a81528b2a761808784a356e148"},"autumn":{"sha256":"bbaf830b017176ce0c59b9c8b84035c6460b4f63300bcc6b93f2c32654a3ef6a"},"winter":{"sha256":"e9f7414b087aa487fd064d49d86ec12d9ebf3a3dd09e5a39cedefb4fb691de83"},"may4":{"sha256":"c6d51b28a7cac271fd96293057d0ced59c522521e414049d91d53f50d80271c6"},"upside":{"file":"upside-2.webp","sha256":"f2cedaebfcd4ac1d738123cac203553496cdc95d481cb94ab1eeba1ec8148871"},"candy":{"file":"candy-2.webp","sha256":"4ada0c509b951c135b8723383cb06528437bd29aa8376bcfab12b1b202e566c5"},"cat":{"file":"cat-3.webm","sha256":"014e9b7969bd642eb50667b3186988c33b92d18378f1c94e1d89257af1b6ec9e"},"alps":{"name":"Alps at dusk","sha256":"f3dbb8839ead8387acfa56c9666050140dee513ec5535478e0798a0a89f23c28"},"milkyway":{"name":"Milky Way","sha256":"be59ff5200b9ab63b49f7b653e731a1209f8d1c523302be627625557d95cf362"},"peaks":{"name":"Glowing peaks","sha256":"9113f59580bdc5b9cb0e36959ad7d97e267ca7613a536f853b8354cafe0417b2"},"aurora":{"name":"Northern lights","sha256":"6d822f676b6a781d25b04d2df33d394734548d04b3bdc6e2a9925097dc40fc4a"},"snowlight":{"name":"Lights over snow","sha256":"a250f1dc94fa6a22d77fdf3d6573b2431153deecc4a1ec0bfe3b92b587e18e4a"},"surf":{"name":"Surf from above","sha256":"dd861d52bb782b38d43f13807fc7235112e95c35054ea9fa56da74b69f3d7cc4"},"patagonia":{"name":"Patagonia","sha256":"a08253597f997af17bd3d0eb7066df03fa143a326ddc5f3c8618c23ad00398d2"},"dunes":{"name":"Sand dunes","sha256":"6cb52be86f49b4760b0367ee810861aa22b9cd71c406931e3a7eb2948e249840"},"hallstatt":{"name":"Hallstatt","sha256":"bdb35beaa40334c8449eaeddc57d5355aeac5ae9f5fb6af413b6a2a07af62f1e"},"emeraldbay":{"name":"Emerald Bay","sha256":"c89cde3d052df086baecfbc2c99573a6cdd352daf517cee87c1c8a6d0f946a61"},"braies":{"name":"Lake Braies","sha256":"95393a8f76116159139433391b735bf65aaf650c2475e1686a27a51dad33321e"},"wetroad":{"name":"Wet road","sha256":"11aadb02e8304778bb37ec8350e974668d00737ed8b0b37b3712265b1ce162e5"},"wetleaves":{"name":"Wet leaves","sha256":"1f52454e6d7dad1c25fb6bd8619e770d53cd1534bbe6e922a73a1f76a6d01b76"},"mist":{"name":"Forest in the mist","sha256":"44607e05d83211ee3c017d794e28f733f46f30ff80b268616876d26fd1347846"},"citynight":{"name":"City at night","sha256":"7144307bacf57f9cf6d8680ee7b4dd5586e537bdacfc3c17c9d8d523a35e1bb5"},"kwanzaa":{"colors":["#b5232c","#1f7d3c","#8f1c24","#14100f"]},"passover":{"colors":["#3f63b8","#8297bd","#5273c4","#1b2a55"]}},"sets":{"nights":{"name":"Night skies","walls":["milkyway","peaks","aurora","snowlight"]},"places":{"name":"Places","walls":["surf","patagonia","dunes","hallstatt","emeraldbay","braies"]},"rainy":{"name":"Rainy days","walls":["wetroad","wetleaves"]}}};
	const STORE = "wallpaper-studio:settings";
	const root = document.documentElement;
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
			if (!told.has(what)) console.warn(`[Wallpaper Studio] ${what}:`, error);
			told.add(what);
			return null;
		}
	}

	const say = (text, isError = false) => attempt("message", () => Spicetify.showNotification(text, isError));

	// An error whose words are meant for the person in front of the screen.
	class Problem extends Error {}

	/* ---------- sharper small pictures, on the graphics card ---------- */

	// Two models, both four times as wide and high: "light" (SRVGGNet, 18 layers) and "best" (RealPLKSR, 28 blocks).
	// By Philip Hofmann (https://github.com/Phhofm/models), CC BY 4.0, packed smaller in a format of our own by tools/pack.py.
	function readModel(buffer) {
		const view = new DataView(buffer);
		if (buffer.byteLength < 16 || view.getUint32(0) !== 0x57535532) throw new Error("not a sharpening model");
		const [kind, blocks, count] = [4, 8, 12].map((at) => view.getUint32(at, true));
		const tensors = [];
		let at = 16;
		for (let i = 0; i < count; i++) {
			const [outputs, inputs, height, width, extras] = Array.from({ length: 5 }, (_, n) => view.getUint32(at + n * 4, true));
			at += 20;
			const lists = Array.from({ length: 2 + extras }, (_, n) => new Float32Array(buffer, at + n * outputs * 4, outputs));
			at += lists.length * outputs * 4;
			const size = outputs * inputs * height * width;
			tensors.push({ outputs, inputs, height, width, scale: lists[0], bias: lists[1], extras: lists.slice(2), weights: new Int8Array(buffer, at, size) });
			at += (size + 3) & ~3;
		}
		return { kind, blocks, tensors };
	}

	const same = (one, other) => {
		if (one.length !== other?.length) return false;
		const [a, b] = [one, other].map((data) => new Uint32Array(data.buffer, data.byteOffset, data.length >> 2));
		return a.every((value, i) => value === b[i]);
	};
	// Whether a moving picture went on to another scene, which has to be measured afresh.
	const differs = (one, other) => {
		let sum = 0;
		for (let i = 0; i < one.length; i += 4) sum += Math.abs(one[i] - other[i]) + Math.abs(one[i + 1] - other[i + 1]) + Math.abs(one[i + 2] - other[i + 2]);
		return sum / (one.length * 0.75) > 10;
	};

	// The average color of a picture with see-through parts, or null when it is solid everywhere.
	function seeThrough(canvas) {
		const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
		const sum = [0, 0, 0];
		let weight = 0;
		let solid = true;
		for (let at = 0; at < data.length; at += 4) {
			const alpha = data[at + 3];
			if (alpha < 255) solid = false;
			weight += alpha;
			for (let c = 0; c < 3; c++) sum[c] += data[at + c] * alpha;
		}
		return solid ? null : sum.map((value) => Math.round(value / (weight || 1)));
	}

	// Spotify for Windows comes without the file WebGPU needs, so this runs on WebGL 2, which works everywhere.
	async function makeUpscaler(file) {
		const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { powerPreference: "high-performance", antialias: false, depth: false });
		const quit = () => gl?.getExtension("WEBGL_lose_context")?.loseContext();
		if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) {
			quit();
			throw new Error("no graphics card support");
		}

		const { kind, blocks, tensors } = readModel(file);
		const best = kind === 2;
		// The picture is done in tiles, so it fits on every graphics card. Each tile sees PAD pixels of what is around it.
		// EXTRA of those also come out, because the color correction at the end looks a little over the edge as well.
		const TILE = 192;
		const PAD = 27;
		const EXTRA = 8;
		const SIDE = TILE + PAD * 2;
		const WIDE = TILE + EXTRA * 2;
		// The big model levels its values by the average of the whole picture. Measuring SPOTS x SPOTS places, spread
		// over the picture and laid out as one tile, gives the same result and keeps the tiles from showing.
		const SPOTS = 3;
		const SPOT = SIDE / SPOTS;
		const SPOT_EDGE = 17;
		const PART = (SPOT - SPOT_EDGE * 2) / 4;

		/* Programs. Values sit in texture arrays with four channels per layer, and each pass writes four layers. */
		const programs = [];
		const FOUR = [0, 1, 2, 3];
		const program = (body, samplers = ["source", "other", "levels"]) => {
			const made = gl.createProgram();
			const shaders = [
				[gl.VERTEX_SHADER, "void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }"],
				[gl.FRAGMENT_SHADER, `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;\n${body}`],
			];
			for (const [type, code] of shaders) {
				const shader = gl.createShader(type);
				gl.shaderSource(shader, `#version 300 es\n${code}`);
				gl.compileShader(shader);
				gl.attachShader(made, shader);
				gl.deleteShader(shader);
			}
			gl.linkProgram(made);
			const entry = { made, samplers, at: {} };
			programs.push(entry);
			return entry;
		};
		const known = new Map();
		const weightsIn = (count, names) => names.map((n) => `layout(std140) uniform W${n} { mat4 k${n}[${count}]; vec4 b${n}; vec4 e${n}; vec4 f${n}; };`).join("\n");
		const convolution = ({ inputs, height, width }, after) => {
			const layers = Math.ceil(inputs / 4);
			const key = `${layers} ${height} ${width} ${after}`;
			if (known.has(key)) return known.get(key);
			const taps = height * width;
			const made = program(`
${weightsIn(taps * layers, FOUR)}
uniform sampler2DArray source;
uniform sampler2DArray other;
uniform sampler2D levels;
uniform ivec3 info;
${FOUR.map((n) => `layout(location = ${n}) out vec4 r${n};`).join("\n")}
vec4 mish(vec4 x) { x = min(x, 30.0); return x * tanh(log(1.0 + exp(x))); }
vec4 leveled(vec4 value, vec4 gain, vec4 shift, int layer, ivec2 at) {
	if (info.y < 0) return value;
	vec2 level = texelFetch(levels, ivec2(layer / 4, info.y), 0).rg;
	return texelFetch(other, ivec3(at, layer), 0) + gain * ((value - level.r) * level.g) + shift;
}
void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	${FOUR.map((n) => `vec4 s${n} = b${n};`).join(" ")}
	for (int tap = 0; tap < ${taps}; tap++) {
		ivec2 from = at + ivec2(tap % ${width} - ${width >> 1}, tap / ${width} - ${height >> 1});
		for (int i = 0; i < ${layers}; i++) {
			vec4 value = texelFetch(source, ivec3(from, info.z + i), 0);
			int k = tap * ${layers} + i;
			${FOUR.map((n) => `s${n} += k${n}[k] * value;`).join(" ")}
		}
	}
	${FOUR.map((n) => `r${n} = ${after.replaceAll("#", n)};`).join("\n\t")}
}`);
			known.set(key, made);
			return made;
		};

		/* Textures and what draws into them. */
		const texture = (format, width, height, layers = 0, filter = gl.NEAREST) => {
			const type = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
			const made = gl.createTexture();
			gl.bindTexture(type, made);
			if (layers) gl.texStorage3D(type, 1, format, width, height, layers);
			else gl.texStorage2D(type, 1, format, width, height);
			for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(type, name, filter);
			for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(type, name, gl.CLAMP_TO_EDGE);
			return { type, made };
		};
		const check = () => {
			if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("no graphics card support");
		};
		// One frame per four layers.
		const stack = (layers) => {
			const made = texture(gl.RGBA16F, SIDE, SIDE, layers, gl.LINEAR);
			made.frames = Array.from({ length: layers / 4 }, (_, part) => {
				const frame = gl.createFramebuffer();
				gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
				for (const n of FOUR) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + n, made.made, 0, part * 4 + n);
				gl.drawBuffers(FOUR.map((n) => gl.COLOR_ATTACHMENT0 + n));
				check();
				return frame;
			});
			return made;
		};
		const sheet = (format, width, height = width, filter = gl.NEAREST) => {
			const made = texture(format, width, height, 0, filter);
			made.frames = [gl.createFramebuffer()];
			gl.bindFramebuffer(gl.FRAMEBUFFER, made.frames[0]);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made.made, 0);
			check();
			return made;
		};

		/* A layer's weights, as one block for every four outputs. */
		const align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT);
		const upload = ({ outputs, inputs, height, width, scale, bias, extras, weights }) => {
			const taps = height * width;
			const layers = Math.ceil(inputs / 4);
			const size = taps * layers * 64 + 48;
			if (size > gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE)) throw new Error("no graphics card support");
			const stride = Math.ceil(size / align) * align;
			const data = new Float32Array((stride * Math.ceil(outputs / 4)) / 4);
			for (let o = 0; o < outputs; o++) {
				const at = ((o >> 2) * stride) / 4 + (o & 3);
				for (let i = 0; i < inputs; i++)
					for (let tap = 0; tap < taps; tap++) data[at + (tap * layers + (i >> 2)) * 16 + (i & 3) * 4] = weights[(o * inputs + i) * taps + tap] * scale[o];
				[bias, ...extras].forEach((list, n) => (data[at + taps * layers * 16 + n * 4] = list[o]));
			}
			const buffer = gl.createBuffer();
			gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
			gl.bufferData(gl.UNIFORM_BUFFER, data, gl.STATIC_DRAW);
			return { buffer, size, stride };
		};

		/* Drawing. */
		const give = (names, units) =>
			units.forEach((one, unit) => {
				if (!one || !names[unit]) return;
				gl.activeTexture(gl.TEXTURE0 + unit);
				// A texture of the other type must not stay behind on this unit.
				gl.bindTexture(one.type, one.made);
			});
		const draw = (entry, frame, units, [x, y, width, height], info) => {
			gl.useProgram(entry.made);
			give(entry.samplers, units);
			gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
			gl.viewport(x, y, width, height);
			if (info && entry.at.info) gl.uniform3i(entry.at.info, ...info);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		const bind = ({ buffer, size, stride }, first, from = 0, count = 4) => {
			for (let n = 0; n < count; n++) gl.bindBufferRange(gl.UNIFORM_BUFFER, from + n, buffer, stride * (first + n), size);
		};
		const whole = [0, 0, SIDE, SIDE];
		const layer = ({ entry, weights, parts }, to, units, row = 0, area = whole, from = 0) => {
			for (let part = 0; part < parts; part++) {
				bind(weights, part * 4);
				draw(entry, to.frames[part], units, area, [part * 4, row, from]);
			}
		};
		// Graphics cards get much slower when one pass needs too many weights, so a big layer is done in halves.
		const both = ([first, second], to, units) => {
			layer(first, to, units);
			gl.enable(gl.BLEND);
			layer(second, to, units, 0, whole, 16);
			gl.disable(gl.BLEND);
		};
		const step = (tensor, after) => ({ entry: convolution(tensor, after), weights: upload(tensor), parts: Math.ceil(tensor.outputs / 16) });

		const halves = (tensor) => {
			const { outputs, inputs, height, width, weights, bias } = tensor;
			const half = inputs / 2;
			const taps = height * width;
			return [0, 1].map((n) => {
				const part = new Int8Array(weights.length / 2);
				for (let o = 0; o < outputs; o++) part.set(weights.subarray((o * 2 + n) * half * taps, (o * 2 + n + 1) * half * taps), o * half * taps);
				return step({ ...tensor, inputs: half, weights: part, bias: n ? new Float32Array(outputs) : bias }, "s#");
			});
		};

		let pixels, a, b, c, d, levels, squares, raw, soft, result, readable, steps, ending, shape, correct, spread, finish, squeeze, level;
		try {
			pixels = texture(gl.RGBA8, SIDE, SIDE, 1);
			[a, c, d] = [stack(16), stack(16), stack(16)];
			raw = sheet(gl.RGBA16F, WIDE * 4);
			soft = [sheet(gl.RGBA16F, WIDE, WIDE, gl.LINEAR), sheet(gl.RGBA16F, WIDE, WIDE, gl.LINEAR)];
			result = sheet(gl.RGBA8, TILE * 4);
			readable = gl.createBuffer();
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, readable);
			gl.bufferData(gl.PIXEL_PACK_BUFFER, TILE * TILE * 64, gl.STREAM_READ);

			const pixelOf = `texelFetch(other, ivec3(to / 4 + ${PAD - EXTRA}, 0), 0).rgb`;
			if (best) {
				b = stack(32);
				levels = sheet(gl.RGBA16F, 4, blocks);
				squares = sheet(gl.RGBA16F, SPOTS * 16, SPOTS * 4);
				const next = tensors.values();
				const take = (after) => step(next.next().value, after);
				steps = [take("s#")];
				for (let i = 0; i < blocks; i++) steps.push([take("mish(s#)"), halves(next.next().value), take("s#"), take("s#"), take("texelFetch(source, ivec3(at, info.x + #), 0) / (1.0 + exp(-s#))"), take("leveled(s#, e#, f#, info.x + #, at)")]);
				steps.push(take("s# + texelFetch(other, ivec3(at, 0), 0)[min((info.x + #) / 4, 2)]"));
				const [offset, scope, end] = next;
				ending = { offset: upload(offset), scope: upload(scope), end: upload(end) };
				// Every result pixel looks up the values at four slightly moved places; this works out where.
				ending.places = program(`
${weightsIn(12, [0, 1, 2, 3, 4, 5, 6, 7])}
uniform sampler2DArray source;
${FOUR.map((n) => `layout(location = ${n}) out vec4 r${n};`).join("\n")}
void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	${FOUR.map((n) => `vec4 s${n} = b${n}; vec4 t${n} = vec4(0.0);`).join(" ")}
	for (int i = 0; i < 12; i++) {
		vec4 value = texelFetch(source, ivec3(at, i), 0);
		${FOUR.map((n) => `s${n} += k${n}[i] * value; t${n} += k${n + 4}[i] * value;`).join("\n\t\t")}
	}
	${FOUR.map((n) => `r${n} = s${n} / (1.0 + exp(-t${n})) * 0.5 + e${n};`).join("\n\t")}
}`);
				shape = program(`
${weightsIn(12, [0])}
uniform sampler2DArray source;
uniform sampler2DArray other;
out vec4 result;
void main() {
	ivec2 to = ivec2(gl_FragCoord.xy);
	ivec2 at = to / 4 + ${PAD - EXTRA};
	ivec2 sub = to & 3;
	vec4 sum = b0;
	for (int group = 0; group < 4; group++) {
		vec2 move = vec2(texelFetch(other, ivec3(at, group * 4 + sub.y), 0)[sub.x], texelFetch(other, ivec3(at, 16 + group * 4 + sub.y), 0)[sub.x]);
		vec2 place = (vec2(at) + 0.5 + move) / ${SIDE}.0;
		for (int i = 0; i < 3; i++) sum += k0[group * 3 + i] * textureLod(source, vec3(place, group * 3 + i), 0.0);
	}
	result = vec4(clamp(sum.rgb, 0.0, 1.0), 1.0);
}`);
				// First the average and the average square of small parts, then of all of them together.
				squeeze = program(`
uniform sampler2DArray source;
out vec4 result;
void main() {
	ivec2 to = ivec2(gl_FragCoord.xy);
	int group = to.x / ${SPOTS * 4};
	ivec2 part = ivec2(to.x % ${SPOTS * 4}, to.y);
	ivec2 from = part / 4 * ${SPOT} + ${SPOT_EDGE} + part % 4 * ${PART};
	float sum = 0.0, square = 0.0;
	for (int i = 0; i < ${PART * PART}; i++) for (int n = 0; n < 4; n++) {
		vec4 value = texelFetch(source, ivec3(from + ivec2(i % ${PART}, i / ${PART}), group * 4 + n), 0);
		sum += dot(value, vec4(1.0));
		square += dot(value, value);
	}
	result = vec4(sum, square, 0.0, 0.0) / ${PART * PART * 16}.0;
}`);
				level = program(
					`
uniform sampler2D source;
out vec4 result;
void main() {
	vec2 sum = vec2(0.0);
	for (int i = 0; i < ${(SPOTS * 4) ** 2}; i++) sum += texelFetch(source, ivec2(int(gl_FragCoord.x) * ${SPOTS * 4} + i % ${SPOTS * 4}, i / ${SPOTS * 4}), 0).rg;
	sum /= ${(SPOTS * 4) ** 2}.0;
	result = vec4(sum.r, inversesqrt(max(sum.g - sum.r * sum.r, 0.0) + 0.00001), 0.0, 0.0);
}`
				);
			} else {
				steps = tensors.map((tensor, i) => step(tensor, i < tensors.length - 1 ? "max(s#, 0.0) + e# * min(s#, 0.0)" : "s#"));
				shape = program(`
uniform sampler2DArray source;
uniform sampler2DArray other;
out vec4 result;
void main() {
	ivec2 to = ivec2(gl_FragCoord.xy);
	vec3 detail;
	for (int color = 0; color < 3; color++) detail[color] = texelFetch(source, ivec3(to / 4 + ${PAD - EXTRA}, color * 4 + (to.y & 3)), 0)[to.x & 3];
	result = vec4(clamp(${pixelOf} + detail, 0.0, 1.0), 1.0);
}`);
			}

			// The models shift colors a little. The soft difference to the small picture is added back at the end.
			correct = program(`
uniform sampler2D source;
uniform sampler2DArray other;
out vec4 result;
void main() {
	ivec2 to = ivec2(gl_FragCoord.xy);
	vec3 sum = vec3(0.0);
	for (int i = 0; i < 16; i++) sum += texelFetch(source, to * 4 + ivec2(i & 3, i >> 2), 0).rgb;
	result = vec4(texelFetch(other, ivec3(to + ${PAD - EXTRA}, 0), 0).rgb - sum / 16.0, 1.0);
}`);
			spread = program(`
uniform sampler2D source;
uniform ivec3 info;
out vec4 result;
void main() {
	vec4 sum = vec4(0.0);
	for (int i = -6; i <= 6; i++) sum += exp(float(-i * i) / 8.0) * texelFetch(source, clamp(ivec2(gl_FragCoord.xy) + info.xy * i, 0, ${WIDE - 1}), 0);
	result = sum / sum.a;
}`);
			finish = program(`
uniform sampler2D source;
uniform sampler2D other;
out vec4 result;
void main() {
	vec2 to = gl_FragCoord.xy + ${EXTRA * 4}.0;
	result = vec4(texelFetch(source, ivec2(to), 0).rgb + textureLod(other, to / ${WIDE * 4}.0, 0.0).rgb, 1.0);
}`);

			// Waiting for the graphics card this way keeps Spotify from freezing meanwhile.
			const side = gl.getExtension("KHR_parallel_shader_compile");
			if (side) while (!gl.isContextLost() && programs.some(({ made }) => !gl.getProgramParameter(made, side.COMPLETION_STATUS_KHR))) await new Promise((next) => setTimeout(next, 5));
			for (const { made, samplers, at } of programs) {
				if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(`the graphics card refused the program: ${gl.getProgramInfoLog(made)}`);
				gl.useProgram(made);
				samplers.forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(made, name), unit));
				for (let n = 0; n < 8; n++) {
					const block = gl.getUniformBlockIndex(made, `W${n}`);
					if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(made, block, n);
				}
				at.info = gl.getUniformLocation(made, "info");
			}
			if (gl.getError()) throw new Error("the graphics card ran out of room");
		} catch (error) {
			quit();
			throw error;
		}

		async function settled() {
			const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
			gl.flush();
			while (!gl.isContextLost() && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((next) => setTimeout(next, 1));
			if (gl.isContextLost()) throw new Error("the graphics card stopped");
			gl.deleteSync(done);
		}

		const send = (data) => {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D_ARRAY, pixels.made);
			gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, SIDE, SIDE, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
		};

		// Draws all layers for the tile that was sent. Gives each part of the work to "between".
		async function think(measure, between) {
			gl.blendFunc(gl.ONE, gl.ONE);
			let [now, spare] = [a, d];
			if (!best) {
				layer(steps[0], now, [pixels]);
				for (let i = 1; i < steps.length; i++) {
					// Every layer needs one pixel less around the tile than the one before it.
					layer(steps[i], spare, [now], 0, [i, i, SIDE - i * 2, SIDE - i * 2]);
					[now, spare] = [spare, now];
					if (!(i % 4)) await between?.(4 / steps.length);
				}
				return now;
			}
			layer(steps[0], now, [pixels]);
			for (let i = 0; i < blocks; i++) {
				const [widen, narrow, rows, columns, attention, refine] = steps[i + 1];
				layer(widen, b, [now]);
				both(narrow, c, [b]);
				layer(rows, b, [c]);
				layer(columns, c, [b]);
				layer(attention, b, [c]);
				if (measure) {
					layer(refine, spare, [b, now, levels], -1);
					draw(squeeze, squares.frames[0], [spare], [0, 0, SPOTS * 16, SPOTS * 4]);
					draw(level, levels.frames[0], [squares], [0, i, 4, 1]);
				}
				layer(refine, spare, [b, now, levels], i);
				[now, spare] = [spare, now];
				await between?.(1 / blocks);
			}
			layer(steps[blocks + 1], c, [now, pixels]);
			return c;
		}

		async function tile(data, between) {
			send(data);
			const values = await think(false, between);
			const big = [0, 0, WIDE * 4, WIDE * 4];
			if (best) {
				for (let part = 0; part < 8; part++) {
					bind(ending.offset, part * 4);
					bind(ending.scope, part * 4, 4);
					draw(ending.places, b.frames[part], [values], whole);
				}
				bind(ending.end, 0, 0, 1);
			}
			draw(shape, raw.frames[0], [values, best ? b : pixels], big);
			const small = [0, 0, WIDE, WIDE];
			draw(correct, soft[0].frames[0], [raw, pixels], small);
			draw(spread, soft[1].frames[0], [soft[0]], small, [1, 0, 0]);
			draw(spread, soft[0].frames[0], [soft[1]], small, [0, 1, 0]);
			draw(finish, result.frames[0], [raw, soft[0]], [0, 0, TILE * 4, TILE * 4]);
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, readable);
			gl.readPixels(0, 0, TILE * 4, TILE * 4, gl.RGBA, gl.UNSIGNED_BYTE, 0);
			await settled();
			const copy = new Uint8ClampedArray(TILE * TILE * 64);
			gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, copy);
			return new ImageData(copy, TILE * 4, TILE * 4);
		}

		return {
			// Takes a canvas and gives back one four times as wide and high,
			// or null when this computer would need longer than "most" milliseconds for it.
			// Frames of one moving picture share a "series", an object that starts empty: only what changed since
			// the last frame is drawn again, in the canvas from before. That is faster, and what stands still doesn't flicker.
			async run(source, { progress = () => {}, most = Infinity, series = null } = {}) {
				const { width, height } = source;
				const across = Math.ceil(width / TILE);
				const down = Math.ceil(height / TILE);
				const total = across * down;
				// Edge pixels are repeated outwards so the borders come out clean.
				const padded = new OffscreenCanvas(across * TILE + PAD * 2, down * TILE + PAD * 2);
				const ink = padded.getContext("2d", { willReadFrequently: true });
				ink.imageSmoothingEnabled = false;
				const right = padded.width - PAD - width;
				const below = padded.height - PAD - height;
				for (const [x, w, toX, toW] of [[0, 1, 0, PAD], [0, width, PAD, width], [width - 1, 1, PAD + width, right]])
					for (const [y, h, toY, toH] of [[0, 1, 0, PAD], [0, height, PAD, height], [height - 1, 1, PAD + height, below]]) ink.drawImage(source, x, y, w, h, toX, toY, toW, toH);
				const backing = seeThrough(source);
				const solid = (image) => {
					if (backing) for (let at = 0; at < image.data.length; at += 4) if (!image.data[at + 3]) image.data.set(backing, at);
					return new Uint8Array(image.data.buffer);
				};

				// The first few layers tell how fast this graphics card is. A slow one also gets a break after
				// each of them, so the rest of the screen keeps moving.
				let gentle = true;
				let before = 0;
				let spent = 0;
				let done = 0;
				const rest = async (share) => {
					if (!gentle) return gl.flush();
					await settled();
					const now = performance.now();
					if (before) {
						const took = now - before;
						spent += took;
						done += share;
						// The average over a few layers, so one hiccup doesn't decide it.
						if (done > 0.12 && (spent / done) * total > most * 1.5) throw null;
						gentle = took > 12;
					}
					before = performance.now();
				};
				try {
					if (best) {
						const spots = new OffscreenCanvas(SIDE, SIDE);
						const mosaic = spots.getContext("2d", { willReadFrequently: true });
						const place = (n, size) => Math.round(((size + PAD * 2 - SPOT) * (n + 0.5)) / SPOTS);
						for (let y = 0; y < SPOTS; y++) for (let x = 0; x < SPOTS; x++) mosaic.drawImage(padded, Math.max(0, place(x, width)), Math.max(0, place(y, height)), SPOT, SPOT, x * SPOT, y * SPOT, SPOT, SPOT);
						const seen = solid(mosaic.getImageData(0, 0, SIDE, SIDE));
						if (!series?.seen || differs(seen, series.seen)) {
							send(seen);
							await think(true, rest);
							await settled();
							if (series) Object.assign(series, { seen, tiles: [] });
						}
					}
					const big = series?.big ?? new OffscreenCanvas(width * 4, height * 4);
					if (series) {
						series.big = big;
						series.tiles ??= [];
					}
					const paint = big.getContext("2d");
					for (let i = 0; i < total; i++) {
						const x = (i % across) * TILE;
						const y = Math.floor(i / across) * TILE;
						const start = performance.now();
						const data = solid(ink.getImageData(x, y, SIDE, SIDE));
						if (series && same(data, series.tiles[i])) continue;
						paint.putImageData(await tile(data, rest), x * 4, y * 4);
						if (series) series.tiles[i] = data;
						// The first one is slower, because the graphics card is still getting ready.
						if (i < 2 && (performance.now() - start) * (total - i) > most * (i ? 1 : 3)) return null;
						progress((i + 1) / total);
					}
					if (backing) {
						// The models only know solid colors, so the see-through parts are cut out again afterwards.
						paint.globalCompositeOperation = "destination-in";
						paint.imageSmoothingQuality = "high";
						paint.drawImage(source, 0, 0, big.width, big.height);
					}
					return big;
				} catch (error) {
					if (error) throw error;
					return null;
				}
			},
			close: quit,
		};
	}

	/* ---------- a small WebM writer, for GIFs turned into video ---------- */

	const joinBytes = (parts) => {
		const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
		let at = 0;
		for (const part of parts) {
			all.set(part, at);
			at += part.length;
		}
		return all;
	};

	function webmNumber(value) {
		const bytes = [];
		do {
			bytes.unshift(value % 256);
			value = Math.floor(value / 256);
		} while (value);
		return Uint8Array.from(bytes);
	}

	function webmFloat(value) {
		const bytes = new Uint8Array(8);
		new DataView(bytes.buffer).setFloat64(0, value);
		return bytes;
	}

	// An element is its ID, its size (always written in 8 bytes) and its content.
	function webmElement(id, ...content) {
		const body = joinBytes(
			content.map((part) => (typeof part === "string" ? new TextEncoder().encode(part) : typeof part === "number" ? webmNumber(part) : part))
		);
		const size = new Uint8Array(8);
		new DataView(size.buffer).setBigUint64(0, (1n << 56n) | BigInt(body.length));
		return joinBytes([webmNumber(id), size, body]);
	}

	// frames: [{ data: Uint8Array, time: ms, key: boolean }], the first one being a key frame
	function writeWebm({ codec, width, height, duration, frames }) {
		const clusters = [];
		for (const frame of frames) {
			const last = clusters.at(-1);
			if (!last || frame.key || frame.time - last.time > 30000) clusters.push({ time: frame.time, key: frame.key, frames: [frame] });
			else last.frames.push(frame);
		}
		const info = webmElement(
			0x1549a966,
			webmElement(0x2ad7b1, 1000000),
			webmElement(0x4489, webmFloat(duration)),
			webmElement(0x4d80, "Wallpaper Studio"),
			webmElement(0x5741, "Wallpaper Studio")
		);
		const tracks = webmElement(
			0x1654ae6b,
			webmElement(
				0xae,
				webmElement(0xd7, 1),
				webmElement(0x73c5, 1),
				webmElement(0x83, 1),
				webmElement(0x9c, 0),
				webmElement(0x86, codec),
				webmElement(0xe0, webmElement(0xb0, width), webmElement(0xba, height))
			)
		);
		const bodies = clusters.map(({ time, frames: inside }) =>
			webmElement(
				0x1f43b675,
				webmElement(0xe7, time),
				...inside.map((frame) => {
					const head = new Uint8Array(4);
					head[0] = 0x81;
					new DataView(head.buffer).setInt16(1, frame.time - time);
					head[3] = frame.key ? 0x80 : 0;
					return webmElement(0xa3, head, frame.data);
				})
			)
		);
		let place = info.length + tracks.length;
		const cues = [];
		for (const [i, body] of bodies.entries()) {
			if (clusters[i].key)
				cues.push(webmElement(0xbb, webmElement(0xb3, clusters[i].time), webmElement(0xb7, webmElement(0xf7, 1), webmElement(0xf1, place))));
			place += body.length;
		}
		return joinBytes([
			webmElement(
				0x1a45dfa3,
				webmElement(0x4286, 1),
				webmElement(0x42f7, 1),
				webmElement(0x42f2, 4),
				webmElement(0x42f3, 8),
				webmElement(0x4282, "webm"),
				webmElement(0x4287, 4),
				webmElement(0x4285, 2)
			),
			webmElement(0x18538067, info, tracks, ...bodies, webmElement(0x1c53bb6b, ...cues)),
		]);
	}

	/* ---------- colors taken from the picture ---------- */

	const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
	const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	const toGamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

	// Colors are [r, g, b] from 0 to 1. OKLCH is used because equal steps in it look equal.
	function toLch(rgb) {
		const [r, g, b] = rgb.map(toLinear);
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
		const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
		return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, c), (Math.atan2(c, a) * 180) / Math.PI];
	}

	function lchToLinear([light, chroma, hue]) {
		const a = chroma * Math.cos((hue * Math.PI) / 180);
		const b = chroma * Math.sin((hue * Math.PI) / 180);
		const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
		const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
		const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
		return [
			4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
			-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
			-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
		];
	}

	// Colors a screen can't show lose saturation until it can.
	function fromLch([light, chroma, hue]) {
		for (let c = chroma; ; c -= 0.005) {
			const rgb = lchToLinear([light, Math.max(0, c), hue]);
			if (c <= 0 || rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return rgb.map((v) => toGamma(clamp(v, 0, 1)));
		}
	}

	const brightness = (rgb) => {
		const [r, g, b] = rgb.map(toLinear);
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const contrast = (one, two) => {
		const [low, high] = [brightness(one), brightness(two)].sort((a, b) => a - b);
		return (high + 0.05) / (low + 0.05);
	};
	const mix = (top, under, amount) => top.map((v, i) => v * amount + under[i] * (1 - amount));
	const toHex = (rgb) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
	const fromHex = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

	// data: RGBA bytes of a small copy. Gives the strongest color and how dark and bright the picture gets.
	function readPalette(data) {
		const hues = Array.from({ length: 36 }, () => ({ weight: 0, light: 0, chroma: 0, x: 0, y: 0 }));
		const grays = [];
		let count = 0;
		for (let i = 0; i < data.length; i += 4) {
			if (data[i + 3] < 128) continue;
			const rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
			const [light, chroma, hue] = toLch(rgb);
			count++;
			grays.push(toGamma(brightness(rgb)));
			if (chroma < 0.03 || light < 0.12 || light > 0.97) continue;
			const weight = chroma * (1 - Math.abs(light - 0.6));
			const turn = (hue * Math.PI) / 180;
			const slot = hues[Math.floor((((hue % 360) + 360) % 360) / 10) % 36];
			slot.weight += weight;
			slot.light += light * weight;
			slot.chroma += chroma * weight;
			slot.x += Math.cos(turn) * weight;
			slot.y += Math.sin(turn) * weight;
		}
		if (!count) return { hue: 260, chroma: 0, dark: 0, bright: 0, swatches: ["#4a4a55", "#2c2c34", "#6a6a78", "#1d1d24"] };
		grays.sort((a, b) => a - b);
		const around = (i) => hues[(i + 35) % 36].weight + 2 * hues[i].weight + hues[(i + 1) % 36].weight;
		const best = hues.map((_, i) => i).reduce((a, b) => (around(b) > around(a) ? b : a));
		const { weight, chroma, x, y } = hues[best];
		const strong = weight / count > 0.0004;
		return {
			hue: strong ? Math.round((Math.atan2(y, x) * 180) / Math.PI) : 260,
			chroma: strong ? Number((chroma / weight).toFixed(3)) : 0,
			dark: Number(grays[Math.floor(count * 0.04)].toFixed(3)),
			bright: Number(grays[Math.floor(count * 0.96)].toFixed(3)),
			swatches: readSwatches(hues, count, grays[Math.floor(count / 2)]),
		};
	}

	// Four colors that show what the picture is about, the strongest first. Not too bright, since text goes over them.
	function readSwatches(hues, count, middle) {
		const found = [];
		for (const { weight, light, chroma, x, y } of [...hues].sort((a, b) => b.weight - a.weight)) {
			if (found.length === 4 || weight / count < 0.0008) break;
			const hue = (Math.atan2(y, x) * 180) / Math.PI;
			const far = found.every(([, , other]) => Math.abs(((hue - other + 540) % 360) - 180) > 24);
			if (far) found.push([clamp(light / weight, 0.3, 0.7), chroma / weight, hue]);
		}
		if (!found.length) found.push([clamp(middle, 0.3, 0.65), 0.01, 260]);
		// A picture with few colors gets lighter and darker versions of the ones it has.
		for (let i = 0; found.length < 4; i++) {
			const [light, chroma, hue] = found[i];
			found.push([clamp(light + (light > 0.5 ? -0.18 : 0.16), 0.2, 0.72), chroma * 0.9, hue + 12]);
		}
		return found.map((color) => toHex(fromLch(color)));
	}

	// Everything Spotify is painted with. `solid` is how strong the panels are, `dim` how far the picture is darkened.
	function makeColors({ palette, light, accent, solid, dim, readable, tinge = 1, over = 0 }) {
		const picked = accent ? toLch(fromHex(accent)) : null;
		const hue = picked && picked[1] > 0.02 ? picked[2] : palette.hue;
		const chroma = picked ? picked[1] : palette.chroma;
		const tint = Math.min(0.03, chroma * 0.2) * tinge;
		const at = (level, strength = tint) => fromLch([level, strength, hue]);
		const panel = light ? at(0.97, tint / 2) : at(0.17);
		const text = light ? at(0.2) : at(0.985, tint / 4);
		const subtext = light ? at(0.4) : at(0.82, tint / 2);

		// The color for buttons moves away from the panel until it stands out.
		const step = light ? -0.01 : 0.01;
		let level = picked ? picked[0] : light ? 0.52 : 0.76;
		const strength = picked ? chroma : chroma < 0.03 ? chroma : clamp(chroma, 0.1, 0.17);
		let button = at(level, strength);
		while (contrast(button, panel) < 4.5 && (light ? level > 0.05 : level < 0.97)) button = at((level += step), strength);

		// What is behind the text: the picture's brightest part for light text, its darkest for dark text.
		// `over` is how strong moving shapes in the button color are on top of it.
		const shade = light ? 1 - (1 - palette.dark) * (1 - dim) : palette.bright * (1 - dim);
		const behind = [[shade, shade, shade]];
		if (over) behind.push(mix(button, behind[0], over));
		let least = 0;
		const clear = () => behind.every((under) => contrast(subtext, mix(panel, under, least)) >= 4.5);
		if (readable) while (least < 1 && !clear()) least = Math.min(1, least + 0.01);
		const strong = Math.max(solid, least);

		const raised = (amount) => mix(text, panel, amount);
		const colors = {
			text,
			subtext,
			"sidebar-text": text,
			main: panel,
			"main-elevated": raised(0.07),
			highlight: raised(0.1),
			"highlight-elevated": raised(0.14),
			sidebar: panel,
			player: panel,
			card: raised(0.06),
			shadow: light ? at(0.6) : [0, 0, 0],
			"selected-row": text,
			button,
			"button-active": at(clamp(level + (light ? -0.04 : 0.05), 0, 0.97), strength),
			"button-disabled": raised(0.4),
			"tab-active": raised(0.14),
			notification: light ? at(0.45, strength) : at(0.42, strength),
			"notification-error": fromLch([light ? 0.5 : 0.55, 0.19, 25]),
			misc: raised(0.5),
		};
		return { colors, solid: Number(strong.toFixed(2)), least: Number(least.toFixed(2)), raisedFor: strong > solid + 0.005 };
	}

	/* ---------- settings ---------- */

	// Where someone lives, as far as the clock tells. Only used for which days are on at first, and for the seasons.
	const ZONE = attempt("time zone", () => Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "";
	const IN_USA = /^(US\/|Pacific\/Honolulu|America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Menominee|Louisville|Indianapolis|Indiana\/|Kentucky\/|North_Dakota\/))/.test(ZONE);
	// Every zone with its main city south of the equator, from the time zone database, plus the old names some computers still use.
	const IN_SOUTH = new RegExp(`^(${[
		"(Australia|Antarctica|Brazil|Chile)/.+",
		"Africa/(Blantyre|Brazzaville|Bujumbura|Dar_es_Salaam|Gaborone|Harare|Johannesburg|Kigali|Kinshasa|Luanda|Lubumbashi|Lusaka|Maputo|Maseru|Mbabane|Nairobi|Windhoek)",
		"America/(Araguaina|Argentina/.+|Asuncion|Bahia|Belem|Buenos_Aires|Campo_Grande|Catamarca|Cordoba|Coyhaique|Cuiaba|Eirunepe|Fortaleza|Guayaquil|Jujuy|La_Paz|Lima|Maceio|Manaus|Mendoza|Montevideo|Noronha|Porto_Acre|Porto_Velho|Punta_Arenas|Recife|Rio_Branco|Rosario|Santarem|Santiago|Sao_Paulo)",
		"Asia/(Dili|Jakarta|Jayapura|Makassar|Pontianak|Ujung_Pandang)",
		"Atlantic/(South_Georgia|St_Helena|Stanley)",
		"Indian/(Antananarivo|Chagos|Christmas|Cocos|Comoro|Kerguelen|Mahe|Mauritius|Mayotte|Reunion)",
		"Pacific/(Apia|Auckland|Bougainville|Chatham|Easter|Efate|Enderbury|Fakaofo|Fiji|Funafuti|Galapagos|Gambier|Guadalcanal|Kanton|Marquesas|Nauru|Niue|Norfolk|Noumea|Pago_Pago|Pitcairn|Port_Moresby|Rarotonga|Tahiti|Tongatapu|Wallis)",
	].join("|")})$`).test(ZONE);
	// Some days are at another time, or only known, in a few countries.
	const COUNTRY = IN_USA ? "usa" : Object.entries({
		canada: /^(Canada\/.+|America\/(Atikokan|Blanc-Sablon|Cambridge_Bay|Coral_Harbour|Creston|Dawson|Dawson_Creek|Edmonton|Fort_Nelson|Glace_Bay|Goose_Bay|Halifax|Inuvik|Iqaluit|Moncton|Montreal|Nipigon|Pangnirtung|Rainy_River|Rankin_Inlet|Regina|Resolute|St_Johns|Swift_Current|Thunder_Bay|Toronto|Vancouver|Whitehorse|Winnipeg|Yellowknife))$/,
		britain: /^(GB|GB-Eire|Europe\/(London|Belfast|Guernsey|Isle_of_Man|Jersey))$/,
		ireland: /^(Eire|Europe\/Dublin)$/,
		france: /^Europe\/Paris$/,
		mexico: /^(Mexico\/.+|America\/(Bahia_Banderas|Cancun|Chihuahua|Ciudad_Juarez|El_Salvador|Ensenada|Guatemala|Hermosillo|Matamoros|Mazatlan|Merida|Mexico_City|Monterrey|Ojinaga|Santa_Isabel|Tijuana))$/,
		oceania: /^(Australia\/.+|NZ|NZ-CHAT|Pacific\/(Auckland|Chatham))$/,
	}).find(([, zones]) => zones.test(ZONE))?.[0] ?? "";
	const USUAL_DAYS = [
		"newyear", "lunar", "valentine", "patrick", "fools", "easter", "earth", "may4", "mother", "father", "halloween", "christmas",
		...({
			usa: ["mlk", "presidents", "mardi", "cinco", "memorial", "juneteenth", "july4", "labor", "veterans", "thanksgiving"],
			canada: ["canada", "thanksgiving"], britain: ["bonfire"], france: ["bastille"],
		}[COUNTRY] ?? []),
	];

	const DEFAULTS = {
		source: "pictures", current: "", set: "", wall: "nights", presetWalls: true, holidayWalls: true, sharpen: "auto", effects: "auto",
		dim: 0.25, blur: 0, color: 1, vignette: 0, grain: 0, drift: false, change: "fade", fade: 0.8, speed: 1, withMusic: false, coverBlur: 40,
		solid: 0.45, apart: false, solidLeft: 0.45, solidMain: 0.45, solidRight: 0.45, solidPlayer: 0.45, frost: 24, round: 10, gap: 8,
		colors: "picture", accent: "#1ed760", tinge: 1, light: false, readable: true, headers: false, font: "",
		viz: "off", vizPlace: "bottom", vizFront: false, vizColor: "theme", vizOwn: "#ff4fa3", vizPower: 1, vizSize: 0.4, vizSolid: 0.85,
		vizBars: 64, vizSoft: 0.5, vizMirror: false, vizDelay: 0, pulse: 0, glow: 0, weather: "off", weatherAmount: 0.5,
		bar: "off", saber: "blue", loud: false, lights: "off", holiday: "off", byDate: false, days: USUAL_DAYS,
		rotate: "off", minutes: 10, shuffle: false,
		css: "", cssOn: false,
		sets: [], looks: [], rules: [], welcomed: false,
	};
	const RANGES = {
		dim: [0, 0.9], blur: [0, 60], coverBlur: [0, 60], color: [0, 2], vignette: [0, 1], grain: [0, 1], fade: [0.2, 5], speed: [0.25, 2],
		solid: [0, 1], solidLeft: [0, 1], solidMain: [0, 1], solidRight: [0, 1], solidPlayer: [0, 1], frost: [0, 60], round: [0, 24], gap: [0, 24],
		tinge: [0, 3], minutes: [1, 120],
		vizPower: [0.2, 2], vizSize: [0.1, 1], vizSolid: [0.05, 1], vizBars: [12, 160], vizSoft: [0, 1], vizDelay: [-500, 500],
		pulse: [0, 1], glow: [0, 1], weatherAmount: [0.1, 1],
	};
	const CHOICES = {
		sharpen: ["auto", "best", "fast", "off"], effects: ["auto", "full", "light"], source: ["pictures", "ready", "cover", "colors"], wall: [...Object.keys(WALL_SETS), ...Object.keys(WALLS)], rotate: ["off", "song", "time"],
		colors: ["picture", "album", "own"], change: ["fade", "zoom", "slide", "none"],
		viz: ["off", "bars", "blocks", "wave", "ring", "frame", "sparks"], vizPlace: ["bottom", "middle", "top"], vizColor: ["theme", "album", "rainbow", "own"],
		weather: ["off", "snow", "rain", "stars", "petals", "confetti", "fireworks", "bats", "spores", "hearts", "clovers", "ducks", "eggs", "leaves", "marigolds", "lanterns", "fireflies", "moons", "powder", "poppies"],
		bar: ["off", "saber", "candy", "pumpkin", "sparkler", "cat", "torch", "lantern", "heart", "gold", "paint", "duck", "bunny", "pride", "stars", "skull", "diya", "turkey", "candle", "moon", "blossom", "sun", "leaf", "ice", "tulip", "globe", "letter", "tie", "dove", "book", "tophat", "mask", "maraca", "poppy", "burst", "hardhat", "medal", "kinara", "fanous", "sprouts", "cup", "drop", "lotus", "maple", "rosette", "apple", "mooncake", "pretzel", "sticks", "campfire"], saber: ["blue", "green", "red", "purple", "yellow", "white"],
		lights: ["off", "colorful", "warm", "spooky", "gold", "lanterns", "hearts", "green", "pastel", "rainbow", "flag", "banner", "blue", "icy", "mardi", "heritage", "redwhite"],
	};
	const HEX = ["accent", "vizOwn"];
	// What a look is made of. Everything else is about your pictures or this computer.
	const LOOK = [
		"dim", "blur", "coverBlur", "color", "vignette", "grain", "drift", "change", "fade", "speed", "withMusic",
		"solid", "apart", "solidLeft", "solidMain", "solidRight", "solidPlayer", "frost", "round", "gap",
		"colors", "accent", "tinge", "light", "readable", "headers", "font",
		"viz", "vizPlace", "vizFront", "vizColor", "vizOwn", "vizPower", "vizSize", "vizSolid", "vizBars", "vizSoft", "vizMirror", "pulse", "glow", "weather", "weatherAmount",
		"bar", "saber", "loud", "lights",
	];
	const CALM = { viz: "off", pulse: 0, glow: 0, weather: "off", drift: false, vignette: 0, grain: 0 };
	const PRESETS = {
		Clear: { ...CALM, dim: 0.1, blur: 0, solid: 0.25, frost: 0 },
		Frosted: { ...CALM, dim: 0.25, blur: 0, solid: 0.45, frost: 24 },
		Dreamy: { ...CALM, dim: 0.3, blur: 24, solid: 0.3, frost: 0, drift: true },
		Focus: { ...CALM, dim: 0.55, blur: 6, solid: 0.75, frost: 12 },
		Party: { ...CALM, dim: 0.35, blur: 0, solid: 0.3, frost: 0, viz: "bars", vizColor: "rainbow", pulse: 0.5, glow: 0.4 },
		Cinema: { ...CALM, dim: 0.2, blur: 0, solid: 0.35, frost: 8, vignette: 0.7, grain: 0.35, drift: true },
	};
	// With their own wallpapers off, the presets leave your picture where it is.
	const sceneValues = ({ values }, walls = settings.presetWalls) => (values.source === "ready" && !walls ? { ...values, source: "pictures" } : values);
	// A scene also decides what is shown, so it can't be part of a rule. It starts from the same place every time.
	const READY_KEYS = [
		"source", "wall", "rotate", "dim", "blur", "coverBlur", "color", "vignette", "grain", "drift", "change", "fade", "withMusic", "solid", "apart", "frost", "colors", "tinge",
		"viz", "vizPlace", "vizFront", "vizColor", "vizPower", "vizSize", "vizSolid", "vizBars", "vizSoft", "vizMirror", "pulse", "glow", "weather", "weatherAmount",
	];
	const scene = (hint, change) => ({ hint, values: { ...Object.fromEntries(READY_KEYS.map((key) => [key, DEFAULTS[key]])), ...change } });
	const albumScene = (hint, change) => ({ ...scene(hint, { colors: "album", frost: 0, ...change }), album: true });
	const READY_MADE = {
		Static: scene("A picture, nothing extra", { source: "ready", wall: "alps", dim: 0.2, solid: 0.5 }),
		Animated: scene("Drifting, with stars", { source: "ready", wall: "nights", drift: true, rotate: "time", fade: 2.5, frost: 8, solid: 0.35, weather: "stars" }),
		Slideshow: scene("New picture each song", { source: "ready", wall: "places", rotate: "song", change: "zoom", fade: 1.2, frost: 12, solid: 0.4 }),
		Rainy: scene("Dark, calm, rain", { source: "ready", wall: "rainy", dim: 0.45, blur: 3, color: 0.75, vignette: 0.5, frost: 0, solid: 0.45, weather: "rain", weatherAmount: 0.6 }),
		"Cover Art": albumScene("The cover, big and clear", { source: "cover", coverBlur: 0, change: "zoom", fade: 1.2, dim: 0.3, solid: 0.3 }),
		Dynamic: albumScene("Soft cover with a glow", { source: "cover", fade: 1.5, solid: 0.35, glow: 0.3 }),
		"Album Colors": albumScene("Only its colors, calm", { source: "colors", fade: 2, dim: 0, color: 1.4, solid: 0.2, tinge: 1.5 }),
		Aura: albumScene("Its colors and a wave", { source: "colors", fade: 2, dim: 0.15, solid: 0.25, viz: "wave", vizSolid: 0.5, vizSoft: 0.8 }),
		Tinted: albumScene("A picture, its colors", { source: "ready", wall: "mist", dim: 0.2, solid: 0.45, tinge: 3 }),
		Visualizer: albumScene("Bars in its colors", { source: "ready", wall: "citynight", colors: "picture", dim: 0.4, solid: 0.25, viz: "bars", vizColor: "album", vizMirror: true, vizSize: 0.6, pulse: 0.25 }),
		Halo: albumScene("A ring on the cover", { source: "cover", solid: 0.2, viz: "ring", vizColor: "album", vizPlace: "middle", vizSize: 0.6, pulse: 0.15 }),
		Concert: albumScene("Beats on all four sides", { source: "cover", coverBlur: 10, dim: 0.5, color: 1.6, solid: 0.15, viz: "frame", vizColor: "album", vizSize: 0.5, vizSolid: 1, vizPower: 1.3, pulse: 0.35, glow: 0.7 }),
		Embers: albumScene("Sparks in its colors", { source: "colors", fade: 2, dim: 0.5, color: 1.3, solid: 0.15, viz: "sparks", vizColor: "album", vizSize: 1, vizSolid: 1, vizPower: 2, vizBars: 160, glow: 0.5, vignette: 0.4 }),
		"Old Film": albumScene("Black and white, grainy", { source: "cover", coverBlur: 2, dim: 0.35, color: 0.1, solid: 0.3, vignette: 0.8, grain: 0.6, drift: true, fade: 2 }),
	};

	/* holidays and seasons */

	// Noon, so a change to summer time never moves a day.
	const dayAt = (year, month, day) => new Date(year, month - 1, day, 12);
	const later = (date, days) => dayAt(date.getFullYear(), date.getMonth() + 1, date.getDate() + days);
	// Holidays that follow the moon: the days in a part of the year that are day `day` of month `month` there. Chromium knows these calendars.
	function moonDays(calendar, month, day, from, to) {
		const reader = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { month: "numeric", day: "numeric" });
		if (reader.resolvedOptions().calendar !== calendar) return [];
		const found = [];
		for (let date = from; date <= to; date = later(date, 1)) {
			const parts = Object.fromEntries(reader.formatToParts(date).map(({ type, value }) => [type, value]));
			if (parts.day === String(day) && (!month || month.test(parts.month))) found.push(date);
		}
		return found;
	}
	function easterDay(year) {
		const [a, b, c] = [year % 19, Math.floor(year / 100), year % 100];
		const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
		const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
		const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
		return dayAt(year, Math.floor(n / 31), (n % 31) + 1);
	}
	// The first day in every year and how many days it lasts.
	const every = (month, day) => (year) => [dayAt(year, month, day)];
	// The first, second, third... of a day of the week in a month. 0 is Sunday.
	const nth = (year, month, weekday, count) => dayAt(year, month, 1 + ((weekday - dayAt(year, month, 1).getDay() + 7) % 7) + (count - 1) * 7);
	const lastOf = (year, month, weekday) => later(nth(year, month + 1, weekday, 1), -7);
	const wholeYear = (year) => [dayAt(year, 1, 1), dayAt(year, 12, 31)];
	function motherDay(year) {
		if (COUNTRY === "britain" || COUNTRY === "ireland") return later(easterDay(year), -21);
		if (COUNTRY === "mexico") return dayAt(year, 5, 10);
		// In France it moves a week when it would be on Pentecost.
		if (COUNTRY === "france") return +lastOf(year, 5, 0) === +later(easterDay(year), 49) ? nth(year, 6, 0, 1) : lastOf(year, 5, 0);
		return nth(year, 5, 0, 2);
	}
	// Until the first Sunday in October, or until Germany's national day on the 3rd when that is later.
	const oktoberfestEnd = (day) => new Date(Math.max(nth(day.getFullYear(), 10, 0, 1), dayAt(day.getFullYear(), 10, 3)));
	// A season lasts until the next one starts.
	const seasonEnd = (day) => later(dayAt(day.getFullYear(), day.getMonth() + 4, 1), -1);
	// The calendar inside Chromium is a day off in these two years, because the new moon comes within minutes of midnight in China.
	const NEW_YEARS = { 2027: dayAt(2027, 2, 6), 2030: dayAt(2030, 2, 3) };
	const lunarNewYear = (year) => (NEW_YEARS[year] ? [NEW_YEARS[year]] : moonDays("chinese", /^1$/, 1, dayAt(year, 1, 20), dayAt(year, 2, 22)));
	const season = (north) => (year) => [dayAt(year, IN_SOUTH ? ((north + 5) % 12) + 1 : north, 1)];

	// One goes over everything else while it lasts, and changes no settings.
	const festive = (accent, bar, lights, weather, weatherAmount, more = {}) => ({ colors: "own", accent, tinge: 2, bar, lights, weather, weatherAmount, ...more });
	const HOLIDAYS = {
		newyear: { name: "New Year", kind: "popular", hint: "Fireworks, gold lights and a sparkler", first: every(12, 31), days: 2, values: festive("#ffcf4d", "sparkler", "warm", "fireworks", 0.5) },
		valentine: { name: "Valentine's Day", kind: "popular", hint: "Falling hearts, all in pink", first: every(2, 10), days: 5, values: festive("#ff5c8a", "heart", "hearts", "hearts", 0.5) },
		women: { name: "Women's Day", kind: "popular", hint: "Petals in the wind and a tulip", first: every(3, 8), days: 1, values: festive("#b57bff", "tulip", "pastel", "petals", 0.6) },
		patrick: { name: "St. Patrick's Day", kind: "popular", hint: "Clovers, a rainbow and a pot of gold", first: every(3, 14), days: 4, values: festive("#3ccf5a", "gold", "green", "clovers", 0.55) },
		fools: { name: "April Fools", kind: "popular", hint: "Rubber ducks, and the picture upside down", first: every(4, 1), days: 1, values: festive("#ffd21f", "duck", "colorful", "ducks", 0.5, { flip: true }) },
		easter: { name: "Easter", kind: "popular", hint: "Painted eggs, pastel lights and a bunny", first: (year) => [later(easterDay(year), -2)], days: 4, values: festive("#f59ac4", "bunny", "pastel", "eggs", 0.5) },
		earth: { name: "Earth Day", kind: "popular", hint: "Fireflies, green lights and a globe", first: every(4, 22), days: 1, values: festive("#4fc46a", "globe", "green", "fireflies", 0.6) },
		mother: { name: "Mother's Day", kind: "popular", hint: "Petals, soft lights and a love letter", first: (year) => [later(motherDay(year), -1)], days: 2, values: festive("#ff8fb0", "letter", "pastel", "petals", 0.6) },
		father: { name: "Father's Day", kind: "popular", hint: "Stars, blue lights and a necktie", first: (year) => [later(COUNTRY === "oceania" ? nth(year, 9, 0, 1) : nth(year, 6, 0, 3), -1)], days: 2, values: festive("#5b9bff", "tie", "blue", "stars", 0.6) },
		pride: { name: "Pride", kind: "popular", hint: "Rainbow lights and confetti", first: every(6, 1), days: 30, values: festive("#c86bff", "pride", "rainbow", "confetti", 0.4) },
		halloween: { name: "Halloween", kind: "popular", hint: "Bats, orange and purple lights and a pumpkin", first: every(10, 20), days: 12, values: festive("#ff8a1f", "pumpkin", "spooky", "bats", 0.5) },
		christmas: { name: "Christmas", kind: "popular", hint: "Snow, colored lights and a candy cane", first: every(12, 1), days: 26, values: festive("#f0414b", "candy", "colorful", "snow", 0.6) },
		mlk: { name: "MLK Day", kind: "usa", hint: "Stars, warm lights and a dove", first: (year) => [nth(year, 1, 1, 3)], days: 1, values: festive("#e8b75a", "dove", "warm", "stars", 0.7) },
		blackhistory: { name: "Black History", kind: "usa", hint: "Red, gold and green, and a book", first: every(2, 1), last: (day) => later(dayAt(day.getFullYear(), 3, 1), -1), days: 28, values: festive("#f0a92b", "book", "heritage", "stars", 0.6) },
		presidents: { name: "Presidents' Day", kind: "usa", hint: "Stars, flag colors and a top hat", first: (year) => [nth(year, 2, 1, 3)], days: 1, values: festive("#5b8cff", "tophat", "flag", "stars", 0.6) },
		mardi: { name: "Mardi Gras", kind: "usa", hint: "Purple, green and gold confetti and a mask", first: (year) => [later(easterDay(year), -51)], sparks: ["#9b4be0", "#2fbf55", "#ffcf4d"], days: 5, values: festive("#b266ff", "mask", "mardi", "confetti", 0.5) },
		cinco: { name: "Cinco de Mayo", kind: "usa", hint: "Confetti, paper flags and a maraca", first: every(5, 5), sparks: ["#1fa35a", "#ffffff", "#e8323c", "#ffcf4d"], days: 1, values: festive("#2fbf6b", "maraca", "banner", "confetti", 0.45) },
		memorial: { name: "Memorial Day", kind: "usa", hint: "Falling poppies and flag colors", first: (year) => [later(lastOf(year, 5, 1), -2)], days: 3, values: festive("#e8434a", "poppy", "flag", "poppies", 0.35) },
		juneteenth: { name: "Juneteenth", kind: "usa", hint: "Red, white and blue fireworks and a star", first: every(6, 19), sparks: ["#ff3b4a", "#ffffff", "#4d86ff"], days: 1, values: festive("#f0434f", "burst", "flag", "fireworks", 0.45) },
		july4: { name: "4th of July", kind: "usa", hint: "Red, white and blue fireworks", first: every(7, 1), days: 4, sparks: ["#ff3b4a", "#ffffff", "#4d86ff"], values: festive("#5b8cff", "stars", "flag", "fireworks", 0.5) },
		labor: { name: "Labor Day", kind: "usa", hint: "Confetti, flag colors and a hard hat", first: (year) => [later(nth(year, 9, 1, 1), -2)], sparks: ["#ff3b4a", "#ffffff", "#4d86ff"], days: 3, values: festive("#ffc233", "hardhat", "flag", "confetti", 0.35) },
		veterans: { name: "Veterans Day", kind: "usa", hint: "Stars, flag colors and a medal", first: every(11, 11), days: 1, values: festive("#e0b04a", "medal", "flag", "stars", 0.7) },
		thanksgiving: { name: "Thanksgiving", kind: "usa", hint: "Autumn leaves, warm lights and a turkey", first: (year) => [later(COUNTRY === "canada" ? nth(year, 10, 1, 2) : nth(year, 11, 4, 4), -3)], days: 4, values: festive("#f0933a", "turkey", "warm", "leaves", 0.45) },
		kwanzaa: { name: "Kwanzaa", kind: "usa", hint: "Seven candles in red, black and green", first: every(12, 26), days: 7, values: festive("#e8434a", "kinara", "heritage", "stars", 0.6) },
		lunar: { name: "Lunar New Year", kind: "world", hint: "Sky lanterns, red and gold", first: (year) => lunarNewYear(year).map((day) => later(day, -1)), days: 16, evening: true, values: festive("#f5402c", "lantern", "lanterns", "lanterns", 0.6) },
		ramadan: { name: "Ramadan", kind: "world", hint: "Moons, gold lights and a lantern", first: (year) => moonDays("islamic-umalqura", /^9$/, 1, ...wholeYear(year)), last: (day) => later(moonDays("islamic-umalqura", /^10$/, 1, later(day, 28), later(day, 31))[0], -1), days: 30, values: festive("#b48cff", "fanous", "gold", "moons", 0.4) },
		eid: { name: "Eid", kind: "world", hint: "Moons and stars, green and gold", first: (year) => [...moonDays("islamic-umalqura", /^10$/, 1, dayAt(year, 1, 1), dayAt(year, 12, 31)), ...moonDays("islamic-umalqura", /^12$/, 10, dayAt(year, 1, 1), dayAt(year, 12, 31))].map((day) => later(day, -1)), days: 4, values: festive("#2fc99a", "moon", "gold", "moons", 0.5) },
		nowruz: { name: "Nowruz", kind: "world", hint: "Petals, pastel lights and fresh sprouts", first: (year) => moonDays("persian", /^1$/, 1, dayAt(year, 3, 18), dayAt(year, 3, 23)), days: 13, values: festive("#5fc27a", "sprouts", "pastel", "petals", 0.6) },
		holi: { name: "Holi", kind: "world", hint: "Clouds of colored powder", first: (year) => moonDays("chinese", null, 15, dayAt(year, 2, 27), dayAt(year, 3, 28)).slice(0, 1), days: 3, values: festive("#ff4f9a", "paint", "rainbow", "powder", 1) },
		passover: { name: "Passover", kind: "world", hint: "Petals, blue lights and a silver cup", first: (year) => moonDays("hebrew", /^([78]|Nisan)$/, 15, dayAt(year, 3, 26), dayAt(year, 4, 26)).map((day) => later(day, -1)), days: 9, evening: true, values: festive("#7fa8ff", "cup", "blue", "petals", 0.5) },
		songkran: { name: "Songkran", kind: "world", hint: "Water from above and paper flags", first: every(4, 13), days: 3, values: festive("#38b6e8", "drop", "banner", "rain", 0.5) },
		vesak: { name: "Vesak", kind: "world", hint: "Sky lanterns, gold lights and a lotus", first: (year) => moonDays("chinese", /^4$/, 15, dayAt(year, 5, 1), dayAt(year, 6, 15)), days: 1, values: festive("#ff9ec4", "lotus", "gold", "lanterns", 0.5) },
		canada: { name: "Canada Day", kind: "world", hint: "Red and white fireworks and a maple leaf", first: every(7, 1), sparks: ["#ff3b4a", "#ffffff", "#ff8a92"], days: 1, values: festive("#f0434f", "maple", "redwhite", "fireworks", 0.5) },
		bastille: { name: "Bastille Day", kind: "world", hint: "Blue, white and red fireworks", first: every(7, 14), sparks: ["#ff3b4a", "#ffffff", "#4d86ff"], days: 1, values: festive("#5b8cff", "rosette", "flag", "fireworks", 0.5) },
		rosh: { name: "Rosh Hashanah", kind: "world", hint: "Stars, honey gold lights and an apple", first: (year) => moonDays("hebrew", /^(1|Tishri)$/, 1, dayAt(year, 9, 4), dayAt(year, 10, 7)).map((day) => later(day, -1)), days: 3, evening: true, values: festive("#f0a92b", "apple", "gold", "stars", 0.6) },
		midautumn: { name: "Mid-Autumn", kind: "world", hint: "Sky lanterns, red lights and a mooncake", first: (year) => moonDays("chinese", /^8$/, 15, dayAt(year, 9, 5), dayAt(year, 10, 10)).map((day) => later(day, -1)), days: 3, values: festive("#ffb84d", "mooncake", "lanterns", "lanterns", 0.5) },
		oktoberfest: { name: "Oktoberfest", kind: "world", hint: "Blue and white, and a pretzel", first: (year) => [later(dayAt(year, 9, 15), 6 - dayAt(year, 9, 15).getDay() || 7)], last: oktoberfestEnd, sparks: ["#3f86f5", "#ffffff", "#9cc8ff"], days: 16, values: festive("#5aa9f5", "pretzel", "blue", "confetti", 0.35) },
		navratri: { name: "Navratri", kind: "world", hint: "Confetti, bright lights and dandiya sticks", first: (year) => moonDays("chinese", null, 1, dayAt(year, 9, 18), dayAt(year, 10, 17)).slice(-1), sparks: ["#ff3f8f", "#ffcf4d", "#ff7a2a", "#2fbf8f"], days: 10, values: festive("#ff5f8f", "sticks", "rainbow", "confetti", 0.45) },
		diwali: { name: "Diwali", kind: "world", hint: "Golden fireworks and an oil lamp", first: (year) => moonDays("chinese", null, 1, dayAt(year, 10, 17), dayAt(year, 11, 15)).map((day) => later(day, -3)), days: 5, sparks: ["#ffcf4d", "#ff9d1c", "#ff5fa2", "#ffe9a0"], values: festive("#ffab2e", "diya", "gold", "fireworks", 0.4) },
		dead: { name: "Day of the Dead", kind: "world", hint: "Marigolds, paper flags and a sugar skull", first: every(11, 1), days: 2, values: festive("#ff9d1c", "skull", "banner", "marigolds", 0.5) },
		bonfire: { name: "Bonfire Night", kind: "world", hint: "Fireworks, warm lights and a campfire", first: every(11, 5), sparks: ["#ff9d1c", "#ffcf4d", "#ff5a3c", "#ffe9a0"], days: 1, values: festive("#ff7a2a", "campfire", "warm", "fireworks", 0.5) },
		hanukkah: { name: "Hanukkah", kind: "world", hint: "Stars, blue lights and a candle", first: (year) => moonDays("hebrew", /^(3|Kislev)$/, 25, dayAt(year, 11, 24), dayAt(year, 12, 31)).map((day) => later(day, -1)), days: 9, evening: true, values: festive("#5b9bff", "candle", "blue", "stars", 0.7) },
		spring: { name: "Spring", kind: "season", hint: "Petals in the wind and a blossom", first: season(3), last: seasonEnd, days: 92, values: festive("#f48fb1", "blossom", "off", "petals", 0.6) },
		summer: { name: "Summer", kind: "season", hint: "Fireflies and a warm sun", first: season(6), last: seasonEnd, days: 92, values: festive("#ffc233", "sun", "off", "fireflies", 0.6) },
		autumn: { name: "Autumn", kind: "season", hint: "Falling leaves in warm colors", first: season(9), last: seasonEnd, days: 92, values: festive("#e8742c", "leaf", "off", "leaves", 0.6) },
		winter: { name: "Winter", kind: "season", hint: "Snow, icy lights and a snowflake", first: season(12), last: seasonEnd, days: 92, values: festive("#8fd0f7", "ice", "icy", "snow", 0.7) },
		// Spotify hid these in its own app once. Everything above is new.
		may4: { name: "May the 4th", kind: "spotify", hint: "The lightsaber from 2015, and stars", first: every(5, 4), days: 1, values: { bar: "saber", weather: "stars", weatherAmount: 0.8 } },
		upside: { name: "Upside Down", kind: "spotify", hint: "The flashlight from Stranger Things, and spores", values: { bar: "torch", weather: "spores", weatherAmount: 0.7, color: 0.45, dim: 0.5, vignette: 0.9 } },
		candy: { name: "Candy Cane", kind: "spotify", hint: "Snow and a candy cane, from Christmas 2019", values: { bar: "candy", weather: "snow", weatherAmount: 0.6 } },
		cat: { name: "Rainbow Cat", kind: "spotify", hint: "A pixel cat runs through space on a rainbow", values: { bar: "cat", weather: "off" }, withWall: { blur: 0 } },
	};
	CHOICES.holiday = ["off", ...Object.keys(HOLIDAYS)];
	const DATED = Object.keys(HOLIDAYS).filter((key) => HOLIDAYS[key].first);

	// The times one is on that begin in a year, as [first day, last day].
	const spanCache = new Map();
	function spansOf(key, year) {
		const id = `${key} ${year}`;
		if (!spanCache.has(id)) {
			const { first, days, last = (day) => later(day, days - 1) } = HOLIDAYS[key];
			spanCache.set(id, (attempt(`the days of ${key}`, () => first(year)) ?? []).map((day) => [day, last(day)]));
		}
		return spanCache.get(id);
	}
	const noon = (date) => dayAt(date.getFullYear(), date.getMonth() + 1, date.getDate());
	// The one that is on now, or else the next one.
	function nextSpan(key, date = new Date()) {
		const day = noon(date);
		return [-1, 0, 1, 2].flatMap((more) => spansOf(key, day.getFullYear() + more)).filter(([, last]) => last >= day).sort((a, b) => a[0] - b[0])[0] ?? null;
	}
	// When two are on together the shorter one shows, so Valentine's Day is not lost in Lunar New Year.
	function holidayOn(date = new Date(), keys = settings.days) {
		const day = noon(date);
		// Some start in the evening of their first day.
		const begun = (key, first) => first < day || (+first === +day && (!HOLIDAYS[key].evening || date.getHours() >= 17));
		return keys.filter((key) => begun(key, nextSpan(key, date)?.[0])).sort((a, b) => HOLIDAYS[a].days - HOLIDAYS[b].days)[0] ?? "";
	}
	// One you picked yourself goes before the one of today.
	const holidayNow = () => (settings.holiday !== "off" ? settings.holiday : settings.byDate ? holidayOn() : "");

	const words = (value, most = 80) => (typeof value === "string" ? value.trim().slice(0, most) : "");
	const listOf = (value, read) => (Array.isArray(value) ? value.slice(0, 500).map(read).filter(Boolean) : undefined);
	const readSet = (set) => words(set?.id) && words(set.name) && Array.isArray(set.pictures)
		&& { id: words(set.id), name: words(set.name, 40), pictures: [...new Set(set.pictures.filter((id) => typeof id === "string"))] };
	const readLook = (look) => words(look?.name) && look.values && typeof look.values === "object" && { name: words(look.name, 24), values: cleanSettings(look.values, LOOK) };
	const readRule = (rule) => {
		const kept = Object.fromEntries(["id", "kind", "value", "name", "show", "look"].map((part) => [part, words(rule?.[part], 200)]));
		return kept.id && kept.value && kept.name && Object.hasOwn(KINDS, kept.kind) && (kept.show || kept.look) ? kept : null;
	};

	const readDay = (key) => DATED.includes(key) && key;

	// Only values of the right kind get through, whether they come from Spotify's storage or a friend's file.
	function cleanSettings(saved, keys = Object.keys(DEFAULTS)) {
		const clean = {};
		for (const key of keys) {
			const value = saved?.[key];
			if (RANGES[key]) {
				if (Number.isFinite(value)) clean[key] = clamp(value, ...RANGES[key]);
			} else if (CHOICES[key]) {
				if (CHOICES[key].includes(value)) clean[key] = value;
			} else if (HEX.includes(key)) {
				if (/^#[0-9a-f]{6}$/i.test(value)) clean[key] = value.toLowerCase();
			} else if (key === "font") {
				if (typeof value === "string") clean[key] = value.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60);
			} else if (key === "css") {
				if (typeof value === "string") clean[key] = value.slice(0, 50000);
			} else if (Array.isArray(DEFAULTS[key])) {
				const list = listOf(value, { sets: readSet, looks: readLook, rules: readRule, days: readDay }[key]);
				if (list) clean[key] = list;
			} else if (typeof value === typeof DEFAULTS[key]) clean[key] = value;
		}
		return clean;
	}

	// When a rule can apply, from the most exact to the broadest. New rules go in that order.
	const KINDS = { place: "Playlist or album", artist: "Artist", genre: "Genre", mood: "Mood", time: "Time of day" };

	const settings = { ...DEFAULTS };
	try {
		Object.assign(settings, cleanSettings(JSON.parse(Spicetify.LocalStorage.get(STORE) ?? "{}")));
	} catch {
		// Unreadable settings fall back to the defaults.
	}

	const keepSettings = () => {
		keepTimer = 0;
		attempt("settings", () => Spicetify.LocalStorage.set(STORE, JSON.stringify(settings)));
	};
	let keepTimer = 0;
	function saveSettings(change) {
		Object.assign(settings, change);
		clearTimeout(keepTimer);
		keepTimer = setTimeout(keepSettings, 300);
		refresh();
	}
	// Closing Spotify right after a change must not lose it.
	function keepNow() {
		if (!keepTimer) return;
		clearTimeout(keepTimer);
		keepSettings();
	}
	listen(window, "pagehide", keepNow);

	/* ---------- the pictures, kept on this computer ---------- */

	const finished = (request) =>
		new Promise((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});

	let opening = null;
	function database() {
		opening ??= new Promise((resolve, reject) => {
			const request = indexedDB.open("wallpaper-studio", 1);
			request.onupgradeneeded = () => {
				request.result.createObjectStore("pictures", { keyPath: "id" });
				request.result.createObjectStore("files");
			};
			request.onsuccess = () => {
				// Closed from outside (cleared storage, for example): the next use opens it again.
				request.result.onclose = () => (opening = null);
				request.result.onversionchange = () => {
					request.result.close();
					opening = null;
				};
				resolve(request.result);
			};
			request.onerror = () => reject(request.error);
		}).catch((error) => {
			opening = null;
			throw error;
		});
		return opening;
	}

	async function stored(store, mode, action) {
		const transaction = (await database()).transaction(store, mode);
		const done = new Promise((resolve, reject) => {
			transaction.oncomplete = resolve;
			transaction.onabort = transaction.onerror = () => reject(transaction.error);
		});
		let request = null;
		try {
			request = action(transaction.objectStore(store));
		} catch (error) {
			// Nothing of it is kept, also not what went in before the mistake.
			done.catch(() => {});
			transaction.abort();
			throw error;
		}
		const result = await Promise.all([finished(request), done]);
		return result[0];
	}

	const pictures = new Map();

	const noSpace = (error) => (error?.name === "QuotaExceededError" ? new Problem("There is no space left for this picture") : error);

	// All of them or none, so trying again after a failure never makes doubles.
	async function keepPictures(list) {
		if (!list.length) return;
		try {
			await stored("pictures", "readwrite", (store) => list.map((picture) => store.put(picture)).at(-1));
		} catch (error) {
			throw noSpace(error);
		}
		for (const picture of list) pictures.set(picture.id, picture);
	}

	async function keepPicture(picture) {
		// In the list first, so whatever else is saved while this is being written builds on the new one.
		const before = pictures.get(picture.id);
		pictures.set(picture.id, picture);
		try {
			await stored("pictures", "readwrite", (store) => store.put(picture));
		} catch (error) {
			if (pictures.get(picture.id) === picture) {
				if (before) pictures.set(picture.id, before);
				else pictures.delete(picture.id);
			}
			throw noSpace(error);
		}
	}

	async function dropPicture(id) {
		const picture = pictures.get(id);
		if (!picture) return;
		// Out of the list first, so nothing that still works on it can write it back.
		pictures.delete(id);
		try {
			await stored("pictures", "readwrite", (store) => store.delete(id));
		} catch (error) {
			const all = [...pictures.values(), picture].sort((a, b) => a.added - b.added);
			pictures.clear();
			for (const one of all) pictures.set(one.id, one);
			throw error;
		}
		const next = settings.current === id ? ([...pictures.keys()][0] ?? "") : settings.current;
		saveSettings({
			current: next,
			sets: settings.sets.map((set) => ({ ...set, pictures: set.pictures.filter((one) => one !== id) })),
			rules: rulesWithout(`picture:${id}`),
		});
	}

	// What a rule showed is gone. If it also had a look, that part stays.
	const rulesWithout = (show) => settings.rules.map((rule) => (rule.show === show ? { ...rule, show: "" } : rule)).filter((rule) => rule.show || rule.look);

	const setOf = (id) => settings.sets.find((set) => set.id === id);
	const picturesOf = (id) => setOf(id)?.pictures.filter((one) => pictures.has(one)) ?? [];

	// The pictures that take turns: the chosen set, or all of them.
	const pool = () => {
		const chosen = picturesOf(settings.set);
		return chosen.length ? chosen : [...pictures.keys()];
	};

	// Skipping doesn't stop a download, so the next picture waits for the same one.
	const downloads = new Map();
	function getModel(kind) {
		if (!downloads.has(kind)) downloads.set(kind, findModel(kind).finally(() => downloads.delete(kind)));
		return downloads.get(kind);
	}

	const findModel = (kind) => getFile(MODELS[kind], FILES, 180000);

	// Downloads something once, and keeps it. Only the exact file this version was made with gets through.
	async function getFile({ name, sha256 }, places, longest) {
		const matches = async (data) => {
			const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
			return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("") === sha256;
		};
		const kept = await stored("files", "readonly", (store) => store.get(name)).catch(() => null);
		if (kept && (await matches(kept))) return kept;
		for (const place of places) {
			try {
				const answer = await fetch(place + name, { signal: AbortSignal.timeout(longest) });
				if (!answer.ok) continue;
				const data = await answer.arrayBuffer();
				if (!(await matches(data))) continue;
				await stored("files", "readwrite", (store) => store.put(data, name)).catch(() => {});
				return data;
			} catch {
				// The next address gets its turn.
			}
		}
		throw new Error(`${name} could not be downloaded`);
	}

	/* ---------- getting a picture, GIF or video ready ---------- */

	const TYPES = {
		jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", apng: "image/png", webp: "image/webp", gif: "image/gif",
		avif: "image/avif", jxl: "image/jxl", bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml", heic: "image/heic", heif: "image/heic",
		webm: "video/webm", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo",
	};
	const typeOf = (file) => file.type || TYPES[file.name?.split(".").pop().toLowerCase()] || "";

	// The largest size that can ever be seen: the whole screen, with some room to zoom in.
	const memory = navigator.deviceMemory ?? 8;
	const screenSize = () => {
		const scale = Math.max(1, devicePixelRatio);
		const sides = [screen.width * scale, screen.height * scale].sort((a, b) => b - a);
		return { width: Math.max(1920, sides[0]), height: Math.max(1080, sides[1]) };
	};

	function canvasOf(source, width, height) {
		const canvas = new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
		const ink = canvas.getContext("2d");
		ink.imageSmoothingQuality = "high";
		ink.drawImage(source, 0, 0, canvas.width, canvas.height);
		return canvas;
	}

	// Halving step by step keeps fine detail from turning into noise.
	function shrink(source, width, height) {
		let now = source;
		while (now.width > width * 2 && now.height > height * 2) now = canvasOf(now, now.width / 2, now.height / 2);
		return canvasOf(now, width, height);
	}

	function fittedSize(width, height, room = 1.25) {
		const full = screenSize();
		const cover = Math.max(full.width / width, full.height / height);
		const scale = Math.min(1, cover * room, 8192 / Math.max(width, height));
		return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), cover };
	}

	const tooSmall = (width, height) => fittedSize(width, height).cover > 1.15 && width * height <= (memory < 8 ? 1.5e6 : 4e6) && Math.max(width, height) <= 4096;

	function paletteOf(source) {
		const small = canvasOf(source, 96, 54);
		return readPalette(small.getContext("2d").getImageData(0, 0, 96, 54).data);
	}

	const thumbOf = (source, width, height) => {
		const scale = Math.min(1, 480 / Math.max(width, height));
		return shrink(source, width * scale, height * scale).convertToBlob({ type: "image/webp", quality: 0.85 });
	};

	async function finishPicture(source, details) {
		const { width, height } = details;
		return {
			id: crypto.randomUUID(),
			x: 50,
			y: 50,
			zoom: 1,
			sharper: false,
			added: Date.now(),
			...details,
			palette: paletteOf(source),
			thumb: await thumbOf(source, width, height),
		};
	}

	/* Sharper small pictures. Each computer gets the best model it can run in a reasonable time. */

	const SHARPENERS = { auto: ["best", "light"], best: ["best", "light"], fast: ["light"], off: [] };
	const MOST_TIME = { still: 30000, moving: 120000 };
	const upscalers = new Map();
	let skipping = false;
	let onSkip = () => {};
	function skipSharper() {
		skipping = true;
		onSkip();
	}

	async function getUpscaler(kind) {
		if (!upscalers.has(kind)) upscalers.set(kind, getModel(kind).then(makeUpscaler));
		const asked = upscalers.get(kind);
		try {
			return await asked;
		} catch (error) {
			// The rest of the batch does without, instead of waiting for it again each time. A later batch tries again.
			if (upscalers.get(kind) === asked) upscalers.set(kind, Promise.resolve(null));
			attempt(`sharper pictures (${kind})`, () => {
				throw error;
			});
			return null;
		}
	}
	function closeUpscalers(kinds = [...upscalers.keys()]) {
		for (const kind of kinds) {
			upscalers.get(kind)?.then((one) => one?.close()).catch(() => {});
			upscalers.delete(kind);
		}
	}

	// Gives back { kind, tool, big }, or null when the picture has to stay as it is.
	async function makeSharper(canvas, choice, report, { frames = 1, series } = {}) {
		const most = choice !== "auto" ? Infinity : frames > 1 ? MOST_TIME.moving / frames : MOST_TIME.still;
		const progress = (part) => {
			if (skipping || destroyed) throw new Error("skipped");
			if (frames === 1) report(`Making it sharper ${Math.round(part * 100)}%`, true);
		};
		for (const kind of SHARPENERS[choice]) {
			if (skipping || destroyed) break;
			report(upscalers.has(kind) ? "Making it sharper" : "Starting the sharpener", true);
			// The first time this is a download, and Skip must not have to wait for it.
			const tool = await Promise.race([getUpscaler(kind), new Promise((resolve) => (onSkip = resolve))]);
			if (skipping || destroyed) break;
			if (!tool) continue;
			for (const key in series) delete series[key];
			try {
				const big = await tool.run(canvas, { progress, most, series });
				if (big) return { kind, tool, big };
			} catch (error) {
				if (skipping || destroyed) break;
				closeUpscalers([kind]);
				console.warn("[Wallpaper Studio] sharper picture:", error);
			}
		}
		return null;
	}

	function loadImage(url) {
		return new Promise((resolve, reject) => {
			const image = new Image();
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Problem("Spotify can't open this picture"));
			image.src = url;
		});
	}

	const MOST_BYTES = 500e6;
	const MOST_PIXELS = memory < 8 ? 60e6 : 120e6;

	// Reads the size without unpacking the picture, so a huge one can't use up all memory.
	async function checkSize(file) {
		if (file.size > MOST_BYTES) throw new Problem("That file is too big. The most is 500 MB");
		if (typeOf(file).startsWith("video/")) return;
		const url = URL.createObjectURL(file);
		try {
			const { naturalWidth, naturalHeight } = await loadImage(url);
			if (typeOf(file) !== "image/svg+xml" && naturalWidth * naturalHeight > MOST_PIXELS) throw new Problem("That picture has too many pixels. Save it smaller first");
		} catch (error) {
			// When it can't be read at all, opening it gives the better message.
			if (error.message.startsWith("That picture")) throw error;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async function openStill(file, type) {
		if (type === "image/svg+xml") {
			const url = URL.createObjectURL(file);
			try {
				const image = await loadImage(url);
				const width = image.naturalWidth || 1920;
				const height = image.naturalHeight || 1080;
				const { cover } = fittedSize(width, height);
				const scale = Math.min(cover, 8192 / Math.max(width, height));
				return canvasOf(image, width * scale, height * scale);
			} finally {
				URL.revokeObjectURL(url);
			}
		}
		try {
			return await createImageBitmap(file);
		} catch {
			throw new Problem(type === "image/heic" ? "iPhone HEIC photos don't open here. Save it as JPG first" : "Spotify can't open this picture");
		}
	}

	async function prepareStill(file, type, name, report, sharpen) {
		const source = await openStill(file, type);
		try {
			return await fitStill(source, file, name, report, sharpen);
		} finally {
			source.close?.();
		}
	}

	async function fitStill(source, original, name, report, sharpen) {
		const small = tooSmall(source.width, source.height);
		const made = small ? await makeSharper(canvasOf(source, source.width, source.height), sharpen, report) : null;
		const ready = made?.big ?? source;
		const { width, height } = fittedSize(ready.width, ready.height);
		const canvas = shrink(ready, width, height);
		const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.92 });
		return finishPicture(canvas, { name, type: "image", width, height, blob, sharper: made?.kind ?? false, ...(small && { original }) });
	}

	const ENCODINGS = [
		["vp09.00.51.08", "V_VP9"],
		["vp09.00.41.08", "V_VP9"],
		["vp8", "V_VP8"],
	];

	// The whole screen when this computer plays that smoothly, and Full HD when it doesn't.
	async function playableSize(width, height, framerate) {
		const size = fittedSize(width, height, 1);
		const shorter = Math.min(size.width, size.height);
		if (shorter > 1080) {
			const video = { contentType: 'video/webm; codecs="vp09.00.51.08"', width: size.width, height: size.height, bitrate: 2e7, framerate };
			const plays = await navigator.mediaCapabilities?.decodingInfo({ type: "file", video }).catch(() => null);
			if (plays && !(plays.smooth && plays.powerEfficient)) {
				size.width *= 1080 / shorter;
				size.height *= 1080 / shorter;
			}
		}
		return { width: Math.max(2, Math.round(size.width) & ~1), height: Math.max(2, Math.round(size.height) & ~1) };
	}

	// A moving picture becomes a video: smaller, smoother, and it can be paused.
	async function prepareMoving(decoder, original, name, report, sharpen) {
		const track = decoder.tracks.selectedTrack;
		const total = track.frameCount;
		// Frames hold memory on the graphics card, so each one is copied and closed right away.
		const take = async (frameIndex) => {
			const { image } = await decoder.decode({ frameIndex });
			try {
				const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
				canvas.getContext("2d", { alpha: false }).drawImage(image, 0, 0);
				// Like browsers do: GIFs that ask for no delay at all get a normal one.
				return { canvas, lasts: image.duration > 10000 ? image.duration : 100000 };
			} finally {
				image.close();
			}
		};
		const first = await take(0);
		const { width: fromWidth, height: fromHeight } = first.canvas;
		// One frame tells how long all of them would take on this computer.
		const series = {};
		const small = tooSmall(fromWidth, fromHeight);
		const made = small ? await makeSharper(first.canvas, sharpen, report, { frames: total, series }) : null;
		const scale = made ? 4 : 1;
		const { width, height } = await playableSize(fromWidth * scale, fromHeight * scale, clamp(1e6 / first.lasts, 1, 60));

		const frames = [];
		let failed = null;
		const encoder = new VideoEncoder({
			output(chunk) {
				const data = new Uint8Array(chunk.byteLength);
				chunk.copyTo(data);
				frames.push({ data, time: Math.round(chunk.timestamp / 1000), key: chunk.type === "key" });
			},
			error: (error) => (failed = error),
		});
		const still = { canvas: null };
		try {
			let chosen = null;
			const length = first.lasts / 1e6;
			const bitrate = clamp(Math.round((width * height * 0.12) / Math.max(0.02, length)), 1e6, 3e7);
			for (const [codec, id] of ENCODINGS) {
				const config = { codec, width, height, bitrate, latencyMode: "quality" };
				if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) {
					chosen = id;
					encoder.configure(config);
					break;
				}
			}
			if (!chosen) throw new Error("no way to write video");
			let time = 0;
			let lastKey = -Infinity;
			for (let i = 0; i < total; i++) {
				if (destroyed) throw new Problem("Stopped");
				const { canvas, lasts } = i ? await take(i) : first;
				if (made && skipping) return await prepareMoving(decoder, original, name, report, "off");
				let big = canvas;
				if (made) {
					try {
						big = await made.tool.run(canvas, { series });
					} catch (error) {
						// The graphics card gave up halfway: the whole picture stays as sharp as it was.
						console.warn("[Wallpaper Studio] sharper picture:", error);
						closeUpscalers([made.kind]);
						return await prepareMoving(decoder, original, name, report, "off");
					}
				}
				const fitted = big.width === width && big.height === height ? big : shrink(big, width, height);
				still.canvas ??= canvasOf(fitted, width, height);
				const frame = new VideoFrame(fitted, { timestamp: time, duration: lasts });
				const keyFrame = time - lastKey >= 4e6;
				if (keyFrame) lastKey = time;
				try {
					encoder.encode(frame, { keyFrame });
				} finally {
					frame.close();
				}
				time += lasts;
				while (encoder.encodeQueueSize > 4 && !failed) await new Promise((resolve) => setTimeout(resolve, 5));
				if (failed) throw failed;
				report(`${made ? "Making it sharper" : "Getting it ready"} ${Math.round(((i + 1) / total) * 100)}%`, !!made);
			}
			await encoder.flush();
			if (failed) throw failed;
			const blob = new Blob([writeWebm({ codec: chosen, width, height, duration: time / 1000, frames })], { type: "video/webm" });
			return await finishPicture(still.canvas, { name, type: "video", width, height, blob, sharper: made?.kind ?? false, ...(small && { original }) });
		} finally {
			if (encoder.state !== "closed") encoder.close();
		}
	}

	function openVideo(blob) {
		return new Promise((resolve, reject) => {
			const video = el("video", "", { muted: true, preload: "auto", playsInline: true });
			const url = URL.createObjectURL(blob);
			const close = () => {
				clearTimeout(timer);
				video.removeAttribute("src");
				video.load();
				URL.revokeObjectURL(url);
			};
			const fail = () => {
				close();
				reject(new Problem("Spotify can't play this video. WebM files and GIFs work"));
			};
			const timer = setTimeout(fail, 20000);
			video.onerror = fail;
			video.onloadeddata = () => {
				if (!video.videoWidth) return fail();
				clearTimeout(timer);
				resolve({ video, close });
			};
			video.src = url;
		});
	}

	// A file can come without its type, for example from a link. Without it, a saved look could not be opened again.
	const typed = (file, type) => (file.type === type ? file : file.slice(0, file.size, type));

	async function prepareVideo(file, name) {
		const { video, close } = await openVideo(file);
		try {
			const { videoWidth: width, videoHeight: height } = video;
			return await finishPicture(canvasOf(video, width, height), { name, type: "video", width, height, blob: typed(file, "video/webm") });
		} finally {
			close();
		}
	}

	async function prepare(file, report = () => {}, sharpen = settings.sharpen) {
		const type = typeOf(file);
		const name = (file.name ?? "Picture").replace(/\.[^.]+$/, "").slice(0, 80) || "Picture";
		if (type.startsWith("video/")) {
			await checkSize(file);
			return prepareVideo(file, name);
		}
		if (type && !type.startsWith("image/")) throw new Problem("That isn't a picture, GIF or video");
		await checkSize(file);
		if (globalThis.ImageDecoder && type && (await ImageDecoder.isTypeSupported(type).catch(() => false))) {
			const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type });
			try {
				await decoder.tracks.ready;
				await decoder.completed;
				if (decoder.tracks.selectedTrack?.animated && decoder.tracks.selectedTrack.frameCount > 1)
					if (globalThis.VideoEncoder) return await prepareMoving(decoder, file, name, report, sharpen);
			} catch (error) {
				if (error instanceof Problem) throw error;
				console.warn("[Wallpaper Studio] moving picture:", error);
				if (decoder.tracks.selectedTrack?.animated) {
					// It still moves as it is, it just can't be paused.
					const still = await openStill(file, type);
					try {
						const { width, height } = still;
						return await finishPicture(still, { name, type: "image", width, height, blob: typed(file, type) });
					} finally {
						still.close?.();
					}
				}
			} finally {
				decoder.close();
			}
		}
		return prepareStill(file, type, name, report, sharpen);
	}

	// Three pictures to start with, painted here so nothing has to be downloaded.
	const SCENES = {
		Aurora: ["#07121f", [["#1fd6a2", 0.2, 0.25, 0.55], ["#3a7bff", 0.75, 0.15, 0.6], ["#8a3ffc", 0.6, 0.85, 0.55], ["#0bb5c9", 0.1, 0.9, 0.4]]],
		Dusk: ["#1b0f2b", [["#ff7a59", 0.8, 0.85, 0.6], ["#ff4f8b", 0.45, 0.7, 0.5], ["#6a3df0", 0.15, 0.2, 0.6], ["#ffb454", 0.95, 0.55, 0.35]]],
		Lagoon: ["#04161c", [["#00b3a4", 0.85, 0.2, 0.55], ["#0077b6", 0.25, 0.75, 0.6], ["#48cae4", 0.55, 0.45, 0.35], ["#023e8a", 0.05, 0.1, 0.5]]],
	};

	async function paintScene(name) {
		const [base, lights] = SCENES[name];
		const full = screenSize();
		const size = Math.min(1, 3840 / full.width);
		const [width, height] = [Math.round(full.width * size), Math.round(full.height * size)];
		const canvas = new OffscreenCanvas(width, height);
		const ink = canvas.getContext("2d");
		ink.fillStyle = base;
		ink.fillRect(0, 0, width, height);
		for (const [color, x, y, size] of lights) {
			const glow = ink.createRadialGradient(x * width, y * height, 0, x * width, y * height, size * width);
			for (let i = 0; i <= 10; i++) {
				const alpha = Math.round(((1 + Math.cos((i / 10) * Math.PI)) / 2) * 190);
				glow.addColorStop(i / 10, color + alpha.toString(16).padStart(2, "0"));
			}
			ink.fillStyle = glow;
			ink.fillRect(0, 0, width, height);
		}
		// A little grain keeps the soft colors from showing stripes.
		const image = ink.getImageData(0, 0, width, height);
		for (let i = 0; i < image.data.length; i += 4) {
			const grain = (Math.random() - 0.5) * 7;
			for (let c = 0; c < 3; c++) image.data[i + c] += grain;
		}
		ink.putImageData(image, 0, 0);
		const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.92 });
		return finishPicture(canvas, { id: `scene-${name.toLowerCase()}`, name, type: "image", width, height, blob });
	}

	/* ---------- what is known about the song ---------- */

	const songNow = () => attempt("song", () => Spicetify.Player.data?.item?.uri) ?? "";
	const metadataNow = () => attempt("song details", () => Spicetify.Player.data?.item?.metadata) ?? {};
	const isTrack = (uri) => /^spotify:track:\w+$/.test(uri);
	const idOf = (uri) => String(uri ?? "").split(":")[2] ?? "";

	// Without a connection Spotify leaves a request hanging, so each one gets a time limit.
	function timed(request, time = 12000) {
		let timer = 0;
		const limit = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("Spotify took too long")), time)));
		return Promise.race([request, limit]).finally(() => clearTimeout(timer));
	}

	// Spicetify's own way to ask Spotify isn't there after every start, and answers 401 when the sign-in ran out.
	// Spotify's is there and renews the sign-in, so it steps in.
	async function getJson(link) {
		if (typeof Spicetify.CosmosAsync?.get === "function") {
			const answer = await Spicetify.CosmosAsync.get(link);
			if (answer?.code !== 401 || !Spicetify.Platform.RequestBuilder) return answer;
		}
		const { origin, pathname, searchParams } = new URL(link);
		const { body } = await Spicetify.Platform.RequestBuilder.build().withHost(origin).withPath(pathname).withQueryParameters(Object.fromEntries(searchParams)).send();
		return body;
	}

	// Remembers the last answers. A question that failed may be asked again after a while.
	const FORGET = 30000;
	function remembering(ask, most) {
		const known = new Map();
		return (key, ...more) => {
			if (known.has(key)) return known.get(key);
			const answer = ask(key, ...more);
			known.set(key, answer);
			answer.catch(() => setTimeout(() => known.get(key) === answer && known.delete(key), FORGET));
			if (known.size > most) known.delete(known.keys().next().value);
			return answer;
		};
	}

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
	const genresOf = (uri, about) => genreFinder.genresOf({ uri, ...about });

	/* Mood: Spotify's own numbers from 0 to 1 for how lively and how cheerful a song is. */

	const MOODS = {
		energetic: ["Energetic", (song) => song.energy >= 0.75],
		calm: ["Calm", (song) => song.energy <= 0.4],
		happy: ["Happy", (song) => song.valence >= 0.6],
		sad: ["Sad", (song) => song.valence <= 0.3],
		dance: ["Good to dance to", (song) => song.danceability >= 0.72],
		fast: ["Fast", (song) => song.tempo >= 140],
		acoustic: ["Acoustic", (song) => song.acousticness >= 0.7],
	};
	const ANALYSIS = "https://spclient.wg.spotify.com/audio-attributes/v1";
	const moodsOf = remembering(async (uri) => {
		const song = await timed(getJson(`${ANALYSIS}/audio-features/${idOf(uri)}?format=json`));
		if (!Number.isFinite(song?.energy)) throw new Error("no mood came back");
		return Object.keys(MOODS).filter((mood) => MOODS[mood][1](song));
	}, 100);

	// "rock" also fits "90s rock", and "hip hop" fits "american hip hop", but "rap" doesn't fit "trap".
	// Spellings like "lo-fi", "lo fi" and "lofi" are the same.
	const plain = (text, dash) => ` ${text.toLowerCase().replace(/(?<=\p{L})-(?=\p{L})/gu, dash).replace(/[^\p{L}\p{N}&]+/gu, " ").trim()} `;
	const squeezed = (text) => plain(text, "").replaceAll(" ", "");
	// Two names of the same genre fit as well, such as "rhythm and blues" and "r&b".
	const fitsGenre = (wanted, tags) => squeezed(wanted) !== ""
		&& tags.some((tag) => squeezed(tag) === squeezed(wanted) || genreFinder.keyOf(tag) === genreFinder.keyOf(wanted) || ["", " "].some((dash) => plain(tag, dash).includes(plain(wanted, dash))));

	/* The song that plays now, with its genres and moods as soon as they are there. */

	let song = { uri: "", genres: [], placed: [], moods: [], waiting: false };
	const asks = (kind) => settings.rules.some((rule) => rule.kind === kind);

	async function askAbout(uri, about) {
		// Asked again later, if the song is still on by then.
		const again = () => setTimeout(() => songNow() === uri && (askedFor = ""), 31000);
		const answer = async (what, get) => get().catch((error) => {
			console.warn(`[Wallpaper Studio] ${what}:`, error?.message ?? error);
			again();
			return null;
		});
		const wanted = asks("genre") || !!panel;
		const [genres, moods] = await Promise.all([
			wanted ? answer("genres", () => genresOf(uri, about)) : [],
			asks("mood") || panel ? answer("mood", () => moodsOf(uri)) : [],
		]);
		// Half an answer is used for now. The album and the artist can also come later than the song.
		if (wanted && genres && !genreFinder.finished(uri)) again();
		return { genres, moods };
	}

	const aboutNow = (metadata) => ({ album: metadata.album_uri, artist: metadata.artist_uri, title: metadata.title });

	let askedFor = "";
	function learnSong() {
		const uri = songNow();
		const key = `${uri} ${asks("genre") || !!panel} ${asks("mood") || !!panel}`;
		if (askedFor === key) return;
		askedFor = key;
		const same = song.uri === uri;
		song = { uri, genres: same ? song.genres : [], placed: same ? song.placed : [], moods: same ? song.moods : [], waiting: false };
		if (!isTrack(uri) || key.endsWith("false false")) return;
		const mine = song;
		// The old wallpaper stays until it's clear what the new song is, but never for long.
		mine.waiting = !same && (asks("genre") || asks("mood"));
		const done = () => {
			if (song !== mine || destroyed) return;
			const waited = mine.waiting;
			mine.waiting = false;
			if (waited || panel) refresh();
		};
		setTimeout(() => mine.waiting && done(), 4000);
		askAbout(uri, aboutNow(metadataNow())).then((found) => {
			// What was known already stays when asking again fails.
			for (const [kind, list] of Object.entries(found)) if (list && !(kind === "genres" && mine.newer)) mine[kind] = list;
			if (found.genres && !mine.newer) mine.placed = genreFinder.placedOf(uri);
			mine.waiting = true;
			done();
		});
		// Asking about the next song early makes the change instant when it comes on.
		const next = attempt("next song", () => Spicetify.Queue?.nextTracks?.[0]?.contextTrack);
		if (next && isTrack(next.uri) && (asks("genre") || asks("mood"))) askAbout(next.uri, aboutNow(next.metadata ?? {}));
	}

	// Another extension can find better genres for the song that is on.
	genreFinder.watch((uri, genres) => {
		if (destroyed || uri !== song.uri || !(asks("genre") || panel)) return;
		song.newer = true; // than what learnSong is still waiting for
		const placed = genreFinder.placedOf(uri);
		if (String([genres, placed]) === String([song.genres, song.placed])) return;
		Object.assign(song, { genres, placed });
		if (!song.waiting) refresh();
	});

	/* The cover of the album, with its colors. */

	const coverUrl = () => {
		const metadata = metadataNow();
		const image = metadata.image_xlarge_url ?? metadata.image_large_url ?? metadata.image_url ?? "";
		const id = /^spotify:image:(\w+)$/.exec(image)?.[1];
		return id ? `https://i.scdn.co/image/${id}` : /^https:/.test(image) ? image : "";
	};

	const loadCover = remembering(async (url) => {
		const answer = await fetch(url, { signal: AbortSignal.timeout(20000) });
		if (!answer.ok) throw new Error(`the cover's server said ${answer.status}`);
		const blob = await answer.blob();
		const bitmap = await createImageBitmap(blob);
		const palette = paletteOf(bitmap);
		bitmap.close();
		return { url, blob, palette };
	}, 4);

	let cover = null; // the one whose colors are in use
	let coverWanted = "";
	function followCover() {
		const needed = live.colors === "album" || (live.vizColor === "album" && live.viz !== "off");
		const url = needed ? coverUrl() : "";
		if (coverWanted === url) return;
		coverWanted = url;
		if (!url) return (cover = null);
		loadCover(url).then((found) => {
			if (coverWanted !== url || destroyed) return;
			cover = found;
			paintColors();
		}, (error) => {
			attempt("album colors", () => {
				throw error;
			});
			if (coverWanted !== url || destroyed) return;
			// Not the colors of the song before. Another try follows, when the failed one is forgotten.
			cover = null;
			paintColors();
			setTimeout(() => coverWanted === url && (coverWanted = ""), FORGET + 1000);
		});
	}

	/* Beats, notes and loudness, worked out by Spotify for every song. */

	const beatsOf = remembering(async (uri) => {
		const link = `${ANALYSIS}/audio-analysis/${idOf(uri)}?format=json`;
		let data = await timed(getJson(link), 20000).catch(() => null);
		if (!data?.segments?.length) data = await timed(Spicetify.getAudioData(uri), 20000);
		if (!data?.segments?.length) throw new Error("no beats came back");
		const { segments } = data;
		const column = (read) => Float32Array.from(segments, (segment) => Number(read(segment)) || 0);
		const loudest = segments.reduce((most, segment) => Math.max(most, segment.loudness_max ?? -60), -60);
		const level = (decibels) => clamp(((decibels ?? -60) - loudest + 32) / 32, 0, 1);
		const notes = new Float32Array(segments.length * 12);
		segments.forEach((segment, i) => notes.set((segment.pitches ?? []).slice(0, 12), i * 12));
		const bars = new Set((data.bars ?? []).map((bar) => Number(bar.start).toFixed(2)));
		return {
			starts: column((segment) => segment.start),
			rises: column((segment) => Math.max(0.01, segment.loudness_max_time)),
			lows: column((segment) => level(segment.loudness_start)),
			highs: column((segment) => level(segment.loudness_max)),
			sharp: column((segment) => clamp((segment.timbre?.[1] ?? 0) / 120, -1, 1)),
			notes,
			beats: Float32Array.from(data.beats ?? [], (beat) => beat.start),
			strong: Uint8Array.from(data.beats ?? [], (beat) => (bars.has(Number(beat.start).toFixed(2)) ? 1 : 0)),
		};
	}, 4);

	/* ---------- the ready-made wallpapers ---------- */

	const wallName = (key) => WALL_SETS[key]?.name ?? WALLS[key]?.name ?? HOLIDAYS[key]?.name;
	const wallsOf = (key) => WALL_SETS[key]?.walls ?? (Object.hasOwn(WALLS, key) ? [key] : []);
	// The holiday that is on brings its own, unless that is switched off.
	const holidayWall = () => settings.holidayWalls && Object.hasOwn(WALLS, active.holiday) && active.holiday;
	// A changed photo gets a new file name, so earlier versions of the theme keep finding theirs.
	const wallFile = (id) => WALLS[id].file ?? `${id}.webp`;

	// One without a photo is made of colors.
	const colorWall = (id) => {
		const { colors } = WALLS[id];
		const pixels = colors.flatMap((color) => [...fromHex(color).map((part) => Math.round(part * 255)), 255]);
		return { name: wallName(id), type: "flow", palette: { ...readPalette(pixels), swatches: colors } };
	};

	async function movingWall(id, blob) {
		const { video, close } = await openVideo(blob);
		try {
			return { name: wallName(id), type: "video", blob, palette: paletteOf(canvasOf(video, video.videoWidth, video.videoHeight)), y: WALLS[id].y };
		} finally {
			close();
		}
	}

	const loadWall = remembering(async (id) => {
		if (WALLS[id].colors) return colorWall(id);
		const data = await getFile({ name: wallFile(id), sha256: WALLS[id].sha256 }, WALL_FILES, 60000);
		if (/\.webm$/.test(wallFile(id))) return movingWall(id, new Blob([data], { type: "video/webm" }));
		const blob = new Blob([data], { type: "image/webp" });
		const bitmap = await createImageBitmap(blob);
		const palette = paletteOf(bitmap);
		bitmap.close();
		return { name: wallName(id), type: "image", blob, palette, y: WALLS[id].y };
	}, 4);

	// Wallpapers that an update replaced don't stay on the PC.
	async function dropOldWalls() {
		const wanted = new Set(Object.keys(WALLS).map(wallFile));
		const kept = await stored("files", "readonly", (store) => store.getAllKeys());
		for (const name of kept) {
			if (/\.web[pm]$/.test(name) && !wanted.has(name)) await stored("files", "readwrite", (store) => store.delete(name));
		}
	}

	/* ---------- the wallpaper itself ---------- */

	const pictureBox = el("div", "ws-pictures");
	const edgeGlow = el("div", "ws-glow");
	const stage = el("div", "ws-stage", { "aria-hidden": "true" }, pictureBox, edgeGlow);
	// What everything is painted with: the settings, with the look of a rule over them while one fits.
	let live = settings;
	let styled = settings; // the same without the holiday
	let playing = false;
	const layers = new Set();
	let shown = null; // { key, node, picture }
	let wanted = "";
	let readableRaised = false;

	const isPlaying = () => attempt("play state", () => Spicetify.Player.isPlaying()) !== false;

	// Wallpapers that come with the theme stand still for anyone who asked Windows for less motion. Own videos were picked to move.
	const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
	lessMotion.addEventListener("change", moveOrRest);
	cleanup.push(() => lessMotion.removeEventListener("change", moveOrRest));

	function moveOrRest() {
		playing = isPlaying();
		const moving = !document.hidden && (!live.withMusic || playing) && !(lessMotion.matches && shown?.key.startsWith("wall:"));
		stage.classList.toggle("ws-rest", !moving);
		for (const video of stage.querySelectorAll("video")) {
			if (video.playbackRate !== live.speed) video.playbackRate = live.speed;
			if (moving && video.paused) video.play().catch(() => {});
			else if (!moving && !video.paused) video.pause();
		}
		keepDrawing();
	}

	function placePicture() {
		if (!shown) return;
		const { x = 50, y = 50, zoom = 1 } = pictures.get(shown.key) ?? shown.picture;
		shown.node.style.objectPosition = shown.node.style.transformOrigin = `${x}% ${y}%`;
		shown.node.style.transform = zoom === 1 ? "" : `scale(${zoom})`;
	}

	// Four soft lights in the album's colors that drift around each other.
	function makeFlow({ palette }) {
		const node = el("div", "ws-flow", {}, ...palette.swatches.map((color) => {
			const light = el("i");
			light.style.setProperty("--ws-light", color);
			return light;
		}));
		node.style.background = palette.swatches.at(-1);
		return { node, ready: Promise.resolve(), remove: () => node.remove() };
	}

	function makeLayer(picture) {
		if (picture.type === "flow") return makeFlow(picture);
		const url = URL.createObjectURL(picture.blob);
		const moves = picture.type === "video";
		const node = moves
			? el("video", "", { muted: true, loop: true, playsInline: true, preload: "auto", disablePictureInPicture: true })
			: el("img", "", { alt: "", draggable: false });
		const ready = new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error("it took too long")), 20000);
			const settle = (action, value) => () => {
				clearTimeout(timer);
				action(value);
			};
			node.addEventListener(moves ? "loadeddata" : "load", settle(resolve), { once: true });
			node.addEventListener("error", settle(reject, new Error("it can't be shown")), { once: true });
		});
		node.src = url;
		return {
			node,
			ready,
			remove() {
				node.remove();
				if (moves) {
					node.removeAttribute("src");
					node.load();
				}
				URL.revokeObjectURL(url);
			},
		};
	}

	async function show(key, picture) {
		if (wanted === key) return;
		wanted = key;
		if (shown?.key === key) return;
		const layer = makeLayer(picture);
		layer.node.classList.toggle("ws-cover", key.startsWith("cover:"));
		try {
			await layer.ready;
		} catch (error) {
			layer.remove();
			// "wanted" stays as it is, so a broken picture is tried once and not over and over.
			if (wanted === key && !destroyed) {
				say(`"${picture.name}" can't be shown. Try adding it again`, true);
				console.warn("[Wallpaper Studio]", error);
			}
			return;
		}
		if (destroyed || wanted !== key) return layer.remove();
		const old = [...layers];
		layers.add(layer);
		shown = { key, node: layer.node, picture };
		placePicture();
		pictureBox.append(layer.node);
		// Reading its place makes the fade start from nothing.
		layer.node.getBoundingClientRect();
		layer.node.classList.add("ws-in");
		moveOrRest();
		paintColors();
		checkSoon();
		panel?.render();
		setTimeout(() => {
			for (const one of old) {
				if (layers.delete(one)) one.remove();
			}
		}, live.change === "none" ? 50 : live.fade * 1000 + 100);
	}

	// For a picture that stays the same one but looks different now.
	function showAgain(id) {
		if (wanted === id) wanted = "";
		if (shown?.key === id) shown = { ...shown, key: "" };
		choose();
		panel?.render();
	}

	function clearStage() {
		for (const layer of layers) layer.remove();
		layers.clear();
		shown = null;
		wanted = "";
	}

	/* ---------- which picture it is ---------- */

	const contextNow = () =>
		attempt("what is playing", () => {
			const data = Spicetify.Player.data;
			const uri = data?.context?.uri ?? data?.context_uri ?? "";
			return /^spotify:user:[^:]+:collection/.test(uri) ? "spotify:collection:tracks" : uri;
		}) ?? "";

	const artistsNow = () => Object.entries(metadataNow()).filter(([key]) => /^artist_uri(:\d+)?$/.test(key)).map(([, uri]) => uri);

	// Both are hours on a 24-hour clock, and "22-6" goes past midnight.
	const fitsTime = (value, hour = new Date().getHours()) => {
		const [from, to] = value.split("-").map(Number);
		return from < to ? hour >= from && hour < to : hour >= from || hour < to;
	};
	const FITS = {
		place: (value) => contextNow() === value,
		artist: (value) => artistsNow().includes(value) || contextNow() === value,
		genre: (value) => fitsGenre(value, [...song.genres, ...song.placed]),
		mood: (value) => song.moods.includes(value),
		time: (value) => fitsTime(value),
	};

	const lookNamed = (name) => settings.looks.find((look) => look.name === name)?.values ?? (Object.hasOwn(PRESETS, name) ? PRESETS[name] : null);
	// A rule whose picture, set or look is gone does nothing.
	const splitShow = (show) => {
		const at = show.indexOf(":");
		return at < 0 ? [show, ""] : [show.slice(0, at), show.slice(at + 1)];
	};
	const usable = {
		show(rule) {
			const [kind, id] = splitShow(rule.show);
			return kind === "picture" ? pictures.has(id) : kind === "set" ? picturesOf(id).length > 0 : kind === "wall" ? wallsOf(id).length > 0 : kind === "cover" || kind === "colors";
		},
		look: (rule) => !!lookNamed(rule.look),
	};

	// The highest rule that fits decides. The picture and the look are found apart, so one rule can do each.
	let active = { show: null, look: null, holiday: "" };
	function findRules() {
		const find = (part) => {
			for (const rule of settings.rules) {
				if (!rule[part] || !usable[part](rule)) continue;
				// Not known yet: what was there stays until it is.
				if (song.waiting && (rule.kind === "genre" || rule.kind === "mood")) return settings.rules.includes(active[part]) && usable[part](active[part]) ? active[part] : null;
				if (FITS[rule.kind](rule.value)) return rule;
			}
			return null;
		};
		active = { show: find("show"), look: find("look"), holiday: holidayNow() };
		styled = active.look ? { ...settings, ...lookNamed(active.look.look) } : settings;
		live = active.holiday ? { ...styled, ...HOLIDAYS[active.holiday].values, ...(holidayWall() && HOLIDAYS[active.holiday].withWall) } : styled;
	}
	const ruleNow = () => active.show;

	const stepIn = (ids, now) => {
		if (!ids.includes(now)) return ids[settings.shuffle ? Math.floor(Math.random() * ids.length) : 0];
		const step = ids.length < 2 ? 0 : settings.shuffle ? 1 + Math.floor(Math.random() * (ids.length - 1)) : 1;
		return ids[(ids.indexOf(now) + step) % ids.length];
	};

	// Where each set of a rule is at, and each ready-made one.
	const turns = new Map();
	const wallNow = (key) => {
		const ids = wallsOf(key);
		if (!ids.includes(turns.get(`wall:${key}`))) turns.set(`wall:${key}`, stepIn(ids));
		return turns.get(`wall:${key}`);
	};
	const setPicture = (id) => {
		const ids = picturesOf(id);
		if (!ids.includes(turns.get(id))) turns.set(id, stepIn(ids));
		return turns.get(id);
	};

	// The cover or wallpaper that is being fetched, or was the last one.
	let asked = "";
	async function showCover(kind) {
		const url = coverUrl();
		// Local files and the moment before the first song have no cover.
		if (!url) {
			asked = "";
			return showOwn();
		}
		const key = `${kind}:${url}`;
		if (asked === key) return;
		asked = key;
		try {
			const { blob, palette } = await loadCover(url);
			if (asked !== key || destroyed) return;
			const lights = palette.swatches.map((color) => toGamma(brightness(fromHex(color))));
			await show(key, kind === "cover"
				? { name: "Album cover", type: "image", blob, palette }
				: { name: "Album colors", type: "flow", palette: { ...palette, dark: Math.min(...lights), bright: Math.max(...lights) } });
		} catch (error) {
			attempt("album cover", () => {
				throw error;
			});
			if (asked !== key || destroyed) return;
			showOwn();
			// Another try a little later, when the failed one is forgotten.
			setTimeout(() => asked === key && (asked = ""), FORGET + 1000);
		}
	}

	async function showWall(id) {
		const key = `wall:${id}`;
		if (asked === key) return;
		asked = key;
		try {
			const picture = await loadWall(id);
			if (asked === key && !destroyed) await show(key, picture);
		} catch (error) {
			attempt(`wallpaper ${id}`, () => {
				throw error;
			});
			if (asked !== key || destroyed) return;
			if (!told.has("no wallpaper")) say("That wallpaper couldn't be downloaded. It tries again by itself", true);
			told.add("no wallpaper");
			showOwn();
			setTimeout(() => asked === key && (asked = ""), FORGET + 1000);
		}
	}

	const chosenPicture = () => pictures.get(settings.current) ?? [...pictures.values()][0];

	function showOwn() {
		const picture = chosenPicture();
		if (picture) return show(picture.id, picture);
		clearStage();
		paintColors();
	}

	const underHoliday = () => ruleNow()?.show ?? { cover: "cover", colors: "colors", ready: `wall:${settings.wall}` }[settings.source] ?? "";
	const whatNow = () => (holidayWall() ? `wall:${holidayWall()}` : underHoliday());
	function showWhatFits() {
		const [kind, id] = splitShow(whatNow());
		if (kind === "cover" || kind === "colors") return showCover(kind);
		if (kind === "wall") return showWall(wallNow(id));
		asked = "";
		if (!kind) return showOwn();
		const picture = pictures.get(kind === "set" ? setPicture(id) : id);
		// It is being removed right now.
		if (!picture) return showOwn();
		return show(picture.id, picture);
	}

	function choose() {
		const before = active;
		findRules();
		const changed = active.look !== before.look || active.holiday !== before.holiday;
		if (changed) paintAll();
		if (changed || active.show !== before.show) panel?.render();
		return showWhatFits();
	}

	function nextPicture() {
		const [kind, id] = splitShow(whatNow());
		if (kind === "set") {
			turns.set(id, stepIn(picturesOf(id), turns.get(id)));
			showWhatFits();
		} else if (kind === "wall") {
			turns.set(whatNow(), stepIn(wallsOf(id), wallNow(id)));
			showWhatFits();
		} else if (!kind && pool().length) {
			const current = stepIn(pool(), settings.current);
			if (current !== settings.current) saveSettings({ current });
		}
	}

	/* ---------- painting Spotify ---------- */

	// Frosted glass and blurred videos ask a lot of a weak graphics card. With effects on "auto", the time
	// between frames tells whether this one keeps up, and they go when leaving them out really helps.
	const SLOW_FRAME = 28;
	let tooSlow = false;
	let helpless = false;
	let checking = false;
	let checkTimer = 0;
	cleanup.push(() => clearTimeout(checkTimer));

	const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
	const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
	async function frameTime() {
		const times = [];
		let last = await nextFrame();
		while (times.length < 45) {
			const now = await nextFrame();
			times.push(now - last);
			last = now;
		}
		return times.sort((a, b) => a - b)[22];
	}

	const heavy = () => root.classList.contains("ws-frosted") || (shown?.picture.type === "video" && live.blur > 0) || wantsCanvas();
	async function checkSpeed() {
		if (checking || helpless || tooSlow || working || settings.effects !== "auto" || document.hidden || !heavy()) return;
		checking = true;
		try {
			const first = await frameTime();
			if (first < SLOW_FRAME) return;
			// Spotify itself may have been busy for a moment.
			await pause(3000);
			const before = Math.min(first, await frameTime());
			if (before < SLOW_FRAME || destroyed || settings.effects !== "auto") return;
			tooSlow = true;
			paintColors();
			await pause(1000);
			const after = await frameTime();
			if (after > before * 0.8) {
				tooSlow = false;
				helpless = true;
			}
			if (destroyed) return;
			paintColors();
			panel?.render();
		} finally {
			checking = false;
		}
	}
	function checkSoon() {
		clearTimeout(checkTimer);
		checkTimer = setTimeout(checkSpeed, 4000);
	}
	function checkAfresh() {
		tooSlow = helpless = false;
		refresh();
	}

	const painted = new Set();
	function paint(name, value) {
		if (root.style.getPropertyValue(name) !== String(value)) root.style.setProperty(name, value);
		painted.add(name);
	}

	const isLite = () => settings.effects === "light" || (settings.effects === "auto" && tooSlow);

	function paintColors() {
		followCover();
		const none = { hue: 260, chroma: 0, dark: 0, bright: 0 };
		const picture = shown?.picture.palette ?? none;
		const palette = live.colors === "album" && cover ? { ...cover.palette, dark: picture.dark, bright: picture.bright } : picture;
		const behind = live.viz !== "off" && !live.vizFront;
		const { colors, solid, least } = makeColors({
			palette,
			light: live.light,
			accent: live.colors === "own" ? live.accent : null,
			solid: shown ? live.solid : 1,
			dim: live.dim,
			readable: live.readable,
			tinge: live.tinge,
			over: behind ? live.vizSolid * 0.5 : 0,
		});
		for (const [name, rgb] of Object.entries(colors)) {
			paint(`--spice-${name}`, toHex(rgb));
			paint(`--spice-rgb-${name}`, rgb.map((v) => Math.round(v * 255)).join(","));
		}
		readableRaised = false;
		let clearest = 1;
		for (const place of ["Left", "Main", "Right", "Player"]) {
			const own = shown ? (live.apart ? live[`solid${place}`] : live.solid) : 1;
			const strong = Math.max(own, least);
			readableRaised ||= strong > own + 0.005;
			clearest = Math.min(clearest, strong);
			paint(`--ws-solid-${place.toLowerCase()}`, strong);
		}
		paint("--ws-solid", solid);
		paint("--ws-dim", live.dim);
		paint("--ws-shade", live.light ? "255,255,255" : "0,0,0");
		paint("--ws-blur", `${live.blur}px`);
		paint("--ws-cover-blur", `${live.coverBlur}px`);
		paint("--ws-color", live.color);
		paint("--ws-vignette", live.vignette);
		paint("--ws-grain", live.grain * 0.5);
		paint("--ws-fade", `${live.change === "none" ? 0 : live.fade}s`);
		paint("--ws-frost", `${live.frost}px`);
		paint("--ws-round", `${live.round}px`);
		paint("--ws-gap", `${live.gap}px`);
		paint("--ws-font", live.font ? `"${live.font}", sans-serif` : "inherit");
		stage.dataset.change = live.change;
		pictureBox.classList.toggle("ws-drift", live.drift);
		pictureBox.classList.toggle("ws-flip", !!live.flip);
		root.classList.toggle("ws-light", live.light);
		root.classList.toggle("ws-lite", isLite());
		root.classList.toggle("ws-frosted", !isLite() && live.frost > 0 && clearest < 1);
		root.classList.toggle("ws-font", live.font !== "");
		root.classList.toggle("ws-no-headers", !live.headers);
		mixTones(colors);
	}

	// CSS of your own, added last so it wins.
	const ownStyle = el("style", "ws-own-css");
	cleanup.push(() => ownStyle.remove());
	function paintCss() {
		const css = settings.cssOn ? settings.css : "";
		if (ownStyle.textContent !== css) ownStyle.textContent = css;
		if (!css) ownStyle.remove();
		else if (!ownStyle.isConnected) document.body.append(ownStyle);
	}

	function paintAll() {
		placePicture();
		paintColors();
		paintCss();
		paintFun();
		followBeats();
		moveOrRest();
	}

	let changeTimer = 0;
	let changeEvery = 0;
	function keepChanging() {
		const every = settings.rotate === "time" ? settings.minutes : 0;
		if (changeEvery === every) return;
		changeEvery = every;
		clearInterval(changeTimer);
		if (every) changeTimer = setInterval(nextPicture, every * 60000);
	}
	cleanup.push(() => clearInterval(changeTimer));

	function refresh() {
		if (destroyed) return;
		learnSong();
		findRules();
		paintAll();
		keepChanging();
		checkSoon();
		showWhatFits();
		panel?.render();
	}

	/* ---------- what moves with the music ---------- */

	// Spotify doesn't let a theme listen to the sound itself. It does know every beat, note and change in
	// loudness of a song, and that is enough to draw bars that move with it.

	const lastBefore = (times, time) => {
		let low = 0;
		let high = times.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (times[middle] <= time) low = middle + 1;
			else high = middle;
		}
		return low - 1;
	};
	const between = (one, two, part) => one + (two - one) * clamp(part, 0, 1);
	const scatter = (a, b) => {
		const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
		return value - Math.floor(value);
	};

	// Fills `out` with a height from 0 to 1 for every bar, low tones first. Gives back the beat.
	function soundAt(data, time, out) {
		const { starts, rises, lows, highs, sharp, notes, beats, strong } = data;
		const i = Math.max(0, lastBefore(starts, time));
		const since = Math.max(0, time - starts[i]);
		const long = Math.max(0.1, (starts[i + 1] ?? starts[i] + 0.5) - starts[i]);
		const level = since < rises[i]
			? between(lows[i], highs[i], since / rises[i])
			: between(highs[i], lows[i + 1] ?? 0, (since - rises[i]) / Math.max(0.05, long - rises[i]));
		const at = lastBefore(beats, time);
		const beat = at < 0 ? 0 : Math.exp((beats[at] - time) * 7) * (strong[at] ? 1 : 0.7) * (0.3 + 0.7 * level);
		const hit = Math.exp(-since * 14) * Math.max(0, highs[i] - lows[i]);
		const before = Math.max(0, i - 1) * 12;
		for (let n = 0; n < out.length; n++) {
			const part = (n + 0.5) / out.length;
			const key = part * 48;
			const [one, two] = [Math.floor(key) % 12, (Math.floor(key) + 1) % 12];
			const note = (from) => between(notes[from + one], notes[from + two], key % 1);
			// The same note sounds in every octave, but never equally loud.
			const octave = Math.floor(key / 12);
			const share = between(scatter(octave, i - 1), scatter(octave, i), since / 0.06);
			const tone = between(note(before), note(i * 12), since / 0.06) * (0.55 + 0.45 * share);
			const low = Math.max(0, 1 - part / 0.24);
			const tilt = 1 - part * (0.5 - sharp[i] * 0.35);
			out[n] = clamp(level * (0.1 + 0.85 * tone ** 1.3 * tilt) + beat * low * 0.8 + hit * part * (0.3 + 0.5 * scatter(n, i)), 0, 1);
		}
		return { beat, level, at };
	}

	let beats = null;
	let beatsFor = "";
	function followBeats() {
		const uri = wantsMusic() ? songNow() : "";
		if (beatsFor === uri) return;
		beatsFor = uri;
		beats = null;
		if (!isTrack(uri)) return;
		beatsOf(uri).then(
			(found) => beatsFor === uri && (beats = found),
			(error) => {
				console.warn("[Wallpaper Studio] beats:", error?.message ?? error);
				setTimeout(() => beatsFor === uri && (beatsFor = ""), 31000);
			}
		);
	}

	// Spotify tells the place in the song in small jumps. This clock runs smoothly and leans towards it.
	let clock = 0;
	let clockChecked = 0;
	function tick(now, passed) {
		if (playing) clock += passed;
		if (now - clockChecked < 200) return;
		clockChecked = now;
		const real = (attempt("place in the song", () => Spicetify.Player.getProgress()) ?? 0) / 1000;
		clock = Math.abs(real - clock) > 0.25 ? real : clock + (real - clock) * 0.2;
	}

	/* the canvas */

	const canvas = el("canvas", "ws-viz", { "aria-hidden": "true" });
	const ink = canvas.getContext("2d");
	let heights = new Float32Array(64);
	let goal = new Float32Array(64);
	let peaks = new Float32Array(64);
	let beatNow = 0;
	let lastBeat = -1;
	let frame = 0;
	let framesDrawn = 0;
	let drawnAt = 0;
	let broken = !ink;
	let quiet = true;
	let dots = [];
	let flakes = [];
	let flakesFor = "";
	let bursts = [];

	const wantsMusic = () => live.viz !== "off" || live.pulse > 0 || live.glow > 0;
	const wantsCanvas = () => live.viz !== "off" || live.weather !== "off";
	const falling = () => live.weather !== "off" && (!live.withMusic || playing);
	const needed = () => !destroyed && !broken && !document.hidden && ((wantsMusic() && (playing || !quiet)) || falling());

	function fitCanvas() {
		// Only the pulse or the glow: nothing is drawn, so it takes no memory.
		if (!wantsCanvas()) return void (canvas.width = canvas.height = 1);
		const scale = isLite() ? 0.5 : Math.min(devicePixelRatio || 1, 2560 / Math.max(1, innerWidth));
		const [width, height] = [Math.max(1, Math.round(innerWidth * scale)), Math.max(1, Math.round(innerHeight * scale))];
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
	}

	// Starts drawing when there is something to draw. The drawing ends by itself.
	function keepDrawing() {
		if (destroyed) return;
		const front = live.vizFront && live.viz !== "off" && !fullView;
		canvas.classList.toggle("ws-front", front);
		fullView?.node.classList.toggle("ws-ringed", live.viz === "ring");
		fullView?.node.classList.toggle("ws-framed", live.viz === "frame");
		const home = front ? document.body : stage;
		if (!wantsCanvas()) canvas.remove();
		else if (canvas.parentNode !== home) home.append(canvas);
		if (!wantsMusic()) {
			pictureBox.style.scale = "";
			edgeGlow.style.opacity = 0;
			quiet = true;
		}
		if (live.viz !== "sparks") dots = [];
		fitCanvas();
		if (frame || !needed()) return;
		drawnAt = 0;
		frame = requestAnimationFrame(draw);
	}
	cleanup.push(() => {
		cancelAnimationFrame(frame);
		canvas.remove();
	});

	// The colors from the first bar to the last.
	const TONES = 48;
	let tones = new Array(TONES).fill("#ffffff");
	function mixTones({ button }) {
		const { light } = live;
		const around = (rgb, turn) => {
			const [level, chroma, hue] = toLch(rgb);
			return (part) => fromLch([level, chroma, hue + turn * part]);
		};
		const ofAlbum = () => {
			const all = cover.palette.swatches.map((hex) => {
				const [level, chroma, hue] = toLch(fromHex(hex));
				return fromLch([light ? Math.min(level, 0.55) : Math.max(level, 0.68), chroma, hue]);
			});
			return (part) => {
				const at = part * (all.length - 1);
				const from = Math.min(Math.floor(at), all.length - 2);
				return mix(all[from + 1], all[from], at - from);
			};
		};
		const tone = {
			theme: () => around(button, 45),
			own: () => around(fromHex(live.vizOwn), 0),
			rainbow: () => (part) => fromLch([light ? 0.6 : 0.78, 0.16, 20 + 320 * part]),
			album: () => (cover ? ofAlbum() : around(button, 45)),
		}[live.vizColor]();
		tones = Array.from({ length: TONES }, (_, i) => toHex(tone(i / (TONES - 1))));
	}
	const toneAt = (part) => tones[Math.round(clamp(part, 0, 1) * (TONES - 1))];

	function draw(now) {
		frame = 0;
		if (!needed()) return ink?.clearRect(0, 0, canvas.width, canvas.height);
		frame = requestAnimationFrame(draw);
		// Sixty times a second is enough, also on faster screens.
		const passed = drawnAt ? (now - drawnAt) / 1000 : 1 / 60;
		if (passed < (isLite() ? 1 / 30 : 1 / 60) - 0.003) return;
		drawnAt = now;
		try {
			drawAll(now / 1000, Math.min(passed, 0.1), now);
			framesDrawn++;
		} catch (error) {
			// One mistake here shouldn't come back sixty times a second.
			broken = true;
			console.warn("[Wallpaper Studio] drawing:", error);
		}
	}

	function drawAll(time, passed, now) {
		const { width, height } = canvas;
		ink.clearRect(0, 0, width, height);
		if (falling()) drawWeather(time, passed, width, height);
		if (!wantsMusic()) return;
		tick(now, passed);

		const count = Math.round(live.vizBars);
		if (heights.length !== count) [heights, goal, peaks] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
		let beat = 0;
		let level = 0;
		let at = lastBeat;
		if (playing && beats) ({ beat, level, at } = soundAt(beats, clock - live.vizDelay / 1000, goal));
		// Podcasts and your own files have no beats in Spotify, so they get slow waves.
		else if (playing) for (let n = 0; n < count; n++) goal[n] = 0.16 + 0.1 * Math.sin(time * 1.6 + n * 0.35) + 0.05 * Math.sin(time * 0.7 - n * 0.13);
		else goal.fill(0);

		const up = 1 - Math.exp(-passed * between(45, 12, live.vizSoft));
		const down = 1 - Math.exp(-passed * between(16, 3.5, live.vizSoft));
		let highest = 0;
		for (let n = 0; n < count; n++) {
			const wanted = Math.min(1, goal[n] * live.vizPower);
			heights[n] += (wanted - heights[n]) * (wanted > heights[n] ? up : down);
			peaks[n] = Math.max(heights[n], peaks[n] - passed * 0.45);
			highest = Math.max(highest, peaks[n]);
		}
		beatNow += (beat - beatNow) * (1 - Math.exp(-passed * (beat > beatNow ? 30 : 12)));
		const hit = playing && at !== lastBeat && beat > 0.25;
		lastBeat = at;

		pictureBox.style.scale = live.pulse ? (1 + live.pulse * 0.07 * beatNow).toFixed(4) : "";
		edgeGlow.style.opacity = (live.glow * beatNow * 0.9).toFixed(3);
		quiet = !playing && highest < 0.004 && beatNow < 0.004 && !dots.length;
		if (live.viz === "off" || quiet) return;

		const unit = height / innerHeight;
		const size = live.vizSize * height;
		// In front of Spotify the shapes stay off the player, so its buttons can be seen.
		const floor = live.vizFront && !fullView ? playerTop() * unit : height;
		const base = { bottom: floor, middle: height / 2, top: 0 }[live.vizPlace];
		ink.globalAlpha = live.vizSolid;
		STYLES[live.viz]({ width, height, unit, size, count, time, passed, level, hit, base, bottom: live.vizPlace === "bottom", top: live.vizPlace === "top" });
		ink.globalAlpha = 1;
	}

	let playerAt = 0;
	let playerChecked = -1e9;
	function playerTop() {
		if (performance.now() - playerChecked > 1000) {
			playerChecked = performance.now();
			playerAt = document.querySelector(".Root__now-playing-bar")?.getBoundingClientRect().top || innerHeight;
		}
		return playerAt;
	}

	// With "Mirror" the low tones are in the middle and both sides are the same.
	const heightAt = (list, n) => {
		if (!live.vizMirror) return list[n];
		const last = list.length - 1;
		return list[Math.min(last, Math.round(Math.abs(n - last / 2) * 2))];
	};

	const STYLES = {
		bars({ width, size, count, base, bottom, top, unit }) {
			const step = width / count;
			const wide = Math.max(1, step * 0.68);
			for (let n = 0; n < count; n++) {
				const tall = Math.max(2 * unit, heightAt(heights, n) * size);
				const round = Math.min(wide / 2, tall / 2, 8 * unit);
				ink.fillStyle = toneAt(n / (count - 1));
				ink.beginPath();
				ink.roundRect(n * step + (step - wide) / 2, bottom ? base - tall : top ? 0 : base - tall / 2, wide, tall, bottom ? [round, round, 0, 0] : top ? [0, 0, round, round] : round);
				ink.fill();
			}
		},
		blocks({ width, size, count, base, bottom, top, unit }) {
			const step = width / count;
			const wide = Math.max(1, step * 0.8);
			const tall = clamp(step * 0.5, 4 * unit, 14 * unit);
			const pitch = tall * 1.35;
			const most = Math.floor(size / pitch);
			for (let n = 0; n < count; n++) {
				const x = n * step + (step - wide) / 2;
				const filled = Math.max(1, Math.round(heightAt(heights, n) * most));
				const peak = Math.round(heightAt(peaks, n) * most);
				const block = (i) => {
					if (bottom) ink.fillRect(x, base - (i + 1) * pitch, wide, tall);
					else if (top) ink.fillRect(x, i * pitch, wide, tall);
					else {
						ink.fillRect(x, base - ((i + 1) * pitch) / 2, wide, tall / 2);
						ink.fillRect(x, base + (i * pitch) / 2, wide, tall / 2);
					}
				};
				ink.fillStyle = toneAt(n / (count - 1));
				for (let i = 0; i < filled; i++) block(i);
				if (peak > filled) block(peak - 1);
			}
		},
		wave({ width, size, count, base, bottom, top, time, unit }) {
			const across = ink.createLinearGradient(0, 0, width, 0);
			for (let i = 0; i <= 8; i++) across.addColorStop(i / 8, toneAt(i / 8));
			const points = Math.min(count, 48);
			const values = Array.from({ length: points }, (_, n) => {
				const at = Math.round((n / (points - 1)) * (count - 1));
				let sum = 0;
				for (let i = -2; i <= 2; i++) sum += heightAt(heights, clamp(at + i, 0, count - 1));
				return sum / 5;
			});
			const x = (n) => (n / (points - 1)) * width;
			const sides = bottom ? [-1] : top ? [1] : [-1, 1];
			ink.fillStyle = across;
			for (let layer = 0; layer < 3; layer++) {
				const part = (1 - layer * 0.28) / sides.length;
				ink.globalAlpha = live.vizSolid * (0.3 + layer * 0.22);
				ink.beginPath();
				for (const side of sides) {
					const y = (n) => base + side * Math.max(2 * unit, values[n] * 1.3 * size * part + Math.sin(time * (1 + layer * 0.4) + n * 0.5 + layer * 2) * 6 * unit);
					ink.moveTo(0, base);
					ink.lineTo(0, y(0));
					for (let n = 1; n < points; n++) {
						const half = (x(n - 1) + x(n)) / 2;
						ink.bezierCurveTo(half, y(n - 1), half, y(n), x(n), y(n));
					}
					ink.lineTo(width, base);
					ink.closePath();
				}
				ink.fill();
			}
		},
		ring({ width, height, size, count, time, bottom, top, unit }) {
			const cover = fullView?.cover();
			const x = cover ? cover.x * unit : width / 2;
			const y = cover ? cover.y * unit : bottom ? height * 0.66 : top ? height * 0.34 : height / 2;
			const inner = cover ? cover.size * 0.75 * unit * (1 + beatNow * 0.03) : size * 0.45 * (1 + beatNow * 0.06);
			// In full view the names are right below it.
			const reach = fullView ? Math.min(size * 0.5, height * 0.11) : size * 0.5;
			ink.lineWidth = Math.max(1, ((Math.PI * inner) / count) * 0.62);
			ink.lineCap = "round";
			// Both halves are the same, so the ring closes without a seam.
			for (let n = 0; n < count * 2; n++) {
				const bar = n < count ? n : count * 2 - 1 - n;
				const tall = heights[bar] * reach + 2 * unit;
				const turn = ((n + 0.5) / count) * Math.PI + Math.PI / 2 + (fullView ? 0 : time * 0.06);
				const [dx, dy] = [Math.cos(turn), Math.sin(turn)];
				ink.strokeStyle = toneAt(bar / (count - 1));
				ink.beginPath();
				ink.moveTo(x + dx * inner, y + dy * inner);
				ink.lineTo(x + dx * (inner + tall), y + dy * (inner + tall));
				ink.stroke();
			}
		},
		// Bars on all four sides: out of the cover in full view, else in from the edges of the window.
		frame({ width, height, size, count, unit }) {
			const cover = fullView?.cover();
			const half = cover && (cover.size / 2 + 8 + beatNow * 5) * unit;
			const box = cover
				? { left: cover.x * unit - half, top: cover.y * unit - half, wide: half * 2, tall: half * 2 }
				: { left: 0, top: 0, wide: width, tall: live.vizFront ? playerTop() * unit : height };
			const reach = cover ? Math.min(size * 0.5, height * 0.11) : size * 0.4;
			const away = cover ? -1 : 1;
			const across = cover ? Math.max(6, Math.round(count / 2.5)) : count;
			const step = box.wide / across;
			const thick = Math.max(1, step * 0.6);
			const side = (bars, long, place) => {
				const gap = long / bars;
				for (let n = 0; n < bars; n++) {
					// Low tones in the middle of every side, so the corners stay calm.
					const part = Math.abs(n * 2 - bars + 1) / Math.max(1, bars - 1);
					const bar = Math.round(part * (count - 1));
					const tall = heights[bar] * reach + 3 * unit;
					const round = Math.min(thick, tall) / 2;
					ink.fillStyle = toneAt(part);
					ink.beginPath();
					place((n + 0.5) * gap - thick / 2, tall, round);
					ink.fill();
				}
			};
			const down = Math.max(4, Math.round(box.tall / step));
			const [right, bottom] = [box.left + box.wide, box.top + box.tall];
			side(across, box.wide, (at, tall, round) => ink.roundRect(box.left + at, away > 0 ? box.top : box.top - tall, thick, tall, round));
			side(across, box.wide, (at, tall, round) => ink.roundRect(box.left + at, away > 0 ? bottom - tall : bottom, thick, tall, round));
			side(down, box.tall, (at, tall, round) => ink.roundRect(away > 0 ? box.left : box.left - tall, box.top + at, tall, thick, round));
			side(down, box.tall, (at, tall, round) => ink.roundRect(away > 0 ? right - tall : right, box.top + at, tall, thick, round));
		},
		sparks({ width, size, base, bottom, top, level, hit, passed, unit }) {
			const most = isLite() ? 150 : 400;
			const edge = bottom || top;
			const add = (strength) => {
				if (dots.length >= most) return;
				const part = Math.random();
				const turn = Math.random() * Math.PI * 2;
				const speed = (0.35 + Math.random() * 0.65) * strength * size * 1.5;
				dots.push({
					x: edge ? part * width : width / 2,
					y: base,
					dx: edge ? (Math.random() - 0.5) * size * 0.25 : Math.cos(turn) * speed,
					dy: bottom ? -speed : top ? speed : Math.sin(turn) * speed,
					big: (1.5 + Math.random() * 3.5) * unit,
					tone: part,
					left: 1,
					last: 1.1 + Math.random() * 1.3,
				});
			};
			if (hit) for (let i = 0; i < 26 * live.vizPower; i++) add(0.7 + beatNow * 0.6);
			if (playing && Math.random() < (beats ? level : 0.25) * 50 * passed * live.vizPower) add(0.5);
			for (const dot of dots) {
				dot.x += dot.dx * passed;
				dot.y += dot.dy * passed;
				dot.dx *= 1 - passed * 0.9;
				dot.dy *= 1 - passed * 0.9;
				dot.left -= passed / dot.last;
				if (dot.left <= 0) continue;
				ink.globalAlpha = live.vizSolid * Math.min(1, dot.left * 1.6);
				ink.fillStyle = toneAt(dot.tone);
				ink.beginPath();
				ink.arc(dot.x, dot.y, dot.big * (0.5 + dot.left * 0.5), 0, 7);
				ink.fill();
			}
			dots = dots.filter((dot) => dot.left > 0);
		},
	};

	/* what falls or flies over the picture */

	const WEATHER = { snow: 240, rain: 260, stars: 220, petals: 70, confetti: 160, fireworks: 14, bats: 26, spores: 150, hearts: 60, clovers: 64, ducks: 40, eggs: 48, leaves: 60, marigolds: 64, lanterns: 34, fireflies: 90, moons: 44, powder: 26, poppies: 60 };
	const PARTY = ["#ff4d6d", "#ffd23b", "#3bd16f", "#4da3ff", "#c86bff", "#ff9a3b"];
	function drawWeather(time, passed, width, height) {
		const kind = live.weather;
		const count = Math.round(WEATHER[kind] * live.weatherAmount * (isLite() ? 0.5 : 1));
		if (flakesFor !== `${kind} ${count}`) {
			flakesFor = `${kind} ${count}`;
			bursts = [];
			flakes = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), near: 0.35 + Math.random() * 0.65, turn: Math.random() * 7, art: Math.floor(Math.random() * 97) }));
		}
		const unit = height / innerHeight;
		const party = HOLIDAYS[active.holiday]?.sparks ?? PARTY;
		// `rim` is how far outside the window something starts and ends, so big ones don't pop up.
		const move = (flake, down, side, rim = 0.05) => {
			flake.y += (down * flake.near * passed) / innerHeight;
			flake.x += (side * flake.near * passed) / innerWidth;
			if (down < 0 ? flake.y < -rim : flake.y > 1 + rim) [flake.y, flake.x] = [down < 0 ? 1 + rim : -rim, Math.random()];
			const wide = 1 + rim * 2;
			flake.x = ((((flake.x + rim) % wide) + wide) % wide) - rim;
			return [flake.x * width, flake.y * height];
		};
		ink.fillStyle = ink.strokeStyle = live.light ? "#8fa3bd" : "#ffffff";
		ink.lineCap = "round";
		if (kind === "fireworks") return drawFireworks(passed, width, height, unit, count);
		if (FLYING[kind]) return drawFlying(kind, time, unit, move);
		for (const flake of flakes) {
			const { near, turn } = flake;
			ink.beginPath();
			if (kind === "snow") {
				const [x, y] = move(flake, 70, Math.sin(time * 0.6 + turn) * 28);
				ink.globalAlpha = near * 0.85;
				ink.arc(x, y, near * 3.4 * unit, 0, 7);
				ink.fill();
			} else if (kind === "rain") {
				const [x, y] = move(flake, 1000, -110);
				ink.globalAlpha = near * 0.4;
				ink.lineWidth = near * 1.6 * unit;
				ink.moveTo(x, y);
				ink.lineTo(x - near * 2.6 * unit, y + near * 24 * unit);
				ink.stroke();
			} else if (kind === "stars") {
				const [x, y] = move(flake, 1.5, 3);
				ink.globalAlpha = near * (0.5 + 0.45 * Math.sin(time * (0.6 + near) + turn));
				ink.arc(x, y, near * 1.9 * unit, 0, 7);
				ink.fill();
			} else if (kind === "spores") {
				const [x, y] = move(flake, 9 + Math.sin(time * 0.4 + turn) * 16, Math.cos(time * 0.3 + turn) * 18);
				ink.globalAlpha = near * (0.35 + 0.3 * Math.sin(time * 0.8 + turn * 3));
				ink.fillStyle = live.light ? "#5d6b7d" : "#c9d6e6";
				ink.ellipse(x, y, near * 3.2 * unit, near * 1.8 * unit, turn + time * 0.2, 0, 7);
				ink.fill();
			} else if (kind === "confetti") {
				const [x, y] = move(flake, 120, Math.sin(time * 1.4 + turn) * 40);
				ink.globalAlpha = 0.6 + near * 0.4;
				ink.fillStyle = party[Math.floor(turn * 97) % party.length];
				const [long, flat, tilt] = [near * 5 * unit, near * 4 * Math.abs(Math.sin(time * 3 + turn)) * unit + unit, turn + time];
				const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
				ink.moveTo(x + c * long - s * flat, y + s * long + c * flat);
				ink.lineTo(x - c * long - s * flat, y - s * long + c * flat);
				ink.lineTo(x - c * long + s * flat, y - s * long - c * flat);
				ink.lineTo(x + c * long + s * flat, y + s * long - c * flat);
				ink.fill();
			} else if (kind === "bats") {
				// They fly across instead of falling, each in its own direction and height.
				const way = turn > 3.5 ? 1 : -1;
				const [x, y] = move(flake, Math.sin(time * 1.1 + turn) * 45, way * (70 + turn * 12));
				drawBat(x, y, near * 20 * unit, Math.sin(time * (9 + near * 4) + turn * 5));
			} else {
				const [x, y] = move(flake, 55, 30 + Math.sin(time * 0.9 + turn) * 45);
				ink.globalAlpha = 0.5 + near * 0.4;
				ink.fillStyle = turn > 3.5 ? "#f9b7cd" : "#f48fb1";
				ink.ellipse(x, y, near * 8 * unit, near * (2 + 2.6 * Math.abs(Math.sin(time * 1.3 + turn))) * unit, time * 0.7 + turn, 0, 7);
				ink.fill();
			}
		}
		ink.globalAlpha = 1;
	}

	function drawFlying(kind, time, unit, move) {
		const { size, down, sway, side = 0, turn: way } = FLYING[kind];
		const pictures = spritesOf(kind);
		const rim = Math.max(0.05, (size * 0.6) / innerHeight);
		for (const flake of flakes) {
			const { near, turn, art } = flake;
			// Powder clouds are all big. Of the rest, what is far away is small.
			const wide = size * (way === "puff" ? 0.7 + near * 0.5 : near) * 1.25 * unit;
			const [x, y] = move(flake, down, side + Math.sin(time * 0.8 + turn) * sway, rim);
			let [angle, flat] = [0, 1];
			ink.globalAlpha = 0.55 + near * 0.45;
			if (way === "rock") angle = Math.sin(time * 0.9 + turn) * 0.28;
			else if (way === "spin") angle = turn + time * (turn > 3.5 ? 0.5 : -0.5);
			else if (way === "tumble") [angle, flat] = [turn + time * (turn > 3.5 ? 0.7 : -0.7), 0.25 + 0.75 * Math.abs(Math.sin(time * 0.9 + turn * 2))];
			else if (way === "blink") ink.globalAlpha = Math.max(0, Math.sin(time * (0.7 + near * 0.6) + turn * 5));
			else if (way === "puff") ink.globalAlpha = 0.62 + 0.34 * Math.sin(time * 0.35 + turn * 3);
			ink.save();
			ink.translate(x, y);
			ink.rotate(angle);
			ink.scale(flat, 1);
			ink.drawImage(pictures[art % pictures.length], -wide / 2, -wide / 2, wide, wide);
			ink.restore();
		}
		ink.globalAlpha = 1;
	}

	// `flap` goes from -1, wings down, to 1, wings up.
	function drawBat(x, y, size, flap) {
		const tip = -flap * size * 0.55;
		ink.globalAlpha = 0.92;
		ink.fillStyle = "#130d1c";
		ink.strokeStyle = "rgba(190, 150, 255, 0.45)";
		ink.lineWidth = Math.max(1, size * 0.04);
		ink.beginPath();
		ink.moveTo(x - size * 0.12, y - size * 0.32);
		ink.lineTo(x - size * 0.05, y - size * 0.18);
		ink.lineTo(x + size * 0.05, y - size * 0.18);
		ink.lineTo(x + size * 0.12, y - size * 0.32);
		ink.lineTo(x + size * 0.16, y - size * 0.06);
		// The right wing and the body, then the same to the left.
		ink.quadraticCurveTo(x + size * 0.55, y - size * 0.3 + tip * 0.6, x + size * 1.15, y + tip);
		ink.quadraticCurveTo(x + size * 0.85, y + size * 0.08 + tip * 0.7, x + size * 0.75, y + size * 0.28 + tip * 0.6);
		ink.quadraticCurveTo(x + size * 0.5, y + size * 0.05 + tip * 0.4, x + size * 0.36, y + size * 0.26 + tip * 0.2);
		ink.quadraticCurveTo(x + size * 0.2, y + size * 0.12, x, y + size * 0.36);
		ink.quadraticCurveTo(x - size * 0.2, y + size * 0.12, x - size * 0.36, y + size * 0.26 + tip * 0.2);
		ink.quadraticCurveTo(x - size * 0.5, y + size * 0.05 + tip * 0.4, x - size * 0.75, y + size * 0.28 + tip * 0.6);
		ink.quadraticCurveTo(x - size * 0.85, y + size * 0.08 + tip * 0.7, x - size * 1.15, y + tip);
		ink.quadraticCurveTo(x - size * 0.55, y - size * 0.3 + tip * 0.6, x - size * 0.16, y - size * 0.06);
		ink.closePath();
		ink.fill();
		ink.stroke();
	}

	function drawFireworks(passed, width, height, unit, count) {
		const colors = HOLIDAYS[active.holiday]?.sparks ?? PARTY;
		// A rocket goes up, and where it stops a ring of sparks opens.
		if (bursts.length < count && Math.random() < passed * count * 0.45) {
			const up = 0.55 + Math.random() * 0.3;
			bursts.push({ x: (0.08 + Math.random() * 0.84) * width, y: height, goal: height * (1 - up), speed: height * (0.7 + Math.random() * 0.3), color: colors[Math.floor(Math.random() * colors.length)], sparks: null, left: 1 });
		}
		const each = isLite() ? 30 : 64;
		for (const burst of bursts) {
			ink.strokeStyle = burst.color;
			if (!burst.sparks) {
				burst.y -= burst.speed * passed;
				ink.globalAlpha = 0.8;
				ink.lineWidth = 3 * unit;
				ink.beginPath();
				ink.moveTo(burst.x, burst.y);
				ink.lineTo(burst.x, burst.y + 22 * unit);
				ink.stroke();
				if (burst.y > burst.goal) continue;
				const wide = (130 + Math.random() * 130) * unit;
				burst.sparks = Array.from({ length: each }, (_, i) => {
					const turn = (i / each) * Math.PI * 2 + Math.random() * 0.2;
					const speed = wide * (0.45 + Math.random() * 0.55) * 1.9;
					return { x: burst.x, y: burst.y, dx: Math.cos(turn) * speed, dy: Math.sin(turn) * speed, white: Math.random() < 0.2 };
				});
			}
			burst.left -= passed / 1.9;
			const slower = Math.exp(-passed * 1.9);
			for (const spark of burst.sparks) {
				spark.dx *= slower;
				spark.dy = spark.dy * slower + 60 * unit * passed;
				spark.x += spark.dx * passed;
				spark.y += spark.dy * passed;
				ink.globalAlpha = Math.max(0, Math.min(1, burst.left * 1.5)) * (spark.white ? 0.6 + Math.random() * 0.4 : 0.9);
				ink.strokeStyle = spark.white && !live.light ? "#ffffff" : burst.color;
				ink.lineWidth = 3.4 * unit;
				ink.beginPath();
				ink.moveTo(spark.x, spark.y);
				ink.lineTo(spark.x - spark.dx * 0.11, spark.y - spark.dy * 0.11);
				ink.stroke();
			}
		}
		bursts = bursts.filter((burst) => burst.left > 0);
		ink.globalAlpha = 1;
	}

	/* ---------- full view: only the wallpaper, the song and the music ---------- */

	let fullView = null;
	function openFullView() {
		if (fullView || destroyed) return;
		closePanel();
		const art = el("img", "", { alt: "", draggable: false });
		const holder = el("div", "ws-full-art", {}, art);
		const title = el("strong");
		const artist = el("span");
		const done = el("i");
		const node = el("div", "ws-full-view", { role: "dialog", tabIndex: -1, "aria-label": "Full view", on: { click: closeFullView } },
			holder, title, artist, el("div", "ws-full-bar", {}, done), el("p", "", {}, "Click or press Esc to go back"));
		const render = () => {
			const { title: name, artist_name: by } = metadataNow();
			const url = coverUrl();
			art.hidden = !url;
			if (url && art.src !== url) art.src = url;
			title.textContent = name ?? "Nothing is playing";
			artist.textContent = by ?? "";
		};
		const move = () => {
			const long = attempt("song length", () => Spicetify.Player.getDuration()) || 0;
			const at = attempt("place in the song", () => Spicetify.Player.getProgress()) || 0;
			done.style.width = `${long ? clamp((at / long) * 100, 0, 100) : 0}%`;
		};
		const timer = setInterval(move, 500);
		fullView = {
			node,
			render,
			// Asked for every frame, because the cover slides to its place.
			cover() {
				const box = holder.getBoundingClientRect();
				return { x: box.left + box.width / 2, y: box.top + box.height / 2, size: box.width };
			},
			close() {
				clearInterval(timer);
				node.remove();
				root.classList.remove("ws-full");
			},
		};
		render();
		move();
		document.body.append(node);
		root.classList.add("ws-full");
		node.focus({ focusVisible: false });
		keepDrawing();
	}
	function closeFullView() {
		if (!fullView) return;
		fullView.close();
		fullView = null;
		keepDrawing();
		topButton().focus({ focusVisible: false });
	}

	/* ---------- the drawings of the holidays and seasons ---------- */

	const tile = (width, height, inside) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${inside}</svg>`)}")`;
	const around = (count, draw, center = "12 12") => Array.from({ length: count }, (_, n) => `<g transform="rotate(${(n * 360) / count} ${center})">${draw(n)}</g>`).join("");

	// Drawn the way Spotify draws its icons: 24 by 24, flat, no outlines, and what is inside a shape is cut out of it.
	// The menu shows them in one color. On the song bar and in the air the same shapes have a few flat colors.
	const fill = (d) => `<path d="${d}"/>`;
	const line = (d, width = 1.5) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
	const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
	const oval = (x, y, rx, ry, turn = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${turn} ${x} ${y})"/>`;
	const box = (x, y, width, height, r) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}"/>`;
	const move = (x, y, scale, inside, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale}) translate(-12 -12)">${inside}</g>`;
	const flat = (color, inside) => `<g color="${color}" fill="${color}">${inside}</g>`;
	let [cuts, uses] = [0, 0];
	const cut = (shape, holes) => {
		const id = `ws-cut-${++cuts}`;
		return `<mask id="${id}" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><path fill="#fff" d="M-6-6h36v36H-6z"/>${flat("#000", holes)}</mask><g mask="url(#${id})">${shape}</g>`;
	};
	// The same drawing can be on the page twice, so every use gets its own ids.
	const svg = (size, inside, more = "") => `<svg viewBox="0 0 ${size}" fill="currentColor" aria-hidden="true" ${more}>${inside.replaceAll("ws-cut-", `ws-cut-${++uses}-`)}</svg>`;

	const HEART = "M12 21.300L3.600 12.900a5.6 5.6 0 0 1 0-7.900 5.6 5.6 0 0 1 7.900 0l.5.5.5-.5a5.6 5.6 0 0 1 7.900 0 5.6 5.6 0 0 1 0 7.900z";
	const STAR = "M12 2.600l2.900 5.900 6.500.9-4.700 4.600 1.100 6.500L12 17.400l-5.800 3.100 1.100-6.500L2.600 9.400l6.500-.9z";
	const FLAME = "M12 1.500c2.700 3 3.700 4.900 3.700 6.900a3.700 3.700 0 0 1-7.400 0c0-2 1-3.900 3.700-6.900z";
	const heart = fill(HEART);
	const star = fill(STAR) + line(STAR, 1.2);
	const clover = `${around(4, () => `<g transform="rotate(45 12 11)">${move(12, 6.400, 0.46, heart)}</g>`, "12 11")}${line("M12 12.500c0 4 .6 7 2.400 9.200", 1.8)}`;
	const lantern = {
		body: cut(oval(12, 11.5, 9.5, 6.7), line("M12 4v15", 1.2) + line("M8 4.500q-3.2 7 0 14M16 4.500q3.2 7 0 14", 1.2)),
		trim: box(8, 2.2, 8, 2.4, 1) + box(8, 18.4, 8, 2.4, 1) + line("M12 21v2", 1.8),
	};
	const duck = {
		body: cut(dot(14.5, 7.4, 5) + fill("M1.900 11.400c.1-.9 1.200-1.200 1.800-.5 1.300 1.500 3 2.300 5 2.300 1.300 0 2.500-.3 3.600-1h6c1.900 1.200 2.900 3 2.900 5 0 3.300-3 5.300-7 5.300H9.200c-4.600 0-7.700-3.800-7.300-11.100z"), dot(15.8, 6.4, 1.1) + line("M8 16.600c1.600 2 5.400 2 7-.4", 1.5)),
		beak: fill("M20.300 6.200h1.700a1.600 1.600 0 0 1 0 3.2h-1.700z"),
	};
	const bunny = {
		body: cut(oval(8.4, 7.2, 2.7, 6, -8) + oval(15.6, 7.2, 2.7, 6, 8) + dot(12, 15.6, 6.8), line("M8.300 5l.4 4.200M15.700 5l-.4 4.200", 1.5) + dot(9.5, 14.8, 1.05) + dot(14.5, 14.8, 1.05) + oval(12, 17.6, 1.4, 1)),
	};
	const egg = "M12 1.800c4.300 0 8 6.500 8 11.900a8 8.300 0 0 1-16 0c0-5.400 3.700-11.900 8-11.900z";
	const eggs = (base, band) => flat(band, fill(egg)) + flat(base, cut(fill(egg), line("M2.500 11.500l3.2-2.400L8.800 11.500l3.2-2.400 3.2 2.400 3.100-2.400 3.2 2.400", 1.9) + line("M2 16.200h20", 2.2)));
	const crescent = cut(dot(10.8, 13, 9.2), dot(14.9, 9.4, 7.8)) + move(18, 7.2, 0.4, star);
	const pumpkin = {
		body: cut(oval(7.3, 14.2, 5.4, 6.8) + oval(16.7, 14.2, 5.4, 6.8) + oval(12, 14.2, 5.6, 7.4), fill("M6.600 13.300l2-3.300 2 3.300zM13.4 13.300l2-3.300 2 3.300z") + fill("M6.300 15.700c2 .8 9.400.8 11.400 0-.6 2.900-2.900 4.300-5.700 4.300s-5.100-1.400-5.700-4.300z")),
		stem: line("M12 6.200c0-1.900.8-3.100 2.400-3.800", 2.4),
	};
	const eye = (x) => dot(x, 11.4, 1.7) + around(6, () => dot(x, 9.6, 1.1), `${x} 11.4`);
	const skull = cut(fill("M12 1.900a9.300 9.300 0 0 1 9.300 9.300c0 2.900-1.200 5.100-3.100 6.500v2.300a2 2 0 0 1-2 2H7.800a2 2 0 0 1-2-2v-2.300c-1.900-1.400-3.100-3.600-3.100-6.500A9.300 9.300 0 0 1 12 1.900z"), eye(7.9) + eye(16.1) + fill("M12 14.200l1.300 2.300h-2.600z") + line("M9.900 19.400v3M14.100 19.400v3", 1.1) + dot(12, 5.4, 1.1) + dot(9.6, 5.9, 0.6) + dot(14.4, 5.9, 0.6));
	const bowl = cut(fill("M1.800 13.800c0-.6.4-1 1-1h18.400c.6 0 1 .4 1 1 0 4.600-3.700 8.400-8.300 8.400h-3.800c-4.600 0-8.300-3.800-8.300-8.400z"), dot(6.8, 16.4, 1.1) + dot(12, 17.4, 1.1) + dot(17.2, 16.4, 1.1));
	const flame = `<g class="ws-flame">${fill(FLAME)}</g>`;
	const feather = (turn) => `<g transform="rotate(${turn} 12 15)">${line("M12 9.500V5", 4.4)}</g>`;
	const FAN = [-78, -39, 0, 39, 78];
	const bird = cut(dot(12, 16.2, 5.6) + dot(12, 11.4, 3.3), dot(10.8, 11, 0.7) + dot(13.2, 11, 0.7) + fill("M10.900 12.700h2.200L12 14.500z"));
	const behindBird = dot(12, 16.2, 6.8) + dot(12, 11.4, 4.5);
	const petals = around(5, () => fill("M12 11.700c-3.500-2-4.700-4.600-4.100-6.900.4-1.600 1.700-2.500 2.900-2.500.6 0 .9.300 1.200 1 .3-.7.6-1 1.200-1 1.200 0 2.500.9 2.900 2.500.6 2.300-.6 4.900-4.100 6.900z"), "12 12.4");
	const blossom = cut(petals, dot(12, 12.4, 2.7)) + dot(12, 12.4, 1.5);
	const sun = dot(12, 12, 5.2) + around(8, () => line("M12 2.200v1.600", 2.4));
	const MAPLE = "M12 1.500l1.900 3.800 2.200-1.100-.7 5.6 3-3 .7 2.300 3-.4-1.500 3.4 1.500 1.100-5.6 4.100.7 2.300-4.600-.7h-1.200l-4.600.7.7-2.300-5.6-4.100 1.500-1.100-1.500-3.4 3 .4.7-2.300 3 3-.7-5.6 2.200 1.100z";
	const maple = cut(fill(MAPLE) + line(MAPLE, 0.8), line("M12 18.900v-8.400M12 15.400l-3.4-2.900M12 15.400l3.4-2.900", 1.1)) + line("M12 19v3.300", 1.5);
	const beech = cut(fill("M12 1.500c5 3.800 7 7.900 6.300 12.100C17.700 17.400 15.200 19.400 12 20c-3.2-.6-5.700-2.600-6.300-6.400C5 9.400 7 5.300 12 1.500z"), line("M12 19.900V7M12 11l2.700-2.200M12 11L9.300 8.800M12 15.200l3.4-2.700M12 15.200l-3.4-2.700", 1.1)) + line("M12 19.900v2.500", 1.5);
	const snowflake = around(6, () => line("M12 12V2.200M12 6.200L9.200 3.900M12 6.200l2.800-2.300", 1.7));
	const burst = around(8, (n) => line(n % 2 ? "M12 7.600V5.6" : "M12 7.600V2", 2)) + dot(12, 12, 1.9);
	const splash = around(8, (n) => line(`M12 12V${[3.8, 6, 3.4, 5.4, 4, 6, 3.2, 5.6][n]}`, 3.8)) + dot(12, 12, 5.4);
	const drops = dot(18.2, 3.2, 1.4) + dot(3, 7.6, 1.2) + dot(21.2, 17.6, 1.2) + dot(6.6, 21, 1.3);

	const tulip = {
		head: fill("M12 14.800c-4.200 0-6.600-2.700-6.600-6.500V2.700l3.500 2.600L12 1.300l3.100 4 3.500-2.600v5.600c0 3.800-2.400 6.500-6.600 6.500z"),
		stem: line("M12 14.500v7.500", 1.8) + fill("M11.600 22c-4.700.1-7.700-2.300-8-6.900 4.500.1 7.700 2.500 8 6.900zM12.400 22c4.700.1 7.700-2.300 8-6.900-4.500.1-7.700 2.500-8 6.900z"),
	};
	const land = fill("M4.200 5.600C6 3.400 8.300 2.200 10.900 2c.9 1.200.6 2.400-.6 3.100-1 .6-.8 1.700-1.900 2.400-.9.6-.7 1.500.4 1.700 2.300.3 4 1.600 3.800 3.400-.2 2-1.900 2.300-2.200 4.200-.2 1.400-.8 2.600-1.700 2.700-1.500-.8-1.300-2.800-1.700-4.300C6.500 13.300 3.500 13.700 2.300 10.800c.1-2 .8-3.700 1.900-5.200zM15.300 3.300c2.600 1 4.700 2.900 5.800 5.400-.9 1.400-2.400.7-3.200 1.800-.8 1-2.200.6-2.500-.7-.3-1.500 1-2 .9-3.300-.1-1.200-1.700-1.700-1-3.200zM17.400 14.200c1.500-.9 3-.6 4 .4-.8 2.700-2.400 4.800-4.700 6.200-1-.5-1.200-1.900-.6-3 .6-1.200.1-2.900 1.300-3.600z");
	const letter = cut(box(1.6, 4.4, 20.8, 15.4, 2.4), line("M2.400 6.600l6.200 4.900M21.600 6.600l-6.200 4.900", 1.5) + move(12, 13.4, 0.42, heart));
	const tie = cut(fill("M9 1.600h6l1.300 2.600-2.100 3.200H9.800L7.700 4.200zM10.100 8.700h3.800l3 9.600L12 22.600l-4.900-4.300z"), line("M6 15.200l9-4.200M7 20l11-5.200", 1.4));
	const dove = cut(fill("M22.300 6.400l-3-.2c-.6-1.700-2-2.700-3.700-2.700-2.300 0-3.900 1.700-4 4.100L1.600 2.700c.1 4.900 2.100 8.500 5.500 10.600-1.500 1.200-3.300 1.900-5.400 2.100 2.300 3.100 5.500 4.700 9.200 4.700 5.500 0 8.900-4 9-9.900z"), dot(15.9, 7, 1) + line("M11.400 9.200c.4 2.500 1.500 4.200 3.300 5.200", 1.4));
	const pages = [fill("M1.600 4.800c3.400-1.100 6.700-.8 9.600.9v14.900c-2.900-1.700-6.200-2-9.600-.9z"), fill("M22.400 4.800c-3.400-1.100-6.700-.8-9.600.9v14.900c2.900-1.700 6.200-2 9.600-.9z")];
	const print = line("M4 9.200c1.700-.4 3.300-.3 4.800.3M4 12.600c1.700-.4 3.300-.3 4.800.3M4 16c1.700-.4 3.300-.3 4.800.3", 1.3);
	const topHat = { hat: box(1.4, 17, 21.2, 3.4, 1.7) + fill("M5 3.400h14l-1 14.600H6z"), band: line("M4 13.800h16", 2.4) };
	const mask = {
		face: cut(fill("M1.300 9.400c3.600-1.700 7.200-1.500 10.700.8 3.500-2.300 7.100-2.500 10.700-.8.4 6-2 9.900-5.600 9.900-2.400 0-4-1.700-5.100-3.400-1.100 1.700-2.700 3.400-5.100 3.400-3.600 0-6-3.900-5.600-9.900z"), oval(7.1, 13.3, 2.6, 1.7, 12) + oval(16.900, 13.3, 2.6, 1.7, -12)),
		plume: [-38, 0, 38].map((turn) => `<g transform="rotate(${turn} 12 13)">${line("M12 6.600V3", 3.4)}</g>`),
	};
	const maraca = { handle: line("M10.400 13.600L3.600 20.400", 2.8), head: oval(15.400, 8.600, 5.700, 6.800, 45), marks: `<g transform="rotate(45 15.400 8.600)">${line("M8 6.400h15M8 10.800h15", 1.4)}</g>` };
	const poppy = cut(dot(12, 7, 5.3) + dot(7, 12, 5.3) + dot(17, 12, 5.3) + dot(12, 17, 5.3), line("M5.800 5.800l12.400 12.400M18.200 5.800L5.800 18.200", 1.1) + dot(12, 12, 3.9)) + dot(12, 12, 2.4);
	const rays = around(12, () => fill("M12 .8l2.400 6h-4.800z")) + dot(12, 12, 7.4);
	const hardHat = cut(fill("M3 16.200a9 9 0 0 1 18 0z") + box(9.600, 4.600, 4.800, 9, 1.6), line("M8.400 15.800V9.400M15.600 15.800V9.400", 1.4)) + box(1.2, 17.2, 21.6, 3.2, 1.6);
	const medal = { ribbon: cut(fill("M6 1.400h12l-3 8.200H9z"), line("M12 0v10.500", 1.6)), disc: dot(12, 16.2, 6.4) };
	const SEVEN = [3, 6, 9, 12, 15, 18, 21];
	const kinara = { candle: (x) => line(`M${x} 17.400v${x === 12 ? -9.400 : -6.400}`, 1.9), fire: (x) => oval(x, x === 12 ? 4.6 : 7.6, 1, 1.8), foot: box(1.4, 18.6, 21.2, 3.2, 1.4) };
	const fanous = { cap: dot(12, 2, 1.3) + fill("M12 3l5 4.800H7z") + box(6.400, 20.200, 11.200, 2.4, 1.1), glass: fill("M7.200 9h9.600l2 4.700-2 5.300H7.200l-2-5.300z"), bars: line("M10.200 8.500l-1.200 5.200 1.200 5.800M13.800 8.500l1.200 5.200-1.200 5.800", 1.3) };
	const sprouts = { green: [0, 1, 2, 3, 4].map((n) => line(`M${8 + n * 2} 12.400Q${7 + n * 2.500} 7 ${3.600 + n * 4.200} ${[5.6, 3, 2, 3, 5.6][n]}`, 2)).join(""), ribbon: box(5.400, 11.600, 13.200, 3.2, 1), bowl: fill("M3.600 16.200h16.800c0 3.700-2.700 6.200-5.800 6.200H9.400c-3.100 0-5.800-2.500-5.800-6.200z") };
	const cup = cut(fill("M5 1.800h14v5.700a7 7 0 0 1-14 0z"), line("M4 6.200h16", 1.4)) + line("M12 14v6", 2.6) + box(6.600, 19.600, 10.800, 2.8, 1.4);
	const drop = cut(fill("M11 2c4 4.800 7 8.500 7 12.900a7 7 0 0 1-14 0C4 10.500 7 6.800 11 2z"), line("M7.400 14.800c0 2.200 1.300 3.700 3.200 4", 1.6)) + fill("M19.200 2.400c1.300 1.600 2.200 2.800 2.200 4.100a2.200 2.200 0 0 1-4.400 0c0-1.300.9-2.500 2.200-4.100z");
	const LEAF = "M12 4.500c2.700 3.200 3.700 6 3.700 8.600 0 2.900-1.400 5.200-3.700 6.700-2.300-1.500-3.700-3.800-3.700-6.700 0-2.600 1-5.400 3.700-8.600z";
	const leafAt = (turn, more = "") => `<g transform="rotate(${turn} 12 20)">${fill(LEAF)}${more}</g>`;
	const wideLeaf = (turn) => leafAt(turn, line(LEAF, 2.2));
	const lotus = [cut(leafAt(-76) + leafAt(76), wideLeaf(-38) + wideLeaf(38)), cut(leafAt(-38) + leafAt(38), wideLeaf(0)), leafAt(0)];
	const rosette = { ring: "M12 5.100a4.700 4.700 0 1 0 .01 0z", tails: fill("M7.400 15.600L4.800 22.600l3.900-1 2.200 1.500 1-6.500zM16.600 15.600l2.600 7-3.900-1-2.200 1.500-1-6.500z") };
	const apple = { fruit: fill("M12 7.400c1.300-1 2.900-1.500 4.500-1.200 3.200.6 5 3.400 4.600 7.200-.5 4.700-3.300 9-6.300 9-1 0-1.800-.5-2.800-.5s-1.800.5-2.800.5c-3 0-5.800-4.300-6.300-9-.4-3.800 1.400-6.600 4.600-7.200 1.600-.3 3.200.2 4.500 1.200z"), leaf: fill("M12.500 5.400c-.2-2.500 1.400-4.200 4.300-4.300.2 2.600-1.400 4.300-4.300 4.300z"), shine: line("M6 13.400c-.1-2.200.8-3.700 2.500-4.300", 1.5) };
	const mooncake = { cake: around(10, () => dot(12, 4.300, 3)) + dot(12, 12, 8.600), print: `<circle cx="12" cy="12" r="6.800" fill="none" stroke="currentColor" stroke-width="1.200"/>` + around(4, () => oval(12, 8.800, 1.500, 2.300)) + dot(12, 12, 1.100) };
	const PRETZEL = "M6.600 19.600C10 16.800 20.200 13.800 20.600 8.400c.3-4.300-6.200-6-8.600-.8-2.400-5.200-8.900-3.500-8.600.8.4 5.400 10.600 8.400 14 11.200";
	const salt = dot(5.200, 6.200, 0.7) + dot(18.800, 6.200, 0.7) + dot(5.700, 11.700, 0.7) + dot(18.300, 11.700, 0.7) + dot(12, 15.700, 0.7);
	const stick = (turn) => `<g transform="rotate(${turn} 12 12)">${line("M12 2.200v19.600", 3.6)}</g>`;
	const wraps = (turn) => `<g transform="rotate(${turn} 12 12)">${line("M9 6.200h6M9 17.800h6", 1.7)}</g>`;
	const campfire = { logs: line("M3.600 21.400l16.800-4.400M20.400 21.400L3.600 17", 2.8), big: move(12, 14.400, 1.25, fill(FLAME)), small: move(12, 14.400, 0.6, fill(FLAME)) };
	const CANE = "M8.400 21.400V7.600a4.400 4.400 0 0 1 8.800 0v2.200";
	const caneBands = line("M5.500 19.600l6-3.400M5.500 14.400l6-3.400M5.600 8.600l5.400-1M9.600 1.600l2 4.800M15 5.800l4.200-2.600", 1.5);

	// The icons of the menu, by the name of the holiday.
	const ICONS = {
		newyear: burst,
		lunar: lantern.body + lantern.trim,
		valentine: heart,
		patrick: clover,
		holi: splash + drops,
		eid: crescent,
		fools: duck.body + duck.beak,
		easter: bunny.body,
		pride: cut(heart, line("M0 7.700h24M0 11.700h24M0 15.700h24", 1.3)),
		july4: cut(dot(12, 12, 10), move(12, 11.8, 0.68, star)),
		halloween: pumpkin.body + pumpkin.stem,
		dead: skull,
		diwali: fill(FLAME) + bowl,
		thanksgiving: cut(FAN.map(feather).join(""), behindBird) + bird,
		hanukkah: line(`M12 6.500v15M8 21.700h8${[2.5, 5, 7.5, 10].map((r) => `M${12 - r} 7.300v1a${r} ${r} 0 0 0 ${2 * r} 0v-1`).join("")}`, 1.4) + [2, 4.5, 7, 9.5, 14.5, 17, 19.5, 22].map((x) => dot(x, 4.6, 1)).join("") + dot(12, 3, 1.2),
		christmas: cut(fill("M12 2.200l4.800 6.100h-2.200l3.900 5h-2.600l4.300 5.700H3.800l4.300-5.700H5.500l3.900-5H7.200z") + line("M12 2.200l4.800 6.100h-2.200l3.900 5h-2.600l4.300 5.700H3.800l4.300-5.700H5.500l3.900-5H7.200z", 1.2), dot(12, 8, 1) + dot(10, 12.6, 1) + dot(14.4, 15.8, 1) + dot(8.800, 16.6, 1)) + box(10.4, 20.4, 3.2, 2.4, 0.6),
		women: tulip.head + tulip.stem,
		earth: cut(dot(12, 12, 10.4), land),
		mother: letter,
		father: tie,
		mlk: dove,
		blackhistory: cut(pages.join(""), print + move(17.600, 12.600, 0.36, star)),
		presidents: cut(topHat.hat, topHat.band),
		mardi: mask.face + cut(mask.plume.join(""), fill("M-1 7.800c5-1.700 9-1.200 13 .8 4-2 8-2.500 13-.8V20H-1z")),
		cinco: cut(maraca.head, maraca.marks) + maraca.handle,
		memorial: poppy,
		juneteenth: cut(rays, move(12, 11.800, 0.52, star)),
		labor: hardHat,
		veterans: medal.ribbon + cut(medal.disc, move(12, 16, 0.4, star)),
		kwanzaa: SEVEN.map((x) => kinara.candle(x) + kinara.fire(x)).join("") + kinara.foot,
		ramadan: fanous.cap + cut(fanous.glass, fanous.bars),
		nowruz: sprouts.green + sprouts.ribbon + sprouts.bowl,
		passover: cup,
		songkran: drop,
		vesak: lotus.join(""),
		canada: cut(dot(12, 12, 10.6), move(12, 12.200, 0.62, maple)),
		bastille: cut(dot(12, 9.800, 8.200), line(rosette.ring, 1.5)) + cut(rosette.tails, dot(12, 9.800, 9.500)),
		rosh: cut(apple.fruit, apple.shine) + apple.leaf,
		midautumn: cut(mooncake.cake, mooncake.print),
		oktoberfest: cut(line(PRETZEL, 3.4), salt),
		navratri: cut(stick(-45), line("M19.400 4.600L4.600 19.400", 6.200) + wraps(-45)) + cut(stick(45), wraps(45)),
		bonfire: cut(campfire.big, campfire.small) + campfire.logs,
		candy: cut(line(CANE, 4.6), caneBands),
		cat: cut(fill("M3.400 2.400l5.200 3.400a13 13 0 0 1 6.800 0l5.200-3.400.5 8.800c.6 6.300-3.600 10.400-9.100 10.400s-9.700-4.100-9.100-10.400z"), dot(8, 12.400, 1.4) + dot(16, 12.400, 1.4) + fill("M10.700 15.200h2.600L12 16.800z") + line("M12 16.800c-.5 1.300-1.700 1.700-2.800 1.300M12 16.800c.5 1.300 1.700 1.700 2.800 1.300", 1)),
		spring: blossom,
		summer: sun,
		autumn: maple,
		winter: snowflake,
		may4: line("M10.900 13.100L21 3", 2.6) + cut(`<g transform="rotate(-45 6 18)">${box(0, 16, 11.6, 4, 1)}</g>`, `<g transform="rotate(-45 6 18)">${line("M2.800 15v6M5.200 15v6", 1.1)}</g>`),
		upside: box(1.5, 9.2, 9.5, 5.6, 1.2) + fill("M12.200 8.700l3.4-2.400c.5-.3 1.200 0 1.200.7v10c0 .7-.7 1-1.200.7l-3.4-2.400z") + line("M19 8.200l2.400-1.500M19.300 12h2.900M19 15.800l2.400 1.500", 1.7),
	};
	const marigold = (outer, inner, middle) => flat(outer, around(10, () => dot(12, 4.6, 2.8)) + dot(12, 12, 7)) + flat(inner, around(8, () => dot(12, 7.4, 2.2)) + dot(12, 12, 4.4)) + flat(middle, dot(12, 12, 2.3));
	const skyLantern = (color, light) => flat(color, fill("M6.200 4.600C7.800 2 16.200 2 17.800 4.600c1.700 5.300 1.500 10.200-.2 15.400H6.400C4.700 14.800 4.500 9.900 6.200 4.600z")) + flat(light, move(12, 14.6, 0.75, fill(FLAME)) + box(6.6, 19.6, 10.8, 2.4, 1.2));

	/* what falls or flies: how big, how fast in pixels a second, and how it turns */

	const FLYING = {
		hearts: { size: 30, down: 42, sway: 30, turn: "rock", art: ["#ff4d79", "#ff8fb1", "#e3163f"].map((color) => flat(color, heart)) },
		clovers: { size: 30, down: 48, sway: 38, turn: "spin", art: ["#1fa34a", "#4cc764"].map((color) => flat(color, clover)) },
		ducks: { size: 42, down: 62, sway: 18, turn: "spin", art: [flat("#1d1d1d", dot(15.8, 6.4, 1.6)) + flat("#e8a800", fill("M7 15h9v4H7z")) + flat("#ffd21f", duck.body) + flat("#ff7a1a", duck.beak)] },
		eggs: { size: 32, down: 55, sway: 14, turn: "spin", art: [eggs("#ff9cc4", "#ffffff"), eggs("#6cc4f0", "#fff1b8"), eggs("#ffd45c", "#ff7f6b"), eggs("#a78bfa", "#d9f99d")] },
		leaves: { size: 34, down: 58, sway: 62, side: 26, turn: "tumble", art: [flat("#d9481c", maple), flat("#f0a11e", maple), flat("#c8751d", beech), flat("#a83217", beech)] },
		marigolds: { size: 30, down: 46, sway: 34, turn: "spin", art: [marigold("#f5820b", "#ffab1f", "#ffd95c"), marigold("#ffb31a", "#ffd23b", "#fff0a3")] },
		poppies: { size: 32, down: 44, sway: 40, turn: "spin", art: ["#d81f2a", "#f0434a"].map((color) => flat("#24161a", dot(12, 12, 4.6)) + flat(color, cut(poppy, dot(12, 12, 3.2))) + flat("#3d5a35", dot(12, 12, 1.5))) },
		// These two rise.
		lanterns: { size: 46, down: -30, sway: 12, side: 7, turn: "rock", glow: "255, 160, 50", art: [skyLantern("#ff9a3d", "#fff0b8"), skyLantern("#f5792f", "#ffe08a")] },
		fireflies: { size: 26, down: -9, sway: 26, side: 6, turn: "blink", glow: "215, 255, 110", art: [flat("#fbffd0", dot(12, 12, 2.7))] },
		moons: { size: 30, down: 26, sway: 16, turn: "rock", art: ["#ffdf7e", "#f3f0df"].map((color) => flat(color, crescent)) },
		powder: { size: 300, down: 12, sway: 20, side: 14, turn: "puff", art: ["255, 47, 126", "255, 196, 0", "0, 184, 148", "116, 84, 255", "255, 112, 32", "0, 160, 255"].map((color) => ({ glow: color })) },
	};

	// Drawn once to a small canvas. Drawing an SVG for every flake in every frame would be slow.
	const SPRITE = 128;
	const sprites = new Map();
	function spritesOf(kind) {
		if (sprites.has(kind)) return sprites.get(kind);
		const { art, glow } = FLYING[kind];
		const list = art.map((one) => {
			const sheet = el("canvas", "", { width: SPRITE, height: SPRITE });
			const pen = sheet.getContext("2d");
			const shine = one.glow ?? glow;
			if (shine) {
				const half = SPRITE / 2;
				const light = pen.createRadialGradient(half, half, 0, half, half, half);
				const steps = one.glow ? [[0, 0.85], [0.35, 0.6], [0.7, 0.2], [1, 0]] : [[0, 0.7], [0.4, 0.28], [1, 0]];
				for (const [at, strong] of steps) light.addColorStop(at, `rgba(${shine}, ${strong})`);
				pen.fillStyle = light;
				pen.fillRect(0, 0, SPRITE, SPRITE);
			}
			if (typeof one !== "string") return sheet;
			const picture = new Image();
			// With a glow the drawing itself is smaller, so there is room around it.
			const edge = glow ? SPRITE * 0.22 : 2;
			picture.onload = () => pen.drawImage(picture, edge, edge, SPRITE - edge * 2, SPRITE - edge * 2);
			picture.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${SPRITE}" height="${SPRITE}">${one}</svg>`)}`;
			return sheet;
		});
		sprites.set(kind, list);
		return list;
	}

	/* the song bars of the holidays: the color of the part that was played, and what sits at its end */

	const stripes = (turn, wide, ...colors) => `repeating-linear-gradient(${turn}deg, ${colors.map((color, n) => `${color} ${n * wide}px ${(n + 1) * wide}px`).join(", ")})`;
	const RAINBOW_COLORS = ["#e8323c", "#ff8c1a", "#ffd91a", "#22a84a", "#2476e8", "#8a3cc8"];
	const layers6 = `linear-gradient(${RAINBOW_COLORS.map((color, n) => `${color} ${(n / 6) * 100}% ${((n + 1) / 6) * 100}%`).join(", ")})`;
	const BARS = {
		lantern: { name: "Red lantern", fill: "linear-gradient(90deg, #7d0a12, #d81f26 60%, #f3c14b)", shine: "255, 90, 50", wide: 28, art: flat("#9c1016", oval(12, 11.5, 9.3, 6.5)) + flat("#e8272f", lantern.body) + flat("#f3bd45", lantern.trim) },
		heart: { name: "Heart", fill: "linear-gradient(90deg, #6d0a35, #c4245c)", shine: "255, 77, 121", wide: 24, art: flat("#ff4d79", heart) },
		gold: { name: "Pot of gold", fill: layers6, tall: 12, wide: 28, art: flat("#ffce2e", dot(7.6, 8, 3.4) + dot(16.4, 8, 3.4) + dot(12, 5.6, 3.6)) + flat("#4b5366", fill("M4.600 13h14.800c1.500 1.600 2.300 3.300 2.300 5 0 2.700-2.600 4.300-5.200 4.300h-9c-2.600 0-5.200-1.600-5.200-4.300 0-1.700.8-3.4 2.300-5z")) + flat("#8a93a8", box(2.4, 9.8, 19.2, 3.4, 1.7)) },
		paint: { name: "Color powder", fill: "linear-gradient(90deg, #ff2f7e, #ffc400, #00b894, #7454ff, #ff7020)", tall: 9, wide: 28, art: flat("#8f74ff", dot(12.4, 16.8, 4.6) + dot(19.6, 4.4, 1.5)) + flat("#00c9a4", dot(17, 12.4, 4.8) + dot(4.2, 19.8, 1.4)) + flat("#ffc400", dot(12, 7.8, 4.8) + dot(20.6, 19.4, 1.5)) + flat("#ff2f7e", dot(7.4, 13, 5) + dot(4, 5, 1.6)) + flat("#ff7a2a", dot(13, 12.8, 3)) },
		duck: { name: "Rubber duck", fill: "linear-gradient(#8fdcff, #2f9fe0)", tall: 9, wide: 32, art: flat("#1d1d1d", dot(15.8, 6.4, 1.6)) + flat("#e8a800", fill("M7 15h9v4H7z")) + flat("#ffd21f", duck.body) + flat("#ff7a1a", duck.beak) },
		bunny: { name: "Easter bunny", fill: stripes(110, 9, "#ffb3d1", "#fff0b0", "#b6e8c9", "#bcd8ff"), tall: 9, wide: 30, art: flat("#ff9cbd", oval(8.4, 7.2, 1.8, 5, -8) + oval(15.6, 7.2, 1.8, 5, 8) + dot(12, 17.6, 1.8)) + flat("#2b2230", dot(9.5, 14.8, 1.6) + dot(14.5, 14.8, 1.6)) + flat("#ffffff", bunny.body) },
		pride: { name: "Rainbow heart", fill: layers6, tall: 12, wide: 28, art: flat("#ffffff", heart + line(HEART, 3)) + cut(RAINBOW_COLORS.map((color, n) => flat(color, `<path d="M0 ${2 + n * 3.3}h24v3.500H0z"/>`)).join(""), cut(fill("M-6-6h36v36H-6z"), heart)) },
		stars: { name: "Stars and stripes", fill: stripes(180, 2, "#d2233c", "#ffffff"), tall: 10, wide: 28, art: flat("#2b50a8", dot(12, 12, 11)) + flat("#ffffff", move(12, 11.8, 0.72, star)) },
		skull: { name: "Sugar skull", fill: "linear-gradient(90deg, #7c1fa0, #e8327c 45%, #ff9d1c)", shine: "255, 140, 40", wide: 28, art: flat("#e8327c", dot(7.9, 11.4, 3.2)) + flat("#14b8a6", dot(16.1, 11.4, 3.2)) + flat("#ff9d1c", box(8.8, 4, 6.4, 3, 1)) + flat("#2b2230", box(9, 14, 6, 7.5, 0.5) + dot(7.9, 11.4, 1.3) + dot(16.1, 11.4, 1.3)) + flat("#ffffff", skull) },
		diya: { name: "Oil lamp", fill: "linear-gradient(90deg, #6b1a5e, #d9471f 55%, #ffce4d)", shine: "255, 180, 50", wide: 30, flame: true, art: flat("#ffb52e", flame) + flat("#ffce4d", box(5, 14, 14, 5, 1)) + flat("#c4512a", bowl) },
		turkey: { name: "Turkey", fill: "linear-gradient(90deg, #6b3410, #d9731c 60%, #f2b632)", wide: 32, art: cut(FAN.map((turn, n) => flat(["#e0462a", "#f5a623", "#ffd05c", "#f5a623", "#e0462a"][n], feather(turn))).join(""), behindBird) + flat("#ffb01f", dot(12, 13, 1.6)) + flat("#24140a", dot(10.8, 11, 1) + dot(13.2, 11, 1)) + flat("#8f5228", bird) },
		candle: { name: "Candle", fill: "linear-gradient(90deg, #17327a, #3f86f5 70%, #dbeaff)", shine: "120, 180, 255", wide: 28, flame: true, art: flat("#ffb01f", move(12, 9.5, 0.8, flame)) + flat("#ffffff", box(8.8, 10.4, 6.4, 9, 1)) + flat("#3f86f5", cut(box(8.8, 10.4, 6.4, 9, 1), line("M7 15.500l10-4M7 20.500l10-4", 1.7))) + flat("#f3bd45", box(5, 19.6, 14, 2.8, 1.4)) },
		moon: { name: "Moon and star", fill: "linear-gradient(90deg, #0b5b4b, #16a37f 65%, #ffe08a)", shine: "255, 220, 120", wide: 28, art: flat("#ffe08a", crescent) },
		tulip: { name: "Tulip", fill: "linear-gradient(90deg, #5a2a9a, #b57bff 65%, #ffc2e2)", wide: 28, art: flat("#3f9d52", tulip.stem) + flat("#b56bf0", tulip.head) + flat("#d6a5ff", fill("M12 4.800c2 2.600 2.700 5.200 0 9.500-2.700-4.300-2-6.900 0-9.500z")) },
		globe: { name: "Globe", fill: "linear-gradient(90deg, #14532d, #2fae5a 60%, #4db8f0)", wide: 28, spin: true, art: flat("#2f8fe0", dot(12, 12, 10.800)) + flat("#4cc764", land) },
		letter: { name: "Love letter", fill: "linear-gradient(90deg, #b8436f, #ff8fb0 60%, #ffe0ea)", wide: 30, art: flat("#e3163f", move(12, 13.400, 0.5, heart)) + flat("#fff4ee", letter) },
		tie: { name: "Necktie", fill: stripes(115, 7, "#1d3f8a", "#2f62c9"), tall: 9, wide: 28, art: flat("#ffffff", fill("M10.100 8.700h3.800l3 9.600L12 22.600l-4.900-4.300z")) + flat("#4f8df5", tie) },
		dove: { name: "Dove", fill: "linear-gradient(90deg, #7a4a1c, #e8b75a 60%, #fff1cf)", wide: 30, art: flat("#4a5a78", dot(15.900, 7, 1.2)) + flat("#ffffff", dove) },
		book: { name: "Open book", fill: "linear-gradient(#d9303a 33%, #f0b92b 33% 66%, #2f9d4f 66%)", tall: 9, wide: 30, art: flat("#8a4a1c", box(0.600, 6, 22.800, 16, 2)) + flat("#fff4dc", pages.join("")) + flat("#b58a5a", print) + flat("#d9303a", move(17.600, 12.600, 0.36, star)) },
		tophat: { name: "Top hat", fill: stripes(180, 2, "#d2233c", "#ffffff"), tall: 10, wide: 28, art: flat("#e0303c", line("M6.800 13.800h10.400", 2.400)) + flat("#6377ad", cut(topHat.hat, topHat.band)) },
		mask: { name: "Mask", fill: stripes(110, 9, "#7a35c0", "#1f9d4c", "#e8b52e"), tall: 9, wide: 32, art: flat("#2fbf55", mask.plume[0]) + flat("#ffcf4d", mask.plume[1]) + flat("#ff5fa2", mask.plume[2]) + flat("#a35bf0", mask.face) },
		maraca: { name: "Maraca", fill: stripes(110, 9, "#1fa35a", "#ffffff", "#e8323c"), tall: 9, wide: 30, art: flat("#a8622a", maraca.handle) + flat("#ffd23b", maraca.head) + flat("#e8323c", cut(maraca.head, maraca.marks)) },
		poppy: { name: "Poppy", fill: "linear-gradient(90deg, #3d5a35, #7d1a20 45%, #e8323c)", wide: 28, art: flat("#24161a", dot(12, 12, 4.600)) + flat("#e8323c", cut(poppy, dot(12, 12, 3.200))) + flat("#6b8f5c", dot(12, 12, 1.500)) },
		burst: { name: "Bursting star", fill: "linear-gradient(#2f5fd0 50%, #e0303c 50%)", tall: 10, wide: 30, art: flat("#ffffff", rays) + flat("#2f5fd0", dot(12, 12, 6.600)) + flat("#ffffff", move(12, 11.800, 0.48, star)) },
		hardhat: { name: "Hard hat", fill: stripes(120, 8, "#ffc21f", "#2b2b2b"), tall: 9, wide: 30, art: flat("#d99a00", box(6, 9, 12, 7, 1)) + flat("#ffc833", hardHat) },
		medal: { name: "Medal", fill: stripes(180, 2, "#d2233c", "#ffffff", "#3f62c9"), tall: 10, wide: 28, art: flat("#ffffff", box(11, 1.400, 2, 8.200, 0)) + flat("#3f74e8", medal.ribbon) + flat("#f0b92b", medal.disc) + flat("#fff0b8", move(12, 16, 0.4, star)) },
		kinara: { name: "Seven candles", fill: "linear-gradient(#d9303a 33%, #1c1c1c 33% 66%, #2f9d4f 66%)", tall: 9, wide: 32, art: SEVEN.map((x) => flat(x < 12 ? "#e8323c" : x > 12 ? "#2fae55" : "#4a4a4a", kinara.candle(x)) + flat("#ffc21f", kinara.fire(x))).join("") + flat("#a8622a", kinara.foot) },
		fanous: { name: "Fanous lantern", fill: "linear-gradient(90deg, #3a1a7a, #8a5bf0 60%, #ffd97a)", shine: "255, 200, 90", wide: 28, art: flat("#fff0b0", fanous.glass) + flat("#a35bf0", cut(fanous.glass, fanous.bars)) + flat("#ffcf4d", fanous.cap) },
		sprouts: { name: "Sprouts", fill: "linear-gradient(90deg, #1f6b34, #6fd07a 70%, #e5f7b8)", wide: 30, art: flat("#4cc764", sprouts.green) + flat("#e8323c", sprouts.ribbon) + flat("#f3e6c8", sprouts.bowl) },
		cup: { name: "Silver cup", fill: "linear-gradient(90deg, #4a1232, #a8285c 60%, #c9d6ea)", wide: 28, art: flat("#a8285c", box(6, 4, 12, 4, 1)) + flat("#d5deec", cup) },
		drop: { name: "Water drop", fill: "linear-gradient(#a5e8ff, #1f9ad8)", tall: 9, wide: 28, art: flat("#e3f8ff", box(6, 13, 6, 7, 1)) + flat("#3bb4f0", drop) },
		lotus: { name: "Lotus", fill: "linear-gradient(90deg, #2f7a5a, #ff9ec4 60%, #fff0c2)", shine: "255, 170, 210", wide: 32, art: flat("#f0699e", lotus[0]) + flat("#ff94bd", lotus[1]) + flat("#ffd0e2", lotus[2]) },
		maple: { name: "Maple leaf", fill: "linear-gradient(90deg, #d2233c 28%, #ffffff 28% 72%, #d2233c 72%)", tall: 9, wide: 28, art: flat("#ffffff", dot(12, 12, 11.400)) + flat("#e0242f", move(12, 12.200, 0.72, fill(MAPLE) + line("M12 18v4.300", 1.600))) },
		rosette: { name: "Rosette", fill: "linear-gradient(#2f55c0 33%, #ffffff 33% 66%, #e0303c 66%)", tall: 9, wide: 28, art: flat("#e0303c", fill("M16.600 15.600l2.600 7-3.900-1-2.200 1.500-1-6.500z")) + flat("#2f55c0", fill("M7.400 15.600L4.800 22.600l3.900-1 2.200 1.500 1-6.500z")) + flat("#e0303c", dot(12, 9.800, 8.400)) + flat("#ffffff", dot(12, 9.800, 5.800)) + flat("#2f55c0", dot(12, 9.800, 3.200)) },
		apple: { name: "Apple and honey", fill: "linear-gradient(#ffd45c, #e08a12)", tall: 9, wide: 28, art: flat("#ffb3b3", box(5, 8, 5, 7, 1)) + flat("#4cb050", apple.leaf) + flat("#e8323c", cut(apple.fruit, apple.shine)) },
		mooncake: { name: "Mooncake", fill: "linear-gradient(90deg, #1d2a5c, #6a4bb0 55%, #ffd97a)", shine: "255, 210, 110", wide: 28, art: flat("#a8621c", dot(12, 12, 8.600)) + flat("#eba23f", cut(mooncake.cake, mooncake.print)) },
		pretzel: { name: "Pretzel", fill: stripes(135, 7, "#3f8fe8", "#ffffff"), tall: 10, wide: 32, art: flat("#ffffff", line(PRETZEL, 5.200)) + flat("#b0622a", line(PRETZEL, 3.600)) + flat("#fff4dc", salt) },
		sticks: { name: "Dandiya sticks", fill: stripes(110, 9, "#ff3f8f", "#ffc21f", "#ff7a2a", "#2fbf8f"), tall: 9, wide: 30, art: flat("#ff3f8f", stick(-45)) + flat("#ffe08a", wraps(-45)) + flat("#2fbf8f", stick(45)) + flat("#fff4dc", wraps(45)) },
		campfire: { name: "Campfire", fill: "linear-gradient(90deg, #5c1a10, #e8541c 60%, #ffcf4d)", shine: "255, 140, 40", wide: 30, art: flat("#ff7a1f", campfire.big) + flat("#ffd95c", campfire.small) + flat("#8a4f2a", campfire.logs) },
		blossom: { name: "Blossom", fill: "linear-gradient(90deg, #4f9a4a, #a9d68a 50%, #ffb6d0)", wide: 28, art: flat("#ffd23b", dot(12, 12.4, 3)) + flat("#ff9fc2", cut(petals, dot(12, 12.4, 2.1))) },
		sun: { name: "Sun", fill: "linear-gradient(90deg, #ff4b3a, #ff8a1c)", shine: "255, 200, 50", wide: 30, spin: true, art: flat("#ffc21f", sun) },
		leaf: { name: "Autumn leaf", fill: "linear-gradient(90deg, #6b3410, #c84e18 55%, #f0a11e)", wide: 28, art: flat("#ea5b1f", maple) },
		ice: { name: "Snowflake", fill: "linear-gradient(90deg, #2d6fb0, #8fd0f7 65%, #ffffff)", shine: "170, 225, 255", wide: 28, spin: true, art: flat("#3f8ed0", dot(12, 12, 11)) + flat("#ffffff", move(12, 12, 0.78, snowflake)) },
	};

	/* ---------- Easter eggs: song bars, lights and holidays ---------- */

	const SABERS = { blue: "#2e77d0", green: "#1ed760", red: "#e0192a", purple: "#a13bff", yellow: "#fdaf21", white: "#cfe4ff" };

	// Eight drawings of the running cat side by side, made by tools/makecat.py.
	const CAT = `url("data:image/png;base64,${"iVBORw0KGgoAAAANSUhEUgAAATAAAAAYBAMAAACPXbwvAAAAMFBMVEUAAAD0oE8zJT//6c8e12DPaioSij//ip3///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAYYRHGAAAAEHRSTlMA//////////8AAAAAAAAAon2N0AAAAwxJREFUeNrtlkGP20QUx38eG7Z7gNiJ1EMPu5PJXjhAzUbcUFUBd8QBzv0K/SR8BT5BPwCgrlWOq41SVYJLdzLOBfXSSRZRpd1kzCGJPbFNKpCWC33Hn/N/7//eOH4D7+L/EQpAyLegm4hg71PR6Um4nL/ci24kxP5ZhEda6wFvQf96iHsOJELprUd7IuFy7v8svbgPv6SP96I2odKAODJ7USVsmojE0JlqFjAYeeIvVgArcT8rk7WgUrjXa5v9smLTRMTPnfosBh+bzUTVT2TA9F5WDnkH/f1cm15b+q6ETRNRea6o7SzyMzm10efZV2fw8HsODkFILWqoRVjaB+V5raGy70r4pJlLuPhK2T/u2uGVMmRZxvQk5+p428APPHgDDO6qOgJETVgiW+VXDbQ8k3VhiwlBXhTbkg/hIAaXFLCE5Uq//033SfKdew62iSqvG2GJwjJ/2VHY2vdW2DQhcMm6pDcLnQAZGRdvso6Nf1xml0+pI6FsXeij0msDlX17FZsmQrDJAoMpDv/8On8RfPvr0mCTxdr+6yQ4hN8o7B1q6OQTc6smjLZIfKSfLh6MboXHj18v6mhk79BacQeFwMbF7++9OJglz1+NK0QRLBaLVzOovG5R7/acmrBEVf7JtqO2vlsqligA+rPNeuoDxQigP1OAM53qc1hHQuq60ENxt5glzhovfQvaqbiLovJv78yHFnAA5B0LFMFpZWyNqiXmdEPooYAgITB46VuQV7GOIiCXOgGbDM/9DTI8N31CWSIXz748N/0g1ZXX40kMRfBZJVyj9Tu/bfJ4EoNN0nGjb18oX87jYp6kj6ol7oog1TqejU+9xRauDEL6KO+PEd2e593lRZiaWW9lPNSPnS6CodNar7GDYaq7ybO0RBCmWu/sc2dmPZcXhJuVHgGiG40g/9RW83HWXMPkaHrtSS0Ga679bN0Pwn5ncO4jG55Ou8GFv6vlhWMi8RaUumpcK/od+YhuZ+y9PSi1PmP1z29NUgmp6qyWqOVCpISEXaVQEoS8+Svou/iP4y8OzjpX5ZoaCgAAAABJRU5ErkJggg=="}")`;
	// What sits at the end of the part that was played.
	const ENDS = {
		candy: () => svg("24 24", flat("#ffffff", dot(12, 12, 11)) + flat("#e0242f", around(5, () => fill("M12 12C14.500 8.500 14.300 4.500 12 1a11 11 0 0 1 7.300 2.800C19 7.800 16.200 11.200 12 12z")))),
		pumpkin: () => svg("24 24", flat("#ffe25e", oval(12, 14.5, 8, 5.500)) + flat("#4d9a3a", pumpkin.stem) + flat("#f57c14", pumpkin.body)),
		sparkler: () => svg("24 24", flat("#ffe08a", around(12, (n) => line(n % 2 ? "M12 7V5" : "M12 7V1.500", 1.500))) + flat("#ffffff", dot(12, 12, 3))),
		cat: () => "<i></i>",
		torch: () => svg("40 18", flat("#7d8596", box(1, 5, 22, 8, 2)) + flat("#a7aebb", fill("M24 5.500l7-3.800v14.600l-7-3.800z") + box(32, 1, 3, 16, 1.500)) + flat("#fff0b8", box(36, 2.500, 2.400, 13, 1.200)) + flat("#e0463c", box(10, 7.800, 6, 2.400, 1.200))),
	};
	const HILT = svg("46 14", flat("#c4c9d2", box(1, 3, 39, 8, 1.500)) + flat("#7d8596", box(0, 2, 4, 10, 1.500) + box(20, 2, 4, 10, 1.200) + box(38, 1, 5, 12, 1.500)) + flat("#3a3f4a", box(6.500, 3, 2, 8, 0) + box(10.500, 3, 2, 8, 0) + box(14.500, 3, 2, 8, 0)) + flat("#e0463c", box(27, 5.600, 7, 2.800, 1.400)));
	const RAINBOW = tile(16, 14, ["#ff4040", "#ff9a2e", "#ffe83b", "#3fd45a", "#3f9dff", "#9a5bff"].map((color, i) => `<path fill="${color}" d="M0 ${i * 2}h8v2H0zM8 ${i * 2 + 1}h8v2H8z"/>`).join(""));

	const endOf = (kind) => ENDS[kind]?.() ?? (BARS[kind] ? svg("24 24", BARS[kind].art) : "");

	// A bar of our own on top of Spotify's. Spotify's stays below it and still does the clicking and dragging.
	let songBar = null;
	function removeBar() {
		songBar?.watch.disconnect();
		songBar?.node.remove();
		songBar = null;
	}
	cleanup.push(removeBar);

	function placeBar() {
		const home = live.bar === "off" ? null : document.querySelector('[data-testid="playback-progressbar"]');
		const track = home?.querySelector('[data-testid="progress-bar"], .progress-bar');
		if (!track) return removeBar();
		if (songBar?.kind !== live.bar || songBar.track !== track || songBar.node.parentNode !== home) {
			removeBar();
			const end = el("div", "ws-bar-end", { innerHTML: endOf(live.bar) });
			const node = el("div", "ws-bar", {}, el("div", "ws-bar-rest"), el("div", "ws-bar-done"), end);
			node.dataset.bar = live.bar;
			const look = BARS[live.bar];
			if (look) {
				node.style.setProperty("--ws-fill", look.fill);
				node.style.setProperty("--ws-wide", `${look.wide}px`);
				if (look.tall) node.style.setProperty("--ws-tall", `${look.tall}px`);
				if (look.shine) end.style.filter = `drop-shadow(0 0 5px rgba(${look.shine}, .85))`;
				end.classList.toggle("ws-turning", !!look.spin);
			}
			if (live.bar === "cat") {
				node.style.setProperty("--ws-rainbow", RAINBOW);
				node.style.setProperty("--ws-cat", CAT);
			}
			if (live.bar === "saber") {
				const next = () => {
					const all = Object.keys(SABERS);
					saveSettings({ saber: all[(all.indexOf(settings.saber) + 1) % all.length] });
				};
				const hilt = el("button", "ws-hilt", { type: "button", title: "Another color", "aria-label": "Another lightsaber color", innerHTML: HILT, on: { click: next } });
				// Below it is Spotify's bar, where a click would jump to another place in the song.
				for (const type of ["pointerdown", "mousedown", "touchstart", "click", "keydown"]) hilt.addEventListener(type, (event) => event.stopPropagation());
				node.append(hilt);
			}
			const watch = new MutationObserver(moveBar);
			watch.observe(track, { attributes: true, attributeFilter: ["style"] });
			songBar = { kind: live.bar, node, track, watch, at: -1 };
			home.append(node);
		}
		songBar.node.style.setProperty("--ws-blade", SABERS[live.saber]);
		moveBar();
	}

	function moveBar() {
		if (!songBar) return;
		const told = parseFloat(songBar.track.style.getPropertyValue("--progress-bar-transform"));
		const at = clamp(Number.isFinite(told) ? told : (attempt("place in the song", () => Spicetify.Player.getProgressPercent()) || 0) * 100, 0, 100);
		if (at === songBar.at) return;
		// Small steps glide on. A jump to another place is quick.
		songBar.node.classList.toggle("ws-jump", Math.abs(at - songBar.at) > 2);
		songBar.at = at;
		songBar.node.style.setProperty("--ws-at", `${at}%`);
	}

	/* a string of lights along the top */

	const BULBS = {
		colorful: ["#ff3b3b", "#ffd23b", "#3bd16f", "#3b9bff"], warm: ["#ffd98a", "#ffc24d", "#ffe7b0", "#ffcf6b"], spooky: ["#ff8a1f", "#a54bff", "#ff8a1f", "#6adf3f"],
		lanterns: ["#d81f26", "#e8352b", "#d81f26", "#f0a92b"], hearts: ["#ff3b6b", "#ff9dbd", "#e3163f", "#ffd0de"], green: ["#2fae4a", "#ffd23b", "#7be08a", "#ffffff"],
		pastel: ["#ffb3d1", "#fff0a0", "#a9e6c0", "#b5d3ff"], flag: ["#e8323c", "#ffffff", "#3f74e8", "#ffffff"], banner: ["#e8327c", "#ff9d1c", "#1fa6a0", "#8a3cc8"],
		gold: ["#ffcf4d", "#ff9d1c", "#ffe9a0", "#ffb52e"], blue: ["#3f86f5", "#e8f1ff", "#79b0ff", "#ffffff"], icy: ["#bfe6ff", "#ffffff", "#8fd0f7", "#e3f5ff"],
		rainbow: ["#e8323c", "#ffb01f", "#2fbf55", "#4a7df0"], mardi: ["#9b4be0", "#2fbf55", "#ffcf4d", "#c48bff"], heritage: ["#e8323c", "#ffcf4d", "#2fae55", "#ffcf4d"], redwhite: ["#e8323c", "#ffffff", "#ff5a62", "#ffffff"],
	};
	const strings = el("div", "ws-lights", { "aria-hidden": "true" }, el("i"), el("i"), el("i"));
	cleanup.push(() => strings.remove());
	const HANGING = {
		lanterns: (color) => `<ellipse cy="5" rx="7.500" ry="5.500" fill="${color}"/><path d="M0 0v10M-3.300.5q-2.500 4.500 0 9M3.300.5q2.500 4.500 0 9" fill="none" stroke="#000" stroke-opacity=".22"/><path d="M-3-2.500h6v2.200h-6zM-3 10.300h6v2.200h-6z" fill="#f3bd45"/>`,
		hearts: (color) => `<path d="M0-4v4" stroke="#7a5560"/><path transform="translate(-7.200 -2.300) scale(.6)" d="${HEART}" fill="${color}"/>`,
		// Paper flags with a pattern cut out of them.
		banner: (color) => `<path fill-rule="evenodd" d="M-12-5h24V9l-3 3.500L6 9 3 12.500 0 9l-3 3.500L-6 9l-3 3.500L-12 9zM0-3.200a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 1 0 0-7.600zM-8-1a1.500 1.500 0 1 0 0 3 1.500 1.500 0 1 0 0-3zM8-1a1.500 1.500 0 1 0 0 3 1.500 1.500 0 1 0 0-3zM-8 4.500a1 1 0 1 0 0 2 1 1 0 1 0 0-2zM8 4.500a1 1 0 1 0 0 2 1 1 0 1 0 0-2z" fill="${color}"/>`,
	};
	const bulbs = (kind) => (color, n) => {
		const [x, y] = [15 + n * 30, n % 3 ? 10 : 6];
		if (HANGING[kind]) return `<g transform="translate(${x} ${y})">${HANGING[kind](color)}</g>`;
		return `<path d="M${x - 2} ${y - 3}h4v4h-4z" fill="#3a4038"/><ellipse cx="${x}" cy="${y + 6}" rx="3.500" ry="5.500" fill="${color}"/>`;
	};
	function placeLights() {
		const colors = BULBS[live.lights];
		if (!colors) return strings.remove();
		if (strings.dataset.lights !== live.lights) {
			strings.dataset.lights = live.lights;
			const bulb = bulbs(live.lights);
			const [wire, odd, even] = strings.children;
			wire.style.backgroundImage = tile(120, 26, `<path d="M0 2Q60 18 120 2" fill="none" stroke="#2c332b" stroke-width="1.500"/><g opacity=".45">${colors.map(bulb).join("")}</g>`);
			odd.style.backgroundImage = tile(120, 26, colors.map((color, n) => (n % 2 ? "" : bulb(color, n))).join(""));
			even.style.backgroundImage = tile(120, 26, colors.map((color, n) => (n % 2 ? bulb(color, n) : "")).join(""));
		}
		if (strings.parentNode !== document.body) document.body.append(strings);
	}

	/* the volume bar turns into a rainbow at 100% */

	let volumeSeen = null;
	const volumeWatch = new MutationObserver(checkVolume);
	function checkVolume() {
		root.classList.toggle("ws-loud", live.loud && (attempt("volume", () => Spicetify.Player.getVolume()) ?? 0) > 0.995);
	}
	function watchVolume() {
		const node = live.loud ? document.querySelector('[data-testid="volume-bar"]') : null;
		if (node !== volumeSeen) {
			volumeWatch.disconnect();
			volumeSeen = node;
			if (node) volumeWatch.observe(node, { subtree: true, attributes: true, attributeFilter: ["style"] });
		}
		checkVolume();
	}
	cleanup.push(() => {
		volumeWatch.disconnect();
		root.classList.remove("ws-loud");
	});

	// Spotify draws its bars again now and then, so this also runs every two seconds.
	function paintFun() {
		for (const [what, action] of [["song bar", placeBar], ["lights", placeLights], ["volume bar", watchVolume]]) attempt(what, action);
	}

	// Spotify's old secret code for the lightsaber: typing it in the search box.
	listen(document, "input", (event) => {
		if (event.target?.value !== "THX1138" || settings.bar === "saber") return;
		saveSettings({ bar: "saber" });
		const covered = HOLIDAYS[active.holiday]?.values.bar ?? "saber";
		say(covered === "saber" ? "Lightsaber on. Click its handle for another color" : `Lightsaber on. You'll see it after ${HOLIDAYS[active.holiday].name}`);
	});

	/* ---------- adding pictures ---------- */

	let working = "";
	let canSkip = false;
	function report(text, skippable = false) {
		working = text;
		canSkip = skippable;
		panel?.renderWork();
	}

	function explain(error, what, otherwise) {
		if (!(error instanceof Problem)) console.warn(`[Wallpaper Studio] ${what}:`, error);
		say(error instanceof Problem ? error.message : otherwise, true);
	}

	// One job at a time. One that fails never holds up the next.
	let queue = Promise.resolve();
	function inLine(job) {
		queue = queue.then(job).catch((error) => {
			if (!destroyed) explain(error, "a picture job", "Something went wrong. Try it again");
			closeUpscalers();
			report("");
			return false;
		});
		return queue;
	}

	function addFiles(files) {
		const list = [...files];
		return inLine(() => addNow(list));
	}

	async function addNow(list) {
		let last = null;
		const added = [];
		const into = settings.set;
		for (const [i, file] of list.entries()) {
			if (destroyed) return;
			const place = list.length > 1 ? `${i + 1} of ${list.length}: ` : "";
			report(`${place}Getting it ready`);
			skipping = false;
			try {
				const picture = await prepare(file, (text, skippable) => report(place + text, skippable));
				if (destroyed) return;
				await keepPicture(picture);
				last = picture;
				added.push(picture.id);
			} catch (error) {
				if (!destroyed) explain(error, "adding a picture", "This picture couldn't be added");
			}
		}
		closeUpscalers();
		report("");
		// With a set open, new pictures go in there.
		if (last) saveSettings({ current: last.id, source: "pictures", sets: settings.sets.map((set) => (set.id === into ? { ...set, pictures: [...set.pictures, ...added] } : set)) });
		return added.length > 0;
	}

	// Small pictures keep their original, so a new choice for sharpening also works on one that is already here.
	function sharpenAgain(id) {
		return inLine(async () => {
			const before = pictures.get(id);
			const choice = settings.sharpen;
			if (destroyed || !before?.original || before.sharper === (SHARPENERS[choice][0] ?? false)) return;
			report("Getting it ready");
			skipping = false;
			try {
				const made = await prepare(before.original, report, choice);
				// It may have been moved or removed in the meantime.
				const now = pictures.get(id);
				if (destroyed || !now || skipping) return;
				if (choice !== "off" && !made.sharper) say("Sharpening this picture takes too long on this PC");
				else if (made.sharper !== before.sharper) {
					const { name, x, y, zoom, added } = now;
					await keepPicture({ ...made, id, name, x, y, zoom, added });
					showAgain(id);
				}
			} catch (error) {
				if (!destroyed) explain(error, "sharpening again", "This picture couldn't be sharpened");
			} finally {
				closeUpscalers();
				report("");
			}
		});
	}

	function pickFiles(accept, multiple, action) {
		const input = el("input", "", { type: "file", accept, multiple, hidden: true });
		input.addEventListener("cancel", () => input.remove());
		input.addEventListener("change", () => {
			input.remove();
			action([...input.files]);
		});
		document.body.append(input);
		input.click();
	}

	// Stops a download that turns out to be too big, also when the site doesn't say so up front.
	async function readUpTo(answer, most) {
		const parts = [];
		let size = 0;
		const reader = answer.body.getReader();
		for (let step = await reader.read(); !step.done; step = await reader.read()) {
			size += step.value.length;
			if (size > most) {
				reader.cancel().catch(() => {});
				throw new Problem("That file is too big. The most is 500 MB");
			}
			parts.push(step.value);
		}
		return new Blob(parts, { type: answer.headers.get("Content-Type")?.split(";")[0] ?? "" });
	}

	function addLink(text) {
		let url = null;
		try {
			url = new URL(text.trim());
		} catch {
			// Said below.
		}
		if (!/^https?:$/.test(url?.protocol)) {
			say("That isn't a link to a picture", true);
			return Promise.resolve(false);
		}
		return inLine(() => addFrom(url));
	}

	async function addFrom(url) {
		if (destroyed) return false;
		report("Downloading");
		try {
			const answer = await fetch(url, { signal: AbortSignal.timeout(60000), credentials: "omit", referrerPolicy: "no-referrer" });
			if (!answer.ok) throw new Problem("There is no picture at that link");
			const blob = await readUpTo(answer, MOST_BYTES);
			const name = attempt("name", () => decodeURIComponent(url.pathname.split("/").pop())) || "Picture";
			const file = new File([blob], name, { type: /^(image|video)\//.test(blob.type) ? blob.type : "" });
			if (!typeOf(file)) throw new Problem("That link is a page, not a picture");
			return !!(await addNow([file]));
		} catch (error) {
			explain(error, "a link", "That site doesn't allow it. Save the picture and add the file");
			return false;
		} finally {
			report("");
		}
	}

	/* ---------- a look as one file ---------- */

	const MAGIC = "WSLOOK01";
	const KEPT_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif", "image/avif", "image/jxl", "video/webm"];

	function packLook(all) {
		// A holiday's wallpaper covers what is yours, so that is looked up instead.
		const [kind, id] = splitShow((holidayWall() ? underHoliday() : shown?.key) ?? "");
		const source = all ? settings.source : ({ cover: "cover", colors: "colors", wall: "ready" }[kind] ?? "pictures");
		const wall = all ? settings.wall : source === "ready" ? id : undefined;
		// With the album showing, your own picture isn't part of the look, so it stays out of a file you may share.
		const one = all || source === "pictures" ? (pictures.get(kind === "picture" ? id : kind === "set" ? setPicture(id) : shown?.key) ?? chosenPicture()) : null;
		const list = all ? [...pictures.values()] : one ? [one] : [];
		const about = list.map(({ id, name, x, y, zoom, sharper, blob, type }) => ({ id, name, x, y, zoom, sharper, size: blob.size, type: type === "video" ? "video/webm" : blob.type || "image/gif" }));
		// A look is what you see now, also when a rule decides it, but without the holiday. A backup is what you set yourself.
		const look = Object.fromEntries(LOOK.map((key) => [key, (all ? settings : styled)[key]]));
		const more = Object.fromEntries((all ? ["css", "sets", "looks", "rules"] : settings.cssOn ? ["css"] : []).map((key) => [key, settings[key]]));
		const text = new TextEncoder().encode(JSON.stringify({ look, source, wall, more, first: Math.max(0, list.indexOf(one)), pictures: about }));
		const length = new DataView(new ArrayBuffer(4));
		length.setUint32(0, text.length);
		return new Blob([MAGIC, length, text, ...list.map((picture) => picture.blob)], { type: "application/octet-stream" });
	}

	// Every picture and set gets a new name when it comes in, so what points at them has to follow.
	function renamed({ css = "", sets = [], looks = [], rules = [] }, ids) {
		const setIds = new Map(sets.map((set) => [set.id, crypto.randomUUID()]));
		return {
			css,
			looks,
			sets: sets.map((set) => ({ ...set, id: setIds.get(set.id), pictures: set.pictures.map((id) => ids.get(id)).filter(Boolean) })),
			rules: rules.map((rule) => {
				const [kind, id] = splitShow(rule.show);
				const now = { picture: ids, set: setIds }[kind];
				return { ...rule, id: crypto.randomUUID(), show: now ? (now.has(id) ? `${kind}:${now.get(id)}` : "") : rule.show };
			}).filter((rule) => rule.show || rule.look),
		};
	}

	// Adds what is in a file to what is already here. Nothing of your own is replaced.
	function joined({ css, sets, looks, rules }) {
		const mine = [...settings.looks];
		// A look whose name is taken gets a number, and the rules that use it follow.
		const names = new Map();
		for (const look of looks) {
			const alike = mine.find((one) => one.name === look.name && JSON.stringify(one.values) === JSON.stringify(look.values));
			let name = look.name;
			for (let n = 2; !alike && (Object.hasOwn(PRESETS, name) || mine.some((one) => one.name === name)); n++) name = `${look.name.slice(0, 23 - String(n).length)} ${n}`;
			if (!alike) mine.push({ ...look, name });
			if (!names.has(look.name)) names.set(look.name, name);
		}
		const lookOf = (name) => names.get(name) ?? (Object.hasOwn(PRESETS, name) ? name : "");
		const same = (one) => settings.rules.some((rule) => rule.kind === one.kind && rule.value === one.value);
		return {
			sets: [...settings.sets, ...sets],
			looks: mine,
			rules: [...settings.rules, ...rules.filter((rule) => !same(rule)).map((rule) => ({ ...rule, look: lookOf(rule.look) })).filter((rule) => rule.show || rule.look)],
			// Someone else's CSS can change anything, so it waits until you switch it on.
			...(css && !settings.css ? { css, cssOn: false } : {}),
		};
	}

	async function unpackLook(file) {
		const wrong = () => new Problem("That isn't a Wallpaper Studio look");
		if (file.size < 12 || (await file.slice(0, 8).text()) !== MAGIC) throw wrong();
		const length = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0);
		let content = null;
		try {
			content = JSON.parse(await file.slice(12, 12 + length).text());
		} catch {
			throw wrong();
		}
		if (!Array.isArray(content?.pictures)) throw wrong();
		let at = 12 + length;
		const added = [];
		const ids = new Map();
		for (const one of content.pictures) {
			if (!Number.isInteger(one?.size) || one.size <= 0 || at + one.size > file.size || !KEPT_TYPES.includes(one.type)) throw wrong();
			const blob = new Blob([await file.slice(at, at + one.size).arrayBuffer()], { type: one.type });
			at += one.size;
			const number = (value, low, high, otherwise) => (Number.isFinite(value) ? clamp(value, low, high) : otherwise);
			const details = {
				name: typeof one.name === "string" ? one.name.slice(0, 80) : "Picture",
				sharper: Object.hasOwn(MODELS, one.sharper) ? one.sharper : false,
				x: number(one.x, 0, 100, 50),
				y: number(one.y, 0, 100, 50),
				zoom: number(one.zoom, 1, 3, 1),
				// Keeps the order they were saved in.
				added: Date.now() + added.length,
				blob,
			};
			// Opening each one proves it is a picture, and gives its real size and colors.
			if (one.type.startsWith("video/")) {
				const { video, close } = await openVideo(blob);
				try {
					const { videoWidth: width, videoHeight: height } = video;
					added.push(await finishPicture(canvasOf(video, width, height), { ...details, type: "video", width, height }));
				} finally {
					close();
				}
			} else {
				await checkSize(blob);
				const still = await openStill(blob, one.type);
				try {
					const { width, height } = still;
					const fitted = fittedSize(width, height);
					if (one.type === "image/webp" && width <= fitted.width * 1.5 && height <= fitted.height * 1.5) {
						added.push(await finishPicture(still, { ...details, type: "image", width, height }));
					} else {
						// Not saved by this theme, or made for a much larger screen: goes through the same door as a new picture.
						const { blob: own, type, ...rest } = await prepare(new File([blob], "Picture", { type: one.type }), undefined, "off");
						added.push({ ...rest, ...details, blob: own, type });
					}
				} finally {
					still.close?.();
				}
			}
			if (typeof one.id === "string") ids.set(one.id, added.at(-1).id);
		}
		return { look: cleanSettings(content.look, LOOK), source: cleanSettings(content, ["source", "wall"]), more: renamed(cleanSettings(content.more, ["css", "sets", "looks", "rules"]), ids), pictures: added, first: (Number.isInteger(content.first) && added[content.first]) || added[0] };
	}

	function saveLook(all) {
		attempt("saving a look", () => {
			const url = URL.createObjectURL(packLook(all));
			const link = el("a", "", { href: url, download: all ? "wallpaper-studio-backup.wslook" : "my-look.wslook", hidden: true });
			document.body.append(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 60000);
		});
	}

	function loadLook(file) {
		if (!file) return queue;
		return inLine(async () => {
			report("Opening the look");
			try {
				const { look, source, more, pictures: added, first } = await unpackLook(file);
				if (!destroyed) await keepPictures(added);
				if (!destroyed) {
					const mine = joined(more);
					saveSettings({ ...look, ...mine, ...(first ? { current: first.id, source: "pictures", set: "" } : {}), ...source });
					if (mine.css) say("This look has its own CSS. Switch it on under Colors");
				}
			} catch (error) {
				explain(error, "opening a look", "The look couldn't be opened");
			}
			report("");
		});
	}

	/* ---------- the settings panel ---------- */

	const ICON = `<svg role="img" height="16" width="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2.75 2h10.5C14.22 2 15 2.78 15 3.75v8.5c0 .97-.78 1.75-1.75 1.75H2.75C1.78 14 1 13.22 1 12.25v-8.5C1 2.78 1.78 2 2.75 2zm0 1.5a.25.25 0 0 0-.25.25v6.19l2.72-2.72a.75.75 0 0 1 1.06 0l2.22 2.22 1.22-1.22a.75.75 0 0 1 1.06 0l2.72 2.72V3.75a.25.25 0 0 0-.25-.25H2.75zm10.5 9a.25.25 0 0 0 .25-.25v-.19L10.25 9.81l-1.22 1.22a.75.75 0 0 1-1.06 0L5.75 8.81 2.5 12.06v.19c0 .14.11.25.25.25h10.5zM11 7a1.25 1.25 0 1 0 0-2.5A1.25 1.25 0 0 0 11 7z"/></svg>`;
	const FONTS = ["Bahnschrift", "Calibri", "Cambria", "Candara", "Comic Sans MS", "Consolas", "Georgia", "Segoe UI", "Trebuchet MS", "Verdana"];
	const GENRES = [
		"pop", "rock", "metal", "hip hop", "rap", "r&b", "electronic", "house", "techno", "drum and bass", "dubstep", "lo-fi", "ambient", "jazz", "blues", "soul", "funk",
		"classical", "soundtrack", "country", "folk", "indie", "punk", "reggae", "latin", "k-pop", "j-pop", "anime",
	];
	const percent = (value) => `${Math.round(value * 100)}%`;
	const pixels = (value) => `${value} px`;
	let panel = null;
	let lastTab = "Picture";
	// What it all was before the first preset, until something else is changed. Also there after closing the panel.
	let beforeScene = null;

	function openPanel(startTab = lastTab) {
		if (panel) return;
		const updates = [];
		const update = (action) => updates.push(action);

		/* the pieces everything below is made of */

		const push = (text, hint, action, className = "") => el("button", `ws-button ${className}`, { type: "button", title: hint, on: { click: action } }, text);
		const cross = (hint, action) => el("button", "ws-remove", { type: "button", title: hint, "aria-label": hint, on: { click: action } }, "×");
		const row = (label, hint, control) => el("div", "ws-row", { title: hint }, el("span", "", {}, label), control);
		const group = (title, ...children) => el("section", "", {}, el("h3", "", {}, title), ...children);

		// `also` gives settings that change together with this one.
		function toggle(label, hint, key, also = () => ({})) {
			const node = el("button", "ws-switch", { type: "button", role: "switch", "aria-label": label, on: { click: () => saveSettings({ ...also(!settings[key]), [key]: !settings[key] }) } });
			update(() => node.setAttribute("aria-checked", settings[key]));
			return row(label, hint, node);
		}

		function slider(label, hint, [low, high], step, written, get, set) {
			const number = el("output");
			const input = el("input", "", { type: "range", min: low, max: high, step, "aria-label": label, on: { input: () => set(Number(input.value)) } });
			update(() => {
				const value = get();
				if (Number(input.value) !== value) input.value = value;
				input.style.setProperty("--ws-fill", `${((value - low) / (high - low)) * 100}%`);
				number.textContent = written(value);
				input.setAttribute("aria-valuetext", number.textContent);
			});
			return el("label", "ws-slider", { title: hint }, el("span", "", {}, label), number, input);
		}
		const setting = (label, hint, key, step, written) =>
			slider(label, hint, RANGES[key], step, written, () => settings[key], (value) => saveSettings({ [key]: value }));

		// One stop for the Tab key per group, and the arrows pick inside it, like any other radio buttons.
		function radios(group) {
			const all = () => [...group.querySelectorAll('[role="radio"]')];
			group.addEventListener("keydown", (event) => {
				const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
				const list = all();
				const at = list.indexOf(event.target);
				if (!step || at < 0) return;
				event.preventDefault();
				const next = list[(at + step + list.length) % list.length];
				next.click();
				next.focus();
			});
			update(() => {
				const list = all();
				const on = list.find((node) => node.getAttribute("aria-checked") === "true") ?? list[0];
				for (const node of list) node.tabIndex = node === on ? 0 : -1;
			});
			return group;
		}

		function choice(label, hint, key, options, after = () => {}) {
			const nodes = Object.entries(options).map(([value, text]) => {
				const node = el("button", "", { type: "button", role: "radio", on: { click: () => {
					saveSettings({ [key]: value });
					after();
				} } }, text);
				update(() => node.setAttribute("aria-checked", settings[key] === value));
				return node;
			});
			return row(label, hint, radios(el("div", "ws-choices", { role: "radiogroup", "aria-label": label }, ...nodes)));
		}

		// Builds what is in a box again, only when what it shows has changed. The keyboard stays where it was.
		function drawn(box, what, build) {
			let before = "";
			update(() => {
				const now = JSON.stringify(what());
				if (now === before) return;
				before = now;
				const buttons = () => [...box.querySelectorAll("button:not(:disabled)")];
				const held = buttons().indexOf(document.activeElement);
				box.replaceChildren(...build());
				if (held >= 0) (buttons()[Math.min(held, buttons().length - 1)] ?? panel.node).focus({ focusVisible: false });
			});
		}

		// For more choices than fit next to each other. An option is [value, name, group].
		function dropdown(label, hint, get, set, options) {
			const node = el("select", "ws-text", { "aria-label": label, on: { change: () => set(node.value) } });
			drawn(node, options, () => {
				const groups = new Map();
				return options().flatMap(([value, name, group]) => {
					const option = el("option", "", { value }, name);
					if (!group) return [option];
					if (groups.has(group)) return void groups.get(group).append(option) ?? [];
					groups.set(group, el("optgroup", "", { label: group }, option));
					return [groups.get(group)];
				});
			});
			update(() => (node.value = get()));
			return row(label, hint, node);
		}

		const thumbs = new Map();
		const thumb = (picture) => {
			if (!thumbs.has(picture.id)) thumbs.set(picture.id, URL.createObjectURL(picture.thumb));
			return thumbs.get(picture.id);
		};

		/* Picture */

		const placeTimers = new Map();
		function place(change) {
			const picture = chosenPicture();
			if (!picture) return;
			Object.assign(picture, change);
			placePicture();
			panel.render();
			clearTimeout(placeTimers.get(picture.id));
			placeTimers.set(picture.id, setTimeout(() => {
				// It may have been sharpened again or removed in the meantime.
				const now = pictures.get(picture.id);
				if (!now) return;
				Object.assign(now, { x: picture.x, y: picture.y, zoom: picture.zoom });
				placePicture();
				keepPicture(now).catch((error) => console.warn("[Wallpaper Studio] focus:", error));
			}, 300));
		}

		const focusImage = el("img", "", { alt: "", draggable: false });
		const dot = el("i");
		const focusHint = "Click the part that should always stay in view.";
		const focus = el("div", "ws-focus", { tabIndex: 0, role: "application", "aria-label": focusHint, title: focusHint }, focusImage, dot);
		const aim = (event) => {
			const box = focusImage.getBoundingClientRect();
			place({
				x: Math.round(clamp(((event.clientX - box.left) / box.width) * 100, 0, 100)),
				y: Math.round(clamp(((event.clientY - box.top) / box.height) * 100, 0, 100)),
			});
		};
		focus.addEventListener("pointerdown", (event) => {
			if (event.button) return;
			focus.setPointerCapture(event.pointerId);
			aim(event);
		});
		focus.addEventListener("pointermove", (event) => focus.hasPointerCapture(event.pointerId) && aim(event));
		focus.addEventListener("keydown", (event) => {
			const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
			const picture = chosenPicture();
			if (!step || !picture) return;
			event.preventDefault();
			place({ x: clamp(picture.x + step[0], 0, 100), y: clamp(picture.y + step[1], 0, 100) });
		});

		const facts = el("p", "ws-facts");
		const instead = el("p", "ws-note", { role: "note" });
		const zoom = slider("Zoom", "Makes the picture larger.", [1, 3], 0.01, percent, () => chosenPicture()?.zoom ?? 1, (value) => place({ zoom: value }));
		const library = el("div", "ws-library", { role: "radiogroup", "aria-label": "Your pictures" });
		const empty = el("p");
		const link = el("input", "ws-text", { type: "text", placeholder: "Paste a link to a picture", "aria-label": "Link to a picture" });
		const linkRow = el("form", "ws-link", { hidden: true }, link, el("button", "ws-button", { type: "submit" }, "Add"));
		linkRow.addEventListener("submit", async (event) => {
			event.preventDefault();
			if (!(await addLink(link.value))) return;
			link.value = "";
			linkRow.hidden = true;
		});

		const addButton = push("Add pictures", "Pictures, GIFs and WebM videos. You can also drop them here.", () => pickFiles("image/*,video/*,.jxl,.avif", true, addFiles), "ws-main");

		/* sets of pictures */

		let choosing = false;
		const useSet = (id, change = {}) => {
			choosing = false;
			const inside = (change.sets ? change.sets.find((set) => set.id === id) : setOf(id))?.pictures ?? [];
			saveSettings({ ...change, set: id, source: "pictures", current: !inside.length || inside.includes(settings.current) ? settings.current : inside[0] });
		};
		const changeSet = (change) => saveSettings({ sets: settings.sets.map((set) => (set.id === settings.set ? { ...set, ...change } : set)) });
		const setChips = el("div", "ws-chips", { role: "radiogroup", "aria-label": "Sets of pictures" });
		drawn(setChips, () => settings.sets.map(({ id, name }) => [id, name]), () => [["", "All"], ...settings.sets.map(({ id, name }) => [id, name])].map(([id, name]) =>
			el("button", "ws-chip", { type: "button", role: "radio", title: id ? `Shows the set ${name}.` : "Shows all your pictures.", "data-id": id, on: { click: () => useSet(id) } }, name)));
		update(() => {
			for (const chip of setChips.children) chip.setAttribute("aria-checked", chip.dataset.id === (setOf(settings.set) ? settings.set : ""));
		});
		radios(setChips);
		const newSet = push("New set", "A group of pictures, for example for one genre.", () => {
			let number = settings.sets.length + 1;
			while (settings.sets.some((set) => set.name === `Set ${number}`)) number++;
			const id = crypto.randomUUID();
			useSet(id, { sets: [...settings.sets, { id, name: `Set ${number}`, pictures: [] }] });
			choosing = pictures.size > 0;
			panel.render();
			setName.focus();
			setName.select();
		}, "ws-small");
		const setName = el("input", "ws-text", { type: "text", maxLength: 40, "aria-label": "Name of the set", title: "The name of this set.", on: { input: () => words(setName.value) && changeSet({ name: words(setName.value, 40) }) } });
		const chooseButton = push("Choose pictures", "Click pictures to put them in this set or take them out.", () => {
			choosing = !choosing;
			panel.render();
		});
		const setRow = el("div", "ws-link", {}, setName, chooseButton, cross("Remove this set. Its pictures stay.", () => {
			const id = settings.set;
			useSet("", { sets: settings.sets.filter((set) => set.id !== id), rules: rulesWithout(`set:${id}`) });
		}));

		let libraryNow = "";
		update(() => {
			const picture = chosenPicture();
			const set = setOf(settings.set);
			const rule = ruleNow();
			const holiday = holidayWall();
			const own = whatNow() === "" || whatNow() === `picture:${picture?.id}`;
			instead.hidden = own || !picture;
			instead.textContent = holiday ? `${HOLIDAYS[holiday].name} shows its own ${WALLS[holiday].colors ? "colors" : "wallpaper"} now. You can switch that off on the Fun page.` : rule ? `A rule shows its own picture now: ${rule.name}` : `${{ cover: "The album cover shows", colors: "The album's colors show" }[settings.source] ?? "A ready-made wallpaper shows"} now. Pick a picture to show your own.`;
			focus.hidden = zoom.hidden = facts.hidden = !picture;
			if (picture) {
				if (focusImage.src !== thumb(picture)) focusImage.src = thumb(picture);
				dot.style.left = `${picture.x}%`;
				dot.style.top = `${picture.y}%`;
				facts.textContent = `${picture.name} · ${picture.width} × ${picture.height}${picture.sharper ? " · made sharper" : ""}`;
				facts.title = picture.name;
			}
			setRow.hidden = !set;
			if (!set) choosing = false;
			if (set && document.activeElement !== setName) setName.value = set.name;
			chooseButton.textContent = choosing ? "Done" : "Choose pictures";
			chooseButton.setAttribute("aria-pressed", choosing);

			const list = [...pictures.values()].filter((one) => !set || choosing || set.pictures.includes(one.id));
			empty.hidden = list.length > 0;
			empty.textContent = set && pictures.size ? "This set is empty. Choose pictures for it, or add new ones." : "No pictures yet. Add one, or drop it anywhere on this panel.";
			const look = JSON.stringify([choosing, set?.id, list.map(({ id }) => id)]);
			if (look !== libraryNow) {
				libraryNow = look;
				const held = [...library.children].findIndex((item) => item.contains(document.activeElement));
				library.replaceChildren(...list.map((one) => {
					const flip = () => {
						const inside = setOf(settings.set)?.pictures ?? [];
						changeSet({ pictures: inside.includes(one.id) ? inside.filter((id) => id !== one.id) : [...inside, one.id] });
					};
					const image = el("img", "", { alt: "", src: thumb(one), draggable: false });
					if (choosing) return el("div", "ws-item", {}, el("button", "", { type: "button", role: "checkbox", title: one.name, "aria-label": one.name, on: { click: flip } }, image));
					return el("div", "ws-item", {},
						el("button", "", { type: "button", role: "radio", title: one.name, "aria-label": one.name, on: { click: () => saveSettings({ current: one.id, source: "pictures" }) } }, image),
						set
							? cross(`Take ${one.name} out of this set`, flip)
							: cross(`Remove ${one.name}`, () => dropPicture(one.id).catch((error) => {
								explain(error, "removing a picture", "That picture couldn't be removed");
								panel.render();
							})));
				}));
				// The removed picture had the keyboard, so the one that took its place gets it.
				if (held >= 0) (library.children[Math.min(held, library.children.length - 1)]?.firstChild ?? addButton).focus({ focusVisible: false });
			}
			list.forEach(({ id }, i) => library.children[i].firstChild.setAttribute("aria-checked", choosing ? set.pictures.includes(id) : id === picture.id));
		});
		radios(library);

		const minutes = setting("Every", "How long each picture stays.", "minutes", 1, (value) => `${value} min`);
		const shuffle = toggle("Random order", "Mixes the order.", "shuffle");
		const coverBlur = setting("Cover blur", "Covers are small, so they look best blurred.", "coverBlur", 1, pixels);
		const fade = setting("Takes", "How long the change takes.", "fade", 0.1, (value) => `${value} s`);
		update(() => {
			minutes.hidden = settings.rotate !== "time";
			shuffle.hidden = settings.rotate === "off" && !settings.rules.some((rule) => /^(set|wall):/.test(rule.show));
			coverBlur.hidden = settings.source !== "cover" && !settings.rules.some((rule) => rule.show === "cover");
			fade.hidden = settings.change === "none";
		});
		// Every ready-made wallpaper, as [value, name, group].
		const wallOptions = (start = "") => [
			...Object.entries(WALL_SETS).map(([key, { name, walls }]) => [start + key, walls.length > 1 ? `${name} (${walls.length})` : name, "Sets that change"]),
			...Object.entries(WALLS).filter(([key]) => !HOLIDAYS[key]).map(([key, { name }]) => [start + key, name, "One by one"]),
			...Object.keys(HOLIDAYS).filter((key) => WALLS[key]).map((key) => [start + key, HOLIDAYS[key].name, "Holidays and seasons"]),
		];
		const wallRow = dropdown("Wallpaper", "Downloaded once, then kept on this PC. Those with a number change by themselves, if you set that below.", () => settings.wall, (wall) => saveSettings({ wall }), () => wallOptions());
		update(() => (wallRow.hidden = settings.source !== "ready"));
		const picturePage = [
			el("div", "ws-buttons", {},
				addButton,
				push("From a link", "Adds a picture from the web.", () => {
					linkRow.hidden = !linkRow.hidden;
					if (!linkRow.hidden) link.focus();
				})),
			linkRow,
			el("section", "", {},
				choice("Show", "Your own pictures, a ready-made wallpaper, the cover of the song that plays, or only its colors.", "source", { pictures: "Yours", ready: "Ready-made", cover: "Cover", colors: "Colors" }),
				wallRow,
				coverBlur),
			instead,
			focus,
			facts,
			zoom,
			group("Your pictures", el("div", "ws-sets", {}, setChips, newSet), setRow, empty, library),
			group("Change by itself",
				choice("When", "Goes through the set or the ready-made ones you chose above, or all your pictures.", "rotate", { off: "Never", song: "Each song", time: "Timer" }),
				minutes,
				shuffle,
				choice("Effect", "How one picture turns into the next.", "change", { fade: "Fade", zoom: "Zoom", slide: "Slide", none: "None" }),
				fade),
			group("Small pictures",
				choice("Sharpen", "Redraws small pictures larger and sharper. Auto picks the best your PC can do quickly.", "sharpen",
					{ auto: "Auto", best: "Best", fast: "Fast", off: "Off" }, () => chosenPicture() && sharpenAgain(chosenPicture().id))),
		];

		/* Look */

		const isOn = (values) => Object.entries(values).every(([key, value]) => settings[key] === value);
		const presets = Object.entries(PRESETS).map(([name, values]) => {
			const node = push(name, `Sets the sliders to the ${name} look.`, () => saveSettings(values));
			update(() => node.setAttribute("aria-pressed", isOn(values)));
			return node;
		});
		const sceneNow = () => Object.keys(READY_MADE).find((name) => isOn(sceneValues(READY_MADE[name])));
		const scenes = Object.entries(READY_MADE).map(([name, ready]) => {
			const { hint } = ready;
			const node = el("button", "ws-button ws-scene", { type: "button", title: `Sets everything up at once: ${hint.toLowerCase()}.`, on: { click: () => {
				if (!sceneNow()) beforeScene = Object.fromEntries(READY_KEYS.map((key) => [key, settings[key]]));
				saveSettings(sceneValues(ready));
			} } }, el("b", "", {}, name), el("span", "", {}, hint));
			update(() => node.setAttribute("aria-pressed", sceneNow() === name));
			return node;
		});
		const scenesOf = (album) => el("div", "ws-presets", {}, ...scenes.filter((_, at) => !!Object.values(READY_MADE)[at].album === album));
		const undoScene = push("Back to mine", "How it was before you picked a preset.", () => {
			const back = beforeScene;
			beforeScene = null;
			saveSettings(back);
		}, "ws-small");
		const undoRow = el("div", "ws-buttons", {}, undoScene);
		update(() => {
			if (!sceneNow()) beforeScene = null;
			undoRow.hidden = !beforeScene;
		});
		const ownLooks = el("div", "ws-presets");
		drawn(ownLooks, () => settings.looks, () => settings.looks.map(({ name, values }) => {
			const node = push(name, `Your own look ${name}.`, () => saveSettings(values));
			node.lookValues = values;
			return el("div", "ws-own", {}, node, cross(`Remove ${name}`, () => saveSettings({
				looks: settings.looks.filter((look) => look.name !== name),
				rules: settings.rules.map((rule) => (rule.look === name ? { ...rule, look: "" } : rule)).filter((rule) => rule.show || rule.look),
			})));
		}));
		update(() => {
			for (const { firstChild } of ownLooks.children) firstChild.setAttribute("aria-pressed", isOn(firstChild.lookValues));
		});
		const lookName = el("input", "ws-text", { type: "text", maxLength: 24, placeholder: "Name for this look", "aria-label": "Name for this look" });
		const saveRow = el("form", "ws-link", {}, lookName, el("button", "ws-button", { type: "submit", title: "Keeps how everything looks now, to use again or in a rule." }, "Save"));
		saveRow.addEventListener("submit", (event) => {
			event.preventDefault();
			const name = words(lookName.value, 24);
			if (!name) return lookName.focus();
			if (Object.hasOwn(PRESETS, name)) return say("That name is taken. Pick another one");
			const values = Object.fromEntries(LOOK.map((key) => [key, settings[key]]));
			const looks = settings.looks.filter((look) => look.name !== name);
			saveSettings({ looks: [...looks, { name, values }] });
			lookName.value = "";
			say(`Saved as ${name}`);
		});
		const liteNote = el("p", "", {}, "Effects are light now, so frosted glass and blurred videos are off.");
		const solid = setting("Solid", "How much of the picture the panels hide.", "solid", 0.01, percent);
		const solids = [
			setting("Library", "How solid the panel on the left is.", "solidLeft", 0.01, percent),
			setting("Page", "How solid the middle is.", "solidMain", 0.01, percent),
			setting("Now playing", "How solid the panel on the right is.", "solidRight", 0.01, percent),
			setting("Player", "How solid the bar at the bottom is.", "solidPlayer", 0.01, percent),
		];
		update(() => {
			liteNote.hidden = !root.classList.contains("ws-lite");
			solid.hidden = settings.apart;
			for (const node of solids) node.hidden = !settings.apart;
		});
		const lookPage = [
			group("Presets", toggle("Own wallpapers", "Presets bring a photo of their own. Off leaves your picture where it is.", "presetWalls", (on) => (sceneNow() ? sceneValues(READY_MADE[sceneNow()], on) : {})), scenesOf(false), el("div", "ws-buttons", {}, push("Holidays and seasons", "Christmas, Halloween, Lunar New Year and more, on the Fun page.", () => {
				open("Fun");
				tabs.find((tab) => tab.tabIndex === 0).focus();
			}))),
			group("Album presets", scenesOf(true), undoRow),
			group("Quick looks", el("div", "ws-presets", {}, ...presets)),
			group("Your own looks", ownLooks, saveRow),
			group("Wallpaper",
				setting("Darken", "Puts a shade over the picture.", "dim", 0.01, percent),
				setting("Blur", "Softens the picture.", "blur", 1, pixels),
				setting("Color strength", "0% is black and white.", "color", 0.05, percent),
				setting("Dark edges", "Darkens the corners, like an old film.", "vignette", 0.01, percent),
				setting("Film grain", "Adds fine noise.", "grain", 0.01, percent),
				toggle("Slow drift", "The picture moves a little, all the time.", "drift")),
			group("Panels",
				solid,
				toggle("Each on its own", "A slider for every panel.", "apart", (on) => (on ? Object.fromEntries(["Left", "Main", "Right", "Player"].map((side) => [`solid${side}`, settings.solid])) : { solid: settings.solidMain })),
				...solids,
				setting("Frosted glass", "Blurs what is behind the panels.", "frost", 1, pixels),
				setting("Round corners", "How round the panels are.", "round", 1, pixels),
				setting("Space between", "The gap between the panels.", "gap", 1, pixels)),
			group("GIFs and videos",
				setting("Speed", "How fast they play.", "speed", 0.05, (value) => `${value}×`),
				toggle("Pause with music", "Everything stands still while nothing plays.", "withMusic")),
			group("This PC",
				choice("Effects", "Light leaves out what is heavy to draw. Auto does that when your PC can't keep up.", "effects",
					{ auto: "Auto", full: "Full", light: "Light" }, checkAfresh),
				liteNote),
		];

		/* Colors */

		const ownColor = (label, hint, key) => {
			const input = el("input", "", { type: "color", "aria-label": label, on: { input: () => saveSettings({ [key]: input.value }) } });
			update(() => (input.value = settings[key]));
			return row(label, hint, input);
		};
		const accentRow = ownColor("Your color", "Buttons and panels follow this color.", "accent");
		const note = el("p", "", {}, "The panels are more solid than your slider says, so text stays readable on this picture.");
		const fonts = el("datalist", "", { id: "ws-fonts" }, ...FONTS.map((name) => el("option", "", { value: name })));
		const font = el("input", "ws-text", { type: "text", maxLength: 60, placeholder: "Spotify's own", "aria-label": "Font", on: { change: () => saveSettings(cleanSettings({ font: font.value.trim() }, ["font"])) } });
		font.setAttribute("list", "ws-fonts");
		const css = el("textarea", "ws-text ws-code", { rows: 7, spellcheck: false, placeholder: ".Root__now-playing-bar {\n\topacity: 0.9;\n}", "aria-label": "Your own CSS", on: { change: () => saveSettings({ css: css.value.slice(0, 50000) }) } });
		const cssBox = el("div", "", {}, css, el("p", "", {}, "Used when you click outside the box. If it hides too much, Ctrl+Alt+W turns it off."));
		update(() => {
			accentRow.hidden = settings.colors !== "own";
			note.hidden = !readableRaised;
			if (document.activeElement !== font) font.value = settings.font;
			if (document.activeElement !== css) css.value = settings.css;
			cssBox.hidden = !settings.cssOn;
		});
		const colorPage = [
			group("Colors",
				choice("Colors from", "Your picture, the album that plays, or a color you pick.", "colors", { picture: "Picture", album: "Album", own: "Own" }),
				accentRow,
				setting("Panel tint", "How much color the panels get. 0% is plain gray.", "tinge", 0.05, percent),
				toggle("Light mode", "Dark text on light panels.", "light"),
				toggle("Page header colors", "Spotify's own color at the top of playlists.", "headers")),
			group("Text",
				toggle("Keep text readable", "Makes the panels more solid when the picture is too bright.", "readable"),
				note,
				row("Font", "Any font on this computer. Type its name.", font),
				fonts),
			group("Your own CSS",
				toggle("Use my CSS", "For those who know CSS. It goes on top of everything else.", "cssOn"),
				cssBox),
		];

		/* Music */

		const styles = el("div", "ws-presets ws-three", { role: "radiogroup", "aria-label": "Visualizer" }, ...Object.entries({ off: "Off", bars: "Bars", blocks: "Blocks", wave: "Wave", ring: "Ring", frame: "Frame", sparks: "Sparks" }).map(([value, name]) => {
			const node = el("button", `ws-button${value === "off" ? " ws-wide" : ""}`, { type: "button", role: "radio", on: { click: () => saveSettings({ viz: value }) } }, name);
			update(() => node.setAttribute("aria-checked", settings.viz === value));
			return node;
		}));
		radios(styles);
		const vizRow = ownColor("Its color", "The color of the visualizer.", "vizOwn");
		const barsRow = setting("Bars", "How many there are.", "vizBars", 1, String);
		const placeRow = choice("Place", "Where it starts.", "vizPlace", { bottom: "Bottom", middle: "Middle", top: "Top" });
		const mirrorRow = toggle("Mirror", "Low tones in the middle, both sides the same.", "vizMirror");
		const vizBox = el("div", "", {},
			placeRow,
			choice("Color", "Where its colors come from.", "vizColor", { theme: "Theme", album: "Album", rainbow: "Rainbow", own: "Own" }),
			vizRow,
			toggle("In front of Spotify", "On top of the panels. Clicks still go through.", "vizFront"),
			mirrorRow,
			setting("Strength", "How much it moves.", "vizPower", 0.05, percent),
			setting("Size", "How tall it gets.", "vizSize", 0.01, percent),
			setting("Opacity", "How see-through it is.", "vizSolid", 0.01, percent),
			barsRow,
			setting("Smoothness", "0% is quick, 100% is soft.", "vizSoft", 0.01, percent));
		// Behind frosted glass only a soft glow of it is left.
		const blurred = el("div", "ws-note", {}, el("span", "", {}, "Frosted glass blurs it behind the panels."), push("Make it clear", "Turns the frosted glass off.", () => saveSettings({ frost: 0 }), "ws-small"));
		const timing = setting("Timing", "For wireless headphones that play later. Moves everything by this much.", "vizDelay", 10, (value) => `${value} ms`);
		const amount = setting("Amount", "How much there is.", "weatherAmount", 0.01, percent);
		update(() => {
			vizBox.hidden = settings.viz === "off";
			blurred.hidden = settings.viz === "off" || settings.vizFront || settings.frost <= 4 || isLite() || !!active.look;
			vizRow.hidden = settings.vizColor !== "own";
			placeRow.hidden = settings.viz === "frame"; // always on all sides
			mirrorRow.hidden = ["ring", "frame", "sparks"].includes(settings.viz);
			barsRow.hidden = settings.viz === "sparks";
			timing.hidden = settings.viz === "off" && !settings.pulse && !settings.glow;
			amount.hidden = settings.weather === "off";
		});
		const musicPage = [
			el("div", "ws-buttons", {}, push("Full view", "Only the wallpaper, the song and the visualizer. Esc goes back.", openFullView, "ws-main")),
			group("Visualizer", styles, blurred, vizBox),
			group("With the beat",
				setting("Pulse", "The picture jumps with the beat.", "pulse", 0.01, percent),
				setting("Edge glow", "The edges light up with the beat.", "glow", 0.01, percent),
				timing),
			group("Falling or flying", dropdown("What", "Moves over the picture.", () => settings.weather, (weather) => saveSettings({ weather }),
				() => [["off", "Nothing"], ["snow", "Snow"], ["rain", "Rain"], ["stars", "Stars"], ["petals", "Petals"], ["confetti", "Confetti"], ["fireworks", "Fireworks"], ["bats", "Bats"], ["spores", "Spores"], ["hearts", "Hearts"], ["clovers", "Clovers"],
					["eggs", "Painted eggs"], ["ducks", "Rubber ducks"], ["leaves", "Autumn leaves"], ["marigolds", "Marigolds"], ["lanterns", "Sky lanterns"], ["fireflies", "Fireflies"], ["moons", "Moon and star"], ["powder", "Colored powder"], ["poppies", "Poppies"]]), amount),
			el("p", "ws-foot", {}, "Themes can't hear the sound, so this follows the beats and notes Spotify knows for each song. Podcasts and local files get calm waves."),
		];

		/* Fun */

		// One card for each, with its icon.
		const cards = (kind, wide = false) => el("div", wide ? "ws-presets" : "ws-presets ws-three", {}, ...Object.entries(HOLIDAYS).filter(([, holiday]) => holiday.kind === kind).map(([value, { name, hint }]) => {
			const node = el("button", "ws-button ws-day", { type: "button", role: "radio", title: `${hint}.`, on: { click: () => saveSettings({ holiday: value }) } },
				el("i", "", { innerHTML: svg("24 24", ICONS[value]) }), el("span", "", {}, name));
			update(() => node.setAttribute("aria-checked", settings.holiday === value));
			return node;
		}));
		const noDay = el("button", "ws-button ws-wide", { type: "button", role: "radio", title: "Back to your own look.", on: { click: () => saveSettings({ holiday: "off" }) } }, "Off");
		update(() => noDay.setAttribute("aria-checked", settings.holiday === "off"));
		const picks = radios(el("div", "ws-days", { role: "radiogroup", "aria-label": "Looks" },
			el("div", "ws-presets", {}, noDay),
			el("h3", "", {}, "From Spotify"), el("p", "", {}, "Easter eggs Spotify once hid in its own app. Drawn again by nolifepops, so these aren't Spotify's files."), cards("spotify", true),
			el("h3", "", {}, "Made by nolifepops"), el("p", "", {}, "New ideas, not from Spotify."),
			...Object.entries({ popular: "Popular", usa: "United States", world: "Around the world", season: "Seasons" }).flatMap(([kind, name]) => [el("h4", "", {}, name), cards(kind, kind === "season")])));
		const short = (day) => day.toLocaleDateString([], { month: "short", day: "numeric" });
		const dayList = el("div", "ws-presets ws-dates");
		drawn(dayList, () => [settings.days, new Date().toDateString()], () => DATED.map((key) => {
			const span = nextSpan(key);
			const on = settings.days.includes(key);
			return el("button", "ws-button", { type: "button", "aria-pressed": on, title: on ? "Click to leave this one out." : "Click to switch this one on by itself.", on: { click: () =>
				saveSettings({ days: on ? settings.days.filter((one) => one !== key) : [...settings.days, key] }) } },
			el("b", "", {}, HOLIDAYS[key].name), el("span", "", {}, !span ? "Only by hand" : +span[0] === +span[1] ? short(span[0]) : `${short(span[0])} to ${short(span[1])}`));
		}));
		const dayBox = el("div", "", {}, el("p", "", {}, "These come and go by themselves. Click one to leave it out or bring it in. If two are on together, the shorter one shows."), dayList);
		const today = el("p", "", { role: "status" });
		const saberRow = dropdown("Its color", "You can also click the handle.", () => settings.saber, (saber) => saveSettings({ saber }),
			() => CHOICES.saber.map((name) => [name, name[0].toUpperCase() + name.slice(1)]));
		update(() => {
			const picked = HOLIDAYS[settings.holiday]?.name;
			const dated = settings.byDate && HOLIDAYS[holidayOn()]?.name;
			today.textContent = picked ? `${picked} stays on until you pick Off.` : dated ? `It's ${dated}, so that is on now.` : settings.byDate ? "Nothing today. It switches on by itself when the day comes." : "";
			today.hidden = !today.textContent;
			dayBox.hidden = !settings.byDate;
			saberRow.hidden = live.bar !== "saber";
		});
		const funPage = [
			group("Pick a look", picks),
			group("Wallpaper", toggle("Own wallpapers", "Each look brings a photo or colors of its own while it is on. Off leaves your picture where it is.", "holidayWalls")),
			group("Automatic",
				toggle("On by date", "Each one switches on when its day comes, and off again afterwards.", "byDate"),
				today, dayBox),
			group("Song bar",
				dropdown("Style", "How the bar of the song looks.", () => settings.bar, (bar) => saveSettings({ bar }),
					() => [["off", "Normal"], ["saber", "Lightsaber", "From Spotify"], ["torch", "Flashlight", "From Spotify"], ["candy", "Candy cane", "From Spotify"], ["cat", "Rainbow cat", "From Spotify"],
						...[["pumpkin", "Pumpkin"], ["sparkler", "Sparkler"], ...Object.entries(BARS).map(([value, { name }]) => [value, name])].sort((a, b) => a[1].localeCompare(b[1])).map((one) => [...one, "Made by nolifepops"])]),
				saberRow),
			group("More",
				dropdown("Lights at the top", "A string of lights over the window.", () => settings.lights, (lights) => saveSettings({ lights }),
					() => [["off", "Off"], ["colorful", "Colorful"], ["warm", "Warm white"], ["spooky", "Orange and purple"], ["gold", "Gold"], ["lanterns", "Red lanterns"], ["hearts", "Hearts"], ["green", "Green and gold"],
						["pastel", "Pastel"], ["rainbow", "Rainbow"], ["flag", "Red, white and blue"], ["banner", "Paper flags"], ["blue", "Blue and white"], ["icy", "Icy white"], ["mardi", "Purple and gold"], ["heritage", "Red, gold and green"], ["redwhite", "Red and white"]]),
				toggle("Rainbow volume", "At 100%, as Spotify did in Pride month 2018.", "loud")),
			el("p", "ws-foot", {}, "Snow, bats, fireworks and more are on the Music page. Typing THX1138 in Spotify's search also gives you the lightsaber."),
		];

		/* Rules */

		const hours = Array.from({ length: 24 }, (_, hour) => [String(hour), new Date(2020, 0, 1, hour).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })]);
		const hourName = (hour) => hours[hour]?.[1] ?? hour;
		const draft = { kind: "genre", genre: "", mood: "energetic", from: "22", to: "6", artist: "", show: null, look: "" };
		const change = (part) => (value) => {
			draft[part] = value;
			panel.render();
		};
		// Who plays now, as [uri, name].
		const whoNow = () => {
			const about = metadataNow();
			return Object.entries(about).filter(([key, uri]) => /^artist_uri(:\d+)?$/.test(key) && uri).map(([key, uri]) => [uri, about[key.replace("uri", "name")] ?? "Artist"]);
		};

		const songTitle = el("strong");
		const songArtist = el("span");
		const tags = el("div", "ws-chips");
		const useTag = (kind, value) => () => {
			draft.kind = kind;
			draft[kind] = value;
			if (kind === "genre") genre.value = value;
			panel.render();
		};
		const mineNow = () => (song.uri === songNow() ? song : { genres: [], moods: [] });
		drawn(tags, () => [mineNow().genres, mineNow().moods], () => [
			...mineNow().genres.map((tag) => el("button", "ws-chip", { type: "button", title: "Makes a rule for this genre.", on: { click: useTag("genre", tag) } }, tag)),
			...mineNow().moods.map((mood) => el("button", "ws-chip ws-mood", { type: "button", title: "Makes a rule for this mood.", on: { click: useTag("mood", mood) } }, MOODS[mood][0])),
		]);
		const noTags = el("p", "", {}, "Spotify has no genre for this one.");

		const genres = el("datalist", "", { id: "ws-genres" });
		drawn(genres, () => mineNow().genres, () => [...new Set([...mineNow().genres, ...GENRES])].map((value) => el("option", "", { value })));
		const genre = el("input", "ws-text", { type: "text", maxLength: 60, placeholder: "rock, k-pop, lo-fi...", "aria-label": "Genre", on: { input: () => (draft.genre = genre.value) } });
		genre.setAttribute("list", "ws-genres");
		const placeText = el("span", "ws-value");
		const when = {
			genre: row("Genre", "Also fits longer ones: rock fits 90s rock too.", genre),
			mood: dropdown("Mood", "From Spotify's own numbers for the song.", () => draft.mood, change("mood"), () => Object.entries(MOODS).map(([mood, [name]]) => [mood, name])),
			artist: dropdown("Artist", "Who plays now.", () => draft.artist, change("artist"), () => (whoNow().length ? whoNow() : [["", "Play a song first"]])),
			place: row("Playing now", "The playlist or album that plays now.", placeText),
			time: el("div", "", {},
				dropdown("From", "When it starts.", () => draft.from, change("from"), () => hours),
				dropdown("Until", "When it ends.", () => draft.to, change("to"), () => hours)),
		};
		const preview = el("img", "ws-preview", { alt: "" });
		const showRow = dropdown("Show", "What the wallpaper becomes.", () => draft.show, change("show"), () => [
			["", "No change"], ["cover", "Album cover"], ["colors", "Album colors"],
			...settings.sets.map(({ id, name }) => [`set:${id}`, name, "Sets"]),
			...[...pictures.values()].map(({ id, name }) => [`picture:${id}`, name, "Pictures"]),
			...wallOptions("wall:").map(([value, name, group]) => [value, name, `Ready-made: ${group.toLowerCase()}`]),
		]);
		showRow.lastChild.before(preview);
		const showsPicture = (show) => {
			const [kind, id] = splitShow(show ?? "");
			return pictures.get(kind === "picture" ? id : kind === "set" ? picturesOf(id)[0] : "");
		};
		const lookRow = dropdown("Look", "Which look it gets. Save your own on the Look tab.", () => draft.look, change("look"), () => [
			["", "No change"],
			...settings.looks.map(({ name }) => [name, name, "Your own"]),
			...Object.keys(PRESETS).map((name) => [name, name, "Quick looks"]),
		]);

		let placeFor = "";
		update(() => {
			const about = metadataNow();
			const now = mineNow();
			songTitle.textContent = about.title ?? "Nothing is playing";
			songArtist.textContent = about.artist_name ?? "";
			noTags.hidden = now.genres.length + now.moods.length > 0 || !isTrack(songNow()) || now.waiting;
			for (const [kind, node] of Object.entries(when)) node.hidden = kind !== draft.kind;
			if (!whoNow().some(([uri]) => uri === draft.artist)) draft.artist = whoNow()[0]?.[0] ?? "";
			const gone = draft.show && !usable.show({ show: draft.show });
			if (draft.show === null || gone) draft.show = chosenPicture() ? `picture:${chosenPicture().id}` : "cover";
			if (draft.look && !lookNamed(draft.look)) draft.look = "";
			const picture = showsPicture(draft.show);
			preview.hidden = !picture;
			if (picture && preview.src !== thumb(picture)) preview.src = thumb(picture);
			const uri = contextNow() ?? "";
			if (placeFor === uri) return;
			placeFor = uri;
			placeText.textContent = uri ? "..." : "Play one first";
			if (uri) contextName(uri).then((name) => placeFor === uri && (placeText.textContent = placeText.title = name));
		});

		const ORDER = Object.keys(KINDS);
		async function addRule() {
			const { kind, show, look } = draft;
			if (!show && !look) return say("Pick a picture or a look for this rule");
			let value = draft[kind];
			let name = value;
			if (kind === "genre") name = value = words(value).toLowerCase().replace(/^#/, "");
			if (kind === "mood") name = MOODS[value][0];
			if (kind === "artist") name = whoNow().find(([uri]) => uri === value)?.[1];
			if (kind === "time") [value, name] = [`${draft.from}-${draft.to}`, `${hourName(draft.from)} to ${hourName(draft.to)}`];
			if (kind === "place") [value, name] = [contextNow(), contextNow() && (await contextName(contextNow()))];
			if (!value || !name) return say(kind === "genre" ? "Type a genre first" : "Play something first");
			// The exact ones go above the broad ones, so a playlist still wins from its genre.
			const rules = settings.rules.filter((rule) => rule.kind !== kind || rule.value !== value);
			const at = rules.findIndex((rule) => ORDER.indexOf(rule.kind) > ORDER.indexOf(kind));
			rules.splice(at < 0 ? rules.length : at, 0, { id: crypto.randomUUID(), kind, value, name: words(name), show, look });
			saveSettings({ rules });
		}

		const ruleList = el("div", "ws-rules");
		const showName = (show) => {
			const [kind, id] = splitShow(show);
			return { cover: "Album cover", colors: "Album colors", set: setOf(id)?.name, picture: pictures.get(id)?.name, wall: wallName(id) }[kind];
		};
		drawn(ruleList, () => [settings.rules, settings.sets, [...pictures.keys()]], () => settings.rules.map((rule, i) => {
			const picture = showsPicture(rule.show);
			const does = [showName(rule.show), rule.look && `${rule.look} look`].filter(Boolean).join(" + ");
			const up = el("button", "ws-remove", { type: "button", title: "Moves it up. Higher rules win.", "aria-label": `Move ${rule.name} up`, disabled: i === 0, on: { click: () => {
				const rules = [...settings.rules];
				[rules[i - 1], rules[i]] = [rules[i], rules[i - 1]];
				saveSettings({ rules });
			} } }, "↑");
			const node = el("div", "ws-rule", {},
				picture ? el("img", "", { alt: "", src: thumb(picture) }) : el("i", rule.show ? "ws-album" : "ws-plain"),
				el("div", "", { title: `${KINDS[rule.kind]}: ${rule.name}\n${does}` }, el("span", "", {}, rule.name), el("small", "", {}, does)),
				up,
				cross(`Remove ${rule.name}`, () => saveSettings({ rules: settings.rules.filter((one) => one.id !== rule.id) })));
			node.dataset.id = rule.id;
			return node;
		}));
		const noRules = el("p", "", {}, "None yet. With a rule, metal can have its own pictures, or the evening its own look.");
		update(() => {
			noRules.hidden = settings.rules.length > 0;
			for (const node of ruleList.children) node.classList.toggle("ws-now", [active.show?.id, active.look?.id].includes(node.dataset.id));
		});
		const rulePage = [
			group("Playing now", el("div", "ws-song", {}, songTitle, songArtist), tags, noTags),
			group("New rule",
				dropdown("When", "What the rule looks at.", () => draft.kind, change("kind"), () => ["genre", "mood", "artist", "place", "time"].map((kind) => [kind, KINDS[kind]])),
				...Object.values(when),
				genres,
				showRow,
				lookRow,
				el("div", "ws-buttons", {}, push("Add rule", "From now on this happens by itself.", addRule, "ws-main"))),
			group("Your rules", noRules, ruleList),
		];

		/* Share */

		let resetTimer = 0;
		const reset = push("Reset the look", "Back to how it was at first. Your pictures, sets and rules stay.", () => {
			const sure = resetTimer !== 0;
			clearTimeout(resetTimer);
			resetTimer = 0;
			reset.textContent = sure ? "Reset the look" : "Click again to reset";
			if (sure) return saveSettings(Object.fromEntries([...LOOK, "source", "rotate"].map((key) => [key, DEFAULTS[key]])));
			resetTimer = setTimeout(() => {
				resetTimer = 0;
				reset.textContent = "Reset the look";
			}, 4000);
		});
		const sharePage = [
			group("Your look as a file",
				el("p", "", {}, "One file with your picture and how everything looks. Send it to a friend."),
				el("div", "ws-buttons", {},
					push("Save this look", "The picture you see now and how everything looks.", () => saveLook(false), "ws-main"),
					push("Open a look", "Opens a .wslook file.", () => pickFiles(".wslook", false, ([file]) => loadLook(file))))),
			group("Backup",
				el("p", "", {}, "All your pictures, sets, rules and looks in one file. Open it with the button above."),
				el("div", "ws-buttons", {}, push("Save everything", "Good for a new computer.", () => saveLook(true)))),
			group("Start over", el("div", "ws-buttons", {}, reset)),
		];

		/* the panel around them */

		const pages = { Picture: picturePage, Look: lookPage, Colors: colorPage, Music: musicPage, Fun: funPage, Rules: rulePage, Share: sharePage };
		const body = el("div", "ws-body", { role: "tabpanel" });
		// A slider that seems to do nothing needs an explanation.
		const ruledLook = el("p", "ws-note", { role: "note" });
		const noteLook = () => {
			const holiday = ["Look", "Colors", "Music"].includes(lastTab) && HOLIDAYS[active.holiday]?.name;
			ruledLook.hidden = !holiday && (!active.look || !["Look", "Colors", "Music", "Fun"].includes(lastTab));
			ruledLook.textContent = holiday ? `${holiday} is on, so it decides some of this. Switch it off on the Fun page.` : `A rule uses the ${active.look?.look} look now: ${active.look?.name}. What you change here shows when that rule is over.`;
		};
		update(noteLook);
		const tabs = Object.keys(pages).map((name) => el("button", "", { type: "button", role: "tab", on: { click: () => open(name) } }, name));
		const doing = el("span", "", { role: "status" });
		const skip = push("Skip", "Adds the picture without making it sharper.", skipSharper);
		const work = el("div", "ws-work", {}, doing, skip);
		function open(name) {
			for (const tab of tabs) {
				tab.setAttribute("aria-selected", tab.textContent === name);
				tab.tabIndex = tab.textContent === name ? 0 : -1;
			}
			body.setAttribute("aria-label", name);
			body.replaceChildren(ruledLook, ...pages[name]);
			body.scrollTop = 0;
			lastTab = name;
			noteLook();
		}
		const list = el("nav", "", { role: "tablist", "aria-label": "Wallpaper Studio" }, ...tabs);
		list.addEventListener("keydown", (event) => {
			const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
			if (!step) return;
			event.preventDefault();
			const next = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
			next.click();
			next.focus();
		});
		const node = el("aside", "ws-panel", { role: "dialog", "aria-label": "Wallpaper Studio", tabIndex: -1 },
			el("header", "", {}, el("h2", "", {}, "Wallpaper Studio"), cross("Close", closePanel)), list, work, body);

		node.addEventListener("keydown", (event) => {
			// Keeps space and the arrows from also controlling the music.
			event.stopPropagation();
			if (event.key === "Escape") closePanel();
		});
		for (const type of ["dragenter", "dragover", "dragleave", "drop"])
			node.addEventListener(type, (event) => {
				if (!event.dataTransfer?.types.includes("Files")) return;
				event.preventDefault();
				event.stopPropagation();
				node.classList.toggle("ws-drop", type === "dragenter" || type === "dragover");
				if (type !== "drop") return;
				const files = [...event.dataTransfer.files];
				const look = files.find((file) => /\.wslook$/i.test(file.name));
				if (look) loadLook(look);
				else addFiles(files);
			});

		panel = {
			node,
			render: () => updates.forEach((action) => action()),
			renderWork() {
				doing.textContent = working;
				work.hidden = !working;
				skip.hidden = !canSkip;
			},
			close() {
				clearTimeout(resetTimer);
				for (const url of thumbs.values()) URL.revokeObjectURL(url);
			},
		};
		open(Object.hasOwn(pages, startTab) ? startTab : "Picture");
		learnSong();
		panel.render();
		panel.renderWork();
		document.body.append(node);
		topButton().setAttribute("aria-expanded", "true");
		tabs.find((tab) => tab.tabIndex === 0).focus({ focusVisible: false });
	}

	function closePanel() {
		if (!panel) return;
		const hadFocus = panel.node.contains(document.activeElement);
		panel.node.remove();
		panel.close();
		panel = null;
		topButton().setAttribute("aria-expanded", "false");
		if (hadFocus) topButton().focus({ focusVisible: false });
	}

	async function contextName(uri) {
		if (uri === "spotify:collection:tracks") return "Liked Songs";
		const { data } = Spicetify.Player;
		const known = data?.context?.metadata?.context_description;
		if (known) return String(known).slice(0, 80);
		const kind = uri.split(":")[1] ?? "";
		if (kind === "playlist") {
			try {
				const { name } = await Spicetify.Platform.PlaylistAPI.getMetadata(uri);
				if (name) return String(name).slice(0, 80);
			} catch {
				// "Playlist" has to do as its name.
			}
		}
		const song = data?.item?.metadata ?? {};
		const name = (kind === "album" && song.album_title) || (kind === "artist" && song.artist_name) || (kind === "track" && song.title) || kind || "Playing now";
		return (name[0].toUpperCase() + name.slice(1)).slice(0, 80);
	}

	// Keys meant for Spotify's own menus and search box stay theirs.
	const elsewhere = (event) => event.target instanceof Element && event.target !== document.body && !panel?.node.contains(event.target);
	listen(document, "keydown", (event) => {
		// The way back when your own CSS hides this panel.
		if (event.ctrlKey && event.altKey && event.code === "KeyW" && settings.cssOn) return saveSettings({ cssOn: false });
		if (event.key !== "Escape") return;
		if (fullView) closeFullView();
		else if (!elsewhere(event)) closePanel();
	}, true);
	listen(document, "paste", (event) => {
		const files = [...(event.clipboardData?.files ?? [])];
		if (!panel || !files.length || elsewhere(event)) return;
		event.preventDefault();
		addFiles(files);
	});

	/* ---------- start ---------- */

	const makeButton = (place, ...options) =>
		attempt("button", () => new Spicetify[place].Button("Wallpaper Studio", ICON, () => (panel ? closePanel() : openPanel()), ...options));
	const button = makeButton("Topbar", false) ?? makeButton("Playbar", false, false) ?? { element: el("button") };
	// In the top bar the real button sits inside a wrapper.
	const topButton = () => button.element.querySelector("button") ?? button.element;
	topButton().setAttribute("aria-label", "Wallpaper Studio");
	topButton().setAttribute("aria-haspopup", "dialog");
	topButton().setAttribute("aria-expanded", "false");
	cleanup.push(() => {
		button.tippy?.destroy();
		if (button.deregister) return button.deregister();
		// Spicetify puts every top bar button back after each page change, so it also has to stay hidden.
		button.onClick = () => {};
		button.element.style.display = "none";
		button.element.remove();
	});

	function keepStage() {
		if (stage.parentNode !== document.body) document.body.prepend(stage);
		root.classList.add("ws-on");
	}

	let lastSong = songNow();
	function songChanged() {
		learnSong();
		followBeats();
		followCover();
		choose();
		const now = songNow();
		if (!now || now === lastSong) return;
		const first = !lastSong;
		lastSong = now;
		// A set in a rule shows another picture with each song, unless the timer is on.
		const ofRule = /^(set|wall):/.test(ruleNow()?.show);
		if (!first && (settings.rotate === "song" || (ofRule && settings.rotate === "off"))) nextPicture();
		fullView?.render();
		panel?.render();
	}

	function destroy() {
		if (destroyed) return;
		closePanel();
		closeFullView();
		destroyed = true;
		genreFinder.stop();
		keepNow();
		closeUpscalers();
		for (const undo of cleanup.splice(0).reverse()) attempt("cleanup", undo);
		clearStage();
		stage.remove();
		for (const name of painted) root.style.removeProperty(name);
		root.classList.remove("ws-on", "ws-light", "ws-lite", "ws-frosted", "ws-font", "ws-no-headers");
		opening?.then((base) => base.close()).catch(() => {});
		if (globalThis.__wallpaperStudio?.destroy === destroy) delete globalThis.__wallpaperStudio;
	}

	globalThis.__wallpaperStudio = {
		destroy, openFullView, closeFullView, songChanged, genresOf, moodsOf, beatsOf, fitsGenre, fitsTime, holidayOn, nextSpan, HOLIDAYS, FLYING, BARS, WALLS, WALL_SETS,
		get live() {
			return live;
		},
		get song() {
			return song;
		},
		get drawing() {
			return { on: frame !== 0, frames: framesDrawn, beats: !!beats, heights, broken, canvas };
		},
		settings, pictures, saveSettings, addFiles, openPanel, closePanel, packLook, loadLook, nextPicture, prepare, getUpscaler, closeUpscalers, sharpenAgain, checkSpeed,
		get shown() {
			return shown;
		},
	};

	keepStage();
	paintColors();
	listen(document, "visibilitychange", moveOrRest);
	listen(window, "resize", fitCanvas);
	for (const [type, action] of [["songchange", songChanged], ["onplaypause", moveOrRest]]) {
		attempt(type, () => Spicetify.Player.addEventListener(type, action));
		cleanup.push(() => Spicetify.Player.removeEventListener?.(type, action));
	}

	let opened = true;
	try {
		const kept = await stored("pictures", "readonly", (store) => store.getAll());
		for (const picture of kept.sort((a, b) => a.added - b.added)) pictures.set(picture.id, picture);
		navigator.storage?.persist?.().catch(() => {});
	} catch (error) {
		opened = false;
		explain(error, "stored pictures", "Your pictures couldn't be opened");
	}
	if (destroyed) return;
	if (!opened || (!pictures.size && !settings.welcomed)) {
		for (const name of Object.keys(SCENES)) {
			const picture = await paintScene(name);
			if (destroyed) return;
			// Without storage they still work until Spotify closes.
			await keepPicture(picture).catch(() => pictures.set(picture.id, picture));
		}
		if (destroyed) return;
		// When only the storage failed, the choice made earlier is still there for next time.
		if (opened) {
			saveSettings({ welcomed: true, current: "scene-aurora" });
			say("Wallpaper Studio is ready. Its button is at the top");
		}
	}
	refresh();
	dropOldWalls().catch(() => {});

	// The events make it quick. This catches what they miss, whatever Spotify renames.
	const ticker = setInterval(() => {
		keepStage();
		songChanged();
		paintFun();
		moveOrRest();
	}, 2000);
	cleanup.push(() => clearInterval(ticker));
})();
