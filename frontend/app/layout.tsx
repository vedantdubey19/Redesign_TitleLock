import type { Metadata } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/index.css';
import '../src/titlelock.css';
import '../src/property-workspace.css';
import '../src/glass.css';

export const metadata: Metadata = {
  title: 'TitleLock — Explore land. Verify titles.',
  description: 'Explore cadastral parcels and access your TitleLock citizen workspace.',
};
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
