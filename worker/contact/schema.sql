-- Base D1 du formulaire de contact (offre gratuite Cloudflare). Idempotent.
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  recu_le TEXT NOT NULL,
  objet TEXT NOT NULL,
  nom TEXT NOT NULL,
  email TEXT NOT NULL,
  societe TEXT,
  fonction TEXT,
  telephone TEXT,
  page TEXT,
  message TEXT NOT NULL,
  origine TEXT,
  statut TEXT NOT NULL DEFAULT 'nouveau'
);
CREATE INDEX IF NOT EXISTS messages_recu_le ON messages (recu_le);
-- Limitation d'envoi : empreinte quotidienne salée de l'adresse IP (l'adresse elle-même n'est jamais conservée).
CREATE TABLE IF NOT EXISTS limites (
  cle TEXT NOT NULL,
  jour TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (cle, jour)
);
