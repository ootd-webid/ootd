/** Coalesce only identical outstanding reads. Never retain a finished response. */
export function createSingleFlight<T>(){
 const pending=new Map<string,Promise<T>>();
 return (key:string,read:()=>Promise<T>):Promise<T>=>{
  const current=pending.get(key);if(current)return current;
  const task=Promise.resolve().then(read).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
  pending.set(key,task);return task;
 };
}
