# User Flow and Gemini, Step by Step

This guide follows the T20 Over experience from choosing a situation to trying a suggested change.

## 1. Choose a match scenario and batter hand

The user chooses one of the available sample situations, such as a powerplay, middle-overs spin, or death over, and selects the striker's handedness. The browser asks the backend for that scenario. The backend returns its sample match context, nine shot zones and their configured probabilities, delivery plan, fielder profiles, starting field, and reference field.

These are authored demonstration inputs. They are not fetched from a live match. The scenario selector chooses a preconfigured situation; it does not ask Gemini to invent or select a field.

## 2. Place and check the field

The user drags nine fielders. The browser shows a quick legality check so the interface responds immediately. When the field is submitted, the backend checks it again against the configured cricket restrictions. The backend is the final authority; an illegal field is rejected by scoring endpoints.

## 3. Start the over

The browser sends the scenario ID, fielder IDs and coordinates, striker hand, and a random seed to the FastAPI backend. The seed makes a run reproducible: the user's field and reference field can face the same generated six-ball sequence.

The Python engines then:

1. choose each delivery from the scenario's configured delivery plan;
2. generate a shot using the configured shot-zone tendencies and simulation rules;
3. calculate a simplified ball path, including travel and bounce;
4. estimate whether nearby fielders can reach the path based on distance, time, speed, reaction, and reach;
5. calculate runs, wickets, and fielding execution; and
6. calculate a captain score from weighted placement measures.

### Replay Challenge and feed corrections

Replay Challenge is a scripted six-ball sample, not a connection to a live match. The user gets the existing 40-second placement window, locks a legal field, and starts the replay. Each ball is then revealed through the same streaming interface. Recorded runs and wickets remain fixed in the scoreboard; FieldIQ's trajectory and fielder reach are estimates used to score the placement decision. The replay debrief is generated from the same replay events.

The webhook replay accepts `index` and `revision` on ball events. If a source corrects a ball, send the corrected event again with a higher revision. FieldIQ keeps the latest revision per ball index, then re-scores and re-generates the debrief from that corrected event set. This prototype handles corrections on replay/ingest; it does not yet push a mid-over correction into an already-running stream.

This is a simplified deterministic simulation with seeded variation, not ball-tracking data or a learned cricket model. The captain score is kept separate from fielding luck such as a misfield.

## 4. Compare against the reference field

The backend runs the scenario's stored reference field through the same simulation and seed, then returns its score alongside the user's result. The reference field is a hand-authored benchmark. It is not produced by Gemini, optimization search, or a hill-climbing algorithm.

## 5. Request a debrief

After the over, the backend prepares facts for the debrief: match context, shot zones, delivery-by-delivery outcomes, legality, distances and interception estimates, and the calculated score and score components. If `GEMINI_API_KEY` is configured, it calls **Gemini 2.5 Flash** through Google's `google-genai` Python client. The request asks for a structured JSON response with a headline, what worked, exposed zones, key deliveries, bowler/field fit, next-over advice, and suggested moves.

Gemini is a language model. It uses the supplied context and prompt to produce an explanation; it does not query a proprietary FieldIQ training dataset and does not recalculate the simulation. There is no project-specific model training shown in this code. The numerical shot-zone probabilities and delivery plans are configured scenario data, not knowledge Gemini fetched from a database.

## 6. How suggested fielder moves are formed

There are two sources, depending on the result:

- **Gemini path:** Gemini proposes a fielder ID, target zone, coordinates, and a short reason in the structured response. The backend drops suggestions whose fielder ID is not in the scenario roster, clamps coordinates to the ground, limits the number of suggestions, and uses deterministic suggestions if Gemini returns no usable moves.
- **Fallback path:** Python ranks deliveries by exposed placement gap, finds the target shot zone, chooses the closest available fielder from the reference field, and proposes moving that fielder toward the zone. This is a straightforward heuristic, not hill climbing: it does not repeatedly test candidate fields to maximize the captain score.

The backend now checks each proposed move against the deterministic engines before showing it. It starts from the user's field, applies a move, checks the whole field against the scenario's rules, and re-simulates on the same seed. It keeps a move only if the captain score increases; accepted moves are evaluated in sequence, so each displayed score change is measured from the previously accepted field. The response includes the before/after score and delta. Unknown IDs, illegal moves, repeated fielder moves, and moves that do not improve the score are dropped. If Gemini has no acceptable move, the deterministic heuristic is checked the same way. The move is still advice rather than a guarantee of real-match performance, because the simulation itself is a prototype model.

## 7. Try or ignore the suggestion

The user can apply the suggested moves, which returns the interface to field setup and allows the changed field to be played again. They can also ignore the suggestions. Applying them is not an automatic server-side change to the benchmark field.

## Guardrails and operational behavior in the current code

- The Gemini API key stays in the backend environment; it is not sent to the browser.
- Gemini calls have a timeout and AI-backed routes have a configurable per-IP rate limit.
- The prompt says to use the supplied facts and not invent or recalculate numbers.
- Structured JSON output narrows the response to expected fields.
- Unknown fielder IDs are removed and suggested coordinates are clamped to the ground.
- Each suggested move must preserve field legality and improve the captain score when re-simulated on the same seed; the verified score delta is returned to the UI.
- A score/ID grounding check can reject an AI debrief; the service then uses the rule-based fallback.
- Without a key, or if a Gemini request fails, deterministic Python explanations and suggestions keep the feature available.
- These checks reduce risk but do not guarantee that every generated sentence or tactical move is correct. The UI should identify whether text came from Gemini or fallback, and users should be able to inspect the underlying numbers.

## Interview answer in one minute

“Gemini does not select the filters or calculate the cricket score. The user selects a preconfigured match scenario, and a deterministic Python engine simulates the over and scores the field. Gemini 2.5 Flash receives those results and writes a structured explanation plus possible fielder moves. We constrain its output, reject unknown fielder IDs, clamp coordinates, and run each move through the rules and simulation engines on the same seed. We only display legal moves that improve the captain score, and we show the verified score delta. The reference AI field itself is fixed scenario data, not a Gemini-generated or hill-climbing solution. The user can apply a suggestion and test it again.”
