# NodeFM for Qortal — quick user and station guide

## Listen

Open `qortal://APP/NodeFM/` in Qortal Hub. Press Play to join the station's
current broadcast position. The station follows its published UTC schedule;
opening another device does not restart the broadcast. Keep Hub/the app open
for supported foreground playback.

Times on the radio page are on your own clock. The station time is shown below a
program when it differs. **Recently Played** lists the last songs that were on
air; press a song for its details. The list is short after the station or its
program was changed. In **Upcoming Schedule** the next program shows the time
left until it starts, in hours and minutes, and its length. A program that is on
air now shows only **ON AIR**.

**Full schedule** below Upcoming Schedule, or **Schedule** in the header,
opens the station's programs by **Day**, **Week** or **Month**, on your own
clock. **‹** and **›** move back and forward; **Today** returns to now.

On a wide screen **Station Notices** are shown beside the current song. Long
notices scroll slowly upward by themselves. Point at them or touch them to stop
and scroll by hand; they move on a few seconds after you leave. On a phone they
are a closed **Station Notices** bar below the song; press it to read them.

When the station has turned on light effects, slow lights move around the top
box of the radio page: Christmas lights, and spotlights, lasers or neon during
some programs. Nothing flashes. **✦ Effects** in the header turns them off or
on again for this browser. With the device's reduced-motion setting on, the
lights stay still.

**Auto / Light / Dark** in the header sets the color theme; the admin pages
use the same choice. Auto follows the device's light or dark setting. The
choice is kept in this browser.

Open **Playlists** to choose a public station or listener playlist. Playlist
controls operate on your personal listening queue. **Return to Live** joins the
station's current track and offset. Sharing copies a `qortal://` APP/playlist
link; listener links include the playlist publisher.

**My Likes** lists the tracks you liked, the newest first. **Play all** plays
them; **Make a playlist from these** starts a playlist draft with them, which you
publish from the playlist editor. The list icon (**Add to my playlist**) next to
a track, and the button in **Track Details**, add the track to one of your
playlists or to a new one. The change is saved as a draft; publish it from **My
Playlists** when you are ready. The arrow icon next to a track saves the audio
file; Hub asks where to save it.

**My playlists** uses your connected account and registered Qortal name. Your
public playlists can appear in public browsing; private playlists stay out of
that list. Submit music through **Submit Music**; the station team reviews it
before adding it to the station library. Audio Preview plays inside the app.

The message and tip buttons appear only when the station has enabled them.
**Message Owner** sends encrypted native
Hub Chat. The owner reads/replies in Hub's Chat panel. **Tip Station**
opens Hub's QORT approval. Review the recipient, amount and fee there. These
features always target the station owner, including when a collaborator is on
duty. Hub applies its normal balance/public-key requirements.

## Manage a station

The registered owner of the deployed APP name receives owner access. Open
**Admin** to manage the library, playlists/versions, station settings, notices,
submissions, schedules and Request Show definitions.

A typical station setup is:

1. Add audio from local files or an existing QDN resource; verify track duration.
2. Create a playlist, add tracks and publish a version. On a wide screen
   **Add Tracks** shows the station library and the playlist side by side.
   It hides the tracks already in the playlist and shows the newest first.
   **Added to station → Since vN** shows only the tracks that came after the
   playlist's last published version; **Add all N** puts every shown track at
   the end of the draft after a confirmation.
3. Select the default rotation/version in station settings, choose the station
   timezone/epoch and save.
   Later versions are not played by themselves: press **Put on Air** next to the
   version in the playlist editor. The default rotation is always shuffled.
   Songs of the same artist are kept apart when possible. A playlist published
   before version RC.11 needs a new version for this.
4. Optional: add jingles. Upload short station tracks, put them in their own
   private playlist and publish a version. In Station settings choose it under
   **Jingle playlist** and set **Songs between jingles**. After changing that
   playlist, save the station settings again.
5. Schedule playlist programs or recurring daily/weekly shows. **Playback order**
   decides whether a program is shuffled or keeps the playlist order. Request Shows
   generate a published lineup from likes with deterministic library fallback.
   **Longest track** (10 min by default) keeps long tracks, such as DJ sets, out
   of a Request Show, also from the fallback. A lineup that is already
   published does not change; it applies to lineups made after the change.

Optional: light effects. In Station settings, **Light effects → Christmas
lights** is Off, On, or automatic from 1 December to 6 January. **Default show
effect** (spotlights, lasers or neon) shows all the time. In **Schedule Program**
and the recurring-program editor, **Stage effect** gives a program its own
effect, or **No effect**; **Station default** uses the setting above. Save the
station or the program for the change to reach listeners.

The **Active listeners** card on the Admin dashboard counts the accounts that
liked a track, submitted music or made a playlist, today, in 7 and 30 days and
in all time, and lists the most liked tracks. Listening alone leaves no trace on
Qortal, so silent listeners are not counted. The station's own name is left out.

Local files stay in the browser until your Publish/Submit action. Bulk work lets
you edit metadata before **Publish selected** or **Submit selected**. Hub approves
the complete action in one batch, including media and metadata. The displayed station owner and the
account paying/publishing are separate when collaborators work on the station.

One audio file may be up to 500 MiB, and one batch up to 2 GiB. Rows that were
published are removed from the batch; rows that were not selected or did not
publish stay for the next try.

## Recurring programs

In **Schedule Program**, choose **Repeat → Daily / Weekly**, enter Start date
and optionally End date, then save. The **Choose program period** dialog offers
1 month by default, 2/3/6 months or a custom end up to 12 months. Review the count
and dates, then **Continue to Hub approval** for the one complete batch.
Back returns without publishing. **Once** uses both dates for one program.

The separate recurring-program editor has the same date controls and review.
There is no automatic renewal/payment; extend a series explicitly. See the
[schedule UI guide](QORTAL-SCHEDULE-UI.md) and
[batch publishing](QORTAL-BATCH-PUBLISHING.md).

## Collaborators / DJs

Only the APP owner can open **Admin → Manage admins** to add or remove named
accounts. Enter a Qortal name (or a wallet that owns a registered name), review
the resolved name/address, then save. A collaborator manages the full station
except adding/removing administrators. Each writer publishes under their own
registered name and pays from their own wallet.

Removing an administrator retains their accepted station content and prevents
future station updates from that grant. It does not transfer their wallet or
private messages. Reopen the current app on every working device after updates.
See [collaborator details](QORTAL-COLLABORATORS.md).

If a Request Show has no published lineup, the default rotation plays instead and
the Admin dashboard shows a warning.

## Playlist cover

A playlist shows its own cover if it has one, otherwise the cover of one of its
tracks, otherwise the station picture. To add an own cover open **Edit Info**
(Admin → Playlists → playlist, or your playlist under **My Playlists → Edit**),
then **Choose cover** and **Save cover**. Hub approves the image and the
playlist record together. **Remove own cover** returns to the track cover. A
listener playlist needs to be published once before it can get a cover. Images
up to 2 MB are accepted.

## Delete a playlist

**Admin → Playlists → (playlist) → Delete Playlist** removes a station playlist
and all its versions in one station update that Hub approves. It is refused
while the playlist is the default rotation, the jingle playlist, or used by a
program that has not ended at least a day ago; change those first. The tracks
stay in the library.

Your own listener playlists have **Edit** and **Delete** on their playlist page
and in **My Playlists**. Qortal keeps every record, so a deleted listener
playlist stays on QDN, private and marked as deleted; NodeFM no longer shows it.
A copy the station already accepted stays with the station. A draft that was
never published is only removed from this browser.

When tracks of a playlist were removed from the station later, the playlist
still opens and says how many tracks are left out.

## Block a sender

Submitted tracks and playlists wait for review. **Block sender** on a pending
submission (Library → Listener Uploads, or Playlist Submissions) stops that
account:

- its pending submissions are hidden from the review lists;
- its Likes are not counted, also not for Request Shows;
- the account sees "This station does not accept submissions from your
  account." instead of the submit form.

Tracks that were accepted before stay in the library. The blocked list is in
**Station settings → Blocked Senders**; **Unblock** removes an account from it.
Blocking and unblocking are a station update that Hub approves. Qortal cannot
stop anyone from publishing on QDN; NodeFM only ignores what a blocked account
sends.

## Remove content

**Remove** in the library first lists where the track is used: the default
rotation, upcoming programs and playlists.

Library tracks, notices, schedule entries/recurrences and unused historical
playlist versions have removal actions. Hub approves a durable station update.
After propagation, removal applies on other current clients and survives
reopening. Audio and cover files remain on QDN. A version still used by the
station or a schedule is protected; change those references first. Removing a
recurrence removes its future concrete events before removing the series intent.

If the operation partially completes, reopen/refresh to inspect the surviving
records before taking another action. Never assume a timeout means no
transaction was broadcast. An unavailable reference check blocks version deletion
until a read-only refresh succeeds.

## Common questions

**Does NodeFM need an Icecast/Liquidsoap server?** No. The browser derives the
current program from published metadata and plays QDN audio.

**Why does the phone stop after Hub is suspended?** This port supports
foreground playback; screen-lock/background execution is outside its scope.

**Where does the picture of the DJ come from?** A track without its own cover,
or a playlist with no cover of its own or of its tracks, shows this station
picture. Add a cover in the library or to the playlist to replace it.

**Why is a larger station playlist published as DOCUMENT?** Station metadata is
stored in bounded documents so longer records do not exceed the 25 KiB physical
JSON limit. Playlist references continue to work through NodeFM.

**Why did a new item not appear on another device immediately?** QDN indexing,
download and building take time. Refresh after propagation; an already signed
transaction should not be sent again just because indexing is slow.

**Why is a change refused because the previous one is not visible yet?** The node
does not show your last change yet, and a new one would erase it. Wait a few
minutes, reload and try again. Do not continue on another device before your last
change is visible there.

**What should I do with an unknown publication result?** Keep the source/journal,
use **Check pending publications** where available and check exact saved resources.
Continue only missing work after resolving the previous outcome.

For deployment and release packaging, see the [release runbook](RELEASE.md).
For the combined RC.7 test, see [phases 3–4](QORTAL-PHASE3-4.md#combined-native-acceptance).
