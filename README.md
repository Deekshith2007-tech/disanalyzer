# Disanalyzer — Distraction Analyzer & Study Focus Platform

Final-year project: a full-stack distraction-control system with dual student/guardian accounts, scheduled focus windows, graduated soft→hard distraction blocking, flash-style guardian alerts, and Soft Copy / Hard Copy study-mode verification.

## 🏗️ Architecture

| Layer | Technology |
|---|---|
| Web dashboard | React + Vite + Tailwind CSS |
| Mobile client (enforcement) | Native Android (Kotlin) + Jetpack Compose |
| Backend API | Node.js + Express + Prisma ORM + PostgreSQL |
| Cache / real-time | Redis + WebSocket |
| Push notifications | Firebase Cloud Messaging (FCM) |
| SMS / Email fallback | Twilio + SendGrid |
| Video verification | YouTube Data API v3 (+ optional LLM classifier) |

## 📁 Project Structure

```
disanalyzer/
├── backend/              # Node.js + Express API
│   ├── prisma/schema.prisma   # DB schema (PostgreSQL)
│   ├── prisma/seed.js         # Demo data seeder
│   ├── src/
│   │   ├── config/            # DB + Redis
│   │   ├── controllers/       # auth, blocks, guardian, verifications, alerts
│   │   ├── middleware/        # auth, error handling
│   │   ├── routes/            # REST API routes
│   │   ├── services/          # scheduler, push, SMS, WebSocket
│   │   └── index.js           # Entry point
├── web/                  # React frontend (Vite + Tailwind)
│   ├── src/
│   │   ├── components/   # Layout
│   │   ├── context/      # Auth context
│   │   ├── pages/        # Login, Dashboard, Schedule, Verification, Guardian
│   │   └── services/     # API client
├── android/              # Native Android enforcement app (Kotlin)
│   └── DisanalyzerApp/
├── docker-compose.yml    # PostgreSQL + Redis + Backend
├── backend/.env.example  # Backend env vars
└── README.md
```

## 🚀 Quick Start

### Windows local dependencies

Install and start Docker Desktop, then run this from the project root in PowerShell:

```powershell
docker compose up -d db redis
```

Use `docker compose` (the Docker Compose v2 command), not the legacy `docker-compose` command. This starts only PostgreSQL and Redis; the backend must still be started separately below. The default `DATABASE_URL` in `backend/.env.example` matches the PostgreSQL credentials in `docker-compose.yml`.
The backend can also run while Redis is unavailable; database-backed API features remain available, but real-time notifications are skipped until Redis reconnects. Notifications published during an outage are not queued.

### 1. Backend

```bash
cd backend
cp .env.example .env
# Edit .env with your database URL, JWT secrets, FCM, Twilio, SendGrid keys

npm install
npx prisma generate
npx prisma migrate dev --name init
npx prisma db seed   # creates demo student + guardian
npm run dev          # http://localhost:5000
```

Demo credentials (from seed):
- Student: `student@example.com` / `student123`
- Guardian: `guardian@example.com` / `guardian123`

### 2. Web Frontend

```bash
cd web
npm install
npm run dev          # http://localhost:5173
```

### 3. Android Enforcement App

Open `android/DisanalyzerApp` in Android Studio.

**Required setup:**
1. Add your `google-services.json` (from Firebase Console) to `android/DisanalyzerApp/app/`.
2. Update `ApiClient.BASE_URL` to your backend URL (emulator: `http://10.0.2.2:5000`; device: your PC's IP).
3. Enable these permissions on the device (prompted in app):
   - Usage Access (track which apps open)
   - Accessibility (detect app switches)
   - Display over other apps (show lock screen)
   - Post notifications (FCM alerts)
4. Install on an Android device/emulator (API 24+).

## 🔑 Features

### 1. Dual Login & Guardian Linking
- Separate Student and Guardian roles with JWT auth.
- Student generates a 24-character invite code from the dashboard and shares it with their parent or guardian. The guardian signs in, enters the code on the Guardian Dashboard, and accepts the link. Codes expire after 24 hours.
- No study block can start until a guardian is linked.

### 2. Study Time Scheduling
- Students set fixed focus windows (e.g., 7:00 PM – 9:00 PM).
- Backend scheduler (node-cron) moves blocks `SCHEDULED → ACTIVE → COMPLETED`.
- Restrictions auto-release at end time — never locked out permanently.
- The linked guardian receives an email when a window is scheduled. Cancelling a scheduled window sends an approval request; the window remains scheduled until the guardian approves it in the app.
- At the scheduled start, the guardian receives an email. The student can then explicitly start a screen-share request; browser permission and guardian acceptance are both required.
- While a focus window is active, hiding the student page or switching focus away from its browser window emails the linked guardian `this mail was distracted`. Browser background/close events are best-effort and require an active internet connection.

### 3. Graduated Distraction Control
- **Soft warning**: distraction time hits grace limit → notify user.
- **Hard temporary lock**: continued distraction → full-screen `LockActivity`, blocklisted apps restricted.

### 4. Flash-Style Guardian Alert & Approval
- FCM high-priority push + full-screen alert UI simulates a carrier "flash" alert.
- Guardian gets Dismiss / Confirm Temporary Block buttons.
- SMS (Twilio) + Email (SendGrid) fallback if push unavailable.

### 5. Study Mode Selector
- **Soft Copy**: Add a PDF or YouTube study URL when scheduling. PDFs are hashed in the browser; only the hash and file metadata are stored, not the file. YouTube title/description keywords are checked when a key is configured.
- **Hard Copy**: physical-book declaration; opening YouTube/Instagram/games = immediate violation → block.

### 6. Automatic Schedule Release
- Backend + local Android alarm lift all blocks when the window ends.

### 7. Account Preferences
- Users can update profile contact details, change their password, and manage email notifications.
- The web dashboard includes a persistent light/dark theme toggle.

## 🔐 Environment Variables (backend/.env)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets |
| `FIREBASE_*` | FCM credentials (service account) |
| `TWILIO_*` | SMS fallback |
| `SENDGRID_API_KEY` | Email fallback |
| `TURN_URLS` | Comma-separated URLs for your self-hosted TURN server |
| `TURN_SHARED_SECRET` | coturn REST-auth shared secret (keep it server-side) |
| `TURN_CREDENTIAL_TTL_SECONDS` | Lifetime for generated TURN credentials (default: 14400) |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Optional LLM classification |

## 🧪 Testing the Flow

1. Start backend + web.
2. Log in as **student** and generate an invite code from the dashboard.
3. Log in as **guardian**, enter the student's invite code on the Guardian Dashboard, and accept it.
4. Student schedules a focus block (Soft Copy mode).
5. Log in as **guardian** on another browser — see the student's active block.
6. At the scheduled start, the guardian receives an email. The student opens Schedule, selects **Share screen**, and approves the browser's screen-capture prompt. The guardian must accept the request in Disanalyzer before video is relayed.
7. On Android, grant Usage Stats + Accessibility + Overlay permissions, start enforcement.
8. During the block, open a distraction app → soft warning → hard lock → guardian gets flash alert.
9. Guardian confirms block or dismisses via the web dashboard.
10. At end time, block auto-releases and screen sharing ends.

### Consent-based screen sharing

Live sharing is optional and requires a self-hosted coturn service configured with TURN REST authentication (`use-auth-secret` and `static-auth-secret`). Set `TURN_URLS` and `TURN_SHARED_SECRET` in `backend/.env`; the server generates short-lived credentials. The web app uses relay-only WebRTC, so screen video does not fall back to a direct peer connection or a third-party relay. Configure HTTPS outside localhost because browser screen capture requires a secure context.

Screen capture never starts silently at the scheduled time. The student must click **Share screen** and approve the browser prompt, then the guardian must accept in the app. The browser lets the student choose the screen, window, or tab; audio is not captured. The guardian email is a notification and app link, not a place where the video is displayed. Sharing stops when either participant ends it, disconnects, or the focus window ends. Without TURN configuration, the app reports that live sharing is unavailable.

## 📱 Android Notes

- True carrier "Class 0 / SIM flash" SMS is not available to third-party apps; we simulate it with FCM high-priority data messages + full-screen lock UI + SMS/email fallback.
- iOS app blocking is limited by Screen Time / Family Controls; Android is the recommended first platform.

## ☁️ Public Deployment

The web frontend can be deployed on Netlify using `netlify.toml`. The Render Blueprint in `render.yaml` provisions the Express API, PostgreSQL, and Redis. Link this repository in Netlify and Render, then deploy the Blueprint from Render.

After both services are created, set these frontend build environment variables in Netlify:
- `VITE_API_BASE_URL`: the Render API URL followed by `/api` (for example, `https://your-api.onrender.com/api`)
- `VITE_WS_URL`: the secure WebSocket URL ending in `/ws` (for example, `wss://your-api.onrender.com/ws`)

Set Render's `CLIENT_URL` to the exact public Netlify site URL. Optional integrations (Firebase, Twilio, SendGrid, YouTube, and TURN) need their own credentials/configuration to work. The sample Render services use free plans: the API may sleep when idle, and the free PostgreSQL database expires after 30 days. Use persistent paid plans for production data.

## 📄 License

MIT — Final Year Project
