'use client';

import dynamic from 'next/dynamic';

const PosApp = dynamic(() => import('../src/ui/AppShell').then((module) => module.AppShell), { ssr: false });

export function ClientApp() { return <PosApp />; }
