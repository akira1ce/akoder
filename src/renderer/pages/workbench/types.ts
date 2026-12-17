import type { Activity, TurnUsage } from '../../../shared/workbench.ts';

export type Selection = { kind: 'session'; id: string } | { kind: 'workspace'; path: string };

export interface FileReference {
  name: string;
  path: string;
}

export type ComposerPart = string | FileReference;

export interface Draft {
  parts: ComposerPart[];
  pending: 'send' | 'cancel' | 'model' | 'compact' | 'paste' | null;
  sendingRevision?: number;
  error: string | null;
}

export type ToolActivity = Extract<Activity, { role: 'tool' }>;
export type AssistantTextActivity = Extract<Activity, { role: 'assistant' }>;
export type AssistantStatusActivity = Extract<Activity, { role: 'assistant-status' }>;

export interface ToolGroup {
  id: string;
  role: 'tools';
  tools: [ToolActivity, ...ToolActivity[]];
  active: boolean;
}

export type ReplyPart = AssistantTextActivity | AssistantStatusActivity | ToolGroup;

export interface AssistantReply {
  id: string;
  role: 'reply';
  parts: ReplyPart[];
  /** Assistant text only, joined for copying. */
  text: string;
  at?: number;
  usage?: TurnUsage;
  /** Last assistant entry in the turn, for branching after the whole turn. */
  entryId?: string;
}

export type FlatConversationRow = Exclude<Activity, ToolActivity> | ToolGroup;
export type ConversationRow = Extract<Activity, { role: 'user' | 'changes' }> | AssistantReply;
