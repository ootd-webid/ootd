'use client';
import { useActionState } from 'react';
import { enroll, verify } from './actions';
export default function VerifyForm({ factor }: { factor?:string }) {
  const [setup, start, enrolling] = useActionState(async () => enroll(), undefined);
  const [error, submit, checking] = useActionState(verify,'');
  const id = factor ?? setup?.id;
  if (!id) return <form action={start}><button className="btn" disabled={enrolling}>Hubungkan authenticator</button>{setup?.error && <p role="alert">{setup.error}</p>}</form>;
  return <form action={submit}>
    {setup?.qr && <><p>Pindai kode QR ini dengan aplikasi authenticator Anda.</p><img src={setup.qr} width="200" height="200" alt="Kode QR pendaftaran authenticator OOTD"/></>}
    <input type="hidden" name="factor" value={id}/>
    <label htmlFor="otp">Kode authenticator</label><input id="otp" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6}/>
    {error && <p role="alert">{error}</p>}<button className="btn" disabled={checking}>Verifikasi</button>
  </form>;
}
