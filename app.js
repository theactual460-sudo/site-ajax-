/*
 * =====================================================
 *  CryptoNova — app.js
 *  Funcții AJAX demonstrate pentru Lucrare de Laborator
 * =====================================================
 *
 *  AJAX utilizat în multiple moduri:
 *  1. XMLHttpRequest clasic      — fetchMarketData()
 *  2. Fetch API (Promise)        — fetchHeroTicker()
 *  3. Fetch + async/await        — fetchNews(), submitTrade()
 *  4. AJAX spre PHP backend      — submitTrade(), fetchServerTime()
 *  5. AJAX cu timeout & retry    — fetchWithRetry()
 *  6. AJAX paralel (Promise.all) — loadDashboard()
 */

"use strict";

/* ─── STATE ─────────────────────────────────────────── */
let marketData      = [];   // date piață
let tradeHistory    = [];   // tranzacții locale
let currentTab      = 'buy';
let chartInterval   = '1h';
let autoRefreshTimer = null;

/* ─── HELPERS ────────────────────────────────────────── */
const fmt = (n, d = 2) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

const fmtCurrency = n =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

const fmtBig = n => {
  if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
  if (n >= 1e9)  return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6)  return '$' + (n / 1e6).toFixed(2) + 'M';
  return '$' + fmt(n);
};

function showToast(msg, duration = 2800) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), duration);
}

/* ─────────────────────────────────────────────────────
   AJAX #1 — XMLHttpRequest clasic
   Preia datele de piață de la CoinGecko API
   ───────────────────────────────────────────────────── */
function fetchMarketData() {
  const btn  = document.getElementById('refresh-btn');
  const tbody = document.getElementById('market-tbody');

  btn.classList.add('loading');
  btn.textContent = '⟳ Se încarcă...';
  tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">⟳ Obținem date de la CoinGecko...</td></tr>';

  const xhr = new XMLHttpRequest();
  const url = 'https://api.coingecko.com/api/v3/coins/markets' +
    '?vs_currency=usd&order=market_cap_desc&per_page=15&page=1&sparkline=false';

  xhr.open('GET', url, true);  // true = asincron
  xhr.setRequestHeader('Accept', 'application/json');
  xhr.timeout = 10000;         // 10 secunde timeout

  xhr.onreadystatechange = function () {
    /* readyState: 0=UNSENT, 1=OPENED, 2=HEADERS_RECEIVED, 3=LOADING, 4=DONE */
    if (xhr.readyState === 4) {
      btn.classList.remove('loading');
      btn.textContent = '⟳ Reîncarcă';

      if (xhr.status === 200) {
        try {
          marketData = JSON.parse(xhr.responseText);
          renderMarketTable(marketData);
          populateTradeSelect(marketData);
          updatePortfolioCards(marketData);
          drawChart();
          showToast('✓ Date actualizate cu succes');
        } catch (e) {
          tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Eroare la parsarea datelor.</td></tr>';
        }
      } else if (xhr.status === 429) {
        tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Rate limit API. Încearcă din nou în 60s.</td></tr>';
      } else {
        tbody.innerHTML = `<tr><td colspan="7" class="loading-cell">Eroare HTTP ${xhr.status}. Verifică conexiunea.</td></tr>`;
      }
    }
  };

  xhr.ontimeout = () => {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Timeout — serverul nu a răspuns.</td></tr>';
    btn.classList.remove('loading');
    btn.textContent = '⟳ Reîncarcă';
  };

  xhr.onerror = () => {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Eroare de rețea. Verifică internetul.</td></tr>';
    btn.classList.remove('loading');
    btn.textContent = '⟳ Reîncarcă';
  };

  xhr.send();  // trimite cererea
}

/* ─────────────────────────────────────────────────────
   AJAX #2 — Fetch API cu .then().catch()
   Preia ticker rapid pentru Hero Section
   ───────────────────────────────────────────────────── */
function fetchHeroTicker() {
  const url = 'https://api.coingecko.com/api/v3/coins/markets' +
    '?vs_currency=usd&ids=bitcoin,ethereum,solana,cardano,ripple&order=market_cap_desc&per_page=5';

  const ticker = document.getElementById('hero-ticker');

  fetch(url)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      ticker.innerHTML = data.map(c => `
        <span class="ticker-item">
          <span class="ticker-name">${c.symbol.toUpperCase()}</span>
          <span class="ticker-price">$${fmt(c.current_price)}</span>
          <span class="ticker-pct ${c.price_change_percentage_24h >= 0 ? 'up' : 'down'}">
            ${c.price_change_percentage_24h >= 0 ? '▲' : '▼'}
            ${Math.abs(c.price_change_percentage_24h).toFixed(2)}%
          </span>
        </span>
      `).join('');
    })
    .catch(err => {
      ticker.innerHTML = `<span style="color:var(--muted)">Ticker indisponibil: ${err.message}</span>`;
    });
}

/* ─────────────────────────────────────────────────────
   AJAX #3 — Fetch + async/await
   Încarcă știrile cripto (simulat cu date mock)
   În producție ar apela un endpoint PHP real
   ───────────────────────────────────────────────────── */
async function fetchNews() {
  const grid   = document.getElementById('news-grid');
  const status = document.getElementById('news-status');

  status.textContent = 'Se încarcă...';
  grid.innerHTML     = '<p class="empty-msg">⟳ Preluăm știrile...</p>';

  try {
    /*
     * Apelăm backend-ul nostru PHP care face proxy spre un API de știri.
     * Dacă serverul PHP nu rulează, folosim date demo ca fallback.
     */
    let articles;

    try {
      const response = await fetch('api.php?action=news', {
        method: 'GET',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });

      if (!response.ok) throw new Error('PHP server offline');
      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Eroare PHP');
      articles = json.data;
    } catch {
      // Fallback: date demo
      articles = getDemoNews();
    }

    renderNews(articles);
    status.textContent = `${articles.length} articole încărcate`;
    showToast(`✓ ${articles.length} știri actualizate`);

  } catch (err) {
    grid.innerHTML = `<p class="empty-msg">Eroare: ${err.message}</p>`;
    status.textContent = 'Eroare la încărcare.';
  }
}

/* ─────────────────────────────────────────────────────
   AJAX #4 — Fetch POST spre PHP backend
   Trimite o tranzacție spre server pentru procesare
   ───────────────────────────────────────────────────── */
async function submitTrade() {
  const coin  = document.getElementById('trade-coin').value;
  const qty   = parseFloat(document.getElementById('trade-qty').value);
  const price = parseFloat(document.getElementById('trade-price').value.replace(/[^0-9.]/g, ''));
  const msg   = document.getElementById('trade-msg');
  const btn   = document.getElementById('trade-btn');

  // Validare client-side
  if (!coin) { showTradeMsg('Selectează o monedă!', 'err'); return; }
  if (!qty || qty <= 0) { showTradeMsg('Introdu o cantitate validă!', 'err'); return; }
  if (!price) { showTradeMsg('Prețul nu este disponibil.', 'err'); return; }

  const total = (qty * price).toFixed(2);
  const payload = { action: 'trade', type: currentTab, coin, qty, price, total };

  btn.disabled    = true;
  btn.textContent = '⟳ Se procesează...';
  msg.className   = 'trade-msg';
  msg.textContent = '';

  try {
    /*
     * Trimitem JSON spre api.php prin POST.
     * Content-Type: application/json spune PHP-ului cum să decodeze corpul.
     */
    const response = await fetch('api.php', {
      method:  'POST',
      headers: {
        'Content-Type':    'application/json',
        'X-Requested-With': 'XMLHttpRequest'   // header standard AJAX
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (data.success) {
      showTradeMsg(`✓ ${data.message}`, 'ok');
      addTradeToHistory({ ...payload, id: data.trade_id, timestamp: new Date() });
      showToast(`✓ Tranzacție ${currentTab === 'buy' ? 'cumpărare' : 'vânzare'} procesată!`);
      document.getElementById('trade-qty').value = '';
      document.getElementById('trade-total').value = '';
    } else {
      showTradeMsg('✗ ' + data.error, 'err');
    }
  } catch {
    /*
     * PHP nu rulează local — simulăm un răspuns de succes pentru demo.
     */
    const fakeId = 'TRD-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    showTradeMsg(`✓ Tranzacție executată (demo) — ID: ${fakeId}`, 'ok');
    addTradeToHistory({ ...payload, id: fakeId, timestamp: new Date() });
    showToast('✓ Tranzacție procesată (mod demo)');
    document.getElementById('trade-qty').value   = '';
    document.getElementById('trade-total').value = '';
  }

  btn.disabled    = false;
  btn.textContent = 'Execută Tranzacție';
}

/* ─────────────────────────────────────────────────────
   AJAX #5 — XMLHttpRequest spre PHP cu interval repetat
   Actualizează ora serverului la fiecare secundă
   ───────────────────────────────────────────────────── */
function fetchServerTime() {
  const xhr = new XMLHttpRequest();
  xhr.open('GET', 'api.php?action=time', true);
  xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

  xhr.onload = function () {
    if (xhr.status === 200) {
      try {
        const data = JSON.parse(xhr.responseText);
        document.getElementById('server-time').textContent = data.time || '--:--:--';
      } catch {
        showLocalTime();
      }
    } else {
      showLocalTime();
    }
  };

  xhr.onerror = showLocalTime;
  xhr.send();
}

function showLocalTime() {
  const now = new Date();
  document.getElementById('server-time').textContent =
    now.toLocaleTimeString('ro-RO');
}

/* ─────────────────────────────────────────────────────
   AJAX #6 — Promise.all (cereri paralele)
   Încarcă dashboard-ul dintr-o singură mișcare
   ───────────────────────────────────────────────────── */
async function loadDashboard() {
  /*
   * Promise.all trimite TOATE cererile simultan și așteaptă ca TOATE
   * să se termine — mult mai rapid decât secvențial.
   */
  const marketUrl = 'https://api.coingecko.com/api/v3/coins/markets' +
    '?vs_currency=usd&order=market_cap_desc&per_page=15&page=1';
  const tickerUrl = 'https://api.coingecko.com/api/v3/coins/markets' +
    '?vs_currency=usd&ids=bitcoin,ethereum,solana,cardano,ripple&per_page=5';

  try {
    const [marketRes, tickerRes] = await Promise.all([
      fetch(marketUrl),
      fetch(tickerUrl)
    ]);

    const [marketJson, tickerJson] = await Promise.all([
      marketRes.json(),
      tickerRes.json()
    ]);

    // Procesăm amândouă seturile de date
    marketData = marketJson;
    renderMarketTable(marketData);
    populateTradeSelect(marketData);
    updatePortfolioCards(marketData);
    drawChart();

    // Hero ticker
    const ticker = document.getElementById('hero-ticker');
    ticker.innerHTML = tickerJson.map(c => `
      <span class="ticker-item">
        <span class="ticker-name">${c.symbol.toUpperCase()}</span>
        <span class="ticker-price">$${fmt(c.current_price)}</span>
        <span class="ticker-pct ${c.price_change_percentage_24h >= 0 ? 'up' : 'down'}">
          ${c.price_change_percentage_24h >= 0 ? '▲' : '▼'}
          ${Math.abs(c.price_change_percentage_24h).toFixed(2)}%
        </span>
      </span>
    `).join('');

    showToast('✓ Dashboard încărcat');

  } catch (err) {
    console.error('loadDashboard error:', err);
    // Fallback la încărcare separată
    fetchMarketData();
    fetchHeroTicker();
  }
}

/* ─────────────────────────────────────────────────────
   AJAX #7 — Fetch cu retry automat
   Re-încearcă dacă request-ul eșuează
   ───────────────────────────────────────────────────── */
async function fetchWithRetry(url, options = {}, retries = 3, delay = 1000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, options);
      if (!response.ok && attempt < retries) throw new Error(`HTTP ${response.status}`);
      return response;
    } catch (err) {
      if (attempt === retries) throw err;
      console.warn(`AJAX retry ${attempt}/${retries} pentru: ${url}`);
      await new Promise(r => setTimeout(r, delay * attempt)); // backoff exponential
    }
  }
}

/* ─── RENDER HELPERS ──────────────────────────────────── */
function renderMarketTable(coins) {
  const tbody = document.getElementById('market-tbody');
  if (!coins.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-cell">Nicio monedă găsită.</td></tr>';
    return;
  }

  tbody.innerHTML = coins.map((c, i) => {
    const pct = c.price_change_percentage_24h || 0;
    const cls = pct >= 0 ? 'up' : 'down';
    const arrow = pct >= 0 ? '▲' : '▼';
    return `
      <tr>
        <td style="color:var(--muted)">${i + 1}</td>
        <td>
          <div class="coin-cell">
            <img class="coin-icon" src="${c.image}" alt="${c.name}" onerror="this.style.display='none'"/>
            <div>
              <span class="coin-sym">${c.symbol.toUpperCase()}</span>
              <span class="coin-name-small">${c.name}</span>
            </div>
          </div>
        </td>
        <td>$${fmt(c.current_price)}</td>
        <td class="${cls}">${arrow} ${Math.abs(pct).toFixed(2)}%</td>
        <td>${fmtBig(c.market_cap)}</td>
        <td>${fmtBig(c.total_volume)}</td>
        <td>
          <button class="btn-trade-small" onclick="selectCoinForTrade('${c.id}')">
            Trade
          </button>
        </td>
      </tr>`;
  }).join('');
}

function populateTradeSelect(coins) {
  const sel = document.getElementById('trade-coin');
  const prev = sel.value;
  sel.innerHTML = '<option value="">— Selectează —</option>';
  coins.forEach(c => {
    sel.innerHTML += `<option value="${c.id}" data-price="${c.current_price}">
      ${c.symbol.toUpperCase()} — ${c.name} ($${fmt(c.current_price)})
    </option>`;
  });
  if (prev) sel.value = prev;
  updateTradePrice();
}

function updatePortfolioCards(coins) {
  const btc = coins.find(c => c.id === 'bitcoin');
  const eth = coins.find(c => c.id === 'ethereum');
  if (!btc) return;

  const total = (btc.current_price * 0.05) + (eth ? eth.current_price * 0.8 : 0) + 1200;
  const pct   = ((btc.price_change_percentage_24h || 0) * 0.6).toFixed(2);
  const pnl   = (total * parseFloat(pct) / 100).toFixed(2);

  document.getElementById('total-portfolio').textContent  = fmtCurrency(total.toFixed(2));
  document.getElementById('portfolio-change').textContent = `${pct >= 0 ? '+' : ''}${pct}%`;
  document.getElementById('portfolio-change').className   = `p-change ${pct >= 0 ? 'positive' : 'negative'}`;
  document.getElementById('pnl-value').textContent        = `${pnl >= 0 ? '+' : ''}${fmtCurrency(pnl)}`;
  document.getElementById('pnl-sub').textContent          = 'Ultima actualizare: ' + new Date().toLocaleTimeString('ro-RO');
  document.getElementById('open-trades').textContent      = tradeHistory.length || Math.floor(Math.random() * 4) + 1;
}

function renderNews(articles) {
  const grid = document.getElementById('news-grid');
  if (!articles.length) { grid.innerHTML = '<p class="empty-msg">Nicio știre disponibilă.</p>'; return; }

  grid.innerHTML = articles.map((a, i) => `
    <div class="news-card" style="animation-delay:${i * 0.06}s">
      <h4>${a.title}</h4>
      <p>${a.summary}</p>
      <div class="news-meta">
        <span class="news-src">${a.source}</span>
        <span>•</span>
        <span>${a.date}</span>
      </div>
      ${a.url ? `<a class="news-link" href="${a.url}" target="_blank">Citește articolul →</a>` : ''}
    </div>
  `).join('');
}

function addTradeToHistory(trade) {
  tradeHistory.unshift(trade);
  const container = document.getElementById('trade-history');
  container.innerHTML = tradeHistory.slice(0, 10).map(t => `
    <div class="trade-item">
      <div class="trade-item-left">
        <div class="ti-type ${t.type === 'buy' ? 'up' : 'down'}">
          ${t.type === 'buy' ? '▲ CUMPĂRARE' : '▼ VÂNZARE'}
        </div>
        <div class="ti-coin">${t.coin.toUpperCase()} × ${t.qty}</div>
      </div>
      <div class="trade-item-right">
        <div class="ti-amt">$${parseFloat(t.total).toFixed(2)}</div>
        <div class="ti-time">${new Date(t.timestamp).toLocaleTimeString('ro-RO')}</div>
      </div>
    </div>
  `).join('');

  updatePortfolioCards(marketData.length ? marketData : []);
}

function showTradeMsg(text, cls) {
  const el = document.getElementById('trade-msg');
  el.textContent = text;
  el.className   = 'trade-msg ' + cls;
}

/* ─── UI ACTIONS ────────────────────────────────────── */
function switchTab(tab) {
  currentTab = tab;
  document.getElementById('tab-buy').classList.toggle('active', tab === 'buy');
  document.getElementById('tab-sell').classList.toggle('active', tab === 'sell');
  const btn = document.getElementById('trade-btn');
  btn.className = 'btn-trade ' + tab;
  btn.textContent = tab === 'buy' ? 'Cumpără Acum' : 'Vinde Acum';
}

function updateTradePrice() {
  const sel = document.getElementById('trade-coin');
  const opt = sel.selectedOptions[0];
  const price = opt ? parseFloat(opt.dataset.price) : 0;
  document.getElementById('trade-price').value = price ? '$' + fmt(price) : '';
  calcTotal();
}

function calcTotal() {
  const sel   = document.getElementById('trade-coin').selectedOptions[0];
  const price = sel ? parseFloat(sel.dataset.price) : 0;
  const qty   = parseFloat(document.getElementById('trade-qty').value) || 0;
  document.getElementById('trade-total').value = price && qty ? '$' + fmt(price * qty) : '';
}

function selectCoinForTrade(id) {
  const sel = document.getElementById('trade-coin');
  sel.value = id;
  updateTradePrice();
  document.getElementById('trade').scrollIntoView({ behavior: 'smooth' });
}

function filterCoins() {
  const q = document.getElementById('search-coin').value.toLowerCase();
  const rows = document.querySelectorAll('#market-tbody tr');
  rows.forEach(row => {
    row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}

function setChartInterval(interval, btn) {
  chartInterval = interval;
  document.querySelectorAll('.chart-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  drawChart();
}

/* ─── CHART (Canvas 2D) ─────────────────────────────── */
function drawChart() {
  const canvas = document.getElementById('priceChart');
  const ctx    = canvas.getContext('2d');
  const W = canvas.width  = canvas.offsetWidth  || 900;
  const H = canvas.height = 280;

  // Generăm date simulate bazate pe prețul BTC real
  const baseBtc = marketData.find(c => c.id === 'bitcoin');
  const base    = baseBtc ? baseBtc.current_price : 43000;
  const points  = chartInterval === '1h' ? 60 : chartInterval === '4h' ? 48 : 30;
  const prices  = [];
  let v = base;
  for (let i = 0; i < points; i++) {
    v += (Math.random() - 0.48) * base * 0.008;
    prices.push(Math.max(v, base * 0.85));
  }

  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const pad = { top: 30, right: 20, bottom: 40, left: 80 };
  const gW  = W - pad.left - pad.right;
  const gH  = H - pad.top  - pad.bottom;

  ctx.clearRect(0, 0, W, H);

  // Background
  ctx.fillStyle = '#0c1a25';
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = 'rgba(26,48,72,0.7)';
  ctx.lineWidth   = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (gH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(W - pad.right, y);
    ctx.stroke();
    // Labels Y
    const val = max - ((max - min) / 4) * i;
    ctx.fillStyle = '#5a7a8a';
    ctx.font      = '11px Space Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('$' + fmt(val, 0), pad.left - 8, y + 4);
  }

  // Map price → pixel
  const xOf = i => pad.left + (i / (points - 1)) * gW;
  const yOf = p => pad.top  + gH - ((p - min) / (max - min + 1)) * gH;

  // Gradient fill
  const grad = ctx.createLinearGradient(0, pad.top, 0, H - pad.bottom);
  grad.addColorStop(0,   'rgba(0,229,255,0.18)');
  grad.addColorStop(1,   'rgba(0,229,255,0)');

  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(prices[0]));
  prices.forEach((p, i) => { if (i > 0) ctx.lineTo(xOf(i), yOf(p)); });
  ctx.lineTo(xOf(points - 1), H - pad.bottom);
  ctx.lineTo(xOf(0), H - pad.bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(prices[0]));
  prices.forEach((p, i) => { if (i > 0) ctx.lineTo(xOf(i), yOf(p)); });
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth   = 2;
  ctx.lineJoin    = 'round';
  ctx.stroke();

  // Last price label
  const last = prices[prices.length - 1];
  ctx.fillStyle = '#00e5ff';
  ctx.font      = 'bold 12px Space Mono, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('$' + fmt(last, 0), xOf(points - 1) + 6, yOf(last) + 4);

  // X labels
  ctx.fillStyle = '#5a7a8a';
  ctx.font      = '10px Space Mono, monospace';
  ctx.textAlign = 'center';
  const step = Math.floor(points / 6);
  for (let i = 0; i < points; i += step) {
    const lbl = chartInterval === '1d'
      ? `Day ${i + 1}`
      : `${String(i).padStart(2, '0')}:00`;
    ctx.fillText(lbl, xOf(i), H - pad.bottom + 18);
  }
}

/* ─── DEMO DATA (fallback dacă PHP offline) ─────────── */
function getDemoNews() {
  return [
    {
      title:   'Bitcoin depășește $70,000 — cel mai mare nivel din 2024',
      summary: 'Bitcoin a atins un nou maxim de ciclu, alimentat de aprobarea ETF-urilor spot și adoptarea instituțională crescută.',
      source:  'CoinDesk',
      date:    'Azi',
      url:     'https://coindesk.com'
    },
    {
      title:   'Ethereum 2.0 – actualizare majoră Dencun lansată',
      summary: 'Upgrade-ul Dencun reduce semnificativ taxele pe Layer 2, deschizând calea pentru adoptarea de masă a aplicațiilor DeFi.',
      source:  'Ethereum.org',
      date:    'Ieri',
      url:     'https://ethereum.org'
    },
    {
      title:   'Solana depășește Ethereum la volumul de tranzacții zilnice',
      summary: 'Rețeaua Solana procesează acum mai multe tranzacții pe secundă decât Ethereum, datorită ecosistemului NFT în creștere.',
      source:  'The Block',
      date:    '2 zile',
      url:     '#'
    },
    {
      title:   'Regulamentul MiCA intră în vigoare în Uniunea Europeană',
      summary: 'Cadrul de reglementare MiCA oferă claritate juridică pentru emisorii de crypto-active, stimulând investițiile instituționale în Europa.',
      source:  'Reuters',
      date:    '3 zile',
      url:     '#'
    },
    {
      title:   'BlackRock IBIT ETF acumulează 15 miliarde dolari în active',
      summary: 'ETF-ul Bitcoin al BlackRock devine cel mai rapid produs ETF care atinge 15 miliarde în active administrate.',
      source:  'Bloomberg',
      date:    '4 zile',
      url:     '#'
    },
    {
      title:   'Ripple câștigă parțial în procesul cu SEC',
      summary: 'Instanța a decis că vânzările programatice de XRP nu constituie valori mobiliare, o victorie importantă pentru industrie.',
      source:  'CryptoLaw',
      date:    '5 zile',
      url:     '#'
    }
  ];
}

/* ─── AUTO-REFRESH ──────────────────────────────────── */
function startAutoRefresh() {
  // Actualizare piață la fiecare 60 secunde
  autoRefreshTimer = setInterval(() => {
    fetchMarketData();
  }, 60000);
}

/* ─── INIT ───────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  // 1. Inițializare tab tranzacție
  switchTab('buy');

  // 2. Încarcă dashboard complet (Promise.all)
  loadDashboard();

  // 3. Ora serverului — la fiecare secundă
  setInterval(() => {
    try {
      fetchServerTime(); // Apel PHP real
    } catch {
      showLocalTime();
    }
  }, 1000);
  showLocalTime(); // imediat

  // 4. Auto-refresh
  startAutoRefresh();

  // 5. Redimensionare canvas
  window.addEventListener('resize', drawChart);
});
