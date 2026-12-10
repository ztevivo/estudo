'use client';

import Link from 'next/link';
import { Header } from '@/components/layout';
import { useEntitlements } from '@/lib/context/EntitlementsContext';
import { AdminReportesEstudo } from '@/components/admin/AdminReportesEstudo';

/** Administração: reportes de erro nas questões enviados pelos alunos. Só para profiles.role = 'admin'. */
export default function AdminPage() {
  const { isAdmin, loading } = useEntitlements();

  return (
    <div className="min-h-screen bg-surface">
      <Header />
      <main className="max-w-5xl mx-auto px-container-padding pb-16">
        <h1 className="font-headline-md text-headline-md mb-4">Administração</h1>
        {loading ? (
          <p className="text-on-surface-variant">Carregando…</p>
        ) : !isAdmin ? (
          <p className="text-on-surface-variant">
            Esta área é só para administradores. <Link href="/estudo" className="underline">Voltar ao Estudo</Link>
          </p>
        ) : (
          <>
            <h2 className="font-bold text-lg mb-2">Reportes de questões</h2>
            <AdminReportesEstudo />
          </>
        )}
      </main>
    </div>
  );
}
