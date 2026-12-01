# Karriera Juaj API

The backend uses Express, CommonJS, and the existing MySQL tables in [DBCREATE/dbcreate.txt](DBCREATE/dbcreate.txt).

## Run locally

1. Start your existing MySQL server and check that `BACK/.env` points to the existing database. Use [BACK/.env.example](BACK/.env.example) as a template if you need a new file.
   For a database created before automatic expiration was added, apply [DBCREATE/add_opening_expiry.sql](DBCREATE/add_opening_expiry.sql) once before starting the updated backend.
   For a database created before saved searches were added, apply [DBCREATE/add_opening_search.sql](DBCREATE/add_opening_search.sql) once after the expiration migration.
2. Generate a signing secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set `JWT_SECRET` in `BACK/.env`. Keep that file and any real credentials out of version control.
3. From the repository root, run the commands below. The default server address is `http://localhost:5002`. Point Postman's `baseUrl` at the same port if you set `PORT`.

   ```sh
   cd BACK
   npm ci
   node app.js
   ```

## User frontend

Open `http://localhost:5002` after starting the backend. The Albanian interface supports searching and filtering active openings, viewing the original posting, registration and login, saved jobs, profile edits, and private CV uploads and downloads.

The catalog can filter by location, contract type, and work mode. Signed-in users can save the current criteria with **Ruaj kërkimin**. New openings added to the catalog that match a saved search appear under **Njoftimet**. The app shows one notification per posting per account, even when multiple saved searches match.

1. In **CV-ja ime**, upload a PDF or DOCX, then open **Kontrollo tekstin**. The backend extracts selectable text locally. If a document only contains images, enter your skills and experience in the review field. Edit out personal identifiers and save the reviewed text.
2. In **Përputhjet**, click **Gjej përputhjet**. The server searches all active openings and sends up to six candidates to Gemini. Select **Shiko përputhjen** to see the percentage, requirements supported by your CV, and items to check. Expand **Si u llogarit përqindja** for the evidence and scoring details. When Gemini is unavailable, estimated scores are labeled and requirements are grouped by text overlap with the CV.
3. In **Aplikimi**, select a posting to request targeted CV suggestions or draft a cover letter in Albanian or English. Choose a tone, edit the resulting draft, then copy or download it.

Gemini receives the selected job descriptions and reviewed CV text only when you request comparison or opt into using the review for application material. The original file is kept in MySQL. A replacement clears the reviewed text and requires a new review.

<details>
<summary>Homepage artwork and ImageGen prompt</summary>

The [homepage photo](BACK/public/images/career-hero.png) was generated with the built-in ImageGen tool.

```text
Original photographic image for the right-hand half of an Albanian/Kosovo job portal homepage, landscape ~3:2. Clean, premium editorial workplace photography, no text or graphics. A confident young Balkan woman with dark brown hair neatly tied back, wearing a creamy light oatmeal blazer over a white shirt, using a slim neutral laptop and smiling thoughtfully while looking toward the left. Framed waist-up, seated at a light desk, person centered slightly right; leave room around face for responsive crop, place her head roughly one fifth down. Contemporary understated coworking office with a very large window with soft daylight and lightly blurred plants in the background. Warm natural skin tones, airy neutral cream and muted olive-green details, organic, believable photo. A glass and notebook on desk are fine. No logos, no words, no watermarks, no collage, no photographic text. The website adds all text and graphic overlays separately.
```

</details>

## Gemini

Set `GEMINI_API_KEY` in `BACK/.env` using a key from [Google AI Studio](https://aistudio.google.com/api-keys). The backend uses `gemini-3.5-flash-lite` by default. Set `GEMINI_MODEL` to use another Gemini text model.

Run `npm run gemini:check` from `BACK` to send a short test prompt. Backend features can call `generateText(prompt)` from `services/geminiService.js` to receive the generated text.

## KosovaJob scraper

The backend scans KosovaJob when it starts and every two hours while it is running. Python reads the public listing cards. Node loads existing KosovaJob links from `OPENING` before Python requests any descriptions, then uses the same MySQL pool as the API to insert new openings. The scraper treats `www`, trailing slashes, and tracking parameters as equivalent when comparing links. A MySQL lock prevents two backend processes from running the same scan at once.

On a fresh Windows checkout, install Python 3.10 or newer and set up its environment from the backend directory.

```powershell
cd BACK
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r scrapers\requirements.txt
```

On Linux or macOS, use `python3 -m venv .venv` and `.venv/bin/python -m pip install -r scrapers/requirements.txt` from the same directory. Set `KOSOVAJOB_PYTHON` in `BACK/.env` if your Python executable is elsewhere. Set `KOSOVAJOB_SCRAPER_ENABLED=false` to disable automatic scans.

To preview up to two new descriptions without writing to MySQL, run this from `BACK`.

```sh
node services/kosovaJobScraper.js --dry-run --limit 2
```

Run `node services/kosovaJobScraper.js` from `BACK` for an immediate import. The scraper follows `robots.txt`, spaces its requests, and stores descriptions as plain text. It skips postings without a text description, such as image-only ads. It uses KosovaJob’s industry when available and `Uncategorized` otherwise. An import leaves existing openings in place, including jobs that disappear from the homepage.

Portal Pune runs on the same two-hour schedule as a separate import. It reads the active-posting sitemap and displays public listing facts with a link to the original posting. The date shown by Portal Pune is treated as inclusive through that day in Kosovo local time. Use `node services/kosovaJobScraper.js --source portalpune --dry-run --limit 3` to preview a scan, or set `PORTALPUNE_SCRAPER_ENABLED=false` to disable its automatic scans. The importers leave location, contract type, or work mode blank when the source provides no usable value.

## Endpoints

Job postings may have an optional `expires_at` deadline in Kosovo local time (`YYYY-MM-DD HH:mm:ss`). The scraper reads this value from KosovaJob and fills missing deadlines on older imports as it revisits them. A background check marks expired postings inactive at startup and every minute. API requests filter out expired postings as soon as the deadline passes, including in saved jobs and recommendations. Rows with no recorded deadline remain eligible according to their active status.

Send JSON for the listed request bodies, except for CV uploads. Protected requests use `Authorization: Bearer <token>`.

| Method | Path | Access | Input and success response |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | `email`, `password`, `name` → `201` with the new account |
| POST | `/api/auth/login` | Public | `email`, `password` → `200` with `token` |
| GET | `/api/users/me` | Signed in | `200` with `id`, `email`, `role`, `name` |
| PUT | `/api/users/me/info` | Signed in | `name` → `200` with `user_id` and `name` |
| POST | `/api/cv` | Signed in | Multipart file field `cv_file` → `200` for an upload or replacement |
| GET | `/api/cv/status` | Signed in | `200` with CV availability, byte size, and review status |
| GET | `/api/cv/review` | Signed in | `200` with locally extracted or previously reviewed text and a file version |
| PUT | `/api/cv/review` | Signed in | `text` and the current `version` → `204` saves the reviewed text |
| GET | `/api/cv` | Signed in | `200` with the file as a private attachment |
| DELETE | `/api/cv` | Signed in | `204` |
| GET | `/api/saved-jobs` | Signed in | `200` with saved records and the opening's `title`, `category`, `source`, and `link` |
| POST | `/api/saved-jobs` | Signed in | `opening_id` → `201` with the saved record ID and opening ID |
| DELETE | `/api/saved-jobs/:openingId` | Signed in | `204` |
| GET | `/api/openings` | Public | `200` with active openings |
| GET | `/api/openings/:id` | Public | `200` with one active opening |
| POST | `/api/openings` | Admin | `title`, `description`, `link`, `category`, `source` and optional `expires_at`, `location`, `contract_type`, `work_mode` → `201` with the created ID |
| GET | `/api/saved-searches` | Signed in | Saved search criteria for the current account |
| POST | `/api/saved-searches` | Signed in | `query_text`, `category`, `location`, `contract_type` and `work_mode` are optional |
| DELETE | `/api/saved-searches/:id` | Signed in | Removes a search from the current account |
| GET | `/api/job-alerts` | Signed in | New matching postings and the unread count |
| PUT | `/api/job-alerts/:id/read` | Signed in | Marks the alert for the given opening as read |
| POST | `/api/openings/matches` | Signed in | Empty JSON object searches all active openings. Optional `opening_ids` limits analysis to a supplied list of up to six IDs. Returns `200` with ranked percentages, per-match scoring breakdowns, analysis method, and the number of openings checked. |
| POST | `/api/openings/:id/assistant` | Signed in | `task` (`summary`, `interview`, `cv-advice`, or `cover-letter`) and optional `background`, `use_cv`, `language`, and `tone` → `200` with text generated by Gemini |

Requests can also return `400` for invalid input, `401` for failed authentication, `403` when an admin role is required, `404` when the requested record is unavailable, and `409` for duplicate emails, saved openings, or a CV that still needs review. CV uploads return `413` above the file-size limit and `415` for unsupported content. The application assistant returns `429` for request limits and `502` when Gemini generation is unavailable. Job matching returns keyword-based results in those cases. `GET /` serves the user frontend. The EJS marketplace demo remains at `/listings`.

## Test with Postman

1. Import [Karriera Juaj API.postman_collection.json](Karriera%20Juaj%20API.postman_collection.json). Set `baseUrl` if your port differs. Use a fresh example email when you want to register another test account.
2. Send **Register**, then **Log in**. The login request saves the returned JWT to `token`, and signed-in requests inherit it. Passwords for new accounts must be at least eight characters and fit within bcrypt's 72-byte limit.
3. In **Upload or replace CV**, select a local PDF or DOCX file for the `cv_file` form field. Send the upload, then use **Download my CV** to check the attachment. Try uploading another file to verify replacement. Send the delete request when done.
4. To test saving openings as a regular user, copy an existing opening's ID from **List active openings** into `openingId`. Send **Save an opening**, **List my saved openings**, and **Remove a saved opening**.
5. To test admin creation, use an existing admin's credentials in the local `adminEmail` and `adminPassword` values. **Log in as administrator** saves `adminToken`. **Create an opening as administrator** saves the newly created ID in `openingId`. If you need a development admin, register a separate account and have a database administrator grant the existing `admin` role to that specific account. Registration always assigns `user`.

   To grant that role in your local development database, substitute the email of your test account in this statement.

   ```sql
   UPDATE `USER` SET role = 'admin' WHERE email = 'local-admin@example.test';
   ```

## How the backend fits together

- A route applies middleware and delegates to a controller. The controller handles HTTP input and output, and the model runs parameterized SQL through the shared `mysql2/promise` pool. `?` placeholders bind user input as query values.
- Registration trims and lowercases the email, hashes the password with bcrypt, and inserts `USER` and `USER_INFO` in one transaction. If either insert fails, MySQL rolls back both. Login compares the submitted password with the stored hash, then issues a JWT that expires after one hour.
- JWT middleware verifies the signature and looks up the current user and role in MySQL. Controllers take the user ID from `req.user.id`. An administrator who is demoted loses access to opening creation even if their JWT has time left.
- Multer holds one CV in memory and caps it at 16,777,215 bytes. The backend checks PDF signatures and DOCX ZIP/Word XML structure, then stores the original bytes. DOCX validation also bounds ZIP entries and XML processing. MySQL's `max_allowed_packet` must leave room for the file and protocol overhead. Downloads are authenticated attachments with caching disabled.
- `SAVED_JOB` links users to openings. MySQL enforces one save per user and opening, and a `JOIN` supplies the opening fields returned by the list endpoint.

## Production considerations

Use HTTPS and rate-limit login, registration, and uploads before making the API public. The upload checks identify file formats. Pending work includes malware scanning, OCR for scanned CVs, refresh tokens, and logout-based token revocation. `CV.extracted_text` stores the user-reviewed text after confirmation.
