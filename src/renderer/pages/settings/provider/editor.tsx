import * as Dialog from '@animate-ui/react/primitives/radix-ui/dialog';
import * as Select from '@animate-ui/react/primitives/radix-ui/select';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useImperativeHandle, useRef, useState, type Ref, type SubmitEvent } from 'react';
import {
  clientPresets,
  codexUserAgent,
  providerApis,
  type ClientPreset,
  type ProviderApi,
  type ProviderView,
} from '../../../../shared/providers.ts';
import type { WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';
import { upsertProvider } from '../store.ts';

interface ProviderEditorContext {
  provider?: ProviderView;
}

export interface ProviderEditorHandle {
  handleOpen(context: ProviderEditorContext): void;
}

type SaveState = { kind: 'idle' | 'saving' } | { kind: 'error'; message: string };

const apiLabels = {
  'openai-completions': 'OpenAI Chat Completions',
  'openai-responses': 'OpenAI Responses',
  'anthropic-messages': 'Anthropic Messages',
} satisfies Record<ProviderApi, string>;

const clientLabels = {
  default: '默认（pi）',
  codex: 'Codex CLI',
} satisfies Record<ClientPreset, string>;

const fieldClassName = 'min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted';
const modelColumns = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2';

function providerDraft(provider?: ProviderView) {
  return {
    name: provider?.name ?? '',
    baseUrl: provider?.baseUrl ?? '',
    website: provider?.website ?? '',
    api: provider?.api ?? providerApis[0],
    apiKey: '',
    client: provider?.client?.preset ?? ('default' as ClientPreset),
    userAgent: provider?.client?.userAgent ?? codexUserAgent,
    models: provider?.models.map((item, rowId) => ({
      ...item,
      rowId,
      name: item.name === item.id ? '' : item.name,
    })) ?? [{ rowId: 0, id: '', name: '' }],
  };
}

interface ProviderEditorProps {
  api: WorkbenchApi;
  ref: Ref<ProviderEditorHandle>;
}

export function ProviderEditor({ api, ref }: ProviderEditorProps) {
  const [selection, setSelection] = useState<ProviderEditorContext | null>(null);
  const [draft, setDraft] = useState(() => providerDraft());
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const nextRowId = useRef(0);
  const provider = selection?.provider;
  const saving = saveState.kind === 'saving';
  const keepsKey = provider?.configured && URL.parse(provider.baseUrl)?.origin === URL.parse(draft.baseUrl.trim())?.origin;

  useImperativeHandle(
    ref,
    () => ({
      handleOpen(context) {
        const initial = providerDraft(context.provider);
        nextRowId.current = initial.models.length;
        setDraft(initial);
        setSaveState({ kind: 'idle' });
        setSelection(context);
      },
    }),
    []
  );

  function close() {
    setSelection(null);
    setDraft(providerDraft());
    setSaveState({ kind: 'idle' });
  }

  function updateDraft(updates: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...updates }));
    if (saveState.kind === 'error') setSaveState({ kind: 'idle' });
  }

  function updateModel(rowId: number, field: 'id' | 'name', value: string) {
    updateDraft({ models: draft.models.map((item) => (item.rowId === rowId ? { ...item, [field]: value } : item)) });
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const apiKey = draft.apiKey.trim();
    setSaveState({ kind: 'saving' });
    try {
      const saved = await api.saveProvider({
        id: provider?.id,
        name: draft.name.trim(),
        baseUrl: draft.baseUrl.trim(),
        ...(draft.website.trim() && { website: draft.website.trim() }),
        api: draft.api,
        ...(apiKey && { apiKey }),
        client:
          draft.client === 'codex'
            ? { preset: 'codex' as const, ...(draft.userAgent.trim() !== codexUserAgent && { userAgent: draft.userAgent.trim() }) }
            : { preset: 'default' as const },
        models: draft.models.map(({ rowId: _rowId, ...item }) => ({
          ...item,
          id: item.id.trim(),
          name: item.name.trim() || item.id.trim(),
        })),
      });
      upsertProvider(saved);
      close();
    } catch (cause) {
      setSaveState({ kind: 'error', message: errorText(cause, '无法保存供应商。') });
    }
  }

  return (
    <Dialog.Root
      open={selection !== null}
      onOpenChange={(next) => {
        if (!next && !saving) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="bg-overlay fixed inset-0 z-20" />
        <Dialog.Content
          aria-modal="true"
          className="border-line bg-canvas fixed inset-0 z-30 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border p-4 shadow-xl sm:p-6"
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-base font-semibold">{provider ? '编辑供应商' : '添加供应商'}</Dialog.Title>
            {provider && (
              <span className={`shrink-0 text-xs ${provider.configured ? 'text-positive' : 'text-muted'}`}>
                {provider.configured ? '密钥已配置' : '未配置密钥'}
              </span>
            )}
          </div>
          <Dialog.Description className="sr-only">设置供应商的连接信息和可用模型。</Dialog.Description>
          <form className="mt-5" onSubmit={save}>
            <fieldset disabled={saving} className="min-w-0 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                  供应商名称
                  <input
                    className={fieldClassName}
                    value={draft.name}
                    onChange={(event) => updateDraft({ name: event.target.value })}
                    required
                  />
                </label>
                <div className="grid min-w-0 gap-1.5">
                  <label htmlFor="provider-api" className="text-sm font-medium">
                    API 格式
                  </label>
                  <Select.Root
                    value={draft.api}
                    disabled={saving}
                    onValueChange={(value) => {
                      const api = providerApis.find((item) => item === value);
                      if (api) updateDraft({ api });
                    }}
                  >
                    <Select.Trigger
                      id="provider-api"
                      className={`${fieldClassName} enabled:hover:bg-surface flex items-center justify-between gap-2 text-left`}
                    >
                      <span className="truncate">
                        <Select.Value>{apiLabels[draft.api]}</Select.Value>
                      </span>
                      <Select.Icon asChild>
                        <ChevronDown size={15} className="text-muted shrink-0" />
                      </Select.Icon>
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Content
                        position="popper"
                        align="start"
                        sideOffset={4}
                        className="border-line bg-canvas z-50 min-w-(--radix-select-trigger-width) rounded-lg border p-1 shadow-lg"
                      >
                        <Select.Viewport>
                          {providerApis.map((item) => (
                            <Select.Item
                              key={item}
                              value={item}
                              className="data-highlighted:bg-surface flex cursor-default items-center justify-between gap-3 rounded-md px-2.5 py-2 text-sm outline-none"
                            >
                              <Select.ItemText>{apiLabels[item]}</Select.ItemText>
                              <Select.ItemIndicator>
                                <Check size={14} />
                              </Select.ItemIndicator>
                            </Select.Item>
                          ))}
                        </Select.Viewport>
                      </Select.Content>
                    </Select.Portal>
                  </Select.Root>
                </div>
              </div>
              <label className="grid gap-1.5 text-sm font-medium">
                Base URL
                <input
                  type="url"
                  spellCheck={false}
                  className={`${fieldClassName} font-mono`}
                  placeholder="https://api.example.com/v1"
                  value={draft.baseUrl}
                  onChange={(event) => updateDraft({ baseUrl: event.target.value })}
                  required
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                官网地址
                <input
                  type="url"
                  spellCheck={false}
                  className={`${fieldClassName} font-mono`}
                  placeholder="https://example.com"
                  value={draft.website}
                  onChange={(event) => updateDraft({ website: event.target.value })}
                />
              </label>
              <div className="grid gap-1.5">
                <label htmlFor="provider-client" className="text-sm font-medium">
                  客户端身份
                </label>
                <Select.Root
                  value={draft.client}
                  disabled={saving}
                  onValueChange={(value) => {
                    const client = clientPresets.find((item) => item === value);
                    if (client) updateDraft({ client });
                  }}
                >
                  <Select.Trigger
                    id="provider-client"
                    className={`${fieldClassName} enabled:hover:bg-surface flex items-center justify-between gap-2 text-left`}
                  >
                    <span className="truncate">
                      <Select.Value>{clientLabels[draft.client]}</Select.Value>
                    </span>
                    <Select.Icon asChild>
                      <ChevronDown size={15} className="text-muted shrink-0" />
                    </Select.Icon>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Content
                      position="popper"
                      align="start"
                      sideOffset={4}
                      className="border-line bg-canvas z-50 min-w-(--radix-select-trigger-width) rounded-lg border p-1 shadow-lg"
                    >
                      <Select.Viewport>
                        {clientPresets.map((item) => (
                          <Select.Item
                            key={item}
                            value={item}
                            className="data-highlighted:bg-surface flex cursor-default items-center justify-between gap-3 rounded-md px-2.5 py-2 text-sm outline-none"
                          >
                            <Select.ItemText>{clientLabels[item]}</Select.ItemText>
                            <Select.ItemIndicator>
                              <Check size={14} />
                            </Select.ItemIndicator>
                          </Select.Item>
                        ))}
                      </Select.Viewport>
                    </Select.Content>
                  </Select.Portal>
                </Select.Root>
                {draft.client === 'codex' && (
                  <>
                    <label htmlFor="provider-user-agent" className="text-muted mt-1 text-xs font-medium">
                      User-Agent
                    </label>
                    <input
                      id="provider-user-agent"
                      spellCheck={false}
                      autoCapitalize="none"
                      autoComplete="off"
                      className={`${fieldClassName} font-mono`}
                      value={draft.userAgent}
                      onChange={(event) => updateDraft({ userAgent: event.target.value })}
                      required
                    />
                  </>
                )}
                <p className="text-muted text-xs leading-5">
                  {draft.client === 'codex'
                    ? '请求会以 Codex CLI 的 User-Agent 发出，供只接受该客户端的接口使用。中转若校验具体版本，改上面的值即可。'
                    : '请求以 pi 的 User-Agent 发出。中转站只接受 Codex 客户端时，切到 Codex CLI。'}
                </p>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="provider-api-key" className="text-sm font-medium">
                  API Key
                </label>
                <input
                  id="provider-api-key"
                  type="password"
                  aria-describedby={provider?.configured ? 'provider-key-hint' : undefined}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  className={`${fieldClassName} font-mono`}
                  value={draft.apiKey}
                  onChange={(event) => updateDraft({ apiKey: event.target.value })}
                  required={!keepsKey}
                />
                {provider?.configured && (
                  <p id="provider-key-hint" className="text-muted text-xs leading-5">
                    {keepsKey ? '留空保留已保存的密钥。' : '更改服务器地址后，请重新输入 API Key。'}
                  </p>
                )}
              </div>
              <div className="border-line space-y-2 border-t pt-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold">模型</h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Plus className="size-3.5" />}
                    className="text-xs"
                    onClick={() => {
                      const rowId = nextRowId.current++;
                      updateDraft({ models: [...draft.models, { rowId, id: '', name: '' }] });
                    }}
                  >
                    添加模型
                  </Button>
                </div>
                <div aria-hidden="true" className={`${modelColumns} text-muted text-xs`}>
                  <span>模型 ID</span>
                  <span>显示名称（可选）</span>
                </div>
                <ul className="space-y-2">
                  {draft.models.map((item, index) => (
                    <li key={item.rowId} className={modelColumns}>
                      <input
                        aria-label={`模型 ${index + 1} ID`}
                        className={`${fieldClassName} font-mono`}
                        spellCheck={false}
                        value={item.id}
                        onChange={(event) => updateModel(item.rowId, 'id', event.target.value)}
                        required
                      />
                      <input
                        aria-label={`模型 ${index + 1} 显示名称（可选）`}
                        className={fieldClassName}
                        placeholder="默认使用模型 ID"
                        value={item.name}
                        onChange={(event) => updateModel(item.rowId, 'name', event.target.value)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<X />}
                        className="text-muted"
                        aria-label={`移除模型 ${index + 1}`}
                        title="移除模型"
                        disabled={draft.models.length === 1}
                        onClick={() => updateDraft({ models: draft.models.filter((model) => model.rowId !== item.rowId) })}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </fieldset>
            {saveState.kind === 'error' && (
              <p role="alert" className="text-danger mt-4 text-sm wrap-anywhere">
                {saveState.message}
              </p>
            )}
            <div className="border-line mt-5 flex items-center justify-end gap-3 border-t pt-4">
              <Button asChild variant="outline">
                <Dialog.Close disabled={saving}>取消</Dialog.Close>
              </Button>
              <Button htmlType="submit" disabled={saving}>
                {saving ? '保存中…' : '保存供应商'}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
