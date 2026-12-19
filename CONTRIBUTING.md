# Contributing

Bug reports and fixes are welcome. For a new feature, open an issue first so we can agree on it before you spend time on it.

## Working on an extension

Each extension is one plain JavaScript file with no build step. Copy it to Spicetify's `Extensions` folder, enable it and run `spicetify apply`. `spicetify watch -e` reloads Spotify when the file changes.

The Volume Boost helper is C++20. Building it is covered in its [README](volume-boost/README.md#building-the-helper).

## Before you open a pull request

- One fix or feature per pull request.
- Try it in Spotify, and say which Spotify and Spicetify versions you used.
- Check that turning the extension off leaves Spotify as it was.
- If you changed `limiter.hpp`, run the limiter test.
- If it changes how something looks, add a picture.
