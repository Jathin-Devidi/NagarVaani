# NagarVaani

**Build to Ship Hackathon Submission — Multilingual AI-Agent Civic Grievance & Accountability Platform**

NagarVaani helps residents report local civic infrastructure issues (drainage overflow, water logging, broken streetlights, garbage pileups, road damage) by **voice, text, photo/video, or WhatsApp** in **English, Telugu (`తెలుగు`), or Hindi (`हिन्दी`)** (including code-mixing), routes formal complaints with an Official Grievance Dossier PDF directly to the right **GHMC / HMWSSB** office, and closes the accountability gap with **Resolution Truth ("Paper vs. Reality")** verification.

## Tech Stack
| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, Vite, Tailwind CSS, Leaflet (Esri Satellite + OSM + Photon geocoder), AudioWorklet + Web Speech API (`te-IN`/`hi-IN`/`en-IN`) |
| **Backend** | Python, FastAPI, SQLite, Pydantic, ReportLab (Official Grievance Dossier PDF), `httpx` |
| **AI & Multimodal** | Google Gemini (`google-genai`) structured outputs, audio transcription & vision proof verification, Groq `whisper-large-v3-turbo` (WhatsApp voice notes) |
| **Geo & Weather** | GeoJSON Ward/Zone boundaries (`wards.geojson`), Open-Meteo real-time rainfall forecast (6h/24h dynamic SLA escalation), OpenStreetMap Nominatim + Photon |
| **Dispatch & Messaging** | Idempotent `email_outbox` worker (SMTP / Dry Run / Sandbox / Live), Two-Way WhatsApp Agent (Meta Cloud API / Twilio / interactive Resolution Truth poll) |

## End-to-End Agent Workflow

```
RESIDENT (Web Voice/Text/Photo/Video OR WhatsApp Voice + Pin)
   │
   ├──► [1] Intake & Transcription (EN / TE / HI native scripts, PII redaction)
   │
   ├──► [2] Safety Guard (deterministic tel:112 banner on live wire, fire, flooding in home)
   │
   ├──► [3] Geo + Weather Triage (wards.geojson + Nominatim + Open-Meteo >= 5mm rain -> URGENT + DRF)
   │
   ├──► [4] Cluster Auto-Merge (150m radius -> increments Families Affected + cluster_update)
   │
   ├──► [5] Official Dossier + Recipient Resolution (OfficialCivicDossier + PDF + recipients.json)
   │
   └──► [6] Consented Dispatch & Two-Way WhatsApp Loop
           ├── Email Outbox (Dry Run / Sandbox / Live) -> GHMC / HMWSSB Office
           ├── WhatsApp Confirmation ("Forwarded to GHMC office")
           ├── Officer Zero-Login Reply: FIXED <CASE_ID>
           └── Citizen Resolution Truth Poll:
                 ├── ✅ Yes, It's Fixed -> Verified Closed
                 └── ❌ Still Broken     -> Auto-Reopened + Escalated L1 Email
```

## Quick Start (Local)
```powershell
# 1. Backend
cd backend
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000

# 2. Frontend
cd ..\frontend
npm install
npm run dev
```

---

## Chosen Vertical
**Civic Infrastructure & Local Governance (Citizen Grievance Redressal)** — designed around residents in Indian cities (modeled on Hyderabad) who face language barriers, unclear municipal department routing, ignored single complaints, and premature ticket closures.

## Approach & Decision Logic
1. **Multilingual Intake & Agentic Orchestration (`intake.py`, `orchestrator.py`)**: Uses Gemini JSON-mode + function calling (capped at 8 steps) with deterministic regex/keyword fallbacks so mixed-language reports never fail. Asks clarifying follow-ups when location is missing.
2. **Location Intelligence (`geo/`)**: Resolves GPS coordinates against versioned ward polygons (`boundaries.py`), nearby flood points (`risk_layers.py`), live Open-Meteo rainfall (`weather.py`), and Nominatim addresses (`geocode.py`).
3. **Deterministic Triage & Safety (`triage.py`, `safety.py`)**: Maps issues to the resolved jurisdiction's department, applies deterministic severity rules + up to `+2` context boosts (flood proximity + heavy rain), and enforces `tel:112` emergency alerts that the LLM can never downgrade.
4. **Clustering & Simulated-Clock Escalation (`cluster.py`, `followup.py`)**: Merges reports of the same issue within 150 m (boosting priority at 3+ families), tracks SLA timers using `db.sim_now()` for live demos, and requires resident verification before closing a case.
5. **Pluggable Dispatch (`dispatch/`)**: Routes complaints through `EmailDispatcher` (`dry_run` by default), `HandoffDispatcher` (one-tap call/Maps/tweet/MyGHMC package), and `GHMCIGSStubDispatcher`.

## How the Solution Works
1. A resident speaks or types a civic issue (e.g. Telugu/Hindi/English) and optionally shares GPS.
2. **Location Check** resolves ward, zone, authority, live rainfall, and flood-risk proximity.
3. **Triage & Safety** compute urgency, department routing, escalation path, and `112` safety guidance.
4. **Dispatch & Clustering** draft a bilingual complaint, dispatch via configured adapters, and merge nearby duplicate reports.
5. **Follow-up & Verification** escalate overdue cases along the authority chain and ask the resident to confirm before closing.

## Assumptions Made
- **No Public Municipal Write API**: GHMC/MyGHMC has no public submission API, so NagarVaani uses pluggable dispatch adapters (`dry_run` email + resident handoff) rather than scraping.
- **Static vs. Live Data**: Ward boundaries (`150 → 300` transition) and flood points are static reference datasets; only weather and resident reports are real-time.
- **Safe Defaults**: `EMAIL_MODE=dry_run` is enabled by default so no real municipal office is emailed during testing.
- **Single-Branch, Lightweight Repo**: `.venv`, `node_modules`, `.env`, and `*.db` are gitignored to keep the repository clean and well under 10 MB.

## Architecture

```
RESIDENT (Voice / Text: EN / TE / HI)
   │
   ▼
REACT + VITE + TAILWIND + LEAFLET (frontend/src/)
   ├── LandingPage.jsx · AuthScreen.jsx (Login / OTP Register / Reset)
   ├── App.jsx (Chat Report, Agent Trace, 112 Safety Banner, Time Machine)
   └── Dashboard.jsx (Cluster Map, Metrics, Seed/Wipe)
   │  HTTP + Cookies / Bearer (axios)
   ▼
FASTAPI BACKEND (backend/main.py)
   ├── orchestrator.py  ──► Gemini function calling (max 8 steps) + fallback
   ├── intake.py        ──► Language + structured extraction (llm.py)
   ├── triage.py        ──► Jurisdiction routing + deterministic severity & context boost
   ├── safety.py        ──► Deterministic safety rules + tel:112 action
   ├── complaint.py     ──► Bilingual draft + pluggable dispatch/registry.py
   ├── geo/             ──► boundaries.py, risk_layers.py, weather.py, geocode.py, context.py
   ├── dispatch/        ──► EmailDispatcher, HandoffDispatcher, GHMCIGSStubDispatcher
   ├── cluster.py       ──► 150 m haversine / location match, boost at 3+
   └── followup.py      ──► sim_now() SLA timers + escalation exhaustion
   │
   ▼
SQLite (backend/nagarvaani.db): cases · events · settings · users · sessions · otps
```

## Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install fastapi uvicorn python-dotenv pydantic google-genai pytest
copy .env.example .env   # add GEMINI_API_KEY (optional; deterministic fallbacks work without it)
uvicorn main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

## Demo Script
Run `python scripts/demo.py` (with backend running) or follow in the UI:
1. Submit `"మా ఇంట్లోకి నీళ్లు వస్తున్నాయి"` (water entering my house) -> **urgent**, **Call 112** banner, structured case.
2. Submit two more reports for the same spot -> cluster forms, `affected_count` rises to 3, priority boosts, map pin grows.
3. Time Machine `+2 days` -> automatic escalation to the next authority, logged in timeline.
4. Department marks fixed -> resident prompted in Telugu -> answers *"No, still broken"* -> case **reopened**.
5. Open **Community map and impact** dashboard to view impact metrics.

## Dashboard KPI Definitions (Computed Server-Side in `backend/metrics.py`)
- **Total Reports**: Count of all reports matching active filters.
- **Open Cases**: Cases with status `open`, `sent`, `escalated`, or `reopened`.
- **Families Affected**: Sum of distinct households (`affected_count`) across unique clusters (no double counting).
- **Active Clusters**: Clusters with `2+` reports not yet `verified`.
- **Urgent Open**: Active cases with `severity = urgent`.
- **SLA Breached**: Active cases where `sim_now() - last_action_at >= SLA_DAYS[severity]`.
- **Verified Resolution Rate**: `verified / (verified + reopened) * 100` (`n/a` when denominator is 0).
- **Reopen Rate**: `reopened / (fixed_claimed + verified + reopened) * 100` (`n/a` when denominator is 0).
- **Median Fix Time**: Median days from `created_at` to `resolved_at` for `verified` cases.

## Testing & Evaluation
- Unit tests: `cd backend && pytest`
- Multilingual eval (30 reports): `cd backend && python eval/run_eval.py`

## Real-Time vs. Reference Data
| Data | Live / Static | Source | Notes |
|---|---|---|---|
| Resident report & GPS | **Real-time** | Browser / User input | Stored per case |
| Precipitation (past/next 24h) | **Real-time** | Open-Meteo API | Cached 15 min by rounded lat/lng |
| Reverse-geocoded address | **Real-time** | OpenStreetMap Nominatim | 1 req/sec rate limit + cache |
| Ward & zone boundaries | **Static reference** | `backend/data/wards.geojson` (DataMeet / OpenCity) | GHMC is transitioning from 150 to 300 wards; boundary file is versioned and swappable |
| Known flood points | **Static reference** | `backend/data/flood_points.geojson` (OpenCity) | Community-maintained; absence of a point does not mean zero risk |

## Why No Auto-Submit to GHMC
There is **no public GHMC complaint-submission API**. NagarVaani intentionally avoids scraping or reverse-engineering MyGHMC/IGS and instead uses a pluggable `dispatch/` adapter layer (`EmailDispatcher`, `HandoffDispatcher`, and `GHMCIGSStubDispatcher` which activates only with official `IGS_API_URL` and `IGS_API_KEY` credentials).

## Limitations & Ethics
- **Boundary Freshness**: Ward boundaries are changing (150 → 300 wards); the active `boundary_version` is shown in the UI and stored on each case.
- **Forecasts & Community Datasets**: Weather is a forecast, not a guarantee; flood-point datasets are community-maintained.
- **Translations**: Telugu (`te`) and Hindi (`hi`) UI labels and context boost messages should be reviewed by native speakers before production deployment.
- **Privacy**: Only minimal contact/location details needed for routing are stored; raw personal details are not logged in agent traces.
- **Safety**: `safety.py` uses deterministic rules first and never allows the LLM to remove or downgrade an emergency warning (`tel:112`).
- **Safe Dispatch**: `EMAIL_MODE=dry_run` is the default so real municipal departments are never emailed accidentally during testing or demos.

---

## Voice Dictation + Auto-Report

Residents can dictate civic issues in **Telugu (`te`)**, **Hindi (`hi`)**, or **English (`en`)** (including natural code-mixing such as English landmarks or terms like `"drainage"`, `"streetlight"`, `"pothole"` inside Telugu/Hindi speech), edit the transcript inline, and generate a structured report in one tap.

### Dictation Architecture

```
Browser Mic (AudioWorklet 16 kHz PCM / MediaRecorder fallback)
   │
   ├── Engine A: WS /dictation/ws (~250 ms PCM chunks, ~2 s WAV flush)
   │      ├── Gemini audio understanding (GEMINI_TRANSCRIBE_MODEL)
   │      ├── parser.py (native script + lexicon.json + low_conf spans)
   │      └── guard.py (deterministic tel:112 safety check + PII redaction)
   │
   ├── Engine B: Optional Web Speech API preview (te-IN / hi-IN / en-IN)
   │      └── Disabled by default in privacy mode (DICTATION_ALLOW_BROWSER_PREVIEW=false)
   │
   └── Engine C: POST /dictation/transcribe (MediaRecorder webm/ogg/mp4 fallback)
          │
          ▼
POST /reports/from-dictation  ──►  ReportDraftCard (editable, EN + resident lang)
                                       │
                                       ▼ (explicit user tap)
                           POST /reports/{draft_id}/confirm  ──►  Case created (source="voice_dictation")
```

### WebSocket `/dictation/ws` Protocol
- **Client → Server (text JSON)**: `{"type": "config", "lang": "auto"|"te"|"hi"|"en"}` or `{"type": "stop"}`.
- **Client → Server (binary)**: 16 kHz, 16-bit signed little-endian mono PCM frames.
- **Server → Client (text JSON)**:
  - `{"type": "interim", "segment": {...}}`
  - `{"type": "final", "segment": {...}}` (includes `lang`, `confidence`, `low_conf`, `normalized`)
  - `{"type": "safety", "alert": {...}}` (immediate `tel:112` trigger on live wire, flood/sewage in home, collapse, fire, or injury)
  - `{"type": "error", "message": "..."}`
  - `{"type": "done"}`

### Privacy, Consent & Configurable Limits
- **Consent Gate**: On first mic tap, `ConsentCard.jsx` displays tri-lingual disclosure (`en`/`te`/`hi`) noting audio is sent to the server transcription service (and browser vendor service only if Engine B is enabled). Raw audio is **never stored** on disk or in the database; transcript storage is opt-in (`DICTATION_STORE_TRANSCRIPT_DEFAULT=false`).
- **PII Redaction**: `guard.py` masks phone numbers, 12-digit Aadhaar-like IDs, and emails before logging or draft storage.
- **Limits (`.env.example`)**: `DICTATION_MAX_SECONDS=180`, `DICTATION_SILENCE_STOP_S=8`, `DICTATION_MAX_AUDIO_BYTES`, and `DICTATION_RATE_LIMIT_PER_IP_PER_DAY=60`.
- **Native-Speaker Review**: Telugu (`te`) and Hindi (`hi`) UI labels, consent text, and safety banners should be reviewed by native speakers before production deployment.

### Dictation Demo Script (5 Steps)
1. Open **Report an Issue** and tap the **Mic** button; accept the consent prompt (notice transcript storage is unchecked by default).
2. Speak a code-mixed report (e.g., *"Madhapur main road లో drainage overflow అవుతోంది 3 రోజులుగా"*) and watch live text appear with the detected language chip.
3. Tap any softly underlined low-confidence word to view alternatives or edit inline; type at the cursor without overwriting dictated segments.
4. Click **Generate Report** to watch the progress trace (`Understood → Checking safety → Finding your ward → Complaint prepared`) and inspect the editable `ReportDraftCard`.
5. Tap **Confirm & Submit Case** to create the case (`source="voice_dictation"`), or test an emergency phrase (*"live wire fallen"*) to verify the immediate red `tel:112` banner while speaking.

### Manual Mobile-Phone Checklist
- **Android Chrome**: Verify `AudioWorklet` streams over `WS /dictation/ws` (Engine A) and `MediaRecorder` (`audio/webm;codecs=opus`) fallback works when offline/WS blocked.
- **iOS Safari**: Verify `MediaRecorder` (`audio/mp4`) fallback uploads cleanly to `POST /dictation/transcribe` after user gesture mic permission.
- **Background Noise & Silence**: Confirm silence >8s auto-stops and street noise does not emit hallucinated words.
- **Run Dictation Eval & Tests**:
  ```bash
  backend\.venv\Scripts\pytest.exe backend\tests -v
  python eval/dictation/run_dictation_eval.py
  ```

---

## Direct Municipal Email Dispatch & Escalation

Because GHMC does not expose a public complaint-submission API, NagarVaani uses **direct formal email** (`backend/dispatch/email_dispatcher.py` + `email_outbox`) alongside the official hand-off package (MyGHMC, helpline `155304` / `040-2111-1111`, `@GHMCOnline`, `ghmc.gov.in`). **Email reaches a municipal officer directly, but it does not create an official GHMC grievance ID** — residents should use the parallel hand-off buttons when an official ticket number is required.

### Email Pipeline Flow

```
Report (text / voice / photo)
   │
   ▼
Recipient Resolution (dispatch/recipients.py + data/recipients.json + routing_rules.json)
   ├── road/garbage/streetlight -> Circle DC (primary), Zonal Commissioner (CC)
   ├── drain/sewage -> Circle + HMWSSB (if sewage_suspected)
   └── water_in_homes / emergency -> adds Zonal Commissioner as primary (tel:112 banner first)
   │
   ▼
Composition (agents/complaint.py: deterministic facts + optional LLM polish + PII redaction)
   │
   ▼
Resident Review & Consent (EmailConsentSendCard.jsx -> POST /cases/{id}/email/send)
   │
   ▼
email_outbox (idempotent queue, mode guards, exponential backoff up to 5 retries)
   ├── dry_run: stored & displayed locally
   ├── sandbox: sent only to DEPT_EMAIL_OVERRIDE with intended recipients in header
   └── live: requires LIVE_SEND_CONFIRM=I_UNDERSTAND + verified=true recipients + real clock
   │
   ▼
Delivery / Bounce / Reply (POST /webhooks/email)
   ├── Bounced -> marks address invalid & falls back to next verified recipient
   └── Reply ("fixed") -> attaches authority_reply & triggers resident verification
   │
   ▼
SLA Escalation (followup.py + sim_now) -> quotes prior Ref IDs & dates up the chain
```

### Recipient Verification Checklist
1. Run `python scripts/fetch_recipients.py` to pull current directory contacts into `backend/data/recipients.json` (`verified: false` by default).
2. Verify each address manually against `https://www.ghmc.gov.in` (Key Contacts / Telephone Directory) and `https://www.hyderabadwater.gov.in`.
3. Set `"verified": true` and `"verified_by": "<reviewer> (<date>)"` only after confirmation. Note that GHMC is transitioning from **150 to 300 wards**, so circles/zones in `boundaries.py` may change.

### Safe Demo & Production Deliverability
- **Hackathon Demo**: Keep `EMAIL_MODE=dry_run` or `EMAIL_MODE=sandbox` (`DEPT_EMAIL_OVERRIDE=your-mailbox@example.com`).
- **Live Mode**: Requires `EMAIL_MODE=live`, `LIVE_SEND_CONFIRM=I_UNDERSTAND`, verified recipients, and a dedicated sender domain with **SPF, DKIM, and DMARC** records configured. Inform the target municipal office before running any live pilot.
- **Limitations**: SMTP acceptance is not delivery (`delivered` / `bounced` require webhook or IMAP polling); officers may not read or reply to emails; automated mail volume is capped (`EMAIL_MAX_PER_HOUR`, `EMAIL_MAX_PER_RECIPIENT_PER_DAY`).
- **Native-Speaker Review**: New Telugu (`te`) and Hindi (`hi`) email consent and UI strings in `LanguageContext.jsx` should be reviewed by native speakers before production use.
