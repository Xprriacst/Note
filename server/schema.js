// Schéma de Note sur Supabase (Postgres). Idempotent : le serveur l'applique au démarrage si les tables manquent ;
// vous pouvez aussi copier ce SQL dans l'éditeur SQL de Supabase.
export const SCHEMA = `
-- Schéma de Note sur Supabase (Postgres). Idempotent : le serveur l'exécute à chaque démarrage,
-- vous pouvez aussi le coller dans l'éditeur SQL de Supabase.
--
-- Les comptes sont ceux de Supabase Auth (auth.users). Supprimer un utilisateur dans
-- Supabase supprime ses notes, ses sessions et son jeton MCP.
--
-- RLS est activé sans aucune politique : les tables ne sont pas lisibles par l'API publique
-- de Supabase (clé anon). Seul le serveur Note, connecté directement à Postgres, y accède,
-- et il filtre chaque requête par utilisateur.

create table if not exists public.notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (user_id, id)
);
create index if not exists notes_user_updated_idx on public.notes (user_id, updated_at desc);

create table if not exists public.app_sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists app_sessions_user_idx on public.app_sessions (user_id);

create table if not exists public.mcp_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;
alter table public.app_sessions enable row level security;
alter table public.mcp_tokens enable row level security;
`;
