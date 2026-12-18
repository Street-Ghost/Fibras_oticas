'use strict';

// Gráficos do OptiCalc: SVG puro, sem bibliotecas (funciona offline).
// Carregar DEPOIS de app.js.
(() => {
  const css = document.createElement('style');
  css.textContent = `
    .chart-card{background:var(--surface);border:1px solid var(--line);border-radius:13px;
      box-shadow:var(--shadow);padding:20px;margin-top:18px;min-width:0}
    .conversion-panel .chart-card{box-shadow:none;padding:12px}
    .chart-card h3{margin:0 0 4px;font:700 14px 'Manrope',sans-serif}
    .chart-card p{margin:0 0 10px;font-size:11px;color:var(--muted);line-height:1.6}
    .chart-card svg{display:block;width:100%;height:auto;font-size:11px;fill:var(--muted)}`;
  document.head.append(css);

  const BLUE = '#3379df', RED = '#b93838', AMBER = '#b77917';
  const form = id => document.getElementById(id);
  const values = id => readForm(form(id));

  function card(parent, title, note) {
    const el = document.createElement('div');
    el.className = 'chart-card';
    el.innerHTML = `<h3>${title}</h3><p>${note}</p><div></div>`;
    parent.append(el);
    return el;
  }

  // points: [[x,y]]; refs: linhas horizontais; mark: ponto do resultado
  function draw(el, { points, refs = [], mark, xLabel, yLabel }) {
    const box = el.lastElementChild;
    const W = Math.max(box.clientWidth || 600, 240);
    const H = W < 420 ? 230 : 280;
    const L = 52, R = 14, T = 24, B = 40;

    const xs = points.map(p => p[0]);
    const ys = points.map(p => p[1]).concat(refs.map(r => r.y));
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = (y1 - y0) * 0.1 || 1;
    y0 -= pad; y1 += pad;

    const X = x => L + (x - x0) / (x1 - x0 || 1) * (W - L - R);
    const Y = y => T + (y1 - y) / (y1 - y0) * (H - T - B);
    const n = v => new Intl.NumberFormat('pt-PT', { maximumSignificantDigits: 3 }).format(v);

    let svg = '';
    for (let i = 0; i <= 4; i++) {
      const y = y0 + (y1 - y0) * i / 4;
      const x = x0 + (x1 - x0) * i / 4;
      svg += `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="#e1e8ee"/>
        <text x="${L - 6}" y="${Y(y) + 4}" text-anchor="end">${n(y)}</text>
        <text x="${X(x)}" y="${H - B + 16}" text-anchor="${i === 4 ? 'end' : 'middle'}">${n(x)}</text>`;
    }

    refs.forEach(r => {
      svg += `<line x1="${L}" x2="${W - R}" y1="${Y(r.y)}" y2="${Y(r.y)}"
          stroke="${r.color}" stroke-width="1.5" stroke-dasharray="6 4"/>
        <text x="${W - R}" y="${Y(r.y) - 5}" text-anchor="end" style="fill:${r.color}">${r.label}</text>`;
    });

    const path = points.map(p => `${X(p[0])},${Y(p[1])}`).join(' ');
    svg += `<polyline points="${path}" fill="none" stroke="${BLUE}" stroke-width="2.5" stroke-linejoin="round"/>`;

    if (mark) {
      svg += `<circle cx="${X(mark[0])}" cy="${Y(mark[1])}" r="5" fill="${BLUE}" stroke="#fff" stroke-width="2">
        <title>${n(mark[0])} ; ${n(mark[1])}</title></circle>`;
    }

    svg += `<text x="4" y="12">${yLabel}</text>
      <text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${xLabel}</text>`;

    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"
      aria-label="${el.querySelector('h3').textContent}">${svg}</svg>`;
  }

  const view = name => document.getElementById(`view-${name}`);
  const beforeBanner = name => {
    const el = card(view(name), '', '');
    view(name).querySelector('.layout-grid').after(el);
    return el;
  };
  const setText = (el, title, note) => {
    el.querySelector('h3').textContent = title;
    el.querySelector('p').textContent = note;
    return el;
  };

  const charts = {
    attenuation: setText(beforeBanner('attenuation'), 'Potência ao longo da fibra',
      'Descida média na fibra. O degrau final representa as outras perdas conhecidas.'),
    budget: setText(beforeBanner('budget'), 'Diagrama de níveis da ligação',
      'Posições ilustrativas: conectores nas pontas, emendas distribuídas, outras perdas no fim.'),
    distance: setText(beforeBanner('distance'), 'Potência até à distância máxima',
      'As perdas fixas são descontadas à entrada, para simplificar.'),
    dbm: card(form('dbm-form').parentElement, 'Curva dBm → mW', 'O ponto marca o teu resultado.'),
    mw: card(form('mw-form').parentElement, 'Curva mW → dBm', 'O ponto marca o teu resultado.')
  };

  // Só desenha quando o cálculo não tem erro.
  function show(key, errorId) {
    const ok = document.getElementById(errorId).hidden;
    charts[key].hidden = !ok;
    return ok;
  }

  const render = {
    attenuation() {
      if (!show('attenuation', 'attenuation-error')) return;
      const d = values('attenuation-form');
      draw(charts.attenuation, {
        points: [[0, d.tx], [d.length, d.rx + d.extra], [d.length, d.rx]],
        mark: [d.length, d.rx],
        xLabel: 'Distância (km)', yLabel: 'Potência (dBm)'
      });
    },

    budget() {
      if (!show('budget', 'budget-error')) return;
      const d = values('budget-form');
      const points = [[0, d.tx]];
      let x = 0, p = d.tx;
      const fibre = to => { p -= (to - x) * d.alpha; x = to; points.push([x, p]); };
      const drop = loss => { p -= loss; points.push([x, p]); };

      const start = Math.ceil(d.connectors / 2);
      drop(start * d.connectorLoss);
      if (d.splices <= 200) {
        for (let i = 1; i <= d.splices; i++) {
          fibre(d.length * i / (d.splices + 1));
          drop(d.spliceLoss);
        }
        fibre(d.length);
      } else {
        fibre(d.length);
        drop(d.splices * d.spliceLoss);
      }
      drop((d.connectors - start) * d.connectorLoss + d.other);

      draw(charts.budget, {
        points,
        refs: [
          { y: d.sensitivity, label: 'Sensibilidade', color: RED },
          { y: d.sensitivity + d.margin, label: 'Sensibilidade + margem', color: AMBER }
        ],
        mark: [x, p],
        xLabel: 'Distância (km)', yLabel: 'Potência (dBm)'
      });
    },

    distance() {
      if (!show('distance', 'distance-error')) return;
      const d = values('distance-form');
      const max = (d.tx - d.sensitivity - d.fixed - d.margin) / d.alpha;
      const end = d.sensitivity + d.margin;
      draw(charts.distance, {
        points: [[0, d.tx], [0, d.tx - d.fixed], [max, end]],
        refs: [
          { y: d.sensitivity, label: 'Sensibilidade', color: RED },
          { y: end, label: 'Sensibilidade + margem', color: AMBER }
        ],
        mark: [max, end],
        xLabel: 'Distância (km)', yLabel: 'Potência (dBm)'
      });
    },

    dbm() {
      if (!show('dbm', 'dbm-error')) return;
      const { dbm } = values('dbm-form');
      const points = Array.from({ length: 61 }, (_, i) => {
        const x = dbm - 10 + i / 3;
        return [x, 10 ** (x / 10)];
      });
      draw(charts.dbm, { points, mark: [dbm, 10 ** (dbm / 10)], xLabel: 'dBm', yLabel: 'mW' });
    },

    mw() {
      if (!show('mw', 'mw-error')) return;
      const { mw } = values('mw-form');
      const points = Array.from({ length: 80 }, (_, i) => {
        const x = mw * (0.1 + 2.9 * i / 79);
        return [x, 10 * Math.log10(x)];
      });
      draw(charts.mw, { points, mark: [mw, 10 * Math.log10(mw)], xLabel: 'mW', yLabel: 'dBm' });
    }
  };

  const renderAll = () => Object.values(render).forEach(fn => fn());

  // Atualiza depois de "Calcular" e "Restaurar exemplo".
  Object.keys(render).forEach(key => {
    form(`${key}-form`).addEventListener('submit', () => render[key]());
    document.getElementById(`${key}-reset`)?.addEventListener('click', () => render[key]());
  });

  // Ajusta a largura ao mudar de separador ou de tamanho de ecrã.
  document.querySelectorAll('.nav-item').forEach(b => b.addEventListener('click', renderAll));
  window.addEventListener('resize', renderAll);
  renderAll();
})();