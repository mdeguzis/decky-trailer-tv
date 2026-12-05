# Trailer TV

Brings back the old SteamOS "Trailer TV" feature. When your Steam Deck or PC goes idle,
it plays random game trailers from the Steam store instead of showing a blank screen.

Designed for living-room or docked game mode. If your Deck is plugged into a TV, the TV
handles its own display. The plugin just keeps playing trailers until you press a button.

## Features

- Plays real game trailers from the Steam store when your Deck or PC sits idle, instead of a blank screen
- Pick the source: Latest, Popular, Trending, Random, Tags (any of up to 10 Steam tags), or For you (your wishlist plus games you own and have barely played)
- Respects your Steam Deck lock screen. With a Security PIN set, waking out of Trailer TV locks the Deck and asks for the PIN before your library shows up
- Audio off by default, with a toggle when you want sound
- Works docked to a TV or handheld

## Requirements

- [Decky Loader](https://decky.xyz) installed
- Network connection (trailers stream from Steam's servers)

## Usage

1. Install via the releases page ZIP (latest) for the first time. After this, you can use the built-in updater
2. The screensaver activates after your configured idle time
3. Press B (or X, Y or Escape) to close it. While the player controls are up, the first B only puts them away. X pauses instead when Button shortcuts is on. The D-pad, A or a touch brings up the player
   controls (store, wishlist, previous, pause, next), which fade out again after a few
   seconds. "Player controls when idle" in the Quick Access panel picks Hide, Fade or Stay visible.
   The store button opens the game's store page over the screensaver, and B from there goes back
   to the same trailer where it left off (with a Steam PIN set, it locks and closes instead). For a
   game already in your library, the wishlist bookmark becomes a library button (three bars) that
   opens the game's library page the same way
4. Use the Quick Access Menu (QAM) to change the trailer source, audio, and idle timeout

## Settings

| Setting | Description |
|---|---|
| Enabled | Master on/off toggle |
| Trailers | Source: Latest, Popular, Trending, Random, Tags, or For you. Tags opens a picker for up to 10 Steam tags; For you uses your public wishlist and owned games played under an hour |
| Play audio | Muted by default (a screensaver probably should not blare). On the player, D-pad up or down changes the volume and shows a small slider without bringing up the controls. The speaker button or a click of the right stick (R3) mutes or unmutes, and R3 flashes a speaker icon in the corner |
| Start after idle | 0 follows Steam's dim timeout. Otherwise 5 to 60 minutes |
| Button shortcuts | Settings > Player. Off by default. L1 or L2 plays the previous trailer, R1 or R2 the next, and X pauses or plays instead of closing the screensaver. They work without bringing up the controls |
| Show review rating | Settings > Player. Off by default. Steam's overall user review rating, like Very Positive (92%), in small blue text above the game title. It comes up with the player controls, and Review rating when idle picks whether it then hides, fades or stays |
| Show up next | Settings > Player. Off by default. The next game's name in the same blue text, just above the player controls. "Info text size" picks Small, Medium (default) or Large for both |

## Content controls

Settings > Content controls decides what can play, using the same five content warnings
as Steam's Mature Content preferences. Like Steam, only General Mature Content is shown
by default, and the first time Trailer TV runs it copies your Steam store preferences
(Account > Preferences). You can change any box afterwards; a status line says whether
the boxes match Steam, are your own choices or are the defaults, and "Use my Steam store
preferences" and "Reset to defaults" put them back. It
also skips games the community tagged Sexual Content, Nudity or Hentai, and keeps those
tags out of the tag picker. Family-friendly hides everything, skips games rated ESRB M or
AO and PEGI 16 or 18, and only plays trailers Steam marks as suitable for all ages.

## Steam's own screensaver

The October 13, 2026 Steam client added a built-in screensaver (it showed up in the
September 9 beta first). It starts off the same idle timer as Trailer TV, so the two
can't share the screen. While it's on for the power source you're using, the Quick Access
panel and the Settings page show a note explaining how to turn it off: open Settings > Power
and set "Start screensaver after" to Disabled under both "When On Battery and Idle" and
"When Plugged In and Idle".

## Lock screen

Trailer TV respects your Steam Deck lock screen setting. If you have a PIN set under Steam
Settings > Security, waking out of the screensaver locks the Deck and shows the PIN prompt
before anyone reaches your library. It works like waking from sleep with a PIN set, so
leaving trailers running somewhere public does not hand over your session.

With no PIN set, dismissing the screensaver drops you back to your library.

## Known limitations

Screen dim on Steam Deck: while a trailer plays, the Deck still dims its own screen after
the idle timeout. That dim is gamescope (the Deck's compositor) lowering the backlight on
its own timer, and a plugin cannot override it. The input nudge, brightness write-back, the
Steam dim setting, and the browser wake lock were all tried, and none of them stop it. The
full write-up is in docs/dim-prevention-attempts.md.

It does not matter for the docked setup the plugin targets. With the Deck connected to a TV,
the TV drives its own display and the trailers keep playing there. Only the Deck's own panel
dims, and you are looking at the TV.

## How it works

On idle, the plugin opens a fullscreen player and streams HLS trailers via hls.js. It
pulls from Steam's featured categories (top sellers, new releases, specials) and builds
the playlist in the background so playback starts right away. New trailers get added as
they load. When the player loops through everything, it fetches a fresh batch.

## Updates

Open the QAM, tap "Settings / Updates", and check for updates there. No file management
needed.

## License

GPL-3.0-or-later
