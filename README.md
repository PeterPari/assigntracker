# Assignment Tracker

A one-page assignment tracker with a shared list, a progress bar, subtasks, optional start and end times, optional subject, due date and assignment type columns, and drag to reorder. It is a single self-contained HTML file (`index.html`), published as a Claude Artifact or deployed on Netlify (see [Deploy on Netlify](#deploy-on-netlify)). Dark theme, system sans-serif. Works with a mouse on a desktop, by touch on an iPad (see [On an iPad](#on-an-ipad)) and on an iPhone (see [On an iPhone](#on-an-iphone)), in Safari or as a home-screen app.

The page shows no words. Everything is an icon (the menu included) except placeholders, units (`hr`, `hrs`, `min`), clock text (`AM`, `PM`), the percentage in the progress bar, tooltips, the one message in the all-done popup, the picture that popup shares, and the question in the save popup. Tooltips appear after a long hover (800 ms).

## What it does

| Feature | Behavior |
| --- | --- |
| Row | Status icon, assignment name, duration, with a colored banner on the left edge for its subject. Subject, due date, assignment type and times can be added from the menu. |
| Status | Click cycles ○ not started, ◐ in progress, ● done. Gray, yellow, green. A done row is dimmed with a slight green tint, has no strikethrough, and stays in place. |
| Name | Shows the placeholder when empty. Click to edit inline. Enter commits, Esc cancels. |
| Duration | Click to edit inline. Hours and minutes fields both show while editing. After commit the empty unit disappears: `30 min`, `1 hr`, `2 hrs`, `2 hrs 30 min`. Stored as total minutes. |
| Add | `+` under the list adds a row at the bottom. A row needs both a name and a duration. |
| Delete | `×` appears when you hover a row (on an iPad, when you touch it). On a task with its subtasks open, its box runs the full height of the task and its subtasks. |
| Subtasks | A down caret appears beside the `×` when you hover a task. Click it to open the task's subtasks under it; a task with none opens with an empty subtask ready to type. A subtask is a status (○ ◐ ●, click cycles) and a name (placeholder `Subtask`). Enter adds the next subtask right below; Enter on an empty one ends the list. A small dashed `+` bar under the subtasks, like the one under the list, adds one at the end. It only appears (and takes room) while the task is hovered or the keyboard is in it, so otherwise the task ends at its last subtask; and `×` on hover deletes one. Drag a subtask to reorder it inside its task. |
| Subtasks and the task | The subtasks drive their task: starting or finishing one makes a not-started task in progress, finishing the last one makes the task done, and reopening one of a done task puts it back in progress. Marking the task done by hand marks every subtask done; un-marking it leaves them as they are. The progress bar still counts tasks only. |
| Showing subtasks | A task that is not done and has subtasks always shows them, and has no caret. When the task is done they fold away, and the caret opens them again (and closes them). Which tasks you opened with the caret is remembered on this device only. |
| Reorder | Drag any row, including from its name or status icon. A task with its subtasks open moves with them. By touch, hold the row still for a moment, then drag; a quick swipe scrolls the page instead. |
| Menu | Hamburger icon in the header. Opens a small drop-down under it with icon toggles (each has a tooltip): subject (book), due date (calendar), assignment type (tag), then times (clock) and chaining (link). The drop-down stays open while you change several toggles, and closes on a second click on the hamburger, an outside click, Esc (focus returns to the hamburger) or tabbing out. |
| Subject, Assignment type | Optional columns, off by default, shown right after the name (subject first, type after the due date). Free text, up to 100 characters. While empty they show the grey placeholders `Subject` and `Assignment type`, as the name shows `Assignment`. Click to edit inline; Enter commits, Esc cancels; empty is fine. A row can be dragged by these cells. |
| Subject banner | A solid 5px strip on the left edge of every row, colored by subject, whether or not the Subject column is showing. It updates when a subject edit commits. The color is worked out from the text (not stored): case and spacing do not matter, and common aliases count. Anything that matches none of the classes, and an empty subject, gets a neutral grey. |
| Due date | Optional column, off by default, between subject and type. A date input; clearing it removes the date. Stored as `YYYY-MM-DD`. |
| Reload | Circular-arrow icon at the right end of the header. Reloads the page, which reads the shared list again, so changes made on another device show up. A save still waiting is sent first. The icon spins once as it goes (skipped when the system asks for reduced motion). |
| Loading | While the shared list is being read (every time the page opens, so after a reload too), the logo, a green check in a ring, draws itself over and over in the middle of the page, and the add button is hidden. It fades in only after about 150 ms, so a quick read never flashes it. When the read ends, with a list, with nothing saved yet, or with an error, it gives way to the rows or the empty list. No words. With reduced motion it stands still, fully drawn. |
| Clear | Trash icon, bottom-right. First click arms it (red), second click clears the list for every viewer. |
| Save | Floppy-disk icon, left of the trash. Adds the done rows to the save history in the shared database, as one save. Nothing is downloaded and the list does not change. Assignments saved on an earlier night are highlighted, and a small popup above the button asks `Would you like to save these again?`: the check saves them again with the rest, the × saves only the new ones. Greyed out until a row is done (a finished row that is not started or in progress is not saved). The result shows as a tooltip on the button, which turns into a check for about two seconds. |
| Download saves | Hold Shift and the save icon turns into a download arrow (tooltip `Download saves`); Shift-click the button. Downloads every save so far as one CSV file, `assignment-saves-YYYY-MM-DD.csv`, oldest first. A popup in the look of the all-done one then says what the file holds, like `Downloaded 15 days, 30 assignments, and 5 assignment types` (days the saves were made on; different assignments, one saved on several nights counting once; different assignment types), and closes with its ×, Esc or a click outside it. It saves nothing, and works with an empty list: the arrow is never greyed. While you type in a text box Shift leaves the icon alone, since it only makes capitals there, unless the pointer is on the button. Letting go of Shift, or switching to another window, brings the floppy disk back. A result (`Downloaded`, `Could not download`) is never replaced by the arrow while it shows. On a touch screen with no mouse (an iPad), the menu has a download arrow at the bottom that does the same, since there is no Shift to hold. |
| Progress | Thick bar at the top with the percentage inside: `½ (done rows ÷ rows + done minutes ÷ total minutes)`. In-progress rows count as 0. |
| Times | Clock toggle in the menu, off by default. Off: no start or end time is visible anywhere. On: each row shows a 12-hour start and an end (start + duration). An end past midnight is plain clock time (`1:15 AM`). Entered starts persist through off and on. |
| Chaining | Link toggle in the menu, on by default, shown while times are on. On: only the first row's start is entered, every lower start is the previous end, and with no first start every start and end is blank. Editing the start of a row that follows the row above asks first, with two choices and a cancel: scissors ("Cut and continue") keeps chaining on, gives that row the new start and lets the rows after it continue from it; the broken-link icon ("Disable chaining") turns chaining off. Esc or a click elsewhere cancels. Off: every row uses only its own entered start, and a row with no start has a blank end. Turning chaining on again discards every lower row's own start, including cuts. |
| Start time on in progress | Marking a row in progress while times are shown fills its start with the current time, and the start stays editable. Chained, that start cuts the chain before the row (the row above keeps its own end) and the rows after it continue from its end; chaining stays on. Unchained, it is simply the row's own start. |
| End time on done | Marking a row done while times are shown fills its end with the current time: the duration becomes start-to-now, so chained rows below, progress and the saved list follow. |
| End correction | Once a row is done, click its end time to correct it (hour, minute, AM/PM). The new end sets the real duration (end minus start, wrapping past midnight), so chained rows below, progress, and the saved list all follow. Not editable before the row is done, or when the row has no start. |
| All done | Checking off the last open row pops up a centered message over the page: `Peter finished all of his assignments in 2 hours and 30 minutes`. The time is the total of every row's duration, worded in full (`45 minutes`, `1 hour`, `1 hour and 1 minute`). Close it with the × button, Esc, or a click outside it. |
| Share | A small share icon in the popup, left of the ×. It draws a picture (1200 × 630, saved at 2x) in the app's own colors: the all-done sentence, the total time, how many assignments and the date, and a full progress bar. It never shows assignment names, so it is safe to post. The picture goes out the best way the page can: the system share sheet, else a copy to the clipboard (the picture, plus the sentence as text for pasting into a plain text box), else a PNG save through the `downloads` capability, which asks the viewer to confirm. The result shows as a tooltip on the button, which turns into a check for about two seconds. |
| Recalculation | Reordering, deleting, or editing a duration recalculates chained times. The first start stays in the first slot. |

### Choices where the brief was silent

- Inline edits commit on blur as well as on Enter. Esc always cancels.
- A finished row can't lose its name or duration; an empty commit restores the old value.
- An unfinished row stays on screen so it can be completed, is never saved, and isn't counted in progress. Pressing `+` while one exists focuses it instead of adding another.
- Start times are typed as hour, minute and an AM/PM button. `:` or two digits move to minutes; `a` and `p` set AM/PM; 13–23 read as 24-hour.
- Marking in progress replaces any start already there with the current time, only while times are shown. Un-marking keeps the recorded times.
- Chained, a row with its own start (a cut) is edited directly with no popup; clearing it rejoins the chain. A row that still follows the row above shows the two-choice popup. The cut choice is focused first, and is disabled when the entered start is empty.
- Chained reordering and deleting: an unstarted first row's start is a plan and stays in the first slot; a started row keeps its own start wherever it goes.
- Marking done fills the end only when times are shown and the row has a start. If the start is more than 12 hours ahead of the current time (finished early), the planned duration is kept. Un-marking a row keeps the recorded duration; finishing it again records the new time.
- Editing a done row's end changes its duration, never its start. An end equal to the start, or an empty one, is ignored.
- Turning chaining off keeps only starts that were entered. Computed starts are not copied into the rows.
- The armed trash disarms after 4 seconds, on any other click, or on Esc.
- The three column toggles, `Times` and `Chaining` are saved with the list, so every viewer sees the same setup.
- A subtask with no name yet is a draft: it never counts toward its task, is never stored, and is dropped when its name loses focus empty (or on Esc). One draft per task: `+` or the caret moves to an existing draft instead of adding another. A named subtask can't lose its name; an empty commit restores it.
- Deleting a subtask counts as a subtask change, so deleting the last open one finishes its task. The all-done popup still opens only from a status click (on a task or a subtask).
- A subtask status change records times on its task exactly as a status click on the task would (the start when it goes in progress, the end when it becomes done), only while times are shown. A done task that goes back to in progress keeps its start.
- Subtasks are part of the list, not of the nightly saves: the save history and the CSV are unchanged.
- Subject, due date and type never decide whether a row is finished (that is still a name and a duration), so an unfinished row, with or without them, is not saved or counted.
- The all-done total is the sum of the rows' durations. With times shown, a row marked done records start-to-now, so the total is the time really spent; with times hidden it is the planned total.
- The all-done sentence is fixed: `Peter finished all of his assignments in …`, in the popup, on the picture and in the shared text. One person uses this tracker, so nothing asks for a name.
- The all-done popup opens only when a status click finishes the list. It stays quiet when a finished list loads, when deleting the last open row leaves only done rows, and when an edit changes a done row. Un-marking a row and finishing it again shows it again, with the current total. An unfinished draft row is ignored, as it is in progress.
- While the popup is open, keyboard focus stays on its close button, and returns to the status button on close. The click that dismisses it does nothing else.
- The picture is drawn when the popup opens, so a click can send it at once (some browsers only allow sharing straight from a click). It uses flat colors only: a gradient is dithered by the browser and made the PNG about nine times larger.
- Inside the artifact frame the browser's share sheet is refused, so there the button copies to the clipboard first and saves as a PNG if the clipboard refuses. Where the page runs outside the frame and the share sheet is allowed, it goes there first.
- Closing the share sheet or declining the save confirmation is not an error and shows nothing. A busy confirmation says `Try again in a moment`; a dead end says `Could not share`, and the button works again afterwards.
- Keyboard focus starts on the × (not the share button), so the Enter that finished the last row cannot share anything. Tab cycles between the two buttons.
- A small warning icon appears in the header only when the list could not be saved or loaded (no database, view-only access, or a failed write).
- The save history is meant to pile up night after night, so that one day it can show how long each assignment type usually takes in each subject. Each save is its own small document, so the history has no practical size limit for nightly saving (the Artifact database holds 25,000 documents), and saving never rewrites an earlier save.
- A repeat is an assignment (the same row, by its id) that is in any earlier save, whatever has changed since. The highlight and the popup show only when there is one; otherwise Save saves at once. The × with only repeats on the list saves nothing and says `Nothing new to save`. Esc, a click anywhere else, or a second click on the save button cancels the whole save. Focus starts on the check, Tab cycles between the two, and focus returns to the save button.
- To find repeats, Save reads the whole history first. If it cannot (no database, or a failed read), it says `Could not save` and writes nothing. A failed write, or a full database, also says `Could not save`.
- A save holds everything about each done row whatever the menu shows: name, subject, type, due date, minutes, and the start and end the page works out (chained times included, empty when a row has none). Rows that are not done (not started, in progress, or no name or duration) are left out. Older saves that still hold such rows are ignored by the download and its counts.
- The download has one line per saved row, with the columns `Saved, Assignment, Subject, Due, Type, Minutes, Start, End, ID`. `Saved` is the local date and time of the click, the same on every line of one save. `ID` is the same on every line of one assignment, so an assignment saved on two nights can be matched up. `Minutes` is a number, so it can be summed or averaged.
- Every row in the file is done. `Minutes` is the time really spent when the row was marked done while times were shown (marking it done records start-to-now, and its end can be corrected). Otherwise it is the duration you typed: a plan. For the "how long does it usually take" question, use rows saved with times on.
- A text cell that starts with `=`, `+`, `-` or `@` is written with a leading `'`, so a spreadsheet shows it instead of running it as a formula. Cells with a comma, quote or line break are quoted. The file starts with a UTF-8 byte order mark so Excel reads accents correctly.
- Shift-click with nothing saved says `Nothing saved yet`; when the history cannot be read or no file can go out it says `Could not download`. Declining the download confirmation shows nothing.

### Subject colors

The colors come from the school schedule PDF (the fill of each class block). History and Philosophy share one yellow in the schedule, so Philosophy is a deeper yellow here to tell them apart. The first rule that matches the subject text wins, in this order.

| Class | Color | Also matches |
| --- | --- | --- |
| Philosophy | `#E6B31C` | `phil`, `Western Philosophy` |
| History | `#FBDE71` | `hist`, `US History`, `Advanced US History B` |
| Research | `#C4A484` | `Research Practicum B`, `practicum` |
| AICS | `#65F2EE` | `AI`, `CS`, `Comp Sci`, `Computer Science`, `Adv. AI & Comp Sci` |
| Physics | `#6BF6AF` | `Classical Physics A` |
| French | `#F9A95C` | `French IV` |
| English | `#EE899C` | `English 11`, `Lit`, `Literature` |
| Math | `#91C1F3` | `Maths`, `Pre-Calculus`, `Calculus`, `Algebra`, `Geometry`, `Trig`, `Statistics` |
| No match, or empty | `#4A5160` (grey) | |

The matching is `subjectKey` in the `<logic>` block of `index.html`, and the colors are the `--subj-*` variables at the top of its CSS.

## Data

Documents in the artifact database (as an Artifact) or in the `docs` table of Netlify Database (on Netlify). `tracker/list` is the list:

```json
{
  "v": 1,
  "times": false,
  "chain": true,
  "cols": { "subject": true, "due": true, "type": false },
  "rows": [
    { "id": "lq3k9x2a1b", "name": "Essay draft", "mins": 150, "status": 1, "start": 540, "subject": "English", "due": "2026-10-14", "type": "",
      "subs": [{ "id": "lq3kb1c9zz", "name": "Outline", "status": 2 }, { "id": "lq3kb2d0yy", "name": "First draft", "status": 1 }] }
  ]
}
```

- `mins` is total minutes. `status` is `0` not started, `1` in progress, `2` done.
- `cols` says which optional columns show. `subject` and `type` are text (up to 100 characters); `due` is `YYYY-MM-DD` or `null`. Documents saved before these existed have no `cols` and no row fields, and load with every column hidden and empty.
- `subs` is the row's subtasks in order, each with an `id`, a `name` (up to 200 characters) and a `status` like a row's. A row without subtasks has no `subs`; up to 100 per row are kept. Which tasks are opened with the caret is not here: it is kept in the browser (`localStorage`, key `subsOpen`).
- `start` is minutes since midnight, or `null`. When `chain` is true a row without a start follows the end of the row above; a row with one cuts the chain there.
- The list is read once when the page opens. There is no live sync: the latest write wins, and a viewer sees other people's changes after reopening the page.
- Writes are debounced, sent one at a time, and skipped when nothing changed. If the list could not be read, the page never writes over it. Edits made before the list arrives are merged in.

Each save is its own document, `saves/<k>`, in the `saves` collection. They are read only when the save button is clicked, never when the page opens:

```json
{
  "v": 1,
  "k": "001791504903000-x7k2q1",
  "at": "2026-10-07 22:15:03",
  "rows": [
    { "id": "lq3k9x2a1b", "name": "Essay draft", "subject": "English", "type": "Essay", "due": "2026-10-14", "status": 2, "mins": 150, "start": 540, "end": 690 }
  ]
}
```

- `k` is the document id: the save time in epoch milliseconds, zero padded to 15 digits so ids sort by time, then a random tail so two saves never collide. The history is read in pages of 500, ordered by `k`.
- `at` is the local date and time of the click. `start` and `end` are minutes since midnight, or `null`. The other row fields are as in the list.
- A save is only ever created, never changed. Writing one again with the same `k` (a retry) leaves one document.

## On an iPad

The same page adapts when the screen is touch only (CSS `hover: none` and `pointer: coarse`); a desktop with a mouse is unchanged.

| What | How |
| --- | --- |
| Size | Buttons and rows are about 40px tall, so a finger hits them, and text is 16px, so Safari does not zoom in when a field takes the cursor. A quick second tap is a second tap, never a zoom. |
| Hover | Touch has none. The row you last touched shows what a hovered row shows: its `×`, its caret, and the subtask `+` bar and subtask `×`. A tap where one of these is still hidden only shows it, so nothing is deleted by a tap on a button you could not see. Touching another row moves them there; touching outside the rows hides them. Hover highlights are off, so nothing stays lit after a tap. |
| Reorder | Hold a row (or a subtask) still for 0.3 s, then drag it. Moving before then is a scroll. A hold that ends without moving does nothing, not even the tap under it. |
| Upright | With times shown, a held-upright iPad has no room for everything on one line, so the start and end move to a second line of the task, on the right. Subject and type share the room with the name. The page never scrolls sideways. |
| Keyboard | Return on the on-screen keyboard is Enter. There is no Tab or Esc: tap the minutes field to get to it, and hiding the keyboard commits an edit as clicking away does. AM/PM is a tap; Safari takes the cursor out of the time when a button is tapped, so the page puts it back and the edit goes on. |
| Download saves | The download arrow in the menu. On the Netlify site the CSV goes to the share sheet, where `Save to Files` puts it in Files (a home-screen app has no downloads bar). If the sheet is refused, it is a plain download. |
| Share | The all-done popup's share button opens the share sheet. |
| Edges | The header, the save and trash buttons and the bottom of the list keep clear of the status bar and the home indicator (`env(safe-area-inset-*)`). |

### Add it to the Home Screen

Open the Netlify site in Safari, tap the share button, then `Add to Home Screen`. It opens full screen with the green check icon, dark up to the top edge (`apple-mobile-web-app-capable`, status bar style `black-translucent`).

A home-screen app does not keep the browser's login box (and may never show it), so the 401 page is itself a small password form. It posts the password to `/__login`, which sets a session cookie, and the app reloads signed in. The cookie lasts 400 days, so the app stays signed in across launches. Signing in through the browser's login box sets the same cookie. The reload button in the header is the way to see changes made on another device, since a home-screen app has no reload of its own.

The tests run Chromium with Playwright's iPad profiles (touch, no hover, iPad Pro 11, iPad Mini and iPad 7th generation sizes, upright and sideways), tapping through the touch screen and sending long presses and drags as raw touch events. They do not run real Safari, so what only Safari does (its share sheet, its date picker) is covered by stand-ins.

## On an iPhone

Made for the iPhone 17 (base model) held upright, in Safari or as a home-screen app. The page switches to this layout on a touch screen no wider than 500px (CSS `(pointer: coarse) and (max-width: 500px)`); the desktop and the iPad are unchanged. Everything else on the iPad applies here too: the sizes, tap to show, long press to drag, the menu's download arrow, and Add to Home Screen.

| What | How |
| --- | --- |
| Cards | Each task is a rounded card with its subject color as a strip down the left edge. The first line is the status, the name (in larger, heavier type) and, on the card last touched, the caret and the `×` at the top right. |
| Chips | Under the name, the duration comes first, then the subject, due date and assignment type when the menu shows them, as small grey chips that wrap. With times shown, the start and end take a line of their own. Tap a chip to edit it in place, as anywhere else. An empty start is a dashed chip; an empty due date says `Due date`, since iOS draws nothing in an empty date field. |
| Subtasks | Under the name, inside the card. |
| Dock | `+`, save and trash sit in a row at the bottom, in reach of a thumb, on a solid strip clear of the home indicator. `+` adds a task as the bar under the list does elsewhere. The dock steps aside while a field has the cursor (the keyboard covers that spot anyway). |
| Header | Sticky and solid (no blur, which would redraw on every scroll frame), and in a home-screen app it covers the status bar and the Dynamic Island. |
| Popups | The chaining question opens under the start time. The save-again question spans the screen above the dock and points at the save button. |
| Keyboard | Return says Next on the name, subject, type and subtask fields. Durations and times use the number pad, which has no Return: the bar above the keyboard moves to the minutes, and its Done commits the edit, as tapping away does. |
| Drag | Dragging a card down to the dock, or up to the header, scrolls the page. |

`tests/phone.test.mjs` runs Chromium with an iPhone profile at the iPhone 17's size (402 × 874, 3x), touching through the touch screen and sending long presses and drags as raw touch events. It does not run real Safari.

## Drag and drop

Vanilla Pointer Events, no library. The list is small and uniform, so about 60 lines cover it: no download, nothing blocked by the artifact CSP, and full control over the click-versus-drag line so inline editing keeps working. The same code drags tasks and the subtasks inside one task; items may differ in height (a task with its subtasks open is taller), and one passes another once its leading edge reaches the other's middle. Rows slide aside while you drag, the page scrolls near the window edge, and the drop animates with FLIP. A mouse drags after 5px of movement; a finger or pencil after a 0.3 s hold, and once it drags, its `touchmove`s are cancelled so the page does not scroll under it.

## Files

```
index.html                  the page (artifact source: <title>, <style>, markup, <script>)
netlify.toml                Netlify build, publish directory, security headers
scripts/build.mjs           makes dist/index.html: index.html as a full page plus the shim below
scripts/netlify-db-shim.js  gives the page `claude.use('db')` and `claude.use('downloads')` on a normal website
scripts/make-icons.mjs      draws the app icons into public/ (`npm run icons`)
public/                     copied into dist/ as is: manifest.webmanifest, apple-touch-icon.png, icons/*.png
netlify/functions/db.mjs    Netlify Function for /api/db/*
netlify/lib/docs-api.mjs    the handler behind it (the list, each save, and the list of saves), shared with the tests
netlify/edge-functions/auth.mjs  Netlify Edge Function in front of every path: the site password
netlify/lib/auth.mjs        the Basic Auth check behind it, shared with the tests
netlify/database/migrations/  SQL migrations for Netlify Database
tests/logic.test.mjs        unit tests for the pure logic block (formatting, schedule, progress, all-done, reorder, storage)
tests/e2e.test.mjs          Chromium tests for every feature, with the database mocked
tests/harness.mjs           wraps index.html like the publisher does and provides the mock database and `downloads` capability
tests/api.test.mjs          the /api/db handler against a real embedded Postgres, with the real migrations
tests/netlify.test.mjs      Chromium tests of the built page + handler + Postgres, under the CSP from netlify.toml
tests/netlify-harness.mjs   embedded Postgres and a small server for the two files above
tests/auth.test.mjs         the site password: the Basic Auth check, the session cookie, and the edge function that applies them
tests/pwa.test.mjs          the manifest and icons, and that the files a browser fetches to install the app are served without the password
tests/ipad.test.mjs         Chromium as an iPad: touch sizes, tap to show, long-press drag, upright layout, the menu download
tests/phone.test.mjs        Chromium as an iPhone 17: the card layout, the dock, tap to show, long-press drag, the popups on a narrow screen
tests/login.test.mjs        the password form behind the 401 and the session cookie, in Chromium as an iPad home-screen app
```

The script keeps all pure logic between `/* <logic> */` and `/* </logic> */`, which is what the unit tests load.

## Run the tests

```
npm install        # playwright, @netlify/database, @netlify/database-dev
npm test
```

Chromium is expected at the Playwright default location (`PLAYWRIGHT_BROWSERS_PATH`). Set `PLAYWRIGHT_PATH` if Playwright is installed somewhere unusual. `api.test.mjs` and `netlify.test.mjs` start their own in-memory Postgres (PGlite), so they need no Netlify account or network.

## Install as an app (Mac)

The Netlify site can be installed, so it gets its own icon (the green check in a circle) and its own window, without browser tabs or an address bar.

- **Safari** (macOS Sonoma or later): open the site, then File, Add to Dock. Safari takes the icon from `/apple-touch-icon.png`.
- **Chrome or Edge**: open the site, then use the install button at the right of the address bar, or the browser menu's install entry. The icon comes from the manifest.

Things to know:

- If you added the site to the Dock before the icons existed, the browser kept the icon it found then (a generic one, or Netlify's). Remove that Dock app (right-click, Options, Remove from Dock, and delete the app from your Applications folder), deploy this change, then add it again. The icon is fixed at install time and does not update by itself.
- `public/manifest.webmanifest` and the PNGs in `public/` are copied to `dist/` by the build. They are the only files served without the password (`PUBLIC_PATHS` in `netlify/lib/auth.mjs`; `tests/pwa.test.mjs` fails if `public/` and that list drift apart). Browsers fetch them on their own, without the page's login, so behind the password they got a 401 and the install fell back to a generic icon. They hold only the app's name and picture. The page and `/api/db/*` still need the password.
- Installing does not remove the password: the installed app asks for it like the browser did, and it needs a connection, since the list lives on the server. There is no service worker, because Chrome and Edge do not need one to install and a cached copy of the page would only go stale after a deploy. A Safari Dock app does not share its login with Safari, so expect to be asked for the password when you first open it; after that the session cookie keeps it signed in.
- To change the picture, edit `scripts/make-icons.mjs`, run `npm run icons` (it needs Playwright's Chromium, like the tests) and commit the PNGs: the Netlify build does not download a browser, so it cannot draw them. `*.png` is git-ignored except under `public/`.

## Install as an app (Windows)

`desktop/` is a Windows app (Electron) that opens the Netlify site in its own window, with the green-check icon in the Start menu, on the desktop and in the taskbar.

- **Install**: download `AssignmentTracker-Setup-<version>.exe` from the repository's [Releases](https://github.com/PeterPari/assigntracker/releases) and run it. It installs for the current user only (no admin) and starts the app. The installer is not code-signed, so the first time Windows SmartScreen says "Windows protected your PC": More info, Run anyway.
- **Sign in**: the app shows the site's password form. The session cookie is kept in the app's own profile, so it stays signed in.
- **Same list as the website**: the app *is* the website, so it reads and writes the same Netlify Database. Like a browser tab, it reads the list when it opens; the reload icon (or F5, Ctrl+R) reads it again.
- **Updates**: every deploy of the site reaches the app on its next load. The app itself checks GitHub Releases on launch, downloads a newer version in the background and installs it when the app is closed.
- No connection: a retry button instead of the list.

To release a new version of the app: run `npm version 1.5.0 --no-git-tag-version` in `desktop/` (it sets the version in `package.json` and `package-lock.json`), commit, then push a matching tag (`git tag v1.5.0 && git push origin v1.5.0`). `.github/workflows/desktop-release.yml` builds the installer on Windows and publishes the release, with the `latest.yml` the installed apps read. A change to the site alone needs no new app release.

To try it or build it locally: `cd desktop`, `npm install`, then `npm start` (run it) or `npm run dist` (installer in `desktop/dist/`).

## Deploy on Netlify

`index.html` is an Artifact fragment (no `<html>`, no `<head>`) and its list lives in the Artifact runtime's database. For Netlify, `index.html` stays as it is and the build adds what is missing:

1. `npm run build` (`scripts/build.mjs`) writes `dist/index.html`: a full HTML page with the title and styles in `<head>`, plus `scripts/netlify-db-shim.js`, which provides the same `claude.use('db')` and `claude.use('downloads')` the page already calls. The shim stores the list through `GET`/`PUT /api/db/tracker/list` and each save through `PUT /api/db/saves/<k>`, and reads the history with `GET /api/db/saves` (every save, ordered by id; the shim applies the query's filter, order and limit). "Download" is an ordinary browser download.
2. `netlify/functions/db.mjs` answers `/api/db/*` and keeps the document in the `docs` table of [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/) (managed Postgres). Only `tracker/list` and `saves/<k>` (`k` up to 64 letters, digits, `-` or `_`) are accepted, up to 256 KB each, plus `GET` on the `saves` collection. No migration is needed for the saves: they are rows of the same `docs` table.
3. `netlify/database/migrations/` creates the table. Netlify applies migrations automatically before every production deploy and deploy preview. Each deploy preview gets its own database branch seeded from production, so previews never touch the live list.
4. `netlify/edge-functions/auth.mjs` puts the site behind one shared password, so Netlify's own site password (a Pro plan feature) is not needed. It runs before everything else, so it guards the page and `/api/db/*` alike (only the manifest and the app icons are left open, see [Install as an app](#install-as-an-app-mac)). The browser asks for the password once with its own login box (HTTP Basic Auth); the username is ignored, so anything works. Where there is no login box (an iPad home-screen app), the 401 page is a password form that signs in through `/__login` instead. Either way a session cookie (`tracker_session`, HttpOnly, Secure, 400 days) keeps the browser signed in; it is derived from the password, so changing `SITE_PASSWORD` signs everyone out. The password is the `SITE_PASSWORD` environment variable, never part of the repository.

To deploy: import the repository in Netlify (build command, publish directory and Node version come from `netlify.toml`). The `@netlify/database` dependency is what makes Netlify provision the database on the first deploy. Netlify Database is available on credit-based plans only.

Then set the password: in Netlify, Site configuration, Environment variables, add `SITE_PASSWORD` (leave all deploy contexts ticked so deploy previews are protected too) and redeploy. Until it is set, the whole site answers `503` ("The site password is not set") instead of being served open. Pick a long passphrase: the edge function does not limit guesses, and the browser's login box has no log out.

Run it locally with `npm run dev` (builds, then `netlify dev`, which serves the page, the function and the edge function, and starts a local Postgres). Locally the migrations are not applied for you: with `npm run dev` running, run `npm run db:migrate` in a second terminal, once and again whenever a migration is added. Edit `index.html`, then restart `npm run dev` to rebuild. Give it a password with `SITE_PASSWORD=something npm run dev`, or a `.env` file containing `SITE_PASSWORD=something` (`.env` is git-ignored).

Things to know:

- There are no accounts, only the one shared password. Anyone who has it can read, edit and clear the list, just as a shared Artifact lets everyone write. The Claude Artifact copy is not on Netlify, so the password does not apply to it.
- Sync works as before: the list is read once when the page opens and the latest write wins. A save that fails shows the warning icon, and a list that could not be read is never overwritten.
- On Netlify the share button tries the share sheet, then the clipboard, then saves a PNG; the save is a plain download with no confirmation step. The saves CSV (Shift-click on save) is the same kind of plain download.

## Publish as a Claude Artifact

Publish `index.html` as a Claude Artifact with the `db` and `downloads` capabilities (`capabilities: { db: {}, downloads: true }`). `downloads` is how the share button saves a picture when the clipboard refuses, and how Shift-click on the save button hands over the saves CSV (each one asks the viewer to confirm). Anyone who can write shared data (Contributor and up) can edit the list; view-only viewers see the list and the warning icon if they try.
