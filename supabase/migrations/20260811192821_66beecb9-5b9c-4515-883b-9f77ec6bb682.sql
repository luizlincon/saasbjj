BEGIN;

-- Limpar turmas existentes (Cascade para garantir integridade caso existam dependências)
TRUNCATE public.classes CASCADE;

-- ADULTO - Jiu-Jitsu com Kimono
INSERT INTO public.classes (name, weekdays, start_time, end_time, age_group, active)
VALUES 
('Jiu-Jitsu Adulto — Kimono', '{1,3,5}', '08:00', '09:30', 'adult', true),
('Jiu-Jitsu Adulto — Kimono', '{1,3,5}', '20:00', '21:30', 'adult', true);

-- ADULTO - Grappling (Sem Kimono)
INSERT INTO public.classes (name, weekdays, start_time, end_time, age_group, active)
VALUES 
('Grappling Adulto — Sem Kimono', '{2,4}', '20:00', '21:30', 'adult', true);

-- KIDS - Segunda, Quarta, Sexta
INSERT INTO public.classes (name, weekdays, start_time, end_time, age_group, active)
VALUES 
('Kids', '{1,3,5}', '09:30', '10:30', 'kids', true),
('Kids', '{1,3,5}', '18:00', '19:00', 'kids', true),
('Kids', '{1,3,5}', '19:00', '20:00', 'kids', true);

-- KIDS - Terça, Quinta
INSERT INTO public.classes (name, weekdays, start_time, end_time, age_group, active)
VALUES 
('Kids', '{2,4}', '18:00', '19:00', 'kids', true),
('Kids', '{2,4}', '19:00', '20:00', 'kids', true);

COMMIT;