const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_PATH || './data/dashboard.db';
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      senha_hash TEXT NOT NULL,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    -- Categorias: as 4 grandes (Comercial, Orgânico, Tráfego, Afiliados)
    CREATE TABLE IF NOT EXISTS categorias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL, -- comercial | organico | pago | afiliado
      descricao TEXT,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    -- Ofertas: produto-pai (ex: TT Shop IA - C) vinculado a uma categoria
    CREATE TABLE IF NOT EXISTS ofertas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      descricao TEXT,
      tipo TEXT DEFAULT 'organico',
      categoria_id INTEGER REFERENCES categorias(id),
      cod_kiwify TEXT,
      cod_ticto TEXT,
      cod_lastlink TEXT,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    -- Planos: canal específico dentro de uma oferta (ex: Bio Instagram 197)
    CREATE TABLE IF NOT EXISTS planos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      descricao TEXT,
      oferta_id INTEGER NOT NULL REFERENCES ofertas(id),
      cod_kiwify TEXT,
      cod_ticto TEXT,
      cod_lastlink TEXT,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vendas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plataforma TEXT NOT NULL,
      evento TEXT NOT NULL,
      oferta_id INTEGER REFERENCES ofertas(id),
      plano_id INTEGER REFERENCES planos(id),
      categoria_id INTEGER REFERENCES categorias(id),
      codigo_externo TEXT,
      nome_externo TEXT,
      valor_bruto REAL DEFAULT 0,
      valor_liquido REAL DEFAULT 0,
      metodo_pagamento TEXT,
      status TEXT DEFAULT 'aprovado',
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      utm_content TEXT,
      src TEXT,
      comprador_nome TEXT,
      comprador_email TEXT,
      comprador_fone TEXT,
      afiliado_nome TEXT,
      afiliado_email TEXT,
      afiliado_codigo TEXT,
      vendedor_nome TEXT,
      vendedor_email TEXT,
      vendedor_codigo TEXT,
      payload_raw TEXT,
      data_venda TEXT DEFAULT (date('now')),
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gastos_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fonte TEXT NOT NULL,
      data_gasto TEXT NOT NULL,
      valor REAL NOT NULL,
      campanha TEXT,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS importacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome_arquivo TEXT,
      plataforma TEXT,
      total_linhas INTEGER DEFAULT 0,
      total_importadas INTEGER DEFAULT 0,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vendedores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      email TEXT,
      fone TEXT,
      pin TEXT,
      oferta_id INTEGER REFERENCES ofertas(id),
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plataforma TEXT NOT NULL,
      status TEXT DEFAULT 'ok',
      payload_resumo TEXT,
      criado_em TEXT DEFAULT (datetime('now','localtime'))
    );

    -- Contas de anúncio integradas (Meta Ads, futuro Google Ads)
    CREATE TABLE IF NOT EXISTS integracoes_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      apelido TEXT NOT NULL,
      plataforma TEXT NOT NULL DEFAULT 'meta',
      account_id TEXT NOT NULL,
      access_token TEXT NOT NULL,
      ativo INTEGER DEFAULT 1,
      ultima_sincronizacao TEXT,
      criado_em TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_vendas_plataforma ON vendas(plataforma);
    CREATE INDEX IF NOT EXISTS idx_vendas_data       ON vendas(data_venda);
    CREATE INDEX IF NOT EXISTS idx_vendas_oferta     ON vendas(oferta_id);
    CREATE INDEX IF NOT EXISTS idx_vendas_plano      ON vendas(plano_id);
    CREATE INDEX IF NOT EXISTS idx_vendas_categoria  ON vendas(categoria_id);
    CREATE INDEX IF NOT EXISTS idx_vendas_status     ON vendas(status);
    CREATE INDEX IF NOT EXISTS idx_vendas_afiliado   ON vendas(afiliado_email);
    CREATE INDEX IF NOT EXISTS idx_gastos_data       ON gastos_ads(data_gasto);
  `);

  // ── Migrações para bancos existentes ──
  const migrations = [
    `ALTER TABLE vendas ADD COLUMN plano_id INTEGER REFERENCES planos(id)`,
    `ALTER TABLE vendas ADD COLUMN categoria_id INTEGER REFERENCES categorias(id)`,
    `CREATE TABLE IF NOT EXISTS planos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL, descricao TEXT,
      oferta_id INTEGER NOT NULL REFERENCES ofertas(id),
      cod_kiwify TEXT, cod_ticto TEXT, cod_lastlink TEXT,
      ativo INTEGER DEFAULT 1, criado_em TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS categorias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL, tipo TEXT NOT NULL, descricao TEXT,
      ativo INTEGER DEFAULT 1, criado_em TEXT DEFAULT (datetime('now'))
    )`,
    `ALTER TABLE ofertas ADD COLUMN categoria_id INTEGER REFERENCES categorias(id)`,
    `CREATE TABLE IF NOT EXISTS webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plataforma TEXT NOT NULL, status TEXT DEFAULT 'ok',
      payload_resumo TEXT, criado_em TEXT DEFAULT (datetime('now','localtime'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_vendas_plano ON vendas(plano_id)`,
    `CREATE INDEX IF NOT EXISTS idx_vendas_categoria ON vendas(categoria_id)`,
    `CREATE TABLE IF NOT EXISTS registros_vendedor (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendedor_id INTEGER NOT NULL, oferta_id INTEGER, produto_nome TEXT,
      data_registro TEXT NOT NULL, canal TEXT,
      qtd_leads INTEGER DEFAULT 0, qtd_conversoes INTEGER DEFAULT 0,
      valor_total REAL DEFAULT 0, status TEXT DEFAULT 'concluido',
      observacao TEXT, criado_em TEXT DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS integracoes_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      apelido TEXT NOT NULL, plataforma TEXT NOT NULL DEFAULT 'meta',
      account_id TEXT NOT NULL, access_token TEXT NOT NULL,
      ativo INTEGER DEFAULT 1, ultima_sincronizacao TEXT,
      criado_em TEXT DEFAULT (datetime('now'))
    )`,
  ];
  for (const sql of migrations) {
    try { db.exec(sql); } catch(e) { /* já existe */ }
  }

  // Admin padrão
  const ac = db.prepare('SELECT COUNT(*) as c FROM admins').get();
  if (ac.c === 0) {
    const bcrypt = require('bcryptjs');
    db.prepare('INSERT INTO admins (nome, email, senha_hash) VALUES (?,?,?)')
      .run('Administrador', 'admin@dashboard.com', bcrypt.hashSync('admin123', 10));
    console.log('Admin criado: admin@dashboard.com / admin123 — TROQUE A SENHA!');
  }

  // Categorias obrigatórias — garante que todas existam (insert only se ausente, nunca apaga)
  const catsObrigatorias = [
    ['Comercial',  'comercial',  'Vendas feitas pela equipe comercial'],
    ['Orgânico',   'organico',   'Vendas orgânicas, bio links'],
    ['Tráfego',    'pago',       'Vendas via tráfego pago (Meta, Google, TikTok Ads)'],
    ['Afiliados',  'afiliado',   'Vendas realizadas por afiliados'],
    ['Order Bump', 'orderbump',  'Produtos vendidos como order bump'],
    ['Lives',      'live',       'Vendas via lives (Instagram, TikTok)'],
  ];
  const insCat = db.prepare("INSERT INTO categorias (nome, tipo, descricao) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM categorias WHERE tipo=?)");
  let catsInseridas = 0;
  for (const [nome, tipo, desc] of catsObrigatorias) {
    const r = insCat.run(nome, tipo, desc, tipo);
    if (r.changes > 0) { console.log(`Categoria adicionada: ${nome}`); catsInseridas++; }
  }
  if (catsInseridas === 0) console.log('Categorias OK.');

  // ── Seed de produtos (upsert — funciona mesmo com banco existente) ──
  {
    const getCat = tipo => db.prepare("SELECT id FROM categorias WHERE tipo=? AND ativo=1 LIMIT 1").get(tipo)?.id || null;
    const catT = getCat('pago');
    const catO = getCat('organico');
    const catC = getCat('comercial');
    const catA = getCat('afiliado');
    const catB = getCat('orderbump');
    const catL = getCat('live');

    // [nome, categoria_id, cod_kiwify, cod_ticto, cod_lastlink]
    const produtos = [
      // ── Lives (Instagram Live e TikTok Live)
      ['TT Shop IA - IL',         catL, 'InfluLab - IL',  null,     null],
      ['TT Shop IA - LT',         catL, 'InfluLab - LT',  null,     null],
      // ── Orgânico (canais bio, stories, mensagem)
      ['TT Shop IA - BI',         catO, 'InfluLab - BI',  null,     null],
      ['TT Shop IA - BT',         catO, 'InfluLab - BT',  null,     null],
      ['TT Shop IA - SI',         catO, 'InfluLab - SI',  null,     null],
      ['TT Shop IA - ST',         catO, 'InfluLab - ST',  null,     null],
      ['TT Shop IA - M',          catO, 'InfluLab - M',   null,     null],
      ['TT Shop IA - Orgânico',   catO, 'InfluLab - O',   '106929', 'TT Shop IA - O'],
      // ── Comercial
      ['TT Shop IA - Comercial',  catC, 'TT Shop IA - C', '106939', 'TT Shop IA - C'],
      ['Comunidade - Comercial',  catC, 'Comunidade Influencers IA - C', '106950', 'Comunidade Influencers IA - C'],
      // ── Afiliados
      ['TT Shop IA - Afiliados',  catA, 'TT Shop IA - A', null,     'TT Shop IA - A'],
      ['Comunidade - Afiliados',  catA, 'Comunidade Influencers IA - A', null, null],
      // ── Orgânico Comunidade
      ['Comunidade - Orgânico',   catO, 'Comunidade Influencers IA - O', '106930', 'Comunidade Influencers IA - O'],
      // ── Tráfego (sem produto Kiwify)
      ['TT Shop IA - Tráfego',    catT, null, '106914', 'TT Shop IA - T'],
      ['Comunidade - Tráfego',    catT, null, '106927', 'Comunidade Influencers IA - T'],
      // ── Order Bump
      ['Acesso Vitalício',        catB, 'Acesso Vitalício', '106922', 'Acesso Vitalício'],
      ['Seja meu Sócio',          catB, 'Seja meu Sócio',   '106923', 'Seja meu sócio'],
    ];

    // Insere apenas os que ainda não existem (verifica pelo nome)
    const existe = db.prepare("SELECT id FROM ofertas WHERE nome=? LIMIT 1");
    const ins    = db.prepare('INSERT INTO ofertas (nome, categoria_id, cod_kiwify, cod_ticto, cod_lastlink) VALUES (?,?,?,?,?)');
    let inseridos = 0;
    for (const p of produtos) {
      if (!existe.get(p[0])) { ins.run(...p); inseridos++; }
    }
    if (inseridos > 0) console.log(`${inseridos} produto(s) padrão inserido(s).`);

    // ── Sincroniza produtos existentes: garante categoria e cod_kiwify corretos ──
    // Usa COALESCE para só sobrescrever cod_kiwify se ainda estiver vazio
    const sync = db.prepare(`
      UPDATE ofertas
      SET categoria_id = ?,
          cod_kiwify   = CASE WHEN cod_kiwify IS NULL OR cod_kiwify = '' THEN ? ELSE cod_kiwify END
      WHERE nome = ? AND ativo = 1
    `);
    for (const [nome, catId, kiwify] of produtos) {
      sync.run(catId, kiwify, nome);
    }
    console.log('Produtos sincronizados.');
  }

  console.log('Banco inicializado.');
}

module.exports = { db, init };
