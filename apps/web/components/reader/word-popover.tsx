"use client";

import { useEffect, useRef, useState } from "react";
import type { VocabEntry } from "@buildspeak/types";
import type { WordLookup } from "@/lib/content";
import { useVocab } from "@/lib/vocab-store";
import { track } from "@/lib/analytics";

export interface PopoverPayload {
  surface: string;
  key: string;
  /** Anchor position relative to viewport (will be combined with scrollY for absolute placement). */
  rect: DOMRect;
  sentence: string;
  articleId: string;
  articleTitle: string;
}

const POPOVER_W = 320;

export function WordPopover({
  payload,
  onClose,
  wordEntry,
}: {
  payload: PopoverPayload;
  onClose: () => void;
  wordEntry: WordLookup | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const has = useVocab((s) => s.has(payload.key));
  const add = useVocab((s) => s.add);
  const remove = useVocab((s) => s.remove);
  const [pos, setPos] = useState({ left: 0, top: 0, mobile: false });
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    track("word_clicked", {
      word: payload.key,
      surface: payload.surface,
      has_ipa: Boolean(wordEntry?.ipa),
      has_definition: Boolean(wordEntry?.zh),
      already_in_vocab: has,
      article_id: payload.articleId,
    });
    const isMobile = window.innerWidth < 768;
    if (isMobile) {
      setPos({ left: 0, top: window.scrollY + window.innerHeight - 320, mobile: true });
      return;
    }
    let left = payload.rect.left + window.scrollX + payload.rect.width / 2 - POPOVER_W / 2;
    left = Math.max(16, Math.min(window.innerWidth - POPOVER_W - 16, left));
    let top = payload.rect.bottom + window.scrollY + 10;
    setPos({ left, top, mobile: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload]);

  useEffect(() => {
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [onClose]);

  function speak() {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    track("tts_played", { kind: "word", word: payload.key });
    const utter = new SpeechSynthesisUtterance(payload.surface);
    utter.lang = "en-US";
    utter.rate = 0.95;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }

  function toggleVocab() {
    if (has) {
      track("vocab_removed", { word: payload.key, source: "popover" });
      remove(payload.key);
      return;
    }
    const entry: VocabEntry = {
      key: payload.key,
      surface: payload.surface,
      ipa: wordEntry?.ipa,
      zh: wordEntry?.zh,
      context: {
        sentence: payload.sentence,
        articleId: payload.articleId,
        articleTitle: payload.articleTitle,
      },
      addedAt: Date.now(),
    };
    add(entry);
    track("vocab_added", {
      word: payload.key,
      has_ipa: Boolean(wordEntry?.ipa),
      has_definition: Boolean(wordEntry?.zh),
      article_id: payload.articleId,
    });
    setJustAdded(true);
    window.setTimeout(() => onClose(), 600);
  }

  // Split the Chinese gloss into atoms if separated by `;` or `；`.
  const defs = (wordEntry?.zh ?? "").split(/[;；]/).map((s) => s.trim()).filter(Boolean);

  return (
    <>
      <div className="popover-overlay" data-open="true" onClick={onClose} />
      <div
        ref={ref}
        className="word-popover"
        style={pos.mobile ? undefined : { left: pos.left, top: pos.top }}
        role="dialog"
        aria-modal="true"
      >
        <div className="word-popover-head">
          <div className="word-popover-head-row">
            <span className="word-popover-word">{payload.surface}</span>
            <button
              type="button"
              className="word-popover-close"
              onClick={onClose}
              aria-label="关闭"
            >
              ×
            </button>
          </div>
          <div className="word-popover-head-row">
            {wordEntry?.ipa && (
              <span className="word-popover-ipa">{wordEntry.ipa}</span>
            )}
            <button
              type="button"
              className="word-popover-speak"
              onClick={speak}
              aria-label="朗读"
              title="朗读"
            >
              ♪
            </button>
          </div>
        </div>
        {defs.length > 0 ? (
          <ul className="word-popover-defs">
            {defs.map((d, i) => (
              <li key={i}>
                {defs.length > 1 ? `${i + 1}. ` : ""}
                {d}
              </li>
            ))}
          </ul>
        ) : (
          <p
            className="word-popover-defs"
            style={{ color: "var(--color-ink-mute)", fontStyle: "italic" }}
          >
            （暂无释义）
          </p>
        )}
        <div className="word-popover-context">
          “…
          <HighlightedSentence sentence={payload.sentence} surface={payload.surface} />
          …”
        </div>
        <button
          type="button"
          className="word-popover-cta"
          data-state={justAdded ? "just-added" : has ? "in" : "out"}
          onClick={toggleVocab}
        >
          {justAdded ? (
            <>
              ✓ <span className="vocab-zh">已加入</span>
            </>
          ) : has ? (
            <>
              ✓ <span className="vocab-zh">已加入生词本 · 点击移除</span>
            </>
          ) : (
            <>
              + <span className="vocab-zh">加入生词本</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}

function HighlightedSentence({
  sentence,
  surface,
}: {
  sentence: string;
  surface: string;
}) {
  if (!surface) return <>{sentence}</>;
  const escaped = surface.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b${escaped}\\b`, "gi");
  const parts: Array<{ text: string; hit: boolean }> = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sentence)) !== null) {
    if (m.index > lastIdx) {
      parts.push({ text: sentence.slice(lastIdx, m.index), hit: false });
    }
    parts.push({ text: m[0], hit: true });
    lastIdx = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (lastIdx < sentence.length) {
    parts.push({ text: sentence.slice(lastIdx), hit: false });
  }
  if (parts.length === 0) return <>{sentence}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="word-popover-context-mark">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
