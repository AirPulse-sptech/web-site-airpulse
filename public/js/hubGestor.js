var nomesStatus = statusFrota.nomes
var classesCriticidade = { CRITICO: "critico", ATENCAO: "atencao", NORMAL: "normal" }
var statusAeronave = {
    ATIVA: { nome: "Ativa", classe: "normal" },
    MANUTENCAO: { nome: "Em manutenção", classe: "atencao" },
    INATIVA: { nome: "Inativa", classe: "inativo" }
}

function escaparHtml(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, function (caractere) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[caractere]
    })
}

function mostrarListaVazia(idLista, mensagem) {
    document.getElementById(idLista).innerHTML = `<li class="hbItemVazio">${escaparHtml(mensagem)}</li>`
}

function preencherVisaoGeral(dados) {
    var { total, fatias } = statusFrota.resumir(dados.aeronaves)
    var pizza = document.getElementById("hbPizza")
    statusFrota.desenhar(pizza, fatias)
    pizza.setAttribute("aria-label", fatias.map(function (fatia) {
        return `${fatia.nome}: ${fatia.quantidade}`
    }).join(", "))
    document.getElementById("hbTotalAeronaves").textContent = total

    document.getElementById("hbLegendaStatus").innerHTML = fatias.map(function (fatia) {
        return `<li>
            <span class="hbBolinha" style="background:${fatia.cor}"></span>
            <span>${fatia.nome}</span>
            <strong>${fatia.quantidade}</strong>
            <span>${fatia.percentual}%</span>
        </li>`
    }).join("")

    var hora = statusFrota.formatarDataHora(dados.ultimaColeta)
    document.getElementById("hbHoraStatus").textContent = hora
    var coleta = document.getElementById("hbHoraColeta")
    coleta.textContent = hora
    if (dados.ultimaColeta) coleta.dateTime = dados.ultimaColeta
}

function preencherFrota(aeronaves) {
    var computadores = aeronaves.flatMap(function (aeronave) { return aeronave.computadores || [] })
    var ativos = computadores.filter(function (computador) { return computador.statusComputador == "ATIVO" }).length
    document.getElementById("hbFmcsAtivos").textContent = ativos
    document.getElementById("hbFmcsInativos").textContent = computadores.length - ativos

    var ultimas = aeronaves.slice().sort(function (a, b) { return b.idAeronave - a.idAeronave }).slice(0, 3)
    if (ultimas.length == 0) return mostrarListaVazia("hbListaAeronaves", "Nenhuma aeronave cadastrada.")

    document.getElementById("hbListaAeronaves").innerHTML = ultimas.map(function (aeronave) {
        var quantidade = (aeronave.computadores || []).length
        var status = statusAeronave[aeronave.statusAeronave] || statusAeronave.INATIVA
        return `<li>
            <span class="hbTexto"><strong>${escaparHtml(aeronave.nome)}</strong> · ${escaparHtml(aeronave.modelo)}</span>
            <span class="hbDetalhe">${quantidade} ${quantidade == 1 ? "FMC" : "FMCs"}</span>
            <span class="hbEtiqueta ${status.classe}">${status.nome}</span>
        </li>`
    }).join("")
}

function preencherRelatorios(relatorios) {
    var criticos = relatorios.filter(function (relatorio) { return relatorio.criticidade == "CRITICO" }).length
    document.getElementById("hbRelatoriosCriticos").textContent = criticos
    document.getElementById("hbRotuloCriticos").textContent = criticos == 1 ? "relatório crítico" : "relatórios críticos"
    document.getElementById("hbRelatoriosAtencao").textContent =
        relatorios.filter(function (relatorio) { return relatorio.criticidade == "ATENCAO" }).length

    var ultimos = relatorios.slice().sort(function (a, b) {
        return Number(b.dataCriacaoTimestamp) - Number(a.dataCriacaoTimestamp) || b.idRelatorio - a.idRelatorio
    }).slice(0, 3)
    if (ultimos.length == 0) return mostrarListaVazia("hbListaRelatorios", "Nenhum relatório publicado.")

    document.getElementById("hbListaRelatorios").innerHTML = ultimos.map(function (relatorio) {
        var classe = classesCriticidade[relatorio.criticidade]
        return `<li>
            <span class="hbTexto">${escaparHtml(relatorio.titulo || "Sem título")} · ${escaparHtml(relatorio.aeronave)}</span>
            <span class="hbDetalhe">${escaparHtml(String(relatorio.dataCriacao || "").slice(0, 5))}</span>
            ${classe ? `<span class="hbEtiqueta ${classe}">${nomesStatus[classe]}</span>` : ""}
        </li>`
    }).join("")
}

function buscarJson(url, mensagemErro) {
    return fetch(url, { cache: "no-store" }).then(function (resposta) {
        if (!resposta.ok) throw new Error(mensagemErro)
        return resposta.json()
    })
}

function carregarHubGestor() {
    if (!verificarSessao() || !podeAcessarPagina("hubGestor.html")) return

    var idFuncionario = sessionStorage.getItem("idUsuario")
    document.getElementById("hbNomeGestor").textContent = sessionStorage.getItem("nomeUsuario").trim().split(/\s+/)[0]

    buscarJson(statusFrota.url(idFuncionario), "Erro ao buscar o estado da frota.")
        .then(preencherVisaoGeral)
        .catch(function (erro) {
            console.log(erro)
            mostrarListaVazia("hbLegendaStatus", "Não foi possível carregar o estado da frota.")
        })

    buscarJson(`/gerenciarAeronave/listar/${idFuncionario}`, "Erro ao buscar as aeronaves.")
        .then(preencherFrota)
        .catch(function (erro) {
            console.log(erro)
            mostrarListaVazia("hbListaAeronaves", "Não foi possível carregar as aeronaves.")
        })

    buscarJson(`/relatorio/gestor/${idFuncionario}`, "Erro ao buscar os relatórios.")
        .then(preencherRelatorios)
        .catch(function (erro) {
            console.log(erro)
            mostrarListaVazia("hbListaRelatorios", "Não foi possível carregar os relatórios.")
        })
}

carregarHubGestor()
