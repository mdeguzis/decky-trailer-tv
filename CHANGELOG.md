# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and this project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.12.0] - 2026-12-06

### Added
- New player bar along the bottom, like Steam's own video player: previous,
  pause and next, the time code, a progress bar you can tap, volume, a stop
  sign, Store and wishlist. It hides after a few seconds, and the game title
  takes its place in the bottom left with the review rating under it.
- L2 and R2 jump back or forward 10 seconds, and pausing shows the bar so you
  can see where you are.
- Every hotkey can be moved to another button: open Settings > Controls >
  Customize hotkeys, pick an action and press the button you want. Y toggles
  the playing game on your wishlist by default.
- Icons before the title show whether you own the game (Steam's In Library
  flag) or have it on your wishlist, and Windows, macOS and SteamOS + Linux
  icons sit before the rating.
- DLC trailers, with a small green DLC tag. A new DLC source plays DLC you
  don't have yet for games you own, starting with the games you've played
  most. Two Content options control it: Only DLC for games I own and DLC for
  games I've played first.
- The stop sign keeps a game out of future playlists. Settings > Skipped Games
  lists them and puts them back.
- Skip games you own (Content), off by default.
- Volume controls system volume, Mute navigation sounds and Show platforms
  options, and the Deck's volume buttons now show the player's volume slider.
- Search boxes on Trailer Playlist, Trailer History and Skipped Games.
- A user guide with screenshots on the wiki, linked from the README.

### Changed
- Settings is split into General, Player, Controls, Content and Skipped Games.
  Source and Preload playlists moved to Content.
- B takes two presses to close the screensaver: the first shows "Press B
  again to exit" in the top right.
- Trailer History is kept across restarts (the last 200 trailers).
- Info text size scales the game title as well as the rating.
- The review rating is on by default.

### Fixed
- Hotkeys, Y and the Deck's trackpad click work even when Steam's focus isn't
  on the player. Before, they could do nothing at all.
- Closing with B could land on another Trailer TV page and keep playing.
- Steam's own top and bottom bars no longer show over the player at the start.

## [0.11.0] - 2026-12-04

### Added
- Click the right stick (R3) on the player to mute or unmute. It works with or
  without Button shortcuts and flashes a speaker icon in the bottom right, with
  a red circle and line through it when muting.
- Review rating when idle (Settings > Player): the review rating now has its
  own hide, fade or stay setting instead of following the player controls.

### Changed
- The store button opens the game's store page on top of the screensaver. Press
  B on the store page and you're back on the same trailer, where it left off.
  With a Steam PIN set it still locks and closes first.

### Fixed
- The first shortcut press after the screensaver starts works. A first R1 to
  skip used to bring the controls up without skipping.

## [0.10.1] - 2026-12-02

### Fixed
- If a Bluetooth controller went to sleep while the screensaver was playing,
  waking it left the player ignoring it. You'd hear Steam's navigation sounds,
  but the controls never came up. The player now picks the controller back up
  when it reconnects.
- The first time you open a store page after Steam or Decky restarts, Steam
  can open a blank page before the real one. B from the store page went back
  to that blank page and stuck there. The store page now loads in place of the
  blank one, and backing out returns to where you were.

## [0.10.0] - 2026-12-01

### Added
- A speaker button at the right end of the player controls mutes or unmutes.
  D-pad up and down change the volume from anywhere and show a small slider
  without bringing up the controls. The volume is remembered.
- Button shortcuts (Settings > Player, off by default): L1 or L2 plays the
  previous trailer, R1 or R2 the next, and X pauses or plays. They work without
  bringing up the controls and flash a small player icon in the bottom right.
  With them on, X no longer closes the screensaver, so use B.
- Show review rating (Settings > Player, off by default): Steam's overall user
  review rating, like Very Positive (92%), in small blue text above the title.
- Show up next (Settings > Player, off by default): the next game's name, just
  above the player controls.
- Info text size picks Small, Medium or Large for the rating and up next text.

### Changed
- With the player controls up, B puts them away and a second B closes the
  screensaver.
- The selected button is no longer highlighted while the controls are hidden or
  faded.

### Fixed
- Check for Updates finds a new build on the first click. GitHub could answer
  with a cached copy for up to a minute after a release.

## [0.9.5] - 2026-11-29

### Added
- Content controls on the Settings page.
  - The five Steam content warnings (the same ones as Steam's Mature Content
    preferences) are "show" boxes. Like Steam, only General Mature Content is
    shown by default.
  - The first time Trailer TV runs it copies your Steam store preferences. You
    can change any box afterwards; a status line says whether they match Steam,
    are your own choices or are the defaults, and "Use my Steam store
    preferences" and "Reset to defaults" put them back.
  - Family-friendly hides all of them, skips games rated ESRB M or AO and PEGI
    16 or 18, and only plays trailers Steam marks as suitable for all ages.
  - Games the community tagged Sexual Content, Nudity or Hentai are skipped by
    default, even without a content warning, and those tags are left out of the
    tag picker.
- Show playlist info now shows how a build is going ("897 trailers from 1077
  games, checking 600/1077..."), the game list cache, and a top-right panel with
  each playlist's preload. It refreshes every 2 seconds.

### Changed
- Playlists you play most are preloaded first.
- Trailer titles have a black outline so they stay readable on bright frames.
- A little more space above help text in Settings and the Quick Access panel.

### Fixed
- The trailer count in the player climbs while a playlist is still building,
  instead of only every 20 seconds.

## [0.9.4] - 2026-11-29

### Added
- Wishlist trailer source: plays trailers only for the games on your Steam
  wishlist.
- "Game title when idle" setting: the title can hide or fade like the player
  controls, or stay visible (the default). Pressing the D-pad or A brings it
  back with the controls.

### Changed
- Wishlist and For you now read your wishlist from your logged-in Steam store
  data, so they also work when your wishlist is private. Steam's public wishlist
  API is only used as a fallback.
- The player options (controls when idle, title when idle, store link and
  controls position) moved from the Quick Access panel to a Player section on
  the Settings page. The Quick Access panel keeps a short note pointing there.

## [0.9.3] - 2026-11-29

### Changed
- Player controls work like Steam's video player. They are always available
  but hidden while a trailer plays; the D-pad, A, a touch or the mouse brings
  them up, and they hide again after a few seconds. While they are hidden, A
  only brings them up, so it can't press Store or the bookmark by accident.
- "Player controls when idle" in the Quick Access panel replaces "Show player
  controls": Hide (default), Fade (the bar dims instead of disappearing) or Stay
  visible.
- B, X, Y, the menu buttons or Escape close the screensaver, instead of any
  input. The D-pad and A now show the controls.

### Fixed
- Closing the screensaver with B now goes through the PIN lock like every other
  way out.
- Touch, mouse and keyboard input on the trailer screen is picked up. The player
  was listening on the wrong window, so only controller input reached it.

## [0.9.2] - 2026-11-29

### Added
- Controls position setting in the Quick Access panel: bottom right, top right or
  top left. It shows when the player controls or the store link are on. The
  wishlist note and the debug overlay move with the bar, and the top positions
  sit below Steam's own top bar so it never covers them.

### Changed
- Player controls are a little smaller.
- Long game titles wrap onto a second line at a word break instead of running
  under the control bar, and they get more room before the bar. Only a title
  longer than 90 characters is cut, with "...".

### Fixed
- Pressing Next several times quickly no longer closes the screensaver. Each
  quick press interrupted the previous trailer while it loaded, and the player
  counted that as a playback failure; after three it gave up and closed.

## [0.9.1] - 2026-11-29

### Added
- Wishlist bookmark next to the Store button on the player. It adds the game to
  your Steam wishlist without leaving the trailer, and removes it when pressed
  again. The icon is hollow until the game is on your wishlist, and a short note
  confirms each add or remove.

### Fixed
- The Store button now opens the game's store page reliably. It used to leave
  Steam's web browser on a blank page (its address shows as `data:text/html`),
  especially right after a plugin update.
  - The store now opens only after the trailer screen has fully closed, and
    through Decky's `NavigateToSteamWeb` instead of a `steam://` link.
  - After Decky restarts its plugin loader (every plugin update does this) while
    Steam keeps running, the first store page opened can still get stuck. The
    plugin now sends the address a second time on that first open, which we
    confirmed loads the page.
  - Why the first open gets stuck is an educated guess, not something we could
    confirm inside Steam: when Decky restarts it re-attaches to Steam's running
    interface, and Steam's web browser appears to drop the first address it is
    given until it has been used once. A full Steam restart does not cause it.
- The Steam screensaver warning is now a note in the Quick Access panel and on
  the Settings page, with no popup. The popup could fire for a second at
  startup, before the plugin knew whether the Deck was on battery.

### Changed
- Show player controls and Show store link live in the Quick Access panel; the
  Debug options stay on the Settings page.
- Player controls are a little smaller.

## [0.9.0] - 2026-11-29

### Added
- Store link on the player. Turn on "Show store link" and a green cart button
  opens the Steam store page for the game whose trailer is playing. It goes
  through your PIN lock first, the same as any other way out of the
  screensaver.
- "Show player controls" is now its own setting instead of riding on Debug.
  Prev, Pause and Next are compact Steam-blue icons; while the bar is showing,
  buttons work it instead of closing the screensaver, and B closes it.

### Fixed
- Restart plugin after an update now restarts the plugin backend too. Before,
  only the interface reloaded, so the old backend kept running and quietly
  ignored new settings such as "Show playlist info". If an update is installed
  but not active yet, the Quick Access panel and Settings now show "Restart to
  finish update".

## [0.8.0] - 2026-11-29

### Added
- Two new trailer sources. Tags plays games with any of up to 10 Steam tags you
  pick from a list. For you mixes your Steam wishlist (when it is public) with
  games you own but have played for under an hour.
- Warning when Steam's own screensaver is on. Steam added one in the October 13,
  2026 client (September 9 on beta), and it starts from the same idle timer as
  Trailer TV. A popup and a Quick Access button say which power source still has
  it on and where to turn it off.
- Every source loads a few trailers when the plugin starts, so switching sources
  starts playing right away. You can turn this off in Settings > Playlist.
- Debug options: a line under each trailer's title showing the source, your
  tags and why that game was picked, plus Prev, Pause and Next buttons on the
  player.

### Changed
- Trailers load in batches of 100 through Steam's GetItems API instead of one
  request per game. A full playlist now builds in a few seconds.
- "Start after idle" is set in minutes, from 5 to 60, or 0 to follow Steam.
- The Updates section now looks and works like Proton Pulse's: one button that
  goes from Check to Update to Restart, and Y opens the release notes.

### Fixed
- A new playlist starts within about a second, with a loading screen, instead of
  sitting on a blank screen for up to 20 seconds.
- Play now works while the idle auto-start is paused.
- The Steam screensaver warning only counts the power source you are on.

## [0.7.0] - 2026-06-24

### Added
- Self-updater now stages the update and waits for you to restart. Installing no
  longer reloads the plugin on its own; a "Restart plugin" button applies the
  update when you are ready, so it never cuts off playback partway through.

### Fixed
- The screensaver can no longer start while a game is running. The QAM "Play now"
  button was skipping the game check; it now goes through the one activation path
  that always checks for a running game. The screensaver also closes itself if a
  game launches while it is already playing.

### Changed
- Use Steam's EACState and EComputerActiveState enums instead of raw numbers, and
  fall back to findModuleExport when locating the lock-screen securitystore.
- Log every game start/stop, enabled toggle, activation, suppression, and dismiss
  so the game guard can be verified from the logs.

## [0.6.0] - 2026-06-03

### Added
- Shuffle: featured sources (Latest/Popular) are shuffled and the player starts
  on a random clip, so playback does not always begin with the same trailer.
- Adult/NSFW filter: trailers for titles flagged with Steam content descriptors
  (some nudity/sexual, adult only, frequent nudity), an 18+ age gate, or adult
  genres are never played.
- Debug section on the Settings page: live state, countdown, brightness %,
  backlight %, last fired, and the keep-awake strategy selector.
- On-screen debug overlay during playback (debug mode): trailer N/total, strategy,
  brightness %, backlight %, and a dim-event counter.
- Brightness logging via RegisterForBrightnessChanges (works on any platform, not
  just the Deck sysfs backlight).

### Fixed
- QAM no longer overflows: debug stats moved to the Settings page, so the panel
  fits without cutting off the bottom. The Settings debug stats scroll into view.

### Changed
- Screen dim is a gamescope limitation that the plugin cannot override. Every
  approach tried (UpdateSettings write, navigator.wakeLock, uinput nudge,
  brightness write-back, config.vdf) is documented in
  docs/dim-prevention-attempts.md. Keep-awake defaults stay available for
  experimentation behind the debug panel.

## [0.5.19] - 2026-06-03

### Fixed
- Lock screen actually works now (confirmed on-device). The Deck lock screen is a
  SteamUI overlay (window.securitystore), not a system screensaver, so the old
  loginctl / dbus-send ScreenSaver.Lock calls returned ok but never showed it in
  Game Mode. Exiting Trailer TV now calls
  securitystore.SetActiveLockScreenProps({preventCancel, preventSteamButtons}),
  the same path Steam's own lock-on-wake uses, gated on a PIN being configured.

### Changed
- "settings" keep-awake strategy now raises the idle backlight-dim timeout live
  through settingsStore.SetIdleBacklightDimSeconds (SteamClient.System.UpdateSettings)
  instead of writing config.vdf, which gamescope never re-read live. Experimental:
  not yet confirmed on-device to stop the dim.
- README: added a Features list and reworded the lock screen section now that the
  lock works.

## [0.5.18] - 2026-06-03

### Fixed
- Playlist source dropdown is now clickable: wrapped in PanelSectionRow so
  gamepad focus navigation reaches it correctly.

### Changed
- Smart refresh: for non-random sources (Latest/Popular/Trending), Refresh now
  keeps existing clips and only fetches trailers for appids not already loaded.
  Changing source or using Random always triggers a full rebuild.
- Appid cache: SteamSpy and CDN appid lists are now cached to disk for 6 hours
  (appid_cache_{source}.json in the plugin runtime dir). Repeat refreshes reuse
  the cached list instead of re-hitting the network.

## [0.5.17] - 2026-06-03

### Fixed
- Lock screen now works: backend sends org.freedesktop.ScreenSaver.Lock on the
  deck user's session bus (/run/user/1000/bus) via su, since root cannot connect
  to the user's session bus directly. dbus-send runs as the deck user.

### Changed
- Playlist tab source selector is a proper dropdown (DropdownItem) again instead
  of a cycle button. Moved to a full-width row below the title so it is never
  truncated. Refresh button stays in the header.

## [0.5.10] - 2026-06-03

### Fixed
- Lock screen: loginctl succeeds but Steam's game-mode PIN screen is an internal
  Steam feature that does not respond to the system lock-sessions D-Bus signal.
  Now calls Steam's own client API (Auth.LockSteamWithPIN, Auth.LockSteam,
  User.LockSteam, System.LockScreen tried in order) with loginctl as a fallback.
  Logs the available method names at exit time for diagnosis.

## [0.5.9] - 2026-06-03

### Fixed
- Lock screen now fires before navigation: previously NavigateBack() ran first
  and Steam transitioned to the library before loginctl could send the lock
  signal. Lock is now awaited and NavigateBack() only runs after the lock
  command completes.

## [0.5.8] - 2026-06-03

### Fixed
- Lock screen: switched from `loginctl lock-session` to `loginctl lock-sessions`
  (plural). The plugin backend runs as root, so the no-arg form resolved to root's
  session which doesn't exist as a graphical session object. The plural form sends
  the lock signal to all active sessions, reaching the deck user's game-mode session.

## [0.5.7] - 2026-06-03

### Fixed
- Lock screen now actually fires: Decky's PyInstaller bundle was prepending
  `/tmp/_MEI*` to `LD_LIBRARY_PATH`, causing `loginctl` to load the wrong
  OpenSSL and fail with an OPENSSL_3.4.0 symbol error. The lock_screen backend
  now strips those paths before exec so the system loginctl links against the
  correct systemd OpenSSL.

## [0.5.6] - 2026-06-03

### Fixed
- Lock screen on screensaver exit now works correctly: the regex used to parse
  `LockScreenSettings` from `config.vdf` stopped at the first escaped quote
  inside the JSON blob, so `has_pin` was always `False`. Fixed to handle both
  the JSON-blob format (with escaped inner quotes) and the VDF nested-block
  format. Tests added for both formats and for the empty-PIN and absent-key
  cases.

## [0.5.5] - 2026-06-03

### Added
- Lock screen on screensaver exit: if a Steam Deck lock PIN is configured in
  Steam Settings > Security, Trailer TV calls loginctl lock-session when the
  screensaver is dismissed, so the PIN prompt appears instead of returning
  directly to the library. Documented in README under "Lock screen".

## [0.5.4] - 2026-06-03

### Fixed
- Source dropdown in Trailer Playlist tab no longer gets squished; wrapped in a
  sized container so the selected label renders fully.

## [0.5.3] - 2026-06-03

### Added
- Playlist pre-warms on backend startup so trailers are ready before the
  screensaver first fires instead of building on-demand from scratch.
- Trailer Playlist tab now has a source dropdown (Latest / Popular / Trending /
  Random) so the category can be changed without opening the QAM.
- Build progress shown as "(built/total)" in the playlist tab title while
  loading, via a new get_build_status backend endpoint.
- New "Trending" source backed by SteamSpy top-100 by current players
  (top100in2weeks), surfaced in both the QAM and playlist tab dropdowns.
- Random source now draws from SteamSpy top-100 (2-week + all-time) combined
  with a 100-game random sample from the Proton Pulse CDN (6k+ real Steam
  games), giving ~300 candidates vs the previous ~56 from featured only.
  Falls back to CDN alone if SteamSpy is unavailable.

## [0.5.2] - 2026-06-02

### Fixed
- Store buttons now open the in-Steam store page (steam://store deep link, with
  the in-Steam browser as fallback) instead of an external browser that did
  nothing in Game Mode.

### Added
- Updater shows the installed version and baked-in git commit (.build-commit via
  a new get_build_commit reader), and on the developer channel compares that
  commit against the rolling build so it reports "Up to date" instead of
  offering to reinstall the same commit. The developer label now surfaces
  "Developer build (<sha>)". Mirrors decky-proton-pulse.

## [0.5.1] - 2026-06-02

### Fixed
- QAM "View playlist" now opens Settings -> Trailer Playlist instead of launching
  the player. The manual player launch is now a separate "Play now" button.
- Synced the VERSION file and pyproject.toml to package.json (the packaged zip
  was still named from a stale 0.3.0).

### Changed
- Removed the QAM "Refresh trailers" button; refresh now lives on the Trailer
  Playlist tab.

## [0.5.0] - 2026-06-02

### Added
- Left sidebar navigation (Settings, Trailer Playlist, Trailer History, Logs,
  About) replacing the single scrolling settings page.
- Trailer Playlist tab: ordered, numbered list of upcoming trailers with
  thumbnails, a live count, a focusable Refresh button, and a Store link per row.
  Polls continuously so it fills in place.
- Logs tab with a full-screen scrollable log viewer (D-pad scroll + copy),
  backed by a new get_log_contents backend reader.
- About tab (version, description, GitHub/issue links).
- Persisted update channel (survives reopening the page).

### Fixed
- Self-update install failing with "Plugin dir is root-owned": the plugin now
  runs with the root flag, so it can replace its own files like it should.
- Updates auto-reload the plugin on success (restart_plugin_loader) instead of
  asking the user to restart Decky manually.
- Playlist no longer loads only ~6 trailers: candidate app IDs now draw from the
  source's primary featured bucket first, then the other buckets as extras.
- Trailer History Store button no longer overflows the right edge.
- Version labels route through formatVersion (no more "vDeveloper build (sha)").

### Changed
- QAM buttons relabeled: "Test" -> "View playlist", "View Playlist / Updates"
  -> "Settings".

## [0.4.0] - 2026-06-02

### Added
- Release-notes viewer: a "View release notes" button in the Updates section
  opens a carousel of the last 10 releases, each rendering parsed markdown
  (headings, bullets, paragraphs) with a channel pill, published date, and an
  Open-on-GitHub action. Shoulder buttons page between releases; B closes.
- Backend `list_releases` and `list_dev_tags`: history feed for the carousel.
  On the developer channel, per-build `dev-<version>-<sha>` tag history is
  merged in ahead of real releases; the rolling `developer` release is filtered
  out of history everywhere.
- Trailer lifecycle logging: `clip playback started` (on the `playing` event,
  with clip duration) and `clip ended` (with watched seconds).

## [0.3.1] - 2026-06-02

### Fixed
- Update check no longer fails with an opaque `curl: (22)`. `curl_json` captures
  the HTTP status and classifies transport, HTTP, and JSON errors separately,
  logging each with the URL and status.
- A 404 from the update check now reports an explicit, actionable message
  (for example "No developer release published yet (HTTP 404)") instead of a
  raw curl error.

### Changed
- Removed the dead `build_playlist` helper; the live background-fill path
  (`get_candidate_appids` + `fetch_clip`) now has direct test coverage.
