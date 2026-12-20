# Spicetify extensions

Extra features and a theme for the Spotify desktop app. Free, and made to look like Spotify built them.

You need [Spicetify](https://spicetify.app), the mod that lets Spotify run extensions.

**[Install](#install)** · **[Extensions](#extensions-at-a-glance)** · **[Updating and removing](#updating-and-removing)** · **[Issues](#issues)** · **[License](#license)**

---

## Extensions at a glance

| Extension | What it does | Works on |
|---|---|---|
| [Discover Feed](#discover-feed) | Find new music by swiping through short previews, or look up any genre. | Windows, macOS, Linux |
| [Volume Boost](#volume-boost) | Lets Spotify's volume bar go up to 200%, without crackling. | Windows |
| [Discord Status](#discord-status) | Shows your song on Discord, and when you browse the Discover Feed. | Windows |
| [Wallpaper Studio](#wallpaper-studio) (theme) | Your own picture, GIF or video as Spotify's theme. Everything can be changed. | Windows, macOS, Linux |

---

## Discover Feed

<img src="screenshots/swipe-feed.webp" alt="Swiping through songs and hashtags in Discover Feed" width="420">

The hashtag feed from your phone, on your computer. You hear a short preview of one song at a time and swipe on when it isn't for you.

- **Find it:** press the **Discover Feed** button at the top of Spotify. Or right-click a song, artist, album or playlist and pick **Open Discover Feed**.
- **Next song:** scroll, or press <kbd>↓</kbd>.
- **Next hashtag:** press <kbd>→</kbd>.
- **More like this:** press <kbd>E</kbd> for songs by the artist, similar artists or similar songs.
- **New songs each time:** songs you already swiped past wait until a feed has nothing new left.
- **Look up a genre:** press <kbd>G</kbd> and start typing. Pick one to hear its songs.
- **Go back to a song:** press <kbd>H</kbd> for the last 100 songs you swiped to.
- **Repeat:** a preview keeps playing until you swipe. Press <kbd>R</kbd> to let the feed move on by itself.
- **Like a song:** press the **+**, or <kbd>L</kbd>. Press it again to unlike it.

<img src="screenshots/swipe-feed-genres.png" alt="Searching for a genre in the feed" width="600">

[Everything it does, with pictures](swipe-feed/README.md)

---

## Volume Boost

<img src="screenshots/volume-boost.webp" alt="Dragging Spotify's volume bar past 100%" width="420">

Spotify's own volume bar just keeps going. You pick where it ends: 125%, 150% or 200%.

- **Find it:** press the **Volume Boost** button next to the volume bar.
- **Use it:** drag the volume bar as usual. It catches at 100%, so you don't go over by accident.
- **No crackling:** loud parts are held just under the limit.
- **One extra step:** it needs a small Windows program, because Spotify can't go past 100% by itself. It downloads by itself after you install the extension. Open the file once and you're done. It isn't code-signed, so Windows may warn you about it the first time.

[Everything it does, with pictures](volume-boost/README.md)

---

## Discord Status

<img src="screenshots/discord-status.png" alt="The Discord Status menu, and how a song and the Discover Feed look on Discord" width="600">

Your friends see the cover, song, artists and a time bar on your Discord profile, and can open the song from there.

- **Find it:** press the **Discord Status** button at the top of Spotify.
- **Discover Feed:** while you swipe, it says **Browsing the Discover Feed** with the song you stopped at.
- **Private when you are:** nothing shows in a private session, and paused songs are hidden unless you turn them on.
- **One extra step:** it needs a small Windows program, because Spotify can't reach Discord by itself. It downloads by itself after you install the extension. Open the file once and you're done. It isn't code-signed, so Windows may warn you about it the first time.

[Everything it does, with pictures](discord-status/README.md)

---

## Wallpaper Studio

<img src="screenshots/wallpaper-studio-looks.png" alt="Spotify with five different wallpapers" width="600">

A theme you make yourself. Add a picture, GIF or WebM video, and the rest of Spotify matches it.

- **Find it:** press the **Wallpaper Studio** button at the top of Spotify.
- **Add a picture:** press **Add pictures**, or drop one on the open menu. It's fitted to your window for you.
- **Make it yours:** fourteen presets set everything up in one click, ten of them made from the album cover and its colors, then there are sliders for blur, frosted glass, corners and more.
- **Colors of the album:** Spotify changes color with every song.
- **Visualizers:** bars, blocks, a wave, a ring or sparks that move with the beat.
- **Easter eggs and holidays:** a lightsaber as your song bar, snow at Christmas, fireworks at New Year.
- **Rules:** give a genre, mood, artist, playlist or time of day its own pictures and look.
- **Share it:** save your look as one file and send it to a friend.

<img src="screenshots/wallpaper-studio-visualizer.png" alt="Rainbow bars moving behind Spotify" width="600">

[Everything it does, with pictures](wallpaper-studio/README.md)

---

## Install

1. Install [Spicetify](https://spicetify.app) with its Marketplace.
2. Open **Marketplace** in Spotify.
3. Find the extension and press install. Wallpaper Studio is under **Themes**. The search box only looks through the cards already on the page, so if nothing comes up, sort by **Last Updated** or scroll down first.

<details>
<summary><b>Install by hand</b></summary>

1. Download [`swipeFeed.js`](swipe-feed/swipeFeed.js), [`volumeBoost.js`](volume-boost/volumeBoost.js) or [`discordStatus.js`](discord-status/discordStatus.js).
2. Put it in Spicetify's `Extensions` folder: `%appdata%\spicetify\Extensions` on Windows, `~/.config/spicetify/Extensions` on macOS and Linux.
3. Open a terminal and run these, with the name of the file you downloaded:

```
spicetify config extensions swipeFeed.js
spicetify apply
```

For Wallpaper Studio:

1. Make a folder named `WallpaperStudio` in Spicetify's `Themes` folder, next to `Extensions`.
2. Put [`user.css`](wallpaper-studio/user.css), [`color.ini`](wallpaper-studio/color.ini) and [`wallpaperStudio.js`](wallpaper-studio/wallpaperStudio.js) in it, and rename the last one to `theme.js`.
3. Run these:

```
spicetify config current_theme WallpaperStudio color_scheme Studio inject_css 1 inject_theme_js 1 replace_colors 1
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

**All your extensions and the Marketplace are gone after starting Spotify?** Close Spotify and open it again. Spicetify itself sometimes fails to start, and that happens without these extensions too.

[Open an issue](https://github.com/LostMorality/spicetify-extensions/issues) and say what you did and what went wrong.

Everything here was tested on Windows 11. Discover Feed and Wallpaper Studio have nothing in them that needs Windows, but they haven't been tried on macOS or Linux yet.

Want to fix something yourself? See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops**

Runs on [Spicetify](https://github.com/spicetify/cli), and installs from the [Spicetify Marketplace](https://github.com/spicetify/marketplace).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify or Discord.
