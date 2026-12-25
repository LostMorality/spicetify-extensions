// Makes artists.txt, the small file the genre finder loads: which genres MusicBrainz users gave to which artist.
// Needs Node 18 or newer, tar and xz, nothing else. In Git Bash, macOS or Linux:
//   tar -xOf artist.tar.xz mbdump/artist | node build-artists.mjs
// artist.tar.xz is part of MusicBrainz's JSON data dumps (metabrainz.org/datasets). An unpacked file works too:
//   node build-artists.mjs path/to/artist
// Next to it can be masters.xml.gz, the master releases of Discogs (data.discogs.com, CC0): add it as DISCOGS=path.
// It fills in the artists MusicBrainz has a Spotify link for, but no genres.
// With ../scoring/genre-tests.json there, it also says how many of the test songs' artists are in the file.
import fs from "node:fs";
import zlib from "node:zlib";

const here = (name) => new URL(name, import.meta.url);
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ID_PART = 8; // enough to tell the artists apart
const MOST = 6; // genres for each artist
const LIMIT = 20 * 1024 * 1024; // jsDelivr's for one file

const discogs = process.env.DISCOGS ?? "";
if (discogs && !fs.existsSync(discogs)) throw new Error(`There is no ${discogs}`);

// What Discogs calls some styles, and what they are called elsewhere. "" is left out: it names no kind of music or could be several.
const STYLES = new Map(
	Object.entries({
		"drum n bass": "drum and bass", "rock & roll": "rock and roll", "prog rock": "progressive rock", minimal: "minimal techno", breaks: "breakbeat", romantic: "romantic classical",
		modern: "modern classical", orchestra: "orchestral", "rnb/swing": "r&b",
	})
);
const NO_STYLE = new Set(
	"vocal|ballad|acid|abstract|acoustic|holiday|spoken word|interview|comedy|audiobook|dialogue|monolog|poetry|political|promotional|public broadcast|radioplay|special effects|speech|technical|therapy|movie effects|education|field recording|novelty|parody|story|karaoke|score|theme|nursery rhymes|health-fitness|sound art|sound collage|religious|educational".split("|")
);
function styleName(style, genres) {
	const name = style.toLowerCase();
	const most = Object.entries(genres).sort((a, b) => b[1] - a[1])[0]?.[0];
	if (name === "hardcore") return most === "Electronic" ? "hardcore techno" : "hardcore punk";
	if (name === "contemporary") return most === "Classical" ? "contemporary classical" : "";
	return NO_STYLE.has(name) ? "" : STYLES.get(name) ?? name;
}

const input = process.argv[2] ? fs.createReadStream(process.argv[2]) : process.stdin;
const artists = new Map();
const gaps = new Map(); // Discogs artist: Spotify ids
let read = 0;
let withGenres = 0;
// Node's readline also cuts at U+2028, which some artists have in their notes. Here only a real line end counts.
async function* linesOf(stream) {
	let rest = "";
	for await (const part of stream.setEncoding("utf8")) {
		const all = (rest + part).split("\n");
		rest = all.pop();
		yield* all;
	}
	yield rest;
}
for await (const line of linesOf(input)) {
	if (!line) continue;
	read++;
	if (read % 250000 === 0) console.error(`${read} artists read, ${artists.size} kept`);
	const { genres = [], relations = [] } = JSON.parse(line);
	const linked = (pattern) => new Set(relations.map((one) => pattern.exec(one.url?.resource ?? "")?.[1]).filter(Boolean));
	const ids = linked(/^https?:\/\/open\.spotify\.com\/artist\/(\w{22})$/);
	const liked = genres.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
	if (!liked.length) {
		if (discogs && ids.size) for (const id of linked(/^https?:\/\/www\.discogs\.com\/artist\/(\d+)/)) gaps.set(id, [...(gaps.get(id) ?? []), ...ids]);
		continue;
	}
	withGenres++;
	for (const id of ids) {
		const key = id.slice(0, ID_PART);
		// Two artists with one id, or the same start: the better known one stays.
		if ((artists.get(key)?.[0].count ?? 0) < liked[0].count) artists.set(key, liked.slice(0, MOST));
	}
}
if (!artists.size) throw new Error(`No artist with genres and a Spotify link among ${read}. Is this mbdump/artist from artist.tar.xz?`);

// Discogs: how many of the artist's releases have each style.
const fromMusicBrainz = artists.size;
if (gaps.size) {
	const plain = (text) => text.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
	const all = (part, tag) => [...part.matchAll(new RegExp(`<${tag}>([^<]+)</${tag}>`, "g"))].map(([, text]) => plain(text));
	const found = new Map();
	const more = (counts, names) => names.forEach((name) => (counts[name] = (counts[name] ?? 0) + 1));
	let rest = "";
	for await (const part of fs.createReadStream(discogs).pipe(zlib.createGunzip()).setEncoding("utf8")) {
		const masters = (rest + part).split("</master>");
		rest = masters.pop();
		for (const master of masters) {
			const people = /<artists>([\s\S]*?)<\/artists>/.exec(master)?.[1] ?? "";
			for (const [, id] of people.matchAll(/<artist><id>(\d+)<\/id>/g)) {
				if (!gaps.has(id)) continue;
				if (!found.has(id)) found.set(id, { styles: {}, genres: {} });
				more(found.get(id).styles, all(master, "style"));
				more(found.get(id).genres, all(master, "genre"));
			}
		}
	}
	for (const [id, { styles, genres }] of found) {
		const counts = new Map();
		for (const [style, count] of Object.entries(styles)) {
			const name = styleName(style, genres);
			if (name) counts.set(name, (counts.get(name) ?? 0) + count);
		}
		const liked = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
		if (liked.length) for (const one of gaps.get(id)) if (!artists.has(one.slice(0, ID_PART))) artists.set(one.slice(0, ID_PART), liked.slice(0, MOST));
	}
}

const often = new Map();
for (const list of artists.values()) for (const { name } of list) often.set(name, (often.get(name) ?? 0) + 1);
const names = [...often].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([name]) => name).slice(0, LETTERS.length ** 2);
const place = new Map(names.map((name, i) => [name, LETTERS[Math.floor(i / LETTERS.length)] + LETTERS[i % LETTERS.length]]));
const lines = [...artists.keys()].sort().map((key) => {
	const list = artists.get(key);
	return key + list.filter(({ name }) => place.has(name)).map(({ name, count }) => place.get(name) + Math.max(1, Math.round((9 * count) / list[0].count))).join("");
});
const text = `${["artists 1", ...names].join("|")}\n${lines.join("\n")}\n`;
// A download that broke off gives a smaller file without a word. The good one stays then.
const before = fs.existsSync(here("artists.txt")) ? fs.statSync(here("artists.txt")).size : 0;
if (Buffer.byteLength(text) < before * 0.9 && !process.env.SMALLER) {
	console.error(`Only ${artists.size} artists: that is far less than before, so artists.txt stays as it is. Is the download complete? SMALLER=1 replaces it anyway.`);
	process.exit(1);
}
fs.writeFileSync(here("artists.txt"), text);

const size = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
console.log(`${read} artists read, ${withGenres} with genres, ${fromMusicBrainz} of them with a Spotify link. Discogs adds ${artists.size - fromMusicBrainz}.`);
console.log(`artists.txt: ${size(Buffer.byteLength(text))}, ${size(zlib.gzipSync(text).length)} when sent. ${names.length} genres.`);
if (Buffer.byteLength(text) > LIMIT) console.log("TOO BIG for jsDelivr, which takes 20 MB for one file.");
if (fs.existsSync(here("../scoring/genre-tests.json"))) {
	const { songs } = JSON.parse(fs.readFileSync(here("../scoring/genre-tests.json"), "utf8"));
	for (const [name, list] of [["tuning", songs.filter((song) => !song.held)], ["held-back", songs.filter((song) => song.held)]]) {
		console.log(`${list.filter((song) => artists.has(song.artistId.slice(0, ID_PART))).length} of the ${list.length} ${name} songs have their artist in it.`);
	}
}
