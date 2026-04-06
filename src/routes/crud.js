const router = require('express').Router();
const { db } = require('../db/database');
const auth = require('../middleware/auth');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15*1024*1024 } });

// ── Helpers de data Brasília ──
function agoraBrasilia() {
  return new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace('T', ' ');
}
function dataBrasilia() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

// ══ CATEGORIAS ══
router.get('/categorias', auth, (req, res) => {
  const cats = db.prepare('SELECT * FROM categorias WHERE ativo=1 ORDER BY nome').all();
  // Para cada categoria, conta ofertas e planos
  const result = cats.map(c => {
    const nOfertas = db.prepare('SELECT COUNT(*) as n FROM ofertas WHERE categoria_id=? AND ativo=1').get(c.id);
    return { ...c, total_ofertas: nOfertas.n };
  });
  res.json(result);
});

router.put('/categorias/:id', auth, (req, res) => {
  const c = db.prepare('SELECT * FROM categorias WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ erro: 'Não encontrado' });
  const { nome, descricao } = req.body;
  db.prepare('UPDATE categorias SET nome=?,descricao=? WHERE id=?').run(nome||c.nome, descricao!==undefined?descricao:c.descricao, c.id);
  res.json({ ok: true });
});

// ══ OFERTAS (produto-pai) ══
router.get('/ofertas', auth, (req, res) => {
  const { categoria_id } = req.query;
  let sql = `SELECT o.*, cat.nome as categoria_nome, cat.tipo as categoria_tipo,
    (SELECT COUNT(*) FROM planos p WHERE p.oferta_id=o.id AND p.ativo=1) as total_planos
    FROM ofertas o LEFT JOIN categorias cat ON o.categoria_id=cat.id WHERE o.ativo=1`;
  const params = [];
  if (categoria_id) { sql += ' AND o.categoria_id=?'; params.push(categoria_id); }
  sql += ' ORDER BY cat.nome, o.nome';
  res.json(db.prepare(sql).all(...params));
});

router.post('/ofertas', auth, (req, res) => {
  const { nome, descricao, tipo, categoria_id, cod_kiwify, cod_ticto, cod_lastlink } = req.body;
  if (!nome) return res.status(400).json({ erro: 'nome obrigatório' });
  const r = db.prepare('INSERT INTO ofertas (nome,descricao,tipo,categoria_id,cod_kiwify,cod_ticto,cod_lastlink) VALUES (?,?,?,?,?,?,?)')
    .run(nome, descricao||null, tipo||'organico', categoria_id||null, cod_kiwify||null, cod_ticto||null, cod_lastlink||null);
  res.json({ ok:true, id:r.lastInsertRowid });
});

router.put('/ofertas/:id', auth, (req, res) => {
  const o = db.prepare('SELECT * FROM ofertas WHERE id=?').get(req.params.id);
  if (!o) return res.status(404).json({ erro: 'Não encontrado' });
  const { nome, descricao, tipo, categoria_id, cod_kiwify, cod_ticto, cod_lastlink, ativo } = req.body;
  db.prepare('UPDATE ofertas SET nome=?,descricao=?,tipo=?,categoria_id=?,cod_kiwify=?,cod_ticto=?,cod_lastlink=?,ativo=? WHERE id=?')
    .run(nome||o.nome, descricao!==undefined?descricao:o.descricao, tipo||o.tipo,
         categoria_id!==undefined?categoria_id:o.categoria_id,
         cod_kiwify!==undefined?cod_kiwify:o.cod_kiwify,
         cod_ticto!==undefined?cod_ticto:o.cod_ticto,
         cod_lastlink!==undefined?cod_lastlink:o.cod_lastlink,
         ativo!==undefined?(ativo?1:0):o.ativo, o.id);
  res.json({ ok:true });
});

router.delete('/ofertas/:id', auth, (req, res) => {
  db.prepare('UPDATE ofertas SET ativo=0 WHERE id=?').run(req.params.id);
  res.json({ ok:true });
});

// ══ PLANOS (canal específico) ══
router.get('/planos', auth, (req, res) => {
  const { oferta_id } = req.query;
  let sql = `SELECT p.*, o.nome as oferta_nome, cat.nome as categoria_nome
    FROM planos p
    JOIN ofertas o ON p.oferta_id=o.id
    LEFT JOIN categorias cat ON o.categoria_id=cat.id
    WHERE p.ativo=1`;
  const params = [];
  if (oferta_id) { sql += ' AND p.oferta_id=?'; params.push(oferta_id); }
  sql += ' ORDER BY o.nome, p.nome';
  res.json(db.prepare(sql).all(...params));
});

router.post('/planos', auth, (req, res) => {
  const { nome, descricao, oferta_id, cod_kiwify, cod_ticto, cod_lastlink } = req.body;
  if (!nome || !oferta_id) return res.status(400).json({ erro: 'nome e oferta_id obrigatórios' });
  const r = db.prepare('INSERT INTO planos (nome,descricao,oferta_id,cod_kiwify,cod_ticto,cod_lastlink) VALUES (?,?,?,?,?,?)')
    .run(nome, descricao||null, oferta_id, cod_kiwify||null, cod_ticto||null, cod_lastlink||null);
  res.json({ ok:true, id:r.lastInsertRowid });
});

router.put('/planos/:id', auth, (req, res) => {
  const p = db.prepare('SELECT * FROM planos WHERE id=?').get(req.params.id);
  if (!p) return res.status(404).json({ erro: 'Não encontrado' });
  const { nome, descricao, oferta_id, cod_kiwify, cod_ticto, cod_lastlink, ativo } = req.body;
  db.prepare('UPDATE planos SET nome=?,descricao=?,oferta_id=?,cod_kiwify=?,cod_ticto=?,cod_lastlink=?,ativo=? WHERE id=?')
    .run(nome||p.nome, descricao!==undefined?descricao:p.descricao,
         oferta_id||p.oferta_id,
         cod_kiwify!==undefined?cod_kiwify:p.cod_kiwify,
         cod_ticto!==undefined?cod_ticto:p.cod_ticto,
         cod_lastlink!==undefined?cod_lastlink:p.cod_lastlink,
         ativo!==undefined?(ativo?1:0):p.ativo, p.id);
  res.json({ ok:true });
});

router.delete('/planos/:id', auth, (req, res) => {
  db.prepare('UPDATE planos SET ativo=0 WHERE id=?').run(req.params.id);
  res.json({ ok:true });
});

// ══ VENDEDORES ══
router.get('/vendedores', (req, res) => {
  res.json(db.prepare('SELECT id,nome,slug,email,fone FROM vendedores WHERE ativo=1 ORDER BY nome').all());
});
router.get('/vendedores/:slug', (req, res) => {
  const v = db.prepare('SELECT id,nome,slug,email FROM vendedores WHERE slug=? AND ativo=1').get(req.params.slug);
  if (!v) return res.status(404).json({ erro: 'Não encontrado' });
  res.json(v);
});
router.post('/vendedores/:slug/pin', (req, res) => {
  const { pin } = req.body;
  const v = db.prepare('SELECT id,pin FROM vendedores WHERE slug=? AND ativo=1').get(req.params.slug);
  if (!v) return res.status(404).json({ erro: 'Não encontrado' });
  if (!v.pin || v.pin === pin) return res.json({ ok:true });
  return res.status(401).json({ erro: 'PIN incorreto' });
});
router.post('/vendedores', auth, (req, res) => {
  const { nome, email, fone, pin, oferta_id } = req.body;
  if (!email) return res.status(400).json({ erro: 'e-mail obrigatório' });
  const nomeReal = nome || email.split('@')[0];
  const pinFinal = pin || '1234';
  const slug = nomeReal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'').replace(/[^a-z0-9]/g,'');
  try {
    const r = db.prepare('INSERT INTO vendedores (nome,slug,email,fone,pin,oferta_id) VALUES (?,?,?,?,?,?)').run(nomeReal,slug,email.toLowerCase(),fone||null,pinFinal,oferta_id||null);
    res.json({ ok:true, id:r.lastInsertRowid, slug });
  } catch { res.status(409).json({ erro: 'E-mail já cadastrado' }); }
});
router.put('/vendedores/:id', auth, (req, res) => {
  const v = db.prepare('SELECT * FROM vendedores WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ erro: 'Não encontrado' });
  const { nome, email, fone, pin, oferta_id, ativo } = req.body;
  db.prepare('UPDATE vendedores SET nome=?,email=?,fone=?,pin=?,oferta_id=?,ativo=? WHERE id=?')
    .run(nome||v.nome, email!==undefined?email:v.email, fone!==undefined?fone:v.fone,
         pin!==undefined?pin:v.pin, oferta_id!==undefined?oferta_id:v.oferta_id, ativo!==undefined?(ativo?1:0):v.ativo, v.id);
  res.json({ ok:true });
});

// ══ VENDAS COM PAGINAÇÃO — ordenadas do mais recente ══
router.get('/vendas', auth, (req, res) => {
  const { oferta_id, plataforma, periodo='30d', data_inicio, data_fim, pagina=1, por_pagina=100, categoria_id } = req.query;
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const pad = n => String(n).padStart(2,'0');
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  let ini, fim = fmt(now);
  switch(periodo) {
    case 'hoje':      ini=fim; break;
    case '7d':        { const d=new Date(now);d.setDate(d.getDate()-7);ini=fmt(d);break; }
    case '15d':       { const d=new Date(now);d.setDate(d.getDate()-15);ini=fmt(d);break; }
    case '30d':       { const d=new Date(now);d.setDate(d.getDate()-30);ini=fmt(d);break; }
    case '60d':       { const d=new Date(now);d.setDate(d.getDate()-60);ini=fmt(d);break; }
    case '90d':       { const d=new Date(now);d.setDate(d.getDate()-90);ini=fmt(d);break; }
    case 'mes_atual': ini=`${now.getFullYear()}-${pad(now.getMonth()+1)}-01`;break;
    case 'custom':    ini=data_inicio||fmt(now);fim=data_fim||fmt(now);break;
    default:          { const d=new Date(now);d.setDate(d.getDate()-30);ini=fmt(d); }
  }

  let where = "WHERE v.status='aprovado' AND v.data_venda BETWEEN ? AND ?";
  const params = [ini, fim];
  if (oferta_id) { where+=' AND v.oferta_id=?'; params.push(parseInt(oferta_id)); }
  if (plataforma) { where+=' AND v.plataforma=?'; params.push(plataforma); }
  if (categoria_id) { where+=' AND v.categoria_id=?'; params.push(parseInt(categoria_id)); }

  const pg = parseInt(pagina)||1;
  const pp = parseInt(por_pagina)||100;
  const offset = (pg-1)*pp;

  const total = db.prepare(`SELECT COUNT(*) as c FROM vendas v ${where}`).get(...params);
  const vendas = db.prepare(`
    SELECT v.*,
      CASE
        WHEN pl.id IS NOT NULL THEN pl.nome
        WHEN o.id IS NOT NULL THEN o.nome || ' (Geral)'
        WHEN cat.id IS NOT NULL THEN cat.nome || ' Geral'
        ELSE v.nome_externo
      END as oferta_nome,
      COALESCE(cat.tipo, o.tipo, 'organico') as oferta_tipo,
      cat.nome as categoria_nome
    FROM vendas v
    LEFT JOIN planos pl ON v.plano_id = pl.id
    LEFT JOIN ofertas o ON v.oferta_id = o.id
    LEFT JOIN categorias cat ON v.categoria_id = cat.id
    ${where}
    ORDER BY v.data_venda DESC, v.criado_em DESC
    LIMIT ${pp} OFFSET ${offset}
  `).all(...params);

  res.json({ vendas, total:total.c, pagina:pg, por_pagina:pp, total_paginas:Math.ceil(total.c/pp), periodo:{ini,fim} });
});

// ══ HELPERS CSV ══
function parseCSVLine(line) {
  const r=[];let f='';let q=false;
  for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){f+='"';i++;}else q=!q;}else if(c===','&&!q){r.push(f.trim());f='';}else f+=c;}
  r.push(f.trim());return r;
}
function parseCSVLineSemi(line) {
  const r=[];let f='';let q=false;
  for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){f+='"';i++;}else q=!q;}else if(c===';'&&!q){r.push(f.trim());f='';}else f+=c;}
  r.push(f.trim());return r;
}
function parseMoeda(s) {
  if(!s)return 0;
  let v=String(s).trim().replace(/"/g,'').replace(/R\$\s*/i,'').trim().replace(/\s/g,'');
  if(!v||v==='-')return 0;
  if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v))v=v.replace(/\./g,'').replace(',','.');
  else if(/^\d+,\d+$/.test(v))v=v.replace(',','.');
  else if(/^\d+\.\d{1,2}$/.test(v)){/*ok*/}
  else if(/^\d+\.\d{3}$/.test(v))v=v.replace(/\./g,'');
  else v=v.replace(/[^0-9.]/g,'');
  return parseFloat(v)||0;
}
function parseData(s) {
  if(!s)return null;
  if(s instanceof Date){return `${s.getFullYear()}-${String(s.getMonth()+1).padStart(2,'0')}-${String(s.getDate()).padStart(2,'0')}`;}
  s=String(s).trim().replace(/"/g,'');
  if(/^\d{2}\/\d{2}\/\d{4}/.test(s)){const[d,m,y]=s.split(' ')[0].split('/');return `${y}-${m}-${d}`;}
  if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.substring(0,10);
  return null;
}
function mapStatus(s) {
  if(!s)return 'aprovado';const v=s.toLowerCase();
  if(v.includes('paid')||v.includes('aprovad')||v.includes('autorizado')||v.includes('complete'))return 'aprovado';
  if(v.includes('refund')||v.includes('reembolso')||v.includes('reembolsad')||v.includes('chargeback'))return 'reembolsado';
  if(v.includes('refused')||v.includes('recusado'))return 'recusado';
  if(v.includes('expir')||v.includes('cancel'))return 'cancelado';
  return 'pendente';
}
function mapMetodo(s) {
  if(!s)return 'cartao';const v=s.toLowerCase();
  if(v==='pix')return 'pix';if(v.includes('bole'))return 'boleto';return 'cartao';
}
function detectarPlataforma(headers) {
  const h=headers.join('|').toLowerCase();
  if(h.includes('nome do afiliado')||h.includes('email do afiliado')||h.includes('id da venda'))return 'kiwify';
  if(h.includes('número do pedido')||h.includes('numero do pedido')||h.includes('id do produto')||h.includes('valor liquidado'))return 'ticto';
  if(h.includes('identificador da venda')||h.includes('produto principal')||h.includes('comissão do produtor'))return 'lastlink';
  // Formato customizado Lastlink: colunas data,status,plataforma,oferta,valor
  if(h.includes('oferta')&&h.includes('valor_liquido')&&h.includes('metodo'))return 'lastlink_csv';
  return 'importacao';
}

// ── Resolução de vínculo para importação CSV ──
function vincularImportacao(nomeProduto, plataforma, codExterno, produtoIdExterno) {
  const campo = plataforma==='kiwify'?'cod_kiwify':plataforma==='ticto'?'cod_ticto':'cod_lastlink';

  // 1. Código externo (offer_code Ticto / nome produto Kiwify) → plano ou oferta
  if (codExterno) {
    const cod = String(codExterno).trim();
    const plano = db.prepare(`SELECT p.id as plano_id, p.oferta_id, o.categoria_id FROM planos p JOIN ofertas o ON p.oferta_id=o.id WHERE p.${campo}=? AND p.ativo=1 LIMIT 1`).get(cod);
    if (plano) return { plano_id: plano.plano_id, oferta_id: plano.oferta_id, categoria_id: plano.categoria_id };
    const oferta = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE ${campo}=? AND ativo=1 LIMIT 1`).get(cod);
    if (oferta) return { plano_id: null, oferta_id: oferta.id, categoria_id: oferta.categoria_id };
  }

  // 2. Nome exato do produto → plano ou oferta
  if (nomeProduto) {
    const nome = String(nomeProduto).trim();
    const plano = db.prepare(`SELECT p.id as plano_id, p.oferta_id, o.categoria_id FROM planos p JOIN ofertas o ON p.oferta_id=o.id WHERE p.${campo}=? AND p.ativo=1 LIMIT 1`).get(nome);
    if (plano) return { plano_id: plano.plano_id, oferta_id: plano.oferta_id, categoria_id: plano.categoria_id };
    const oferta = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE ${campo}=? AND ativo=1 LIMIT 1`).get(nome);
    if (oferta) return { plano_id: null, oferta_id: oferta.id, categoria_id: oferta.categoria_id };
  }

  // 3. Fallback Ticto: tenta pelo Id do Produto (cod_ticto cadastrado como ID numérico)
  if (produtoIdExterno) {
    const cod = String(produtoIdExterno).trim();
    const oferta = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE cod_ticto=? AND ativo=1 LIMIT 1`).get(cod);
    if (oferta) return { plano_id: null, oferta_id: oferta.id, categoria_id: oferta.categoria_id };
  }

  // 4. Fallback por nome da oferta/plano (ex: CSV Kiwify onde cod_kiwify eh UUID mas nome bate)
  if (nomeProduto) {
    const nome = String(nomeProduto).trim();
    const planoNome = db.prepare(`SELECT p.id as plano_id, p.oferta_id, o.categoria_id FROM planos p JOIN ofertas o ON p.oferta_id=o.id WHERE p.nome=? AND p.ativo=1 LIMIT 1`).get(nome);
    if (planoNome) return { plano_id: planoNome.plano_id, oferta_id: planoNome.oferta_id, categoria_id: planoNome.categoria_id };
    const ofertaNome = db.prepare(`SELECT id, categoria_id FROM ofertas WHERE nome=? AND ativo=1 LIMIT 1`).get(nome);
    if (ofertaNome) return { plano_id: null, oferta_id: ofertaNome.id, categoria_id: ofertaNome.categoria_id };
  }

  return { plano_id: null, oferta_id: null, categoria_id: null };
}

// ── Kiwify CSV ──
function importarKiwify(linhas) {
  const hC=parseCSVLine(linhas[0]);const hS=parseCSVLineSemi(linhas[0]);
  const useSemi=hS.length>hC.length;const parseLine=useSemi?parseCSVLineSemi:parseCSVLine;
  const hdrs=(useSemi?hS:hC).map(h=>h.replace(/^"|"$/g,'').trim());
  const idx={};hdrs.forEach((h,i)=>{idx[h]=i;});
  const get=(row,...nomes)=>{for(const n of nomes)if(idx[n]!==undefined)return String(row[idx[n]]||'').trim().replace(/^"|"$/g,'');return '';};
  const result=[];
  for(let i=1;i<linhas.length;i++){
    const row=parseLine(linhas[i]);if(row.length<5)continue;
    const status=mapStatus(get(row,'Status'));
    if(status==='recusado'||status==='pendente')continue; // importa aprovado e reembolsado
    const data=parseData(get(row,'Data de Criação','Data de criação'));if(!data)continue;
    // Valor líquido = comissao real do produtor (o que entra na conta)
    // Preço base / Total com acréscimo = preco cheio — NAO usar, infla o faturamento
    const valor=parseMoeda(get(row,'Valor líquido','Valor liquido'));if(!valor)continue;
    result.push({
      plataforma:'kiwify',evento:'csv_import',
      produto_nome:get(row,'Produto'),
      valor_bruto:valor,valor_liquido:valor,
      status,metodo_pagamento:mapMetodo(get(row,'Pagamento','Tipo')),
      utm_source:get(row,'Tracking utm_source'),src:get(row,'Tracking src'),
      comprador_nome:get(row,'Cliente'),comprador_email:get(row,'Email'),
      afiliado_nome:get(row,'Nome do afiliado')||null,afiliado_email:get(row,'Email do afiliado')||null,
      data_venda:data,
    });
  }
  return result;
}

// ── Ticto CSV ──
function importarTicto(linhas) {
  const hdrs=parseCSVLine(linhas[0]).map(h=>h.replace(/^"|"$/g,'').trim());
  const idx={};hdrs.forEach((h,i)=>{idx[h]=i;});
  const get=(row,...nomes)=>{for(const n of nomes)if(idx[n]!==undefined)return String(row[idx[n]]||'').trim().replace(/^"|"$/g,'');return '';};
  const result=[];
  for(let i=1;i<linhas.length;i++){
    const row=parseCSVLine(linhas[i]);if(row.length<10)continue;
    const statusRawT = get(row,'Status').toLowerCase();
    const statusMapT  = {
      'autorizado':'aprovado','approved':'aprovado','paid':'aprovado',
      'reembolsado':'reembolsado','chargeback reembolsado':'reembolsado','reembolso solicitado':'reembolsado'
    };
    const statusFinalT = statusMapT[statusRawT];
    if(!statusFinalT) continue; // ignora recusado, expirado, pendente, etc.
    const data=parseData(get(row,'Data do Pedido','Data da Transação'));if(!data)continue;
    // Comissão do Produtor = comissao real (o que entra na conta)
    // Valor Pago = valor cheio pago pelo comprador (pode ser 2x o valor real) — NAO usar
    const valor=parseMoeda(get(row,'Comissão do Produtor','Valor Liquidado'));if(!valor)continue;
    const ofertaCod  = get(row,'Código da Oferta') || null;
    const produtoId  = get(row,'Id do Produto')    || null;
    result.push({
      plataforma:'ticto', evento:'csv_import',
      produto_nome: get(row,'Nome do Produto'),
      codigo_externo: ofertaCod,
      produto_id_externo: produtoId,
      valor_bruto: valor,
      valor_liquido: parseMoeda(get(row,'Valor Liquidado'))||valor,
      status: statusFinalT,
      metodo_pagamento: mapMetodo(get(row,'Método de Pagamento','Metodo de Pagamento')),
      utm_source: get(row,'utm_source'),
      src: get(row,'src'),
      comprador_nome: get(row,'Nome do Cliente'),
      comprador_email: get(row,'E-mail do Cliente','Email do Cliente'),
      afiliado_nome: parseMoeda(get(row,'Comissão dos Afiliados'))>0?'Afiliado':null,
      afiliado_email: null,
      data_venda: data,
    });
  }
  return result;
}

// ── Lastlink XLSX (formato nativo) ──
function importarLastlinkRows(rows) {
  const headers=rows[0].map(h=>String(h||'').trim());
  const idx={};headers.forEach((h,i)=>{idx[h]=i;});
  const get=(row,...nomes)=>{for(const n of nomes){if(idx[n]!==undefined){const v=row[idx[n]];return (v!==null&&v!==undefined)?String(v).trim():'';}}return '';};
  const result=[];
  for(let i=1;i<rows.length;i++){
    const row=rows[i];if(!row||!row[0])continue;
    const status=mapStatus(get(row,'Status da venda'));
    if(status==='recusado'||status==='cancelado')continue;
    const diIdx=idx['Data da Venda']??idx['Data do pagamento']??2;
    const data=parseData(row[diIdx]);if(!data)continue;
    const valor=parseMoeda(get(row,'Valor da venda'));if(!valor)continue;
    const afilRaw=get(row,'Afiliado');
    const afilEmail=afilRaw&&afilRaw.includes('@')?afilRaw:null;
    const nomeProduto=get(row,'Produto principal');
    result.push({
      plataforma:'lastlink',evento:'csv_import',
      produto_nome: nomeProduto,
      codigo_externo: nomeProduto,
      produto_id_externo: null,
      valor_bruto:valor,valor_liquido:parseMoeda(get(row,'Comissão do Produtor'))||valor*0.9,
      status:'aprovado',metodo_pagamento:mapMetodo(get(row,'Forma de pagamento')),
      utm_source:get(row,'utm_source'),
      comprador_nome:get(row,'Nome/Razão social do membro'),comprador_email:get(row,'E-mail do membro'),
      afiliado_nome:afilRaw||null,afiliado_email:afilEmail,data_venda:data,
    });
  }
  return result;
}

// ── Lastlink CSV customizado (formato: data,status,plataforma,oferta,valor,...) ──
function importarLastlinkCSV(linhas) {
  const hdrs=parseCSVLine(linhas[0]).map(h=>h.replace(/^"|"$/g,'').trim().toLowerCase());
  const idx={};hdrs.forEach((h,i)=>{idx[h]=i;});
  const get=(row,...nomes)=>{for(const n of nomes)if(idx[n]!==undefined)return String(row[idx[n]]||'').trim().replace(/^"|"$/g,'');return '';};
  const result=[];
  for(let i=1;i<linhas.length;i++){
    const row=parseCSVLine(linhas[i]);if(row.length<4)continue;
    const statusRawL = get(row,'status').toLowerCase();
    const statusMapL  = {
      'aprovado':'aprovado','paid':'aprovado','approved':'aprovado','complete':'aprovado',
      'reembolsado':'reembolsado','refunded':'reembolsado','refund':'reembolsado'
    };
    const statusFinalL = statusMapL[statusRawL];
    if(!statusFinalL) continue; // ignora pendente, etc.
    const data=parseData(get(row,'data'));if(!data)continue;
    const valor=parseMoeda(get(row,'valor'));if(!valor)continue;
    const ofertaRaw=get(row,'oferta');
    const nomeProduto=ofertaRaw.includes(',')?ofertaRaw.split(',')[0].trim():ofertaRaw;
    result.push({
      plataforma:'lastlink',evento:'csv_import',
      produto_nome: nomeProduto,
      codigo_externo: nomeProduto,
      produto_id_externo: null,
      valor_bruto: parseFloat(get(row,'valor'))||0,
      valor_liquido: parseFloat(get(row,'valor_liquido'))||0,
      status: statusFinalL,
      metodo_pagamento: mapMetodo(get(row,'metodo')),
      utm_source: get(row,'utm_source')||null,
      comprador_nome: get(row,'comprador')||null,
      comprador_email: get(row,'email')||null,
      afiliado_nome: null,
      afiliado_email: get(row,'afiliado_email')||null,
      data_venda: data,
    });
  }
  return result;
}

// ── Genérico ──
function importarGenerico(linhas,sep) {
  const parse=sep===';'?parseCSVLineSemi:parseCSVLine;
  const hdrs=parse(linhas[0]).map(h=>h.replace(/^"|"$/g,'').trim().toLowerCase());
  const idx={
    data:hdrs.findIndex(h=>['data','data_venda','date'].includes(h)),
    valor:hdrs.findIndex(h=>['valor','valor_bruto','value','amount'].includes(h)),
    oferta:hdrs.findIndex(h=>['oferta','oferta_nome','produto','product'].includes(h)),
    plat:hdrs.findIndex(h=>['plataforma','platform'].includes(h)),
    status:hdrs.findIndex(h=>h==='status'),
    metodo:hdrs.findIndex(h=>['metodo','pagamento','payment'].includes(h)),
    email:hdrs.findIndex(h=>['email','comprador_email'].includes(h)),
    afEmail:hdrs.findIndex(h=>['afiliado_email','affiliate_email'].includes(h)),
    utm:hdrs.findIndex(h=>h==='utm_source'),
  };
  if(idx.data<0||idx.valor<0)return null;
  const result=[];
  for(let i=1;i<linhas.length;i++){
    const cols=parse(linhas[i]);
    const data=parseData(cols[idx.data]);const valor=parseMoeda(cols[idx.valor]);
    if(!data||!valor)continue;
    result.push({
      plataforma:idx.plat>=0?cols[idx.plat]||'importacao':'importacao',evento:'csv_import',
      produto_nome:idx.oferta>=0?cols[idx.oferta]:null,valor_bruto:valor,valor_liquido:valor*0.9,
      status:idx.status>=0?mapStatus(cols[idx.status]):'aprovado',
      metodo_pagamento:idx.metodo>=0?mapMetodo(cols[idx.metodo]):null,
      utm_source:idx.utm>=0?cols[idx.utm]:null,
      comprador_email:idx.email>=0?cols[idx.email]:null,
      afiliado_email:idx.afEmail>=0?cols[idx.afEmail]:null,data_venda:data,
    });
  }
  return result;
}

// ══ IMPORTAÇÃO ══
router.post('/importar-csv', auth, upload.single('arquivo'), (req, res) => {
  try {
    if(!req.file)return res.status(400).json({erro:'Arquivo não enviado'});
    const ext=req.file.originalname.toLowerCase().split('.').pop();
    let registros=[],plataforma='importacao';

    if(ext==='xlsx'||ext==='xls'){
      let XLSX;try{XLSX=require('xlsx');}catch{return res.status(500).json({erro:'Redeploy necessário para instalar xlsx.'});}
      const wb=XLSX.read(req.file.buffer,{type:'buffer',cellDates:true});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:null,raw:false});
      if(!rows.length)return res.status(400).json({erro:'Arquivo vazio'});
      plataforma=detectarPlataforma(rows[0].map(h=>String(h||'')));
      if(plataforma!=='lastlink')return res.status(400).json({erro:'XLSX não reconhecido como Lastlink.'});
      registros=importarLastlinkRows(rows);
    } else {
      let conteudo;
      try{conteudo=req.file.buffer.toString('utf-8');if(conteudo.includes('\uFFFD'))throw new Error();}
      catch{conteudo=req.file.buffer.toString('latin1');}
      conteudo=conteudo.replace(/^\uFEFF/,'');
      const linhas=conteudo.split('\n').map(l=>l.trim()).filter(l=>l);
      if(linhas.length<2)return res.status(400).json({erro:'CSV vazio'});
      const hC=parseCSVLine(linhas[0]);const hS=parseCSVLineSemi(linhas[0]);
      const hdrs=hC.length>=hS.length?hC:hS;
      plataforma=detectarPlataforma(hdrs.map(h=>h.replace(/^"|"$/g,'').trim()));
      if(plataforma==='kiwify')registros=importarKiwify(linhas);
      else if(plataforma==='ticto')registros=importarTicto(linhas);
      else if(plataforma==='lastlink_csv'){registros=importarLastlinkCSV(linhas);plataforma='lastlink';}
      else{
        const sep=hS.length>hC.length?';':',';
        registros=importarGenerico(linhas,sep);
        if(!registros)return res.status(400).json({erro:'CSV deve ter colunas: data e valor (mínimo)'});
      }
    }

    if(!registros||registros.length===0)return res.status(400).json({erro:'Nenhuma linha válida encontrada.'});

    const ins=db.prepare(`INSERT INTO vendas (plataforma,evento,oferta_id,plano_id,categoria_id,codigo_externo,nome_externo,valor_bruto,valor_liquido,metodo_pagamento,status,utm_source,src,comprador_nome,comprador_email,afiliado_nome,afiliado_email,data_venda,criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    let importadas=0;const erros=[];

    db.transaction(()=>{
      for(const r of registros){
        try{
          const vinculo = vincularImportacao(r.produto_nome, r.plataforma, r.codigo_externo, r.produto_id_externo);
          ins.run(r.plataforma,r.evento,
            vinculo.oferta_id||null, vinculo.plano_id||null, vinculo.categoria_id||null,
            r.codigo_externo||null,r.produto_nome||null,
            r.valor_bruto||0,r.valor_liquido||0,r.metodo_pagamento||null,r.status||'aprovado',
            r.utm_source||null,r.src||null,r.comprador_nome||null,r.comprador_email||null,
            r.afiliado_nome||null,r.afiliado_email||null,r.data_venda,
            agoraBrasilia());
          importadas++;
        }catch(e){erros.push(e.message);}
      }
    })();

    db.prepare('INSERT INTO importacoes (nome_arquivo,plataforma,total_linhas,total_importadas) VALUES (?,?,?,?)')
      .run(req.file.originalname,plataforma,registros.length,importadas);
    res.json({ok:true,plataforma,importadas,total_linhas:registros.length,erros:erros.slice(0,5)});
  }catch(e){console.error('Import:',e.message);res.status(500).json({erro:'Erro: '+e.message});}
});

router.get('/importacoes', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM importacoes ORDER BY criado_em DESC LIMIT 50').all());
});

// ══ ROTAS PÚBLICAS ══
router.get('/ofertas-publicas', (req, res) => {
  res.json(db.prepare('SELECT id,nome,tipo FROM ofertas WHERE ativo=1 ORDER BY nome').all());
});
router.post('/registros-vendedor', (req, res) => {
  const {slug,produto_id,data_registro,canal,qtd_leads,qtd_conversoes,valor_total,status,observacao}=req.body;
  if(!slug)return res.status(400).json({erro:'slug obrigatório'});
  const v=db.prepare('SELECT id FROM vendedores WHERE slug=? AND ativo=1').get(slug);
  if(!v)return res.status(404).json({erro:'Não encontrado'});
  try{db.exec(`CREATE TABLE IF NOT EXISTS registros_vendedor (id INTEGER PRIMARY KEY AUTOINCREMENT,vendedor_id INTEGER NOT NULL,oferta_id INTEGER,produto_nome TEXT,data_registro TEXT NOT NULL,canal TEXT,qtd_leads INTEGER DEFAULT 0,qtd_conversoes INTEGER DEFAULT 0,valor_total REAL DEFAULT 0,status TEXT DEFAULT 'concluido',observacao TEXT,criado_em TEXT DEFAULT (datetime('now')))`);}catch{}
  let pNome=null;if(produto_id){const o=db.prepare('SELECT nome FROM ofertas WHERE id=?').get(produto_id);pNome=o?.nome||null;}
  const r=db.prepare('INSERT INTO registros_vendedor (vendedor_id,oferta_id,produto_nome,data_registro,canal,qtd_leads,qtd_conversoes,valor_total,status,observacao) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(v.id,produto_id||null,pNome,data_registro||dataBrasilia(),canal||null,parseInt(qtd_leads)||0,parseInt(qtd_conversoes)||0,parseFloat(valor_total)||0,status||'concluido',observacao||null);
  res.json({ok:true,id:r.lastInsertRowid});
});
router.get('/registros-vendedor/:slug', (req, res) => {
  const v=db.prepare('SELECT id FROM vendedores WHERE slug=? AND ativo=1').get(req.params.slug);
  if(!v)return res.status(404).json({erro:'Não encontrado'});
  try{res.json(db.prepare('SELECT r.*,o.nome as produto_nome FROM registros_vendedor r LEFT JOIN ofertas o ON r.oferta_id=o.id WHERE r.vendedor_id=? ORDER BY r.data_registro DESC LIMIT 30').all(v.id));}
  catch{res.json([]);}
});


// ══ REMAPEAMENTO — vincula vendas sem produto + sincroniza categoria de todas ══
router.post('/remapear-vendas', auth, (req, res) => {
  try {
    // Passo 1: Vincula vendas sem oferta/categoria
    const semVinculo = db.prepare(`
      SELECT id, plataforma, codigo_externo, nome_externo FROM vendas
      WHERE categoria_id IS NULL OR oferta_id IS NULL
    `).all();

    let vinculadas = 0;
    const upd = db.prepare('UPDATE vendas SET oferta_id=?, plano_id=?, categoria_id=? WHERE id=?');

    db.transaction(() => {
      for (const v of semVinculo) {
        const vinculo = vincularImportacao(v.nome_externo, v.plataforma, v.codigo_externo, v.codigo_externo);
        if (vinculo.oferta_id || vinculo.categoria_id) {
          upd.run(vinculo.oferta_id || null, vinculo.plano_id || null, vinculo.categoria_id || null, v.id);
          vinculadas++;
        }
      }
    })();

    // Passo 2: Sincroniza categoria_id de TODAS as vendas já vinculadas
    // (garante que se a categoria do produto foi alterada, as vendas acompanham)
    const sync = db.prepare(`
      UPDATE vendas
      SET categoria_id = (
        SELECT o.categoria_id FROM ofertas o WHERE o.id = vendas.oferta_id
      )
      WHERE oferta_id IS NOT NULL
        AND categoria_id IS NOT (
          SELECT o.categoria_id FROM ofertas o WHERE o.id = vendas.oferta_id
        )
    `).run();

    res.json({
      ok: true,
      total_sem_categoria: semVinculo.length,
      atualizadas: vinculadas,
      categorias_sincronizadas: sync.changes,
    });
  } catch(e) {
    console.error('Remapear:', e.message);
    res.status(500).json({ erro: 'Erro: ' + e.message });
  }
});

module.exports = router;
