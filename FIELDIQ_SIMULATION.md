# FieldIQ — Simulation, AI and Platform Reference

**A complete product-and-engineering guide to the FieldIQ T20 Over prototype.**
Written for demos, onboarding, code review and technical interviews.

> **Document scope.** This file describes only what the repository actually
> implements. Where something is a hand-written constant, a simulated number, a
> rule-based fallback or a Gemini-generated sentence, the text says so
> explicitly. Nothing in this document is a roadmap item unless it appears under
> **Limitations and possible improvements**.

---

## Table of contents

1. [What FieldIQ is](#1-what-fieldiq-is)
2. [The honesty map: what is Python, Gemini, simulated or live](#2-the-honesty-map)
3. [System architecture](#3-system-architecture)
4. [Repository map](#4-repository-map)
5. [The coordinate system (read this before anything else)](#5-the-coordinate-system)
6. [Simulated over data: three scenarios](#6-simulated-over-data)
7. [The simulation workflow, step by step](#7-the-simulation-workflow)
8. [Physics: the ball trajectory engine](#8-physics-the-ball-trajectory-engine)
9. [Fielding: the interception engine](#9-fielding-the-interception-engine)
10. [Scoring model: field coverage, captain score and points](#10-scoring-model)
11. [Your Field vs Reference](#11-your-field-vs-reference)
12. [How the reference field is produced](#12-how-the-reference-field-is-produced)
13. [Live field coverage, reference overlay and Auto-set](#13-live-field-coverage-reference-overlay-and-auto-set)
14. [Field placement, the placement clock and legality](#14-field-placement-the-placement-clock-and-legality)
15. [Live match feed, SSE streaming and webhook ingest](#15-live-match-feed-sse-streaming-and-webhook-ingest)
16. [Health status and observability](#16-health-status-and-observability)
17. [Over analysis (the AI debrief)](#17-over-analysis-the-ai-debrief)
18. [AI Captain chatbot and tool calling](#18-ai-captain-chatbot-and-tool-calling)
19. [What-If analysis (two different implementations)](#19-what-if-analysis)
20. [Gemini integration details](#20-gemini-integration-details)
21. [AI guardrails](#21-ai-guardrails)
22. [Security: CORS, rate limiting, input validation, secrets](#22-security)
23. [API reference](#23-api-reference)
24. [Backend architecture](#24-backend-architecture)
25. [Frontend architecture and frontend-backend communication](#25-frontend-architecture-and-frontend-backend-communication)
26. [Determinism and seeding](#26-determinism-and-seeding)
27. [End-to-end demonstration workflow](#27-end-to-end-demonstration-workflow)
28. [Test suite](#28-test-suite)
29. [Deployment](#29-deployment)
30. [Limitations](#30-limitations)
31. [Possible improvements](#31-possible-improvements)
32. [Interview questions and answers](#32-interview-questions-and-answers)
33. [Glossary](#33-glossary)

---

## 1. What FieldIQ is

FieldIQ is a cricket **field-placement trainer**. A captain is shown a match
situation — score, target, striker, bowler, pitch, and a probability
distribution of where the batter hits the ball — and must place nine fielders on
a top-down ground. The system then:

1. checks the field against T20 fielding restrictions,
2. simulates six deliveries ball-by-ball (trajectory, who can reach it, whether
   they stop it, how many runs result),
3. scores the **captain's decision quality** — not the fielders' luck — out of
   100,
4. compares that score with a reference ("optimal") field simulated on the exact
   same seed, and
5. explains the over in plain English.

There are two product modes, selected in the header (`frontend/src/App.tsx`):

| Mode | Component | What it is |
|---|---|---|
| **T20 Over** (default) | `frontend/src/components/T20OverMode.tsx` | The full three-stage game: set field → six deliveries → analyse the over. |
| **Field Lab** | `App.tsx` + `CricketGround.tsx`, `FieldAnalysis`, `FieldComparison`, `WhatIfSimulator`, `CaptainChat` | A free-play sandbox for dragging fielders and watching coverage scores change live. |

The single most important product idea: **the simulation is deterministic and
explainable, and the language model is only allowed to describe numbers the
engine already computed.** That constraint is what makes an LLM safe to put in
front of a scoring system.

---

## 2. The honesty map

This table is the fastest way to answer "is this real?" in a demo or an
interview.

| Thing you see | Where it comes from | Real, simulated, or generated? |
|---|---|---|
| Match state (148/4, 42 needed from 18) | `T20_OVER.match` in `backend/app/engines/over_scenario.py` | **Hand-written simulated data** |
| Player names, strengths, weaknesses, tendencies | `striker`, `bowler`, `non_striker` dicts in `over_scenario.py` | **Hand-written simulated data** |
| Shot-zone probabilities (24% deep mid-wicket, …) | `SHOT_ZONES`, `POWERPLAY_ZONES`, `SPIN_ZONES` | **Hand-written model assumption** |
| Fielder speed / reaction / dive / skill | `FIELDER_PROFILES`, `KEEPER_PROFILE` | **Hand-written model assumption** |
| The six deliveries (yorker, slower ball, …) | `DELIVERY_PLANS`, `POWERPLAY_PLANS`, `SPIN_PLANS` | **Hand-written simulated data** |
| Ball flight path | `backend/app/engines/trajectory_engine.py` | **Python physics, deterministic** |
| Who can reach the ball, and how likely | `backend/app/engines/fielder_engine.py` | **Python geometry + logistic model** |
| Runs and wickets | `backend/app/engines/simulation_engine.py` | **Seeded simulation, or fixed recorded outcomes in replay mode** |
| Field legality (5 out, 5 leg side, 2 behind square) | `backend/app/engines/cricket_rules.py` | **Python rules engine** |
| Captain score 0–100, leaderboard points | `backend/app/engines/evaluation_engine.py` | **Python weighted model** |
| Reference field | `AI_FIELD`, `POWERPLAY_AI_FIELD` constants | **Hand-authored constant, not a solver, not Gemini** |
| Reference field's score | Same engine and event set (`_run_benchmark`) | **Python, like-for-like** |
| Replay Challenge | `LIVE_OVER_FEED` in `backend/app/engines/live_feed.py` | **Scripted replay; recorded runs and wickets** |
| Webhook ingest | `LiveFeedAdapter.from_external_payload` | **Your JSON, normalised; recorded runs and wickets are used** |
| Over debrief headline / bullets | Gemini 2.5 Flash, or `rule_based_over_analysis` | **LLM-generated prose over Python numbers, or Python text** |
| Chat answers | Gemini with tool calls, or `_rule_based_over_chat` | **LLM orchestrated, numbers always from tools** |
| Leaderboard rows | `backend/data/leaderboard.json` | **Real writes, local file** |

Two consequences worth stating out loud in a demo:

- **Replay is not a live cricket feed.** It is a replay adapter that emits a
  realistic ball-by-ball sequence. The code is structured so a real feed
  (Sportradar, Opta, Cricsheet) could implement the same interface.
- **Replay/webhook preserves recorded outcomes.** When supplied, `actual_runs`
  and `actual_wicket` determine the scoreboard. Field placement is assessed
  separately from modeled trajectories and reach; this estimates the decision
  against the recorded ball without changing the historical result.

---

## 3. System architecture

### 3.1 Runtime view

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          Browser (React 19 + Vite 8)                    │
│                                                                          │
│  App.tsx ── mode switch ──┬── T20OverMode.tsx  (setup/playing/summary)   │
│                           └── Field Lab (CricketGround, WhatIfSimulator) │
│                                                                          │
│  Local mirrors (instant UI feedback, not authoritative):                 │
│    • utils/evaluationEngine.ts   — coverage score while dragging         │
│    • utils/fieldRules.ts         — legality while dragging               │
│    • utils/trajectory.ts         — interpolate the ball path for drawing │
│                                                                          │
│  services/overApi.ts, services/api.ts  ── fetch / SSE ──────────────┐    │
└─────────────────────────────────────────────────────────────────────┼────┘
                                                                      │
             dev: Vite proxy  /over /leaderboard /metrics /health …  │
             prod: same origin, FastAPI serves frontend/dist          │
                                                                      ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                     FastAPI backend (backend/app/main.py)                │
│                                                                          │
│  Routers (all defined in main.py):                                       │
│    /health  /metrics  /scenarios  /analyse  /chat                        │
│    /over/scenarios  /over/scenario  /over/validate-field                 │
│    /over/simulate  /over/analyse  /over/benchmark  /over/chat            │
│    /over/live/feed  /over/live/score  /over/live/stream  /over/live/ingest│
│    /leaderboard  /leaderboard/reset                                      │
│                                                                          │
│  Deterministic engines            AI layer                               │
│    geometry.py                     ai/over_analysis.py  (explain)        │
│    trajectory_engine.py            ai/over_chat.py      (tools)          │
│    fielder_engine.py               ai/captain.py        (Field Lab)      │
│    simulation_engine.py            ai/prompts.py                         │
│    evaluation_engine.py                                                  │
│    cricket_rules.py                telemetry.py, ratelimit.py            │
│    live_feed.py, over_scenario.py                                        │
│    scenario_engine.py, leaderboard_engine.py                             │
└──────────────────────────────────────────────────────────────────────────┘
                                     │
                    ┌────────────────┴─────────────────┐
                    ▼                                  ▼
        Gemini API (gemini-2.5-flash)      backend/data/leaderboard.json
        only when GEMINI_API_KEY is set    (file-backed, lock-protected)
```

### 3.2 Request flow for one scored over

```
UI: Lock field (or 40s timer auto-lock)
  └─ POST /over/simulate {fielders, striker_hand, seed, submit_leaderboard}
       ├─ validate_field_rules()        → legal? else 400
       ├─ simulate_over()
       │    for each of 6 delivery plans:
       │      shot angle/speed/loft  → simulate_trajectory()
       │      assess_interception() per fielder (+keeper)
       │      best_attempt()          → one primary interceptor
       │      placement quality       → captain-decision metric
       │      resolve_execution()     → clean / dive / misfield / passed
       │      runs & wicket           → over totals
       ├─ evaluate_field()             → zone coverage, exposed zones
       ├─ evaluate_over()              → captain score, components, points
       ├─ _run_benchmark()             → AI_FIELD, same seed, same engine
       └─ leaderboard_engine.submit()  → rank (if requested)
  └─ 200 {over.deliveries[], evaluation, field_evaluation, ai_benchmark, …}

UI: plays the six trajectories locally
  └─ POST /over/analyse (same field+seed) → Gemini JSON or rule-based debrief
UI: "Ask Captain" → POST /over/chat → Gemini tool loop or rule-based routing
```

---

## 4. Repository map

| Path | Responsibility |
|---|---|
| `backend/app/main.py` | Every HTTP route, CORS, validation handler, static SPA mount. 581 lines. |
| `backend/app/schemas/over.py` | Pydantic request/response models for T20 Over mode, plus input limits. |
| `backend/app/schemas/field.py` | Field Lab schemas (snake_case and camelCase accepted). |
| `backend/app/engines/geometry.py` | Coordinate constants, distance, angles, handedness helpers, position naming. |
| `backend/app/engines/trajectory_engine.py` | 2D integrated ball flight with drag, bounce, roll. |
| `backend/app/engines/fielder_engine.py` | Closest-approach geometry, interception probability, fielding execution. |
| `backend/app/engines/simulation_engine.py` | Six-ball over orchestration, placement quality, runs/wickets, aggregates. |
| `backend/app/engines/evaluation_engine.py` | Static zone coverage (`evaluate_field`) and captain scoring (`evaluate_over`). |
| `backend/app/engines/cricket_rules.py` | Legality only. Never scores tactically. |
| `backend/app/engines/over_scenario.py` | All simulated T20 data: match, players, zones, fields, profiles, plans. |
| `backend/app/engines/live_feed.py` | Replay feed + external payload normaliser. |
| `backend/app/engines/scenario_engine.py` | The Field Lab's three classic scenarios and their curated AI fields. |
| `backend/app/engines/leaderboard_engine.py` | JSON-file leaderboard with a process lock and atomic replace. |
| `backend/app/engines/telemetry.py` | In-memory counters for simulations, LLM latency, fallbacks, tools, grounding. |
| `backend/app/ratelimit.py` | Per-IP sliding-window limiter for the Gemini endpoints. |
| `backend/app/ai/over_analysis.py` | Debrief prompt, JSON schema, grounding verification, deterministic fallback. |
| `backend/app/ai/over_chat.py` | Three engine tools, Gemini function-calling loop, rule-based router. |
| `backend/app/ai/captain.py` | Field Lab analysis/chat (single prompt, rule-based fallback). |
| `backend/app/ai/prompts.py` | Field Lab prompt builders. |
| `backend/tests/*.py` | 66 tests in 8 files (see §28). |
| `frontend/src/components/T20OverMode.tsx` | The whole over-mode state machine and layout. 971 lines. |
| `frontend/src/components/CricketGround.tsx` | SVG ground, drag handling, ghost overlay, ball/trail/marker rendering. |
| `frontend/src/components/FieldLegalityPanel.tsx` | Legality counts, live score, placement clock, lock/start/auto-set/overlay buttons. |
| `frontend/src/components/OverSummaryPanel.tsx` | Score card, You-vs-AI card, insight cards, debrief card. |
| `frontend/src/components/OverCaptainChat.tsx` | Chat UI showing tool chips, "Gemini" badge, apply-moves button. |
| `frontend/src/components/WebhookAndMetricsModals.tsx` | Webhook JSON modal and health/metrics modal. |
| `frontend/src/services/overApi.ts` | All over-mode HTTP calls including the SSE frame parser. |
| `frontend/src/utils/evaluationEngine.ts` | Client mirror of coverage scoring + drag clamping + position naming. |
| `frontend/src/utils/fieldRules.ts` | Client mirror of legality rules. |
| `frontend/src/utils/shareCard.ts` | 1200×630 canvas share card. |
| `render.yaml`, `build.sh`, `start.sh` | Single-service deployment and local scripts. |
| `docs/fde/01…05` | Deeper teaching notes: frontend/SVG, physics/rules, AI grounding, live feed, hardening. |

---

## 5. The coordinate system

Everything in the simulation and the SVG uses one 500×500 space. This is the
single most common source of confusion, so it is defined once, in
`backend/app/engines/geometry.py`, and mirrored in
`frontend/src/data/scenarios.ts`.

```
        y = 0
          ↑   (straight down the ground, past the bowler)
          │
   ┌──────┴──────┐
   │             │      centre        CX, CY = 250, 250
   │    ╭───╮    │      boundary      BR    = 215 px  (≈65 m radius)
   │   │ 30y │   │      30-yard circle IR    = 108 px  (≈33 m)
   │    ╰───╯    │      batter        (250, 278)
   │      B      │      bowler        (250, 188)
   │      K      │      keeper        (250, 294)
   └─────────────┘
        y = 500
```

| Constant | Value | Meaning |
|---|---|---|
| `CX`, `CY` | 250, 250 | Pitch centre / ground centre |
| `BR` | 215 | Boundary rope radius in px |
| `IR` | 108 | 30-yard inner circle radius |
| `PX_PER_M` | 3.3 | Pixels per metre (so 215 px ≈ 65 m) |
| `BATTER_POS` | (250, 278) | Striker's end |
| `KEEPER_POS` | (250, 294) | Wicketkeeper |
| `SQUARE_LINE_Y` | 255 | "Behind square" line |
| `BALL_HEIGHT_PX` | 72 | Converts normalised height 0–1 to pixels |

**Angles.** `0°` is straight down the ground toward the bowler (decreasing `y`);
`+90°` is square on the batter's off side for a right-hander (increasing `x`);
`+180°` is behind the batter toward the keeper. `point_at(angle, radius)` and
`angle_of(x, y)` convert between polar and SVG.

**Handedness.** A left-handed striker is handled by **mirroring the
interpretation, never the fielders**:

```
x_new = 2 * CX - x_old        y_new = y_old          (geometry.mirror_point)
```

`effective_zones(scenario, 'left')` returns mirrored shot zones;
`is_leg_side(x, 'left')` flips the test; `position_name(x, y, hand)` flips the
label. Your nine fielder coordinates stay exactly where you put them — only the
meaning of "leg side" and the batter's likely hit map change. The test
`test_switch_hitter_does_not_move_fielders` locks this behaviour in.

Why this matters for the physics: `_build_shot` also flips the random aim jitter
for a left-hander, so for the same seed a left-handed over is the exact mirror
image of the right-handed one. That property is tested in
`test_shot_directions_mirror_with_handedness`.

---

## 6. Simulated over data

All of this lives in `backend/app/engines/over_scenario.py` — one file,
deliberately editable, with the docstring "everything here is simulated data
chosen for demonstration".

### 6.1 The three scenarios

| ID | Match state | Phase | Rule effect | Striker |
|---|---|---|---|---|
| `t20-death-over` | 148/4 after 17, chasing 190, 42 off 18 | `non-powerplay` | max 5 outside circle | G. Maxwell, RHB, leg-side finisher |
| `t20-powerplay` | 28/1 after 3, chasing 190 | `powerplay` | max **2** outside circle | T. Head, RHB, off-side opener |
| `t20-spin-choke` | 86/3 after 10, chasing 190 | `non-powerplay` | max 5 outside circle | J. Inglis, RHB vs left-arm wrist spin |

`GET /health` returns these ids; `GET /over/scenarios` returns a summary for the
scenario dropdown in the header.

### 6.2 Shot-zone model

Each zone is a `ShotZone(name, x, y, probability, is_boundary, is_leg_side)`.
For the death over, nine zones sum to 1.00 and encode the story "leg-side
dominant finisher":

| Zone | Probability | Boundary? | Leg side? |
|---|---|---|---|
| Deep Mid-Wicket | 0.24 | yes | yes |
| Long-On | 0.18 | yes | yes |
| Deep Square Leg | 0.12 | yes | yes |
| Long-Off | 0.12 | yes | no |
| Deep Cover | 0.12 | yes | no |
| Third Man | 0.06 | yes | no |
| Point | 0.06 | no | no |
| Mid-Wicket (inner) | 0.06 | no | yes |
| Cover (inner) | 0.04 | no | no |

The powerplay and spin scenarios have their own nine-zone distributions with the
same structure. These probabilities are used twice: to weight the *coverage
score*, and to compute the `tendency` term in per-ball placement quality.

### 6.3 Fielder profiles

Nine fielders (`f1`…`f9`) plus a keeper, each with four attributes:

```python
FielderAttributes(reaction_time=0.22, speed_mps=8.6,
                  diving_reach_m=2.6, skill=0.92)   # R. Jadeja
```

`skill` drives both interception probability and misfield chance; `speed_mps`
and `diving_reach_m` are converted to pixels with `PX_PER_M`.

### 6.4 Delivery plans

A plan is the *bowler's and batter's* intent for one ball, not its outcome:

```python
{
  'index': 2, 'delivery_type': 'Slower ball', 'length': 'back of a length',
  'line': 'leg stump', 'bowler_quality': 0.62,
  'shot_type': 'lofted', 'zone': 'Deep Mid-Wicket',
  'aggression': 0.92, 'wicket_chance': 0.07,
  'note': 'Slower ball sits up — the batter goes aerial towards deep mid-wicket.'
}
```

| Field | Used by | Effect |
|---|---|---|
| `zone` | simulation | Which shot zone is targeted (and therefore which angle) |
| `shot_type` | simulation | Selects the `SHOT_PROFILES` row: base speed, loft, run distribution |
| `bowler_quality` | simulation | Scales wicket probability: `wicket_chance * (0.85 + 0.45 * quality)` |
| `wicket_chance` | simulation | Base probability of a wicket event on this ball |
| `length` | simulation | Chooses the wicket description ("yorker sneaks under the bat") |
| `aggression` | **not used by the engine** | Narrative/UI intent only |
| `note` | simulation | Copied into the per-ball narration |

`aggression` and the `runs` weights inside `SHOT_PROFILES` are descriptive: the
engine derives runs from the trajectory, not from a sampled run distribution.

### 6.5 Shot profiles

| Shot | Base speed (m/s) | Loft | Character |
|---|---|---|---|
| `defensive` | 9 | 0.00 | Ground ball, 0 or 1 |
| `drive` | 27 | 0.06 | Along the ground, off side |
| `cut` | 26 | 0.10 | Square, off side |
| `pull` | 37 | 0.62 | Aerially square on the leg side |
| `lofted` | 40 | 0.94 | Full parabola, six-hitting |
| `edge` | 13 | 0.48 | Slow, looping, behind the wicket |

A ball's speed is `base * uniform(0.90, 1.07)` and its loft is
`clamp(base_loft + uniform(-0.07, 0.07), 0, 1)`.

---

## 7. The simulation workflow

Entry point: `simulate_over(fielders, scenario, striker_hand, seed, delivery_plans_override)`
in `backend/app/engines/simulation_engine.py`.

```
seed ──► random.Random(seed)                  (one stream for the whole over)

for each delivery plan (6):
  1. zone      = zone_by_name[plan.zone]      (mirrored if LHB)
  2. shot      = _build_shot()                → angle, speed, loft
  3. trajectory= simulate_trajectory()        → time-stamped 2D path
  4. attempts  = assess_interception() for each fielder (+ keeper, conditionally)
  5. primary   = best_attempt()               → at most ONE interceptor
  6. placement = _placement_quality()         → captain-decision score, luck-free
  7. execution = resolve_execution()          → clean / dive / misfield / passed
  8. runs      = raw runs limited by time-to-field and execution
  9. wicket    = seeded roll from plan.wicket_chance, catches need the interceptor
 10. xRP       = primary.probability × (raw runs − clean runs)

aggregate: runs, wickets, dots, fours, sixes, execution counts,
           mean placement quality, exposed balls, catches, xRP total
```

### 7.1 Raw runs before fielding

```python
if trajectory.boundary_crossed:      raw = 6 if trajectory.is_six else 4
else:                                raw = travelled-distance bucket
                                     < 50 px → 0, < 105 → 1, < 150 → 2, else 3
```

Note that a ball that crosses the rope is always 4 or 6; there is no "run four
while the fielder chases" case for boundaries.

### 7.2 Time-to-field limits the runs

A fielder is not a teleport. The time at which the ball is collected decides how
many runs the batters can physically complete:

```python
fielding_time = primary.closest_time if primary else trajectory.duration
runs_by_time  = 0 if fielding_time < 1.6 else 1 + int((fielding_time - 1.6) // 2.0)
clean_runs    = min(raw_runs, runs_by_time)
```

Then:

| Situation | Runs |
|---|---|
| Wicket | 0 |
| Clean stop / diving stop | `clean_runs` |
| Misfield | `min(raw, runs_by_time + 1)` |
| Beaten (`passed`) or nobody near | `raw` |

This is why a fielder standing in the right place but far from the rope can still
concede two: the ball reaches him late, but it reaches him.

### 7.3 Wickets

```python
p_wicket = plan['wicket_chance'] * (0.85 + 0.45 * plan['bowler_quality'])
```

If the roll succeeds:

- For `lofted` and `pull` shots **with** a primary interceptor, it becomes a
  catch attempt: a second roll against
  `min(0.98, primary.probability * 1.15)`. Success → "caught by X at Y".
- Otherwise the wicket is credited to the bowler: `caught behind` for edges,
  `bowled — the yorker sneaks under the bat` for yorkers, `beaten and bowled`
  otherwise.

### 7.4 Expected runs prevented (xRP)

```python
potential_saved = max(0, raw_runs - clean_runs)
xrp_ball = primary.probability * potential_saved    # only if not a wicket
xrp_total = Σ xrp_ball
```

The `best_attempt` rule — exactly one primary interceptor — is what prevents two
nearby fielders from both claiming the same saved runs. The test
`test_expected_runs_prevented_is_not_double_counted` guards this.

### 7.5 Placement quality (captain decision, no luck)

This is the bridge between "where the field is" and "what happened", with the
fielding execution deliberately removed:

```
proximity = exp( −nearest_required² / (2·46²) )      # how close a fielder got to the ball path
region    = exp( −nearest_zone²     / (2·62²) )      # how close a fielder is to the target zone
depth     = 1.00 if fielder depth matches the zone type, else 0.45
tendency  = zone.probability / max_zone_probability

score = 0.50·proximity + 0.25·region + 0.10·depth + 0.15·tendency
exposed = score < 0.40
```

`nearest_required` is the smallest `required_distance` among all interception
attempts (capped at `MAX_AFFECT_RADIUS_PX = 95` if nobody is involved). If a ball
is hit where no fielder is within 95 px of the path, proximity collapses and the
ball is marked exposed.

---

## 8. Physics: the ball trajectory engine

`backend/app/engines/trajectory_engine.py`, 138 lines, no dependencies.

**Model**

```
speed_px = speed_mps × 3.3
air_time = 0.22 + 1.90 × loft
height(t)= sin(π · min(1, t/air_time)) × (0.10 + 0.90 × loft)

airborne:  v ← v − 0.10 × v × dt
rolling:   v ← v − 0.90 × 3.3 × dt
first bounce keeps 60% of speed
dt = 1/60 s, exported every 2nd step (30 Hz), max 7 s
```

**Termination**

- Crosses the rope when `dist_from_centre(x, y) >= BR − 1` → `boundary_crossed`.
- `is_six = boundary_crossed and (airborne or height > 0.15) and loft > 0.30`.
- Stops when `speed <= 2.5 px/step`, or after 7 seconds.

The output is `Trajectory(points[], duration, boundary_crossed, is_six,
stopped_distance, angle_deg, speed_mps, loft, landing)`; points carry
`{t, x, y, h, air}` and are sent to the browser verbatim.

**Why this design.** It is 2D, has no spin or wind, and the height profile is a
half-sine rather than a real parabola — but it is cheap (a few hundred steps per
ball), deterministic, easy to explain, and produces the two behaviours the game
needs: ground balls that stop inside the circle, and lofted balls that clear the
rope or come down near a boundary rider.

**Frontend use.** `frontend/src/utils/trajectory.ts` interpolates between the
30 Hz samples (`sampleTrajectory`, `trailUpTo`) and animates a fielder's
`fielderPositionAt` interception point. The UI never re-integrates physics.

---

## 9. Fielding: the interception engine

`backend/app/engines/fielder_engine.py`. Split into **opportunity**
(deterministic geometry) and **execution** (seeded randomness).

### 9.1 Opportunity

For each fielder, walk the whole trajectory and find the closest approach:

```
horizontal = distance(fielder, point)
overhead   = h × 72          (plus 45 px if h > 0.30 — a ball above ~2.5 m is not fieldable)
effective  = √(horizontal² + overhead²)
```

The first 20 px of travel are ignored — nobody fields the ball at the bat. This
also stops the keeper from "intercepting" every ball that has just left the bat.

```
available_time = closest_time − reaction_time
reachable      = speed_px × max(0, available_time) + diving_reach_px
margin         = reachable − required_distance

base             = sigmoid(0.14 × margin)
skill_factor     = 0.62 + 0.62 × skill
speed_factor     = 1 − 0.30 × clamp((ball_speed − 46.2) / 85.8, 0, 1)
direction_factor = 0.90 + 0.10 × cos(min(angle_between_runs_and_ball, 90°))
ground_factor    = clamp(1 − 0.06 × (outfield_speed − 1), 0.9, 1.06)
dive_factor      = 1 if no dive needed, else 0.88 + 0.16 × clamp(dive_reach_m / 3, 0, 1)

P = base × skill × speed × direction × ground × dive      clamped to [0.01, 0.98]
```

Fielders further than `MAX_AFFECT_RADIUS_PX = 95` from the path are discarded
entirely. `best_attempt()` then picks the single highest-probability attempt
(tie-break: closer to the path), and the keeper only counts if his interception
point is behind the striker's crease (`point.y > BATTER_POS.y + 4`).

**Reading the model.** The sigmoid is the core: at `margin = 0` a fielder has a
~50% base chance, and every ~7 px of margin adds roughly a factor of e. A
world-class fielder (skill 0.92) multiplies by ~1.19; a slow fielder costs speed
margin on fast shots; a dive adds reach but a 0.88–1.0 multiplier.

### 9.2 Execution

```python
if rng.random() > probability: → 'passed'   ("Ball beats the fielder")

misfield_p = clamp(0.05
                 + (1 − skill) × 0.30
                 + max(0, 6 − margin) / 45
                 + (0.09 if needs_dive else 0),
                 0.02, 0.60)
if rng.random() < misfield_p: → 'misfield'
elif needs_dive:               → 'diving_stop'  (quality 0.92)
else:                          → 'clean_stop'   (quality 1.00)
```

Execution is stored in `delivery.fielding` and aggregated into
`over.execution` (`clean_stop`, `diving_stop`, `misfield`, `passed`, `none`) and
`over.execution_runs_saved`.

Crucially, **execution never touches the captain score** — see §10.
`test_fielding_execution_does_not_change_captain_score` asserts this.

---

## 10. Scoring model

Two separate scores exist, and conflating them is the most common
misunderstanding.

### 10.1 Field coverage score — `evaluate_field()`

For each shot zone, find the nearest fielder and compute a Gaussian coverage
factor:

```
effective = 80 px for inner zones, 56 px (80 × 0.7) for boundary zones
coverage  = exp(−distance² / (2 × effective²))
```

with two position penalties:

- boundary zone covered by a fielder **inside** the circle → `× 0.40`
- inner zone covered by a fielder **outside** the circle → `× 0.50`

Then weight by zone probability:

```
overall          = Σ(coverage × probability) / Σ(probability) × 100
leg_side         = same, only zones with is_leg_side
off_side         = same, only zones without is_leg_side
boundary         = same, only is_boundary zones
inner_circle     = same, only non-boundary zones
exposed_zones    = zones with coverage < 0.35, top 3 by probability
```

Rules of thumb: 75+ is strong, 50–74 is playable, below 50 is leaking.

This exact algorithm is duplicated in `frontend/src/utils/evaluationEngine.ts`
so the UI can show "Live field coverage" while dragging without a round trip.
The backend is the authority; the client is a mirror.

### 10.2 Captain score — `evaluate_over()`

Six weighted components, all normalised to 0–1:

| Key | Label | Weight | Source |
|---|---|---|---|
| `zone_coverage` | Weighted shot-zone coverage | 0.24 | `field_evaluation.overall_score / 100` |
| `boundary_protection` | Boundary protection | 0.16 | `field_evaluation.boundary_protection / 100` |
| `leg_side_alignment` | Leg-side alignment with batter tendency | 0.14 | `(0.7·leg + 0.3·off) / 100` |
| `interception_opportunity` | Interception opportunity (trajectory geometry) | 0.20 | mean placement quality |
| `expected_runs_prevented` | Expected runs prevented | 0.12 | `xrp_total / 18.0` |
| `prediction_accuracy` | Prediction accuracy | 0.14 | mean pre-ball coverage of the zones actually hit |

```
weighted      = Σ(component.value × weight)            # 0 … 1
penalty       = 0 if legal else min(25, 8 × violations + 7)
captain_score = clamp(round(weighted × 100) − penalty, 0, 100)
```

**What is deliberately excluded:** catches, misfields, diving stops, and the
runs they saved. They are reported in `fielding_execution` and
`fielding_runs_saved` but never added to the captain score. A lucky catch must
not reward a bad field; a dropped catch must not punish a good one.

**Leaderboard points** — one formula for every captain:

```python
points = round(captain_score × 8
             + xrp_total × 6
             + prediction_accuracy × 100 × 0.5
             + (60 if legal else 0))
```

`prediction_accuracy` is the interesting component: it asks "did you already
have a fielder near the zones the batter actually used?" — a measure of
anticipation rather than outcome.

### 10.3 Why the AI comparison is fair

`_run_benchmark()` in `main.py` does **not** re-use your result. It runs the AI
field through the identical pipeline with:

- the same six delivery plans (including any live/webhook override),
- the same `seed` (hence the same random stream),
- the same legality check, coverage scoring and captain scoring,
- the same handedness.

So "78 vs 71" means "two fields, one event set, one scoring model". For a
simulated over the event set is generated; in a replay it is the same recorded
six-ball sequence for both fields.

---

## 11. Your Field vs Reference

Three places show this comparison:

1. **Setup stage** — "Reference score: N" under the ground, fed by
   `GET /over/benchmark` (debounced 350 ms whenever seed/hand/scenario changes).
2. **Summary stage** — `YouVsAICard` in `OverSummaryPanel.tsx`, fed by
   `simulation.ai_benchmark` returned inside `POST /over/simulate`.
3. **Field Lab** — `FieldComparison.tsx`, comparing `evaluateField()` on your
   field with `evaluateField()` on the scenario's curated `aiField`.

```
Your field   captain_score  |  xRP  |  runs conceded
Optimal      captain_score  |  xRP  |  runs conceded
Delta        your − optimal
```

Because both sides share a seed, the delta is a fair measurement of *placement
quality*, not of luck. Change the seed and both sides re-roll together.

---

## 12. How the reference field is produced

This deserves a blunt answer because demos often imply more than the code does.

**It is a hand-authored constant.** `AI_FIELD` (death over) and
`POWERPLAY_AI_FIELD` (powerplay) in `over_scenario.py` are literal lists of nine
`{id, x, y, position_name}` records, written to be legal and tuned to the same
shot-zone distribution the user faces. `T20_SPIN_CHOKE` reuses `DEFAULT_FIELD`
and `AI_FIELD` unchanged.

**What it is not:**

- not the output of an optimiser or search,
- not produced by Gemini at request time,
- not learned from data,
- not personalised to your current field.

**What makes it defensible as a benchmark:**

- it is legal under the same rules engine (`test_ai_field_is_legal`),
- it is scored on the same seed and the same model,
- it is visible, so a user can inspect and copy it,
- `Auto-set` applies it directly, so the claim "this is better" is immediately
  testable by the user.

The Field Lab's `scenario_engine.py` follows the same pattern: each scenario has
a curated `aiField` with a short `reasoning` string per position ("Primary
scoring zone for this batter"). Those reasoning strings are human-written
documentation, not model output.

If asked "how would you make it genuinely optimal?", the honest answer is in
§31: run a constrained search over the nine positions, score each candidate with
`evaluate_field` + `simulate_over` on a fixed seed set, and keep the best. The
engine is already factored so that this is a loop around existing functions.

---

## 13. Live field coverage, reference overlay and Auto-set

### 13.1 Live field coverage

While the field is unlocked, every drag triggers a React `useMemo` that runs
`evaluateField(fielders, zones, strikerHand)` locally
(`utils/evaluationEngine.ts`). The result feeds:

- **Field Legality panel** — "Live field coverage" number + meter bar.
- **Ground** — optional heatmap circles sized by zone probability and shaded by
  coverage (`renderHeatmap`).
- **Field Lab** — the full `FieldAnalysis` metrics panel and `WhatIfSimulator`.

The score therefore updates at drag-frame speed with no network traffic. The
backend re-computes it during `/over/simulate`; the two implementations are
intentionally identical in formula.

### 13.2 Reference overlay

`Reference field overlay` toggles `showAIField`. `T20OverMode` builds `aiGhost` from
`data.ai_field`, mirrored when the striker is left-handed, and `CricketGround`
draws each ghost as a dashed 14 px circle with its index number. Ghosts are
`isUser: false` and are not draggable.

Details that matter in a demo:

- the overlay is only rendered during `setup` (`showAIField && stage === 'setup'`);
- the ghost numbering is positional (1…9 in list order), not fielder id;
- the legend changes to "Reference overlay" while it is on;
- toggling it does not move your fielders — it is a reference layer, not a
  suggestion you have accepted.

### 13.3 Auto-set

`handleApplyAIField()` replaces all nine fielder coordinates with
`data.ai_field`, keeping the same ids so fielder profiles and names still match.
It is a plain client-side state assignment; no API call. The button is disabled
while the field is locked. In the Field Lab the equivalent is
`handleApplyAIField()` in `App.tsx`, which also stores your previous field in
`originalFielders` so `Restore field` can undo it.

Because the ghosts and Auto-set read the same constant, "show me" and "give me"
can never disagree.

---

## 14. Field placement, the placement clock and legality

### 14.1 Dragging

`CricketGround.tsx` converts pointer coordinates to SVG space
(`screenToSVG`), then applies:

- **boundary clamping** — `clampToBoundary` keeps the fielder at most
  `BR − 12 = 203` px from centre;
- **overlap prevention** — a move is rejected if it lands within 18 px of
  another fielder (`isTooClose`);
- **position naming** — `getPositionName` recomputes the label (e.g. "Deep
  Cover") from the angle and depth, so the roster and tooltip stay truthful;
- **selection** — clicking or starting a drag selects the fielder, which shows a
  ring and a name chip; clicking empty ground deselects.

`isLocked` disables all of it. Mouse and touch paths are implemented separately
with the same logic; `touchAction: none` prevents the page from scrolling mid-drag.

Keyboard users cannot currently move fielders — see §30.

### 14.2 The 40-second placement clock

```ts
const PLACEMENT_SECONDS = 40;
```

The clock ticks once per second, but the effect depends only on `countdown`, so
dragging a fielder does **not** reset the timer (an earlier bug that the comment
in the code calls out). When it reaches zero:

```ts
if (!autoLockRef.current && legalRef.current) { lock the field }
```

An illegal field never auto-locks — the game refuses to start with a broken
field. `handleUnlock` restarts adjustment; `handleReset` restores
`default_field` and resets the clock.

The clock is a product device (pressure, like a real over-rate), not a security
control: it lives entirely in the browser, and the backend accepts any field it
is given, at any time.

### 14.3 Legality, twice

**Client** (`utils/fieldRules.ts`) validates on every drag for instant feedback:

| Rule | Limit |
|---|---|
| Fielder count | exactly 9 |
| Outside 30-yard circle | 5 (non-powerplay) / 2 (powerplay) |
| On the leg side | 5 |
| Behind square on the leg side | 2 |
| Inside the boundary rope | `dist > 215 − 3` is illegal |

**Server** (`engines/cricket_rules.py`) is the authority and re-runs the same
checks, configurable per format:

```python
RULES = {
  'T20': {'fielder_count': 9,
          'max_outside': {'powerplay': 2, 'non-powerplay': 5},
          'max_leg_side': 5, 'max_behind_square_leg': 2,
          'boundary_margin': 3.0,
          'label': 'ICC T20 playing conditions'},
  'ODI': { …same numbers… },
}
```

`GET /over/scenario` returns `validation` for the default field;
`POST /over/validate-field` validates any field without scoring it (so you can
ask "is this legal?" without starting an over);
`POST /over/simulate` returns **400** with a structured body when the field is
illegal.

Legality and tactical quality are intentionally separate modules: a legal field
can score 30, and an illegal field is never scored at all (the penalty path in
`evaluate_over` exists for completeness and is exercised by
`test_illegal_field_gets_a_separate_penalty`).

---

## 15. Live match feed, SSE streaming and webhook ingest

### 15.1 What "live" means here

`backend/app/engines/live_feed.py` is an **adapter**, not a data provider.

```python
LIVE_OVER_FEED: List[LiveBallEvent] = [ … six balls … ]

class LiveFeedAdapter:
    def __init__(feed_id='live-replay-v1', events=None)
    @classmethod from_external_payload(raw_events, valid_zones, feed_id)
    def get_delivery_plans() -> List[dict]
    def describe() -> {feed_id, balls, events[]}
```

The replay reads like a real over: wide yorker squeezed to deep cover (1), slower
bouncer pulled for four, full toss on the pads hit for six, off-cutter to a catch
at long-off (wicket), thick edge past the keeper for four, pinpoint yorker
jammed to long-on (1).

The module docstring is explicit: "In a production deployment, this module
bridges external ball-by-ball feeds (Sportradar, Opta, Cricsheet webhooks). For
the prototype demo, ReplayLiveFeedAdapter streams a realistic T20 death-over
sequence."

### 15.2 The important subtlety

`to_delivery_plan()` exports `actual_runs`, `actual_wicket` and `feed_source`.
When recorded outcome fields are present, `simulate_over()` preserves the replay's
runs and wicket in the scoreboard. Trajectory, interception and field coverage
remain prototype estimates used to assess the user's field; they do not rewrite
the recorded result. The UI labels this path **Replay Challenge** and marks the
feed as scripted, not live.

Webhook events may include `index` and `revision`. For duplicate ball indexes,
the highest revision is kept; when revisions tie, the later event wins. The
replay request and its debrief use the same normalized, corrected events.

### 15.3 Four live endpoints

| Endpoint | Behaviour |
|---|---|
| `GET /over/live/feed` | `describe()` — feed id, ball count, full event list. |
| `POST /over/live/score` | Locks the field, scores the whole over against the replay plans, returns the normal `SimulateOverResponse`. No delay. |
| `POST /over/live/stream` | Same scoring, then streams via SSE: one `event: ball` frame per delivery (`{ball, total_balls}`) followed by `event: summary` with the complete result. |
| `POST /over/live/ingest` | Accepts 1–12 external JSON events, normalises the first six, scores against your locked field. |

**SSE shape** (produced in `post_live_stream`):

```
event: ball
data: {"ball": {…DeliveryResult…}, "total_balls": 6}

…

event: summary
data: {…SimulateOverResponse…}
```

The client (`streamLiveOver` in `overApi.ts`) reads `response.body` with a
`ReadableStream` reader, buffers text, splits on `\n\n`, parses `event:` and
`data:` lines, and ignores malformed frames rather than aborting the stream. It
uses an `AbortController` tied to the component unmount so a navigation cannot
leave a stream open.

The stream is **not truly incremental on the server**: `post_live_stream` runs
the full simulation first, then replays the finished deliveries with
`asyncio.sleep(delay_ms/1000)`. That keeps the scoring identical to the
non-streaming path and makes cancellation harmless, at the cost of not being a
real push feed.

### 15.4 Webhook ingest and normalisation

`from_external_payload` is the tolerant layer that makes third-party JSON usable:

- zone: tries `zone`, `shot_zone`, then default; case-insensitive lookup, then
  substring match, then falls back to the first valid zone;
- shot: `shot_type` or `shot`, lowercased, must be one of the six known types or
  becomes `drive`;
- runs: `actual_runs` → `runs_scored` → `runs` → 1;
- wicket: `actual_wicket` → `is_wicket` → `wicket` → `False`;
- note: `note` → `commentary` → a generated "WEBHOOK BALL n" line;
- only the first six events are used (`raw_events[:6]`).

The UI modal (`WebhookIngestModal`) ships a ready-to-edit sample payload and
posts it through `handleWebhookIngest`, which runs the over and immediately
requests the debrief.

---

## 16. Health status and observability

### 16.1 `GET /health`

```json
{
  "status": "ok",
  "version": "2.0.0",
  "ai_mode": "gemini-llm",
  "scenarios": ["death-over", "spin-pressure", "powerplay-defence"],
  "over_scenarios": ["t20-death-over", "t20-powerplay", "t20-spin-choke"]
}
```

`ai_mode` is `gemini-llm` when `GEMINI_API_KEY` is non-empty, otherwise
`rule-based`. This is what `checkOverBackend()` and `checkBackendHealth()` poll;
the over-mode screen also uses a failed `/over/scenario` call to show a friendly
"Cannot reach the FieldIQ simulation API" card with the exact uvicorn command.

Note: the FastAPI app declares `version='1.0.0'` in its constructor while
`/health` returns `2.0.0`; both are hard-coded strings and neither is read from
package metadata.

### 16.2 `GET /metrics`

Backed by `TelemetryStore` (`engines/telemetry.py`), an in-memory,
lock-protected singleton:

| Counter | Incremented by |
|---|---|
| `simulations_total` | Every `_execute_over_scoring` call |
| `live_ingests_total` | Same call when `delivery_plans_override` is set |
| `llm_calls_total` | `analyse_over_with_llm` |
| `llm_fallbacks_total` | LLM absence, failure, or failed grounding |
| `avg_llm_latency_ms` | Rolling mean of the last 100 successful calls |
| `grounding_checks_passed` / `failed` | `verify_debrief_grounding` |
| `tool_calls_total` | Each tool invocation in `build_over_tools` |

The **Health** button in the header opens `SystemHealthModal`, which renders
provider (Gemini 2.5 Flash vs deterministic fallback), average latency,
simulations/ingests, tool calls, and grounding pass/fail/fallback counts. It is
an operator view, not a customer feature — and it is counter-only: no histograms,
no percentiles, no persistence across restarts or workers.

### 16.3 What is *not* instrumented

No request logging middleware, no per-route latency, no error tracker, no
structured JSON logs. The only logging is `print()` in the three AI modules when
a Gemini call fails.

---

## 17. Over analysis (the AI debrief)

Endpoint: `POST /over/analyse` (`post_analyse_over`). Guarded by the rate limiter.

### 17.1 Flow

```python
scenario  = _get_over_scenario(scenario_id)
fielders  = _request_fielders(scenario, request)     # rejects unknown ids
validation= validate_field_rules(...)

sim, evaluation = await run_in_threadpool(_score)    # CPU work off the event loop

llm_result = await analyse_over_with_llm(...)
return llm_result or rule_based_over_analysis(...)
```

`run_in_threadpool` matters: the simulation is synchronous CPU work, and running
it directly in an `async def` would block every other request on the worker.

The analysis **re-simulates from the seed** rather than trusting numbers sent by
the client. Same field + same seed = same over, so the debrief always describes
what the user just watched.

### 17.2 What the prompt receives

`build_over_analysis_prompt` in `ai/over_analysis.py` injects:

- match context (teams, format, score, target, balls left),
- striker hand and tendency, bowler style and pace, pitch notes,
- the shot zones with coordinates and probabilities, and the fielder roster,
- legality counts (outside circle, leg side, behind square),
- over totals (runs, wickets, dots, fours, sixes, xRP, execution quality),
- **ball by ball**: delivery type and line, shot type and zone, stopped distance,
  boundary flag, the primary interceptor's name/position/distance/time/margin/
  probability, the fielding label, the outcome,
- the captain score and every component with its weight, contribution and basis.

### 17.3 Output contract

Gemini is called with `response_mime_type='application/json'` and a Pydantic
`response_schema` (`_OverDebriefSchema`):

```json
{
  "headline": "…",
  "what_worked": ["…"],
  "exposed_zones": ["…"],
  "key_deliveries": ["…"],
  "bowler_field_fit": "…",
  "next_over": "…",
  "suggested_moves": [
    {"fielder_id": "f5", "target_zone": "Deep Square Leg",
     "x": 168.0, "y": 214.0, "reason": "…"}
  ]
}
```

`temperature=0.3`, `timeout=12 s`. The response is then **cleaned**, not trusted:

- `fielder_id` must exist in `scenario.fielder_profiles` or the move is dropped;
- `target_zone` must be a configured zone and the proposed point must be near that zone;
- coordinates are clamped inside the rope (`_clamp_to_ground`, `BR − 4`);
- strings are truncated (headline 400, fit/next-over 600, reasons 240);
- lists are capped (4 / 4 / 3 / 3);
- each candidate is applied to a copy of the user's field, checked for field legality,
  and re-simulated with the same seed; illegal or non-improving moves are dropped;
- if no Gemini move passes those checks, deterministic heuristic moves are checked
  the same way; accepted moves include verified before/after captain scores.

### 17.4 The deterministic fallback

`rule_based_over_analysis` builds the same structure from the same numbers:

- **headline**: runs, wickets, xRP, captain score.
- **what worked**: strongest component, plus the first clean/diving stop with its
  real distance, time and runs saved.
- **exposed**: balls where `placement.exposed` is true, with the nearest fielder
  distance; otherwise the weakest component.
- **key deliveries**: the two highest-impact balls (runs × 2 + 10 per wicket +
  xRP), including interception margin and probability.
- **bowler–field fit**: if any interception had a negative margin, names how many
  balls beat the field and with what deliveries; otherwise states every delivery
  landed within reach.
- **next over**: the deepest zone gap, then the weakest scoring component.
- **suggested moves**: `_deterministic_suggested_moves` picks the two most
  exposed balls, finds the AI fielder nearest each zone (unused so far), and
  clamps the target inside the rope. `verify_suggested_moves` then keeps only
  legal moves that improve the captain score when replayed with the same seed.

The result is a debrief that is useful with **no API key at all** — a deliberate
design decision so the product demos offline and so an LLM outage degrades rather
than fails.

### 17.5 `suggested_moves` become actions

Both the debrief card and the chat can return moves. `handleApplySuggestedMoves`
in `T20OverMode.tsx` applies them by fielder id, then rewinds the UI to `setup`,
unlocks the field, clears the simulation and restarts the 40-second clock — so
"Apply AI Moves & Re-test" is a genuine second attempt on the same seed.

---

## 18. AI Captain chatbot and tool calling

Endpoint: `POST /over/chat` (`post_over_chat`). Guarded by the rate limiter.

### 18.1 The three tools

`build_over_tools(scenario, fielders, striker_hand, seed)` closes over the
current field and returns plain Python callables:

| Tool | Signature | What it actually does |
|---|---|---|
| `simulate_what_if_move` | `(fielder_id, target_zone)` | Clones the field, moves one fielder to the zone centre, re-runs legality + `simulate_over` + `evaluate_field` + `evaluate_over` before and after, returns the score delta, runs delta and xRP delta. |
| `check_field_legality` | `()` | Runs `validate_field` and returns the full validation dict. |
| `compare_against_ai_field` | `()` | Scores your field and the AI field on the same seed, returns both results, the gap, and up to three position differences larger than 25 px with human position names. |

Zone and fielder lookups are forgiving: zone names are matched
case-insensitively, then by substring; unknown ids return a structured `error`
with the valid options instead of raising. Every call increments
`telemetry.record_tools(1)` and appends to `tools_used`.

The what-if tool also appends to `suggested_moves`, which is how a chat answer
can carry an "Apply f5 → Deep Square Leg" button back to the UI.

### 18.2 The Gemini loop

```python
contents = [system_prompt]
for _ in range(3):
    response = client.aio.models.generate_content(
        model='gemini-2.5-flash', contents=contents,
        config=GenerateContentConfig(tools=list(tools.values()), temperature=0.2))
    if no function_calls: return text
    append model turn
    for each call: run the Python function, wrap result as
        types.Part.from_function_response(name=..., response={'result': ...})
    append tool turn
return rule_based_fallback()
```

Maximum three rounds prevents an infinite tool loop. `temperature=0.2` keeps it
tactical rather than chatty. The system prompt tells the model the match, the
fielder roster with names, the valid zones, the seed, and:

> "Always call the provided tools to verify scores, legality, or AI comparisons
> before answering. Keep answers concise (2-4 sentences) and cite only numbers
> returned by tools."

### 18.3 Rule-based router

With no key — or after any exception — `_rule_based_over_chat` handles three
intents by keyword:

1. **What-if** — a zone name appears and (`f1`…`f9` or move/what if/put/shift/
   push) → runs `simulate_what_if_move`. If no fielder id is given, it picks the
   fielder furthest from the target zone, which is a crude but sensible heuristic.
2. **Legality** — legal/rule/circle/leg side/violation/allowed → runs
   `check_field_legality` and formats the counts plus violation messages.
3. **Default** — runs `compare_against_ai_field` and reports both scores, xRP,
   runs, exposed zones and the biggest positional difference.

So the chat is useful, and its numbers are real, even with zero AI configured.
The UI badges LLM answers with a "Gemini" chip and always shows the tool chips.

### 18.4 UI behaviour

`OverCaptainChat.tsx` keeps its own message list (max 6 turns sent as history),
renders three quick prompts ("What if I move f5 to Deep Square Leg?", "Compare my
field with the AI", "Is my current field legal?"), a "Running engine tools…"
placeholder, a per-message tool chip row, and an apply-moves button that calls
`onApplyMoves`. It appears in both the setup and summary stages.

---

## 19. What-If analysis

There are **two distinct features** with the same name, and it is worth being
precise.

### 19.1 Field Lab What-If (client-side, coverage only)

`frontend/src/components/WhatIfSimulator.tsx` keeps an "original score" snapshot
and compares it with the current `EvaluationResult` as you drag:

- current overall score vs original;
- an improvement banner ("▲ Score improved by N points");
- per-metric deltas for leg side, off side, boundary, inner circle;
- a "Restore" button that puts the fielders back.

This is **coverage scoring only** — no trajectories, no runs, no wickets. It is
instant because it is pure arithmetic in the browser.

### 19.2 Over-mode What-If (server-side, full simulation)

The `simulate_what_if_move` tool is the real thing: it re-runs the entire
six-ball over twice (before and after the move) on the same seed and reports:

```json
{
  "fielder_id": "f5", "target_zone": "Deep Square Leg",
  "before": {"captain_score": 71, "runs_conceded": 9, "expected_runs_prevented": 3.2, "legal": true},
  "after":  {"captain_score": 78, "runs_conceded": 7, "expected_runs_prevented": 4.6, "legal": true},
  "captain_score_delta": 7, "runs_delta": -2
}
```

Because it uses the same seed, the delta isolates the effect of the move rather
than mixing in new randomness. The trade-off is cost: two full simulations per
question, which is why it is gated behind the rate limiter and the three-round
tool cap.

---

## 20. Gemini integration details

| Item | Value |
|---|---|
| SDK | `google-genai` (`from google import genai`) |
| Model | `gemini-2.5-flash` (`MODEL` in each AI module) |
| Key | `GEMINI_API_KEY`, read at request time via `os.environ` |
| Timeouts | 12 s per call (`LLM_TIMEOUT_SECONDS`, `CHAT_TIMEOUT_SECONDS`) |
| Where used | `/over/analyse`, `/over/chat`, `/analyse`, `/chat` |
| Not used by | `/over/simulate`, `/over/benchmark`, `/over/live/*`, `/over/validate-field` |
| Determinism | Engine only; LLM output varies run to run |
| Failure mode | Return `None` → deterministic fallback |

**Four call sites, two patterns:**

1. **Text-in, structured-out** — `analyse_over_with_llm` uses a JSON schema and
   `response_mime_type='application/json'`.
2. **Tool orchestration** — `chat_over_with_llm` uses function calling with a
   closed set of three Python functions.
3. **Plain text** — `analyse_with_llm` and `chat_with_llm` (Field Lab) send a
   formatted prompt and parse `KEY: value` sections; `_parse_llm_response` falls
   back to dumping the text into `recommendation` if parsing fails.
4. **Guardrail** — every response carries `is_llm_generated`, which the UI
   surfaces (`Gemini` chip, or the rule-based disclaimer).

Prompt files are separated (`ai/prompts.py`, plus builders in
`over_analysis.py` and an inline prompt in `over_chat.py`) so tone and
constraints can be edited without touching scoring code.

**Cost/abuse control.** Only the four AI endpoints are rate-limited, because only
they spend money. A `GEMINI_API_KEY` left unset turns the whole product into a
deterministic, zero-cost demo.

---

## 21. AI guardrails

The design principle: **the LLM may describe, never decide.**

| Risk | Guardrail | Where |
|---|---|---|
| Hallucinated score | "Never invent or recalculate numbers" in the prompt; headline scores are regex-checked against the real captain score | `build_over_analysis_prompt`, `verify_debrief_grounding` |
| Hallucinated fielder | `suggested_moves` ids must exist in `fielder_profiles`, otherwise dropped; the grounding check also rejects unknown ids | `analyse_over_with_llm` |
| Impossible coordinates | Clamped inside the rope (`BR − 4`) | `_clamp_to_ground` |
| Illegal or ineffective move | Candidate field must be legal and score higher on the same seed | `verify_suggested_moves` |
| Mismatched target label | Target must be a configured zone and coordinates must be nearby | `analyse_over_with_llm` |
| Wrong structure | Pydantic `response_schema` + `response_mime_type` | `_OverDebriefSchema` |
| Runaway output | Field-by-field truncation and list caps | `analyse_over_with_llm` |
| Tool abuse | Only three read-only/simulation tools, max 3 rounds | `chat_over_with_llm` |
| Prompt injection via chat | No tool mutates server or client state; tool results are numbers; text is echoed as data | `build_over_tools` |
| LLM outage | Every path has a deterministic fallback | `rule_based_*` |
| Silent failure | `is_llm_generated` is returned and rendered; telemetry counts fallbacks | responses + `/metrics` |
| Cost blow-up | Per-IP rate limit, 12 s timeout, small prompt, one call per analysis | `ratelimit.py`, AI modules |
| Unverifiable claims | Prompt forbids "guaranteed" and real-player-data claims; system copy states everything is simulated | `ai/prompts.py` |

**What grounding verification actually checks.** `verify_debrief_grounding`
rejects the response if:

- there is no headline, or
- any `N/100` figure in the headline differs from `evaluation['captain_score']`,
  or
- any suggested move names a fielder that does not exist.

Separately, `verify_suggested_moves` rejects a move if its target label/point do
not match a configured shot zone, the resulting field is illegal, or a same-seed
re-simulation does not improve the captain score. Accepted suggestions carry the
verified before/after score and delta returned to the UI.

If it fails, the function returns `None`, the caller uses the rule-based debrief,
and `grounding_checks_failed` increments. It is a deliberately small check: cheap,
explainable, and enough to catch the failure mode that matters (a confident wrong
number).

**What it does not check:** prose claims about tactics or invented cricket
history. The move's improvement is checked only against this prototype's
simulation, so it is not proof that the move will perform better in a real match.

---

## 22. Security

### 22.1 CORS

```python
_cors_origins = [o.strip() for o in os.environ.get('CORS_ORIGINS', '*').split(',') if o.strip()]
app.add_middleware(CORSMiddleware,
    allow_origins=_cors_origins or ['*'],
    allow_credentials=False,
    allow_methods=['*'],
    allow_headers=['*'])
```

- Unset → `*`, fine for local dev and for the single-service deploy where the
  frontend is served from the same origin.
- Set `CORS_ORIGINS="https://a.example,https://b.example"` to lock it down.
- `allow_credentials=False` because the app uses no cookies or sessions, so a
  wildcard cannot be combined with credentials (which browsers forbid anyway).

### 22.2 Rate limiting

`backend/app/ratelimit.py` is a 56-line in-memory sliding window:

- key: first hop of `X-Forwarded-For`, else `request.client.host`;
- window: 60 s; limit: `RATE_LIMIT_PER_MIN` (default 20, `<= 0` disables);
- over the limit → HTTP 429 with `Retry-After` (seconds until the oldest hit
  expires);
- applied as a FastAPI dependency on `/over/analyse`, `/over/chat`, `/analyse`,
  `/chat`;
- `reset()` exists for tests (`test_gemini_endpoints_are_rate_limited`).

Honest limitations: it is per process (a second worker has its own counters), it
loses state on restart, and trusting `X-Forwarded-For` means a client can spoof a
fresh identity unless a proxy rewrites the header. It is a demo-grade guard
against casual quota burn, not a billing control.

### 22.3 Admin-protected leaderboard reset

```python
expected = os.environ.get('ADMIN_TOKEN', '').strip()
if not expected:  raise HTTPException(403, '…disabled (ADMIN_TOKEN not set).')
if not x_admin_token or not hmac.compare_digest(x_admin_token, expected):
                  raise HTTPException(401, 'Invalid admin token.')
```

Three properties worth noting: **fail-closed** (no token configured means the
route is disabled, not open), **constant-time comparison**, and **no default
secret**. `test_reset_disabled_without_admin_token` and
`test_reset_requires_matching_token` cover both branches.

### 22.4 Input validation

- `FieldPoint`: `id` 1–32 chars, `x`/`y` in `[-50, 550]`, `allow_inf_nan=False`
  (NaN would break JSON encoding downstream).
- Duplicate fielder ids are rejected by a validator.
- `fielders` capped at 11; unknown ids rejected with 422 by `_request_fielders`.
- `seed` bounded to `[0, 10_000_000]`.
- Chat messages 1000 chars, history 20 turns; webhook 1–12 events.
- A custom `RequestValidationError` handler returns only `loc`/`msg`/`type`, so a
  bad payload cannot be echoed back or leak through a NaN serialisation error.
- Illegal fields cannot be scored: `/over/simulate` returns 400 with the
  validation body.

### 22.5 Secrets

- `GEMINI_API_KEY` is server-side only; it is never returned by any endpoint.
  `/health` and `/metrics` expose only a boolean (`ai_configured` / `ai_mode`).
- `backend/.env` is the local secret file and is git-ignored; `.env.example`
  documents the variable names with placeholders.
- The browser bundle contains no key: `overApi.ts` calls only your own backend.

### 22.6 Known gaps (state these plainly)

- No authentication or authorisation on any scoring endpoint; anyone who can
  reach the host can simulate, post to the leaderboard, and spend AI quota.
- The leaderboard is a JSON file on disk: fine for one instance, not for
  horizontally scaled deployments, and `/leaderboard` is public read.
- No CSP, no security headers, no request-size limit beyond Pydantic field caps.
- Rate limiting is spoofable via `X-Forwarded-For` and per-process.
- LLM responses are shaped and lightly grounded, but not fully verified for
  factual consistency.

---

## 23. API reference

All routes are declared in `backend/app/main.py`. Base URL: `http://127.0.0.1:8000`
locally; same origin in the deployed single service.

### 23.1 System

| Method | Path | Rate limited | Purpose |
|---|---|---|---|
| GET | `/health` | no | Status, AI mode, scenario ids |
| GET | `/metrics` | no | Telemetry snapshot |

### 23.2 T20 Over mode

| Method | Path | Rate limited | Purpose |
|---|---|---|---|
| GET | `/over/scenarios` | no | Scenario switcher list |
| GET | `/over/scenario?scenario_id=` | no | Everything the setup screen needs: match, players, zones, default/AI fields, legality, both evaluations, leaderboard |
| POST | `/over/validate-field` | no | Legality only; never scores |
| POST | `/over/simulate` | no | Lock field, simulate six balls, score, benchmark, optionally submit |
| GET | `/over/benchmark?seed=&striker_hand=&scenario_id=` | no | The AI field's over, scored identically |
| POST | `/over/analyse` | **yes** | Debrief (Gemini or rule-based) |
| POST | `/over/chat` | **yes** | Tool-calling captain |
| GET | `/over/live/feed` | no | Replay feed metadata + events |
| POST | `/over/live/score` | no | Score locked field against replay |
| POST | `/over/live/stream` | no | SSE: `ball` frames then `summary` |
| POST | `/over/live/ingest` | no | Normalise external JSON, then score |

### 23.3 Leaderboard

| Method | Path | Protection |
|---|---|---|
| GET | `/leaderboard?ai_score=` | public |
| POST | `/leaderboard/reset` | `ADMIN_TOKEN` + `X-Admin-Token` |

### 23.4 Field Lab (legacy mode, still live)

| Method | Path | Rate limited | Purpose |
|---|---|---|---|
| GET | `/scenarios` | no | The three classic scenarios |
| POST | `/analyse` | **yes** | Field Lab analysis |
| POST | `/chat` | **yes** | Field Lab chat |

### 23.5 Representative payloads

**`POST /over/simulate`**

```json
{
  "scenario_id": "t20-death-over",
  "fielders": [{"id": "f1", "x": 97, "y": 121}, "…8 more…"],
  "striker_hand": "right",
  "seed": 2026,
  "captain_name": "You",
  "submit_leaderboard": true
}
```

**Response (abridged)**

```json
{
  "seed": 2026,
  "scenario_id": "t20-death-over",
  "striker_hand": "right",
  "zones": [{"name": "Deep Mid-Wicket", "x": 158.7, "y": 60.3, "probability": 0.24,
             "is_boundary": true, "is_leg_side": true}, "…"],
  "validation": {"legal": true, "outside_circle": 5, "outside_limit": 5,
                 "leg_side_count": 5, "leg_side_limit": 5,
                 "behind_square_leg_count": 1, "behind_square_leg_limit": 2, "…": "…"},
  "evaluation": {"captain_score": 71, "captain_points": 842,
                 "expected_runs_prevented": 3.2, "prediction_accuracy": 0.61,
                 "components": [{"key": "zone_coverage", "weight": 0.24,
                                 "value": 0.68, "contribution": 16.32,
                                 "raw": "68/100 weighted coverage…"}, "…"],
                 "legality_penalty": 0, "fielding_execution": {"clean_stop": 3, "…": 0},
                 "notes": ["…"], "explainability": ["…"]},
  "over": {"runs": 9, "wickets": 1, "dots": 1, "fours": 1, "sixes": 1,
           "score": "157/5", "chase_state": "33 needed from 12 balls",
           "required_rate_after": 16.5, "mean_placement_quality": 0.63,
           "exposed_balls": 2, "catches": 1, "deliveries": ["…6…"]},
  "expected_runs_prevented_total": 3.2,
  "ai_benchmark": {"captain_score": 78, "runs_conceded": 7, "…": "…"},
  "leaderboard": {"rows": ["…"], "count": 1, "rank": 1, "entry_id": "a1b2c3d4e5"}
}
```

(Values above are illustrative shapes; the actual numbers depend on field and
seed. Use `/over/simulate` to get real ones.)

**`POST /over/chat`**

```json
{
  "scenario_id": "t20-death-over",
  "fielders": [{"id": "f1", "x": 97, "y": 121}, "…"],
  "striker_hand": "right",
  "seed": 2026,
  "message": "What if I move f5 to Deep Square Leg?",
  "conversation_history": [{"role": "user", "content": "…"}]
}
```

```json
{
  "reply": "Simulated moving A. Singh (f5) to Deep Square Leg: Captain Score changes from 71 to 78 (+7 pts), runs conceded 9 -> 7, xRP 3.2 -> 4.6. Legal field.",
  "tools_used": ["simulate_what_if_move"],
  "suggested_moves": [{"fielder_id": "f5", "fielder_name": "A. Singh",
                       "target_zone": "Deep Square Leg", "x": 168.0, "y": 214.0,
                       "reason": "…"}],
  "is_llm_generated": false
}
```

---

## 24. Backend architecture

### 24.1 Layering

```
HTTP layer        main.py — routes, status codes, CORS, error shapes, static mount
Contract layer    schemas/over.py, schemas/field.py — validation and limits
Domain layer      engines/* — pure functions, no FastAPI imports except none
AI layer          ai/* — prompts, Gemini calls, fallbacks; imports domain only
Cross-cutting     ratelimit.py, telemetry.py
```

The engines have **no web dependencies**, which is why the backend tests can call them
directly without a client and why the same functions serve REST, SSE, webhooks
and the chat tools.

### 24.2 Module responsibilities

| Module | Owns | Does not do |
|---|---|---|
| `geometry` | constants, distance, angle, mirroring, position names | any scoring |
| `trajectory_engine` | ball path | fielders, runs |
| `fielder_engine` | reach, probability, execution | runs totals, scoring |
| `simulation_engine` | per-ball orchestration, placement quality, aggregates | legality, captain score |
| `evaluation_engine` | coverage and captain score | physics, rules |
| `cricket_rules` | legality | tactics |
| `over_scenario` | data | logic |
| `live_feed` | feed adapter/normaliser | scoring |
| `leaderboard_engine` | persistence and ranking | scoring formula |
| `ai/*` | language | numbers |

That separation is the architectural headline: **rules, physics, scoring and
language are four different things and never share a function.**

### 24.3 Concurrency and state

- Simulation endpoints are synchronous `def` handlers → FastAPI runs them in a
  threadpool, so multiple simulations can proceed without blocking the loop.
- `/over/analyse` is `async` but pushes the CPU work to `run_in_threadpool`
  before awaiting Gemini.
- `telemetry` uses an `RLock`; `rate_limit` uses a `threading.Lock`;
  `leaderboard_engine` uses an `RLock`, writes to a temp file, and `os.replace`s
  it (atomic on POSIX). `_ensure_dir()` is called before every write so a fresh
  clone without `backend/data/` still works.
- No database, no cache, no queue, no background worker.

### 24.4 Error contract

| Situation | Status | Body |
|---|---|---|
| Unknown scenario | 404 | `{"detail": "Over scenario not found: x"}` |
| Unknown fielder id | 422 | `{"detail": "Unknown fielder id(s): f12"}` |
| Duplicate ids / bad numbers | 422 | `{"detail": [{loc, msg, type}]}` |
| Illegal field | 400 | `{"detail": {"message": "Illegal field — …", "validation": {…}}}` |
| AI quota exceeded | 429 | `{"detail": "Too many AI requests…"}` + `Retry-After` |
| Reset disabled | 403 | `{"detail": "…disabled (ADMIN_TOKEN not set)."}` |
| Bad admin token | 401 | `{"detail": "Invalid admin token."}` |

---

## 25. Frontend architecture and frontend-backend communication

### 25.1 Component tree (over mode)

```
App.tsx
├─ header: theme toggle, mode switch, (lab) live score, reset
└─ T20OverMode.tsx
   ├─ stage stepper 01 Set the field · 02 Six deliveries · 03 Analyse the over
   ├─ controls: scenario select, Simulated/Live toggle, Webhook, Health, seed
   ├─ left  (3/12)  MatchContextPanel  (match, striker+hand, bowler, conditions)
   ├─ center(6/12)  CricketGround + countdown/reference score
   │                 QuickFielderRoster (setup) | ball counter (playing)
   │                 summary: OverScoreCard + YouVsAICard
   ├─ right (3/12)  setup:   FieldLegalityPanel, OverCaptainChat, LeaderboardPanel
   │                 playing: DeliveryPanel | live feed list
   │                 summary: InsightsCard, SummaryActions, Chat, Leaderboard
   ├─ full-width (summary): ShareCard
   └─ overlays: InsightDrawer, WebhookIngestModal, SystemHealthModal
```

The layout is a 12-column grid at `lg`, 6 at `md`, single column on mobile, with
explicit `order-*` classes so the ground appears first on small screens.

### 25.2 State machine

```ts
type Stage = 'setup' | 'playing' | 'summary';
```

| Stage | What is interactive | How you leave |
|---|---|---|
| `setup` | Drag, Auto-set, overlay, chat, lock | Lock button, or 40 s auto-lock if legal |
| `playing` | Playback controls, live feed list | After ball 6, or "Finish" |
| `summary` | Insights, chat, share, replay, new field | Replay or New field |

Key state: `fielders`, `lockedField` (the frozen snapshot sent to the server),
`strikerHand`, `seed`, `simulation`, `analysis`, `benchmark`, `leaderboard`,
`ballIndex`, `progress`, `feedMode`, `scenarioId`.

**Why `lockedField` exists:** after locking, the user can no longer drag, but the
field that was *scored* must be the one that was *locked*, not whatever local
state looks like later. `payloadFielders()` prefers `lockedField` and falls back
to the live fielders.

### 25.3 Animation loop

```ts
screenMs = clamp(trajectory.duration * 550, 1600, 3000)
setInterval(33ms) → progress 0…1 → sampleTrajectory(points, t)
```

A `setInterval` clock (not `requestAnimationFrame`) drives playback so it keeps
running when the tab is backgrounded and rAF is throttled. `playbackKey` forces a
replay; `advanceBall` waits 800 ms after each ball and stops at ball 6.

Derived overlays per frame: `ballSample` (position + height), `ballTrail`
(polyline up to now), `fielderMoves` (the primary interceptor's animated run via
`fielderPositionAt`), `interceptMarker` (appears after 45 % of the closest time).

### 25.4 Services and transport

| Concern | Implementation |
|---|---|
| Base URL | `import.meta.env.VITE_API_BASE`, empty means same origin |
| Dev routing | Vite proxy in `vite.config.ts` for `/over`, `/leaderboard`, `/metrics`, `/health`, `/analyse`, `/chat`, `/scenarios`, `/api` |
| Prod routing | FastAPI mounts `frontend/dist/assets` and serves `index.html` for unknown paths |
| Errors | `post()` throws the JSON `detail`; the UI shows a targeted message for "Illegal field" vs a generic failure |
| Streaming | `fetch` + `ReadableStream` + manual SSE frame parser |
| Abort | `AbortController` stored in a ref, aborted on unmount and before a new stream |

### 25.5 Client-side mirrors (and their risk)

Three pieces of logic exist twice:

| Logic | Python | TypeScript |
|---|---|---|
| Coverage scoring | `evaluation_engine.evaluate_field` | `utils/evaluationEngine.ts` |
| Legality | `cricket_rules.validate_field` | `utils/fieldRules.ts` |
| Position naming | `geometry.position_name` | `utils/evaluationEngine.getPositionName` |

This is a deliberate latency trade-off: instant feedback while dragging, with
the server as the authority. The risk is drift — a formula change in one place
silently disagreeing with the other. There is currently **no shared fixture or
contract test** asserting the two produce identical numbers for the same field;
that is a real maintenance hazard, listed in §30/§31.

---

## 26. Determinism and seeding

One `random.Random(seed)` per over drives:

- aim jitter (`uniform(-6.5, 6.5)`, negated for LHB),
- shot speed (`uniform(0.90, 1.07)`) and loft (`uniform(-0.07, 0.07)`),
- wicket rolls,
- catch rolls,
- misfield rolls.

Consequences:

- Same field + same seed + same scenario + same hand → byte-identical over,
  debrief inputs and score.
- Different seed → different over, same field.
- The AI benchmark uses the **same** seed, so comparisons isolate placement.
- Because both hands share the seed stream, a left-handed over is the mirror
  image of the right-handed one.

The UI defaults to `seed = 2026` and lets you type any integer. `test_different_seeds_change_the_over`
and `test_seeded_simulation_is_deterministic` pin the behaviour, and
`test_benchmark_is_deterministic_and_handedness_aware` covers the benchmark.

Practical demo tip: to show "same field, different luck", keep the seed and
change the field; to show "same field, new over", change only the seed.

---

## 27. End-to-end demonstration workflow

A ten-minute script that exercises every feature.

### Step 0 — start the services (two terminals)

```bash
# backend
cd backend
PYTHONPATH=. python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# frontend
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` and confirm the footer / Health modal shows the
provider you expect. `start.sh` binds `0.0.0.0` and kills ports 8000/5173 — avoid
it on a shared machine.

### Step 1 — set the scene (setup stage)

- Read the **Match State** card: 148/4, chasing 190, 42 off 18, RRR 14.00.
- Point at the **On Strike** card: Maxwell, RHB, "68% of scoring shots leg side".
- Note the pitch: flat, fast outfield, light dew; and the previous over: 14 runs.

**What to say:** "The batter's tendency and the shot-zone percentages are the
whole input to the model. Nothing here is a real match."

### Step 2 — move fielders

- Drag `f5` (A. Singh) from Fine Leg toward Deep Square Leg.
- Watch the **Live field coverage** number change instantly, and the legality
  counts update if you cross a limit.
- Deliberately put six fielders outside the circle: the panel turns red, names the
  violation and disables **Lock**.

**What to say:** "Validation is client-side for feedback and server-side for
authority. An illegal field cannot be scored."

### Step 3 — optimal overlay and Auto-set

- Click **Reference field overlay** → dashed ghosts appear, numbered 1–9.
- Click **Auto-set** → your field snaps to the ghosts.
- Notice the reference score under the ground does **not** change: it is the AI
  field's score, not yours. What changes is your live coverage number, which
  should jump toward it.

**What to say:** "The optimal field is a curated constant, not a solver. It is
scored by the same engine on the same seed, so the comparison is fair — and you
can copy it."

### Step 4 — the placement clock

- Press **Reset**, then leave it. At 0:00 the field auto-locks (if legal).
- Or press **Lock field** early.

### Step 5 — bowl the over

- Press **Start over**. Six deliveries play with trajectory, trail, fielder run
  and interception marker.
- Pause, step ball by ball, replay.
- Open **Health** to show `simulations_total` incrementing.

### Step 6 — read the result (summary stage)

- **Over Analysis**: runs, wickets, xRP, chase state, RRR after, captain score,
  points.
- **Your field vs reference**: two scores on the same event set plus the delta.
- **Insights** → Scoring model (six weighted components), Fielding execution
  (separate), Coverage diagnostics, Over insights.
- Point out that misfields do not move the captain score.

### Step 7 — ask the captain

- "What if I move f5 to Deep Square Leg?" → tool chip
  `simulate_what_if_move`, exact before/after deltas.
- "Is my field legal?" → `check_field_legality`.
- "Compare my field with the AI" → `compare_against_ai_field` with the biggest
  positional difference.
- Click **Apply … → Deep Square Leg**, then re-run the over on the same seed.

**What to say:** "If Gemini is configured, it chooses which tool to call; if not,
keyword routing picks the same tools. Either way the numbers come from Python."

### Step 8 — Replay Challenge and webhook

- Back in setup, switch to **Replay Challenge**, lock your field within the
  placement window, and start: the scripted replay arrives ball by ball over
  SSE, ending in a summary with the recorded runs and wickets.
- Or click **Webhook**, edit the sample JSON (change a zone or a run value), press
  **Ingest & Score Locked Field**. The over plays immediately.

**What to say:** "The adapter normalises supplied ball data and applies the
highest revision for each ball. Recorded runs and wickets stay fixed; the model
estimates how well the chosen field covered the replay."

### Step 9 — share

On the summary stage the full-width **ShareCard** renders a 1200×630 canvas with
the field, scores and seed; Download / Copy / Share are available.

---

## 28. Test suite

66 tests across 8 files, run with:

```bash
cd backend
GEMINI_API_KEY="" python3 -m pytest tests -q     # 66 passed
```

Clearing the key keeps every test on the deterministic path (no network, no
quota).

| File | Tests | Covers |
|---|---|---|
| `test_cricket_rules.py` | 10 | Default and AI fields legal; 6 outside illegal; powerplay limit is 2; 6 leg side illegal; 3 behind square illegal; wrong count; beyond boundary; handedness changes leg count; mirrored field stays legal for LHB |
| `test_fielder_engine.py` | 10 | Close fielder high probability; far fielder excluded; reaction time limits reach; speed and dive extend the envelope; sigmoid monotonic; misfield reachable with poor skill; clean stop with good skill; failed roll passes; exactly one primary interceptor |
| `test_handedness.py` | 6 | Mirror formula; RHB zones unmirrored; LHB zones mirrored; switching hand does not move fielders; shot directions mirror; position labels follow hand |
| `test_hardening.py` | 7 | Reset disabled without token; reset requires matching token; duplicate ids; unknown ids; too many fielders / bad numbers; webhook and chat limits; Gemini endpoints rate limited |
| `test_live_and_ai_tools.py` | 5 | Analyse returns suggested moves; scripted replay score + SSE stream; chat tool calling for what-if and legality; multi-scenario powerplay and spin choke; webhook ingest, metrics and grounding |
| `test_replay_challenge.py` | 5 | Keep only legal improving suggestions; reject illegal and non-improving moves; apply latest replay revision; preserve recorded event results |
| `test_simulation.py` | 12 | Six deliveries; runs respect time-to-field; trajectory points time-ordered; seeded determinism; different seeds differ; no double-counted xRP; boundary outcome matches trajectory; summary totals match deliveries; captain score in range; better field scores higher; illegal penalty; execution does not change captain score |
| `test_workflow.py` | 11 | Health reports scenarios; scenario payload; validate endpoint accepts/rejects; illegal field cannot be locked; full workflow to leaderboard; benchmark on the same scale; benchmark endpoint matches simulation; benchmark deterministic and handedness-aware; bad hand rejected; left-handed workflow; leaderboard ranking order |

**What is not tested:** the Gemini network paths (`# pragma: no cover` on the
exception branches), the React components, the SSE client parser, and the
TypeScript mirrors. `npm run build` runs `tsc -b` and is the frontend check.

---

## 29. Deployment

`render.yaml` describes the intended single-service deployment:

```yaml
services:
  - type: web
    name: fieldiq
    runtime: python
    plan: free
    healthCheckPath: /health
    buildCommand: "cd frontend && npm install && npm run build && cd ../backend && pip install -r requirements.txt"
    startCommand: "cd backend && PYTHONPATH=. uvicorn app.main:app --host 0.0.0.0 --port $PORT"
    envVars:
      - key: GEMINI_API_KEY   # sync: false → set in the dashboard
      - key: PYTHON_VERSION   # 3.11.8
      - key: NODE_VERSION     # 20.11.0
```

**How the single service works.** `main.py` computes
`frontend_dist = ../../frontend/dist`. If that directory exists at import time it
mounts `/assets` as static files and registers a catch-all `GET /{full_path:path}`
that returns a real file when one exists, else `index.html` (SPA fallback). So
one origin serves both the SPA and the API, CORS becomes irrelevant, and no
`VITE_API_BASE` is needed.

**Order matters:** the frontend must be built *before* the backend process starts,
or the mount is skipped and only the API is served. `build.sh` automates that.

**Environment variables**

| Name | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | unset | Enables Gemini; unset → rule-based everywhere |
| `CORS_ORIGINS` | `*` | Comma-separated allowlist |
| `RATE_LIMIT_PER_MIN` | `20` | Per-IP AI limit; `0` disables |
| `ADMIN_TOKEN` | unset | Enables `POST /leaderboard/reset` |
| `VITE_API_BASE` | `''` | Only needed if the API is on another origin |

**Operational reality.** Free plan, no persistent disk guarantee on some hosts (so
`backend/data/leaderboard.json` may reset), single worker (so telemetry and rate
limits are per-process), cold starts on idle. For a demo that is fine; for
production it is not (see §31).

---

## 30. Limitations

Stated plainly, because this is the section interviewers probe.

### Data and realism

1. **All cricket data is hand-written.** Match state, player profiles, shot
   probabilities, fielder athleticism and delivery plans are constants. No
   historical calibration, no real player tracking.
2. **Replay is scripted.** No Sportradar/Opta integration exists; only
   the adapter interface is ready for one.
3. **Replay decisions are counterfactual estimates.** Recorded runs and wickets
   are preserved, but trajectory and fielder reach are modeled rather than
   recovered from real tracking data.
4. **The "optimal" field is a constant**, not an optimiser, and the spin scenario
   reuses the death-over fields unchanged.
5. **2D physics.** No spin, wind, dew effect on the ball, no true projectile
   motion; height is a half-sine; a boundary is binary 4-or-6.
6. **Batter behaviour is fixed per delivery.** `aggression` and the run weights
   in `SHOT_PROFILES` are not used by the engine, so the batter never adapts to
   the field or the score.
7. **Fielding is one-on-one.** Exactly one primary interceptor; no relays, no
   backing up, no overthrows, no run-out model.
8. **Keeper and bowler are fixed points**, not selectable or movable.

### Product and UX

9. **No keyboard placement.** Fielders are drag-only; there is no arrow-key or
   list-based positioning, which is an accessibility gap.
10. **No persistence of a user's session.** Refresh loses your field; there are no
    accounts, saved overs or history.
11. **The 40-second clock is cosmetic** — client-side and bypassable.
12. **`/over/scenario` evaluates both fields with `striker_hand='right'`**, so the
    pre-computed `default_field_evaluation` and `ai_field_evaluation` in that
    payload are right-handed even if you then switch to LHB. The simulation
    itself is correct; only those two preview numbers are not hand-aware.

### Engineering

13. **Duplicated logic between Python and TypeScript** (coverage, legality,
    naming) with no contract test — a drift risk.
14. **In-memory rate limiting and telemetry**: per-process, lost on restart,
    spoofable via `X-Forwarded-For`.
15. **File-backed leaderboard**: no transactions across processes, no schema, no
    pagination, no per-user identity. `summary()` recomputes from disk each call.
16. **No authentication** on scoring or leaderboard writes.
17. **SSE is not incremental server-side** — the over is fully simulated, then
    paced out with sleeps.
18. **`/over/analyse` always re-simulates without the live override**, so after a
    live or webhook over the debrief describes the *default* delivery plans, not
    the ingested ones. The scoring you see on screen is correct; the debrief can
    therefore disagree with it in that specific path.
19. **No frontend tests**, no e2e tests, no visual regression tests.
20. **LLM paths are untested** against the network, and grounding checks only the
    headline score and fielder ids.
21. **Version strings are inconsistent** (`1.0.0` in FastAPI, `2.0.0` in
    `/health`) and neither comes from package metadata.
22. **No structured logging, tracing or error reporting.**

---

## 31. Possible improvements

Grouped by effort, with the smallest honest path first.

### Make the simulation more credible

1. **Calibrate the shot-zone model** against a public ball-by-ball dataset
   (Cricsheet) — per-phase, per-hand zone frequencies instead of authored
   percentages.
2. **Use the run distributions already in `SHOT_PROFILES`**, or remove them, so
   the data and the engine agree.
3. **Let the batter react**: choose shot type per ball from a small policy that
   depends on field depth, required rate and wickets lost.
4. **Multi-fielder fielding**: relays, backing up, overthrows, run-outs; credit
   the second-nearest fielder for cutting off angles.
5. **3D trajectory with bounce and spin**, or a pre-computed lookup table of
   realistic trajectories to keep it fast.

### Make "optimal" actually optimal

6. **Constrained local search**: start from `AI_FIELD`, propose single-fielder
   moves on a grid, score each candidate with `evaluate_field` +
   `simulate_over` across a fixed seed set, keep the best legal field. The engine
   is already a pure function, so this is ~50 lines and no architectural change.
7. **Cache the result** per (scenario, hand, seed-set) so the request path stays
   fast, and keep `Auto-set` as "apply the cached solution".
8. **Show why**: return the top three candidate fields with their scores and the
   moved fielder ids, so the user sees the search, not just the answer.

### Make live real

9. **Implement a provider adapter** (Sportradar/Opta) behind the existing
   `LiveFeedAdapter` interface; keep the replay as the offline fixture.
10. **Make the stream truly incremental**: yield each ball as it is simulated,
    with a per-ball seed derived from `(seed, index)` so the summary matches the
    stream exactly.
11. **Persist ingested overs**, so a reconnecting client can resume mid-over.

### Platform and operations

12. **Authentication** (e.g. Sign in with Freebuff or any OIDC) and per-user
    saved overs; scope leaderboard writes to `user.sub`.
13. **Move the leaderboard to SQLite/Postgres** with a real schema, migrations and
    an index on `(points DESC, runs_conceded ASC)`.
14. **Redis (or a shared store) for rate limiting and telemetry**, plus a
    `X-Forwarded-For` trust policy for the actual proxy in front.
15. **Structured logging + OpenTelemetry**, with p50/p95 LLM latency and
    grounding-failure alerts.
16. **CSP and security headers**, request-size middleware, and a CI check for
    leaked keys.

### Correctness and quality

17. **Single source of truth for the rules and coverage formula** — one JSON
    fixture consumed by both the Python and TypeScript implementations, with a
    test that asserts equality.
18. **Frontend tests** (Vitest + Testing Library) for the stage machine, the SSE
    parser and the placement clock; one Playwright happy path.
19. **Fix the live-analysis mismatch** by passing `delivery_plans_override` into
    `/over/analyse`, or by returning the plans used so analysis can replay them.
20. **Keyboard and screen-reader support** for fielders (arrow keys with a step
    size, announced position names, a focusable list).
21. **Make the preview numbers hand-aware** in `/over/scenario`.
22. **Unify version strings** and read them from one constant.

---

## 32. Interview questions and answers

**Q1. Walk me through what happens when a user presses "Start over".**
The client posts the locked field, hand, seed and scenario to
`POST /over/simulate`. The backend validates legality, then runs
`simulate_over`: for each of six delivery plans it builds a shot (angle from the
zone plus seeded jitter, speed and loft from the shot profile), integrates a
trajectory at 60 Hz, asks every fielder whether they can reach the path, picks one
primary interceptor, computes a luck-free placement score, resolves fielding
execution with the same RNG, and derives runs and wickets. It then computes
coverage and the weighted captain score, runs the AI field through the same
pipeline on the same seed, optionally writes the leaderboard, and returns the
whole payload. The client animates the delivered trajectories.

**Q2. How do you make the comparison with the AI field fair?**
`_run_benchmark` uses the same scenario, the same striker hand, the same seed
(so the same random stream), the same delivery plans including any live override,
and the same scoring functions. Neither side is scored from the other's output.
The delta therefore measures placement, not luck.

**Q3. Why is there a seed at all?**
Because a stochastic simulation that cannot be replayed cannot be explained,
compared or debugged. One seed drives the whole over, so the same field always
produces the same over; the AI comparison reuses it; the debrief re-simulates from
it instead of trusting client numbers; and a user can replay the exact over they
just saw.

**Q4. Why separate placement quality from fielding execution?**
Because they answer different questions. Placement is the captain's decision;
execution is the fielder's skill and luck. If a dropped catch reduced the captain
score, a good field could be punished by one bad roll. So execution is reported
separately (`over.execution`, `execution_runs_saved`) and excluded from
`captain_score`. There is a test asserting exactly that.

**Q5. How do you stop the LLM from hallucinating?**
Four layers: (1) the prompt forbids inventing or recalculating numbers and
requires citing the supplied distances and probabilities; (2) the response is
constrained by a Pydantic JSON schema with `response_mime_type='application/json'`;
(3) the output is sanitised — unknown fielder ids dropped, coordinates clamped,
strings truncated, lists capped; (4) a grounding check rejects the debrief if any
`N/100` in the headline differs from the engine's captain score; and (5) each
suggested move must be legal and improve the same-seed simulation. A failed
debrief grounding check selects the deterministic debrief. If Gemini's moves fail
verification, only the move list is replaced with verified deterministic moves
(or left empty).

**Q6. What exactly can Gemini change?**
Only prose and the selection of suggested moves that pass the deterministic
legality and same-seed improvement checks. It
cannot change runs, wickets, probabilities, the captain score, the legality
verdict or the leaderboard points, because those are computed before it is called
and never read back from it.

**Q7. Explain the interception probability model.**
For each fielder, find the closest approach to the ball path over the whole
trajectory (including ball height, and ignoring the first 20 px after release).
`available_time = closest_time − reaction_time`;
`reachable = speed × available_time + dive_reach`;
`margin = reachable − required_distance`. The base probability is
`sigmoid(0.14 × margin)`, then multiplied by skill, ball-speed, running-direction
and outfield factors and a dive penalty, clamped to 1–98 %. Fielders more than
95 px from the path are ignored entirely.

**Q8. Why sigmoid rather than a linear or hard threshold?**
Because reach is uncertain: a fielder who is 2 px short sometimes gets there and
one who is 2 px over sometimes does not. A logistic gives a smooth, monotonic,
bounded curve with a natural 50 % point at zero margin, and one tunable
sensitivity constant (`K_SENSITIVITY = 0.14`). It also makes "needs a dive" a
continuous penalty rather than a cliff.

**Q9. How are runs decided?**
Boundary crossing gives 4 or 6 (six only if it crossed in the air with enough
loft). Otherwise the raw value comes from how far the ball travelled. Then
time-to-field caps it: `runs_by_time = 0 if t < 1.6 s else 1 + floor((t−1.6)/2)`.
A clean or diving stop concedes `min(raw, runs_by_time)`, a misfield one extra,
and a beaten fielder concedes the raw value. A wicket always gives zero.

**Q10. Why only one interceptor?**
Otherwise the same saved runs would be credited to several fielders and xRP would
inflate. `best_attempt` picks the highest probability, tie-broken by closeness,
and xRP is computed from that one attempt. The test
`test_expected_runs_prevented_is_not_double_counted` protects this invariant.

**Q11. How does the captain score work, and why those weights?**
Six normalised components — zone coverage 0.24, boundary protection 0.16, leg-side
alignment 0.14, interception opportunity 0.20, expected runs prevented 0.12,
prediction accuracy 0.14 — summed and scaled to 100, minus a legality penalty of
`min(25, 8 × violations + 7)`. The weights are documented prototype assumptions,
not fitted parameters; they encode a view that shape (coverage + boundary) and
process (opportunity + anticipation) matter more than a single outcome.

**Q12. What is prediction accuracy?**
For each ball, look up the coverage that the zone it was actually hit into had
*before* the ball was bowled, and average those. It rewards a field that was
already near the zones the batter used — anticipation rather than reaction.

**Q13. How does the AI chat avoid making up an answer?**
It has exactly three tools, all deterministic: simulate a one-fielder move, check
legality, and compare with the AI field. The system prompt instructs the model to
call a tool before answering, and the loop feeds real Python results back as
function responses. If the model returns no function calls and no text, or throws,
the rule-based router answers using the same tools.

**Q14. Why does the chat have a three-round cap?**
To bound latency and cost, and to prevent a model from looping on tool calls.
Three rounds is enough for "check legality → simulate a move → summarise".

**Q15. What is the difference between the Field Lab What-If and the chat
What-If?**
The Field Lab version is client-side coverage arithmetic on the current field —
instant, but no trajectories or runs. The chat tool re-runs the full six-ball
simulation before and after the move on the same seed, so it reports score, runs
and xRP deltas. Two simulations per question is why it sits behind the rate
limiter.

**Q16. How is handedness handled, and why that way?**
Only the interpretation is mirrored: shot zones are reflected in x, leg-side tests
flip, position labels flip, and the shot jitter is negated. Fielder coordinates are
never mirrored, because the captain placed them physically. This means switching
RHB→LHB changes the batter's hit map and the rules verdicts without teleporting
your field, which is both realistic and testable
(`test_switch_hitter_does_not_move_fielders`).

**Q17. Where can the client and server disagree?**
Coverage score, legality and position names are computed in both places. The
server is authoritative for scoring; the client is a fast mirror. Today there is
no fixture asserting equality, so a formula change in one language is the main
drift risk. The fix is one shared JSON fixture plus a test on both sides.

**Q18. How would you scale this to many users?**
Move the leaderboard to a real database with per-user rows; move rate limiting and
telemetry to Redis; run multiple workers behind a proxy with a correct
`X-Forwarded-For` policy; cache the AI-field benchmark per (scenario, hand,
seed-set); keep the simulation itself stateless and CPU-bound so it scales
horizontally; and add auth so quota and leaderboard writes are attributable.

**Q19. How would you make the "optimal" field genuinely optimal?**
Constrained local search: start from the curated field, generate single-fielder
neighbour moves on a grid, score each candidate with `evaluate_field` and
`simulate_over` over a fixed set of seeds, reject illegal candidates, and keep the
best. The engines are pure functions, so this is a loop, not a rewrite; then cache
the result per scenario and seed-set.

**Q20. What would you fix first if this went to production tomorrow?**
Authentication and a real database for the leaderboard, because the current write
path is unauthenticated and file-backed. Then the live-analysis mismatch (debrief
re-simulating without the live plans) because it is a correctness bug users can
see, then shared fixtures for the duplicated Python/TypeScript logic.

**Q21. What is the most interesting engineering decision here?**
Putting the LLM strictly downstream of a deterministic engine. It turns an
unreliable component into a presentation layer: the product still works with no
key, an outage degrades to templates, and every number in the UI is reproducible
from a seed. It also makes the AI genuinely useful — it can explain *why* a
fielder 40 px off the line with 1.2 s available had a 34 % chance, because those
numbers were handed to it.

**Q22. How do you keep the demo honest?**
Every surface says what it is: the over-mode labels the data paths "Simulated
Over" and "Replay Challenge", and the banner states that the match context and
players are scripted; the Field Lab banner and footer state that bowler speeds,
shot distributions and match contexts are simulated; the AI
prompt forbids claiming real player data; `/health` reports `ai_mode`; responses carry
`is_llm_generated`; the "optimal" field is documented as a curated constant; and
the replay feed's own ball notes identify the events as scripted.

---

## 33. Glossary

| Term | Meaning in FieldIQ |
|---|---|
| **Zone / shot zone** | A named point on the ground with a probability of being hit |
| **Coverage** | Gaussian score of how well the nearest fielder protects a zone |
| **xRP** | Expected runs prevented = interception probability × runs that would otherwise be scored |
| **Captain score** | 0–100 weighted score of decision quality, excluding fielding execution |
| **Captain points** | Leaderboard points from score, xRP, prediction accuracy and legality |
| **Placement quality** | Per-ball, luck-free score of field shape against that ball's path and zone |
| **Primary interceptor** | The single fielder allowed to claim a ball |
| **Benchmark / reference field** | The curated reference field, scored on the same event set |
| **Auto-set** | Button that copies the reference field onto your nine fielders |
| **Overlay** | Dashed ghost markers showing the reference field |
| **Lock** | Freeze the field and snapshot it for scoring |
| **Seed** | Integer driving all randomness in one over |
| **Debrief** | Post-over explanation (Gemini or rule-based) |
| **Grounding** | Automated check that LLM output respects engine numbers |
| **Adapter** | `LiveFeedAdapter`, which turns external/replay events into delivery plans |

---

*FieldIQ is a demonstration prototype. All match data, player profiles, shot
distributions and fielding attributes are simulated. Gemini is used only to
describe numbers produced by the deterministic Python engines, and every AI
endpoint has a rule-based fallback.*
