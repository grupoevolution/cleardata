const router = require('express').Router();
const { db } = require('../db/database');

function agoraBrasilia() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace('T', ' ');
}
function dataBrasilia() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

function logWebhook(plataforma, resumo, status = 'ok') {
  try {
    db.prepare('INSERT INTO webhook_logs (plataforma, status, payload_resumo, criado_em) VALUES (?,?,?,?)')
      .run(plataforma, status, resumo, agoraBrasilia());
    db.prepare(`DELETE FROM webhook_logs WHERE plataforma=? AND id NOT IN (
      SELECT id FROM webhook_logs WHERE plataforma=? ORDER BY id DESC LIMIT 100
    )`).run(plataforma, plataforma);
  } catch(e) { console.error('Log webhook:', e.message); }
}

// Categoria vem SEMPRE do produto cadastrado.
// Afiliado nao define categoria — so identifica quem vendeu.
function resolverVinculo(plataforma, codigoPlano, codigoProduto) {
  const campo = plataforma === 'kiwify'   ? 'cod_kiwify'
              : plataforma === 'ticto'    ? 'cod_ticto'
              : plataforma === 'lastlink' ? 'cod_lastlink' : null;
  if (!campo) return { plano_id: null, oferta_id: null, categoria_id: null };

  // 1. Pelo campo cod_* preenchido (nome do produto / offer_code / UUID)
  if (codigoPlano) {
    const cod = String(codigoPlano).trim();
    const plano = db.prepare(`
      SELECT p.id as plano_id, p.oferta_id, o.categoria_id
      FROM planos p JOIN ofertas o ON p.oferta_id = o.id
      WHERE p.${campo}=? AND p.ativo=1 LIMIT 1
    `).get(cod);
    if (plano) return { plano_id: plano.plano_id, oferta_id: plano.oferta_id, categoria_id: plano.categoria_id };

    const oferta = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE ${campo}=? AND ativo=1 LIMIT 1`).get(cod);
    if (oferta) return { plano_id: null, oferta_id: oferta.id, categoria_id: oferta.categoria_id };
  }

  // 2. Fallback: product_id / UUID no campo cod_*
  if (codigoProduto) {
    const cod = String(codigoProduto).trim();
    const plano = db.prepare(`
      SELECT p.id as plano_id, p.oferta_id, o.categoria_id
      FROM planos p JOIN ofertas o ON p.oferta_id = o.id
      WHERE p.${campo}=? AND p.ativo=1 LIMIT 1
    `).get(cod);
    if (plano) return { plano_id: plano.plano_id, oferta_id: plano.oferta_id, categoria_id: plano.categoria_id };

    const oferta = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE ${campo}=? AND ativo=1 LIMIT 1`).get(cod);
    if (oferta) return { plano_id: null, oferta_id: oferta.id, categoria_id: oferta.categoria_id };
  }

  // 3. Fallback pelo nome cadastrado (o.nome / p.nome) — funciona mesmo sem cod_* preenchido
  const nomeCheck = codigoPlano || codigoProduto;
  if (nomeCheck) {
    const nome = String(nomeCheck).trim();
    const planoNome = db.prepare(`
      SELECT p.id as plano_id, p.oferta_id, o.categoria_id
      FROM planos p JOIN ofertas o ON p.oferta_id = o.id
      WHERE p.nome=? AND p.ativo=1 LIMIT 1
    `).get(nome);
    if (planoNome) return { plano_id: planoNome.plano_id, oferta_id: planoNome.oferta_id, categoria_id: planoNome.categoria_id };

    const ofertaNome = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE nome=? AND ativo=1 LIMIT 1`).get(nome);
    if (ofertaNome) return { plano_id: null, oferta_id: ofertaNome.id, categoria_id: ofertaNome.categoria_id };
  }

  return { plano_id: null, oferta_id: null, categoria_id: null };
}

function salvarVenda(dados) {
  return db.prepare(`
    INSERT INTO vendas (
      plataforma, evento, oferta_id, plano_id, categoria_id,
      codigo_externo, nome_externo,
      valor_bruto, valor_liquido, metodo_pagamento, status,
      utm_source, utm_medium, utm_campaign, utm_content, src,
      comprador_nome, comprador_email, comprador_fone,
      afiliado_nome, afiliado_email, afiliado_codigo,
      vendedor_nome, vendedor_email, vendedor_codigo,
      payload_raw, data_venda, criado_em
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    dados.plataforma, dados.evento,
    dados.oferta_id || null, dados.plano_id || null, dados.categoria_id || null,
    dados.codigo_externo || null, dados.nome_externo || null,
    dados.valor_bruto || 0, dados.valor_liquido || 0,
    dados.metodo_pagamento || null, dados.status || 'aprovado',
    dados.utm_source || null, dados.utm_medium || null,
    dados.utm_campaign || null, dados.utm_content || null, dados.src || null,
    dados.comprador_nome || null, dados.comprador_email || null, dados.comprador_fone || null,
    dados.afiliado_nome || null, dados.afiliado_email || null, dados.afiliado_codigo || null,
    dados.vendedor_nome || null, dados.vendedor_email || null, dados.vendedor_codigo || null,
    dados.payload_raw || null,
    dados.data_venda || dataBrasilia(),
    agoraBrasilia()
  );
}

// ── KIWIFY ──
// Payload real: body.order.webhook_event_type, body.order.Product.product_name
router.post('/kiwify', (req, res) => {
  try {
    const body  = req.body;
    const order = body.order || body;
    const evento = order.webhook_event_type || body.event || body.webhook_event || 'unknown';

    const eventosValidos = ['order_approved','order_complete','order.approved','compra_aprovada'];
    if (!eventosValidos.includes(evento)) {
      logWebhook('kiwify', 'Ignorado: evento=' + evento, 'ignorado');
      return res.json({ ok: true, ignorado: true });
    }

    const nomeProduto = order.Product?.product_name || order.product?.name || order.product_name || null;
    const produtoId   = order.Product?.product_id   || order.product?.id   || null;

    // Kiwify: tenta pelo nome do produto (cod_kiwify), fallback pelo UUID (product_id).
    // Preencha cod_kiwify com o nome EXATO do produto conforme aparece na Kiwify.
    const vinculo = resolverVinculo('kiwify', nomeProduto, produtoId);

    const comms      = order.Commissions || {};
    // my_commission = comissao real do produtor (descontado taxa Kiwify + coprodutores)
    // charge_amount = preco cheio do produto (NAO usar — infla o faturamento)
    const valorBruto = (comms.my_commission || comms.charge_amount || 0) / 100;
    const valorLiq   = (comms.my_commission || comms.charge_amount || 0) / 100;

    const metodo    = (order.payment_method || '').toLowerCase();
    const metodoPag = metodo.includes('credit') || metodo.includes('card') ? 'cartao'
                    : metodo === 'pix' ? 'pix'
                    : metodo.includes('boleto') ? 'boleto' : metodo || null;

    const track = order.TrackingParameters || {};

    // Afiliado: registra para saber quem vendeu, mas nao define categoria
    const commStores  = order.Commissions?.commissioned_stores || [];
    const afiliadoRec = commStores.find(s => s.type === 'affiliate');
    const afiliadoNome  = afiliadoRec?.custom_name || null;
    const afiliadoEmail = afiliadoRec?.email       || null;

    salvarVenda({
      plataforma: 'kiwify', evento,
      ...vinculo,
      codigo_externo:   produtoId,
      nome_externo:     nomeProduto,
      valor_bruto:      valorBruto,
      valor_liquido:    valorLiq,
      metodo_pagamento: metodoPag,
      utm_source:   track.utm_source   || null,
      utm_medium:   track.utm_medium   || null,
      utm_campaign: track.utm_campaign || null,
      utm_content:  track.utm_content  || null,
      src:          track.src          || null,
      comprador_nome:  order.Customer?.full_name || order.Customer?.first_name || null,
      comprador_email: order.Customer?.email  || null,
      comprador_fone:  order.Customer?.mobile || null,
      afiliado_nome: afiliadoNome, afiliado_email: afiliadoEmail, afiliado_codigo: null,
      vendedor_nome: null, vendedor_email: null, vendedor_codigo: null,
      payload_raw: JSON.stringify(body),
    });

    logWebhook('kiwify', (nomeProduto || 'produto') + ' — R$' + valorBruto.toFixed(2));
    res.json({ ok: true, plataforma: 'kiwify' });

  } catch(e) {
    console.error('Webhook Kiwify:', e.message, e.stack);
    logWebhook('kiwify', 'Erro: ' + e.message, 'erro');
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// ── TICTO ──
// Payload real v2: { version:"2.0", status:"authorized", item.offer_code, item.product_id, ... }
// offer_code = codigo do plano (prioridade) | product_id = codigo do produto (fallback)
router.post('/ticto', (req, res) => {
  try {
    const body    = req.body;
    const version = body.version || '1.0';

    if (version === '2.0') {
      if (body.status !== 'authorized') {
        logWebhook('ticto', 'Ignorado: status=' + body.status, 'ignorado');
        return res.json({ ok: true, ignorado: true });
      }

      const item       = body.item       || {};
      const order      = body.order      || {};
      const tracking   = body.tracking   || {};
      const customer   = body.customer   || {};
      const affiliates = body.affiliates || [];

      const offerCode = item.offer_code ? String(item.offer_code).trim() : null;
      const productId = item.product_id ? String(item.product_id).trim() : null;

      // offer_code = plano especifico (prioridade); product_id = produto-pai (fallback)
      const vinculo = resolverVinculo('ticto', offerCode, productId);

      const metodo    = (body.payment_method || '').toLowerCase();
      const metodoPag = metodo.includes('credit') ? 'cartao'
                      : metodo === 'pix' ? 'pix'
                      : metodo.includes('bank') || metodo.includes('boleto') ? 'boleto'
                      : metodo || null;

      // producer.amount = comissao real do produtor (descontado taxa Ticto + coprodutores)
      // paid_amount = preco cheio do produto (NAO usar — infla o faturamento)
      const valorBruto = (body.producer?.amount || body.owner_commissions?.[0]?.commission_amount || order.paid_amount || 0) / 100;
      const valorLiq   = (body.producer?.amount || body.owner_commissions?.[0]?.commission_amount || order.paid_amount || 0) / 100;

      salvarVenda({
        plataforma: 'ticto', evento: 'authorized_v2',
        ...vinculo,
        codigo_externo:   offerCode || productId,
        nome_externo:     item.product_name || null,
        valor_bruto:      valorBruto,
        valor_liquido:    valorLiq,
        metodo_pagamento: metodoPag,
        utm_source:   tracking.utm_source   !== 'Nao Informado' && tracking.utm_source   !== 'Não Informado' ? tracking.utm_source   : null,
        utm_medium:   tracking.utm_medium   !== 'Nao Informado' && tracking.utm_medium   !== 'Não Informado' ? tracking.utm_medium   : null,
        utm_campaign: tracking.utm_campaign !== 'Nao Informado' && tracking.utm_campaign !== 'Não Informado' ? tracking.utm_campaign : null,
        utm_content:  tracking.utm_content  !== 'Nao Informado' && tracking.utm_content  !== 'Não Informado' ? tracking.utm_content  : null,
        src:          tracking.src          !== 'Nao Informado' && tracking.src          !== 'Não Informado' ? tracking.src          : null,
        comprador_nome:  customer.name  || null,
        comprador_email: customer.email || null,
        comprador_fone:  customer.phone ? (customer.phone.ddd + customer.phone.number) : null,
        afiliado_nome:   affiliates[0]?.name  || null,
        afiliado_email:  affiliates[0]?.email || null,
        afiliado_codigo: affiliates[0]?.id ? String(affiliates[0].id) : null,
        vendedor_nome: null, vendedor_email: null, vendedor_codigo: null,
        payload_raw: JSON.stringify(body),
      });

      logWebhook('ticto', (item.product_name || 'produto') + ' — R$' + valorBruto.toFixed(2));
      return res.json({ ok: true, plataforma: 'ticto', version: '2.0' });

    } else {
      // v1 legado
      const tipo = body.tipo || body.event || body.type || 'unknown';
      const validos = ['purchase.approved','venda.aprovada','order.approved','PURCHASE_APPROVED'];
      if (!validos.some(e => e.toLowerCase() === tipo.toLowerCase()))
        return res.json({ ok: true, ignorado: true });

      const v          = body.venda || body.data || body;
      const prodCodigo = String(v?.produto_id || v?.product_id || '');
      const vinculo    = resolverVinculo('ticto', null, prodCodigo);

      const metodo    = (v?.forma_pagamento || '').toLowerCase();
      const metodoPag = metodo.includes('cart') ? 'cartao'
                      : metodo.includes('pix')   ? 'pix'
                      : metodo.includes('boleto') ? 'boleto' : metodo || null;

      salvarVenda({
        plataforma: 'ticto', evento: tipo,
        ...vinculo,
        codigo_externo:   prodCodigo,
        nome_externo:     v?.produto_nome || null,
        valor_bruto:      parseFloat(v?.valor || v?.amount || 0),
        valor_liquido:    parseFloat(v?.valor_liquido || v?.valor || 0),
        metodo_pagamento: metodoPag,
        utm_source: v?.utm_source || null, utm_medium: v?.utm_medium || null,
        utm_campaign: v?.utm_campaign || null, src: v?.src || null,
        comprador_nome:  v?.cliente?.nome  || v?.customer?.name  || null,
        comprador_email: v?.cliente?.email || v?.customer?.email || null,
        comprador_fone:  v?.cliente?.telefone || null,
        afiliado_nome: v?.afiliado?.nome || null, afiliado_email: v?.afiliado?.email || null,
        afiliado_codigo: null,
        vendedor_nome: null, vendedor_email: null, vendedor_codigo: null,
        payload_raw: JSON.stringify(body),
      });

      logWebhook('ticto', (v?.produto_nome || 'produto') + ' — R$' + parseFloat(v?.valor||0).toFixed(2));
      return res.json({ ok: true, plataforma: 'ticto', version: '1.0' });
    }

  } catch(e) {
    console.error('Webhook Ticto:', e.message, e.stack);
    logWebhook('ticto', 'Erro: ' + e.message, 'erro');
    res.status(500).json({ erro: 'Erro interno' });
  }
});

// ── LASTLINK ──
router.post('/lastlink', (req, res) => {
  try {
    const body   = req.body;
    const evento = body.event_type || body.event || body.tipo || 'unknown';
    const validos = ['sale_approved','sale.approved','purchase_approved','SALE_APPROVED'];
    if (!validos.some(e => e.toLowerCase() === evento.toLowerCase()))
      return res.json({ ok: true, ignorado: true });

    const s           = body.sale || body.data || body;
    const nomeProduto = s?.product_name || s?.produto_nome || null;
    const vinculo     = resolverVinculo('lastlink', nomeProduto, null);

    const valorBruto = parseFloat(s?.amount || s?.valor || 0) / 100;
    const metodo     = (s?.payment_type || '').toLowerCase();
    const metodoPag  = metodo.includes('credit') || metodo.includes('card') ? 'cartao'
                     : metodo.includes('pix') ? 'pix'
                     : metodo.includes('bole') ? 'boleto' : metodo || null;

    salvarVenda({
      plataforma: 'lastlink', evento,
      ...vinculo,
      codigo_externo:   s?.product_id || null,
      nome_externo:     nomeProduto,
      valor_bruto:      valorBruto,
      valor_liquido:    parseFloat(s?.net_amount || 0) / 100 || valorBruto * 0.9,
      metodo_pagamento: metodoPag,
      utm_source: s?.utm_source || null, utm_medium: s?.utm_medium || null,
      utm_campaign: s?.utm_campaign || null, src: s?.src || null,
      comprador_nome:  s?.customer?.name  || null,
      comprador_email: s?.customer?.email || null,
      comprador_fone:  s?.customer?.phone || null,
      afiliado_nome:   s?.affiliate?.name  || null,
      afiliado_email:  s?.affiliate?.email || null,
      afiliado_codigo: s?.affiliate?.id    || null,
      vendedor_nome: null, vendedor_email: null, vendedor_codigo: null,
      payload_raw: JSON.stringify(body),
    });

    logWebhook('lastlink', (nomeProduto || 'produto') + ' — R$' + valorBruto.toFixed(2));
    res.json({ ok: true, plataforma: 'lastlink' });

  } catch(e) {
    console.error('Webhook Lastlink:', e.message, e.stack);
    logWebhook('lastlink', 'Erro: ' + e.message, 'erro');
    res.status(500).json({ erro: 'Erro interno' });
  }
});

module.exports = router;
