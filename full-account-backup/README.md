# Full Account Backup

Saves your whole Spotify account to a file on your computer, and brings it back when you need it. Also into a brand new account.

<p align="center"><img src="https://raw.githubusercontent.com/LostMorality/spicetify-extensions/main/screenshots/full-account-backup-menu.png" alt="Picking what to back up, and restoring a backup" width="760"></p>

## What you get

- **Everything in one file:** your library, your profile and your Spotify settings
- **You pick:** every part has its own tick box, when you save and when you restore
- **Moves to a new account:** save, sign in to the new account, restore
- **Your playlists are safe:** restoring adds what is missing and never deletes a song or a playlist
- **Spreadsheets too:** CSV files for Excel and Google Sheets, or a plain list of songs

| Part | What is saved |
| --- | --- |
| Playlists | The ones you made and the ones you saved, with folders (empty ones too), descriptions and your own covers |
| Library | Liked Songs, albums, artists, podcasts and saved episodes |
| Profile | Your name and your picture |
| People you follow | Friends and other profiles |
| Taste | Blocked artists, what you excluded from your taste profile, and saved concerts |
| Spotify settings | Music quality, language, autoplay, volume level and the others on the settings page |
| Equalizer | On or off, and every band |

It saves the lists, not the music. To hear the songs you still need Spotify.

## Backing up

Click your picture at the top right of Spotify, pick **Full Account Backup**, and press **Save backup**. Everything is ticked at the start, so untick what you don't want. For a single playlist, right-click it and pick **Back up playlist**.

| Setting | Does |
| --- | --- |
| Full backup | One file with everything you ticked. The only one with your profile and settings in it |
| Spreadsheet | A CSV file for each list, with song, artist, album, length and more |
| Text list | The songs as plain text, to read or to paste somewhere |
| Playlist covers | Also saves the pictures you gave your own playlists. Makes the file bigger. Default is on |
| Add ISRC codes | Adds the code each recording has everywhere, so other music services find the exact song. Takes longer. Default is off |

With several spreadsheets or text lists you get one ZIP file with all of them in it.

## Restoring

Open the **Restore** tab, press **Choose file** and pick your backup. Tick what you want back and press **Restore**. At the end you see what was added and what was already there.

| In your backup | What happens |
| --- | --- |
| A playlist of yours you still have | Only the missing songs are added |
| A playlist of yours that is gone, or is in your old account | It's made again, with its description and folder |
| Someone else's playlist | It's followed again. If it no longer exists, you get your own copy |
| Liked Songs, albums, artists, podcasts, episodes | Only what is missing is added |
| People you follow, blocked artists, concerts | Only what is missing is added |
| Profile name and picture, settings, equalizer | Replaced by the ones in your backup. Untick them to keep what you have now |

CSV files work too, if they have a column with the Spotify address of each song. The ones from Exportify do. A file with a playlist becomes a playlist with the name of the file, and `Liked Songs.csv` goes back into your Liked Songs.

## Moving to a new account

1. In the old account, save a **Full backup** with everything ticked.
2. Open the file once in the **Restore** tab and look if everything is there. Nothing changes until you press **Restore**.
3. Sign in to the new account, choose the file and press **Restore**.
4. Restart Spotify, because some settings need that.

Do this before you delete the old account. Playlists you saved from other people are followed again. The ones you made disappear with the old account, so they are made again as new playlists.

## Good to know

- These can't be moved: your email and password, your plan, your listening history, your followers, who else can edit a playlist, and what you pinned.
- Your password and the proxy, storage and private session settings are never put in the file.
- Some settings depend on your computer and your plan. You see how many weren't available.
- Restored songs, albums, artists and podcasts keep the order and the dates they had. Songs inside a playlist that is made again keep their order, but get today's date. If the playlist is still there, only the missing songs are added, at its end.
- Songs Spotify has removed can't be added again. You see how many there were.

## Privacy

The backup is made on your computer and saved there. It has your profile, your playlists and the names of people you follow in it, so think about who you send it to. What it reads and restores only goes between your computer and Spotify. The update check asks GitHub if there is a newer version, or jsDelivr, which hosts a copy of the files.

## Help

[Installing and removing](https://github.com/LostMorality/spicetify-extensions#install) · Something wrong? Write to **nolifepops** on Discord

## Credits

Made by **Pops** · [GitHub](https://github.com/LostMorality) · Discord: **nolifepops** · [More extensions](https://github.com/LostMorality/spicetify-extensions)

Runs on [Spicetify](https://github.com/spicetify/cli). The spreadsheets use the column names of [Exportify](https://github.com/pavelkomarov/exportify).

## License

Copyright (c) 2026 Pops. Free to use, change and share under the [MIT License](https://github.com/LostMorality/spicetify-extensions/blob/main/LICENSE), as long as the copyright notice stays in.

Not made by or connected to Spotify.
