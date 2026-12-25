import React from 'react';
import { Layers3 } from 'lucide-react';
export function Brand({ subtitle = "LAND REGISTRY", light = false }) {
  return <div className={"tl-brand"+(light?" tl-brand-light":"")}><span className="tl-brand-icon"><Layers3 size={25} strokeWidth={1.75}/></span><span><strong>TitleLock<span className="tl-brand-dot">.</span></strong><small>{subtitle}</small></span></div>;
}
