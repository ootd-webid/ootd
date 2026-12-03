export type MediaProgressState={label:string;done:number;total:number;working:boolean};
export function MediaProgress({value}:{value:MediaProgressState|null}){
 if(!value)return null;
 return <div className="media-progress" role="status" aria-live="polite"><div className="media-progress-label"><span>{value.label}</span><small>{value.done}/{value.total}</small></div><progress aria-label={value.label} max={value.total} value={value.working?undefined:value.done}/></div>;
}
