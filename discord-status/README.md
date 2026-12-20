# Discord Status

Shows the song you're playing on your Discord profile, and tells your friends when you're browsing the [Swipe Feed](https://github.com/LostMorality/spicetify-extensions/tree/main/swipe-feed). For Windows.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status.png" alt="The Discord Status menu next to the cards your friends see" width="760"></p>

## What you get

- **A full song card:** cover, song, artists, album and a time bar
- **Links** on the song, artist and cover
- **A Play on Spotify button** for your friends
- **A Swipe Feed card** while you look for new music
- **Private when you are:** nothing shows in a private session
- **A live preview** of your card in the menu

## Your song on Discord

Friends see what's on and how far along it is, and can open the song from your profile. Nothing shows during ads or while the music is paused, unless you turn on **Paused songs**.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-song.png" alt="The song card on Discord" width="760"></p>

## While you swipe

With the [Swipe Feed](https://github.com/LostMorality/spicetify-extensions/tree/main/swipe-feed) open, the card changes to **Browsing the Swipe Feed**, with the song you stopped at and its hashtag. The two extensions are separate, and this one works fine without the other.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-feed.png" alt="The Swipe Feed card on Discord" width="760"></p>

## The menu

Press the **Discord Status** button at the top of Spotify. The card in the menu is the one others see right now.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-menu.png" alt="The Discord Status menu" width="760"></p>

| Setting | Does |
| --- | --- |
| Show on Discord | Turns the status on or off |
| Swipe Feed | Says when you browse the Swipe Feed |
| Paused songs | Keeps the song up while it's paused |
| Play button | Adds the **Play on Spotify** button |
| Under your name | What the member list shows: the song, the artist or just Spotify |

## Setup

Spotify can't reach Discord by itself, so this needs a small Windows program. You only do this once:

1. Install the extension and press the new **Discord Status** button.
2. Press **Get the helper**.
3. Open `DiscordStatus.exe`. It installs itself and starts with Windows from then on.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/discord-status-setup.png" alt="The Get the helper button in the Discord Status menu" width="760"></p>

**Seeing two Spotify cards?** In Discord, open Settings → Connections and turn off **Display Spotify as your status**.

The helper isn't code-signed, so Windows may warn you the first time. If you'd rather not run a download, [build it yourself](https://github.com/LostMorality/spicetify-extensions/tree/main/discord-status#building-the-helper).

## What the helper does on your PC

- It never signs in to Discord, and it can't see your account, messages or password.
- It makes no internet connections. The extension talks to it on your own PC (`127.0.0.1`, port 47923, 47924 or 47925), and requests from websites are refused.
- It needs no administrator rights.
- When Spotify closes, it takes the status away.

## Limits

- Discord has to be the desktop app, not the website.
- With two Discord apps open, the first one that answers gets the status.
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
