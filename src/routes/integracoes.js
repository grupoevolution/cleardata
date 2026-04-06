const router = require('express').Router();
const { db } = require('../db/database');
const auth = require('../middleware/auth');

router.use(auth);

function agoraBrasilia() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace('T', ' ');
}
function hojeStr() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}
function inicioMesStr() {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}

// ── Meta Ads API (Graph API v21.0) ──
// Busca gastos por campanha, por dia, no período informado.
// Trata paginação automática (cursor-based).
async function syncMetaAds(integracao, dateFrom, dateTo) {
  const accountId = String(integracao.account_id).replace(/^act_/, '');
  const baseUrl = `https://graph.facebook.com/v21.0/act_${accountId}/insights`;
  const params = new URLSearchParams({
    fields: 'spend,campaign_name,date_start',
    time_range: JSON.stringify({ since: dateFrom, until: dateTo }),
    time_increment: '1',   // granularidade diária
    level: 'campaign',
    limit: '500',
    access_token: integracao.access_token,
  });

  const allRows = [];
  let nextUrl = `${baseUrl}?${params}`;

  while (nextUrl) {
    const resp = await fetch(nextUrl, { signal: AbortSignal.timeout(30000) });
    const data = await resp.json();

    if (data.error) {
      throw new Error(`Meta API (${integracao.apelido}): ${data.error.message}`);
    }
    if (data.data) allRows.push(...data.data);
    nextUrl = data.paging?.next || null;
  }

  return allRows;
}

// ── Salva rows no banco, apagando duplicatas do período ──
function salvarGastosAds(apelido, rows, ini, fim) {
  db.prepare('DELETE FROM gastos_ads WHERE fonte=? AND data_gasto BETWEEN ? AND ?')
    .run(apelido, ini, fim);

  const ins = db.prepare('INSERT INTO gastos_ads (fonte, data_gasto, valor, campanha) VALUES (?,?,?,?)');
  let inseridos = 0;
  db.transaction(() => {
    for (const row of rows) {
      const valor = parseFloat(row.spend) || 0;
      if (!valor) continue;
      ins.run(apelido, row.date_start, valor, row.campaign_name || null);
      inseridos++;
    }
  })();
  return inseridos;
}

// ── GET /api/integracoes — lista contas (token mascarado) ──
router.get('/', (req, res) => {
  const items = db.prepare(`
    SELECT id, apelido, plataforma, account_id,
           SUBSTR(access_token, 1, 20) || '...' as token_preview,
           ativo, ultima_sincronizacao, criado_em
    FROM integracoes_ads ORDER BY criado_em DESC
  `).all();
  res.json(items);
});

// ── POST /api/integracoes — adiciona nova conta ──
router.post('/', (req, res) => {
  const { apelido, plataforma = 'meta', account_id, access_token } = req.body;
  if (!apelido || !account_id || !access_token) {
    return res.status(400).json({ erro: 'apelido, account_id e access_token são obrigatórios' });
  }
  const r = db.prepare(
    'INSERT INTO integracoes_ads (apelido, plataforma, account_id, access_token) VALUES (?,?,?,?)'
  ).run(apelido.trim(), plataforma, account_id.trim().replace(/^act_/, ''), access_token.trim());
  res.json({ ok: true, id: r.lastInsertRowid });
});

// ── PUT /api/integracoes/:id — atualiza conta ──
router.put('/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM integracoes_ads WHERE id=?').get(req.params.id);
  if (!item) return res.status(404).json({ erro: 'Não encontrado' });
  const { apelido, account_id, access_token, ativo } = req.body;
  db.prepare('UPDATE integracoes_ads SET apelido=?, account_id=?, access_token=?, ativo=? WHERE id=?')
    .run(
      apelido || item.apelido,
      account_id ? account_id.replace(/^act_/, '') : item.account_id,
      access_token || item.access_token,
      ativo !== undefined ? (ativo ? 1 : 0) : item.ativo,
      item.id
    );
  res.json({ ok: true });
});

// ── DELETE /api/integracoes/:id — remove conta ──
router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM integracoes_ads WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ── POST /api/integracoes/:id/testar — testa conexão sem importar ──
router.post('/:id/testar', async (req, res) => {
  const item = db.prepare('SELECT * FROM integracoes_ads WHERE id=?').get(req.params.id);
  if (!item) return res.status(404).json({ erro: 'Não encontrado' });
  try {
    const accountId = String(item.account_id).replace(/^act_/, '');
    const url = `https://graph.facebook.com/v21.0/act_${accountId}?fields=name,account_status&access_token=${item.access_token}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await resp.json();
    if (data.error) return res.status(400).json({ erro: data.error.message });
    res.json({ ok: true, nome_conta: data.name, status: data.account_status });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// ── POST /api/integracoes/:id/sync — sincroniza conta específica ──
router.post('/:id/sync', async (req, res) => {
  const item = db.prepare('SELECT * FROM integracoes_ads WHERE id=? AND ativo=1').get(req.params.id);
  if (!item) return res.status(404).json({ erro: 'Integração não encontrada ou inativa' });

  const ini = req.body.data_inicio || inicioMesStr();
  const fim = req.body.data_fim    || hojeStr();

  try {
    const rows = await syncMetaAds(item, ini, fim);
    const inseridos = salvarGastosAds(item.apelido, rows, ini, fim);
    db.prepare('UPDATE integracoes_ads SET ultima_sincronizacao=? WHERE id=?').run(agoraBrasilia(), item.id);
    res.json({ ok: true, conta: item.apelido, inseridos, periodo: { ini, fim } });
  } catch (e) {
    console.error('Sync Meta Ads:', e.message);
    res.status(500).json({ erro: e.message });
  }
});

// ── POST /api/integracoes/sync-all — sincroniza todas as contas ativas ──
router.post('/sync-all', async (req, res) => {
  const items = db.prepare('SELECT * FROM integracoes_ads WHERE ativo=1').all();
  if (!items.length) return res.json({ ok: true, resultados: [], msg: 'Nenhuma conta ativa cadastrada' });

  const ini = req.body.data_inicio || inicioMesStr();
  const fim = req.body.data_fim    || hojeStr();

  const resultados = [];
  for (const item of items) {
    try {
      const rows = await syncMetaAds(item, ini, fim);
      const inseridos = salvarGastosAds(item.apelido, rows, ini, fim);
      db.prepare('UPDATE integracoes_ads SET ultima_sincronizacao=? WHERE id=?').run(agoraBrasilia(), item.id);
      resultados.push({ id: item.id, apelido: item.apelido, ok: true, inseridos });
    } catch (e) {
      resultados.push({ id: item.id, apelido: item.apelido, ok: false, erro: e.message });
    }
  }

  res.json({ ok: true, resultados, periodo: { ini, fim } });
});

module.exports = router;
