import { create } from 'zustand';
import type { ProviderView } from '../../../shared/providers.ts';

export const useSettings = create<{ providers: ProviderView[] }>()(() => ({ providers: [] }));

export function setProviders(providers: ProviderView[]) {
  useSettings.setState({ providers });
}

export function upsertProvider(provider: ProviderView) {
  useSettings.setState(({ providers }) => ({
    providers: providers.some((item) => item.id === provider.id)
      ? providers.map((item) => (item.id === provider.id ? provider : item))
      : [...providers, provider],
  }));
}

export function removeProvider(id: string) {
  useSettings.setState(({ providers }) => ({ providers: providers.filter((item) => item.id !== id) }));
}
