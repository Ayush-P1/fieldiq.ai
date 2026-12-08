# FieldIQ in Plain Language

## What it does

FieldIQ is a cricket field-setting game. It gives the user a sample match situation, lets them place nine fielders on a ground, and then plays out six deliveries against that field. The user sees how well the field covered likely shots and gets a short explanation of the result.

The basic idea is: **choose a field, test it against the same over, then learn what could be changed.**

## How the system works

The screen is the control panel. It sends the selected match scenario and fielder positions to a Python web service. That service checks the field, simulates the deliveries, calculates the result and score, and sends the results back to the screen. The screen animates the balls and displays the summary.

The simulation and score are calculated by ordinary Python rules and formulas. They are not calculated by Gemini. The match situations, player profiles, shot tendencies, and delivery plans currently come from demonstration data stored in the project; the prototype does not connect to a live cricket data provider.

## What Gemini contributes

When a Gemini API key is configured, Gemini 2.5 Flash can write a natural-language debrief of the already-computed over and suggest a small number of fielder moves. It receives the simulated match context, shot zones, fielding results, and calculated score. It is asked to explain those results, not to run the simulation or decide the score.

If Gemini is unavailable, FieldIQ uses a deterministic Python explanation and move suggestion. Gemini is therefore an optional explanation layer; the core game still works without it.

## What the “AI field” means here

The field shown as the AI benchmark is a predefined reference field for each scenario. It is stored in the scenario data and is run through the same simulation as the user's field for a fair comparison. It is not discovered by Gemini, a trained machine-learning model, or a hill-climbing search. The separate Gemini suggestions appear in the debrief after an over and are based on that over's results.

## What this prototype is and is not

FieldIQ demonstrates an interactive, explainable cricket decision game. It is not a complete cricket simulator, a live match product, or a trained predictive model. Match events and outcomes are simulated. A real fantasy-sports integration would need licensed live data, production infrastructure, product and integrity review, and careful validation before launch.
