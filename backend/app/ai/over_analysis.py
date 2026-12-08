"""
AI Captain explanation for a simulated over.

The LLM is only ever asked to EXPLAIN numbers produced by the deterministic
engine. It never computes probabilities, invents statistics or changes scores.
A rule-based fallback produces the same structure when Gemini is unavailable.
"""

import asyncio
import json
import math
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

from ..engines.geometry import BR, CX, CY, dist
from ..engines.cricket_rules import validate_field as validate_field_rules
from ..engines.evaluation_engine import FielderPos, evaluate_field, evaluate_over
from ..engines.simulation_engine import effective_zones, simulate_over
from ..engines.telemetry import telemetry

MODEL = 'gemini-2.5-flash'
LLM_TIMEOUT_SECONDS = 12.0


class _SuggestedMoveSchema(BaseModel):
    fielder_id: str = Field(description="Fielder ID from f1..f9")
    target_zone: str = Field(description="Target zone name from the shot zones list")
    x: float = Field(description="Target SVG x coordinate (within ground)")
    y: float = Field(description="Target SVG y coordinate (within ground)")
    reason: str = Field(description="Short 1-sentence tactical reason")


class _OverDebriefSchema(BaseModel):
    headline: str
    what_worked: List[str]
    exposed_zones: List[str]
    key_deliveries: List[str]
    bowler_field_fit: str
    next_over: str
    suggested_moves: List[_SuggestedMoveSchema] = []


def _has_api_key() -> bool:
    return bool(os.environ.get('GEMINI_API_KEY', '').strip())


def _fmt_deliveries(simulation: Dict[str, Any]) -> str:
    lines = []
    for d in simulation['over']['deliveries']:
        primary = d.get('primary_interception')
        if primary:
            fielding = (
                f"nearest fielder {primary['fielder_name']} ({primary['position_name']}) "
                f"{primary['required_distance']:.0f}px from the line, "
                f"{primary['available_time']:.2f}s available, margin {primary['reach_margin']:+.0f}px, "
                f"interception probability {primary['probability'] * 100:.0f}%"
            )
        else:
            fielding = 'no fielder within range of the ball path'
        lines.append(
            f"Ball {d['index']} ({d['delivery_type']}, {d['line']}): "
            f"{d['shot']['type_label']} to {d['shot']['zone']}, "
            f"ball stopped {d['trajectory']['stopped_distance']:.0f}px from centre, "
            f"boundary crossed={d['trajectory']['boundary_crossed']}. {fielding}. "
            f"Fielding: {d['fielding']['label']}. Result: {d['outcome']['label']}."
        )
    return '\n'.join(lines)


def _fmt_components(evaluation: Dict[str, Any]) -> str:
    return '\n'.join(
        f"- {c['label']}: {c['value'] * 100:.0f}% (weight {c['weight']:.2f}) -> "
        f"{c['contribution']:.1f} pts. Basis: {c['raw']}"
        for c in evaluation['components']
    )


def _clamp_to_ground(x: float, y: float) -> Tuple[float, float]:
    dx = x - CX
    dy = y - CY
    r = math.hypot(dx, dy)
    max_r = BR - 4.0
    if r > max_r and r > 0:
        scale = max_r / r
        return round(CX + dx * scale, 1), round(CY + dy * scale, 1)
    return round(x, 1), round(y, 1)


def _deterministic_suggested_moves(scenario, simulation: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Recommend up to 2 concrete fielder moves toward the biggest tactical gaps."""
    zones = simulation.get('zones', [])
    deliveries = simulation['over']['deliveries']
    if not zones or not deliveries:
        return []

    # Find the most exposed / deepest-uncovered zones from this over
    exposed = sorted(
        deliveries,
        key=lambda d: (
            -(d['placement']['nearest_zone_distance']),
            d['placement']['score'],
        ),
    )
    ai_by_id = {f['id']: f for f in scenario.ai_field}
    moves: List[Dict[str, Any]] = []
    used_ids = set()

    for d in exposed:
        if len(moves) >= 2:
            break
        zone_name = d['shot']['zone']
        zone_obj = next((z for z in zones if z['name'] == zone_name), None)
        if not zone_obj:
            continue
        # Pick the AI fielder closest to that zone (or fallback to any unused fielder)
        best_fid = None
        best_dist = float('inf')
        for fid, af in ai_by_id.items():
            if fid in used_ids:
                continue
            dist_val = dist(af['x'], af['y'], zone_obj['x'], zone_obj['y'])
            if dist_val < best_dist:
                best_dist = dist_val
                best_fid = fid
        if not best_fid:
            continue
        used_ids.add(best_fid)
        target_x, target_y = _clamp_to_ground(zone_obj['x'], zone_obj['y'])
        profile = scenario.fielder_profiles.get(best_fid, {})
        moves.append({
            'fielder_id': best_fid,
            'fielder_name': profile.get('name', best_fid),
            'target_zone': zone_name,
            'x': target_x,
            'y': target_y,
            'reason': (
                f"Cover {zone_name} ({d['placement']['nearest_zone_distance']:.0f}px gap "
                f"exposed on Ball {d['index']})."
            ),
        })
    return moves


def _fmt_zones_and_fielders(scenario, simulation: Dict[str, Any]) -> str:
    zones = ', '.join(
        f"{z['name']} ({z['x']:.0f},{z['y']:.0f}, prob {z['probability']*100:.0f}%)"
        for z in simulation.get('zones', [])
    )
    fielders = ', '.join(
        f"{fid} ({p['name']}, {p['role']})"
        for fid, p in scenario.fielder_profiles.items()
    )
    return f"SHOT ZONES: {zones}\nFIELDERS: {fielders}"


def build_over_analysis_prompt(
    scenario,
    simulation: Dict[str, Any],
    evaluation: Dict[str, Any],
    validation,
) -> str:
    over = simulation['over']
    return f"""You are FieldIQ's AI Cricket Captain — a precise T20 tactical analyst.

MATCH CONTEXT (simulated data):
- {scenario.match['teams']}, {scenario.match['format']}, {scenario.match['innings']}
- Score before the over: {scenario.match['score_runs']}/{scenario.match['wickets']}, over {scenario.match['over']}
- Chasing {scenario.match['target']}, needed {scenario.match['runs_required']} from {scenario.match['balls_remaining']} balls
- Striker: {scenario.striker['name']} ({simulation['striker_hand']}-handed). {scenario.striker['tendency']}
- Bowler: {scenario.bowler['name']}, {scenario.bowler['style']}, {scenario.bowler['pace']}
- Pitch: {scenario.pitch['type']} with a {scenario.pitch['outfield']} outfield. {scenario.pitch['notes']}

{_fmt_zones_and_fielders(scenario, simulation)}

FIELD LEGALITY (verified by the rules engine):
- Legal: {validation.legal}
- Fielders outside the 30-yard circle: {validation.outside_circle}/{validation.outside_limit}
- Fielders on the leg side: {validation.leg_side_count}/{validation.leg_side_limit}
- Behind square on the leg side: {validation.behind_square_leg_count}/{validation.behind_square_leg_limit}

THIS OVER (verified simulation output — do not change any number):
- Runs conceded: {over['runs']}, wickets: {over['wickets']}, dots: {over['dots']}
- Boundaries conceded: {over['fours']} fours, {over['sixes']} sixes
- Expected runs prevented: {simulation['expected_runs_prevented_total']:.1f}
- Fielding execution: {over['execution']} (this is separate from captain decisions)

BALL BY BALL:
{_fmt_deliveries(simulation)}

CAPTAIN SCORE: {evaluation['captain_score']}/100 (weighted components, already computed)
{_fmt_components(evaluation)}

RULES:
1. Never invent or recalculate numbers. Use only what is listed above.
2. Every claim about a fielder must reference the distance/time/margin given.
3. Do not blame the captain for a misfield if the placement gave a good interception opportunity.
4. Mention whether the bowler's deliveries matched the field set for them.
5. Keep each item concise (1-3 sentences).
6. In suggested_moves, propose 1-2 concrete fielder moves using valid fielder_id (f1..f9) and coordinates from SHOT ZONES.
"""


def _parse(text: str) -> Optional[Dict[str, Any]]:
    keys = {
        'HEADLINE': 'headline',
        'WHAT_WORKED': 'what_worked',
        'WHAT WORKED': 'what_worked',
        'EXPOSED': 'exposed_zones',
        'KEY_DELIVERIES': 'key_deliveries',
        'KEY DELIVERIES': 'key_deliveries',
        'BOWLER_FIT': 'bowler_field_fit',
        'BOWLER FIT': 'bowler_field_fit',
        'NEXT_OVER': 'next_over',
        'NEXT OVER': 'next_over',
    }
    buckets: Dict[str, List[str]] = {}
    current = None
    for raw_line in text.strip().split('\n'):
        line = raw_line.strip()
        if not line:
            continue
        matched = False
        for prefix, key in keys.items():
            if line.upper().startswith(prefix + ':'):
                current = key
                content = line[len(prefix) + 1:].strip()
                buckets.setdefault(key, [])
                if content:
                    buckets[key].append(content)
                matched = True
                break
        if not matched and current:
            buckets.setdefault(current, []).append(line)

    if not buckets.get('headline'):
        return None

    return {
        'headline': ' '.join(buckets.get('headline', []))[:400],
        'what_worked': [s for s in buckets.get('what_worked', []) if s][:4],
        'exposed_zones': [s for s in buckets.get('exposed_zones', []) if s][:4],
        'key_deliveries': [s for s in buckets.get('key_deliveries', []) if s][:3],
        'bowler_field_fit': ' '.join(buckets.get('bowler_field_fit', []))[:600],
        'next_over': ' '.join(buckets.get('next_over', []))[:600],
        'is_llm_generated': True,
    }


def verify_debrief_grounding(
    parsed: Dict[str, Any],
    simulation: Dict[str, Any],
    evaluation: Dict[str, Any],
    scenario,
) -> bool:
    """Verify LLM debrief didn't hallucinate an impossible score or unknown fielder."""
    if not parsed.get('headline'):
        return False
    score_matches = re.findall(r'(\d{1,3})\s*/\s*100', parsed['headline'])
    for m in score_matches:
        if int(m) != int(evaluation['captain_score']):
            return False
    valid_ids = set(scenario.fielder_profiles.keys())
    for mv in parsed.get('suggested_moves', []):
        if mv.get('fielder_id') not in valid_ids:
            return False
    return True


def verify_suggested_moves(
    moves: List[Dict[str, Any]],
    fielders: List[FielderPos],
    scenario,
    striker_hand: str,
    seed: int,
    baseline_score: int,
    delivery_plans_override=None,
) -> List[Dict[str, Any]]:
    """Keep only legal individual moves that improve the captain score on this seed."""
    current = {f.id: FielderPos(id=f.id, x=float(f.x), y=float(f.y)) for f in fielders}
    current_score = baseline_score
    accepted: List[Dict[str, Any]] = []
    used_ids = set()

    for move in moves:
        fielder_id = str(move.get('fielder_id', ''))
        if fielder_id not in current or fielder_id in used_ids:
            continue
        try:
            candidate = {
                fid: FielderPos(id=f.id, x=f.x, y=f.y)
                for fid, f in current.items()
            }
            candidate[fielder_id].x = float(move['x'])
            candidate[fielder_id].y = float(move['y'])
        except (KeyError, TypeError, ValueError):
            continue

        candidate_field = list(candidate.values())
        validation = validate_field_rules(
            candidate_field, striker_hand, scenario.rules_format, scenario.phase
        )
        if not validation.legal:
            continue

        simulated = simulate_over(
            candidate_field, scenario, striker_hand=striker_hand, seed=seed,
            delivery_plans_override=delivery_plans_override,
        )
        field_eval = evaluate_field(candidate_field, effective_zones(scenario, striker_hand), striker_hand)
        score = evaluate_over(simulated, field_eval, validation)['captain_score']
        if score <= current_score:
            continue

        verified = dict(move)
        verified['score_before'] = current_score
        verified['score_after'] = score
        verified['score_delta'] = score - current_score
        accepted.append(verified)
        current = candidate
        current_score = score
        used_ids.add(fielder_id)

    return accepted



async def analyse_over_with_llm(
    scenario,
    simulation: Dict[str, Any],
    evaluation: Dict[str, Any],
    validation,
    fielders: List[FielderPos],
    striker_hand: str,
    seed: int,
    delivery_plans_override=None,
) -> Optional[Dict[str, Any]]:
    if not _has_api_key():
        telemetry.record_llm(latency_ms=0.0, used_fallback=True, grounding_ok=True)
        return None
    t0 = time.perf_counter()
    try:
        from google import genai
        from google.genai import types

        client = genai.Client()
        response = await asyncio.wait_for(
            client.aio.models.generate_content(
                model=MODEL,
                contents=build_over_analysis_prompt(scenario, simulation, evaluation, validation),
                config=types.GenerateContentConfig(
                    response_mime_type='application/json',
                    response_schema=_OverDebriefSchema,
                    temperature=0.3,
                ),
            ),
            timeout=LLM_TIMEOUT_SECONDS,
        )
        latency_ms = (time.perf_counter() - t0) * 1000.0
        raw_text = response.text or ''
        parsed = json.loads(raw_text)
        valid_ids = set(scenario.fielder_profiles.keys())
        zones_by_name = {z.name: z for z in effective_zones(scenario, striker_hand)}
        cleaned_moves = []
        for mv in parsed.get('suggested_moves', [])[:3]:
            fid = str(mv.get('fielder_id', '')).strip()
            target_zone = str(mv.get('target_zone', '')).strip()
            if fid not in valid_ids or target_zone not in zones_by_name:
                continue
            try:
                raw_x, raw_y = float(mv['x']), float(mv['y'])
            except (KeyError, TypeError, ValueError):
                continue
            if not math.isfinite(raw_x) or not math.isfinite(raw_y):
                continue
            cx, cy = _clamp_to_ground(raw_x, raw_y)
            if dist(cx, cy, zones_by_name[target_zone].x, zones_by_name[target_zone].y) > 80:
                continue
            profile = scenario.fielder_profiles.get(fid, {})
            cleaned_moves.append({
                'fielder_id': fid,
                'fielder_name': profile.get('name', fid),
                'target_zone': target_zone,
                'x': cx,
                'y': cy,
                'reason': str(mv.get('reason', ''))[:240],
            })
        cleaned_moves = await asyncio.to_thread(
            verify_suggested_moves, cleaned_moves, fielders, scenario,
            striker_hand, seed, int(evaluation['captain_score']), delivery_plans_override,
        )
        if not cleaned_moves:
            cleaned_moves = await asyncio.to_thread(
                verify_suggested_moves,
                _deterministic_suggested_moves(scenario, simulation),
                fielders, scenario, striker_hand, seed, int(evaluation['captain_score']),
                delivery_plans_override,
            )
        result = {
            'headline': str(parsed.get('headline', ''))[:400],
            'what_worked': [str(s) for s in parsed.get('what_worked', []) if s][:4],
            'exposed_zones': [str(s) for s in parsed.get('exposed_zones', []) if s][:4],
            'key_deliveries': [str(s) for s in parsed.get('key_deliveries', []) if s][:3],
            'bowler_field_fit': str(parsed.get('bowler_field_fit', ''))[:600],
            'next_over': str(parsed.get('next_over', ''))[:600],
            'suggested_moves': cleaned_moves,
            'is_llm_generated': True,
        }
        grounding_ok = verify_debrief_grounding(result, simulation, evaluation, scenario)
        telemetry.record_llm(latency_ms=latency_ms, used_fallback=not grounding_ok, grounding_ok=grounding_ok)
        if not grounding_ok:
            return None
        return result
    except Exception as exc:  # pragma: no cover - network/LLM failure path
        print(f'Over LLM analysis failed: {exc}')
        telemetry.record_llm(latency_ms=(time.perf_counter() - t0) * 1000.0, used_fallback=True, grounding_ok=True)
        return None


def rule_based_over_analysis(
    scenario,
    simulation: Dict[str, Any],
    evaluation: Dict[str, Any],
    validation,
    fielders: List[FielderPos],
    striker_hand: str,
    seed: int,
    delivery_plans_override=None,
) -> Dict[str, Any]:
    """Deterministic fallback built from the same verified numbers."""
    over = simulation['over']
    deliveries = over['deliveries']
    erp = simulation['expected_runs_prevented_total']

    ranked = sorted(evaluation['components'], key=lambda c: -c['value'])
    best, worst = ranked[0], ranked[-1]

    what_worked = [
        f"{best['label']} was your strongest area at {best['value'] * 100:.0f}% — {best['raw']}."
    ]
    clean = [
        d for d in deliveries
        if d['fielding']['outcome'] in ('clean_stop', 'diving_stop')
    ]
    if clean:
        d = clean[0]
        p = d['primary_interception']
        what_worked.append(
            f"Ball {d['index']}: {p['fielder_name']} at {p['position_name']} was "
            f"{p['required_distance']:.0f}px off the line with {p['available_time']:.2f}s to react, "
            f"which turned a {d['outcome']['raw_runs']}-run shot into {d['outcome']['runs']}."
        )
    else:
        what_worked.append('No ball was stopped cleanly, so the field shape alone had to do the work.')

    exposed_balls = [d for d in deliveries if d['placement']['exposed']]
    exposed_zones = []
    for d in exposed_balls[:3]:
        exposed_zones.append(
            f"{d['shot']['zone']} — nearest fielder {d['placement']['nearest_zone_distance']:.0f}px "
            f"from the zone, {d['placement']['nearest_required_distance']:.0f}px off the ball path."
        )
    if not exposed_zones:
        exposed_zones.append(
            f"No zone was badly exposed: {worst['label']} was the weakest component at "
            f"{worst['value'] * 100:.0f}% ({worst['raw']})."
        )

    key = sorted(
        deliveries,
        key=lambda d: -(
            d['outcome']['runs'] * 2
            + (10 if d['outcome']['wicket'] else 0)
            + d['expected_runs_prevented']
        ),
    )[:2]
    key_deliveries = []
    for d in key:
        p = d['primary_interception']
        if p:
            key_deliveries.append(
                f"Ball {d['index']} ({d['delivery_type']}): {d['shot']['type_label']} to "
                f"{d['shot']['zone']}. {p['fielder_name']} needed to cover "
                f"{p['required_distance']:.0f}px with {p['available_time']:.2f}s available "
                f"(margin {p['reach_margin']:+.0f}px, {p['probability'] * 100:.0f}% chance). "
                f"Result: {d['outcome']['label']}."
            )
        else:
            key_deliveries.append(
                f"Ball {d['index']} ({d['delivery_type']}): {d['shot']['type_label']} to "
                f"{d['shot']['zone']}. No fielder was within range of the trajectory. "
                f"Result: {d['outcome']['label']}."
            )

    missed_balls = [
        d for d in deliveries
        if d['primary_interception'] and d['primary_interception']['reach_margin'] < 0
    ]
    if missed_balls:
        kinds = ', '.join(sorted({d['delivery_type'].lower() for d in missed_balls}))
        bowler_fit = (
            f"The delivery plan put the ball where the field could not cover it on "
            f"{len(missed_balls)} of 6 balls ({kinds}): the nearest fielder needed more time "
            f"or a shorter distance than the dive allowed."
        )
    else:
        bowler_fit = (
            'Every delivery landed within a fielder\'s realistic reach — the bowler\'s plan '
            f"and the field set for it were aligned (mean placement quality "
            f"{over['mean_placement_quality'] * 100:.0f}%)."
        )

    deepest = max(
        deliveries,
        key=lambda d: d['placement']['nearest_zone_distance'],
    )
    next_over = (
        f"Close the {deepest['shot']['zone']} gap first — it was "
        f"{deepest['placement']['nearest_zone_distance']:.0f}px from the nearest fielder. "
        f"Then re-check {worst['label'].lower()}: it scored {worst['value'] * 100:.0f}% and is "
        f"the cheapest place to add points."
    )

    headline = (
        f"{over['runs']} runs and {over['wickets']} wicket(s) off the over, "
        f"{erp:.1f} expected runs prevented — captain score "
        f"{evaluation['captain_score']}/100"
        + ('' if validation.legal else ' after the illegal-field penalty')
        + '.'
    )

    verified_moves = verify_suggested_moves(
        _deterministic_suggested_moves(scenario, simulation), fielders,
        scenario, striker_hand, seed, int(evaluation['captain_score']), delivery_plans_override,
    )

    return {
        'headline': headline,
        'what_worked': what_worked,
        'exposed_zones': exposed_zones,
        'key_deliveries': key_deliveries,
        'bowler_field_fit': bowler_fit,
        'next_over': next_over,
        'suggested_moves': verified_moves,
        'is_llm_generated': False,
    }
