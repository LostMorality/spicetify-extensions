# Discord Status

Shows the song you're playing on your Discord profile, and tells your friends when you're browsing the [Discover Feed](https://github.com/LostMorality/spicetify-extensions/tree/main/swipe-feed). For Windows.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status.png" alt="The Discord Status menu next to the cards your friends see" width="760"></p>

## What you get

- **A full song card:** cover, song, artists, album and a time bar
- **Links** on the song, artist and cover
- **A Play on Spotify button** for your friends
- **A Discover Feed card** while you look for new music
- **Private when you are:** nothing shows in a private session
- **A live preview** of your card in the menu

## Your song on Discord

Friends see what's on and how far along it is, and can open the song from your profile. Nothing shows during ads or while the music is paused, unless you turn on **Paused songs**.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-song.png" alt="The song card on Discord" width="760"></p>

## While you swipe

With the [Discover Feed](https://github.com/LostMorality/spicetify-extensions/tree/main/swipe-feed) open, the card changes to **Browsing the Discover Feed**, with the song you stopped at and its hashtag. The two extensions are separate, and this one works fine without the other.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-feed.png" alt="The Discover Feed card on Discord" width="760"></p>

## The menu

Press the **Discord Status** button at the top of Spotify. The card in the menu is the one others see right now.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-menu.png" alt="The Discord Status menu" width="760"></p>

| Setting | Does |
| --- | --- |
| Show on Discord | Turns the status on or off |
| Discover Feed | Says when you browse the Discover Feed |
| Paused songs | Keeps the song up while it's paused |
| Play button | Adds the **Play on Spotify** button |
| Under your name | What the member list shows: the song, the artist or just Spotify |

## Setup

Spotify can't reach Discord by itself, so this needs a small Windows program. You only do this once:

1. Install the extension in the Marketplace and reload Spotify when it asks. The helper then downloads by itself in your browser.
2. Open `DiscordStatus.exe`.

That's all. It installs itself, starts with Windows from then on, and Spotify tells you when it's ready.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-setup.png" alt="The Discord Status menu while it sets itself up" width="760"></p>

**Seeing two Spotify cards?** In Discord, open Settings → Connections and turn off **Display Spotify as your status**.

The download only starts by itself once. If you missed it, press the **Discord Status** button and download it from there.

The helper isn't code-signed, so Windows may warn you the first time. Press **More info**, then **Run anyway**. If you'd rather not run a download, [build it yourself](https://github.com/LostMorality/spicetify-extensions/tree/main/discord-status#building-the-helper).

## What the helper does on your PC

- It never signs in to Discord, and it can't see your account, messages or password.
- It makes no internet connections. The extension talks to it on your own PC (`127.0.0.1`, port 47923, 47924 or 47925), and requests from websites are refused.
- It needs no administrator rights.
- When Spotify closes, it takes the status away.

## Limits

- Discord has to be the desktop app, not the website.
- With two Discord apps open, only one shows the status. Close that one and it moves to the other by itself.
- Discord only takes a few changes every 20 seconds, so fast skipping shows up a little later.

## Removing it

Remove the extension in the Marketplace, then uninstall **Discord Status for Spotify (helper)** in Windows Settings under Apps.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · [Report a problem](https://github.com/LostMorality/spicetify-extensions/issues)

## Building the helper

You need a recent CMake and either Visual Studio or MinGW-w64.

```
cmake -S discord-status/helper -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release
```

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Runs on [Spicetify](https://github.com/spicetify/cli).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify or Discord.
