import React from "react";

/**
 * Safely renders plain text containing single-backtick inline code spans
 * (without dangerouslySetInnerHTML or literal markdown backticks on screen).
 */
export function InlineCodeText({ text, className = "" }: { text: string; className?: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
          return (
            <code
              key={idx}
              className="rounded bg-slate-900/[0.06] px-1 py-0.5 font-mono text-[0.9em] text-slate-900"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
