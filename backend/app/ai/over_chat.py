"""
Tool-Calling AI Captain for T20 Over Mode.

Every tactical claim ("what if I move f5 to Deep Square Leg?", "is this legal?",
"how do I compare to the AI?") is answered by calling deterministic Python
engine functions rather than guessing numbers.
"""

import asyncio
import json
import os
import re
from typing import Any, Dict, List, Optional

from ..engines.cricket_rules import validate_field as validate_field_rules
from ..engines.evaluation_engine import FielderPos, evaluate_field, evaluate_over
from ..engines.geometry import dist, position_name
from ..engines.simulation_engine import effective_zones, simulate_over
from ..engines.telemetry import telemetry

MODEL = 'gemini-2.5-flash'
CHAT_TIMEOUT_SECONDS = 12.0


def _has_api_key() -> bool:
    return bool(os.environ.get('GEMINI_API_KEY', '').strip())


def _clone_fielders(fielders: List[FielderPos]) -> List[FielderPos]:
    return [FielderPos(id=f.id, x=float(f.x), y=float(f.y)) for f in fielders]


def _score_field(fielders: List[FielderPos], scenario, striker_hand: str, seed: int) -> Dict[str, Any]:
    validation = validate_field_rules(
        fielders, striker_hand, scenario.rules_format, scenario.phase
    )
    sim = simulate_over(fielders, scenario, striker_hand=striker_hand, seed=seed)
    zones = effective_zones(scenario, striker_hand)
    feval = evaluate_field(fielders, zones, striker_hand)
    oeval = evaluate_over(sim, feval, validation)
    return {
        'legal': validation.legal,
        'violations': [v.message for v in validation.violations],
        'captain_score': oeval['captain_score'],
        'runs_conceded': sim['over']['runs'],
        'wickets': sim['over']['wickets'],
        'expected_runs_prevented': round(sim['expected_runs_prevented_total'], 2),
        'exposed_zones': feval.exposed_zones,
    }


def build_over_tools(scenario, fielders: List[FielderPos], striker_hand: str, seed: int):
    """Create bound, deterministic engine tools for the current field state."""
    zones = effective_zones(scenario, striker_hand)
    zone_by_lower = {z.name.lower(): z for z in zones}
    tools_used: List[str] = []
    suggested_moves: List[Dict[str, Any]] = []

    def simulate_what_if_move(fielder_id: str, target_zone: str) -> Dict[str, Any]:
        """Simulate moving one fielder (f1..f9) to a named shot zone and return exact score delta."""
        tools_used.append('simulate_what_if_move')
        telemetry.record_tools(1)
        fid = fielder_id.strip().lower()
        z = zone_by_lower.get(target_zone.strip().lower())
        if z is None:
            # Fuzzy substring fallback
            q = target_zone.strip().lower()
            z = next((cand for name, cand in zone_by_lower.items() if q in name), None)
        if z is None:
            return {'error': f'Unknown target_zone: {target_zone}', 'valid_zones': [c.name for c in zones]}
        if not any(f.id == fid for f in fielders):
            return {'error': f'Unknown fielder_id: {fielder_id}', 'valid_ids': [f.id for f in fielders]}

        before = _score_field(fielders, scenario, striker_hand, seed)
        updated = _clone_fielders(fielders)
        for f in updated:
            if f.id == fid:
                f.x = round(z.x, 1)
                f.y = round(z.y, 1)
        after = _score_field(updated, scenario, striker_hand, seed)
        profile = scenario.fielder_profiles.get(fid, {})
        delta_score = after['captain_score'] - before['captain_score']
        suggested_moves.append({
            'fielder_id': fid,
            'fielder_name': profile.get('name', fid),
            'target_zone': z.name,
            'x': round(z.x, 1),
            'y': round(z.y, 1),
            'reason': f"What-if move to {z.name}: score {before['captain_score']} -> {after['captain_score']} ({delta_score:+d}).",
        })
        return {
            'fielder_id': fid,
            'fielder_name': profile.get('name', fid),
            'target_zone': z.name,
            'target_x': round(z.x, 1),
            'target_y': round(z.y, 1),
            'before': before,
            'after': after,
            'captain_score_delta': delta_score,
            'runs_delta': after['runs_conceded'] - before['runs_conceded'],
        }

    def check_field_legality() -> Dict[str, Any]:
        """Validate the current field against T20 fielding restrictions."""
        tools_used.append('check_field_legality')
        telemetry.record_tools(1)
        v = validate_field_rules(fielders, striker_hand, scenario.rules_format, scenario.phase)
        return v.to_dict()

    def compare_against_ai_field() -> Dict[str, Any]:
        """Compare the current user field against the AI benchmark field on the same seed."""
        tools_used.append('compare_against_ai_field')
        telemetry.record_tools(1)
        user_res = _score_field(fielders, scenario, striker_hand, seed)
        ai_fielders = [FielderPos(id=f['id'], x=float(f['x']), y=float(f['y'])) for f in scenario.ai_field]
        ai_res = _score_field(ai_fielders, scenario, striker_hand, seed)

        user_by_id = {f.id: f for f in fielders}
        biggest_diffs = []
        for af in ai_fielders:
            uf = user_by_id.get(af.id)
            if not uf:
                continue
            d = dist(uf.x, uf.y, af.x, af.y)
            if d > 25:
                profile = scenario.fielder_profiles.get(af.id, {})
                biggest_diffs.append({
                    'fielder_id': af.id,
                    'fielder_name': profile.get('name', af.id),
                    'user_pos': position_name(uf.x, uf.y, striker_hand),
                    'ai_pos': position_name(af.x, af.y, striker_hand),
                    'distance_px': round(d, 1),
                })
        biggest_diffs.sort(key=lambda item: -item['distance_px'])
        return {
            'user': user_res,
            'ai_benchmark': ai_res,
            'score_gap': user_res['captain_score'] - ai_res['captain_score'],
            'biggest_position_differences': biggest_diffs[:3],
        }

    return {
        'tools': {
            'simulate_what_if_move': simulate_what_if_move,
            'check_field_legality': check_field_legality,
            'compare_against_ai_field': compare_against_ai_field,
        },
        'tools_used': tools_used,
        'suggested_moves': suggested_moves,
    }


def _rule_based_over_chat(
    message: str,
    scenario,
    fielders: List[FielderPos],
    striker_hand: str,
    seed: int,
) -> Dict[str, Any]:
    bundle = build_over_tools(scenario, fielders, striker_hand, seed)
    tools = bundle['tools']
    low = message.lower()

    # 1. Detect "what if / move <fielder/position> to <zone>"
    zones = effective_zones(scenario, striker_hand)
    matched_zone = next((z for z in zones if z.name.lower() in low), None)
    fid_match = re.search(r'\bf([1-9])\b', low)

    if matched_zone and (fid_match or any(k in low for k in ('move', 'what if', 'put', 'shift', 'push'))):
        if fid_match:
            fid = f'f{fid_match.group(1)}'
        else:
            # Pick fielder furthest from target zone or matching a named position
            fid = max(fielders, key=lambda f: dist(f.x, f.y, matched_zone.x, matched_zone.y)).id
        res = tools['simulate_what_if_move'](fid, matched_zone.name)
        if 'error' not in res:
            b, a = res['before'], res['after']
            legal_note = 'Legal field.' if a['legal'] else f"Warning — illegal: {'; '.join(a['violations'])}."
            reply = (
                f"Simulated moving {res['fielder_name']} ({res['fielder_id']}) to {res['target_zone']}: "
                f"Captain Score changes from {b['captain_score']} to {a['captain_score']} "
                f"({res['captain_score_delta']:+d} pts), runs conceded {b['runs_conceded']} -> {a['runs_conceded']}, "
                f"xRP {b['expected_runs_prevented']:.1f} -> {a['expected_runs_prevented']:.1f}. {legal_note}"
            )
            return {
                'reply': reply,
                'tools_used': bundle['tools_used'],
                'suggested_moves': bundle['suggested_moves'],
                'is_llm_generated': False,
            }

    # 2. Detect legality question
    if any(k in low for k in ('legal', 'rule', 'circle', 'leg side', 'violation', 'allowed')):
        v = tools['check_field_legality']()
        status = 'Legal field' if v['legal'] else f"Illegal field ({len(v['violations'])} violation(s))"
        detail = (
            f"{status}: {v['outside_circle']}/{v['outside_limit']} outside the circle, "
            f"{v['leg_side_count']}/{v['leg_side_limit']} on the leg side, "
            f"{v['behind_square_leg_count']}/{v['behind_square_leg_limit']} behind square leg."
        )
        if v['violations']:
            detail += ' ' + ' '.join(item['message'] for item in v['violations'])
        return {
            'reply': detail,
            'tools_used': bundle['tools_used'],
            'suggested_moves': [],
            'is_llm_generated': False,
        }

    # 3. Default: compare against AI benchmark + highlight exposed zones
    cmp_res = tools['compare_against_ai_field']()
    u, ai = cmp_res['user'], cmp_res['ai_benchmark']
    diffs = cmp_res['biggest_position_differences']
    diff_text = (
        f"Biggest positional difference: {diffs[0]['fielder_name']} is at {diffs[0]['user_pos']} "
        f"while the AI places them at {diffs[0]['ai_pos']} ({diffs[0]['distance_px']:.0f}px apart)."
        if diffs
        else 'Your shape closely mirrors the AI field.'
    )
    exposed = ', '.join(u['exposed_zones'][:2]) if u['exposed_zones'] else 'none'
    reply = (
        f"Your field scores {u['captain_score']}/100 ({u['runs_conceded']} runs, "
        f"{u['expected_runs_prevented']:.1f} xRP) vs AI {ai['captain_score']}/100 "
        f"({ai['runs_conceded']} runs, {ai['expected_runs_prevented']:.1f} xRP) on seed {seed}. "
        f"Exposed zones: {exposed}. {diff_text}"
    )
    return {
        'reply': reply,
        'tools_used': bundle['tools_used'],
        'suggested_moves': [],
        'is_llm_generated': False,
    }


async def chat_over_with_llm(
    message: str,
    history: List[Dict[str, str]],
    scenario,
    fielders: List[FielderPos],
    striker_hand: str,
    seed: int,
) -> Dict[str, Any]:
    """Answer user's tactical question using Gemini + deterministic engine tools."""
    if not _has_api_key():
        return _rule_based_over_chat(message, scenario, fielders, striker_hand, seed)

    bundle = build_over_tools(scenario, fielders, striker_hand, seed)
    tools = bundle['tools']
    zones_text = ', '.join(z.name for z in effective_zones(scenario, striker_hand))
    fielders_text = ', '.join(f"{fid}={p['name']}" for fid, p in scenario.fielder_profiles.items())
    history_text = '\n'.join(f"{h['role'].upper()}: {h['content']}" for h in history[-6:])

    system_prompt = (
        f"You are FieldIQ's AI Cricket Captain in T20 Over Mode ({scenario.match['teams']}, "
        f"Over {scenario.match['over']}, striker {scenario.striker['name']} [{striker_hand}-hand], seed {seed}).\n"
        f"Fielders: {fielders_text}.\n"
        f"Zones: {zones_text}.\n"
        "Always call the provided tools to verify scores, legality, or AI comparisons before answering. "
        "Keep answers concise (2-4 sentences) and cite only numbers returned by tools.\n"
        f"Recent conversation:\n{history_text}\n\nUser: {message}"
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client()
        fn_list = list(tools.values())
        contents: List[Any] = [system_prompt]

        # Up to 3 tool-calling rounds
        for _ in range(3):
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=MODEL,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        tools=fn_list,
                        temperature=0.2,
                    ),
                ),
                timeout=CHAT_TIMEOUT_SECONDS,
            )

            function_calls = getattr(response, 'function_calls', None)
            if not function_calls:
                text = (response.text or '').strip()
                if text:
                    return {
                        'reply': text,
                        'tools_used': list(dict.fromkeys(bundle['tools_used'])),
                        'suggested_moves': bundle['suggested_moves'][:2],
                        'is_llm_generated': True,
                    }
                break

            # Execute requested tool calls and feed results back
            if response.candidates and response.candidates[0].content:
                contents.append(response.candidates[0].content)

            tool_parts = []
            for fc in function_calls:
                fn = tools.get(fc.name)
                args = dict(fc.args) if fc.args else {}
                result = fn(**args) if fn else {'error': f'Unknown tool {fc.name}'}
                tool_parts.append(
                    types.Part.from_function_response(
                        name=fc.name,
                        response={'result': json.loads(json.dumps(result))},
                    )
                )
            contents.append(types.Content(role='tool', parts=tool_parts))
    except Exception as exc:  # pragma: no cover - network/LLM fallback
        print(f'Over chat LLM failed: {exc}')

    return _rule_based_over_chat(message, scenario, fielders, striker_hand, seed)
