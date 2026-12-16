import type { EmitFn } from './types';

const INTERNAL_KEY_PREFIX = '__sr_';
const SENSITIVE_KEY_PATTERN = /token|secret|password|passwd|auth|jwt|apikey|api_key|card|cvv/i;
const MAX_VALUE_CHARS = 1024;

function maskStorageValue(key: string, value: string | null): string | null {
  if (value === null) return null;
  if (SENSITIVE_KEY_PATTERN.test(key)) return '[REDACTED]';
  return value.slice(0, MAX_VALUE_CHARS);
}

function readSnapshot(storage: Storage): Record<string, string> {
  const entries: Record<string, string> = {};
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key || key.startsWith(INTERNAL_KEY_PREFIX)) continue;
      const val = storage.getItem(key);
      if (val !== null) {
        entries[key] = maskStorageValue(key, val) ?? '';
      }
    }
  } catch {
    // Storage access can throw in restricted iframes/privacy modes.
  }
  return entries;
}

export function startStorageInterceptor(emit: EmitFn): () => void {
  emit('storage', {
    action: 'snapshot',
    area: 'localStorage',
    entries: readSnapshot(window.localStorage),
  });
  emit('storage', {
    action: 'snapshot',
    area: 'sessionStorage',
    entries: readSnapshot(window.sessionStorage),
  });

  const proto = Storage.prototype;
  const origSetItem = proto.setItem;
  const origRemoveItem = proto.removeItem;
  const origClear = proto.clear;

  const detectArea = (target: Storage): 'localStorage' | 'sessionStorage' | null => {
    try {
      if (target === window.localStorage) return 'localStorage';
      if (target === window.sessionStorage) return 'sessionStorage';
    } catch {
      return null;
    }
    return null;
  };

  proto.setItem = function (key: string, value: string) {
    const area = detectArea(this);
    const res = origSetItem.call(this, key, value);
    if (area && !key.startsWith(INTERNAL_KEY_PREFIX)) {
      emit('storage', {
        action: 'set',
        area,
        key,
        value: maskStorageValue(key, String(value)),
      });
    }
    return res;
  };

  proto.removeItem = function (key: string) {
    const area = detectArea(this);
    const res = origRemoveItem.call(this, key);
    if (area && !key.startsWith(INTERNAL_KEY_PREFIX)) {
      emit('storage', {
        action: 'remove',
        area,
        key,
      });
    }
    return res;
  };

  proto.clear = function () {
    const area = detectArea(this);
    const res = origClear.call(this);
    if (area) {
      emit('storage', {
        action: 'clear',
        area,
      });
    }
    return res;
  };

  const onCrossTabStorage = (ev: StorageEvent) => {
    const area =
      ev.storageArea === window.localStorage
        ? 'localStorage'
        : ev.storageArea === window.sessionStorage
          ? 'sessionStorage'
          : null;
    if (!area) return;

    if (ev.key === null) {
      emit('storage', { action: 'clear', area });
    } else if (!ev.key.startsWith(INTERNAL_KEY_PREFIX)) {
      if (ev.newValue === null) {
        emit('storage', { action: 'remove', area, key: ev.key });
      } else {
        emit('storage', {
          action: 'set',
          area,
          key: ev.key,
          value: maskStorageValue(ev.key, ev.newValue),
        });
      }
    }
  };

  window.addEventListener('storage', onCrossTabStorage);

  return () => {
    proto.setItem = origSetItem;
    proto.removeItem = origRemoveItem;
    proto.clear = origClear;
    window.removeEventListener('storage', onCrossTabStorage);
  };
}
