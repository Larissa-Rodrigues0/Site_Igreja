
  function toggleMenu() { document.getElementById('navList').classList.toggle('active'); }
  document.querySelectorAll('.nav-list a').forEach(l => l.addEventListener('click', () => document.getElementById('navList').classList.remove('active')));
  const obs = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); }), { threshold: 0.1 });
  document.querySelectorAll('.reveal').forEach(el => obs.observe(el));

  /* ===== VÍDEOS AUTOMÁTICOS DO YOUTUBE (@IEABLive) ===== */
  const CANAL_ID   = 'UChoJJJNDwXsPX4rL8keLTvQ';
  // Cole aqui sua chave da YouTube Data API v3 (veja instruções). Com a chave, a busca é direta e confiável.
  const API_KEY    = '';
  const FEED_URL   = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + CANAL_ID;
  const MAX_PREGACOES = 7;
  const MAX_EBD       = 7;
  const CACHE_KEY  = 'ieab_feed_v3';
  const CACHE_MIN  = 30; // minutos

  const ehEBD = t => /\bEBD\b|escola\s+b[ií]blica\s+dominical/i.test(t);
  const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  async function getJSON(url, ms = 9000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function getText(url, ms = 9000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } finally { clearTimeout(t); }
  }

  // 1) API oficial do YouTube (precisa de API_KEY). UULV = transmissões ao vivo do canal; UU = todos os envios.
  async function viaAPI() {
    if (!API_KEY) throw new Error('sem API_KEY');
    for (const prefixo of ['UULV', 'UU']) {
      const lista = prefixo + CANAL_ID.slice(2);
      const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId='
                + lista + '&key=' + API_KEY;
      try {
        const j = await getJSON(url);
        const itens = (j.items || []).map(i => ({
          id: i.snippet.resourceId.videoId,
          titulo: i.snippet.title,
          data: i.snippet.publishedAt,
          views: null
        })).filter(v => v.id && v.titulo !== 'Private video' && v.titulo !== 'Deleted video');
        if (itens.length) return itens;
      } catch (e) { console.warn('[IEAB] API', prefixo, e.message); }
    }
    throw new Error('API sem resultados');
  }

  // 2) Feed RSS via intermediários gratuitos (sem chave).
  function lerFeed(xmlText) {
    const xml = new DOMParser().parseFromString(xmlText, 'text/xml');
    const entries = [...xml.getElementsByTagName('entry')];
    if (!entries.length) throw new Error('feed vazio');
    return entries.map(e => {
      const get = tag => (e.getElementsByTagName(tag)[0] || {}).textContent || '';
      const stats = e.getElementsByTagName('media:statistics')[0];
      return { id: get('yt:videoId'), titulo: get('title'), data: get('published'),
               views: stats ? parseInt(stats.getAttribute('views'), 10) : null };
    }).filter(v => v.id);
  }

  const PROXIES = [
    u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    u => 'https://api.allorigins.win/get?url=' + encodeURIComponent(u),
    u => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
    u => 'https://cors.eu.org/' + u
  ];

  async function viaProxy() {
    // dispara todos ao mesmo tempo e usa o primeiro que responder
    return Promise.any(PROXIES.map(async proxy => {
      let txt = await getText(proxy(FEED_URL), 7000);
      if (txt.trim().startsWith('{')) { try { txt = JSON.parse(txt).contents || txt; } catch (e) {} }
      return lerFeed(txt);
    }));
  }

  // 3) rss2json (devolve JSON, até 10 itens).
  async function viaRss2Json() {
    const j = await getJSON('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(FEED_URL));
    if (!j.items || !j.items.length) throw new Error('rss2json vazio');
    return j.items.map(i => {
      const m = (i.guid || i.link || '').match(/(?:yt:video:|v=)([\w-]{11})/);
      return { id: m ? m[1] : '', titulo: i.title, data: (i.pubDate || '').replace(' ', 'T') + 'Z', views: null };
    }).filter(v => v.id);
  }

  // Data real do culto: vem do título ("29-11-2026 - ..."). Evita o erro de fuso horário da data de publicação.
  function dataDoTitulo(t) {
    const m = (t || '').match(/(\d{2})[-\/](\d{2})[-\/](\d{4})/);
    return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : null;
  }
  function chaveOrdem(v) {
    const d = dataDoTitulo(v.titulo) || new Date(v.data);
    return isNaN(d) ? 0 : d.getTime();
  }

  // O feed e os intermediários só trazem os ~15 vídeos mais recentes, e a EBD é semanal.
  // Por isso, se faltarem aulas, buscamos "EBD" dentro do canal (a mesma busca da página do YouTube).
  function extrairVideosDaPagina(html) {
    const out = [];
    const vistos = new Set();
    const add = (id, titulo, quando) => {
      if (id && titulo && !vistos.has(id)) { vistos.add(id); out.push({ id, titulo, data: '', quando: quando || '', views: null }); }
    };
    const m = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (m) {
      try {
        (function walk(o) {
          if (!o || typeof o !== 'object') return;
          if (o.videoRenderer && o.videoRenderer.videoId) {
            const r = o.videoRenderer;
            add(r.videoId, ((r.title && r.title.runs) || []).map(x => x.text).join(''),
                r.publishedTimeText && r.publishedTimeText.simpleText);
          }
          for (const k in o) walk(o[k]);
        })(JSON.parse(m[1]));
      } catch (e) { console.warn('[IEAB] parse da página falhou:', e.message); }
    }
    if (!out.length) { // plano B: regex direto no HTML
      const re = /"videoId":"([\w-]{11})"[\s\S]{0,600}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/g;
      let x;
      while ((x = re.exec(html))) { try { add(x[1], JSON.parse('"' + x[2] + '"')); } catch (e) {} }
    }
    return out;
  }

  async function buscarEBDNoCanal() {
    const url = 'https://www.youtube.com/@IEABLive/search?query=' + encodeURIComponent('EBD');
    return Promise.any(PROXIES.map(async proxy => {
      let txt = await getText(proxy(url), 12000);
      if (txt.startsWith('{"contents"')) { try { txt = JSON.parse(txt).contents; } catch (e) {} }
      const lista = extrairVideosDaPagina(txt).filter(v => ehEBD(v.titulo));
      if (!lista.length) throw new Error('sem resultados');
      return lista;
    }));
  }

  function juntar(base, extras) {
    const ids = new Set(base.map(v => v.id));
    return base.concat(extras.filter(v => !ids.has(v.id)));
  }

  function lerCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { return null; }
  }
  function salvarCache(v) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), v })); } catch (e) {}
  }

  async function buscarBase() {
    if (API_KEY) {
      try { return await viaAPI(); } catch (e) { console.warn('[IEAB] API falhou:', e.message); }
    }
    // feed por intermediários e rss2json ao mesmo tempo; vale o primeiro que responder
    return Promise.any([viaProxy(), viaRss2Json()]);
  }

  function cardVideo(v, badge, badgeStyle) {
    const titulo = esc(v.titulo.replace(/^\s*\d{2}[-\/]\d{2}[-\/]\d{4}\s*[-–]\s*/, '').trim());
    const dTit = dataDoTitulo(v.titulo);
    let dataTxt;
    if (dTit) dataTxt = dTit.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    else if (v.data && !isNaN(new Date(v.data))) dataTxt = new Date(v.data).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
    else dataTxt = v.quando || '';
    const views = v.views != null ? v.views.toLocaleString('pt-BR') + ' visualizações' : 'Transmissão ao vivo';
    const url = 'https://www.youtube.com/watch?v=' + v.id;
    return `
    <div class="video-card">
      <div class="video-thumb">
        <a class="video-play" href="${url}" target="_blank" rel="noopener" data-id="${v.id}" aria-label="Assistir: ${titulo}">
          <img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="${titulo}" loading="lazy">
          <span class="play-btn"><i class="fab fa-youtube"></i></span>
        </a>
      </div>
      <div class="video-info">
        <span class="badge" ${badgeStyle ? `style="${badgeStyle}"` : ''}>${badge}</span>
        <h3>${titulo}</h3>
        <p>${views}</p>
        <div class="data"><i class="fas fa-calendar-alt"></i> ${dataTxt}</div>
      </div>
    </div>`;
  }

  function preencher(idGrid, lista, badge, badgeStyle, vazioMsg) {
    const grid = document.getElementById(idGrid);
    grid.innerHTML = lista.length
      ? lista.map(v => cardVideo(v, badge, badgeStyle)).join('')
      : `<p class="videos-status">${vazioMsg}</p>`;
  }

  // Ao clicar: se o site estiver hospedado, toca ali mesmo; se estiver aberto como arquivo local, abre no YouTube.
  document.addEventListener('click', e => {
    const a = e.target.closest('.video-play');
    if (!a || !/^https?:$/.test(location.protocol)) return;
    e.preventDefault();
    const thumb = a.parentElement;
    thumb.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${a.dataset.id}?autoplay=1&rel=0" title="Vídeo" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  });

  const ordenar = v => v.sort((x, y) => chaveOrdem(y) - chaveOrdem(x));

  function renderTudo(videos) {
    const pregacoes = videos.filter(v => !ehEBD(v.titulo)).slice(0, MAX_PREGACOES);
    const ebd       = videos.filter(v =>  ehEBD(v.titulo)).slice(0, MAX_EBD);
    preencher('grid-pregacoes', pregacoes, 'Pregação', '', 'Nenhuma pregação encontrada no momento.');
    preencher('grid-ebd', ebd, 'EBD', 'color:#6fa3e8; border-color:rgba(58,123,213,0.4);',
              'Nenhuma aula de EBD entre os vídeos mais recentes. Veja todas no canal.');
  }

  function mostrarErro() {
    const msg = 'Não foi possível carregar os vídeos agora. <a href="https://www.youtube.com/@IEABLive/streams" target="_blank" rel="noopener">Assista direto no YouTube</a>.';
    document.getElementById('grid-pregacoes').innerHTML = `<p class="videos-status">${msg}</p>`;
    document.getElementById('grid-ebd').innerHTML = `<p class="videos-status">${msg}</p>`;
  }

  (async function iniciar() {
    // 1) mostra na hora o que já foi carregado numa visita anterior
    const cache = lerCache();
    if (cache && cache.v && cache.v.length) {
      renderTudo(ordenar(cache.v));
      if (Date.now() - cache.t < CACHE_MIN * 60000) return; // cache ainda é recente
    }
    // 2) busca a lista nova e mostra assim que chegar (pregações e EBD já aparecem aqui)
    let videos;
    try { videos = ordenar(await buscarBase()); }
    catch (e) { console.warn('[IEAB] falha ao buscar vídeos:', e); if (!cache) mostrarErro(); return; }
    renderTudo(videos);
    salvarCache(videos);
    // 3) se faltarem aulas de EBD, completa em segundo plano sem travar o resto
    if (videos.filter(v => ehEBD(v.titulo)).length < MAX_EBD) {
      try {
        videos = ordenar(juntar(videos, await buscarEBDNoCanal()));
        renderTudo(videos);
        salvarCache(videos);
      } catch (e) { console.warn('[IEAB] complemento de EBD indisponível:', e.message); }
    }
  })();