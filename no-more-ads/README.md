# No More Ads

Stops the ads between songs, and the banners and ad cards inside Spotify.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/no-more-ads-menu.png" alt="The No More Ads menu" width="760"></p>

> **Good to know first:** Spotify's rules don't allow ad blockers, and Spotify can suspend accounts that use one. That's true for every ad blocker. Use this at your own risk.

## What you get

- **No ads between songs**, because they're stopped before they play
- **No banners or ad cards** on Home, in playlists or next to the song
- **No Premium offers**, if you don't want to see them
- **A backup plan:** if an ad starts anyway, it's muted, and your volume comes back with the next song. Spotify doesn't let anyone skip an ad that is already playing, so you get a short silence instead
- **A menu that tells you what works**, so you don't have to guess after a Spotify update

There is nothing to set up. Install it and it's on.

## The menu

Press the **No More Ads** button at the top of Spotify.

| Setting | Does |
| --- | --- |
| Block ads | Turns all blocking on or off |
| Hide Premium offers | Hides the Upgrade button and the offers that pop up |
| Mute missed ads | If an ad plays anyway, it's silent until it ends |

The table under it shows what is blocked, and how many ads were stopped since Spotify started. If something doesn't work, press **Copy report**. The report only has version numbers and which parts work, nothing about you or your music.

Ads come back fully after you turn blocking off and restart Spotify.

## What it doesn't do

- It doesn't give you Premium. Spotify still sees your account as what it is, and only the ads are turned off.
- It leaves podcasts alone. Ads that hosts read out, or that are part of an episode, still play.
- It only works in Spotify on this computer, not on your phone or a speaker you picked with Spotify Connect.

## How it works

Spotify keeps a schedule that decides when the next ad is due, and a list of places an ad can go. The extension stops the schedule, so no ad comes due, and it asks Spotify to close those places. Newer versions of Spotify keep them open, so the extension watches them and clears an ad that arrives there. It also turns off the players for ads and hides the ad cards on the page. Each part works without the others, so a Spotify update that breaks one of them doesn't bring all the ads back.

It makes no internet connections for the blocking. Only the update check goes online: it asks GitHub if there is a newer version, or jsDelivr, which hosts a copy of the files.

## Other ad blockers

One is enough. If you have another one installed, such as Adblockify, the menu tells you, and you can remove either of them.

## Removing it

Turn **Block ads** off first, so everything goes back to how it was. Then remove the extension in the Marketplace, close Spotify and open it again.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · Something wrong? Press **Copy report** in the menu and send it to **nolifepops** on Discord

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Learned from three open source ad blockers, all under the MIT License:

- [Adblockify](https://github.com/rxri/spicetify-extensions) by rxri and CharlieS1103
- [AdBlockee](https://github.com/LennonAmos/AdBlockee-Spicetify) by LennonAmos
- [Adblock Lite](https://github.com/10k-Reaper/spicetify-extensions) by 10k-Reaper

Runs on [Spicetify](https://github.com/spicetify/cli).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify.
