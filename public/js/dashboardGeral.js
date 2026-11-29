const NOMES_ESTADO = { critico: 'Crítico', atencao: 'Atenção', normal: 'Normal', semDados: 'Sem dados' };
const PESO_ESTADO = { semDados: -1, normal: 0, atencao: 1, critico: 2 };
const CLASSE_ETIQUETA = { normal: 'status-normal', atencao: 'status-attention', critico: 'status-critical', semDados: 'status-nodata' };
const CLASSE_QUADRO = { normal: 'normal', atencao: 'attention', critico: 'critical', semDados: 'nodata' };
const NOMES_ANALISE = { aguardando: 'Aguardando relatório', em_analise: 'Em análise', publicado: 'Publicado' };
const NOMES_RELATORIO = { RASCUNHO: 'Rascunho', EM_REVISAO: 'Em revisão', PUBLICADO: 'Publicado' };
const NOMES_SEVERIDADE = ['Normal', 'Atenção', 'Crítico'];
const NIVEIS_DO_ESTADO = [1, 2, 4];
const FUSO = 'America/Sao_Paulo';

const $ = s => document.querySelector(s);
const cs = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

const S = { periodo: 24, filtro: 'todos', dados: null };
let graficoPizza = null;
let aeronaveAberta = null, fmcAberto = null;
let ultimaConsulta = 0;

const formatarHora = iso => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
const formatarDataHora = iso => iso
  ? new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '—';
const formatarPercentual = valor => valor == null ? '—' : `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const formatarMinutos = valor => valor == null ? '—' : `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min`;

const somar = (lista, campo) => lista.reduce((total, item) => total + item[campo], 0);
const placasDaAeronave = aeronave => aeronave.fmcs.flatMap(fmc => fmc.placas);
const textoAnalise = status => NOMES_ANALISE[status] || 'Sem alerta ativo';
const etiquetaEstado = estado => `<span class="status-pill ${CLASSE_ETIQUETA[estado]}">${NOMES_ESTADO[estado]}</span>`;

// null = nenhum componente informou o valor (diferente de 0 minuto).
function minutosCriticos(placas) {
  const valores = placas.flatMap(placa => placa.componentes)
    .map(componente => componente.minutosAcimaCritico)
    .filter(valor => valor != null);
  return valores.length ? valores.reduce((total, valor) => total + valor, 0) : null;
}

function icon(name, size = 16) {
  const h = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  const p = {
    plane: '<path d="M3 12h6l5-7h2l-2.5 7H21c.8 0 1.4.4 1.4 1s-.6 1-1.4 1h-7.5L16 21h-2l-5-7H3l-1.5-2L3 12Z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    triangle: '<path d="M12 3 2.7 20h18.6L12 3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    gauge: '<path d="M4 14a8 8 0 1 1 16 0"/><path d="M12 14l4-4"/><path d="M4 14h2"/><path d="M18 14h2"/>',
    activity: '<path d="M4 12h3l2-6 4 12 2-6h5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>'
  };
  return `<svg ${h}>${p[name] || p.activity}</svg>`;
}

function mostrarAviso(texto) {
  $('#aviso').textContent = texto;
  $('#aviso').hidden = !texto;
}

function render() {
    const { aeronaves, ultimaColeta, avisos } = S.dados;

    const fmcs = aeronaves.flatMap(aeronave => aeronave.fmcs);

    const contagem = {
        normal: 0,
        atencao: 0,
        critico: 0,
        semDados: 0
    };

    aeronaves.forEach(aeronave => contagem[aeronave.status]++);

    const fmcsCriticos = fmcs.filter(
        fmc => fmc.status === 'critico'
    ).length;

    const aguardando = aeronaves.filter(
        aeronave => aeronave.statusRelatorio === 'aguardando'
    ).length;

    const emAnalise = aeronaves.filter(
        aeronave => aeronave.statusRelatorio === 'em_analise'
    ).length;

    const semColeta = !ultimaColeta;

    const nomePeriodo = {
        24: '24 horas',
        168: '7 dias',
        720: '30 dias'
    }[S.periodo];

    $('#sub').textContent =
        `Período: ${nomePeriodo} · Última coleta no intervalo: ${formatarDataHora(ultimaColeta)} · ${aeronaves.length} aeronaves · ${fmcs.length} FMCs`;

    mostrarAviso((avisos || []).join(' '));

    const totalOcorrencias = somar(fmcs, 'ocorrencias');
    const totalCriticas = somar(fmcs, 'criticas');

    const indicadores = [
        {
            titulo: 'Exigem Atenção',
            icone: 'bi-exclamation-triangle',
            cor: 'atencao',
            valor: semColeta ? '—' : contagem.critico + contagem.atencao,
            descricao: 'Aeronaves críticas ou em atenção no período',
            rodape: `<strong class="critico">${contagem.critico} críticas</strong>
                     <strong class="atencao">${contagem.atencao} em atenção</strong>`
        },
        {
            titulo: 'FMCs com Estado Crítico',
            icone: 'bi-cpu',
            cor: 'critico',
            valor: semColeta ? '—' : fmcsCriticos,
            descricao: 'FMCs que registraram estado crítico no período',
            rodape: `<span>${fmcs.length} FMCs monitorados</span>`
        },
        {
            titulo: 'Alertas no Período',
            icone: 'bi-bell',
            cor: 'atencao',
            valor: totalOcorrencias,
            descricao: 'Alertas cuja abertura ocorreu no intervalo selecionado',
            rodape: `<strong class="critico">${totalCriticas}</strong>
                     <span>alertas críticos</span>`
        },
        {
            titulo: 'Aguardando Relatório',
            icone: 'bi-file-earmark-text',
            cor: 'escuro',
            valor: aguardando,
            descricao: 'Aeronaves com alertas do período sem relatório vinculado',
            rodape: `<strong>${emAnalise}</strong>
                     <span>em análise</span>`
        }
    ];

    $('#kpis').innerHTML = indicadores.map(indicador => `
        <article class="vgCardKpi">
            <div class="vgCardKpiTopo">
                <h3>${indicador.titulo}</h3>

                <span class="vgIconeKpi ${indicador.cor}">
                    <i class="bi ${indicador.icone}" aria-hidden="true"></i>
                </span>
            </div>

            <strong class="vgValorKpi ${indicador.cor}">
                ${indicador.valor}
            </strong>

            <p class="vgDescricaoKpi">
                ${indicador.descricao}
            </p>

            <div class="vgRodapeKpi">
                ${indicador.rodape}
            </div>
        </article>
    `).join('');

    desenharPizza(contagem, aeronaves.length);
    montarMapaCalor();
    buildList();

    if (aeronaveAberta != null) {
        openDrawer(aeronaveAberta);
    }
}

function desenharPizza(contagem, total) {
  const estados = Object.keys(contagem);
  const cores = ['--ok', '--at', '--cr', '--nivel0'].map(cs);

  $('#fleet-total').textContent = `Total de ${total} aeronaves`;
  if (graficoPizza) graficoPizza.destroy();
  graficoPizza = new Chart($('#pizza'), {
    type: 'pie',
    data: {
      labels: estados.map(estado => NOMES_ESTADO[estado]),
      datasets: [{ data: Object.values(contagem), backgroundColor: cores, borderWidth: 0 }]
    },
    options: { plugins: { legend: { display: false } }, animation: { duration: 300 } }
  });
  $('#fleet-leg').innerHTML = estados.map((estado, i) => `
    <div class="fleet-item">
      <span class="fleet-dot" style="background:${cores[i]}"></span>
      <span class="fleet-label">${NOMES_ESTADO[estado]}</span>
      <span class="fleet-count">${contagem[estado]}</span>
      <span class="fleet-pct">${total ? Math.round(contagem[estado] / total * 100) : 0}%</span>
    </div>`).join('');
}



function montarMapaCalor() {
    const { horas, heatmap, aeronaves } = S.dados;
    const mapa = $('#mapa');

    const TOTAL_CELULAS = 24;

    const severidades = new Map(
        heatmap.map(item => [item.idAeronave, item.sev])
    );

    const comSerie = aeronaves.filter(aeronave =>
        severidades.has(aeronave.idAeronave)
    );

    $('#mapa-descricao').textContent =
        'Cada célula representa um intervalo do período selecionado e mostra o pior estado registrado nesse intervalo.';

    if (!comSerie.length) {
        mapa.innerHTML = '<p class="mut">Nenhuma aeronave com série disponível para este período.</p>';
        return;
    }

    mapa.style.setProperty('--totalCelulas', TOTAL_CELULAS);

    // Divide as horas em 24 intervalos.
    const intervalos = [];

    for (let i = 0; i < TOTAL_CELULAS; i++) {
        const inicio = Math.floor(i * horas.length / TOTAL_CELULAS);
        const fim = Math.floor((i + 1) * horas.length / TOTAL_CELULAS);

        intervalos.push({
            inicio: inicio,
            fim: Math.max(inicio + 1, fim)
        });
    }

    // Exibe seis referências de horário ou data no cabeçalho.
    const indicesMarcos = [0, 4, 8, 12, 16, 20];

    const marcos = indicesMarcos.map(indice => {
        const intervalo = intervalos[indice];
        const hora = horas[intervalo.inicio];

        if (S.periodo === 24) {
            return formatarHora(hora);
        }

        return new Date(hora).toLocaleDateString('pt-BR', {
            timeZone: FUSO,
            day: '2-digit',
            month: '2-digit'
        });
    });

    const cabecalho = `
        <div class="mapaLinha">
            <div class="mapaDatas"
                style="grid-template-columns:repeat(${marcos.length},minmax(0,1fr))">
                ${marcos.map(marco => `<span>${marco}</span>`).join('')}
            </div>
        </div>
    `;

    const linhas = comSerie.map(aeronave => {
        const nome = escapar(aeronave.nome);
        const serie = severidades.get(aeronave.idAeronave);

        const celulas = intervalos.map(intervalo => {
            let piorEstado = -1;

            for (let i = intervalo.inicio; i < intervalo.fim; i++) {
                const estado = serie[i] ?? -1;
                piorEstado = Math.max(piorEstado, estado);
            }

            const nivel = piorEstado < 0
                ? 0
                : NIVEIS_DO_ESTADO[piorEstado];

            const texto = piorEstado < 0
                ? 'Sem dados'
                : NOMES_SEVERIDADE[piorEstado];

            const inicio = formatarDataHora(horas[intervalo.inicio]);
            const fim = formatarDataHora(horas[intervalo.fim - 1]);

            return `
                <div class="celula nivel${nivel}"
                    title="${nome} · ${inicio} até ${fim}: ${texto}">
                </div>
            `;
        }).join('');

        return `
            <div class="mapaLinha">
                <div class="mapaRotulo">${nome}</div>
                <div class="mapaCelulas">${celulas}</div>
                <button class="mapaSeta" type="button"
                    data-id="${aeronave.idAeronave}"
                    aria-label="Ver detalhes de ${nome}">
                    ›
                </button>
            </div>
        `;
    }).join('');

    mapa.innerHTML = cabecalho + linhas;
}

function buildList() {
  const aeronaves = S.dados.aeronaves;
  const filtros = [['todos', 'Todos'], ['critico', 'Crítico'], ['atencao', 'Atenção'], ['normal', 'Normal'], ['semDados', 'Sem dados']];

  $('#chips').innerHTML = filtros.map(([chave, nome]) => {
    const quantidade = chave === 'todos' ? aeronaves.length : aeronaves.filter(a => a.status === chave).length;
    return `<button type="button" data-f="${chave}" class="${S.filtro === chave ? 'on' : ''}">${nome} (${quantidade})</button>`;
  }).join('');

  // O backend já ordena por tempo crítico; o sort estável mantém isso dentro de cada estado.
  const visiveis = aeronaves
    .filter(aeronave => S.filtro === 'todos' || aeronave.status === S.filtro)
    .sort((a, b) => PESO_ESTADO[b.status] - PESO_ESTADO[a.status]);

  $('#aircraft-list').innerHTML = visiveis.map(aeronave => `
    <div class="aircraft-row" data-id="${aeronave.idAeronave}">
      <div class="aircraft-main">
        <div class="aircraft-marker">${icon('plane', 13)}</div>
        <div class="aircraft-copy"><strong>${escapar(aeronave.nome)}</strong><small>${escapar(aeronave.modelo)} / ${escapar(aeronave.companhiaAerea)}</small></div>
      </div>
      <div class="metric-cell"><small>Status</small><div>${etiquetaEstado(aeronave.status)}</div></div>
      <div class="metric-cell">
        <small>Alertas no período</small>
        <strong>${somar(aeronave.fmcs, 'ocorrencias')}</strong>
        <small>Críticos: ${somar(aeronave.fmcs, 'criticas')} · ${textoAnalise(aeronave.statusRelatorio)}</small>
      </div>
      <div class="open-btn">Abrir detalhes ${icon('chevron', 11)}</div>
    </div>`).join('') || '<p class="mut">Nenhuma aeronave para este filtro.</p>';
}

function fecharDrawer() {
  $('#dr').innerHTML = '';
  aeronaveAberta = null;
  fmcAberto = null;
}

function openDrawer(id) {
  const aeronave = S.dados.aeronaves.find(item => item.idAeronave === id);
  if (!aeronave) return fecharDrawer();
  aeronaveAberta = id;
  const fmc = aeronave.fmcs.find(item => item.idComputador === fmcAberto) || aeronave.fmcs[0];

  $('#dr').innerHTML = `
    <div class="dr-head">
      <div><h2>Aeronave ${escapar(aeronave.nome)}</h2><p class="mut">${escapar(aeronave.modelo)} / ${escapar(aeronave.companhiaAerea)}</p></div>
      <button type="button" class="dr-close" aria-label="Fechar detalhes">${icon('x', 13)}</button>
    </div>
    <div class="dr-status">${etiquetaEstado(aeronave.status)}<p class="mut">Última coleta · ${formatarDataHora(aeronave.ultimaColeta)}</p></div>
    <div class="dr-tabs">
      ${aeronave.fmcs.map(item => `<button type="button" class="dr-tab ${item === fmc ? 'on' : ''}" data-fmc="${item.idComputador}"><strong>${escapar(item.nome)}</strong><small>${escapar(item.hostname)}</small></button>`).join('')}
    </div>
    <div id="dr-fmc-body"></div>
    <div class="dr-section">
      <h3>Principais Informações</h3>
      <div class="dr-info">
        <div class="dr-row"><span>Alertas no período</span><span>${somar(aeronave.fmcs, 'ocorrencias')}</span></div>
        <div class="dr-row"><span>Em alerta desde</span><span>${formatarDataHora(aeronave.alertaAbertoDesde)}</span></div>
        <div class="dr-row"><span>Tempo acima do crítico no período</span><span>${formatarMinutos(minutosCriticos(placasDaAeronave(aeronave)))}</span></div>
        <div class="dr-row"><span>Análise</span><span>${textoAnalise(aeronave.statusRelatorio)}</span></div>
      </div>
    </div>`;
  desenharFmc(fmc);
}

function desenharFmc(fmc) {
  if (!fmc) {
    $('#dr-fmc-body').innerHTML = '<p class="mut">Nenhum FMC cadastrado.</p>';
    return;
  }
  fmcAberto = fmc.idComputador;
  const icones = { critico: 'triangle', atencao: 'bell', normal: 'gauge', semDados: 'activity' };
  // Vários alertas podem apontar para o mesmo relatório.
  const relatorios = [...new Map(fmc.placas.flatMap(placa => placa.vinculos || [])
    .map(vinculo => [vinculo.idRelatorio, vinculo])).values()];

  $('#dr-fmc-body').innerHTML = `
    <div class="dr-section" style="border-top:0;padding-top:0;margin-top:0">
      <h3>Status do FMC</h3>
      <div class="dr-alert ${CLASSE_QUADRO[fmc.status]}">
        <div class="dr-alert-icon">${icon(icones[fmc.status], 14)}</div>
        <div><strong>${NOMES_ESTADO[fmc.status]}</strong><small>Última coleta no período</small></div>
        <span class="mut">${formatarDataHora(fmc.ultimaColeta)}</span>
      </div>
    </div>
    <div class="dr-section">
      <h3>Resumo</h3>
      <div class="dr-summary">
        <div class="dr-stat"><small>Alertas ativos</small><strong>${fmc.ocorrencias}</strong></div>
        <div class="dr-stat"><small>Críticos</small><strong>${fmc.criticas}</strong></div>
        <div class="dr-stat"><small>Tempo acima do crítico</small><strong>${formatarMinutos(minutosCriticos(fmc.placas))}</strong></div>
        <div class="dr-stat"><small>Análise</small><strong>${textoAnalise(fmc.statusRelatorio)}</strong></div>
      </div>
    </div>
    <div class="dr-section">
      <h3>Placas</h3>
      ${fmc.placas.map(placa => `
        <p class="mut"><strong>${escapar(placa.nome)}</strong> · Série ${escapar(placa.numeroSerie)} ${etiquetaEstado(placa.status)}</p>
        <div class="dr-info">
          ${placa.componentes.map(componente => `
    <div class="dr-row">
        <span>
            ${escapar(componente.nome)}
            <small>
                Média no período: ${formatarPercentual(componente.valor)}
                · Pico: ${formatarPercentual(componente.picoPeriodo)}
            </small>
            <small>
                Atenção ${formatarPercentual(componente.limiteAtencao)}
                · Crítico ${formatarPercentual(componente.limiteCritico)}
            </small>
        </span>

        <span>
            ${NOMES_ESTADO[componente.status]}
            <small>
                ${formatarMinutos(componente.minutosAcimaCritico)}
                acima do crítico no período
            </small>
        </span>
    </div>`).join('') || '<p class="mut">Sem componentes ativos.</p>'}
        </div>`).join('') || '<p class="mut">Nenhuma placa cadastrada.</p>'}
    </div>
    ${relatorios.length ? `
    <div class="dr-section">
      <h3>Relatórios dos alertas do período</h3>
      <div class="dr-info">
        ${relatorios.map(relatorio => `
          <div class="dr-row">
            <span>${relatorio.statusRelatorio === 'PUBLICADO'
              ? `<a href="verRelatorioGestor.html?id=${relatorio.idRelatorio}">${escapar(relatorio.titulo)}</a>`
              : escapar(relatorio.titulo)}<small>${escapar(relatorio.autor ? relatorio.autor.nome : 'Sem autor')}</small></span>
            <span>${NOMES_RELATORIO[relatorio.statusRelatorio] || '—'}</span>
          </div>`).join('')}
      </div>
    </div>` : ''}`;
}

async function carregarDashboard() {
  const consulta = ++ultimaConsulta;
  const primeiraCarga = !S.dados;
  $('#sub').textContent = 'Carregando…';
  try {
    const dados = await buscarJson(`/dashboardGeral/visaoGeral/${sessionStorage.getItem('idUsuario')}?periodo=${S.periodo}`);
    if (consulta !== ultimaConsulta) return;
    S.dados = dados;
    render();
  } catch (erro) {
    if (consulta !== ultimaConsulta) return;
    console.error(erro);
    $('#sub').textContent = primeiraCarga ? 'Dados indisponíveis' : 'Falha ao atualizar · exibindo a consulta anterior';
    mostrarAviso(erro.message);
  }
}

function inicializarDashboardGeral() {
  if (!verificarSessao() || !podeAcessarPagina('dashboardGeral.html')) return;
  const botoesPeriodo = document.querySelectorAll('.botaoFiltro');
  for (const botao of botoesPeriodo) {
    botao.addEventListener('click', function () {
      S.periodo = Number(botao.dataset.periodo);
      for (const item of botoesPeriodo) {
        const selecionado = item === botao;
        item.classList.toggle('selecionado', selecionado);
        item.setAttribute('aria-pressed', String(selecionado));
      }
      carregarDashboard();
    });
  }
  $('#chips').onclick = e => {
    const botao = e.target.closest('button');
    if (!botao) return;
    S.filtro = botao.dataset.f;
    buildList();
  };
  $('#aircraft-list').onclick = e => {
    const linha = e.target.closest('.aircraft-row');
    if (linha) openDrawer(Number(linha.dataset.id));
  };
  $('#mapa').onclick = e => {
    const seta = e.target.closest('.mapaSeta');
    if (seta) openDrawer(Number(seta.dataset.id));
  };
  $('#dr').onclick = e => {
    if (e.target.closest('.dr-close')) return fecharDrawer();
    const aba = e.target.closest('.dr-tab');
    if (!aba) return;
    fmcAberto = Number(aba.dataset.fmc);
    openDrawer(aeronaveAberta);
  };

  carregarDashboard();
}

inicializarDashboardGeral();