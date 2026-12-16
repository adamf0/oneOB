import type { EmitFn } from './types';
export interface NetworkOptions {
    ingestEndpoint: string;
    captureBodies: boolean;
    maxBodyBytes: number;
    sessionId?: string;
    sessionHeaderName?: string;
    propagateTraceContext?: boolean;
    propagateOrigins?: string[];
    onActivity?: () => void;
}
export declare function startNetworkInterceptor(emit: EmitFn, options: NetworkOptions): () => void;
