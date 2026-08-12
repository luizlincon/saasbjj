import { createFileRoute } from '@tanstack/react-router';
import { validateSecretsPresence, testAsaasAuth } from '@/lib/audit.functions';
import { useQuery } from '@tanstack/react-query';

export const Route = createFileRoute('/api-check')({
  component: ApiCheckPage,
});

function ApiCheckPage() {
  const { data: presence } = useQuery({
    queryKey: ['audit-presence'],
    queryFn: () => validateSecretsPresence()
  });

  const { data: auth } = useQuery({
    queryKey: ['audit-auth'],
    queryFn: () => testAsaasAuth(),
    enabled: !!presence?.ASAAS_API_KEY
  });

  return (
    <div className="p-10 font-mono">
      <h1 className="text-xl font-bold mb-4">Audit Results</h1>
      <pre>{JSON.stringify({ presence, auth }, null, 2)}</pre>
    </div>
  );
}
