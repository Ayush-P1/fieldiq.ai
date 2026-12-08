# FieldIQ — The AI Cricket Captain

> *Think like a captain. Set the perfect field.*

FieldIQ is a cricket field-placement simulator. You get a sample match situation, place nine
fielders on an interactive ground, lock the field, and play out six deliveries. A seeded engine
models each ball and estimates which fielder could reach it, then grades your **fielding decision**.

Most "fielding" games stop at a coverage percentage. FieldIQ closes the loop: a field is only as
good as the over it produces, so scoring comes from the same six-ball event set for every field —
including the preset reference field.

**Project guides:**
- [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) — the project explained in plain language.
- [USER_FLOW_AND_GEMINI.md](USER_FLOW_AND_GEMINI.md) — what happens at each step and exactly what Gemini does.
- [DREAM11_BUSINESS_IMPACT.md](DREAM11_BUSINESS_IMPACT.md) — a product proposal for a Dream11-style live-match experience.
- [TESTING_AND_SYSTEM_DESIGN.md](TESTING_AND_SYSTEM_DESIGN.md) — simple explanation of the system and checks run so far.
- [FIELDIQ_SIMULATION.md](FIELDIQ_SIMULATION.md) — detailed simulation and platform reference.

---

## What you can do

**T20 Over Mode (the flagship)**

1. **Pick a sample match phase & read the situation.** Switch between **Over 18 Death**, **Over 4 Powerplay**, and **Over 11 Spin Choke**. Match context and player profiles are scripted demonstration data.
2. **Place the field.** Drag nine named fielders (`R. Jadeja`, `V. Kohli`, `S. Yadav`, `H. Pandya`, etc.) onto an SVG ground with mirrored fielding sector labels (`SQUARE LEG`, `FINE LEG`, `THIRD MAN`, `DEEP MID-WICKET`, etc.). Legal field or nothing — the lock button stays disabled while the field breaks ICC T20 restrictions.
3. **Play or replay.** Run a seeded **Simulated Over**, or try **Replay Challenge**, a fixed six-ball sample replay streamed over SSE (`POST /over/live/stream`). Recorded runs and wickets stay fixed; the field is scored against the replay. Custom event payloads can be ingested through **Webhook** (`POST /over/live/ingest`); newer event revisions replace earlier ones for the same ball index.
4. **Ask the Tool-Calling AI Captain.** Use **Ask Captain (Tools)** (`POST /over/chat`) for engine-verified *"What if I move f5 to Deep Square Leg?"*, legality checks, and AI comparisons.
5. **Get graded on the decision.** A captain score out of 100 built from six weighted components — fielding luck is excluded by design and reported separately.
6. **Head to head & Structured AI Debrief.** A preset reference field is run through the same event set and seed. Gemini 2.5 Flash can return fielder suggestions; the rules and simulation check each move before it is offered. The user can apply verified moves and re-test, and compare results on the leaderboard.
7. **Take the result with you.** The summary ends in a canvas-rendered 1200×630 result card (captain score, verdict, over stats, your field) with **Download PNG**, clipboard copy and native share. It is drawn in the same monochrome palette as the UI — no assets, no libraries.

**Field Lab (the original sandbox)**

- Three scenarios (death-over attack, spin pressure, powerplay defence) with draggable fielders.
- Shot-zone coverage heatmap and a live 0–100 evaluation.
- AI recommendation with ghost fielders, **Field Battle** (side-by-side deltas, apply/restore),
  **What-If Simulator** (point-by-point improvement tracking) and **Ask the Captain** chat.

Everything is simulated data: no live cricket feeds, no accounts, no 3D physics, no ML models.

---

## Architecture at a glance

```
React + TypeScript + Vite + Tailwind  ──HTTP──▶  FastAPI (Python)
  interactive SVG ground                         geometry / rules / trajectory
  stage machine, animation clock                 fielder interception + execution
  instant local legality mirror                  over simulation → captain scoring
                                                 Gemini debrief (+ deterministic fallback)
                                                 JSON leaderboard
```

The backend owns every number. The frontend only mirrors the *legality rules* so the lock button
reacts without a round trip; it never re-implements the simulation or the scoring.

```
FieldIQ/
├── frontend/                 React + TypeScript + Vite + Tailwind
│   └── src/
│       ├── components/       ground, panels, mode orchestrators
│       ├── services/         overApi.ts, api.ts
│       ├── utils/            fieldRules.ts, trajectory.ts, shareCard.ts, evaluationEngine.ts
│       ├── types/            over.ts, field.ts
│       └── data/             scenarios.ts (Field Lab)
└── backend/
    ├── app/
    │   ├── engines/          the simulation + scoring engines
    │   ├── ai/               Gemini prompts, over debrief, chat
    │   ├── schemas/          Pydantic request/response models
    │   └── main.py           FastAPI endpoints
    ├── tests/                pytest suite (66 tests)
    └── requirements.txt
```

---

## Quickstart

**Prerequisites:** Python 3.9+, Node.js 18+.

### Backend

```bash
cd backend
python3 -m pip install -r requirements.txt

# optional — without a key the debrief falls back to deterministic text
cp .env.example .env        # then set GEMINI_API_KEY=...

PYTHONPATH=. python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Health check: `http://127.0.0.1:8000/health`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/over`, `/leaderboard`, `/scenarios`, `/analyse`,
`/chat`, `/metrics` and `/health` to the backend on port 8000, so no CORS setup is needed in development.

### Tests and build

```bash
cd backend && GEMINI_API_KEY="" python3 -m pytest tests -q   # 66 tests
cd frontend && npm run build                                  # tsc -b && vite build
```

---

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness, AI mode (`gemini-llm` / `rule-based`), registered scenarios |
| `GET` | `/over/scenarios` | Catalogue of the three T20 over scenarios |
| `GET` | `/over/scenario` | The match situation, nine shot zones, delivery plans, fielder profiles, AI field |
| `POST` | `/over/validate-field` | Rule check only (counts, powerplay/inner-circle limits, leg side, behind square) |
| `POST` | `/over/simulate` | Full six-ball simulation + evaluation + `ai_benchmark` + optional leaderboard submit |
| `POST` | `/over/analyse` | Structured AI debrief + `suggested_moves` (rate-limited) |
| `POST` | `/over/chat` | Tool-calling AI Captain: what-if, legality, AI comparison (rate-limited) |
| `GET` | `/over/benchmark` | The AI field's over (`?seed=&striker_hand=`) — same pipeline as yours |
| `GET` | `/over/live/feed` | Metadata for the bundled replay feed |
| `POST` | `/over/live/stream` | Six-ball replay as Server-Sent Events (`ball`, then `summary`) |
| `POST` | `/over/live/score` | Score a locked field against the bundled scripted replay |
| `POST` | `/over/live/ingest` | Normalize arbitrary third-party ball-by-ball JSON and score it |
| `GET` | `/leaderboard` | Ranked completed overs |
| `POST` | `/leaderboard/reset` | Clear the leaderboard — needs `ADMIN_TOKEN` + `X-Admin-Token` header |
| `GET` | `/metrics` | FDE observability: simulations, ingests, LLM latency, fallbacks, grounding, tool calls |
| `GET` | `/scenarios` | Field Lab scenario catalogue |
| `POST` | `/analyse` | Field Lab AI debrief (rate-limited) |
| `POST` | `/chat` | "Ask the Captain" chat (rate-limited) |

Example:

```bash
curl "http://127.0.0.1:8000/over/benchmark?seed=2026&striker_hand=right"
```

---

## Security & operational defaults

Everything is configured through environment variables in `backend/.env` (copy `.env.example`); no
secret is ever sent to the browser.

| Variable | Default | Effect |
| --- | --- | --- |
| `GEMINI_API_KEY` | unset | Enables Gemini; unset ⇒ deterministic writers and `/health` reports `rule-based` |
| `RATE_LIMIT_PER_MIN` | `20` | Per-IP sliding window on the four Gemini-backed endpoints (`429` + `Retry-After`); `0` disables |
| `CORS_ORIGINS` | any (`*`) | Comma-separated allowlist of browser origins |
| `ADMIN_TOKEN` | unset | Enables `POST /leaderboard/reset` (compared with `hmac.compare_digest`); unset ⇒ `403` |

Other defaults worth knowing: no cookies or credentials are used (CORS `allow_credentials=False`),
validation errors return only `loc`/`msg`/`type` so oversized or non-finite payloads cannot leak back,
and illegal fields are rejected with `400` by every scoring endpoint — the client-side legality
mirror is a UX shortcut, never the source of truth.

---

## Deployment

One service serves both halves: FastAPI mounts `frontend/dist` at `/` when it exists, so the same
`uvicorn` process answers the API and the SPA (`assets/*` plus an `index.html` fallback).

```bash
./build.sh    # npm install + vite build, then pip install -r requirements.txt
./start.sh    # local: backend on :8000, Vite dev server on :5173
```

`render.yaml` is a ready single-service blueprint (Python runtime, `/health` check, `GEMINI_API_KEY`
as a dashboard secret). On any other host: build the frontend, install the backend requirements, then
run `PYTHONPATH=. uvicorn app.main:app --host 0.0.0.0 --port $PORT` from `backend/`.

---

## The scoring model in one paragraph

Each delivery is aimed at one of nine shot zones, launched with the delivery's speed and loft, and
flown through a drag/bounce/roll trajectory. Every fielder is assessed geometrically: the closest
approach distance along the path, the distance he can actually cover (reaction time, speed, diving
reach), and a logistic interception probability from the margin. A field is then scored on six
weighted components — 24% zone coverage, 20% interception opportunity, 16% boundary protection, 14%
leg-side alignment, 14% prediction accuracy, 12% expected runs prevented — with an 8-per-violation
penalty for illegal fields. Catches, misfields and stops are reported separately and never move the
captain score: we grade the decision, not the luck.

---

## Configuration knobs

| Where | Knob | Effect |
| --- | --- | --- |
| `engines/over_scenario.py` | `T20_OVER` | Match state, chase, striker, pitch |
| | `SHOT_ZONES` | Zone directions and probabilities |
| | `DELIVERY_PLANS` | The six deliveries (line, length, bowler quality, aggression, wicket chance) |
| | `SHOT_PROFILES` | Shot speed, loft and run distribution per shot type |
| | `FIELDER_PROFILES` | Per-fielder reaction time, speed, reach, skill |
| | `DEFAULT_FIELD` / `AI_FIELD` | Starting field and the benchmark field |
| `engines/evaluation_engine.py` | `CAPTAIN_WEIGHTS`, `ERP_FULL_MARKS` | Scoring emphasis |
| `engines/fielder_engine.py` | `K_SENSITIVITY`, `MAX_AFFECT_RADIUS_PX` | How generous interception is |
| `components/T20OverMode.tsx` | `PLACEMENT_SECONDS` | Placement countdown |

---

## Known limitations

- One scripted over, one batter, one bowler — not a full match or innings engine.
- 2.5D trajectory: height is a normalised value used for fieldability, not a real 3D physics solve.
- Fielding is modelled with one primary interceptor per ball; relays and throws are not simulated.
- Fields are scored against nine zone hypotheses, not a live ball-tracking model.
- The leaderboard is a local JSON file (single-process, RLock + atomic writes) — no accounts, no DB.
- No user authentication. The four Gemini-backed endpoints are rate-limited per IP in-process, and
  the leaderboard reset is disabled unless `ADMIN_TOKEN` is set.
- Gemini debriefs need `GEMINI_API_KEY`; without it the deterministic writer is used
  (`is_llm_generated: false`), which is the tested path.

All players, probabilities and outcomes are invented for demonstration.
