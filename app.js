'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const numberFormat = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 3
});

const preciseFormat = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 5
});

const signedFormat = new Intl.NumberFormat('pt-PT', {
  maximumFractionDigits: 3,
  signDisplay: 'auto'
});

function fmt(value, precision = false) {
  if (!Number.isFinite(value)) return '—';

  return (precision ? preciseFormat : numberFormat).format(value);
}

function signed(value) {
  if (!Number.isFinite(value)) return '—';

  return signedFormat.format(value);
}

function readForm(form) {
  const data = new FormData(form);
  const result = {};

  for (const [key, value] of data.entries()) {
    result[key] = value.trim() === '' ? NaN : Number(value);
  }

  return result;
}

function showError(id, message) {
  const element = document.getElementById(id);

  element.textContent = message;
  element.hidden = !message;
}

function validNumbers(values, labels, nonNegative = []) {
  for (const [key, label] of Object.entries(labels)) {
    if (!Number.isFinite(values[key])) {
      return `Verifica o campo “${label}”: introduz um valor numérico válido.`;
    }
  }

  for (const key of nonNegative) {
    if (values[key] < 0) {
      return `O campo “${labels[key]}” não pode ser negativo.`;
    }
  }

  return '';
}

function setFieldValues(form, values) {
  for (const [key, value] of Object.entries(values)) {
    if (form.elements.namedItem(key)) {
      form.elements.namedItem(key).value = value;
    }
  }
}

function getFormData(form) {
  return readForm(form);
}

// Navegação entre ferramentas.
const viewMeta = {
  attenuation: {
    title: 'Calculadora de atenuação',
    subtitle: 'Determina a perda média por quilómetro a partir das potências medidas.',
    breadcrumb: 'Atenuação'
  },

  budget: {
    title: 'Orçamento de potência ótica',
    subtitle: 'Estima a potência recebida e verifica a margem disponível no enlace.',
    breadcrumb: 'Orçamento de potência'
  },

  convert: {
    title: 'Conversor de potência ótica',
    subtitle: 'Converte níveis entre dBm e mW através das relações logarítmicas.',
    breadcrumb: 'Conversões'
  },

  distance: {
    title: 'Estimador de distância máxima',
    subtitle: 'Calcula o comprimento teórico permitido pelo orçamento de potência.',
    breadcrumb: 'Distância máxima'
  }
};

$$('.nav-item').forEach(button => {
  button.addEventListener('click', () => {
    const target = button.dataset.view;

    $$('.nav-item').forEach(item => {
      const active = item === button;

      item.classList.toggle('active', active);

      if (active) {
        item.setAttribute('aria-current', 'page');
      } else {
        item.removeAttribute('aria-current');
      }
    });

    $$('.view').forEach(view => {
      const active = view.id === `view-${target}`;

      view.hidden = !active;
      view.classList.toggle('active', active);
    });

    $('#page-title').textContent = viewMeta[target].title;
    $('#page-subtitle').textContent = viewMeta[target].subtitle;
    $('#breadcrumb-current').textContent = viewMeta[target].breadcrumb;

    document.title = `${viewMeta[target].title} | OptiCalc`;
  });
});

// Atenuação média, descontando perdas adicionais conhecidas.
const attenuationForm = $('#attenuation-form');

function calculateAttenuation() {
  const d = getFormData(attenuationForm);

  const error = validNumbers(
    d,
    {
      tx: 'Potência transmitida',
      rx: 'Potência recebida',
      length: 'Comprimento da fibra',
      extra: 'Outras perdas conhecidas'
    },
    ['extra']
  );

  if (error) {
    showError('attenuation-error', error);
    return;
  }

  if (d.length <= 0) {
    showError(
      'attenuation-error',
      'O comprimento da fibra tem de ser superior a zero.'
    );
    return;
  }

  const measuredLoss = d.tx - d.rx;
  const fiberLoss = measuredLoss - d.extra;

  if (measuredLoss < 0) {
    showError(
      'attenuation-error',
      'A potência recebida é superior à transmitida. Confirma os valores e os pontos de medição.'
    );
    return;
  }

  if (fiberLoss < 0) {
    showError(
      'attenuation-error',
      'As perdas adicionais introduzidas excedem a perda total medida. Confirma os dados.'
    );
    return;
  }

  const alpha = fiberLoss / d.length;

  $('#attenuation-value').textContent = fmt(alpha, true);
  $('#attenuation-total').textContent = `${fmt(measuredLoss)} dB`;
  $('#attenuation-extra').textContent = `${fmt(d.extra)} dB`;
  $('#attenuation-length').textContent = `${fmt(d.length)} km`;

  $('#attenuation-explanation').textContent =
    `A perda total calculada é ${fmt(measuredLoss)} dB. ` +
    `Depois de descontar ${fmt(d.extra)} dB de perdas adicionais, ` +
    `ficam ${fmt(fiberLoss)} dB atribuídos à fibra ao longo de ${fmt(d.length)} km.`;

  showError('attenuation-error', '');
}

attenuationForm.addEventListener('submit', event => {
  event.preventDefault();
  calculateAttenuation();
});

$('#attenuation-reset').addEventListener('click', () => {
  setFieldValues(attenuationForm, {
    tx: 0,
    rx: -8,
    length: 4,
    extra: 0
  });

  calculateAttenuation();
});

// Orçamento de potência: fibra, conectores, emendas e outras perdas.
const budgetForm = $('#budget-form');

function calculateBudget() {
  const d = getFormData(budgetForm);

  const labels = {
    tx: 'Potência transmitida',
    length: 'Comprimento da fibra',
    alpha: 'Atenuação da fibra',
    sensitivity: 'Sensibilidade do recetor',
    connectors: 'Número de conectores',
    connectorLoss: 'Perda por conector',
    splices: 'Número de emendas',
    spliceLoss: 'Perda por emenda',
    other: 'Outras perdas',
    margin: 'Margem de projeto'
  };

  const error = validNumbers(
    d,
    labels,
    [
      'length',
      'alpha',
      'connectors',
      'connectorLoss',
      'splices',
      'spliceLoss',
      'other',
      'margin'
    ]
  );

  if (error) {
    showError('budget-error', error);
    return;
  }

  if (!Number.isInteger(d.connectors) || !Number.isInteger(d.splices)) {
    showError(
      'budget-error',
      'O número de conectores e de emendas tem de ser um número inteiro.'
    );
    return;
  }

  const fiberLoss = d.length * d.alpha;
  const connectorLossTotal = d.connectors * d.connectorLoss;
  const spliceLossTotal = d.splices * d.spliceLoss;

  const componentLoss =
    connectorLossTotal +
    spliceLossTotal +
    d.other;

  const totalLoss = fiberLoss + componentLoss;
  const rx = d.tx - totalLoss;
  const headroom = rx - d.sensitivity;
  const netMargin = headroom - d.margin;

  $('#budget-rx').textContent = signed(rx);
  $('#budget-total-loss').textContent = `${fmt(totalLoss)} dB`;
  $('#budget-fiber-loss').textContent = `${fmt(fiberLoss)} dB`;
  $('#budget-component-loss').textContent = `${fmt(componentLoss)} dB`;
  $('#budget-headroom').textContent = `${signed(headroom)} dB`;
  $('#budget-net-margin').textContent = `${signed(netMargin)} dB`;

  const verdict = $('#budget-verdict');

  verdict.className = 'verdict';

  if (headroom < 0) {
    verdict.classList.add('bad');

    verdict.innerHTML =
      '<span>!</span><div>' +
      '<strong>Potência insuficiente</strong>' +
      '<small>A potência recebida estimada fica abaixo da sensibilidade definida para o recetor.</small>' +
      '</div>';
  } else if (netMargin < 0) {
    verdict.classList.add('neutral');

    verdict.innerHTML =
      '<span>!</span><div>' +
      '<strong>Margem de projeto não cumprida</strong>' +
      '<small>A potência estimada supera a sensibilidade, mas não sobra a margem de reserva selecionada.</small>' +
      '</div>';
  } else {
    verdict.classList.add('good');

    verdict.innerHTML =
      '<span>✓</span><div>' +
      '<strong>Ligação dentro do orçamento</strong>' +
      '<small>A potência estimada cumpre a sensibilidade e a margem de projeto.</small>' +
      '</div>';
  }

  showError('budget-error', '');
}

budgetForm.addEventListener('submit', event => {
  event.preventDefault();
  calculateBudget();
});

$('#budget-reset').addEventListener('click', () => {
  setFieldValues(budgetForm, {
    tx: 0,
    length: 10,
    alpha: 0.35,
    sensitivity: -24,
    connectors: 2,
    connectorLoss: 0.3,
    splices: 4,
    spliceLoss: 0.1,
    other: 0.5,
    margin: 3
  });

  calculateBudget();
});

// Conversão de dBm para mW.
const dbmForm = $('#dbm-form');

dbmForm.addEventListener('submit', event => {
  event.preventDefault();

  const d = getFormData(dbmForm);

  if (!Number.isFinite(d.dbm)) {
    showError('dbm-error', 'Introduz um valor dBm válido.');
    return;
  }

  const mw = Math.pow(10, d.dbm / 10);

  if (!Number.isFinite(mw) || mw === 0) {
    showError(
      'dbm-error',
      'O valor está fora do intervalo numérico suportado pelo navegador.'
    );
    return;
  }

  $('#mw-output').textContent = `${fmt(mw, true)} mW`;

  showError('dbm-error', '');
});

// Conversão de mW para dBm.
const mwForm = $('#mw-form');

mwForm.addEventListener('submit', event => {
  event.preventDefault();

  const d = getFormData(mwForm);

  if (!Number.isFinite(d.mw) || d.mw <= 0) {
    showError(
      'mw-error',
      'A potência em mW tem de ser superior a zero.'
    );
    return;
  }

  $('#dbm-output').textContent =
    `${signed(10 * Math.log10(d.mw))} dBm`;

  showError('mw-error', '');
});

// Distância máxima considerando o orçamento de potência disponível.
const distanceForm = $('#distance-form');

function calculateDistance() {
  const d = getFormData(distanceForm);

  const labels = {
    tx: 'Potência transmitida',
    sensitivity: 'Sensibilidade do recetor',
    alpha: 'Atenuação da fibra',
    fixed: 'Perdas fixas dos componentes',
    margin: 'Margem de projeto'
  };

  const error = validNumbers(
    d,
    labels,
    ['fixed', 'margin']
  );

  if (error) {
    showError('distance-error', error);
    return;
  }

  if (d.alpha <= 0) {
    showError(
      'distance-error',
      'A atenuação da fibra tem de ser superior a zero.'
    );
    return;
  }

  const budget =
    d.tx -
    d.sensitivity -
    d.fixed -
    d.margin;

  $('#distance-budget').textContent = `${signed(budget)} dB`;
  $('#distance-alpha').textContent = `${fmt(d.alpha)} dB/km`;
  $('#distance-fixed').textContent = `${fmt(d.fixed)} dB`;
  $('#distance-margin').textContent = `${fmt(d.margin)} dB`;

  if (budget < 0) {
    $('#distance-value').textContent = '0,00';

    showError(
      'distance-error',
      'O orçamento é negativo: as perdas fixas e a margem já excedem a potência disponível. Não existe distância positiva viável com estes parâmetros.'
    );

    return;
  }

  $('#distance-value').textContent = fmt(budget / d.alpha, true);

  showError('distance-error', '');
}

distanceForm.addEventListener('submit', event => {
  event.preventDefault();
  calculateDistance();
});

$('#distance-reset').addEventListener('click', () => {
  setFieldValues(distanceForm, {
    tx: 0,
    sensitivity: -24,
    alpha: 0.35,
    fixed: 2.9,
    margin: 3
  });

  calculateDistance();
});

// Caixa informativa.
const aboutDialog = $('#about-dialog');

$('#help-button').addEventListener('click', () => {
  aboutDialog.showModal();
});

$('#close-dialog').addEventListener('click', () => {
  aboutDialog.close();
});

aboutDialog.addEventListener('click', event => {
  if (event.target === aboutDialog) {
    aboutDialog.close();
  }
});

// Calcula os valores de demonstração ao abrir o aplicativo.
calculateAttenuation();
calculateBudget();
dbmForm.requestSubmit();
mwForm.requestSubmit();
calculateDistance();