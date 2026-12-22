# Bengali Department Routine — Instant NFC Class Schedule

A lightweight, zero-dependency, mobile-first college routine web app for the **Department of Bengali, Serampore Girls' College**, connected exclusively to your personal Google Sheet copy **`sgc routine`** (read-only).

## Connected Routine Source
- **Sheet:** `sgc routine` (personal copy only — original college sheet is untouched)
- **Faculty:** `AH` (14 classes), `NDC` (10 classes), `SC` (13 classes), `SS` (14 classes) — **51 Bengali department classes/week** across **Monday–Saturday**
- **Strict Department Filtering:** Only Bengali subject rows are included (cross-department faculty with matching initials such as Education `SC` and Computer Science `SS` are excluded automatically).

## Features
- **Instant NFC View:** Tap a teacher's NFC tag (`?teacher=AH`, `?teacher=NDC`, `?teacher=SC`, `?teacher=SS`) to open their **In Class Now** card (live progress bar, remaining minutes, semester/category, large room badge) and **Today's Upcoming Classes** immediately.
- **Weekly View (`Mon–Sat`)** & **All Bengali** department switcher.
- **Built-in `.xlsx` / `.csv` Importer & Live Google Sheet Copy Sync:** Re-import an exported `sgc-routine.xlsx` anytime, or sync directly from your `sgc routine` Google Sheet copy if shared as *Anyone with the link → Viewer*.
- **Direct NFC Tag Writer:** Program NFC tags directly in Chrome on Android (`NDEFReader`) or copy teacher URLs for **NFC Tools** on iPhone/Android.

## Files
- `index.html` — Mobile-first app shell and modals
- `styles.css` — Light/dark Warm Editorial Academic theme
- `parser.js` — Zero-dependency pure-JS `.xlsx`, `.csv`, and Google Sheet CSV parser filtered for Bengali department faculty
- `app.js` — Live clock, present/upcoming status engine, weekly view, importer & Web NFC writer
- `routine-data.json` & `sample-data.js` — Full 51-class Bengali schedule synced from `sgc routine`
- `sgc-routine.xlsx` — Local read-only export snapshot of `sgc routine`
