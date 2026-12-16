export type TelemetryChannel = 'rrweb' | 'cursor' | 'console' | 'network' | 'storage' | 'friction' | 'nav';
export interface TelemetryEvent {
    channel: TelemetryChannel;
    ts: number;
    data: Record<string, unknown>;
}
export type EmitFn = (channel: TelemetryChannel, data: Record<string, unknown>, ts?: number) => void;
export interface ReplayConfig {
    projectKey: string;
    endpoint: string;
    sessionId?: string;
    userId?: string;
    userEmail?: string;
    maskAllInputs?: boolean;
    captureConsole?: boolean;
    captureNetwork?: boolean;
    captureNetworkBodies?: boolean;
    captureStorage?: boolean;
    captureFriction?: boolean;
    propagateSessionHeader?: boolean;
    propagateTraceContext?: boolean;
    sessionHeaderName?: string;
    propagateOrigins?: string[];
    onSessionReady?: (sessionId: string) => void;
    maxBodyBytes?: number;
    flushIntervalMs?: number;
    maxBatchSize?: number;
    blockClass?: string;
    ignoreClass?: string;
}
export interface IngestEnvelope {
    session_id: string;
    user_id?: string;
    user_email?: string;
    url: string;
    user_agent: string;
    viewport: {
        width: number;
        height: number;
    };
    started_at: number;
    events: TelemetryEvent[];
}
