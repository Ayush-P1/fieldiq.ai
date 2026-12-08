"""
Simple file-backed leaderboard.

The scoring formula is shared by every entry so captains can be compared
fairly. Fielding execution stats are stored for information only — points come
from captain decision quality (see evaluation_engine.evaluate_over).
"""

import json
import os
import threading
import time
import uuid
from typing import Dict, List

_LOCK = threading.RLock()
_DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../data'))
_PATH = os.path.join(_DATA_DIR, 'leaderboard.json')
MAX_ROWS = 100


def _ensure_dir() -> None:
    os.makedirs(_DATA_DIR, exist_ok=True)


def load_rows() -> List[Dict]:
    with _LOCK:
        if not os.path.exists(_PATH):
            return []
        try:
            with open(_PATH, 'r', encoding='utf-8') as fh:
                data = json.load(fh)
            return data if isinstance(data, list) else []
        except (json.JSONDecodeError, OSError):
            return []


def _write(rows: List[Dict]) -> None:
    _ensure_dir()
    tmp = _PATH + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(rows, fh, indent=2)
    os.replace(tmp, _PATH)


def submit(entry: Dict) -> Dict:
    """Add a completed over to the leaderboard and return its ranked position."""
    row = {
        'id': uuid.uuid4().hex[:10],
        'captain': (entry.get('captain') or 'You')[:24],
        'score': int(entry.get('score', 0)),
        'points': int(entry.get('points', 0)),
        'runs_conceded': int(entry.get('runs_conceded', 0)),
        'wickets': int(entry.get('wickets', 0)),
        'expected_runs_prevented': round(float(entry.get('expected_runs_prevented', 0.0)), 2),
        'legal': bool(entry.get('legal', True)),
        'seed': entry.get('seed'),
        'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    }

    with _LOCK:
        rows = load_rows()
        rows.append(row)
        rows.sort(key=lambda r: (-r['points'], r['runs_conceded']))
        rows = rows[:MAX_ROWS]
        _write(rows)
        rank = next((i for i, r in enumerate(rows, start=1) if r['id'] == row['id']), None)

    return {'entry': row, 'rank': rank}


def summary() -> Dict:
    rows = load_rows()
    if not rows:
        return {
            'rows': [],
            'count': 0,
            'best_score': 0,
            'average_score': 0.0,
            'best_points': 0,
            'ai_score': 0,
        }
    return {
        'rows': rows,
        'count': len(rows),
        'best_score': max(r['score'] for r in rows),
        'average_score': round(sum(r['score'] for r in rows) / len(rows), 1),
        'best_points': max(r['points'] for r in rows),
        'ai_score': 0,
    }


def reset() -> None:
    with _LOCK:
        _write([])
