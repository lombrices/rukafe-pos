import '../src/index.css';

export const metadata = { title: 'Ruka.fe POS', description: 'Punto de venta Ruka.fe' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
