# Discover Feed

Find new music the way you do on your phone. You hear a short preview of one song at a time, and swipe on when it isn't for you. Look up any genre, go back to songs you heard earlier, and start from any song you already like.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed.webp" alt="Swiping through songs and hashtags in Discover Feed" width="420"></p>

## What you get

- **Song previews** with the moving Canvas picture, when a song has one
- **Hashtag feeds** picked for your account, like on mobile
- **Genre search** through every genre feed we could find on Spotify
- **The genres of any song**, one click away from more music like it
- **Similar music** for any song you stop at
- **History** of the last 100 songs you swiped to
- **Repeat**, so a preview keeps playing until you swipe
- **Feeds for one artist, album or playlist**, from the right-click menu
- **New songs each visit**, and songs you passed a few times can stay away for good
- **Song languages:** hide some, or hear only the ones you pick
- **Like, queue, add to a playlist, follow, share**, without leaving the feed
- **Keyboard shortcuts** for all the main buttons

## Opening it

Press the **Discover Feed** button at the top of Spotify. Or start from something you already like:

| Right-click | Opens |
| --- | --- |
| A song | Songs like it |
| An artist, album or playlist | Their songs, then the hashtags that go with them |

Your own music pauses while a preview plays. Previews use the volume you have set in Spotify.

## Find similar music

Stopped at a good one? Press <kbd>E</kbd> or the **Find similar music** button, then pick one of three feeds: songs by the artist, songs by similar artists, or songs similar to this one.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-similar.png" alt="The three similar music feeds for Billie Jean" width="760"></p>

The song's genres are listed below the three feeds. Pick one to hear other songs that have it. Spotify's own hashtags are often a bit off, so they get checked against Wikidata, MusicBrainz and Discogs, three databases that people fill in together, and the best fit comes first. With [Song Genres](https://github.com/LostMorality/spicetify-extensions/tree/main/song-genres) installed, both show the same ones. If a genre has no feed, the closest one opens. Spotify's moods, such as "romcom", come after the genres in thin letters.

## Look up a genre

Press <kbd>G</kbd> or the search button at the top, and start typing. The list fills in as you type, and small typos are fine: "reggeaton" still finds #reggaeton. Press <kbd>Enter</kbd> to open the first match.

Before you type, the list starts with the genres of the song you're on, then the ones Spotify picked for you, then all genres from A to Z. When Spotify shows you a hashtag that isn't in the list yet, it gets added.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-genres.png" alt="Searching for a genre in the feed" width="760"></p>

## Go back to a song

Swiped past something good? Press <kbd>H</kbd> or the history button to see the last 100 songs you swiped to, newest first. Click one to hear it again, then keep swiping through the rest of your history from there. **Clear** empties the list.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-history.png" alt="The history of songs in the feed" width="760"></p>

## From the song you're playing

The same three feeds and the song's genres sit on the **Explore** card in Spotify's Now Playing view, for whatever song is on.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-now-playing.png" alt="The Explore card in the Now Playing view" width="760"></p>

## Keep what you find

Press **+** to save a song to Liked Songs. The **⋮** menu plays the full song, queues it, adds it to a playlist, or opens the artist or album. It also says which language the song is sung in.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-menu.png" alt="The menu of a song in the feed" width="760"></p>

You can also click a genre under a song to open its feed, follow the artist, or copy a link to the song.

## Repeat

A preview repeats until you swipe, also when Spotify is minimized. Want the feed to move on by itself? Turn off the repeat button next to the time bar, or press <kbd>R</kbd>. Then the next song starts when a preview ends.

## Settings

Press <kbd>S</kbd>, the round button at the top right, or **⋮** on a song and then **Settings**.

| Setting | Does |
| --- | --- |
| Hide passed songs | Songs you swiped past a few times don't come back. Pick after how many times, from 1 to 5. **Reset** shows them all again |
| Song languages | All, hide some, or only some. It goes by the language that is sung |
| Show if unknown | Whether songs show up whose language nobody knows |
| Hide instrumentals | Leaves out songs without singing |
| Repeat songs, Play in background | The same as the repeat button and the switch in the menu of a song |

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/swipe-feed-settings.png" alt="The settings of the feed, and the list of languages" width="760"></p>

A song counts as passed when it was on screen for at least a second and you swiped on. Going back, changing the feed or closing it doesn't count. If you had Discover Feed before, hiding starts turned off.

With a language picked, a song only shows up once its language is known, so the first one can take a second or two. The language isn't always right. If it's wrong, press **⋮** on the song and then **Fix the language**.

## Playing in the background

The feed keeps playing when you minimize Spotify or open another window over it. To have it pause instead, press **⋮** on a song and turn off **Play in background**.

## New songs each time

Each visit starts with songs you haven't swiped to yet, in a different order. A feed only repeats songs once it stops finding new ones, and never the ones you chose to hide. An artist's own feed can be short, so that happens there first. At the end it tells you how many are hidden, and you can show them again just this once.

## Keys

| Key | Does |
| --- | --- |
| <kbd>↓</kbd> <kbd>↑</kbd> | Next or previous song |
| <kbd>→</kbd> <kbd>←</kbd> | Next or previous feed |
| <kbd>Space</kbd> | Pause or continue |
| <kbd>E</kbd> | Find similar music |
| <kbd>G</kbd> | Look up a genre |
| <kbd>H</kbd> | History |
| <kbd>R</kbd> | Repeat on or off |
| <kbd>S</kbd> | Settings |
| <kbd>L</kbd> | Like or unlike the song |
| <kbd>M</kbd> | Mute |
| <kbd>Esc</kbd> | Close |

## Where the idea came from

Spotify's phone app has a feed where you swipe through short previews, with hashtags under each song. The desktop app never got it. This extension brings it to your computer, and adds what we missed on the phone: a way to look up genres, a history and a repeat button.

## Good to know

- The songs and hashtags come from Spotify, with the account you're signed in to. To check the genres of the songs you see in the feed and on the **Explore** card, Wikidata gets Spotify's IDs of the song, the album and the artist. If you choose song languages or open the **⋮** menu of a song, it can also get the song's ID and its ISRC, the code every recording has. No names, and nothing about you or your account. The genres from MusicBrainz and Discogs are in one small file from jsDelivr that is searched on your computer. Lyrics are only looked at on your computer to find out the language, and never saved. The update check asks GitHub, or jsDelivr, which hosts a copy of the files. Your history, the songs you passed and your languages stay on your computer.
- Previews play on your computer's default sound device, even if you picked another one in Spotify.
- If your system is set to reduce motion, the slides change without animation.

Installing is covered in the [main README](https://github.com/LostMorality/spicetify-extensions#install).

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · Something wrong? Message **nolifepops** on Discord

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Runs on [Spicetify](https://github.com/spicetify/cli). Genres are checked with [Wikidata](https://www.wikidata.org), whose data is free for everyone (CC0), and with [MusicBrainz](https://musicbrainz.org) ([CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)) and [Discogs](https://www.discogs.com) (CC0). The words that tell languages apart come from [stopwords-iso](https://github.com/stopwords-iso/stopwords-iso) (MIT).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify.
