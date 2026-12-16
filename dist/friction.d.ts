import type { EmitFn } from './types';
export declare function buildSelector(el: Element | null): string;
export interface FrictionTrackerHandle {
    stop: () => void;
    notifyNetworkActivity: () => void;
}
export declare function startFrictionAndNavTracker(emit: EmitFn): FrictionTrackerHandle;
