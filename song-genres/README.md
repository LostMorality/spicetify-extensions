# Song Genres

Shows the genres of the song you're playing as small tags, right under the artist.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/song-genres-menu.png" alt="Genres under the artist, and the Song Genres menu" width="760"></p>

## What you get

- **Genres that fit the song:** Spotify's own tags, checked against Wikidata, MusicBrainz and Discogs, three databases that people fill in together
- **No moods in between:** Spotify mixes in tags like "cocktail hour", and those are left out
- **It looks like part of Spotify:** small rounded tags that follow your theme and never look like another artist
- **It stays out of the way:** if the window is narrow, it shows fewer genres, and the name of the song and the artist keep their place
- **Click a genre** to see playlists for it, or **right-click** it to hear songs like it in [Discover Feed](https://github.com/LostMorality/spicetify-extensions/tree/main/swipe-feed), if you have that installed

There is nothing to set up. Install it and play a song.

## The menu

Click your picture at the top right of Spotify and pick **Song Genres**, or right-click next to the genres. Without Discover Feed, a right-click on a genre opens it too.

| Setting | Does |
| --- | --- |
| Show genres | Shows or hides them |
| Where | Under the artist, after the artist, or after the title. Default is under the artist |
| How many | One, two or three. Default is two |
| This song | Up to six genres, the best fit first. Click one for playlists, right-click it for Discover Feed |

If Spotify already shows a third line, such as the sound quality or your speaker, there is no room for another one. The tags go next to the artist then.

## How it works

Spotify gives songs a few hashtags for its own short video feed. They are quick, but not always right, and some are moods. So the extension also looks up the song, its album and its artist on [Wikidata](https://www.wikidata.org), and the artist on [MusicBrainz](https://musicbrainz.org) and [Discogs](https://www.discogs.com). The genres that several of them agree on go on top. What only the artist is known for counts the least.

If one of them doesn't answer, the others are used. Some songs have no genres anywhere, and then nothing is shown.

With Discover Feed installed, both show the same genres. Not every genre has its own feed there. Then the closest one opens, and a message says which.

**What gets sent:** Wikidata only gets Spotify's IDs of the song, the album and the artist. No names, nothing about you or your account, and only for the song you stop at, not for each one you skip. The genres from MusicBrainz and Discogs are in one small file that comes from jsDelivr and is searched on your computer. The update check asks GitHub if there is a newer version, or jsDelivr, which hosts a copy of the files.

Podcasts and your own local files don't get genres, and nothing is looked up for them.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · Something wrong? Write to **nolifepops** on Discord

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Runs on [Spicetify](https://github.com/spicetify/cli). Genres come from Spotify and [Wikidata](https://www.wikidata.org), whose data is free for everyone (CC0), and from [MusicBrainz](https://musicbrainz.org) ([CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)) and [Discogs](https://www.discogs.com) (CC0).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify.
