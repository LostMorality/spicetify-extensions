# Volume Boost

Takes Spotify's own volume bar past 100%, up to 200%, without crackling. Windows only.

<img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/volume-boost.webp" alt="Dragging Spotify's volume bar past 100%" width="420">

## Setup

1. Install the extension ([how](https://github.com/LostMorality/spicetify-extensions#install)).
2. Press the new **Volume Boost** button next to the volume bar, then **Get the helper**.
3. Open `VolumeBoost.exe` once. It installs itself and starts with Windows from then on.

The helper isn't code-signed, so Windows may warn you the first time. If you'd rather not run a download, [build it yourself](#building-the-helper).

## Using it

Drag the volume bar, scroll on it, use the arrow keys, or click the number and type a percentage. There is a mark at 100%, and the bar catches there so you don't go over by accident.

The **Volume Boost** menu has the rest. You can also open it by right-clicking the volume bar, which helps in a narrow window, where the button hides to leave room for the bar:

| Setting | Does |
| --- | --- |
| Boost past 100% | Turns the boost on or off |
| Boosted volume bar | Puts the boost in Spotify's own bar. When off, the slider is in the menu |
| Maximum | Where the bar ends: 125%, 150% or 200% |

Restarting Spotify takes a boosted volume back to 100%.

## Why does it need a helper?

Spotify can't play louder than 100%, and an extension can't reach the sound itself. The helper takes Spotify's sound, makes it louder and plays it on the same device. Other programs are not touched.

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

## Building the helper

You need a recent CMake and either Visual Studio or MinGW-w64.

```
cmake -S volume-boost/helper -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release
```
