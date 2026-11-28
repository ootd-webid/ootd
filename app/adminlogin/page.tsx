import LoginForm from './form';
export const metadata={title:'Masuk admin',robots:{index:false,follow:false}};
export default function Page(){return <main className="login"><section className="login-box"><a className="logo" href="/">OOTD</a><h1>Masuk admin</h1><p>Khusus pengelola ootd.web.id.</p><LoginForm/></section></main>}