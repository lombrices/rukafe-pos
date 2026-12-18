'use client';

import dynamic from 'next/dynamic';

const PosApp = dynamic(() => import("../src/ui/App").then((module) => module.App), { ssr: false });

export function ClientApp() { return <PosApp />; }
