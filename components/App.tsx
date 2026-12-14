"use client";

import { useEffect, useState } from "react";
import { installLocalApi } from "@/lib/native/local-api";
import { TARGET } from "@/lib/platform";
import { CHAT_WIDTHS, FONT_FAMILIES, FONT_SIZES } from "@/lib/defaults";
import { useStore } from "@/lib/store";
import type { ServerConfig } from "@/lib/types";
import { ChatView } from "./ChatView";
import { GptEditor } from "./GptEditor";
import { GptExplore } from "./GptExplore";
import { ConfirmDialog, SearchDialog, Toaster } from "./Overlays";
import { SettingsDialog } from "./SettingsDialog";
import { Sidebar } from "./Sidebar";

// 安卓版没有服务端，/api 请求在 WebView 内处理；必须在任何请求发出之前安装
if (TARGET === "mobile" && typeof window !== "undefined") installLocalApi();

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#212121" : "#ffffff");
    };
    apply();
    try {
      localStorage.setItem("prism-theme", theme);
    } catch {
      // 无痕模式下可能无法写入
    }
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

/** 聊天记录存在 IndexedDB 里，读取是异步的；读完之前不显示界面，避免先闪一下空白的对话列表 */
function useHydrated() {
  const [hydrated, setHydrated] = useState(() => useStore.persist.hasHydrated());
  useEffect(() => {
    const unsub = useStore.persist.onFinishHydration(() => setHydrated(true));
    setHydrated(useStore.persist.hasHydrated());
    return unsub;
  }, []);
  return hydrated;
}

/** 字号、对话宽度、字体：写到根元素的 CSS 变量上 */
function useReadingPrefs() {
  const size = useStore((s) => s.settings.fontSize);
  const width = useStore((s) => s.settings.chatWidth);
  const family = useStore((s) => s.settings.fontFamily);
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--chat-font", `${FONT_SIZES[size] ?? 16}px`);
    root.setProperty("--chat-width", CHAT_WIDTHS[width] ?? CHAT_WIDTHS.standard);
    root.setProperty("--chat-font-family", FONT_FAMILIES[family] ?? FONT_FAMILIES.default);
  }, [size, width, family]);
}

export default function App() {
  const view = useStore((s) => s.view);
  const hydrated = useHydrated();
  useTheme();
  useReadingPrefs();

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json() as Promise<ServerConfig>)
      .then((config) => useStore.getState().setServerConfig(config))
      .catch(() =>
        useStore.getState().setServerConfig({
          accessCodeRequired: false,
          providers: { openai: { serverKey: false, models: [] }, anthropic: { serverKey: false, models: [] } },
        }),
      );

    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        useStore.getState().newChat();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useStore.getState().setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);

    if (TARGET === "web" && "serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (TARGET === "mobile") void import("@/lib/native/mobile").then((m) => m.setupMobileShell());
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!hydrated) return <div className="h-dvh bg-main" />;

  return (
    <div className="flex h-dvh overflow-hidden bg-main pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-fg">
      <Sidebar />
      <main className="relative min-w-0 flex-1">{view === "gpts" ? <GptExplore /> : <ChatView />}</main>
      <SettingsDialog />
      <GptEditor />
      <SearchDialog />
      <ConfirmDialog />
      <Toaster />
    </div>
  );
}
