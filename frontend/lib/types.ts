/**
 * TypeScript types for Kivviq dashboard.
 * Matches the backend API response schemas exactly.
 */

export type RunStatus = 'running' | 'success' | 'error';

export type EventType =
  | 'LLM_CALL'
  | 'TOOL_CALL'
  | 'USER_INPUT'
  | 'OUTPUT'
  | 'ERROR';

export interface Run {
  id: string;
  name: string;
  status: RunStatus;
  run_metadata: Record<string, unknown> | null;
  started_at: string;
  ended_at: string | null;
  error_message: string | null;
  created_at: string;
}

export interface RunEvent {
  id: string;
  type: EventType;
  name: string;
  payload: Record<string, unknown> | null;
  timestamp: string;
}

export interface RunSummary {
  total_events: number;
  llm_calls: number;
  tool_calls: number;
  errors: number;
  duration_ms: number | null;
}

export interface RunDetail {
  id: string;
  name: string;
  status: RunStatus;
  run_metadata: Record<string, unknown> | null;
  started_at: string;
  ended_at: string | null;
  error_message: string | null;
  created_at: string;
  summary: RunSummary;
  events: RunEvent[];
}

export interface RunListResponse {
  runs: Run[];
  total: number;
}