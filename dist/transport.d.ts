import type { ReplayConfig, TelemetryEvent } from './types';
export declare class ReplayTransport {
    private readonly config;
    private readonly sessionId;
    private readonly startedAt;
    private queue;
    private timer;
    private flushing;
    private stopped;
    private userId?;
    private userEmail?;
    constructor(config: ReplayConfig, sessionId: string, startedAt: number);
    setIdentity(userId?: string, userEmail?: string): void;
    enqueue(event: TelemetryEvent): void;
    flush(useBeacon?: boolean): Promise<void>;
    stop(): void;
    private onUnload;
    private onVisibilityChange;
}
