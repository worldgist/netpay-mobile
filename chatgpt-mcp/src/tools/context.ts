import type { AuthedSession } from "../oauth/tokens.js";

export type ToolContext = {
  session: AuthedSession;
  ip?: string | null;
};

export function naira(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function toolError(message: string, extra?: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
    structuredContent: { success: false, error: message, ...extra },
  };
}

export function toolOk(params: {
  text: string;
  structured: Record<string, unknown>;
  widgetUri?: string;
}) {
  return {
    content: [{ type: "text" as const, text: params.text }],
    structuredContent: params.structured,
        _meta: params.widgetUri
      ? {
          "openai/outputTemplate": params.widgetUri,
          "openai/widgetAccessible": true,
          "openai/resultCanProduceWidget": true,
          ui: { resourceUri: params.widgetUri, visibility: ["model", "app"] },
        }
      : undefined,
  };
}
