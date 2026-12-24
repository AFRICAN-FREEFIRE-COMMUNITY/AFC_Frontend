# Changelog

AFC's releases, newest first. AFC has ONE version number for the whole product, this website and
the AFC-B server together: a release is tagged `vX.Y.Z` in every repo it changed, and the number is
counted across both (`release.json`).

Rule R89 (owner, 17 Oct 2026). Write the bullets in the PR, under `## Unreleased`, in plain words
about what a person notices. The headings decide the kind of release:

- `### Breaking` makes it a **major** (v7.4.2 to v8.0.0): something stops working for people or
  systems outside, e.g. a partner API field removed or renamed, everyone made to sign in again,
  a public address gone with no redirect. Only on the owner's word.
- `### Added` or `### Changed` makes it a **minor** (v7.4.2 to v7.5.0): something new people can
  see or use (anything that earns a NEW badge), or a deliberate change to how a feature behaves.
- `### Fixed`, `### Security` or `### Internal` alone makes it a **patch** (v7.4.2 to v7.4.3).

At release time `node ~/.claude/skills/versioning/scripts/release.mjs next` (or
`node scripts/release-version.mjs next`) prints the number; rename `## Unreleased` to it, merge, tag
the merge commit. A version tag pushed with the wrong number is blocked before the push, and the tag
workflow checks it again before it builds.

## v7.36.0 - 2026-12-24

### Added

- Team results only (#684): an event, or a single map, can be scored from each team's finishing position and kill total alone, with no players. The event forms (admin and organizer, create and edit) have a "Team results only" switch for team events. Each map's results screen has "Follow the event", "On for this map" and "Off for this map", with a warning when the map already holds player results.
- Upload team results from a spreadsheet: one sheet per group, every map at once. Download a filled sample or the group's own template, upload it, check the preview (pick the team for any name that did not match), then confirm. On the admin leaderboard's Upload tab and in the whole-group editor.
- The player standings say when some maps in the group were scored from team results only, so they add no player stats.

### Fixed

- "Save total leaderboard adjustments" on team events wiped each map's bonus and penalty points and lost the player names on that map. All the screens that re-save a map now build the same request.
- The whole-group editor saved players who sat out a map as having played it.
- Two organizer save paths (leaderboard adjustments and the scoring re-save) would have set typed team kills to 0.

## v7.35.1 - 2026-12-23

### Security

- Two libraries the site uses had new security warnings, which blocked every website change from being saved. `axios` (how pages talk to the server) moves to 1.23.0. `html-react-parser` (how news articles and notices show their text) moves to version 6, which brings the fixed `domutils` with it. All 90 published news articles render exactly the same as before.

## v7.35.0 - 2026-12-15

### Changed

- KOL judges' scores (#674): every place a judge fills now counts, even if they do not finish all six awards. The judge's page says so, and the Judges tab shows how many judges each award is scored over.

## v7.34.0 - 2026-12-13

### Added

- KOL judges see each nominee's face (#671): a round photo beside the name on the judges' ranking, or their initial when none is set; admins add, change or remove a creator's photo on the Judges tab (one photo per creator, shown in every award they are in).

## v7.33.0 - 2026-12-12

### Added

- Judges' vote for the KOL Awards (#671): each judge ranks the five nominees of every award with a personal link and code (no account), 1st worth 5 points down to 1 for 5th, and admins see the points and the panel's score out of 30. New page /awards/<edition>/judge (not indexed) and a Judges tab on /a/polls (NEW badge) for dates, nominees, judges, codes, invitation emails, results and the CSV.

### Security

- cross-spawn and ws patched through same-major overrides (dev tooling; advisories published since the last release).

## v7.32.0 - 2026-11-28

### Added

- KOL nominations metrics (#653): the Metrics tab of /a/polls has a "Nominations round" view (NEW badge), and Garena's KOL Admins get a Metrics tab beside their round. It shows ballots that count, codes opened, time to nominate, searches, code emails, the steps from invite to a ballot that counts, most searched creators, searches that found nothing, the words most typed, every award's numbers, activity by day and hour, changes, self-only ballots (Copy reminder), write-ins, devices, countries, codes never opened (Email code) and emails, with a CSV of one row per creator. English, French and Portuguese hand-written. The ballot page now reports each search when it ends (nothing changes for the creator).

## v7.30.0 - 2026-11-27

### Added
- KOL nominations tab: a "Ballot counts" switch per creator, separate from "In the round": off leaves that creator's own saved ballot out of the counts; "Nominated" then says "Not counted (switched off)".
- KOL nominations admin tab: a search box above the Creators table (name, @handle, country, email or WhatsApp, typos forgiven).

### Changed
- KOL nominations ballot: searching for a creator now forgives typos and spelling, so "jook" finds Jokie and the nearest names come first.

## v7.29.0 - 2026-11-27

### Changed
- KOL nominations ballot: an award where the creator picks only themselves counts as empty; the award turns pink with "Only you are picked here", the intro says so, and the save bar counts it as not done.

## v7.27.0 - 2026-11-27

### Added

- Exchange rates now name their source: where the Central Bank of Nigeria (CBN) publishes a rate it is used, and a short credit line with the rate date shows under the display currency choice and in the site footer.
- An amount shown in another currency now carries a note (on hover or long press) saying it was converted at the Central Bank of Nigeria rate of that date, when a CBN rate was used.

## v7.26.0 - 2026-11-27

### Added
- KOL nominations ballot: before their first pick a creator gives their email and WhatsApp number (both required, with the country code), and can change them later. A "Keep a copy" panel emails them their picks as saved, with no code in it.
- KOL nominations admin tab: a Contact column (email, WhatsApp chat link, edit in place), "Code emailed" per creator (sending, sent, not sent and why), and emailing the codes to one creator, the ticked ones or everyone with an address. New counts: "With an email" and "Started, not finished".

### Changed
- KOL nominations ballot: every award says plainly "Pick 1 to 6 creators" with six slots that fill as you pick. A ballot counts only once all six awards have a pick: the intro says so, an award moved past with no pick turns pink and the save bar names it with "Go to it", and the bar says how many awards are done or that the ballot counts. The admin tab shows "4 of 6 awards" for a started ballot.

## v7.25.0 - 2026-11-26

### Added
- Admin, KOL nominations: Garena's KOL staff can now have their own access. Give them the new KOL Admin role in Settings (it wears a NEW tag there); they open the admin panel straight on the KOL nominations (codes, spare codes, copying, picks so far, the live link) and see nothing else of the panel.
- Admin, Nominations tab: Garena's private live link (create, copy, open, replace, turn off), the same link as on the Metrics tab.
- Garena's private live page now shows the creators' nomination round: picks per creator in every award (with each award's explanation), how many creators have nominated, the round's dates. Counts only, no voter names.

## v7.24.0 - 2026-11-26

### Added
- KOL nominations ballot: every award now says what it means, in English, French and Portuguese. A spare code (one not yet linked to anybody) asks once for a name, TikTok @handle and country, then opens that creator's ballot.
- Polls admin, Nominations tab: "Copy code" and "Copy message" for each creator; spare codes (make 1 to 50, copy each with its message in English, French or Portuguese, see who used it, revoke one); each award's explanation under "Picks so far".

## v7.23.0 - 2026-11-26

### Added
- KOL creators' nomination ballot at /awards/<KOL edition>/nominate: the creators on Garena's KOL List open it with the personal code they received (from a link or typed in), pick up to 6 creators for each of the six awards, themselves included, and can change their picks until the round closes. "Someone not on the list? Add them" takes anybody's TikTok @handle or profile link (and a name if they like): the person is picked at once and appears on every creator's list, marked "added by a creator" and never with who added them; nobody can be picked twice in one award. Picks save as they go; the page works while the KOL edition is still hidden, is never indexed, names nobody but the KOL Awards, and reads in English, French and Portuguese. The code leaves the address bar at once and lives on only as a private cookie.
- Polls admin, new Nominations tab (AFC poll admins): set the KOL nomination round's dates, download the creators' personal codes with a ready-to-send message in each creator's language (the codes exist only in that file), give one creator a new code, switch a creator out of the round, and see who has nominated and the picks per creator in each award, never who picked whom. People added by creators are listed as such (candidates, never voters); one can be switched off, or merged into the person it repeats so their picks move and nobody counts twice.

### Fixed
- KOL Awards titles in French and Portuguese lost their accented letters ("TROPH E", "CR ATEURS"): the title font maps every accented letter to an empty drawing, so the browser never fell back to the next font. The font now covers only the letters it really draws.

## v7.22.0 - 2026-11-23

### Added
- AFC Capture 1.7.0 is the download on the site. It sends every game file of each map to the event's archive on
  the website after the map's result (the replay, the safe zone log, the heat map, the markers custom rooms write,
  and the debugger log every 30 minutes), and its dashboard has an Archive card with "Send old files" to send the
  older files of the folder once. Only those files leave the PC; the account file and the name file never do.
  Every Capture on 1.5.1 or newer updates itself on its next start. AFC inbox #603.

### Fixed
- A guest registration (a team with no AFC account, added from imported results) can be given a letter from its
  row on Registered Teams. Its letter picker was always greyed out, and the server only looked a team up by its
  AFC team. From the 18 Nov 2026 open list.

### Internal
- The daily SEO live check counts thin and heavy pages per page TEMPLATE (an app route such as /teams/[id])
  instead of per address. The per-address count rose with every new team and event (363 to 372, red every day from
  17 Nov) with no code change; a new thin or heavy template is what counts as new debt now. The run lists every
  template with its page count: thin /teams/[id] (176), /tournaments/[slug] (166), /organizations/[slug] (13),
  /shop/[id] (9) and seven list pages; heavy /glossary, /partners/api, /rules and one news article.

## v7.21.4 - 2026-11-22

### Internal
- KOL Awards preview (`/_kol_awards_preview.html`) takes the award names the owner set on 19 November (Creator of the Year, Breakthrough Creator of the Year, Educational Creator of the Year, Streamer of the Year, Best Voice Over Creator of the Year, Funniest Creator of the Year) and the pieces of the design slicing made for Garena: the award cards with the gold Africa icons, the nominee cards and vote buttons, the confirm and vote recorded popups, and the textured sheet between pages. The old award addresses (`#/c/best-editor` and the rest) still open their award. Same address.

## v7.21.2 - 2026-11-20

### Fixed
- In the leaderboard design editor, the sliders now go as far as the board needs: First row Y reaches every point of the canvas from top to bottom (it stopped at 60%), and Row height, column text size and free text size go well past their old stops, so rows printed low on a template can be lined up.

## v7.20.4 - 2026-11-19

### Fixed
- Registering for a free event, leaving an event and saving a roster now say so in French and Portuguese too. The
  free registration printed the server's English sentence ("Team successfully registered (squad). Discord roles
  queued."); it now reads the answer's code like the paid paths, and leaving and roster saves use the site's own
  sentence.
- How-to clip register-tournament re-rendered (Revision 7): its French and Portuguese takes now end on the toast in
  their own language.

### Security
- Next.js 16.4.1 -> 16.4.5: fixes two moderate advisories where a cached server function could leak data
  across root params (GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8). pnpm audit: 4 moderate -> 2 (minimatch, not
  changed here).

## v7.20.3 - 2026-11-18

### Fixed
- When the website refuses a result file because that game is already one of the event's maps (AFC inbox #623), the
  results upload screens and the pending captures panel say so in English, French and Portuguese, naming the map that
  holds it (server code capture_duplicate_game, AFC-B v7.20.2).
- How-to clips 1 to 4 re-rendered (Revision 6): files their screens read changed; what they show did not.

## v7.20.1 - 2026-11-18

### Fixed
- AFC Capture 1.6.1 is the download. A game the website already has is shown as "already on the website" and is
  never counted twice; the result upload waits up to two minutes on a slow connection instead of 30 seconds (on
  18 Nov 2026 a retry after a 30 second wait counted Day 3's first game as two maps, AFC inbox #623). Only one AFC
  Capture runs at a time: opening it again shows the running one (two copies broke the dashboard, inbox #620).

## v7.20.0 - 2026-11-18

### Added
- The Broadcast Kit card on the overlay studio has new sections for the game client's folder (AFC inbox
  #618): team flags in the map from an empty banner (logo size and height, a preview of every flag),
  team billboards on your own art with each team's room slot and the "Room seating.txt" sheet, the title
  in the sky (wide title or logo), panel backgrounds and map skins by the game's own file names (the card
  shows which files the game reads and names the right one for a known misspelling), and what shows
  under each player's name: the team name, the team's country (the game's flag icon) or the player's
  role (the game's role icon). A "What the zip holds" list follows every choice. Each new section wears
  the NEW tag. English, French and Portuguese.
- The readiness table shows each team's slot, flag and name tag.

### Changed
- The card's "Skybox image" and "Billboard image" fields became "Title in the sky" and a map skin
  (BillBoard.png). The Portuguese card's wrong words are fixed (Letra, comentador, the two warnings).

### Internal
- picomatch advisory GHSA-fc5q-39xc-vjpf accepted by the owner until a fix is published (lint and
  build tools only), review 18 Dec 2026. The "Enter a map's results" how-to clip re-rendered (its
  message file changed), Revision 5.

## v7.19.0 - 2026-11-16

### Added
- Registered Teams: letters can now be set per stage and per lobby. "Letters for" picks a stage
  (and a lobby of it), the list narrows to those teams, and each row shows the team's letter in that
  stage, whether it holds for this stage or all stages, and a red note when a lobby mate has the same
  letter. Two teams that never share a lobby may hold the same letter (AFC inbox #602).
- Assigning a letter asks what it applies to: all stages (the team keeps it) or only the stages you
  tick.
- "Suggest letters" proposes a letter for every team in the picked stage or lobby, using only letters
  each team owns, keeping letters that already work and never repeating a letter inside a lobby.
  Teams that cannot get one are named with the reason. "Apply" saves them in one go.
- The Broadcast Kit can be built for one stage and one lobby, with that stage's letters, so lobbies
  that share letters never overwrite each other's flag files.

## v7.18.3 - 2026-11-12

### Fixed
- A page with a row of tabs further down (a tournament's results and qualifier tabs) no longer scrolls
  down by itself while it loads, and the footer no longer jumps on and off a phone screen; the active tab
  still slides into the middle of its row (AFC inbox #554, the SEO live check red since 20 Oct).

## v7.18.0 - 2026-11-12

### Added
- A Help page (/help, in the menu and the footer) with short how-to clips of four tasks, recorded from the real site
  in English, French and Portuguese, desktop and phone: sign up with Discord, register for a tournament, invite a
  player to a team, upload an organizer's results. A "Watch how" link beside those features opens the clip.

### Internal
- The how-to clips recorder (howto/), and the rule that a change to a screen a clip shows re-renders that clip,
  held by scripts/check-howto-clips.mjs in check-all (owner, 12 Oct 2026, inbox #237).

## v7.17.0 - 2026-11-12

### Added
- AFC Capture 1.6.0 on the download page: started late, it picks up the match already in progress; a map that
  ended while it was closed is sent once when it starts; the live board waits 10 s on a slow connection; its
  dashboard says when the organizer marked the games over for now on the website (AFC inbox #501, #545).
- Stats screen: says where the group's day stands (maps played, a map in progress, done for now, finished) and holds
  "That was the last map for now", which AFC Capture and AFC LIVE read (inbox #501).
- Stats tab on the event leaderboard pages (admin and organizer): every team and player number for a group, for all
  maps, one map or the maps you pick (kills, damage, assists, knocks, knocked, headshots, deaths, revives, grenades,
  gloo walls, medkits, survival, most used gun), players missing from the roster included and marked, the map being
  played right now added to the table (the same table the live overlays and AFC LIVE show), and the same numbers as a
  spreadsheet for teams or players (owner, 11 Nov 2026, inbox #538 #539 #540).
- Game files takes the map's replay file (Replays/ReplayInfo_<match>_<date>.bin) for damage and guns, says which files
  each game still needs by their real names, and fills in the placements the log itself shows (inbox #541).
- Ballot builder: upload, replace or remove a nominee's picture (the link field stays for a picture already online).
- KOL Awards winners page in its own look (owner, approved mockups 11 Nov 2026, inbox #537): gold on black, one
  sealed envelope per award that opens as it comes into view, the other nominees named, and a hall of fame of every
  season below it (season filter, the most decorated creator on top). An award page names its winner in the same
  look, with a link to all the winners.
- One WhatsApp number, one ballot (inbox #449): an edition can require a WhatsApp check before a vote counts. The
  voter sends AFC a short code from WhatsApp (a QR on a computer, one tap on a phone), or asks AFC to send them a
  six-digit code instead. Only the last four digits are ever shown.
- Awards editions can be hidden until release (inbox #543): a hidden edition is a not-found page for everybody but
  AFC poll admins, who see it as the public will, under a bar saying it is hidden. Two new switches on the admin
  edition form: Hidden until release, WhatsApp check required.
- Stats tab on the event leaderboard pages (admin and organizer): every team and player number for a group, for all
  maps, one map or the maps you pick (kills, damage, assists, knocks, knocked, headshots, deaths, revives, grenades,
  gloo walls, medkits, survival, most used gun), players missing from the roster included and marked, the map being
  played right now added to the table (the same table the live overlays and AFC LIVE show), and the same numbers as a
  spreadsheet for teams or players (owner, 11 Nov 2026, inbox #538 #539 #540).
- Game files takes the map's replay file (Replays/ReplayInfo_<match>_<date>.bin) for damage and guns, says which files
  each game still needs by their real names, and fills in the placements the log itself shows (inbox #541).

### Fixed
- A debugger log or replay dropped on a map's result upload failed with "No team data parsed."; it is now handed to
  Game files, which reads it the way AFC Capture does (inbox #541).
- Top Killers listed only roster players; players who played without being on the roster are listed and marked.
- The live leaderboard overlay crashed into the error page for an event with no leaderboard design; it shows a plain
  built-in board instead.
- The old admin "create leaderboard" address no longer opens a wizard that failed at step 2: leaderboards are made
  automatically for every group, so it now opens that event's leaderboard editor (or the Leaderboards list). The help
  centre says so.
- A picture that is not really a picture (profile photo, esports photo) and a failed event creation now explain
  themselves in French and Portuguese too, instead of the server's English sentence.
- A debugger log or replay dropped on a map's result upload failed with "No team data parsed."; it is now handed to
  Game files, which reads it the way AFC Capture does (inbox #541).
- Top Killers listed only roster players; players who played without being on the roster are listed and marked.
- The live leaderboard overlay crashed into the error page for an event with no leaderboard design; it shows a plain
  built-in board instead.

## v7.14.0 - 2026-11-09

### Added
- AFC Capture 1.5.4 on the download page (owner, 6 to 9 Nov 2026, inbox #506 to #512) sends each player's damage
  with the map, the game's own figure, so the leaderboards show damage for maps it uploads (AFC-B v7.14.0), and
  gives every kill AND every knock the gun the game credits. Both are read from the game's replay file.

### Fixed
- AFC Capture 1.5.4: a game client that crashes and rejoins mid-map keeps its match, and an instant replay on the
  observer PC is never counted twice. The game's result file is repaired before upload when it lost players'
  account ids or printed a row twice. The live dashboard marks players who went out while the game was
  reconnecting, says "Match finished" once, and a dashboard opened late still shows the whole map.
- The Kill stats tab's Not recorded yet card no longer lists damage dealt, which is recorded now. It names what is
  still missing: damage taken.

## v7.13.0 - 2026-11-03

### Added
- Kill stats tab on the admin and organizer leaderboard pages (inbox #467, approved mockup
  mockups/kill-stats-admin/), beside Team Leaderboard and Player Leaderboard, with a NEW badge for 5 days. The same
  tables as the event page's tab (sniper kills, team and player head to head), always open here for AFC admins and
  the event's organizers whatever the public switch says, with a line saying whether players can see it, plus a
  Weapons used card (kills per gun by the game's own names, and who made the most kills with each) and a Not
  recorded yet card (zone time, damage, revives, grenade places). The CSV for the graphics team downloads with the
  session, so it works while the export switch is off.

### Fixed
- AFC Capture 1.5.3 on the download page. The live dashboard names every gun the way the game shows it to
  players (Skorp, Hawk, M82B, M590, Woodpecker ...), read from the game's own text, instead of the developer
  names it showed before (BLT, M21A5, AR15) or "unknown gun (id 814)" for the most used gun in AFC rooms. A gun
  the game's text does not name still reads "unknown gun (id N)".
- The sniper award line on the Kill stats tab names the guns that count, the Hawk included (owner, 3 Nov 2026).

## v7.12.0 - 2026-11-03

### Added
- Awards Metrics tab (/a/polls): for each nominee, where the votes came from (country and region, from DB-IP's
  free database, credited on the page), votes by day and by hour, switches between nominees, which share link
  brought each voter, the device, and the voter's account age; per ballot, how many people opened the vote sheet
  and how many finished. Wears a NEW badge for 5 days.
- Ballot review on the same tab: ballots flagged for a profile country unlike the vote's country, several
  ballots from one connection or one browser, a very new account, or failed checks. Looks fine, or Remove with
  a written reason (the ballot leaves every count), and a log of every decision.
- Garena's private live page (/awards/live/<link>): votes per nominee with their countries and regions, no
  sign-in, refreshed on its own, no voter details; AFC poll admins create, copy, replace or turn off the link
  on the Metrics tab.
- The KOL vote pages pass on which nominee's share link brought a voter and when the vote sheet was opened.

### Changed
- AFC Capture 1.5.2 on the download page. The live dashboard names every team (no more "Team 3" once the
  board knows it), says plainly whether a player was knocked, killed or is out for good, marks a wiped team as
  ELIMINATED with the order it went out, names the gun of each kill ("unknown gun (id N)" for a gun the game's
  list does not name), and adds a table of every player's kills, knocks, headshots, grenades, gloo walls and
  medkits. The wrong-event warning now needs more than half of the players to be off the roster, as on the
  website, instead of two typed team names that differ. Each update also deletes its downloaded installer.

### Fixed
- The awards Metrics tab said "closed on" for a ballot whose voting is still open; it now says "closes on"
  until the date passes.

### Security
- Award votes stay hidden from the public while voting is open, whatever the poll's results setting, and the
  public poll pages no longer show how many ballots were cast (inbox #454).

## v7.11.4 - 2026-11-02

### Fixed
- AFC Capture 1.5.1 on the download page: Capture now really updates itself. Up to 1.5.0 no installed copy
  ever did: the update helper never got past waiting for Capture to close, and once that was fixed the new
  version would not start after installing. 1.5.1 closes, installs and starts the new version on its own (tested
  end to end with a real installer, including a failed install, which brings the old copy back), and writes
  each step to update-helper.log beside capture.log. A PC on 1.5.0 or older needs this one installed by hand
  once; after that, updates arrive by themselves.

## v7.11.3 - 2026-11-02

### Internal
- KOL Awards preview (`/_kol_awards_preview.html`) carries the event day the owner set, 17 December 2026: the date line, the countdown labels after voting closes, and the closed-voting notices. Same address.

## v7.11.2 - 2026-11-02

### Internal
- KOL Awards preview (`/_kol_awards_preview.html`) renamed three awards at the owner's request: Next Rated is now Rising Star of the Year, Most Educative is now Educational Creator of the Year, Best Streamer is now Streamer of the Year. Same address.

## v7.11.1 - 2026-11-02

### Internal
- A hidden preview of the KOL Awards page design, for the Garena meeting: one standalone page at `/_kol_awards_preview.html` (the latest round of the mockup: winners page, hall of fame, WhatsApp check before voting, sample controls). It is not linked from any menu, carries `noindex`, opens signed out, and is replaced in place after each design round so the deck's link never changes.

## v7.11.0 - 2026-11-02

### Changed
- The KOL Awards pages set their titles in Graffiti City, the Detty Royale title face, as in the approved design (Garena holds the font licence). Agdasima Bold stays behind it while the font loads.

## v7.10.0 - 2026-11-02

### Added
- Game files box on the leaderboard Upload Results tab (admin and organizer pages): drop every Free Fire
  debugger file and result file of an evening in one go. A game split by a client restart is joined, each
  game is paired with its result file by match id and matched to the event's matches, and the two files
  are compared with every difference listed. Kills are credited the way the game does, so a bleed-out
  after the knocker left for good is nobody's kill and the debugger agrees with the result file. A game
  with no result file asks for the placements. Wears a NEW badge for 5 days. In English, French and
  Portuguese.

## v7.9.0 - 2026-11-02

### Added
- Polls and awards, admin: a Metrics tab with the detailed numbers of every awards season, including past
  ones (pick the season, see each ballot, category and nominee), plus the original 2025 ballot with votes per
  section, category, nominee and day. Admins lost these numbers when polls replaced the old Votes page.

## v7.8.0 - 2026-11-02

### Added
- KOL Awards pages for the Detty Royale Showdown: a landing page with the 3D trophy, one page per award,
  one page per nominee with the nominee film (landscape), and a vote sheet that signs you in, links your
  Free Fire UID if the ballot asks for it, and confirms your pick. It appears when an awards edition is
  set to the Detty Royale design in the admin; any other edition looks as before.
- The admin poll builder can upload a nominee film and a separate winner film, and set a nominee
  picture address, and the awards edition form has a page design choice.
- When winners are published: a winners page (`/awards/<edition>/winners`), each award page led by its
  winner, the winner's own page with the winner film, and the winners on the landing rows.
- The KOL pages show the redesigned trophy (option A) and share only the KOL Awards art (no site name or
  address on the share image or titles).

## v7.7.0 - 2026-11-02

### Changed
- The profile edit page's Esport Image section has a Remove image button with a confirm step that says what happens to events the player is already in (owner, 25 Oct: "a user should be allowed to completely remove their esports image"). English, French and Portuguese; the old line saying esport images cannot be removed is gone. The event page's registration requirements already shows the refusal when an event needs an image they no longer have.

## v7.6.0 - 2026-11-02

### Added
- Leaderboard designs: three new columns you can place, style and save like the others, Knocks recorded, Sniper kills recorded and Head to head record. They read the kill events stored for each map, so they work with AFC Capture or with only a debugger file upload, and a team with nothing recorded shows a dash instead of a 0. Each wears a NEW pill in the field picker for 5 days.
- Two new stream overlays for the kill data, found on each event's overlay page under "Kill data overlays": a Kill stats overlay (sniper kills recorded, team head to head, who killed and knocked whom, one board or all three in rotation) and a Player duel overlay (two players you pick: kills and knocks each way, and the latest events between them, with revived knocks marked). Both update on their own as Capture and the debugger upload send the maps, and stay blank until the event's kill stats Live overlays switch is on.
- AFC Capture 1.5.0 on the download page: a live dashboard opened from the tray icon (the watched folder, the
  match in progress, every kill and knock as it lands, the upload queue with retries and the server's answers,
  the version and the log), and Capture now counts a game exactly the way the Game files upload does, bleed-outs
  after the knocker left included. The installer is about 14 MB smaller than 1.4.1. Copies already installed
  update themselves the next time they start, once 1.5.0 is marked as the latest release on the server.

### Changed
- The group draw board deals its cards in, and picking a card is now a moment: the chosen card lifts
  onto a dimmed stage, turns over to show the group, with one flash, a small shake of the board and a
  burst of confetti, then flies home. Tap anywhere or press Escape to skip. Light on phones (no
  3D library) and switched off for anyone who prefers reduced motion.

## v7.5.1 - 2026-11-01

### Fixed
- AFC Capture 1.4.1 on the download page: game files already in the folder when Capture starts are no
  longer sent again, and every kill and knock now rides with each map's result. Copies already installed
  update themselves the next time they start.

### Security
- `follow-redirects` (reached through axios) pinned to 1.16.2 or newer for advisory GHSA-mrwp-f3q8-3g9p.

## v7.5.0 - 2026-10-24

### Added
- A "Kill stats" tab on the event page, shown when the organizer or an admin switches it on: sniper kills
  recorded; team head to head with how often a third team came in, where a pair opens to who killed and
  knocked who between their players and then each fight (where and when, who came in as the third party,
  players left, every knock and kill, the result); a player head to head (pick a player, every opponent,
  kills and knocks each way); stage chips; and the CSV for the graphics team when that switch is on. In
  English, French and Portuguese, NEW tag for five days.
- "Close submissions after": admins and organizers can close team result submissions a number of
  hours after each group starts, on Basic Info beside "Let teams submit their own map results". Empty
  keeps them open. When it is set, teams see "Open until" with the time under the map picker.

### Changed
- "Submit your result" on an event page stays open after your group has played: it opens when the
  group starts, so a team can still send a result it forgot. The map you just played is picked
  first. It stays open for good unless the organizer sets a closing time (above).

### Fixed
- A welcome tour left half-way no longer comes back on every page you open and moves you to its next
  stop after a few seconds (signed out, that ended on the login page). A tour nobody has touched for
  half an hour is over; the sparkles button in the header still replays it.

## v7.4.0 - 2026-10-24

### Added
- Event edit (admin and organizer), Basic Info: three switches for the kill stats (sniper kills recorded, head to
  head): a tab on the event page, the live overlays, a CSV for the graphics team. Off by default; NEW tag.
- Every winner on an awards season page now shows the rest of the category's nominees ("Also nominated", with
  their pictures, no vote counts) and the category's nominee poster: beside the winner on a computer, a strip
  to tap on a phone, full size in a viewer that closes with Esc. NFCA 2025 has posters for 26 of 27 categories.
  NEW tag for five days.

### Changed
- On a phone, the small buttons, tabs, switches, checkboxes, dropdowns, info tips, dialog close
  crosses and banner crosses answer a tap across at least 44 x 44 px, Apple's minimum, while they
  look exactly the same size. Measured on 9 pages at 390 px with touch: 81 of the 91 small controls
  on the first screen now take a full 44 px tap, against 1 before. Mouse screens are unchanged.
- Buttons, tabs and toggles darken slightly (and shrink 3%) the moment a finger lands, so a tap shows
  it registered.
- The menu panel slides in over 0.3 s instead of 0.5 s. A phone set to "Reduce motion" gets every
  panel, dialog and menu as a short fade instead of a slide or zoom.
- The notifications bell shows only when signed in. A visitor had a bell that could only open an
  empty panel.
- An event with no banner shows its own name and type on an AFC surface instead of a grey
  "600 x 400" picture, on the tournaments list, the event page and the organization page.
- On a phone, /tournaments shows the search and one Filter button; the pickers and status chips
  open in a sheet from the bottom, so the events start on the first screen.
- The transfer window is one calm line ("closed, opens again on <date>") with the rules behind
  Details, instead of a large red card.
- On a phone the Help button shrinks to a round icon once you scroll, and the footer leaves room
  under it.
- The phone header says "AFC" next to the logo instead of a cut-off name.
- The header and the menu panel are frosted glass with a thin light edge; a device set to reduce
  transparency gets them solid.
- Large titles are set slightly tighter.
- The event page lists its details as a two-column grid, and the QR code moved into a Share
  button beside the title (Copy link, Show QR code).
- On profile edit you press the round picture to choose a new one; the browser's file box is gone.
- Admin and organizer sidebars: every row and the collapse button are 44 px, and the group names
  are no longer small spaced-out capitals.
- On a first visit things come one at a time: the "New access" card first, then the welcome tour,
  and the Help button steps aside while either is open or a page tour runs. The two-step sign-in
  reminder is one line in the page.
- "Submit your result" on an event page now opens only while your group is playing: from the
  group's start time until its maps are done plus a few hours, and only for maps of groups your
  team is in. It used to offer every map of the event, days before or weeks after. It shows when
  the window closes. The server refuses a claim outside the window too, in your language.

### Fixed
- Buttons that show only an icon now have a name for screen readers, in English, French and
  Portuguese: the bell, cart, menu, back arrow, the password eye in the sign-in window, the trash
  button on event lists, the WhatsApp switch on profile edit, the dialog close cross and the info
  tips (which said "More info" in English in every language).
- The site header stays at the top again while you scroll. It had stopped sticking on 30 Jun,
  when a wrapper for printing was put around it.
- On the event page the mode, the kind and the team size are in your language (they were English
  capitals), and Location says Online only for online events (LAN events said Online too).
- An organizer's "Let teams submit their own map results" switch did nothing: the organizer edit page showed it
  but never loaded or saved it. It now saves.
- The line above the map picker told players "Nothing is counted until you approve it" (the
  organizer's line). It now asks which map they are sending a result for.
- The awards hall of fame showed "Ballots 2" for NFCA 2025, which read as two votes cast. It counts the
  season's polls, so it now says "Polls" (French "Sondages", Portuguese "Enquetes").
- The admin "Create leaderboard" page titles (Step 1 of 5, Basic Information, Manual Input and the rest)
  were English on the French and Portuguese site. They now use the same translated words as the
  organizer's leaderboard wizard.

### Security
- zod 4.1.13 to 4.6.7 (GHSA-mrhx-c7xc-m3w5, high: memory could run out while validating very large
  constrained lists) and happy-dom to 21.0.4 (GHSA-834v-8h66-3h79, high). Found by the security ledger in
  check-all, which was blocking every commit.

### Internal
- Design lint follows the Apple materials rule adopted for AFC on 23 Oct (inbox #375): `backdrop-filter: blur()`
  on chrome is no longer read as a decorative blur, and a `ring-1` edge on an element that carries `backdrop-blur`
  is allowed. Self-test 33 cases.

## v7.3.1 - 2026-10-22

### Fixed
- The awards hall of fame (`/awards/<season>`) and the poll pages open for visitors who are not
  signed in. They said "This awards season could not be found" to everybody signed out, because the
  page gave up before asking the server.

### Internal
- New known-bug catcher `fe-public-read-authheaders`: a client's shared read helper that demands a
  session fails the build. The ten admin-only clients that legitimately do are listed with the
  reason, and a listed file that stops matching fails too.

## v7.3.0 - 2026-10-22

### Added
- OCR reviews say when a player was "Remembered from your earlier reviews", and when a suggestion is
  held back because "You turned this player down for this name before". The standalone leaderboard
  review sends each player's decision back so the memory learns from it. In English, French and
  Portuguese (#334, #335).
- The screenshot batch shows each waiting map's place in line and the expected wait, e.g. "Waiting in
  line: 1 of your maps ahead, about 9 seconds" (#334).

### Fixed
- In the screenshot batch on a phone, each map's status and remove button were pushed off the card by
  the map picker.

### Security
- Next.js 16.3.8 to 16.4.1: two advisories published on 22 Oct 2026, a critical remote code execution
  in the image optimizer (GHSA-2464-fhr4-w9xw; the sharp 0.35.5 already in use was its stated
  workaround) and a high denial of service through Server Actions with no workaround
  (GHSA-p3m5-59mp-jv5r).

## v7.2.0 - 2026-10-22

### Added
- The OCR review says which reader read the screenshot, in words: "On-site reader", "On-site
  reader: check every row" with a note asking for a full check before saving, or the AI engine.
  In English, French and Portuguese, with a NEW tag for five days.

### Fixed
- The OCR review dialogs (event OCR and the standalone leaderboard screenshot batch) no longer run
  off the right edge of a phone; the table scrolls inside its own box.

### Security
- follow-redirects pinned to 1.16.1 or later (two high advisories, through axios).

## v7.1.129 - 2026-10-18

### Fixed
- The contact form, the partner application and the feedback dialog get a fresh bot check after
  each send, so a second try after a refusal (or a second contact message) is no longer refused as a
  bot.

### Internal
- known-bugs `fe-botcheck-no-reset` fails a form whose bot check never swaps its spent token.
- `scripts/release-version.mjs` says "already on AFC-B: the same release" once, not twice.

## v7.1.128 - 2026-10-17

### Fixed
- When the server refuses something (a payment that cannot start, a payout, the Help assistant being
  offline, a screenshot that cannot be read, an email news test send), the screen now shows the real
  reason instead of "Something went wrong" (AFC-B #134).
- An email news test send that Amazon SES refuses says why: the SMTP user is not allowed to send, an
  address is not verified while in the sandbox, sending is limited, or the SMTP login was refused
  (AFC-B #134, AFC_Frontend #113).

### Internal
- Releases follow rule R89: this changelog, `release.json` (one number with AFC-B), and the tag
  workflow checks a version tag before it builds (`scripts/release-version.mjs`).

## v7.1.127 - 2026-10-17

The last release labelled the old way: from v7.1.0 on, every release was given the next patch number
whatever it contained. This one shipped email news (AFC-B #132, AFC_Frontend #111). For anything
older, the git tags and their messages are the record.
