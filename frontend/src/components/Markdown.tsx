"use client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Renders Markdown from the backend (assistant answers, incident reports). No raw HTML is allowed (react-markdown default). */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-aegis">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target={href?.startsWith("/") ? undefined : "_blank"} rel="noreferrer noopener">{children}</a> }}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
