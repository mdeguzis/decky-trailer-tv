# Trailer TV

Brings back the old SteamOS "Trailer TV" feature. When your Steam Deck or PC goes idle,
it plays random game trailers from the Steam store instead of showing a blank screen.

Designed for living-room or docked game mode. If your Deck is plugged into a TV, the TV
handles its own display. The plugin just keeps playing trailers until you press a button.

The [user guide](https://github.com/mdeguzis/decky-trailer-tv/wiki/User-Guide) on the wiki walks
through the player, the controls and every setting, with screenshots.

![A trailer playing: the game title with a library icon, platform icons and the review rating in the corner](docs/images/playing.png)

![The control bar: previous, pause, next, time code, progress, volume, skip, Store and library](docs/images/controls.png)

## Features

- Plays real game trailers from the Steam store when your Deck or PC sits idle, instead of a blank screen
- Pick the source: Latest, Popular, Trending, Random, Tags (any of up to 10 Steam tags), For you (your wishlist plus games you own and have barely played), Wishlist, DLC (expansions you don't have yet for games you own), Most wishlisted (Steam's most wishlisted upcoming games), The Game Awards (every game on this year's Game Awards page on Steam), or Steam sales (a different sale Steam is featuring each time)
- Player controls work like Steam's own video player: a thin bar along the bottom with previous, pause, next, the time code and a progress bar, which hides after a few seconds
- The game title sits in the bottom left with Steam's review rating under it, and an icon tells you at a glance whether the game is already in your library (three bars) or on your wishlist (bookmark)
- Open the game's store page or your library page right from the player, or add it to your wishlist. B brings you back to the same trailer where it left off
- Optional button shortcuts you can remap: L1 and R1 skip, L2 and R2 jump 10 seconds, X pauses, Y puts the game on your wishlist or takes it off, and clicking the right stick mutes
- The volume slider can drive the trailer's own volume or Steam's system volume, and Steam's menu sounds can be muted while it plays
- Content controls that follow your Steam store preferences, plus a Family-friendly mode
- Respects your Steam Deck lock screen. With a Security PIN set, waking out of Trailer TV locks the Deck and asks for the PIN before your library shows up
- Audio off by default, with a toggle when you want sound
- Works docked to a TV or handheld

## Requirements

- [Decky Loader](https://decky.xyz) installed
- Network connection (trailers stream from Steam's servers)

## Usage

1. Install via the releases page ZIP (latest) for the first time. After this, you can use the built-in updater
2. The screensaver activates after your configured idle time
3. Press B twice to close it: the first press shows "Press B again to exit" in the top right for a few seconds (and puts the player controls away if they're up), and the second closes it. X, Y, Menu and Escape close it straight away, unless a hotkey uses that button. The D-pad, A or a touch brings up the player
   controls, which hide again after a few seconds. Like Steam's own video player they sit in a
   thin bar along the bottom: previous, pause, next, the time code, a progress bar you can tap, the
   speaker, and Store and wishlist at the right end. When the controls go away, the
   game title takes their place in the bottom left corner, with the review rating just under it.
   On the D-pad, left and right move along the bar and up and down change the volume.
   The store button opens the game's store page over the screensaver, and B from there goes back
   to the same trailer where it left off (with a Steam PIN set, it locks and closes instead). For a
   game already in your library, the wishlist bookmark becomes a library button (three bars) that
   opens the game's library page the same way
4. Use the Quick Access Menu (QAM) to change the trailer source, audio, and idle timeout

## Settings

| Setting | Description |
|---|---|
| Enabled | Master on/off toggle |
| Trailers | Settings > Content, or the QAM. Source: Latest, Popular, Trending, Random, Tags, For you, Wishlist, DLC, Most wishlisted, The Game Awards or Steam sales. Tags opens a picker for up to 10 Steam tags; For you uses your wishlist and owned games played under an hour; DLC plays DLC you don't own yet for games you do (the store's DLC lists are looked up a few dozen games at a time and remembered for a week, so a big library fills in over a few builds) |
| Play audio | Muted by default (a screensaver probably should not blare). On the player, D-pad up or down changes the volume and shows a small slider without bringing up the controls. The icon at the top of the slider shows which volume it is: film for the trailer's own, a speaker for Steam's system volume. The Deck's volume buttons bring up the same slider with the system level, since Steam's own volume display is hidden under the player. The speaker button or a click of the right stick (R3) mutes or unmutes, and R3 flashes a speaker icon in the corner |
| Start after idle | 0 follows Steam's dim timeout. Otherwise 5 to 60 minutes |
| Button shortcuts | Settings > Controls. Off by default. L1 plays the previous trailer and R1 the next, L2 and R2 jump back or forward 10 seconds, X pauses or plays, and Y puts the game on your wishlist or takes it off (games you own just get a note). "Customize hotkeys" lists every action: select one and press the button you want for it, or clear it. Any button that reaches the player works, including a trackpad click on the Deck, so what you can use depends on the controller. A, B and the D-pad stay the player's. Pause and seek bring the controls up for a moment so you can see the time code and progress, and a pause keeps them up for 5 seconds. Skipping with L1 or R1 doesn't, since Steam's screenshot shortcut uses the same buttons |
| Volume controls system volume | Settings > Controls. Off by default. D-pad up and down on the player change Steam's system volume instead of the trailer's own, and the slider follows the Deck's volume buttons |
| Mute navigation sounds | Settings > Controls. Off by default. Steam's menu sounds go quiet while the screensaver plays and come back when it closes. Your Steam UI sounds setting isn't changed |
| Show library and wishlist icon | Settings > Player. On by default. A small icon before the game title: three bars if the game is in your library, a bookmark if it's on your wishlist. It hides with the title while the controls are up |
| Show review rating | Settings > Player. On by default. Steam's overall user review rating, like Very Positive (92%), in small blue text just under the game title while the player controls are away |
| Show platforms | Settings > Player. On by default. Windows, Mac and SteamOS + Linux icons for the systems the game runs on natively, to the left of the review rating |
| Skipped games | The stop-sign button on the player's control bar keeps the playing game out of future playlists. On a DLC trailer it stops all DLC for that game instead, and the game's own trailers keep playing. Settings > Skipped Games lists them (DLC ones as "DLC for" the game), and Remove puts one back |
| Show up next | Settings > Player. Off by default. The next game's name in the same blue text, just above the player controls. "Info text size" picks Small, Medium (default) or Large for the game title, the rating and up next, and moves the title up when it needs the room |

## Content controls

Settings > Content decides what can play, using the same five content warnings
as Steam's Mature Content preferences. Like Steam, only General Mature Content is shown
by default, and the first time Trailer TV runs it copies your Steam store preferences
(Account > Preferences). You can change any box afterwards; a status line says whether
the boxes match Steam, are your own choices or are the defaults, and "Use my Steam store
preferences" and "Reset to defaults" put them back. It
also skips games the community tagged Sexual Content, Nudity or Hentai, and keeps those
tags out of the tag picker. Family-friendly hides everything, skips games rated ESRB M or
AO and PEGI 16 or 18, and only plays trailers Steam marks as suitable for all ages.
"Skip games I already own" (off by default) leaves out trailers for games already in your
library; with the For you source that leaves your wishlist. DLC is checked on its own,
so an expansion you don't have yet still plays for a game you own. "Only DLC for games I
own" (on by default) skips DLC for games you don't have, from any source, and "DLC for games
I've played first" (on by default) has the DLC source start with the games you've spent the
most time in. DLC trailers carry a
small green DLC tag next to the rating.

![A DLC trailer: The Binding of Isaac: Afterbirth with the green DLC tag next to the rating](docs/images/dlc.png)

## Steam's own screensaver

The October 13, 2026 Steam client added a built-in screensaver (it showed up in the
September 9 beta first). It starts off the same idle timer as Trailer TV, so the two
can't share the screen. Trailer TV handles the switch for you. While Trailer TV is on, it
turns Steam's screensaver off and remembers its timeouts. When you turn Trailer TV off in the
Quick Access panel, it puts them back, so Steam's screensaver runs again. If you had already
turned Steam's off by hand, Trailer TV sets it to start after about the same wait as its own.

If you turn Steam's screensaver back on while Trailer TV is on, the Quick Access panel and the
Settings page show a note: open Settings > Power and set "Start screensaver after" to Disabled
under both "When On Battery and Idle" and "When Plugged In and Idle".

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
