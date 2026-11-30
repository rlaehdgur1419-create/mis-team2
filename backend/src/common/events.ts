import { EventEmitter } from 'node:events';

/** 모듈 간 비동기 이벤트 (M08→M05/M02, M01→M02/M07). 인메모리. */
export type Events = {
  'collect.completed': { policyIds: number[]; docIds: number[] };
  'deadline.changed': { policyId: number; prev: string | null; next: string; changeType: string };
  'ruleset.composed': { rulesetId: number; policyId: number; status: string };
  'ruleset.verified': { rulesetId: number; policyId: number };
  'matches.created': { matchIds: number[]; userId: number };
  'rescreen.requested': { policyIds?: number[]; userIds?: number[]; reason: string };
};

const bus = new EventEmitter();
bus.setMaxListeners(50);

export function emit<K extends keyof Events>(name: K, payload: Events[K]) {
  setImmediate(() => bus.emit(name, payload));
}
export function on<K extends keyof Events>(name: K, fn: (p: Events[K]) => Promise<void> | void) {
  bus.on(name, async (p) => {
    try {
      await fn(p);
    } catch (e) {
      console.error(`[event:${name}]`, e);
    }
  });
}
