import { notFound } from 'next/navigation';
import { Account } from '../../account-form';

export default async function Page({ params, searchParams }: {
  params: Promise<{ mode: string }>; searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { mode } = await params;
  if (mode !== 'login' && mode !== 'signup' && mode !== 'forgot' && mode !== 'reset') notFound();
  const { token, error } = await searchParams;
  return <Account mode={mode} token={error ? undefined : token} />;
}
