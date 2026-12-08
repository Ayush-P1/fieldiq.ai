import React, { useState } from 'react';
import { Bot, Send, Sparkles, Wrench } from 'lucide-react';
import { Card, CardBody, CardHead, Chip } from './ui';
import { chatOver } from '../services/overApi';
import type { FieldPoint, OverChatTurn, StrikerHand, SuggestedMove } from '../types/over';

interface ChatMessage extends OverChatTurn {
  id: string;
  toolsUsed?: string[];
  suggestedMoves?: SuggestedMove[];
  isLlm?: boolean;
}

const QUICK_PROMPTS = [
  'What if I move f5 to Deep Square Leg?',
  'Compare my field with the AI',
  'Is my current field legal?',
];

export function OverCaptainChat({
  scenarioId = 't20-death-over',
  fielders,
  strikerHand,
  seed,
  onApplyMoves,
}: {
  scenarioId?: string;
  fielders: FieldPoint[];
  strikerHand: StrikerHand;
  seed: number;
  onApplyMoves?: (moves: SuggestedMove[]) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'intro',
      role: 'captain',
      content: 'Ask me any "what-if" move, legality check, or AI comparison — I verify every number against the simulation engine.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await chatOver({
        scenario_id: scenarioId,
        fielders,
        striker_hand: strikerHand,
        seed,
        message: trimmed,
        conversation_history: nextHistory
          .filter((m) => m.id !== 'intro')
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content })),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `c-${Date.now()}`,
          role: 'captain',
          content: res.reply,
          toolsUsed: res.tools_used,
          suggestedMoves: res.suggested_moves,
          isLlm: res.is_llm_generated,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'captain',
          content: 'Could not reach the AI Captain endpoint. Check that the backend is running.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <Card className="border-violet-900/40">
      <CardHead
        title="Ask Captain (Tools)"
        icon={<Bot size={13} className="text-violet-300" />}
        sub="Engine-verified what-if copilot"
        action={<Chip tone="violet">AI</Chip>}
      />
      <CardBody className="space-y-2.5">
        <div className="flex flex-wrap gap-1">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void sendMessage(q)}
              className="rounded-md border border-slate-700/80 bg-panel-2 px-2 py-1 text-left text-[10px] text-slate-300 transition hover:border-violet-600/60 hover:text-slate-100 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-inner p-2 text-[11px] leading-relaxed ${
                m.role === 'user'
                  ? 'ml-4 border border-slate-700/60 bg-slate-800/70 text-slate-100'
                  : 'mr-2 border border-violet-900/40 bg-violet-950/20 text-slate-200'
              }`}
            >
              <p>{m.content}</p>
              {m.toolsUsed && m.toolsUsed.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <Wrench size={10} className="text-violet-400" />
                  {m.toolsUsed.map((t) => (
                    <span
                      key={t}
                      className="rounded bg-violet-950/60 px-1.5 py-0.5 font-mono text-[9px] text-violet-300"
                    >
                      {t}
                    </span>
                  ))}
                  {m.isLlm && (
                    <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-400">
                      <Sparkles size={9} /> Gemini
                    </span>
                  )}
                </div>
              )}
              {m.suggestedMoves && m.suggestedMoves.length > 0 && onApplyMoves && (
                <button
                  type="button"
                  onClick={() => onApplyMoves(m.suggestedMoves!)}
                  className="btn btn-primary mt-2 w-full py-1 text-[10px]"
                >
                  Apply {m.suggestedMoves[0].fielder_name || m.suggestedMoves[0].fielder_id} →{' '}
                  {m.suggestedMoves[0].target_zone}
                </button>
              )}
            </div>
          ))}
          {loading && (
            <div className="animate-pulse rounded-inner border border-violet-900/30 bg-violet-950/15 p-2 text-[11px] text-violet-300">
              Running engine tools…
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a what-if question…"
            disabled={loading}
            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-700 bg-panel-2 px-2.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn btn-primary h-8 px-2.5 disabled:opacity-40"
            aria-label="Send question"
          >
            <Send size={12} />
          </button>
        </form>
      </CardBody>
    </Card>
  );
}
