var alertaRelatorioModel = require("../models/alertaRelatorioModel")
var dashboardAnalistaController = require("./dashboardAnalistaController")
var relatorioModel = require("../models/relatorioModel")
var detalheGoldModel = require("../models/detalheGoldModel")

const PESO_STATUS_RELATORIO = { aguardando: 2, em_analise: 1, publicado: 0 }
const PERIODOS_PERMITIDOS = [24, 168, 720]

function idValido(id) {
    return Number.isSafeInteger(id) && id > 0
}

function statusDoAlerta(vinculo) {
    if (!vinculo) return "aguardando"
    return vinculo.statusRelatorio == "PUBLICADO" ? "publicado" : "em_analise"
}

function piorStatusRelatorio(lista) {
    return lista.reduce(function (pior, atual) {
        return PESO_STATUS_RELATORIO[atual] > PESO_STATUS_RELATORIO[pior] ? atual : pior
    })
}

function montarVinculosPorId(vinculos, vinculados) {
    var pessoasPorRelatorio = new Map()
    vinculados.forEach(function (pessoa) {
        if (!pessoasPorRelatorio.has(pessoa.fkRelatorio)) pessoasPorRelatorio.set(pessoa.fkRelatorio, [])
        pessoasPorRelatorio.get(pessoa.fkRelatorio).push(pessoa)
    })

    var vinculosPorId = new Map()
    vinculos.forEach(function (vinculo) {
        var pessoas = pessoasPorRelatorio.get(vinculo.idRelatorio) || []
        vinculosPorId.set(vinculo.alertaIdAws, {
            idRelatorio: vinculo.idRelatorio,
            statusRelatorio: vinculo.statusRelatorio,
            titulo: vinculo.titulo,
            autor: pessoas.find(function (p) { return p.papel == "AUTOR" }) || null,
            coautores: pessoas.filter(function (p) { return p.papel == "COAUTOR" })
        })
    })
    return vinculosPorId
}

function montarStatusDaFrota(aeronaves, vinculosPorId) {
    aeronaves.forEach(function (aeronave) {
        var statusFmcs = []
        aeronave.fmcs.forEach(function (fmc) {
            var statusPlacas = []
            fmc.placas.forEach(function (placa) {
                var statusAlertas = (placa.alertaIds || []).map(function (id) { return statusDoAlerta(vinculosPorId.get(id)) })
                placa.statusRelatorio = statusAlertas.length ? piorStatusRelatorio(statusAlertas) : null
                placa.vinculos = (placa.alertaIds || []).map(function (id) { return vinculosPorId.get(id) }).filter(Boolean)
                if (placa.statusRelatorio) statusPlacas.push(placa.statusRelatorio)
            })
            fmc.statusRelatorio = statusPlacas.length ? piorStatusRelatorio(statusPlacas) : null
            if (fmc.statusRelatorio) statusFmcs.push(fmc.statusRelatorio)
        })
        aeronave.statusRelatorio = statusFmcs.length ? piorStatusRelatorio(statusFmcs) : null
    })
}

function somaMinutosCriticos(aeronave) {
    return aeronave.fmcs.reduce(function (total, fmc) {
        return total + fmc.placas.reduce(function (totalPlaca, placa) {
            return totalPlaca + placa.componentes.reduce(function (totalComponente, componente) {
                return totalComponente + (componente.minutosAcimaCritico || 0)
            }, 0)
        }, 0)
    }, 0)
}

function buscarVisaoGeral(req, res) {
    var idFuncionario = Number(req.params.idFuncionario)
    var periodo = PERIODOS_PERMITIDOS.includes(Number(req.query.periodo)) ? Number(req.query.periodo) : 24

    if (!idValido(idFuncionario)) {
        return res.status(400).json({ mensagem: "O id do funcionário está inválido!" })
    }

    return alertaRelatorioModel.contexto(idFuncionario, "GESTOR", null)
        .then(function (contexto) {
            return Promise.all([
                dashboardAnalistaController.montarVisaoGeral(contexto), // sem idFuncionario = estrutura completa da empresa
                alertaRelatorioModel.listarVinculosComStatus(contexto.empresaId, null),
                                detalheGoldModel.buscarSerieAgregadaEmpresa(contexto.computadores, periodo)
                    .catch(function (erro) {
                        console.log("Erro ao ler a série por minuto no S3:", erro.name || erro.code, erro.message)
                        return { horas: [], aeronaves: [], aviso: dashboardAnalistaController.explicarErroAws(erro) }
                    })
            ]).then(function (resultados) {
                var frota = resultados[0]
                var vinculos = resultados[1]
                var heatmap = resultados[2]

                var idsRelatorio = Array.from(new Set(vinculos.map(function (v) { return v.idRelatorio })))

                return relatorioModel.listarVinculadosPorRelatorios(idsRelatorio).then(function (vinculados) {
                    var vinculosPorId = montarVinculosPorId(vinculos, vinculados)
                    montarStatusDaFrota(frota.aeronaves, vinculosPorId)

                    frota.aeronaves.forEach(function (aeronave) {
                        aeronave.minutosAcimaCriticoTotal = somaMinutosCriticos(aeronave)
                    })
                    frota.aeronaves.sort(function (a, b) {
                        return b.minutosAcimaCriticoTotal - a.minutosAcimaCriticoTotal
                    })

                    var avisos = new Set(frota.avisos)
                    if (heatmap.aviso) avisos.add(heatmap.aviso)

                    res.status(200).json({
                        ultimaColeta: frota.ultimaColeta,
                        avisos: Array.from(avisos),
                        aeronaves: frota.aeronaves,
                        horas: heatmap.horas,
                        heatmap: heatmap.aeronaves
                    })
                })
            })
        })
        .catch(function (erro) { dashboardAnalistaController.responderErro(res, erro) })
}

module.exports = { buscarVisaoGeral }