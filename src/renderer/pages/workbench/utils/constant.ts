import type { TaskStatus } from '../../../../shared/workbench.ts';
import type { Draft } from '../types.ts';

export const emptyDraft: Draft = { parts: [], pending: null, error: null };

export const taskStatus = {
  idle: { label: '就绪', dot: 'bg-muted/70' },
  running: { label: '运行中', dot: 'bg-accent' },
  waiting: { label: '待确认', dot: 'bg-warning' },
  error: { label: '出错', dot: 'bg-danger' },
} satisfies Record<TaskStatus, { label: string; dot: string }>;

export const toolName = new Map([
  ['read', '读取文件'],
  ['write', '写入文件'],
  ['edit', '编辑文件'],
  ['delete', '删除文件'],
  ['move', '移动文件'],
  ['bash', '执行命令'],
  ['git', 'Git 查询'],
  ['grep', '搜索内容'],
  ['find', '查找文件'],
  ['ls', '列出目录'],
]);

export const toolStatus = {
  running: { label: '进行中', color: 'text-accent' },
  done: { label: '完成', color: 'text-positive' },
  error: { label: '未完成', color: 'text-danger' },
};
