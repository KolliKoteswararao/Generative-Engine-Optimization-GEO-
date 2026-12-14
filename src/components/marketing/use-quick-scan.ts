"use client";

import { useCallback, useReducer, useRef } from "react";
import type { ScanAnswerEvent, ScanEvent, ScanResultEvent, ScanStartEvent } from "@/lib/geo/scan-events";

export type ScanPhase = "idle" | "scanning" | "done" | "error";

export interface ScanStep {
  id: string;
  label: string;
  status: "running" | "done";
}

export interface ScanState {
  phase: ScanPhase;
  start?: ScanStartEvent;
  steps: ScanStep[];
  answers: ScanAnswerEvent[];
  result?: ScanResultEvent;
  error?: string;
  fieldErrors: Partial<Record<"brand" | "website" | "keyword", string>>;
  startedAt?: number;
}

type Action =
  | { type: "begin" }
  | { type: "event"; event: ScanEvent }
  | { type: "fail"; message: string; field?: string }
  | { type: "reset" };

const initial: ScanState = { phase: "idle", steps: [], answers: [], fieldErrors: {} };

function reducer(state: ScanState, action: Action): ScanState {
  switch (action.type) {
    case "begin":
      return { ...initial, phase: "scanning", startedAt: performance.now() };
    case "reset":
      return initial;
    case "fail": {
      const field = action.field as keyof ScanState["fieldErrors"] | undefined;
      if (field && ["brand", "website", "keyword"].includes(field)) {
        return { ...initial, fieldErrors: { [field]: action.message } };
      }
      return { ...state, phase: "error", error: action.message };
    }
    case "event": {
      const e = action.event;
      switch (e.type) {
        case "start":
          return { ...state, start: e };
        case "step": {
          const exists = state.steps.some((s) => s.id === e.id);
          const steps = exists
            ? state.steps.map((s) => (s.id === e.id ? { id: e.id, label: e.label, status: e.status } : s))
            : [...state.steps, { id: e.id, label: e.label, status: e.status }];
          return { ...state, steps };
        }
        case "answer":
          return { ...state, answers: [...state.answers, e] };
        case "result":
          return { ...state, phase: "done", result: e };
        case "error":
          return { ...state, phase: "error", error: e.message };
      }
    }
  }
}

export interface ScanInput {
  brand: string;
  website: string;
  keyword: string;
}

export function useQuickScan() {
  const [state, dispatch] = useReducer(reducer, initial);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (input: ScanInput) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    dispatch({ type: "begin" });

    try {
      const res = await fetch("/api/public-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string; field?: string } | null;
        dispatch({ type: "fail", message: body?.error ?? "The scan couldn't start. Try again.", field: body?.field });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const event = JSON.parse(line) as ScanEvent;
          if (event.type === "result" || event.type === "error") finished = true;
          dispatch({ type: "event", event });
        }
      }
      if (!finished) dispatch({ type: "fail", message: "The scan stopped before finishing. Run it again." });
    } catch (err) {
      if (controller.signal.aborted) return;
      dispatch({ type: "fail", message: "We lost the connection during the scan. Check your network and run it again." });
      console.error(err);
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    dispatch({ type: "reset" });
  }, []);

  return { state, run, reset };
}
