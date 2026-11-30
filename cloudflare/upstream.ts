// Keep the Workers runtime receiver intact; never pass the bare native fetch as a callback.
export const upstreamFetch:typeof fetch=(input,init)=>globalThis.fetch(input,init);
