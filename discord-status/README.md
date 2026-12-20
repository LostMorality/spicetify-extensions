# Discord Status

Shows what you're playing on your Discord profile, and says when you're browsing the [Swipe Feed](https://github.com/LostMorality/spicetify-extensions#swipe-feed). Windows only.

## Setup

1. Install the extension ([how](https://github.com/LostMorality/spicetify-extensions#install)).
2. Press the new **Discord Status** button at the top of Spotify, then **Get the helper**.
3. Open `DiscordStatus.exe` once. It installs itself and starts with Windows from then on.
4. Seeing two Spotify cards? In Discord, open Settings → Connections and turn off **Display Spotify as your status**.

The helper isn't code-signed, so Windows may warn you the first time. If you'd rather not run a download, [build it yourself](#building-the-helper).

## What others see

- The cover, song, artists, album and a time bar. The song, artist and cover are links.
- A **Play on Spotify** button.
- **Browsing the Swipe Feed** with the hashtag and the song you stopped at, while the feed is open.

Nothing is shown while the music is paused, during ads, or in a private session.

## Settings

| Setting | Does |
| --- | --- |
| Show on Discord | Turns the status on or off |
| Swipe Feed | Says when you browse the Swipe Feed |
| Paused songs | Keeps the song up while it's paused |
| Play button | Adds the **Play on Spotify** button |
| Under your name | What the member list shows: the song, the artist or just Spotify |

The menu also shows the card as it is right now.

## Why does it need a helper?

Discord only takes a status from programs on your PC, and an extension inside Spotify can't reach it. The helper passes the card on.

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

## Building the helper

You need CMake 3.20 or newer and either Visual Studio or MinGW-w64.

```
cmake -S discord-status/helper -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release
```
