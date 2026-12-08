"""
Scripted replay and external feed adapter for FieldIQ.

In a production deployment, this module bridges external ball-by-ball feeds
(Sportradar, Opta, Cricsheet webhooks) into the deterministic FieldIQ engine.
For the prototype demo, the adapter streams a fixed T20 death-over replay. Its recorded
runs and wickets are retained while field placement is evaluated against modeled paths.
"""

from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Optional


@dataclass(frozen=True)
class LiveBallEvent:
    index: int
    delivery_type: str
    length: str
    line: str
    zone: str
    shot_type: str
    aggression: float
    bowler_quality: float
    wicket_chance: float
    actual_runs: int
    actual_wicket: bool
    note: str
    actual_wicket_type: str = ''
    feed_source: str = 'scripted-replay-v1'

    def to_delivery_plan(self) -> Dict[str, Any]:
        return {
            'index': self.index,
            'delivery_type': self.delivery_type,
            'length': self.length,
            'line': self.line,
            'zone': self.zone,
            'shot_type': self.shot_type,
            'aggression': self.aggression,
            'bowler_quality': self.bowler_quality,
            'wicket_chance': self.wicket_chance,
            'note': self.note,
            'actual_runs': self.actual_runs,
            'actual_wicket': self.actual_wicket,
            'actual_wicket_type': self.actual_wicket_type,
            'feed_source': self.feed_source,
        }


# Scripted six-ball T20 death-over replay (Over 18) for the challenge demo
LIVE_OVER_FEED: List[LiveBallEvent] = [
    LiveBallEvent(
        index=1,
        delivery_type='Wide yorker',
        length='yorker',
        line='wide-off',
        zone='Deep Cover',
        shot_type='drive',
        aggression=0.72,
        bowler_quality=0.86,
        wicket_chance=0.05,
        actual_runs=1,
        actual_wicket=False,
        note='REPLAY: Full outside off, squeezed out to deep cover for a single.',
    ),
    LiveBallEvent(
        index=2,
        delivery_type='Slower bouncer',
        length='short',
        line='body',
        zone='Deep Square Leg',
        shot_type='pull',
        aggression=0.88,
        bowler_quality=0.74,
        wicket_chance=0.14,
        actual_runs=4,
        actual_wicket=False,
        note='REPLAY: Dug in short, pulled hard behind/square on the leg side.',
    ),
    LiveBallEvent(
        index=3,
        delivery_type='Full toss on pads',
        length='full-toss',
        line='leg',
        zone='Deep Mid-Wicket',
        shot_type='lofted',
        aggression=0.95,
        bowler_quality=0.52,
        wicket_chance=0.08,
        actual_runs=6,
        actual_wicket=False,
        note='REPLAY: Missed the yorker, whipped high toward deep mid-wicket!',
    ),
    LiveBallEvent(
        index=4,
        delivery_type='Off-cutter',
        length='good',
        line='off',
        zone='Long-Off',
        shot_type='lofted',
        aggression=0.84,
        bowler_quality=0.88,
        wicket_chance=0.22,
        actual_runs=0,
        actual_wicket=True,
        note='REPLAY: Pace off into the pitch — miscued straight down long-off!',
    ),
    LiveBallEvent(
        index=5,
        delivery_type='Hard length',
        length='good',
        line='fourth-stump',
        zone='Third Man',
        shot_type='edge',
        aggression=0.68,
        bowler_quality=0.82,
        wicket_chance=0.16,
        actual_runs=4,
        actual_wicket=False,
        note='REPLAY: Thick outside edge flying past the keeper toward third man.',
    ),
    LiveBallEvent(
        index=6,
        delivery_type='Pinpoint yorker',
        length='yorker',
        line='middle-leg',
        zone='Long-On',
        shot_type='drive',
        aggression=0.78,
        bowler_quality=0.91,
        wicket_chance=0.10,
        actual_runs=1,
        actual_wicket=False,
        note='REPLAY: Base of middle stump, jammed down to long-on to close the over.',
    ),
]


class LiveFeedAdapter:
    """Adapter converting external or replayed match events into engine delivery plans."""

    def __init__(self, feed_id: str = 'scripted-replay-v1', events: Optional[List[LiveBallEvent]] = None):
        self.feed_id = feed_id
        self.events = events or LIVE_OVER_FEED

    @classmethod
    def from_external_payload(
        cls,
        raw_events: List[Dict[str, Any]],
        valid_zones: List[str],
        feed_id: str = 'external-webhook',
    ) -> 'LiveFeedAdapter':
        """Normalize messy third-party ball-by-ball JSON into engine delivery plans."""
        zone_lookup = {z.lower(): z for z in valid_zones}
        default_zone = valid_zones[0] if valid_zones else 'Deep Mid-Wicket'
        normalized: List[LiveBallEvent] = []

        latest_by_index: Dict[int, Dict[str, Any]] = {}
        revision_by_index: Dict[int, int] = {}
        for idx, raw in enumerate(raw_events, start=1):
            try:
                event_index = int(raw.get('index', idx))
                revision = int(raw.get('revision', 0))
            except (TypeError, ValueError):
                continue
            if event_index < 1 or event_index > 6:
                continue
            if event_index in latest_by_index and revision < revision_by_index[event_index]:
                continue
            # When revisions tie, the newest payload supersedes the previous one.
            latest_by_index[event_index] = raw
            revision_by_index[event_index] = revision

        for idx, raw in sorted(latest_by_index.items()):
            raw_zone = str(raw.get('zone') or raw.get('shot_zone') or default_zone).strip()
            zone = zone_lookup.get(raw_zone.lower())
            if not zone:
                zone = next((v for k, v in zone_lookup.items() if raw_zone.lower() in k), default_zone)

            shot_type = str(raw.get('shot_type') or raw.get('shot') or 'drive').strip().lower()
            if shot_type not in ('defensive', 'drive', 'cut', 'pull', 'lofted', 'edge'):
                shot_type = 'drive'

            runs = int(raw.get('actual_runs', raw.get('runs_scored', raw.get('runs', 1))))
            is_wicket = bool(raw.get('actual_wicket', raw.get('is_wicket', raw.get('wicket', False))))

            normalized.append(
                LiveBallEvent(
                    index=idx,
                    delivery_type=str(raw.get('delivery_type') or raw.get('bowler_delivery') or 'Good length'),
                    length=str(raw.get('length') or 'good'),
                    line=str(raw.get('line') or 'off'),
                    zone=zone,
                    shot_type=shot_type,
                    aggression=float(raw.get('aggression', 0.75)),
                    bowler_quality=float(raw.get('bowler_quality', 0.80)),
                    wicket_chance=float(raw.get('wicket_chance', 0.20 if is_wicket else 0.08)),
                    actual_runs=runs,
                    actual_wicket=is_wicket,
                    actual_wicket_type=str(raw.get('wicket_type') or 'Recorded replay wicket') if is_wicket else '',
                    note=str(raw.get('note') or raw.get('commentary') or f'WEBHOOK BALL {idx}: {runs} run(s) to {zone}.'),
                    feed_source=feed_id,
                )
            )
        return cls(feed_id=feed_id, events=normalized)

    def get_delivery_plans(self) -> List[Dict[str, Any]]:
        return [ev.to_delivery_plan() for ev in self.events]

    def describe(self) -> Dict[str, Any]:
        return {
            'feed_id': self.feed_id,
            'balls': len(self.events),
            'events': [asdict(ev) for ev in self.events],
        }
