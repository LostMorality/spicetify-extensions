# Spicetify extensions

Extra features for the Spotify desktop app. Free, and made to look like Spotify built them.

You need [Spicetify](https://spicetify.app), the mod that lets Spotify run extensions.

**[Install](#install)** · **[Extensions](#extensions-at-a-glance)** · **[Updating and removing](#updating-and-removing)** · **[Issues](#issues)** · **[License](#license)**

---

## Extensions at a glance

| Extension | What it does | Works on |
|---|---|---|
| [Swipe Feed](#swipe-feed) | Find new music by swiping through short previews, like in the Spotify mobile app. | Windows, macOS, Linux |
| [Volume Boost](#volume-boost) | Lets Spotify's volume bar go up to 200%, without crackling. | Windows |
| [Discord Status](#discord-status) | Shows your song on Discord, and when you browse the Swipe Feed. | Windows |

---

## Swipe Feed

<img src="screenshots/swipe-feed.webp" alt="Swiping through songs and hashtags in Swipe Feed" width="420">

The hashtag feed from your phone, on your computer. You hear a short preview of one song at a time and swipe on when it isn't for you.

- **Find it:** press the **Swipe Feed** button at the top of Spotify. Or right-click a song, artist, album or playlist and pick **Open Swipe Feed**.
- **Next song:** scroll, or press <kbd>↓</kbd>.
- **Next hashtag:** press <kbd>→</kbd>.
- **More like this:** press <kbd>E</kbd> for songs by the artist, similar artists or similar songs.
- **New songs each time:** songs you already swiped past wait until a feed has nothing new left.
- **Like a song:** press the **+**, or <kbd>L</kbd>. Press it again to unlike it.

<img src="screenshots/swipe-feed-explore.png" alt="The Explore menu with songs by an artist, similar artists and similar songs" width="260">

[All keys and buttons](swipe-feed/README.md)

---

## Volume Boost

<img src="screenshots/volume-boost.webp" alt="Dragging Spotify's volume bar past 100%" width="420">

Spotify's own volume bar just keeps going. You pick where it ends: 125%, 150% or 200%.

- **Find it:** press the **Volume Boost** button next to the volume bar.
- **Use it:** drag the volume bar as usual. It catches at 100%, so you don't go over by accident.
- **No crackling:** loud parts are held just under the limit.
- **One extra step:** it needs a small Windows program, because Spotify can't go past 100% by itself. The menu has a **Get the helper** button. Open the file once and you're done. It isn't code-signed, so Windows may warn you about it the first time.

[Settings, and what the helper does on your PC](volume-boost/README.md)

---

## Discord Status

<img src="screenshots/discord-status.png" alt="The Discord Status menu, and how a song and the Swipe Feed look on Discord" width="600">

Your friends see the cover, song, artists and a time bar on your Discord profile, and can open the song from there.

- **Find it:** press the **Discord Status** button at the top of Spotify.
- **Swipe Feed:** while you swipe, it says **Browsing the Swipe Feed** with the song you stopped at.
- **Private when you are:** nothing shows in a private session, and paused songs are hidden unless you turn them on.
- **One extra step:** it needs a small Windows program, because Spotify can't reach Discord by itself. The menu has a **Get the helper** button. Open the file once and you're done. It isn't code-signed, so Windows may warn you about it the first time.

[Settings, and what the helper does on your PC](discord-status/README.md)

---

## Install

1. Install [Spicetify](https://spicetify.app) with its Marketplace.
2. Open **Marketplace** in Spotify.
3. Search for the extension by name and press install.

<details>
<summary><b>Install by hand</b></summary>

1. Download [`swipeFeed.js`](swipe-feed/swipeFeed.js), [`volumeBoost.js`](volume-boost/volumeBoost.js) or [`discordStatus.js`](discord-status/discordStatus.js).
2. Put it in Spicetify's `Extensions` folder: `%appdata%\spicetify\Extensions` on Windows, `~/.config/spicetify/Extensions` on macOS and Linux.
3. Open a terminal and run these, with the name of the file you downloaded:

```
spicetify config extensions swipeFeed.js
spicetify apply
```

</details>

## Updating and removing

| To | Do this |
|---|---|
| **Update** | Nothing, if you used the Marketplace. Installed by hand? Download the file again and run `spicetify apply`. |
| **Update a helper** | The extension's menu tells you when there is a new one. Press **Update the helper** and open the file. |
| **Remove** | Remove the extension in the Marketplace. Installed by hand? Run `spicetify config extensions swipeFeed.js-` (with the minus at the end), then `spicetify apply`. |
| **Remove a helper** | Windows Settings → Apps → **Volume Boost for Spotify (helper)** or **Discord Status for Spotify (helper)** → Uninstall. |

## Issues

**Spotify says "Something went wrong" when it starts?** Press **Reload page**.

**All your extensions and the Marketplace are gone after starting Spotify?** Close Spotify and open it again. Spicetify 2.46.7 sometimes fails to start with Spotify 1.3, and that happens without these extensions too.

[Open an issue](https://github.com/LostMorality/spicetify-extensions/issues) with your Spotify version, your Spicetify version and what you did. Spotify updates can break extensions, so the version matters.

All three extensions were tested on Windows 11 with Spotify 1.3.14 and Spicetify 2.46.7. Swipe Feed has nothing in it that needs Windows, but it hasn't been tried on macOS or Linux yet.

Want to fix something yourself? See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Not made by or connected to Spotify.
