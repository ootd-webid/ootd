'use client';
import {Component,type ReactNode} from 'react';
/** A failed optional chunk must not unmount the storefront or remove dialog controls. */
export class DeferredContent extends Component<{children:ReactNode;fallback?:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?(this.props.fallback??<div role="alert"><p>Konten belum dapat dimuat.</p><button type="button" className="btn alt" onClick={()=>location.reload()}>Muat ulang halaman</button></div>):this.props.children;}
}
