var s3 = require("@aws-sdk/client-s3")

const NIVEL_NUMERICO = { NORMAL: 0, ATENCAO: 1, CRITICO: 2 }
const CAMPOS_NIVEL = ["cpu_nivel_predominante", "ram_nivel_predominante", "flash_nivel_predominante"]


function chavePlaca(hostname, numeroSerie) {
    return `${String(hostname || "").trim().toLowerCase()}|${String(numeroSerie || "").trim().toLowerCase()}`;
}

function classificarMedia(valor, limites) {
    var numero = numeroValido(valor);

    if (numero === null || !limites) return -1;

    var limiteAtencao = numeroValido(limites.limiteAtencao);
    var limiteCritico = numeroValido(limites.limiteCritico);

    if (limiteAtencao === null && limiteCritico === null) return -1;

    if (limiteCritico !== null && numero >= limiteCritico) return 2;
    if (limiteAtencao !== null && numero >= limiteAtencao) return 1;

    return 0;
}

function piorNivelLinha(linha, limitesPorPlaca) {
    var chave = chavePlaca(linha.hostname, linha.placa_serie);
    var limites = limitesPorPlaca ? limitesPorPlaca.get(chave) : null;

    var campos = [
        { nivel: "cpu_nivel_predominante", media: "cpu_media", componente: "cpu" },
        { nivel: "ram_nivel_predominante", media: "ram_media", componente: "ram" },
        { nivel: "flash_nivel_predominante", media: "flash_media", componente: "flash" }
    ];

    return campos.reduce(function (pior, campo) {
        var nivelExistente = NIVEL_NUMERICO[linha[campo.nivel]];

        var nivel = nivelExistente !== undefined
            ? nivelExistente
            : classificarMedia(
                linha[campo.media],
                limites ? limites[campo.componente] : null
            );

        return nivel > pior ? nivel : pior;
    }, -1);
}

function numeroValido(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
}

function statusPorNiveis(niveis) {
    var maior = niveis.reduce(function (pior, nivel) {
        return Math.max(pior, nivel);
    }, -1);

    return maior < 0 ? "semDados" : ["normal", "atencao", "critico"][maior];
}

function statusPior(lista) {
    var peso = { semDados: -1, normal: 0, atencao: 1, critico: 2 };

    return lista.reduce(function (pior, atual) {
        return peso[atual] > peso[pior] ? atual : pior;
    }, "semDados");
}

function resumirComponentePeriodo(linhas, nome) {
    var medias = [];
    var picos = [];
    var segundosCriticos = [];
    var niveis = [];

    linhas.forEach(function (linha) {
        var media = numeroValido(linha[`${nome}_media`]);
        var pico = numeroValido(linha[`${nome}_pico`]);
        var segundos = numeroValido(linha[`${nome}_segundos_critico`]);
        var nivel = NIVEL_NUMERICO[linha[`${nome}_nivel_predominante`]];

        if (media !== null) medias.push(media);
        if (pico !== null) picos.push(pico);
        if (segundos !== null) segundosCriticos.push(segundos);
        if (nivel !== undefined) niveis.push(nivel);
    });

    var mediaPeriodo = medias.length
        ? medias.reduce(function (total, valor) {
            return total + valor;
        }, 0) / medias.length
        : null;

    var picoPeriodo = picos.length
        ? Math.max.apply(null, picos)
        : null;

    var totalSegundos = segundosCriticos.reduce(function (total, valor) {
        return total + valor;
    }, 0);

    return {
        valor: mediaPeriodo === null ? null : Math.round(mediaPeriodo * 10) / 10,
        pico: picoPeriodo === null ? null : Math.round(picoPeriodo * 10) / 10,
        minutosAcimaCritico: segundosCriticos.length
            ? Math.round(totalSegundos / 60 * 10) / 10
            : null,
        status: statusPorNiveis(niveis)
    };
}

function horaCheiaUtc(ts) {
    var data = new Date(ts)
    data.setUTCMinutes(0, 0, 0)
    return data.toISOString()
}

function gerarHoras(periodoHoras) {
    var agora = new Date()
    agora.setUTCMinutes(0, 0, 0)
    var horas = []
    for (var i = periodoHoras - 1; i >= 0; i--) {
        horas.push(new Date(agora.getTime() - i * 3600000).toISOString())
    }
    return horas
}

function listarSerieDoHostname(cliente, bucket, prefixo, hostname, inicio) {
    var pasta = `${prefixo}hostname=${hostname}/`
    var sinal = AbortSignal.timeout(45000)

    function listarPagina(token, encontrados) {
        return cliente.send(new s3.ListObjectsV2Command({ Bucket: bucket, Prefix: pasta, ContinuationToken: token }), { abortSignal: sinal })
            .then(function (pagina) {
                (pagina.Contents || []).forEach(function (objeto) {
                    if (objeto.Key.endsWith("_gold_serie_1min.json")) encontrados.push(objeto)
                })
                if (!pagina.IsTruncated) return encontrados
                if (!pagina.NextContinuationToken) throw new Error("Listagem incompleta da série no S3.")
                return listarPagina(pagina.NextContinuationToken, encontrados)
            })
    }

    function ler(objeto) {
        return cliente.send(new s3.GetObjectCommand({ Bucket: bucket, Key: objeto.Key }), { abortSignal: sinal })
            .then(function (resposta) { return resposta.Body.transformToString() })
            .then(function (texto) {
                var dados = JSON.parse(texto)
                if (!Array.isArray(dados)) throw new Error("O JSON de série deve conter uma lista.")
                return dados
            })
    }

    return listarPagina(undefined, []).then(function (arquivos) {
        if (arquivos.length == 0) return null // sem arquivo -> hostname fica de fora do heatmap

        // cada coleta gera um arquivo: lê todos os que foram gravados dentro do período
        var doPeriodo = arquivos.filter(function (arquivo) {
            return !arquivo.LastModified || new Date(arquivo.LastModified).getTime() >= inicio
        })

        return Promise.all(doPeriodo.map(ler)).then(function (listas) { return [].concat(...listas) })
    })
}

function buscarSerieAgregadaEmpresa(computadores, periodoHoras, cliente, limitesPorPlaca) {
    var bucket = process.env.aws_s3_bucket || process.env.AWS_S3_BUCKET
    var regiao = process.env.aws_region || process.env.AWS_REGION
    if (!bucket || !regiao) return Promise.reject(new Error("Configure aws_region e aws_s3_bucket no ambiente do servidor."))

    var credenciais = process.env.aws_access_key_id ? {
        accessKeyId: process.env.aws_access_key_id,
        secretAccessKey: process.env.aws_secret_access_key,
        sessionToken: process.env.aws_session_token
    } : undefined
    var prefixo = (process.env.aws_s3_alertas_prefix || process.env.AWS_S3_ALERTAS_PREFIX || "03-gold/").replace(/\/?$/, "/")
    var conexao = cliente || new s3.S3Client({ region: regiao, credentials: credenciais, maxAttempts: 2 })

    var horas = gerarHoras(periodoHoras)
    var inicio = Date.parse(horas[0])
    var fim = Date.parse(horas[horas.length - 1]) + 3600000

    var porAeronave = new Map()
    computadores.forEach(function (computador) {
        if (!porAeronave.has(computador.idAeronave)) porAeronave.set(computador.idAeronave, [])
        porAeronave.get(computador.idAeronave).push(computador.hostname)
    })
    var hostnames = [...new Set(computadores.map(function (c) { return c.hostname }))]

    return Promise.all(hostnames.map(function (hostname) {
        return listarSerieDoHostname(conexao, bucket, prefixo, hostname, inicio)
            .then(function (linhas) { return { hostname: hostname, linhas: linhas } })
    })).then(function (resultadosPorHost) {
        var sevPorHostname = new Map()
        var hostnamesComDados = new Set()

        resultadosPorHost.forEach(function (resultado) {
            if (!resultado.linhas) return
            hostnamesComDados.add(resultado.hostname)
            var porHora = new Map(horas.map(function (h) { return [h, -1] }))
            resultado.linhas.forEach(function (linha) {
                var ts = Date.parse(linha.ts)
                if (!Number.isFinite(ts) || ts < inicio) return
                var hora = horaCheiaUtc(linha.ts)
                if (!porHora.has(hora)) return
                var nivel = piorNivelLinha(linha, limitesPorPlaca)
                if (nivel > porHora.get(hora)) porHora.set(hora, nivel)
            })
            sevPorHostname.set(resultado.hostname, porHora)
        })

        var aeronaves = []
        porAeronave.forEach(function (hostnamesDaAeronave, idAeronave) {
            var temDados = hostnamesDaAeronave.some(function (h) { return hostnamesComDados.has(h) })
            if (!temDados) return // oculta aeronave sem _gold_serie_1min.json, conforme spec

            var sev = horas.map(function (hora) {
                return hostnamesDaAeronave.reduce(function (pior, hostname) {
                    var porHora = sevPorHostname.get(hostname)
                    var nivel = porHora ? porHora.get(hora) : -1
                    return nivel > pior ? nivel : pior
                }, -1)
            })
            aeronaves.push({ idAeronave: idAeronave, sev: sev })
        })

        return { horas: horas, aeronaves: aeronaves }
    }).finally(function () { if (!cliente) conexao.destroy() })
}

function buscar(hostname, serie, cliente) {
    var bucket = process.env.aws_s3_bucket || process.env.AWS_S3_BUCKET
    var regiao = process.env.aws_region || process.env.AWS_REGION
    if (!bucket || !regiao) return Promise.reject(new Error("Configure aws_region e aws_s3_bucket no ambiente do servidor."))
    var credenciais = process.env.aws_access_key_id ? {
        accessKeyId: process.env.aws_access_key_id,
        secretAccessKey: process.env.aws_secret_access_key,
        sessionToken: process.env.aws_session_token
    } : undefined
    var conexao = cliente || new s3.S3Client({ region: regiao, credentials: credenciais, maxAttempts: 2 })
    var prefixo = (process.env.aws_s3_alertas_prefix || process.env.AWS_S3_ALERTAS_PREFIX || "03-gold/").replace(/\/?$/, "/")
    var pasta = `${prefixo}hostname=${hostname}/`
    var abort = AbortSignal.timeout(45000)
    var hostnameNormalizado = String(hostname).trim().toLowerCase()
    var serieNormalizada = String(serie).trim().toLowerCase()

    function listar(token, encontrados) {
        return conexao.send(new s3.ListObjectsV2Command({ Bucket: bucket, Prefix: pasta, ContinuationToken: token }), { abortSignal: abort })
            .then(function (pagina) {
                encontrados.push(...(pagina.Contents || []))
                if (!pagina.IsTruncated) return encontrados
                if (!pagina.NextContinuationToken) throw new Error("Listagem incompleta de arquivos Gold no S3.")
                return listar(pagina.NextContinuationToken, encontrados)
            })
    }

    function ler(objeto) {
        return conexao.send(new s3.GetObjectCommand({ Bucket: bucket, Key: objeto.Key }), { abortSignal: abort })
            .then(function (resposta) { return resposta.Body.transformToString() })
            .then(function (texto) {
                var dados = JSON.parse(texto)
                if (!Array.isArray(dados)) throw new Error("O JSON Gold deve conter uma lista.")
                return dados
            })
    }

    return listar(undefined, []).then(function (objetos) {
        var monitoramentos = objetos.filter(function (objeto) { return objeto.Key.endsWith("_gold_monitoramento_placa.json") })
            .sort(function (a, b) { return new Date(b.LastModified) - new Date(a.LastModified) })
        var corte = Date.now() - 26 * 60 * 60 * 1000
        var arquivosSerie = objetos.filter(function (objeto) { return objeto.Key.endsWith("_gold_serie_1min.json") })
        var arquivosPrevisao = objetos.filter(function (objeto) {
            return objeto.Key.endsWith("_gold_previsao.json")
                && (!objeto.LastModified || new Date(objeto.LastModified).getTime() >= corte)
        }).sort(function (a, b) { return new Date(b.LastModified) - new Date(a.LastModified) }).slice(0, 1)
        var series = arquivosSerie.filter(function (objeto) {
            return !objeto.LastModified || new Date(objeto.LastModified).getTime() >= corte
        })
        var diagnostico = {
            objetosNaPasta: objetos.length,
            arquivosMonitoramento: monitoramentos.length,
            arquivosSerieRecentes: series.length,
            arquivosSerieNoTotal: arquivosSerie.length,
            linhasMonitoramentoNaPasta: 0,
            linhasSerieNaPasta: 0,
            correspondenciasHostMonitoramento: 0,
            correspondenciasPlacaMonitoramento: 0,
            correspondenciasPlacaSerie: 0,
            tipoCorrespondencia: "EXATA",
            serieGold: null,
            hostSolicitadoEncontrado: objetos.length > 0
        }
        var serieGold = String(serie)
        var monitoramento = monitoramentos.length ? ler(monitoramentos[0]).then(function (dados) {
            diagnostico.linhasMonitoramentoNaPasta = dados.length
            var candidatosHost = dados.filter(function (linha) {
                return String(linha.hostname || "").trim().toLowerCase() === hostnameNormalizado
            })
            diagnostico.correspondenciasHostMonitoramento = candidatosHost.length
            var exatos = candidatosHost.filter(function (linha) {
                return String(linha.placa_serie ?? "").trim().toLowerCase() === serieNormalizada
            })
            diagnostico.correspondenciasPlacaMonitoramento = exatos.length
            var encontrado = exatos[0]
            if (!encontrado && candidatosHost.length === 1) {
                encontrado = candidatosHost[0]
                serieGold = String(encontrado.placa_serie ?? "")
                diagnostico.tipoCorrespondencia = "HOST_UNICO"
            }
            diagnostico.serieGold = encontrado ? String(encontrado.placa_serie ?? "") : null
            return encontrado || null
        }) : Promise.resolve(null)
        return Promise.all([monitoramento, Promise.all(series.map(ler)), Promise.all(arquivosPrevisao.map(ler))]).then(function (resultados) {
            var linhasRecentes = [].concat(...resultados[1])
            diagnostico.linhasSerieNaPasta = linhasRecentes.length
            var candidatasSerie = linhasRecentes.filter(function (linha) {
                return linha && String(linha.hostname || "").trim().toLowerCase() === hostnameNormalizado
                    && typeof linha.ts === "string" && Number.isFinite(Date.parse(linha.ts))
            })
            var seriesHost = Array.from(new Set(candidatasSerie.map(function (linha) { return String(linha.placa_serie ?? "").trim() })))
            var serieAlvo = serieGold.trim().toLowerCase()
            var pontos = candidatasSerie.filter(function (linha) {
                return String(linha.placa_serie ?? "").trim().toLowerCase() === serieAlvo
            })
            if (!pontos.length && seriesHost.length === 1) {
                serieGold = seriesHost[0]
                serieAlvo = serieGold.trim().toLowerCase()
                pontos = candidatasSerie
                if (diagnostico.tipoCorrespondencia === "EXATA") diagnostico.tipoCorrespondencia = "SERIE_UNICA_NO_HOST"
                diagnostico.serieGold = serieGold
            }
            diagnostico.correspondenciasPlacaSerie = pontos.length
            var unicos = new Map()
            pontos.forEach(function (linha) { unicos.set(new Date(linha.ts).toISOString(), linha) })
            var previsoes = [].concat(...resultados[2]).filter(function (linha) {
                return linha && String(linha.hostname || "").trim().toLowerCase() === hostnameNormalizado
                    && String(linha.placa_serie ?? "").trim().toLowerCase() === serieGold.trim().toLowerCase()
                    && Number.isFinite(Date.parse(linha.ts_previsto))
                    && Number.isFinite(Number(linha.janela_visualizacao_min))
            })
            return {
                monitoramento: resultados[0],
                serie: Array.from(unicos.values()).sort(function (a, b) { return Date.parse(a.ts) - Date.parse(b.ts) }),
                previsoes: previsoes,
                diagnostico: diagnostico,
                serieGold: serieGold
            }
        })
    }).finally(function () { if (!cliente) conexao.destroy() })
}


module.exports = { buscar, buscarSerieAgregadaEmpresa  }
