# FieldIQ: Testing and System Design

This guide explains, in simple words, how FieldIQ works and what has been checked so far.

## What the project does

FieldIQ is a cricket field-setting game. A user sees a sample match situation, places nine fielders, locks the field, and then watches six deliveries. FieldIQ checks whether the field is legal, estimates how well it covered the shots, and gives the user a score and explanation.

The match situations and player details are sample data. The project is not connected to a live cricket data service.

## How the system works

The user interface runs in the browser. It sends the selected scenario, fielder positions, batter hand, and a seed number to the Python service. The service checks the field and runs the cricket simulation. It sends the result back to the browser, which shows the ball-by-ball play and summary.

The main steps are:

1. The user chooses a sample match situation and batter hand.
2. The user moves the fielders and locks a legal field.
3. The Python rules engine checks the field again.
4. The simulation uses the scenario's shot zones and delivery plan to make six ball paths.
5. The fielding model estimates whether a fielder could reach each path.
6. The scoring model grades the field placement and returns the result to the screen.

The seed makes the same setup repeatable. It lets FieldIQ compare the user's field and the reference field on the same event sequence.

## Main parts, in plain words

- **Browser app:** Shows the cricket ground, lets users place fielders, and plays the deliveries.
- **Python service:** Receives requests, checks fields, runs simulations, and returns scores.
- **Rules and simulation:** Apply fielding restrictions, create simplified ball paths, estimate fielder reach, and calculate captain scores.
- **Reference field:** A preset field for each scenario. It is a comparison point, not a field found by Gemini or an optimization search.
- **Gemini:** If a server key is configured, Gemini 2.5 Flash writes a debrief and proposes possible fielder moves. It does not calculate the score or choose the user's scenario. The backend checks proposed moves with the rules and simulation before showing legal moves that improve the score.
- **Fallback explanation:** If Gemini is unavailable, ordinary Python rules produce the explanation and suggestions.

## Replay Challenge

Replay Challenge uses a fixed sample of six recorded ball events. The user locks a field before starting the replay. The recorded runs and wickets stay fixed; FieldIQ uses its model to estimate how well the field covered each shot.

A replay or webhook event can include a ball `index` and a `revision`. If the same ball arrives more than once, FieldIQ keeps the highest revision. The corrected events are used for the score and the debrief. The current prototype accepts corrections when the replay or webhook payload is processed; it does not update a replay that is already streaming.

## Tests and checks performed

The latest backend test run completed with **66 tests passed**. Tests cover:

- cricket field rules and left/right-handed field setup;
- fielder reach, reactions, and fielding outcomes;
- repeatable simulations and captain scoring;
- API workflows, field validation, leaderboard behavior, and input limits;
- AI suggestion checks, including legal improvements, illegal moves, and moves that do not improve the score; and
- replay results and event corrections.

The frontend production build also passed. This checks that TypeScript compiles and the app bundles successfully.

I also ran the app in a browser: selected Replay Challenge, locked the field, and watched all six balls. The result showed the sample replay's recorded **16 runs and 1 wicket**.

To repeat the checks:

```bash
cd backend
GEMINI_API_KEY="" python3 -m pytest tests -q

cd ../frontend
npm run build
```

## What these checks do not prove

The Gemini network call was not tested with a real API key. The app was not tested against a live cricket feed. Ball paths and fielder reach are estimates, and the sample replay does not represent a real match. A successful build and test run does not prove that the product is ready for a large live audience.
