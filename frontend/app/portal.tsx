'use client';
import dynamic from 'next/dynamic';
const Portal = dynamic(() => import('./portal-runtime'), {
  ssr: false,
  loading: () => <div className="tl-boot"><span className="tl-boot-mark">◈</span><strong>TitleLock</strong><span>Loading land registry…</span></div>,
});
export default function ClientPortal() { return <Portal />; }
