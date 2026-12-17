import * as DropdownMenu from '@animate-ui/react/primitives/radix-ui/dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import type { ModelRef, ProviderView } from '../../../../shared/providers.ts';

interface ModelPickerProps {
  providers: ProviderView[];
  value: ModelRef | null;
  label: string;
  disabled: boolean;
  onChange: (model: ModelRef) => void;
}

export function ModelPicker({ providers, value, label, disabled, onChange }: ModelPickerProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled}
        aria-label={value ? `选择模型，当前为${label}` : '选择模型'}
        title={label}
        className="enabled:hover:bg-accent-soft inline-flex max-w-60 min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium disabled:opacity-55"
      >
        <span className="truncate">{label}</span>
        <ChevronDown size={13} className="text-muted shrink-0" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          className="border-line bg-canvas z-50 max-h-(--radix-dropdown-menu-content-available-height) w-72 max-w-(--radix-dropdown-menu-content-available-width) overflow-y-auto overscroll-contain rounded-xl border p-1 shadow-lg outline-none"
        >
          <DropdownMenu.RadioGroup value={value ? JSON.stringify([value.providerId, value.modelId]) : ''}>
            {providers.map(
              (provider) =>
                provider.configured && (
                  <DropdownMenu.Group
                    key={provider.id}
                    aria-label={provider.name}
                    className="not-first:border-line not-first:mt-1 not-first:border-t"
                  >
                    <DropdownMenu.Label className="text-muted truncate px-2 pt-2 pb-1 text-xs font-medium" title={provider.name}>
                      {provider.name}
                    </DropdownMenu.Label>
                    {provider.models.map((item) => (
                      <DropdownMenu.RadioItem
                        key={item.id}
                        value={JSON.stringify([provider.id, item.id])}
                        textValue={item.name}
                        onSelect={() => onChange({ providerId: provider.id, modelId: item.id })}
                        className="data-highlighted:bg-accent-soft flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none"
                      >
                        <span className="min-w-0 flex-1" title={item.id}>
                          <span className="block truncate">{item.name}</span>
                          {item.name !== item.id && <code className="text-muted block truncate text-xs">{item.id}</code>}
                        </span>
                        <DropdownMenu.ItemIndicator className="shrink-0">
                          <Check size={14} />
                        </DropdownMenu.ItemIndicator>
                      </DropdownMenu.RadioItem>
                    ))}
                  </DropdownMenu.Group>
                )
            )}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
