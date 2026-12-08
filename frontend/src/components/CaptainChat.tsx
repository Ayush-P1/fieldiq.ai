import React, { useState, useRef, useEffect } from 'react';
import type { ChatMessage, Scenario, Fielder, EvaluationResult } from '../types/field';
import { sendChatMessage } from '../services/api';
import { MessageSquare, Send } from 'lucide-react';

interface CaptainChatProps {
  scenario: Scenario;
  fielders: Fielder[];
  evaluation: EvaluationResult | null;
}

const SUGGESTED_QUESTIONS = [
  'Why is my score low?',
  'What is the biggest risk?',
  'Why recommend long-on?',
  'How to set field vs left-hander?',
  'What are exposed zones?',
];

export default function CaptainChat({ scenario, fielders, evaluation }: CaptainChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'captain',
      content: `Welcome, Captain. Ask about your field placement, exposed zones, or tactical decisions for "${scenario.name}".`,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Reset welcome message when scenario changes
  useEffect(() => {
    setMessages([{
      id: 'welcome',
      role: 'captain',
      content: `Scenario switched to "${scenario.name}". ${scenario.description} Ask me anything about your field!`,
      timestamp: new Date(),
    }]);
  }, [scenario.id]);

  const sendMessage = async (text: string) => {
    if (!text.trim() || isLoading) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text.trim(),
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const reply = await sendChatMessage(scenario, text.trim(), fielders, evaluation, messages);
      const captainMsg: ChatMessage = {
        id: `c-${Date.now()}`,
        role: 'captain',
        content: reply,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, captainMsg]);
    } catch (e) {
      setMessages(prev => [...prev, {
        id: `err-${Date.now()}`,
        role: 'captain',
        content: 'Sorry, I\'m having trouble responding right now. Please try again.',
        timestamp: new Date(),
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <div className="flex h-[460px] flex-col overflow-hidden rounded-card border border-slate-800/90 bg-panel shadow-card panel-fade">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10">
            <MessageSquare size={14} className="text-emerald-400" />
          </div>
          <h2 className="card-title truncate">Ask the Captain</h2>
          <span className="chip chip-slate">Match context</span>
        </div>
        <div className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-400" />
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {messages.map(msg => (
          <div
            key={msg.id}
            className={`chat-bubble flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-xs rounded-xl px-3 py-2 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-green-600/30 text-slate-200 border border-green-700/40 ml-6'
                  : 'bg-slate-700/60 text-slate-300 border border-slate-600/40 mr-6'
              }`}
            >
              {msg.role === 'captain' && (
                <p className="text-slate-300 font-semibold text-xs mb-0.5">Captain</p>
              )}
              {msg.content}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start chat-bubble">
            <div className="bg-slate-700/60 border border-slate-600/40 rounded-xl px-3 py-2 text-xs">
              <p className="text-slate-300 font-semibold mb-0.5">Captain</p>
              <div className="flex gap-1">
                {[0, 1, 2].map(i => (
                  <div
                    key={i}
                    className="w-1.5 h-1.5 rounded-full bg-slate-400 ai-thinking"
                    style={{ animationDelay: `${i * 0.2}s` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Suggested questions */}
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2">
        {SUGGESTED_QUESTIONS.map((q, i) => (
          <button
            key={i}
            onClick={() => sendMessage(q)}
            disabled={isLoading}
            className="shrink-0 rounded-full border border-slate-700/70 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-400 transition-colors hover:bg-slate-700/70 hover:text-slate-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input */}
      <div className="px-3 pb-3 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your field…"
          disabled={isLoading}
          className="h-9 flex-1 rounded-lg border border-slate-700/80 bg-panel-2 px-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none disabled:opacity-60"
        />
        <button
          onClick={() => sendMessage(input)}
          disabled={!input.trim() || isLoading}
          className="btn btn-primary size-9 shrink-0"
        >
          <Send size={13} className="text-white" />
        </button>
      </div>
    </div>
  );
}
