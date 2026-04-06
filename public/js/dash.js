
// ── Sidebar mobile ──
function toggleSidebar() {
  const sb = document.querySelector('.sidebar');
  const ov = document.getElementById('sidebar-overlay');
  const open = sb.classList.toggle('open');
  ov.classList.toggle('open', open);
  document.body.style.overflow = open ? 'hidden' : '';
}
// Fecha sidebar ao clicar em item do menu (mobile)
document.querySelectorAll('.nav-item').forEach(n => {
  n.addEventListener('click', () => {
    if (window.innerWidth <= 768) {
      document.querySelector('.sidebar')?.classList.remove('open');
      document.getElementById('sidebar-overlay')?.classList.remove('open');
      document.body.style.overflow = '';
    }
  });
});

// ══════════════════════════════════════════════
// DASH.JS v3 — Performance Dashboard
// ══════════════════════════════════════════════

Chart.defaults.color = '#4a5578';
Chart.defaults.borderColor = '#232b42';
Chart.defaults.font.family = "'Geist Mono', monospace";
Chart.defaults.font.size = 11;

const ACC     = '#6366f1';
const PALETTE = ['#6366f1','#22d3a4','#f59e0b','#f43f5e','#a855f7','#0ea5e9','#ec4899','#84cc16','#f97316','#06b6d4'];
const CAT_CORES = { comercial:'#ec4899', organico:'#22d3a4', pago:'#6366f1', afiliado:'#a855f7', orderbump:'#fb923c', live:'#ef4444' };

let charts = {};
let currentPage = 'resumo';
let vendasPagina = 1;

// ── Auth ──
const getToken = () => localStorage.getItem('dash_token');
function checkAuth() { if (!getToken()) { window.location.href='/login'; return false; } return true; }

// ── Filtros ──
function getFilters() {
  const p    = document.getElementById('f-periodo')?.value    || '30d';
  const plat = document.getElementById('f-plataforma')?.value || '';
  const di   = document.getElementById('f-data-ini')?.value   || '';
  const df   = document.getElementById('f-data-fim')?.value   || '';
  return { periodo:p, plataforma:plat, data_inicio:p==='custom'?di:'', data_fim:p==='custom'?df:'' };
}

document.getElementById('f-periodo')?.addEventListener('change', function() {
  const cd = document.getElementById('custom-dates');
  if (cd) cd.style.display = this.value === 'custom' ? 'flex' : 'none';
  applyFilters();
});

function applyFilters() {
  vendasPagina = 1;
  const bar = document.getElementById('vendas-filtro-bar');
  if (bar) {
    const pg = document.getElementById('pg-vendas-lista');
    pg.innerHTML = '<div class="loading-sm">Carregando...</div>';
  }
  loadPage(currentPage);
  updateTs();
}

function updateTs() {
  const el = document.getElementById('upd-text');
  if (el) el.textContent = 'Agora';
  let s = 0; clearInterval(window._ti);
  window._ti = setInterval(() => { s++; if(el) el.textContent = `${s}s atrás`; }, 1000);
}

// ── Navegação ──
function goPage(id, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('pg-'+id)?.classList.add('active');
  if (el) el.classList.add('active');
  else {
    const match = [...document.querySelectorAll('.nav-item')].find(n => n.getAttribute('onclick')?.includes(`'${id}'`));
    if (match) match.classList.add('active');
  }
  currentPage = id;
  loadPage(id);
}

function loadPage(id) {
  const map = {
    'resumo':             loadResumo,
    'categorias-detalhe': loadCategoriasDetalhe,
    'comercial':          loadComercial,
    'afiliados':          loadAfiliados,
    'vendas-lista':       loadVendasLista,
    'gastos':             loadGastos,
    'webhooks':           loadWebhooks,
    'cfg-canais':         loadCfgCanais,
    'importar':           loadImportar,
    'cfg-admins':         loadCfgAdmins,
  };
  if (map[id]) map[id]();
}

// ── API ──
async function api(path, opts={}) {
  if (!getToken()) { window.location.href='/login'; return null; }
  try {
    const headers = { 'Authorization':'Bearer '+getToken() };
    if (!opts.body || typeof opts.body === 'string') headers['Content-Type'] = 'application/json';
    const r = await fetch('/api/'+path, { headers, ...opts });
    if (r.status === 401) { localStorage.clear(); window.location.href='/login'; return null; }
    return await r.json();
  } catch { return null; }
}

function qs(o) {
  return Object.entries(o).filter(([,v]) => v).map(([k,v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

// ── Formatadores ──
function fR(v) {
  v = Number(v) || 0;
  if (v >= 1000000) return 'R$ '+(v/1000000).toFixed(2).replace('.',',')+' M';
  if (v >= 1000)    return 'R$ '+(v/1000).toFixed(1).replace('.',',')+' k';
  return 'R$ '+v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function fN(v) { return Number(v||0).toLocaleString('pt-BR'); }
function pct(a,b) { return b > 0 ? ((a/b)*100).toFixed(1)+'%' : '0%'; }

// ── KPI card ──
function kpi(label, val, sub='', icon='', hero=false) {
  return `<div class="kpi${hero?' kpi-hero':''}">
    <div class="kpi-label">${icon?`<i class="${icon}" style="opacity:.55;font-size:11px;"></i> `:''}${label}</div>
    <div class="kpi-val sm">${val}</div>
    <div class="kpi-foot"><span class="kpi-sub">${sub}</span></div>
  </div>`;
}

// ── Tipo badge ──
const tipoLabel = { organico:'Orgânico', pago:'Tráfego', comercial:'Comercial', afiliado:'Afiliado', orderbump:'Order Bump', live:'Lives' };
function tipoBadge(tipo) {
  return `<span class="tipo-badge tipo-${tipo||'organico'}">${tipoLabel[tipo]||tipo||'Orgânico'}</span>`;
}

// ── Charts ──
function dc(id) { if(charts[id]){charts[id].destroy();delete charts[id];} }
function hexA(hex,a) {
  const r=/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r?`rgba(${parseInt(r[1],16)},${parseInt(r[2],16)},${parseInt(r[3],16)},${a})`:`rgba(99,102,241,${a})`;
}

function bOpts(legend=false) {
  return {
    responsive:true, maintainAspectRatio:false,
    interaction:{ mode:'index', intersect:false },
    plugins:{
      legend:{ display:legend, labels:{color:'#8892b0',usePointStyle:true,pointStyle:'circle',padding:16} },
      tooltip:{
        enabled:true, backgroundColor:'rgba(13,17,23,.95)', borderColor:'rgba(99,102,241,.3)', borderWidth:1,
        titleColor:'#8892b0', bodyColor:'#e2e8f0', padding:12, cornerRadius:8,
        titleFont:{ family:"'Geist', sans-serif", size:11 },
        bodyFont:{ family:"'Geist Mono', monospace", size:13, weight:'700' },
        callbacks:{
          label: ctx => {
            const v = ctx.parsed.y; if (v === undefined || v === null) return '';
            const lbl = ctx.dataset.label||'';
            if (lbl.toLowerCase().includes('aturamento') || lbl.toLowerCase().includes('valor') || v > 100)
              return ' ' + lbl + ': ' + fR(v);
            return ' ' + lbl + ': ' + Number(v).toLocaleString('pt-BR');
          }
        }
      }
    },
    scales:{
      x:{ grid:{color:'rgba(255,255,255,.025)'}, ticks:{color:'#4a5578'} },
      y:{ grid:{color:'rgba(255,255,255,.025)'}, ticks:{color:'#4a5578'} }
    }
  };
}

function lineC(id, labels, datasets) {
  dc(id); const el = document.getElementById(id); if (!el) return;
  charts[id] = new Chart(el, {type:'line', data:{labels, datasets:datasets.map((d,i)=>({
    label:d.label, data:d.data,
    borderColor:d.color||PALETTE[i%PALETTE.length],
    backgroundColor:hexA(d.color||PALETTE[i%PALETTE.length],0.07),
    tension:.4, fill:true, borderWidth:2, pointRadius:0, pointHoverRadius:5,
    pointHoverBackgroundColor:d.color||PALETTE[i%PALETTE.length],
    pointHoverBorderColor:'#fff', pointHoverBorderWidth:2,
  }))}, options:bOpts(true)});
}

function barC(id, labels, data, color=ACC) {
  dc(id); const el = document.getElementById(id); if (!el) return;
  charts[id] = new Chart(el, {type:'bar',
    data:{labels, datasets:[{data, backgroundColor:Array.isArray(color)?color:color, borderRadius:4, borderSkipped:false}]},
    options:{...bOpts(), plugins:{legend:{display:false}}}});
}

function donutC(id, labels, data, colors) {
  dc(id); const el = document.getElementById(id); if (!el) return;
  charts[id] = new Chart(el, {type:'doughnut',
    data:{labels, datasets:[{data, backgroundColor:colors||PALETTE.slice(0,data.length), borderWidth:0, hoverOffset:6}]},
    options:{responsive:true, maintainAspectRatio:false, cutout:'72%',
      plugins:{legend:{position:'right', labels:{color:'#8892b0',padding:14,font:{size:11},usePointStyle:true,pointStyle:'circle'}}}}});
}

// ══════════════════════════════════════════════
// RESUMO
// ══════════════════════════════════════════════
async function loadResumo() {
  const f = getFilters();
  const [res, diario, ob] = await Promise.all([
    api(`dashboard/resumo?${qs(f)}`),
    api(`dashboard/grafico-plataforma-diario?${qs(f)}`),
    api(`dashboard/orderbump-stats?${qs(f)}`),
  ]);
  if (!res) return;

  document.getElementById('resumo-periodo').textContent =
    `${res.periodo.ini.split('-').reverse().join('/')} até ${res.periodo.fim.split('-').reverse().join('/')}`;

  const pctReembolso = res.fat_bruto > 0 ? ((res.reembolsos_valor/res.fat_bruto)*100).toFixed(1)+'%' : '0%';

  document.getElementById('kpi-main').innerHTML =
    kpi('Faturamento Bruto',  fR(res.fat_bruto),    `${fN(res.total_vendas)} vendas`, 'fas fa-circle-dollar-to-slot', true) +
    kpi('Imposto (6%)',       fR(res.imposto),       'sobre faturamento bruto',        'fas fa-landmark') +
    kpi('Lucro Bruto',        fR(res.lucro_bruto),   'após imposto e reembolsos',      'fas fa-chart-line') +
    kpi('Lucro Líquido',      fR(res.lucro_liquido), `ads: ${fR(res.gastos_ads)}`,     'fas fa-money-bill-trend-up');

  document.getElementById('kpi-sec').innerHTML =
    kpi('Ticket Médio',  fR(res.ticket_medio),   '—',                'fas fa-tag') +
    kpi('Gasto com Ads', fR(res.gastos_ads),      'no período',       'fas fa-rectangle-ad') +
    kpi('Reembolsos',    fR(res.reembolsos_valor), `${fN(res.reembolsos_qtd)} pedidos · ${pctReembolso}`, 'fas fa-rotate-left') +
    kpi('ROI',           res.gastos_ads > 0 ? (res.fat_bruto/res.gastos_ads).toFixed(2)+'x' : '—', 'fat. / gasto ads', 'fas fa-arrow-trend-up');

  // ── Gráfico unificado ──
  if (diario?.length) {
    const plats = ['kiwify','ticto','lastlink'];
    const dias = [...new Set(diario.map(d=>d.dia))].sort();
    const cores = { kiwify:'#22d3a4', ticto:'#f43f5e', lastlink:'#a855f7' };
    const labels = dias.map(d=>d.substring(5).replace('-','/'));

    // Calcula total por dia
    const totalPorDia = dias.map(dia =>
      diario.filter(d=>d.dia===dia).reduce((s,d)=>s+(d.faturamento||0),0)
    );

    const datasets = [
      {
        label:'Total', data:totalPorDia,
        borderColor:'#6366f1', backgroundColor:hexA('#6366f1',0.08),
        tension:.4, fill:true, borderWidth:2.5, pointRadius:0, pointHoverRadius:5,
      },
      ...plats.map(p => ({
        label: p.charAt(0).toUpperCase()+p.slice(1),
        data: dias.map(dia=>diario.find(d=>d.dia===dia&&d.plataforma===p)?.faturamento||0),
        borderColor: cores[p], backgroundColor: hexA(cores[p],0.05),
        tension:.4, fill:false, borderWidth:1.5, pointRadius:0, pointHoverRadius:4,
      }))
    ];

    dc('c-unificado');
    const el = document.getElementById('c-unificado');
    if (el) {
      charts['c-unificado'] = new Chart(el, {
        type:'line',
        data:{ labels, datasets },
        options:{
          ...bOpts(true),
          plugins:{
            ...bOpts(true).plugins,
            legend:{
              display:true,
              position:'top',
              labels:{ color:'#8892b0', usePointStyle:true, pointStyle:'circle', padding:14, font:{size:11} },
              onClick(e, item, legend) {
                // Toggle visibilidade da linha clicada
                const ci = legend.chart;
                const meta = ci.getDatasetMeta(item.datasetIndex);
                meta.hidden = meta.hidden === null ? !ci.data.datasets[item.datasetIndex].hidden : null;
                ci.update();
              }
            }
          }
        }
      });
    }
  }

  // ── Cards por plataforma (lateral) ──
  const fatTotal = res.fat_bruto || 1;
  const platSidebar = document.getElementById('plat-sidebar');
  if (platSidebar) {
    const cores = { kiwify:'#22d3a4', ticto:'#f43f5e', lastlink:'#a855f7' };
    platSidebar.innerHTML = (res.por_plataforma||[]).map(p => `
      <div style="padding:10px 8px;background:var(--bg3);border:1px solid var(--b0);border-radius:8px;">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:${cores[p.plataforma]||'var(--acc)'};margin-bottom:5px;">${p.plataforma}</div>
        <div style="font-size:14px;font-weight:700;font-family:'Geist Mono',monospace;color:var(--t0);">${fR(p.faturamento)}</div>
        <div style="font-size:11px;color:var(--t2);margin-top:2px;">${fN(p.vendas)} vendas</div>
        <div class="pb" style="margin-top:6px;"><div class="pb-fill" style="width:${Math.round(p.faturamento/fatTotal*100)}%;background:${cores[p.plataforma]||'var(--acc)'};"></div></div>
      </div>`).join('') || '<div style="color:var(--t2);font-size:12px;text-align:center;padding:16px 0;">Sem dados</div>';

    // Responsivo: no mobile, colocar inline
    if (window.innerWidth <= 768) {
      platSidebar.style.cssText = 'width:100%;border-left:none;border-top:1px solid var(--b0);padding:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;';
    }
  }

  // ── Tabela de canais ──
  document.getElementById('resumo-total-ofertas').textContent = `${res.por_oferta?.length||0} canais`;
  document.getElementById('tabela-ofertas').innerHTML = `
    <table class="tbl">
      <thead><tr><th>#</th><th>Canal</th><th>Categoria</th><th>Vendas</th><th>Faturamento</th><th>% Total</th><th class="col-hide-mobile">Ticket</th></tr></thead>
      <tbody>${(res.por_oferta||[]).map((o,i) => `<tr>
        <td><span class="rank-n ${i<3?'rank-'+(i+1):'rank-o'}">${i+1}</span></td>
        <td class="bold">${o.oferta}</td>
        <td>${tipoBadge(o.tipo)}</td>
        <td class="mono">${fN(o.vendas)}</td>
        <td class="mono bold">${fR(o.faturamento)}</td>
        <td>
          <div style="display:flex;align-items:center;gap:6px;">
            <div class="pb" style="flex:1;margin:0;min-width:40px;"><div class="pb-fill" style="width:${Math.min(Math.round(o.faturamento/fatTotal*100),100)}%"></div></div>
            <span class="mono" style="min-width:36px;font-size:11px;">${pct(o.faturamento,fatTotal)}</span>
          </div>
        </td>
        <td class="mono col-hide-mobile">${fR(o.ticket)}</td>
      </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t2);">Nenhuma venda no período. Cadastre produtos em Configuração → Categorias & Canais.</td></tr>'}
      </tbody>
    </table>`;

  // ── Pizza por categoria ──
  if (res.por_categoria?.length) {
    const cats = res.por_categoria.filter(c=>c.faturamento>0).slice(0,6);
    donutC('c-pizza', cats.map(c=>c.categoria), cats.map(c=>c.faturamento),
      cats.map(c=>CAT_CORES[c.tipo]||PALETTE[0]));
  }

  // ── Método de pagamento ──
  if (res.por_metodo?.length) {
    const metodos = res.por_metodo;
    const coresMet = { pix:'#22d3a4', cartao:'#6366f1', boleto:'#f59e0b' };
    const labelMet = { pix:'PIX', cartao:'Cartão', boleto:'Boleto' };
    donutC('c-metodo', metodos.map(m=>labelMet[m.metodo]||m.metodo), metodos.map(m=>m.qtd),
      metodos.map(m=>coresMet[m.metodo]||'#8892b0'));

    const total = metodos.reduce((s,m)=>s+m.qtd,0);
    document.getElementById('metodo-lista').innerHTML = metodos.map(m=>`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:7px;">
          <div style="width:8px;height:8px;border-radius:50%;background:${coresMet[m.metodo]||'#8892b0'};flex-shrink:0;"></div>
          <span style="font-size:12.5px;">${labelMet[m.metodo]||m.metodo}</span>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12.5px;font-weight:700;font-family:'Geist Mono',monospace;">${pct(m.qtd,total)}</div>
          <div style="font-size:11px;color:var(--t2);">${fN(m.qtd)} vendas</div>
        </div>
      </div>`).join('');
  }

  // ── Order Bump ──
  const obEl = document.getElementById('ob-stats');
  if (obEl && ob) {
    obEl.innerHTML = `
      <div style="text-align:center;padding:8px 0 16px;">
        <div style="font-size:42px;font-weight:800;font-family:'Geist Mono',monospace;background:linear-gradient(135deg,#fb923c,#f59e0b);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;">${ob.conversao_pct}%</div>
        <div style="font-size:12px;color:var(--t2);margin-top:4px;">das vendas incluíram order bump</div>
      </div>
      <div style="display:flex;justify-content:space-around;border-top:1px solid var(--b0);padding-top:14px;">
        <div style="text-align:center;">
          <div style="font-size:16px;font-weight:700;font-family:'Geist Mono',monospace;color:var(--t0);">${fN(ob.ob_vendas)}</div>
          <div style="font-size:11px;color:var(--t2);margin-top:2px;">vendas OB</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:16px;font-weight:700;font-family:'Geist Mono',monospace;color:var(--yn);">${fR(ob.ob_faturamento)}</div>
          <div style="font-size:11px;color:var(--t2);margin-top:2px;">faturamento OB</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:16px;font-weight:700;font-family:'Geist Mono',monospace;color:var(--t0);">${fN(ob.total_vendas)}</div>
          <div style="font-size:11px;color:var(--t2);margin-top:2px;">total vendas</div>
        </div>
      </div>`;
  }
}


async function loadCategoriasDetalhe() {
  const f = getFilters();
  const [res, diario] = await Promise.all([
    api(`dashboard/resumo?${qs(f)}`),
    api(`dashboard/grafico-ofertas-diario?${qs(f)}`),
  ]);
  if (!res) return;

  const top4 = (res.por_categoria||[]).slice(0,4);
  document.getElementById('kpi-cat-top').innerHTML =
    top4.map((c,i) => kpi(c.categoria, fR(c.faturamento), `${fN(c.vendas)} vendas`, 'fas fa-tag', i===0)).join('') +
    (top4.length < 4 ? kpi('Canais Ativos', fN(res.por_oferta?.length||0), 'no período', 'fas fa-chart-pie') : '');

  if (diario?.length) {
    const canais = [...new Set(diario.map(d=>d.oferta))];
    const dias = [...new Set(diario.map(d=>d.dia))].sort();
    lineC('c-cat-linha', dias.map(d=>d.substring(5).replace('-','/')),
      canais.slice(0,8).map((o,i) => ({
        label: o, color: PALETTE[i%PALETTE.length],
        data: dias.map(dia=>diario.find(d=>d.dia===dia&&d.oferta===o)?.faturamento||0)
      })));
  }

  const fatTotal = res.fat_bruto || 1;
  document.getElementById('tabela-cat-detalhe').innerHTML = `
    <table class="tbl">
      <thead><tr><th>#</th><th>Canal</th><th>Categoria</th><th>Vendas</th><th>Faturamento</th><th>% Total</th><th>Ticket</th></tr></thead>
      <tbody>${(res.por_oferta||[]).map((o,i) => `<tr>
        <td><span class="rank-n ${i<3?'rank-'+(i+1):'rank-o'}">${i+1}</span></td>
        <td class="bold">${o.oferta}</td>
        <td>${tipoBadge(o.tipo)}</td>
        <td class="mono">${fN(o.vendas)}</td>
        <td class="mono bold">${fR(o.faturamento)}</td>
        <td class="mono">${pct(o.faturamento,fatTotal)}</td>
        <td class="mono">${fR(o.ticket)}</td>
      </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t2);">Nenhuma venda no período.</td></tr>'}
      </tbody>
    </table>`;
}

// ══════════════════════════════════════════════
// COMERCIAL
// ══════════════════════════════════════════════
async function loadComercial() {
  const f = getFilters();
  const data = await api(`dashboard/comercial?${qs(f)}`);
  if (!data) return;
  const { afiliados=[], total_vendas=0, total_faturamento=0, ofertas_comercial=[] } = data;

  document.getElementById('kpi-comercial').innerHTML =
    kpi('Vendedores Ativos', fN(afiliados.length),  'com vendas',    'fas fa-users', true) +
    kpi('Vendas Comercial',  fN(total_vendas),       'no período',    'fas fa-check-circle') +
    kpi('Faturamento',       fR(total_faturamento),  'via comercial', 'fas fa-circle-dollar-to-slot') +
    kpi('Ticket Médio',      total_vendas>0?fR(total_faturamento/total_vendas):'—', '—', 'fas fa-tag');

  const cfgHtml = ofertas_comercial.length
    ? `<div style="display:flex;gap:8px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--b0);">
        <span style="font-size:11.5px;color:var(--t2);">Produtos comercial:</span>
        ${ofertas_comercial.map(o=>`<span class="tag tag-yn">${o.nome}</span>`).join('')}
       </div>`
    : `<div style="padding:12px 16px;background:var(--ynd);font-size:12.5px;color:var(--yn);border-bottom:1px solid rgba(245,158,11,.2);">
        <i class="fas fa-triangle-exclamation" style="margin-right:6px;"></i>
        Nenhum produto da categoria <strong>Comercial</strong>. Vá em <strong>Configuração → Categorias & Canais</strong>.
       </div>`;

  document.getElementById('tabela-comercial').innerHTML = cfgHtml + (afiliados.length ? `
    <table class="tbl">
      <thead><tr><th>#</th><th>Vendedor</th><th>E-mail</th><th>Plataformas</th><th>Vendas</th><th>Faturamento</th><th>% Comercial</th><th>Ticket</th></tr></thead>
      <tbody>${afiliados.map((a,i) => `<tr>
        <td><span class="rank-n ${i<3?'rank-'+(i+1):'rank-o'}">${i+1}</span></td>
        <td class="bold">${a.nome}</td>
        <td style="color:var(--t2);font-size:12px;">${a.email||'—'}</td>
        <td><span class="tag tag-acc" style="font-size:10px;">${a.plataformas||'—'}</span></td>
        <td class="mono">${fN(a.vendas)}</td>
        <td class="mono bold">${fR(a.faturamento)}</td>
        <td class="mono">${pct(a.faturamento,total_faturamento)}</td>
        <td class="mono">${fR(a.ticket)}</td>
      </tr>`).join('')}
      </tbody>
    </table>` : `<div class="loading-sm">Nenhuma venda comercial no período.</div>`);
}

// ══════════════════════════════════════════════
// AFILIADOS
// ══════════════════════════════════════════════
async function loadAfiliados() {
  const f = getFilters();
  const data = await api(`dashboard/afiliados?${qs(f)}`);
  if (!data) return;
  const { afiliados=[], total_vendas=0, total_faturamento=0 } = data;

  document.getElementById('kpi-afiliados').innerHTML =
    kpi('Afiliados Ativos', fN(afiliados.length),   'com vendas',    'fas fa-handshake', true) +
    kpi('Vendas Afiliados', fN(total_vendas),        'no período',    'fas fa-check-circle') +
    kpi('Faturamento',      fR(total_faturamento),   'via afiliados', 'fas fa-circle-dollar-to-slot') +
    kpi('Ticket Médio',     total_vendas>0?fR(total_faturamento/total_vendas):'—', '—', 'fas fa-tag');

  document.getElementById('tabela-afiliados').innerHTML = afiliados.length ? `
    <table class="tbl">
      <thead><tr><th>#</th><th>Afiliado</th><th>E-mail</th><th>Plataformas</th><th>Vendas</th><th>Faturamento</th><th>% Total</th><th>Ticket</th></tr></thead>
      <tbody>${afiliados.map((a,i) => `<tr>
        <td><span class="rank-n ${i<3?'rank-'+(i+1):'rank-o'}">${i+1}</span></td>
        <td class="bold">${a.nome}</td>
        <td style="color:var(--t2);font-size:12px;">${a.email||'—'}</td>
        <td><span class="tag tag-acc" style="font-size:10px;">${a.plataformas||'—'}</span></td>
        <td class="mono">${fN(a.vendas)}</td>
        <td class="mono bold">${fR(a.faturamento)}</td>
        <td class="mono">${pct(a.faturamento,total_faturamento)}</td>
        <td class="mono">${fR(a.ticket)}</td>
      </tr>`).join('')}
      </tbody>
    </table>` :
    `<div class="loading-sm">Nenhum afiliado identificado no período.</div>`;
}

// ══════════════════════════════════════════════
// VENDAS LISTA — ordenadas do mais recente
// ══════════════════════════════════════════════
async function loadVendasLista() {
  const f = getFilters();
  const pg = document.getElementById('pg-vendas-lista');

  if (!document.getElementById('vendas-filtro-bar')) {
    pg.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
        <h1 style="font-size:18px;font-weight:700;">Todas as Vendas</h1>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;" id="vendas-filtro-bar">
        <div class="f-group">
          <span class="f-label">Categoria</span>
          <select class="f-select" id="vl-cat" onchange="vendasPagina=1;_reloadVendas()" style="min-width:140px;">
            <option value="">Todas</option>
          </select>
        </div>
        <div class="f-group">
          <span class="f-label">Plataforma</span>
          <select class="f-select" id="vl-plat" onchange="vendasPagina=1;_reloadVendas()">
            <option value="">Todas</option>
            <option value="kiwify">Kiwify</option>
            <option value="ticto">Ticto</option>
            <option value="lastlink">Lastlink</option>
            <option value="importacao">Importação</option>
          </select>
        </div>
      </div>
      <div class="card">
        <div style="overflow-x:auto;" id="tabela-vendas"><div class="loading-sm">Carregando...</div></div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-top:1px solid var(--b0);" id="vendas-pagination"></div>
      </div>`;

    const cats = await api('categorias');
    if (cats) {
      const sel = document.getElementById('vl-cat');
      cats.forEach(c => { const opt=document.createElement('option'); opt.value=c.id; opt.textContent=c.nome; sel.appendChild(opt); });
    }
  }

  await _reloadVendas();
}

async function _reloadVendas() {
  const f = getFilters();
  const catId  = document.getElementById('vl-cat')?.value  || '';
  const plat   = document.getElementById('vl-plat')?.value || '';
  const params = { periodo:f.periodo, data_inicio:f.data_inicio, data_fim:f.data_fim, pagina:vendasPagina, por_pagina:100 };
  if (catId) params.categoria_id = catId;
  if (plat)  params.plataforma = plat;

  const data = await api(`vendas?${qs(params)}`);
  if (!data) return;

  const { vendas=[], total=0, pagina=1, total_paginas=1 } = data;
  const metodos = {cartao:'Cartão',pix:'PIX',boleto:'Boleto'};
  const inicio = (pagina-1)*100+1;
  const fim2   = Math.min(pagina*100, total);

  document.getElementById('tabela-vendas').innerHTML = vendas.length ? `
    <table class="tbl">
      <thead><tr>
        <th>Data/Hora</th><th>Canal</th><th>Categoria</th><th>Plataforma</th>
        <th>Valor</th><th>Método</th><th>Comprador</th><th>Afiliado</th>
      </tr></thead>
      <tbody>${vendas.map(v => `<tr>
        <td class="mono" style="white-space:nowrap;">${(v.criado_em||v.data_venda||'').substring(0,16).replace('T',' ')}</td>
        <td class="bold">${v.oferta_nome||v.nome_externo||'—'}</td>
        <td>${tipoBadge(v.oferta_tipo)}</td>
        <td><span class="tag tag-acc" style="font-size:10px;">${v.plataforma}</span></td>
        <td class="mono bold">${fR(v.valor_bruto)}</td>
        <td style="color:var(--t2);">${metodos[v.metodo_pagamento]||v.metodo_pagamento||'—'}</td>
        <td style="font-size:12px;">${v.comprador_nome||v.comprador_email||'—'}</td>
        <td style="font-size:12px;color:var(--t2);">${v.afiliado_nome||v.afiliado_email||'—'}</td>
      </tr>`).join('')}
      </tbody>
    </table>` : '<div class="loading-sm">Nenhuma venda no período.</div>';

  document.getElementById('vendas-pagination').innerHTML = `
    <span style="font-size:12px;color:var(--t2);">${total>0?fN(inicio)+'–'+fN(fim2)+' de '+fN(total)+' vendas':'0 vendas'}</span>
    <div style="display:flex;gap:6px;align-items:center;">
      <button class="btn btn-ghost btn-sm" onclick="vendasPagina=1;_reloadVendas()" ${pagina<=1?'disabled':''}>«</button>
      <button class="btn btn-ghost btn-sm" onclick="vendasPagina--;_reloadVendas()" ${pagina<=1?'disabled':''}>‹</button>
      <span style="font-size:12.5px;font-family:'Geist Mono',monospace;padding:0 8px;">${pagina} / ${total_paginas}</span>
      <button class="btn btn-ghost btn-sm" onclick="vendasPagina++;_reloadVendas()" ${pagina>=total_paginas?'disabled':''}>›</button>
      <button class="btn btn-ghost btn-sm" onclick="vendasPagina=${total_paginas};_reloadVendas()" ${pagina>=total_paginas?'disabled':''}>»</button>
    </div>`;
}

// ══════════════════════════════════════════════
// GASTOS
// ══════════════════════════════════════════════
async function loadGastos() {
  const f = getFilters();
  const [gastos, lista] = await Promise.all([
    api(`dashboard/gastos?${qs(f)}`),
    api(`dashboard/gastos-lista?${qs(f)}`),
  ]);
  loadContasAds();
  if (!gastos) return;

  const total = gastos.reduce((s,g)=>s+g.total,0);
  document.getElementById('kpi-gastos').innerHTML =
    kpi('Total Gasto',  fR(total),                                        'no período', 'fas fa-rectangle-ad', true) +
    kpi('Meta Ads',     fR(gastos.find(g=>g.fonte==='meta')?.total||0),   '',           'fab fa-facebook-f') +
    kpi('Google Ads',   fR(gastos.find(g=>g.fonte==='google')?.total||0), '',           'fab fa-google') +
    kpi('TikTok Ads',   fR(gastos.find(g=>g.fonte==='tiktok')?.total||0), '',           'fab fa-tiktok');

  if (gastos.length) barC('c-gastos-fonte', gastos.map(g=>g.fonte), gastos.map(g=>g.total), PALETTE.slice(0,gastos.length));

  const fonteNome = {meta:'Meta Ads',google:'Google Ads',tiktok:'TikTok Ads',promover:'Impulsionar (Meta)',youtube:'YouTube',outros:'Outros'};
  document.getElementById('tabela-gastos').innerHTML = lista?.length ? `
    <table class="tbl">
      <thead><tr><th>Data</th><th>Fonte</th><th>Campanha</th><th>Valor</th><th></th></tr></thead>
      <tbody>${lista.map(g => `<tr>
        <td class="mono">${g.data_gasto.substring(5).replace('-','/')}</td>
        <td class="bold">${fonteNome[g.fonte]||g.fonte}</td>
        <td style="color:var(--t2);">${g.campanha||'—'}</td>
        <td class="mono bold">${fR(g.valor)}</td>
        <td><button class="btn btn-danger btn-sm" onclick="deletarGasto(${g.id})"><i class="fas fa-trash"></i></button></td>
      </tr>`).join('')}
      </tbody>
    </table>` : '<div class="loading-sm">Nenhum gasto registrado no período.</div>';
}

async function deletarGasto(id) {
  if (!confirm('Excluir este lançamento?')) return;
  await api(`dashboard/gastos/${id}`, {method:'DELETE'});
  toast('Excluído','ok'); loadGastos();
}

function openModalGasto() {
  const hoje = new Date().toISOString().split('T')[0];
  // Define data fim como hoje e data início como dia 1 do mês atual
  const ini = hoje.substring(0,7) + '-01';
  const el1 = document.getElementById('g-data-ini');
  const el2 = document.getElementById('g-data-fim');
  if (el1) el1.value = ini;
  if (el2) el2.value = hoje;
  const elV = document.getElementById('g-valor');
  if (elV) elV.value = '';
  openModal('modal-gasto');
}

async function salvarGasto() {
  const fonte   = document.getElementById('g-fonte')?.value    || 'meta';
  const dataIni = document.getElementById('g-data-ini')?.value || '';
  const dataFim = document.getElementById('g-data-fim')?.value || '';
  const valor   = document.getElementById('g-valor')?.value    || '';

  if (!valor || !dataIni || !dataFim) { toast('Preencha todos os campos','err'); return; }
  if (dataIni > dataFim) { toast('Data início não pode ser maior que data fim','err'); return; }

  // Período no campo campanha para exibição no histórico
  const fmtData = d => d.split('-').reverse().join('/');
  const campanha = dataIni === dataFim ? fmtData(dataIni) : `${fmtData(dataIni)} a ${fmtData(dataFim)}`;

  // Envia data_inicio e data_fim — o backend distribui o valor por dia
  const body = { fonte, data_inicio: dataIni, data_fim: dataFim, valor, campanha };
  const r = await api('dashboard/gastos', {method:'POST', body:JSON.stringify(body)});
  if (!r?.ok) { toast(r?.erro||'Erro','err'); return; }
  const msg = r.dias > 1 ? `Gasto distribuído em ${r.dias} dias!` : 'Gasto registrado!';
  toast(msg,'ok'); closeModal('modal-gasto'); loadGastos();
}

// ══════════════════════════════════════════════
// WEBHOOKS — com log do último evento
// ══════════════════════════════════════════════
async function loadWebhooks() {
  const status = await api('dashboard/webhooks-status');
  const plats = [
    {name:'Kiwify', color:'#22d3a4', plat:'kiwify', url:'/api/webhooks/kiwify'},
    {name:'Ticto',  color:'#f43f5e', plat:'ticto',  url:'/api/webhooks/ticto'},
  ];
  document.getElementById('wh-cards').innerHTML = plats.map(p => {
    const s    = status?.find(w=>w.plataforma===p.plat);
    const mins = s?.ultimo_evento ? Math.floor((Date.now()-new Date(s.ultimo_evento))/60000) : null;
    const dotCls = mins===null?'off':mins<30?'on':mins<120?'warn':'off';
    const log = s?.ultimo_log;
    return `<div class="card">
      <div class="card-h">
        <span class="card-title" style="color:${p.color};">${p.name}</span>
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="wh-dot ${dotCls}"></span>
          <span style="font-size:11px;color:var(--t2);">${mins===null?'Sem eventos':mins<1?'Agora':mins<60?`${mins}min atrás`:`${Math.floor(mins/60)}h atrás`}</span>
        </div>
      </div>
      <div class="card-b">
        <div style="margin-bottom:12px;">
          <div style="font-size:10px;color:var(--t2);margin-bottom:5px;text-transform:uppercase;letter-spacing:.5px;font-weight:700;">URL para configurar na plataforma</div>
          <code style="display:block;padding:9px 11px;font-size:11px;word-break:break-all;">${location.origin}${p.url}</code>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
          <div><div style="font-size:10px;color:var(--t2);margin-bottom:3px;">Eventos (30d)</div>
            <div style="font-size:20px;font-weight:700;font-family:'Geist Mono',monospace;color:${p.color};">${fN(s?.total_30d||0)}</div>
          </div>
        </div>
        ${log ? `<div style="background:var(--bg3);border:1px solid var(--b0);border-radius:var(--rs);padding:9px 12px;margin-bottom:10px;">
          <div style="font-size:10px;color:var(--t2);margin-bottom:4px;text-transform:uppercase;letter-spacing:.4px;font-weight:700;">Último evento</div>
          <div style="font-size:12px;color:var(--t0);font-weight:500;">${log.payload_resumo||'—'}</div>
          <div style="font-size:11px;color:var(--t2);margin-top:3px;">${log.criado_em||''}</div>
        </div>` : ''}
        <button class="btn btn-ghost btn-sm" style="width:100%;justify-content:center;" onclick="testarWh('${p.plat}')">
          <i class="fas fa-rotate"></i> Testar conexão
        </button>
      </div>
    </div>`;
  }).join('');
}

async function testarWh(plat) {
  const payloads = {
    kiwify:   {event:'order_approved',data:{product:{name:'Teste',id:'test'},order_value:100,payment:{payment_method:'pix'}}},
    ticto:    {version:'2.0',status:'authorized',payment_method:'pix',order:{id:1,hash:'TEST',transaction_hash:'TEST',paid_amount:10000,installments:1,order_date:'2024-01-01 00:00:00'},item:{product_name:'Teste',product_id:1,offer_name:'Teste',offer_id:1,offer_code:'TEST',amount:10000},tracking:{utm_source:'Não Informado',src:'Não Informado'},customer:{name:'Teste',email:'teste@teste.com'},affiliates:[],producer:{amount:9000}},
    lastlink: {event_type:'sale_approved',sale:{product_name:'Teste',product_id:'test',amount:10000}},
  };
  try {
    const r = await fetch(`/api/webhooks/${plat}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payloads[plat])});
    const d = await r.json();
    toast(d.ok ? `${plat}: recebido!` : `Erro: ${d.erro}`,'ok');
    setTimeout(() => loadWebhooks(), 800);
  } catch { toast('Erro de conexão','err'); }
}

// ══════════════════════════════════════════════
// CFG CANAIS — Categorias + Ofertas + Planos
// ══════════════════════════════════════════════
async function loadCfgCanais() {
  const [cats, ofertas, planos] = await Promise.all([
    api('categorias'),
    api('ofertas'),
    api('planos'),
  ]);
  if (!cats) return;

  const corpo = document.getElementById('cfg-canais-corpo');
  if (!cats.length) {
    corpo.innerHTML = '<div class="loading-sm">Nenhuma categoria encontrada.</div>';
    return;
  }

  corpo.innerHTML = cats.map(cat => {
    const ofsDecat = (ofertas||[]).filter(o => o.categoria_id === cat.id);
    const corCat = CAT_CORES[cat.tipo] || '#6366f1';

    const linhasOfertas = ofsDecat.map(o => {
      const planosDeOf = (planos||[]).filter(p => p.oferta_id === o.id);

      const linhasPlanos = planosDeOf.length
        ? planosDeOf.map(p => `
          <tr style="background:var(--bg3);">
            <td style="padding-left:40px;"><i class="fas fa-arrow-turn-down-right" style="color:var(--t3);margin-right:6px;font-size:10px;"></i><span style="font-size:12.5px;color:var(--t0);">${p.nome}</span></td>
            <td><span style="font-size:11px;color:var(--t2);">Plano específico</span></td>
            <td>${p.cod_kiwify?`<code>${p.cod_kiwify}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
            <td>${p.cod_ticto?`<code>${p.cod_ticto}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
            <td>${p.cod_lastlink?`<code>${p.cod_lastlink}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
            <td style="display:flex;gap:5px;">
              <button class="btn btn-ghost btn-sm" onclick="editarPlano(${p.id})"><i class="fas fa-pencil"></i></button>
              <button class="btn btn-danger btn-sm" onclick="excluirPlano(${p.id})"><i class="fas fa-trash"></i></button>
            </td>
          </tr>`).join('')
        : '';

      return `
        <tr>
          <td class="bold" style="padding-left:28px;">${o.nome}
            <span style="font-size:10px;color:var(--t2);margin-left:6px;">(Geral)</span>
          </td>
          <td><span style="font-size:11px;color:var(--t2);">Produto-pai</span></td>
          <td>${o.cod_kiwify?`<code>${o.cod_kiwify}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
          <td>${o.cod_ticto?`<code>${o.cod_ticto}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
          <td>${o.cod_lastlink?`<code>${o.cod_lastlink}</code>`:'<span style="color:var(--t3);">—</span>'}</td>
          <td style="display:flex;gap:5px;">
            <button class="btn btn-ghost btn-sm" title="Novo plano" onclick="abrirModalPlano(${o.id})"><i class="fas fa-plus"></i></button>
            <button class="btn btn-ghost btn-sm" onclick="editarOferta(${o.id})"><i class="fas fa-pencil"></i></button>
            <button class="btn btn-danger btn-sm" onclick="excluirOferta(${o.id})"><i class="fas fa-trash"></i></button>
          </td>
        </tr>
        ${linhasPlanos}`;
    }).join('');

    return `<div class="cat-block">
      <div class="cat-block-header" onclick="toggleCatBlock(this)">
        <div class="cat-block-title">
          <div style="width:10px;height:10px;border-radius:50%;background:${corCat};flex-shrink:0;"></div>
          ${tipoBadge(cat.tipo)}
          <span>${cat.nome}</span>
          <span style="font-size:11px;color:var(--t2);">${ofsDecat.length} produto(s)</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation();abrirModalOferta(${cat.id})">
            <i class="fas fa-plus"></i> Produto
          </button>
          <i class="fas fa-chevron-down" style="color:var(--t2);font-size:11px;transition:transform .2s;"></i>
        </div>
      </div>
      <div class="cat-block-body">
        ${ofsDecat.length ? `
        <table class="tbl">
          <thead><tr>
            <th>Nome</th><th>Tipo</th>
            <th style="color:var(--up);">Kiwify</th>
            <th style="color:var(--dn);">Ticto</th>
            <th style="color:#a855f7;">Lastlink</th>
            <th></th>
          </tr></thead>
          <tbody>${linhasOfertas}</tbody>
        </table>` : `<div class="loading-sm" style="padding:18px;">Nenhum produto cadastrado nesta categoria.</div>`}
      </div>
    </div>`;
  }).join('');
}

function toggleCatBlock(header) {
  const body = header.nextElementSibling;
  const icon = header.querySelector('.fa-chevron-down');
  body.classList.toggle('hidden');
  if (icon) icon.style.transform = body.classList.contains('hidden') ? 'rotate(-90deg)' : '';
}

// ── CRUD Ofertas ──
async function abrirModalOferta(categoriaId) {
  _limparOfertaForm();
  // Preenche o select de categorias
  const cats = await api('categorias');
  const sel = document.getElementById('of_categoria_id');
  sel.innerHTML = '<option value="">Selecione...</option>';
  (cats||[]).forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id; opt.textContent = c.nome;
    if (c.id === categoriaId) opt.selected = true;
    sel.appendChild(opt);
  });
  document.getElementById('oferta-modal-title').textContent = 'Novo Produto';
  openModal('modal-oferta');
  setTimeout(() => document.getElementById('of_nome')?.focus(), 100);
}

async function editarOferta(id) {
  const ofertas = await api('ofertas');
  const o = ofertas?.find(x => x.id === id);
  if (!o) return;
  _limparOfertaForm();
  const cats = await api('categorias');
  const sel = document.getElementById('of_categoria_id');
  sel.innerHTML = '<option value="">Selecione...</option>';
  (cats||[]).forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id; opt.textContent = c.nome;
    if (c.id === o.categoria_id) opt.selected = true;
    sel.appendChild(opt);
  });
  document.getElementById('of_id').value       = o.id;
  document.getElementById('of_nome').value     = o.nome || '';
  document.getElementById('of_desc').value     = o.descricao || '';
  document.getElementById('of_kiwify').value   = o.cod_kiwify || '';
  document.getElementById('of_ticto').value    = o.cod_ticto || '';
  document.getElementById('of_lastlink').value = o.cod_lastlink || '';
  document.getElementById('oferta-modal-title').textContent = 'Editar Produto';
  openModal('modal-oferta');
}

async function excluirOferta(id) {
  if (!confirm('Excluir este produto? Os planos vinculados também serão removidos.')) return;
  await api(`ofertas/${id}`, {method:'DELETE'});
  toast('Produto excluído','ok'); loadCfgCanais();
}

function _limparOfertaForm() {
  ['of_id','of_nome','of_desc','of_kiwify','of_ticto','of_lastlink'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
}

let _ofSalvando = false;
document.getElementById('btn-salvar-oferta')?.addEventListener('click', async function(e) {
  e.preventDefault();
  if (_ofSalvando) return;
  _ofSalvando = true;
  try {
    const id       = document.getElementById('of_id')?.value || '';
    const nome     = (document.getElementById('of_nome')?.value || '').trim();
    const catId    = document.getElementById('of_categoria_id')?.value || '';
    if (!nome) { toast('Nome obrigatório','err'); document.getElementById('of_nome')?.focus(); return; }
    const body = {
      nome,
      descricao:    (document.getElementById('of_desc')?.value     || '').trim(),
      categoria_id: catId ? parseInt(catId) : null,
      tipo:         catId ? null : 'organico',
      cod_kiwify:   (document.getElementById('of_kiwify')?.value   || '').trim(),
      cod_ticto:    (document.getElementById('of_ticto')?.value    || '').trim(),
      cod_lastlink: (document.getElementById('of_lastlink')?.value || '').trim(),
    };
    // Herda o tipo da categoria
    if (catId) {
      const cats = await api('categorias');
      const cat = cats?.find(c => c.id === parseInt(catId));
      if (cat) body.tipo = cat.tipo;
    }
    const r = id
      ? await api(`ofertas/${id}`, {method:'PUT',  body:JSON.stringify(body)})
      : await api('ofertas',       {method:'POST', body:JSON.stringify(body)});
    if (!r?.ok) { toast(r?.erro||'Erro ao salvar','err'); return; }
    toast('Produto salvo!','ok');
    closeModal('modal-oferta');
    _limparOfertaForm();
    loadCfgCanais();
  } finally { _ofSalvando = false; }
});

// ── CRUD Planos ──
async function abrirModalPlano(ofertaId) {
  _limparPlanoForm();
  await _preencherSelectOfertas(ofertaId);
  document.getElementById('plano-modal-title').textContent = 'Novo Plano / Canal';
  openModal('modal-plano');
  setTimeout(() => document.getElementById('pl_nome')?.focus(), 100);
}

async function editarPlano(id) {
  const planos = await api('planos');
  const p = planos?.find(x => x.id === id);
  if (!p) return;
  _limparPlanoForm();
  await _preencherSelectOfertas(p.oferta_id);
  document.getElementById('pl_id').value       = p.id;
  document.getElementById('pl_nome').value     = p.nome || '';
  document.getElementById('pl_desc').value     = p.descricao || '';
  document.getElementById('pl_kiwify').value   = p.cod_kiwify || '';
  document.getElementById('pl_ticto').value    = p.cod_ticto || '';
  document.getElementById('pl_lastlink').value = p.cod_lastlink || '';
  document.getElementById('plano-modal-title').textContent = 'Editar Plano';
  openModal('modal-plano');
}

async function _preencherSelectOfertas(selectedId) {
  const ofertas = await api('ofertas');
  const sel = document.getElementById('pl_oferta_id');
  sel.innerHTML = '<option value="">Selecione o produto...</option>';
  (ofertas||[]).forEach(o => {
    const opt = document.createElement('option');
    opt.value = o.id; opt.textContent = `${o.categoria_nome||'?'} → ${o.nome}`;
    if (o.id === selectedId) opt.selected = true;
    sel.appendChild(opt);
  });
}

async function excluirPlano(id) {
  if (!confirm('Excluir este plano?')) return;
  await api(`planos/${id}`, {method:'DELETE'});
  toast('Plano excluído','ok'); loadCfgCanais();
}

function _limparPlanoForm() {
  ['pl_id','pl_nome','pl_desc','pl_kiwify','pl_ticto','pl_lastlink'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
}

let _plSalvando = false;
document.getElementById('btn-salvar-plano')?.addEventListener('click', async function(e) {
  e.preventDefault();
  if (_plSalvando) return;
  _plSalvando = true;
  try {
    const id       = document.getElementById('pl_id')?.value || '';
    const nome     = (document.getElementById('pl_nome')?.value || '').trim();
    const ofertaId = document.getElementById('pl_oferta_id')?.value || '';
    if (!nome)     { toast('Nome obrigatório','err'); return; }
    if (!ofertaId) { toast('Selecione o produto pai','err'); return; }
    const body = {
      nome,
      descricao:    (document.getElementById('pl_desc')?.value     || '').trim(),
      oferta_id:    parseInt(ofertaId),
      cod_kiwify:   (document.getElementById('pl_kiwify')?.value   || '').trim(),
      cod_ticto:    (document.getElementById('pl_ticto')?.value    || '').trim(),
      cod_lastlink: (document.getElementById('pl_lastlink')?.value || '').trim(),
    };
    const r = id
      ? await api(`planos/${id}`, {method:'PUT',  body:JSON.stringify(body)})
      : await api('planos',       {method:'POST', body:JSON.stringify(body)});
    if (!r?.ok) { toast(r?.erro||'Erro ao salvar','err'); return; }
    toast('Plano salvo!','ok');
    closeModal('modal-plano');
    _limparPlanoForm();
    loadCfgCanais();
  } finally { _plSalvando = false; }
});

// ── Abrir modal plano a partir do botão "Nova Oferta" no topo ──
document.querySelector('[onclick="openModal(\'modal-plano\')"]')?.addEventListener('click', async () => {
  _limparPlanoForm();
  await _preencherSelectOfertas(null);
});

// ══════════════════════════════════════════════
// CFG VENDEDORES
// ══════════════════════════════════════════════
async function loadCfgVendedores() {
  const vends = await api('vendedores');
  if (!vends) return;
  document.getElementById('tabela-cfg-vendedores').innerHTML = vends.length ? `
    <table class="tbl">
      <thead><tr><th>Nome</th><th>E-mail</th><th>Fone</th><th>PIN</th><th>Link de Acesso</th></tr></thead>
      <tbody>${vends.map(v => `<tr>
        <td class="bold">${v.nome}</td>
        <td style="color:var(--t2);">${v.email||'—'}</td>
        <td style="color:var(--t2);">${v.fone||'—'}</td>
        <td><code>••••</code></td>
        <td><button class="btn btn-ghost btn-sm" onclick="copiarLink('${v.slug}')"><i class="fas fa-copy"></i> ${location.host}/${v.slug}</button></td>
      </tr>`).join('')}
      </tbody>
    </table>` : '<div class="loading-sm">Nenhum vendedor cadastrado.</div>';
}

function copiarLink(slug) {
  navigator.clipboard.writeText(`${location.origin}/${slug}`);
  toast('Link copiado!','ok');
}

async function abrirModalVendedor() {
  ['vd_nome','vd_email','vd_fone','vd_pin'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
  document.getElementById('v-slug-preview').textContent = 'site.com/nome';
  openModal('modal-vendedor');
  setTimeout(() => document.getElementById('vd_nome')?.focus(), 100);
}

document.getElementById('vd_nome')?.addEventListener('input', function() {
  const slug = this.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'').replace(/[^a-z0-9]/g,'');
  const el = document.getElementById('v-slug-preview');
  if (el) el.textContent = location.host + '/' + (slug || '...');
});

let _vdSalvando = false;
document.getElementById('btn-salvar-vendedor')?.addEventListener('click', async function(e) {
  e.preventDefault();
  if (_vdSalvando) return;
  _vdSalvando = true;
  try {
    const email = (document.getElementById('vd_email')?.value || '').trim().toLowerCase();
    const pin   = (document.getElementById('vd_pin')?.value   || '').trim() || '1234';
    const nome  = (document.getElementById('vd_nome')?.value  || '').trim();
    const fone  = (document.getElementById('vd_fone')?.value  || '').trim();
    const body = { nome: nome || (email?email.split('@')[0]:'vendedor'), email, fone, pin };
    const r = await api('vendedores', {method:'POST', body:JSON.stringify(body)});
    if (!r?.ok) { toast(r?.erro || 'Erro ao salvar', 'err'); return; }
    toast('Vendedor criado! Link: ' + location.origin + '/' + r.slug, 'ok');
    closeModal('modal-vendedor');
    loadCfgVendedores();
  } finally { _vdSalvando = false; }
});

// ══════════════════════════════════════════════
// IMPORTAR CSV
// ══════════════════════════════════════════════

async function remapearVendas() {
  const btn = document.getElementById('btn-remapear');
  const msg = document.getElementById('remapear-msg');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-rotate fa-spin"></i> Processando...';
  msg.textContent = '';
  const r = await api('remapear-vendas', { method: 'POST' });
  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-rotate"></i> Remapear vendas sem categoria';
  if (!r?.ok) { msg.style.color = 'var(--dn)'; msg.textContent = r?.erro || 'Erro'; return; }
  msg.style.color = 'var(--up)';
  const partes = [];
  if (r.atualizadas > 0) partes.push(`${r.atualizadas} venda(s) vinculadas`);
  if (r.categorias_sincronizadas > 0) partes.push(`${r.categorias_sincronizadas} categoria(s) sincronizada(s)`);
  msg.textContent = partes.length ? partes.join(' · ') + '.' : `Nenhuma alteração (${r.total_sem_categoria} sem produto).`;
  if (r.atualizadas > 0 || r.categorias_sincronizadas > 0) setTimeout(() => applyFilters(), 800);
}

async function loadImportar() {
  const lista = await api('importacoes');
  document.getElementById('tabela-importacoes').innerHTML = lista?.length ? `
    <table class="tbl">
      <thead><tr><th>Data</th><th>Arquivo</th><th>Plataforma</th><th>Linhas</th><th>Importadas</th><th>Status</th></tr></thead>
      <tbody>${lista.map(i => `<tr>
        <td class="mono">${i.criado_em?.substring(0,16).replace('T',' ')}</td>
        <td class="bold">${i.nome_arquivo||'—'}</td>
        <td><span class="tag tag-acc" style="font-size:10px;">${i.plataforma||'—'}</span></td>
        <td class="mono">${fN(i.total_linhas)}</td>
        <td class="mono">${fN(i.total_importadas)}</td>
        <td>${i.total_importadas===i.total_linhas?'<span class="tag tag-up">Completo</span>':'<span class="tag tag-yn">Parcial</span>'}</td>
      </tr>`).join('')}
      </tbody>
    </table>` : '<div class="loading-sm">Nenhuma importação realizada ainda.</div>';
}

function handleDrop(e) {
  e.preventDefault();
  document.getElementById('upload-zone').classList.remove('drag');
  const f = e.dataTransfer.files[0];
  if (f) uploadCSV(f);
}

async function uploadCSV(file) {
  if (!file) return;
  const status = document.getElementById('upload-status');
  const msg    = document.getElementById('upload-msg');
  const prog   = document.getElementById('upload-progress');
  status.style.display = 'block';
  msg.textContent = `Enviando "${file.name}"...`;
  prog.style.width = '30%';
  const form = new FormData();
  form.append('arquivo', file);
  try {
    const r = await fetch('/api/importar-csv', { method:'POST', headers:{'Authorization':'Bearer '+getToken()}, body:form });
    const d = await r.json();
    prog.style.width = '100%';
    if (!r.ok) { msg.textContent = `Erro: ${d.erro}`; toast('Erro no CSV','err'); return; }
    msg.textContent = `${fN(d.importadas)} vendas importadas de ${fN(d.total_linhas)} linhas.${d.erros?.length?` (${d.erros.length} ignorados)`:''}`;
    toast(`${fN(d.importadas)} vendas importadas!`,'ok');
    loadImportar();
  } catch { msg.textContent = 'Erro de conexão.'; toast('Erro','err'); }
}

// ══════════════════════════════════════════════
// CFG ADMINS
// ══════════════════════════════════════════════
async function loadCfgAdmins() {
  const admins = await api('auth/admins');
  document.getElementById('tabela-admins').innerHTML = admins?.length ? `
    <table class="tbl">
      <thead><tr><th>Nome</th><th>E-mail</th><th>Status</th><th>Desde</th></tr></thead>
      <tbody>${admins.map(a => `<tr>
        <td class="bold">${a.nome}</td>
        <td style="color:var(--t2);">${a.email}</td>
        <td>${a.ativo?'<span class="tag tag-up">Ativo</span>':'<span class="tag tag-nt">Inativo</span>'}</td>
        <td class="mono" style="color:var(--t2);">${a.criado_em?.substring(0,10)}</td>
      </tr>`).join('')}
      </tbody>
    </table>` : '<div class="loading-sm">Carregando...</div>';
}

async function salvarAdmin() {
  const body = {
    nome:  (document.getElementById('aa-nome')?.value  || '').trim(),
    email: (document.getElementById('aa-email')?.value || '').trim(),
    senha: (document.getElementById('aa-senha')?.value || '').trim(),
  };
  if (!body.nome||!body.email||!body.senha) { toast('Todos os campos são obrigatórios','err'); return; }
  const r = await api('auth/admins', {method:'POST',body:JSON.stringify(body)});
  if (!r?.ok) { toast(r?.erro||'Erro','err'); return; }
  toast('Admin criado!','ok'); closeModal('modal-admin'); loadCfgAdmins();
}

// ── Modais ──
function openModal(id) {
  document.getElementById(id)?.classList.add('open');
  if (id === 'modal-import-ads') buscarCotacao();
}
function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
  if (id === 'modal-oferta') _limparOfertaForm();
  if (id === 'modal-plano')  _limparPlanoForm();
}
function closeOuter(e, id) { if (e.target.id === id) closeModal(id); }

// ── Logout ──
function logout() { localStorage.clear(); window.location.href='/login'; }

// ── Toast ──
function toast(msg, tipo='ok') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = `toast show ${tipo}`;
  setTimeout(() => t.classList.remove('show'), 3500);
}

// ── Admin info ──
function loadMe() {
  const a = JSON.parse(localStorage.getItem('dash_admin')||'{}');
  if (a?.nome) {
    document.getElementById('u-nome').textContent = a.nome;
    document.getElementById('u-av').textContent   = a.nome.substring(0,2).toUpperCase();
  }
}


// ══════════════════════════════════════════════
// IMPORTAR CSV META ADS
// ══════════════════════════════════════════════
let _adsCsvConteudo = null;

function buscarCotacao() {
  // Removido: conversão USD→BRL não é mais necessária (Meta Ads já exibe em BRL)
}

// ══════════════════════════════════════════════
//  INTEGRAÇÕES META ADS
// ══════════════════════════════════════════════

let _contasAds = [];

async function loadContasAds() {
  const el = document.getElementById('lista-contas-ads');
  if (!el) return;
  const contas = await api('integracoes');
  _contasAds = contas || [];

  if (!_contasAds.length) {
    el.innerHTML = `<div style="text-align:center;padding:24px;color:var(--t2);font-size:13px;">
      <i class="fas fa-circle-nodes" style="font-size:28px;margin-bottom:10px;display:block;opacity:.3;"></i>
      Nenhuma conta conectada. Clique em <strong>Conectar Conta</strong> para começar.
    </div>`;
    return;
  }

  el.innerHTML = `<table class="tbl">
    <thead><tr>
      <th>Apelido</th><th>Plataforma</th><th>Account ID</th>
      <th>Última sincronização</th><th>Status</th><th style="text-align:right;">Ações</th>
    </tr></thead>
    <tbody>
    ${_contasAds.map(c => `
      <tr>
        <td><strong>${c.apelido}</strong></td>
        <td><span class="badge" style="background:rgba(99,102,241,.15);color:#818cf8;">Meta Ads</span></td>
        <td style="font-family:'Geist Mono',monospace;font-size:11px;color:var(--t2);">${c.account_id}</td>
        <td style="font-size:12px;color:var(--t2);">${c.ultima_sincronizacao ? c.ultima_sincronizacao.substring(0,16) : '—'}</td>
        <td>${c.ativo ? '<span class="badge badge-ok">Ativa</span>' : '<span class="badge badge-err">Inativa</span>'}</td>
        <td style="text-align:right;">
          <button class="btn btn-ghost btn-sm" onclick="editarContaAds(${c.id})" style="margin-right:4px;"><i class="fas fa-pencil"></i></button>
          <button class="btn btn-ghost btn-sm" style="color:var(--dn);" onclick="deletarContaAds(${c.id},'${c.apelido}')"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function openModal_sync_ads_preenche() {
  // Preenche o select de contas no modal de sync
  const sel = document.getElementById('sync-conta-id');
  if (!sel) return;
  // Mantém opção "todas"
  while (sel.options.length > 1) sel.remove(1);
  _contasAds.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.apelido;
    sel.appendChild(opt);
  });

  // Default: início do mês até hoje
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const inicioMes = hoje.substring(0, 8) + '01';
  const iniEl = document.getElementById('sync-data-ini');
  const fimEl = document.getElementById('sync-data-fim');
  if (iniEl && !iniEl.value) iniEl.value = inicioMes;
  if (fimEl && !fimEl.value) fimEl.value = hoje;

  document.getElementById('sync-ads-resultado').textContent = '';
  openModal('modal-sync-ads');
}

async function executarSyncAds() {
  const contaId  = document.getElementById('sync-conta-id').value;
  const dataIni  = document.getElementById('sync-data-ini').value;
  const dataFim  = document.getElementById('sync-data-fim').value;
  const resultEl = document.getElementById('sync-ads-resultado');
  const btn      = document.getElementById('btn-sync-ads');

  if (!dataIni || !dataFim) { toast('Selecione o período', 'err'); return; }

  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-rotate fa-spin"></i> Sincronizando...';
  resultEl.textContent = '';

  let r;
  if (contaId === 'all') {
    r = await api('integracoes/sync-all', {
      method: 'POST',
      body: JSON.stringify({ data_inicio: dataIni, data_fim: dataFim })
    });
  } else {
    r = await api(`integracoes/${contaId}/sync`, {
      method: 'POST',
      body: JSON.stringify({ data_inicio: dataIni, data_fim: dataFim })
    });
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-rotate"></i> Sincronizar';

  if (!r?.ok) {
    resultEl.style.color = 'var(--dn)';
    resultEl.textContent = r?.erro || 'Erro ao sincronizar';
    return;
  }

  // Exibe resultado
  if (r.resultados) {
    const linhas = r.resultados.map(x =>
      x.ok ? `✅ ${x.apelido}: ${x.inseridos} registros importados`
            : `❌ ${x.apelido}: ${x.erro}`
    ).join('\n');
    resultEl.style.color = 'var(--up)';
    resultEl.style.whiteSpace = 'pre-line';
    resultEl.textContent = linhas;
  } else {
    resultEl.style.color = 'var(--up)';
    resultEl.textContent = `✅ ${r.conta}: ${r.inseridos} registros importados (${r.periodo?.ini} → ${r.periodo?.fim})`;
  }

  toast('Gastos sincronizados!', 'ok');
  await loadContasAds();
  loadGastos();
}

function openModal_add_conta_preenche(conta = null) {
  document.getElementById('conta-ads-id').value    = conta?.id || '';
  document.getElementById('conta-ads-apelido').value   = conta?.apelido || '';
  document.getElementById('conta-ads-account-id').value = conta?.account_id || '';
  document.getElementById('conta-ads-token').value  = '';
  document.getElementById('conta-ads-msg').textContent = '';
  document.getElementById('modal-conta-ads-titulo').textContent =
    conta ? 'Editar Conta Meta Ads' : 'Conectar Conta Meta Ads';
  openModal('modal-add-conta-ads');
}

function editarContaAds(id) {
  const conta = _contasAds.find(c => c.id === id);
  if (conta) openModal_add_conta_preenche(conta);
}

async function testarContaAds() {
  const id = document.getElementById('conta-ads-id').value;
  const msg = document.getElementById('conta-ads-msg');
  if (!id) { msg.style.color = 'var(--yn)'; msg.textContent = 'Salve a conta primeiro para testar.'; return; }

  msg.style.color = 'var(--t2)';
  msg.textContent = 'Testando conexão...';
  const r = await api(`integracoes/${id}/testar`, { method: 'POST', body: '{}' });
  if (r?.ok) {
    msg.style.color = 'var(--up)';
    msg.textContent = `✅ Conectado! Conta: "${r.nome_conta}" (status: ${r.status})`;
  } else {
    msg.style.color = 'var(--dn)';
    msg.textContent = `❌ ${r?.erro || 'Erro ao conectar'}`;
  }
}

async function salvarContaAds() {
  const id       = document.getElementById('conta-ads-id').value;
  const apelido  = document.getElementById('conta-ads-apelido').value.trim();
  const accId    = document.getElementById('conta-ads-account-id').value.trim();
  const token    = document.getElementById('conta-ads-token').value.trim();
  const msg      = document.getElementById('conta-ads-msg');

  if (!apelido || !accId) { msg.style.color='var(--dn)'; msg.textContent='Apelido e Account ID são obrigatórios.'; return; }
  if (!id && !token) { msg.style.color='var(--dn)'; msg.textContent='Token é obrigatório para nova conta.'; return; }

  const body = { apelido, account_id: accId };
  if (token) body.access_token = token;

  let r;
  if (id) {
    r = await api(`integracoes/${id}`, { method: 'PUT', body: JSON.stringify(body) });
  } else {
    body.access_token = token;
    r = await api('integracoes', { method: 'POST', body: JSON.stringify(body) });
  }

  if (r?.ok) {
    toast(id ? 'Conta atualizada!' : 'Conta conectada!', 'ok');
    closeModal('modal-add-conta-ads');
    await loadContasAds();
  } else {
    msg.style.color = 'var(--dn)';
    msg.textContent = r?.erro || 'Erro ao salvar';
  }
}

async function deletarContaAds(id, apelido) {
  if (!confirm(`Remover a conta "${apelido}"? Os lançamentos já importados não serão apagados.`)) return;
  const r = await api(`integracoes/${id}`, { method: 'DELETE', body: '{}' });
  if (r?.ok) { toast('Conta removida', 'ok'); loadContasAds(); }
}

function handleAdsDrop(e) {
  e.preventDefault();
  document.getElementById('ads-upload-zone')?.classList.remove('drag');
  const f = e.dataTransfer?.files[0];
  if (f) carregarAdsCSV(f);
}

function carregarAdsCSV(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    _adsCsvConteudo = e.target.result;
    const linhas = _adsCsvConteudo.split('\n').filter(l=>l.trim()).length - 1;
    const preview = _adsCsvConteudo.split('\n').slice(0,4).join('\n');
    const prevEl = document.getElementById('ads-preview');
    if (prevEl) {
      prevEl.style.display = 'block';
      document.getElementById('ads-preview-info').textContent = `${file.name} — ~${linhas} linha(s)`;
      document.getElementById('ads-preview-txt').textContent = preview;
    }
    const btn = document.getElementById('btn-importar-ads');
    if (btn) btn.disabled = false;
    document.getElementById('ads-upload-zone').style.borderColor = 'var(--up)';
  };
  reader.readAsText(file, 'utf-8');
}

async function importarAdsCSV() {
  if (!_adsCsvConteudo) { toast('Selecione um arquivo CSV','err'); return; }
  const btn = document.getElementById('btn-importar-ads');
  const msg = document.getElementById('ads-msg');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-rotate fa-spin"></i> Importando...';
  msg.textContent = '';

  const fonte = document.getElementById('ads-fonte')?.value || 'meta';

  const r = await api('dashboard/importar-ads-csv', {
    method: 'POST',
    body: JSON.stringify({ fonte, linhas_csv: _adsCsvConteudo })
  });

  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-file-arrow-up"></i> Importar';

  if (!r?.ok) {
    msg.style.color = 'var(--dn)';
    msg.textContent = r?.erro || 'Erro ao importar';
    return;
  }

  msg.style.color = 'var(--up)';
  msg.textContent = `${r.importados} dia(s) importados com sucesso.`;
  toast(`${r.importados} lançamentos importados!`, 'ok');
  _adsCsvConteudo = null;
  document.getElementById('ads-preview').style.display = 'none';
  document.getElementById('ads-upload-zone').style.borderColor = '';
  setTimeout(() => { closeModal('modal-import-ads'); loadGastos(); }, 1200);
}

// ── INIT ──
(async () => {
  if (!checkAuth()) return;
  loadMe();
  loadResumo();
  updateTs();
  setInterval(() => {
    const modalAberto = document.querySelector('.modal-overlay.open');
    if (!modalAberto) { loadPage(currentPage); updateTs(); }
  }, 60000);
})();
