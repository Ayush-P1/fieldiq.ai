# Dream11 Business Impact Proposal

## Product idea

Add an optional live-match mini-game where fans make a quick tactical choice during a natural pause in a cricket match. FieldIQ's field-setting challenge is one possible format: show an approved match situation, let a fan move a small number of fielders or choose a tactical option, then reveal how the decision performed against the next delivery or over.

This is a product proposal, not an existing Dream11 integration. The current FieldIQ prototype uses scripted scenarios and simulated outcomes; it is not connected to Dream11, a live score provider, or a production identity system.

## The user problem and opportunity

Fantasy play is strongest around assembling a team and following player performance. A lightweight tactical interaction could give fans something meaningful to do during the match itself. It may help the product:

- increase active participation during live play;
- create a repeatable interaction tied to match moments;
- encourage friendly competition through points, streaks, or leaderboards;
- offer a new surface for sponsorship and branded match moments; and
- create first-party interaction signals about what kinds of cricket decisions fans enjoy.

These are hypotheses to test, not guaranteed outcomes.

## Suggested fan experience

1. A match moment opens an optional “Set the field” challenge.
2. The fan chooses from a few valid tactical moves or adjusts a simplified field.
3. The choice is locked before the relevant delivery or defined prediction window.
4. The product reveals the actual event and explains the result in simple language.
5. The fan receives points for decision quality, a streak update, or a shareable card.
6. The fan can compare with friends or a community leaderboard.

For fairness, scoring rules and the decision deadline should be visible before entry. A first experiment should be free to play and separate from fantasy contests or cash rewards.

## Where FieldIQ fits

FieldIQ can serve as a prototype for the interaction, field-placement UI, deterministic evaluation concepts, and plain-language explanations. A Dream11 implementation would need to replace its sample match scenarios with authorized live match context and define product-grade scoring against actual events. The current benchmark field and six-ball scripted simulation are useful for demos, but should not be represented as a validated live prediction system.

A plausible integration boundary would be:

- **Dream11 match experience:** owns user identity, match context, eligibility, event timing, and the interaction surface.
- **Live data service:** supplies authorized, timestamped ball-by-ball events and corrections.
- **Challenge service:** creates a versioned challenge, records each user's locked choice and timestamp, and evaluates it when the event window closes.
- **FieldIQ-style evaluator:** applies published rules to the choice and event data, returning score and explanation facts.
- **Gemini explanation layer:** optionally turns those facts into concise natural language. It should not decide winners, award points, or invent match facts.

The initial version should keep the authoritative score deterministic and auditable. If AI explanations are enabled, store the underlying facts and a safe fallback so the score is understandable even when the model is unavailable.

## Business model and value

Potential value comes from increased engagement and monetizable inventory around the experience, rather than charging users to make predictions. Options to test include:

- **Retention:** more meaningful live-session activity may bring fans back across overs and matches.
- **Sponsorship:** a brand can sponsor a clearly labeled challenge or leaderboard.
- **Advertising:** a short result moment could support opted-in, frequency-capped sponsorship placements.
- **Social distribution:** share cards and friend challenges can create organic discovery.
- **Product learning:** aggregated, privacy-reviewed interaction data can inform future fan features.

Any revenue case should be modeled from measured incremental sessions, retention, sponsor demand, and serving costs. Avoid claiming revenue lift until a controlled test demonstrates it.

## Pilot plan

**Phase 1 — Internal prototype:** Use replayed, licensed or otherwise approved match data. Test comprehension, completion time, event timing, and whether fans understand how their choice is scored.

**Phase 2 — Small live pilot:** Launch one free challenge format for a limited set of matches and a randomized eligible cohort. Keep the interaction optional, disclose scoring, and provide accessible alternatives for users who do not want to predict.

**Phase 3 — Evaluate and expand:** Compare the pilot cohort with a control group. Expand only if user value improves without unacceptable latency, complaints, integrity issues, or costs.

## Metrics to measure

- challenge impressions to starts and completed entries;
- median time to make and lock a choice;
- repeat participation across overs and matches;
- change in live-session duration and return rate versus a control group;
- explanation helpfulness and correction/appeal rate;
- event-data freshness and challenge scoring latency;
- sponsor engagement and revenue per eligible session, if sponsored; and
- fairness and integrity indicators, including late-entry attempts and event corrections.

Use cohort experiments to estimate incremental impact. Total interactions alone do not show that the feature improves the product.

## Risks and design responses

- **Live-data delay or correction:** define a clear lock deadline, record source timestamps, and void or rescore affected challenges under a published policy.
- **Fairness and integrity:** do not reveal the outcome before lock; apply the same event window and scoring version to all participants; monitor coordinated or automated play.
- **Gambling and regulatory perception:** keep the pilot free to play and independent of paid fantasy outcomes unless legal and policy review approves another model.
- **Misleading AI:** show the event facts and score separately from generated prose; label AI explanations, filter unsafe output, and provide a deterministic explanation fallback.
- **Accessibility and complexity:** offer a small set of understandable choices, keyboard and screen-reader support, and a quick way to skip.
- **Latency and scale:** evaluate challenge events asynchronously where possible; load test burst traffic at wickets, boundaries, and innings breaks.
- **Privacy:** collect only the interaction data needed, set retention limits, and use aggregation for product analysis.

## Recommendation

Test a free, low-stakes live tactical challenge as an engagement experiment. Use FieldIQ to demonstrate the interaction, while treating Dream11's approved data, event timing, scoring policy, trust safeguards, and infrastructure as separate production requirements. Decide whether to scale from measured incremental engagement and user trust, not from the prototype demo alone.
