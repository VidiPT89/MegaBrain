/** Página única, sem dependências nem pedidos externos: tem de funcionar sem internet. */
export function renderDashboard(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>MegaBrain</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: light-dark(#ffffff, #0e0c0b);
    --raised: light-dark(#f5f2ee, #1a1715);
    --line: light-dark(#e2dcd4, #2f2a26);
    --ink: light-dark(#14100d, #f6f1ea);
    --soft: light-dark(#645b52, #ada298);
    --link: light-dark(#b53c06, #ff8a50);
    --orange: #ff6a26;
    --on-orange: #140d08;
    --amber: #ffb52e;
    --display: "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif;
  }
  :root[data-theme="light"] { color-scheme: light; }
  :root[data-theme="dark"] { color-scheme: dark; }
  *, *::before { box-sizing: border-box; min-width: 0; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
  h1, h2, p, dl, dd, ul { margin: 0; padding: 0; }
  ul { list-style: none; }
  h2 { font: 800 26px/1.1 var(--display); }
  button { font: inherit; color: inherit; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--link); outline-offset: 2px; }
  .wrap { max-width: 1040px; margin: 0 auto; padding: 22px clamp(16px, 4vw, 40px) 48px; display: grid; gap: 38px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  h1 { display: flex; align-items: center; gap: 10px; font: 800 26px/1 var(--display); }
  h1 svg { color: var(--orange); }
  .btn { min-height: 44px; padding: 0 17px; border: 0; border-radius: 10px; background: var(--raised); font-weight: 600; }
  .btn:hover { background: var(--line); }
  .savings { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 28px; align-items: end; padding: 28px 32px 30px; border-radius: 18px; background: var(--orange); color: var(--on-orange); font-weight: 600; }
  .big { font: 800 clamp(60px, 11vw, 124px)/0.95 var(--display); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; margin-top: 8px; }
  .rate { height: 16px; margin-top: 12px; border-radius: 5px; overflow: hidden; background: rgb(20 13 8 / 0.26); }
  .rate i { display: block; height: 100%; width: 0; background: var(--on-orange); transition: width 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .figures { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; }
  .figures div { display: flex; flex-direction: column-reverse; justify-content: flex-end; border-top: 3px solid var(--ink); padding-top: 10px; }
  .figures dd { font: 800 clamp(30px, 4vw, 42px)/1.05 var(--display); font-variant-numeric: tabular-nums; }
  .figures dt, .soft { color: var(--soft); font-size: 15px; }
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 38px clamp(24px, 5vw, 56px); }
  .rows { display: grid; gap: 14px; margin-top: 16px; }
  .rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; font-weight: 600; }
  .rows b { font-variant-numeric: tabular-nums; }
  .rows i { grid-column: 1 / -1; height: 14px; border-radius: 4px; background: linear-gradient(var(--amber), var(--amber)) 0 0 / var(--w) 100% no-repeat var(--raised); }
  footer { display: flex; flex-wrap: wrap; gap: 6px 20px; justify-content: space-between; color: var(--soft); font-size: 15px; }
  footer a { color: var(--link); }
  dialog { width: min(430px, calc(100vw - 32px)); padding: 24px; border: 0; border-radius: 18px; background: var(--raised); color: var(--ink); box-shadow: 0 24px 80px rgb(0 0 0 / 0.4); }
  dialog::backdrop { background: rgb(10 7 5 / 0.6); }
  .setting { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 0; font-weight: 600; }
  .choice { display: inline-flex; padding: 4px; gap: 2px; border-radius: 10px; background: var(--bg); }
  .choice button { min-height: 36px; padding: 0 12px; border: 0; border-radius: 7px; background: transparent; color: var(--soft); font-size: 14px; font-weight: 600; }
  .choice button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
  dialog .btn { width: 100%; margin-top: 10px; background: var(--orange); color: var(--on-orange); }
  @media (max-width: 700px) {
    .savings, .two { grid-template-columns: minmax(0, 1fr); }
    .savings { padding: 22px 20px 24px; }
    .figures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>
      <svg aria-hidden="true" width="34" height="34" viewBox="90 130 332 262" fill="currentColor" stroke="currentColor" stroke-width="11" stroke-linecap="round">
        <path d="M256 165 170 235 115 320M256 165l86 70 55 85M170 235l86 65 86-65" fill="none" />
        <g stroke="none"><circle cx="256" cy="165" r="30" /><circle cx="170" cy="235" r="25" /><circle cx="342" cy="235" r="25" /><circle cx="256" cy="300" r="27" /><circle cx="115" cy="320" r="18" /><circle cx="397" cy="320" r="18" /><circle cx="256" cy="370" r="20" /></g>
      </svg>
      MegaBrain
    </h1>
    <button class="btn" id="open-settings" data-t="settings"></button>
  </header>

  <main style="display: contents">
    <section class="savings">
      <div>
        <p data-t="savings"></p>
        <p class="big" id="cost"></p>
      </div>
      <div>
        <p id="rate-text"></p>
        <div class="rate" aria-hidden="true"><i id="rate-bar"></i></div>
      </div>
    </section>

    <dl class="figures">
      <div><dt data-t="requests"></dt><dd id="total"></dd></div>
      <div><dt data-t="hits"></dt><dd id="hits"></dd></div>
      <div><dt data-t="tokens"></dt><dd id="tokens"></dd></div>
      <div><dt data-t="anthropic"></dt><dd id="anthropic"></dd></div>
    </dl>

    <div class="two">
      <section><h2 data-t="difficulty"></h2><ul class="rows" id="tiers"></ul></section>
      <section><h2 data-t="answered"></h2><ul class="rows" id="providers"></ul></section>
    </div>
  </main>

  <footer>
    <span id="state" role="status"></span>
    <span>David Arsénio Martins · <a href="https://ividi.dev/" target="_blank" rel="noopener">ividi.dev</a> · <a href="https://github.com/VidiPT89/MegaBrain" target="_blank" rel="noopener">GitHub</a></span>
  </footer>
</div>

<dialog id="settings" aria-labelledby="settings-title">
  <h2 id="settings-title" data-t="settings"></h2>
  <div class="setting"><span data-t="language"></span><div class="choice" data-pref="lang"><button value="en">English</button><button value="pt">Português</button></div></div>
  <div class="setting"><span data-t="theme"></span><div class="choice" data-pref="theme"><button value="system" data-t="system"></button><button value="light" data-t="light"></button><button value="dark" data-t="dark"></button></div></div>
  <button class="btn" id="close-settings" data-t="close"></button>
</dialog>

<script>
  const words = {
    en: {
      settings: "Settings", language: "Language", theme: "Theme", system: "System", light: "Light", dark: "Dark", close: "Done",
      savings: "Estimated savings, all time", requests: "Requests", hits: "Answered from cache", tokens: "Tokens not paid again",
      anthropic: "Tokens Anthropic cached", difficulty: "Request difficulty", answered: "Who answered",
      local: "Simple", mid: "Medium", premium: "Hard", none: "No requests sent yet. Point your app at http://localhost:8787.",
      live: "Updating live", offline: "Cannot reach MegaBrain. Is it still running?",
      rate: (n) => n + "% of requests answered from the cache", start: "Repeat a request and it will be answered from the cache.",
    },
    pt: {
      settings: "Definições", language: "Idioma", theme: "Tema", system: "Sistema", light: "Claro", dark: "Escuro", close: "Concluído",
      savings: "Poupança estimada, desde o início", requests: "Pedidos", hits: "Respondidos pela cache", tokens: "Tokens não pagos de novo",
      anthropic: "Tokens na cache da Anthropic", difficulty: "Dificuldade dos pedidos", answered: "Quem respondeu",
      local: "Simples", mid: "Médio", premium: "Difícil", none: "Ainda não há pedidos enviados. Aponta a tua app para http://localhost:8787.",
      live: "A atualizar em direto", offline: "Não consigo ligar ao MegaBrain. Ainda está a correr?",
      rate: (n) => n + "% dos pedidos respondidos pela cache", start: "Repete um pedido e a resposta vem da cache.",
    },
  };
  const brands = { openai: "OpenAI", anthropic: "Anthropic", groq: "Groq", gemini: "Gemini", ollama: "Ollama" };
  const $ = (id) => document.getElementById(id);
  const prefs = {
    lang: localStorage.getItem("megabrain-lang") === "pt" ? "pt" : "en",
    theme: localStorage.getItem("megabrain-theme") || "system",
  };
  let data = null;
  let online = true;

  function rows(list, entries) {
    const max = Math.max(1, ...entries.map((e) => e[1]));
    list.replaceChildren(...entries.map(([name, count]) => {
      const li = document.createElement("li");
      const label = document.createElement("span");
      const value = document.createElement("b");
      const bar = document.createElement("i");
      label.textContent = name;
      value.textContent = count.toLocaleString(document.documentElement.lang);
      bar.style.setProperty("--w", (count / max) * 100 + "%");
      li.append(label, value, bar);
      return li;
    }));
  }

  function render() {
    const w = words[prefs.lang];
    const locale = prefs.lang === "pt" ? "pt-PT" : "en";
    document.documentElement.lang = locale;
    if (prefs.theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = prefs.theme;
    document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = w[el.dataset.t]));
    document.querySelectorAll("[data-pref] button").forEach((b) =>
      b.setAttribute("aria-pressed", String(prefs[b.parentElement.dataset.pref] === b.value)));
    const state = online ? w.live : w.offline;
    if ($("state").textContent !== state) $("state").textContent = state;
    if (!data) return;

    const number = (n) => (n || 0).toLocaleString(locale);
    const cost = data.costSavedUsd || 0;
    const digits = cost > 0 && cost < 1 ? 4 : 2;
    const rate = data.totalRequests ? Math.round((data.cacheHits / data.totalRequests) * 100) : 0;
    $("cost").textContent = cost.toLocaleString(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits });
    $("rate-text").textContent = rate ? w.rate(rate) : w.start;
    $("rate-bar").style.width = rate + "%";
    $("total").textContent = number(data.totalRequests);
    $("hits").textContent = number(data.cacheHits);
    $("tokens").textContent = number(data.tokensSavedEstimate);
    $("anthropic").textContent = number(data.providerCacheReadTokens);
    rows($("tiers"), ["local", "mid", "premium"].map((k) => [w[k], data.tierCounts[k] || 0]));
    const providers = Object.entries(data.providerCounts).sort((a, b) => b[1] - a[1]);
    if (providers.length) rows($("providers"), providers.map(([k, n]) => [brands[k] || k, n]));
    else {
      const empty = document.createElement("li");
      empty.className = "soft";
      empty.textContent = w.none;
      $("providers").replaceChildren(empty);
    }
  }

  async function refresh() {
    if (document.hidden) return;
    try {
      const res = await fetch("/api/stats");
      if (!res.ok) throw new Error(res.status);
      data = await res.json();
      online = true;
    } catch {
      online = false;
    }
    render();
  }

  document.querySelectorAll("[data-pref] button").forEach((b) => b.addEventListener("click", () => {
    const key = b.parentElement.dataset.pref;
    prefs[key] = b.value;
    localStorage.setItem("megabrain-" + key, b.value);
    render();
  }));
  $("open-settings").addEventListener("click", () => $("settings").showModal());
  $("close-settings").addEventListener("click", () => $("settings").close());
  document.addEventListener("visibilitychange", refresh);
  render();
  refresh();
  setInterval(refresh, 3000);
</script>
</body>
</html>`;
}
