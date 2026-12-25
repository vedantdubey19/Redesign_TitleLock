'use client';
// The existing role-aware route tree is retained as a client island during
// the Next.js migration, so all established citizen and official URLs work.
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import App from '../src/App.jsx';
import { MotionConfig } from 'framer-motion';
export default function PortalRuntime() {
  return <MotionConfig reducedMotion="user"><BrowserRouter><AuthProvider><div className="tl-property-app"><App /></div></AuthProvider></BrowserRouter></MotionConfig>;
}
