'use client';

import dynamic from 'next/dynamic';

const PosApp = dynamic(() => import('../src/live-app').then((module) => module.LiveApp), { ssr: false });

export function ClientApp() { return <PosApp />; }
