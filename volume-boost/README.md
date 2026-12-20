# Volume Boost

Takes Spotify's own volume bar past 100%, up to 200%, without crackling. For Windows.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/volume-boost.webp" alt="Dragging Spotify's volume bar past 100%" width="420"></p>

## What you get

- **Spotify's own volume bar goes further**, so there is no second slider to learn
- **You pick where it ends:** 125%, 150% or 200%
- **No crackling**, because loud parts are held just under the limit
- **A catch at 100%**, so you don't go over by accident
- **Only Spotify gets louder**, your other programs stay as they are

## The volume bar

Drag it, scroll on it, or use the arrow keys. To set an exact volume, click the number and type one. The small mark shows where 100% is.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/volume-boost-bar.png" alt="The volume bar at 150%, with a mark at 100%" width="760"></p>

## The menu

Press the **Volume Boost** button next to the volume bar, or right-click the bar. In a narrow window the button hides to leave room for the bar, so use right-click there.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/volume-boost-menu.png" alt="The Volume Boost menu" width="760"></p>

| Setting | Does |
| --- | --- |
| Boost past 100% | Turns the boost on or off |
| Boosted volume bar | Puts the boost in Spotify's own bar. When off, the slider is in the menu |
| Maximum | Where the bar ends: 125%, 150% or 200% |

Restarting Spotify takes a boosted volume back to 100%.

## Setup

Spotify can't go past 100% by itself, so this needs a small Windows program. You only do this once:

1. Install the extension and press the new **Volume Boost** button.
2. Press **Get the helper**.
3. Open `VolumeBoost.exe`. It installs itself and starts with Windows from then on.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/volume-boost-setup.png" alt="The Get the helper button in the Volume Boost menu" width="760"></p>

The helper isn't code-signed, so Windows may warn you the first time. If you'd rather not run a download, [build it yourself](https://github.com/LostMorality/spicetify-extensions/tree/main/volume-boost#building-the-helper).

## How it stays clean

Turning music up normally makes the loud parts crackle. The helper watches the sound a few milliseconds ahead and holds those parts just under the limit. Quiet songs get a lot louder. Songs that are already loud get fuller more than louder, which is also why the maximum is 200%.

Up to 100%, you're using Spotify's normal volume and the helper stays out of it.

## What the helper does on your PC

- It only listens to Spotify's sound, and it never records or saves it.
- It makes no internet connections. The extension talks to it on your own PC (`127.0.0.1`, port 47913, 47914 or 47915), and requests from websites are refused.
- It needs no administrator rights.
- If Spotify or the helper crashes, Spotify's volume in the Windows mixer is put back.

## Limits

- It only boosts sound played on this PC, not on a phone or speaker you picked with Spotify Connect.
- Works on Windows 11 and on an up-to-date Windows 10. Tested on Windows 11.

## Removing it

Remove the extension in the Marketplace, then uninstall **Volume Boost for Spotify (helper)** in Windows Settings under Apps.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · [Report a problem](https://github.com/LostMorality/spicetify-extensions/issues)

## Building the helper

You need a recent CMake and either Visual Studio or MinGW-w64.

```
cmake -S volume-boost/helper -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release
```
