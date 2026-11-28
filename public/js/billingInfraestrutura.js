const coresServicos = ["#0755ff", "#7b5cff", "#12b5cb", "#18be70", "#ffa000"]

const limiteGeradoresCusto = 8

const corTexto = "#7785bd"
const corGrade = "#edf1fb"

function arredondar(valor) {
    return Math.round(valor * 100) / 100
}

function formatarMoedaBilling(valor) {
    return valor.toLocaleString("pt-BR", {
        style: "currency",
        currency: "USD"
    })
}

function escaparHtml(texto) {
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
}

function criarCustosVazios() {
    const hoje = new Date()
    const totalDias = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate()

    return { diaAtual: 0, totalDias: totalDias, dias: [], servicos: [], tiposUso: [] }
}

function numeroSeguro(valor) {
    const numero = Number(valor)
    return Number.isFinite(numero) ? numero : 0
}

function prepararServicos(servicos) {
    let total = 0

    for (let i = 0; i < servicos.length; i++) {
        servicos[i].atual = numeroSeguro(servicos[i].atual)
        servicos[i].anterior = numeroSeguro(servicos[i].anterior)
        total += servicos[i].atual
    }

    for (let i = 0; i < servicos.length; i++) {
        servicos[i].cor = servicos[i].nome == "Outros"
            ? coresServicos[4]
            : coresServicos[i % coresServicos.length]

        servicos[i].percentual = total > 0 ? servicos[i].atual / total : 0
    }
}

function regressaoLinear(xs, ys) {
    const quantidade = xs.length

    if (quantidade == 0) {
        return { inclinacao: 0, intercepto: 0 }
    }

    if (quantidade == 1) {
        return { inclinacao: ys[0] / xs[0], intercepto: 0 }
    }

    let somaX = 0
    let somaY = 0

    for (let i = 0; i < quantidade; i++) {
        somaX += xs[i]
        somaY += ys[i]
    }

    const mediaX = somaX / quantidade
    const mediaY = somaY / quantidade

    let numerador = 0
    let denominador = 0

    for (let i = 0; i < quantidade; i++) {
        numerador += (xs[i] - mediaX) * (ys[i] - mediaY)
        denominador += Math.pow(xs[i] - mediaX, 2)
    }

    const inclinacao = denominador > 0 ? numerador / denominador : 0

    return { inclinacao: inclinacao, intercepto: mediaY - inclinacao * mediaX }
}

function criarDadosBilling(orcamento, custos) {
    const hoje = new Date()
    const diasDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate()

    const totalDiasInformado = Number(custos.totalDias)

    const totalDias = Number.isFinite(totalDiasInformado) && totalDiasInformado > 0
        ? Math.floor(totalDiasInformado)
        : diasDoMes

    const diasCustos = Array.isArray(custos.dias) ? custos.dias : []
    const diaInformado = Number(custos.diaAtual)

    const diaAtual = Number.isFinite(diaInformado)
        ? Math.max(0, Math.min(Math.floor(diaInformado), totalDias, diasCustos.length))
        : 0

    const acumuladoObservado = []

    let acumulado = 0

    for (let dia = 1; dia <= diaAtual; dia++) {
        acumulado += numeroSeguro(diasCustos[dia - 1])
        acumuladoObservado.push(arredondar(acumulado))
    }

    acumulado = arredondar(acumulado)

    const diasAnalisados = Math.min(7, diaAtual)

    let somaUltimosDias = 0

    for (let i = diaAtual - diasAnalisados; i < diaAtual; i++) {
        somaUltimosDias += numeroSeguro(diasCustos[i])
    }

    const mediaDiaria = diasAnalisados > 0
        ? somaUltimosDias / diasAnalisados
        : 0

    const diasRestantes = Math.max(totalDias - diaAtual, 0)

    const temDados = diaAtual > 0

    const previsaoCalculada = acumulado + mediaDiaria * diasRestantes

    const previsaoFechamento = temDados
        ? arredondar(Math.max(previsaoCalculada, acumulado))
        : null

    const dias = []
    const acumuladoReal = []
    const acumuladoProjetado = []

    for (let dia = 1; dia <= totalDias; dia++) {
        dias.push(String(dia).padStart(2, "0"))

        if (dia <= diaAtual) {
            acumuladoReal.push(acumuladoObservado[dia - 1])
        } else {
            acumuladoReal.push(null)
        }

        if (temDados && dia >= diaAtual) {
            acumuladoProjetado.push(
                arredondar(Math.max(acumulado + mediaDiaria * (dia - diaAtual), acumulado))
            )
        } else {
            acumuladoProjetado.push(null)
        }
    }

    return {
        dias: dias,
        acumuladoReal: acumuladoReal,
        acumuladoProjetado: acumuladoProjetado,
        custoAcumulado: acumulado,
        previsaoFechamento: previsaoFechamento,
        orcamento: numeroSeguro(orcamento),
        tendenciaDiaria: temDados ? arredondar(mediaDiaria) : null,
        diaAtual: diaAtual,
        totalDias: totalDias,
        diasRestantes: diasRestantes,
        diasAnalisados: diasAnalisados,
        temDados: temDados,
        mes: String(hoje.getMonth() + 1).padStart(2, "0")
    }
}

function obterSituacaoOrcamento(dados) {
    if (dados.orcamento <= 0) {
        return {
            classe: "riscoIndefinido",
            titulo: "Defina um orçamento",
            descricao: "Informe o limite mensal para acompanhar o risco de estouro.",
            percentual: null,
            icone: "bi-sliders"
        }
    }

    if (!dados.temDados || dados.previsaoFechamento == null) {
        return {
            classe: "riscoIndefinido",
            titulo: "Aguardando dados de custos",
            descricao: "Ainda não há dados suficientes para calcular a previsão de fechamento.",
            percentual: null,
            icone: "bi-hourglass-split"
        }
    }

    const percentual = dados.previsaoFechamento / dados.orcamento * 100
    const restante = dados.orcamento - dados.previsaoFechamento

    if (percentual > 100) {
        return {
            classe: "riscoExcedido",
            titulo: "Orçamento deve estourar",
            descricao: `A projeção indica estouro de ${formatarMoedaBilling(-restante)} em relação ao limite.`,
            percentual: percentual,
            icone: "bi-exclamation-octagon-fill"
        }
    }

    if (percentual >= 90) {
        return {
            classe: "riscoAlto",
            titulo: "Limite próximo",
            descricao: `A previsão é de ${formatarMoedaBilling(dados.previsaoFechamento)} de ${formatarMoedaBilling(dados.orcamento)}.`,
            percentual: percentual,
            icone: "bi-exclamation-triangle-fill"
        }
    }

    if (percentual >= 75) {
        return {
            classe: "riscoAtencao",
            titulo: "Atenção ao orçamento",
            descricao: `A previsão é de ${formatarMoedaBilling(dados.previsaoFechamento)} de ${formatarMoedaBilling(dados.orcamento)}.`,
            percentual: percentual,
            icone: "bi-exclamation-circle-fill"
        }
    }

    return {
        classe: "riscoBaixo",
        titulo: "Tudo certo",
        descricao: `Previsão de ${formatarMoedaBilling(dados.previsaoFechamento)} de ${formatarMoedaBilling(dados.orcamento)}. Restariam ${formatarMoedaBilling(restante)}.`,
        percentual: percentual,
        icone: "bi-check-circle-fill"
    }
}

function preencherIndicadoresBilling(dados) {
    const situacao = obterSituacaoOrcamento(dados)

    const percentual = situacao.percentual == null ? 0 : situacao.percentual
    const percentualBarra = Math.max(0, Math.min(percentual, 100))

    const cartaoPrevisao = document.getElementById("cartaoPrevisao")
    const cartaoAcumulado = document.getElementById("cartaoAcumulado")
    const bannerOrcamento = document.getElementById("bannerOrcamento")
    const barra = document.getElementById("barraOrcamento")

    cartaoPrevisao.className = `cartaoIndicador cartaoPrevisao ${situacao.classe}`
    cartaoAcumulado.className = `cartaoIndicador cartaoAcumulado ${situacao.classe}`
    bannerOrcamento.className = `bannerOrcamento ${situacao.classe}`

    document.getElementById("iconeStatusOrcamento").className =
        `bi ${situacao.icone}`

    document.getElementById("orcamentoStatus").textContent =
        situacao.titulo

    document.getElementById("orcamentoConsumidoDescricao").textContent =
        situacao.descricao

    document.getElementById("custoAcumulado").textContent = dados.temDados
        ? formatarMoedaBilling(dados.custoAcumulado)
        : "--"

    document.getElementById("custoAcumuladoPeriodo").textContent = dados.temDados
        ? `Até ${dados.diaAtual}/${dados.mes} · atraso de aproximadamente 24h`
        : "Sem dados ainda"

    document.getElementById("previsaoFechamento").textContent = dados.temDados
        ? formatarMoedaBilling(dados.previsaoFechamento)
        : "--"

    document.getElementById("previsaoFechamentoData").textContent = dados.temDados
        ? `Média dos últimos ${dados.diasAnalisados} dias · ${dados.diasRestantes} dias restantes`
        : "Aguardando dados de custos"

    document.getElementById("tendenciaDiaria").textContent = dados.temDados
        ? formatarMoedaBilling(dados.tendenciaDiaria)
        : "--"

    document.getElementById("tendenciaDiariaData").textContent = dados.temDados
        ? `Média dos últimos ${dados.diasAnalisados} dias`
        : "Sem dados no período"

    document.getElementById("orcamentoConsumido").textContent =
        situacao.percentual == null ? "--" : `${Math.round(percentual)}%`

    document.getElementById("valorOrcamentoConsumido").textContent = dados.temDados
        ? formatarMoedaBilling(dados.previsaoFechamento)
        : "--"

    document.getElementById("valorOrcamentoTotal").textContent = dados.orcamento > 0
        ? formatarMoedaBilling(dados.orcamento)
        : "--"

    document.getElementById("preenchimentoOrcamento").style.width =
        `${percentualBarra}%`

    barra.setAttribute("aria-valuenow", Math.round(percentualBarra))

    barra.setAttribute("aria-valuetext", situacao.percentual == null
        ? "Projeção indisponível"
        : `${Math.round(percentual)}% do orçamento projetado`)
}

function desenharEvolucaoCustos(dados) {
    new Chart(document.getElementById("graficoEvolucaoCustos"), {
        type: "line",
        data: {
            labels: dados.dias,
            datasets: [
                {
                    label: "Realizado",
                    data: dados.acumuladoReal,
                    borderColor: "#0755ff",
                    backgroundColor: "rgba(7, 85, 255, 0.12)",
                    pointBackgroundColor: "#0755ff",
                    pointRadius: function (contexto) {
                        return contexto.dataIndex == dados.diaAtual - 1 ? 4 : 0
                    },
                    pointHoverRadius: 4,
                    borderWidth: 2,
                    tension: 0.3,
                    fill: true
                },
                {
                    label: "Projeção",
                    data: dados.acumuladoProjetado,
                    borderColor: "#7b5cff",
                    pointBackgroundColor: "#7b5cff",
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    borderWidth: 2,
                    borderDash: [6, 4],
                    tension: 0,
                    fill: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: "index",
                intersect: false
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        title: function (itens) {
                            return `Dia ${itens[0].label}`
                        },
                        label: function (contexto) {
                            return `${contexto.dataset.label}: ${formatarMoedaBilling(contexto.parsed.y)}`
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: corTexto,
                        maxTicksLimit: 10,
                        maxRotation: 0,
                        font: { size: 11 }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: corGrade
                    },
                    ticks: {
                        color: corTexto,
                        maxTicksLimit: 6,
                        font: { size: 11 },
                        callback: function (valor) {
                            return formatarMoedaBilling(valor)
                        }
                    }
                }
            }
        }
    })
}

function desenharComposicaoServico(servicos) {
    const nomes = []
    const valores = []
    const cores = []
    let legenda = ""

    for (let i = 0; i < servicos.length; i++) {
        const servico = servicos[i]

        nomes.push(servico.nome)
        valores.push(servico.atual)
        cores.push(servico.cor)

        legenda += `
            <li class="itemLegenda">
                <span class="pontoLegenda" style="background: ${servico.cor}"></span>
                <span class="nomeLegenda">${escaparHtml(servico.nome)}</span>
                <strong>${Math.round(servico.percentual * 100)}%</strong>
                <span class="valorLegenda">${formatarMoedaBilling(servico.atual)}</span>
            </li>
        `
    }

    if (servicos.length == 0) {
        legenda = `
            <li class="itemLegenda">
                <span class="nomeLegenda">Sem dados no período</span>
            </li>
        `
    }

    new Chart(document.getElementById("graficoComposicaoServico"), {
        type: "pie",
        data: {
            labels: nomes,
            datasets: [{
                data: valores,
                backgroundColor: cores,
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: 4
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function (contexto) {
                            const servico = servicos[contexto.dataIndex]

                            return `${servico.nome}: ${formatarMoedaBilling(contexto.parsed)} (${Math.round(servico.percentual * 100)}%)`
                        }
                    }
                }
            }
        }
    })

    document.getElementById("legendaComposicao").innerHTML = legenda
}

function corDoServico(nome, servicos) {
    for (let i = 0; i < servicos.length; i++) {
        if (servicos[i].nome == nome) {
            return servicos[i].cor
        }
    }

    return coresServicos[4]
}

function descreverTipoDeUso(tipoUso) {
    tipoUso = String(tipoUso || "")

    const detalhe = tipoUso.split(":")[1] || ""

    if (tipoUso.includes("BoxUsage")) {
        return {
            nome: "Servidores virtuais",
            descricao: detalhe
                ? `Horas de funcionamento das máquinas ${detalhe}`
                : "Horas de funcionamento das máquinas"
        }
    }

    if (tipoUso.includes("EBS:")) {
        return {
            nome: "Discos dos servidores",
            descricao: "Espaço de armazenamento ligado às máquinas"
        }
    }

    if (tipoUso.includes("PublicIPv4")) {
        return {
            nome: "Endereços IP públicos",
            descricao: "Cobrança pelos IPs públicos usados pelos servidores"
        }
    }

    if (tipoUso.includes("NatGateway")) {
        return {
            nome: "Saída de rede privada",
            descricao: "Acesso à internet para recursos que ficam em rede privada"
        }
    }

    if (tipoUso.includes("RDS:") && tipoUso.includes("Storage")) {
        return {
            nome: "Armazenamento do banco de dados",
            descricao: "Espaço ocupado pelos dados do banco"
        }
    }

    if (tipoUso.includes("InstanceUsage")) {
        return {
            nome: "Banco de dados",
            descricao: detalhe
                ? `Horas de funcionamento do banco ${detalhe}`
                : "Horas de funcionamento do banco de dados"
        }
    }

    if (tipoUso.includes("TimedStorage")) {
        return {
            nome: "Armazenamento de arquivos",
            descricao: "Espaço ocupado pelos arquivos guardados"
        }
    }

    if (tipoUso.includes("DataTransfer-Out")) {
        return {
            nome: "Envio de dados para a internet",
            descricao: "Dados entregues aos seus usuários e clientes"
        }
    }

    if (tipoUso.includes("DataTransfer")) {
        return {
            nome: "Transferência de dados",
            descricao: "Dados trafegados entre regiões e serviços"
        }
    }

    if (tipoUso.includes("Requests-Tier")) {
        return {
            nome: "Requisições de acesso",
            descricao: "Chamadas de leitura e gravação feitas nos serviços"
        }
    }

    if (tipoUso.includes("Lambda")) {
        return {
            nome: "Funções sob demanda",
            descricao: "Código executado sem servidor dedicado"
        }
    }

    if (tipoUso.includes("CW:") || tipoUso.includes("MetricMonitor")) {
        return {
            nome: "Monitoramento",
            descricao: "Métricas e alertas acompanhados no CloudWatch"
        }
    }

    return { nome: tipoUso, descricao: "Outros usos do serviço" }
}

function preencherGeradoresCusto(itens, servicos) {
    const lista = document.getElementById("listaOtimizacao")
    const selo = document.getElementById("seloGeradoresCusto")

    if (itens.length == 0) {
        selo.textContent = "Sem dados no período"
        lista.innerHTML = ""
        return
    }

    const itensOrdenados = itens.slice()

    itensOrdenados.sort(function (a, b) {
        return numeroSeguro(b.valor) - numeroSeguro(a.valor)
    })

    let total = 0
    let somaTop5 = 0

    for (let i = 0; i < itensOrdenados.length; i++) {
        itensOrdenados[i].valor = numeroSeguro(itensOrdenados[i].valor)
        total += itensOrdenados[i].valor

        if (i < 5) {
            somaTop5 += itensOrdenados[i].valor
        }
    }

    if (total <= 0) {
        selo.textContent = "Sem custos registrados"
        lista.innerHTML = ""
        return
    }

    selo.innerHTML =
        `Os 5 maiores somam <strong>${Math.round(somaTop5 / total * 100)}%</strong> do gasto`

    let linhas = ""

    for (let i = 0; i < itensOrdenados.length && i < limiteGeradoresCusto; i++) {
        const item = itensOrdenados[i]
        const percentual = Math.round(item.valor / total * 100)
        const cor = corDoServico(item.servico, servicos)
        const descricao = descreverTipoDeUso(item.tipoUso)

        linhas += `
            <tr>
                <td>
                    <div class="itemGerador" title="Tipo de uso na AWS: ${escaparHtml(item.tipoUso)}">
                        <span class="posicaoGerador">${i + 1}</span>
                        <div class="recursoTabelaOtimizacao">
                            <strong>${escaparHtml(descricao.nome)}</strong>
                            <small>${escaparHtml(descricao.descricao)}</small>
                        </div>
                    </div>
                </td>
                <td>
                    <span class="seloServicoTabela">
                        <i style="background: ${cor}"></i>
                        ${escaparHtml(item.servico)}
                    </span>
                </td>
                <td>
                    <div class="utilizacaoTabelaOtimizacao">
                        <strong>${percentual}%</strong>
                        <div class="barraTabelaOtimizacao">
                            <span style="width: ${percentual}%; background: ${cor}"></span>
                        </div>
                    </div>
                </td>
                <td class="alinharDireita">
                    <span class="custoTabelaGeradores">
                        ${formatarMoedaBilling(item.valor)}
                    </span>
                </td>
            </tr>
        `
    }

    lista.innerHTML = `
        <table class="tabelaOtimizacao tabelaGeradores">
            <thead>
                <tr>
                    <th>O que está sendo cobrado</th>
                    <th>Serviço</th>
                    <th>Quanto pesa</th>
                    <th class="alinharDireita">Valor no mês</th>
                </tr>
            </thead>
            <tbody>${linhas}</tbody>
        </table>
    `
}

function desenharComparativoCustos(servicos) {
    const nomes = []
    const atual = []
    const anterior = []

    for (let i = 0; i < servicos.length; i++) {
        nomes.push(servicos[i].nome)
        atual.push(servicos[i].atual)
        anterior.push(servicos[i].anterior)
    }

    new Chart(document.getElementById("graficoComparativoCustos"), {
        type: "bar",
        data: {
            labels: nomes,
            datasets: [
                {
                    label: "Mês passado",
                    data: anterior,
                    backgroundColor: "#c7bef5",
                    borderRadius: 5,
                    maxBarThickness: 26
                },
                {
                    label: "Este mês",
                    data: atual,
                    backgroundColor: "#0755ff",
                    borderRadius: 5,
                    maxBarThickness: 26
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function (contexto) {
                            return `${contexto.dataset.label}: ${formatarMoedaBilling(contexto.parsed.y)}`
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: corTexto,
                        maxRotation: 0,
                        font: { size: 11 }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: corGrade
                    },
                    ticks: {
                        color: corTexto,
                        maxTicksLimit: 5,
                        font: { size: 11 },
                        callback: function (valor) {
                            return formatarMoedaBilling(valor)
                        }
                    }
                }
            }
        }
    })
}

function configurarModalOrcamento(idFuncionario, dados) {
    const modal = document.getElementById("modalOrcamento")
    const botaoAbrir = document.getElementById("abrirModalOrcamento")
    const botaoFechar = document.getElementById("fecharModalOrcamento")
    const botaoCancelar = document.getElementById("cancelarModalOrcamento")
    const botaoSalvar = document.getElementById("salvarOrcamento")
    const input = document.getElementById("inputOrcamento")
    const mensagem = document.getElementById("statusModalOrcamento")

    const cargo = sessionStorage.getItem("cargoUsuario")

    if (cargo != "ADMIN" && cargo != "GESTOR") {
        botaoAbrir.style.display = "none"
    }

    function fecharModal() {
        modal.style.display = "none"
        modal.setAttribute("aria-hidden", "true")
    }

    botaoAbrir.addEventListener("click", function () {
        input.value = Number(dados.orcamento).toFixed(2)
        mensagem.textContent = ""

        modal.style.display = "flex"
        modal.setAttribute("aria-hidden", "false")

        input.focus()
    })

    botaoFechar.addEventListener("click", fecharModal)
    botaoCancelar.addEventListener("click", fecharModal)

    modal.addEventListener("click", function (evento) {
        if (evento.target == modal) {
            fecharModal()
        }
    })

    window.addEventListener("keydown", function (evento) {
        if (evento.key == "Escape" && modal.style.display == "flex") {
            fecharModal()
        }
    })

    botaoSalvar.addEventListener("click", async function () {
        const novoOrcamento = Number(input.value)

        if (!Number.isFinite(novoOrcamento) || novoOrcamento <= 0) {
            mensagem.textContent = "Informe um valor maior que zero."
            return
        }

        botaoSalvar.disabled = true
        mensagem.textContent = "Salvando orçamento..."

        try {
            const resposta = await fetch(
                `/empresas/orcamento/funcionario/${idFuncionario}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        valorOrcamentoServer: novoOrcamento
                    })
                }
            )

            const resultado = await resposta.json()

            if (!resposta.ok) {
                throw new Error(
                    resultado.mensagem || "Não foi possível atualizar o orçamento."
                )
            }

            dados.orcamento = novoOrcamento

            preencherIndicadoresBilling(dados)
            fecharModal()
        } catch (erro) {
            mensagem.textContent = erro.message
        } finally {
            botaoSalvar.disabled = false
        }
    })
}

async function carregarOrcamento(idFuncionario) {
    const resposta = await fetch(`/empresas/orcamento/funcionario/${idFuncionario}`)
    const resultado = await resposta.json()

    if (!resposta.ok) {
        throw new Error(
            resultado.mensagem || "Não foi possível carregar o orçamento."
        )
    }

    const orcamento = Number(resultado.valorOrcamento)

    if (!Number.isFinite(orcamento) || orcamento < 0) {
        throw new Error("O orçamento recebido do servidor é inválido.")
    }

    return orcamento
}

async function carregarCustosAws() {
    const resposta = await fetch("/custos/aws")
    const resultado = await resposta.json()

    if (!resposta.ok) {
        throw new Error(
            resultado.mensagem || "Não foi possível carregar os custos da AWS."
        )
    }

    if (!resultado || !Array.isArray(resultado.dias)) {
        throw new Error("A resposta da AWS não contém a série diária de custos esperada.")
    }

    const servicos = Array.isArray(resultado.servicos) ? resultado.servicos : []
    const tiposUso = Array.isArray(resultado.tiposUso) ? resultado.tiposUso : []

    return {
        diaAtual: numeroSeguro(resultado.diaAtual),
        totalDias: numeroSeguro(resultado.totalDias),
        dias: resultado.dias.map(function (valor) {
            return numeroSeguro(valor)
        }),
        servicos: servicos,
        tiposUso: tiposUso
    }
}

async function carregarBillingInfraestrutura() {
    if (!verificarSessao() || !podeAcessarPagina("billingInfraestrutura.html")) {
        return
    }

    Chart.defaults.font.family = "Inter, sans-serif"

    const idFuncionario = sessionStorage.getItem("idUsuario")

    let orcamento = 0
    let orcamentoDisponivel = true
    let custos = criarCustosVazios()
    let mensagemCustos = ""

    try {
        orcamento = await carregarOrcamento(idFuncionario)
    } catch (erro) {
        console.log(erro)
        orcamentoDisponivel = false
    }

    try {
        custos = await carregarCustosAws()
    } catch (erro) {
        console.log(erro)
        mensagemCustos = erro.message
    }

    prepararServicos(custos.servicos)

    const dados = criarDadosBilling(orcamento, custos)

    preencherIndicadoresBilling(dados)
    desenharEvolucaoCustos(dados)
    desenharComposicaoServico(custos.servicos)
    preencherGeradoresCusto(custos.tiposUso, custos.servicos)
    desenharComparativoCustos(custos.servicos)

    if (orcamentoDisponivel) {
        configurarModalOrcamento(idFuncionario, dados)
    } else {
        document.getElementById("bannerOrcamento").className = "bannerOrcamento riscoIndefinido"

        document.getElementById("orcamentoStatus").textContent =
            "Orçamento indisponível"

        document.getElementById("orcamentoConsumidoDescricao").textContent =
            "Não foi possível carregar o orçamento."

        document.getElementById("orcamentoConsumido").textContent = "--"
        document.getElementById("valorOrcamentoConsumido").textContent = "--"
        document.getElementById("valorOrcamentoTotal").textContent = "Indisponível"

        document.getElementById("preenchimentoOrcamento").style.width = "0%"
        document.getElementById("abrirModalOrcamento").disabled = true
    }

    if (mensagemCustos != "") {
        document.getElementById("custoAcumulado").textContent = "--"
        document.getElementById("custoAcumuladoPeriodo").textContent = "Dados indisponíveis"

        document.getElementById("previsaoFechamento").textContent = "--"
        document.getElementById("previsaoFechamentoData").textContent = "Sem projeção"

        document.getElementById("tendenciaDiaria").textContent = "--"
        document.getElementById("tendenciaDiariaData").textContent = "Sem dados no período"

        document.getElementById("seloGeradoresCusto").textContent = "Indisponível"

        document.getElementById("listaOtimizacao").innerHTML =
            `<p class="statusModalOrcamento">${escaparHtml(mensagemCustos)}</p>`

        if (orcamentoDisponivel) {
            document.getElementById("bannerOrcamento").className =
                "bannerOrcamento riscoIndefinido"

            document.getElementById("orcamentoStatus").textContent =
                "Dados de custos indisponíveis"

            document.getElementById("orcamentoConsumidoDescricao").textContent =
                "Não foi possível calcular a previsão de fechamento."

            document.getElementById("orcamentoConsumido").textContent = "--"
            document.getElementById("valorOrcamentoConsumido").textContent = "--"

            document.getElementById("valorOrcamentoTotal").textContent =
                formatarMoedaBilling(dados.orcamento)

            document.getElementById("preenchimentoOrcamento").style.width = "0%"
        }
    }
}

carregarBillingInfraestrutura()