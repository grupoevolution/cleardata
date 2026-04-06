const router = require('express').Router();
const { db } = require('../db/database');
const auth = require('../middleware/auth');

router.use(auth);

// ── Helpers de data Brasília ──
function dateRange(periodo, di, df) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const pad = n => String(n).padStart(2,'0');
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  let ini, fim = fmt(now);
  switch(periodo) {
    case 'hoje':      ini = fim; break;
    case 'ontem':     { const y=new Date(now);y.setDate(y.getDate()-1);ini=fmt(y);fim=fmt(y);break; }
    case '7d':        { const d=new Date(now);d.setDate(d.getDate()-7);ini=fmt(d);break; }
    case '15d':       { const d=new Date(now);d.setDate(d.getDate()-15);ini=fmt(d);break; }
    case '30d':       { const d=new Date(now);d.setDate(d.getDate()-30);ini=fmt(d);break; }
    case '60d':       { const d=new Date(now);d.setDate(d.getDate()-60);ini=fmt(d);break; }
    case '90d':       { const d=new Date(now);d.setDate(d.getDate()-90);ini=fmt(d);break; }
    case 'mes_atual': ini=`${now.getFullYear()}-${pad(now.getMonth()+1)}-01`;break;
    case 'custom':    ini=di||fmt(now);fim=df||fmt(now);break;
    default:          { const d=new Date(now);d.setDate(d.getDate()-30);ini=fmt(d); }
  }
  return { ini, fim };
}

function whereBase(ini, fim, plataforma, alias='') {
  const p = alias ? alias+'.' : '';
  let sql = `${p}data_venda BETWEEN ? AND ? AND ${p}status='aprovado'`;
  const params = [ini, fim];
  if (plataforma) { sql += ` AND ${p}plataforma=?`; params.push(plataforma); }
  return { sql, params };
}

// GET /api/dashboard/resumo
router.get('/resumo', (req, res) => {
  const { periodo='30d', data_inicio, data_fim, plataforma } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  const { sql, params } = whereBase(ini, fim, plataforma);

  const kpis = db.prepare(`
    SELECT SUM(valor_bruto) as fat_bruto, SUM(valor_liquido) as fat_liquido,
           COUNT(*) as total_vendas
    FROM vendas WHERE ${sql}
  `).get(...params);

  // Ticket medio = faturamento total / vendas que NAO sao orderbump
  // Orderbump sempre acompanha produto principal, nao conta como venda separada
  const sqlV = sql.replace(/data_venda/g,'v.data_venda').replace(/status=/g,'v.status=').replace(/plataforma=/g,'v.plataforma=');
  const ticketKpis = db.prepare(`
    SELECT
      SUM(v.valor_bruto) as soma_total,
      COUNT(*) as contagem_principais
    FROM vendas v
    LEFT JOIN categorias cat ON v.categoria_id = cat.id
    WHERE ${sqlV} AND COALESCE(cat.tipo,'') != 'orderbump'
  `).get(...params);

  const reimb = db.prepare(`
    SELECT COUNT(*) as qtd, SUM(valor_bruto) as valor
    FROM vendas WHERE data_venda BETWEEN ? AND ? AND status='reembolsado'
    ${plataforma ? 'AND plataforma=?' : ''}
  `).get(...(plataforma ? [ini, fim, plataforma] : [ini, fim]));

  const gastos = db.prepare(`SELECT SUM(valor) as total FROM gastos_ads WHERE data_gasto BETWEEN ? AND ?`).get(ini, fim);

  // Por categoria (novo) — com nome do canal específico quando tiver plano
  const porCategoria = db.prepare(`
    SELECT
      COALESCE(cat.nome, 'Sem categoria') as categoria,
      COALESCE(cat.tipo, 'organico') as tipo,
      cat.id as categoria_id,
      COUNT(*) as vendas,
      SUM(v.valor_bruto) as faturamento,
      AVG(v.valor_bruto) as ticket
    FROM vendas v
    LEFT JOIN categorias cat ON v.categoria_id = cat.id
    WHERE ${sql.replace(/data_venda/g,'v.data_venda').replace(/status=/g,'v.status=').replace(/plataforma=/g,'v.plataforma=')}
    GROUP BY COALESCE(v.categoria_id, -1)
    ORDER BY faturamento DESC
  `).all(...params);

  // Por oferta/canal detalhado
  const porOferta = db.prepare(`
    SELECT
      CASE
        WHEN pl.id IS NOT NULL THEN pl.nome
        WHEN o.id IS NOT NULL THEN o.nome || ' (Geral)'
        WHEN cat.id IS NOT NULL THEN cat.nome || ' Geral'
        ELSE 'Sem canal'
      END as oferta,
      COALESCE(cat.tipo, o.tipo, 'organico') as tipo,
      COALESCE(cat.nome, 'Sem categoria') as categoria,
      COUNT(*) as vendas,
      SUM(v.valor_bruto) as faturamento,
      AVG(v.valor_bruto) as ticket
    FROM vendas v
    LEFT JOIN planos pl ON v.plano_id = pl.id
    LEFT JOIN ofertas o ON v.oferta_id = o.id
    LEFT JOIN categorias cat ON v.categoria_id = cat.id
    WHERE ${sql.replace(/data_venda/g,'v.data_venda').replace(/status=/g,'v.status=').replace(/plataforma=/g,'v.plataforma=')}
    GROUP BY COALESCE(v.plano_id,-1), COALESCE(v.oferta_id,-1), COALESCE(v.categoria_id,-1)
    ORDER BY faturamento DESC
  `).all(...params);

  const porPlataforma = db.prepare(`
    SELECT plataforma, COUNT(*) as vendas, SUM(valor_bruto) as faturamento
    FROM vendas WHERE ${sql} GROUP BY plataforma ORDER BY faturamento DESC
  `).all(...params);

  const porMetodo = db.prepare(`
    SELECT CASE
        WHEN LOWER(metodo_pagamento)='pix' THEN 'pix'
        WHEN LOWER(metodo_pagamento)='boleto' THEN 'boleto'
        ELSE 'cartao'
      END as metodo,
      COUNT(*) as qtd, SUM(valor_bruto) as valor
    FROM vendas WHERE ${sql} GROUP BY metodo ORDER BY qtd DESC
  `).all(...params);

  const fatBruto = kpis.fat_bruto || 0;
  const imposto  = fatBruto * 0.06;
  const fatLiq   = fatBruto - imposto - (reimb.valor || 0);
  const lucro    = fatLiq - (gastos.total || 0);

  res.json({
    periodo: { ini, fim },
    fat_bruto: fatBruto, fat_liquido: fatLiq,
    lucro_bruto: fatLiq, lucro_liquido: lucro, imposto,
    total_vendas: kpis.total_vendas || 0,
    ticket_medio: ticketKpis.contagem_principais > 0 ? (ticketKpis.soma_total / ticketKpis.contagem_principais) : 0,
    reembolsos_qtd: reimb.qtd || 0, reembolsos_valor: reimb.valor || 0,
    gastos_ads: gastos.total || 0,
    por_oferta: porOferta,
    por_categoria: porCategoria,
    por_plataforma: porPlataforma,
    por_metodo: porMetodo,
  });
});

// GET /api/dashboard/grafico-diario
router.get('/grafico-diario', (req, res) => {
  const { periodo='30d', data_inicio, data_fim, plataforma } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  const { sql, params } = whereBase(ini, fim, plataforma);
  const dados = db.prepare(`
    SELECT data_venda as dia, COUNT(*) as vendas, SUM(valor_bruto) as faturamento
    FROM vendas WHERE ${sql} GROUP BY data_venda ORDER BY data_venda
  `).all(...params);
  res.json(dados);
});

// GET /api/dashboard/grafico-plataforma-diario
router.get('/grafico-plataforma-diario', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  const dados = db.prepare(`
    SELECT data_venda as dia, plataforma, COUNT(*) as vendas, SUM(valor_bruto) as faturamento
    FROM vendas WHERE data_venda BETWEEN ? AND ? AND status='aprovado'
    GROUP BY data_venda, plataforma ORDER BY data_venda
  `).all(ini, fim);
  res.json(dados);
});

// GET /api/dashboard/grafico-ofertas-diario
router.get('/grafico-ofertas-diario', (req, res) => {
  const { periodo='30d', data_inicio, data_fim, plataforma } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  const { sql, params } = whereBase(ini, fim, plataforma, 'v');
  const dados = db.prepare(`
    SELECT v.data_venda as dia,
      CASE
        WHEN pl.id IS NOT NULL THEN pl.nome
        WHEN o.id IS NOT NULL THEN o.nome || ' (Geral)'
        WHEN cat.id IS NOT NULL THEN cat.nome || ' Geral'
        ELSE 'Sem canal'
      END as oferta,
      COUNT(*) as vendas, SUM(v.valor_bruto) as faturamento
    FROM vendas v
    LEFT JOIN planos pl ON v.plano_id = pl.id
    LEFT JOIN ofertas o ON v.oferta_id = o.id
    LEFT JOIN categorias cat ON v.categoria_id = cat.id
    WHERE ${sql} GROUP BY v.data_venda, COALESCE(v.plano_id,-1), COALESCE(v.oferta_id,-1), COALESCE(v.categoria_id,-1)
    ORDER BY v.data_venda
  `).all(...params);
  res.json(dados);
});

// GET /api/dashboard/comercial
router.get('/comercial', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);

  const afiliados = db.prepare(`
    SELECT COALESCE(v.afiliado_nome, v.afiliado_email, 'Direto') as nome,
      v.afiliado_email as email, COUNT(*) as vendas,
      SUM(v.valor_bruto) as faturamento, AVG(v.valor_bruto) as ticket,
      GROUP_CONCAT(DISTINCT v.plataforma) as plataformas
    FROM vendas v
    INNER JOIN categorias cat ON v.categoria_id = cat.id
    WHERE v.data_venda BETWEEN ? AND ? AND v.status='aprovado' AND cat.tipo='comercial'
    GROUP BY COALESCE(v.afiliado_email, v.afiliado_nome, 'direto')
    ORDER BY faturamento DESC
  `).all(ini, fim);

  const total = db.prepare(`
    SELECT COUNT(*) as vendas, SUM(v.valor_bruto) as faturamento
    FROM vendas v INNER JOIN categorias cat ON v.categoria_id = cat.id
    WHERE v.data_venda BETWEEN ? AND ? AND v.status='aprovado' AND cat.tipo='comercial'
  `).get(ini, fim);

  const ofertasComercial = db.prepare(`
    SELECT o.id, o.nome, o.cod_kiwify, o.cod_ticto, o.cod_lastlink
    FROM ofertas o JOIN categorias cat ON o.categoria_id = cat.id
    WHERE cat.tipo='comercial' AND o.ativo=1
  `).all();

  res.json({
    periodo:{ini,fim}, afiliados,
    total_vendas: total.vendas || 0,
    total_faturamento: total.faturamento || 0,
    ofertas_comercial: ofertasComercial,
  });
});

// GET /api/dashboard/afiliados
router.get('/afiliados', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);

  // Afiliados: vendas onde a categoria do produto é 'afiliado'
  // Afiliado_email é só quem vendeu — nao define categoria
  const afiliados = db.prepare(`
    SELECT COALESCE(v.afiliado_nome, v.afiliado_email, 'Direto') as nome,
      v.afiliado_email as email,
      v.afiliado_codigo as codigo, COUNT(*) as vendas,
      SUM(v.valor_bruto) as faturamento, AVG(v.valor_bruto) as ticket,
      GROUP_CONCAT(DISTINCT v.plataforma) as plataformas
    FROM vendas v
    INNER JOIN categorias cat ON v.categoria_id = cat.id
    WHERE v.data_venda BETWEEN ? AND ? AND v.status='aprovado' AND cat.tipo='afiliado'
    GROUP BY COALESCE(v.afiliado_email, v.afiliado_nome, 'direto')
    ORDER BY faturamento DESC
  `).all(ini, fim);

  const total = db.prepare(`
    SELECT COUNT(*) as vendas, SUM(v.valor_bruto) as faturamento
    FROM vendas v
    INNER JOIN categorias cat ON v.categoria_id = cat.id
    WHERE v.data_venda BETWEEN ? AND ? AND v.status='aprovado' AND cat.tipo='afiliado'
  `).get(ini, fim);

  res.json({ afiliados, total_vendas:total.vendas||0, total_faturamento:total.faturamento||0 });
});

// GET /api/dashboard/webhooks-status — inclui último log
router.get('/webhooks-status', (req, res) => {
  const plats = ['kiwify','ticto','lastlink'];
  const status = plats.map(p => {
    const r = db.prepare(`
      SELECT MAX(criado_em) as ultimo, COUNT(*) as total_30d FROM vendas
      WHERE plataforma=? AND data_venda >= date('now','-30 days')
    `).get(p);
    // Último log de webhook
    const log = db.prepare(`
      SELECT payload_resumo, status, criado_em FROM webhook_logs
      WHERE plataforma=? ORDER BY id DESC LIMIT 1
    `).get(p);
    return {
      plataforma: p,
      ultimo_evento: r?.ultimo || null,
      total_30d: r?.total_30d || 0,
      ultimo_log: log || null,
    };
  });
  res.json(status);
});

// GET /api/dashboard/gastos
router.get('/gastos', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  res.json(db.prepare(`
    SELECT fonte, SUM(valor) as total, COUNT(*) as registros
    FROM gastos_ads WHERE data_gasto BETWEEN ? AND ?
    GROUP BY fonte ORDER BY total DESC
  `).all(ini, fim));
});

router.post('/gastos', (req, res) => {
  const { fonte, data_gasto, data_inicio, data_fim, valor, campanha } = req.body;
  const ini = data_inicio || data_gasto;
  const fim = data_fim    || data_gasto;
  if (!fonte || !ini || !valor) return res.status(400).json({ erro: 'fonte, data e valor obrigatórios' });

  const totalValor = parseFloat(valor) || 0;
  const start = new Date(ini + 'T12:00:00Z');
  const end   = new Date(fim + 'T12:00:00Z');
  const dias  = Math.max(1, Math.round((end - start) / 86400000) + 1);
  // Distribui o valor por dia — arredonda centavos no último dia
  const valorDia = parseFloat((totalValor / dias).toFixed(2));
  const resto    = parseFloat((totalValor - valorDia * dias).toFixed(2));

  const ins = db.prepare('INSERT INTO gastos_ads (fonte,data_gasto,valor,campanha) VALUES (?,?,?,?)');
  db.transaction(() => {
    for (let i = 0; i < dias; i++) {
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + i);
      const dateStr = d.toISOString().split('T')[0];
      const v = i === dias - 1 ? parseFloat((valorDia + resto).toFixed(2)) : valorDia;
      ins.run(fonte, dateStr, v, campanha || null);
    }
  })();

  res.json({ ok: true, dias, valor_dia: valorDia });
});

router.delete('/gastos/:id', (req, res) => {
  db.prepare('DELETE FROM gastos_ads WHERE id=?').run(req.params.id);
  res.json({ ok:true });
});

router.get('/gastos-lista', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  res.json(db.prepare(`SELECT * FROM gastos_ads WHERE data_gasto BETWEEN ? AND ? ORDER BY data_gasto DESC`).all(ini, fim));
});


// GET /api/dashboard/orderbump-stats
router.get('/orderbump-stats', (req, res) => {
  const { periodo='30d', data_inicio, data_fim } = req.query;
  const { ini, fim } = dateRange(periodo, data_inicio, data_fim);
  const total = db.prepare(`SELECT COUNT(*) as c FROM vendas WHERE data_venda BETWEEN ? AND ? AND status='aprovado'`).get(ini, fim);
  const ob    = db.prepare(`SELECT COUNT(*) as c, SUM(v.valor_bruto) as fat FROM vendas v INNER JOIN categorias cat ON v.categoria_id=cat.id WHERE v.data_venda BETWEEN ? AND ? AND v.status='aprovado' AND cat.tipo='orderbump'`).get(ini, fim);
  const conv  = total.c > 0 ? ((ob.c / total.c) * 100).toFixed(1) : '0.0';
  res.json({ total_vendas: total.c, ob_vendas: ob.c||0, ob_faturamento: ob.fat||0, conversao_pct: parseFloat(conv) });
});

// POST /api/dashboard/importar-ads-csv — importa CSV do Meta Ads (valores em BRL)
router.post('/importar-ads-csv', (req, res) => {
  try {
    const { fonte, linhas_csv } = req.body;
    if (!fonte || !linhas_csv) return res.status(400).json({ erro: 'fonte e linhas_csv obrigatórios' });

    // Parseia CSV do Meta Ads
    // Colunas esperadas: Data do relatório, Quantia gasta (BRL), Campanha
    const linhas = linhas_csv.split('\n').map(l => l.trim()).filter(l => l);
    if (linhas.length < 2) return res.status(400).json({ erro: 'CSV vazio' });

    const hdrs = linhas[0].split(',').map(h => h.replace(/^"|"$/g,'').trim().toLowerCase());
    const getIdx = (...nomes) => { for (const n of nomes) { const i = hdrs.findIndex(h => h.includes(n)); if (i >= 0) return i; } return -1; };

    const idxData     = getIdx('data do relatório','data do relatorio','date','report date','data','day');
    const idxValor    = getIdx('quantia gasta','amount spent','valor gasto','spend','gasto');
    const idxCampanha = getIdx('campanha','campaign name','nome da campanha','campaign');

    if (idxData < 0 || idxValor < 0) return res.status(400).json({ erro: 'CSV não reconhecido. Precisa ter colunas de Data e Valor gasto.' });

    const ins = db.prepare('INSERT INTO gastos_ads (fonte, data_gasto, valor, campanha) VALUES (?,?,?,?)');
    let importados = 0;

    db.transaction(() => {
      for (let i = 1; i < linhas.length; i++) {
        const cols = linhas[i].split(',').map(c => c.replace(/^"|"$/g,'').trim());
        if (cols.length < 2) continue;

        // Data
        let dataRaw = cols[idxData] || '';
        let data = null;
        if (/^\d{4}-\d{2}-\d{2}/.test(dataRaw)) data = dataRaw.substring(0,10);
        else if (/^\d{2}\/\d{2}\/\d{4}/.test(dataRaw)) { const [d,m,y]=dataRaw.split('/'); data=`${y}-${m}-${d}`; }
        else if (/^\d{2}\/\d{2}\/\d{2}/.test(dataRaw)) { const [d,m,y]=dataRaw.split('/'); data=`20${y}-${m}-${d}`; }
        if (!data) continue;

        // Valor em BRL (sem conversão)
        const valorStr = (cols[idxValor]||'').replace(/[^0-9.,]/g,'');
        const valorBRL = parseFloat(valorStr.replace(',','.')) || 0;
        if (!valorBRL) continue;

        const campanha = idxCampanha >= 0 ? (cols[idxCampanha]||null) : null;
        ins.run(fonte, data, valorBRL, campanha);
        importados++;
      }
    })();

    res.json({ ok: true, importados });
  } catch(e) {
    console.error('importar-ads-csv:', e.message);
    res.status(500).json({ erro: 'Erro: ' + e.message });
  }
});

module.exports = router;
