var alertaRelatorioModel = require("../models/alertaRelatorioModel");
var dashboardAnalistaController = require("./dashboardAnalistaController");
var relatorioModel = require("../models/relatorioModel");
var detalheGoldModel = require("../models/detalheGoldModel");

const PESO_STATUS_RELATORIO = {
    aguardando: 2,
    em_analise: 1,
    publicado: 0
};

const PESO_ESTADO = {
    semDados: -1,
    normal: 0,
    atencao: 1,
    critico: 2
};

const PERIODOS_PERMITIDOS = [24, 168, 720];

function idValido(id) {
    return Number.isSafeInteger(id) && id > 0;
}

function normalizar(valor) {
    return String(valor || "").trim().toLowerCase();
}

function chavePlaca(hostname, numeroSerie) {
    return `${normalizar(hostname)}|${normalizar(numeroSerie)}`;
}

function montarLimitesPorPlaca(aeronaves) {
    var limitesPorPlaca = new Map();

    var campoPorTipo = {
        CPU: "cpu",
        RAM: "ram",
        DISCO: "flash",
        FLASH: "flash"
    };

    aeronaves.forEach(function (aeronave) {
        aeronave.fmcs.forEach(function (fmc) {
            fmc.placas.forEach(function (placa) {
                var chave = chavePlaca(fmc.hostname, placa.numeroSerie);
                var limites = {};

                placa.componentes.forEach(function (componente) {
                    var campo = campoPorTipo[String(componente.tipo).toUpperCase()];

                    if (!campo) return;

                    limites[campo] = {
                        limiteAtencao: componente.limiteAtencao,
                        limiteCritico: componente.limiteCritico
                    };
                });

                limitesPorPlaca.set(chave, limites);
            });
        });
    });

    return limitesPorPlaca;
}

function maisRecente(datas) {
    return datas.filter(Boolean).reduce(function (maior, atual) {
        return !maior || Date.parse(atual) > Date.parse(maior)
            ? atual
            : maior;
    }, null);
}

function piorStatus(lista) {
    return lista.reduce(function (pior, atual) {
        return PESO_ESTADO[atual] > PESO_ESTADO[pior]
            ? atual
            : pior;
    }, "semDados");
}

function limitesPeriodo(periodo) {
    var fim = new Date();
    fim.setUTCMinutes(0, 0, 0);

    var inicio = fim.getTime() - (periodo - 1) * 3600000;

    return {
        inicio: inicio,
        fim: fim.getTime() + 3600000
    };
}

function statusDoAlerta(vinculo) {
    if (!vinculo) return "aguardando";

    return vinculo.statusRelatorio == "PUBLICADO"
        ? "publicado"
        : "em_analise";
}

function piorStatusRelatorio(lista) {
    return lista.reduce(function (pior, atual) {
        return PESO_STATUS_RELATORIO[atual] > PESO_STATUS_RELATORIO[pior]
            ? atual
            : pior;
    });
}

function montarVinculosPorId(vinculos, vinculados) {
    var pessoasPorRelatorio = new Map();

    vinculados.forEach(function (pessoa) {
        if (!pessoasPorRelatorio.has(pessoa.fkRelatorio)) {
            pessoasPorRelatorio.set(pessoa.fkRelatorio, []);
        }

        pessoasPorRelatorio.get(pessoa.fkRelatorio).push(pessoa);
    });

    var vinculosPorId = new Map();

    vinculos.forEach(function (vinculo) {
        var pessoas = pessoasPorRelatorio.get(vinculo.idRelatorio) || [];

        vinculosPorId.set(vinculo.alertaIdAws, {
            idRelatorio: vinculo.idRelatorio,
            statusRelatorio: vinculo.statusRelatorio,
            titulo: vinculo.titulo,
            autor: pessoas.find(function (p) {
                return p.papel == "AUTOR";
            }) || null,
            coautores: pessoas.filter(function (p) {
                return p.papel == "COAUTOR";
            })
        });
    });

    return vinculosPorId;
}

function montarStatusDaFrota(aeronaves, vinculosPorId) {
    aeronaves.forEach(function (aeronave) {
        var statusFmcs = [];

        aeronave.fmcs.forEach(function (fmc) {
            var statusPlacas = [];

            fmc.placas.forEach(function (placa) {
                var statusAlertas = (placa.alertaIds || []).map(function (id) {
                    return statusDoAlerta(vinculosPorId.get(id));
                });

                placa.statusRelatorio = statusAlertas.length
                    ? piorStatusRelatorio(statusAlertas)
                    : null;

                placa.vinculos = (placa.alertaIds || [])
                    .map(function (id) {
                        return vinculosPorId.get(id);
                    })
                    .filter(Boolean);

                if (placa.statusRelatorio) {
                    statusPlacas.push(placa.statusRelatorio);
                }
            });

            fmc.statusRelatorio = statusPlacas.length
                ? piorStatusRelatorio(statusPlacas)
                : null;

            if (fmc.statusRelatorio) {
                statusFmcs.push(fmc.statusRelatorio);
            }
        });

        aeronave.statusRelatorio = statusFmcs.length
            ? piorStatusRelatorio(statusFmcs)
            : null;
    });
}

function aplicarSeriePeriodo(aeronaves, serie) {
    var porPlaca = new Map(
        (serie.placas || []).map(function (placa) {
            return [
                chavePlaca(placa.hostname, placa.numeroSerie),
                placa
            ];
        })
    );

    aeronaves.forEach(function (aeronave) {
        aeronave.fmcs.forEach(function (fmc) {
            fmc.placas.forEach(function (placa) {
                var historico = porPlaca.get(
                    chavePlaca(fmc.hostname, placa.numeroSerie)
                );

                if (!historico) {
                    placa.status = "semDados";
                    placa.ultimaColeta = null;

                    placa.componentes.forEach(function (componente) {
                        componente.valor = null;
                        componente.picoPeriodo = null;
                        componente.minutosAcimaCritico = null;
                        componente.status = "semDados";
                    });

                    return;
                }

                placa.status = historico.status;
                placa.ultimaColeta = historico.ultimaColeta;

                placa.componentes.forEach(function (componente) {
                    var tipo = String(componente.tipo).toUpperCase();

                    var nome = tipo == "DISCO" || tipo == "FLASH"
                        ? "flash"
                        : tipo.toLowerCase();

                    var dados = historico.componentes[nome];

                    if (!dados) {
                        componente.valor = null;
                        componente.picoPeriodo = null;
                        componente.minutosAcimaCritico = null;
                        componente.status = "semDados";
                        return;
                    }

                    componente.valor = dados.valor;
                    componente.picoPeriodo = dados.pico;
                    componente.minutosAcimaCritico = dados.minutosAcimaCritico;
                    componente.status = dados.status;
                });
            });

            fmc.status = piorStatus(
                fmc.placas.map(function (placa) {
                    return placa.status;
                })
            );

            fmc.ultimaColeta = maisRecente(
                fmc.placas.map(function (placa) {
                    return placa.ultimaColeta;
                })
            );
        });

        aeronave.status = piorStatus(
            aeronave.fmcs.map(function (fmc) {
                return fmc.status;
            })
        );

        aeronave.ultimaColeta = maisRecente(
            aeronave.fmcs.map(function (fmc) {
                return fmc.ultimaColeta;
            })
        );

        aeronave.minutosAcimaCriticoTotal = somaMinutosCriticos(aeronave);
    });

    return maisRecente(
        aeronaves.map(function (aeronave) {
            return aeronave.ultimaColeta;
        })
    );
}

function somaMinutosCriticos(aeronave) {
    return aeronave.fmcs.reduce(function (total, fmc) {
        return total + fmc.placas.reduce(function (totalPlaca, placa) {
            return totalPlaca + placa.componentes.reduce(function (totalComponente, componente) {
                return totalComponente + (componente.minutosAcimaCritico || 0);
            }, 0);
        }, 0);
    }, 0);
}

function aplicarAlertasPeriodo(aeronaves, alertas) {
    var porPlaca = new Map();
    var alertaAbertoDesde = new Map();

    alertas.forEach(function (alerta) {
        var chave = chavePlaca(alerta.hostname, alerta.placa_serie);

        var dados = porPlaca.get(chave) || {
            ocorrencias: 0,
            criticas: 0,
            alertaIds: []
        };

        dados.ocorrencias++;

        if (alerta.maior_nivel == "CRITICO" || alerta.nivel == "CRITICO") {
            dados.criticas++;
        }

        dados.alertaIds.push(alerta.alerta_id);
        porPlaca.set(chave, dados);

        if (alerta.em_aberto_apos_evento === true) {
            var anterior = alertaAbertoDesde.get(alerta.aeronave_id);

            if (!anterior || Date.parse(alerta.ts_abertura) < Date.parse(anterior)) {
                alertaAbertoDesde.set(alerta.aeronave_id, alerta.ts_abertura);
            }
        }
    });

    aeronaves.forEach(function (aeronave) {
        aeronave.alertaAbertoDesde =
            alertaAbertoDesde.get(aeronave.idAeronave) || null;

        aeronave.fmcs.forEach(function (fmc) {
            fmc.placas.forEach(function (placa) {
                var dados = porPlaca.get(
                    chavePlaca(fmc.hostname, placa.numeroSerie)
                );

                placa.ocorrencias = dados ? dados.ocorrencias : 0;
                placa.criticas = dados ? dados.criticas : 0;
                placa.alertaIds = dados ? dados.alertaIds : [];
            });

            fmc.ocorrencias = fmc.placas.reduce(function (total, placa) {
                return total + placa.ocorrencias;
            }, 0);

            fmc.criticas = fmc.placas.reduce(function (total, placa) {
                return total + placa.criticas;
            }, 0);
        });
    });
}

function buscarVisaoGeral(req, res) {
    var idFuncionario = Number(req.params.idFuncionario);

    var periodo = PERIODOS_PERMITIDOS.includes(Number(req.query.periodo))
        ? Number(req.query.periodo)
        : 24;

    if (!idValido(idFuncionario)) {
        return res.status(400).json({
            mensagem: "O id do funcionário está inválido!"
        });
    }

    return alertaRelatorioModel.contexto(idFuncionario, "GESTOR", null)
    .then(function (contexto) {
        return Promise.all([
            dashboardAnalistaController.montarVisaoGeral(contexto, null, true),
            alertaRelatorioModel.listarVinculosComStatus(contexto.empresaId, null)
        ]).then(function (resultados) {
            var frota = resultados[0];
            var todosVinculos = resultados[1];

            var limitesPorPlaca = montarLimitesPorPlaca(frota.aeronaves);

            return detalheGoldModel.buscarSerieAgregadaEmpresa(
                contexto.computadores,
                periodo,
                undefined,
                limitesPorPlaca
            ).catch(function (erro) {
                console.log(
                    "Erro ao ler a série por minuto no S3:",
                    erro.name || erro.code,
                    erro.message
                );

                return {
                    horas: [],
                    aeronaves: [],
                    placas: [],
                    aviso: dashboardAnalistaController.explicarErroAws(erro)
                };
            }).then(function (serie) {
                return {
                    frota: frota,
                    todosVinculos: todosVinculos,
                    serie: serie
                };
            });
        });
    })
    .then(function (resultados) {
           var frota = resultados.frota;
            var todosVinculos = resultados.todosVinculos;
            var serie = resultados.serie;

            var intervalo = limitesPeriodo(periodo);

            var alertasPeriodo = (frota.alertasHistorico || []).filter(function (alerta) {
                var abertura = Date.parse(alerta.ts_abertura);

                return Number.isFinite(abertura)
                    && abertura >= intervalo.inicio
                    && abertura < intervalo.fim;
            });

            delete frota.alertasHistorico;

            frota.ultimaColeta = aplicarSeriePeriodo(frota.aeronaves, serie);

            aplicarAlertasPeriodo(frota.aeronaves, alertasPeriodo);

            var idsAlertasPeriodo = new Set(
                alertasPeriodo.map(function (alerta) {
                    return alerta.alerta_id;
                })
            );

            var vinculos = todosVinculos.filter(function (vinculo) {
                return idsAlertasPeriodo.has(vinculo.alertaIdAws);
            });

            var idsRelatorio = Array.from(new Set(
                vinculos.map(function (vinculo) {
                    return vinculo.idRelatorio;
                })
            ));

            return relatorioModel.listarVinculadosPorRelatorios(idsRelatorio)
                .then(function (vinculados) {
                    var vinculosPorId = montarVinculosPorId(vinculos, vinculados);

                    montarStatusDaFrota(frota.aeronaves, vinculosPorId);

                    frota.aeronaves.forEach(function (aeronave) {
                        aeronave.minutosAcimaCriticoTotal =
                            somaMinutosCriticos(aeronave);
                    });

                    frota.aeronaves.sort(function (a, b) {
                        return b.minutosAcimaCriticoTotal
                            - a.minutosAcimaCriticoTotal;
                    });

                    var avisos = new Set(frota.avisos || []);

                    if (serie.aviso) {
                        avisos.add(serie.aviso);
                    }

                    res.status(200).json({
                        periodoHoras: periodo,
                        ultimaColeta: frota.ultimaColeta,
                        avisos: Array.from(avisos),
                        aeronaves: frota.aeronaves,
                        horas: serie.horas || [],
                        heatmap: serie.aeronaves || []
                    });
                });
        })
        .catch(function (erro) {
            dashboardAnalistaController.responderErro(res, erro);
        });
}

module.exports = {
    buscarVisaoGeral
};