// Live WebM made by MediaRecorder may have Infinity/NaN duration despite valid frames.
export const exportMaxSeconds=600;
export function videoExportTiming(duration:number,sourceBytes:number){
 const known=Number.isFinite(duration)&&duration>0;
 if(known&&duration>exportMaxSeconds)throw Error('Durasi video melebihi batas konversi 10 menit.');
 const estimate=known?duration:Math.max(1,sourceBytes*8/700000);
 const bitrate=Math.min(5000000,Math.max(250000,Math.floor(23*1024*1024*8/estimate)-96000));
 return {known,bitrate,timeout:known?Math.ceil((duration+35)*1000):(exportMaxSeconds+35)*1000};
}
