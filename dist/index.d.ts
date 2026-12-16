import type { ReplayConfig } from './types';
export type { ReplayConfig, TelemetryChannel, TelemetryEvent } from './types';
export declare function initReplay(config: ReplayConfig): string;
export declare function getSessionId(): string | null;
export declare function identify(userId: string, userEmail?: string): void;
export declare function flush(): Promise<void>;
export declare function stopReplay(): void;
export { initReplay as init, stopReplay as stop };
export declare const SessionReplay: {
    init: typeof initReplay;
    identify: typeof identify;
    getSessionId: typeof getSessionId;
    flush: typeof flush;
    stop: typeof stopReplay;
};
export default SessionReplay;
