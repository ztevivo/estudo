import type { Metadata } from 'next';
import { Literata, Plus_Jakarta_Sans, Quicksand } from 'next/font/google';
import { AuthGuard } from '@/components/layout';
import { CapturaErros } from '@/components/CapturaErros';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-jakarta',
});

const quicksand = Quicksand({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-quicksand',
});

// Fonte de leitura das questões (modo de resolver).
const literata = Literata({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-literata',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Estudo — concursos, questões e simulados',
  description: 'Sistema de código aberto para quem estuda para concursos: editais, etapas, banco de questões, simulados, redação e grupos de estudo.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="light">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className={`${jakarta.variable} ${quicksand.variable} ${literata.variable} bg-surface text-on-surface`}>
        <div className="flex flex-col min-h-screen w-full">
          <CapturaErros />
          <AuthGuard>{children}</AuthGuard>
        </div>
      </body>
    </html>
  );
}
