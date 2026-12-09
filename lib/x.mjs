// Connecteur X (API officielle v2, recherche récente). DÉSACTIVÉ PAR DÉFAUT.
// Il ne s'active que si un jeton ET un budget mensuel positif sont fournis.
// Les sujets sont présélectionnés par les signaux GDELT (hausse ou pic) pour limiter le coût.
// Le coût est une estimation locale (prix unitaire à revalider dans la console X) :
// la facturation réelle fait foi.

export function xConfig(env = process.env) {
  const token = env.X_BEARER_TOKEN || '';
  const monthlyBudgetUsd = Number(env.X_MONTHLY_BUDGET_USD || 0);
  const pricePerPostUsd = Number(env.X_PRICE_PER_POST_USD || 0.005);
  const maxPostsPerRun = Math.min(100, Math.max(0, Number(env.X_MAX_POSTS_PER_RUN || 30)));
  const enabled = Boolean(token) && monthlyBudgetUsd > 0 && pricePerPostUsd > 0 && maxPostsPerRun > 0;
  return { enabled, token, monthlyBudgetUsd, pricePerPostUsd, maxPostsPerRun };
}

export function xAllowance({ monthlyBudgetUsd, pricePerPostUsd, maxPostsPerRun }, ledger) {
  if (!(monthlyBudgetUsd > 0) || !(pricePerPostUsd > 0)) return 0;
  const remaining = monthlyBudgetUsd - (ledger?.estimatedSpendUsd || 0);
  return Math.max(0, Math.min(maxPostsPerRun, Math.floor(remaining / pricePerPostUsd + 1e-9)));
}

export function monthLedger(state, nowIso) {
  const month = nowIso.slice(0, 7);
  if (!state.xLedger || state.xLedger.month !== month) {
    state.xLedger = { month, posts: 0, requests: 0, estimatedSpendUsd: 0 };
  }
  return state.xLedger;
}

export function xSearchURL(query, maxResults) {
  const url = new URL('https://api.x.com/2/tweets/search/recent');
  url.searchParams.set('query', '(' + query + ') -is:retweet');
  url.searchParams.set('max_results', String(Math.max(10, Math.min(100, maxResults))));
  url.searchParams.set('tweet.fields', 'created_at,lang,author_id');
  url.searchParams.set('expansions', 'author_id');
  url.searchParams.set('user.fields', 'username,name,verified');
  return url.href;
}

export function xPosts(body, { companyId }) {
  if (!body || typeof body !== 'object') throw new Error('X schema invalid');
  if (body.data === undefined) return [];
  if (!Array.isArray(body.data)) throw new Error('X schema invalid');
  const users = new Map((body.includes?.users || []).map(u => [u.id, u]));
  return body.data.flatMap(post => {
    if (typeof post?.id !== 'string' || !/^\d{1,25}$/.test(post.id)) return [];
    const user = users.get(post.author_id);
    const username = typeof user?.username === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(user.username) ? user.username : null;
    if (!username) return [];
    return [{
      id: 'x:' + post.id,
      source: 'x',
      kind: 'social_post',
      status: 'public_statement_unverified',
      text: String(post.text || '').slice(0, 400),
      createdAt: Number.isNaN(Date.parse(post.created_at)) ? null : new Date(post.created_at).toISOString(),
      language: String(post.lang || '').slice(0, 10),
      author: { username, name: String(user.name || '').slice(0, 80), verified: Boolean(user.verified) },
      url: 'https://x.com/' + username + '/status/' + post.id,
      companies: [companyId],
    }];
  });
}
