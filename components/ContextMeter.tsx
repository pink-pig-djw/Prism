"use client";

import { ChevronDown, FileText, Loader2, ScrollText } from "lucide-react";
import { useState } from "react";
import { create } from "zustand";
import { buildSystem, summarizeAndContinue } from "@/lib/chat";
import { conversationUsage, estimateTokens, formatTokens, type ContextUsage } from "@/lib/context";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Menu } from "./ui";

/** 用量达到这个比例时提醒用户 */
export const WARN_RATIO = 0.8;

/** 正在总结的对话（同一时间只处理一个） */
const useSummarizing = create<{ convId: string | null; set: (id: string | null) => void }>((set) => ({
  convId: null,
  set: (convId) => set({ convId }),
}));

/** 当前对话的上下文用量；没有对话时返回 null */
export function useContextUsage(): ContextUsage | null {
  // 选择器返回字符串：zustand 用 Object.is 比较，返回新对象会导致每次都重新渲染
  const key = useStore((s) => {
    const conv = s.activeId ? s.conversations[s.activeId] : undefined;
    if (!conv || (!conv.messages.length && !conv.summary)) return null;
    const gpt = conv.gptId ? s.gpts.find((g) => g.id === conv.gptId) : undefined;
    const u = conversationUsage(conv, estimateTokens(buildSystem(gpt, s.settings, conv.summary)));
    return `${u.used}/${u.limit}`;
  });
  if (!key) return null;
  const [used, limit] = key.split("/").map(Number);
  return { used, limit, ratio: used / limit };
}

export function useSummarize() {
  const activeId = useStore((s) => s.activeId);
  const busyId = useSummarizing((s) => s.convId);
  const run = async () => {
    const { toast, openConversation } = useStore.getState();
    if (!activeId || busyId) return;
    useSummarizing.getState().set(activeId);
    toast("正在总结这个对话，请稍候…");
    try {
      const id = await summarizeAndContinue(activeId);
      if (id) {
        openConversation(id);
        toast("已带着摘要开了一个新对话，原对话仍保留在列表里");
      }
    } catch (err) {
      toast(`总结失败：${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      useSummarizing.getState().set(null);
    }
  };
  return { run, busy: busyId !== null && busyId === activeId };
}

function tone(ratio: number) {
  return ratio >= 1 ? "#ef4444" : ratio >= WARN_RATIO ? "#f59e0b" : "currentColor";
}

/** 输入框里的上下文用量圆环，点开查看详情和「总结并开新对话」 */
export function ContextMeter() {
  const usage = useContextUsage();
  const { run, busy } = useSummarize();
  if (!usage) return null;
  const pct = Math.min(100, Math.round(usage.ratio * 100));
  const pctText = usage.ratio > 0 && pct < 1 ? "不到 1%" : `约 ${pct}%`;
  const r = 8;
  const c = 2 * Math.PI * r;

  return (
    <Menu
      side="top"
      align="right"
      className="w-[min(300px,calc(100vw-2rem))]"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          title={`上下文已用${pctText}`}
          aria-label={`上下文已用${pctText}`}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-subtle transition-colors hover:bg-hover hover:text-muted",
            open && "bg-hover",
          )}
        >
          {busy ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
              <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.2" />
              <circle
                cx="10"
                cy="10"
                r={r}
                fill="none"
                stroke={tone(usage.ratio)}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray={`${Math.max(c * 0.04, (c * pct) / 100)} ${c}`}
                transform="rotate(-90 10 10)"
              />
            </svg>
          )}
        </button>
      )}
    >
      {(close) => (
        <div className="cursor-default p-2 text-sm" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-baseline justify-between">
            <span className="font-medium">上下文用量</span>
            <span className="text-xs text-subtle">{pctText}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: usage.ratio >= WARN_RATIO ? tone(usage.ratio) : "#10a37f" }} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            已用约 {formatTokens(usage.used)} token，这个模型大约能读 {formatTokens(usage.limit)} token。每次发消息都会把整个对话重新发给模型，聊得越长越贵，超过上限后就发不出去了。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              close();
              void run();
            }}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-soft px-3 py-2 font-medium transition-colors hover:bg-hover disabled:opacity-60"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <ScrollText size={15} />}
            总结并开新对话
          </button>
          <p className="mt-1.5 text-center text-[11px] text-subtle">会用当前模型生成摘要，原对话保留</p>
        </div>
      )}
    </Menu>
  );
}

/** 用量接近上限时，显示在输入框上方的提醒条 */
export function ContextWarning() {
  const usage = useContextUsage();
  const { run, busy } = useSummarize();
  if (!usage || usage.ratio < WARN_RATIO) return null;
  const over = usage.ratio >= 1;
  return (
    <div
      className={cn(
        "mb-2 flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm",
        over ? "bg-[#ef4444]/10 text-[#b91c1c] dark:text-[#fca5a5]" : "bg-[#f59e0b]/12 text-[#92400e] dark:text-[#fcd34d]",
      )}
    >
      <span className="min-w-0 flex-1 leading-snug">
        {over
          ? "这个对话已经超过模型能读的长度，新消息很可能发送失败。"
          : `这个对话已用掉约 ${Math.round(usage.ratio * 100)}% 的上下文，快到上限了。`}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-main px-3 py-1.5 text-[13px] font-medium text-fg shadow-sm transition-opacity hover:opacity-85 disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <ScrollText size={14} />}
        总结并开新对话
      </button>
    </div>
  );
}

/** 新对话顶部：显示带过来的摘要，可以展开查看 */
export function SummaryCard({ summary }: { summary: { text: string; fromId: string; fromTitle: string } }) {
  const [open, setOpen] = useState(false);
  const openConversation = useStore((s) => s.openConversation);
  const exists = useStore((s) => Boolean(s.conversations[summary.fromId]));
  return (
    <div className="mx-auto w-full max-w-[var(--chat-width)] px-4 sm:px-6">
      <div className="rounded-2xl border border-line bg-soft/50 px-4 py-3">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 text-left text-sm">
          <FileText size={16} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1 text-muted">
            延续自
            {exists ? (
              <span
                role="link"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  openConversation(summary.fromId);
                }}
                className="mx-1 text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg"
              >
                《{summary.fromTitle}》
              </span>
            ) : (
              <span className="mx-1 text-fg">《{summary.fromTitle}》</span>
            )}
            的摘要，模型会参考它继续聊
          </span>
          <ChevronDown size={16} className={cn("shrink-0 text-subtle transition-transform", open && "rotate-180")} />
        </button>
        {open && <div className="chat-text-sm mt-3 whitespace-pre-wrap leading-relaxed text-muted">{summary.text}</div>}
      </div>
    </div>
  );
}
