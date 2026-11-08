-- A matricula pelo QR (/matricula) e feita por quem ainda NAO tem login. A politica `contracts_read_auth` so liberava a
-- leitura para `authenticated`; por isso o contrato nao aparecia para o aluno e o aceite (contract_acceptances) nunca
-- era gravado. O contrato ativo e um documento publico da academia: leitura liberada tambem para `anon`.
GRANT SELECT ON public.contracts TO anon;

DROP POLICY IF EXISTS contracts_read_public ON public.contracts;
CREATE POLICY contracts_read_public ON public.contracts
  FOR SELECT TO anon
  USING (active);
