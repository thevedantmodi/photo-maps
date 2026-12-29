# Upload protocol: Framelog exports → Photo Maps

**Status: version 1 implemented, 2026-12-28.** Server and Upload tab in this repo; the client
is [Framelog](https://github.com/thevedantmodi/framelog) (`core/upload`, its
`docs/PROTOCOL.md` section 16). Sections 1 and 2 record the reasoning from before it was built.

One upload contract, used by both the admin Upload tab and Framelog, and enforced in code.

## 1. What shapes the design

- **The API already works for a script.** `src/proxy.ts` accepts Basic auth on `/api/upload`
  and `/api/admin/*`, so the UI's three calls can be made from Go today.
- **File bytes can't go through a function.** Vercel caps request bodies at 4.5 MB. Exports in
  `~/Photos/processed` run from 9 MB to 182 MB (median 37 MB across JPG, PNG and HEIC). The
  presigned PUT to R2 has to stay.
- **Location is mostly missing.** No file seen under `processed/2026` carries GPS. An unattended
  upload would publish photos that aren't on the map.
- **Some have no date either** (a few PNG exports), which the UI covers with a manual field.
- **The folder holds more than photos:** `.psb`, `.psd`, `.xmp`, `.arw`, `.mov`, `print/`.
- **Names collide.** `x.png` and `x.jpg` slugify to the same slug, and `process` upserts, so the
  second silently replaces the first and resets caption and alt text to what it was sent.

### 1.1 Where metadata comes from

| Field | Source |
|---|---|
| Date, camera, lens, exposure | The export's own EXIF, read by the server as for any UI upload. |
| Date or camera the export lacks | Framelog's `catalog.db`, matched by the `hash8` in the filename. Not every export has a catalog row. |
| Location | Typed into the GPS field of Lightroom Classic's Library Metadata panel, only on the photos picked for export. Coordinates come from Google Maps (right-click the spot, click to copy) or a phone photo taken there. Export with **Remove Location Info** unticked. |
| Slug | The export's Title (Lightroom's Metadata panel), else its filename; the user can override it. |
| Caption, alt text | Typed in Lightroom's Metadata panel (Caption; Alt Text is in the IPTC fields) and read from the export, or typed in the admin. |

Reading caption and alt text from the export is the one server change here. It needs no new
request fields.

- The server reads them, so the Upload tab gets it too. Caption is `dc:description` or IPTC
  `Caption-Abstract`; alt text is XMP `Iptc4xmpCore:AltTextAccessibility`.
- Precedence: a value sent in the request, then the value the photo already has, then the file.
  So an export never overwrites text edited in the admin.
- Read from the original before it is resized and deleted.
- Untested: that `exifr` returns both fields from a Lightroom JPEG (it may need its `xmp` and
  `iptc` options). Check with a real export first.

### 1.2 Export folders

Framelog creates these folders, and sorts `web/`, `full/` and `print/` by month.

```
~/Photos/
├── originals/          ARW raws                        ~46 MB each
├── all-photos/         Lightroom Classic catalog       (37 GB total, mostly previews)
└── processed/
    ├── web/YYYY/MM/    JPEG 3200 px, sRGB              ~1-3 MB each     uploaded
    ├── full/YYYY/MM/   JPEG q100 full size, P3         ~20-35 MB each   cool ones
    ├── print/YYYY/MM/  TIFF 16-bit, Adobe RGB          ~200 MB each     when ordering
    └── edits/          .psd / .psb                     ~200 MB - 2+ GB  Photoshop work to keep
```

Export sizes are estimates. Only `web/` is ever uploaded. `originals/`, the catalog
(`all-photos.lrcat`) and `edits/` can't be remade from anything else, so back those up.

### 1.3 Lightroom Classic export presets

Select a photo, **File → Export**, set the values below, then click **Add** under the preset
list and name the preset.

| Setting | Web | Full | Print |
|---|---|---|---|
| Export To | Specific folder: `processed/web` | Specific folder: `processed/full` | Specific folder: `processed/print` |
| Existing files | Ask what to do | Ask what to do | Ask what to do |
| File Naming | Filename (unchanged) | Filename (unchanged) | Filename (unchanged) |
| Image Format | JPEG | JPEG | TIFF |
| Quality / compression | 85 | 100 | ZIP |
| Bit Depth | (JPEG is 8-bit) | (JPEG is 8-bit) | 16 bits/component |
| Color Space | sRGB | Display P3 | Adobe RGB (1998), or the lab's profile |
| Resize to Fit | Long Edge, 3200 pixels, Don't Enlarge | off | off, or the print size at 300 ppi |
| Output Sharpening | Screen, Standard | off | Matte or Glossy Paper, Standard |
| Metadata | All Metadata | All Metadata | All Metadata |
| Remove Person Info | ticked | ticked | ticked |
| Remove Location Info | **unticked** (the map needs it) | unticked; tick before sending to others | ticked |

- `full/` is Display P3 for Apple screens and wallpapers. Export an sRGB copy for unknown
  devices or picky sites.
- `web/` is sRGB because the server converts to sRGB anyway (see Later, section 9).
- Keep the filename: Framelog matches exports to the catalog by the `hash8` in it.
- Export to the top of each folder. Framelog is what would sort into `YYYY/MM/`.
- Ask the print lab before using Print. Many take only sRGB JPEG: then use JPEG, quality 100,
  with their color space or profile.
- Export for print when ordering, since paper, size and profile depend on the lab. Keep the file
  if you might reorder.

## 2. Transport options

| Option | Verdict | Why |
|---|---|---|
| **HTTP: presign → PUT to R2 → process** | **Use** | It is what the UI does. No new infrastructure, one code path. |
| One multipart POST to the site | No | 4.5 MB body limit. |
| WebSocket | No | Vercel supports it, but bytes still go to R2 and the client already knows its own progress. |
| Framelog writes to R2 and Neon directly | No | Production DB and R2 keys on the Mac, and resizing and EXIF rules duplicated in Go. |
| Drop in an R2 inbox prefix, server processes on an event | Later | Metadata needs a side file and errors become asynchronous. Worth another look with the Rust worker. |
| Framelog serves files on localhost, admin page pulls them | No | Reuses the UI, but needs CORS and a browser open for every batch. |

## 3. Protocol v1

```mermaid
sequenceDiagram
    actor You
    participant LR as Lightroom Classic
    participant F as Framelog
    participant S as Photo Maps
    participant R2
    participant DB as Database

    You->>LR: pick photos, paste GPS
    LR->>F: export to processed/web/
    F->>F: file into web/YYYY/MM
    You->>F: upload these
    F->>F: check EXIF, fill date or camera from catalog.db
    F->>S: POST /api/upload/check
    S-->>F: new, same shot or name taken
    You->>F: replace, upload as new or skip
    F->>S: POST /api/upload
    alt slug taken and if_exists = fail
        S-->>F: 409 exists
    else
        S-->>F: upload_url, key
        F->>R2: PUT file
        F->>S: POST /api/admin/process
        S->>R2: read original
        S->>R2: write thumb and large
        S->>DB: save as draft (replace keeps status)
        S->>R2: delete original
        S-->>F: ok, status
    end
    opt draft
        You->>S: check caption and alt text, publish
    end
```

The admin Upload tab makes the same calls (check, prepare, PUT, process).

All bodies are JSON. Both clients send `Content-Type: application/json`.

### 3.0 Check

`POST /api/upload/check`. Read-only, one call for a whole batch (up to 100 files). It answers
"already posted?" before any bytes are sent.

```json
{
  "protocol_version": 1,
  "files": [
    { "friendly_name": "9bc1f02e-2", "original_name": "20261104_181300_9bc1f02e-2.jpg" }
  ]
}
```

```json
{
  "ok": true,
  "files": [
    {
      "friendly_name": "9bc1f02e-2",
      "result": "same_shot",
      "suggested_name": "9bc1f02e-2",
      "matches": [
        {
          "friendly_name": "kyoto-fushimi",
          "status": "published",
          "caption": "Fushimi at dusk",
          "thumb_url": "https://…"
        }
      ]
    }
  ]
}
```

| `result` | Meaning | Choices |
|---|---|---|
| `new` | No photo has this shot or name. | Upload |
| `same_shot` | A photo's `original_name` has the same `hash8`. | Replace, upload as new, skip |
| `name_taken` | The name is used by a different shot. | Upload under `suggested_name`, replace, skip |

- The server reads `hash8` from `original_name` (`_([0-9a-f]{8})(-[0-9]+)?` before the
  extension). Names without one get only the name check. The client sends no hash.
- `suggested_name` is a free slug.
- With several matches, the user picks which one to replace.

The answer then travels in ordinary prepare and process fields:

| Choice | `friendly_name` | `if_exists` | `if_same_shot` |
|---|---|---|---|
| New file | own slug | `fail` | `fail` |
| Replace | the match's name | `replace` | `allow` |
| Upload as new | `suggested_name` | `fail` | `allow` |
| Skip | nothing is sent | | |

Both routes check again, so a photo posted between `check` and upload returns `409` and is
never duplicated or overwritten silently.

### 3.1 Prepare

`POST /api/upload`

```json
{
  "protocol_version": 1,
  "friendly_name": "kyoto-fushimi",
  "original_name": "20261104_181217_4a66885d.png",
  "content_type": "image/png",
  "size": 182000000,
  "if_exists": "fail",
  "if_same_shot": "fail"
}
```

```json
{
  "upload_url": "https://…",
  "key": "originals/kyoto-fushimi.png",
  "expires_in": 300
}
```

Change from today: the client no longer picks the R2 key. The server derives it, so a caller
can't overwrite a thumbnail or share card. `if_exists: "fail"` or `if_same_shot: "fail"`
returns `409` before any bytes are sent. Prepare takes `original_name` too, for the same-shot
test.

### 3.2 Upload

`PUT <upload_url>` with the file as the body and the same `Content-Type`.

### 3.3 Process

`POST /api/admin/process`

```json
{
  "protocol_version": 1,
  "key": "originals/kyoto-fushimi.png",
  "friendly_name": "kyoto-fushimi",
  "original_name": "20261104_181217_4a66885d.png",
  "caption": "",
  "alt_text": null,
  "lat": 34.967,
  "lon": 135.773,
  "gps_cleared": false,
  "date": null,
  "if_exists": "fail",
  "if_same_shot": "fail",
  "publish": false
}
```

```json
{ "ok": true, "friendly_name": "kyoto-fushimi", "status": "draft", "lat": 34.967, "lon": 135.773 }
```

`protocol_version`, `if_exists`, `if_same_shot` and `publish` are new. The rest is what the UI sends now.

### 3.4 Field rules

| Field | Rule |
|---|---|
| `friendly_name` | `^[a-z0-9]+(-[a-z0-9]+)*$`, max 80. Only the browser enforces the slug today. |
| `content_type` | `image/jpeg`, `image/png`, `image/heic`. Anything else is rejected. |
| `size` | 1 byte to 250 MB. Advisory: a presigned PUT doesn't enforce it, so `process` checks the object's real length. |
| `key` | Must equal the key derived from `friendly_name` and the content type. |
| `lat`, `lon` | Both numbers in range, or both null. |
| `date` | `YYYY-MM-DDTHH:mm` or null. Used only when the file has no date, as now. |
| `if_exists` | `fail` or `replace`. The UI sends `replace` after a confirm. |
| `if_same_shot` | `fail` or `allow`. |
| `publish` | `false` stores a new photo as `draft`, unless a token upload is complete (§5). A replace keeps the old status. |
| Unknown fields | Rejected. |

### 3.5 Errors

`{ "ok": false, "error": "<code>", "message": "<text>" }`

| Code | HTTP | Client does |
|---|---|---|
| `bad_request` | 400 | Stop. It's a bug. |
| `unsupported_version` | 400 | Stop. Update Framelog. |
| `unauthorized` | 401 | Stop. Fix the token. |
| `exists` | 409 | The name is taken. Run `check` again and ask. A name a photo was renamed away from stays taken, even with `if_exists: "replace"`; `check` reports it as `name_taken` with that photo's current name in `matches`. |
| `same_shot` | 409 | The shot is already posted. Run `check` again and ask. |
| `too_large`, `unsupported_type` | 413, 415 | Skip the file. |
| `upload_missing` | 409 | Start again from 3.1. |
| `processing_failed` | 500 | Retry from 3.3, then from 3.1. |

A `401` from the proxy is plain text today, so clients must not assume a JSON body.

## 4. Auth

| Option | Verdict |
|---|---|
| Basic auth with `ADMIN_PASS` | Works now, no server change. But the Mac holds full admin, including delete, and rotating it signs out every session. |
| **Bearer `UPLOAD_TOKEN`** | **Recommended.** Accepted only for `POST /api/upload/check`, `POST /api/upload` and `POST /api/admin/process`. Revocable on its own. Store it in the macOS Keychain, not `framelog_config.json`. |
| Signed requests or OAuth | More than one user on one machine needs. |

Token callers can't ask to publish: `publish: true` is refused. The server publishes a new token
upload itself when the file is complete (§5). They can `replace`, which is needed
for re-exports. Note that replacing a published photo changes what visitors see at once, so
Framelog sends `replace` only after a click.

## 5. Drafts

Framelog sends `publish: false`. A new photo is published anyway when the file itself carries a
Title, caption, alt text, location and date. Anything less is a draft, published in the admin
after checking caption, alt text and pin. A replace keeps the status the photo already has.

Public queries already filter on `status = 'published'`. Still needed:

- A publish action in the Manage tab (`PATCH` can't set `status` today).
- Set `created_at` at publish time, or the feed and weekly digest will date the photo from the
  draft upload and may skip it.
- Skip share card generation until publish.

The alternative is for Framelog to collect location and caption itself. That means a map picker
in Swift, a second copy of the UI that will drift.

## 6. Enforcing it in code

1. **One schema, in Photo Maps:** `src/lib/uploadContract.ts`, using `zod` (already installed as a
   transitive dependency; add it directly). Request and response types come from `z.infer`.
2. **Server:** both routes parse with the schema (`.strict()`), and nothing reads `req.json()`
   fields that didn't pass through it.
3. **UI:** `UploadTab.tsx` builds its bodies with the same types and takes `slugify` from the same
   module. A renamed field then fails `tsc`.
4. **Go:** golden JSON fixtures, committed in `contract/upload/v1/`: valid and invalid requests,
   responses and errors. A TS test (`node:test` via `tsx`) asserts the schema accepts or rejects
   each. A Go test in Framelog asserts its structs marshal to the valid ones byte for byte
   (after key ordering) and decode the responses.
5. **Drift:** Framelog vendors the fixtures; its CI compares the copy with Photo Maps `main`.

A generated JSON Schema (`z.toJSONSchema`) can sit beside the fixtures as documentation, but it
drops cross-field rules such as the lat/lon pair, so the fixtures are the real check.

## 7. Framelog side

- New package `core/upload`, reusing the existing patterns: injected HTTP client and base URL,
  so tests never reach the network.
- **Explicit trigger only.** `outgest` must not upload by itself: an export isn't a decision to
  upload.
- Date or camera missing: look up `hash8` in `catalog.db`, write the tags with `exiftool` to a
  temporary copy and upload that. The export itself is never modified.
- `dry_run` lists each file's slug and what it lacks (location, date), so it can be fixed in
  Lightroom before uploading.
- IPC command `upload_photos`. First call: `paths` with `dry_run: true`, which returns each
  file's `check` result. Second call: `files`, each with `path`, `action` (`new`, `replace`,
  `upload_as_new`, `skip`) and `friendly_name`. A file that needs a choice and has none is
  skipped and reported. Add it to
  Framelog's `docs/PROTOCOL.md` in the same commit, with a new log prefix.
- Upload only `.jpg`, `.jpeg`, `.png`, `.heic` from `processed/web/YYYY/MM/`. Never `full/`,
  `print/` or `edits/`.
- Filing needs a change: `outgest` and `outgestwatcher` look only at the top level of
  `processed/` today. They must also watch `web/`, `full/` and `print/` and sort each into its
  own `YYYY/MM/`, and leave `edits/` alone.
- One file at a time. Record `(sha256, friendly_name, uploaded_at)` locally to skip repeats.
- Default slug is the UI's: the slugified Title, else the slugified filename. Let the user override
  it, since it is the public URL.

### 7.1 Upload screen

In the Framelog panel: **Upload to Photo Maps**, pick files, then review before anything
uploads. The list comes from `dry_run`.

```
Upload 3 photos as drafts

✓ 4a66885d.jpg      new
⚠ 9bc1f02e-2.jpg    already posted as "kyoto-fushimi"
                    [Replace]  [Upload as new]  [Skip]
⚠ 77d0aa31.jpg      no location

                              [Upload]
```

- A same-shot file asks on its own row. Replace is the default suggestion, never applied
  without a click. Upload stays disabled until each one is answered.
- Replace keeps the link, caption, location and status. Upload as new suits a different crop
  or a black and white version.
- The admin Upload tab asks the same three choices after a file is picked.

## 8. Server behaviour

- `process` deletes the R2 original only after the database row is saved, so a retry finds it.
- `process` loads the whole file into memory with a 60 s limit. A 182 MB 16-bit PNG has not been
  tested against that.
- **Replace swaps the picture only.** Keep caption, alt text and location unless a new value is
  sent (an explicit flag clears them), keep `status`, and update `original_name`.
- **Re-exports** (`name-2.jpg`) get a new slug. If an existing photo's `original_name` has the
  same `hash8`, `check` reports `same_shot` and the user chooses (section 3.0). Never replace
  automatically: two crops of one shot share a `hash8`.
- **Stray originals.** An upload that is never processed, or fails before the delete, stays in
  R2 under `originals/`, with its GPS. Whether that prefix is publicly readable is unchecked.
  The admin lists these objects (name, size, age) with a delete button, for manual cleanup.
  Leave out uploads younger than an hour. No automatic expiry.

## 9. What's left

- Set `UPLOAD_TOKEN` in the deployment, then the same value in Framelog.
- Check whether `originals/` is publicly readable on the live bucket.
- Try the largest real export against the deployed 60 s limit (section 8).
- Caption and alt text reading is tested with a generated file, not a Lightroom export.

### Later (tabled)

Keep Display P3 on the site. `sharp` converts to sRGB and drops the profile by default. Both
`process` and `rotate` would need to keep it, then `web/` could export P3. Test with a real P3
file, including HEIC, which is converted to JPEG before resizing.

## 10. Open decisions

1. `.mov` exports: out of scope here, since the site takes images only.

Decided: Framelog uploads are drafts; its button says Upload; its token can replace but not
publish.

Decided: uploads come from the 3200 px `web/` JPEG, not the full export. The server keeps only
1600 px and 300 px copies, so nothing on the site is lost.
