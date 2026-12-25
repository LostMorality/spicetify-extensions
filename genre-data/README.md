# Genres of the artists

`artists.txt` says which genres an artist is known for. Song Genres, Discover Feed and Wallpaper Studio load it once and look the artist up in it, on your computer. No names or IDs are sent.

| Where the genres come from | License of the original |
| --- | --- |
| [MusicBrainz](https://musicbrainz.org), where users vote for them | [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/) |
| [Discogs](https://www.discogs.com), for artists without genres at MusicBrainz: the styles its users give to the releases | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

**License of this file:** [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), not the MIT license of the code. You may use and share it with credit to MusicBrainz, not commercially, and under the same license.

**Changes made:** only artists with a Spotify link at MusicBrainz, up to six genres each, and the votes or releases rounded to nine steps. Some Discogs styles are renamed to the usual genre names, and the ones that name no kind of music are left out.

## Making a new one

1. Download `artist.tar.xz` from the JSON data dumps of [MetaBrainz](https://metabrainz.org/datasets) and the newest `discogs_…_masters.xml.gz` from [Discogs](https://data.discogs.com). Rename that one to `masters.xml.gz`.
2. Run this in this folder. It needs Node 18 or newer, tar and xz:

```
tar -xOf artist.tar.xz mbdump/artist | DISCOGS=masters.xml.gz node build-artists.mjs
```
