"use client";

import { Check, ChevronDown, Settings2 } from "lucide-react";
import { providerModels, providerReady, useStore } from "@/lib/store";
import type { ModelRef, ProviderId } from "@/lib/types";
import { cn, prettyModel, PROVIDER_LABEL } from "@/lib/utils";
import { ModelIcon } from "./ModelIcon";
import { Menu, MenuItem } from "./ui";

/** 当前要用的模型：已有对话用对话自己的模型；新对话里，GPT 指定了模型就用 GPT 的，否则用默认模型 */
export function useCurrentModel(): ModelRef {
  const convModel = useStore((s) => (s.activeId ? s.conversations[s.activeId]?.model : undefined));
  const gptModel = useStore((s) => {
    const gptId = s.activeId ? s.conversations[s.activeId]?.gptId : s.draftGptId;
    return gptId ? s.gpts.find((g) => g.id === gptId)?.model : undefined;
  });
  const defaultModel = useStore((s) => s.settings.defaultModel);
  return convModel ?? gptModel ?? defaultModel;
}

/** 按钮里空间有限，去掉「deepseek/」这样的厂商前缀（菜单里仍显示完整名称） */
function shortName(model: string) {
  return prettyModel(model.slice(model.lastIndexOf("/") + 1));
}

export function ModelPicker({ value }: { value: ModelRef }) {
  const settings = useStore((s) => s.settings);
  const server = useStore((s) => s.serverConfig);
  const setModel = useStore((s) => s.setModel);
  const openSettings = useStore((s) => s.openSettings);
  const providers: ProviderId[] = ["anthropic", "openai"];

  return (
    <Menu
      side="top"
      className="w-[min(360px,calc(100vw-2rem))]"
      wrapperClassName="min-w-0 sm:relative"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          title={`切换模型（当前：${value.model}）`}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
          className={cn(
            "flex h-9 max-w-full min-w-0 items-center gap-1 rounded-full px-2.5 text-sm text-muted transition-colors hover:bg-hover hover:text-fg",
            open && "bg-hover text-fg",
          )}
        >
          <ModelIcon model={value.model} size={16} />
          <span className="min-w-0 truncate">{shortName(value.model)}</span>
          <ChevronDown size={15} className="shrink-0 text-subtle" />
        </button>
      )}
    >
      {(close) => (
        // 选择模型时不要触发输入框的点击（否则手机上会弹出键盘）
        <div className="scroll-thin max-h-[60vh] cursor-default overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          {providers.map((provider) => {
            const ready = providerReady(provider, settings, server);
            const models = providerModels(provider, settings, server);
            return (
              <div key={provider} className="mb-1 last:mb-0">
                <div className="flex items-center justify-between px-3 pt-2 pb-1">
                  <span className="text-xs font-medium text-subtle">{PROVIDER_LABEL[provider]}</span>
                  {!ready && <span className="rounded-full bg-soft px-2 py-0.5 text-[11px] text-subtle">未配置</span>}
                </div>
                {models.length === 0 && <p className="px-3 py-1.5 text-sm text-subtle">还没有添加模型</p>}
                {models.map((model) => {
                  const selected = value.provider === provider && value.model === model;
                  return (
                    <MenuItem
                      key={model}
                      icon={<ModelIcon model={model} size={16} />}
                      onClick={() => {
                        setModel({ provider, model });
                        close();
                      }}
                      className={cn(!ready && "opacity-60")}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block break-all">{prettyModel(model)}</span>
                        {prettyModel(model) !== model && <span className="block break-all text-xs text-subtle">{model}</span>}
                      </span>
                      {selected && <Check size={16} className="shrink-0" />}
                    </MenuItem>
                  );
                })}
              </div>
            );
          })}
          <div className="my-1 h-px bg-line" />
          <MenuItem
            icon={<Settings2 size={16} />}
            onClick={() => {
              close();
              openSettings("models");
            }}
          >
            管理模型与 API Key
          </MenuItem>
        </div>
      )}
    </Menu>
  );
}
