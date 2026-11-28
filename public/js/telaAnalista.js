const tela = { componente: "cpu", periodo: 24, dados: null }
const metricas = { cpu: "cpu", ram: "ram", flash: "flash" }

function escaparHtml(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caractere => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[caractere])
}

function numero(valor, casas = 1) {
    return valor == null || !Number.isFinite(Number(valor)) ? "—" : Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })
}

function dataLocal(valor) {
    if (!valor) return "—"
    const data = new Date(valor)
    return Number.isFinite(data.getTime()) ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(data) : "—"
}

function horaLocal(valor) {
    if (!valor) return "—"
    const data = new Date(valor)
    return Number.isFinite(data.getTime()) ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(data) : "—"
}

function statusClasse(valor) {
    return ({ NORMAL: "normal", ATENCAO: "moderado", CRITICO: "critico", SEM_DADOS: "semDados" })[valor] || "semDados"
}

function nomeStatus(valor) {
    return ({ NORMAL: "Normal", ATENCAO: "Atenção", CRITICO: "Crítico", SEM_DADOS: "Sem dados" })[valor] || "Sem dados"
}

function montarIndicadores() {
    const { monitoramento: m, componentes: cadastro } = tela.dados
    const icones = { cpu: "bi-cpu", ram: "bi-memory", flash: "bi-hdd" }
    const cards = Object.entries(metricas).map(([chave, campo]) => {
        const componente = cadastro[chave] || {}
        const nivel = m ? m[`${campo}_nivel`] : "SEM_DADOS"
        const valor = m ? m[`${campo}_pct`] : null
        const delta = m ? m[`${campo}_delta_pp`] : null
        const limiteAtencao = m?.[`${campo}_limite_atencao`] ?? componente.limiteAtencao
        const limiteCritico = m?.[`${campo}_limite_critico`] ?? componente.limiteCritico
        const data = m?.[`${campo}_ts`]
        const previsaoDias = chave === "flash" ? m?.flash_dias_ate_atencao : null
        const previsao = previsaoDias == null ? "" : `<div class="indicadorPrevisao">Previsão: cerca de ${numero(previsaoDias, 0)} dias até ${numero(limiteAtencao, 0)}%</div>`
        const comparacao = delta == null ? "Variação indisponível" : `${delta > 0 ? "+" : "−"}${numero(Math.abs(delta))} p.p. ${chave === "flash" ? "ao dia anterior" : "na última hora"}`
        return `<div class="cartao">
            <div class="indicadorTopo"><span>Uso da ${chave === "flash" ? "Armazenamento" : chave.toUpperCase()}</span><span class="indicadorIcone ${statusClasse(nivel)}" aria-hidden="true"><i class="bi ${icones[chave]}"></i></span></div>
            <div class="indicadorValor ${statusClasse(nivel)}">${numero(valor)}${valor == null ? "" : "%"}</div>
            <div class="indicadorTexto"><span class="statusIndicador ${statusClasse(nivel)}">${nomeStatus(nivel)}</span> · Leitura às ${horaLocal(data)}</div>
            <div class="indicadorTexto limitesIndicador">Atenção: ${numero(limiteAtencao, 0)}% · Crítico: ${numero(limiteCritico, 0)}%</div>
            ${previsao}<div class="indicadorRodape"><div class="indicadorComparacao"><i class="bi bi-activity" aria-hidden="true"></i><strong>${comparacao}</strong></div></div>
        </div>`
    }).join("")

    const score = m?.health_score
    const estado = m?.estado_saude || "SEM_DADOS"
    const deltaSaude = m?.health_delta_pontos
    const cardSaude = `<div class="cartao cartaoSaude">
        <div class="indicadorTopo"><span>Saúde da Placa</span><span class="indicadorIcone ${statusClasse(estado)}" aria-hidden="true"><i class="bi bi-heart-pulse"></i></span></div>
        <div class="indicadorValor ${statusClasse(estado)}">${numero(score, 0)}${score == null ? "" : "<small>/100</small>"}</div>
        <div class="indicadorTexto"><span class="statusIndicador ${statusClasse(estado)}">${nomeStatus(estado)}</span> · Leitura às ${horaLocal(m?.ultima_amostra_utc)}</div>
        <div class="indicadorTexto limitesIndicador">Atenção: abaixo de ${numero(m?.health_limite_atencao, 0)} · Crítico: abaixo de ${numero(m?.health_limite_critico, 0)}</div>
        <div class="indicadorRodape"><div class="indicadorComparacao"><i class="bi bi-arrow-${deltaSaude != null && deltaSaude < 0 ? "down" : "up"}" aria-hidden="true"></i><strong>${deltaSaude == null ? "Variação indisponível" : `${deltaSaude > 0 ? "+" : "−"}${numero(Math.abs(deltaSaude), 0)} pts na última hora`}</strong></div>
        ${score == null ? "" : `<div class="barra"><div class="${statusClasse(estado)}Fundo" style="width:${Math.max(0, Math.min(100, score))}%"></div></div>`}</div>
    </div>`
    document.getElementById("indicadoresPlaca").innerHTML = cards + cardSaude
}

function diagnosticoSemDados() {
    const dados = tela.dados
    const d = dados.diagnosticoGold || {}
    const partes = []
    if (d.objetosNaPasta === 0) {
        partes.push(`Não há objetos Gold na pasta hostname=${dados.placa.hostname}. Confira se o hostname cadastrado no FMC corresponde ao hostname da pasta S3; os dados Gold são associados por hostname e número de série.`)
    } else if (d.arquivosMonitoramento === 0) {
        partes.push("A pasta Gold foi encontrada, mas não tem JSON de monitoramento da placa.")
    } else if (!dados.monitoramento && d.correspondenciasHostMonitoramento === 0) {
        partes.push("O hostname do cadastro não aparece nas linhas do JSON de monitoramento.")
    } else if (!dados.monitoramento && d.tipoCorrespondencia === "EXATA") {
        partes.push(`A série do cadastro (${dados.placa.serie}) não corresponde a uma placa única no monitoramento Gold.`)
    }
    if (d.arquivosSerieNoTotal > 0 && d.arquivosSerieRecentes === 0) {
        partes.push("Há arquivos de série, mas nenhum foi atualizado nas últimas 26 horas.")
    } else if (d.arquivosSerieNoTotal === 0) {
        partes.push("Não há arquivos Gold de série por minuto nessa pasta.")
    }
    if (d.tipoCorrespondencia && d.tipoCorrespondencia !== "EXATA") {
        partes.push(`A série foi associada por identidade única do hostname (${d.serieGold}).`)
    }
    return partes.join(" ")
}

function montarDetalhes() {
    const sessoes = tela.dados.monitoramento?.sessoes || []
    const sessao = [...sessoes].sort((a, b) => Date.parse(b.fim) - Date.parse(a.fim))[0]
    const el = document.getElementById("detalhesPlaca")
    if (!sessao) {
        el.innerHTML = '<div class="cartao detalhe"><summary>Dados da sessão</summary><p class="subtitulo">Nenhuma sessão disponível na coleta.</p></div>'
        return
    }
    const labels = { cpu: "CPU", ram: "RAM", flash: "Armazenamento" }
    el.setAttribute("aria-label", "Indicadores da sessão selecionada")
    el.innerHTML = Object.entries(labels).map(([chave, nome]) => {
        const pico = sessao[`${chave}_pico`]
        return `<details class="cartao detalhe" open><summary><span>Detalhes de ${nome}</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary>
            <div class="detalheLista">
                <div class="detalhePico"><span>Pico da sessão<small>Horário: ${horaLocal(sessao[`${chave}_ts_pico`])}</small></span><b>${numero(pico, 2)}${pico == null ? "" : "%"}</b></div>
                <div><span>Percentil 95</span><b>${numero(sessao[`${chave}_p95`], 2)}${sessao[`${chave}_p95`] == null ? "" : "%"}</b></div>
                <div><span>Tempo acima do limite crítico</span><b>${numero(sessao[`${chave}_minutos_acima_critico`])} min</b></div>
                <div><span>Variação do pico para sessão anterior</span><b>${sessao[`${chave}_delta_pico_pp`] == null ? "—" : `${numero(sessao[`${chave}_delta_pico_pp`])} p.p.`}</b></div>
            </div>
        </details>`
    }).join("")
}

function montarAlertas() {
    const inicio = Date.now() - tela.periodo * 60 * 60 * 1000
    const prioridade = { CRITICO: 0, ATENCAO: 1 }
    const alertas = tela.dados.alertas.filter(a => Date.parse(a.ts_abertura) >= inicio)
        .sort((a, b) => prioridade[b.maior_nivel] - prioridade[a.maior_nivel] || Date.parse(b.ts_abertura) - Date.parse(a.ts_abertura))
    document.getElementById("tituloAlertasPeriodo").textContent = `Alertas · últimas ${tela.periodo} ${tela.periodo === 1 ? "hora" : "horas"}`
    document.getElementById("alertasPlaca").innerHTML = alertas.length ? alertas.map(alerta => {
        const critico = alerta.maior_nivel === "CRITICO"
        const classe = critico ? "critico" : "moderado"
        const nome = ({ cpu_pct: "CPU", ram_pct: "RAM", flash_pct: "Armazenamento" })[alerta.metrica] || alerta.metrica
        return `<a class="alerta ${classe}" href="alertas.html"><div>${nome}: limite ${critico ? "crítico" : "de atenção"} atingido
            <small>Às ${dataLocal(alerta.ts_abertura)} · ${numero(alerta.valor_abertura_pct ?? alerta.valor)}% · ${alerta.em_aberto_apos_evento ? "Ativo na última coleta" : "Ocorrência encerrada"}</small>
            </div><span><i class="bi bi-chevron-right" aria-hidden="true"></i></span></a>`
    }).join("") : '<p class="subtitulo">Nenhum alerta no período selecionado.</p>'
}

function montarPontos(chave) {
    const campo = metricas[chave]
    const limite = Date.now() - tela.periodo * 60 * 60 * 1000
    const registros = tela.dados.serie.filter(p => Date.parse(p.ts) >= limite)
    const blocoMs = ({ 1: 60_000, 6: 5 * 60_000, 24: 15 * 60_000 })[tela.periodo]
    const blocos = new Map()
    registros.forEach(p => {
        const ts = Date.parse(p.ts)
        const chaveBloco = Math.floor(ts / blocoMs)
        const valor = p[`${campo}_pico`]
        if (valor == null || !Number.isFinite(Number(valor))) return
        const anterior = blocos.get(chaveBloco)
        if (!anterior || Number(valor) > anterior.valor) blocos.set(chaveBloco, { valor: Number(valor), ts, nivel: p[`${campo}_nivel`] })
    })
    return Array.from(blocos.values()).sort((a, b) => a.ts - b.ts)
}
function montarPrevisoes(chave) {
    const campo = metricas[chave]
    const janela = tela.periodo * 60
    const todas = (tela.dados.previsoes || []).filter(p => Number(p.janela_visualizacao_min) === janela)
    if (!todas.length) return []
    const limiteMinutos = tela.periodo === 1 ? 5 : 180
    const ultimaLeitura = Math.max(...tela.dados.serie.map(p => Date.parse(p.ts)).filter(Number.isFinite))
    return todas.filter(p => {
        const ts = Date.parse(p.ts_previsto)
        const valor = Number(p[`${campo}_pct_previsto`])
        const base = Date.parse(p.ts_base || p.hora_base || p.ts_base_utc || p.hora_base_utc)
        const baseEfetiva = Number.isFinite(base) ? base : ultimaLeitura
        const horizonte = Number(p.horizonte_min ?? p.horizonte_minutos ?? p.horizonte)
        const horizonteEfetivo = Number.isFinite(horizonte) ? horizonte : (ts - baseEfetiva) / 60_000
        return Number.isFinite(baseEfetiva) && horizonteEfetivo > 0 && horizonteEfetivo <= limiteMinutos
            && p[`${campo}_pct_previsto`] != null && Number.isFinite(valor)
            && Number.isFinite(ts)
    }).map(p => ({ ts: Date.parse(p.ts_previsto), valor: Number(p[`${campo}_pct_previsto`]) }))
        .sort((a, b) => a.ts - b.ts)
}

function desenharGrafico(chave) {
    const svg = document.getElementById("graficoComponente")
<<<<<<< Updated upstream
    const pontos = montarPontos(chave)
=======
    const leiturasValidas = tela.dados.serie.map(p => Date.parse(p.ts)).filter(Number.isFinite)
    const ultimaLeitura = leiturasValidas.length ? Math.max(...leiturasValidas) : Date.now()
    const fim = tela.periodo === 1 ? ultimaLeitura : Date.now()
    const duracao = tela.periodo * 60 * 60 * 1000
    const inicio = fim - duracao
    const pontos = montarPontos(chave, inicio, fim)
    const previsoes = montarPrevisoes(chave)
    const fimGrafico = Math.max(fim, previsoes.at(-1)?.ts || fim)
>>>>>>> Stashed changes
    const componente = tela.dados.componentes[chave] || {}
    const monitoramento = tela.dados.monitoramento
    const campo = metricas[chave]
    const atencao = monitoramento?.[`${campo}_limite_atencao`] ?? componente.limiteAtencao
    const critico = monitoramento?.[`${campo}_limite_critico`] ?? componente.limiteCritico
<<<<<<< Updated upstream
    const inicio = Date.now() - tela.periodo * 60 * 60 * 1000
    const maxX = 602
    const x = indice => pontos.length < 2 ? 46 : 46 + indice * (maxX - 46) / (pontos.length - 1)
    const y = valor => 230 - valor * 2.2
    const valores = pontos.map((p, i) => `${x(i)},${y(p.valor)}`).join(" ")
    const pico = pontos.length ? Math.max(...pontos.map(p => p.valor)) : null
    const indicePico = pontos.findIndex(p => p.valor === pico)
    const titulo = chave === "flash" ? "Armazenamento" : chave.toUpperCase()
    document.getElementById("descricaoPeriodoGrafico").textContent = `${tela.periodo}h · picos por intervalo · ${pontos.length} pontos com leitura`
    if (!pontos.length) {
        svg.innerHTML = `<title id="tituloGrafico">Uso de ${titulo}</title><desc id="descricaoGrafico">Sem leituras no período selecionado.</desc>
            ${[100, 75, 50, 25, 0].map(v => `<line x1="46" y1="${y(v)}" x2="602" y2="${y(v)}" stroke="#e5e7eb"/><text x="36" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")}
            <text x="324" y="125" text-anchor="middle">Sem leituras para este período</text>`
        return
    }
    const linhas = [100, 75, 50, 25, 0].map(v => `<line x1="46" y1="${y(v)}" x2="602" y2="${y(v)}" stroke="#e5e7eb"/><text x="36" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")
    const linhaLimite = (valor, nome, cor) => valor == null ? "" : `<line x1="46" y1="${y(valor)}" x2="602" y2="${y(valor)}" stroke="${cor}" stroke-width="1" stroke-dasharray="4 3"/><text x="52" y="${y(valor) - 6}" fill="${cor}">${nome} (${numero(valor, 0)}%)</text>`
    const rotulos = pontos.map((p, i) => i % Math.max(1, Math.ceil(pontos.length / 8)) === 0 || i === pontos.length - 1
        ? `<text x="${x(i)}" y="246" text-anchor="end" transform="rotate(-55 ${x(i)} 246)">${horaLocal(new Date(p.ts).toISOString())}</text>` : "").join("")
    svg.innerHTML = `<title id="tituloGrafico">Picos de uso de ${titulo} · ${tela.periodo} horas</title>
        <desc id="descricaoGrafico">${pontos.length} picos observados. Maior pico ${numero(pico, 2)}% às ${dataLocal(new Date(pontos[indicePico].ts).toISOString())}.</desc>
        ${linhas}<polyline fill="none" stroke="#4F46E5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${valores}"/>
        ${pontos.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.valor)}" r="1.8" fill="#4F46E5"><title>${numero(p.valor, 2)}% · ${dataLocal(new Date(p.ts).toISOString())} · ${p.nivel || "Nível indisponível"}</title></circle>`).join("")}
        ${linhaLimite(atencao, "Atenção", "#f97316")}${linhaLimite(critico, "Crítico", "#e11d48")}
        <circle cx="${x(indicePico)}" cy="${y(pico)}" r="3" fill="#4F46E5"/><text x="${x(indicePico)}" y="${y(pico) + (pico >= 85 ? 20 : -12)}" text-anchor="middle" fill="#1a1f5c" font-weight="700">${numero(pico, 2)}%</text>${rotulos}`
=======
    const x = ts => 46 + (ts - inicio) * (602 - 46) / (fimGrafico - inicio)
    const y = valor => 230 - valor * 2.2
    const caminho = pontos.map((p, i) => {
        const comando = i > 0 && p.ts - pontos[i - 1].ts <= 60_000 ? "L" : "M"
        return `${comando}${x(p.ts)},${y(p.media)}`
    }).join(" ")
    const ancoraPrevisao = previsoes.length ? pontos.filter(p => p.ts <= previsoes[0].ts).at(-1) : null
    const pontosPrevisao = ancoraPrevisao
        ? [{ ts: ancoraPrevisao.ts, valor: Number(ancoraPrevisao.media) }, ...previsoes]
        : previsoes
    const caminhoPrevisao = pontosPrevisao.map((p, i) => {
        const comando = i > 0 && p.ts - pontosPrevisao[i - 1].ts <= 5 * 60_000 ? "L" : "M"
        return `${comando}${x(p.ts)},${y(p.valor)}`
    }).join(" ")
    const ultimoPontoReal = pontos.at(-1)
    const rotuloHorizonte = tela.periodo === 1 ? "Previsão: próximos 5 minutos" : "Previsão: próximas 3 horas"
    const mediaHistorica = pontos.reduce((total, p) => total + Number(p.media), 0) / Math.max(1, pontos.length)
    const centroIndice = (pontos.length - 1) / 2
    const covariancia = pontos.reduce((total, p, i) => total + (i - centroIndice) * (Number(p.media) - mediaHistorica), 0)
    const varianciaIndice = pontos.reduce((total, _, i) => total + (i - centroIndice) ** 2, 0)
    const inclinacaoHistorica = varianciaIndice ? covariancia / varianciaIndice : 0
    const interceptoHistorico = mediaHistorica - inclinacaoHistorica * centroIndice
    const erroHistorico = Math.sqrt(pontos.reduce((total, p, i) => total + (Number(p.media) - (interceptoHistorico + inclinacaoHistorica * i)) ** 2, 0) / Math.max(1, pontos.length - 2))
    const baseFaixa = ancoraPrevisao?.ts ?? previsoes[0]?.ts
    const pontosFaixa = ancoraPrevisao
        ? [{ ts: ancoraPrevisao.ts, valor: Number(ancoraPrevisao.media), ancora: true }, ...previsoes]
        : previsoes
    const limitesFaixa = pontosFaixa.map(p => {
        const horizonteMin = Math.max(0, (p.ts - baseFaixa) / 60_000)
        const margem = p.ancora ? 0 : Math.min(8, Math.max(1, erroHistorico * 0.16) * Math.sqrt(1 + horizonteMin / 90))
        return { ts: p.ts, superior: Math.min(100, p.valor + margem), inferior: Math.max(0, p.valor - margem) }
    })
    const caminhoFaixa = limitesFaixa.length > 1
        ? `${limitesFaixa.map((p, i) => `${i ? "L" : "M"}${x(p.ts)},${y(p.superior)}`).join(" ")} ${limitesFaixa.slice().reverse().map(p => `L${x(p.ts)},${y(p.inferior)}`).join(" ")} Z`
        : ""
    const alertas = (tela.dados.alertasConfirmados || []).filter(a => a.metrica === `${campo}_pct`)
        .map(a => ({ ...a, ts: Date.parse(a.ts_evento) }))
        .filter(a => a.ts >= inicio && a.ts <= fim && a.valor != null && Number.isFinite(Number(a.valor)))
    const titulo = chave === "flash" ? "Armazenamento" : chave.toUpperCase()
    document.getElementById("descricaoPeriodoGrafico").textContent = `${tela.periodo}h · média por minuto · ${pontos.length} ${pontos.length === 1 ? "minuto com leitura" : "minutos com leitura"}`
    document.getElementById("descricaoPeriodoGrafico").textContent += ` · ${previsoes.length} pontos previstos para ${tela.periodo === 1 ? "5 min" : "3 h"}`
    const linhas = [100, 75, 50, 25, 0].map(v => `<line x1="46" y1="${y(v)}" x2="602" y2="${y(v)}" stroke="#e5e7eb"/><text x="36" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")
    const linhaLimite = (valor, nome, cor) => valor == null ? "" : `<line x1="46" y1="${y(valor)}" x2="602" y2="${y(valor)}" stroke="${cor}" stroke-width="1" stroke-dasharray="4 3"/><text x="52" y="${y(valor) - 6}" fill="${cor}">${nome} (${numero(valor, 0)}%)</text>`
    const fimRotulos = tela.periodo === 1 ? fim : fimGrafico
    const rotulos = Array.from({ length: 7 }, (_, indice) => {
        const ts = inicio + indice * (fimRotulos - inicio) / 6
        return `<text x="${x(ts)}" y="246" text-anchor="middle">${horaLocal(ts)}</text>`
    }).join("")
    const marcadores = alertas.filter(a => a.nivel !== "CRITICO").map(a => {
        const evento = a.tipo_evento === "ESCALONAMENTO" ? "Escalonamento confirmado" : "Abertura confirmada"
        const cor = a.nivel === "CRITICO" ? "#e11d48" : "#f97316"
        const cx = x(a.ts)
        const cy = y(a.valor)
        return `<path d="M${cx},${cy - 5} l5,5 -5,5 -5,-5 Z" fill="${cor}" stroke="white" stroke-width="1"><title>${evento} · ${nomeStatus(a.nivel)} · ${numero(a.valor, 2)}% · ${dataLocal(a.ts, "medium")}</title></path>`
    }).join("")
    svg.innerHTML = `<title id="tituloGrafico">Média de uso de ${titulo} por minuto · ${tela.periodo} horas</title>
        <desc id="descricaoGrafico">${pontos.length} médias por minuto e ${alertas.length} confirmações de alerta. A linha é interrompida quando faltam leituras.</desc>
        ${linhas}<path fill="none" stroke="#4F46E5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${caminho}"/>
        ${caminhoFaixa ? `<path d="${caminhoFaixa}" fill="#5145ff" opacity=".09"/>` : ""}
        ${previsoes.length && ultimoPontoReal ? `<line x1="${x(ultimoPontoReal.ts)}" y1="12" x2="${x(ultimoPontoReal.ts)}" y2="230" stroke="#5145ff" stroke-width="1.5" stroke-dasharray="2 4" opacity=".75"/>` : ""}
        <path fill="none" stroke="#5145ff" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round" d="${caminhoPrevisao}"/>
        ${previsoes.map(p => `<circle class="pontoInteracao previsto" cx="${x(p.ts)}" cy="${y(p.valor)}" r="6"><title>Previsão ${dataLocal(p.ts)} · ${numero(p.valor, 2)}%</title></circle><circle class="pontoHover previsto" cx="${x(p.ts)}" cy="${y(p.valor)}" r="3" aria-hidden="true"/>`).join("")}
        ${pontos.map(p => `<circle class="pontoInteracao real" cx="${x(p.ts)}" cy="${y(p.media)}" r="6"><title>${dataLocal(p.ts)} · Média ${numero(p.media, 2)}% · Pico ${p.pico == null ? "—" : `${numero(p.pico, 2)}%`}</title></circle><circle class="pontoHover real" cx="${x(p.ts)}" cy="${y(p.media)}" r="3" aria-hidden="true"/>`).join("")}
        ${linhaLimite(atencao, "Atenção", "#f97316")}${linhaLimite(critico, "Crítico", "#e11d48")}
        ${marcadores}${rotulos}${previsoes.length && ultimoPontoReal ? `<text x="${Math.min(550, Math.max(120, (x(ultimoPontoReal.ts) + x(previsoes.at(-1).ts)) / 2))}" y="273" text-anchor="middle" fill="#5145ff" font-size="8.5" font-weight="600">${rotuloHorizonte}</text>` : ""}${pontos.length ? "" : '<text x="324" y="125" text-anchor="middle">Sem leituras para este período</text>'}`
>>>>>>> Stashed changes
}
function iniciarTela(dados) {
    tela.dados = dados
    document.title = `AirPulse - ${dados.placa.nome}`
    document.querySelector("main h1").textContent = `Monitoramento de recursos · ${dados.placa.nome}`
    montarIndicadores()
    const diagnostico = diagnosticoSemDados()
    if (diagnostico) {
        const aviso = document.createElement("p")
        aviso.className = "subtitulo"
        aviso.style.gridColumn = "1 / -1"
        aviso.textContent = diagnostico
        document.getElementById("indicadoresPlaca").append(aviso)
    }
    montarDetalhes()
    montarAlertas()
    desenharGrafico(tela.componente)
    const botoes = document.querySelectorAll("#abasComponentes button")
    botoes.forEach(botao => botao.addEventListener("click", () => {
        botoes.forEach(item => { item.classList.toggle("ativa", item === botao); item.setAttribute("aria-pressed", String(item === botao)) })
        tela.componente = botao.dataset.componente
        desenharGrafico(tela.componente)
    }))
    const periodos = document.querySelectorAll(".periodosGrafico button")
    periodos.forEach(botao => botao.addEventListener("click", () => {
        tela.periodo = Number(botao.dataset.periodo)
        periodos.forEach(item => { item.classList.toggle("selecionado", item === botao); item.setAttribute("aria-pressed", String(item === botao)) })
        montarAlertas()
        desenharGrafico(tela.componente)
    }))
}

function carregarTelaAnalista() {
    if (!verificarSessao() || !podeAcessarPagina("telaAnalista.html")) return
    const idPlaca = new URLSearchParams(location.search).get("placa")
    if (!idPlaca || !/^\d+$/.test(idPlaca)) {
        document.getElementById("indicadoresPlaca").innerHTML = '<div class="cartao">Selecione uma placa na visão geral do analista.</div>'
        return
    }
    fetch(`/dashboardAnalista/placa/${encodeURIComponent(idPlaca)}/${sessionStorage.idUsuario}`)
        .then(resposta => resposta.json().catch(() => ({})).then(dados => {
            if (!resposta.ok) {
                const mensagem = dados.mensagem || `A API retornou HTTP ${resposta.status} sem uma mensagem válida. Confirme se a página está aberta pelo servidor AirPulse na porta 3333.`
                throw new Error(mensagem)
            }
            return dados
        }))
        .then(iniciarTela)
        .catch(erro => {
            const mensagem = document.createElement("div")
            mensagem.className = "cartao"
            mensagem.textContent = erro.message
            document.getElementById("indicadoresPlaca").replaceChildren(mensagem)
            console.error("Erro ao carregar detalhe da placa:", erro)
        })
}

carregarTelaAnalista()
