create or replace function public.cpf_sim(n int) returns text language plpgsql as $$
declare b text := lpad((100000000+n*7919)::text,9,'0'); s int; d1 int; d2 int; k int;
begin
 s:=0; for k in 1..9 loop s:=s+substr(b,k,1)::int*(11-k); end loop; d1:=(s*10)%11; if d1=10 then d1:=0; end if;
 s:=0; for k in 1..9 loop s:=s+substr(b,k,1)::int*(12-k); end loop; s:=s+d1*2; d2:=(s*10)%11; if d2=10 then d2:=0; end if;
 return b||d1||d2; end $$;
