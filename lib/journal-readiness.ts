export type JournalArticleState={id:string;title:string;revision:number;narration_revision:number;status:string};
export type JournalAudioState={article_id:string;article_revision:number;state:string;error_code:string|null};
export function journalReadiness(job:{state:string;article_revision:number|null},article?:JournalArticleState,audio?:JournalAudioState){
 if(job.state==='published')return 'Terbit';
 if(job.state==='generating')return 'Menyiapkan artikel';
 if(job.state==='failed')return 'Pembuatan artikel gagal';
 if(job.state==='cancelled')return 'Jadwal dibatalkan';
 if(!article)return 'Memeriksa artikel';
 if(article.status!=='draft')return 'Artikel sudah berubah status';
 if(article.revision!==job.article_revision)return 'Draf berubah · perlu ditinjau';
 if(!audio||audio.article_revision!==article.narration_revision)return 'Menunggu narasi revisi terbaru';
 if(audio.state==='failed')return 'Narasi gagal · coba lagi';
 if(audio.state!=='ready')return audio.state==='working'?'Membuat narasi':'Menunggu narasi';
 return 'Artikel dan narasi siap';
}
