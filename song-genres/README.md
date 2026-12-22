# Song Genres

Shows the genres of the song you're playing as small tags, right under the artist.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/song-genres-menu.png" alt="Genres under the artist, and the Song Genres menu" width="760"></p>

## What you get

- **Genres that fit the song:** Spotify's own tags, checked against Wikidata, the database behind Wikipedia
- **No moods in between:** Spotify mixes in tags like "cocktail hour", and those are left out
- **It looks like part of Spotify:** small rounded tags that follow your theme and never look like another artist
- **It stays out of the way:** if the window is narrow, it shows fewer genres, and the name of the song and the artist keep their place
- **Click a genre** to see playlists for it

There is nothing to set up. Install it and play a song.

## The menu

Right-click a genre, or click your picture at the top right of Spotify and pick **Song Genres**.

| Setting | Does |
| --- | --- |
| Show genres | Shows or hides them |
| Where | Under the artist, after the artist, or after the title. Default is under the artist |
| How many | One, two or three. Default is two |
| This song | Up to six genres, the best fit first. Click one to see playlists |

If Spotify already shows a third line, such as the sound quality or your speaker, there is no room for another one. The tags go next to the artist then.

## How it works

Spotify gives songs a few hashtags for its own short video feed. They are quick, but not always right, and some are moods. So the extension also looks up the song, its album and its artist on [Wikidata](https://www.wikidata.org) and puts the genres on top that several of them agree on. What only the artist is known for counts the least.

If one of the two doesn't answer, the other one is used. Some songs have no genres anywhere, and then nothing is shown.

**What gets sent:** Wikidata only gets Spotify's IDs of the song, the album and the artist. No names, nothing about you or your account, and only for the song you stop at, not for each one you skip. The update check asks GitHub if there is a newer version, or jsDelivr, which hosts a copy of the files.

Podcasts and your own local files don't get genres, and nothing is looked up for them.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · Something wrong? Write to **nolifepops** on Discord

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Runs on [Spicetify](https://github.com/spicetify/cli). Genres come from Spotify and [Wikidata](https://www.wikidata.org), whose data is free for everyone (CC0).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify.
