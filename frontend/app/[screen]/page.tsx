import { notFound } from 'next/navigation';
import { ClientApp } from '../client-app';

const screens = ['vender', 'ventas', 'carta', 'inventario', 'dashboard'];

export function generateStaticParams() { return screens.map((screen) => ({ screen })); }

export default async function ScreenPage({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!screens.includes(screen)) notFound();
  return <ClientApp />;
}
