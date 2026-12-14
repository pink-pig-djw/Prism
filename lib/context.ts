/**
 * 上下文用量：估算一个对话发给模型时大约占多少 token，以及模型的上下文窗口有多大。
 *
 * - 模型接口返回了实际用量（usage）时，以最近一次的实际值为准，再加上之后新增内容的估算；
 * - 没有实际值时，按字数估算：中日韩文字约 1 个 token / 字，其他文字约 4 个字符 / token；
 * - 上下文窗口按模型名粗略对应，认不出的模型按 128K 计算，所以显示的都是「约」。
 */
import type { Conversation, Message } from "./types";

const CJK = /[　-〿぀-ヿ㐀-䶿一-鿿가-힯＀-￯]/g;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const cjk = text.match(CJK)?.length ?? 0;
  return Math.ceil(cjk + (text.length - cjk) / 4);
}

/** 一张图片大约 1600 token（长边压缩到 1568px 后的上限） */
const IMAGE_TOKENS = 1600;

function messageTokens(m: Message): number {
  let n = estimateTokens(m.content) + 4;
  n += (m.images?.length ?? 0) * IMAGE_TOKENS;
  // 文件只记录了提取出的文字长度；按中文计算，宁可估高一点
  for (const f of m.files ?? []) n += f.chars;
  return n;
}

const K = 1000;

/** 常见模型的上下文窗口（token），按顺序匹配 */
const WINDOWS: [RegExp, number][] = [
  [/claude-(3|instant|2)|claude-haiku-4|claude-(opus|sonnet)-4(-[0-5])?($|-\d{8}|@)/, 200 * K],
  [/claude|gemini|gpt-4\.1|qwen.*(turbo|plus|long|-1m)|minimax/, 1000 * K],
  [/gpt-5|codex/, 400 * K],
  [/(^|\/)o[1-9]|gpt-4o|gpt-4-turbo/, 128 * K],
  [/kimi|grok|qwen3/, 256 * K],
  [/glm-(4\.[5-9]|5)/, 200 * K],
];
const DEFAULT_WINDOW = 128 * K;

export function contextWindow(model: string): number {
  const id = model.toLowerCase();
  return WINDOWS.find(([re]) => re.test(id))?.[1] ?? DEFAULT_WINDOW;
}

export interface ContextUsage {
  /** 已用 token（约） */
  used: number;
  /** 上下文窗口（约） */
  limit: number;
  /** 0～1，可能超过 1 */
  ratio: number;
}

/** 系统提示（含自定义指令、摘要）的估算值另外传入 */
export function conversationUsage(conv: Conversation, systemTokens = 0): ContextUsage {
  const msgs = conv.messages.filter((m) => m.status !== "error");
  let used = 0;
  let start = 0;
  // 找到最近一条带实际用量的回答：它的输入 + 输出就是到那时为止的真实长度
  for (let i = msgs.length - 1; i >= 0; i--) {
    const u = msgs[i].usage;
    if (u && u.input > 0) {
      used = u.input + u.output;
      start = i + 1;
      break;
    }
  }
  if (start === 0) used = systemTokens + estimateTokens(conv.summary?.text ?? "");
  for (const m of msgs.slice(start)) used += messageTokens(m);
  const limit = contextWindow(conv.model.model);
  return { used, limit, ratio: used / limit };
}

/** 12345 → 「1.2 万」，999 → 「999」 */
export function formatTokens(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(n >= 100_000 ? 0 : 1)} 万`;
  return String(Math.round(n));
}
