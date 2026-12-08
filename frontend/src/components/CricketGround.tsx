import React, { useRef, useState, useCallback, useEffect } from 'react';
import type { Fielder, Scenario, EvaluationResult } from '../types/field';
import { clampToBoundary, isTooClose, getPositionName } from '../utils/evaluationEngine';
import { SVG_CX, SVG_CY, SVG_BOUNDARY_R, SVG_INNER_R, BOWLER_POSITION, KEEPER_POSITION } from '../data/scenarios';

interface CricketGroundProps {
  fielders: Fielder[];
  onFieldersChange: (fielders: Fielder[]) => void;
  aiFielders?: Fielder[];
  showAIField: boolean;
  evaluation: EvaluationResult | null;
  showHeatmap: boolean;
  scenario: Scenario;
  isLocked: boolean;
  selectedId?: string | null;
  onSelectFielder?: (id: string | null) => void;
  /** Live over simulation overlays (all optional — the Field Lab omits them). */
  ball?: { x: number; y: number; h: number } | null;
  ballTrail?: { x: number; y: number }[];
  fielderMoves?: Record<string, { x: number; y: number }>;
  interceptMarker?: { x: number; y: number; probability: number } | null;
  showBatters?: boolean;
}

const VIEWBOX_SIZE = 500;
const PITCH_W = 16;
const PITCH_H = 74;

export default function CricketGround({
  fielders,
  onFieldersChange,
  aiFielders,
  showAIField,
  evaluation,
  showHeatmap,
  scenario,
  isLocked,
  selectedId: controlledSelectedId,
  onSelectFielder,
  ball = null,
  ballTrail = [],
  fielderMoves = {},
  interceptMarker = null,
  showBatters = false,
}: CricketGroundProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const dragOffset = useRef({ dx: 0, dy: 0 });

  const activeSelectedId = controlledSelectedId !== undefined ? controlledSelectedId : internalSelectedId;

  const handleSelect = (id: string | null) => {
    if (onSelectFielder) {
      onSelectFielder(id);
    } else {
      setInternalSelectedId(id);
    }
  };

  // Convert screen coordinates to SVG coordinates
  const screenToSVG = useCallback((screenX: number, screenY: number): { x: number; y: number } => {
    if (!svgRef.current) return { x: screenX, y: screenY };
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = VIEWBOX_SIZE / rect.width;
    const scaleY = VIEWBOX_SIZE / rect.height;
    return {
      x: (screenX - rect.left) * scaleX,
      y: (screenY - rect.top) * scaleY,
    };
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent, id: string) => {
    if (isLocked) return;
    e.preventDefault();
    e.stopPropagation();
    const svgPos = screenToSVG(e.clientX, e.clientY);
    const fielder = fielders.find(f => f.id === id);
    if (!fielder) return;
    dragOffset.current = { dx: svgPos.x - fielder.x, dy: svgPos.y - fielder.y };
    setDraggingId(id);
    handleSelect(id);
  }, [isLocked, fielders, screenToSVG]);

  const handleTouchStart = useCallback((e: React.TouchEvent, id: string) => {
    if (isLocked) return;
    e.preventDefault();
    const touch = e.touches[0];
    const svgPos = screenToSVG(touch.clientX, touch.clientY);
    const fielder = fielders.find(f => f.id === id);
    if (!fielder) return;
    dragOffset.current = { dx: svgPos.x - fielder.x, dy: svgPos.y - fielder.y };
    setDraggingId(id);
    handleSelect(id);
  }, [isLocked, fielders, screenToSVG]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!draggingId) return;
    const svgPos = screenToSVG(e.clientX, e.clientY);
    const newX = svgPos.x - dragOffset.current.dx;
    const newY = svgPos.y - dragOffset.current.dy;
    const clamped = clampToBoundary(newX, newY);

    // Check for overlap with other fielders
    const others = fielders.filter(f => f.id !== draggingId);
    const tooClose = others.some(f => isTooClose(clamped.x, clamped.y, f.x, f.y));

    if (!tooClose) {
      const posName = getPositionName(clamped.x, clamped.y);
      onFieldersChange(fielders.map(f =>
        f.id === draggingId ? { ...f, x: clamped.x, y: clamped.y, name: posName } : f
      ));
    }
  }, [draggingId, fielders, onFieldersChange, screenToSVG]);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (!draggingId) return;
    e.preventDefault();
    const touch = e.touches[0];
    const svgPos = screenToSVG(touch.clientX, touch.clientY);
    const newX = svgPos.x - dragOffset.current.dx;
    const newY = svgPos.y - dragOffset.current.dy;
    const clamped = clampToBoundary(newX, newY);
    const others = fielders.filter(f => f.id !== draggingId);
    const tooClose = others.some(f => isTooClose(clamped.x, clamped.y, f.x, f.y));
    if (!tooClose) {
      const posName = getPositionName(clamped.x, clamped.y);
      onFieldersChange(fielders.map(f =>
        f.id === draggingId ? { ...f, x: clamped.x, y: clamped.y, name: posName } : f
      ));
    }
  }, [draggingId, fielders, onFieldersChange, screenToSVG]);

  const handleMouseUp = useCallback(() => {
    setDraggingId(null);
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp, handleTouchMove]);

  // Heatmap rendering
  const renderHeatmap = () => {
    if (!showHeatmap || !evaluation) return null;
    return (
      <g className="heatmap-zones" opacity={0.65}>
        {evaluation.zoneScores.map((zs, i) => {
          const zone = scenario.shotZones.find(sz => sz.name === zs.zoneName);
          if (!zone) return null;
          const r = 36 + zone.probability * 85;
          const cov = zs.coverage;
          const shade = Math.round(46 + cov * 150);
          const color = `rgb(${shade},${shade},${shade})`;
          return (
            <circle
              key={i}
              cx={zone.x}
              cy={zone.y}
              r={r}
              fill={color}
              opacity={0.2 + zone.probability * 0.25}
            />
          );
        })}
      </g>
    );
  };

  // Shot probability dots
  const renderShotZones = () => {
    return scenario.shotZones.map((zone, i) => (
      <g key={i} opacity={0.55}>
        <circle
          cx={zone.x}
          cy={zone.y}
          r={5 + zone.probability * 22}
          fill="rgba(250,250,250,0.7)"
          opacity={0.18}
        />
        <circle
          cx={zone.x}
          cy={zone.y}
          r={2}
          fill="var(--field-marker)"
          opacity={0.6}
        />
      </g>
    ));
  };

  const cx = SVG_CX;
  const cy = SVG_CY;
  const br = SVG_BOUNDARY_R;
  const ir = SVG_INNER_R;

  return (
    <div className="relative w-full flex flex-col items-center">
      {/* Stadium outer glow container */}
      <div className="ground-frame relative aspect-square w-full max-w-[680px] rounded-full border p-2">
        <svg
          aria-label="Interactive cricket ground with draggable fielders"
          ref={svgRef}
          viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
          className={`w-full h-full cricket-ground select-none ${draggingId ? 'cursor-grabbing' : ''}`}
          style={{ touchAction: 'none' }}
          onClick={() => handleSelect(null)}
        >
          {/* ── Ground base circle ── */}
          <ellipse cx={cx} cy={cy} rx={br} ry={br} fill="var(--field-outfield)" />

          {/* 30-yard circle */}
          <ellipse cx={cx} cy={cy} rx={ir} ry={ir} fill="var(--field-inner)" />

          {/* ── Cricket fielding sector guides & labels (mirrored by batter hand) ── */}
          {(() => {
            const isLeft = scenario.batterHand === 'left';
            const mx = (x: number) => (isLeft ? 2 * cx - x : x);
            const sectors: { label: string; x: number; y: number }[] = [
              { label: 'LONG-ON', x: 205, y: 58 },
              { label: 'LONG-OFF', x: 295, y: 58 },
              { label: 'DEEP MID-WICKET', x: 96, y: 118 },
              { label: 'DEEP COVER', x: 404, y: 118 },
              { label: 'DEEP SQUARE LEG', x: 56, y: 238 },
              { label: 'DEEP POINT', x: 444, y: 238 },
              { label: 'FINE LEG', x: 112, y: 392 },
              { label: 'THIRD MAN', x: 388, y: 392 },
              { label: 'MID-ON', x: 215, y: 168 },
              { label: 'MID-OFF', x: 285, y: 168 },
              { label: 'MID-WICKET', x: 168, y: 212 },
              { label: 'COVER', x: 332, y: 212 },
              { label: 'SQUARE LEG', x: 160, y: 256 },
              { label: 'POINT', x: 340, y: 256 },
              { label: 'SLIP', x: 286, y: 316 },
            ];
            return (
              <g pointerEvents="none" opacity={0.42}>
                {/* Subtle popping crease / behind-square line */}
                <line
                  x1={cx - br + 12}
                  y1={cy + 5}
                  x2={cx + br - 12}
                  y2={cy + 5}
                  stroke="rgba(250,250,250,0.22)"
                  strokeWidth={0.75}
                  strokeDasharray="2 4"
                />
                {/* Vertical pitch axis */}
                <line
                  x1={cx}
                  y1={cy - br + 12}
                  x2={cx}
                  y2={cy + br - 12}
                  stroke="rgba(250,250,250,0.16)"
                  strokeWidth={0.75}
                  strokeDasharray="2 5"
                />
                <text
                  x={mx(115)}
                  y={cy - 170}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={700}
                  letterSpacing="1.6"
                  fill="rgba(250,250,250,0.45)"
                >
                  LEG SIDE
                </text>
                <text
                  x={mx(385)}
                  y={cy - 170}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={700}
                  letterSpacing="1.6"
                  fill="rgba(250,250,250,0.45)"
                >
                  OFF SIDE
                </text>
                {sectors.map((s) => (
                  <text
                    key={s.label}
                    x={mx(s.x)}
                    y={s.y}
                    textAnchor="middle"
                    fontSize={6.2}
                    fontWeight={600}
                    letterSpacing="0.7"
                    fill="rgba(250,250,250,0.72)"
                  >
                    {s.label}
                  </text>
                ))}
              </g>
            );
          })()}

          {/* ── Heatmap overlay (under players) ── */}
          {renderHeatmap()}

          {/* ── Shot zone visual hints ── */}
          {!showHeatmap && renderShotZones()}

          {/* Boundary */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={br}
            ry={br}
            fill="none"
            stroke="rgba(250,250,250,0.7)"
            strokeWidth={1.5}
          />

          {/* ── Inner fielding circle (30-yard marker) ── */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={ir}
            ry={ir}
            fill="none"
            stroke="var(--field-boundary)"
            strokeWidth={1}
            strokeDasharray="3 4"
            opacity={0.8}
          />
          <text
            x={cx}
            y={cy - ir + 14}
            textAnchor="middle"
            fontSize={7}
            fill="rgba(250,250,250,0.56)"
            letterSpacing="1.2"
            fontWeight="bold"
          >
            30-YARD CIRCLE
          </text>

          {/* ── Pitch Area with realistic markings ── */}
          <rect
            x={cx - PITCH_W / 2}
            y={cy - PITCH_H / 2}
            width={PITCH_W}
            height={PITCH_H}
            rx={2}
            fill="var(--field-pitch)"
            stroke="rgba(9,9,11,0.35)"
            strokeWidth={0.75}
          />

          {/* Batting Crease */}
          <line
            x1={cx - 16}
            y1={cy + PITCH_H / 2 - 12}
            x2={cx + 16}
            y2={cy + PITCH_H / 2 - 12}
            stroke="var(--field-marker)"
            strokeWidth={1.4}
            opacity={0.95}
          />
          {/* Bowling Crease */}
          <line
            x1={cx - 16}
            y1={cy - PITCH_H / 2 + 12}
            x2={cx + 16}
            y2={cy - PITCH_H / 2 + 12}
            stroke="var(--field-marker)"
            strokeWidth={1.4}
            opacity={0.95}
          />

          {/* Stumps Batting End */}
          {[-3.5, 0, 3.5].map((offset, i) => (
            <line
              key={`bstump-${i}`}
              x1={cx + offset}
              y1={cy + PITCH_H / 2 - 12}
              x2={cx + offset}
              y2={cy + PITCH_H / 2 - 2}
              stroke="var(--field-marker)"
              strokeWidth={1.8}
            />
          ))}

          {/* Stumps Bowling End */}
          {[-3.5, 0, 3.5].map((offset, i) => (
            <line
              key={`wstump-${i}`}
              x1={cx + offset}
              y1={cy - PITCH_H / 2 + 2}
              x2={cx + offset}
              y2={cy - PITCH_H / 2 + 12}
              stroke="var(--field-marker)"
              strokeWidth={1.8}
            />
          ))}

          {/* ── Pitch Position Labels ── */}
          {[
            { label: 'FINE LEG', x: cx - 22, y: cy + br - 25, anchor: 'end' },
            { label: 'THIRD MAN', x: cx + 22, y: cy + br - 25, anchor: 'start' },
            { label: 'LONG-ON', x: cx - 75, y: cy + br + 2, anchor: 'middle' },
            { label: 'LONG-OFF', x: cx + 75, y: cy + br + 2, anchor: 'middle' },
            { label: 'MID-WICKET', x: cx - br + 12, y: cy + 18, anchor: 'start' },
            { label: 'COVER', x: cx + br - 12, y: cy + 18, anchor: 'end' },
            { label: 'SQUARE LEG', x: cx - br + 8, y: cy + 60, anchor: 'start' },
            { label: 'POINT', x: cx + br - 8, y: cy + 60, anchor: 'end' },
          ].map(({ label, x, y, anchor }, i) => (
            <text
              key={i}
              x={x}
              y={y}
              textAnchor={anchor as 'start' | 'end' | 'middle'}
              fontSize={7}
              fill="rgba(250,250,250,0.58)"
              fontFamily="sans-serif"
              fontWeight="700"
              letterSpacing="0.65"
            >
              {label}
            </text>
          ))}

          {/* ── Leg / Off side identifiers ── */}
          <g opacity={0.9}>
            <text x={cx - ir - 21} y={cy + 3} textAnchor="middle" fontSize={8} fill="rgba(250,250,250,0.65)" fontWeight="700" letterSpacing="1">
              {scenario.batterHand === 'left' ? 'OFF' : 'LEG'}
            </text>
            <text x={cx + ir + 21} y={cy + 3} textAnchor="middle" fontSize={8} fill="rgba(250,250,250,0.65)" fontWeight="700" letterSpacing="1">
              {scenario.batterHand === 'left' ? 'LEG' : 'OFF'}
            </text>
          </g>

          {/* ── Fixed Bowler Marker ── */}
          <g>
            <circle cx={BOWLER_POSITION.x} cy={BOWLER_POSITION.y} r={10} fill="var(--field-ink)" stroke="var(--field-marker)" strokeWidth={1.5} />
            <text x={BOWLER_POSITION.x} y={BOWLER_POSITION.y + 3.5} textAnchor="middle" fontSize={8} fill="var(--field-marker)" fontWeight="700">B</text>
            <text x={BOWLER_POSITION.x} y={BOWLER_POSITION.y - 15} textAnchor="middle" fontSize={7} fill="rgba(250,250,250,0.72)" fontWeight="600" letterSpacing="0.7">BOWLER</text>
          </g>

          {/* ── Fixed Wicketkeeper Marker ── */}
          <g>
            <circle cx={KEEPER_POSITION.x - 19} cy={KEEPER_POSITION.y + 9} r={9} fill="var(--field-ink)" stroke="var(--field-marker)" strokeWidth={1.5} />
            <text x={KEEPER_POSITION.x - 19} y={KEEPER_POSITION.y + 12} textAnchor="middle" fontSize={8} fill="var(--field-marker)" fontWeight="700">K</text>
          </g>

          {/* ── Ghost AI Recommended Fielders ── */}
          {showAIField && aiFielders && aiFielders.map((af, index) => (
            <g key={`ai-${af.id}`}>
              <circle
                cx={af.x}
                cy={af.y}
                r={14}
                fill="none"
                stroke="rgba(250,250,250,0.72)"
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
              <text x={af.x} y={af.y + 3} textAnchor="middle" fontSize={7} fill="var(--field-marker)" fontWeight="700">
                {index + 1}
              </text>
            </g>
          ))}

          {/* ── Batting side markers (striker / non-striker) ── */}
          {showBatters && (
            <g>
              <circle cx={cx + 18} cy={cy + 30} r={5.5} fill="var(--field-marker)" stroke="var(--field-ink)" strokeWidth={1.4} />
              <text x={cx + 18} y={cy + 32} textAnchor="middle" fontSize={5.5} fill="var(--field-ink)" fontWeight="900">
                S
              </text>
              <circle cx={cx - 14} cy={cy - 26} r={5} fill="var(--field-pitch)" stroke="var(--field-ink)" strokeWidth={1.2} opacity={0.9} />
            </g>
          )}

          {/* ── Ball trajectory trail ── */}
          {ballTrail.length > 1 && (
            <polyline
              points={ballTrail.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="rgba(250,250,250,0.8)"
              strokeWidth={1.6}
              strokeDasharray="3 3"
              opacity={0.75}
              strokeLinecap="round"
            />
          )}

          {/* ── Interception marker ── */}
          {interceptMarker && (
            <g>
              <circle
                cx={interceptMarker.x}
                cy={interceptMarker.y}
                r={9 + (1 - interceptMarker.probability) * 12}
                fill="none"
                stroke={interceptMarker.probability > 0.55 ? 'var(--field-marker)' : 'var(--field-muted)'}
                strokeWidth={1.6}
                strokeDasharray="2 2"
                opacity={0.85}
              />
              <g>
                <line
                  x1={interceptMarker.x - 4}
                  y1={interceptMarker.y}
                  x2={interceptMarker.x + 4}
                  y2={interceptMarker.y}
                  stroke="var(--field-marker)"
                  strokeWidth={0.9}
                />
                <line
                  x1={interceptMarker.x}
                  y1={interceptMarker.y - 4}
                  x2={interceptMarker.x}
                  y2={interceptMarker.y + 4}
                  stroke="var(--field-marker)"
                  strokeWidth={0.9}
                />
              </g>
            </g>
          )}

          {/* ── Ball in flight ── */}
          {ball && (
            <g>
              <ellipse
                cx={ball.x + 1}
                cy={ball.y + 3}
                rx={3.4}
                ry={1.6}
                fill="rgba(0,0,0,0.45)"
              />
              <circle
                cx={ball.x}
                cy={ball.y - ball.h * 3}
                r={4.6 - ball.h * 1.8}
                fill="var(--field-marker)"
                stroke="var(--field-ink)"
                strokeWidth={1}
              />
            </g>
          )}

          {/* ── 9 User Draggable Fielders ── */}
          {fielders.map(fielder => {
            const isDragging = draggingId === fielder.id;
            const isSelected = activeSelectedId === fielder.id;
            const move = fielderMoves[fielder.id];
            const px = move ? move.x : fielder.x;
            const py = move ? move.y : fielder.y;
            return (
              <g
                key={fielder.id}
                style={{ cursor: isLocked ? 'default' : 'grab' }}
                onMouseDown={e => handleMouseDown(e, fielder.id)}
                onTouchStart={e => handleTouchStart(e, fielder.id)}
              >
                <title>{fielder.name}</title>
                {/* Oversized invisible hit area so fielders are easy to grab on touch screens */}
                <circle cx={px} cy={py} r={26} fill="transparent" style={{ pointerEvents: 'all' }} />
                {/* Selection ring pulsing */}
                {isSelected && <circle cx={px} cy={py} r={17} fill="none" stroke="rgba(250,250,250,0.7)" strokeWidth={1.5} />}
                {/* Numbered field marker */}
                <circle
                  cx={px}
                  cy={py}
                  r={11.5}
                  fill="var(--field-marker)"
                  stroke="var(--field-ink)"
                  strokeWidth={isDragging ? 2 : 1}
                />
                {/* Number */}
                <text
                  x={px}
                  y={py + 3.5}
                  textAnchor="middle"
                  fontSize={9}
                  fill="var(--field-ink)"
                  fontWeight="900"
                  fontFamily="var(--font-mono)"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {fielder.id.replace('f', '')}
                </text>

                {/* Dynamic Position label */}
                {(isSelected || isDragging) ? (
                  <g>
                    <rect
                      x={px - 32}
                      y={py - 31}
                      width={64}
                      height={15}
                      rx={4}
                      fill="var(--mono-panel)"
                      stroke="var(--field-marker)"
                      strokeWidth={1}
                    />
                    <text
                      x={px}
                      y={py - 20}
                      textAnchor="middle"
                      fontSize={7.5}
                      fill="var(--field-marker)"
                      fontWeight="bold"
                    >
                      {fielder.name}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* ── Lock state badge on canvas ── */}
          {isLocked && (
            <g>
              <text x={cx} y={cy - br - 8} textAnchor="middle" fontSize={8} fill="var(--field-marker)" fontWeight="600" letterSpacing="0.8">
                FIELD LOCKED
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Legend below the ground */}
      <div className="ground-legend mt-3 flex items-center justify-center gap-4 text-xs flex-wrap px-1 py-2">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full border" style={{ backgroundColor: 'var(--field-marker)', borderColor: 'var(--field-ink)' }}></div>
          <span className="text-slate-300 font-medium text-[11px]">Fielders (1-9)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full border" style={{ backgroundColor: 'var(--field-ink)', borderColor: 'var(--field-marker)' }}></div>
          <span className="text-slate-300 font-medium text-[11px]">Bowler</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full border" style={{ backgroundColor: 'var(--field-ink)', borderColor: 'var(--field-marker)' }}></div>
          <span className="text-slate-300 font-medium text-[11px]">Keeper</span>
        </div>
        {showAIField && (
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full border border-slate-300 border-dashed"></div>
            <span className="text-slate-300 font-medium text-[11px]">Optimal overlay</span>
          </div>
        )}
        {showHeatmap && (
          <div className="flex items-center gap-2 pl-1 border-l border-slate-700">
            <span className="text-slate-200 text-xs">●</span><span className="text-slate-300 text-[11px]">Covered</span>
            <span className="text-slate-500 text-xs">●</span><span className="text-slate-300 text-[11px]">Exposed</span>
          </div>
        )}
      </div>
    </div>
  );
}
