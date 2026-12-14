"use client";

import { Sparkles } from "lucide-react";
import { MODEL_ICON_SVGS } from "@/lib/model-icon-svgs";
import { cn } from "@/lib/utils";

/** 按模型名（以及「deepseek/」这样的厂商前缀）匹配图标，先匹配到的优先 */
const RULES: [RegExp, string][] = [
  [/claude|anthropic/, "claude-color"],
  [/deepseek/, "deepseek-color"],
  [/qwen|qwq|tongyi/, "qwen-color"],
  [/gemma/, "gemma-color"],
  [/gemini|google/, "gemini-color"],
  [/kimi/, "kimi-color"],
  [/moonshot/, "moonshot"],
  [/glm|zhipu|z-ai/, "zhipu-color"],
  [/doubao|bytedance|seed-/, "doubao-color"],
  [/grok|x-ai|xai/, "grok"],
  [/mistral|mixtral|codestral|magistral|pixtral|ministral/, "mistral-color"],
  [/llama|meta-/, "meta-color"],
  [/minimax|abab/, "minimax-color"],
  [/hunyuan|tencent/, "hunyuan-color"],
  [/ernie|wenxin|baidu/, "wenxin-color"],
  [/(^|\/)yi-/, "yi-color"],
  [/baichuan/, "baichuan-color"],
  [/step-|stepfun/, "stepfun-color"],
  [/spark|xunfei|iflytek/, "spark-color"],
  [/(^|\/)(gpt|o\d|chatgpt|codex|davinci)|openai/, "openai"],
];

export function modelIconKey(model: string): string | null {
  const id = model.toLowerCase();
  return RULES.find(([re]) => re.test(id))?.[1] ?? null;
}

/** 模型的官方图标；认不出来的模型显示一个通用图标 */
export function ModelIcon({ model, size = 16, className }: { model: string; size?: number; className?: string }) {
  const key = modelIconKey(model);
  if (!key) return <Sparkles size={size} className={cn("shrink-0", className)} />;
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size, fontSize: size }}
      // 内容是打包进应用的固定 SVG，不来自用户或网络
      dangerouslySetInnerHTML={{ __html: MODEL_ICON_SVGS[key] }}
    />
  );
}
