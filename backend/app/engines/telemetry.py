"""
Lightweight in-memory telemetry for FieldIQ FDE observability.
Tracks simulation counts, live webhook ingests, LLM latency, fallback rate,
tool-call usage, and grounding verification checks.
"""

from threading import RLock
from typing import Any, Dict, List


class TelemetryStore:
    def __init__(self) -> None:
        self._lock = RLock()
        self.simulations_total: int = 0
        self.live_ingests_total: int = 0
        self.llm_calls_total: int = 0
        self.llm_fallbacks_total: int = 0
        self.grounding_checks_passed: int = 0
        self.grounding_checks_failed: int = 0
        self.tool_calls_total: int = 0
        self._llm_latencies_ms: List[float] = []

    def record_simulation(self, is_live: bool = False) -> None:
        with self._lock:
            self.simulations_total += 1
            if is_live:
                self.live_ingests_total += 1

    def record_llm(self, latency_ms: float, used_fallback: bool, grounding_ok: bool = True) -> None:
        with self._lock:
            self.llm_calls_total += 1
            if used_fallback:
                self.llm_fallbacks_total += 1
            else:
                self._llm_latencies_ms.append(latency_ms)
                if len(self._llm_latencies_ms) > 100:
                    self._llm_latencies_ms.pop(0)
            if grounding_ok:
                self.grounding_checks_passed += 1
            else:
                self.grounding_checks_failed += 1

    def record_tools(self, count: int) -> None:
        with self._lock:
            self.tool_calls_total += count

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            avg_ms = (
                round(sum(self._llm_latencies_ms) / len(self._llm_latencies_ms), 1)
                if self._llm_latencies_ms
                else 0.0
            )
            return {
                'simulations_total': self.simulations_total,
                'live_ingests_total': self.live_ingests_total,
                'llm_calls_total': self.llm_calls_total,
                'llm_fallbacks_total': self.llm_fallbacks_total,
                'avg_llm_latency_ms': avg_ms,
                'grounding_checks_passed': self.grounding_checks_passed,
                'grounding_checks_failed': self.grounding_checks_failed,
                'tool_calls_total': self.tool_calls_total,
            }


telemetry = TelemetryStore()
