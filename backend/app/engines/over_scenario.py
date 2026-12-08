"""
Configurable data for the T20 death-over prototype.

Everything here (match state, players, pitch, shot-zone distribution, fielder
profiles, the six delivery plans) is simulated data chosen for demonstration
and is deliberately editable in one place.
"""

from dataclasses import dataclass
from typing import Dict, List

from .geometry import point_at
from .scenario_engine import ShotZone
from .fielder_engine import FielderAttributes

# ── Shot-zone model for a leg-side-dominant death-over hitter ──────────────
# Coordinates are defined for a RIGHT-handed striker; they are mirrored in x
# when the left-handed striker is on strike.
SHOT_ZONES: List[ShotZone] = [
    ShotZone('Deep Mid-Wicket', *point_at(-50, 200), 0.24, True, True),
    ShotZone('Long-On', *point_at(-16, 196), 0.18, True, True),
    ShotZone('Deep Square Leg', *point_at(-80, 198), 0.12, True, True),
    ShotZone('Long-Off', *point_at(14, 196), 0.12, True, False),
    ShotZone('Deep Cover', *point_at(55, 196), 0.12, True, False),
    ShotZone('Third Man', *point_at(126, 192), 0.06, True, False),
    ShotZone('Point', *point_at(80, 108), 0.06, False, False),
    ShotZone('Mid-Wicket (inner)', *point_at(-62, 100), 0.06, False, True),
    ShotZone('Cover (inner)', *point_at(58, 105), 0.04, False, False),
]

# ── Legal starting field (5 out, 5 on the leg side, 1 behind square leg) ────
DEFAULT_FIELD: List[Dict] = [
    {'id': 'f1', 'x': 97.0, 'y': 121.0, 'position_name': 'Deep Mid-Wicket'},
    {'id': 'f2', 'x': 196.0, 'y': 62.0, 'position_name': 'Long-On'},
    {'id': 'f3', 'x': 411.0, 'y': 138.0, 'position_name': 'Deep Cover'},
    {'id': 'f4', 'x': 405.0, 'y': 363.0, 'position_name': 'Third Man'},
    {'id': 'f5', 'x': 104.0, 'y': 364.0, 'position_name': 'Fine Leg'},
    {'id': 'f6', 'x': 230.0, 'y': 154.0, 'position_name': 'Mid-On'},
    {'id': 'f7', 'x': 267.0, 'y': 155.0, 'position_name': 'Mid-Off'},
    {'id': 'f8', 'x': 342.0, 'y': 201.0, 'position_name': 'Cover'},
    {'id': 'f9', 'x': 150.0, 'y': 247.0, 'position_name': 'Square Leg'},
]

# ── AI benchmark field — also legal, tuned to the shot-zone model ──────────
AI_FIELD: List[Dict] = [
    {'id': 'f1', 'x': 101.0, 'y': 116.0, 'position_name': 'Deep Mid-Wicket'},
    {'id': 'f2', 'x': 193.0, 'y': 58.0, 'position_name': 'Long-On'},
    {'id': 'f3', 'x': 405.0, 'y': 142.0, 'position_name': 'Deep Cover'},
    {'id': 'f4', 'x': 398.0, 'y': 358.0, 'position_name': 'Third Man'},
    {'id': 'f5', 'x': 62.0, 'y': 214.0, 'position_name': 'Deep Square Leg'},
    {'id': 'f6', 'x': 216.0, 'y': 148.0, 'position_name': 'Mid-On'},
    {'id': 'f7', 'x': 283.0, 'y': 150.0, 'position_name': 'Mid-Off'},
    {'id': 'f8', 'x': 330.0, 'y': 190.0, 'position_name': 'Cover'},
    {'id': 'f9', 'x': 155.0, 'y': 240.0, 'position_name': 'Square Leg'},
]

# ── Fielder athletic profiles (Indian fielding unit) ────────────────────────
FIELDER_PROFILES: Dict[str, dict] = {
    'f1': {'name': 'R. Jadeja', 'role': 'Boundary rider / Gun fielder', 'reaction_time': 0.22,
           'speed_mps': 8.6, 'diving_reach_m': 2.6, 'skill': 0.92},
    'f2': {'name': 'S. Yadav', 'role': 'Deep fielder', 'reaction_time': 0.27,
           'speed_mps': 7.8, 'diving_reach_m': 2.2, 'skill': 0.80},
    'f3': {'name': 'V. Kohli', 'role': 'Athletic all-round fielder', 'reaction_time': 0.24,
           'speed_mps': 8.4, 'diving_reach_m': 2.5, 'skill': 0.89},
    'f4': {'name': 'H. Pandya', 'role': 'Deep cover / third man', 'reaction_time': 0.27,
           'speed_mps': 8.0, 'diving_reach_m': 2.3, 'skill': 0.82},
    'f5': {'name': 'A. Singh', 'role': 'Boundary rider', 'reaction_time': 0.30,
           'speed_mps': 7.3, 'diving_reach_m': 2.0, 'skill': 0.72},
    'f6': {'name': 'S. Gill', 'role': 'Inner-ring grafter', 'reaction_time': 0.26,
           'speed_mps': 7.9, 'diving_reach_m': 2.2, 'skill': 0.81},
    'f7': {'name': 'A. Patel', 'role': 'Inner-ring grafter', 'reaction_time': 0.25,
           'speed_mps': 8.1, 'diving_reach_m': 2.3, 'skill': 0.83},
    'f8': {'name': 'R. Sharma', 'role': 'Cover / slip cordon', 'reaction_time': 0.28,
           'speed_mps': 7.5, 'diving_reach_m': 2.1, 'skill': 0.79},
    'f9': {'name': 'M. Siraj', 'role': 'Square leg', 'reaction_time': 0.29,
           'speed_mps': 7.5, 'diving_reach_m': 2.1, 'skill': 0.74},
}

KEEPER_PROFILE = {
    'name': 'R. Pant',
    'role': 'Wicketkeeper',
    'reaction_time': 0.22,
    'speed_mps': 6.9,
    'diving_reach_m': 2.8,
    'skill': 0.90,
}


def profile_attributes(profile: dict) -> FielderAttributes:
    return FielderAttributes(
        reaction_time=profile['reaction_time'],
        speed_mps=profile['speed_mps'],
        diving_reach_m=profile['diving_reach_m'],
        skill=profile['skill'],
    )


# ── Shot behaviour model ──────────────────────────────────────────────────
# runs: {runs: relative weight} before ability/bowler modulation
SHOT_PROFILES: Dict[str, dict] = {
    'defensive': {
        'label': 'Defensive push',
        'speed_mps': 9.0, 'loft': 0.0,
        'runs': {0: 0.72, 1: 0.28},
    },
    'drive': {
        'label': 'Drive',
        'speed_mps': 27.0, 'loft': 0.06,
        'runs': {0: 0.18, 1: 0.32, 2: 0.24, 4: 0.26},
    },
    'cut': {
        'label': 'Square cut',
        'speed_mps': 26.0, 'loft': 0.10,
        'runs': {0: 0.18, 1: 0.30, 2: 0.24, 4: 0.28},
    },
    'pull': {
        'label': 'Pull shot',
        'speed_mps': 37.0, 'loft': 0.62,
        'runs': {1: 0.24, 4: 0.40, 6: 0.36},
    },
    'lofted': {
        'label': 'Lofted hit',
        'speed_mps': 40.0, 'loft': 0.94,
        'runs': {1: 0.18, 4: 0.44, 6: 0.38},
    },
    'edge': {
        'label': 'Thick edge',
        'speed_mps': 13.0, 'loft': 0.48,
        'runs': {0: 0.30, 1: 0.34, 4: 0.36},
    },
}

# ── The six deliveries ────────────────────────────────────────────────────
DELIVERY_PLANS: List[dict] = [
    {
        'index': 1, 'delivery_type': 'Yorker', 'length': 'yorker',
        'line': 'off stump', 'bowler_quality': 0.88,
        'shot_type': 'defensive', 'zone': 'Mid-Wicket (inner)',
        'aggression': 0.35, 'wicket_chance': 0.03,
        'note': 'Bowler nails the yorker on off stump — batter can only squeeze it out.',
    },
    {
        'index': 2, 'delivery_type': 'Slower ball', 'length': 'back of a length',
        'line': 'leg stump', 'bowler_quality': 0.62,
        'shot_type': 'lofted', 'zone': 'Deep Mid-Wicket',
        'aggression': 0.92, 'wicket_chance': 0.07,
        'note': 'Slower ball sits up — the batter goes aerial towards deep mid-wicket.',
    },
    {
        'index': 3, 'delivery_type': 'Wide yorker', 'length': 'yorker',
        'line': 'wide outside off', 'bowler_quality': 0.80,
        'shot_type': 'drive', 'zone': 'Deep Cover',
        'aggression': 0.70, 'wicket_chance': 0.03,
        'note': 'Wide yorker forced out to deep cover.',
    },
    {
        'index': 4, 'delivery_type': 'Short ball', 'length': 'short',
        'line': 'chest high', 'bowler_quality': 0.45,
        'shot_type': 'pull', 'zone': 'Deep Square Leg',
        'aggression': 0.95, 'wicket_chance': 0.09,
        'note': 'Short ball at the body — the pull is on.',
    },
    {
        'index': 5, 'delivery_type': 'Full toss', 'length': 'full',
        'line': 'leg stump', 'bowler_quality': 0.30,
        'shot_type': 'lofted', 'zone': 'Long-On',
        'aggression': 0.98, 'wicket_chance': 0.08,
        'note': 'A full toss — the easiest ball of the over to hit straight.',
    },
    {
        'index': 6, 'delivery_type': 'Good length', 'length': 'good length',
        'line': 'outside off', 'bowler_quality': 0.78,
        'shot_type': 'cut', 'zone': 'Third Man',
        'aggression': 0.62, 'wicket_chance': 0.10,
        'note': 'Good length outside off, looking for a top edge to third man.',
    },
]


@dataclass
class OverScenario:
    id: str
    match: dict
    striker: dict
    non_striker: dict
    bowler: dict
    pitch: dict
    previous_over: dict
    shot_zones: List[ShotZone]
    default_field: List[dict]
    ai_field: List[dict]
    fielder_profiles: Dict[str, dict]
    keeper_profile: dict
    delivery_plans: List[dict]
    rules_format: str
    phase: str

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'match': self.match,
            'striker': self.striker,
            'non_striker': self.non_striker,
            'bowler': self.bowler,
            'pitch': self.pitch,
            'previous_over': self.previous_over,
            'shot_zones': [
                {
                    'name': z.name, 'x': round(z.x, 2), 'y': round(z.y, 2),
                    'probability': z.probability, 'is_boundary': z.is_boundary,
                    'is_leg_side': z.is_leg_side,
                }
                for z in self.shot_zones
            ],
            'default_field': self.default_field,
            'ai_field': self.ai_field,
            'fielder_profiles': self.fielder_profiles,
            'keeper_profile': self.keeper_profile,
            'delivery_plans': self.delivery_plans,
            'rules_format': self.rules_format,
            'phase': self.phase,
        }


T20_OVER = OverScenario(
    id='t20-death-over',
    match={
        'competition': 'India vs Australia · T20I',
        'teams': 'India vs Australia',
        'format': 'T20',
        'innings': '2nd innings',
        'score_runs': 148,
        'wickets': 4,
        'over': 18,
        'balls_bowled': 102,
        'target': 190,
        'runs_required': 42,
        'balls_remaining': 18,
        'required_rate': round(42 / 18 * 6, 2),
        'current_rate': round(148 / (102 / 6), 2),
        'overs_limit': 20,
    },
    striker={
        'name': 'G. Maxwell',
        'hand': 'right',
        'style': 'Right-handed aggressive finisher',
        'strengths': [
            'Hits with the spin through deep mid-wicket',
            'Elite bat speed — clears the leg-side boundary at will',
            'Attacks anything short or over-pitched',
        ],
        'weaknesses': [
            'Struggles against a wide yorker outside off',
            'Can be rushed by a well-disguised slower ball',
            'Top-edges the pull when the ball climbs on him',
        ],
        'tendency': 'Leg-side dominant: 68% of his scoring shots go to mid-wicket, square leg or long-on.',
        'form': '34 off 19 balls this innings — striking at 179',
    },
    non_striker={
        'name': 'M. Stoinis',
        'hand': 'left',
        'style': 'Left-handed power hitter',
        'strengths': ['Rotates strike well', 'Strong through cover'],
        'weaknesses': ['Slow starter', 'Rarely clears the deep boundary'],
        'tendency': 'Works the ball into gaps on the off side.',
    },
    bowler={
        'name': 'J. Bumrah',
        'type': 'right-arm-fast',
        'style': 'Right-arm fast bowler',
        'pace': '142–148 km/h',
        'strengths': [
            'Nails the wide yorker under pressure',
            'Deceptive slower ball',
            'Good at cutters into the pitch',
        ],
        'weaknesses': [
            'Over-pitches when he chases swing',
            'Short ball sits up on this flat pitch',
        ],
        'economy': '6.4 this series',
        'overs_left': 1,
    },
    pitch={
        'type': 'Flat',
        'outfield': 'fast',
        'outfield_speed': 1.12,
        'notes': 'Hard, true surface. The ball comes onto the bat and carries. Short square boundaries.',
        'dew': 'Light',
    },
    previous_over={
        'over': 17,
        'runs': 14,
        'wickets': 1,
        'summary': '14 off the over — a six over deep mid-wicket and two fours through cover. The slower ball brought the wicket but the line leaked.',
        'key_moment': 'Fell for the slower ball once, then hit the next one for six.',
    },
    shot_zones=SHOT_ZONES,
    default_field=DEFAULT_FIELD,
    ai_field=AI_FIELD,
    fielder_profiles=FIELDER_PROFILES,
    keeper_profile=KEEPER_PROFILE,
    delivery_plans=DELIVERY_PLANS,
    rules_format='T20',
    phase='non-powerplay',
)


# ── Scenario 2: Powerplay Over 4 (max 2 outside 30-yard circle) ───────────
POWERPLAY_ZONES: List[ShotZone] = [
    ShotZone('Cover (inner)', *point_at(62, 92), 0.22, False, False),
    ShotZone('Point', *point_at(84, 96), 0.16, False, False),
    ShotZone('Third Man', *point_at(130, 192), 0.14, True, False),
    ShotZone('Mid-Wicket (inner)', *point_at(-64, 92), 0.14, False, True),
    ShotZone('Long-Off', *point_at(18, 188), 0.10, True, False),
    ShotZone('Deep Square Leg', *point_at(-82, 194), 0.08, True, True),
    ShotZone('Long-On', *point_at(-18, 188), 0.06, True, True),
    ShotZone('Deep Cover', *point_at(55, 192), 0.05, True, False),
    ShotZone('Deep Mid-Wicket', *point_at(-50, 192), 0.05, True, True),
]

POWERPLAY_DEFAULT_FIELD: List[Dict] = [
    {'id': 'f1', 'x': 375.0, 'y': 375.0, 'position_name': 'Third Man'},          # outside (dist ~177)
    {'id': 'f2', 'x': 72.0, 'y': 220.0, 'position_name': 'Deep Square Leg'},      # outside (dist ~180)
    {'id': 'f3', 'x': 310.0, 'y': 170.0, 'position_name': 'Cover'},              # inside
    {'id': 'f4', 'x': 336.0, 'y': 225.0, 'position_name': 'Point'},              # inside
    {'id': 'f5', 'x': 274.0, 'y': 320.0, 'position_name': 'Slip'},               # inside
    {'id': 'f6', 'x': 220.0, 'y': 155.0, 'position_name': 'Mid-On'},             # inside
    {'id': 'f7', 'x': 280.0, 'y': 155.0, 'position_name': 'Mid-Off'},            # inside
    {'id': 'f8', 'x': 172.0, 'y': 195.0, 'position_name': 'Mid-Wicket'},         # inside
    {'id': 'f9', 'x': 155.0, 'y': 250.0, 'position_name': 'Square Leg'},         # inside
]

POWERPLAY_AI_FIELD: List[Dict] = [
    {'id': 'f1', 'x': 380.0, 'y': 378.0, 'position_name': 'Third Man'},          # outside
    {'id': 'f2', 'x': 68.0, 'y': 222.0, 'position_name': 'Deep Square Leg'},      # outside
    {'id': 'f3', 'x': 308.0, 'y': 176.0, 'position_name': 'Cover'},              # inside
    {'id': 'f4', 'x': 340.0, 'y': 230.0, 'position_name': 'Point'},              # inside
    {'id': 'f5', 'x': 282.0, 'y': 312.0, 'position_name': 'Gully'},              # inside
    {'id': 'f6', 'x': 225.0, 'y': 154.0, 'position_name': 'Mid-On'},             # inside
    {'id': 'f7', 'x': 276.0, 'y': 152.0, 'position_name': 'Mid-Off'},            # inside
    {'id': 'f8', 'x': 175.0, 'y': 185.0, 'position_name': 'Mid-Wicket'},         # inside
    {'id': 'f9', 'x': 160.0, 'y': 248.0, 'position_name': 'Square Leg'},         # inside
]

POWERPLAY_PLANS: List[dict] = [
    {'index': 1, 'delivery_type': 'Outswinger', 'length': 'good length', 'line': 'fourth-stump',
     'bowler_quality': 0.84, 'shot_type': 'drive', 'zone': 'Cover (inner)', 'aggression': 0.68,
     'wicket_chance': 0.14, 'note': 'Shapes away outside off; batter drives on the up through cover.'},
    {'index': 2, 'delivery_type': 'Back of a length', 'length': 'back of a length', 'line': 'outside off',
     'bowler_quality': 0.80, 'shot_type': 'cut', 'zone': 'Point', 'aggression': 0.72,
     'wicket_chance': 0.10, 'note': 'Width offered; slashed hard toward backward point.'},
    {'index': 3, 'delivery_type': 'Late swing', 'length': 'good length', 'line': 'off stump',
     'bowler_quality': 0.88, 'shot_type': 'edge', 'zone': 'Third Man', 'aggression': 0.55,
     'wicket_chance': 0.24, 'note': 'Nips away off the seam — thick outside edge flies toward third man.'},
    {'index': 4, 'delivery_type': 'Full inswinger', 'length': 'full', 'line': 'middle-leg',
     'bowler_quality': 0.78, 'shot_type': 'drive', 'zone': 'Mid-Wicket (inner)', 'aggression': 0.70,
     'wicket_chance': 0.12, 'note': 'Swings into the pads, whipped through mid-wicket inside the ring.'},
    {'index': 5, 'delivery_type': 'Pitched up', 'length': 'full', 'line': 'outside off',
     'bowler_quality': 0.72, 'shot_type': 'lofted', 'zone': 'Long-Off', 'aggression': 0.85,
     'wicket_chance': 0.15, 'note': 'Batter charges down the track to loft over mid-off.'},
    {'index': 6, 'delivery_type': 'Bouncer', 'length': 'short', 'line': 'body',
     'bowler_quality': 0.82, 'shot_type': 'pull', 'zone': 'Deep Square Leg', 'aggression': 0.80,
     'wicket_chance': 0.16, 'note': 'Sharp bumper at the badge, pulled toward the lone leg-side sweeper.'},
]

T20_POWERPLAY = OverScenario(
    id='t20-powerplay',
    match={
        'competition': 'India vs Australia · T20I',
        'teams': 'India vs Australia',
        'format': 'T20',
        'innings': '2nd innings',
        'score_runs': 28,
        'wickets': 1,
        'over': 4,
        'balls_bowled': 18,
        'target': 190,
        'runs_required': 162,
        'balls_remaining': 102,
        'required_rate': round(162 / 102 * 6, 2),
        'current_rate': round(28 / 3, 2),
        'overs_limit': 20,
    },
    striker={
        'name': 'T. Head',
        'hand': 'right',
        'style': 'Aggressive powerplay opener',
        'strengths': ['Cuts hard square of the wicket', 'Attacks pace inside the 30-yard ring'],
        'weaknesses': ['Loose outside fourth stump early', 'Vulnerable to sharp bounce'],
        'tendency': 'Off-side dominant in the powerplay: 62% of shots target cover, point, and third man.',
        'form': '18 off 10 balls',
    },
    non_striker={
        'name': 'M. Marsh',
        'hand': 'right',
        'style': 'Powerplay striker',
        'strengths': ['Strong straight down the ground'],
        'weaknesses': ['Early swing'],
        'tendency': 'Looks to clear mid-on.',
    },
    bowler={
        'name': 'A. Singh',
        'type': 'left-arm-fast',
        'style': 'Left-arm swing bowler',
        'pace': '136–142 km/h',
        'strengths': ['New-ball swing', 'Sharp bouncer'],
        'weaknesses': ['Straying onto the pads'],
        'economy': '7.6 this series',
        'overs_left': 3,
    },
    pitch={
        'type': 'Fresh seam-friendly deck',
        'outfield': 'fast',
        'outfield_speed': 1.10,
        'notes': 'Powerplay restriction: max 2 fielders outside the 30-yard circle.',
        'dew': 'None',
    },
    previous_over={
        'over': 3,
        'runs': 11,
        'wickets': 0,
        'summary': '11 off the over — two boundaries slashed through backward point.',
        'key_moment': 'Wide half-volley punished past cover.',
    },
    shot_zones=POWERPLAY_ZONES,
    default_field=POWERPLAY_DEFAULT_FIELD,
    ai_field=POWERPLAY_AI_FIELD,
    fielder_profiles=FIELDER_PROFILES,
    keeper_profile=KEEPER_PROFILE,
    delivery_plans=POWERPLAY_PLANS,
    rules_format='T20',
    phase='powerplay',
)


# ── Scenario 3: Middle-Overs Spin Choke (Over 11) ─────────────────────────
SPIN_ZONES: List[ShotZone] = [
    ShotZone('Deep Mid-Wicket', *point_at(-52, 198), 0.22, True, True),
    ShotZone('Long-On', *point_at(-15, 196), 0.20, True, True),
    ShotZone('Long-Off', *point_at(16, 196), 0.16, True, False),
    ShotZone('Deep Cover', *point_at(58, 194), 0.12, True, False),
    ShotZone('Deep Square Leg', *point_at(-82, 194), 0.08, True, True),
    ShotZone('Mid-Wicket (inner)', *point_at(-58, 96), 0.08, False, True),
    ShotZone('Cover (inner)', *point_at(56, 98), 0.06, False, False),
    ShotZone('Point', *point_at(82, 102), 0.04, False, False),
    ShotZone('Third Man', *point_at(126, 190), 0.04, True, False),
]

SPIN_PLANS: List[dict] = [
    {'index': 1, 'delivery_type': 'Stock leg-break', 'length': 'good length', 'line': 'middle-off',
     'bowler_quality': 0.86, 'shot_type': 'drive', 'zone': 'Long-Off', 'aggression': 0.65,
     'wicket_chance': 0.12, 'note': 'Tossed up; driven down the ground toward long-off.'},
    {'index': 2, 'delivery_type': 'Googly', 'length': 'good length', 'line': 'off',
     'bowler_quality': 0.90, 'shot_type': 'lofted', 'zone': 'Deep Mid-Wicket', 'aggression': 0.82,
     'wicket_chance': 0.22, 'note': 'Turns sharply back in — slog-swept high toward deep mid-wicket.'},
    {'index': 3, 'delivery_type': 'Slider', 'length': 'full', 'line': 'stumps',
     'bowler_quality': 0.84, 'shot_type': 'drive', 'zone': 'Long-On', 'aggression': 0.60,
     'wicket_chance': 0.10, 'note': 'Skids on; nudged to long-on for a single.'},
    {'index': 4, 'delivery_type': 'Flighted outside off', 'length': 'full', 'line': 'wide-off',
     'bowler_quality': 0.82, 'shot_type': 'drive', 'zone': 'Deep Cover', 'aggression': 0.74,
     'wicket_chance': 0.14, 'note': 'Drifted wide; inside-out drive toward deep cover.'},
    {'index': 5, 'delivery_type': 'Quicker one', 'length': 'short', 'line': 'middle',
     'bowler_quality': 0.80, 'shot_type': 'pull', 'zone': 'Deep Square Leg', 'aggression': 0.76,
     'wicket_chance': 0.15, 'note': 'Slightly short; rocked back and pulled to deep square leg.'},
    {'index': 6, 'delivery_type': 'Ripping leg-break', 'length': 'good length', 'line': 'leg-middle',
     'bowler_quality': 0.92, 'shot_type': 'defensive', 'zone': 'Mid-Wicket (inner)', 'aggression': 0.40,
     'wicket_chance': 0.18, 'note': 'Beaten in flight, soft-handed push into the mid-wicket ring.'},
]

T20_SPIN_CHOKE = OverScenario(
    id='t20-spin-choke',
    match={
        'competition': 'India vs Australia · T20I',
        'teams': 'India vs Australia',
        'format': 'T20',
        'innings': '2nd innings',
        'score_runs': 86,
        'wickets': 3,
        'over': 11,
        'balls_bowled': 60,
        'target': 190,
        'runs_required': 104,
        'balls_remaining': 60,
        'required_rate': round(104 / 60 * 6, 2),
        'current_rate': round(86 / 10, 2),
        'overs_limit': 20,
    },
    striker={
        'name': 'J. Inglis',
        'hand': 'right',
        'style': 'Middle-overs spin hitter',
        'strengths': ['Sweeps spin cleanly', 'Uses feet to get to the pitch'],
        'weaknesses': ['Struggles to pick the wrong-un', 'Top-edges against extra bounce'],
        'tendency': 'Targets the straight V (long-on/long-off) and deep mid-wicket sweep.',
        'form': '22 off 16 balls',
    },
    non_striker={
        'name': 'T. David',
        'hand': 'right',
        'style': 'Power hitter',
        'strengths': ['Long levers down the ground'],
        'weaknesses': ['Early turn'],
        'tendency': 'Looks for straight sixes.',
    },
    bowler={
        'name': 'K. Yadav',
        'type': 'left-arm-wrist-spin',
        'style': 'Left-arm wrist spinner',
        'pace': '82–90 km/h',
        'strengths': ['Disguised googly', 'Sharp drift and dip'],
        'weaknesses': ['Dragged short on leg'],
        'economy': '6.8 this series',
        'overs_left': 3,
    },
    pitch={
        'type': 'Dry turning surface',
        'outfield': 'medium',
        'outfield_speed': 0.98,
        'notes': 'Grip for wrist spin; straight boundaries are long, leg-side sweep needs protection.',
        'dew': 'None',
    },
    previous_over={
        'over': 10,
        'runs': 6,
        'wickets': 1,
        'summary': '6 off the over — Axar choked the singles and forced a miscued sweep.',
        'key_moment': 'Dot-ball pressure built up to a wicket.',
    },
    shot_zones=SPIN_ZONES,
    default_field=DEFAULT_FIELD,
    ai_field=AI_FIELD,
    fielder_profiles=FIELDER_PROFILES,
    keeper_profile=KEEPER_PROFILE,
    delivery_plans=SPIN_PLANS,
    rules_format='T20',
    phase='non-powerplay',
)

OVER_SCENARIOS: Dict[str, OverScenario] = {
    T20_OVER.id: T20_OVER,
    T20_POWERPLAY.id: T20_POWERPLAY,
    T20_SPIN_CHOKE.id: T20_SPIN_CHOKE,
}
