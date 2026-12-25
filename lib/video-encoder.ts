export function chooseVideoEncoder(supported:(mime:string)=>boolean,mp4Only=false,preferWebm=false){
 const mp4=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4'].find(supported);
 const webm=['video/webm;codecs=vp8,opus','video/webm'].find(supported);
 return mp4Only?mp4:preferWebm?(webm??mp4):(mp4??webm);
}
