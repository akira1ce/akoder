import type { Activity, TaskStatus, TurnChanges } from '../../../../shared/workbench.ts';
import type { AssistantReply, ConversationRow, FlatConversationRow, ReplyPart, ToolGroup } from '../types.ts';

export function latestTurnChanges(entries: readonly Activity[]): TurnChanges | undefined {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index];
    if (entry.role === 'changes') return entry;
    if (entry.role === 'user') return undefined;
  }
}

export function groupToolCalls(entries: readonly Activity[], status: TaskStatus): FlatConversationRow[] {
  const lastPrompt = status === 'running' || status === 'waiting' ? entries.findLastIndex((item) => item.role === 'user') : entries.length;
  const rows: FlatConversationRow[] = [];
  let group: ToolGroup | undefined;
  let groupIndex = 0;
  for (const [index, item] of entries.entries()) {
    if (item.role !== 'tool') {
      if (item.role === 'user') group = undefined;
      rows.push(item);
      continue;
    }
    if (group) {
      group.tools.push(item);
      rows.splice(groupIndex, 1);
    } else {
      group = { id: item.id, role: 'tools', active: index > lastPrompt, tools: [item] };
    }
    groupIndex = rows.length;
    rows.push(group);
  }
  return rows;
}

/** One user turn's assistant steps become one visible reply with one footer and branch target. */
export function groupConversation(entries: readonly Activity[], status: TaskStatus): ConversationRow[] {
  const rows: ConversationRow[] = [];
  let parts: ReplyPart[] = [];
  let turnId: string | undefined;

  function flush() {
    if (!parts.length) return;
    const first = parts[0]!;
    const replies = parts.filter((part): part is Extract<ReplyPart, { role: 'assistant' }> => part.role === 'assistant');
    const last = replies.at(-1);
    const usage = replies.findLast((part) => part.usage)?.usage;
    const reply: AssistantReply = {
      id: `${turnId ?? first.id}-reply`,
      role: 'reply',
      parts,
      text: replies.map((part) => part.text).join('\n\n'),
      ...(last?.at && { at: last.at }),
      ...(usage && { usage }),
      ...(last && { entryId: last.id }),
    };
    rows.push(reply);
    parts = [];
    turnId = undefined;
  }

  for (const row of groupToolCalls(entries, status)) {
    if (row.role === 'user') {
      flush();
      turnId = row.id;
      rows.push(row);
    } else if (row.role === 'changes') {
      flush();
      rows.push(row);
    } else {
      parts.push(row);
    }
  }
  flush();
  return rows;
}
