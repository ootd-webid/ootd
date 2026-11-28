'use client';
import {useActionState} from 'react';
import {changePassword} from './security';
export function PasswordForm(){
  const [message,action,pending]=useActionState(changePassword,'');
  return <form className="panel product-form" action={action}><h2>Keamanan akun</h2><p>Verifikasi dua langkah aktif untuk sesi ini. Gunakan kata sandi minimal 12 karakter.</p><label>Kata sandi baru<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={1024} required/></label><label>Ulangi kata sandi baru<input name="confirmation" type="password" autoComplete="new-password" required/></label><button className="btn alt" disabled={pending}>{pending?'Menyimpan…':'Ganti kata sandi'}</button><p role="status">{message}</p></form>;
}
