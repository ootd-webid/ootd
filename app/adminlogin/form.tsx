'use client';
import { useActionState } from 'react';
import { login } from './actions';
export default function LoginForm() {
  const [error,action,pending] = useActionState(login,'');
  return <form action={action} aria-busy={pending}>
    <label htmlFor="email">Email</label>
    <input id="email" name="email" type="email" autoComplete="username" required maxLength={254}/>
    <label htmlFor="password">Kata sandi</label>
    <input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={1024}/>
    {error && <p role="alert">{error}</p>}
    <button className="btn" disabled={pending}>{pending?'Memproses…':'Masuk'}</button>
  </form>;
}
